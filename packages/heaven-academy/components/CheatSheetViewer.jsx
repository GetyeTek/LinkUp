import React, { useState, useEffect, useRef, useMemo, useCallback } from 'react';
import { supabase, usePlatform } from '@linkup-platform/sdk-core';
import './CheatSheetViewer.css';

const SCALE_LS_KEY = 'linkup_cs_viewer_scale_v1';
const DEFAULT_SCALE = 80;
const SCALE_PRESETS = [72, 80, 90, 100, 115];

// Session memory cache so back/forth page flips feel instant
const pageHtmlCache = new Map();

const formatSectionHeading = (sectionId, sectionTitle) => {
    const id = String(sectionId || '').trim();
    let title = String(sectionTitle || '').trim();
    if (id && title) {
        const escId = id.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        title = title.replace(new RegExp(`^${escId}[.:\\s-]*`, 'i'), '').trim();
    }
    if (id && title) return `${id} • ${title}`;
    return title || (id ? `Section ${id}` : '');
};

const escapeHtmlText = (str) => String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
const svgToDataUri = (svg) => {
    if (!svg || typeof svg !== 'string') return null;
    const trimmed = svg.trim();
    if (!/^<svg\b/i.test(trimmed)) return null;
    return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(trimmed)}`;
};

const personalizeNoteHtml = (rawHtml, userProfile) => {
    if (!rawHtml) return '';
    const rawFirst = String(userProfile?.full_name || '').trim().split(/\s+/)[0];
    const safeName = rawFirst ? escapeHtmlText(rawFirst) : 'ጓደኛዬ';
    const sex = String(userProfile?.sex || '').trim().toLowerCase();
    const pickIdx = (sex === 'male' || sex === 'm') ? 0 : (sex === 'female' || sex === 'f') ? 1 : 2;
    return rawHtml
        .replace(/\{\{\s*USER_NAME\s*\}\}/gi, safeName)
        .replace(/\{\{\s*g\s*:\s*([^}]+?)\s*\}\}/gi, (_, inner) => {
            const parts = inner.split('|').map((s) => s.trim());
            return parts[pickIdx] || parts[2] || parts[0] || '';
        });
};

const CheatSheetViewer = ({
    courseCode,
    chapterNum,
    chapterTitle,
    initialPageNumber = 1,
    onClose,
    rpcs = null,
    cacheNamespace = 'cs',
    modeLabel = 'Cheat Sheets',
    personalize = false,
    restrictPageNumbers = null,
    onPagesVisited = null
}) => {
    const { theme, user: userProfile, t } = usePlatform();
    const isLight = theme === 'light';
    const outlineRpc = rpcs?.outline || 'get_cheat_sheet_chapter_outline';
    const pageRpc = rpcs?.page || 'get_cheat_sheet_page';

    const [outline, setOutline] = useState(null);
    const [outlineLoading, setOutlineLoading] = useState(true);
    const [outlineError, setOutlineError] = useState('');

    const [activePageNum, setActivePageNum] = useState(initialPageNumber || 1);
    const [loadedPages, setLoadedPages] = useState({}); // { [pageNum]: { data, loading, error } }

    const [isScaleOpen, setIsScaleOpen] = useState(false);
    const [isOutlineOpen, setIsOutlineOpen] = useState(false);
    const [outlineFilter, setOutlineFilter] = useState('all'); // 'all' | 'glossary'
    const [scalePct, setScalePct] = useState(() => {
        try {
            const saved = Number(localStorage.getItem(SCALE_LS_KEY));
            if (saved >= 60 && saved <= 130) return saved;
        } catch (e) {}
        return DEFAULT_SCALE;
    });

    const scrollContainerRef = useRef(null);
    const pageElRefs = useRef(new Map());
    const iframeRefs = useRef(new Map());
    const resizeObserversRef = useRef(new Map());
    const inFlightRef = useRef(new Set());
    const didInitialScrollRef = useRef(false);
    const pendingScrollTargetRef = useRef(null);
    const visitedPagesRef = useRef(new Set());

    const updateScale = useCallback((nextVal) => {
        const clamped = Math.max(60, Math.min(130, Number(nextVal) || DEFAULT_SCALE));
        setScalePct(clamped);
        try { localStorage.setItem(SCALE_LS_KEY, String(clamped)); } catch (e) {}
    }, []);

    const measureAndSyncFrame = useCallback((pageNum, frameEl) => {
        const frame = frameEl || iframeRefs.current.get(pageNum);
        if (!frame) return;
        const targetTheme = isLight ? 'light' : 'dark';
        const factor = scalePct / 100;
        try {
            frame.contentWindow?.postMessage({ type: 'set-theme', theme: targetTheme }, '*');
        } catch (e) {}
        try {
            const doc = frame.contentDocument;
            if (!doc?.documentElement) return;
            doc.documentElement.setAttribute('data-theme', targetTheme);
            doc.documentElement.style.zoom = String(factor);
            if (doc.body) {
                doc.body.style.overflowX = 'hidden';
                doc.body.style.overflowY = 'hidden';
            }
            const bodyRectH = doc.body ? doc.body.getBoundingClientRect().height : 0;
            const docRectH = doc.documentElement.getBoundingClientRect().height || 0;
            const scrollH = Math.max(doc.documentElement.scrollHeight || 0, doc.body ? doc.body.scrollHeight : 0);
            const nextH = Math.ceil(Math.max(bodyRectH, docRectH, scrollH, 240));
            if (nextH > 0) {
                frame.style.height = `${nextH}px`;
            }
        } catch (e) {}
    }, [isLight, scalePct]);

    // Sync theme + zoom scale across all mounted iframes
    useEffect(() => {
        iframeRefs.current.forEach((frame, pageNum) => {
            measureAndSyncFrame(pageNum, frame);
        });
        const tId = setTimeout(() => {
            iframeRefs.current.forEach((frame, pageNum) => {
                measureAndSyncFrame(pageNum, frame);
            });
        }, 120);
        return () => clearTimeout(tId);
    }, [measureAndSyncFrame]);

    // Clean up ResizeObservers on unmount
    useEffect(() => {
        const observers = resizeObserversRef.current;
        return () => {
            observers.forEach((obs) => { try { obs.disconnect(); } catch (e) {} });
            observers.clear();
        };
    }, []);

    const attachFrameObserver = useCallback((pageNum, frame) => {
        if (!frame) return;
        const prevObs = resizeObserversRef.current.get(pageNum);
        if (prevObs) {
            try { prevObs.disconnect(); } catch (e) {}
            resizeObserversRef.current.delete(pageNum);
        }
        try {
            const doc = frame.contentDocument;
            if (doc?.body && typeof ResizeObserver !== 'undefined') {
                const ro = new ResizeObserver(() => measureAndSyncFrame(pageNum, frame));
                ro.observe(doc.body);
                resizeObserversRef.current.set(pageNum, ro);
            }
        } catch (e) {}
    }, [measureAndSyncFrame]);

    // 1. Load chapter outline (metadata + thumbnails — ultra fast)
    const loadOutline = useCallback(async () => {
        setOutlineLoading(true);
        setOutlineError('');
        setLoadedPages({});
        inFlightRef.current.clear();
        didInitialScrollRef.current = false;
        try {
            const { data, error } = await supabase.rpc(outlineRpc, {
                p_course_code: courseCode,
                p_chapter_num: chapterNum
            });
            if (error) throw error;
            if (!data || !Array.isArray(data.pages) || data.pages.length === 0) {
                throw new Error('No sheets are available for this chapter yet.');
            }
            let scopedPages = data.pages;
            if (Array.isArray(restrictPageNumbers) && restrictPageNumbers.length > 0) {
                const allowSet = new Set(restrictPageNumbers.map(Number));
                const filtered = data.pages.filter(p => allowSet.has(Number(p.page_number)));
                if (filtered.length > 0) scopedPages = filtered;
            }
            const nextOutline = { ...data, pages: scopedPages, total_pages: scopedPages.length };
            setOutline(nextOutline);
            const hasInitial = scopedPages.some(p => p.page_number === initialPageNumber);
            const firstPage = hasInitial ? initialPageNumber : scopedPages[0].page_number;
            setActivePageNum(firstPage);
            visitedPagesRef.current = new Set([firstPage]);
            onPagesVisited?.(Array.from(visitedPagesRef.current));
        } catch (err) {
            setOutlineError('Unable to load this chapter right now. Please check your connection and try again.');
        } finally {
            setOutlineLoading(false);
        }
    }, [courseCode, chapterNum, initialPageNumber, outlineRpc, restrictPageNumbers]);

    useEffect(() => {
        loadOutline();
    }, [loadOutline]);

    // 2. Lazy-load individual page HTML on demand (server enforces Gold gating)
    const ensurePageLoaded = useCallback(async (pageNum, forceRetry = false) => {
        const cacheKey = `${cacheNamespace}_${courseCode}_${chapterNum}_${pageNum}`;
        if (!forceRetry && pageHtmlCache.has(cacheKey)) {
            const cached = pageHtmlCache.get(cacheKey);
            setLoadedPages((prev) => {
                if (prev[pageNum]?.data) return prev;
                return { ...prev, [pageNum]: { data: cached, loading: false, error: '' } };
            });
            return;
        }
        if (inFlightRef.current.has(pageNum)) return;
        inFlightRef.current.add(pageNum);
        setLoadedPages((prev) => ({
            ...prev,
            [pageNum]: { data: prev[pageNum]?.data || null, loading: true, error: '' }
        }));
        try {
            const { data, error } = await supabase.rpc(pageRpc, {
                p_course_code: courseCode,
                p_chapter_num: chapterNum,
                p_page_number: pageNum
            });
            if (error) throw error;
            if (!data) throw new Error('This sheet is temporarily unavailable.');
            if (!data.is_locked && data.html_content) {
                pageHtmlCache.set(cacheKey, data);
            }
            setLoadedPages((prev) => ({
                ...prev,
                [pageNum]: { data, loading: false, error: '' }
            }));
        } catch (err) {
            setLoadedPages((prev) => ({
                ...prev,
                [pageNum]: { data: null, loading: false, error: 'Unable to load this sheet.' }
            }));
        } finally {
            inFlightRef.current.delete(pageNum);
        }
    }, [cacheNamespace, courseCode, chapterNum, pageRpc]);

    const pagesList = outline?.pages || [];

    // Preload initial target page and immediate neighbors so opening feels instant
    useEffect(() => {
        if (!outline || pagesList.length === 0) return;
        const targetIdx = Math.max(0, pagesList.findIndex(p => p.page_number === (initialPageNumber || pagesList[0].page_number)));
        const start = Math.max(0, targetIdx - 1);
        const end = Math.min(pagesList.length - 1, targetIdx + 2);
        for (let i = start; i <= end; i++) {
            ensurePageLoaded(pagesList[i].page_number);
        }
    }, [outline, pagesList, initialPageNumber, ensurePageLoaded]);

    // Scroll straight to target page/section
    const scrollToPage = useCallback((pageNum, behavior = 'smooth') => {
        ensurePageLoaded(pageNum);
        const el = pageElRefs.current.get(pageNum);
        const container = scrollContainerRef.current;
        if (el && container) {
            const topPos = Math.max(0, el.offsetTop - 8);
            container.scrollTo({ top: topPos, behavior });
            setActivePageNum(pageNum);
            return true;
        }
        return false;
    }, [ensurePageLoaded]);

    // Initial deep-link jump when opened from Search / Discover / Outline
    useEffect(() => {
        if (outlineLoading || !outline || pagesList.length === 0 || didInitialScrollRef.current) return;
        const target = initialPageNumber || pagesList[0].page_number;
        if (target !== pagesList[0].page_number) {
            pendingScrollTargetRef.current = target;
            const tId = setTimeout(() => {
                scrollToPage(target, 'auto');
                didInitialScrollRef.current = true;
            }, 80);
            return () => clearTimeout(tId);
        }
        didInitialScrollRef.current = true;
    }, [outlineLoading, outline, pagesList, initialPageNumber, scrollToPage]);

    // IntersectionObserver lazy-loader (loads sheets ~700px before entering viewport)
    useEffect(() => {
        const container = scrollContainerRef.current;
        if (!container || pagesList.length === 0 || typeof IntersectionObserver === 'undefined') return;
        const io = new IntersectionObserver((entries) => {
            entries.forEach((entry) => {
                if (!entry.isIntersecting) return;
                const pn = Number(entry.target.getAttribute('data-page-num'));
                if (pn > 0) ensurePageLoaded(pn);
            });
        }, {
            root: container,
            rootMargin: '700px 0px 700px 0px',
            threshold: 0.01
        });
        pageElRefs.current.forEach((el) => {
            if (el) io.observe(el);
        });
        return () => io.disconnect();
    }, [pagesList, ensurePageLoaded]);

    // Track current visible section/page in top bar while scrolling
    const handleScroll = useCallback(() => {
        const container = scrollContainerRef.current;
        if (!container || pagesList.length === 0) return;
        const probeY = container.scrollTop + 90;
        let current = pagesList[0].page_number;
        for (let i = 0; i < pagesList.length; i++) {
            const p = pagesList[i];
            const el = pageElRefs.current.get(p.page_number);
            if (el && el.offsetTop <= probeY) {
                current = p.page_number;
            } else if (el && el.offsetTop > probeY) {
                break;
            }
        }
        if (current && !visitedPagesRef.current.has(current)) {
            visitedPagesRef.current.add(current);
            onPagesVisited?.(Array.from(visitedPagesRef.current));
        }
        setActivePageNum((prev) => (prev === current ? prev : current));
    }, [pagesList, onPagesVisited]);

    // Keyboard Escape closes drawers / viewer
    useEffect(() => {
        const onKey = (e) => {
            if (e.key === 'Escape') {
                if (isOutlineOpen) setIsOutlineOpen(false);
                else if (isScaleOpen) setIsScaleOpen(false);
                else onClose?.();
            }
        };
        window.addEventListener('keydown', onKey);
        return () => window.removeEventListener('keydown', onKey);
    }, [isOutlineOpen, isScaleOpen, onClose]);

    const currentIndex = pagesList.findIndex(p => p.page_number === activePageNum);
    const activeMeta = currentIndex >= 0 ? pagesList[currentIndex] : (pagesList[0] || null);
    const totalPages = pagesList.length || outline?.total_pages || 1;
    const progressPct = currentIndex >= 0 ? ((currentIndex + 1) / totalPages) * 100 : 0;

    const glossaryCount = useMemo(
        () => pagesList.filter((p) => p.page_type === 'glossary').length,
        [pagesList]
    );

    // Group ALL chapter pages cleanly by section_id + section_title for continuous vertical flow
    const allSectionGroups = useMemo(() => {
        const groups = [];
        pagesList.forEach((p) => {
            const key = `${p.section_id || ''}__${p.section_title || ''}`;
            const last = groups[groups.length - 1];
            if (last && last.key === key) {
                last.pages.push(p);
            } else {
                groups.push({
                    key,
                    section_id: p.section_id,
                    section_title: p.section_title || `Section ${p.section_id || ''}`,
                    pages: [p]
                });
            }
        });
        return groups;
    }, [pagesList]);

    const drawerSections = useMemo(() => {
        if (outlineFilter !== 'glossary') return allSectionGroups;
        return allSectionGroups
            .map((g) => ({ ...g, pages: g.pages.filter((p) => p.page_type === 'glossary') }))
            .filter((g) => g.pages.length > 0);
    }, [allSectionGroups, outlineFilter]);

    const bookPagesLabel = Array.isArray(activeMeta?.book_pages) && activeMeta.book_pages.length > 0
        ? `Book p.${activeMeta.book_pages.length > 1 ? `${activeMeta.book_pages[0]}–${activeMeta.book_pages[activeMeta.book_pages.length - 1]}` : activeMeta.book_pages[0]}`
        : '';

    const accentColor = cacheNamespace === 'am' ? '#fbbf24' : 'var(--accent-teal, #42d7b8)';

    return (
        <div className={`csv-overlay ${isLight ? 'is-light' : ''}`} onTouchStart={(e) => e.stopPropagation()}>
            {/* Slim Top Viewer Bar — live-tracks the section you're reading */}
            <header className="csv-topbar">
                <button className="csv-icon-btn" onClick={onClose} title="Back">
                    <i className="fas fa-chevron-left"></i>
                </button>

                <div className="csv-head-meta">
                    <div className="csv-head-top">
                        {activeMeta?.page_type === 'glossary' && (
                            <span className="csv-dict-pill">Dictionary</span>
                        )}
                        {activeMeta?.section_id && (
                            <span className="csv-sec-pill">{activeMeta.section_id}</span>
                        )}
                        <span className="csv-title">
                            {activeMeta?.section_title || outline?.chapter_title || chapterTitle || `Chapter ${chapterNum}`}
                        </span>
                    </div>
                    <div className="csv-sub">
                        {courseCode.replace(/_/g, ' ')} • Ch {chapterNum}{bookPagesLabel ? ` • ${bookPagesLabel}` : ''}
                    </div>
                </div>

                <button
                    className={`csv-scale-btn ${isScaleOpen ? 'active' : ''}`}
                    onClick={() => setIsScaleOpen(prev => !prev)}
                    title="Adjust view scale"
                >
                    <span>{scalePct}%</span>
                </button>

                <button
                    className={`csv-icon-btn ${isOutlineOpen ? 'active' : ''}`}
                    onClick={() => setIsOutlineOpen(true)}
                    title="Chapter outline"
                >
                    <i className="fas fa-list"></i>
                </button>
            </header>

            {/* Progress Line */}
            <div className="csv-progress">
                <div className="csv-progress-fill" style={{ width: `${progressPct}%` }}></div>
            </div>

            {/* Live Scale Slider Tray */}
            {isScaleOpen && (
                <div className="csv-scale-tray">
                    <div className="csv-slider-row">
                        <span>Tight</span>
                        <input
                            type="range"
                            min="60"
                            max="130"
                            step="1"
                            value={scalePct}
                            className="csv-range"
                            onChange={(e) => updateScale(e.target.value)}
                            aria-label="Cheat sheet scale"
                        />
                        <span>Big</span>
                    </div>
                    <div className="csv-scale-chips">
                        <div style={{ display: 'flex', gap: '5px', flexWrap: 'wrap' }}>
                            {SCALE_PRESETS.map((preset) => (
                                <button
                                    key={preset}
                                    type="button"
                                    className={`csv-chip ${scalePct === preset ? 'active' : ''}`}
                                    onClick={() => updateScale(preset)}
                                >
                                    {preset}%
                                </button>
                            ))}
                        </div>
                        <button
                            type="button"
                            className="csv-chip"
                            onClick={() => updateScale(DEFAULT_SCALE)}
                        >
                            Reset
                        </button>
                    </div>
                </div>
            )}

            {/* Vertical Continuous Scroll Stage (NO bottom number pills!) */}
            <main
                ref={scrollContainerRef}
                onScroll={handleScroll}
                className="csv-stage"
                style={{
                    flex: 1,
                    overflowY: 'auto',
                    overflowX: 'hidden',
                    display: 'block',
                    WebkitOverflowScrolling: 'touch',
                    padding: '0 0 64px'
                }}
            >
                {outlineLoading ? (
                    <div className="csv-state-box">
                        <i className="fas fa-circle-notch fa-spin fa-2x" style={{ color: accentColor }}></i>
                    </div>
                ) : outlineError ? (
                    <div className="csv-state-box">
                        <i className="fas fa-triangle-exclamation fa-2x" style={{ color: '#fb7185' }}></i>
                        <h3>{t('ac_cs_load_err', 'Could not load chapter')}</h3>
                        <p>{outlineError}</p>
                        <button className="csv-retry-btn" onClick={loadOutline}>Retry</button>
                    </div>
                ) : (
                    <div style={{ maxWidth: '880px', margin: '0 auto', width: '100%' }}>
                        {allSectionGroups.map((group, gIdx) => {
                            const secThumb = svgToDataUri(group.pages[0]?.thumbnail_svg || outline?.thumbnail_svg);
                            const allBookPages = Array.from(new Set(
                                group.pages.flatMap((pg) => (Array.isArray(pg.book_pages) ? pg.book_pages : []))
                            )).sort((a, b) => a - b);
                            const secBookRange = allBookPages.length > 0
                                ? `Book p.${allBookPages.length > 1 ? `${allBookPages[0]}–${allBookPages[allBookPages.length - 1]}` : allBookPages[0]}`
                                : '';

                            return (
                                <section
                                    key={group.key}
                                    style={{
                                        marginTop: gIdx === 0 ? '0px' : '22px',
                                        borderTop: gIdx === 0 ? 'none' : (isLight ? '1px solid rgba(15,23,42,0.12)' : '1px solid rgba(255,255,255,0.12)')
                                    }}
                                >
                                    {/* Clear Section Delimiter Header + 4:3 Cover Art */}
                                    <div
                                        style={{
                                            display: 'flex',
                                            alignItems: 'center',
                                            gap: '12px',
                                            padding: '16px 14px 12px',
                                            background: isLight
                                                ? 'linear-gradient(180deg, rgba(241,245,249,0.95), rgba(255,255,255,0))'
                                                : 'linear-gradient(180deg, rgba(20,27,38,0.92), rgba(11,14,19,0))'
                                        }}
                                    >
                                        {secThumb && (
                                            <div
                                                style={{
                                                    flex: '0 0 76px',
                                                    width: '76px',
                                                    aspectRatio: '4 / 3',
                                                    borderRadius: '10px',
                                                    overflow: 'hidden',
                                                    border: isLight ? '1px solid rgba(15,23,42,0.12)' : '1px solid rgba(255,255,255,0.14)',
                                                    boxShadow: isLight ? '0 4px 12px rgba(15,23,42,0.08)' : '0 6px 16px rgba(0,0,0,0.4)'
                                                }}
                                            >
                                                <img
                                                    src={secThumb}
                                                    alt={group.section_title}
                                                    style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }}
                                                />
                                            </div>
                                        )}
                                        <div style={{ flex: 1, minWidth: 0 }}>
                                            <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap', marginBottom: '2px' }}>
                                                {group.section_id && (
                                                    <span
                                                        style={{
                                                            fontFamily: "'Roboto Mono', monospace",
                                                            fontSize: '0.68rem',
                                                            fontWeight: 800,
                                                            letterSpacing: '0.05em',
                                                            color: cacheNamespace === 'am' ? '#fbbf24' : '#42d7b8',
                                                            textTransform: 'uppercase'
                                                        }}
                                                    >
                                                        Section {group.section_id}
                                                    </span>
                                                )}
                                                <span style={{ fontSize: '0.66rem', fontFamily: "'Roboto Mono', monospace", color: isLight ? '#64748b' : '#94a3b8' }}>
                                                    {group.pages.length} {group.pages.length === 1 ? 'sheet' : 'sheets'}{secBookRange ? ` • ${secBookRange}` : ''}
                                                </span>
                                            </div>
                                            <h3
                                                style={{
                                                    margin: 0,
                                                    fontSize: '1.04rem',
                                                    fontWeight: 800,
                                                    lineHeight: 1.25,
                                                    color: isLight ? '#0f172a' : '#f8fafc'
                                                }}
                                            >
                                                {formatSectionHeading(group.section_id, group.section_title)}
                                            </h3>
                                        </div>
                                    </div>

                                    {/* Vertical Stack of Sheets Inside This Section */}
                                    {group.pages.map((p, pIdx) => {
                                        const entry = loadedPages[p.page_number];
                                        const isLocked = entry?.data ? !!entry.data.is_locked : !!p.is_locked;
                                        const htmlContent = entry?.data?.html_content || '';
                                        const thumbUri = svgToDataUri(entry?.data?.thumbnail_svg || p.thumbnail_svg || outline?.thumbnail_svg);

                                        return (
                                            <article
                                                key={p.id || p.page_number}
                                                data-page-num={p.page_number}
                                                ref={(el) => {
                                                    if (el) pageElRefs.current.set(p.page_number, el);
                                                    else pageElRefs.current.delete(p.page_number);
                                                }}
                                                style={{
                                                    width: '100%',
                                                    marginTop: pIdx === 0 ? '0px' : '4px',
                                                    borderTop: pIdx === 0 ? 'none' : (isLight ? '1px dashed rgba(15,23,42,0.1)' : '1px dashed rgba(255,255,255,0.08)')
                                                }}
                                            >
                                                {/* Inline Dictionary cue so lexicon sheets stand out naturally */}
                                                {p.page_type === 'glossary' && (
                                                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px', padding: '6px 14px 4px' }}>
                                                        <span className="csv-dict-pill">Dictionary</span>
                                                        <span style={{ fontSize: '0.72rem', fontWeight: 700, color: isLight ? '#92400e' : '#fde68a' }}>
                                                            {p.short_title}
                                                        </span>
                                                    </div>
                                                )}

                                                {isLocked ? (
                                                    <div className="csv-lock-screen" style={{ minHeight: '280px', padding: '28px 18px', position: 'relative' }}>
                                                        {thumbUri && (
                                                            <div style={{ width: '164px', aspectRatio: '4 / 3', borderRadius: '14px', overflow: 'hidden', border: '1px solid rgba(255,255,255,0.16)', boxShadow: '0 10px 26px rgba(0,0,0,0.45)', marginBottom: '6px' }}>
                                                                <img
                                                                    src={thumbUri}
                                                                    alt={p.short_title || 'Locked preview'}
                                                                    style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }}
                                                                />
                                                            </div>
                                                        )}
                                                        <div className="csv-lock-orb">
                                                            <i className="fas fa-lock"></i>
                                                        </div>
                                                        <div className="csv-lock-badge">
                                                            <i className="fas fa-crown"></i> LinkUp Gold
                                                        </div>
                                                        <h3>{p.short_title || `Sheet ${p.page_number}`} is Locked</h3>
                                                        <p>
                                                            Upgrade to LinkUp Gold to unlock every interactive {modeLabel.toLowerCase()} sheet across all courses.
                                                        </p>
                                                        <button
                                                            className="csv-unlock-btn"
                                                            onClick={() => window.dispatchEvent(new CustomEvent('open-premium-modal'))}
                                                        >
                                                            <i className="fas fa-crown"></i> Unlock All {modeLabel}
                                                        </button>
                                                    </div>
                                                ) : entry?.error ? (
                                                    <div className="csv-state-box" style={{ minHeight: '180px', padding: '24px 16px' }}>
                                                        <i className="fas fa-triangle-exclamation" style={{ color: '#fb7185' }}></i>
                                                        <p style={{ margin: '6px 0' }}>{entry.error}</p>
                                                        <button className="csv-retry-btn" onClick={() => ensurePageLoaded(p.page_number, true)}>
                                                            Retry
                                                        </button>
                                                    </div>
                                                ) : !htmlContent ? (
                                                    <div
                                                        style={{
                                                            minHeight: '220px',
                                                            display: 'flex',
                                                            alignItems: 'center',
                                                            justifyContent: 'center',
                                                            gap: '8px',
                                                            color: isLight ? '#64748b' : '#94a3b8',
                                                            fontSize: '0.78rem'
                                                        }}
                                                    >
                                                        <i className="fas fa-circle-notch fa-spin" style={{ color: accentColor }}></i>
                                                        <span>Loading {p.short_title || `Sheet ${p.page_number}`}...</span>
                                                    </div>
                                                ) : (
                                                    <iframe
                                                        ref={(el) => {
                                                            if (el) iframeRefs.current.set(p.page_number, el);
                                                            else {
                                                                iframeRefs.current.delete(p.page_number);
                                                                const obs = resizeObserversRef.current.get(p.page_number);
                                                                if (obs) {
                                                                    try { obs.disconnect(); } catch (e) {}
                                                                    resizeObserversRef.current.delete(p.page_number);
                                                                }
                                                            }
                                                        }}
                                                        title={p.short_title || `Sheet ${p.page_number}`}
                                                        sandbox="allow-scripts allow-same-origin"
                                                        scrolling="no"
                                                        style={{
                                                            width: '100%',
                                                            height: '420px',
                                                            border: '0',
                                                            display: 'block',
                                                            overflow: 'hidden',
                                                            background: 'transparent'
                                                        }}
                                                        srcDoc={
                                                            personalize
                                                                ? personalizeNoteHtml(htmlContent, userProfile)
                                                                : htmlContent
                                                        }
                                                        onLoad={(e) => {
                                                            const fr = e.currentTarget;
                                                            measureAndSyncFrame(p.page_number, fr);
                                                            attachFrameObserver(p.page_number, fr);
                                                            setTimeout(() => measureAndSyncFrame(p.page_number, fr), 180);
                                                            setTimeout(() => measureAndSyncFrame(p.page_number, fr), 650);
                                                            setTimeout(() => measureAndSyncFrame(p.page_number, fr), 1400);
                                                        }}
                                                    />
                                                )}
                                            </article>
                                        );
                                    })}
                                </section>
                            );
                        })}
                    </div>
                )}
            </main>

            {/* Section-Grouped Outline Drawer */}
            {isOutlineOpen && (
                <div className="csv-drawer-backdrop" onClick={() => setIsOutlineOpen(false)}>
                    <aside className="csv-drawer" onClick={(e) => e.stopPropagation()}>
                        <div className="csv-drawer-head">
                            <h3>Chapter {chapterNum} Outline</h3>
                            <button className="csv-icon-btn" onClick={() => setIsOutlineOpen(false)}>
                                <i className="fas fa-xmark"></i>
                            </button>
                        </div>
                        {glossaryCount > 0 && (
                            <div className="csv-drawer-pills">
                                <button
                                    type="button"
                                    className={`csv-dpill ${outlineFilter === 'all' ? 'active' : ''}`}
                                    onClick={() => setOutlineFilter('all')}
                                >
                                    All ({pagesList.length})
                                </button>
                                <button
                                    type="button"
                                    className={`csv-dpill dict ${outlineFilter === 'glossary' ? 'active' : ''}`}
                                    onClick={() => setOutlineFilter('glossary')}
                                >
                                    <i className="fas fa-spell-check"></i> Dictionary ({glossaryCount})
                                </button>
                            </div>
                        )}
                        <div className="csv-drawer-body">
                            {drawerSections.map((group) => (
                                <div className="csv-sec-group" key={group.key}>
                                    <div className="csv-sec-group-title" style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                                        {svgToDataUri(group.pages[0]?.thumbnail_svg || outline?.thumbnail_svg) && (
                                            <img
                                                src={svgToDataUri(group.pages[0]?.thumbnail_svg || outline?.thumbnail_svg)}
                                                alt=""
                                                style={{ width: '36px', height: '27px', borderRadius: '6px', objectFit: 'cover', flexShrink: 0, border: '1px solid rgba(255,255,255,0.14)' }}
                                            />
                                        )}
                                        <span>{formatSectionHeading(group.section_id, group.section_title)}</span>
                                    </div>
                                    {group.pages.map((p) => {
                                        const bp = Array.isArray(p.book_pages) && p.book_pages.length
                                            ? `p.${p.book_pages.length > 1 ? `${p.book_pages[0]}–${p.book_pages[p.book_pages.length - 1]}` : p.book_pages[0]}`
                                            : '';
                                        return (
                                            <button
                                                key={p.id || p.page_number}
                                                type="button"
                                                className={`csv-outline-item ${p.page_number === activePageNum ? 'active' : ''}`}
                                                onClick={() => {
                                                    setIsOutlineOpen(false);
                                                    setTimeout(() => scrollToPage(p.page_number, 'smooth'), 60);
                                                }}
                                            >
                                                <div className="csv-oi-left">
                                                    <span className="csv-oi-num">{String(p.page_number).padStart(2, '0')}</span>
                                                    <span className="csv-oi-title">{p.short_title}</span>
                                                </div>
                                                <div className="csv-oi-right">
                                                    {p.page_type === 'glossary' && <span className="csv-dict-pill">Dict</span>}
                                                    {bp && <span>{bp}</span>}
                                                    {p.is_locked && <i className="fas fa-lock" style={{ color: '#f1c40f' }}></i>}
                                                </div>
                                            </button>
                                        );
                                    })}
                                </div>
                            ))}
                        </div>
                    </aside>
                </div>
            )}
        </div>
    );
};
export default CheatSheetViewer;