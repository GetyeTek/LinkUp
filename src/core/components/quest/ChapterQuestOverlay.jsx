import React, { useState, useEffect, useCallback, useRef } from 'react';
import { createPortal } from 'react-dom';
import { supabase, usePlatform } from '@linkup-platform/sdk-core';
import {
    loadChapterQuestBundle,
    computeChapterMastery,
    getLessonProgressPct
} from './questEngine.js';
import './ChapterQuestOverlay.css';

const FlashcardArena = React.lazy(() => import('../../../../packages/heaven-academy/components/FlashcardArena.jsx'));
const CheatSheetViewer = React.lazy(() => import('../../../../packages/heaven-academy/components/CheatSheetViewer.jsx'));

const AM_NOTE_RPCS = {
    outline: 'get_amharic_note_chapter_outline',
    page: 'get_amharic_note_page'
};

const formatDur = (secs) => {
    const n = Math.max(0, Math.round(Number(secs) || 0));
    if (!n) return '';
    const m = Math.floor(n / 60);
    const s = n % 60;
    return `${m}:${s < 10 ? '0' : ''}${s}`;
};

const RING_R = 32;
const RING_C = 2 * Math.PI * RING_R;

const ChapterQuestOverlay = ({
    courseKey,
    book,
    initialChapterNum = 1,
    initialSectionKey = null,
    userState = null,
    onStateSaved = null,
    onClose
}) => {
    const { user: userProfile, sessionUser, t } = usePlatform();
    const userId = userProfile?.id || sessionUser?.id || null;

    const [activeChapterNum, setActiveChapterNum] = useState(Number(initialChapterNum) || 1);
    const [bundle, setBundle] = useState(null);
    const [loading, setLoading] = useState(true);
    const [activeSectionKey, setActiveSectionKey] = useState(initialSectionKey);
    const [isDeepOpen, setIsDeepOpen] = useState(false);

    const [checkpoints, setCheckpoints] = useState(() => (
        userState?.checkpoints && typeof userState.checkpoints === 'object' ? userState.checkpoints : {}
    ));

    // Inline viewers launched right on top so closing returns directly here
    const [activeNoteViewer, setActiveNoteViewer] = useState(null);
    const [activeCheatViewer, setActiveCheatViewer] = useState(null);
    const [activeFcSession, setActiveFcSession] = useState(null);
    const [activityTick, setActivityTick] = useState(0);
    const watchingLessonRef = useRef(false);

    const chapterKey = `ch_${activeChapterNum}`;
    const chCheckpoint = checkpoints[chapterKey] || { sections: {}, cheat_pages_read: [] };
    const secStates = chCheckpoint.sections || {};

    const fetchBundle = useCallback(async () => {
        if (!book) return;
        setLoading(true);
        try {
            const loaded = await loadChapterQuestBundle({
                courseCode: courseKey,
                book,
                chapterNum: activeChapterNum,
                userId
            });
            setBundle(loaded);
        } catch (err) {
            console.warn('[ChapterQuest] Load error:', err?.message);
        } finally {
            setLoading(false);
        }
    }, [book, courseKey, activeChapterNum, userId]);

    useEffect(() => {
        fetchBundle();
    }, [fetchBundle]);

    // Refresh duration bars automatically when returning from Miron Studio
    useEffect(() => {
        const refresh = () => {
            setActivityTick(v => v + 1);
            if (watchingLessonRef.current) {
                watchingLessonRef.current = false;
                fetchBundle();
            }
        };
        window.addEventListener('focus', refresh);
        document.addEventListener('visibilitychange', refresh);
        const timer = setInterval(() => {
            setActivityTick(v => v + 1);
        }, 4000);
        return () => {
            window.removeEventListener('focus', refresh);
            document.removeEventListener('visibilitychange', refresh);
            clearInterval(timer);
        };
    }, [fetchBundle]);

    const persistCheckpoints = useCallback(async (nextCheckpoints, nextMasteryPct, nextAllDone) => {
        setCheckpoints(nextCheckpoints);
        if (!userId) return;

        const payload = {
            user_id: userId,
            course_code: courseKey,
            current_chapter_num: activeChapterNum,
            quest_status: nextAllDone ? 'completed' : 'active',
            mastery_pct: Math.max(0, Math.min(100, Math.round(nextMasteryPct || 0))),
            checkpoints: nextCheckpoints,
            last_interacted_at: new Date().toISOString(),
            updated_at: new Date().toISOString()
        };

        onStateSaved?.(courseKey, payload);

        try {
            await supabase
                .from('user_course_state')
                .upsert(payload, { onConflict: 'user_id,course_code' });
        } catch (err) {
            console.warn('[ChapterQuest] Persist error:', err?.message);
        }
    }, [userId, courseKey, activeChapterNum, onStateSaved]);

    const markSectionTouched = useCallback((secKey) => {
        if (!bundle || !secKey) return;
        const curSec = chCheckpoint.sections?.[secKey] || {};
        if (curSec.touched) return;

        const nextCh = {
            ...chCheckpoint,
            sections: {
                ...(chCheckpoint.sections || {}),
                [secKey]: { ...curSec, touched: true }
            }
        };
        const nextAll = { ...checkpoints, [chapterKey]: nextCh };
        const m = computeChapterMastery(bundle.sections, nextCh);
        persistCheckpoints(nextAll, m.masteryPct, m.masteryPct >= 100);
    }, [bundle, chCheckpoint, checkpoints, chapterKey, persistCheckpoints]);

    const saveNotePagesVisited = useCallback((secKey, pages) => {
        if (!bundle || !secKey || !Array.isArray(pages)) return;
        const curSec = chCheckpoint.sections?.[secKey] || {};
        const prevSet = new Set(Array.isArray(curSec.am_pages_read) ? curSec.am_pages_read : []);
        const prevSize = prevSet.size;
        pages.forEach(p => prevSet.add(Number(p)));
        if (prevSet.size === prevSize && curSec.touched) return;

        const nextCh = {
            ...chCheckpoint,
            sections: {
                ...(chCheckpoint.sections || {}),
                [secKey]: {
                    ...curSec,
                    touched: true,
                    am_pages_read: Array.from(prevSet)
                }
            }
        };
        const nextAll = { ...checkpoints, [chapterKey]: nextCh };
        const m = computeChapterMastery(bundle.sections, nextCh);
        persistCheckpoints(nextAll, m.masteryPct, m.masteryPct >= 100);
    }, [bundle, chCheckpoint, checkpoints, chapterKey, persistCheckpoints]);

    const saveCheatPagesVisited = useCallback((pages) => {
        if (!bundle || !Array.isArray(pages)) return;
        const prevSet = new Set(Array.isArray(chCheckpoint.cheat_pages_read) ? chCheckpoint.cheat_pages_read : []);
        const prevSize = prevSet.size;
        pages.forEach(p => prevSet.add(Number(p)));
        if (prevSet.size === prevSize) return;

        const nextCh = { ...chCheckpoint, cheat_pages_read: Array.from(prevSet) };
        const nextAll = { ...checkpoints, [chapterKey]: nextCh };
        const m = computeChapterMastery(bundle.sections, nextCh);
        persistCheckpoints(nextAll, m.masteryPct, m.masteryPct >= 100);
    }, [bundle, chCheckpoint, checkpoints, chapterKey, persistCheckpoints]);

    const saveFlashcardMastery = useCallback((secKey, summary) => {
        if (!bundle || !secKey || !summary) return;
        const curSec = chCheckpoint.sections?.[secKey] || {};
        const prevBest = Number(curSec.fc_mastery || 0);
        const bestScore = Math.max(prevBest, Number(summary.scorePct || 0));

        const nextCh = {
            ...chCheckpoint,
            sections: {
                ...(chCheckpoint.sections || {}),
                [secKey]: {
                    ...curSec,
                    touched: true,
                    fc_mastery: bestScore,
                    fc_reviewed: Number(summary.totalUnique || curSec.fc_reviewed || 0),
                    fc_last_score: Number(summary.scorePct || 0)
                }
            }
        };
        const nextAll = { ...checkpoints, [chapterKey]: nextCh };
        const m = computeChapterMastery(bundle.sections, nextCh);
        persistCheckpoints(nextAll, m.masteryPct, m.masteryPct >= 100);
    }, [bundle, chCheckpoint, checkpoints, chapterKey, persistCheckpoints]);

    const openMicroLesson = (secKey, ml) => {
        markSectionTouched(secKey);
        watchingLessonRef.current = true;
        window.dispatchEvent(new CustomEvent('miron:open-live-session', {
            detail: {
                item: {
                    source_table: 'micro_lessons',
                    source_id: ml.id,
                    sub_key: '',
                    course_code: ml.course_code,
                    chapter_num: ml.chapter_num,
                    chapter_title: ml.chapter_title,
                    title: ml.title,
                    duration_seconds: ml.duration_seconds,
                    deep_link: {
                        action: 'play_micro',
                        lesson_id: ml.id,
                        course_code: ml.course_code,
                        chapter_num: ml.chapter_num,
                        chapter_title: ml.chapter_title
                    }
                }
            }
        }));
    };

    const openDeepDive = (secKey, dd) => {
        markSectionTouched(secKey);
        watchingLessonRef.current = true;
        window.dispatchEvent(new CustomEvent('miron:open-live-session', {
            detail: {
                item: {
                    source_table: 'book_audio_lessons',
                    source_id: dd.id,
                    sub_key: dd.sub_key || '0',
                    course_code: dd.course_code,
                    chapter_num: dd.chapter_num,
                    chapter_title: dd.chapter_title,
                    title: dd.title,
                    duration_seconds: dd.duration_seconds,
                    deep_link: {
                        action: 'play_book_audio',
                        lesson_id: dd.id,
                        course_code: dd.course_code,
                        chapter_num: dd.chapter_num,
                        chapter_title: dd.chapter_title,
                        start_time: dd.start_time || 0
                    }
                }
            }
        }));
    };

    const activeSection = bundle?.sections?.find(s => s.key === activeSectionKey) || null;
    const activeSectionIdx = activeSection ? bundle.sections.findIndex(s => s.key === activeSection.key) : -1;
    const mastery = bundle ? computeChapterMastery(bundle.sections, chCheckpoint) : { masteryPct: 0, masteredCount: 0, testableCount: 0, touchedCount: 0, allTouched: false };

    const getSectionMaterialPct = (sec) => {
        const st = secStates[sec.key] || {};
        const parts = [];

        if (sec.amharicPages.length > 0) {
            const readCount = (Array.isArray(st.am_pages_read) ? st.am_pages_read : []).filter(p =>
                sec.amharicPages.some(ap => Number(ap.page_number) === Number(p))
            ).length;
            parts.push(Math.round((readCount / sec.amharicPages.length) * 100));
        }

        if (sec.microLessons.length > 0) {
            const avg = sec.microLessons.reduce((sum, ml) => sum + getLessonProgressPct('micro_lessons', ml.id, bundle?.activityMap), 0) / sec.microLessons.length;
            parts.push(Math.round(avg));
        }

        if (sec.deepDives.length > 0) {
            const avg = sec.deepDives.reduce((sum, dd) => sum + getLessonProgressPct('book_audio_lessons', dd.id, bundle?.activityMap), 0) / sec.deepDives.length;
            parts.push(Math.round(avg));
        }

        if (sec.flashcards.length > 0) {
            parts.push(Math.max(0, Math.min(100, Number(st.fc_mastery || 0))));
        }

        if (parts.length === 0) return st.touched ? 100 : 0;
        return Math.round(parts.reduce((a, b) => a + b, 0) / parts.length);
    };

    // Keep unused tick dependency referenced for live audio progress updates
    const _tick = activityTick;
    void _tick;

    return createPortal(
        <div className="cq-overlay" onTouchStart={(e) => e.stopPropagation()}>
            <header className="cq-header">
                <button
                    type="button"
                    className="cq-back-btn"
                    onClick={() => {
                        if (activeSection) {
                            setActiveSectionKey(null);
                            setIsDeepOpen(false);
                        } else {
                            onClose?.();
                        }
                    }}
                >
                    <i className="fas fa-chevron-left"></i>
                </button>
                <div className="cq-header-meta">
                    <div className="cq-header-kicker">
                        {courseKey.replace(/_/g, ' ')} • {t('csg_chapter_badge', 'Ch {num}').replace('{num}', String(activeChapterNum))}
                        {activeSection ? ` • ${activeSection.tag}` : ''}
                    </div>
                    <h2 className="cq-header-title">
                        {activeSection
                            ? activeSection.title
                            : (bundle?.chapterTitle || `Chapter ${activeChapterNum}`)}
                    </h2>
                </div>
            </header>

            <main className="cq-body">
                {loading || !bundle ? (
                    <div className="cq-loading">
                        <i className="fas fa-circle-notch fa-spin fa-2x"></i>
                        <span>{t('quest_loading', 'Loading Chapter Quest...')}</span>
                    </div>
                ) : !activeSection ? (
                    /* === LEVEL 1: CHAPTER QUEST MAP === */
                    <div className="cq-inner">
                        <div
                            className="cq-hero"
                            style={bundle.coverUrl ? { backgroundImage: `url("${bundle.coverUrl}")` } : undefined}
                        >
                            <div className="cq-ring-wrap">
                                <svg className="cq-ring-svg" viewBox="0 0 80 80">
                                    <circle className="cq-ring-bg" cx="40" cy="40" r={RING_R} />
                                    <circle
                                        className="cq-ring-fill"
                                        cx="40"
                                        cy="40"
                                        r={RING_R}
                                        strokeDasharray={RING_C}
                                        strokeDashoffset={RING_C * (1 - mastery.masteryPct / 100)}
                                    />
                                </svg>
                                <div className="cq-ring-center">{mastery.masteryPct}%</div>
                            </div>

                            <div className="cq-hero-info">
                                <div className="cq-hero-eyebrow">{t('quest_mastery_ring', 'Chapter Mastery')}</div>
                                <h3 className="cq-hero-title">{bundle.chapterTitle}</h3>
                                <div className="cq-hero-stats">
                                    <span className="cq-hero-pill">
                                        <i className="fas fa-trophy" style={{ color: '#fbbf24' }}></i>
                                        {t('quest_mastered_count', '{done}/{total} mastered')
                                            .replace('{done}', String(mastery.masteredCount))
                                            .replace('{total}', String(mastery.testableCount || bundle.sections.length))}
                                    </span>
                                    <span className="cq-hero-pill">
                                        <i className="fas fa-compass" style={{ color: '#42d7b8' }}></i>
                                        {mastery.touchedCount}/{bundle.sections.length} {t('quest_explored', 'explored')}
                                    </span>
                                </div>
                            </div>
                        </div>

                        {bundle.chapters.length > 1 && (
                            <div className="cq-ch-rail">
                                {bundle.chapters.map((ch) => (
                                    <button
                                        key={ch.num}
                                        type="button"
                                        className={`cq-ch-pill ${ch.num === activeChapterNum ? 'active' : ''}`}
                                        onClick={() => {
                                            setActiveSectionKey(null);
                                            setActiveChapterNum(ch.num);
                                        }}
                                    >
                                        {t('csg_chapter_badge', 'Ch {num}').replace('{num}', String(ch.num))}
                                    </button>
                                ))}
                            </div>
                        )}

                        <div className="cq-sec-list">
                            {bundle.sections.map((sec) => {
                                const st = secStates[sec.key] || {};
                                const fcMastery = Number(st.fc_mastery || 0);
                                const isMastered = sec.flashcards.length > 0 && fcMastery >= 95;
                                const barPct = getSectionMaterialPct(sec);
                                return (
                                    <button
                                        key={sec.key}
                                        type="button"
                                        className={`cq-sec-card ${isMastered ? 'is-mastered' : ''}`}
                                        onClick={() => {
                                            markSectionTouched(sec.key);
                                            setIsDeepOpen(false);
                                            setActiveSectionKey(sec.key);
                                        }}
                                    >
                                        <div className="cq-sec-top">
                                            <div className="cq-sec-left">
                                                <span className="cq-sec-tag">
                                                    {isMastered ? <i className="fas fa-check"></i> : sec.tag}
                                                </span>
                                                <h3 className="cq-sec-title">{sec.title}</h3>
                                            </div>
                                            <span className="cq-sec-pct">
                                                {sec.flashcards.length > 0 ? `${fcMastery}%` : `${barPct}%`}
                                            </span>
                                        </div>

                                        <div className="cq-bar-track">
                                            <div
                                                className="cq-bar-fill"
                                                style={{ width: `${sec.flashcards.length > 0 ? fcMastery : barPct}%` }}
                                            ></div>
                                        </div>

                                        <div className="cq-sec-chips">
                                            {sec.amharicPages.length > 0 && (
                                                <span className="cq-mini-chip am">
                                                    <i className="fas fa-book-open"></i> {sec.amharicPages.length}p
                                                </span>
                                            )}
                                            {sec.microLessons.length > 0 && (
                                                <span className="cq-mini-chip micro">
                                                    <i className="fas fa-film"></i> {sec.microLessons.length}
                                                </span>
                                            )}
                                            {sec.deepDives.length > 0 && (
                                                <span className="cq-mini-chip deep">
                                                    <i className="fas fa-headphones"></i> {sec.deepDives.length}
                                                </span>
                                            )}
                                            {sec.flashcards.length > 0 && (
                                                <span className="cq-mini-chip fc">
                                                    <i className="fas fa-layer-group"></i> {sec.flashcards.length}
                                                </span>
                                            )}
                                        </div>
                                    </button>
                                );
                            })}
                        </div>

                        {/* Final Chapter Boss: Cheat Sheets + Missed Questions Slot */}
                        <div className={`cq-final-card ${!mastery.allTouched ? 'is-locked' : ''}`}>
                            <div className="cq-final-head">
                                <div className="cq-final-ico">
                                    <i className={`fas ${mastery.allTouched ? 'fa-crown' : 'fa-lock'}`}></i>
                                </div>
                                <div style={{ flex: 1, minWidth: 0 }}>
                                    <h3 style={{ margin: 0, fontSize: '0.95rem', fontWeight: 700 }}>
                                        {t('quest_final_wrapup', 'Final Chapter Wrap-Up')}
                                    </h3>
                                    <p style={{ margin: '2px 0 0', fontSize: '0.74rem', color: 'var(--text-secondary-dark)' }}>
                                        {mastery.allTouched
                                            ? t('quest_final_unlocked_desc', 'Lock in the entire chapter with Cheat Sheets and review your missed questions.')
                                            : t('quest_final_locked_desc', 'Explore all {total} sections to unlock Cheat Sheets & Final Review.').replace('{total}', String(bundle.sections.length))}
                                    </p>
                                </div>
                            </div>

                            {mastery.allTouched && (
                                <>
                                    {bundle.cheatSheetPages.length > 0 && (
                                        <div className="cq-bar-track">
                                            <div
                                                className="cq-bar-fill"
                                                style={{
                                                    width: `${Math.round(((chCheckpoint.cheat_pages_read?.length || 0) / bundle.cheatSheetPages.length) * 100)}%`,
                                                    background: 'linear-gradient(90deg, #f59e0b, #fde68a)'
                                                }}
                                            ></div>
                                        </div>
                                    )}
                                    <button
                                        type="button"
                                        className="cq-final-btn"
                                        disabled={bundle.cheatSheetPages.length === 0}
                                        onClick={() => setActiveCheatViewer({
                                            courseCode: bundle.courseKey,
                                            chapterNum: activeChapterNum,
                                            chapterTitle: bundle.chapterTitle
                                        })}
                                    >
                                        <i className="fas fa-bolt"></i>
                                        <span>
                                            {bundle.cheatSheetPages.length > 0
                                                ? t('quest_open_cheatsheet', 'Open Chapter Cheat Sheets ({read}/{total}p)')
                                                    .replace('{read}', String(chCheckpoint.cheat_pages_read?.length || 0))
                                                    .replace('{total}', String(bundle.cheatSheetPages.length))
                                                : t('quest_no_cheatsheets', 'Cheat Sheets Coming Soon')}
                                        </span>
                                    </button>
                                    <button
                                        type="button"
                                        className="cq-final-btn secondary"
                                        onClick={() => setActiveFcSession({
                                            isVault: true,
                                            deck: { course_code: 'VAULT', title: t('flashcards_mistake_vault', 'Mistake Vault') },
                                            cards: []
                                        })}
                                    >
                                        <i className="fas fa-bullseye"></i>
                                        <span>{t('quest_review_missed', 'Review Missed Questions')}</span>
                                    </button>
                                </>
                            )}
                        </div>
                    </div>
                ) : (
                    /* === LEVEL 2: SECTION MISSION VIEW (Amharic Note -> Micro Grid -> Collapsible Deep Dive -> Flashcards -> Next) === */
                    <div className="cq-inner">
                        {(() => {
                            const st = secStates[activeSection.key] || {};
                            const amRead = (Array.isArray(st.am_pages_read) ? st.am_pages_read : []).filter(p =>
                                activeSection.amharicPages.some(ap => Number(ap.page_number) === Number(p))
                            ).length;
                            const amPct = activeSection.amharicPages.length > 0
                                ? Math.round((amRead / activeSection.amharicPages.length) * 100)
                                : 0;
                            const fcMastery = Number(st.fc_mastery || 0);
                            const nextSec = activeSectionIdx >= 0 && activeSectionIdx + 1 < bundle.sections.length
                                ? bundle.sections[activeSectionIdx + 1]
                                : null;

                            return (
                                <>
                                    {/* 1. AMHARIC NOTE */}
                                    <div className="cq-mission-block is-am">
                                        <div className="cq-mb-head">
                                            <div className="cq-mb-title-row">
                                                <span className="cq-mb-ico am"><i className="fas fa-book-open"></i></span>
                                                <div>
                                                    <h3 className="cq-mb-title">{t('quest_step_amharic', 'Read Amharic Note')}</h3>
                                                    <p className="cq-mb-sub">
                                                        {activeSection.amharicPages.length > 0
                                                            ? `${amRead}/${activeSection.amharicPages.length} ${t('quest_pages_read', 'pages read')}`
                                                            : t('quest_not_available_yet', 'Not added for this section yet')}
                                                    </p>
                                                </div>
                                            </div>
                                            {activeSection.amharicPages.length > 0 && (
                                                <span className="cq-sec-pct" style={{ color: '#fbbf24' }}>{amPct}%</span>
                                            )}
                                        </div>
                                        {activeSection.amharicPages.length > 0 && (
                                            <>
                                                <div className="cq-bar-track">
                                                    <div className="cq-bar-fill" style={{ width: `${amPct}%`, background: 'linear-gradient(90deg, #f59e0b, #fde68a)' }}></div>
                                                </div>
                                                <button
                                                    type="button"
                                                    className="cq-mb-cta am"
                                                    onClick={() => {
                                                        markSectionTouched(activeSection.key);
                                                        setActiveNoteViewer({
                                                            secKey: activeSection.key,
                                                            courseCode: bundle.courseKey,
                                                            chapterNum: activeChapterNum,
                                                            chapterTitle: activeSection.title,
                                                            pageNumbers: activeSection.amharicPages.map(p => Number(p.page_number)),
                                                            initialPage: Number(activeSection.amharicPages[0].page_number)
                                                        });
                                                    }}
                                                >
                                                    <i className="fas fa-book-open"></i>
                                                    <span>{amRead > 0 ? t('quest_continue_note', 'Continue Amharic Note') : t('quest_start_note', 'Open Amharic Note')}</span>
                                                </button>
                                            </>
                                        )}
                                    </div>

                                    {/* 2. MICRO LESSONS (HORIZONTAL GRID) */}
                                    {activeSection.microLessons.length > 0 && (
                                        <div className="cq-mission-block is-micro">
                                            <div className="cq-mb-head">
                                                <div className="cq-mb-title-row">
                                                    <span className="cq-mb-ico micro"><i className="fas fa-film"></i></span>
                                                    <div>
                                                        <h3 className="cq-mb-title">{t('quest_step_micro', 'Micro Lessons')}</h3>
                                                        <p className="cq-mb-sub">{activeSection.microLessons.length} {t('quest_short_episodes', 'short visual episodes')}</p>
                                                    </div>
                                                </div>
                                            </div>
                                            <div className="cq-micro-rail">
                                                {activeSection.microLessons.map((ml) => {
                                                    const pct = getLessonProgressPct('micro_lessons', ml.id, bundle.activityMap);
                                                    return (
                                                        <button
                                                            key={ml.id}
                                                            type="button"
                                                            className="cq-micro-card"
                                                            onClick={() => openMicroLesson(activeSection.key, ml)}
                                                        >
                                                            <div className="cq-micro-thumb">
                                                                {ml.thumbnail_url ? (
                                                                    <img src={ml.thumbnail_url} alt={ml.title} loading="lazy" />
                                                                ) : (
                                                                    <i className="fas fa-film" style={{ color: 'rgba(255,255,255,0.28)', fontSize: '1.4rem' }}></i>
                                                                )}
                                                                <span className="cq-micro-play"><i className="fas fa-play"></i></span>
                                                                {ml.duration_seconds > 0 && (
                                                                    <span className="cq-micro-dur">{formatDur(ml.duration_seconds)}</span>
                                                                )}
                                                                {pct > 0 && (
                                                                    <div className="cq-micro-prog"><span style={{ width: `${pct}%` }}></span></div>
                                                                )}
                                                            </div>
                                                            <div className="cq-micro-meta">
                                                                <div className="cq-micro-name">{ml.title}</div>
                                                            </div>
                                                        </button>
                                                    );
                                                })}
                                            </div>
                                        </div>
                                    )}

                                    {/* 3. DIVE DEEPER (COLLAPSIBLE, MAX 3 LESSONS) */}
                                    {activeSection.deepDives.length > 0 && (
                                        <div className="cq-mission-block is-deep">
                                            <button
                                                type="button"
                                                className="cq-deep-toggle"
                                                onClick={() => setIsDeepOpen(prev => !prev)}
                                            >
                                                <span style={{ display: 'inline-flex', alignItems: 'center', gap: '8px' }}>
                                                    <i className="fas fa-headphones"></i>
                                                    <span>
                                                        {t('quest_dive_deeper', 'Dive Deeper')} ({activeSection.deepDives.length})
                                                    </span>
                                                </span>
                                                <i className={`fas fa-chevron-${isDeepOpen ? 'up' : 'down'}`}></i>
                                            </button>

                                            {isDeepOpen && (
                                                <div className="cq-deep-list">
                                                    {activeSection.deepDives.map((dd) => {
                                                        const pct = getLessonProgressPct('book_audio_lessons', dd.id, bundle.activityMap);
                                                        return (
                                                            <button
                                                                key={`${dd.id}-${dd.sub_key}`}
                                                                type="button"
                                                                className="cq-deep-row"
                                                                onClick={() => openDeepDive(activeSection.key, dd)}
                                                            >
                                                                <span className="cq-mb-ico deep"><i className="fas fa-play"></i></span>
                                                                <div className="cq-deep-row-meta">
                                                                    <div className="cq-deep-title">{dd.title}</div>
                                                                    <div className="cq-deep-sub">
                                                                        {formatDur(dd.duration_seconds)}{pct > 0 ? ` • ${pct}%` : ''}
                                                                    </div>
                                                                    {pct > 0 && (
                                                                        <div className="cq-bar-track" style={{ marginTop: '5px', height: '4px' }}>
                                                                            <div className="cq-bar-fill" style={{ width: `${pct}%`, background: '#38bdf8' }}></div>
                                                                        </div>
                                                                    )}
                                                                </div>
                                                            </button>
                                                        );
                                                    })}
                                                </div>
                                            )}
                                        </div>
                                    )}

                                    {/* 4. FLASHCARDS (DRIVES REAL MASTERY SCORE!) */}
                                    <div className="cq-mission-block is-fc">
                                        <div className="cq-mb-head">
                                            <div className="cq-mb-title-row">
                                                <span className="cq-mb-ico fc"><i className="fas fa-layer-group"></i></span>
                                                <div>
                                                    <h3 className="cq-mb-title">{t('quest_step_flashcards', 'Master With Flashcards')}</h3>
                                                    <p className="cq-mb-sub">
                                                        {activeSection.flashcards.length > 0
                                                            ? t('quest_fc_drives_ring', '{count} cards • Score fills your Mastery Ring').replace('{count}', String(activeSection.flashcards.length))
                                                            : t('quest_not_available_yet', 'Not added for this section yet')}
                                                    </p>
                                                </div>
                                            </div>
                                            {activeSection.flashcards.length > 0 && (
                                                <span className="cq-sec-pct">{fcMastery}%</span>
                                            )}
                                        </div>
                                        {activeSection.flashcards.length > 0 && (
                                            <>
                                                <div className="cq-bar-track">
                                                    <div className="cq-bar-fill" style={{ width: `${fcMastery}%` }}></div>
                                                </div>
                                                <button
                                                    type="button"
                                                    className="cq-mb-cta fc"
                                                    onClick={() => {
                                                        markSectionTouched(activeSection.key);
                                                        setActiveFcSession({
                                                            secKey: activeSection.key,
                                                            isVault: false,
                                                            deck: {
                                                                course_code: bundle.courseKey.replace(/_/g, ' '),
                                                                title: activeSection.title,
                                                                section_key: activeSection.key
                                                            },
                                                            cards: activeSection.flashcards
                                                        });
                                                    }}
                                                >
                                                    <i className="fas fa-bolt"></i>
                                                    <span>
                                                        {fcMastery >= 95
                                                            ? t('quest_practice_again', 'Mastered! Practice Again')
                                                            : fcMastery > 0
                                                                ? t('quest_improve_score', 'Improve Score ({pct}%)').replace('{pct}', String(fcMastery))
                                                                : t('quest_start_flashcards', 'Start Flashcard Quiz')}
                                                    </span>
                                                </button>
                                            </>
                                        )}
                                    </div>

                                    {/* 5. ADVANCE TO NEXT SECTION */}
                                    <button
                                        type="button"
                                        className="cq-next-btn"
                                        onClick={() => {
                                            setIsDeepOpen(false);
                                            if (nextSec) {
                                                markSectionTouched(nextSec.key);
                                                setActiveSectionKey(nextSec.key);
                                            } else {
                                                setActiveSectionKey(null);
                                            }
                                        }}
                                    >
                                        <span>
                                            {nextSec
                                                ? t('quest_next_section', 'Next: {title}').replace('{title}', `${nextSec.tag} ${nextSec.title}`)
                                                : t('quest_back_to_map', 'Back to Chapter Map')}
                                        </span>
                                        <i className="fas fa-arrow-right"></i>
                                    </button>
                                </>
                            );
                        })()}
                    </div>
                )}
            </main>

            {/* Section-Scoped Amharic Note Viewer */}
            {activeNoteViewer && (
                <div className="cq-viewer-portal">
                    <React.Suspense fallback={<div className="cq-loading"><i className="fas fa-circle-notch fa-spin fa-2x"></i></div>}>
                        <CheatSheetViewer
                            courseCode={activeNoteViewer.courseCode}
                            chapterNum={activeNoteViewer.chapterNum}
                            chapterTitle={activeNoteViewer.chapterTitle}
                            initialPageNumber={activeNoteViewer.initialPage}
                            restrictPageNumbers={activeNoteViewer.pageNumbers}
                            onPagesVisited={(pages) => saveNotePagesVisited(activeNoteViewer.secKey, pages)}
                            rpcs={AM_NOTE_RPCS}
                            cacheNamespace="am_q"
                            modeLabel="Amharic Notes"
                            personalize={true}
                            onClose={() => setActiveNoteViewer(null)}
                        />
                    </React.Suspense>
                </div>
            )}

            {/* Final Chapter Cheat Sheet Viewer */}
            {activeCheatViewer && (
                <div className="cq-viewer-portal">
                    <React.Suspense fallback={<div className="cq-loading"><i className="fas fa-circle-notch fa-spin fa-2x"></i></div>}>
                        <CheatSheetViewer
                            courseCode={activeCheatViewer.courseCode}
                            chapterNum={activeCheatViewer.chapterNum}
                            chapterTitle={activeCheatViewer.chapterTitle}
                            initialPageNumber={1}
                            onPagesVisited={saveCheatPagesVisited}
                            onClose={() => setActiveCheatViewer(null)}
                        />
                    </React.Suspense>
                </div>
            )}

            {/* Section-Scoped Flashcard Mastery Session */}
            {activeFcSession && (
                <div className="cq-viewer-portal">
                    <React.Suspense fallback={<div className="cq-loading"><i className="fas fa-circle-notch fa-spin fa-2x"></i></div>}>
                        <FlashcardArena
                            deck={activeFcSession.deck}
                            initialCards={activeFcSession.cards}
                            sectionMode={!activeFcSession.isVault}
                            onSessionComplete={!activeFcSession.isVault ? (summary) => saveFlashcardMastery(activeFcSession.secKey, summary) : null}
                            onClose={() => setActiveFcSession(null)}
                        />
                    </React.Suspense>
                </div>
            )}
        </div>,
        document.body
    );
};

export default ChapterQuestOverlay;