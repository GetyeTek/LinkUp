import React, { useState, useRef, useEffect, useMemo, useDeferredValue } from 'react';
import { getCachedBook, MironVoiceIcon } from '@linkup-platform/sdk-core';
import { proxyUrl } from './useMironLecture.js';

const formatDurationBadge = (totalSecs) => {
    const mins = Math.max(1, Math.round((totalSecs || 0) / 60));
    return `${mins} min`;
};

const normCode = (c) => String(c || '').trim().toUpperCase().replace(/\s+/g, '_');

const MironCatalogView = ({
    stage,
    books,
    selectedBook,
    chaptersForBook = [],
    selectedChapter = null,
    catalogVisualAssets = {},
    readyLessonRows = [],
    readyMicroRows = [],
    completedLessonIds = new Set(),
    lessonProgressMap = {},
    resumeProgress,
    t,
    onSelectCourse,
    onOpenChapterHub,
    onOpenAllMicro,
    onSelectChapter,
    onResumeLastSession
}) => {
    const [microFilter, setMicroFilter] = useState('all'); // 'all' | 'unwatched' | 'done'

    const getLessonPct = (lessonId, startTime = 0, segDuration = 0) => {
        if (!lessonId) return 0;
        if (completedLessonIds.has(lessonId)) return 100;
        const prog = lessonProgressMap[lessonId];
        if (!prog) return 0;
        if (segDuration > 0) {
            const cur = Number(prog.currentTime || 0);
            if (cur >= startTime + segDuration - 1) return 100;
            if (cur <= startTime + 0.5) return 0;
            return Math.min(99, Math.max(4, Math.round(((cur - startTime) / segDuration) * 100)));
        }
        return Math.min(100, Math.max(0, Number(prog.pct || 0)));
    };
    const readyCountByBook = React.useMemo(() => {
        const map = {};
        readyLessonRows.forEach(r => {
            map[r.book_id] = (map[r.book_id] || 0) + 1;
        });
        return map;
    }, [readyLessonRows]);

    const readyMicroCountByCourse = React.useMemo(() => {
        const map = {};
        readyMicroRows.forEach(r => {
            const k = normCode(r.course_code);
            if (k) map[k] = (map[k] || 0) + 1;
        });
        return map;
    }, [readyMicroRows]);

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
                            const readyVideos = readyMicroCountByCourse[normCode(b.course_code)] || 0;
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
                                            <i className={`fa-solid ${b.icon || getCachedBook(b.course_code)?.icon || (readyVideos > 0 && readySections === 0 ? 'fa-film' : 'fa-book-open')}`}></i>
                                        </div>
                                        <div className="ml-card-top-tags">
                                            {readyVideos > 0 && (
                                                <span className="ml-video-cue-chip" title={t('ml_video_ready_tip', 'Visual Video Episodes Ready')}>
                                                    <i className="fas fa-film"></i> {readyVideos}
                                                </span>
                                            )}
                                            {readySections > 0 && (
                                                <span className="ml-voice-cue-chip" title={t('ml_audio_ready_tip', 'Audio Studio Ready')} style={{ display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
                                                    <MironVoiceIcon size={15} /> {readySections}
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
                                    <span>{t('ml_toc_tip_hub', 'Tap any chapter to explore visual episodes & textbook lectures.')}</span>
                                </div>
                            </div>
                        </div>

                        <div className="ml-toc-interactive-pane">
                            <div className="ml-chapters-list">
                                {chaptersForBook.map((ch, idx) => {
                                    const microEps = Array.isArray(ch.microEpisodes) ? ch.microEpisodes : [];
                                    const hasMicro = microEps.length > 0;
                                    const hasBook = Array.isArray(ch.rows) && ch.rows.length > 0;
                                    const uniqueIds = Array.from(new Set([
                                        ...ch.rows.map(r => r.id),
                                        ...microEps.map(m => m.id)
                                    ]));
                                    const completedCount = uniqueIds.filter(id => completedLessonIds.has(id)).length;
                                    const pct = uniqueIds.length > 0 ? Math.round((completedCount / uniqueIds.length) * 100) : 0;
                                    const isResumableChapter = (resumeProgress?.bookId === selectedBook.id || normCode(resumeProgress?.courseCode) === normCode(selectedBook.course_code)) &&
                                        (resumeProgress?.chapterTitle === ch.chapterTitle || uniqueIds.includes(resumeProgress?.lessonId));

                                    const hasAnyProgress = pct > 0 || uniqueIds.some(id => getLessonPct(id) > 0);
                                    const avgPct = pct > 0 ? pct : (uniqueIds.length > 0
                                        ? Math.round(uniqueIds.reduce((sum, id) => sum + getLessonPct(id), 0) / uniqueIds.length)
                                        : 0);

                                    return (
                                        <div
                                            key={ch.chapterKey || idx}
                                            className={`ml-chapter-card ${ch.isReady ? 'is-ready' : 'is-upcoming'}`}
                                            onClick={() => ch.isReady && (onOpenChapterHub ? onOpenChapterHub(ch) : onSelectChapter(ch, isResumableChapter ? resumeProgress : null))}
                                        >
                                            <div className="ml-chapter-card-top">
                                                <div className="ml-chapter-badges">
                                                    <span className="ml-chapter-index-pill">CH {ch.chapterNumber || idx + 1}</span>
                                                    {hasMicro && (
                                                        <span className="ml-video-ready-badge" title="Visual Video Episodes">
                                                            <i className="fas fa-film"></i> {microEps.length}
                                                        </span>
                                                    )}
                                                    {hasBook && (
                                                        <span className="ml-lesson-ready-badge" title="Textbook Audio Lectures">
                                                            <i className="fas fa-headphones"></i> {ch.sections.length}
                                                        </span>
                                                    )}
                                                    {!ch.isReady && (
                                                        <span className="ml-chapter-upcoming-badge">{t('ml_in_production', 'In Production')}</span>
                                                    )}
                                                </div>
                                                {ch.isReady && (
                                                    isResumableChapter ? (
                                                        <span className={`ml-chapter-launch-btn ${hasMicro ? 'is-video' : ''}`}>
                                                            {t('live_resume', 'Resume')} <i className="fas fa-play"></i>
                                                        </span>
                                                    ) : (
                                                        <span className="ml-chapter-chevron-hint">
                                                            <i className="fas fa-chevron-right"></i>
                                                        </span>
                                                    )
                                                )}
                                            </div>

                                            <h3 className="ml-chapter-card-title">{ch.chapterTitle}</h3>

                                            {ch.isReady && hasAnyProgress && avgPct > 0 && (
                                                <div className="ml-chapter-progress-wrap">
                                                    <div className="ml-chapter-progress-track">
                                                        <div className="ml-chapter-progress-fill" style={{ width: `${avgPct}%` }}></div>
                                                    </div>
                                                    {completedCount > 0 && (
                                                        <span className="ml-chapter-progress-label">{completedCount}/{uniqueIds.length}</span>
                                                    )}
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

            {/* STAGE 2A: DEDICATED CHAPTER HUB (10-SLIDE VIDEO CAROUSEL + COMPACT TEXTBOOK LECTURES PLAYLIST) */}
            {stage === 'chapter_hub' && selectedBook && selectedChapter && (() => {
                const microEps = Array.isArray(selectedChapter.microEpisodes) ? selectedChapter.microEpisodes : [];
                const topTenEps = microEps.slice(0, 10);
                const bookSecs = Array.isArray(selectedChapter.sections) ? selectedChapter.sections : [];
                const hasMicro = microEps.length > 0;
                const hasBook = Array.isArray(selectedChapter.rows) && selectedChapter.rows.length > 0 && bookSecs.length > 0;
                const isResumableChapter = (resumeProgress?.bookId === selectedBook.id || normCode(resumeProgress?.courseCode) === normCode(selectedBook.course_code)) &&
                    (resumeProgress?.chapterTitle === selectedChapter.chapterTitle ||
                        microEps.some(ep => ep.id === resumeProgress?.lessonId) ||
                        selectedChapter.rows?.some(r => r.id === resumeProgress?.lessonId));

                return (
                    <div className="ml-stage-content ml-chapter-hub-stage">
                        {hasMicro && (
                            <section className="ml-chhub-section">
                                <div className="ml-chhub-sec-head">
                                    <div className="ml-chhub-sec-title-row">
                                        <span className="ml-chhub-sec-icon is-video"><i className="fas fa-film"></i></span>
                                        <h3>{t('ml_visual_episodes', 'Visual Episodes')}</h3>
                                        <span className="ml-chhub-sec-count">{microEps.length}</span>
                                    </div>
                                    <button
                                        type="button"
                                        className="ml-chhub-show-all-btn"
                                        onClick={() => {
                                            setMicroFilter('all');
                                            onOpenAllMicro?.();
                                        }}
                                    >
                                        <span>{t('ml_show_all', 'Show All')}</span>
                                        <i className="fas fa-arrow-right"></i>
                                    </button>
                                </div>

                                <div className="ml-chhub-carousel">
                                    {topTenEps.map((ep, epIdx) => {
                                        const epPct = getLessonPct(ep.id);
                                        const isEpDone = epPct >= 100;
                                        return (
                                            <button
                                                key={ep.id || epIdx}
                                                type="button"
                                                className={`ml-chhub-slide-card ${isEpDone ? 'is-done' : ''}`}
                                                onClick={() => onSelectChapter(
                                                    selectedChapter,
                                                    isResumableChapter && resumeProgress?.lessonId === ep.id ? resumeProgress : null,
                                                    null,
                                                    'micro',
                                                    ep.id
                                                )}
                                            >
                                                <div className="ml-chhub-slide-media">
                                                    {ep.thumbnail_url ? (
                                                        <img src={proxyUrl(ep.thumbnail_url)} alt={ep.section_title} loading="lazy" />
                                                    ) : (
                                                        <div className="ml-ep-thumb-fallback">
                                                            <i className="fas fa-film"></i>
                                                        </div>
                                                    )}
                                                    <span className="ml-chhub-slide-play"><i className="fas fa-play"></i></span>
                                                    <span className="ml-ep-dur-pill">{formatDurationBadge(ep.duration_seconds)}</span>
                                                    {isEpDone && <span className="ml-ep-done-pill"><i className="fas fa-check"></i></span>}
                                                    {epPct > 0 && (
                                                        <div className="ml-ep-progress-track">
                                                            <div className={`ml-ep-progress-fill ${isEpDone ? 'is-done' : ''}`} style={{ width: `${epPct}%` }}></div>
                                                        </div>
                                                    )}
                                                </div>
                                                <div className="ml-chhub-slide-meta">
                                                    <span className="ml-ep-num-tag">EP {ep.script_number || epIdx + 1}</span>
                                                    <span className="ml-chhub-slide-title">{ep.section_title}</span>
                                                </div>
                                            </button>
                                        );
                                    })}
                                </div>
                            </section>
                        )}

                        {hasBook && (
                            <section className="ml-chhub-section">
                                <div className="ml-chhub-sec-head">
                                    <div className="ml-chhub-sec-title-row">
                                        <span className="ml-chhub-sec-icon is-book"><i className="fas fa-headphones"></i></span>
                                        <h3>{t('ml_textbook_lectures', 'Textbook Lectures')}</h3>
                                        <span className="ml-chhub-sec-count">{bookSecs.length}</span>
                                    </div>
                                    <button
                                        type="button"
                                        className="ml-chhub-show-all-btn is-book"
                                        onClick={() => onSelectChapter(
                                            selectedChapter,
                                            isResumableChapter && resumeProgress?.lessonKind === 'book' ? resumeProgress : null,
                                            null,
                                            'book'
                                        )}
                                    >
                                        <i className="fas fa-play"></i>
                                        <span>{isResumableChapter && resumeProgress?.lessonKind === 'book' ? t('live_resume', 'Resume') : t('ml_play_all', 'Play All')}</span>
                                    </button>
                                </div>

                                <div className="ml-lec-playlist">
                                    {bookSecs.map((sec, sIdx) => {
                                        const secPct = getLessonPct(sec.lessonId, sec.startTime || 0, sec.duration || 0);
                                        const isDone = secPct >= 100;
                                        return (
                                            <button
                                                key={`${sec.lessonId}::${sIdx}`}
                                                type="button"
                                                className={`ml-lec-playlist-row ${isDone ? 'is-done' : ''}`}
                                                onClick={() => onSelectChapter(
                                                    selectedChapter,
                                                    { lessonId: sec.lessonId, currentTime: sec.startTime || 0, lessonKind: 'book' },
                                                    null,
                                                    'book'
                                                )}
                                            >
                                                <div className="ml-lec-row-main">
                                                    <div className="ml-lec-row-left">
                                                        <div className="ml-lec-row-badges">
                                                            <span className="ml-lec-sec-pill">{sec.sectionTag || `${sIdx + 1}`}</span>
                                                            <span className="ml-lec-dur-text">{formatDurationBadge(sec.duration)}</span>
                                                        </div>
                                                        <h4 className="ml-lec-row-title">{sec.title}</h4>
                                                    </div>
                                                    <span className={`ml-lec-play-ring ${isDone ? 'is-done' : (secPct > 0 ? 'is-in-progress' : '')}`}>
                                                        <i className={`fas ${isDone ? 'fa-check' : 'fa-play'}`}></i>
                                                    </span>
                                                </div>
                                                {secPct > 0 && (
                                                    <div className="ml-lec-progress-track">
                                                        <div className={`ml-lec-progress-fill ${isDone ? 'is-done' : ''}`} style={{ width: `${secPct}%` }}></div>
                                                    </div>
                                                )}
                                            </button>
                                        );
                                    })}
                                </div>
                            </section>
                        )}
                    </div>
                );
            })()}

            {/* STAGE 2B: DEDICATED ALL VISUAL EPISODES GRID SCREEN */}
            {stage === 'micro_all' && selectedBook && selectedChapter && (() => {
                const allEps = Array.isArray(selectedChapter.microEpisodes) ? selectedChapter.microEpisodes : [];
                const filteredEps = allEps.filter(ep => {
                    const isDone = completedLessonIds.has(ep.id);
                    if (microFilter === 'done') return isDone;
                    if (microFilter === 'unwatched') return !isDone;
                    return true;
                });

                return (
                    <div className="ml-stage-content ml-micro-all-stage">
                        <div className="ml-micro-all-toolbar">
                            <div>
                                <span className="ml-chapter-index-pill">CH {selectedChapter.chapterNumber || 1}</span>
                                <h2 className="ml-micro-all-heading">{selectedChapter.chapterTitle}</h2>
                            </div>
                            <div className="ml-micro-filter-pills">
                                <button
                                    type="button"
                                    className={`ml-micro-fpill ${microFilter === 'all' ? 'active' : ''}`}
                                    onClick={() => setMicroFilter('all')}
                                >
                                    {t('ml_filter_all', 'All')} ({allEps.length})
                                </button>
                                <button
                                    type="button"
                                    className={`ml-micro-fpill ${microFilter === 'unwatched' ? 'active' : ''}`}
                                    onClick={() => setMicroFilter('unwatched')}
                                >
                                    {t('ml_filter_unwatched', 'Unwatched')}
                                </button>
                                <button
                                    type="button"
                                    className={`ml-micro-fpill ${microFilter === 'done' ? 'active' : ''}`}
                                    onClick={() => setMicroFilter('done')}
                                >
                                    {t('ml_filter_completed', 'Done')}
                                </button>
                            </div>
                        </div>

                        {filteredEps.length === 0 ? (
                            <div className="ml-catalog-empty-search">
                                <i className="fas fa-film"></i>
                                <p>{t('ml_no_videos_filter', 'No episodes match this filter.')}</p>
                            </div>
                        ) : (
                            <div className="ml-micro-all-grid">
                                {filteredEps.map((ep, epIdx) => {
                                    const epPct = getLessonPct(ep.id);
                                    const isEpDone = epPct >= 100;
                                    return (
                                        <button
                                            key={ep.id || epIdx}
                                            type="button"
                                            className={`ml-micro-grid-card ${isEpDone ? 'is-done' : ''}`}
                                            onClick={() => onSelectChapter(
                                                selectedChapter,
                                                resumeProgress?.lessonId === ep.id ? resumeProgress : null,
                                                null,
                                                'micro',
                                                ep.id
                                            )}
                                        >
                                            <div className="ml-micro-grid-media">
                                                {ep.thumbnail_url ? (
                                                    <img src={proxyUrl(ep.thumbnail_url)} alt={ep.section_title} loading="lazy" />
                                                ) : (
                                                    <div className="ml-ep-thumb-fallback">
                                                        <i className="fas fa-film"></i>
                                                    </div>
                                                )}
                                                <span className="ml-chhub-slide-play"><i className="fas fa-play"></i></span>
                                                <span className="ml-ep-dur-pill">{formatDurationBadge(ep.duration_seconds)}</span>
                                                {isEpDone && <span className="ml-ep-done-pill"><i className="fas fa-check"></i></span>}
                                                {epPct > 0 && (
                                                    <div className="ml-ep-progress-track">
                                                        <div className={`ml-ep-progress-fill ${isEpDone ? 'is-done' : ''}`} style={{ width: `${epPct}%` }}></div>
                                                    </div>
                                                )}
                                            </div>
                                            <div className="ml-micro-grid-body">
                                                <span className="ml-ep-num-tag">EP {ep.script_number || epIdx + 1}</span>
                                                <h4 className="ml-micro-grid-title">{ep.section_title}</h4>
                                            </div>
                                        </button>
                                    );
                                })}
                            </div>
                        )}
                    </div>
                );
            })()}
        </>
    );
};

export default MironCatalogView;