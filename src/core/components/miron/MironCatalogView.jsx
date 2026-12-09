import React, { useState, useRef, useEffect, useMemo, useDeferredValue } from 'react';
import { getCachedBook, MironVoiceIcon } from '@linkup-platform/sdk-core';
import { proxyUrl } from './useMironLecture.js';

const formatDurationBadge = (totalSecs) => {
    const mins = Math.max(1, Math.round((totalSecs || 0) / 60));
    return `${mins} min`;
};

const MironCatalogView = ({
    stage,
    books,
    selectedBook,
    chaptersForBook = [],
    readyLessonRows = [],
    completedLessonIds = new Set(),
    resumeProgress,
    t,
    onSelectCourse,
    onSelectChapter,
    onResumeLastSession
}) => {
    const readyCountByBook = React.useMemo(() => {
        const map = {};
        readyLessonRows.forEach(r => {
            map[r.book_id] = (map[r.book_id] || 0) + 1;
        });
        return map;
    }, [readyLessonRows]);

    const [isSearchOpen, setIsSearchOpen] = useState(false);
    const [searchQuery, setSearchQuery] = useState('');
    const searchInputRef = useRef(null);

    useEffect(() => {
        if (isSearchOpen) {
            const tId = setTimeout(() => searchInputRef.current?.focus(), 60);
            return () => clearTimeout(tId);
        }
    }, [isSearchOpen]);

    const deferredQuery = useDeferredValue(searchQuery);

    const matchedBookIds = useMemo(() => {
        const q = deferredQuery.trim().toLowerCase();
        if (!q) return null;
        const ids = new Set();
        books.forEach(b => {
            const hay = `${b.title || ''} ${b.course_code || ''} ${b.friendly_name || ''}`.toLowerCase();
            if (hay.includes(q)) ids.add(b.id);
        });
        return ids;
    }, [books, deferredQuery]);

    const matchedCount = matchedBookIds ? matchedBookIds.size : books.length;

    const hasResumable = Boolean(resumeProgress?.bookId);

    return (
        <>
            {/* STAGE 0: COURSE SELECT GRID + RESUME HERO */}
            {stage === 'course_select' && (
                <div className="ml-stage-content course-grid-stage">
                    <div className="ml-catalog-header-bar">
                        <div className="ml-stage-header ml-catalog-header-text">
                            <h2>{t('miron_what_studying_today', 'What are we studying today?')}</h2>
                            <p>{t('ml_catalog_sub', 'Select a curriculum textbook to launch synchronized visual audio chapters.')}</p>
                        </div>

                        <button
                            type="button"
                            className={`ml-catalog-search-btn ${isSearchOpen ? 'active' : ''}`}
                            onClick={() => {
                                if (isSearchOpen) {
                                    setIsSearchOpen(false);
                                    setSearchQuery('');
                                } else {
                                    setIsSearchOpen(true);
                                }
                            }}
                            title={isSearchOpen ? t('common_close', 'Close') : t('ml_search_courses', 'Search Courses')}
                        >
                            <i className={`fas ${isSearchOpen ? 'fa-times' : 'fa-search'}`}></i>
                            <span>{isSearchOpen ? t('common_close', 'Close') : t('ml_search_btn', 'Search')}</span>
                        </button>
                    </div>

                    {isSearchOpen && (
                        <div className="ml-catalog-search-wrap">
                            <i className="fas fa-search ml-catalog-search-icon"></i>
                            <input
                                ref={searchInputRef}
                                type="text"
                                className="ml-catalog-search-input"
                                value={searchQuery}
                                onChange={(e) => setSearchQuery(e.target.value)}
                                onKeyDown={(e) => {
                                    if (e.key === 'Escape') {
                                        setIsSearchOpen(false);
                                        setSearchQuery('');
                                    }
                                }}
                                placeholder={t('ml_search_ph', 'Search by course title or code (e.g. ANTH, Logic)...')}
                            />
                            {searchQuery && (
                                <button
                                    type="button"
                                    className="ml-catalog-search-clear"
                                    onClick={() => {
                                        setSearchQuery('');
                                        searchInputRef.current?.focus();
                                    }}
                                    title={t('ml_clear_search', 'Clear search')}
                                >
                                    <i className="fas fa-times-circle"></i>
                                </button>
                            )}
                            <span className="ml-catalog-search-count">{matchedCount}</span>
                        </div>
                    )}

                    {hasResumable && !searchQuery.trim() && (
                        <div className="ml-resume-banner" onClick={onResumeLastSession}>
                            <div className="ml-resume-left">
                                <span className="ml-resume-eyebrow">
                                    <i className="fas fa-bolt"></i> {t('ml_continue_studying', 'CONTINUE STUDYING')}
                                </span>
                                <h3 className="ml-resume-title">
                                    {resumeProgress.courseCode ? `${resumeProgress.courseCode} • ` : ''}
                                    {resumeProgress.sectionTag ? `${resumeProgress.sectionTag} ` : ''}
                                    {resumeProgress.sectionTitle}
                                </h3>
                                <span className="ml-resume-meta">{resumeProgress.chapterTitle}</span>
                            </div>
                            <div className="ml-resume-play-pill">
                                <i className="fas fa-play"></i>
                                <span>{t('live_resume', 'Resume')}</span>
                            </div>
                        </div>
                    )}

                    {matchedCount === 0 && (
                        <div className="ml-catalog-empty-search">
                            <i className="fas fa-book-open"></i>
                            <p>{t('ml_no_courses_match', 'No courses matched "{query}".').replace('{query}', searchQuery.trim())}</p>
                            <button
                                type="button"
                                className="ml-catalog-reset-btn"
                                onClick={() => setSearchQuery('')}
                            >
                                {t('ml_clear_search_btn', 'Clear Search')}
                            </button>
                        </div>
                    )}
                    <div className="ml-courses-grid" style={matchedCount === 0 ? { display: 'none' } : undefined}>
                        {books.map(b => {
                            const readySections = readyCountByBook[b.id] || 0;
                            const isMatch = !matchedBookIds || matchedBookIds.has(b.id);
                            return (
                                <div 
                                    key={b.id} 
                                    className={`ml-course-card ${isMatch ? '' : 'is-hidden-by-search'}`}
                                    onClick={() => onSelectCourse(b)}
                                    style={b.cover_url ? {
                                        backgroundImage: `linear-gradient(145deg, rgba(14, 14, 18, 0.70) 0%, rgba(10, 10, 14, 0.88) 100%), url("${proxyUrl(b.cover_url)}")`,
                                        backgroundSize: 'cover',
                                        backgroundPosition: 'center'
                                    } : {}}
                                >
                                    <div className="ml-card-top-row">
                                        <div className="ml-card-icon-box">
                                            <i className={`fa-solid ${b.icon || getCachedBook(b.course_code)?.icon || 'fa-book-open'}`}></i>
                                        </div>
                                        <div className="ml-card-top-tags">
                                            {readySections > 0 && (
                                                <span className="ml-voice-cue-chip" title={t('ml_audio_ready_tip', 'Audio Studio Ready')} style={{ display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
                                                    <MironVoiceIcon variant="glyph" size={13} /> {readySections}
                                                </span>
                                            )}
                                            <span className="ml-card-code-tag">{b.course_code || 'COURSE'}</span>
                                        </div>
                                    </div>
                                    <h3 className="ml-card-name">{b.title}</h3>
                                    <div className="ml-card-footer">
                                        <span className="ml-card-count">
                                            {b.toc?.length ? t('ml_chapters_count', '{count} Chapters').replace('{count}', String(b.toc.length)) : t('ml_curriculum_book', 'Curriculum Book')}
                                        </span>
                                        <span className="ml-card-arrow"><i className="fas fa-arrow-right"></i></span>
                                    </div>
                                </div>
                            );
                        })}
                    </div>
                </div>
            )}

            {/* STAGE 1: SCRIPT-DRIVEN CHAPTERS HUB (NO SECTION DROPDOWNS) */}
            {stage === 'toc_select' && selectedBook && (
                <div className="ml-stage-content toc-split-stage">
                    <div className="ml-toc-split-layout">
                        <div className="ml-toc-book-showcase" style={selectedBook.cover_url ? { '--bg-cover': `url("${proxyUrl(selectedBook.cover_url)}")` } : {}}>
                            <div className="ml-showcase-backdrop-blur"></div>
                            <div className="ml-showcase-cover-wrapper">
                                {selectedBook.cover_url ? (
                                    <img src={proxyUrl(selectedBook.cover_url)} className="ml-showcase-cover" alt={selectedBook.title} />
                                ) : (
                                    <div className="ml-showcase-fallback-cover">
                                        <i className={`fa-solid ${selectedBook.icon || 'fa-book-open'}`}></i>
                                    </div>
                                )}
                            </div>
                            <div className="ml-showcase-details">
                                <span className="ml-card-code-tag">{selectedBook.course_code || 'CURRICULUM'}</span>
                                <h2 className="ml-showcase-title">{selectedBook.title}</h2>
                                <p className="ml-showcase-meta">
                                    {t('ml_ready_chapters', '{count} Ready Chapter(s)').replace('{count}', String(chaptersForBook.filter(c => c.isReady).length))}
                                </p>
                                <div className="ml-showcase-prompt-tip">
                                    <MironVoiceIcon size={18} />
                                    <span>{t('ml_toc_tip', 'Tap any chapter to launch the lecture studio & scrub across sections.')}</span>
                                </div>
                            </div>
                        </div>

                        <div className="ml-toc-interactive-pane">
                            <div className="ml-chapters-list">
                                {chaptersForBook.map((ch, idx) => {
                                    const uniqueRowIds = Array.from(new Set(ch.rows.map(r => r.id)));
                                    const completedCount = uniqueRowIds.filter(id => completedLessonIds.has(id)).length;
                                    const pct = uniqueRowIds.length > 0 ? Math.round((completedCount / uniqueRowIds.length) * 100) : 0;
                                    const isResumableChapter = resumeProgress?.bookId === selectedBook.id && resumeProgress?.chapterTitle === ch.chapterTitle;

                                    return (
                                        <div
                                            key={idx}
                                            className={`ml-chapter-card ${ch.isReady ? 'is-ready' : 'is-upcoming'}`}
                                            onClick={() => ch.isReady && onSelectChapter(ch, isResumableChapter ? resumeProgress : null)}
                                        >
                                            <div className="ml-chapter-card-top">
                                                <div className="ml-chapter-badges">
                                                    <span className="ml-chapter-index-pill">CH {idx + 1}</span>
                                                    {ch.isReady ? (
                                                        <span className="ml-lesson-ready-badge">
                                                            <i className="fas fa-circle-play"></i> {ch.sections.length} {ch.sections.length === 1 ? t('ml_section_single', 'Section') : t('ml_section_plural', 'Sections')} • {formatDurationBadge(ch.totalDuration)}
                                                        </span>
                                                    ) : (
                                                        <span className="ml-chapter-upcoming-badge">{t('ml_in_production', 'In Production')}</span>
                                                    )}
                                                </div>
                                                {ch.isReady && (
                                                    <span className="ml-chapter-launch-btn">
                                                        {isResumableChapter ? t('live_resume', 'Resume') : t('ml_play', 'Play')} <i className="fas fa-play"></i>
                                                    </span>
                                                )}
                                            </div>

                                            <h3 className="ml-chapter-card-title">{ch.chapterTitle}</h3>

                                            {ch.isReady && ch.sections.length > 0 && (
                                                <div className="ml-chapter-preview-tags">
                                                    {ch.sections.slice(0, 4).map((s, sIdx) => (
                                                        <span key={sIdx} className="ml-chapter-sec-chip">
                                                            {s.sectionTag || t('ml_part_n', 'Part {n}').replace('{n}', String(sIdx + 1))}
                                                        </span>
                                                    ))}
                                                    {ch.sections.length > 4 && (
                                                        <span className="ml-chapter-sec-chip is-more">{t('ml_more_count', '+{n} more').replace('{n}', String(ch.sections.length - 4))}</span>
                                                    )}
                                                </div>
                                            )}

                                            {ch.isReady && completedCount > 0 && (
                                                <div className="ml-chapter-progress-wrap">
                                                    <div className="ml-chapter-progress-track">
                                                        <div className="ml-chapter-progress-fill" style={{ width: `${pct}%` }}></div>
                                                    </div>
                                                    <span className="ml-chapter-progress-label">{t('ml_done_ratio', '{done}/{total} done').replace('{done}', String(completedCount)).replace('{total}', String(uniqueRowIds.length))}</span>
                                                </div>
                                            )}
                                        </div>
                                    );
                                })}
                            </div>
                        </div>
                    </div>
                </div>
            )}
        </>
    );
};

export default MironCatalogView;