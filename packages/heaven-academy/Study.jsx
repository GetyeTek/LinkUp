import React, { useState, useEffect, useRef } from 'react';
import { invokeBookReader } from './api.js';
import BookReader from './BookReader/BookReader.jsx';
import BookShelf from './components/BookShelf.jsx';
import BookCard from './components/BookCard.jsx';
import ExamPavilion from './ExamPavilion.jsx';
import ExamSession from './ExamSession.jsx';
import FlashcardPavilion from './components/FlashcardPavilion.jsx';
import CheatSheetPavilion from './components/CheatSheetPavilion.jsx';
import AmharicNotesPavilion from './components/AmharicNotesPavilion.jsx';
import MathVisualizer from './components/MathVisualizer/MathVisualizer.jsx';
import { supabase, usePlatform, getCachedBookCover, MironVoiceIcon, isCourseEnrolled, openCourseSettings } from '@linkup-platform/sdk-core';
import './Study.css';

const Study = () => {
    const { shell, sessionUser, user: userProfile, unreadCount, routePayload, clearRoutePayload, t } = usePlatform();
    const onOpenActivity = shell.openActivity;
    const [isLibraryOpen, setIsLibraryOpen] = useState(false);
    const [activeExamFromBook, setActiveExamFromBook] = useState(null);
    const [isHeaderExpanded, setIsHeaderExpanded] = useState(false);
    const [activeBook, setActiveBook] = useState(null);
    const [books, setBooks] = useState([]);
    const [universities, setUniversities] = useState([]);
    const [shelfLevel, setShelfLevel] = useState('main'); // 'main' or 'universities'
    const [selectedUniversity, setSelectedUniversity] = useState(null);
    const [isExamPavilionOpen, setIsExamPavilionOpen] = useState(false);
    const [searchQuery, setSearchQuery] = useState('');
    const [isSearchActive, setIsSearchActive] = useState(false);
    const [activeCategory, setActiveCategory] = useState('All');
    const [targetPage, setTargetPage] = useState(undefined);
    const [isFlashcardsOpen, setIsFlashcardsOpen] = useState(false);
    const [isCheatSheetsOpen, setIsCheatSheetsOpen] = useState(false);
    const [isAmharicNotesOpen, setIsAmharicNotesOpen] = useState(false);
    const [isMathVisualizerOpen, setIsMathVisualizerOpen] = useState(false);
    const [lastRead, setLastRead] = useState(null);
    const [obsStats, setObsStats] = useState(null);
    const searchInputRef = useRef(null);
    const wavePathRef = useRef(null);

    useEffect(() => {
        try {
            const saved = localStorage.getItem('linkup_last_book');
            if (saved) {
                setLastRead(JSON.parse(saved));
            }
        } catch (e) {}
    }, []);

    const handleResumeReading = () => {
        if (!lastRead?.id) return;
        setTargetPage(lastRead.page || 1);
        setActiveBook({
            id: lastRead.id,
            title: lastRead.title,
            course_code: lastRead.course_code
        });
    };

    // 1. Fetch Main Books & Universities (with 6-hour localStorage cache)
    useEffect(() => {
        const CACHE_TTL_MS = 6 * 60 * 60 * 1000;
        const mountCatalogBooks = (rawBooks) => {
            const examBook = { 
                id: "exam-trigger-001",
                title: t('exams', 'Exams'), 
                isExamTrigger: true, 
                cover_url: "https://linkup-gateway.getyeteklu2.workers.dev/storage/v1/object/public/book-assets/covers/Exams.jpg" 
            };
            const flashcardBook = {
                id: "flashcard-trigger-001",
                title: t('flashcards', 'Flashcards'),
                isFlashcardTrigger: true,
                cover_url: "https://linkup-gateway.getyeteklu2.workers.dev/storage/v1/object/public/book-assets/covers/Flashcards.jpg"
            };
            const cheatSheetBook = {
                id: "cheatsheet-trigger-001",
                title: t('cheat_sheets', 'Cheat Sheets'),
                isCheatSheetTrigger: true,
                cover_url: null
            };
            const amharicNotesBook = {
                id: "amnotes-trigger-001",
                title: t('amharic_notes', 'Amharic Notes'),
                isAmharicNotesTrigger: true,
                cover_url: null
            };
            setBooks([examBook, flashcardBook, cheatSheetBook, amharicNotesBook, ...rawBooks]);
        };

        let hasFreshBooks = false;
        let hasFreshUnis = false;

        try {
            const cachedBooks = JSON.parse(localStorage.getItem('linkup_books_catalog') || 'null');
            const cachedBooksTs = Number(localStorage.getItem('linkup_books_catalog_ts') || 0);
            if (Array.isArray(cachedBooks) && cachedBooks.length > 0) {
                mountCatalogBooks(cachedBooks);
                if (Date.now() - cachedBooksTs < CACHE_TTL_MS) {
                    hasFreshBooks = true;
                }
            }

            const cachedUnis = JSON.parse(localStorage.getItem('linkup_universities_catalog') || 'null');
            const cachedUnisTs = Number(localStorage.getItem('linkup_universities_catalog_ts') || 0);
            if (Array.isArray(cachedUnis) && cachedUnis.length > 0) {
                setUniversities(cachedUnis);
                if (Date.now() - cachedUnisTs < CACHE_TTL_MS) {
                    hasFreshUnis = true;
                }
            }
        } catch (e) {}

        if (!hasFreshBooks) {
            invokeBookReader({ action: 'list_books' })
                .then(data => {
                    if (data.books) {
                        try {
                            localStorage.setItem('linkup_books_catalog', JSON.stringify(data.books));
                            localStorage.setItem('linkup_books_catalog_ts', String(Date.now()));
                        } catch (e) {}
                        mountCatalogBooks(data.books);
                    }
                })
                .catch(err => console.error(err));
        }

        if (!hasFreshUnis) {
            invokeBookReader({ action: 'list_universities' })
                .then(data => { 
                    if (data.universities) {
                        try {
                            localStorage.setItem('linkup_universities_catalog', JSON.stringify(data.universities));
                            localStorage.setItem('linkup_universities_catalog_ts', String(Date.now()));
                        } catch (e) {}
                        setUniversities(data.universities); 
                    }
                })
                .catch(err => console.error(err));
        }
    }, []);

    // 2. Search Focus Hook
    useEffect(() => {
        if (isSearchActive && searchInputRef.current) {
            searchInputRef.current.focus();
        }
    }, [isSearchActive]);

    // 3. Live Study Momentum & Resume Routing
    useEffect(() => {
        if (!sessionUser?.id) return;
        const cacheKey = `linkup_obs_stats_${sessionUser.id}`;
        try {
            const cached = JSON.parse(localStorage.getItem(cacheKey) || 'null');
            if (cached?.data) {
                setObsStats(cached.data);
                if (Date.now() - (cached.ts || 0) < 2 * 60 * 1000) return;
            }
        } catch (e) {}

        supabase.rpc('get_personal_observatory_data', { p_user_id: sessionUser.id })
            .then(({ data, error }) => {
                if (!error && data) {
                    setObsStats(data);
                    try { localStorage.setItem(cacheKey, JSON.stringify({ ts: Date.now(), data })); } catch (e) {}
                }
            })
            .catch(() => {});
    }, [sessionUser?.id]);

    useEffect(() => {
        if (!routePayload?.action) return;
        if (routePayload.action === 'resume_book' && routePayload.book_id) {
            setTargetPage(routePayload.page || 1);
            setActiveBook({
                id: routePayload.book_id,
                title: routePayload.title,
                course_code: routePayload.course_code
            });
            clearRoutePayload?.();
        } else if (routePayload.action === 'open_exams') {
            setIsExamPavilionOpen(true);
            clearRoutePayload?.();
        } else if (routePayload.action === 'open_flashcards') {
            setIsFlashcardsOpen(true);
            clearRoutePayload?.();
        } else if (routePayload.action === 'open_cheat_sheets') {
            setIsCheatSheetsOpen(true);
            clearRoutePayload?.();
        } else if (routePayload.action === 'open_amharic_notes') {
            setIsAmharicNotesOpen(true);
            clearRoutePayload?.();
        } else if (routePayload.action === 'open_notes_shelf') {
            let last = 'cheat_sheets';
            try { last = localStorage.getItem('linkup_last_notes_mode_v1') || 'cheat_sheets'; } catch (e) {}
            if (last === 'amharic_notes') setIsAmharicNotesOpen(true);
            else setIsCheatSheetsOpen(true);
            clearRoutePayload?.();
        } else if (routePayload.action === 'open_math_visualizer') {
            setIsMathVisualizerOpen(true);
            clearRoutePayload?.();
        }
    }, [routePayload, clearRoutePayload]);

    // 4. Local Module listener for opening ExamSession directly from inline Book checkpoints
    useEffect(() => {
        const handleOpenExam = (e) => setActiveExamFromBook(e.detail.exam);
        window.addEventListener('heaven-academy:open-exam', handleOpenExam);
        return () => window.removeEventListener('heaven-academy:open-exam', handleOpenExam);
    }, []);

    return (
        <div className="tab-content active" id="study-content">
            <div className="study-hub-view">
                <header className="study-header">
                    <h2 className="large-title">{t('study_hub', 'Study Hub')}</h2>
                    <div className="header-actions">
                        <button 
                            className="header-miron-btn" 
                            onClick={() => shell.openMiron()} 
                            title="Chat with Miron AI"
                        >
                            <img src="https://linkup-gateway.getyeteklu2.workers.dev/storage/v1/object/public/avatars/Miron/20260706_101739.png" alt="Miron" className="header-miron-avatar" />
                            <span className="header-miron-pulse"></span>
                        </button>
                        <button className="icon-button notification-btn" onClick={onOpenActivity}>
                            <i className="fas fa-bell"></i>
                            {unreadCount > 0 && <span className="notification-badge">{unreadCount > 9 ? '9+' : unreadCount}</span>}
                        </button>
                        <img 
                            src={userProfile?.avatar_url || `https://ui-avatars.com/api/?name=${encodeURIComponent(userProfile?.full_name || 'Scholar')}&background=1e1e1e&color=42d7b8`} 
                            alt="Profile" 
                            className="profile-avatar" 
                            style={{ width: '36px', height: '36px', cursor: 'pointer' }} 
                            onClick={() => window.dispatchEvent(new CustomEvent('navigate-tab', { detail: { tab: 'profile' } }))}
                        />
                    </div>
                </header>
                
                <div className="study-hub-content scrollable-content">
                    {/* Library Preview / Trigger */}
                    <div id="library-preview-wrapper" className="library-preview-wrapper" onClick={() => setIsLibraryOpen(true)}>
                        <div className="library-fade-overlay"></div>
                        <div className="expand-prompt"><span className="material-symbols-outlined">open_in_full</span> {t('tap_to_expand', 'Tap to expand')}</div>
                        <div className="vignette-bg pt-4">
                            <div className="preview-shelf-inner">
                                <BookShelf 
                                    items={books.filter(b => b.isExamTrigger || b.isFlashcardTrigger || b.isCheatSheetTrigger || b.isAmharicNotesTrigger || isCourseEnrolled(userProfile, b.course_code)).slice(0, 14)} 
                                    previewMode={true} 
                                    onBookClick={setActiveBook} 
                                    onExamTrigger={() => setIsExamPavilionOpen(true)} 
                                    onFlashcardTrigger={() => setIsFlashcardsOpen(true)}
                                    onCheatSheetTrigger={() => setIsCheatSheetsOpen(true)}
                                    onAmharicNotesTrigger={() => setIsAmharicNotesOpen(true)}
                                />
                            </div>
                        </div>
                    </div>

                    <div className="study-section">
                        {/* 1-on-1 Miron Voice Tutor Trigger (Distinct Plan My Day Layout) */}
                        <div 
                            className="compact-trigger" 
                            onClick={() => window.dispatchEvent(new CustomEvent('miron:open-live-session'))}
                        >
                            <div className="compact-orb">
                                <MironVoiceIcon style={{ width: '100%', height: '100%', display: 'block' }} />
                            </div>
                            <div className="compact-text-content">
                                <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                                    <h3 className="compact-title">{t('miron_studio_title', 'Miron Studio')}</h3>
                                    <span className="study-miron-beta-pill">BETA</span>
                                </div>
                                <div className="compact-subtitle">
                                    <div className="typewriter-wrapper">
                                        <span className="typewriter-text">{t('miron_studio_typewriter', 'Episodes & Deep Dives • Tap to start...')}</span>
                                        <span className="blinking-cursor"></span>
                                    </div>
                                </div>
                            </div>
                            <i className="fas fa-chevron-right action-chevron"></i>
                        </div>

                        {/* Current Study Desk Anchor */}
                        {lastRead && (
                            <div 
                                className="resume-study-card" 
                                onClick={handleResumeReading}
                                style={(() => {
                                    const resumeCover = lastRead.cover_url || getCachedBookCover(lastRead.id) || getCachedBookCover(lastRead.course_code);
                                    const isLight = document.documentElement.classList.contains('theme-light');
                                    const overlayGrad = isLight 
                                        ? 'linear-gradient(135deg, rgba(255, 255, 255, 0.90) 0%, rgba(240, 242, 245, 0.95) 100%)'
                                        : 'linear-gradient(135deg, rgba(14, 14, 18, 0.78) 0%, rgba(10, 10, 14, 0.90) 100%)';
                                    return resumeCover ? {
                                        backgroundImage: `${overlayGrad}, url("${resumeCover}")`,
                                        backgroundSize: 'cover',
                                        backgroundPosition: 'center'
                                    } : {};
                                })()}
                            >
                                <div className="resume-book-icon">
                                    <i className="fas fa-bookmark"></i>
                                </div>
                                <div className="resume-info">
                                    <div className="resume-tag">
                                        <span>{lastRead.course_code ? `${lastRead.course_code} • ${t('ml_badge_page', 'Page {p}').replace('{p}', String(lastRead.page || 1))}` : t('ml_badge_page', 'Page {p}').replace('{p}', String(lastRead.page || 1))}</span>
                                    </div>
                                    <h3 className="resume-title">{lastRead.title}</h3>
                                </div>
                                <div className="resume-arrow-box">
                                    <span>{t('resume', 'Resume')}</span>
                                    <i className="fas fa-arrow-right"></i>
                                </div>
                            </div>
                        )}

                        {/* Study Pulse Bento HUD */}
                        {(() => {
                            const todayIdx = (new Date().getDay() + 6) % 7;
                            const fallbackDays = ['M', 'T', 'W', 'T', 'F', 'S', 'S'].map((d, i) => ({
                                day: d,
                                hours: 0,
                                active_seconds: 0,
                                is_today: i === todayIdx
                            }));
                            const weeklyBars = obsStats?.weekly_velocity?.length ? obsStats.weekly_velocity : fallbackDays;
                            const totalWeekHours = weeklyBars.reduce((acc, b) => acc + Math.min(Number(b.hours) || 0, 16), 0);
                            const activeDays = weeklyBars.filter(b => (b.active_seconds || 0) > 0 || (Number(b.hours) || 0) > 0).length;
                            const maxBarHours = Math.max(...weeklyBars.map(b => Math.min(Number(b.hours) || 0, 16)), 1.5);
                            const streak = obsStats?.current_streak || 0;
                            const score = obsStats?.mastery_rating || 0;
                            const rank = obsStats?.my_standing && !obsStats.my_standing.is_hidden ? obsStats.my_standing.rank : null;
                            const quickCourses = books
                                .filter(b => !b.isExamTrigger && !b.isFlashcardTrigger && !b.isCheatSheetTrigger && !b.isAmharicNotesTrigger && isCourseEnrolled(userProfile, b.course_code))
                                .slice(0, 8);

                            return (
                                <div className="study-pulse-shell">
                                    <div className="study-bento-hud">
                                        <div className="bento-rhythm-card">
                                            <div className="bento-rhythm-head">
                                                <div>
                                                    <span className="bento-kicker">{t('observatory_weekly_consistency', 'Weekly Rhythm')}</span>
                                                    <div className="bento-rhythm-metric">
                                                        <strong>{totalWeekHours.toFixed(1)}h</strong>
                                                        <span>{activeDays}/7d</span>
                                                    </div>
                                                </div>
                                                <span className="bento-pulse-dot" aria-hidden="true"></span>
                                            </div>
                                            <div className="bento-bars-row">
                                                {weeklyBars.map((b, idx) => {
                                                    const h = Math.min(Number(b.hours) || 0, 16);
                                                    const pct = h > 0 ? Math.max(20, Math.round((h / maxBarHours) * 100)) : 12;
                                                    return (
                                                        <div key={idx} className={`bento-bar-col ${b.is_today ? 'is-today' : ''} ${h > 0 ? 'has-activity' : ''}`}>
                                                            <div className="bento-bar-track">
                                                                <div className="bento-bar-fill" style={{ height: `${pct}%` }}></div>
                                                            </div>
                                                            <span className="bento-bar-day">{(b.day || '').slice(0, 1)}</span>
                                                        </div>
                                                    );
                                                })}
                                            </div>
                                        </div>

                                        <div className="bento-metrics-stack">
                                            <div className="bento-mini-tile is-streak">
                                                <div className="bento-mini-icon">
                                                    <i className="fas fa-fire"></i>
                                                </div>
                                                <div className="bento-mini-meta">
                                                    <span className="bento-mini-val">{streak}d</span>
                                                    <span className="bento-mini-lbl">{t('observatory_streak', 'Day Streak')}</span>
                                                </div>
                                            </div>

                                            <div className="bento-mini-tile is-score">
                                                <div className="bento-mini-icon">
                                                    <i className="fas fa-trophy"></i>
                                                </div>
                                                <div className="bento-mini-meta">
                                                    <span className="bento-mini-val">{score}</span>
                                                    <span className="bento-mini-lbl">
                                                        {rank ? `#${rank} ${t('obs_pts', 'pts')}` : t('observatory_score', 'Study Score')}
                                                    </span>
                                                </div>
                                            </div>
                                        </div>
                                    </div>

                                    {quickCourses.length > 0 && (
                                        <div className="study-quick-jump">
                                            <div className="quick-jump-label">{t('quick_jump', 'Quick Jump')}</div>
                                            <div className="quick-jump-rail">
                                                {quickCourses.map((course) => (
                                                    <button
                                                        key={course.id}
                                                        type="button"
                                                        className={`quick-jump-pill ${lastRead?.id === course.id ? 'is-active' : ''}`}
                                                        onClick={() => {
                                                            setTargetPage(undefined);
                                                            setActiveBook(course);
                                                        }}
                                                    >
                                                        <span className="quick-pill-dot"></span>
                                                        <span className="quick-pill-text">{course.course_code || course.title}</span>
                                                    </button>
                                                ))}
                                            </div>
                                        </div>
                                    )}
                                </div>
                            );
                        })()}
                    </div>
                </div>
            </div>

            {/* --- FULLSCREEN LIBRARY OVERLAY --- */}
            <div className={`library-fullscreen ${isLibraryOpen ? 'is-expanded' : ''}`}>
                <div style={{ position: 'relative', display: 'flex', height: '100%', flexDirection: 'column' }}>
                    <header className="fullscreen-header">
                        <div className="header-main-row">
                            <button className="icon-button" onClick={() => {
                                if (isSearchActive) {
                                    setIsSearchActive(false);
                                    setSearchQuery('');
                                } else if (shelfLevel === 'universities') {
                                    setShelfLevel('main');
                                } else {
                                    setIsLibraryOpen(false);
                                }
                            }}>
                                <span className="material-symbols-outlined">{isSearchActive ? 'close' : shelfLevel === 'universities' ? 'arrow_back_ios' : 'arrow_back'}</span>
                            </button>
                            
                            {isSearchActive ? (
                                <div className="library-search-dock">
                                    <input 
                                        ref={searchInputRef}
                                        type="text" 
                                        placeholder={shelfLevel === 'main' ? t('study_search_books', "Search books or code (e.g. PHYS 1011)...") : t('select_university', "Search universities...")}
                                        value={searchQuery}
                                        onChange={(e) => setSearchQuery(e.target.value)}
                                    />
                                    {searchQuery && (
                                        <button className="clear-search-btn" onClick={() => setSearchQuery('')}>
                                            <i className="fas fa-times"></i>
                                        </button>
                                    )}
                                </div>
                            ) : (
                                <>
                                    <div 
                                        className={`header-title-wrapper ${isHeaderExpanded ? 'expanded' : ''}`} 
                                        onClick={() => setIsHeaderExpanded(!isHeaderExpanded)}
                                    >
                                        <h2>{shelfLevel === 'main' ? t('my_library', 'My Library') : t('select_university', 'Select University')}</h2>
                                        <span className="material-symbols-outlined chevron-icon">expand_more</span>
                                    </div>
                                    <button className="icon-button" onClick={() => setIsSearchActive(true)}>
                                        <span className="material-symbols-outlined">search</span>
                                    </button>
                                </>
                            )}
                        </div>
                        
                        <div className={`filter-pills-container ${isHeaderExpanded && !isSearchActive ? 'expanded' : ''}`}>
                            <div className="filter-pills library-filters">
                                <div className={`chip ${activeCategory === 'All' ? 'active' : ''}`} onClick={() => setActiveCategory('All')}>{t('all_books', 'All Books')}</div>
                                <div className={`chip ${activeCategory === 'Textbooks' ? 'active' : ''}`} onClick={() => setActiveCategory('Textbooks')}>{t('textbooks', 'Textbooks')}</div>
                                <div className={`chip ${activeCategory === 'Exams' ? 'active' : ''}`} onClick={() => {
                                    setIsExamPavilionOpen(true);
                                }}>{t('exams', 'Exams')}</div>
                                <div className={`chip ${activeCategory === 'Flashcards' ? 'active' : ''}`} onClick={() => {
                                    setActiveCategory('Flashcards');
                                    setIsFlashcardsOpen(true);
                                }}>{t('flashcards', 'Flashcards')}</div>
                                <div className={`chip ${activeCategory === 'CheatSheets' ? 'active' : ''}`} onClick={() => {
                                    setActiveCategory('CheatSheets');
                                    setIsCheatSheetsOpen(true);
                                }}>{t('cheat_sheets', 'Cheat Sheets')}</div>
                                <div className={`chip ${activeCategory === 'AmharicNotes' ? 'active' : ''}`} onClick={() => {
                                    setActiveCategory('AmharicNotes');
                                    setIsAmharicNotesOpen(true);
                                }}>{t('amharic_notes', 'Amharic Notes')}</div>
                            </div>
                        </div>
                    </header>
                    <div className="flex-grow overflow-y-auto py-4 vignette-bg" style={{ flexGrow: 1, overflowY: 'auto', padding: '1rem', position: 'relative' }}>
                        <div style={{ display: 'flex', flexDirection: 'column', gap: '2rem' }}>
                            <div style={{ position: 'relative', display: 'flex', flexDirection: 'column', height: 'auto', paddingBottom: '2rem' }}>
                                {(() => {
                                    const query = searchQuery.toLowerCase().trim();
                                    const matchesItem = (item) => {
                                        const titleMatch = (item.title || item.name || '').toLowerCase().includes(query);
                                        const friendlyMatch = (item.friendly_name || '').toLowerCase().includes(query);
                                        const codeMatch = (item.course_code || '').toLowerCase().includes(query);
                                        return titleMatch || friendlyMatch || codeMatch;
                                    };

                                    const isTool = (b) => b.isExamTrigger || b.isFlashcardTrigger || b.isCheatSheetTrigger || b.isAmharicNotesTrigger;
                                    let currentList = shelfLevel === 'main'
                                        ? books.filter(b => isTool(b) || isCourseEnrolled(userProfile, b.course_code))
                                        : universities;

                                    const hiddenSearchMatch = (shelfLevel === 'main' && query)
                                        ? books.find(b => !isTool(b) && !isCourseEnrolled(userProfile, b.course_code) && matchesItem(b))
                                        : null;
                                    const hasHiddenCourses = shelfLevel === 'main' && books.some(b => !isTool(b) && !isCourseEnrolled(userProfile, b.course_code));
                                    
                                    if (shelfLevel === 'main' && activeCategory === 'Textbooks') {
                                        currentList = currentList.filter(b => !isTool(b));
                                    }

                                    if (query) {
                                        currentList = currentList.filter(matchesItem);
                                    }

                                    const renderHiddenTip = () => {
                                        if (!hiddenSearchMatch) return null;
                                        const cName = hiddenSearchMatch.friendly_name || hiddenSearchMatch.title || hiddenSearchMatch.course_code;
                                        return (
                                            <div style={{
                                                display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '12px',
                                                background: 'rgba(18, 22, 28, 0.9)', border: '1px solid rgba(66, 215, 184, 0.4)',
                                                borderRadius: '14px', padding: '12px 14px', marginBottom: '1rem', color: '#fff',
                                                boxShadow: '0 8px 24px rgba(0,0,0,0.28)'
                                            }}>
                                                <div style={{ minWidth: 0 }}>
                                                    <div style={{ fontSize: '0.86rem', fontWeight: 700, color: '#42d7b8' }}>
                                                        {t('course_tip_hidden_title', 'Looking for {course}?').replace('{course}', cName)}
                                                    </div>
                                                    <div style={{ fontSize: '0.75rem', color: 'rgba(255,255,255,0.75)', marginTop: '2px' }}>
                                                        {t('course_tip_hidden_desc', "{course} isn't active in your semester courses yet.").replace('{course}', cName)}
                                                    </div>
                                                </div>
                                                <button
                                                    type="button"
                                                    onClick={() => { setIsLibraryOpen(false); openCourseSettings(); }}
                                                    style={{
                                                        background: '#42d7b8', color: '#0c0c0c', border: 'none', borderRadius: '99px',
                                                        padding: '8px 12px', fontSize: '0.74rem', fontWeight: 700, cursor: 'pointer', whiteSpace: 'nowrap', flexShrink: 0
                                                    }}
                                                >
                                                    {t('course_tip_hidden_cta', 'Adjust in Settings')}
                                                </button>
                                            </div>
                                        );
                                    };

                                    if (currentList.length === 0) {
                                        return (
                                            <>
                                                {renderHiddenTip()}
                                                <div className="library-search-empty">
                                                    <i className="fas fa-search"></i>
                                                    <p>{query ? t('study_search_empty', 'No materials found matching "{query}".').replace('{query}', searchQuery) : t('course_tip_empty_enrolled', 'No materials found in your active courses yet.')}</p>
                                                    {hasHiddenCourses && !hiddenSearchMatch && (
                                                        <button
                                                            type="button"
                                                            onClick={() => { setIsLibraryOpen(false); openCourseSettings(); }}
                                                            style={{
                                                                marginTop: '6px', background: 'rgba(66, 215, 184, 0.14)', color: 'var(--accent-teal)',
                                                                border: '1px solid rgba(66, 215, 184, 0.4)', borderRadius: '99px', padding: '8px 16px',
                                                                fontSize: '0.8rem', fontWeight: 600, cursor: 'pointer'
                                                            }}
                                                        >
                                                            <i className="fas fa-sliders" style={{ marginRight: '6px' }}></i>
                                                            {t('course_tip_manage', 'Manage Courses')}
                                                        </button>
                                                    )}
                                                </div>
                                            </>
                                        );
                                    }

                                    return (
                                        <>
                                            {renderHiddenTip()}
                                            <BookShelf 
                                                items={currentList} 
                                                isUniversity={shelfLevel === 'universities'}
                                                onBookClick={setActiveBook}
                                                onUniversityClick={(uni) => {
                                                    setSelectedUniversity(uni);
                                                    setIsExamPavilionOpen(true);
                                                }}
                                                onExamTrigger={() => setIsExamPavilionOpen(true)}
                                                onFlashcardTrigger={() => setIsFlashcardsOpen(true)}
                                                onCheatSheetTrigger={() => setIsCheatSheetsOpen(true)}
                                                onAmharicNotesTrigger={() => setIsAmharicNotesOpen(true)}
                                            />
                                        </>
                                    );
                                })()}
                            </div>
                        </div>
                    </div>
                </div>
            </div>

            {/* Overlays */}
            {activeBook && (
                <BookReader 
                    book={activeBook} 
                    onClose={() => { setActiveBook(null); setTargetPage(undefined); }} 
                    targetPageNumber={targetPage}
                />
            )}
            {(isExamPavilionOpen || selectedUniversity) && (
                <ExamPavilion 
                    university={selectedUniversity} 
                    universities={universities}
                    homeUniversityId={userProfile?.university_id}
                    onClose={() => {
                        setIsExamPavilionOpen(false);
                        setSelectedUniversity(null);
                    }} 
                />
            )}
            {activeExamFromBook && <ExamSession exam={activeExamFromBook} onClose={() => setActiveExamFromBook(null)} />}
            


            {isFlashcardsOpen && (
                <FlashcardPavilion onClose={() => setIsFlashcardsOpen(false)} />
            )}
            {isCheatSheetsOpen && (
                <CheatSheetPavilion
                    onClose={() => setIsCheatSheetsOpen(false)}
                    onSwitchMode={(mode) => {
                        if (mode === 'amharic_notes') {
                            setIsCheatSheetsOpen(false);
                            setIsAmharicNotesOpen(true);
                        }
                    }}
                />
            )}
            {isAmharicNotesOpen && (
                <AmharicNotesPavilion
                    onClose={() => setIsAmharicNotesOpen(false)}
                    onSwitchMode={(mode) => {
                        if (mode === 'cheat_sheets') {
                            setIsAmharicNotesOpen(false);
                            setIsCheatSheetsOpen(true);
                        }
                    }}
                />
            )}
            {isMathVisualizerOpen && (
                <MathVisualizer onClose={() => setIsMathVisualizerOpen(false)} />
            )}
        </div>
    );
};

export default Study;