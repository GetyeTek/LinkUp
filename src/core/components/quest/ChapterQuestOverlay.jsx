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
                                <div className={`cq-dots${isDenseDots ? ' is-dense' : ''}`}>
                                    <div className="cq-dots-track">
                                        <div
                                            className="cq-dots-fill"
                                            style={{ width: `${dotLineFillPct}%` }}
                                        />
                                    </div>
                                    {bundle.sections.map((sec, idx) => {
                                        const st = secStates[sec.key] || {};
                                        const pct = getSectionMaterialPct(sec);
                                        return (
                                            <button
                                                key={sec.key || idx}
                                                type="button"
                                                className={`cq-dot${pct >= 100 ? ' is-done' : st.touched ? ' is-touched' : ''}`}
                                                title={sec.title}
                                                onClick={() => {
                                                    markSectionTouched(sec.key);
                                                    setActiveSectionKey(sec.key);
                                                }}
                                            >
                                                <span>{idx + 1}</span>
                                            </button>
                                        );
                                    })}
                                </div>
                            )}
                        </div>

                        <div className="cq-sections">
                            {bundle.sections.map((sec, idx) => {
                                const pct = getSectionMaterialPct(sec);
                                return (
                                    <button
                                        key={sec.key || idx}
                                        type="button"
                                        className="cq-section-card"
                                        onClick={() => {
                                            markSectionTouched(sec.key);
                                            setActiveSectionKey(sec.key);
                                        }}
                                    >
                                        <div className="cq-section-meta">
                                            <span className="cq-section-tag">{sec.tag || `#${idx + 1}`}</span>
                                            <h4 className="cq-section-title">{sec.title}</h4>
                                        </div>
                                        <div className="cq-section-pct">{pct}%</div>
                                    </button>
                                );
                            })}
                        </div>

                        {Array.isArray(bundle.cheatPages) && bundle.cheatPages.length > 0 && (
                            <button
                                type="button"
                                className="cq-cheat-btn"
                                onClick={() => setActiveCheatViewer(bundle.cheatPages)}
                            >
                                <i className="fas fa-bolt"></i>
                                <span>{t('quest_cheat_sheet', 'Quick Cheat Sheet')}</span>
                            </button>
                        )}
                    </div>
                ) : (
                    /* === LEVEL 2: SECTION DETAIL === */
                    <div className="cq-inner">
                        <div className="cq-section-detail-head">
                            <span className="cq-section-tag">{activeSection.tag}</span>
                            <h3 className="cq-section-detail-title">{activeSection.title}</h3>
                            <span className="cq-section-pct">{getSectionMaterialPct(activeSection)}%</span>
                        </div>

                        {activeSection.amharicPages?.length > 0 && (
                            <div className="cq-material-group">
                                <h4>{t('quest_amharic_notes', 'Amharic Notes')}</h4>
                                <button
                                    type="button"
                                    className="cq-material-btn"
                                    onClick={() =>
                                        setActiveNoteViewer({
                                            sectionKey: activeSection.key,
                                            title: activeSection.title,
                                            pages: activeSection.amharicPages,
                                            rpcs: AM_NOTE_RPCS
                                        })
                                    }
                                >
                                    <i className="fas fa-book-open"></i>
                                    <span>
                                        {t('quest_open_notes', 'Read Notes')} ({activeSection.amharicPages.length})
                                    </span>
                                </button>
                            </div>
                        )}

                        {activeSection.microLessons?.length > 0 && (
                            <div className="cq-material-group">
                                <h4>{t('quest_micro_lessons', 'Micro Lessons')}</h4>
                                {activeSection.microLessons.map((ml) => (
                                    <button
                                        key={ml.id}
                                        type="button"
                                        className="cq-material-btn"
                                        onClick={() => openMediaItem(activeSection.key, { ...ml, _kind: 'micro' })}
                                    >
                                        <i className="fas fa-play-circle"></i>
                                        <span>{ml.title}</span>
                                        <small>
                                            {formatDur(ml.duration_seconds)} •{' '}
                                            {getLessonProgressPct('micro_lessons', ml.id, activityMap)}%
                                        </small>
                                    </button>
                                ))}
                            </div>
                        )}

                        {activeSection.deepDives?.length > 0 && (
                            <div className="cq-material-group">
                                <h4>{t('quest_deep_dives', 'Audio Deep Dives')}</h4>
                                {activeSection.deepDives.map((dd) => (
                                    <button
                                        key={dd.id}
                                        type="button"
                                        className="cq-material-btn"
                                        onClick={() => openMediaItem(activeSection.key, { ...dd, _kind: 'deep' })}
                                    >
                                        <i className="fas fa-headphones"></i>
                                        <span>{dd.title}</span>
                                        <small>
                                            {formatDur(dd.duration_seconds)} •{' '}
                                            {getLessonProgressPct('book_audio_lessons', dd.id, activityMap)}%
                                        </small>
                                    </button>
                                ))}
                            </div>
                        )}

                        {activeSection.flashcards?.length > 0 && (
                            <div className="cq-material-group">
                                <h4>{t('quest_flashcards', 'Flashcards')}</h4>
                                <button
                                    type="button"
                                    className="cq-material-btn"
                                    onClick={() =>
                                        setActiveFcSession({
                                            sectionKey: activeSection.key,
                                            title: activeSection.title,
                                            cards: activeSection.flashcards
                                        })
                                    }
                                >
                                    <i className="fas fa-layer-group"></i>
                                    <span>
                                        {t('quest_practice_cards', 'Practice Flashcards')} ({activeSection.flashcards.length})
                                    </span>
                                </button>
                            </div>
                        )}

                        <div className="cq-section-nav">
                            {activeSectionIdx > 0 && (
                                <button
                                    type="button"
                                    className="cq-nav-btn"
                                    onClick={() => {
                                        const prev = bundle.sections[activeSectionIdx - 1];
                                        markSectionTouched(prev.key);
                                        setActiveSectionKey(prev.key);
                                    }}
                                >
                                    <i className="fas fa-chevron-left"></i>
                                    <span>{t('quest_prev_section', 'Previous')}</span>
                                </button>
                            )}
                            {activeSectionIdx >= 0 && activeSectionIdx < bundle.sections.length - 1 && (
                                <button
                                    type="button"
                                    className="cq-nav-btn"
                                    onClick={() => {
                                        const next = bundle.sections[activeSectionIdx + 1];
                                        markSectionTouched(next.key);
                                        setActiveSectionKey(next.key);
                                    }}
                                >
                                    <span>{t('quest_next_section', 'Next')}</span>
                                    <i className="fas fa-chevron-right"></i>
                                </button>
                            )}
                        </div>
                    </div>
                )}
            </main>

            {activeCheatViewer && (
                <React.Suspense fallback={null}>
                    <CheatSheetViewer
                        pages={activeCheatViewer}
                        courseCode={courseKey}
                        chapterNum={activeChapterNum}
                        onPagesVisited={saveCheatPagesVisited}
                        onClose={() => setActiveCheatViewer(null)}
                    />
                </React.Suspense>
            )}

            {activeFcSession && (
                <React.Suspense fallback={null}>
                    <FlashcardArena
                        cards={activeFcSession.cards}
                        title={activeFcSession.title}
                        onComplete={(summary) => saveFlashcardMastery(activeFcSession.sectionKey, summary)}
                        onClose={() => setActiveFcSession(null)}
                    />
                </React.Suspense>
            )}

            {activeNoteViewer && (
                <div className="cq-note-modal">
                    <div className="cq-note-modal-header">
                        <span>{activeNoteViewer.title || bundle?.chapterTitle}</span>
                        <button type="button" onClick={() => setActiveNoteViewer(null)}>
                            <i className="fas fa-times"></i>
                        </button>
                    </div>
                    <div className="cq-note-modal-body">
                        {(activeNoteViewer.pages || []).map((p) => (
                            <div
                                key={p.page_number}
                                className="cq-note-page"
                                onClick={() => saveNotePagesVisited(activeNoteViewer.sectionKey, [p.page_number])}
                            >
                                <span>{p.title || `Page ${p.page_number}`}</span>
                            </div>
                        ))}
                    </div>
                </div>
            )}
        </div>,
        document.body
    );
};

export default ChapterQuestOverlay;