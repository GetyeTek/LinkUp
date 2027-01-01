import React, { useState, useEffect, useMemo, useRef } from 'react';
import { usePlatform, normalizeCourseKey } from '@linkup-platform/sdk-core';
import {
    loadQuestBooksCached,
    loadUserCourseStatesCached,
    upsertCachedUserCourseState,
    loadChapterQuestBundle,
    getCachedChapterBundle,
    extractBookChapters,
    computeChapterMastery,
    proxyMediaUrl
} from './questEngine.js';
import ChapterQuestOverlay from './ChapterQuestOverlay.jsx';
import './HomeQuestCard.css';

const RING_R = 28;
const RING_C = 2 * Math.PI * RING_R;

const getChapterMasteryFromState = (stateObj, chNum) => {
    const chKey = `ch_${chNum}`;
    const savedChPct = stateObj?.checkpoints?.[chKey]?.mastery_pct;
    if (typeof savedChPct === 'number') return Math.max(0, Math.min(100, savedChPct));
    if (Number(stateObj?.current_chapter_num) === Number(chNum)) {
        return Math.max(0, Math.min(100, Number(stateObj?.mastery_pct || 0)));
    }
    return 0;
};

const HomeQuestCard = ({ deadlines = [] }) => {
    const { user: userProfile, sessionUser, t } = usePlatform();
    const userId = userProfile?.id || sessionUser?.id || null;
    const deadlinesRef = useRef(deadlines);
    deadlinesRef.current = deadlines;

    const enrolledKeys = useMemo(() => {
        const raw = userProfile?.enrolled_courses;
        if (!Array.isArray(raw) || raw.length === 0) return [];
        return Array.from(new Set(raw.map(normalizeCourseKey).filter(Boolean)));
    }, [userProfile?.enrolled_courses]);
    const enrolledKeyStr = enrolledKeys.join('|');

    const [booksByKey, setBooksByKey] = useState({});
    const [statesByKey, setStatesByKey] = useState({});
    const [activeCourseKey, setActiveCourseKey] = useState('');
    const [activeTabPill, setActiveTabPill] = useState('quest'); // 'quest' | 'courses'
    const [isMoreOpen, setIsMoreOpen] = useState(false);
    const [activeBundle, setActiveBundle] = useState(null);
    const [overlayConfig, setOverlayConfig] = useState(null);

    useEffect(() => {
        if (!userId || !enrolledKeyStr) return;
        let cancelled = false;
        const keys = enrolledKeyStr.split('|').filter(Boolean);

        Promise.all([
            loadQuestBooksCached(),
            loadUserCourseStatesCached(userId)
        ]).then(([bMap, sMap]) => {
            if (cancelled) return;
            setBooksByKey(bMap || {});
            setStatesByKey(sMap || {});

            setActiveCourseKey((prev) => {
                if (prev && keys.includes(prev)) return prev;
                const activeRow = keys.find(k => sMap?.[k]?.quest_status === 'active');
                if (activeRow) return activeRow;

                const latestDeadlines = deadlinesRef.current;
                if (Array.isArray(latestDeadlines) && latestDeadlines.length > 0) {
                    const deadlineHit = keys.find(k => {
                        const codeClean = k.replace(/_/g, ' ').toLowerCase();
                        const bTitle = String(bMap?.[k]?.friendly_name || bMap?.[k]?.title || '').toLowerCase();
                        return latestDeadlines.some(d => {
                            const hay = `${d.title || ''} ${d.channel_name || ''}`.toLowerCase();
                            return hay.includes(codeClean) || (bTitle && hay.includes(bTitle));
                        });
                    });
                    if (deadlineHit) return deadlineHit;
                }
                return keys[0];
            });
        }).catch(() => {});

        return () => { cancelled = true; };
    }, [userId, enrolledKeyStr]);

    const currentKey = enrolledKeys.includes(activeCourseKey) ? activeCourseKey : enrolledKeys[0];
    const currentBook = booksByKey[currentKey] || null;
    const currentState = statesByKey[currentKey] || null;
    const chapters = useMemo(() => extractBookChapters(currentBook?.toc || []), [currentBook]);
    const chosenChNum = Number(currentState?.current_chapter_num || currentState?.starting_chapter_num || 1);
    const currentChapter = chapters.find(c => c.num === chosenChNum) || chapters[0] || { num: 1, title: 'Chapter 1', node: {} };

    // Load active chapter's REAL non-empty sections for the dotted conquest progress track (cached!)
    useEffect(() => {
        if (!currentKey || !currentBook || !currentChapter?.num) return;
        const cached = getCachedChapterBundle(currentKey, currentChapter.num);
        if (cached) {
            setActiveBundle(cached);
            return;
        }
        let cancelled = false;
        loadChapterQuestBundle({
            courseCode: currentKey,
            book: currentBook,
            chapterNum: currentChapter.num,
            userId
        }).then((b) => {
            if (!cancelled) setActiveBundle(b);
        }).catch(() => {});
        return () => { cancelled = true; };
    }, [currentKey, currentBook, currentChapter?.num, userId]);

    // Strictly hidden until student picks semester courses
    if (enrolledKeys.length === 0 || !currentBook) return null;

    const chCheckpoint = currentState?.checkpoints?.[`ch_${currentChapter.num}`] || { sections: {} };
    const secStates = chCheckpoint.sections || {};
    const sections = activeBundle && activeBundle.courseKey === currentKey && activeBundle.chapterNum === currentChapter.num
        ? activeBundle.sections
        : [];
    const masteryStats = sections.length > 0
        ? computeChapterMastery(sections, chCheckpoint)
        : {
            masteryPct: getChapterMasteryFromState(currentState, currentChapter.num),
            masteredCount: 0,
            testableCount: 0,
            touchedCount: 0,
            allTouched: false
        };

    const masteryPct = masteryStats.masteryPct;

    // Curated "More Quests" (max 3 picks: next chapter in this course + up to 2 other enrolled courses)
    const moreQuests = [];
    const nextChObj = chapters.find(c => c.num > currentChapter.num);
    if (nextChObj) {
        moreQuests.push({
            id: `${currentKey}::${nextChObj.num}`,
            courseKey: currentKey,
            chapterNum: nextChObj.num,
            badge: t('quest_next_chapter_pick', 'Next Chapter'),
            title: nextChObj.title,
            coverUrl: proxyMediaUrl(currentBook.cover_url)
        });
    }
    enrolledKeys
        .filter(k => k !== currentKey && booksByKey[k])
        .slice(0, moreQuests.length === 0 ? 3 : 2)
        .forEach((k) => {
            const bk = booksByKey[k];
            const st = statesByKey[k];
            const chNum = Number(st?.current_chapter_num || st?.starting_chapter_num || 1);
            const chs = extractBookChapters(bk.toc || []);
            const ch = chs.find(c => c.num === chNum) || chs[0] || { num: chNum, title: `Chapter ${chNum}` };
            const friendlyName = bk.friendly_name || String(bk.title || k).replace(/^General\s+/i, '');
            moreQuests.push({
                id: `${k}::${ch.num}`,
                courseKey: k,
                chapterNum: ch.num,
                badge: `${friendlyName} • ${t('csg_chapter_badge', 'Ch {num}').replace('{num}', String(ch.num))}`,
                title: ch.title,
                coverUrl: proxyMediaUrl(bk.cover_url)
            });
        });

    const handleSwitchCourse = (key) => {
        setActiveCourseKey(key);
        setActiveTabPill('quest');
        setIsMoreOpen(false);
    };

    const handleStateSaved = (cKey, payload) => {
        upsertCachedUserCourseState(userId, cKey, payload);
        setStatesByKey(prev => ({
            ...prev,
            [cKey]: { ...(prev[cKey] || {}), ...payload }
        }));
    };

    const courseDisplayName = currentBook.friendly_name || String(currentBook.title || currentKey).replace(/^General\s+/i, '');
    const coverUrl = proxyMediaUrl(currentBook.cover_url);

    return (
        <section className="hqc-section">
            {/* Two Sleek Top Pills */}
            <div className="hqc-pills-row">
                <button
                    type="button"
                    className={`hqc-pill ${activeTabPill === 'quest' ? 'active' : ''}`}
                    onClick={() => setActiveTabPill('quest')}
                >
                    <span className="hqc-pill-mini-dot"></span>
                    <span>{courseDisplayName}</span>
                </button>
                <button
                    type="button"
                    className={`hqc-pill ${activeTabPill === 'courses' ? 'active' : ''}`}
                    onClick={() => setActiveTabPill(prev => prev === 'courses' ? 'quest' : 'courses')}
                >
                    <i className="fas fa-layer-group"></i>
                    <span>{t('quest_my_courses_pill', 'My Courses')}</span>
                </button>
            </div>

            {activeTabPill === 'quest' ? (
                <>
                    <div
                        className="hqc-card"
                        style={coverUrl ? { backgroundImage: `url("${coverUrl}")` } : undefined}
                    >
                        <div className="hqc-main-row">
                            <div className="hqc-ring-box">
                                <svg className="hqc-ring-svg" viewBox="0 0 68 68">
                                    <circle className="hqc-ring-bg" cx="34" cy="34" r={RING_R} />
                                    <circle
                                        className="hqc-ring-fill"
                                        cx="34"
                                        cy="34"
                                        r={RING_R}
                                        strokeDasharray={RING_C}
                                        strokeDashoffset={RING_C * (1 - masteryPct / 100)}
                                    />
                                </svg>
                                <div className="hqc-ring-val">{masteryPct}%</div>
                            </div>

                            <div className="hqc-info">
                                <div className="hqc-kicker">
                                    {courseDisplayName} • {t('csg_chapter_badge', 'Ch {num}').replace('{num}', String(currentChapter.num))}
                                </div>
                                <h3 className="hqc-title">{currentChapter.title}</h3>
                                <p className="hqc-sub">
                                    {masteryPct >= 100
                                        ? t('quest_ch_complete_sub', 'Chapter mastered! Ready for the next one.')
                                        : sections.length > 0
                                            ? t('quest_sections_count', '{count} sections in this quest').replace('{count}', String(sections.length))
                                            : t('quest_loading', 'Loading Chapter Quest...')}
                                </p>
                            </div>
                        </div>

                        {/* Sleek Segmented Conquest Progress Bar */}
                        {sections.length > 0 && (
                            <div className="hqc-dots-wrap">
                                <div className="hqc-dots-meta">
                                    <span>
                                        {t('quest_mastered_count', '{done}/{total} mastered')
                                            .replace('{done}', String(masteryStats.masteredCount))
                                            .replace('{total}', String(masteryStats.testableCount || sections.length))}
                                    </span>
                                    <span className="accent">
                                        {masteryStats.touchedCount}/{sections.length} {t('quest_explored', 'explored')}
                                    </span>
                                </div>
                                <div className="hqc-seg-bar">
                                    {sections.map((sec) => {
                                        const st = secStates[sec.key] || {};
                                        const fcScore = Math.max(0, Math.min(100, Number(st.fc_mastery || 0)));
                                        const isMastered = sec.flashcards.length > 0 && fcScore >= 95;
                                        const isTouched = !isMastered && (fcScore > 0 || Boolean(st.touched));
                                        return (
                                            <button
                                                key={sec.key}
                                                type="button"
                                                title={`${sec.tag} ${sec.title}`}
                                                className={`hqc-seg ${isMastered ? 'is-mastered' : isTouched ? 'is-touched' : ''}`}
                                                onClick={() => setOverlayConfig({
                                                    courseKey: currentKey,
                                                    chapterNum: currentChapter.num,
                                                    sectionKey: sec.key
                                                })}
                                            >
                                                <span
                                                    className="hqc-seg-thumb"
                                                    style={isTouched && fcScore > 0 ? { left: `calc(${Math.max(18, Math.min(72, fcScore))}% - 4px)` } : undefined}
                                                />
                                            </button>
                                        );
                                    })}
                                    <span
                                        className={`hqc-seg-final ${masteryStats.allTouched ? 'is-unlocked' : ''}`}
                                        title={t('quest_final_wrapup', 'Final Chapter Wrap-Up')}
                                    >
                                        <i className="fas fa-crown"></i>
                                    </span>
                                </div>
                            </div>
                        )}

                        <div className="hqc-cta-row">
                            <button
                                type="button"
                                className="hqc-cta-btn"
                                onClick={() => setOverlayConfig({
                                    courseKey: currentKey,
                                    chapterNum: currentChapter.num,
                                    sectionKey: null
                                })}
                            >
                                <i className={`fas ${masteryPct > 0 ? 'fa-play' : 'fa-flag-checkered'}`}></i>
                                <span>
                                    {masteryPct >= 100
                                        ? t('quest_review_chapter', 'Review Quest')
                                        : masteryPct > 0
                                            ? t('quest_continue_btn', 'Continue Quest')
                                            : t('quest_start_btn', 'Start Chapter Quest')}
                                </span>
                                <i className="fas fa-arrow-right"></i>
                            </button>
                        </div>
                    </div>

                    {/* Sleek More Quests Button (Curated 3 Picks Only) */}
                    {moreQuests.length > 0 && (
                        <>
                            <button
                                type="button"
                                className={`hqc-more-btn ${isMoreOpen ? 'is-open' : ''}`}
                                onClick={() => setIsMoreOpen(prev => !prev)}
                            >
                                <span>{t('quest_more_btn', 'More Quests')}</span>
                                <i className={`fas fa-chevron-${isMoreOpen ? 'up' : 'down'}`}></i>
                            </button>

                            {isMoreOpen && (
                                <div className="hqc-more-grid">
                                    {moreQuests.map((mq) => (
                                        <button
                                            key={mq.id}
                                            type="button"
                                            className="hqc-mini-quest"
                                            style={mq.coverUrl ? { backgroundImage: `url("${mq.coverUrl}")` } : undefined}
                                            onClick={() => {
                                                setActiveCourseKey(mq.courseKey);
                                                setIsMoreOpen(false);
                                                setOverlayConfig({
                                                    courseKey: mq.courseKey,
                                                    chapterNum: mq.chapterNum,
                                                    sectionKey: null
                                                });
                                            }}
                                        >
                                            <span className="hqc-mq-tag">{mq.badge}</span>
                                            <div className="hqc-mq-title">{mq.title}</div>
                                        </button>
                                    ))}
                                </div>
                            )}
                        </>
                    )}
                </>
            ) : (
                <div className="hqc-courses-grid">
                    {enrolledKeys.map((k) => {
                        const bk = booksByKey[k];
                        if (!bk) return null;
                        const st = statesByKey[k];
                        const chNum = Number(st?.current_chapter_num || st?.starting_chapter_num || 1);
                        const pct = getChapterMasteryFromState(st, chNum);
                        const cCover = proxyMediaUrl(bk.cover_url);
                        const cName = bk.friendly_name || String(bk.title || k).replace(/^General\s+/i, '');
                        return (
                            <button
                                key={k}
                                type="button"
                                className={`hqc-course-tile ${k === currentKey ? 'is-active' : ''}`}
                                style={cCover ? { backgroundImage: `url("${cCover}")` } : undefined}
                                onClick={() => handleSwitchCourse(k)}
                            >
                                <div className="hqc-ct-top">
                                    <span className="hqc-ct-ch" style={{ marginTop: 0 }}>
                                        {t('csg_chapter_badge', 'Ch {num}').replace('{num}', String(chNum))}
                                    </span>
                                    <span className="hqc-ct-pct">{pct}%</span>
                                </div>
                                <div>
                                    <div className="hqc-ct-name">{cName}</div>
                                </div>
                            </button>
                        );
                    })}
                </div>
            )}

            {overlayConfig && booksByKey[overlayConfig.courseKey] && (
                <ChapterQuestOverlay
                    courseKey={overlayConfig.courseKey}
                    book={booksByKey[overlayConfig.courseKey]}
                    initialChapterNum={overlayConfig.chapterNum}
                    initialSectionKey={overlayConfig.sectionKey}
                    userState={statesByKey[overlayConfig.courseKey]}
                    onStateSaved={handleStateSaved}
                    onClose={() => setOverlayConfig(null)}
                />
            )}
        </section>
    );
};

export default HomeQuestCard;