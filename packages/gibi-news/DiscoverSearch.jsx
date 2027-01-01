import React, { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import { supabase, usePlatform, getFriendlyCourseName, resolveThumbSrc, isCourseEnrolled } from '@linkup-platform/sdk-core';
import './DiscoverSearch.css';

const RECENT_SEARCHES_KEY = 'linkup_discover_recent_searches_v1';
const MAX_RECENTS = 8;

const BOGUS_TERMS = new Set([
    'multiple_choice', 'true_false', 'matching', 'fill_in_the_blank',
    'short_answer', 'workout', 'reading_comprehension',
    'exam topic', 'core concept', 'general'
]);

const TYPE_META = {
    all: { label: 'All', icon: 'fa-sparkles', tone: 'teal' },
    micro_episode: { label: 'Episodes', singular: 'Episode', icon: 'fa-film', tone: 'teal' },
    book_audio_section: { label: 'Deep Dives', singular: 'Deep Dive', icon: 'fa-video', tone: 'sky' },
    amharic_note: { label: 'Amharic Notes', singular: 'አማርኛ Note', icon: 'fa-book-open', tone: 'gold' },
    cheat_sheet: { label: 'Cheat Sheets', singular: 'Cheat Sheet', icon: 'fa-bolt', tone: 'indigo' },
    flashcard_group: { label: 'Flashcards', singular: 'Flashcards', icon: 'fa-layer-group', tone: 'coral' },
    diagram: { label: 'Diagrams', singular: 'Diagram', icon: 'fa-diagram-project', tone: 'sky' },
    exam: { label: 'Exams', singular: 'Exam', icon: 'fa-file-signature', tone: 'gold' }
};

const TYPE_ORDER = [
    'all',
    'micro_episode',
    'book_audio_section',
    'amharic_note',
    'cheat_sheet',
    'flashcard_group',
    'diagram',
    'exam'
];

const getTypeMeta = (key) => TYPE_META[key] || { label: key, singular: key, icon: 'fa-book', tone: 'teal' };
const isCleanTerm = (txt) => {
    const k = String(txt || '').trim().toLowerCase();
    return k.length >= 2 && !BOGUS_TERMS.has(k);
};

const readRecents = () => {
    try {
        const parsed = JSON.parse(localStorage.getItem(RECENT_SEARCHES_KEY) || '[]');
        return Array.isArray(parsed) ? parsed.filter(x => typeof x === 'string' && isCleanTerm(x)) : [];
    } catch (e) {
        return [];
    }
};

const writeRecents = (list) => {
    try {
        localStorage.setItem(RECENT_SEARCHES_KEY, JSON.stringify(list.slice(0, MAX_RECENTS)));
    } catch (e) {}
};

const DiscoverSearch = ({
    isOpen,
    onClose,
    availableCourses = [],
    weaknesses = [],
    onSelectStudyItem,
    onSelectDiagram,
    onSelectExam,
    onAskMiron,
    formatDuration,
    t
}) => {
    const { user: userProfile } = usePlatform();
    const [query, setQuery] = useState('');
    const [selectedCourse, setSelectedCourse] = useState('');
    const [mode, setMode] = useState('suggest'); // 'suggest' | 'results'
    const [activeFilter, setActiveFilter] = useState('all');

    const [recents, setRecents] = useState(() => readRecents());
    const [trending, setTrending] = useState([]);
    const [predQueries, setPredQueries] = useState([]);
    const [directHits, setDirectHits] = useState([]);
    const [suggestLoading, setSuggestLoading] = useState(false);

    const [results, setResults] = useState({ total: 0, counts: {}, items: [], related: [] });
    const [resultsLoading, setResultsLoading] = useState(false);
    const [resultsError, setResultsError] = useState(false);
    const [submittedQuery, setSubmittedQuery] = useState('');
    const [brokenThumbs, setBrokenThumbs] = useState(() => new Set());

    const inputRef = useRef(null);
    const suggestSeqRef = useRef(0);
    const searchSeqRef = useRef(0);
    const debounceRef = useRef(null);

    const tr = useCallback((k, fallback) => (t ? t(k, fallback) : fallback), [t]);

    const enrolledCourses = useMemo(
        () => availableCourses.filter(code => isCourseEnrolled(userProfile, code)),
        [availableCourses, userProfile?.enrolled_courses]
    );

    const cleanWeaknesses = useMemo(
        () => weaknesses
            .filter(w => isCourseEnrolled(userProfile, w?.course_code))
            .filter(w => isCleanTerm(w?.topic_tag)),
        [weaknesses, userProfile?.enrolled_courses]
    );

    const saveRecent = useCallback((qText) => {
        const clean = String(qText || '').trim();
        if (!isCleanTerm(clean)) return;
        setRecents(prev => {
            const next = [clean, ...prev.filter(x => x.toLowerCase() !== clean.toLowerCase())].slice(0, MAX_RECENTS);
            writeRecents(next);
            return next;
        });
    }, []);

    const removeRecent = (qText, e) => {
        e.stopPropagation();
        setRecents(prev => {
            const next = prev.filter(x => x !== qText);
            writeRecents(next);
            return next;
        });
    };

    const clearAllRecents = () => {
        setRecents([]);
        writeRecents([]);
    };

    const logSignal = useCallback((payload) => {
        supabase.rpc('record_search_signal', payload).then(() => {}).catch(() => {});
    }, []);

    const fetchSuggestions = useCallback(async (qText, courseCode = '') => {
        const seq = ++suggestSeqRef.current;
        setSuggestLoading(true);
        try {
            const { data, error } = await supabase.rpc('get_study_search_suggestions', {
                p_query: qText || '',
                p_course_code: courseCode || null,
                p_limit: 8
            });
            if (seq !== suggestSeqRef.current) return;
            if (error || !data) {
                setPredQueries([]);
                setDirectHits([]);
                return;
            }
            if (!String(qText || '').trim()) {
                setTrending((Array.isArray(data.trending) ? data.trending : []).filter(x => isCleanTerm(x?.text)));
                setPredQueries([]);
                setDirectHits([]);
            } else {
                setPredQueries((Array.isArray(data.queries) ? data.queries : []).filter(x => isCleanTerm(x?.text)));
                setDirectHits((Array.isArray(data.direct_hits) ? data.direct_hits : []).filter(h => isCourseEnrolled(userProfile, h?.course_code)));
            }
        } catch (err) {
            if (seq === suggestSeqRef.current) {
                setPredQueries([]);
                setDirectHits([]);
            }
        } finally {
            if (seq === suggestSeqRef.current) setSuggestLoading(false);
        }
    }, [userProfile]);

    const runSearch = useCallback(async (qText, { filter = 'all', course = selectedCourse, shouldLog = true } = {}) => {
        const clean = String(qText || '').trim();
        if (!clean) return;
        const seq = ++searchSeqRef.current;
        setQuery(clean);
        setSubmittedQuery(clean);
        setActiveFilter(filter);
        setMode('results');
        setResultsLoading(true);
        setResultsError(false);
        saveRecent(clean);
        inputRef.current?.blur();

        try {
            const { data, error } = await supabase.rpc('search_global_study_hub', {
                p_query: clean,
                p_item_type: filter,
                p_course_code: course || null,
                p_limit: 36
            });
            if (seq !== searchSeqRef.current) return;
            if (error || !data) {
                setResultsError(true);
                setResults({ total: 0, counts: {}, items: [], related: [] });
                return;
            }
            const safeItems = (Array.isArray(data.items) ? data.items : []).filter(it => isCourseEnrolled(userProfile, it?.course_code));
            const safeRelated = (Array.isArray(data.related) ? data.related : []).filter(it => isCourseEnrolled(userProfile, it?.course_code));
            const nextResults = {
                total: Number(data.total || safeItems.length),
                counts: data.counts || {},
                items: safeItems,
                related: safeRelated
            };
            setResults(nextResults);
            if (shouldLog) {
                logSignal({
                    p_query: clean,
                    p_event: 'search',
                    p_result_count: nextResults.total
                });
            }
        } catch (err) {
            if (seq === searchSeqRef.current) {
                setResultsError(true);
                setResults({ total: 0, counts: {}, items: [], related: [] });
            }
        } finally {
            if (seq === searchSeqRef.current) setResultsLoading(false);
        }
    }, [selectedCourse, saveRecent, logSignal, userProfile]);

    useEffect(() => {
        if (!isOpen) return;
        setRecents(readRecents());
        fetchSuggestions(query, selectedCourse);
        const timer = setTimeout(() => inputRef.current?.focus(), 60);
        const onKey = (e) => {
            if (e.key === 'Escape') onClose?.();
        };
        window.addEventListener('keydown', onKey);
        return () => {
            clearTimeout(timer);
            window.removeEventListener('keydown', onKey);
        };
    }, [isOpen]);

    useEffect(() => {
        if (!isOpen || mode !== 'suggest') return;
        if (debounceRef.current) clearTimeout(debounceRef.current);
        const trimmed = query.trim();
        if (!trimmed) {
            fetchSuggestions('', selectedCourse);
            return;
        }
        debounceRef.current = setTimeout(() => {
            fetchSuggestions(trimmed, selectedCourse);
        }, 140);
        return () => {
            if (debounceRef.current) clearTimeout(debounceRef.current);
        };
    }, [query, selectedCourse, mode, isOpen, fetchSuggestions]);

    const handleOpenItem = (item, queryContext = '') => {
        if (!item) return;
        const qToLog = String(queryContext || submittedQuery || query || '').trim();
        if (isCleanTerm(qToLog)) {
            saveRecent(qToLog);
            logSignal({
                p_query: qToLog,
                p_event: 'click',
                p_item_key: item.item_key || `sci:${item.id}`,
                p_item_type: item.item_type || 'study'
            });
        }
        if (item.item_type === 'diagram') {
            onSelectDiagram?.(item);
            return;
        }
        if (item.item_type === 'exam') {
            onSelectExam?.(item);
            return;
        }
        onSelectStudyItem?.(item);
    };

    const handleFilterChip = (nextFilter) => {
        setActiveFilter(nextFilter);
        if (submittedQuery) {
            runSearch(submittedQuery, { filter: nextFilter, course: selectedCourse, shouldLog: false });
        }
    };

    const handleCourseToggle = (code) => {
        const nextCourse = selectedCourse === code ? '' : code;
        setSelectedCourse(nextCourse);
        if (mode === 'results' && submittedQuery) {
            runSearch(submittedQuery, { filter: activeFilter, course: nextCourse, shouldLog: false });
        }
    };

    const filterChips = useMemo(() => {
        const counts = results.counts || {};
        return TYPE_ORDER.filter(k => k === 'all' || Number(counts[k] || 0) > 0);
    }, [results.counts]);

    const markBroken = (key) => {
        setBrokenThumbs(prev => {
            if (prev.has(key)) return prev;
            const next = new Set(prev);
            next.add(key);
            return next;
        });
    };

    // True YouTube-style widescreen 16:9 card for search results & related
    const renderYouTubeCard = (item, idx, isRelated = false) => {
        const meta = getTypeMeta(item.item_type);
        const rawThumb = item.thumbnail_url || item.deep_link?.image_url || '';
        const imgSrc = rawThumb ? resolveThumbSrc(rawThumb) : '';
        const isSvgThumb = /^data:image\/svg\+xml/i.test(imgSrc) || item.item_type === 'diagram' || item.item_type === 'amharic_note' || item.item_type === 'cheat_sheet';
        const thumbKey = `${isRelated ? 'rel' : 'res'}-${item.item_key || item.id}-${idx}`;
        const hasImg = Boolean(imgSrc) && !brokenThumbs.has(thumbKey);
        const dur = item.item_type !== 'exam' && formatDuration
            ? formatDuration(item.duration_seconds)
            : (item.item_type === 'exam' && item.duration_seconds ? `${Math.round(item.duration_seconds / 60)}m` : '');
        const pct = Math.min(100, Math.max(0, Number(item.progress_pct || 0)));
        const courseLabel = getFriendlyCourseName(item.course_code);
        const subParts = [courseLabel, meta.singular];
        if (item.chapter_num) subParts.push(`Ch ${item.chapter_num}`);
        else if (item.item_type === 'exam' && item.subtitle) subParts.push(item.subtitle);

        return (
            <button
                key={thumbKey}
                type="button"
                className={`dvs-yt-card ${isRelated ? 'is-related' : ''}`}
                onClick={() => handleOpenItem(item)}
            >
                <div className={`dvs-yt-media is-${meta.tone} ${isSvgThumb ? 'is-contain' : ''}`}>
                    {hasImg ? (
                        <img
                            src={imgSrc}
                            alt={item.title}
                            loading="lazy"
                            onError={() => markBroken(thumbKey)}
                        />
                    ) : (
                        <div className="dvs-yt-fallback">
                            <i className={`fas ${meta.icon}`}></i>
                        </div>
                    )}
                    {dur && <span className="dvs-dur">{dur}</span>}
                    {item.is_locked && (
                        <span className="dvs-lock" title="LinkUp Gold">
                            <i className="fas fa-crown"></i> Gold
                        </span>
                    )}
                    {item.is_completed && !item.is_locked && (
                        <span className="dvs-done"><i className="fas fa-check"></i></span>
                    )}
                    {pct > 0 && (
                        <div className="dvs-prog"><span style={{ width: `${pct}%` }}></span></div>
                    )}
                </div>

                <div className="dvs-yt-meta">
                    <span className={`dvs-yt-avatar is-${meta.tone}`}>
                        <i className={`fas ${meta.icon}`}></i>
                    </span>
                    <div className="dvs-yt-text">
                        <h4 className="dvs-yt-title">{item.title}</h4>
                        <div className="dvs-yt-sub">{subParts.filter(Boolean).join(' • ')}</div>
                    </div>
                </div>
            </button>
        );
    };

    if (!isOpen) return null;
    const trimmedQuery = query.trim();

    return (
        <div className="dvs-overlay" role="dialog" aria-modal="true" aria-label="Global Study Search">
            <header className="dvs-header">
                <button type="button" className="dvs-icon-btn" onClick={onClose} aria-label={tr('common_back', 'Back')}>
                    <i className="fas fa-arrow-left"></i>
                </button>

                <form
                    className="dvs-input-shell"
                    onSubmit={(e) => {
                        e.preventDefault();
                        if (trimmedQuery) runSearch(trimmedQuery);
                    }}
                >
                    <i className="fas fa-search dvs-input-ico"></i>
                    <input
                        ref={inputRef}
                        type="search"
                        value={query}
                        placeholder="Search lessons, notes, exams..."
                        autoComplete="off"
                        enterKeyHint="search"
                        onFocus={() => setMode('suggest')}
                        onChange={(e) => {
                            setQuery(e.target.value);
                            setMode('suggest');
                        }}
                    />
                    {query && (
                        <button
                            type="button"
                            className="dvs-clear-btn"
                            aria-label="Clear"
                            onClick={() => {
                                setQuery('');
                                setSubmittedQuery('');
                                setMode('suggest');
                                inputRef.current?.focus();
                            }}
                        >
                            <i className="fas fa-times"></i>
                        </button>
                    )}
                </form>
            </header>

            {enrolledCourses.length > 0 && (
                <div className="dvs-course-rail">
                    {selectedCourse && (
                        <button type="button" className="dvs-cchip is-clear" onClick={() => handleCourseToggle(selectedCourse)}>
                            <i className="fas fa-times"></i> All Enrolled
                        </button>
                    )}
                    {enrolledCourses.slice(0, 8).map(code => (
                        <button
                            key={code}
                            type="button"
                            className={`dvs-cchip ${selectedCourse === code ? 'active' : ''}`}
                            onClick={() => handleCourseToggle(code)}
                        >
                            {getFriendlyCourseName(code)}
                        </button>
                    ))}
                </div>
            )}

            <div className="dvs-scroll">
                <div className="dvs-inner">
                    {mode === 'suggest' ? (
                        trimmedQuery ? (
                            <div className="dvs-suggest-panel">
                                {/* 1. YOUTUBE ORDER: Text Predictions Right Under Search Bar */}
                                <div className="dvs-sgroup">
                                    {predQueries.map((pq) => (
                                        <button
                                            key={`${pq.source}-${pq.text}`}
                                            type="button"
                                            className="dvs-pred-row"
                                            onClick={() => runSearch(pq.text)}
                                        >
                                            <i className={`fas ${pq.source === 'popular' ? 'fa-arrow-trend-up' : 'fa-search'} dvs-pred-ico`}></i>
                                            <span className="dvs-pred-text">{pq.text}</span>
                                            <i className="fas fa-arrow-turn-up dvs-pred-fill"></i>
                                        </button>
                                    ))}

                                    <button
                                        type="button"
                                        className="dvs-pred-row is-submit"
                                        onClick={() => runSearch(trimmedQuery)}
                                    >
                                        <i className="fas fa-search dvs-pred-ico is-accent"></i>
                                        <span className="dvs-pred-text">
                                            Search all results for <strong>"{trimmedQuery}"</strong>
                                        </span>
                                        <i className="fas fa-chevron-right dvs-pred-fill"></i>
                                    </button>
                                </div>

                                {/* 2. Direct-Jump Matches Neatly Below Predictions */}
                                {directHits.length > 0 && (
                                    <div className="dvs-sgroup">
                                        <div className="dvs-slabel">
                                            <i className="fas fa-bolt"></i> Jump Straight In
                                        </div>
                                        {directHits.map((hit, idx) => {
                                            const meta = getTypeMeta(hit.item_type);
                                            const rawThumb = hit.thumbnail_url || hit.deep_link?.image_url || '';
                                            const imgSrc = rawThumb ? resolveThumbSrc(rawThumb) : '';
                                            const thumbKey = `dh-${hit.item_key}-${idx}`;
                                            const hasImg = Boolean(imgSrc) && !brokenThumbs.has(thumbKey);
                                            return (
                                                <button
                                                    key={thumbKey}
                                                    type="button"
                                                    className="dvs-direct-row"
                                                    onClick={() => handleOpenItem(hit, trimmedQuery)}
                                                >
                                                    <div className={`dvs-direct-thumb is-${meta.tone}`}>
                                                        {hasImg ? (
                                                            <img src={imgSrc} alt="" onError={() => markBroken(thumbKey)} />
                                                        ) : (
                                                            <i className={`fas ${meta.icon}`}></i>
                                                        )}
                                                    </div>
                                                    <div className="dvs-direct-body">
                                                        <span className="dvs-direct-title">{hit.title}</span>
                                                        <span className="dvs-direct-meta">
                                                            {meta.singular}
                                                            {hit.course_code ? ` • ${getFriendlyCourseName(hit.course_code)}` : ''}
                                                            {hit.is_locked ? ' • Gold' : ''}
                                                        </span>
                                                    </div>
                                                    <i className="fas fa-arrow-up-right-from-square dvs-direct-go"></i>
                                                </button>
                                            );
                                        })}
                                    </div>
                                )}

                                {suggestLoading && predQueries.length === 0 && directHits.length === 0 && (
                                    <div className="dvs-mini-load">
                                        <i className="fas fa-circle-notch fa-spin"></i> Finding matches...
                                    </div>
                                )}
                            </div>
                        ) : (
                            <div className="dvs-home-panel">
                                {recents.length > 0 && (
                                    <div className="dvs-sgroup">
                                        <div className="dvs-slabel-row">
                                            <span className="dvs-slabel"><i className="fas fa-clock-rotate-left"></i> Recent Searches</span>
                                            <button type="button" className="dvs-text-link" onClick={clearAllRecents}>Clear</button>
                                        </div>
                                        {recents.map((item) => (
                                            <button
                                                key={item}
                                                type="button"
                                                className="dvs-pred-row"
                                                onClick={() => runSearch(item)}
                                            >
                                                <i className="fas fa-history dvs-pred-ico"></i>
                                                <span className="dvs-pred-text">{item}</span>
                                                <span
                                                    className="dvs-rec-del"
                                                    role="button"
                                                    tabIndex={0}
                                                    onClick={(e) => removeRecent(item, e)}
                                                    onKeyDown={(e) => { if (e.key === 'Enter') removeRecent(item, e); }}
                                                >
                                                    <i className="fas fa-times"></i>
                                                </span>
                                            </button>
                                        ))}
                                    </div>
                                )}

                                {trending.length > 0 && (
                                    <div className="dvs-sgroup">
                                        <div className="dvs-slabel"><i className="fas fa-fire"></i> Trending on LinkUp</div>
                                        <div className="dvs-chip-cloud">
                                            {trending.map((trItem) => (
                                                <button
                                                    key={trItem.text}
                                                    type="button"
                                                    className="dvs-trend-chip"
                                                    onClick={() => runSearch(trItem.text)}
                                                >
                                                    <i className="fas fa-arrow-trend-up"></i> {trItem.text}
                                                </button>
                                            ))}
                                        </div>
                                    </div>
                                )}

                                {cleanWeaknesses.length > 0 && (
                                    <div className="dvs-sgroup">
                                        <div className="dvs-slabel"><i className="fas fa-bullseye"></i> Rescue Your Weak Spots</div>
                                        <div className="dvs-chip-cloud">
                                            {cleanWeaknesses.slice(0, 4).map((w, i) => (
                                                <button
                                                    key={`${w.topic_tag}-${i}`}
                                                    type="button"
                                                    className="dvs-trend-chip is-weak"
                                                    onClick={() => runSearch(w.topic_tag)}
                                                >
                                                    {w.topic_tag}
                                                </button>
                                            ))}
                                        </div>
                                    </div>
                                )}

                                {recents.length === 0 && trending.length === 0 && cleanWeaknesses.length === 0 && (
                                    <div className="dvs-empty">
                                        <div className="dvs-empty-ico"><i className="fas fa-compass"></i></div>
                                        <h3>Search everything in one place</h3>
                                        <p>Type any topic, chapter, or course to jump into lessons, Amharic notes, cheat sheets, diagrams, or past exams.</p>
                                    </div>
                                )}
                            </div>
                        )
                    ) : (
                        <div className="dvs-results-panel">
                            {filterChips.length > 1 && (
                                <div className="dvs-filter-rail">
                                    {filterChips.map(fKey => {
                                        const meta = getTypeMeta(fKey);
                                        const cnt = Number(results.counts?.[fKey] || 0);
                                        return (
                                            <button
                                                key={fKey}
                                                type="button"
                                                className={`dvs-fpill ${activeFilter === fKey ? 'active' : ''}`}
                                                onClick={() => handleFilterChip(fKey)}
                                            >
                                                {fKey !== 'all' && <i className={`fas ${meta.icon}`}></i>}
                                                <span>{meta.label}</span>
                                                <span className="dvs-fcnt">{cnt}</span>
                                            </button>
                                        );
                                    })}
                                </div>
                            )}

                            {resultsLoading ? (
                                <div className="dvs-yt-skel-list">
                                    {[0, 1, 2].map(i => (
                                        <div key={i} className="dvs-yt-skel">
                                            <div className="dvs-yt-skel-media"></div>
                                            <div className="dvs-yt-skel-meta">
                                                <span className="dvs-yt-skel-av"></span>
                                                <div className="dvs-yt-skel-lines">
                                                    <span></span>
                                                    <span></span>
                                                </div>
                                            </div>
                                        </div>
                                    ))}
                                </div>
                            ) : resultsError ? (
                                <div className="dvs-empty">
                                    <div className="dvs-empty-ico"><i className="fas fa-wifi-slash"></i></div>
                                    <h3>Search hiccup</h3>
                                    <p>Could not reach the search engine right now. Give it another shot.</p>
                                    <button type="button" className="dvs-primary-btn" onClick={() => runSearch(submittedQuery, { filter: activeFilter, shouldLog: false })}>
                                        Retry
                                    </button>
                                </div>
                            ) : results.items.length === 0 ? (
                                <div className="dvs-empty">
                                    <div className="dvs-empty-ico"><i className="fas fa-search"></i></div>
                                    <h3>No direct hits for "{submittedQuery}"</h3>
                                    <p>Try a shorter keyword, or let Miron explain the concept directly.</p>
                                    <div className="dvs-empty-actions">
                                        {selectedCourse && (
                                            <button type="button" className="dvs-ghost-btn" onClick={() => handleCourseToggle(selectedCourse)}>
                                                Search All Enrolled
                                            </button>
                                        )}
                                        <button type="button" className="dvs-primary-btn" onClick={() => onAskMiron?.(submittedQuery)}>
                                            <i className="fas fa-sparkles"></i> Ask Miron
                                        </button>
                                    </div>
                                </div>
                            ) : (
                                <>
                                    <div className="dvs-yt-feed">
                                        {results.items.map((item, idx) => renderYouTubeCard(item, idx, false))}
                                    </div>

                                    {results.related.length > 0 && (
                                        <section className="dvs-related-sec">
                                            <div className="dvs-slabel">
                                                <i className="fas fa-diagram-next"></i> Related Materials
                                            </div>
                                            <div className="dvs-yt-feed">
                                                {results.related.map((item, idx) => renderYouTubeCard(item, idx, true))}
                                            </div>
                                        </section>
                                    )}
                                </>
                            )}
                        </div>
                    )}
                </div>
            </div>
        </div>
    );
};

export default DiscoverSearch;