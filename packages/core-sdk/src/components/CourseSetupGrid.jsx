import React, { useState, useEffect, useMemo } from 'react';
import { createPortal } from 'react-dom';
import { supabase } from '../supabaseClient.js';
import { usePlatform } from '../PlatformProvider.jsx';
import './CourseSetupGrid.css';

const proxyCoverUrl = (url) => {
    if (!url) return '';
    return String(url).replace(/https:\/\/[^/]+\.supabase\.co/gi, 'https://linkup-gateway.getyeteklu2.workers.dev');
};

const MAX_COURSES = 10;
const normKey = (code) => String(code || '').trim().toUpperCase().replace(/\s+/g, '_');
const fmtCode = (code) => String(code || '').trim().replace(/_/g, ' ').toUpperCase();

const WORD_NUMS = {
    one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10,
    eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15
};
const ROMAN_NUMS = { i: 1, ii: 2, iii: 3, iv: 4, v: 5, vi: 6, vii: 7, viii: 8, ix: 9, x: 10, xi: 11, xii: 12 };

const extractChapterNum = (str) => {
    const s = String(str || '').trim();
    if (!s) return null;
    const digit = s.match(/(?:chapter|unit|ch|part|module)\s*[-:.#]?\s*0*(\d+)\b/i) || s.match(/^(\d+)\s*[-:.]\s+/);
    if (digit) return parseInt(digit[1], 10);
    const word = s.match(/(?:chapter|unit|ch|part|module)\s*[-:.]?\s*(one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen)\b/i);
    if (word) return WORD_NUMS[word[1].toLowerCase()] || null;
    const roman = s.match(/(?:chapter|unit|ch|part|module)\s*[-:.]?\s*(xii|xi|x|ix|viii|vii|vi|iv|v|iii|ii|i)\b/i);
    if (roman) return ROMAN_NUMS[roman[1].toLowerCase()] || null;
    return null;
};

const isNonChapter = (title) =>
    /^(preface|foreword|acknowledg?ments?|table of contents|contents|glossary|references?|bibliography|appendix|index|cover)\b/i.test(String(title || '').trim());

const extractChaptersFromToc = (toc) => {
    if (!Array.isArray(toc) || toc.length === 0) {
        return Array.from({ length: 6 }, (_, i) => ({ num: i + 1, title: `Chapter ${i + 1}` }));
    }
    const chapters = [];
    const seen = new Set();
    let cursor = 0;
    toc.forEach((node) => {
        const rawTitle = String(node?.title || '').trim();
        if (!rawTitle || isNonChapter(rawTitle)) return;
        const explicit = extractChapterNum(rawTitle);
        cursor = explicit || (cursor + 1);
        if (seen.has(cursor)) return;
        seen.add(cursor);
        chapters.push({ num: cursor, title: rawTitle });
    });
    if (chapters.length === 0) {
        return Array.from({ length: 6 }, (_, i) => ({ num: i + 1, title: `Chapter ${i + 1}` }));
    }
    return chapters.sort((a, b) => a.num - b.num);
};

const CourseSetupGrid = ({ mode = 'pick_only', surface = 'study' }) => {
    const { user: userProfile, sessionUser, updateUserProfile, t } = usePlatform();
    const userId = userProfile?.id || sessionUser?.id || null;

    const enrolledKeys = useMemo(() => {
        const raw = userProfile?.enrolled_courses;
        if (!Array.isArray(raw) || raw.length === 0) return [];
        return Array.from(new Set(raw.map(normKey).filter(Boolean)));
    }, [userProfile?.enrolled_courses]);

    const hasEnrolled = enrolledKeys.length > 0;

    const [catalog, setCatalog] = useState([]);
    const [loadingCatalog, setLoadingCatalog] = useState(true);
    const [draftSelection, setDraftSelection] = useState([]);
    const [savingCourses, setSavingCourses] = useState(false);

    const [courseStates, setCourseStates] = useState({});
    const [activeCourseModal, setActiveCourseModal] = useState(null);
    const [savingChapter, setSavingChapter] = useState(false);
    const [toastText, setToastText] = useState('');

    const flashToast = (msg) => {
        setToastText(msg);
        setTimeout(() => setToastText(''), 2400);
    };

    // Hide completely on Study once courses are already selected
    const shouldRender = mode === 'both' || !hasEnrolled;

    useEffect(() => {
        if (!shouldRender) return;
        let cancelled = false;

        const mapRows = (rows) => {
            const seen = new Set();
            const list = [];
            rows.forEach((b) => {
                if (b.isExamTrigger || b.isFlashcardTrigger || b.isCheatSheetTrigger || b.isAmharicNotesTrigger) return;
                const key = normKey(b.course_code);
                if (!key || seen.has(key)) return;
                seen.add(key);
                list.push({
                    key,
                    codeLabel: fmtCode(b.course_code),
                    name: b.friendly_name || String(b.title || '').replace(/^General\s+/i, '') || key,
                    title: b.title || key,
                    icon: b.icon || 'fa-book-open',
                    coverUrl: proxyCoverUrl(b.cover_url),
                    toc: Array.isArray(b.toc) ? b.toc : []
                });
            });
            list.sort((a, b) => a.name.localeCompare(b.name));
            return list;
        };

        // Instant hydration from localStorage while fetching TOCs for chapter mode
        try {
            const cached = JSON.parse(localStorage.getItem('linkup_books_catalog') || 'null');
            if (Array.isArray(cached) && cached.length > 0) {
                setCatalog(mapRows(cached));
                setLoadingCatalog(false);
            }
        } catch (e) {}

        supabase
            .from('books')
            .select('course_code, title, friendly_name, icon, cover_url, toc')
            .eq('is_published', true)
            .order('title', { ascending: true })
            .then(({ data }) => {
                if (!cancelled && Array.isArray(data) && data.length > 0) {
                    setCatalog(mapRows(data));
                }
                if (!cancelled) setLoadingCatalog(false);
            })
            .catch(() => {
                if (!cancelled) setLoadingCatalog(false);
            });

        return () => { cancelled = true; };
    }, [shouldRender]);

    // Load saved per-course chapter anchors from user_course_state (Discover only when enrolled)
    useEffect(() => {
        if (mode !== 'both' || !hasEnrolled || !userId) return;
        let cancelled = false;

        supabase
            .from('user_course_state')
            .select('course_code, starting_chapter_num, current_chapter_num, signals')
            .eq('user_id', userId)
            .then(({ data, error }) => {
                if (cancelled || error || !Array.isArray(data)) return;
                const map = {};
                data.forEach((row) => {
                    map[normKey(row.course_code)] = row;
                });
                setCourseStates(map);
            })
            .catch(() => {});

        return () => { cancelled = true; };
    }, [mode, hasEnrolled, userId]);

    if (!shouldRender) return null;
    if (loadingCatalog && catalog.length === 0) return null;

    const enrolledSet = new Set(enrolledKeys);
    const enrolledCatalog = catalog.filter((c) => enrolledSet.has(c.key));
    const configuredCount = enrolledCatalog.filter((c) => {
        const st = courseStates[c.key];
        return Boolean(st?.starting_chapter_num || st?.signals?.chapter_unknown);
    }).length;

    const toggleDraft = (key) => {
        setDraftSelection((prev) => {
            if (prev.includes(key)) return prev.filter((k) => k !== key);
            if (prev.length >= MAX_COURSES) {
                flashToast(t('courses_limit_reached', 'You can select up to {max} courses per semester.').replace('{max}', String(MAX_COURSES)));
                return prev;
            }
            return [...prev, key].sort();
        });
    };

    const handleSaveCourses = async () => {
        if (!userId || draftSelection.length === 0 || savingCourses) return;
        setSavingCourses(true);
        const sorted = Array.from(new Set(draftSelection.map(normKey).filter(Boolean))).sort();
        try {
            const { error } = await supabase
                .from('profiles')
                .update({ enrolled_courses: sorted })
                .eq('id', userId);
            if (error) throw error;
            updateUserProfile?.({ enrolled_courses: sorted });
            setDraftSelection([]);
            flashToast(t('csg_saved_courses', 'Semester courses saved!'));
        } catch (err) {
            console.warn('[CourseSetupGrid] Failed to save courses:', err?.message);
        } finally {
            setSavingCourses(false);
        }
    };

    const handleSaveChapter = async (course, chapterNum, isUnknown = false) => {
        if (!userId || !course || savingChapter) return;
        setSavingChapter(true);
        const existing = courseStates[course.key] || {};
        const nextSignals = {
            ...(existing.signals && typeof existing.signals === 'object' ? existing.signals : {}),
            chapter_unknown: isUnknown
        };
        const payload = {
            user_id: userId,
            course_code: course.key,
            starting_chapter_num: isUnknown ? null : chapterNum,
            current_chapter_num: isUnknown ? 1 : chapterNum,
            signals: nextSignals,
            last_interacted_at: new Date().toISOString(),
            updated_at: new Date().toISOString()
        };

        try {
            const { error } = await supabase
                .from('user_course_state')
                .upsert(payload, { onConflict: 'user_id,course_code' });
            if (error) throw error;
            setCourseStates((prev) => ({ ...prev, [course.key]: payload }));
            setActiveCourseModal(null);
            flashToast(t('csg_saved_chapter', 'Chapter saved for {course}!').replace('{course}', course.name));
        } catch (err) {
            console.warn('[CourseSetupGrid] Failed to save chapter:', err?.message);
        } finally {
            setSavingChapter(false);
        }
    };

    const handleOpenSettings = () => {
        if (typeof window === 'undefined') return;
        window.dispatchEvent(new CustomEvent('navigate-tab', {
            detail: { tab: 'profile', payload: { action: 'open_course_settings' } }
        }));
    };

    const isChapterMode = mode === 'both' && hasEnrolled;

    return (
        <section className={`csg-section ${surface === 'discover' ? 'in-discover' : 'in-study'}`}>
            <div className="csg-head">
                <div className="csg-head-text">
                    <div className="csg-title-row">
                        <span className="csg-icon-badge">
                            <i className={`fas ${isChapterMode ? 'fa-map-location-dot' : 'fa-graduation-cap'}`}></i>
                        </span>
                        <h3 className="csg-title">
                            {isChapterMode
                                ? t('csg_chapter_title', 'Where Are You Right Now?')
                                : t('csg_pick_title', 'Personalize Your Semester')}
                        </h3>
                    </div>
                    <p className="csg-sub">
                        {isChapterMode
                            ? t('csg_chapter_sub', 'Tap any course to mark your current chapter so Miron sets the right quest.')
                            : t('csg_pick_sub', "Tap the courses you're taking so every tab stays focused on what matters.")}
                    </p>
                </div>

                {isChapterMode ? (
                    <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: '4px' }}>
                        <span className="csg-progress-pill">
                            {t('csg_chapter_progress', '{done}/{total} set')
                                .replace('{done}', String(configuredCount))
                                .replace('{total}', String(enrolledCatalog.length))}
                        </span>
                        <button type="button" className="csg-manage-btn" onClick={handleOpenSettings}>
                            <i className="fas fa-sliders"></i> {t('course_tip_manage', 'Manage Courses')}
                        </button>
                    </div>
                ) : null}
            </div>

            {!isChapterMode ? (
                <>
                    <div className="csg-grid">
                        {catalog.map((course) => {
                            const isPicked = draftSelection.includes(course.key);
                            return (
                                <button
                                    key={course.key}
                                    type="button"
                                    className={`csg-card ${isPicked ? 'is-selected' : ''}`}
                                    style={course.coverUrl ? { backgroundImage: `url("${course.coverUrl}")` } : undefined}
                                    onClick={() => toggleDraft(course.key)}
                                >
                                    <div className="csg-card-top">
                                        <span className="csg-code-pill">{course.codeLabel}</span>
                                        <span className="csg-check-dot">
                                            <i className={`fas ${isPicked ? 'fa-check' : 'fa-plus'}`}></i>
                                        </span>
                                    </div>
                                    <div className="csg-card-bottom">
                                        <h4 className="csg-course-name">{course.name}</h4>
                                    </div>
                                </button>
                            );
                        })}
                    </div>

                    {draftSelection.length > 0 && (
                        <div className="csg-action-bar">
                            <button
                                type="button"
                                className="csg-clear-btn"
                                onClick={() => setDraftSelection([])}
                                disabled={savingCourses}
                            >
                                {t('common_clear', 'Clear')}
                            </button>
                            <button
                                type="button"
                                className="csg-save-btn"
                                onClick={handleSaveCourses}
                                disabled={savingCourses}
                            >
                                {savingCourses ? (
                                    <i className="fas fa-circle-notch fa-spin"></i>
                                ) : (
                                    <>
                                        <i className="fas fa-check"></i>
                                        <span>
                                            {draftSelection.length === 1
                                                ? t('csg_save_btn_single', 'Save 1 Course')
                                                : t('csg_save_btn', 'Save {count} Courses').replace('{count}', String(draftSelection.length))}
                                        </span>
                                    </>
                                )}
                            </button>
                        </div>
                    )}
                </>
            ) : (
                <div className="csg-grid">
                    {enrolledCatalog.map((course) => {
                        const st = courseStates[course.key];
                        const hasNum = Number.isInteger(st?.starting_chapter_num) && st.starting_chapter_num > 0;
                        const isUnknown = !hasNum && Boolean(st?.signals?.chapter_unknown);
                        const isSet = hasNum || isUnknown;
                        return (
                            <button
                                key={course.key}
                                type="button"
                                className={`csg-card ${isSet ? 'is-configured' : ''}`}
                                style={course.coverUrl ? { backgroundImage: `url("${course.coverUrl}")` } : undefined}
                                onClick={() => setActiveCourseModal(course)}
                            >
                                <div className="csg-card-top">
                                    <span className="csg-code-pill">{course.codeLabel}</span>
                                    <span className="csg-check-dot">
                                        <i className={`fas ${hasNum ? 'fa-flag-checkered' : isUnknown ? 'fa-compass' : 'fa-chevron-right'}`}></i>
                                    </span>
                                </div>
                                <div className="csg-card-bottom">
                                    <h4 className="csg-course-name">{course.name}</h4>
                                    <span className={`csg-ch-badge ${hasNum ? 'is-set' : isUnknown ? 'is-unknown' : ''}`}>
                                        {hasNum
                                            ? t('csg_chapter_badge', 'Ch {num}').replace('{num}', String(st.starting_chapter_num))
                                            : isUnknown
                                                ? t('csg_chapter_unknown_badge', 'Start Ch 1')
                                                : t('csg_chapter_not_set', 'Set chapter')}
                                    </span>
                                </div>
                            </button>
                        );
                    })}
                </div>
            )}

            {toastText && (
                <div className="csg-toast">
                    <i className="fas fa-circle-check"></i>
                    <span>{toastText}</span>
                </div>
            )}

            {activeCourseModal && typeof document !== 'undefined' && createPortal(
                <div className="csg-modal-overlay" onClick={() => !savingChapter && setActiveCourseModal(null)}>
                    <div className="csg-modal-card" onClick={(e) => e.stopPropagation()}>
                        <div className="csg-modal-head">
                            <div>
                                <h3>{activeCourseModal.name}</h3>
                                <p>{t('csg_modal_pick_ch', 'Which chapter are you currently on?')}</p>
                            </div>
                            <button
                                type="button"
                                className="csg-modal-close"
                                onClick={() => setActiveCourseModal(null)}
                                disabled={savingChapter}
                            >
                                <i className="fas fa-times"></i>
                            </button>
                        </div>

                        <div className="csg-chapter-list">
                            {extractChaptersFromToc(activeCourseModal.toc).map((ch) => {
                                const isCurrent = courseStates[activeCourseModal.key]?.starting_chapter_num === ch.num;
                                return (
                                    <button
                                        key={ch.num}
                                        type="button"
                                        className={`csg-chapter-row ${isCurrent ? 'active' : ''}`}
                                        onClick={() => handleSaveChapter(activeCourseModal, ch.num, false)}
                                        disabled={savingChapter}
                                    >
                                        <span className="csg-ch-num">CH {ch.num}</span>
                                        <span className="csg-ch-label">{ch.title}</span>
                                        {isCurrent && <i className="fas fa-check" style={{ color: 'var(--accent-teal)' }}></i>}
                                    </button>
                                );
                            })}
                        </div>

                        <button
                            type="button"
                            className="csg-idk-btn"
                            onClick={() => handleSaveChapter(activeCourseModal, null, true)}
                            disabled={savingChapter}
                        >
                            {savingChapter ? (
                                <i className="fas fa-circle-notch fa-spin"></i>
                            ) : (
                                t('csg_modal_idk', "I don't know yet (Start from Ch 1)")
                            )}
                        </button>
                    </div>
                </div>,
                document.body
            )}
        </section>
    );
};

export default CourseSetupGrid;