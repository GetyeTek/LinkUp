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
    personalize = false
}) => {
    const { theme, user: userProfile, t } = usePlatform();
    const isLight = theme === 'light';
    const outlineRpc = rpcs?.outline || 'get_cheat_sheet_chapter_outline';
    const pageRpc = rpcs?.page || 'get_cheat_sheet_page';

    const [outline, setOutline] = useState(null);
    const [outlineLoading, setOutlineLoading] = useState(true);
    const [outlineError, setOutlineError] = useState('');

    const [activePageNum, setActivePageNum] = useState(initialPageNumber || 1);
    const [pageData, setPageData] = useState(null);
    const [pageLoading, setPageLoading] = useState(true);
    const [pageError, setPageError] = useState('');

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

    const iframeRef = useRef(null);
    const activeDotRef = useRef(null);

    const updateScale = useCallback((nextVal) => {
        const clamped = Math.max(60, Math.min(130, Number(nextVal) || DEFAULT_SCALE));
        setScalePct(clamped);
        try { localStorage.setItem(SCALE_LS_KEY, String(clamped)); } catch (e) {}
    }, []);

    // Push theme + zoom scale cleanly into the sandboxed iframe
    const syncIframeAppearance = useCallback(() => {
        const frame = iframeRef.current;
        if (!frame) return;
        const targetTheme = isLight ? 'light' : 'dark';
        const factor = scalePct / 100;
        try {
            frame.contentWindow?.postMessage({ type: 'set-theme', theme: targetTheme }, '*');
        } catch (e) {}
        try {
            const doc = frame.contentDocument;
            if (doc?.documentElement) {
                doc.documentElement.setAttribute('data-theme', targetTheme);
                doc.documentElement.style.zoom = String(factor);
            }
            if (doc?.body) {
                doc.body.style.overflowX = 'hidden';
            }
        } catch (e) {}
    }, [isLight, scalePct]);

    useEffect(() => {
        syncIframeAppearance();
    }, [syncIframeAppearance]);

    // 1. Load chapter outline (metadata only — ultra fast)
    const loadOutline = useCallback(async () => {
        setOutlineLoading(true);
        setOutlineError('');
        try {
            const { data, error } = await supabase.rpc(outlineRpc, {
                p_course_code: courseCode,
                p_chapter_num: chapterNum
            });
            if (error) throw error;
            if (!data || !Array.isArray(data.pages) || data.pages.length === 0) {
                throw new Error('No sheets are available for this chapter yet.');
            }
            setOutline(data);
            const hasInitial = data.pages.some(p => p.page_number === initialPageNumber);
            if (!hasInitial) {
                setActivePageNum(data.pages[0].page_number);
            }
        } catch (err) {
            setOutlineError('Unable to load this chapter right now. Please check your connection and try again.');
        } finally {
            setOutlineLoading(false);
        }
    }, [courseCode, chapterNum, initialPageNumber, outlineRpc]);

    useEffect(() => {
        loadOutline();
    }, [loadOutline]);

    // 2. Load active page HTML on demand (server enforces Gold gating)
    const loadPage = useCallback(async (pageNum) => {
        const cacheKey = `${cacheNamespace}_${courseCode}_${chapterNum}_${pageNum}`;
        if (pageHtmlCache.has(cacheKey)) {
            setPageData(pageHtmlCache.get(cacheKey));
            setPageError('');
            setPageLoading(false);
            return;
        }
        setPageLoading(true);
        setPageError('');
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
            setPageData(data);
        } catch (err) {
            setPageError('Unable to load this sheet. Please check your connection and try again.');
        } finally {
            setPageLoading(false);
        }
    }, [cacheNamespace, courseCode, chapterNum, pageRpc]);

    useEffect(() => {
        if (!outlineLoading && outline) {
            loadPage(activePageNum);
        }
    }, [outlineLoading, outline, activePageNum, loadPage]);

    // Keep active page pill centered inside the dock
    useEffect(() => {
        activeDotRef.current?.scrollIntoView({ behavior: 'smooth', inline: 'center', block: 'nearest' });
    }, [activePageNum]);

    const pagesList = outline?.pages || [];
    const currentIndex = pagesList.findIndex(p => p.page_number === activePageNum);
    const activeMeta = currentIndex >= 0 ? pagesList[currentIndex] : pageData;
    const totalPages = pagesList.length || outline?.total_pages || 1;
    const progressPct = currentIndex >= 0 ? ((currentIndex + 1) / totalPages) * 100 : 0;

    const glossaryCount = useMemo(
        () => pagesList.filter((p) => p.page_type === 'glossary').length,
        [pagesList]
    );

    // Group outline pages cleanly by section_id + section_title (respecting All / Dictionary filter)
    const groupedSections = useMemo(() => {
        const filtered = outlineFilter === 'glossary'
            ? pagesList.filter((p) => p.page_type === 'glossary')
            : pagesList;
        const groups = [];
        filtered.forEach((p) => {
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
    }, [pagesList, outlineFilter]);

    const goPrev = useCallback(() => {
        if (currentIndex > 0) setActivePageNum(pagesList[currentIndex - 1].page_number);
    }, [currentIndex, pagesList]);

    const goNext = useCallback(() => {
        if (currentIndex >= 0 && currentIndex < pagesList.length - 1) {
            setActivePageNum(pagesList[currentIndex + 1].page_number);
        }
    }, [currentIndex, pagesList]);

    // Keyboard arrows on desktop
    useEffect(() => {
        const onKey = (e) => {
            if (e.key === 'ArrowLeft') goPrev();
            else if (e.key === 'ArrowRight') goNext();
            else if (e.key === 'Escape') {
                if (isOutlineOpen) setIsOutlineOpen(false);
                else if (isScaleOpen) setIsScaleOpen(false);
                else onClose?.();
            }
        };
        window.addEventListener('keydown', onKey);
        return () => window.removeEventListener('keydown', onKey);
    }, [goPrev, goNext, isOutlineOpen, isScaleOpen, onClose]);

    const bookPagesLabel = Array.isArray(activeMeta?.book_pages) && activeMeta.book_pages.length > 0
        ? `Book p.${activeMeta.book_pages.length > 1 ? `${activeMeta.book_pages[0]}–${activeMeta.book_pages[activeMeta.book_pages.length - 1]}` : activeMeta.book_pages[0]}`
        : '';

    return (
        <div className={`csv-overlay ${isLight ? 'is-light' : ''}`} onTouchStart={(e) => e.stopPropagation()}>
            {/* Slim Top Viewer Bar */}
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
                            {activeMeta?.short_title || outline?.chapter_title || chapterTitle || `Chapter ${chapterNum}`}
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

            {/* Main Stage */}
            <main className="csv-stage">
                {outlineLoading || pageLoading ? (
                    <div className="csv-state-box">
                        <i className="fas fa-circle-notch fa-spin fa-2x" style={{ color: 'var(--accent-teal, #42d7b8)' }}></i>
                    </div>
                ) : outlineError || pageError ? (
                    <div className="csv-state-box">
                        <i className="fas fa-triangle-exclamation fa-2x" style={{ color: '#fb7185' }}></i>
                        <h3>{t('ac_cs_load_err', 'Could not load sheet')}</h3>
                        <p>{outlineError || pageError}</p>
                        <button
                            className="csv-retry-btn"
                            onClick={() => (outlineError ? loadOutline() : loadPage(activePageNum))}
                        >
                            Retry
                        </button>
                    </div>
                ) : pageData?.is_locked ? (
                    <div className="csv-lock-screen">
                        {svgToDataUri(pageData?.thumbnail_svg || activeMeta?.thumbnail_svg || outline?.thumbnail_svg) && (
                            <div style={{ width: '160px', aspectRatio: '4 / 3', borderRadius: '14px', overflow: 'hidden', border: '1px solid rgba(255,255,255,0.16)', boxShadow: '0 10px 26px rgba(0,0,0,0.45)', marginBottom: '6px' }}>
                                <img
                                    src={svgToDataUri(pageData?.thumbnail_svg || activeMeta?.thumbnail_svg || outline?.thumbnail_svg)}
                                    alt={activeMeta?.short_title || 'Locked preview'}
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
                        <h3>{activeMeta?.short_title || `Sheet ${activePageNum}`} is Locked</h3>
                        <p>
                            Free previews cover the opening sheets of this chapter. Upgrade to LinkUp Gold to unlock every interactive visual cheat sheet across all courses.
                        </p>
                        <button
                            className="csv-unlock-btn"
                            onClick={() => window.dispatchEvent(new CustomEvent('open-premium-modal'))}
                        >
                            <i className="fas fa-crown"></i> Unlock All {modeLabel}
                        </button>
                    </div>
                ) : (
                    <iframe
                        ref={iframeRef}
                        key={`${cacheNamespace}_${courseCode}_${chapterNum}_${activePageNum}`}
                        className="csv-iframe"
                        title={activeMeta?.short_title || `Sheet ${activePageNum}`}
                        sandbox="allow-scripts allow-same-origin"
                        srcDoc={
                            personalize
                                ? personalizeNoteHtml(pageData?.html_content || '', userProfile)
                                : (pageData?.html_content || '')
                        }
                        onLoad={() => {
                            syncIframeAppearance();
                            setTimeout(syncIframeAppearance, 160);
                        }}
                    />
                )}
            </main>

            {/* Single-Line Bottom Page Dock */}
            {pagesList.length > 0 && (
                <footer className="csv-dock">
                    <button
                        type="button"
                        className="csv-nav-btn"
                        onClick={goPrev}
                        disabled={currentIndex <= 0}
                        aria-label="Previous sheet"
                    >
                        <i className="fas fa-chevron-left"></i>
                    </button>

                    <div className="csv-pages-scroll">
                        {pagesList.map((p) => {
                            const isActive = p.page_number === activePageNum;
                            return (
                                <button
                                    key={p.id || p.page_number}
                                    ref={isActive ? activeDotRef : null}
                                    type="button"
                                    className={`csv-page-dot ${isActive ? 'active' : ''} ${p.is_locked ? 'locked' : ''}`}
                                    onClick={() => setActivePageNum(p.page_number)}
                                    title={p.short_title}
                                >
                                    <span>{p.page_number}</span>
                                    {p.is_locked && <i className="fas fa-lock" style={{ fontSize: '0.58rem' }}></i>}
                                </button>
                            );
                        })}
                    </div>

                    <button
                        type="button"
                        className="csv-nav-btn"
                        onClick={goNext}
                        disabled={currentIndex < 0 || currentIndex >= pagesList.length - 1}
                        aria-label="Next sheet"
                    >
                        <i className="fas fa-chevron-right"></i>
                    </button>
                </footer>
            )}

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
                            {groupedSections.map((group) => (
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
                                                    setActivePageNum(p.page_number);
                                                    setIsOutlineOpen(false);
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