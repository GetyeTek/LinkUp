import React, { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import { supabase } from '@linkup-platform/sdk-core';
import './DiscoverSearch.css';

const RECENT_SEARCHES_KEY = 'linkup_discover_recent_searches_v1';
const MAX_RECENTS = 8;

const TYPE_META = {
    all: { label: 'All', icon: 'fa-sparkles', tone: 'teal' },
    micro_episode: { label: 'Episodes', singular: 'Episode', icon: 'fa-film', tone: 'teal' },
    book_audio_section: { label: 'Deep Dives', singular: 'Deep Dive', icon: 'fa-headphones', tone: 'sky' },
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

const readRecents = () => {
    try {
        const parsed = JSON.parse(localStorage.getItem(RECENT_SEARCHES_KEY) || '[]');
        return Array.isArray(parsed) ? parsed.filter(x => typeof x === 'string' && x.trim()) : [];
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
    proxyUrl,
    formatDuration,
    cleanSubtitle,
    t
}) => {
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

    const saveRecent = useCallback((qText) => {
        const clean = String(qText || '').trim();
        if (clean.length < 2) return;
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
                setTrending(Array.isArray(data.trending) ? data.trending : []);
                setPredQueries([]);
                setDirectHits([]);
            } else {
                setPredQueries(Array.isArray(data.queries) ? data.queries : []);
                setDirectHits(Array.isArray(data.direct_hits) ? data.direct_hits : []);
            }
        } catch (err) {
            if (seq === suggestSeqRef.current) {
                setPredQueries([]);
                setDirectHits([]);
            }
        } finally {
            if (seq === suggestSeqRef.current) setSuggestLoading(false);
        }
    }, []);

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
            const nextResults = {
                total: Number(data.total || 0),
                counts: data.counts || {},
                items: Array.isArray(data.items) ? data.items : [],
                related: Array.isArray(data.related) ? data.related : []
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
    }, [selectedCourse, saveRecent, logSignal]);

    // Focus input & load trending searches whenever opened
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

    // Debounced live predictions while typing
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
        if (qToLog.length >= 2) {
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

    const renderResultCard = (item, idx, isRelated = false) => {
        const meta = getTypeMeta(item.item_type);
        const rawThumb = item.thumbnail_url || item.deep_link?.image_url || '';
        const imgSrc = rawThumb ? (proxyUrl ? proxyUrl(rawThumb) : rawThumb) : '';
        const thumbKey = `${isRelated ? 'rel' : 'res'}-${item.item_key || item.id}-${idx}`;
        const hasImg = Boolean(imgSrc) && !brokenThumbs.has(thumbKey);
        const dur = item.item_type !== 'exam' && formatDuration ? formatDuration(item.duration_seconds) : (item.item_type === 'exam' && item.duration_seconds ? `${Math.round(item.duration_seconds / 60)}m` : '');
        const pct = Math.min(100, Math.max(0, Number(item.progress_pct || 0)));
        const courseLabel = String(item.course_code || '').replace(/_/g, ' ');
        const subText = cleanSubtitle ? cleanSubtitle(item) : (item.subtitle || item.chapter_title || courseLabel);

        return (
            <button
                key={thumbKey}
                type="button"
                className={`dvs-card ${isRelated ? 'is-related' : ''}`}
                onClick={() => handleOpenItem(item)}
            >
                <div className={`dvs-thumb is-${meta.tone}`}>
                    {hasImg ? (
                        <img
                            src={imgSrc}
                            alt={item.title}
                            loading="lazy"
                            onError={() => markBroken(thumbKey)}
                        />
                    ) : (
                        <i className={`fas ${meta.icon}`}></i>
                    )}
                    {dur && <span className="dvs-dur">{dur}</span>}
                    {item.is_locked && (
                        <span className="dvs-lock" title="LinkUp Gold">
                            <i className="fas fa-crown"></i>
                        </span>
                    )}
                    {item.is_completed && !item.is_locked && (
                        <span className="dvs-done"><i className="fas fa-check"></i></span>
                    )}
                    {pct > 0 && (
                        <div className="dvs-prog"><span style={{ width: `${pct}%` }}></span></div>
                    )}
                </div>

                <div className="dvs-body">
                    <div className="dvs-tags">
                        <span className={`dvs-chip is-${meta.tone}`}>
                            <i className={`fas ${meta.icon}`}></i> {meta.singular}
                        </span>
                        {item.is_weak_spot && <span className="dvs-chip is-coral">Weak Spot</span>}
                        {courseLabel && <span className="dvs-course">{courseLabel}</span>}
                    </div>
                    <h4 className="dvs-title">{item.title}</h4>
                    {subText && <div className="dvs-sub">{subText}</div>}
                    {!isRelated && item.summary && item.item_type !== 'exam' && (
                        <p className="dvs-snippet">{item.summary}</p>
                    )}
                </div>
            </button>
        );
    };

    if (!isOpen) return null;

    const trimmedQuery = query.trim();

    return (
        <div className="dvs-overlay" role="dialog" aria-modal="true" aria-label={tr('discover_global_search', 'Global Study Search')}>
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
                        placeholder={tr('discover_search_ph', 'Search lessons, notes, sheets, diagrams, exams...')}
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

            {availableCourses.length > 0 && (
                <div className="dvs-course-rail">
                    {selectedCourse && (
                        <button type="button" className="dvs-cchip is-clear" onClick={() => handleCourseToggle(selectedCourse)}>
                            <i className="fas fa-times"></i> All Courses
                        </button>
                    )}
                    {availableCourses.slice(0, 7).map(code => (
                        <button
                            key={code}
                            type="button"
                            className={`dvs-cchip ${selectedCourse === code ? 'active' : ''}`}
                            onClick={() => handleCourseToggle(code)}
                        >
                            {code.replace(/_/g, ' ')}
                        </button>
                    ))}
                </div>
            )}

            <div className="dvs-scroll">
                <div className="dvs-inner">
                    {mode === 'suggest' ? (
                        trimmedQuery ? (
                            <div className="dvs-suggest-panel">
                                {directHits.length > 0 && (
                                    <div className="dvs-sgroup">
                                        <div className="dvs-slabel">
                                            <i className="fas fa-bolt"></i> Jump Straight In
                                        </div>
                                        {directHits.map((hit, idx) => {
                                            const meta = getTypeMeta(hit.item_type);
                                            const rawThumb = hit.thumbnail_url || hit.deep_link?.image_url || '';
                                            const imgSrc = rawThumb ? (proxyUrl ? proxyUrl(rawThumb) : rawThumb) : '';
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
                                                            {hit.course_code ? ` • ${hit.course_code.replace(/_/g, ' ')}` : ''}
                                                            {hit.is_locked ? ' • Gold' : ''}
                                                        </span>
                                                    </div>
                                                    <i className="fas fa-arrow-up-right-from-square dvs-direct-go"></i>
                                                </button>
                                            );
                                        })}
                                    </div>
                                )}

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

                                {weaknesses.length > 0 && (
                                    <div className="dvs-sgroup">
                                        <div className="dvs-slabel"><i className="fas fa-bullseye"></i> Rescue Your Weak Spots</div>
                                        <div className="dvs-chip-cloud">
                                            {weaknesses.slice(0, 4).map((w, i) => {
                                                const topic = String(w.topic_tag || '').trim();
                                                if (!topic) return null;
                                                return (
                                                    <button
                                                        key={`${topic}-${i}`}
                                                        type="button"
                                                        className="dvs-trend-chip is-weak"
                                                        onClick={() => runSearch(topic)}
                                                    >
                                                        {topic}
                                                    </button>
                                                );
                                            })}
                                        </div>
                                    </div>
                                )}

                                {recents.length === 0 && trending.length === 0 && weaknesses.length === 0 && (
                                    <div className="dvs-empty">
                                        <div className="dvs-empty-ico"><i className="fas fa-compass"></i></div>
                                        <h3>Search everything in one place</h3>
                                        <p>Type any topic, chapter, or course code to jump straight into lessons, Amharic notes, cheat sheets, diagrams, or past exams.</p>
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
                                <div className="dvs-skel-list">
                                    {[0, 1, 2, 3, 4].map(i => (
                                        <div key={i} className="dvs-skel-card">
                                            <div className="dvs-skel-thumb"></div>
                                            <div className="dvs-skel-lines">
                                                <span></span>
                                                <span></span>
                                                <span></span>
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
                                    <p>Try a shorter keyword or course code, or let Miron explain the concept directly.</p>
                                    <div className="dvs-empty-actions">
                                        {selectedCourse && (
                                            <button type="button" className="dvs-ghost-btn" onClick={() => handleCourseToggle(selectedCourse)}>
                                                Search All Courses
                                            </button>
                                        )}
                                        <button type="button" className="dvs-primary-btn" onClick={() => onAskMiron?.(submittedQuery)}>
                                            <i className="fas fa-sparkles"></i> Ask Miron
                                        </button>
                                    </div>
                                </div>
                            ) : (
                                <>
                                    <div className="dvs-res-meta">
                                        {results.total} {results.total === 1 ? 'result' : 'results'} for <strong>"{submittedQuery}"</strong>
                                    </div>
                                    <div className="dvs-res-list">
                                        {results.items.map((item, idx) => renderResultCard(item, idx, false))}
                                    </div>

                                    {results.related.length > 0 && (
                                        <section className="dvs-related-sec">
                                            <div className="dvs-slabel">
                                                <i className="fas fa-diagram-next"></i> Related Materials
                                            </div>
                                            <div className="dvs-res-list is-compact">
                                                {results.related.map((item, idx) => renderResultCard(item, idx, true))}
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