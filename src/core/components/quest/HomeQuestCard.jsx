import React, { useState, useEffect, useMemo, useCallback } from 'react';
import { supabase, usePlatform, normalizeCourseKey, formatCourseCodeLabel } from '@linkup-platform/sdk-core';
import { extractBookChapters, extractTopLevelSections, proxyMediaUrl } from './questEngine.js';
import ChapterQuestOverlay from './ChapterQuestOverlay.jsx';
import './HomeQuestCard.css';

const RING_R = 30;
const RING_C = 2 * Math.PI * RING_R;

const HomeQuestCard = ({ deadlines = [] }) => {
    const { user: userProfile, sessionUser, t } = usePlatform();
    const userId = userProfile?.id || sessionUser?.id || null;

    const enrolledKeys = useMemo(() => {
        const raw = userProfile?.enrolled_courses;
        if (!Array.isArray(raw) || raw.length === 0) return [];
        return Array.from(new Set(raw.map(normalizeCourseKey).filter(Boolean)));
    }, [userProfile?.enrolled_courses]);

    const [booksByKey, setBooksByKey] = useState({});
    const [statesByKey, setStatesByKey] = useState({});
    const [activeCourseKey, setActiveCourseKey] = useState('');
    const [activeTabPill, setActiveTabPill] = useState('quest'); // 'quest' | 'courses'
    const [isUpNextOpen, setIsUpNextOpen] = useState(false);
    const [overlayConfig, setOverlayConfig] = useState(null); // { courseKey, chapterNum, sectionKey }

    const fetchData = useCallback(async () => {
        if (!userId || enrolledKeys.length === 0) return;

        const [booksRes, statesRes] = await Promise.all([
            supabase
                .from('books')
                .select('id, course_code, title, friendly_name, icon, cover_url, toc')
                .eq('is_published', true),
            supabase
                .from('user_course_state')
                .select('*')
                .eq('user_id', userId)
        ]);

        const bMap = {};
        (Array.isArray(booksRes?.data) ? booksRes.data : []).forEach((b) => {
            const k = normalizeCourseKey(b.course_code);
            if (k && !bMap[k]) bMap[k] = b;
        });
        setBooksByKey(bMap);

        const sMap = {};
        (Array.isArray(statesRes?.data) ? statesRes.data : []).forEach((st) => {
            const k = normalizeCourseKey(st.course_code);
            if (k) sMap[k] = st;
        });
        setStatesByKey(sMap);

        // Pick best spotlight course: active quest > deadline match > first enrolled course
        setActiveCourseKey((prev) => {
            if (prev && enrolledKeys.includes(prev)) return prev;
            const activeRow = enrolledKeys.find(k => sMap[k]?.quest_status === 'active');
            if (activeRow) return activeRow;

            if (Array.isArray(deadlines) && deadlines.length > 0) {
                const deadlineHit = enrolledKeys.find(k => {
                    const codeClean = k.replace(/_/g, ' ').toLowerCase();
                    const bTitle = String(bMap[k]?.friendly_name || bMap[k]?.title || '').toLowerCase();
                    return deadlines.some(d => {
                        const hay = `${d.title || ''} ${d.channel_name || ''}`.toLowerCase();
                        return hay.includes(codeClean) || (bTitle && hay.includes(bTitle));
                    });
                });
                if (deadlineHit) return deadlineHit;
            }
            return enrolledKeys[0];
        });
    }, [userId, enrolledKeys, deadlines]);

    useEffect(() => {
        fetchData();
    }, [fetchData]);

    // Strictly hidden if student has NOT picked semester courses yet
    if (enrolledKeys.length === 0) return null;

    const currentKey = enrolledKeys.includes(activeCourseKey) ? activeCourseKey : enrolledKeys[0];
    const currentBook = booksByKey[currentKey] || null;
    if (!currentBook) return null;

    const currentState = statesByKey[currentKey] || null;
    const chapters = extractBookChapters(currentBook.toc || []);
    const chosenChNum = Number(currentState?.current_chapter_num || currentState?.starting_chapter_num || 1);
    const currentChapter = chapters.find(c => c.num === chosenChNum) || chapters[0] || { num: 1, title: 'Chapter 1', node: {} };
    const topSections = extractTopLevelSections(currentChapter, currentKey);
    const chCheckpoint = currentState?.checkpoints?.[`ch_${currentChapter.num}`] || { sections: {} };
    const masteryPct = Math.max(0, Math.min(100, Number(currentState?.mastery_pct || 0)));

    // Find next unmastered section for Up Next peek
    const nextSections = topSections
        .filter(sec => Number(chCheckpoint.sections?.[sec.key]?.fc_mastery || 0) < 95)
        .slice(0, 3);

    const handleSwitchCourse = (key) => {
        setActiveCourseKey(key);
        setActiveTabPill('quest');
        setIsUpNextOpen(false);
    };

    const handleStateSaved = (cKey, payload) => {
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
                    <span>{formatCourseCodeLabel(currentKey)}</span>
                </button>
                <button
                    type="button"
                    className={`hqc-pill ${activeTabPill === 'courses' ? 'active' : ''}`}
                    onClick={() => setActiveTabPill(prev => prev === 'courses' ? 'quest' : 'courses')}
                >
                    <i className="fas fa-grid-2"></i>
                    <span>{t('quest_my_courses_pill', 'My Courses')}</span>
                </button>
            </div>

            {activeTabPill === 'quest' ? (
                <div
                    className="hqc-card"
                    style={coverUrl ? { backgroundImage: `url("${coverUrl}")` } : undefined}
                >
                    <div className="hqc-main-row">
                        <div className="hqc-ring-box">
                            <svg className="hqc-ring-svg" viewBox="0 0 72 72">
                                <circle className="hqc-ring-bg" cx="36" cy="36" r={RING_R} />
                                <circle
                                    className="hqc-ring-fill"
                                    cx="36"
                                    cy="36"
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
                                    : t('quest_sections_count', '{count} sections in this quest').replace('{count}', String(topSections.length))}
                            </p>
                        </div>
                    </div>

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

                    {nextSections.length > 0 && (
                        <>
                            <button
                                type="button"
                                className="hqc-upnext-toggle"
                                onClick={() => setIsUpNextOpen(prev => !prev)}
                            >
                                <span>
                                    {t('quest_up_next_label', 'Up next • {count} sections').replace('{count}', String(nextSections.length))}
                                </span>
                                <i className={`fas fa-chevron-${isUpNextOpen ? 'up' : 'down'}`}></i>
                            </button>

                            {isUpNextOpen && (
                                <div className="hqc-upnext-list">
                                    {nextSections.map((sec) => (
                                        <button
                                            key={sec.key}
                                            type="button"
                                            className="hqc-upnext-item"
                                            onClick={() => setOverlayConfig({
                                                courseKey: currentKey,
                                                chapterNum: currentChapter.num,
                                                sectionKey: sec.key
                                            })}
                                        >
                                            <span className="hqc-upnext-left">
                                                <span className="hqc-upnext-tag">{sec.tag}</span>
                                                <span className="hqc-upnext-title">{sec.title}</span>
                                            </span>
                                            <i className="fas fa-chevron-right" style={{ fontSize: '0.68rem', opacity: 0.7 }}></i>
                                        </button>
                                    ))}
                                </div>
                            )}
                        </>
                    )}
                </div>
            ) : (
                <div className="hqc-courses-grid">
                    {enrolledKeys.map((k) => {
                        const bk = booksByKey[k];
                        if (!bk) return null;
                        const st = statesByKey[k];
                        const pct = Math.max(0, Math.min(100, Number(st?.mastery_pct || 0)));
                        const chNum = Number(st?.current_chapter_num || st?.starting_chapter_num || 1);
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
                                    <span className="hqc-ct-code">{formatCourseCodeLabel(k)}</span>
                                    <span className="hqc-ct-pct">{pct}%</span>
                                </div>
                                <div>
                                    <div className="hqc-ct-name">{cName}</div>
                                    <div className="hqc-ct-ch">
                                        {t('csg_chapter_badge', 'Ch {num}').replace('{num}', String(chNum))}
                                    </div>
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