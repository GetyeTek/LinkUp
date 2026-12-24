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
    resumeProgress,
    t,
    onSelectCourse,
    onOpenChapterHub,
    onOpenAllMicro,
    onSelectChapter,
    onResumeLastSession
}) => {
    const [microFilter, setMicroFilter] = useState('all'); // 'all' | 'unwatched' | 'done'

    const exactSvgBySectionTag = useMemo(() => {
        const map = {};
        Object.values(catalogVisualAssets || {}).forEach(asset => {
            if (asset?.asset_type === 'diagram_svg' && asset?.section_tag && asset?.content_payload) {
                const tag = String(asset.section_tag).trim();
                if (tag && !map[tag]) {
                    map[tag] = asset;
                }
            }
        });
        return map;
    }, [catalogVisualAssets]);

    const renderTextbookThumbnail = (sec, book) => {
        const tag = String(sec.sectionTag || '').trim();
        const exactSvg = tag ? exactSvgBySectionTag[tag] : null;
        if (exactSvg) {
            return (
                <div className="ml-lec-thumb ml-lec-thumb-svg" aria-hidden="true">
                    <div
                        className="ml-lec-svg-mini"
                        dangerouslySetInnerHTML={{ __html: exactSvg.content_payload }}
                    />
                    <span className="ml-lec-thumb-play"><i className="fas fa-play"></i></span>
                </div>
            );
        }

        const coverUrl = book?.cover_url ? proxyUrl(book.cover_url) : null;
        return (
            <div
                className="ml-lec-thumb ml-lec-thumb-page"
                style={coverUrl ? { '--lec-cover': `url("${coverUrl}")` } : undefined}
                aria-hidden="true"
            >
                <div className="ml-lec-page-sheet">
                    <span className="ml-lec-page-tag">{tag ? `§ ${tag}` : '§'}</span>
                    <span className="ml-lec-page-line w1"></span>
                    <span className="ml-lec-page-line w2"></span>
                    <span className="ml-lec-page-line w3"></span>
                </div>
                <span className="ml-lec-thumb-wave">
                    <i className="fas fa-headphones"></i>
                </span>
            </div>
        );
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
                                                        <span className="ml-video-ready-badge">
                                                            <i className="fas fa-film"></i> {microEps.length} {microEps.length === 1 ? t('ml_episode_single', 'Video') : t('ml_episode_plural', 'Videos')} • {formatDurationBadge(ch.totalMicroDuration)}
                                                        </span>
                                                    )}
                                                    {hasBook && (
                                                        <span className="ml-lesson-ready-badge">
                                                            <i className="fas fa-headphones"></i> {ch.sections.length} {ch.sections.length === 1 ? t('ml_section_single', 'Section') : t('ml_section_plural', 'Sections')} • {formatDurationBadge(ch.totalDuration)}
                                                        </span>
                                                    )}
                                                    {!ch.isReady && (
                                                        <span className="ml-chapter-upcoming-badge">{t('ml_in_production', 'In Production')}</span>
                                                    )}
                                                </div>
                                                {ch.isReady && (
                                                    <span className={`ml-chapter-launch-btn ${hasMicro ? 'is-video' : ''}`}>
                                                        {isResumableChapter ? t('live_resume', 'Resume') : t('ml_open', 'Open')} <i className="fas fa-chevron-right"></i>
                                                    </span>
                                                )}
                                            </div>

                                            <h3 className="ml-chapter-card-title">{ch.chapterTitle}</h3>

                                            {ch.isReady && completedCount > 0 && (
                                                <div className="ml-chapter-progress-wrap">
                                                    <div className="ml-chapter-progress-track">
                                                        <div className="ml-chapter-progress-fill" style={{ width: `${pct}%` }}></div>
                                                    </div>
                                                    <span className="ml-chapter-progress-label">{t('ml_done_ratio', '{done}/{total} done').replace('{done}', String(completedCount)).replace('{total}', String(uniqueIds.length))}</span>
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

            {/* STAGE 2A: DEDICATED CHAPTER HUB (10-SLIDE VIDEO CAROUSEL + TEXTBOOK LECTURES LIST) */}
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
                        <div className="ml-chhub-hero">
                            <div className="ml-chhub-hero-left">
                                <div className="ml-chhub-hero-tags">
                                    <span className="ml-chapter-index-pill">CH {selectedChapter.chapterNumber || 1}</span>
                                    <span className="ml-card-code-tag">{selectedBook.course_code || 'COURSE'}</span>
                                </div>
                                <h2 className="ml-chhub-title">{selectedChapter.chapterTitle}</h2>
                                <p className="ml-chhub-sub">
                                    {hasMicro && `${microEps.length} ${microEps.length === 1 ? t('ml_episode_single', 'Video') : t('ml_episode_plural', 'Videos')} (${formatDurationBadge(selectedChapter.totalMicroDuration)})`}
                                    {hasMicro && hasBook && ' • '}
                                    {hasBook && `${bookSecs.length} ${bookSecs.length === 1 ? t('ml_section_single', 'Section') : t('ml_section_plural', 'Sections')} (${formatDurationBadge(selectedChapter.totalDuration)})`}
                                </p>
                            </div>
                            <button
                                type="button"
                                className={`ml-chhub-primary-play ${hasMicro ? 'is-video' : ''}`}
                                onClick={() => onSelectChapter(
                                    selectedChapter,
                                    isResumableChapter ? resumeProgress : null,
                                    null,
                                    hasMicro ? 'micro' : 'book'
                                )}
                            >
                                <i className="fas fa-play"></i>
                                <span>{isResumableChapter ? t('live_resume', 'Resume') : (hasMicro ? t('ml_watch_first', 'Watch Episode 1') : t('ml_play_chapter', 'Play Chapter'))}</span>
                            </button>
                        </div>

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
                                        const isEpDone = completedLessonIds.has(ep.id);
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
                                        <span>{t('ml_play_all', 'Play All')}</span>
                                    </button>
                                </div>

                                <div className="ml-lec-list">
                                    {bookSecs.map((sec, sIdx) => {
                                        const isDone = completedLessonIds.has(sec.lessonId);
                                        return (
                                            <button
                                                key={`${sec.lessonId}::${sIdx}`}
                                                type="button"
                                                className={`ml-lec-row-card ${isDone ? 'is-done' : ''}`}
                                                onClick={() => onSelectChapter(
                                                    selectedChapter,
                                                    { lessonId: sec.lessonId, currentTime: sec.startTime || 0, lessonKind: 'book' },
                                                    null,
                                                    'book'
                                                )}
                                            >
                                                <div className="ml-lec-row-left">
                                                    <div className="ml-lec-row-badges">
                                                        <span className="ml-lec-sec-pill">{sec.sectionTag || `Part ${sIdx + 1}`}</span>
                                                        <span className="ml-lec-dur-text">{formatDurationBadge(sec.duration)}</span>
                                                        {isDone && (
                                                            <span className="ml-lec-done-tag">
                                                                <i className="fas fa-check"></i> {t('ml_done', 'Done')}
                                                            </span>
                                                        )}
                                                    </div>
                                                    <h4 className="ml-lec-row-title">{sec.title}</h4>
                                                </div>
                                                {renderTextbookThumbnail(sec, selectedBook)}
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
                                    const isEpDone = completedLessonIds.has(ep.id);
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