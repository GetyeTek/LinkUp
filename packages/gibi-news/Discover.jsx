import React, { useState, useEffect, useRef, useMemo, useCallback, Suspense } from 'react';
import { supabase, usePlatform, FullscreenMediaGallery, CourseSetupGrid, getFriendlyCourseName, resolveThumbSrc, isCourseEnrolled, getEnrolledCourseKeys } from '@linkup-platform/sdk-core';
import './Discover.css';
import DiscoverSearch from './DiscoverSearch.jsx';

const CheatSheetViewer = React.lazy(() => import('../heaven-academy/components/CheatSheetViewer.jsx'));
const FlashcardArena = React.lazy(() => import('../heaven-academy/components/FlashcardArena.jsx'));
const CheatSheetPavilion = React.lazy(() => import('../heaven-academy/components/CheatSheetPavilion.jsx'));
const AmharicNotesPavilion = React.lazy(() => import('../heaven-academy/components/AmharicNotesPavilion.jsx'));

const AM_NOTE_RPCS = {
    outline: 'get_amharic_note_chapter_outline',
    page: 'get_amharic_note_page'
};

const DISMISSED_KEY = 'linkup_discover_dismissed_v1';
const LAST_NOTES_MODE_KEY = 'linkup_last_notes_mode_v1';
const BOGUS_TOPIC_TAGS = new Set([
    'multiple_choice', 'true_false', 'matching', 'fill_in_the_blank',
    'short_answer', 'workout', 'reading_comprehension',
    'exam topic', 'core concept', 'general'
]);

const CAROUSEL_CAP = {
    updates: 4,
    notes: 6,
    lessons: 6
};

const PILLS = [
    { key: 'all', label: 'For You' },
    { key: 'lessons', label: 'Lessons' },
    { key: 'notes', label: 'Notes' },
    { key: 'recall', label: 'Recall' },
    { key: 'updates', label: 'Updates' }
];

const proxyUrl = (url) => resolveThumbSrc(url);

const formatDuration = (secs) => {
    const n = Math.max(0, Math.round(Number(secs) || 0));
    if (!n) return '';
    const m = Math.floor(n / 60);
    const s = n % 60;
    return `${m}:${s < 10 ? '0' : ''}${s}`;
};

const cleanSubtitle = (item) => {
    const friendly = getFriendlyCourseName(item?.course_code, '');
    const codeClean = String(item?.course_code || '').replace(/_/g, ' ').trim();
    let raw = String(item?.subtitle || item?.chapter_title || '')
        .replace(/_/g, ' ')
        .replace(/\s*•\s*Ep\s*\d+\b/gi, '')
        .replace(/\bEp\s*\d+\s*•?\s*/gi, '')
        .trim();
    if (codeClean && friendly && raw.toUpperCase() === codeClean.toUpperCase()) raw = friendly;
    return raw || friendly || codeClean;
};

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

const getSavedNotesMode = () => {
    try {
        const saved = localStorage.getItem(LAST_NOTES_MODE_KEY);
        if (saved === 'amharic_notes' || saved === 'cheat_sheets') return saved;
    } catch (e) {}
    return 'cheat_sheets';
};

const setSavedNotesMode = (mode) => {
    try { localStorage.setItem(LAST_NOTES_MODE_KEY, mode); } catch (e) {}
};

const isRecentIso = (iso) => {
    if (!iso) return false;
    const t = new Date(iso).getTime();
    return !isNaN(t) && (Date.now() - t) < 14 * 24 * 60 * 60 * 1000;
};

const Discover = () => {
    const { shell, user, sessionUser, unreadCount, routePayload, clearRoutePayload, t } = usePlatform();
    const userId = user?.id || sessionUser?.id || null;
    const onOpenActivity = shell.openActivity;

    const [activePill, setActivePill] = useState('all');
    const [notesSubFilter, setNotesSubFilter] = useState('all'); // 'all' | 'cheat_sheet' | 'amharic_note'
    const [selectedCourse, setSelectedCourse] = useState('');
    const [loading, setLoading] = useState(true);
    const [refreshing, setRefreshing] = useState(false);
    const [fetchError, setFetchError] = useState(false);

    // Core data streams
    const [events, setEvents] = useState([]);
    const [studyItems, setStudyItems] = useState([]);
    const [recentNotes, setRecentNotes] = useState([]);
    const [baitCards, setBaitCards] = useState([]);
    const [baitMode, setBaitMode] = useState('starter'); // 'weak' | 'starter'
    const [weaknesses, setWeaknesses] = useState([]);

    // Collapsible "Show more" state per block (keeps default screen crisp & disciplined)
    const [expanded, setExpanded] = useState({ updates: false, notes: false, lessons: false });
    const toggleExpand = (key) => setExpanded(prev => ({ ...prev, [key]: !prev[key] }));

    // Dismissed notices & interactive states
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
    const [activeShelfMode, setActiveShelfMode] = useState(null); // null | 'cheat_sheets' | 'amharic_notes'
    const [toastMsg, setToastMsg] = useState('');
    const [searchOpen, setSearchOpen] = useState(false);

    const updatesTrackRef = useRef(null);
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

    // Load curated events, diverse study feed, newest notes/sheets, weak spots & flashcard bait in parallel
    const loadDiscoverData = useCallback(async ({ course = '', isRefresh = false } = {}) => {
        if (isRefresh) setRefreshing(true);
        else setLoading(true);
        setFetchError(false);

        try {
            const normCourse = course ? String(course).toUpperCase().replace(/\s+/g, '_') : '';

            const eventsPromise = supabase.rpc('get_featured_events');
            const feedPromise = supabase.rpc('get_related_study_feed', {
                p_source_table: null,
                p_source_id: null,
                p_sub_key: '',
                p_course_code: normCourse || null,
                p_chapter_num: null,
                p_limit: 36
            });

            const enrolledSet = getEnrolledCourseKeys(user);
            let recentQuery = supabase
                .from('study_content_items')
                .select('id, item_type, source_table, source_id, sub_key, course_code, chapter_num, chapter_title, section_tag, title, subtitle, thumbnail_url, duration_seconds, deep_link, updated_at')
                .eq('is_active', true)
                .in('item_type', ['cheat_sheet', 'amharic_note'])
                .order('updated_at', { ascending: false })
                .limit(18);
            if (normCourse) recentQuery = recentQuery.eq('course_code', normCourse);
            else if (enrolledSet) recentQuery = recentQuery.in('course_code', Array.from(enrolledSet));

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

            const [eventsRes, feedRes, recentRes, weakRes, mistakesRes, starterRes] = await Promise.all([
                eventsPromise,
                feedPromise,
                recentQuery,
                weakPromise,
                mistakesPromise,
                starterPromise
            ]);

            if (eventsRes?.error && feedRes?.error) {
                throw new Error('Both feeds unavailable');
            }

            // 1. Curated active events (sorted by priority weight desc, then newest)
            const rawEvents = Array.isArray(eventsRes?.data) ? eventsRes.data : [];
            const validEvents = rawEvents
                .filter(ev => ev && !isEventExpired(ev))
                .sort((a, b) => (Number(b.weight ?? 10) - Number(a.weight ?? 10)) || String(b.created_at || '').localeCompare(String(a.created_at || '')));
            setEvents(validEvents);

            // 2. Diverse study items + newest notes/sheets (strictly enrolled courses)
            const feedItems = (Array.isArray(feedRes?.data?.items) ? feedRes.data.items : [])
                .filter(it => isCourseEnrolled(user, it?.course_code));
            setStudyItems(feedItems);
            const filteredRecent = (Array.isArray(recentRes?.data) ? recentRes.data : [])
                .filter(it => isCourseEnrolled(user, it?.course_code));
            setRecentNotes(filteredRecent);

            // 3. Weak topics for desktop command sidebar (strip raw question_type tags)
            const rawWeak = Array.isArray(weakRes?.data) ? weakRes.data : [];
            setWeaknesses(
                rawWeak
                    .filter(w => Number(w.accuracy_percentage) < 80)
                    .filter(w => isCourseEnrolled(user, w?.course_code))
                    .filter(w => !BOGUS_TOPIC_TAGS.has(String(w?.topic_tag || '').trim().toLowerCase()))
                    .slice(0, 3)
            );

            // 4. Honest Weak-Spot Flashcard Bait (falls back cleanly to free starter cards)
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
                .filter(s => !normCourse || String(s.course_code || '').toUpperCase().replace(/\s+/g, '_') === normCourse)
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

    const handleOpenNotesShelf = () => {
        setActiveShelfMode(getSavedNotesMode());
    };

    const handleOpenStudyItem = (item) => {
        if (!item) return;
        recordActivity(item);
        const dl = item.deep_link || {};
        const action = dl.action || '';

        if (action === 'play_micro' || action === 'play_book_audio' || item.item_type === 'micro_episode' || item.item_type === 'book_audio_section') {
            window.dispatchEvent(new CustomEvent('miron:open-live-session', { detail: { item } }));
            return;
        }

        if (action === 'open_amharic_note' || item.item_type === 'amharic_note') {
            setSavedNotesMode('amharic_notes');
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
            setSavedNotesMode('cheat_sheets');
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
                title: dl.chapter_title || item.chapter_title || getFriendlyCourseName(dl.course_code || item.course_code)
            });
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

    // === DERIVED DISCIPLINED LANES ===
    const visibleEvents = useMemo(
        () => events.filter(ev => !isEventDismissible(ev) || !dismissedIds.has(ev.id)),
        [events, dismissedIds]
    );
    const hiddenDismissedCount = useMemo(
        () => events.filter(ev => isEventDismissible(ev) && dismissedIds.has(ev.id)).length,
        [events, dismissedIds]
    );

    // Blend priority notes/sheets (weak spots, unread, lock state) + recently added rows (deduped!)
    const blendedNotesAndSheets = useMemo(() => {
        const feedById = new Map();
        const feedNotes = studyItems.filter(i => i.item_type === 'amharic_note' || i.item_type === 'cheat_sheet');
        feedNotes.forEach(it => feedById.set(it.id, it));

        const merged = [];
        const seen = new Set();
        const pushUnique = (item) => {
            if (!item?.id || seen.has(item.id)) return;
            seen.add(item.id);
            merged.push(item);
        };

        // 1. Put up to 2 weak-spot / priority notes right up front
        feedNotes.filter(n => n.is_weak_spot).slice(0, 2).forEach(pushUnique);

        // 2. Interleave the newest published Cheat Sheets & Amharic Notes (with lock state merged if known)
        const hydratedRecent = recentNotes.map(r => {
            const match = feedById.get(r.id);
            return {
                ...(match || {}),
                ...r,
                is_new: isRecentIso(r.updated_at),
                is_locked: match ? match.is_locked : null,
                is_completed: match ? match.is_completed : false,
                is_weak_spot: match ? match.is_weak_spot : false
            };
        });
        hydratedRecent.slice(0, 4).forEach(pushUnique);

        // 3. Fill with remaining priority feed notes, then remaining recent notes
        feedNotes.forEach(pushUnique);
        hydratedRecent.forEach(pushUnique);

        return merged;
    }, [studyItems, recentNotes]);

    const lessonsPool = useMemo(
        () => studyItems.filter(i => i.item_type === 'micro_episode' || i.item_type === 'book_audio_section'),
        [studyItems]
    );
    const flashcardGroups = useMemo(
        () => studyItems.filter(i => i.item_type === 'flashcard_group'),
        [studyItems]
    );

    const availableCourses = useMemo(() => {
        const set = new Set();
        const addIfEnrolled = (code) => {
            const norm = String(code || '').trim().toUpperCase().replace(/\s+/g, '_');
            if (norm && isCourseEnrolled(user, norm)) set.add(norm);
        };
        const enrolledSet = getEnrolledCourseKeys(user);
        if (enrolledSet) enrolledSet.forEach(addIfEnrolled);
        studyItems.forEach(it => addIfEnrolled(it?.course_code));
        recentNotes.forEach(it => addIfEnrolled(it?.course_code));
        weaknesses.forEach(w => addIfEnrolled(w?.course_code));
        return Array.from(set).slice(0, 8);
    }, [studyItems, recentNotes, weaknesses, user?.enrolled_courses]);

    // Slice into peeking carousel + collapsed "Show more" extras
    const updatesCarousel = visibleEvents.slice(0, CAROUSEL_CAP.updates);
    const updatesExtras = visibleEvents.slice(CAROUSEL_CAP.updates);

    const notesCarousel = blendedNotesAndSheets.slice(0, CAROUSEL_CAP.notes);
    const notesExtras = blendedNotesAndSheets.slice(CAROUSEL_CAP.notes);

    const lessonsCarousel = lessonsPool.slice(0, CAROUSEL_CAP.lessons);
    const lessonsExtras = lessonsPool.slice(CAROUSEL_CAP.lessons);

    const filteredDedicatedNotes = useMemo(() => {
        if (notesSubFilter === 'all') return blendedNotesAndSheets;
        return blendedNotesAndSheets.filter(n => n.item_type === notesSubFilter);
    }, [blendedNotesAndSheets, notesSubFilter]);

    const handleUpdatesScroll = () => {
        const el = updatesTrackRef.current;
        if (!el || el.clientWidth <= 0) return;
        const slideW = el.clientWidth * 0.85;
        const idx = Math.max(0, Math.min(updatesCarousel.length - 1, Math.round(el.scrollLeft / Math.max(1, slideW))));
        setPinnedDotIdx(idx);
    };

    // === UNIFIED CARD RENDERERS ===
    const renderSectionHeader = (title, icon, tone, onViewAll, viewLabel = 'View All') => (
        <div className="dv-sec-head">
            <div className="dv-sec-title">
                <span className={`dv-sec-ico is-${tone}`}><i className={`fas ${icon}`}></i></span>
                <h2>{title}</h2>
            </div>
            {onViewAll && (
                <button type="button" className="dv-view-all" onClick={onViewAll}>
                    <span>{viewLabel}</span>
                    <i className="fas fa-arrow-right"></i>
                </button>
            )}
        </div>
    );

    const renderShowMoreToggle = (sectionKey, count, labelWord) => {
        if (count <= 0) return null;
        const isOpen = Boolean(expanded[sectionKey]);
        return (
            <button
                type="button"
                className={`dv-show-more ${isOpen ? 'is-open' : ''}`}
                onClick={() => toggleExpand(sectionKey)}
            >
                <span>{isOpen ? 'Show less' : `Show ${count} more ${labelWord}`}</span>
                <i className={`fas fa-chevron-${isOpen ? 'up' : 'down'}`}></i>
            </button>
        );
    };

    const renderEventCard = (ev, variant = 'carousel') => {
        const dismissible = isEventDismissible(ev);
        const isCarousel = variant === 'carousel';
        const tagText = ev.tag_text || t('announcement_campus', 'Campus Update');
        const accent = ev.tag_color || '#fbbf24';
        const btnColor = ev.button_color || ev.tag_color || '#42d7b8';
        const imgSrc = ev.image_url ? proxyUrl(ev.image_url) : '';
        const hasValidImg = imgSrc && !brokenThumbs.has(`ev-${ev.id}`);

        if (variant === 'compact') {
            return (
                <button
                    key={`cmp-${ev.id}`}
                    id={`feed-item-${ev.id}`}
                    type="button"
                    className="dv-card dv-row-card"
                    onClick={() => handleEventAction(ev)}
                >
                    <div className="dv-row-thumb is-gold">
                        {hasValidImg ? (
                            <img src={imgSrc} alt={ev.title} loading="lazy" onError={() => markThumbBroken(`ev-${ev.id}`)} />
                        ) : (
                            <i className="fas fa-bullhorn"></i>
                        )}
                    </div>
                    <div className="dv-row-body">
                        <div className="dv-row-badges">
                            <span className="dv-chip" style={{ color: accent, background: `${accent}20` }}>{tagText}</span>
                            <span className="dv-meta">{formatRelativeDate(ev.created_at)}</span>
                        </div>
                        <h3 className="dv-row-title">{ev.title}</h3>
                        {ev.body && <div className="dv-row-sub">{ev.body}</div>}
                    </div>
                    <i className="fas fa-chevron-right dv-row-chev"></i>
                </button>
            );
        }

        return (
            <article
                key={`${variant}-${ev.id}`}
                id={`feed-item-${ev.id}`}
                className={`dv-card dv-event-card ${isCarousel ? 'is-carousel' : ''}`}
                style={{ '--ev-accent': accent }}
                onClick={() => handleEventAction(ev)}
            >
                {dismissible ? (
                    <button
                        type="button"
                        className="dv-dismiss-btn"
                        onClick={(e) => { e.stopPropagation(); handleDismissEvent(ev); }}
                        title={t('discover_dismiss', 'Dismiss')}
                    >
                        <i className="fas fa-times"></i>
                    </button>
                ) : (
                    <span className="dv-pin-mark" title={t('discover_pinned', 'Pinned update')}>
                        <i className="fas fa-thumbtack"></i>
                    </span>
                )}

                {hasValidImg && (
                    <img
                        src={imgSrc}
                        alt={ev.title}
                        className={`dv-event-img ${isCarousel ? 'is-tall' : ''}`}
                        loading="lazy"
                        onError={() => markThumbBroken(`ev-${ev.id}`)}
                        onClick={(e) => { e.stopPropagation(); handleOpenImage(ev.image_url); }}
                    />
                )}

                <div className="dv-event-body">
                    <div className="dv-card-top">
                        <span className="dv-chip" style={{ color: accent, background: `${accent}20` }}>
                            <i className="fas fa-bullhorn"></i> {tagText}
                        </span>
                        <span className="dv-meta has-corner-ico">{formatRelativeDate(ev.created_at)}</span>
                    </div>

                    <h3 className="dv-event-title">{ev.title}</h3>
                    {ev.body && <p className="dv-event-desc">{ev.body}</p>}

                    <div className="dv-event-foot">
                        {ev.button_text ? (
                            <button
                                type="button"
                                className="dv-cta-btn"
                                style={{ background: btnColor }}
                                onClick={(e) => { e.stopPropagation(); handleEventAction(ev); }}
                            >
                                <span>{ev.button_text}</span>
                                <i className="fas fa-arrow-right"></i>
                            </button>
                        ) : (
                            <span className="dv-meta">Tap to view →</span>
                        )}
                    </div>
                </div>
            </article>
        );
    };

    const renderNoteCard = (item, variant = 'carousel') => {
        const isAmharic = item.item_type === 'amharic_note';
        const courseLabel = getFriendlyCourseName(item.course_code);
        const sub = cleanSubtitle(item);
        const imgSrc = item.thumbnail_url ? resolveThumbSrc(item.thumbnail_url) : '';
        const hasValidImg = Boolean(imgSrc) && !brokenThumbs.has(`nt-${item.id}`);

        if (variant === 'compact') {
            return (
                <button
                    key={`ncmp-${item.id}`}
                    type="button"
                    className={`dv-card dv-row-card ${isAmharic ? 'is-amharic-accent' : 'is-sheet-accent'}`}
                    onClick={() => handleOpenStudyItem(item)}
                >
                    <div className={`dv-row-thumb ${isAmharic ? 'is-gold' : 'is-indigo'}`}>
                        {hasValidImg ? (
                            <img src={imgSrc} alt={item.title} loading="lazy" onError={() => markThumbBroken(`nt-${item.id}`)} />
                        ) : (
                            <i className={`fas ${isAmharic ? 'fa-book-open' : 'fa-bolt'}`}></i>
                        )}
                    </div>
                    <div className="dv-row-body">
                        <div className="dv-row-badges">
                            <span className={`dv-chip ${isAmharic ? 'gold' : 'indigo'}`}>
                                {isAmharic ? 'አማርኛ' : 'Sheet'}
                            </span>
                            {item.is_new && <span className="dv-chip teal">New</span>}
                            {item.is_weak_spot && <span className="dv-chip coral">Weak Spot</span>}
                            {item.is_locked === true && <span className="dv-meta is-gold"><i className="fas fa-crown"></i></span>}
                        </div>
                        <h3 className="dv-row-title">{item.title}</h3>
                        <div className="dv-row-sub">
                            {courseLabel}{item.chapter_num ? ` • Ch ${item.chapter_num}` : ''}
                        </div>
                    </div>
                    <i className="fas fa-chevron-right dv-row-chev"></i>
                </button>
            );
        }

        return (
            <button
                key={`ncar-${item.id}`}
                type="button"
                className={`dv-card dv-note-card ${isAmharic ? 'is-amharic' : 'is-sheet'} ${hasValidImg ? 'has-thumb' : ''} ${variant === 'carousel' ? 'is-carousel' : ''}`}
                onClick={() => handleOpenStudyItem(item)}
            >
                {hasValidImg && (
                    <div className="dv-note-thumb">
                        <img src={imgSrc} alt={item.title} loading="lazy" onError={() => markThumbBroken(`nt-${item.id}`)} />
                    </div>
                )}
                {isAmharic && !hasValidImg && <span className="dv-geez-mark" aria-hidden="true">ሀ</span>}
                <div className="dv-note-content">
                    <div className="dv-card-top">
                        <div className="dv-badge-group">
                            <span className={`dv-chip ${isAmharic ? 'gold' : 'indigo'}`}>
                                <i className={`fas ${isAmharic ? 'fa-book-open' : 'fa-bolt'}`}></i>
                                {isAmharic ? 'አማርኛ Note' : 'Cheat Sheet'}
                            </span>
                            {item.is_new && <span className="dv-chip teal">New</span>}
                        </div>
                        {item.is_locked === true ? (
                            <span className="dv-meta is-gold"><i className="fas fa-crown"></i> Gold</span>
                        ) : item.is_completed ? (
                            <span className="dv-meta is-teal">Done ✓</span>
                        ) : item.is_locked === false ? (
                            <span className="dv-meta is-teal">FREE</span>
                        ) : null}
                    </div>
                    <h3 className="dv-note-title">{item.title}</h3>
                    <div className="dv-note-foot">
                        <span>{courseLabel}{item.chapter_num ? ` • Ch ${item.chapter_num}` : ''}</span>
                        <span className="dv-open-arrow">{isAmharic ? 'Read →' : 'Open →'}</span>
                    </div>
                </div>
            </button>
        );
    };

    const renderLessonCard = (item, variant = 'carousel') => {
        const isMicro = item.item_type === 'micro_episode';
        const isAudio = item.item_type === 'book_audio_section';
        const isFlash = item.item_type === 'flashcard_group';
        const imgSrc = item.thumbnail_url ? proxyUrl(item.thumbnail_url) : '';
        const hasValidImg = imgSrc && !brokenThumbs.has(`st-${item.id}`);
        const pct = Math.min(100, Math.max(0, Number(item.progress_pct || 0)));
        const dur = formatDuration(item.duration_seconds);
        const courseLabel = getFriendlyCourseName(item.course_code);
        const sub = cleanSubtitle(item);
        const icon = isMicro ? 'fa-film' : isAudio ? 'fa-video' : 'fa-layer-group';
        const tone = isMicro ? 'teal' : isAudio ? 'sky' : 'coral';
        const typeLabel = isMicro ? 'Episode' : isAudio ? 'Deep Dive' : 'Flashcards';

        if (variant === 'carousel') {
            return (
                <button
                    key={`lcar-${item.id}`}
                    type="button"
                    className="dv-card dv-lesson-tile"
                    onClick={() => handleOpenStudyItem(item)}
                >
                    <div className={`dv-lesson-tile-media is-${tone}`}>
                        {hasValidImg ? (
                            <img src={imgSrc} alt={item.title} loading="lazy" onError={() => markThumbBroken(`st-${item.id}`)} />
                        ) : (
                            <i className={`fas ${icon} dv-lesson-fallback-ico`}></i>
                        )}
                        <span className="dv-play-orb"><i className="fas fa-play"></i></span>
                        {dur && <span className="dv-dur-pill">{dur}</span>}
                        {pct > 0 && (
                            <div className="dv-prog-line"><span style={{ width: `${pct}%` }}></span></div>
                        )}
                    </div>
                    <div className="dv-lesson-tile-body">
                        <div className="dv-card-top">
                            <span className={`dv-chip ${item.is_weak_spot ? 'coral' : tone}`}>
                                {item.is_weak_spot ? 'Weak Spot' : pct >= 5 && !item.is_completed ? 'Resume' : typeLabel}
                            </span>
                            <span className="dv-meta">{courseLabel}</span>
                        </div>
                        <h3>{item.title}</h3>
                        {sub && <p>{sub}</p>}
                    </div>
                </button>
            );
        }

        return (
            <button
                key={`lrow-${item.id}`}
                type="button"
                className="dv-card dv-row-card"
                onClick={() => handleOpenStudyItem(item)}
            >
                <div className={`dv-row-thumb is-${tone}`}>
                    {hasValidImg ? (
                        <img src={imgSrc} alt={item.title} loading="lazy" onError={() => markThumbBroken(`st-${item.id}`)} />
                    ) : (
                        <i className={`fas ${icon}`}></i>
                    )}
                    {dur && <span className="dv-row-dur">{dur}</span>}
                    {pct > 0 && (
                        <div className="dv-prog-line"><span style={{ width: `${pct}%` }}></span></div>
                    )}
                </div>
                <div className="dv-row-body">
                    <div className="dv-row-badges">
                        <span className={`dv-chip ${tone}`}>{typeLabel}</span>
                        {item.is_weak_spot && <span className="dv-chip coral">Weak Spot</span>}
                        {item.is_completed && <span className="dv-meta is-teal">Done ✓</span>}
                        {isFlash && item.is_locked && <span className="dv-meta is-gold"><i className="fas fa-crown"></i></span>}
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
                        <h3>{baitCards.length} cards refreshed</h3>
                        <p>{baitMode === 'weak' ? 'Synced to your spaced repetition schedule.' : 'Nice warm-up! Keep going in your full deck.'}</p>
                    </div>
                    <div className="dv-bait-done-actions">
                        <button type="button" className="dv-fc-btn good" onClick={() => { setBaitIndex(0); setBaitFlipped(false); }}>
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
                                <i className={`fas ${isWeakCard ? 'fa-bullseye' : 'fa-bolt'}`}></i> {c.label}
                            </span>
                            <span className="dv-meta">
                                {getFriendlyCourseName(c.course_code)} • {baitIndex + 1}/{baitCards.length}
                            </span>
                        </div>
                        <div className="dv-fc-q" dangerouslySetInnerHTML={{ __html: sanitizeCardHtml(c.front) }} />
                        <div className="dv-fc-hint"><i className="fas fa-rotate"></i> {t('flashcards_tap_reveal', 'Tap to flip answer')}</div>
                    </div>

                    <div className="dv-fc-face back">
                        <div className="dv-card-top">
                            <span className="dv-chip teal">Answer</span>
                            <span className="dv-meta">{c.ref}</span>
                        </div>
                        <div className="dv-fc-a" dangerouslySetInnerHTML={{ __html: sanitizeCardHtml(c.back) }} />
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

    const renderEmptyState = (modeKey) => {
        const copyMap = {
            updates: { icon: 'fa-bullhorn', title: 'No campus updates right now', desc: 'Only verified student announcements, new drops, and LinkUp tools appear here.' },
            lessons: { icon: 'fa-film', title: 'No video lessons found yet', desc: 'New visual episodes and deep dive videos will appear here automatically.' },
            notes: { icon: 'fa-book-open', title: 'No notes or cheat sheets found', desc: 'Try switching filters or open the full Study Hub shelf.' },
            recall: { icon: 'fa-layer-group', title: 'Ready for your first drill?', desc: 'Take a practice exam or flip a deck in Study Hub to unlock weak-spot flashcards here.' },
            all: { icon: 'fa-compass', title: 'Nothing queued yet', desc: 'Pull fresh study picks or jump straight into your Study Hub library.' }
        };
        const cfg = copyMap[modeKey] || copyMap.all;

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
                    {modeKey === 'updates' && hiddenDismissedCount > 0 && (
                        <button type="button" className="dv-ghost-btn" onClick={handleRestoreDismissed}>
                            Show Dismissed ({hiddenDismissedCount})
                        </button>
                    )}
                    <button
                        type="button"
                        className="dv-cta-btn teal-solid"
                        onClick={() => modeKey === 'all'
                            ? loadDiscoverData({ course: selectedCourse, isRefresh: true })
                            : window.dispatchEvent(new CustomEvent('navigate-tab', { detail: { tab: 'study' } }))}
                    >
                        {modeKey === 'all' ? 'Refresh Feed' : 'Open Study Hub'}
                    </button>
                </div>
            </div>
        );
    };

    const hasAnyForYouContent = updatesCarousel.length > 0 || notesCarousel.length > 0 || baitCards.length > 0 || lessonsCarousel.length > 0;

    return (
        <div className="tab-content active" id="discover-content">
            <header className="dv-topbar">
                <div className="dv-top-row">
                    <h1 className="dv-title">{t('discover_title', 'Discover')}</h1>
                                        
                    <div className="dv-header-actions">
                        <button
                            type="button"
                            className="icon-button dv-search-trigger"
                            onClick={() => setSearchOpen(true)}
                            title={t('common_search', 'Search')}
                            aria-label={t('common_search', 'Search')}
                        >
                            <i className="fas fa-search"></i>
                        </button>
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
                            {getFriendlyCourseName(selectedCourse)} <i className="fas fa-times"></i>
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
                                <div className="dv-sk dv-sk-update"></div>
                                <div className="dv-sk dv-sk-carousel"></div>
                                <div className="dv-sk dv-sk-bait"></div>
                                <div className="dv-sk dv-sk-carousel"></div>
                            </div>
                        ) : activePill === 'all' ? (
                            hasAnyForYouContent ? (
                                <>
                                    {/* BLOCK 1: ANNOUNCEMENTS & UPDATES (Peeking Carousel + Show More) */}
                                    {updatesCarousel.length > 0 && (
                                        <section className="dv-block">
                                            {renderSectionHeader('Campus & Drops', 'fa-bullhorn', 'gold', () => setActivePill('updates'))}
                                            <div className="dv-peek-track is-updates" ref={updatesTrackRef} onScroll={handleUpdatesScroll}>
                                                {updatesCarousel.map(ev => renderEventCard(ev, 'carousel'))}
                                            </div>
                                            {updatesCarousel.length > 1 && (
                                                <div className="dv-dots">
                                                    {updatesCarousel.map((ev, i) => (
                                                        <span key={ev.id} className={i === pinnedDotIdx ? 'on' : ''}></span>
                                                    ))}
                                                </div>
                                            )}
                                            {expanded.updates && updatesExtras.length > 0 && (
                                                <div className="dv-expanded-list">
                                                    {updatesExtras.map(ev => renderEventCard(ev, 'compact'))}
                                                </div>
                                            )}
                                            {renderShowMoreToggle('updates', updatesExtras.length, 'updates')}
                                        </section>
                                    )}

                                    {/* BLOCK 2: STUDY SHEETS & AMHARIC NOTES (Recent + Priority Peeking Carousel + Show More) */}
                                    {notesCarousel.length > 0 && (
                                        <section className="dv-block">
                                            {renderSectionHeader('Sheets & Amharic Notes', 'fa-book-open', 'indigo', handleOpenNotesShelf)}
                                            <div className="dv-peek-track is-notes">
                                                {notesCarousel.map(it => renderNoteCard(it, 'carousel'))}
                                            </div>
                                            {expanded.notes && notesExtras.length > 0 && (
                                                <div className="dv-expanded-list">
                                                    {notesExtras.map(it => renderNoteCard(it, 'compact'))}
                                                </div>
                                            )}
                                            {renderShowMoreToggle('notes', notesExtras.length, 'notes & sheets')}
                                        </section>
                                    )}

                                    {/* BLOCK 3: INTERACTIVE FLASHCARD BAIT (Weak Spots or Starter Warm-Up) */}
                                    {baitCards.length > 0 && (
                                        <section className="dv-block">
                                            {renderSectionHeader(
                                                baitMode === 'weak' ? 'Weak Spot Recall' : 'Quick Recall',
                                                baitMode === 'weak' ? 'fa-bullseye' : 'fa-bolt',
                                                baitMode === 'weak' ? 'coral' : 'teal',
                                                () => window.dispatchEvent(new CustomEvent('navigate-tab', { detail: { tab: 'study', payload: { action: 'open_flashcards' } } })),
                                                'View More'
                                            )}
                                            {renderBaitStack()}
                                        </section>
                                    )}

                                    {/* BLOCK 4: LESSONS (Micro-Episodes & Audio Deep Dives Peeking Carousel + Show More) */}
                                    {lessonsCarousel.length > 0 && (
                                        <section className="dv-block">
                                            {renderSectionHeader('Lessons & Deep Dives', 'fa-film', 'teal', () => setActivePill('lessons'))}
                                            <div className="dv-peek-track is-lessons">
                                                {lessonsCarousel.map(it => renderLessonCard(it, 'carousel'))}
                                            </div>
                                            {expanded.lessons && lessonsExtras.length > 0 && (
                                                <div className="dv-expanded-list">
                                                    {lessonsExtras.map(it => renderLessonCard(it, 'compact'))}
                                                </div>
                                            )}
                                            {renderShowMoreToggle('lessons', lessonsExtras.length, 'lessons')}
                                        </section>
                                    )}

                                    {/* BLOCK 5: CLEAN EXAMS CLOSER */}
                                    <button
                                        type="button"
                                        className="dv-card dv-exam-shortcut"
                                        onClick={() => window.dispatchEvent(new CustomEvent('navigate-tab', { detail: { tab: 'study', payload: { action: 'open_exams' } } }))}
                                    >
                                        <div className="dv-row-thumb is-gold"><i className="fas fa-file-signature"></i></div>
                                        <div className="dv-row-body">
                                            <div className="dv-row-badges"><span className="dv-chip gold">Exam Archive</span></div>
                                            <h3 className="dv-row-title">Practice Past University Exams</h3>
                                            <div className="dv-row-sub">Missed answers auto-feed your Mistake Vault</div>
                                        </div>
                                        <i className="fas fa-chevron-right dv-row-chev"></i>
                                    </button>

                                    {/* BLOCK 6: COURSE COVER PICKER OR CHAPTER ANCHOR TRACKER */}
                                    <CourseSetupGrid mode="both" surface="discover" />
                                </>
                            ) : (
                                renderEmptyState('all')
                            )
                        ) : activePill === 'updates' ? (
                            visibleEvents.length > 0 ? (
                                <div className="dv-stack-list">
                                    {visibleEvents.map(ev => renderEventCard(ev, 'full'))}
                                    {hiddenDismissedCount > 0 && (
                                        <button type="button" className="dv-restore-link" onClick={handleRestoreDismissed}>
                                            Show {hiddenDismissedCount} dismissed update{hiddenDismissedCount > 1 ? 's' : ''}
                                        </button>
                                    )}
                                </div>
                            ) : renderEmptyState('updates')
                        ) : activePill === 'notes' ? (
                            <div className="dv-stack-list">
                                <div className="dv-sub-switch-row">
                                    <div className="dv-sub-switch">
                                        <button type="button" className={notesSubFilter === 'all' ? 'active' : ''} onClick={() => setNotesSubFilter('all')}>All</button>
                                        <button type="button" className={notesSubFilter === 'cheat_sheet' ? 'active indigo' : ''} onClick={() => setNotesSubFilter('cheat_sheet')}>Cheat Sheets</button>
                                        <button type="button" className={notesSubFilter === 'amharic_note' ? 'active gold' : ''} onClick={() => setNotesSubFilter('amharic_note')}>Amharic Notes</button>
                                    </div>
                                    <button type="button" className="dv-view-all" onClick={handleOpenNotesShelf}>
                                        <span>Shelves</span>
                                        <i className="fas fa-arrow-right"></i>
                                    </button>
                                </div>
                                {filteredDedicatedNotes.length > 0
                                    ? filteredDedicatedNotes.map(it => renderNoteCard(it, 'compact'))
                                    : renderEmptyState('notes')}
                            </div>
                        ) : activePill === 'lessons' ? (
                            lessonsPool.length > 0 ? (
                                <div className="dv-stack-list">
                                    {lessonsPool.map(it => renderLessonCard(it, 'compact'))}
                                </div>
                            ) : renderEmptyState('lessons')
                        ) : (
                            <div className="dv-stack-list">
                                {baitCards.length > 0 && renderBaitStack()}
                                {flashcardGroups.map(it => renderLessonCard(it, 'compact'))}
                                <button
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
                                {baitCards.length === 0 && flashcardGroups.length === 0 && renderEmptyState('recall')}
                            </div>
                        )}

                        {!loading && !fetchError && activePill === 'all' && hasAnyForYouContent && (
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
                    </main>

                    {/* LIGHT DESKTOP SIDEBAR */}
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
                                            setSelectedCourse(String(w.course_code || '').toUpperCase().replace(/\s+/g, '_'));
                                            setActivePill('recall');
                                        }}
                                    >
                                        <div className="dv-weak-left">
                                            <span className="dv-weak-topic">{w.topic_tag || 'Core Concept'}</span>
                                            <span className="dv-meta">{getFriendlyCourseName(w.course_code)}</span>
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
                                            {getFriendlyCourseName(code)}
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

            {/* Embedded HTML Room Sandbox Modal */}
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

            {/* Full Shelf Overlay (Remembers Last Opened Mode + Instant Tab Switch) */}
            {activeShelfMode && (
                <div className="dv-inline-portal">
                    <Suspense fallback={<div className="dv-inline-loader"><i className="fas fa-circle-notch fa-spin fa-2x"></i></div>}>
                        {activeShelfMode === 'amharic_notes' ? (
                            <AmharicNotesPavilion
                                onClose={() => setActiveShelfMode(null)}
                                onSwitchMode={(next) => {
                                    setSavedNotesMode(next);
                                    setActiveShelfMode(next);
                                }}
                            />
                        ) : (
                            <CheatSheetPavilion
                                onClose={() => setActiveShelfMode(null)}
                                onSwitchMode={(next) => {
                                    setSavedNotesMode(next);
                                    setActiveShelfMode(next);
                                }}
                            />
                        )}
                    </Suspense>
                </div>
            )}

            {/* Direct Item Viewer (Amharic Notes / Cheat Sheets / Flashcards) */}
            {activeInlineResource && (
                <div className="dv-inline-portal">
                    <Suspense fallback={<div className="dv-inline-loader"><i className="fas fa-circle-notch fa-spin fa-2x"></i></div>}>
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

                        <DiscoverSearch
                isOpen={searchOpen}
                onClose={() => setSearchOpen(false)}
                availableCourses={availableCourses}
                weaknesses={weaknesses}
                onSelectStudyItem={(item) => {
                    setSearchOpen(false);
                    handleOpenStudyItem(item);
                }}
                onSelectDiagram={(item) => {
                    handleOpenImage(item.thumbnail_url || item.deep_link?.image_url);
                }}
                onSelectExam={() => {
                    setSearchOpen(false);
                    window.dispatchEvent(new CustomEvent('navigate-tab', { detail: { tab: 'study', payload: { action: 'open_exams' } } }));
                }}
                onAskMiron={() => {
                    setSearchOpen(false);
                    shell.openMiron();
                }}
                proxyUrl={proxyUrl}
                formatDuration={formatDuration}
                cleanSubtitle={cleanSubtitle}
                t={t}
            />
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