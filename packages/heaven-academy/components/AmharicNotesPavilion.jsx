import React, { useState, useEffect, useCallback, useRef } from 'react';
import { supabase, getCachedBookCover, usePlatform } from '@linkup-platform/sdk-core';
import { normalizeSheetCss, normalizeSheetHtml } from '../BookReader/components/VisualNotebookViewer.jsx';
import '../BookReader/components/VisualNotebookViewer.css';
import './AmharicNotesPavilion.css';

const SCALE_LS_KEY = 'linkup_am_notes_scale_v1';
const DEFAULT_SCALE = 80;
const LANG = 'am';

const AmharicNotesPavilion = ({ onClose }) => {
    const { theme, t } = usePlatform();
    const isLight = theme === 'light';

    const [courses, setCourses] = useState([]);
    const [loadingCourses, setLoadingCourses] = useState(true);
    const [coursesError, setCoursesError] = useState('');

    const [selectedCourse, setSelectedCourse] = useState(null);
    const [chapters, setChapters] = useState([]);
    const [loadingChapters, setLoadingChapters] = useState(false);

    const [activeChapter, setActiveChapter] = useState(null); // { courseCode, chapterNumber, chapterTitle, jumpPage }
    const [sheets, setSheets] = useState([]);
    const [loadingSheets, setLoadingSheets] = useState(false);
    const [sheetsError, setSheetsError] = useState('');

    const [searchQuery, setSearchQuery] = useState('');
    const [searchResults, setSearchResults] = useState([]);
    const [searching, setSearching] = useState(false);

    const [isScaleOpen, setIsScaleOpen] = useState(false);
    const [scalePct, setScalePct] = useState(() => {
        try {
            const saved = Number(localStorage.getItem(SCALE_LS_KEY));
            if (saved >= 65 && saved <= 125) return saved;
        } catch (e) {}
        return DEFAULT_SCALE;
    });

    const styleTagRef = useRef(null);
    const scrollRef = useRef(null);

    const updateScale = (val) => {
        const next = Math.max(65, Math.min(125, Number(val) || DEFAULT_SCALE));
        setScalePct(next);
        try { localStorage.setItem(SCALE_LS_KEY, String(next)); } catch (e) {}
    };

    const fetchCourses = useCallback(async () => {
        setLoadingCourses(true);
        setCoursesError('');
        try {
            const { data, error } = await supabase.rpc('get_visual_note_courses', {
                p_language: LANG
            });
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
            const { data, error } = await supabase.rpc('get_visual_note_chapters', {
                p_course_code: course.course_code,
                p_language: LANG
            });
            if (error) throw error;
            setChapters(Array.isArray(data) ? data : []);
        } catch (err) {
            setChapters([]);
        } finally {
            setLoadingChapters(false);
        }
    };

    const openChapter = async (courseCode, chapterNumber, chapterTitle, jumpPage = null) => {
        setActiveChapter({ courseCode, chapterNumber, chapterTitle, jumpPage });
        setLoadingSheets(true);
        setSheetsError('');
        setSheets([]);
        try {
            const { data, error } = await supabase.rpc('get_visual_note_chapter_sheets', {
                p_course_code: courseCode,
                p_chapter_number: chapterNumber,
                p_language: LANG
            });
            if (error) throw error;
            const prepared = (Array.isArray(data) ? data : []).map((s) => ({
                ...s,
                normalized_html: s.is_locked ? '' : normalizeSheetHtml(s.html_body || '')
            }));
            setSheets(prepared);
        } catch (err) {
            setSheetsError('Unable to load these notes right now. Please check your connection and try again.');
        } finally {
            setLoadingSheets(false);
        }
    };

    // Inject normalized scoped CSS while reading a chapter
    useEffect(() => {
        if (activeChapter && sheets.length > 0) {
            const combined = sheets
                .map((s) => (s.scoped_css ? normalizeSheetCss(s.scoped_css) : ''))
                .filter(Boolean)
                .join('\n\n');
            if (combined) {
                if (!styleTagRef.current) {
                    const tag = document.createElement('style');
                    tag.id = 'am-notes-dynamic-style';
                    document.head.appendChild(tag);
                    styleTagRef.current = tag;
                }
                styleTagRef.current.textContent = combined;
            }
        }
        return () => {
            if (styleTagRef.current) {
                styleTagRef.current.remove();
                styleTagRef.current = null;
            }
        };
    }, [activeChapter, sheets]);

    // Jump to target page if opened from search
    useEffect(() => {
        if (!loadingSheets && activeChapter?.jumpPage && scrollRef.current) {
            const timer = setTimeout(() => {
                const el = scrollRef.current?.querySelector(`[data-page-number="${activeChapter.jumpPage}"]`);
                if (el) {
                    el.scrollIntoView({ behavior: 'smooth', block: 'start' });
                    el.classList.add('sheet-landed-glow');
                    setTimeout(() => el.classList.remove('sheet-landed-glow'), 2000);
                }
            }, 90);
            return () => clearTimeout(timer);
        }
    }, [loadingSheets, activeChapter]);

    // Debounced search (Amharic only)
    useEffect(() => {
        const q = searchQuery.trim();
        if (!q || activeChapter) {
            setSearchResults([]);
            setSearching(false);
            return;
        }
        setSearching(true);
        const timer = setTimeout(async () => {
            try {
                const { data, error } = await supabase.rpc('search_visual_notes', {
                    p_query: q,
                    p_course_code: selectedCourse?.course_code || null,
                    p_language: LANG,
                    p_limit: 30
                });
                setSearchResults(!error && Array.isArray(data) ? data : []);
            } catch (e) {
                setSearchResults([]);
            } finally {
                setSearching(false);
            }
        }, 260);
        return () => clearTimeout(timer);
    }, [searchQuery, selectedCourse, activeChapter]);

    const handleBack = () => {
        if (activeChapter) {
            setActiveChapter(null);
            setSheets([]);
            setIsScaleOpen(false);
        } else if (searchQuery.trim()) {
            setSearchQuery('');
        } else if (selectedCourse) {
            setSelectedCourse(null);
            setChapters([]);
        } else {
            onClose?.();
        }
    };

    const zoomFactor = scalePct / 100;

    return (
        <div className={`anp-overlay ${isLight ? 'is-light' : ''}`} onTouchStart={(e) => e.stopPropagation()}>
            <header className="anp-header">
                <button className="anp-icon-btn" onClick={handleBack}>
                    <i className="fas fa-chevron-left"></i>
                </button>
                <div className="anp-header-meta">
                    <h2>
                        {activeChapter
                            ? activeChapter.chapterTitle
                            : selectedCourse
                                ? (selectedCourse.title || selectedCourse.course_code.replace(/_/g, ' '))
                                : t('amharic_notes', 'Amharic Notes')}
                    </h2>
                    {activeChapter && (
                        <div className="anp-header-sub">
                            {activeChapter.courseCode.replace(/_/g, ' ')} • Chapter {activeChapter.chapterNumber}
                        </div>
                    )}
                </div>
                {activeChapter && (
                    <button
                        className={`anp-scale-btn ${isScaleOpen ? 'active' : ''}`}
                        onClick={() => setIsScaleOpen((prev) => !prev)}
                        title="Adjust reading size"
                    >
                        {scalePct}%
                    </button>
                )}
            </header>

            {activeChapter && isScaleOpen && (
                <div className="anp-scale-tray">
                    <div className="anp-slider-row">
                        <span>Tight</span>
                        <input
                            type="range"
                            min="65"
                            max="125"
                            step="1"
                            value={scalePct}
                            className="anp-range"
                            onChange={(e) => updateScale(e.target.value)}
                            aria-label="Notes scale"
                        />
                        <span>Big</span>
                        <button className="anp-scale-btn" onClick={() => updateScale(DEFAULT_SCALE)} style={{ height: '26px', padding: '0 8px' }}>
                            Reset
                        </button>
                    </div>
                </div>
            )}

            {activeChapter ? (
                <div className="anp-reader-body">
                    <div className={`v-notebook-root lang-am theme-${isLight ? 'light' : 'dark'}`} ref={scrollRef}>
                        {loadingSheets ? (
                            <div style={{ margin: 'auto', textAlign: 'center', color: '#fbbf24' }}>
                                <i className="fas fa-circle-notch fa-spin fa-2x"></i>
                            </div>
                        ) : sheetsError ? (
                            <div className="anp-empty" style={{ margin: 'auto' }}>
                                <i className="fas fa-triangle-exclamation" style={{ color: '#fb7185' }}></i>
                                <p>{sheetsError}</p>
                            </div>
                        ) : sheets.length === 0 ? (
                            <div className="anp-empty" style={{ margin: 'auto' }}>
                                <i className="fas fa-book-open"></i>
                                <p>No notes available for this chapter yet.</p>
                            </div>
                        ) : (
                            <div className="v-bento-canvas" style={{ zoom: zoomFactor }}>
                                {sheets.map((sheet) => (
                                    <article
                                        key={sheet.id}
                                        className={`v-notebook-sheet ${sheet.is_locked ? 'is-gated' : ''}`}
                                        data-page-number={sheet.page_number}
                                    >
                                        <div className="v-sheet-anchor-bar">
                                            <span className="anchor-pill">
                                                <i className="fas fa-bookmark"></i>{' '}
                                                {sheet.section_id ? `§${sheet.section_id}` : `p.${sheet.page_number}`}
                                            </span>
                                            <span className="anchor-title">
                                                {sheet.short_title || sheet.topic_title}
                                                {sheet.is_locked && (
                                                    <i className="fa-solid fa-lock" style={{ marginLeft: '8px', color: 'rgba(241,196,15,0.85)' }}></i>
                                                )}
                                            </span>
                                        </div>

                                        {sheet.is_locked ? (
                                            <div className="vn-gated-blur-overlay">
                                                <div className="vn-gated-orb"><i className="fa-solid fa-lock"></i></div>
                                                <div className="vn-gated-badge"><i className="fa-solid fa-crown"></i> <span>LinkUp Gold</span></div>
                                                <h2 className="vn-gated-title">የነጻ ሙከራው አብቅቷል</h2>
                                                <p className="vn-gated-sub">ሙሉ የአማርኛ ማስታወሻዎችን ለማንበብ ወደ LinkUp Gold ያሳድጉ።</p>
                                                <div className="vn-gated-actions">
                                                    <button
                                                        className="vn-gated-upgrade-btn"
                                                        onClick={() => window.dispatchEvent(new CustomEvent('open-premium-modal'))}
                                                    >
                                                        <i className="fa-solid fa-crown"></i> ሙሉውን ማስታወሻ ክፈት
                                                    </button>
                                                </div>
                                            </div>
                                        ) : (
                                            <div
                                                className="v-notebook-content-body"
                                                dangerouslySetInnerHTML={{ __html: sheet.normalized_html }}
                                            />
                                        )}
                                    </article>
                                ))}
                            </div>
                        )}
                    </div>
                </div>
            ) : (
                <>
                    <div className="anp-search-wrap">
                        <div className="anp-search-box">
                            <i className="fas fa-search"></i>
                            <input
                                type="text"
                                value={searchQuery}
                                onChange={(e) => setSearchQuery(e.target.value)}
                                placeholder={
                                    selectedCourse
                                        ? `Search ${selectedCourse.course_code.replace(/_/g, ' ')} Amharic notes...`
                                        : 'Search Amharic notes or sections...'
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
                    </div>

                    <main className="anp-scroll-body">
                        {searchQuery.trim() ? (
                            <>
                                <span className="anp-section-tag">
                                    {searching ? 'Searching...' : `${searchResults.length} matching note${searchResults.length === 1 ? '' : 's'}`}
                                </span>
                                {searching ? (
                                    <div style={{ textAlign: 'center', padding: '2.5rem', color: '#fbbf24' }}>
                                        <i className="fas fa-circle-notch fa-spin fa-lg"></i>
                                    </div>
                                ) : searchResults.length === 0 ? (
                                    <div className="anp-empty">
                                        <i className="fas fa-search"></i>
                                        <p>No Amharic notes match "{searchQuery}".</p>
                                    </div>
                                ) : (
                                    searchResults.map((hit) => (
                                        <div
                                            key={hit.id}
                                            className="anp-chapter-card"
                                            onClick={() => openChapter(hit.course_code, hit.chapter_number, hit.chapter_title, hit.page_number)}
                                        >
                                            <div className="anp-ch-top">
                                                <span className="anp-ch-num">
                                                    {hit.course_code.replace(/_/g, ' ')} • Ch {hit.chapter_number}{hit.section_id ? ` • §${hit.section_id}` : ''}
                                                </span>
                                                <span className="anp-badge">
                                                    {hit.is_locked ? <><i className="fas fa-lock"></i> Gold</> : `p.${hit.page_number}`}
                                                </span>
                                            </div>
                                            <div className="anp-ch-title">{hit.short_title}</div>
                                        </div>
                                    ))
                                )}
                            </>
                        ) : selectedCourse ? (
                            <>
                                <span className="anp-section-tag">
                                    {selectedCourse.course_code.replace(/_/g, ' ')} • Chapters (አማርኛ)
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
                                            key={ch.chapter_number}
                                            className="anp-chapter-card"
                                            onClick={() => openChapter(ch.course_code, ch.chapter_number, ch.chapter_title)}
                                        >
                                            <div className="anp-ch-top">
                                                <span className="anp-ch-num">Chapter {ch.chapter_number}</span>
                                                <span className="anp-badge">
                                                    {ch.locked_count > 0 ? `${ch.locked_count} Gold` : `${ch.sheet_count} Notes`}
                                                </span>
                                            </div>
                                            <div className="anp-ch-title">{ch.chapter_title}</div>
                                            <div className="anp-ch-foot">
                                                <span>Book p.{ch.first_page}–{ch.last_page}</span>
                                                {ch.section_count > 0 && <span>{ch.section_count} sections</span>}
                                            </div>
                                        </div>
                                    ))
                                )}
                            </>
                        ) : (
                            <>
                                <span className="anp-section-tag">🇪🇹 የአማርኛ ማስታወሻዎች</span>
                                {loadingCourses ? (
                                    <div style={{ textAlign: 'center', padding: '3rem', color: '#fbbf24' }}>
                                        <i className="fas fa-circle-notch fa-spin fa-2x"></i>
                                    </div>
                                ) : coursesError ? (
                                    <div className="anp-empty">
                                        <i className="fas fa-triangle-exclamation" style={{ color: '#fb7185' }}></i>
                                        <p>{coursesError}</p>
                                    </div>
                                ) : courses.length === 0 ? (
                                    <div className="anp-empty">
                                        <i className="fas fa-book-open"></i>
                                        <p>No Amharic notes available yet. New course notes will appear here soon!</p>
                                    </div>
                                ) : (
                                    courses.map((course) => {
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
                                                    <div className="anp-course-code">{codeWithSpace}</div>
                                                    <div className="anp-course-title">{course.title}</div>
                                                    <div className="anp-course-meta">
                                                        {course.chapter_count} chapter{course.chapter_count === 1 ? '' : 's'}
                                                    </div>
                                                </div>
                                                <div className="anp-badge">{course.sheet_count} Notes</div>
                                            </div>
                                        );
                                    })
                                )}
                            </>
                        )}
                    </main>
                </>
            )}
        </div>
    );
};

export default AmharicNotesPavilion;