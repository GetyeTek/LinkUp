import React, { useState, useEffect, useRef, useMemo, useCallback, Suspense } from 'react';
import { supabase, usePlatform, FullscreenMediaGallery } from '@linkup-platform/sdk-core';
import './Discover.css';

const CheatSheetViewer = React.lazy(() => import('../heaven-academy/components/CheatSheetViewer.jsx'));
const FlashcardArena = React.lazy(() => import('../heaven-academy/components/FlashcardArena.jsx'));

const AM_NOTE_RPCS = {
    outline: 'get_amharic_note_chapter_outline',
    page: 'get_amharic_note_page'
};

const DISMISSED_KEY = 'linkup_discover_dismissed_v1';

const PILLS = [
    { key: 'all', label: 'For You' },
    { key: 'lessons', label: 'Lessons' },
    { key: 'notes', label: 'Notes' },
    { key: 'recall', label: 'Recall' },
    { key: 'updates', label: 'Updates' }
];

const proxyUrl = (url) => {
    if (!url) return url;
    return String(url).replace(/https:\/\/[^/]+\.supabase\.co/gi, 'https://linkup-gateway.getyeteklu2.workers.dev');
};

const formatDuration = (secs) => {
    const n = Math.max(0, Math.round(Number(secs) || 0));
    if (!n) return '';
    const m = Math.floor(n / 60);
    const s = n % 60;
    return `${m}:${s < 10 ? '0' : ''}${s}`;
};

const cleanSubtitle = (item) => {
    const raw = String(item?.subtitle || item?.chapter_title || item?.course_code || '')
        .replace(/_/g, ' ')
        .replace(/\s*•\s*Ep\s*\d+\b/gi, '')
        .replace(/\bEp\s*\d+\s*•?\s*/gi, '')
        .trim();
    return raw || String(item?.course_code || '').replace(/_/g, ' ');
};

// Lightweight sanitizer for inline flashcard HTML (keeps bold/italic/breaks/code safe)
const sanitizeCardHtml = (input) => {
    const raw = String(input || '');
    if (!raw) return '';
    const escaped = raw
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;');
    return escaped.replace(/&lt;(\/?)(strong|em|b|i|br|sub|sup|code)\s*\/?&gt;/gi, (_, slash, tag) => {
        const lower = tag.toLowerCase();
        if (lower === 'br') return '<br />';
        return `<${slash}${lower}>`;
    });
};

const formatRelativeDate = (iso) => {
    if (!iso) return '';
    const d = new Date(iso);
    if (isNaN(d.getTime())) return '';
    const diffMins = Math.max(0, Math.floor((Date.now() - d.getTime()) / 60000));
    if (diffMins < 60) return diffMins <= 1 ? 'Just now' : `${diffMins}m ago`;
    const diffHrs = Math.floor(diffMins / 60);
    if (diffHrs < 24) return `${diffHrs}h ago`;
    const diffDays = Math.floor(diffHrs / 24);
    if (diffDays < 7) return `${diffDays}d ago`;
    return d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
};

const isEventDismissible = (ev) => {
    if (!ev) return true;
    const meta = ev.metadata || {};
    if (meta.dismissible === false || meta.sticky === true) return false;
    if (meta.dismissible === true) return true;
    return Number(ev.weight ?? 10) < 95;
};

const isEventExpired = (ev) => {
    const exp = ev?.metadata?.expires_at;
    if (!exp) return false;
    const t = new Date(exp).getTime();
    return !isNaN(t) && t < Date.now();
};

const isPinnedEvent = (ev) => {
    if (!ev) return false;
    if (ev.metadata?.slot === 'pinned') return true;
    if (ev.metadata?.slot === 'river') return false;
    return Number(ev.weight ?? 10) >= 70;
};

const Discover = () => {
    const { shell, user, sessionUser, unreadCount, routePayload, clearRoutePayload, t } = usePlatform();
    const userId = user?.id || sessionUser?.id || null;
    const onOpenActivity = shell.openActivity;

    const [activePill, setActivePill] = useState('all');
    const [selectedCourse, setSelectedCourse] = useState('');
    const [loading, setLoading] = useState(true);
    const [refreshing, setRefreshing] = useState(false);
    const [fetchError, setFetchError] = useState(false);

    // Core data streams
    const [events, setEvents] = useState([]);
    const [studyItems, setStudyItems] = useState([]);
    const [baitCards, setBaitCards] = useState([]);
    const [baitMode, setBaitMode] = useState('starter'); // 'weak' | 'starter'
    const [weaknesses, setWeaknesses] = useState([]);

    // Interactive UI state
    const [dismissedIds, setDismissedIds] = useState(() => {
        try {
            const raw = JSON.parse(localStorage.getItem(DISMISSED_KEY) || '[]');
            return new Set(Array.isArray(raw) ? raw : []);
        } catch (e) {
            return new Set();
        }
    });
    const [pinnedDotIdx, setPinnedDotIdx] = useState(0);
    const [baitIndex, setBaitIndex] = useState(0);
    const [baitFlipped, setBaitFlipped] = useState(false);
    const [brokenThumbs, setBrokenThumbs] = useState(() => new Set());
    const [activeHtmlRoom, setActiveHtmlRoom] = useState(null);
    const [fullscreenGallery, setFullscreenGallery] = useState(null);
    const [activeInlineResource, setActiveInlineResource] = useState(null);
    const [toastMsg, setToastMsg] = useState('');

    const pinnedTrackRef = useRef(null);
    const toastTimerRef = useRef(null);

    const showToast = useCallback((msg) => {
        setToastMsg(msg);
        if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
        toastTimerRef.current = setTimeout(() => setToastMsg(''), 1900);
    }, []);

    useEffect(() => () => {
        if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    }, []);

    const recordActivity = useCallback((item) => {
        if (!item?.source_table || !item?.source_id) return;
        supabase.rpc('record_content_activity', {
            p_event: 'open',
            p_source_table: item.source_table,
            p_source_id: String(item.source_id),
            p_sub_key: String(item.sub_key || ''),
            p_progress_seconds: 0,
            p_duration_seconds: Number(item.duration_seconds || 0)
        }).then(() => {}).catch(() => {});
    }, []);

    // Load curated events, diverse study feed, weak spots & flashcard bait in parallel
    const loadDiscoverData = useCallback(async ({ course = '', isRefresh = false } = {}) => {
        if (isRefresh) setRefreshing(true);
        else setLoading(true);
        setFetchError(false);

        try {
            const eventsPromise = supabase.rpc('get_featured_events');
            const feedPromise = supabase.rpc('get_related_study_feed', {
                p_source_table: null,
                p_source_id: null,
                p_sub_key: '',
                p_course_code: course || null,
                p_chapter_num: null,
                p_limit: 30
            });
            const weakPromise = userId
                ? supabase.rpc('get_user_weaknesses', { p_user_id: userId })
                : Promise.resolve({ data: [] });
            const mistakesPromise = userId
                ? supabase
                    .from('user_mistake_flashcards')
                    .select('id, course_code, front, back, reference_info, created_at')
                    .eq('user_id', userId)
                    .order('created_at', { ascending: false })
                    .limit(5)
                : Promise.resolve({ data: [] });
            const starterPromise = supabase
                .from('course_flashcards')
                .select('id, course_code, chapter_title, front, back, ref_page')
                .or('is_published.eq.true,is_published.is.null')
                .limit(12);

            const [eventsRes, feedRes, weakRes, mistakesRes, starterRes] = await Promise.all([
                eventsPromise,
                feedPromise,
                weakPromise,
                mistakesPromise,
                starterPromise
            ]);

            if (eventsRes?.error && feedRes?.error) {
                throw new Error('Both feeds unavailable');
            }

            // 1. Curated active events (zero expired rows, zero raw Tikvah spam)
            const rawEvents = Array.isArray(eventsRes?.data) ? eventsRes.data : [];
            const validEvents = rawEvents
                .filter(ev => ev && !isEventExpired(ev))
                .sort((a, b) => (Number(b.weight ?? 10) - Number(a.weight ?? 10)));
            setEvents(validEvents);

            // 2. Diverse study items from study_content_items
            const feedItems = Array.isArray(feedRes?.data?.items) ? feedRes.data.items : [];
            setStudyItems(feedItems);

            // 3. Weak topics for desktop command sidebar (filtered to actual weak < 80% accuracy)
            const rawWeak = Array.isArray(weakRes?.data) ? weakRes.data : [];
            setWeaknesses(rawWeak.filter(w => Number(w.accuracy_percentage) < 80).slice(0, 3));

            // 4. Honest Weak-Spot Flashcard Bait (falls back cleanly to free starter cards!)
            const mistakes = Array.isArray(mistakesRes?.data) ? mistakesRes.data : [];
            const starters = Array.isArray(starterRes?.data) ? starterRes.data : [];
            const mappedMistakes = mistakes.map(m => ({
                id: m.id,
                course_code: m.course_code || 'REVIEW',
                label: 'Weak Spot',
                isMistake: true,
                front: m.front,
                back: m.back,
                ref: m.reference_info || 'Mistake Vault'
            }));

            const mappedStarters = starters
                .filter(s => !course || String(s.course_code || '').toUpperCase().replace(/\s+/g, '_') === course.toUpperCase().replace(/\s+/g, '_'))
                .sort(() => Math.random() - 0.5)
                .map(s => ({
                    id: s.id,
                    course_code: s.course_code || 'STUDY',
                    label: 'Quick Recall',
                    isMistake: false,
                    front: s.front,
                    back: s.back,
                    ref: s.ref_page ? `Book p.${s.ref_page}` : (s.chapter_title || 'Starter Card')
                }));

            if (mappedMistakes.length > 0) {
                const combined = [...mappedMistakes.slice(0, 4)];
                for (const sc of mappedStarters) {
                    if (combined.length >= 4) break;
                    if (!combined.some(x => x.id === sc.id)) combined.push(sc);
                }
                setBaitCards(combined);
                setBaitMode('weak');
            } else {
                setBaitCards(mappedStarters.slice(0, 4));
                setBaitMode('starter');
            }
            setBaitIndex(0);
            setBaitFlipped(false);
        } catch (err) {
            console.error('[Discover] Failed to load hub:', err);
            setFetchError(true);
        } finally {
            setLoading(false);
            setRefreshing(false);
        }
    }, [userId]);

    useEffect(() => {
        loadDiscoverData({ course: selectedCourse });
    }, [loadDiscoverData, selectedCourse]);

    // Deep-link scroll resolver from Home tab for announcements
    useEffect(() => {
        if (routePayload?.action === 'open_explore_item') {
            const targetId = routePayload.target_id;
            if (targetId) {
                setActivePill('updates');
                setTimeout(() => {
                    const el = document.getElementById(`feed-item-${targetId}`);
                    if (el) {
                        el.scrollIntoView({ behavior: 'smooth', block: 'center' });
                        el.classList.add('dv-highlight');
                        setTimeout(() => el.classList.remove('dv-highlight'), 2400);
                    }
                    clearRoutePayload?.();
                }, 260);
            } else {
                clearRoutePayload?.();
            }
        }
    }, [routePayload, clearRoutePayload, events.length]);

    const handleOpenImage = (imageUrl) => {
        if (!imageUrl) return;
        setFullscreenGallery({
            items: [{ url: proxyUrl(imageUrl), type: 'image/jpeg' }],
            index: 0
        });
    };

    const handleDismissEvent = (ev) => {
        if (!ev?.id || !isEventDismissible(ev)) return;
        setDismissedIds(prev => {
            const next = new Set(prev);
            next.add(ev.id);
            try {
                localStorage.setItem(DISMISSED_KEY, JSON.stringify(Array.from(next).slice(-60)));
            } catch (e) {}
            return next;
        });
        showToast(t('discover_notice_dismissed', 'Notice dismissed'));
    };

    const handleRestoreDismissed = () => {
        setDismissedIds(new Set());
        try { localStorage.removeItem(DISMISSED_KEY); } catch (e) {}
        showToast(t('discover_notices_restored', 'Dismissed updates restored'));
    };

    const handleEventAction = (event) => {
        if (!event) return;
        if (event.action_type === 'html_room' && event.html_content) {
            setActiveHtmlRoom(event.html_content);
        } else if (event.action_type === 'external_link' && event.external_url) {
            window.open(event.external_url, '_blank', 'noopener,noreferrer');
        } else if (event.action_type === 'app_route' && event.app_route) {
            const route = typeof event.app_route === 'string'
                ? { tab: event.app_route }
                : event.app_route;
            if (route.tab === 'miron_studio') {
                window.dispatchEvent(new CustomEvent('miron:open-live-session', { detail: route.payload || {} }));
            } else if (route.tab) {
                window.dispatchEvent(new CustomEvent('navigate-tab', { detail: route }));
            }
        }
    };

    const handleOpenStudyItem = (item) => {
        if (!item) return;
        recordActivity(item);
        const dl = item.deep_link || {};
        const action = dl.action || '';

        if (action === 'play_micro' || action === 'play_book_audio' || item.item_type === 'micro_episode' || item.item_type === 'book_audio_section') {
            window.dispatchEvent(new CustomEvent('miron:open-live-session', {
                detail: { item }
            }));
            return;
        }

        if (action === 'open_amharic_note' || item.item_type === 'amharic_note') {
            setActiveInlineResource({
                type: 'amharic_note',
                courseCode: dl.course_code || item.course_code,
                chapterNum: Number(dl.chapter_num || item.chapter_num || 1),
                chapterTitle: dl.chapter_title || item.chapter_title || '',
                pageNumber: Number(dl.page_number || 1)
            });
            return;
        }

        if (action === 'open_cheat_sheet' || item.item_type === 'cheat_sheet') {
            setActiveInlineResource({
                type: 'cheat_sheet',
                courseCode: dl.course_code || item.course_code,
                chapterNum: Number(dl.chapter_num || item.chapter_num || 1),
                chapterTitle: dl.chapter_title || item.chapter_title || '',
                pageNumber: Number(dl.page_number || 1)
            });
            return;
        }

        if (action === 'open_flashcards' || item.item_type === 'flashcard_group') {
            setActiveInlineResource({
                type: 'flashcards',
                courseCode: dl.course_code || item.course_code,
                title: dl.chapter_title || item.chapter_title || String(dl.course_code || item.course_code || '').replace(/_/g, ' ')
            });
            return;
        }
    };

    const handleRateBaitCard = (difficulty) => {
        const current = baitCards[baitIndex];
        if (current?.id) {
            supabase.rpc('record_flashcard_reviews_batch', {
                p_reviews: [{
                    card_id: current.id,
                    card_type: current.isMistake ? 'mistake' : 'course',
                    difficulty,
                    reviewed_at: new Date().toISOString()
                }]
            }).then(() => {}).catch(() => {});
        }
        setBaitFlipped(false);
        setBaitIndex(prev => prev + 1);
        showToast(difficulty === 'easy' ? 'Locked in!' : difficulty === 'good' ? 'Nice recall!' : 'Queued to revisit');
    };

    const markThumbBroken = (key) => {
        setBrokenThumbs(prev => {
            if (prev.has(key)) return prev;
            const next = new Set(prev);
            next.add(key);
            return next;
        });
    };

    // Derived lanes
    const pinnedEvents = useMemo(() => {
        return events.filter(ev => isPinnedEvent(ev) && (!isEventDismissible(ev) || !dismissedIds.has(ev.id)));
    }, [events, dismissedIds]);

    const riverEvents = useMemo(() => {
        return events.filter(ev => !isPinnedEvent(ev) && (!isEventDismissible(ev) || !dismissedIds.has(ev.id)));
    }, [events, dismissedIds]);

    const hiddenDismissedCount = useMemo(() => {
        return events.filter(ev => isEventDismissible(ev) && dismissedIds.has(ev.id)).length;
    }, [events, dismissedIds]);

    const availableCourses = useMemo(() => {
        const set = new Set();
        studyItems.forEach(it => {
            if (it?.course_code) set.add(it.course_code);
        });
        weaknesses.forEach(w => {
            if (w?.course_code) set.add(w.course_code.toUpperCase().replace(/\s+/g, '_'));
        });
        return Array.from(set).slice(0, 8);
    }, [studyItems, weaknesses]);

    // Build unified calm vertical stream according to active pill
    const riverEntries = useMemo(() => {
        const list = [];
        const episodesAndAudio = studyItems.filter(i => i.item_type === 'micro_episode' || i.item_type === 'book_audio_section');
        const notesAndSheets = studyItems.filter(i => i.item_type === 'amharic_note' || i.item_type === 'cheat_sheet');
        const flashcardGroups = studyItems.filter(i => i.item_type === 'flashcard_group');

        if (activePill === 'updates') {
            const ordered = [...events].sort((a, b) => Number(b.weight ?? 10) - Number(a.weight ?? 10));
            ordered.forEach(ev => list.push({ kind: 'event', key: `ev-${ev.id}`, data: ev }));
            return list;
        }

        if (activePill === 'lessons') {
            episodesAndAudio.forEach((it, idx) => {
                list.push({ kind: 'study', key: `st-${it.id}`, data: it, isHeroVideo: idx === 0 && it.item_type === 'micro_episode' });
            });
            return list;
        }

        if (activePill === 'notes') {
            notesAndSheets.forEach(it => {
                list.push({ kind: 'study', key: `st-${it.id}`, data: it });
            });
            return list;
        }

        if (activePill === 'recall') {
            if (baitCards.length > 0) {
                list.push({ kind: 'bait', key: 'recall-bait' });
            }
            flashcardGroups.forEach(it => {
                list.push({ kind: 'study', key: `st-${it.id}`, data: it });
            });
            list.push({ kind: 'exam_shortcut', key: 'exam-shortcut' });
            return list;
        }

        // 'all' — One Calm Single River (interleaves 1 hero video, bait stack, 1 grouped notes bundle, then diverse stream + in-river drops)
        let heroPlaced = false;
        let bundlePlaced = false;
        let baitPlaced = false;
        let eventCursor = 0;

        const bundlePool = notesAndSheets.slice(0, 5);
        const bundledIds = bundlePool.length >= 2 ? new Set(bundlePool.map(b => b.id)) : new Set();

        const firstMicro = episodesAndAudio.find(i => i.item_type === 'micro_episode');
        if (firstMicro) {
            list.push({ kind: 'study', key: `st-${firstMicro.id}`, data: firstMicro, isHeroVideo: true });
            heroPlaced = true;
        }

        if (baitCards.length > 0) {
            list.push({ kind: 'bait', key: 'recall-bait' });
            baitPlaced = true;
        }

        if (bundledIds.size >= 2) {
            list.push({ kind: 'notes_bundle', key: 'notes-bundle', items: bundlePool });
            bundlePlaced = true;
        }

        let riverCount = 0;
        for (const item of studyItems) {
            if (heroPlaced && firstMicro && item.id === firstMicro.id) continue;
            if (bundlePlaced && bundledIds.has(item.id)) continue;

            // Weave 1 curated in-river update every 4 study cards
            if (riverCount > 0 && riverCount % 4 === 0 && eventCursor < riverEvents.length) {
                const ev = riverEvents[eventCursor++];
                list.push({ kind: 'event', key: `ev-${ev.id}`, data: ev });
            }

            list.push({ kind: 'study', key: `st-${item.id}`, data: item });
            riverCount++;
        }

        // If feed is super short, still show any remaining curated river updates
        while (eventCursor < riverEvents.length) {
            const ev = riverEvents[eventCursor++];
            list.push({ kind: 'event', key: `ev-${ev.id}`, data: ev });
        }

        // Safety fallback if DB only had bait cards
        if (!baitPlaced && baitCards.length > 0) {
            list.push({ kind: 'bait', key: 'recall-bait' });
        }

        return list;
    }, [activePill, studyItems, events, riverEvents, baitCards]);

    const handlePinnedScroll = () => {
        const el = pinnedTrackRef.current;
        if (!el || el.clientWidth <= 0) return;
        const idx = Math.round(el.scrollLeft / el.clientWidth);
        setPinnedDotIdx(idx);
    };

    // --- CARD RENDERERS (ONLY 4 UNIFIED SHAPES) ---
    const renderEventCard = (ev, isPinned = false) => {
        const dismissible = isEventDismissible(ev);
        const tagText = ev.tag_text || t('announcement_campus', 'Campus Update');
        const accent = ev.tag_color || (isPinned ? '#fbbf24' : '#818cf8');
        const btnColor = ev.button_color || ev.tag_color || '#42d7b8';
        const imgSrc = ev.image_url ? proxyUrl(ev.image_url) : '';
        const hasValidImg = imgSrc && !brokenThumbs.has(`ev-${ev.id}`);

        return (
            <article
                key={`${isPinned ? 'pin' : 'rv'}-${ev.id}`}
                id={`feed-item-${ev.id}`}
                className={`dv-card dv-event-card ${isPinned ? 'is-pinned' : 'is-river'}`}
                style={{ '--ev-accent': accent }}
                onClick={() => handleEventAction(ev)}
            >
                {isPinned && dismissible && (
                    <button
                        type="button"
                        className="dv-dismiss-btn"
                        onClick={(e) => {
                            e.stopPropagation();
                            handleDismissEvent(ev);
                        }}
                        title={t('discover_dismiss', 'Dismiss')}
                    >
                        <i className="fas fa-times"></i>
                    </button>
                )}
                {isPinned && !dismissible && (
                    <span className="dv-pin-mark" title={t('discover_pinned', 'Pinned update')}>
                        <i className="fas fa-thumbtack"></i>
                    </span>
                )}

                {hasValidImg && (
                    <img
                        src={imgSrc}
                        alt={ev.title}
                        className="dv-event-img"
                        loading="lazy"
                        onError={() => markThumbBroken(`ev-${ev.id}`)}
                        onClick={(e) => {
                            e.stopPropagation();
                            handleOpenImage(ev.image_url);
                        }}
                    />
                )}

                <div className="dv-event-body">
                    <div className="dv-card-top">
                        <span className="dv-chip" style={{ color: accent, background: `${accent}20` }}>
                            <i className={`fas ${isPinned ? 'fa-bullhorn' : 'fa-sparkles'}`}></i>
                            {tagText}
                        </span>
                        <span className={`dv-meta ${isPinned ? 'has-corner-ico' : ''}`}>
                            {formatRelativeDate(ev.created_at)}
                        </span>
                    </div>

                    <h3 className="dv-event-title">{ev.title}</h3>
                    {ev.body && <p className="dv-event-desc">{ev.body}</p>}

                    {ev.button_text && (
                        <button
                            type="button"
                            className="dv-cta-btn"
                            style={{ background: btnColor }}
                            onClick={(e) => {
                                e.stopPropagation();
                                handleEventAction(ev);
                            }}
                        >
                            <span>{ev.button_text}</span>
                            <i className="fas fa-arrow-right"></i>
                        </button>
                    )}
                </div>
            </article>
        );
    };

    const renderNoteCard = (item, inBundle = false) => {
        const isAmharic = item.item_type === 'amharic_note';
        const courseLabel = String(item.course_code || '').replace(/_/g, ' ');
        const sub = cleanSubtitle(item);

        return (
            <button
                key={`${inBundle ? 'bdl' : 'st'}-${item.id}`}
                type="button"
                className={`dv-card dv-note-card ${isAmharic ? 'is-amharic' : 'is-sheet'} ${inBundle ? 'is-in-bundle' : ''}`}
                onClick={() => handleOpenStudyItem(item)}
            >
                {isAmharic && <span className="dv-geez-mark" aria-hidden="true">ሀ</span>}
                <div className="dv-card-top">
                    <span className={`dv-chip ${isAmharic ? 'gold' : 'indigo'}`}>
                        <i className={`fas ${isAmharic ? 'fa-book-open' : 'fa-bolt'}`}></i>
                        {isAmharic ? 'አማርኛ Note' : 'Cheat Sheet'}
                    </span>
                    {item.is_locked ? (
                        <span className="dv-meta is-gold"><i className="fas fa-crown"></i> Gold</span>
                    ) : item.is_completed ? (
                        <span className="dv-meta is-teal">Done ✓</span>
                    ) : (
                        <span className="dv-meta is-teal">FREE</span>
                    )}
                </div>
                <h3 className="dv-note-title">{item.title}</h3>
                {sub && <p className="dv-note-sub">{sub}</p>}
                <div className="dv-note-foot">
                    <span>{courseLabel}{item.chapter_num ? ` • Ch ${item.chapter_num}` : ''}</span>
                    <span>{isAmharic ? 'Read →' : 'Open →'}</span>
                </div>
            </button>
        );
    };

    const renderStudyCard = (item, isHeroVideo = false) => {
        if (item.item_type === 'amharic_note' || item.item_type === 'cheat_sheet') {
            return renderNoteCard(item, false);
        }

        const isMicro = item.item_type === 'micro_episode';
        const isAudio = item.item_type === 'book_audio_section';
        const isFlash = item.item_type === 'flashcard_group';
        const imgSrc = item.thumbnail_url ? proxyUrl(item.thumbnail_url) : '';
        const hasValidImg = imgSrc && !brokenThumbs.has(`st-${item.id}`);
        const pct = Math.min(100, Math.max(0, Number(item.progress_pct || 0)));
        const dur = formatDuration(item.duration_seconds);
        const courseLabel = String(item.course_code || '').replace(/_/g, ' ');
        const sub = cleanSubtitle(item);

        // Hero Video Card (Top slot only in For You / Lessons)
        if (isMicro && isHeroVideo) {
            return (
                <button
                    key={`hero-${item.id}`}
                    type="button"
                    className="dv-card dv-hero-video"
                    onClick={() => handleOpenStudyItem(item)}
                >
                    <div className={`dv-hero-media ${hasValidImg ? '' : 'is-fallback'}`}>
                        {hasValidImg ? (
                            <img
                                src={imgSrc}
                                alt={item.title}
                                loading="lazy"
                                onError={() => markThumbBroken(`st-${item.id}`)}
                            />
                        ) : (
                            <i className="fas fa-film dv-hero-fallback-ico"></i>
                        )}
                        <span className="dv-play-orb"><i className="fas fa-play"></i></span>
                        {dur && <span className="dv-dur-pill">{dur}</span>}
                        {pct > 0 && (
                            <div className="dv-prog-line">
                                <span style={{ width: `${pct}%` }}></span>
                            </div>
                        )}
                    </div>
                    <div className="dv-hero-body">
                        <div className="dv-card-top">
                            <span className={`dv-chip ${item.is_weak_spot ? 'coral' : 'teal'}`}>
                                <i className="fas fa-film"></i>
                                {item.is_weak_spot ? 'Weak Spot' : pct >= 5 && !item.is_completed ? 'Resume' : 'Episode'}
                            </span>
                            <span className="dv-meta">{courseLabel}</span>
                        </div>
                        <h3>{item.title}</h3>
                        {sub && <p>{sub}</p>}
                    </div>
                </button>
            );
        }

        // Compact horizontal card on phone + desktop for Episodes, Audio Deep Dives, and Flashcard Decks
        const icon = isMicro ? 'fa-film' : isAudio ? 'fa-headphones' : 'fa-layer-group';
        const tone = isMicro ? 'teal' : isAudio ? 'sky' : 'coral';
        const typeLabel = isMicro ? 'Episode' : isAudio ? 'Deep Dive' : 'Flashcards';

        return (
            <button
                key={`row-${item.id}`}
                type="button"
                className={`dv-card dv-row-card is-${tone}`}
                onClick={() => handleOpenStudyItem(item)}
            >
                <div className={`dv-row-thumb is-${tone}`}>
                    {hasValidImg ? (
                        <img
                            src={imgSrc}
                            alt={item.title}
                            loading="lazy"
                            onError={() => markThumbBroken(`st-${item.id}`)}
                        />
                    ) : (
                        <i className={`fas ${icon}`}></i>
                    )}
                    {dur && <span className="dv-row-dur">{dur}</span>}
                    {pct > 0 && (
                        <div className="dv-prog-line">
                            <span style={{ width: `${pct}%` }}></span>
                        </div>
                    )}
                </div>

                <div className="dv-row-body">
                    <div className="dv-row-badges">
                        <span className={`dv-chip ${tone}`}>{typeLabel}</span>
                        {item.is_weak_spot && <span className="dv-chip coral">Weak Spot</span>}
                        {!item.is_weak_spot && pct >= 5 && !item.is_completed && <span className="dv-chip neutral">Resume</span>}
                        {item.is_completed && <span className="dv-meta is-teal">Done ✓</span>}
                        {item.is_locked && <span className="dv-meta is-gold"><i className="fas fa-crown"></i></span>}
                    </div>
                    <h3 className="dv-row-title">{item.title}</h3>
                    <div className="dv-row-sub">
                        {courseLabel}{sub && sub !== courseLabel ? ` • ${sub}` : ''}
                    </div>
                </div>

                <i className="fas fa-chevron-right dv-row-chev"></i>
            </button>
        );
    };

    const renderBaitStack = () => {
        if (baitCards.length === 0) return null;
        const isDone = baitIndex >= baitCards.length;

        if (isDone) {
            return (
                <div className="dv-card dv-bait-done">
                    <i className="fas fa-circle-check"></i>
                    <div>
                        <h3>{t('discover_bait_done_title', `${baitCards.length} cards refreshed`)}</h3>
                        <p>{baitMode === 'weak' ? 'Synced to your spaced repetition schedule.' : 'Nice warm-up! Keep exploring or open your full deck.'}</p>
                    </div>
                    <div className="dv-bait-done-actions">
                        <button
                            type="button"
                            className="dv-fc-btn good"
                            onClick={() => { setBaitIndex(0); setBaitFlipped(false); }}
                        >
                            Replay
                        </button>
                        <button
                            type="button"
                            className="dv-fc-btn easy"
                            onClick={() => window.dispatchEvent(new CustomEvent('navigate-tab', { detail: { tab: 'study', payload: { action: 'open_flashcards' } } }))}
                        >
                            Full Deck →
                        </button>
                    </div>
                </div>
            );
        }

        const c = baitCards[baitIndex];
        const isWeakCard = Boolean(c.isMistake);

        return (
            <div className="dv-bait-wrap">
                {baitIndex + 1 < baitCards.length && <div className="dv-fc-peek" aria-hidden="true"></div>}
                <div
                    className={`dv-fc-card ${baitFlipped ? 'is-flipped' : ''}`}
                    onClick={() => setBaitFlipped(prev => !prev)}
                >
                    <div className={`dv-fc-face front ${isWeakCard ? 'is-weak' : 'is-starter'}`}>
                        <div className="dv-card-top">
                            <span className={`dv-chip ${isWeakCard ? 'coral' : 'teal'}`}>
                                <i className={`fas ${isWeakCard ? 'fa-bullseye' : 'fa-bolt'}`}></i>
                                {c.label}
                            </span>
                            <span className="dv-meta">
                                {String(c.course_code || '').replace(/_/g, ' ')} • {baitIndex + 1}/{baitCards.length}
                            </span>
                        </div>
                        <div
                            className="dv-fc-q"
                            dangerouslySetInnerHTML={{ __html: sanitizeCardHtml(c.front) }}
                        />
                        <div className="dv-fc-hint">
                            <i className="fas fa-rotate"></i> {t('flashcards_tap_reveal', 'Tap to flip answer')}
                        </div>
                    </div>

                    <div className="dv-fc-face back">
                        <div className="dv-card-top">
                            <span className="dv-chip teal">Answer</span>
                            <span className="dv-meta">{c.ref}</span>
                        </div>
                        <div
                            className="dv-fc-a"
                            dangerouslySetInnerHTML={{ __html: sanitizeCardHtml(c.back) }}
                        />
                        <div className="dv-fc-btns" onClick={(e) => e.stopPropagation()}>
                            <button type="button" className="dv-fc-btn hard" onClick={() => handleRateBaitCard('hard')}>Hard</button>
                            <button type="button" className="dv-fc-btn good" onClick={() => handleRateBaitCard('good')}>Good</button>
                            <button type="button" className="dv-fc-btn easy" onClick={() => handleRateBaitCard('easy')}>Easy</button>
                        </div>
                    </div>
                </div>
            </div>
        );
    };

    const renderEmptyState = () => {
        const copyMap = {
            updates: {
                icon: 'fa-bullhorn',
                title: t('discover_empty_updates', 'No campus updates right now'),
                desc: t('discover_empty_updates_desc', 'Only verified student announcements, new drops, and LinkUp tools appear here.')
            },
            lessons: {
                icon: 'fa-film',
                title: t('discover_empty_lessons', 'No lessons found yet'),
                desc: t('discover_empty_lessons_desc', 'New visual episodes and audio deep dives will appear here automatically.')
            },
            notes: {
                icon: 'fa-book-open',
                title: t('discover_empty_notes', 'No notes or cheat sheets yet'),
                desc: t('discover_empty_notes_desc', 'Browse the Study Hub or try clearing the course filter.')
            },
            recall: {
                icon: 'fa-layer-group',
                title: t('discover_empty_recall', 'Ready for your first drill?'),
                desc: t('discover_empty_recall_desc', 'Take a practice exam or flip a deck in Study Hub to unlock weak-spot flashcards here.')
            },
            all: {
                icon: 'fa-compass',
                title: t('discover_empty_all', 'Nothing queued yet'),
                desc: t('discover_empty_all_desc', 'Pull fresh study picks or jump straight into your Study Hub library.')
            }
        };
        const cfg = copyMap[activePill] || copyMap.all;

        return (
            <div className="dv-empty">
                <div className="dv-empty-ico"><i className={`fas ${cfg.icon}`}></i></div>
                <h3>{cfg.title}</h3>
                <p>{cfg.desc}</p>
                <div className="dv-empty-actions">
                    {selectedCourse && (
                        <button type="button" className="dv-ghost-btn" onClick={() => setSelectedCourse('')}>
                            Clear Course Filter
                        </button>
                    )}
                    {activePill === 'updates' && hiddenDismissedCount > 0 && (
                        <button type="button" className="dv-ghost-btn" onClick={handleRestoreDismissed}>
                            Show Dismissed ({hiddenDismissedCount})
                        </button>
                    )}
                    <button
                        type="button"
                        className="dv-cta-btn teal-solid"
                        onClick={() => activePill === 'all' ? loadDiscoverData({ course: selectedCourse, isRefresh: true }) : window.dispatchEvent(new CustomEvent('navigate-tab', { detail: { tab: 'study' } }))}
                    >
                        {activePill === 'all' ? 'Refresh Feed' : 'Open Study Hub'}
                    </button>
                </div>
            </div>
        );
    };

    const showPinnedSlot = (activePill === 'all' || activePill === 'updates') && pinnedEvents.length > 0 && activePill !== 'updates';

    return (
        <div className="tab-content active" id="discover-content">
            <header className="dv-topbar">
                <div className="dv-top-row">
                    <h1 className="dv-title">{t('discover_title', 'Discover')}</h1>
                    <div className="dv-header-actions">
                        <button
                            type="button"
                            className="header-miron-btn"
                            onClick={() => shell.openMiron()}
                            title="Chat with Miron AI"
                        >
                            <img src="https://linkup-gateway.getyeteklu2.workers.dev/storage/v1/object/public/avatars/Miron/20260706_101739.png" alt="Miron" className="header-miron-avatar" />
                            <span className="header-miron-pulse"></span>
                        </button>
                        <button type="button" className="icon-button notification-btn" onClick={onOpenActivity}>
                            <i className="fas fa-bell"></i>
                            {unreadCount > 0 && <span className="notification-badge">{unreadCount > 9 ? '9+' : unreadCount}</span>}
                        </button>
                        <img
                            src={user?.avatar_url || `https://ui-avatars.com/api/?name=${encodeURIComponent(user?.full_name || 'Scholar')}&background=1e1e1e&color=42d7b8`}
                            alt="Profile"
                            className="profile-avatar dv-avatar"
                            onClick={() => window.dispatchEvent(new CustomEvent('navigate-tab', { detail: { tab: 'profile' } }))}
                        />
                    </div>
                </div>

                <nav className="dv-pills" aria-label="Discover filters">
                    {PILLS.map(p => (
                        <button
                            key={p.key}
                            type="button"
                            className={`dv-pill ${activePill === p.key ? 'active' : ''}`}
                            onClick={() => setActivePill(p.key)}
                        >
                            {p.label}
                        </button>
                    ))}
                    {selectedCourse && (
                        <button
                            type="button"
                            className="dv-pill is-course-clear"
                            onClick={() => setSelectedCourse('')}
                            title="Clear course filter"
                        >
                            {selectedCourse.replace(/_/g, ' ')} <i className="fas fa-times"></i>
                        </button>
                    )}
                </nav>
            </header>

            <div className="dv-scroll-shell">
                <div className="dv-layout">
                    <main className="dv-river">
                        {fetchError && (
                            <div className="dv-error-banner">
                                <span><i className="fas fa-wifi-slash"></i> Could not refresh feed right now.</span>
                                <button type="button" onClick={() => loadDiscoverData({ course: selectedCourse, isRefresh: true })}>
                                    Retry
                                </button>
                            </div>
                        )}

                        {loading ? (
                            <div className="dv-skeleton-stack">
                                <div className="dv-sk dv-sk-hero"></div>
                                <div className="dv-sk dv-sk-bait"></div>
                                <div className="dv-sk dv-sk-row"></div>
                                <div className="dv-sk dv-sk-row"></div>
                            </div>
                        ) : (
                            <>
                                {/* SLOT #1: COMPACT PINNED UPDATES CAROUSEL (Collapses to 0px when empty) */}
                                {showPinnedSlot && (
                                    <div className="dv-pinned-slot">
                                        <div
                                            className="dv-pinned-track"
                                            ref={pinnedTrackRef}
                                            onScroll={handlePinnedScroll}
                                        >
                                            {pinnedEvents.map(ev => renderEventCard(ev, true))}
                                        </div>
                                        {pinnedEvents.length > 1 && (
                                            <div className="dv-dots">
                                                {pinnedEvents.map((ev, i) => (
                                                    <span key={ev.id} className={i === pinnedDotIdx ? 'on' : ''}></span>
                                                ))}
                                            </div>
                                        )}
                                    </div>
                                )}

                                {/* RIVER ENTRIES */}
                                {riverEntries.length > 0 ? (
                                    riverEntries.map(entry => {
                                        if (entry.kind === 'bait') {
                                            return <React.Fragment key={entry.key}>{renderBaitStack()}</React.Fragment>;
                                        }
                                        if (entry.kind === 'notes_bundle') {
                                            return (
                                                <section key={entry.key} className="dv-bundle">
                                                    <div className="dv-bundle-head">
                                                        <span><i className="fas fa-layer-group"></i> Study Sheets &amp; Amharic Notes</span>
                                                        <span className="dv-meta">Swipe →</span>
                                                    </div>
                                                    <div className="dv-bundle-track">
                                                        {entry.items.map(it => renderNoteCard(it, true))}
                                                    </div>
                                                </section>
                                            );
                                        }
                                        if (entry.kind === 'event') {
                                            return renderEventCard(entry.data, false);
                                        }
                                        if (entry.kind === 'exam_shortcut') {
                                            return (
                                                <button
                                                    key={entry.key}
                                                    type="button"
                                                    className="dv-card dv-exam-shortcut"
                                                    onClick={() => window.dispatchEvent(new CustomEvent('navigate-tab', { detail: { tab: 'study', payload: { action: 'open_exams' } } }))}
                                                >
                                                    <div className="dv-row-thumb is-gold"><i className="fas fa-file-signature"></i></div>
                                                    <div className="dv-row-body">
                                                        <div className="dv-row-badges"><span className="dv-chip gold">Exams</span></div>
                                                        <h3 className="dv-row-title">Practice Past University Exams</h3>
                                                        <div className="dv-row-sub">Missed answers auto-feed your Mistake Vault</div>
                                                    </div>
                                                    <i className="fas fa-chevron-right dv-row-chev"></i>
                                                </button>
                                            );
                                        }
                                        return renderStudyCard(entry.data, entry.isHeroVideo);
                                    })
                                ) : (
                                    !showPinnedSlot && renderEmptyState()
                                )}

                                {/* Subtle Restore Control when updates were dismissed */}
                                {activePill === 'updates' && hiddenDismissedCount > 0 && riverEntries.length > 0 && (
                                    <button type="button" className="dv-restore-link" onClick={handleRestoreDismissed}>
                                        Show {hiddenDismissedCount} dismissed update{hiddenDismissedCount > 1 ? 's' : ''}
                                    </button>
                                )}

                                {!fetchError && riverEntries.length > 0 && (
                                    <div className="dv-river-foot">
                                        <button
                                            type="button"
                                            className="dv-ghost-btn"
                                            onClick={() => loadDiscoverData({ course: selectedCourse, isRefresh: true })}
                                            disabled={refreshing}
                                        >
                                            <i className={`fas fa-rotate-right ${refreshing ? 'fa-spin' : ''}`}></i>
                                            {refreshing ? 'Refreshing...' : 'Refresh Picks'}
                                        </button>
                                    </div>
                                )}
                            </>
                        )}
                    </main>

                    {/* ULTRA-LIGHT DESKTOP SIDEBAR */}
                    <aside className="dv-sidebar">
                        <div className="dv-side-card">
                            <h4><i className="fas fa-bullseye" style={{ color: '#ff5f5f' }}></i> Weak Spots</h4>
                            {weaknesses.length > 0 ? (
                                weaknesses.map((w, idx) => (
                                    <button
                                        key={`${w.course_code}-${w.topic_tag}-${idx}`}
                                        type="button"
                                        className="dv-weak-row"
                                        onClick={() => {
                                            const norm = String(w.course_code || '').toUpperCase().replace(/\s+/g, '_');
                                            setSelectedCourse(norm);
                                            setActivePill('recall');
                                        }}
                                    >
                                        <div className="dv-weak-left">
                                            <span className="dv-weak-topic">{w.topic_tag || 'Core Concept'}</span>
                                            <span className="dv-meta">{String(w.course_code || '').replace(/_/g, ' ')}</span>
                                        </div>
                                        <span className="dv-chip coral">{Math.round(Number(w.accuracy_percentage || 0))}%</span>
                                    </button>
                                ))
                            ) : (
                                <p className="dv-side-empty">
                                    No weak spots flagged yet. Complete a quick exam drill to unlock personalized rescue picks.
                                </p>
                            )}
                        </div>

                        {availableCourses.length > 0 && (
                            <div className="dv-side-card">
                                <h4><i className="fas fa-graduation-cap" style={{ color: 'var(--accent-teal)' }}></i> Filter by Course</h4>
                                <div className="dv-course-chips">
                                    {availableCourses.map(code => (
                                        <button
                                            key={code}
                                            type="button"
                                            className={`dv-sc-chip ${selectedCourse === code ? 'active' : ''}`}
                                            onClick={() => setSelectedCourse(prev => prev === code ? '' : code)}
                                        >
                                            {code.replace(/_/g, ' ')}
                                        </button>
                                    ))}
                                </div>
                            </div>
                        )}

                        <div className="dv-side-card">
                            <h4><i className="fas fa-bullhorn" style={{ color: '#fbbf24' }}></i> Curated Dispatch</h4>
                            <p className="dv-side-empty" style={{ marginBottom: '10px' }}>
                                Zero spam. Only verified campus updates, new episode drops, and LinkUp tools built for students.
                            </p>
                            <a
                                href="https://t.me/linkupregistrationbot"
                                target="_blank"
                                rel="noopener noreferrer"
                                className="dv-dispatch-link"
                            >
                                <i className="fab fa-telegram-plane"></i> Submit Verified Tip
                            </a>
                        </div>
                    </aside>
                </div>
            </div>

            {/* Embedded HTML Room Sandbox Modal (Announcements) */}
            {activeHtmlRoom && (
                <div className="sandbox-modal-overlay">
                    <header className="sandbox-modal-header">
                        <button type="button" className="icon-button" onClick={() => setActiveHtmlRoom(null)}>
                            <i className="fas fa-chevron-left"></i>
                        </button>
                        <span className="sandbox-modal-title">{t('announcement_campus', 'Campus Announcement')}</span>
                    </header>
                    <iframe
                        srcDoc={activeHtmlRoom}
                        sandbox="allow-scripts allow-forms"
                        className="sandbox-iframe"
                        title="Announcement Detail"
                    />
                </div>
            )}

            {/* Inline Study Resource Viewer (Amharic Notes / Cheat Sheets / Flashcards) */}
            {activeInlineResource && (
                <div className="dv-inline-portal">
                    <Suspense fallback={
                        <div className="dv-inline-loader">
                            <i className="fas fa-circle-notch fa-spin fa-2x"></i>
                        </div>
                    }>
                        {activeInlineResource.type === 'amharic_note' && (
                            <CheatSheetViewer
                                courseCode={activeInlineResource.courseCode}
                                chapterNum={activeInlineResource.chapterNum}
                                chapterTitle={activeInlineResource.chapterTitle}
                                initialPageNumber={activeInlineResource.pageNumber}
                                rpcs={AM_NOTE_RPCS}
                                cacheNamespace="am"
                                modeLabel="Amharic Notes"
                                personalize={true}
                                onClose={() => setActiveInlineResource(null)}
                            />
                        )}
                        {activeInlineResource.type === 'cheat_sheet' && (
                            <CheatSheetViewer
                                courseCode={activeInlineResource.courseCode}
                                chapterNum={activeInlineResource.chapterNum}
                                chapterTitle={activeInlineResource.chapterTitle}
                                initialPageNumber={activeInlineResource.pageNumber}
                                onClose={() => setActiveInlineResource(null)}
                            />
                        )}
                        {activeInlineResource.type === 'flashcards' && (
                            <FlashcardArena
                                deck={{
                                    course_code: activeInlineResource.courseCode,
                                    title: activeInlineResource.title
                                }}
                                onClose={() => setActiveInlineResource(null)}
                            />
                        )}
                    </Suspense>
                </div>
            )}

            {fullscreenGallery && (
                <FullscreenMediaGallery
                    fullscreenGallery={fullscreenGallery}
                    setFullscreenGallery={setFullscreenGallery}
                />
            )}

            {toastMsg && <div className="dv-toast">{toastMsg}</div>}
        </div>
    );
};

export default Discover;