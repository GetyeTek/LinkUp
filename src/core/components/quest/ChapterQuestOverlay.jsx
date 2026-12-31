import React, { useState, useEffect, useCallback } from 'react';
import { createPortal } from 'react-dom';
import { supabase, usePlatform } from '@linkup-platform/sdk-core';
import {
    loadChapterQuestBundle,
    getCachedChapterBundle,
    refreshCourseActivityMap,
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
    const [bundle, setBundle] = useState(() => getCachedChapterBundle(courseKey, initialChapterNum));
    const [loading, setLoading] = useState(() => !getCachedChapterBundle(courseKey, initialChapterNum));
    const [activeSectionKey, setActiveSectionKey] = useState(initialSectionKey);
    const [activityMap, setActivityMap] = useState(() => getCachedChapterBundle(courseKey, initialChapterNum)?.activityMap || {});

    const [checkpoints, setCheckpoints] = useState(() => (
        userState?.checkpoints && typeof userState.checkpoints === 'object' ? userState.checkpoints : {}
    ));

    const [activeNoteViewer, setActiveNoteViewer] = useState(null);
    const [activeCheatViewer, setActiveCheatViewer] = useState(null);
    const [activeFcSession, setActiveFcSession] = useState(null);

    const chapterKey = `ch_${activeChapterNum}`;
    const chCheckpoint = checkpoints[chapterKey] || { sections: {}, cheat_pages_read: [] };
    const secStates = chCheckpoint.sections || {};

    // Instant 0ms load from session cache; fetches once per chapter per session
    const fetchBundle = useCallback(async () => {
        if (!book) return;
        const cached = getCachedChapterBundle(courseKey, activeChapterNum);
        if (cached) {
            setBundle(cached);
            setActivityMap(cached.activityMap || {});
            setLoading(false);
            return;
        }
        setLoading(true);
        try {
            const loaded = await loadChapterQuestBundle({
                courseCode: courseKey,
                book,
                chapterNum: activeChapterNum,
                userId
            });
            setBundle(loaded);
            setActivityMap(loaded.activityMap || {});
        } catch (err) {
            console.warn('[ChapterQuest] Load error:', err?.message);
        } finally {
            setLoading(false);
        }
    }, [book, courseKey, activeChapterNum, userId]);

    useEffect(() => {
        fetchBundle();
    }, [fetchBundle]);

    // Lightweight refresh ONLY when returning from a Quest-launched video/audio lesson
    useEffect(() => {
        const handleReturnFromLesson = async () => {
            if (!userId) return;
            const freshMap = await refreshCourseActivityMap(courseKey, userId);
            setActivityMap(freshMap);
        };
        window.addEventListener('miron:quest-lesson-closed', handleReturnFromLesson);
        return () => window.removeEventListener('miron:quest-lesson-closed', handleReturnFromLesson);
    }, [courseKey, userId]);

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

    const saveChapterState = useCallback((nextChBase) => {
        if (!bundle) return;
        const m = computeChapterMastery(bundle.sections, nextChBase);
        const nextCh = { ...nextChBase, mastery_pct: m.masteryPct };
        const nextAll = { ...checkpoints, [chapterKey]: nextCh };
        persistCheckpoints(nextAll, m.masteryPct, m.masteryPct >= 100);
    }, [bundle, checkpoints, chapterKey, persistCheckpoints]);

    const markSectionTouched = useCallback((secKey) => {
        if (!bundle || !secKey) return;
        const curSec = chCheckpoint.sections?.[secKey] || {};
        if (curSec.touched) return;

        const nextChBase = {
            ...chCheckpoint,
            sections: {
                ...(chCheckpoint.sections || {}),
                [secKey]: { ...curSec, touched: true }
            }
        };
        saveChapterState(nextChBase);
    }, [bundle, chCheckpoint, saveChapterState]);

    const saveNotePagesVisited = useCallback((secKey, pages) => {
        if (!bundle || !secKey || !Array.isArray(pages)) return;
        const curSec = chCheckpoint.sections?.[secKey] || {};
        const prevSet = new Set(Array.isArray(curSec.am_pages_read) ? curSec.am_pages_read : []);
        const prevSize = prevSet.size;
        pages.forEach(p => prevSet.add(Number(p)));
        if (prevSet.size === prevSize && curSec.touched) return;

        const nextChBase = {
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
        saveChapterState(nextChBase);
    }, [bundle, chCheckpoint, saveChapterState]);

    const saveCheatPagesVisited = useCallback((pages) => {
        if (!bundle || !Array.isArray(pages)) return;
        const prevSet = new Set(Array.isArray(chCheckpoint.cheat_pages_read) ? chCheckpoint.cheat_pages_read : []);
        const prevSize = prevSet.size;
        pages.forEach(p => prevSet.add(Number(p)));
        if (prevSet.size === prevSize) return;

        saveChapterState({ ...chCheckpoint, cheat_pages_read: Array.from(prevSet) });
    }, [bundle, chCheckpoint, saveChapterState]);

    const saveFlashcardMastery = useCallback((secKey, summary) => {
        if (!bundle || !secKey || !summary) return;
        const curSec = chCheckpoint.sections?.[secKey] || {};
        const prevBest = Number(curSec.fc_mastery || 0);
        const bestScore = Math.max(prevBest, Number(summary.scorePct || 0));

        const nextChBase = {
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
        saveChapterState(nextChBase);
    }, [bundle, chCheckpoint, saveChapterState]);

    const openMediaItem = (secKey, media) => {
        markSectionTouched(secKey);
        const isMicro = media._kind === 'micro';
        window.dispatchEvent(new CustomEvent('miron:open-live-session', {
            detail: {
                fromQuest: true,
                item: {
                    source_table: isMicro ? 'micro_lessons' : 'book_audio_lessons',
                    source_id: media.id,
                    sub_key: isMicro ? '' : (media.sub_key || '0'),
                    course_code: media.course_code,
                    chapter_num: media.chapter_num,
                    chapter_title: media.chapter_title,
                    title: media.title,
                    duration_seconds: media.duration_seconds,
                    deep_link: isMicro ? {
                        action: 'play_micro',
                        lesson_id: media.id,
                        course_code: media.course_code,
                        chapter_num: media.chapter_num,
                        chapter_title: media.chapter_title
                    } : {
                        action: 'play_book_audio',
                        lesson_id: media.id,
                        course_code: media.course_code,
                        chapter_num: media.chapter_num,
                        chapter_title: media.chapter_title,
                        start_time: media.start_time || 0
                    }
                }
            }
        }));
    };

    const activeSection = bundle?.sections?.find(s => s.key === activeSectionKey) || null;
    const activeSectionIdx = activeSection ? bundle.sections.findIndex(s => s.key === activeSection.key) : -1;
    const mastery = bundle ? computeChapterMastery(bundle.sections, chCheckpoint) : { masteryPct: 0, slicePct: 0, masteredCount: 0, testableCount: 0, touchedCount: 0, allTouched: false };
    const isDenseDots = (bundle?.sections?.length || 0) > 10;
    const dotLineFillPct = bundle?.sections?.length
        ? Math.min(100, Math.round(((mastery.masteredCount || mastery.touchedCount * 0.35) / bundle.sections.length) * 100))
        : 0;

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
            const avg = sec.microLessons.reduce((sum, ml) => sum + getLessonProgressPct('micro_lessons', ml.id, activityMap), 0) / sec.microLessons.length;
            parts.push(Math.round(avg));
        }
        if (sec.deepDives.length > 0) {
            const avg = sec.deepDives.reduce((sum, dd) => sum + getLessonProgressPct('book_audio_lessons', dd.id, activityMap), 0) / sec.deepDives.length;
            parts.push(Math.round(avg));
        }
        if (sec.flashcards.length > 0) {
            parts.push(Math.max(0, Math.min(100, Number(st.fc_mastery || 0))));
        }
        if (parts.length === 0) return st.touched ? 100 : 0;
        return Math.round(parts.reduce((a, b) => a + b, 0) / parts.length);
    };

    return createPortal(
        <div className="cq-overlay" onTouchStart={(e) => e.stopPropagation()}>
            <header className="cq-header">
                <button
                    type="button"
                    className="cq-back-btn"
                    onClick={() => {
                        if (activeSection) {
                            setActiveSectionKey(null);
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
                            <div className="cq-hero-top">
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

                            {bundle.sections.length > 0 && (
                                <div className="hqc-dots-wrap" style={{ marginTop: 0 }}>
                                    <div className="hqc-dots-track">
                                        <div className="hqc-dots-line-bg">
                                            <div className="hqc-dots-line-fill" style={{ width: `${dotLineFillPct}%` }}></div>
                                        </div>
                                        {bundle.sections.map((sec) => {
                                            const st = secStates[sec.key] || {};
                                            const fcScore = Number(st.fc_mastery || 0);
                                            const isMastered = sec.flashcards.length > 0 && fcScore >= 95;
                                            const isPartial = !isMastered && (fcScore > 0 || Boolean(st.touched));
                                            return (
                                                <button
                                                    key={sec.key}
                                                    type="button"
                                                    className={`hqc-cp-dot ${isDenseDots ? 'is-dense' : ''} ${isMastered ? 'is-mastered' : isPartial ? 'is-partial' : ''}`}
                                                    onClick={() => {
                                                        markSectionTouched(sec.key);
                                                        setActiveSectionKey(sec.key);
                                                    }}
                                                    title={`${sec.tag} ${sec.title}`}
                                                />
                                            );
                                        })}
                                        <span className={`hqc-cp-dot is-final ${mastery.allTouched ? 'is-mastered' : ''}`} />
                                    </div>
                                </div>
                            )}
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
                                const cardThumb = sec.amharicThumbUri || sec.microLessons[0]?.thumbnail_url || sec.deepDives[0]?.thumbnail_url || '';
                                return (
                                    <button
                                        key={sec.key}
                                        type="button"
                                        className={`cq-sec-card ${isMastered ? 'is-mastered' : ''}`}
                                        onClick={() => {
                                            markSectionTouched(sec.key);
                                            setActiveSectionKey(sec.key);
                                        }}
                                    >
                                        <div className="cq-sec-top">
                                            <div className="cq-sec-left">
                                                <span className="cq-sec-thumb">
                                                    {cardThumb ? (
                                                        <img src={cardThumb} alt="" loading="lazy" />
                                                    ) : isMastered ? (
                                                        <i className="fas fa-check"></i>
                                                    ) : (
                                                        sec.tag
                                                    )}
                                                </span>
                                                <div className="cq-sec-title-col">
                                                    <div className="cq-sec-tag-inline">
                                                        {sec.tag}{isMastered ? ' • ✓' : ''}
                                                    </div>
                                                    <h3 className="cq-sec-title">{sec.title}</h3>
                                                </div>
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
                                    {mastery.allTouched && bundle.cheatSheetThumbUri ? (
                                        <img src={bundle.cheatSheetThumbUri} alt="" />
                                    ) : (
                                        <i className={`fas ${mastery.allTouched ? 'fa-crown' : 'fa-lock'}`}></i>
                                    )}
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
                    /* === LEVEL 2: PROGRESSIVE CONQUEST PATH (1. Note -> 2. Unified Watch & Listen Rail -> 3. Flashcard Boss) === */
                    <div className="cq-inner">
                        {(() => {
                            const st = secStates[activeSection.key] || {};
                            const amRead = (Array.isArray(st.am_pages_read) ? st.am_pages_read : []).filter(p =>
                                activeSection.amharicPages.some(ap => Number(ap.page_number) === Number(p))
                            ).length;
                            const amTotal = activeSection.amharicPages.length;
                            const amPct = amTotal > 0 ? Math.round((amRead / amTotal) * 100) : 0;
                            const amDone = amTotal > 0 && amRead >= amTotal;

                            const unifiedMedia = [
                                ...activeSection.microLessons.map(m => ({ ...m, _kind: 'micro' })),
                                ...activeSection.deepDives.map(d => ({ ...d, _kind: 'deep' }))
                            ];
                            const mediaDone = unifiedMedia.length > 0 && unifiedMedia.every(item =>
                                getLessonProgressPct(item._kind === 'micro' ? 'micro_lessons' : 'book_audio_lessons', item.id, activityMap) >= 85
                            );

                            const fcCount = activeSection.flashcards.length;
                            const fcMastery = Number(st.fc_mastery || 0);
                            const fcDone = fcCount > 0 && fcMastery >= 95;

                            const steps = [];
                            if (amTotal > 0) steps.push('am');
                            if (unifiedMedia.length > 0) steps.push('media');
                            if (fcCount > 0) steps.push('fc');

                            const nextSec = activeSectionIdx >= 0 && activeSectionIdx + 1 < bundle.sections.length
                                ? bundle.sections[activeSectionIdx + 1]
                                : null;

                            return (
                                <>
                                    <div className="cq-path">
                                        {steps.map((stepType, idx) => {
                                            const isLast = idx === steps.length - 1;
                                            const isDone = stepType === 'am' ? amDone : stepType === 'media' ? mediaDone : fcDone;
                                            const isCurrent = !isDone && (idx === 0 || (
                                                steps[idx - 1] === 'am' ? amDone :
                                                steps[idx - 1] === 'media' ? mediaDone : fcDone
                                            ));

                                            return (
                                                <div key={stepType} className="cq-path-step">
                                                    <div className="cq-path-rail">
                                                        <span className={`cq-step-node ${isDone ? 'is-done' : isCurrent ? 'is-active' : ''}`}>
                                                            {isDone ? <i className="fas fa-check"></i> : (idx + 1)}
                                                        </span>
                                                        {!isLast && <span className={`cq-step-line ${isDone ? 'is-done' : ''}`}></span>}
                                                    </div>

                                                    <div className="cq-step-content">
                                                        {stepType === 'am' && (
                                                            <div className="cq-mission-block is-am">
                                                                {activeSection.amharicThumbUri && (
                                                                    <div
                                                                        className="cq-note-banner"
                                                                        style={{ backgroundImage: `url("${activeSection.amharicThumbUri}")` }}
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
                                                                        <div className="cq-note-banner-meta">
                                                                            <span style={{ fontFamily: "'Roboto Mono', monospace", fontSize: '0.66rem', fontWeight: 800, color: '#fde68a', textTransform: 'uppercase' }}>
                                                                                {t('quest_step_amharic', 'Read Amharic Note')}
                                                                            </span>
                                                                            <span style={{ fontFamily: "'Roboto Mono', monospace", fontSize: '0.7rem', fontWeight: 800, color: '#fff' }}>
                                                                                {amRead}/{amTotal}p
                                                                            </span>
                                                                        </div>
                                                                    </div>
                                                                )}
                                                                <div className="cq-mb-inner">
                                                                    <div className="cq-mb-head">
                                                                        <div className="cq-mb-title-row">
                                                                            <span className="cq-mb-ico am"><i className="fas fa-book-open"></i></span>
                                                                            <div>
                                                                                <h3 className="cq-mb-title">{t('quest_step_amharic', 'Read Amharic Note')}</h3>
                                                                                <p className="cq-mb-sub">{amRead}/{amTotal} {t('quest_pages_read', 'pages read')}</p>
                                                                            </div>
                                                                        </div>
                                                                        <span className="cq-sec-pct" style={{ color: '#fbbf24' }}>{amPct}%</span>
                                                                    </div>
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
                                                                </div>
                                                            </div>
                                                        )}

                                                        {stepType === 'media' && (
                                                            <div className="cq-mission-block is-media">
                                                                <div className="cq-mb-inner">
                                                                    <div className="cq-mb-head">
                                                                        <div className="cq-mb-title-row">
                                                                            <span className="cq-mb-ico micro"><i className="fas fa-film"></i></span>
                                                                            <div>
                                                                                <h3 className="cq-mb-title">{t('quest_watch_listen', 'Watch & Listen')}</h3>
                                                                                <p className="cq-mb-sub">{t('quest_watch_listen_sub', 'Visual episodes & deep dives')}</p>
                                                                            </div>
                                                                        </div>
                                                                        <span className="cq-mini-chip micro">{unifiedMedia.length}</span>
                                                                    </div>
                                                                    <div className="cq-media-rail">
                                                                        {unifiedMedia.map((item) => {
                                                                            const isDeep = item._kind === 'deep';
                                                                            const pct = getLessonProgressPct(isDeep ? 'book_audio_lessons' : 'micro_lessons', item.id, activityMap);
                                                                            return (
                                                                                <button
                                                                                    key={`${item._kind}-${item.id}-${item.sub_key || '0'}`}
                                                                                    type="button"
                                                                                    className={`cq-media-card ${isDeep ? 'is-deep' : ''}`}
                                                                                    onClick={() => openMediaItem(activeSection.key, item)}
                                                                                >
                                                                                    <div className="cq-media-thumb">
                                                                                        {item.thumbnail_url ? (
                                                                                            <img src={item.thumbnail_url} alt={item.title} loading="lazy" />
                                                                                        ) : (
                                                                                            <i
                                                                                                className={`fas ${isDeep ? 'fa-headphones' : 'fa-film'}`}
                                                                                                style={{ color: 'rgba(255,255,255,0.28)', fontSize: '1.4rem' }}
                                                                                            ></i>
                                                                                        )}
                                                                                        <span className="cq-media-kind-badge">
                                                                                            {isDeep ? t('quest_badge_deep', 'Deep Dive') : t('quest_badge_episode', 'Episode')}
                                                                                        </span>
                                                                                        <span className="cq-media-play">
                                                                                            <i className={`fas ${isDeep ? 'fa-headphones' : 'fa-play'}`}></i>
                                                                                        </span>
                                                                                        {item.duration_seconds > 0 && (
                                                                                            <span className="cq-media-dur">{formatDur(item.duration_seconds)}</span>
                                                                                        )}
                                                                                        {pct > 0 && (
                                                                                            <div className="cq-media-prog"><span style={{ width: `${pct}%` }}></span></div>
                                                                                        )}
                                                                                    </div>
                                                                                    <div className="cq-media-meta">
                                                                                        <div className="cq-media-name">{item.title}</div>
                                                                                    </div>
                                                                                </button>
                                                                            );
                                                                        })}
                                                                    </div>
                                                                </div>
                                                            </div>
                                                        )}

                                                        {stepType === 'fc' && (
                                                            <div className="cq-mission-block is-fc">
                                                                <div className="cq-mb-inner">
                                                                    <div className="cq-mb-head">
                                                                        <div className="cq-mb-title-row">
                                                                            <span className="cq-mb-ico fc"><i className="fas fa-layer-group"></i></span>
                                                                            <div>
                                                                                <h3 className="cq-mb-title">{t('quest_step_flashcards', 'Master With Flashcards')}</h3>
                                                                                <p className="cq-mb-sub">{fcCount} {t('ac_cards_word', 'Cards')}</p>
                                                                            </div>
                                                                        </div>
                                                                        {mastery.slicePct > 0 && (
                                                                            <span className="cq-slice-badge">
                                                                                {t('quest_worth_pct', 'Worth +{pct}% mastery').replace('{pct}', String(mastery.slicePct))}
                                                                            </span>
                                                                        )}
                                                                    </div>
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
                                                                </div>
                                                            </div>
                                                        )}
                                                    </div>
                                                </div>
                                            );
                                        })}
                                    </div>

                                    <button
                                        type="button"
                                        className={`cq-next-btn ${!nextSec && mastery.allTouched ? 'is-wrapup' : ''}`}
                                        onClick={() => {
                                            if (nextSec) {
                                                markSectionTouched(nextSec.key);
                                                setActiveSectionKey(nextSec.key);
                                            } else if (mastery.allTouched && bundle.cheatSheetPages.length > 0) {
                                                setActiveSectionKey(null);
                                                setActiveCheatViewer({
                                                    courseCode: bundle.courseKey,
                                                    chapterNum: activeChapterNum,
                                                    chapterTitle: bundle.chapterTitle
                                                });
                                            } else {
                                                setActiveSectionKey(null);
                                            }
                                        }}
                                    >
                                        <span>
                                            {nextSec
                                                ? t('quest_next_section', 'Next: {title}').replace('{title}', `${nextSec.tag} ${nextSec.title}`)
                                                : mastery.allTouched
                                                    ? t('quest_open_wrapup', 'Open Chapter Wrap-Up')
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