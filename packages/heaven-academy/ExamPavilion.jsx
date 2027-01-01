import React, { useState, useEffect, useRef, useMemo } from 'react';
import { invokeBookReader } from './api.js';
import { supabase, usePlatform, getCachedBook, getCachedBookCover, isCourseEnrolled, openCourseSettings } from '@linkup-platform/sdk-core';
import ExamSession from './ExamSession.jsx';
import './ExamPavilion.css';

const ExamPavilion = ({ 
    university: initialUniversity, 
    universities = [], 
    homeUniversityId, 
    onClose 
}) => {
    const { user: userProfile, t } = usePlatform();
    const isProUser = Boolean(userProfile?.is_pro);
    const [allUnis, setAllUnis] = useState(universities);

    useEffect(() => {
        if (universities.length > 0) {
            setAllUnis(universities);
        } else {
            invokeBookReader({ action: 'list_universities' })
                .then(data => {
                    if (data?.universities) setAllUnis(data.universities);
                })
                .catch(() => {});
        }
    }, [universities]);

    const homeUniversity = useMemo(() => {
        if (!homeUniversityId) return null;
        return allUnis.find(u => u.id === homeUniversityId) || null;
    }, [homeUniversityId, allUnis]);

    // Master data states
    const [allExams, setAllExams] = useState([]);
    const [isDirectFallback, setIsDirectFallback] = useState(false);
    const [loading, setLoading] = useState(true);
    const [subjectSearch, setSubjectSearch] = useState('');

    // Navigation / Active View States
    // selectedSubject === null means Lobby view (Subject Cards).
    // selectedSubject !== null means Course Vault view (Filtered exams).
    const [selectedSubject, setSelectedSubject] = useState(null);
    const [campusScope, setCampusScope] = useState('my_campus'); // 'my_campus' | 'other_campuses' | 'all'
    const [termFilter, setTermFilter] = useState('all'); // 'all' | 'midterm' | 'final'
    const [activeSession, setActiveSession] = useState(null);
    const [expandedUnis, setExpandedUnis] = useState({});

    // Fetch all exams once on mount (with 6-hour localStorage cache)
    useEffect(() => {
        let isMounted = true;
        const EXAMS_CACHE_KEY = 'linkup_exams_catalog_v1';
        const EXAMS_TTL_MS = 6 * 60 * 60 * 1000;

        try {
            const cached = JSON.parse(localStorage.getItem(EXAMS_CACHE_KEY) || 'null');
            if (Array.isArray(cached?.exams) && cached.exams.length > 0 && (Date.now() - (cached.ts || 0) < EXAMS_TTL_MS)) {
                setAllExams(cached.exams);
                setLoading(false);
                return () => { isMounted = false; };
            }
        } catch (e) {}

        setLoading(true);

        const loadExams = async () => {
            try {
                // 1. Fetch via Edge Function
                const res = await invokeBookReader({ action: 'list_exams' });
                let loaded = res?.exams || [];

                let usedDirectFallback = false;

                // 2. Direct Supabase Fallback if empty
                if (loaded.length === 0) {
                    usedDirectFallback = true;
                    setIsDirectFallback(true);
                    const { data: directData } = await supabase
                        .from('exams')
                        .select('id, exam_type, date, time_allowed_minutes, total_marks, university_id, courses(code, name), universities(name)')
                        .order('created_at', { ascending: false });

                    if (directData && directData.length > 0) {
                        loaded = directData.map(e => ({
                            ...e,
                            course_name: e.courses?.name || 'General Assessment',
                            course_code: e.courses?.code || 'EXAM',
                            university_name: e.universities?.name || null,
                            is_pro_gated: false // RLS implicitly filters locked rows on direct select
                        }));
                    }
                }

                if (isMounted) {
                    if (loaded.length > 0 && !usedDirectFallback) {
                        try { localStorage.setItem(EXAMS_CACHE_KEY, JSON.stringify({ ts: Date.now(), exams: loaded })); } catch (e) {}
                    }
                    setAllExams(loaded);
                    setLoading(false);
                }
            } catch (err) {
                console.error('[ExamPavilion] Failed to fetch master exams:', err);
                if (isMounted) setLoading(false);
            }
        };

        loadExams();
        return () => { isMounted = false; };
    }, []);

    // Group all exams into high-level Subject Hubs
    const subjectHubs = useMemo(() => {
        const map = new Map();

        allExams.forEach(exam => {
            const code = (exam.course_code || exam.courses?.code || 'EXAM').toUpperCase().trim();
            const name = exam.course_name && exam.course_name !== 'General Assessment'
                ? exam.course_name
                : (exam.courses?.name || 'General Assessment');

                                if (!map.has(code)) {
                        const cachedBook = getCachedBook(code) || getCachedBook(name);
                        map.set(code, {
                            code,
                            name: cachedBook?.friendly_name || name,
                            icon: cachedBook?.icon || exam.icon || exam.courses?.icon || 'fa-book-open',
                            cover_url: cachedBook?.cover_url || getCachedBookCover(code) || getCachedBookCover(name),
                            exams: [],
                            myCampusCount: 0,
                            otherCampusCount: 0
                        });
                    }

            const entry = map.get(code);
            entry.exams.push(exam);

            if (homeUniversityId && exam.university_id === homeUniversityId) {
                entry.myCampusCount++;
            } else {
                entry.otherCampusCount++;
            }
        });

        const list = Array.from(map.values()).sort((a, b) => b.exams.length - a.exams.length);
        return list;
    }, [allExams, homeUniversityId]);

    // Filtered subjects in Lobby (strictly enrolled courses)
    const enrolledSubjectHubs = useMemo(() => {
        return subjectHubs.filter(s => isCourseEnrolled(userProfile, s.code));
    }, [subjectHubs, userProfile?.enrolled_courses]);

    const filteredSubjectHubs = useMemo(() => {
        if (!subjectSearch.trim()) return enrolledSubjectHubs;
        const q = subjectSearch.toLowerCase().trim();
        return enrolledSubjectHubs.filter(s => 
            s.name.toLowerCase().includes(q) || s.code.toLowerCase().includes(q)
        );
    }, [enrolledSubjectHubs, subjectSearch]);

    const hiddenSearchMatch = useMemo(() => {
        if (!subjectSearch.trim()) return null;
        const q = subjectSearch.toLowerCase().trim();
        return subjectHubs.find(s =>
            !isCourseEnrolled(userProfile, s.code) &&
            (s.name.toLowerCase().includes(q) || s.code.toLowerCase().includes(q))
        ) || null;
    }, [subjectHubs, subjectSearch, userProfile?.enrolled_courses]);

    const hasHiddenSubjects = subjectHubs.length > enrolledSubjectHubs.length;

    // Handle opening a Subject Vault
    const handleOpenSubject = (subject) => {
        setSelectedSubject(subject);
        setTermFilter('all');
        // Default to home campus if papers exist, otherwise show other campuses or all
        if (homeUniversityId && subject.myCampusCount > 0) {
            setCampusScope('my_campus');
        } else {
            setCampusScope('all');
        }
    };

    // Filtered exams inside the Course Vault
    const vaultExams = useMemo(() => {
        if (!selectedSubject) return [];

        return selectedSubject.exams.filter(exam => {
            // 1. Campus Scope Filter
            if (campusScope === 'my_campus') {
                if (!homeUniversityId || exam.university_id !== homeUniversityId) return false;
            } else if (campusScope === 'other_campuses') {
                if (homeUniversityId && exam.university_id === homeUniversityId) return false;
            }

            // 2. Term Filter
            const type = (exam.exam_type || exam.type || '').toLowerCase();
            if (termFilter === 'midterm' && !type.includes('mid')) return false;
            if (termFilter === 'final' && !type.includes('final')) return false;

            return true;
        });
    }, [selectedSubject, campusScope, termFilter, homeUniversityId]);

    // Group filtered exams by University (Campus Dossier Architecture)
    const groupedVaultExams = useMemo(() => {
        if (!vaultExams || vaultExams.length === 0) return [];

        const map = new Map();
        vaultExams.forEach(exam => {
            const uniId = exam.university_id || 'unknown';
            const uniName = exam.university_name || 'University Assessment';
            const isHome = homeUniversityId && exam.university_id === homeUniversityId;
            const uniObj = allUnis.find(u => u.id === uniId || u.name === uniName);

            if (!map.has(uniId)) {
                map.set(uniId, {
                    university_id: uniId,
                    university_name: uniName,
                    icon: uniObj?.icon || 'fa-landmark',
                    is_home: isHome,
                    exams: []
                });
            }
            map.get(uniId).exams.push(exam);
        });

        // Sort papers deterministically: date DESC, exam_type ASC, id ASC
        map.forEach(group => {
            group.exams.sort((a, b) => {
                const dateA = String(a.date || '').toLowerCase();
                const dateB = String(b.date || '').toLowerCase();
                return dateB.localeCompare(dateA) || 
                       String(a.exam_type || '').localeCompare(String(b.exam_type || '')) || 
                       String(a.id).localeCompare(String(b.id));
            });
        });

        // Sort campuses: Home campus always first, then by number of available papers
        const groups = Array.from(map.values());
        groups.sort((a, b) => {
            if (a.is_home) return -1;
            if (b.is_home) return 1;
            return b.exams.length - a.exams.length || a.university_name.localeCompare(b.university_name);
        });

        return groups;
    }, [vaultExams, homeUniversityId]);

    const toggleUniversity = (uniId) => {
        setExpandedUnis(prev => ({
            ...prev,
            [uniId]: !prev[uniId]
        }));
    };

    const activeSubjectCounts = useMemo(() => {
        if (!selectedSubject) return { total: 0, myCampus: 0, otherCampuses: 0, midterms: 0, finals: 0 };

        const myCampus = selectedSubject.myCampusCount;
        const otherCampuses = selectedSubject.otherCampusCount;
        const total = selectedSubject.exams.length;

        // Current scope exams for term count tabs
        const scopeFiltered = selectedSubject.exams.filter(exam => {
            if (campusScope === 'my_campus') return homeUniversityId && exam.university_id === homeUniversityId;
            if (campusScope === 'other_campuses') return !homeUniversityId || exam.university_id !== homeUniversityId;
            return true;
        });

        const midterms = scopeFiltered.filter(e => (e.exam_type || '').toLowerCase().includes('mid')).length;
        const finals = scopeFiltered.filter(e => (e.exam_type || '').toLowerCase().includes('final')).length;

        return { total, myCampus, otherCampuses, midterms, finals, currentScopeTotal: scopeFiltered.length };
    }, [selectedSubject, campusScope, homeUniversityId]);

    return (
        <div className="pavilion-overlay">
            {/* VIEW 1: THE SUBJECT HUB LOBBY (ZERO DROPDOWNS) */}
            {!selectedSubject ? (
                <div className="pav-lobby-view">
                    <header className="pav-header">
                        <div className="pav-header-left">
                            <button className="icon-button pav-back-btn" onClick={onClose} title="Back to Study Hub">
                                <i className="fas fa-chevron-left"></i>
                            </button>
                            <div>
                                <h1 className="pav-main-title">{t('exam_pavilion', 'Exam Pavilion')}</h1>
                                <p className="pav-main-sub">
                                    {homeUniversity 
                                        ? `⭐ ${t('exam_campus_archive', '{uni} Campus Archive').replace('{uni}', homeUniversity.name.split(' ')[0])}` 
                                        : t('exam_verified_archives', 'Verified University Archives')}
                                </p>
                            </div>
                        </div>

                        {homeUniversity && (
                            <div className="pav-home-badge" title={homeUniversity.name}>
                                <i className="fas fa-star"></i>
                                <span>{homeUniversity.name.split(' ')[0]}</span>
                            </div>
                        )}
                    </header>

                    {/* Quick Search */}
                    <div className="pav-search-container">
                        <div className="pav-search-input-box">
                            <i className="fas fa-search"></i>
                            <input 
                                type="text"
                                placeholder={t('exam_search_placeholder', 'Search course by name or code...')}
                                value={subjectSearch}
                                onChange={e => setSubjectSearch(e.target.value)}
                            />
                            {subjectSearch && (
                                <button className="pav-clear-search-btn" onClick={() => setSubjectSearch('')}>
                                    <i className="fas fa-times"></i>
                                </button>
                            )}
                        </div>
                    </div>

                    {/* Subject Grid */}
                    <main className="pav-lobby-body">
                        {loading ? (
                            <div className="pav-loading-state">
                                <i className="fas fa-circle-notch fa-spin fa-2x"></i>
                                <p>{t('common_loading', 'Cataloging University Archives...')}</p>
                            </div>
                        ) : (
                            <>
                                {hiddenSearchMatch && (
                                    <div style={{
                                        display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '12px',
                                        background: 'var(--surface-dark)', border: '1px solid rgba(66, 215, 184, 0.4)',
                                        borderRadius: '14px', padding: '12px 14px', marginBottom: '1rem'
                                    }}>
                                        <div style={{ minWidth: 0 }}>
                                            <div style={{ fontSize: '0.86rem', fontWeight: 700, color: 'var(--accent-teal)' }}>
                                                {t('course_tip_hidden_title', 'Looking for {course}?').replace('{course}', hiddenSearchMatch.name)}
                                            </div>
                                            <div style={{ fontSize: '0.75rem', color: 'var(--text-secondary-dark)', marginTop: '2px' }}>
                                                {t('course_tip_hidden_desc', "{course} isn't active in your semester courses yet.").replace('{course}', hiddenSearchMatch.name)}
                                            </div>
                                        </div>
                                        <button
                                            type="button"
                                            onClick={() => { onClose?.(); openCourseSettings(); }}
                                            style={{
                                                background: 'var(--accent-teal)', color: '#0c0c0c', border: 'none', borderRadius: '99px',
                                                padding: '8px 12px', fontSize: '0.74rem', fontWeight: 700, cursor: 'pointer', whiteSpace: 'nowrap', flexShrink: 0
                                            }}
                                        >
                                            {t('course_tip_hidden_cta', 'Adjust in Settings')}
                                        </button>
                                    </div>
                                )}
                                {filteredSubjectHubs.length === 0 ? (
                                    <div className="pav-empty-state">
                                        <i className="fas fa-book-open"></i>
                                        <h3>{t('exam_no_courses_found', 'No Courses Found')}</h3>
                                        <p>{subjectSearch.trim() ? t('exam_no_match_desc', 'No examination papers matched "{query}".').replace('{query}', subjectSearch) : t('course_tip_empty_enrolled', 'No materials found in your active courses yet.')}</p>
                                        {hasHiddenSubjects && !hiddenSearchMatch && (
                                            <button
                                                type="button"
                                                onClick={() => { onClose?.(); openCourseSettings(); }}
                                                style={{
                                                    marginTop: '10px', background: 'rgba(66, 215, 184, 0.14)', color: 'var(--accent-teal)',
                                                    border: '1px solid rgba(66, 215, 184, 0.4)', borderRadius: '99px', padding: '8px 16px',
                                                    fontSize: '0.8rem', fontWeight: 600, cursor: 'pointer'
                                                }}
                                            >
                                                <i className="fas fa-sliders" style={{ marginRight: '6px' }}></i>
                                                {t('course_tip_manage', 'Manage Courses')}
                                            </button>
                                        )}
                                    </div>
                                ) : (
                            <div className="pav-subject-grid">
                                {filteredSubjectHubs.map(hub => (
                                    <div 
                                        key={hub.code} 
                                        className="pav-subject-card"
                                        onClick={() => handleOpenSubject(hub)}
                                        style={hub.cover_url ? {
                                            backgroundImage: `linear-gradient(145deg, rgba(14, 14, 18, 0.65) 0%, rgba(10, 10, 14, 0.82) 100%), url("${hub.cover_url}")`,
                                            backgroundSize: 'cover',
                                            backgroundPosition: 'center'
                                        } : {}}
                                    >
                                        <div className="psc-top-row">
                                            <div className="psc-icon-box">
                                                <i className={`fa-solid ${hub.icon}`}></i>
                                            </div>
                                            <span className="psc-code-tag">{hub.code}</span>
                                        </div>

                                        <h3 className="psc-name">{hub.name}</h3>

                                        <div className="psc-footer">
                                            <span className="psc-count">
                                                {hub.exams.length === 1 ? t('exam_paper_single', '1 Paper') : t('exam_paper_plural', '{count} Papers').replace('{count}', String(hub.exams.length))}
                                            </span>

                                            {hub.myCampusCount > 0 ? (
                                                <span className="psc-campus-pill">
                                                    ⭐ {t('exam_from_your_campus', '{count} from your campus').replace('{count}', String(hub.myCampusCount))}
                                                </span>
                                            ) : (
                                                <span className="psc-arrow">
                                                    <i className="fas fa-arrow-right"></i>
                                                </span>
                                            )}
                                        </div>
                                    </div>
                                ))}
                            </div>
                                )}
                            </>
                        )}
                    </main>
                </div>
            ) : (
                /* VIEW 2: COURSE VAULT (NO INFINITE SCROLL) */
                <div className="pav-vault-view">
                    {(() => {
                        const subjectCover = selectedSubject.cover_url || getCachedBookCover(selectedSubject.code);
                        return (
                            <header className="pav-vault-header">
                                <button className="icon-button pav-back-btn" onClick={() => setSelectedSubject(null)} title="Back to Courses">
                                    <i className="fas fa-chevron-left"></i>
                                </button>
                                <div className="pav-vault-title-group">
                                    <h2>{selectedSubject.name}</h2>
                                    <span className="pvt-code">{selectedSubject.code}</span>
                                </div>
                                {subjectCover && (
                                    <button 
                                        className="pvt-read-book-btn" 
                                        onClick={() => window.dispatchEvent(new CustomEvent('navigate-tab', { detail: { tab: 'study', payload: { action: 'resume_book', course_code: selectedSubject.code, title: selectedSubject.name } } }))}
                                        title={t('curriculum_textbook', 'Curriculum Textbook')}
                                    >
                                        <i className="fas fa-book-open"></i> <span>{t('reader_book', 'Textbook')}</span>
                                    </button>
                                )}
                            </header>
                        );
                    })()}

                    {/* Scope Selector: My Campus vs Other Campuses */}
                    <div className="pav-vault-toolbar">
                        <div className="pav-scope-pills">
                            {homeUniversity && activeSubjectCounts.myCampus > 0 && (
                                <button 
                                    className={`pav-scope-btn ${campusScope === 'my_campus' ? 'active' : ''}`}
                                    onClick={() => setCampusScope('my_campus')}
                                >
                                    <i className="fas fa-star"></i>
                                    <span>{t('exam_scope_my_campus', 'My Campus ({count})').replace('{count}', String(activeSubjectCounts.myCampus))}</span>
                                </button>
                            )}
                            <button 
                                className={`pav-scope-btn ${campusScope === 'other_campuses' ? 'active' : ''}`}
                                onClick={() => setCampusScope('other_campuses')}
                            >
                                <i className="fas fa-globe"></i>
                                <span>{t('exam_scope_other_campuses', 'Other Campuses ({count})').replace('{count}', String(activeSubjectCounts.otherCampuses))}</span>
                            </button>
                            <button 
                                className={`pav-scope-btn ${campusScope === 'all' ? 'active' : ''}`}
                                onClick={() => setCampusScope('all')}
                            >
                                <span>{t('exam_scope_all', 'All ({count})').replace('{count}', String(activeSubjectCounts.total))}</span>
                            </button>
                        </div>

                        {/* Term Filter Pills */}
                        <div className="pav-term-tabs">
                            <button 
                                className={`pav-term-tab ${termFilter === 'all' ? 'active' : ''}`}
                                onClick={() => setTermFilter('all')}
                            >
                                {t('exam_term_all', 'All ({count})').replace('{count}', String(activeSubjectCounts.currentScopeTotal))}
                            </button>
                            <button 
                                className={`pav-term-tab ${termFilter === 'midterm' ? 'active' : ''}`}
                                onClick={() => setTermFilter('midterm')}
                            >
                                {t('exam_term_midterms', 'Midterms ({count})').replace('{count}', String(activeSubjectCounts.midterms))}
                            </button>
                            <button 
                                className={`pav-term-tab ${termFilter === 'final' ? 'active' : ''}`}
                                onClick={() => setTermFilter('final')}
                            >
                                {t('exam_term_finals', 'Finals ({count})').replace('{count}', String(activeSubjectCounts.finals))}
                            </button>
                        </div>
                    </div>

                    {/* Campus Dossier / Accordion Hub */}
                    <main className="pav-vault-body">
                        {groupedVaultExams.length === 0 ? (
                            <div className="pav-empty-state">
                                <i className="fas fa-folder-open"></i>
                                <h3>{t('exam_no_courses_found', 'No Exams in this Category')}</h3>
                                <p>
                                    {campusScope === 'my_campus' 
                                        ? t('exam_empty_scope', 'No papers available specifically from {uni}. Try exploring other universities!').replace('{uni}', homeUniversity?.name || '') 
                                        : t('exam_no_match_desc', 'Try switching the term or campus filter.')}
                                </p>
                                {campusScope === 'my_campus' && (
                                    <button 
                                        className="pav-switch-scope-btn"
                                        onClick={() => setCampusScope('other_campuses')}
                                    >
                                        <i className="fas fa-globe"></i> {t('exam_switch_scope', 'View Other Campuses')}
                                    </button>
                                )}
                            </div>
                        ) : (
                            <div className="pav-campus-dossier-list">
                                {groupedVaultExams.map(group => {
                                    const isExpanded = expandedUnis[group.university_id] ?? (group.is_home || groupedVaultExams.length <= 2);
                                    const uniIcon = group.is_home ? 'fa-star' : (group.icon || 'fa-landmark');

                                    return (
                                        <div 
                                            key={group.university_id} 
                                            className={`pav-campus-folder ${group.is_home ? 'is-home-folder' : ''} ${isExpanded ? 'expanded' : ''}`}
                                        >
                                            <div 
                                                className="pcf-header"
                                                onClick={() => toggleUniversity(group.university_id)}
                                            >
                                                <div className="pcf-header-left">
                                                    <div className={`pcf-icon-box ${group.is_home ? 'gold' : ''}`}>
                                                        <i className={`fa-solid ${uniIcon}`}></i>
                                                    </div>
                                                    <div className="pcf-title-col">
                                                        <div className="pcf-uni-name-row">
                                                            <h4 className="pcf-uni-name">{group.university_name}</h4>
                                                            {group.is_home && <span className="pcf-home-pill">{t('ac_your_campus', 'Your Campus')}</span>}
                                                        </div>
                                                        <span className="pcf-paper-count">
                                                            {group.exams.length === 1 ? t('exam_paper_single', '1 Paper') : t('exam_paper_plural', '{count} Papers').replace('{count}', String(group.exams.length))}
                                                        </span>
                                                    </div>
                                                </div>

                                                <div className="pcf-header-right">
                                                    <span className="pcf-chevron">
                                                        <i className={`fas fa-chevron-${isExpanded ? 'up' : 'down'}`}></i>
                                                    </span>
                                                </div>
                                            </div>

                                            {isExpanded && (
                                                <div className="pcf-paper-rows">
                                                    {group.exams.map(exam => {
                                                        const displayDate = exam.date || '';
                                                        const isFinal = (exam.exam_type || '').toLowerCase().includes('final');
                                                        const displayType = isFinal ? t('exam_term_final', 'Final') : t('exam_term_midterm', 'Midterm');
                                                        const displayTime = exam.time_allowed_minutes ? `${exam.time_allowed_minutes}m` : '60m';
                                                        const displayMarks = t('ac_marks', '{m} Marks').replace('{m}', String(exam.total_marks || 50));

                                                        const isLocked = exam.is_pro_gated && !isProUser;

                                                        return (
                                                            <div 
                                                                key={exam.id} 
                                                                className={`pcf-paper-row ${isLocked ? 'is-pro-locked' : ''}`}
                                                                onClick={() => {
                                                                    if (isLocked) {
                                                                        window.dispatchEvent(new CustomEvent('open-premium-modal'));
                                                                        return;
                                                                    }
                                                                    setActiveSession(exam);
                                                                }}
                                                            >
                                                                <div className="ppr-left">
                                                                    <div className={`ppr-badge-orb ${isLocked ? 'pro-locked' : (isFinal ? 'final' : 'midterm')}`}>
                                                                        <i className={`fas ${isLocked ? 'fa-crown' : (isFinal ? 'fa-award' : 'fa-file-lines')}`}></i>
                                                                    </div>
                                                                    <div className="ppr-title-group">
                                                                        <div className="ppr-headline">
                                                                            <span className="ppr-exam-title">{t('ac_exam_paper_title', '{type} Examination').replace('{type}', displayType)}</span>
                                                                            <span className={`ppr-term-badge ${isLocked ? 'pro-locked' : (isFinal ? 'final' : 'midterm')}`}>
                                                                                {isLocked ? t('exam_pro_archive', 'PRO ARCHIVE') : displayType}
                                                                            </span>
                                                                        </div>
                                                                        {displayDate && <span className="ppr-date-sub"><i className="far fa-calendar-alt"></i> {displayDate}</span>}
                                                                    </div>
                                                                </div>

                                                                <div className="ppr-meta">
                                                                    <span className="ppr-meta-item">
                                                                        <i className="far fa-clock"></i> {displayTime}
                                                                    </span>
                                                                    <span className="ppr-meta-item">
                                                                        <i className="far fa-file-alt"></i> {displayMarks}
                                                                    </span>
                                                                </div>

                                                                {isLocked ? (
                                                                    <button className="ppr-practice-btn pro-locked">
                                                                        <i className="fas fa-crown"></i> {t('exam_unlock_pro', 'Unlock')}
                                                                    </button>
                                                                ) : (
                                                                    <button className="ppr-practice-btn">
                                                                        <i className="fas fa-bolt"></i> {t('exam_practice', 'Practice')}
                                                                    </button>
                                                                )}
                                                            </div>
                                                        );
                                                    })}
                                                </div>
                                            )}
                                        </div>
                                    );
                                })}
                            </div>
                        )}
                    </main>
                </div>
            )}

            {activeSession && (
                <ExamSession 
                    exam={activeSession} 
                    onClose={() => setActiveSession(null)} 
                />
            )}
        </div>
    );
};

export default ExamPavilion;