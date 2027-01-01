import React, { useState, useEffect, useRef, useCallback } from 'react';
import DOMPurify from 'dompurify';
import { supabase, usePlatform, getFriendlyCourseName, getCachedBook, formatFlashcardText } from '@linkup-platform/sdk-core';
import './FlashcardArena.css';

const BookReader = React.lazy(() => import('../BookReader/BookReader.jsx'));

const CARD_TYPE_META = {
    qa: { label: 'Recall', icon: 'fa-bolt', tone: 'teal' },
    cloze: { label: 'Fill Blank', icon: 'fa-pen-line', tone: 'sky' },
    contrast: { label: 'Compare', icon: 'fa-code-compare', tone: 'indigo' },
    trap: { label: 'Exam Trap', icon: 'fa-triangle-exclamation', tone: 'amber' },
    cause_effect: { label: 'Cause → Effect', icon: 'fa-arrow-right-arrow-left', tone: 'teal' },
    reverse: { label: 'Name It', icon: 'fa-magnifying-glass', tone: 'indigo' },
    application: { label: 'Scenario', icon: 'fa-lightbulb', tone: 'sky' },
    formula_intuition: { label: 'Formula', icon: 'fa-square-root-variable', tone: 'amber' },
    sequence: { label: 'Sequence', icon: 'fa-list-ol', tone: 'teal' }
};

const DIFF_META = {
    tricky: { label: 'Tricky', cls: 'is-tricky' },
    exam_boss: { label: 'Boss', cls: 'is-boss' }
};

const PURIFY_OPTS = {
    ALLOWED_TAGS: ['strong', 'em', 'b', 'i', 'br', 'sub', 'sup', 'code', 'mark', 'span'],
    ALLOWED_ATTR: ['class', 'aria-label']
};

const formatChapterPillLabel = (title, index) => {
    if (!title) return `Ch ${index + 1}`;
    const wordToNum = {
        one: '1', two: '2', three: '3', four: '4', five: '5',
        six: '6', seven: '7', eight: '8', nine: '9', ten: '10',
        eleven: '11', twelve: '12', i: '1', ii: '2', iii: '3',
        iv: '4', v: '5', vi: '6', vii: '7', viii: '8', ix: '9', x: '10'
    };
    const match = title.match(/^(chapter|unit)[-\s:]+([0-9]+|[a-z]+)\b/i);
    if (match) {
        const prefix = match[1].toLowerCase().startsWith('u') ? 'Unit' : 'Ch';
        const rawNum = match[2].toLowerCase();
        const num = wordToNum[rawNum] || rawNum.toUpperCase();
        return `${prefix} ${num}`;
    }
    return title.length > 16 ? title.substring(0, 14) + '...' : title;
};

const sanitizeCard = (c) => ({
    ...c,
    frontHtml: DOMPurify.sanitize(formatFlashcardText(c.front || ''), PURIFY_OPTS),
    backHtml: DOMPurify.sanitize(formatFlashcardText(c.back || ''), PURIFY_OPTS),
    hintHtml: c.hint ? DOMPurify.sanitize(formatFlashcardText(c.hint), PURIFY_OPTS) : ''
});

const FlashcardArena = ({ deck, initialCards = [], onClose, sectionMode = false, onSessionComplete = null }) => {
    const { user: userProfile, t } = usePlatform();
    const isProUser = Boolean(userProfile?.is_pro);
    const isVault = deck?.course_code === 'VAULT';
    const [chapters, setChapters] = useState([]);
    const [selectedChapter, setSelectedChapter] = useState(null);
    const [cards, setCards] = useState(() => (initialCards || []).map(sanitizeCard));
    const [loadingCards, setLoadingCards] = useState(false);
    const [loadingChapters, setLoadingChapters] = useState(!isVault && !sectionMode);

    const [currentIndex, setCurrentIndex] = useState(0);
    const [isFlipped, setIsFlipped] = useState(false);
    const [showHint, setShowHint] = useState(false);
    const [activeBookRef, setActiveBookRef] = useState(null);
    const [stats, setStats] = useState({ hard: 0, good: 0, easy: 0 });
    const [isCompleted, setIsCompleted] = useState(false);

    // In-memory session cache, first-try mastery tracker & atomic review batch buffer
    const cardCacheRef = useRef({});
    const batchQueueRef = useRef([]);
    const firstTryRatingsRef = useRef({});

    // Atomically flush queued reviews to Supabase
    const flushBatchQueue = useCallback(async () => {
        if (batchQueueRef.current.length === 0) return;
        const payloadToFlush = [...batchQueueRef.current];
        batchQueueRef.current = [];

        try {
            await supabase.rpc('record_flashcard_reviews_batch', {
                p_reviews: payloadToFlush
            });
        } catch (err) {
            console.warn('[FlashcardSRS] Batch review flush warning:', err?.message || err);
            // Re-enqueue uncommitted logs on network error
            batchQueueRef.current.push(...payloadToFlush);
        }
    }, []);

    // Flush automatically on unmount, page exit, or app backgrounding
    useEffect(() => {
        const handleVisibilityChange = () => {
            if (document.visibilityState === 'hidden') {
                flushBatchQueue();
            }
        };
        window.addEventListener('visibilitychange', handleVisibilityChange);
        window.addEventListener('beforeunload', flushBatchQueue);

        return () => {
            window.removeEventListener('visibilitychange', handleVisibilityChange);
            window.removeEventListener('beforeunload', flushBatchQueue);
            flushBatchQueue();
        };
    }, [flushBatchQueue]);

    // Synthesize cards via backend SRS queue
    const loadChapterCards = useCallback(async (chapterTitle) => {
        const cacheKey = isVault ? 'vault_all' : chapterTitle;
        if (!cacheKey) return;

        // Flush any pending review logs from prior chapter before switching
        await flushBatchQueue();

        if (cardCacheRef.current[cacheKey]) {
            setCards(cardCacheRef.current[cacheKey]);
            setCurrentIndex(0);
            setIsFlipped(false);
            setIsCompleted(false);
            return;
        }

        setLoadingCards(true);
        try {
            const { data, error } = await supabase.rpc('get_srs_session_queue', {
                p_course_code: isVault ? 'VAULT' : deck.course_code,
                p_chapter_title: isVault ? null : chapterTitle,
                p_limit: isVault ? 50 : 35,
                p_is_vault: isVault
            });

            if (error) throw error;

            let mapped = (data || []).map(c => sanitizeCard({
                id: c.id,
                front: c.front,
                back: c.back,
                hint: c.hint || '',
                memory_hook: c.memory_hook || '',
                card_type: c.card_type || '',
                difficulty: c.difficulty || '',
                ref: c.ref || (c.is_mistake ? 'Exam Review' : deck.title),
                chapter_title: c.chapter_title || (isVault ? 'Mistake Vault' : deck.course_code),
                is_mistake: !!c.is_mistake,
                due_status: c.due_status
            }));

            const enrichIds = mapped.filter(c => c.id && !c.is_mistake).map(c => c.id);
            if (enrichIds.length > 0) {
                try {
                    const { data: metaRows } = await supabase
                        .from('course_flashcards')
                        .select('id, book_id, hint, memory_hook, card_type, difficulty, section_id, section_title, ref_page, snippet')
                        .in('id', enrichIds);
                    if (Array.isArray(metaRows) && metaRows.length > 0) {
                        const metaMap = new Map(metaRows.map(r => [r.id, r]));
                        mapped = mapped.map(c => {
                            const m = metaMap.get(c.id);
                            if (!m) return c;
                            return sanitizeCard({
                                ...c,
                                book_id: c.book_id || m.book_id || null,
                                ref_page: c.ref_page ?? m.ref_page ?? null,
                                snippet: c.snippet || m.snippet || '',
                                hint: c.hint || m.hint || '',
                                memory_hook: c.memory_hook || m.memory_hook || '',
                                card_type: c.card_type || m.card_type || '',
                                difficulty: c.difficulty || m.difficulty || '',
                                section_id: c.section_id || m.section_id || '',
                                section_title: c.section_title || m.section_title || '',
                                ref: c.ref || (m.ref_page ? `Page ${m.ref_page}` : m.section_title)
                            });
                        });
                    }
                } catch (metaErr) {}
            }

            cardCacheRef.current[cacheKey] = mapped;
            setCards(mapped);
            setCurrentIndex(0);
            setIsFlipped(false);
            setShowHint(false);
            setIsCompleted(false);
        } catch (err) {
            console.error('[FlashcardArena] Queue synthesis error:', err);
        } finally {
            setLoadingCards(false);
        }
    }, [deck?.course_code, deck?.title, isVault, flushBatchQueue]);

    // Sync section cards when launched from Chapter Quest
    useEffect(() => {
        if (!sectionMode) return;
        const prepared = (initialCards || []).map(sanitizeCard);
        setCards(prepared);
        setCurrentIndex(0);
        setIsFlipped(false);
        setIsCompleted(false);
        setStats({ hard: 0, good: 0, easy: 0 });
        firstTryRatingsRef.current = {};
        setLoadingChapters(false);
        setLoadingCards(false);
    }, [sectionMode, deck?.section_key]);

    // Initial Chapter Discovery & Persistence Retrieval
    useEffect(() => {
        if (sectionMode) {
            setLoadingChapters(false);
            return;
        }
        if (isVault) {
            setLoadingChapters(false);
            loadChapterCards(null);
            return;
        }

        const resolveChapters = async () => {
            setLoadingChapters(true);
            try {
                let availableChapters = [];
                let chaptersData = null;
                let error = null;
                const chCacheKey = `linkup_fc_chapters_${deck.course_code}`;
                try {
                    const cachedCh = JSON.parse(localStorage.getItem(chCacheKey) || 'null');
                    if (Array.isArray(cachedCh?.chapters) && (Date.now() - (cachedCh.ts || 0) < 6 * 60 * 60 * 1000)) {
                        chaptersData = cachedCh.chapters;
                    }
                } catch (e) {}

                if (!chaptersData) {
                    const res = await supabase.rpc('get_course_flashcard_chapters', { 
                        p_course_code: deck.course_code 
                    });
                    chaptersData = res.data;
                    error = res.error;
                    if (!error && Array.isArray(chaptersData) && chaptersData.length > 0) {
                        try { localStorage.setItem(chCacheKey, JSON.stringify({ ts: Date.now(), chapters: chaptersData })); } catch (e) {}
                    }
                }

                if (!error && chaptersData && chaptersData.length > 0) {
                    availableChapters = chaptersData.map((ch, idx) => ({
                        title: ch.title,
                        label: formatChapterPillLabel(ch.title, idx),
                        is_pro_gated: ch.is_pro_gated
                    }));
                }

                setChapters(availableChapters);

                const savedChapter = localStorage.getItem(`linkup_fc_ch_${deck.course_code}`);
                const candidate = availableChapters.find(c => c.title === savedChapter);
                const isCandidateAllowed = candidate && (!candidate.is_pro_gated || isProUser);
                const initialChapter = isCandidateAllowed 
                    ? candidate.title 
                    : (availableChapters[0]?.title || null);

                if (initialChapter) {
                    setSelectedChapter(initialChapter);
                    loadChapterCards(initialChapter);
                }
            } catch (err) {
                console.error('[FlashcardArena] Chapter header resolution error:', err);
            } finally {
                setLoadingChapters(false);
            }
        };

        resolveChapters();
    }, [deck?.course_code, isVault, sectionMode, loadChapterCards]);

    const handleSelectChapter = (chapter) => {
        const chapterTitle = typeof chapter === 'string' ? chapter : chapter.title;
        const chObj = typeof chapter === 'string' ? chapters.find(c => c.title === chapter) : chapter;

        if (chObj?.is_pro_gated && !isProUser) {
            window.dispatchEvent(new CustomEvent('open-premium-modal'));
            return;
        }

        if (chapterTitle === selectedChapter) return;
        setSelectedChapter(chapterTitle);
        localStorage.setItem(`linkup_fc_ch_${deck.course_code}`, chapterTitle);
        loadChapterCards(chapterTitle);
        if (navigator.vibrate) navigator.vibrate(15);
    };

    const currentCard = cards[currentIndex];
    const progressPct = cards.length > 0 ? ((currentIndex + 1) / cards.length) * 100 : 0;

    const handleFlip = () => {
        if (!currentCard || loadingCards) return;
        setIsFlipped(prev => !prev);
        try { navigator.vibrate?.(12); } catch (e) {}
    };

    const handleRate = (difficulty) => {
        if (!currentCard || loadingCards) return;
        setStats(prev => ({ ...prev, [difficulty]: prev[difficulty] + 1 }));
        try { navigator.vibrate?.(12); } catch (e) {}

        // Track first-try rating per unique card for true mastery scoring (retrying a Hard card won't inflate score)
        if (currentCard?.id && !firstTryRatingsRef.current[currentCard.id]) {
            firstTryRatingsRef.current[currentCard.id] = difficulty;
        }

        // 1. Buffer review in batch queue (0ms main-thread cost)
        if (currentCard?.id) {
            batchQueueRef.current.push({
                card_id: currentCard.id,
                card_type: currentCard.is_mistake ? 'mistake' : 'course',
                difficulty,
                reviewed_at: new Date().toISOString()
            });

            if (batchQueueRef.current.length >= 8) {
                flushBatchQueue();
            }
        }

        // 2. Intra-Session Retry Loop: If Hard (Lapse), re-queue card 3 slots ahead
        if (difficulty === 'hard') {
            setCards(prev => {
                const nextCards = [...prev];
                const insertIndex = Math.min(currentIndex + 4, nextCards.length);
                nextCards.splice(insertIndex, 0, currentCard);
                return nextCards;
            });
        }

        // 3. Instant unflip and advance (fresh card instance mounts face-up without backward spin)
        setIsFlipped(false);
        setShowHint(false);
        if (currentIndex + 1 < cards.length || difficulty === 'hard') {
            setCurrentIndex(prev => prev + 1);
        } else {
            setIsCompleted(true);
            flushBatchQueue();
            if (onSessionComplete) {
                const entries = Object.values(firstTryRatingsRef.current);
                const totalUnique = entries.length || (sectionMode ? initialCards.length : cards.length);
                const easyCount = entries.filter(r => r === 'easy').length;
                const goodCount = entries.filter(r => r === 'good').length;
                const hardCount = entries.filter(r => r === 'hard').length;
                const weightedPoints = easyCount + goodCount + (hardCount * 0.5);
                const scorePct = totalUnique > 0 ? Math.round((weightedPoints / totalUnique) * 100) : 0;
                onSessionComplete({
                    totalUnique,
                    easyCount,
                    goodCount,
                    hardCount,
                    scorePct,
                    ratings: { ...firstTryRatingsRef.current }
                });
            }
        }
    };

    const activePillObject = chapters.find(c => c.title === selectedChapter);

    return (
        <div className="fca-overlay" onTouchStart={(e) => e.stopPropagation()}>
            {!isCompleted ? (
                <>
                    <header className="fca-topbar">
                        <button className="fca-btn-close" onClick={onClose}>
                            <i className="fas fa-times"></i>
                        </button>
                        <span className="fca-counter">
                            {loadingCards ? t('common_loading', 'Loading...') : t('flashcards_card_counter', 'Card {current} / {total}').replace('{current}', String(cards.length > 0 ? currentIndex + 1 : 0)).replace('{total}', String(cards.length))}
                        </span>
                        <div style={{ width: '36px' }}></div>
                    </header>

                    <div className="fca-progress-track">
                        <div className="fca-progress-fill" style={{ width: `${progressPct}%` }}></div>
                    </div>

                    {/* Horizontal Chapter Selector Pill Strip */}
                    {/* Horizontal Chapter Selector Pill Strip */}
                    {!isVault && !sectionMode && chapters.length > 0 && (
                        <nav className="fca-chapter-strip">
                            {chapters.map((ch) => {
                                const isLocked = ch.is_pro_gated && !isProUser;
                                return (
                                    <button 
                                        key={ch.title}
                                        className={`fca-chapter-pill ${selectedChapter === ch.title ? 'active' : ''} ${isLocked ? 'is-locked-pill' : ''}`}
                                        onClick={() => handleSelectChapter(ch)}
                                        title={ch.title}
                                    >
                                        {isLocked ? (
                                            <i className="fas fa-crown" style={{ fontSize: '0.65rem', color: '#f1c40f' }}></i>
                                        ) : selectedChapter === ch.title && loadingCards ? (
                                            <i className="fas fa-circle-notch fa-spin"></i>
                                        ) : (
                                            <i className="fas fa-bookmark" style={{ fontSize: '0.65rem' }}></i>
                                        )}
                                        <span>{ch.label}</span>
                                        {isLocked && <span className="fca-pro-tag">PRO</span>}
                                    </button>
                                );
                            })}
                        </nav>
                    )}

                    <main className="fca-stage">
                        {loadingCards || loadingChapters ? (
                            <div className="fca-loading-wrap">
                                <i className="fas fa-circle-notch fa-spin fa-2x"></i>
                                <p>{t('ac_loading_ch_cards', 'Loading cards for {chapter}...').replace('{chapter}', activePillObject?.label || '')}</p>
                            </div>
                        ) : (!cards || cards.length === 0) ? (
                            <div className="fca-no-cards">
                                <i className="fas fa-box-open fa-2x"></i>
                                <h3>{t('ac_no_ch_cards_title', 'No Cards in Chapter')}</h3>
                                <p>{t('ac_no_ch_cards_desc', 'No flashcards were found for this section yet.')}</p>
                            </div>
                        ) : (
                                                    <div 
                            key={currentCard?.id ? `${currentCard.id}_${currentIndex}` : `card_${currentIndex}`}
                            className={`fca-flip-card ${isFlipped ? 'is-flipped' : ''}`}
                            onClick={handleFlip}
                        >
                                {/* FRONT FACE */}
                                <div className="fca-card-face front">
                                    <div className="fca-front-head">
                                        <span className="fca-topic-tag">
                                            {isVault ? 'Mistake Vault' : getFriendlyCourseName(deck?.course_code, deck?.title || 'COURSE')}
                                            {currentCard?.section_id ? ` • ${currentCard.section_id}` : ''}
                                        </span>
                                        <div className="fca-v2-badges">
                                            {currentCard?.card_type && CARD_TYPE_META[currentCard.card_type] && (
                                                <span className={`fca-type-badge is-${CARD_TYPE_META[currentCard.card_type].tone}`}>
                                                    <i className={`fas ${CARD_TYPE_META[currentCard.card_type].icon}`}></i>
                                                    {CARD_TYPE_META[currentCard.card_type].label}
                                                </span>
                                            )}
                                            {currentCard?.difficulty && DIFF_META[currentCard.difficulty] && (
                                                <span className={`fca-diff-badge ${DIFF_META[currentCard.difficulty].cls}`}>
                                                    {DIFF_META[currentCard.difficulty].label}
                                                </span>
                                            )}
                                        </div>
                                    </div>

                                    <div 
                                        className="fca-prompt-text"
                                        dangerouslySetInnerHTML={{ __html: currentCard.frontHtml || '' }}
                                    />

                                    <div className="fca-front-foot">
                                        {currentCard?.hintHtml && (
                                            <div className="fca-hint-wrap" onClick={(e) => e.stopPropagation()}>
                                                {showHint ? (
                                                    <div className="fca-hint-box" onClick={() => setShowHint(false)}>
                                                        <i className="fas fa-lightbulb"></i>
                                                        <span dangerouslySetInnerHTML={{ __html: currentCard.hintHtml }} />
                                                    </div>
                                                ) : (
                                                    <button type="button" className="fca-hint-btn" onClick={() => setShowHint(true)}>
                                                        <i className="fas fa-lightbulb"></i>
                                                        <span>Hint (አማርኛ)</span>
                                                    </button>
                                                )}
                                            </div>
                                        )}
                                        <div className="fca-tap-hint">
                                            <i className="fas fa-rotate"></i> {t('flashcards_tap_reveal', 'Tap card to reveal answer')}
                                        </div>
                                    </div>
                                </div>

                                {/* BACK FACE */}
                                <div className="fca-card-face back">
                                    <div className="fca-front-head">
                                        <span className="fca-back-label">{t('flashcards_explanation_label', 'Answer')}</span>
                                        {currentCard?.card_type && CARD_TYPE_META[currentCard.card_type] && (
                                            <span className={`fca-type-badge is-${CARD_TYPE_META[currentCard.card_type].tone}`}>
                                                {CARD_TYPE_META[currentCard.card_type].label}
                                            </span>
                                        )}
                                    </div>

                                    <div className="fca-back-center">
                                        <div 
                                            className={`fca-answer-text ${(currentCard.back || '').length <= 80 ? 'is-snap' : ''}`} 
                                            dangerouslySetInnerHTML={{ __html: currentCard.backHtml || '' }} 
                                        />
                                        {currentCard?.memory_hook && (
                                            <div className="fca-hook-pill">
                                                <i className="fas fa-brain"></i>
                                                <span>{currentCard.memory_hook}</span>
                                            </div>
                                        )}
                                    </div>

                                    {(() => {
                                        const cachedBook = getCachedBook(currentCard.book_id) || getCachedBook(deck?.course_code) || getCachedBook(deck?.title);
                                        const targetBookId = currentCard.book_id || cachedBook?.id || null;
                                        const refNum = currentCard.ref_page || (String(currentCard.ref || '').match(/Page\s+(\d+)/i)?.[1] ? parseInt(String(currentCard.ref).match(/Page\s+(\d+)/i)[1], 10) : null);
                                        const canOpenBook = Boolean(targetBookId && (refNum || currentCard.snippet) && !currentCard.is_mistake);
                                        return (
                                            <div className="fca-source-row">
                                                <div className="fca-source-ref">
                                                    <i className="fas fa-bookmark"></i>
                                                    <span>
                                                        {currentCard.ref || currentCard.reference_info || deck?.title || 'Course Textbook'}
                                                        {currentCard.section_title ? ` • ${currentCard.section_title}` : ''}
                                                    </span>
                                                </div>
                                                {canOpenBook && (
                                                    <button
                                                        type="button"
                                                        className="fca-go-book-btn"
                                                        onClick={(e) => {
                                                            e.stopPropagation();
                                                            setActiveBookRef({
                                                                book: cachedBook || {
                                                                    id: targetBookId,
                                                                    title: deck?.title || getFriendlyCourseName(deck?.course_code),
                                                                    course_code: deck?.course_code || ''
                                                                },
                                                                pageNumber: refNum || 1,
                                                                snippet: currentCard.snippet || ''
                                                            });
                                                        }}
                                                    >
                                                        <i className="fas fa-book-open"></i>
                                                        <span>Show in Book</span>
                                                        <i className="fas fa-arrow-right"></i>
                                                    </button>
                                                )}
                                            </div>
                                        );
                                    })()}
                                </div>
                            </div>
                        )}
                    </main>

                    <footer className="fca-footer">
                        {cards.length === 0 || loadingCards ? null : !isFlipped ? (
                            <button className="fca-btn-flip" onClick={handleFlip}>
                                <i className="fas fa-eye"></i> {t('flashcards_show_answer', 'Show Answer')}
                            </button>
                        ) : (
                            <div className="fca-srs-group">
                                <button className="fca-btn-srs hard" onClick={() => handleRate('hard')}>
                                    🔴 {t('flashcards_hard', 'Hard')}
                                </button>
                                <button className="fca-btn-srs good" onClick={() => handleRate('good')}>
                                    🟡 {t('flashcards_good', 'Good')}
                                </button>
                                <button className="fca-btn-srs easy" onClick={() => handleRate('easy')}>
                                    🟢 {t('flashcards_easy', 'Easy')}
                                </button>
                            </div>
                        )}
                    </footer>
                </>
            ) : (
                <main className="fca-summary">
                    <div className="fca-trophy-orb">
                        <i className="fas fa-trophy"></i>
                    </div>
                    <h2>{t('flashcards_session_complete_title', 'Session Complete!')}</h2>
                    <p>{t('flashcards_session_complete_desc', 'You have practiced all cards in this deck. Your spaced repetition schedule has been updated.')}</p>

                    <div className="fca-stats-pill">
                        <div className="fca-stat-col">
                            <span className="num">{cards.length}</span>
                            <span className="lbl">{t('flashcards_reviewed_count', 'Reviewed')}</span>
                        </div>
                        <div className="fca-stat-col" style={{ borderLeft: '1px solid rgba(255,255,255,0.1)', paddingLeft: '16px' }}>
                            <span className="num" style={{ color: 'var(--accent-teal, #42d7b8)' }}>{stats.easy}</span>
                            <span className="lbl">{t('flashcards_easy', 'Easy')}</span>
                        </div>
                        <div className="fca-stat-col" style={{ borderLeft: '1px solid rgba(255,255,255,0.1)', paddingLeft: '16px' }}>
                            <span className="num" style={{ color: '#f1c40f' }}>{stats.good}</span>
                            <span className="lbl">{t('flashcards_good', 'Good')}</span>
                        </div>
                        <div className="fca-stat-col" style={{ borderLeft: '1px solid rgba(255,255,255,0.1)', paddingLeft: '16px' }}>
                            <span className="num" style={{ color: '#ff5f5f' }}>{stats.hard}</span>
                            <span className="lbl">{t('flashcards_hard', 'Hard')}</span>
                        </div>
                    </div>

                    <button className="fca-btn-finish" onClick={() => {
                        firstTryRatingsRef.current = {};
                        if (sectionMode) {
                            setCards((initialCards || []).map(sanitizeCard));
                        }
                        setIsCompleted(false);
                        setCurrentIndex(0);
                        setStats({ hard: 0, good: 0, easy: 0 });
                    }} style={{ marginBottom: '10px', background: 'rgba(255, 255, 255, 0.1)', color: '#fff' }}>
                        {t('flashcards_review_again', 'Review Again')}
                    </button>

                    <button className="fca-btn-finish" onClick={onClose}>
                        {t('flashcards_return_to_decks', 'Return to Decks')}
                    </button>
                </main>
            )}
                    {activeBookRef && (
                <React.Suspense fallback={null}>
                    <BookReader
                        book={activeBookRef.book}
                        targetPageNumber={activeBookRef.pageNumber}
                        targetSnippet={activeBookRef.snippet}
                        zIndexOverride={13500}
                        onClose={() => setActiveBookRef(null)}
                    />
                </React.Suspense>
            )}
</div>
    );
};

export default FlashcardArena;