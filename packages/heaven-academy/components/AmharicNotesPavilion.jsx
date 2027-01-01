import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { supabase, getCachedBookCover, getFriendlyCourseName, usePlatform, isCourseEnrolled, openCourseSettings } from '@linkup-platform/sdk-core';
import CheatSheetViewer from './CheatSheetViewer.jsx';
import './AmharicNotesPavilion.css';
const svgToDataUri = (svg) => {
    if (!svg || typeof svg !== 'string') return null;
    const trimmed = svg.trim();
    if (!/^<svg\b/i.test(trimmed)) return null;
    return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(trimmed)}`;
};

const AM_NOTE_RPCS = {
    outline: 'get_amharic_note_chapter_outline',
    page: 'get_amharic_note_page'
};

const AmharicNotesPavilion = ({ onClose, onSwitchMode = null }) => {
    const { theme, t, user: userProfile } = usePlatform();
    const isLight = theme === 'light';

    useEffect(() => {
        try { localStorage.setItem('linkup_last_notes_mode_v1', 'amharic_notes'); } catch (e) {}
    }, []);

    const [courses, setCourses] = useState([]);
    const [loadingCourses, setLoadingCourses] = useState(true);
    const [coursesError, setCoursesError] = useState('');

    const [selectedCourse, setSelectedCourse] = useState(null);
    const [chapters, setChapters] = useState([]);
    const [loadingChapters, setLoadingChapters] = useState(false);

    const [searchQuery, setSearchQuery] = useState('');
    const [filterType, setFilterType] = useState('all'); // 'all' | 'glossary'
    const [searchResults, setSearchResults] = useState([]);
    const [searching, setSearching] = useState(false);

    const [activeViewer, setActiveViewer] = useState(null); // { courseCode, chapterNum, chapterTitle, pageNumber }

    const fetchCourses = useCallback(async () => {
        setLoadingCourses(true);
        setCoursesError('');
        try {
            const { data, error } = await supabase.rpc('get_amharic_note_courses');
            if (error) throw error;
            setCourses(Array.isArray(data) ? data : []);
        } catch (err) {
            setCoursesError('Unable to load Amharic notes right now. Please check your connection and try again.');
        } finally {
            setLoadingCourses(false);
        }
    }, []);

    useEffect(() => {
        fetchCourses();
    }, [fetchCourses]);

    const openCourse = async (course) => {
        setSelectedCourse(course);
        setLoadingChapters(true);
        try {
            const { data, error } = await supabase.rpc('get_amharic_note_chapters', {
                p_course_code: course.course_code
            });
            if (error) throw error;
            setChapters(Array.isArray(data) ? data : []);
        } catch (err) {
            setChapters([]);
        } finally {
            setLoadingChapters(false);
        }
    };

    const visibleCourses = useMemo(
        () => courses.filter(c => isCourseEnrolled(userProfile, c.course_code)),
        [courses, userProfile?.enrolled_courses]
    );
    const hasHiddenCourses = courses.length > visibleCourses.length;
    const hiddenSearchMatch = useMemo(() => {
        const q = searchQuery.trim().toLowerCase();
        if (!q || selectedCourse) return null;
        return courses.find(c =>
            !isCourseEnrolled(userProfile, c.course_code) &&
            (`${c.course_code || ''} ${c.course_code.replace(/_/g, ' ')} ${c.title || ''} ${c.book_title || ''}`.toLowerCase().includes(q))
        ) || null;
    }, [courses, searchQuery, selectedCourse, userProfile?.enrolled_courses]);

    const isDictionaryView = filterType === 'glossary' || Boolean(searchQuery.trim());

    // Hybrid search display: keep Dictionary per-page; bundle multi-hit sibling matches into 1 clean Section card
    const displaySearchResults = useMemo(() => {
        if (filterType === 'glossary') {
            return searchResults.map((hit) => ({ ...hit, _matchCount: 1, _isGrouped: false }));
        }
        const map = new Map();
        const ordered = [];
        searchResults.forEach((hit) => {
            const secKey = `${hit.course_code}::${hit.chapter_num}::${hit.section_id || hit.section_title || hit.page_number}`;
            if (!map.has(secKey)) {
                const entry = {
                    ...hit,
                    _matchCount: 1,
                    _isGrouped: false,
                    _allLocked: !!hit.is_locked,
                    _pagesSet: new Set(Array.isArray(hit.book_pages) ? hit.book_pages : [])
                };
                map.set(secKey, entry);
                ordered.push(entry);
            } else {
                const existing = map.get(secKey);
                existing._matchCount += 1;
                existing._isGrouped = true;
                if (hit.page_number < existing.page_number) {
                    existing.page_number = hit.page_number;
                }
                if (!hit.is_locked) existing._allLocked = false;
                if (hit.page_type !== 'glossary' && existing.page_type === 'glossary' && hit.thumbnail_svg) {
                    existing.thumbnail_svg = hit.thumbnail_svg;
                }
                if (Array.isArray(hit.book_pages)) {
                    hit.book_pages.forEach((bp) => existing._pagesSet.add(bp));
                }
            }
        });
        return ordered
            .filter(item => isCourseEnrolled(userProfile, item.course_code))
            .map((item) => ({
                ...item,
                is_locked: item._isGrouped ? item._allLocked : item.is_locked,
                book_pages: Array.from(item._pagesSet).sort((a, b) => a - b)
            }));
    }, [searchResults, filterType, userProfile?.enrolled_courses]);

    useEffect(() => {
        const q = searchQuery.trim();
        const typeFilter = filterType === 'glossary' ? 'glossary' : null;
        if (!q && !typeFilter) {
            setSearchResults([]);
            setSearching(false);
            return;
        }
        setSearching(true);
        const timer = setTimeout(async () => {
            try {
                const { data, error } = await supabase.rpc('search_amharic_notes', {
                    p_query: q,
                    p_course_code: selectedCourse?.course_code || null,
                    p_limit: typeFilter ? 60 : 30,
                    p_page_type: typeFilter
                });
                setSearchResults(!error && Array.isArray(data) ? data : []);
            } catch (e) {
                setSearchResults([]);
            } finally {
                setSearching(false);
            }
        }, q ? 260 : 40);
        return () => clearTimeout(timer);
    }, [searchQuery, filterType, selectedCourse]);

    const handleBack = () => {
        if (searchQuery.trim()) {
            setSearchQuery('');
        } else if (filterType === 'glossary') {
            setFilterType('all');
        } else if (selectedCourse) {
            setSelectedCourse(null);
            setChapters([]);
        } else {
            onClose?.();
        }
    };

    return (
        <div className={`anp-overlay ${isLight ? 'is-light' : ''}`} onTouchStart={(e) => e.stopPropagation()}>
            <header className="anp-header">
                <button className="anp-icon-btn" onClick={handleBack}>
                    <i className="fas fa-chevron-left"></i>
                </button>
                <div className="anp-header-meta">
                    <h2>
                        {selectedCourse
                            ? (selectedCourse.title || selectedCourse.course_code.replace(/_/g, ' '))
                            : t('amharic_notes', 'Amharic Notes')}
                    </h2>
                </div>
            </header>
            {onSwitchMode && !selectedCourse && (
                <div className="anp-mode-switch-wrap">
                    <div className="anp-mode-switch" role="tablist" aria-label="Study shelf switcher">
                        <button
                            type="button"
                            className="anp-mode-tab"
                            role="tab"
                            aria-selected="false"
                            onClick={() => onSwitchMode('cheat_sheets')}
                        >
                            <i className="fas fa-bolt"></i> Cheat Sheets
                        </button>
                        <button type="button" className="anp-mode-tab active" role="tab" aria-selected="true">
                            <i className="fas fa-book-open"></i> Amharic Notes
                        </button>
                    </div>
                </div>
            )}

            <div className="anp-search-wrap">
                <div className="anp-search-box">
                    <i className="fas fa-search"></i>
                    <input
                        type="text"
                        value={searchQuery}
                        onChange={(e) => setSearchQuery(e.target.value)}
                        placeholder={
                            filterType === 'glossary'
                                ? 'Search key terms, vocabulary & expressions...'
                                : selectedCourse
                                    ? `Search ${selectedCourse.title || getFriendlyCourseName(selectedCourse.course_code)} Amharic notes...`
                                    : 'Search any topic, section or keyword...'
                        }
                    />
                    {searchQuery && (
                        <button
                            onClick={() => setSearchQuery('')}
                            style={{ border: 0, background: 'none', color: 'var(--text-secondary-dark)', cursor: 'pointer' }}
                        >
                            <i className="fas fa-times"></i>
                        </button>
                    )}
                </div>
                <div className="anp-filter-row">
                    <button
                        type="button"
                        className={`anp-fpill ${filterType === 'all' ? 'active' : ''}`}
                        onClick={() => setFilterType('all')}
                    >
                        {selectedCourse ? 'Chapters' : 'All Courses'}
                    </button>
                    <button
                        type="button"
                        className={`anp-fpill dict ${filterType === 'glossary' ? 'active' : ''}`}
                        onClick={() => setFilterType(filterType === 'glossary' ? 'all' : 'glossary')}
                    >
                        <i className="fas fa-spell-check"></i> Dictionary
                    </button>
                </div>
            </div>

            <main className="anp-scroll-body">
                {isDictionaryView ? (
                    <>
                        <span className="anp-section-tag">
                            {searching
                                ? 'Searching...'
                                : filterType === 'glossary'
                                    ? `${displaySearchResults.length} Dictionary ${displaySearchResults.length === 1 ? 'entry' : 'entries'}`
                                    : `${displaySearchResults.length} matching ${displaySearchResults.length === 1 ? 'result' : 'results'}`}
                        </span>
                        {hiddenSearchMatch && (
                            <div style={{
                                display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '12px',
                                background: 'var(--surface-dark)', border: '1px solid rgba(251, 191, 36, 0.45)',
                                borderRadius: '14px', padding: '12px 14px', marginBottom: '0.85rem'
                            }}>
                                <div style={{ minWidth: 0 }}>
                                    <div style={{ fontSize: '0.86rem', fontWeight: 700, color: '#fbbf24' }}>
                                        {t('course_tip_hidden_title', 'Looking for {course}?').replace('{course}', hiddenSearchMatch.title || hiddenSearchMatch.course_code.replace(/_/g, ' '))}
                                    </div>
                                    <div style={{ fontSize: '0.75rem', color: 'var(--text-secondary-dark)', marginTop: '2px' }}>
                                        {t('course_tip_hidden_desc', "{course} isn't active in your semester courses yet.").replace('{course}', hiddenSearchMatch.title || hiddenSearchMatch.course_code.replace(/_/g, ' '))}
                                    </div>
                                </div>
                                <button
                                    type="button"
                                    onClick={() => { onClose?.(); openCourseSettings(); }}
                                    style={{
                                        background: '#fbbf24', color: '#0c0c0c', border: 'none', borderRadius: '99px',
                                        padding: '8px 12px', fontSize: '0.74rem', fontWeight: 700, cursor: 'pointer', whiteSpace: 'nowrap', flexShrink: 0
                                    }}
                                >
                                    {t('course_tip_hidden_cta', 'Adjust in Settings')}
                                </button>
                            </div>
                        )}
                        {searching ? (
                            <div style={{ textAlign: 'center', padding: '2.5rem', color: '#fbbf24' }}>
                                <i className="fas fa-circle-notch fa-spin fa-lg"></i>
                            </div>
                        ) : displaySearchResults.length === 0 ? (
                            <div className="anp-empty">
                                <i className={filterType === 'glossary' ? 'fas fa-spell-check' : 'fas fa-search'}></i>
                                <p>
                                    {searchQuery.trim()
                                        ? `No ${filterType === 'glossary' ? 'dictionary sheets' : 'Amharic notes'} match "${searchQuery}".`
                                        : 'No dictionary sheets available yet for this selection.'}
                                </p>
                            </div>
                        ) : (
                            displaySearchResults.map((hit) => (
                                <div
                                    key={hit.id}
                                    className="anp-chapter-card"
                                    onClick={() => setActiveViewer({
                                        courseCode: hit.course_code,
                                        chapterNum: hit.chapter_num,
                                        chapterTitle: hit.chapter_title,
                                        pageNumber: hit.page_number
                                    })}
                                >
                                    <div className="anp-ch-row">
                                        {svgToDataUri(hit.thumbnail_svg) && (
                                            <div className="anp-thumb-box">
                                                <img src={svgToDataUri(hit.thumbnail_svg)} alt={hit.short_title || hit.section_title} loading="lazy" />
                                            </div>
                                        )}
                                        <div className="anp-ch-content">
                                            <div className="anp-ch-top">
                                                <span className="anp-ch-num">
                                                    {getFriendlyCourseName(hit.course_code)} • Ch {hit.chapter_num}{hit.section_id ? ` • Sec ${hit.section_id}` : ''}
                                                </span>
                                                <div style={{ display: 'flex', gap: '5px', alignItems: 'center' }}>
                                                    {hit.page_type === 'glossary' && !hit._isGrouped && (
                                                        <span className="anp-badge">Dictionary</span>
                                                    )}
                                                    <span className="anp-badge">
                                                        {hit.is_locked ? <><i className="fas fa-lock"></i> Gold</> : hit._isGrouped ? `${hit._matchCount} pages` : `Page ${hit.page_number}`}
                                                    </span>
                                                </div>
                                            </div>
                                            <div className="anp-ch-title">{hit._isGrouped ? (hit.section_title || hit.short_title) : (hit.short_title || hit.section_title)}</div>
                                            <div className="anp-ch-foot">
                                                <span>{hit._isGrouped ? hit.chapter_title : hit.section_title}</span>
                                                {Array.isArray(hit.book_pages) && hit.book_pages.length > 0 && (
                                                    <span>Book p.{hit.book_pages.join(', ')}</span>
                                                )}
                                            </div>
                                        </div>
                                    </div>
                                </div>
                            ))
                        )}
                    </>
                ) : selectedCourse ? (
                    <>
                        <span className="anp-section-tag">
                            {selectedCourse.title || getFriendlyCourseName(selectedCourse.course_code)} • Chapters (አማርኛ)
                        </span>
                        {loadingChapters ? (
                            <div style={{ textAlign: 'center', padding: '3rem', color: '#fbbf24' }}>
                                <i className="fas fa-circle-notch fa-spin fa-2x"></i>
                            </div>
                        ) : chapters.length === 0 ? (
                            <div className="anp-empty">
                                <i className="fas fa-book-open"></i>
                                <p>No chapters available for this course yet. Check back soon!</p>
                            </div>
                        ) : (
                            chapters.map((ch) => (
                                <div
                                    key={ch.id}
                                    className="anp-chapter-card"
                                    onClick={() => setActiveViewer({
                                        courseCode: ch.course_code,
                                        chapterNum: ch.chapter_num,
                                        chapterTitle: ch.chapter_title,
                                        pageNumber: 1
                                    })}
                                >
                                    <div className="anp-ch-row">
                                        {svgToDataUri(ch.thumbnail_svg) && (
                                            <div className="anp-thumb-box is-chapter">
                                                <img src={svgToDataUri(ch.thumbnail_svg)} alt={ch.chapter_title} loading="lazy" />
                                            </div>
                                        )}
                                        <div className="anp-ch-content">
                                            <div className="anp-ch-top">
                                                <span className="anp-ch-num">Chapter {ch.chapter_num}</span>
                                                <span className="anp-badge">
                                                    {ch.locked_pages > 0
                                                        ? `${ch.free_pages > 0 ? `${ch.free_pages} Free • ` : ''}${ch.locked_pages} Gold`
                                                        : `${ch.total_pages} Pages`}
                                                </span>
                                            </div>
                                            <div className="anp-ch-title">{ch.chapter_title}</div>
                                            {ch.plan_summary && (
                                                <div className="anp-course-meta" style={{ lineHeight: 1.45, display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden' }}>
                                                    {ch.plan_summary}
                                                </div>
                                            )}
                                            <div className="anp-ch-foot">
                                                <span>{ch.total_pages} study pages</span>
                                                {ch.section_count > 0 && <span>{ch.section_count} sections</span>}
                                            </div>
                                        </div>
                                    </div>
                                </div>
                            ))
                        )}
                    </>
                ) : (
                    <>
                        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '6px' }}>
                            <span className="anp-section-tag" style={{ margin: 0 }}>🇪🇹 የአማርኛ ማስታወሻዎች</span>
                            {hasHiddenCourses && (
                                <button
                                    type="button"
                                    onClick={() => { onClose?.(); openCourseSettings(); }}
                                    style={{
                                        background: 'none', border: 'none', color: '#fbbf24',
                                        fontSize: '0.74rem', fontWeight: 600, cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: '5px'
                                    }}
                                >
                                    <i className="fas fa-sliders"></i> {t('course_tip_manage', 'Manage Courses')}
                                </button>
                            )}
                        </div>
                        {loadingCourses ? (
                            <div style={{ textAlign: 'center', padding: '3rem', color: '#fbbf24' }}>
                                <i className="fas fa-circle-notch fa-spin fa-2x"></i>
                            </div>
                        ) : coursesError ? (
                            <div className="anp-empty">
                                <i className="fas fa-triangle-exclamation" style={{ color: '#fb7185' }}></i>
                                <p>{coursesError}</p>
                            </div>
                        ) : visibleCourses.length === 0 ? (
                            <div className="anp-empty">
                                <i className="fas fa-book-open"></i>
                                <p>{hasHiddenCourses ? t('course_tip_empty_enrolled', 'No materials found in your active courses yet.') : 'No Amharic notes available yet. New detailed notes will appear here soon!'}</p>
                                {hasHiddenCourses && (
                                    <button
                                        type="button"
                                        onClick={() => { onClose?.(); openCourseSettings(); }}
                                        style={{
                                            marginTop: '10px', background: 'rgba(251, 191, 36, 0.14)', color: '#fbbf24',
                                            border: '1px solid rgba(251, 191, 36, 0.45)', borderRadius: '99px', padding: '8px 16px',
                                            fontSize: '0.8rem', fontWeight: 600, cursor: 'pointer'
                                        }}
                                    >
                                        {t('course_tip_manage', 'Manage Courses')}
                                    </button>
                                )}
                            </div>
                        ) : (
                            visibleCourses.map((course) => {
                                const codeWithSpace = course.course_code.replace(/_/g, ' ');
                                const cover = course.cover_url || getCachedBookCover(codeWithSpace) || getCachedBookCover(course.course_code) || getCachedBookCover(course.book_title || course.title);
                                return (
                                    <div
                                        key={course.course_code}
                                        className="anp-course-card"
                                        onClick={() => openCourse(course)}
                                        style={cover ? {
                                            backgroundImage: `${isLight
                                                ? 'linear-gradient(135deg, rgba(255,255,255,0.88) 0%, rgba(244,246,249,0.95) 100%)'
                                                : 'linear-gradient(135deg, rgba(12,16,24,0.72) 0%, rgba(10,12,18,0.88) 100%)'}, url("${cover}")`,
                                            backgroundSize: 'cover',
                                            backgroundPosition: 'center'
                                        } : {}}
                                    >
                                        <div className="anp-course-icon">
                                            <i className="fas fa-book-open"></i>
                                        </div>
                                        <div className="anp-course-info">
                                            <div className="anp-course-title">{course.title || getFriendlyCourseName(course.course_code)}</div>
                                            <div className="anp-course-meta">
                                                {course.chapter_count} chapter{course.chapter_count === 1 ? '' : 's'}
                                            </div>
                                        </div>
                                        <div className="anp-badge">{course.total_pages} Pages</div>
                                    </div>
                                );
                            })
                        )}
                    </>
                )}
            </main>

            {activeViewer && (
                <CheatSheetViewer
                    courseCode={activeViewer.courseCode}
                    chapterNum={activeViewer.chapterNum}
                    chapterTitle={activeViewer.chapterTitle}
                    initialPageNumber={activeViewer.pageNumber}
                    rpcs={AM_NOTE_RPCS}
                    cacheNamespace="am"
                    modeLabel="Amharic Notes"
                    personalize={true}
                    onClose={() => setActiveViewer(null)}
                />
            )}
        </div>
    );
};

export default AmharicNotesPavilion;