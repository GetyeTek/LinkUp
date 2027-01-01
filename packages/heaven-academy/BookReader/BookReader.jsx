import React, { useState, useEffect, useRef, useMemo } from 'react';
import { invokeBookReader } from '../api.js';
import { usePinchToZoom } from './hooks/usePinchToZoom.js';
import { marked } from 'https://esm.sh/marked';
import DOMPurify from 'dompurify';
import { useTextSelectionMenu } from './hooks/useTextSelectionMenu.js';
import { useDraggable } from './hooks/useDraggable.js';
import './BookReader.css';
import { renderBookBlock, resolveBookPrefix } from './subjects/Registry.jsx';
import BookPageRenderer, { normalizeBookCss } from './components/BookPageRenderer.jsx';
import { compileAIContext, extractTextFromBlock } from './subjects/utils.jsx';
import BookLoader from '../components/BookLoader.jsx';
import ReportModal from '../components/ReportModal.jsx';
import TableOfContents from './components/TableOfContents.jsx';
import PageQuestionsBlock from './components/PageQuestionsBlock.jsx';
import MiniMironOverlay from './components/MiniMironOverlay.jsx';
import BookReaderUI from './components/BookReaderUI.jsx';
import VisualNotebookViewer from './components/VisualNotebookViewer.jsx';
import { usePlatform, telemetry, supabase } from '@linkup-platform/sdk-core';

const BOOK_CACHE_TTL_MS = 24 * 60 * 60 * 1000;
const IDB_DB_NAME = 'LinkUpReaderCache';
const IDB_STORE_NAME = 'books';

const openBookCacheDB = () => new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') return reject(new Error('No IDB'));
    const req = indexedDB.open(IDB_DB_NAME, 1);
    req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(IDB_STORE_NAME)) {
            db.createObjectStore(IDB_STORE_NAME);
        }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
});

const getCachedBookFromIDB = async (bookId) => {
    try {
        const db = await openBookCacheDB();
        return await new Promise((resolve) => {
            const tx = db.transaction(IDB_STORE_NAME, 'readonly');
            const req = tx.objectStore(IDB_STORE_NAME).get(bookId);
            req.onsuccess = () => resolve(req.result || null);
            req.onerror = () => resolve(null);
        });
    } catch {
        return null;
    }
};

const saveBookToIDB = async (bookId, payload) => {
    try {
        const db = await openBookCacheDB();
        await new Promise((resolve) => {
            const tx = db.transaction(IDB_STORE_NAME, 'readwrite');
            tx.objectStore(IDB_STORE_NAME).put(payload, bookId);
            tx.oncomplete = () => resolve();
            tx.onerror = () => resolve();
        });
    } catch {}
};

const ensureBlockArray = (raw) => {
    if (!raw) return [];
    if (Array.isArray(raw)) return raw;
    if (typeof raw === 'string') {
        try {
            const parsed = JSON.parse(raw);
            if (Array.isArray(parsed)) return parsed;
            if (parsed && typeof parsed === 'object') {
                if (Array.isArray(parsed.content)) return parsed.content;
                if (Array.isArray(parsed.blocks)) return parsed.blocks;
                return [parsed];
            }
        } catch (e) {
            return [{ type: 'paragraph', body: raw }];
        }
    }
    if (typeof raw === 'object') {
        if (Array.isArray(raw.content)) return raw.content;
        if (Array.isArray(raw.blocks)) return raw.blocks;
        const values = Object.values(raw);
        if (values.length > 0 && typeof values[0] === 'object') return values;
        return [raw];
    }
    return [];
};
const normalizeSnippetText = (str) => String(str || '')
    .replace(/[\u200B-\u200D\uFEFF\u00AD]/g, '')
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u2013\u2014]/g, '-')
    .replace(/\u00A0/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

const buildSnippetFlexRegex = (phrase) => {
    const tokens = normalizeSnippetText(phrase).split(/\s+/).filter(Boolean);
    if (tokens.length === 0) return null;
    const esc = tokens.map(tok =>
        tok
            .replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
            .replace(/"/g, '["\u201C\u201D]')
            .replace(/'/g, "['\u2018\u2019]")
            .replace(/-/g, '[-\u2013\u2014]')
    );
    return new RegExp(esc.join('(?:<[^>]+>|\\s)+'), 'i');
};

const scoreSnippetBlockMatch = (block, normSnippet, flexRe, anchorRe) => {
    if (!block) return null;
    const rawStr = typeof block.body === 'string'
        ? block.body
        : (Array.isArray(block.items)
            ? block.items.map(it => (typeof it === 'string' ? it : (it?.text || ''))).join(' ')
            : [block.title, block.sub, block.main, block.text].filter(Boolean).join(' '));
    if (!rawStr) return null;

    if (flexRe && flexRe.test(rawStr)) return { score: 100, phrase: normSnippet };

    const stripped = normalizeSnippetText(rawStr.replace(/<[^>]+>/g, ' ')).toLowerCase();
    if (stripped.includes(normSnippet.toLowerCase())) return { score: 92, phrase: normSnippet };

    if (anchorRe && anchorRe.test(rawStr)) {
        const m = rawStr.match(anchorRe);
        return { score: 80, phrase: m ? m[0].replace(/<[^>]+>/g, ' ') : normSnippet };
    }

    const qWords = normSnippet.toLowerCase().split(/\s+/).filter(w => w.length >= 4);
    if (qWords.length >= 3) {
        let hits = 0;
        for (const w of qWords) {
            if (stripped.includes(w)) hits++;
        }
        const ratio = hits / qWords.length;
        if (ratio >= 0.65) {
            return { score: Math.round(ratio * 70), phrase: normSnippet.split(/\s+/).slice(0, 6).join(' ') };
        }
    }
    return null;
};

const BookReader = ({ book, onClose, targetPageNumber, targetBlockIndex, targetSnippet = '', zIndexOverride }) => {
    const [loading, setLoading] = useState(true);
    const [pages, setPages] = useState([]);
    const [isUiVisible, setIsUiVisible] = useState(true);
    const [contextMenu, setContextMenu] = useState(null);
    const [viewMode, setViewMode] = useState('text');
    
    // Internal Independent Theme Engine for BookReader
    const [currentTheme, setCurrentTheme] = useState('light');
    const [userToggledTheme, setUserToggledTheme] = useState(false);

    useEffect(() => {
        if (!userToggledTheme) {
            setCurrentTheme(viewMode === 'text' ? 'light' : 'dark');
        }
    }, [viewMode, userToggledTheme]);

    const handleToggleTheme = () => {
        setCurrentTheme(prev => prev === 'dark' ? 'light' : 'dark');
        setUserToggledTheme(true);
    };
    const [mappedQuestions, setMappedQuestions] = useState({});
    const [activeExplanations, setActiveExplanations] = useState({});
    const [layoutReady, setLayoutReady] = useState(false);
    const [reportQuestionId, setReportQuestionId] = useState(null);
    const [aiExploreEnabled, setAiExploreEnabled] = useState(book?.ai_explore_enabled ?? false);
    const [bookPrefix, setBookPrefix] = useState(() => resolveBookPrefix(book?.course_code, book?.title, book?.prefix));

    // Course Variant Modes: 'text' (standard PDF/JSON) | 'visual_am'
    const [visualLangs, setVisualLangs] = useState([]);
    const [visualSheets, setVisualSheets] = useState([]);
    const [activeVisualSheetIndex, setActiveVisualSheetIndex] = useState(0);
    const [targetVisualSheetIndex, setTargetVisualSheetIndex] = useState(null);
    const [visualScale, setVisualScale] = useState(0.8);
    
    // TOC & Scrubber States
    const [tocData, setTocData] = useState([]);
    const [isTocOpen, setIsTocOpen] = useState(false);
    const [isJumpMode, setIsJumpMode] = useState(false);
    const [pageOffset, setPageOffset] = useState(0);
    const [jumpInput, setJumpInput] = useState('');
    const scrubberRef = useRef(null);
    
    const savePosTimer = useRef(null);
    const viewportRef = useRef(null);
    const scrollContainerRef = useRef(null);
    const layerRef = useRef(null);
    const pageCountRef = useRef(null);
    const menuRef = useRef(null);
    const miniFlowRef = useRef(null);

    const { shell, t } = usePlatform();

    // Mini Miron Local States
    const [miniMironText, setMiniMironText] = useState(null);
    
    const baseCanvasWidth = 794; 
    const currentScale = useRef(1.0);
    const minScale = useRef(1.0);
    const resolvedSnippetMatch = useMemo(() => {
        const cleanSnippet = normalizeSnippetText(targetSnippet);
        if (!cleanSnippet || pages.length === 0) return null;

        const basePage = Number(targetPageNumber) || 1;
        const candidates = [];
        const pushPage = (n) => {
            const num = Number(n);
            if (num >= 1 && num <= pages.length && !candidates.includes(num)) candidates.push(num);
        };
        pushPage(basePage);
        if (pageOffset) pushPage(basePage + pageOffset);
        pushPage(basePage - 1);
        pushPage(basePage + 1);
        pushPage(basePage - 2);
        pushPage(basePage + 2);

        const words = cleanSnippet.split(/\s+/).filter(Boolean);
        const flexRe = buildSnippetFlexRegex(cleanSnippet);
        const anchorWords = words.length > 7 ? words.slice(0, 6).join(' ') : cleanSnippet;
        const anchorRe = buildSnippetFlexRegex(anchorWords);

        let best = null;
        for (let cIdx = 0; cIdx < candidates.length; cIdx++) {
            const pNum = candidates[cIdx];
            const pageObj = pages.find(p => Number(p.page_number) === pNum);
            if (!pageObj) continue;
            const blocks = ensureBlockArray(pageObj.content_json);
            for (let bIdx = 0; bIdx < blocks.length; bIdx++) {
                const hit = scoreSnippetBlockMatch(blocks[bIdx], cleanSnippet, flexRe, anchorRe);
                if (!hit) continue;
                const totalScore = hit.score - (cIdx * 3);
                if (!best || totalScore > best.totalScore) {
                    best = { pageNumber: pNum, blockIndex: bIdx, matchedPhrase: hit.phrase, totalScore };
                }
                if (hit.score >= 95 && cIdx === 0) return best;
            }
        }
        return best;
    }, [pages, targetPageNumber, targetSnippet, pageOffset]);

    const effectiveTargetPage = resolvedSnippetMatch?.pageNumber ?? targetPageNumber;
    const effectiveTargetBlock = resolvedSnippetMatch?.blockIndex ?? targetBlockIndex;
    const effectiveTargetPhrase = resolvedSnippetMatch?.matchedPhrase ?? null;
    const lastDisplayPage = useRef(targetPageNumber || 1);
    const [currentDisplayPage, setCurrentDisplayPage] = useState(targetPageNumber || 1);
    const cachedDocHeight = useRef(0);
    const [zoomDisplay, setZoomDisplay] = useState(100);

    const applyScale = (newScale) => {
        const clamped = Math.max(0.4, Math.min(newScale, 2.5));

        if (viewMode !== 'text') {
            setVisualScale(clamped);
            setZoomDisplay(Math.round(clamped * 100));
            return;
        }

        if (!layerRef.current || !scrollContainerRef.current || !viewportRef.current) return;
        const oldScale = currentScale.current;
        const viewport = viewportRef.current;

        const focusY = (viewport.scrollTop + viewport.clientHeight / 2) / oldScale;
        const focusX = (viewport.scrollLeft + viewport.clientWidth / 2) / oldScale;

        currentScale.current = clamped;
        setZoomDisplay(Math.round(clamped * 100));

        scrollContainerRef.current.style.width = `${baseCanvasWidth * clamped}px`;
        scrollContainerRef.current.style.height = `${cachedDocHeight.current * clamped}px`;
        layerRef.current.style.transform = `scale(${clamped})`;

        viewport.scrollTop = (focusY * clamped) - (viewport.clientHeight / 2);
        viewport.scrollLeft = (focusX * clamped) - (viewport.clientWidth / 2);
    };

    const handleZoomIn = () => {
        const cur = viewMode !== 'text' ? visualScale : currentScale.current;
        applyScale(cur + 0.15);
    };
    const handleZoomOut = () => {
        const cur = viewMode !== 'text' ? visualScale : currentScale.current;
        applyScale(cur - 0.15);
    };
    const handleZoomFit = () => {
        if (viewMode !== 'text') {
            const vw = window.innerWidth;
            const targetWidth = 860;
            const padding = vw < 600 ? 24 : 48;
            const computedFit = Math.max(0.6, Math.min((vw - padding) / targetWidth, 1.8));
            const nextScale = Math.abs(visualScale - computedFit) < 0.05 ? 1.0 : computedFit;
            applyScale(nextScale);
            return;
        }
        if (viewportRef.current) {
            const vw = viewportRef.current.clientWidth;
            const fitScale = (vw - 40) / baseCanvasWidth;
            applyScale(Math.min(fitScale, 1.8));
        }
    };
    const handleZoomReset = () => {
        if (viewMode !== 'text') {
            const nextScale = Math.abs(visualScale - 0.8) < 0.05 ? 1.0 : 0.8;
            applyScale(nextScale);
            return;
        }
        applyScale(minScale.current);
    };

    const handleJumpToVisualSheet = (index) => {
        setActiveVisualSheetIndex(index);
        setTargetVisualSheetIndex(index);
        setTimeout(() => setTargetVisualSheetIndex(null), 300);
    };
    
    // Gestural Engine Refs
    const swipeRef = useRef({ startX: 0, startY: 0 });
    
    const pinchState = usePinchToZoom(viewportRef, scrollContainerRef, layerRef, currentScale, minScale, cachedDocHeight, baseCanvasWidth, setContextMenu);

    // Semantic TOC Resolver: Maps current page number to Chapter and Sub-Section titles
    const resolveTocSection = (toc, pageNum) => {
        if (!toc || !Array.isArray(toc) || toc.length === 0 || !pageNum) {
            return { chapterTitle: null, sectionTitle: null };
        }

        let currentChapter = null;
        let currentSection = null;

        const traverse = (nodes, parentChapter = null) => {
            for (const node of nodes) {
                const nodePage = node.page || 0;
                if (nodePage <= pageNum) {
                    if (!parentChapter) {
                        currentChapter = node.title;
                        currentSection = null;
                    } else {
                        currentSection = node.title;
                    }
                    if (node.children && node.children.length > 0) {
                        traverse(node.children, currentChapter || node.title);
                    }
                }
            }
        };

        traverse(toc);
        return { chapterTitle: currentChapter, sectionTitle: currentSection };
    };

    // Telemetry Dwell-Time Tracking & Lifecycle Hook
    useEffect(() => {
        telemetry.switchFeature('books');
        return () => {
            telemetry.flush();
            telemetry.clearBookContext();
            telemetry.restorePreviousFeature();
            window.dispatchEvent(new CustomEvent('miron:book-reader-closed'));
        };
    }, []);

    // Resynchronize physical textbook position when returning from Visual Notebook
    useEffect(() => {
        if (viewMode === 'text' && layoutReady && currentDisplayPage) {
            requestAnimationFrame(() => {
                jumpToPage(currentDisplayPage);
            });
        }
    }, [viewMode]);

    // Course Progress Telemetry Sync with Dwell Debounce (15s verified dwell threshold)
    useEffect(() => {
        if (!book?.id || pages.length === 0) return;

        // Persist last-read anchor for Home tab quick resume
        try {
            localStorage.setItem('linkup_last_book', JSON.stringify({
                id: book.id,
                title: book.title || 'Course Textbook',
                course_code: book.course_code || '',
                cover_url: book.cover_url || null,
                page: currentDisplayPage || 1
            }));
        } catch (e) {}

        const timer = setTimeout(() => {
            const { chapterTitle, sectionTitle } = resolveTocSection(tocData, currentDisplayPage);
            telemetry.setBookContext({
                book_id: book.id,
                course_code: book.course_code || null,
                current_page: currentDisplayPage,
                chapter_title: chapterTitle,
                section_title: sectionTitle,
                total_pages: pages.length
            });
        }, 15000);

        return () => clearTimeout(timer);
    }, [currentDisplayPage, tocData, book?.id, book?.course_code, pages.length]);

    // Probe available Amharic notes for current course from dedicated amharic_notes table
    useEffect(() => {
        if (!book?.course_code) return;
        const cacheKey = `linkup_am_notes_avail_${book.course_code}`;
        try {
            const cached = sessionStorage.getItem(cacheKey);
            if (cached) {
                setVisualLangs(JSON.parse(cached));
                return;
            }
        } catch (e) {}

        supabase
            .rpc('get_amharic_note_chapters', { p_course_code: book.course_code })
            .then(({ data, error }) => {
                if (!error && Array.isArray(data)) {
                    const langs = data.length > 0 ? ['am'] : [];
                    setVisualLangs(langs);
                    try { sessionStorage.setItem(cacheKey, JSON.stringify(langs)); } catch (e) {}
                }
            })
            .catch(() => {});
    }, [book?.course_code]);

    // 1. Fetch Pages (IndexedDB 24h Cache-First) and Mount Dynamic Custom CSS
    useEffect(() => {
        let styleTag = null;
        let isMounted = true;

        const mountPayload = (data, questionsList) => {
            if (!isMounted) return;
            if (data.custom_css) {
                const normalizedCss = normalizeBookCss(data.custom_css);
                const styleId = `dynamic-book-style-${book.id}`;
                styleTag = document.getElementById(styleId);
                if (!styleTag) {
                    styleTag = document.createElement('style');
                    styleTag.id = styleId;
                    document.head.appendChild(styleTag);
                }
                styleTag.textContent = normalizedCss;
            }

            if (data.pages && data.pages.length > 0) {
                const sanitizedPages = data.pages.map(p => ({
                    ...p,
                    content_json: ensureBlockArray(p.content_json)
                }));
                setPages(sanitizedPages);
                if (data.toc) setTocData(data.toc);
                if (data.page_offset) setPageOffset(data.page_offset);
                if (data.prefix) setBookPrefix(resolveBookPrefix(book?.course_code, book?.title, data.prefix));
                if (data.ai_explore_enabled !== undefined) {
                    setAiExploreEnabled(Boolean(data.ai_explore_enabled));
                }
            } else {
                setPages([{ id: 'mock-1', page_key: 'page-1', content_json: [
                    { type: 'title-page', main: book.title || "Untitled Document", sub: "Rendered via JSON Engine" },
                    { type: 'spacer', height: '100px'},
                    { type: 'paragraph', body: "This document is missing structured JSON data."}
                ]}]);
            }

            if (Array.isArray(questionsList)) {
                const grouped = {};
                questionsList.forEach(q => {
                    if (!grouped[q.page_key]) grouped[q.page_key] = [];
                    grouped[q.page_key].push(q);
                });
                setMappedQuestions(grouped);
            }
        };

        const fetchPages = async () => {
            try {
                setLoading(true);

                // Check local IndexedDB cache first (0 Supabase egress on repeat opens)
                const cachedEntry = await getCachedBookFromIDB(book.id);
                if (cachedEntry && cachedEntry.bookData && (Date.now() - (cachedEntry.cachedAt || 0) < BOOK_CACHE_TTL_MS)) {
                    mountPayload(cachedEntry.bookData, cachedEntry.questions || []);
                    return;
                }

                const [data, qData] = await Promise.all([
                    invokeBookReader({ action: 'get_book_pages', book_id: book.id }),
                    invokeBookReader({ action: 'get_book_mapped_questions', book_id: book.id }).catch(() => ({ questions: [] }))
                ]);

                if (!isMounted) return;

                if (data?.error) {
                    setPages([{ id: 'unpublished-1', page_key: 'page-1', content_json: [
                        { type: 'title-page', main: book.title || t('ml_curriculum_book', 'Course Material'), sub: t('ac_unpublished_sub', 'Material Unpublished') },
                        { type: 'spacer', height: '60px'},
                        { type: 'paragraph', body: t('ac_unpublished_body', 'This textbook is currently unpublished and unavailable for reading.') }
                    ]}]);
                    return;
                }

                const questionsList = qData?.questions || [];
                mountPayload(data, questionsList);

                if (data?.pages?.length > 0) {
                    saveBookToIDB(book.id, {
                        bookData: data,
                        questions: questionsList,
                        cachedAt: Date.now()
                    });
                }
            } catch (error) {
                console.error("Error loading JSON pages:", error);
            } finally {
                if (isMounted) setLoading(false);
            }
        };
        if (book?.id) fetchPages();

        return () => {
            isMounted = false;
            const el = document.getElementById(`dynamic-book-style-${book?.id}`);
            if (el) el.remove();
        };
    }, [book?.id]);

    // 2. Initial Setup & Adapting to Screen Size
    useEffect(() => {
        if (!loading && pages.length > 0) {
            requestAnimationFrame(() => {
                if (!layerRef.current || !scrollContainerRef.current) return;
                
                const vw = window.innerWidth;
                const fitScale = (vw - 20) / baseCanvasWidth;
                minScale.current = Math.min(fitScale, 1.0);
                currentScale.current = minScale.current;
                setZoomDisplay(Math.round(minScale.current * 100));

                const unscaledH = layerRef.current.offsetHeight;
                cachedDocHeight.current = unscaledH;

                scrollContainerRef.current.style.width = `${baseCanvasWidth * currentScale.current}px`;
                scrollContainerRef.current.style.height = `${unscaledH * currentScale.current}px`;
                layerRef.current.style.transform = `scale(${currentScale.current})`;

                if (viewportRef.current) {
                    if (effectiveTargetPage !== undefined) {
                        lastDisplayPage.current = effectiveTargetPage;
                        setCurrentDisplayPage(effectiveTargetPage);
                        const pageNode = viewportRef.current.querySelector(`.page-wrapper[data-page-number="${effectiveTargetPage}"]`);
                        if (pageNode) {
                            viewportRef.current.scrollTop = pageNode.offsetTop * currentScale.current;
                        } else {
                            viewportRef.current.scrollTop = (effectiveTargetPage - 1) * 1183 * currentScale.current;
                        }
                    } else {
                        const savedPos = localStorage.getItem(`linkup_read_pos_${book.id}`);
                        if (savedPos) {
                            viewportRef.current.scrollTop = parseFloat(savedPos) * currentScale.current;
                        } else {
                            viewportRef.current.scrollTop = 0;
                        }
                    }
                    viewportRef.current.scrollLeft = 0;
                }
                
                // Slight delay ensures the browser paints the scale/scroll changes BEFORE making it visible
                setTimeout(() => setLayoutReady(true), 50);
            });
        }
    }, [loading, pages, effectiveTargetPage, book.id]);

    // 3. Smart ResizeObserver (Debounced to prevent layout thrashing)
    useEffect(() => {
        if (loading || !layerRef.current || !scrollContainerRef.current) return;
        const ro = new ResizeObserver((entries) => {
            for (let entry of entries) {
                const unscaledH = entry.target.offsetHeight;
                // Only update if height changed significantly (e.g. images loaded)
                if (unscaledH > 0 && Math.abs(unscaledH - cachedDocHeight.current) > 50) {
                    cachedDocHeight.current = unscaledH;
                    if (!pinchState.current.isPinching) {
                        scrollContainerRef.current.style.height = `${unscaledH * currentScale.current}px`;
                    }
                }
            }
        });
        ro.observe(layerRef.current);
        return () => ro.disconnect();
    }, [loading]);

    // 4. Position Recovery Debouncer (Native Scroll)
    let scrollTicking = false;
    const handleScroll = () => {
        if (pages.length === 0 || !viewportRef.current) return;
        
        if (!scrollTicking) {
            window.requestAnimationFrame(() => {
                const unscaledY = viewportRef.current.scrollTop / currentScale.current;
                
                clearTimeout(savePosTimer.current);
                savePosTimer.current = setTimeout(() => {
                    localStorage.setItem(`linkup_read_pos_${book.id}`, unscaledY);
                }, 500);

                scrollTicking = false;
            });
            scrollTicking = true;
        }
    };

    // 4b. Dynamic Page Tracking (Intersection Observer)
    useEffect(() => {
        if (loading || pages.length === 0 || !viewportRef.current) return;

        const observer = new IntersectionObserver((entries) => {
            entries.forEach(entry => {
                if (entry.isIntersecting) {
                    const pageNum = parseInt(entry.target.getAttribute('data-page-number'));
                    if (pageNum && lastDisplayPage.current !== pageNum) {
                        lastDisplayPage.current = pageNum;
                        setCurrentDisplayPage(pageNum); // State update for Virtualization
                        
                        if (pageCountRef.current && !isJumpMode) {
                            pageCountRef.current.innerText = pageNum;
                        }
                        
                        if (scrubberRef.current) {
                            scrubberRef.current.value = pageNum;
                            const percent = pages.length > 1 ? ((pageNum - 1) / (pages.length - 1)) * 100 : 0;
                            scrubberRef.current.style.setProperty('--scrubber-fill', `${percent}%`);
                        }
                    }
                }
            });
        }, {
            root: viewportRef.current,
            rootMargin: "-15% 0px -45% 0px", // Trigger when the top of the page enters focal view
            threshold: 0.1
        });

        const targets = viewportRef.current.querySelectorAll('.page-wrapper');
        targets.forEach(t => observer.observe(t));

        return () => observer.disconnect();
    }, [loading, pages, isJumpMode]);

    // Jump Math & Scrubber Handlers
    const jumpToPage = (pageNum) => {
        if (!viewportRef.current || pages.length === 0) return;
        const target = Math.max(1, Math.min(parseInt(pageNum) || 1, pages.length));
        
        // Find the exact physical DOM element of the target page
        const pageNode = viewportRef.current.querySelector(`.page-wrapper[data-page-number="${target}"]`);
        
        if (pageNode) {
            // Read the hardware-accurate unscaled Y coordinate, multiply by the viewport scale
            const targetY = pageNode.offsetTop * currentScale.current;
            viewportRef.current.scrollTo({ top: targetY, behavior: 'auto' });
        } else {
            // Failsafe in case the DOM query fails
            const approxPageHeight = 1183;
            const targetY = (target - 1) * approxPageHeight * currentScale.current;
            viewportRef.current.scrollTo({ top: targetY, behavior: 'auto' });
        }
        setIsJumpMode(false);
    };

    const handleGestureStart = (e) => {
        if (e.touches.length === 1) {
            swipeRef.current = { startX: e.touches[0].clientX, startY: e.touches[0].clientY };
        }
    };
    
    const handleGestureEnd = (e) => {
        if (e.changedTouches.length === 1 && !pinchState.current.isPinching) {
            const diffX = swipeRef.current.startX - e.changedTouches[0].clientX;
            const diffY = swipeRef.current.startY - e.changedTouches[0].clientY;
            
            // Detect horizontal swipe (Threshold: 80px width, mostly flat)
            if (Math.abs(diffX) > 80 && Math.abs(diffX) > Math.abs(diffY) * 2) {
                if (diffX > 0 && currentDisplayPage < pages.length) {
                    jumpToPage(currentDisplayPage + 1); // Swipe Left = Next Page
                } else if (diffX < 0 && currentDisplayPage > 1) {
                    jumpToPage(currentDisplayPage - 1); // Swipe Right = Prev Page
                }
            }
        }
    };

    const handleScrubberChange = (e) => {
        jumpToPage(e.target.value);
    };

    const handleScrubberInput = (e) => {
        // Immediate visual update while dragging (zero latency)
        const val = e.target.value;
        const percent = pages.length > 1 ? ((val - 1) / (pages.length - 1)) * 100 : 0;
        e.target.style.setProperty('--scrubber-fill', `${percent}%`);
        if (pageCountRef.current) pageCountRef.current.innerText = val;
    };

    // 6. Context Menu Logic (Zero-Latency Tracking & Boundary Mathematics)
    useTextSelectionMenu(viewportRef, pinchState, setContextMenu);

    // 7. Zero-Latency Hardware Accelerated Dragging
    const handleDragStart = useDraggable(menuRef);

    const handleMenuAction = (action) => {
        if (!contextMenu) return; // Prevent crashes if selection clears milliseconds before tap
        if (action === 'ask_miron') {
            const selectedText = contextMenu.text;
            const { chapterTitle, sectionTitle } = resolveTocSection(tocData, currentDisplayPage);
            const bookTitle = book?.title || 'Course Textbook';
            const courseCode = book?.course_code || '';
            const sectionInfo = [chapterTitle, sectionTitle].filter(Boolean).join(' > ');
            
            const currentPageObj = pages.find(p => p.page_number === currentDisplayPage);
            const fullPageText = ensureBlockArray(currentPageObj?.content_json)
                .map(extractTextFromBlock)
                .filter(Boolean)
                .join('\n\n');

            const mironPrompt = `[Textbook Inquiry: ${bookTitle}${courseCode ? ` (${courseCode})` : ''} | Page ${currentDisplayPage}${sectionInfo ? ` | Section: ${sectionInfo}` : ''}]

Highlighted Passage:
"${selectedText}"

${fullPageText ? `Surrounding Page Context:\n"""\n${fullPageText.slice(0, 1800)}\n"""\n\n` : ''}Could you explain this concept in detail? Please break down the formulas, definitions, and reasoning clearly in your conversational tone.`;

            const mironContextPayload = {
                selectedText,
                bookTitle,
                courseCode,
                pageNumber: currentDisplayPage,
                sectionInfo,
                surroundingText: fullPageText ? fullPageText.slice(0, 1800) : '',
                fullPrompt: mironPrompt
            };

            setMiniMironText(mironContextPayload);
            window.getSelection()?.removeAllRanges();
            setContextMenu(null);
        }
        if (action === 'copy') {
            navigator.clipboard.writeText(contextMenu.text);
            window.getSelection()?.removeAllRanges();
            setContextMenu(null);
        }
        if (action === 'share') {
            const selectedText = contextMenu.text;
            const quotePayload = {
                action: 'share_book_quote',
                quote: {
                    book_id: book?.id,
                    book_title: book?.title || 'Textbook',
                    course_code: book?.course_code || '',
                    cover_url: book?.cover_url || null,
                    page_number: currentDisplayPage || 1,
                    text: selectedText
                }
            };
            console.log("[SharePipeline:1] Captured quote from book:", quotePayload.quote);
            window.getSelection()?.removeAllRanges();
            setContextMenu(null);
            setTimeout(() => {
                window.dispatchEvent(new CustomEvent('navigate-tab', {
                    detail: {
                        tab: 'connect',
                        payload: quotePayload
                    }
                }));
            }, 50);
        }
    };

    const handleAIExplore = (pageIdx, targetIdx) => {
        const combinedText = compileAIContext(pages, pageIdx, targetIdx);
        setMiniMironText(combinedText);
    };

    // Target Scrolling & Highlighting
    useEffect(() => {
        if (!loading && pages.length > 0 && effectiveTargetPage !== undefined) {
            const timer = setTimeout(() => {
                const targetId = `page-${effectiveTargetPage}-block-${effectiveTargetBlock}`;
                const blockEl = document.getElementById(targetId);
                const snippetMark = blockEl?.querySelector('[data-bpr-snippet="1"]');
                const scrollTarget = snippetMark || blockEl;
                if (scrollTarget && viewportRef.current) {
                    scrollTarget.scrollIntoView({ behavior: 'smooth', block: 'center' });
                }
                if (blockEl) {
                    blockEl.classList.add('highlight-block-anim');
                    setTimeout(() => blockEl.classList.remove('highlight-block-anim'), 4000);
                }
            }, 650);
            return () => clearTimeout(timer);
        }
    }, [loading, pages, effectiveTargetPage, effectiveTargetBlock, effectiveTargetPhrase]);

    const activeEnginePrefix = bookPrefix || resolveBookPrefix(book?.course_code, book?.title);
    const engineClass = activeEnginePrefix
        ? (activeEnginePrefix === 'emte' ? 'engine-emte engine-emerging' : `engine-${activeEnginePrefix}`)
        : '';
    const watermarkClass = activeEnginePrefix === 'history' ? 'history-watermark' : '';

    return (
        <div className={`reader-root theme-${currentTheme}`} style={zIndexOverride ? { zIndex: zIndexOverride } : {}}>
            {viewMode !== 'text' && (
                <VisualNotebookViewer 
                    courseCode={book?.course_code}
                    friendlyName={book?.friendly_name}
                    bookTitle={book?.title}
                    language="am"
                    currentPage={currentDisplayPage}
                    onCloseVariant={() => setViewMode('text')}
                    onSyncTextbookPage={(pageNum) => {
                        lastDisplayPage.current = pageNum;
                        setCurrentDisplayPage(pageNum);
                    }}
                    zoomScale={visualScale}
                    onSheetsLoaded={(loadedSheets) => setVisualSheets(loadedSheets)}
                    onActiveSheetChange={(idx) => setActiveVisualSheetIndex(idx)}
                    targetSheetIndex={targetVisualSheetIndex}
                    currentTheme={currentTheme}
                />
            )}

            <div 
                id="viewport" 
                ref={viewportRef} 
                onScroll={handleScroll}
                onTouchStart={handleGestureStart}
                onTouchEnd={handleGestureEnd}
                onContextMenu={(e) => {
                    const sel = window.getSelection();
                    const text = sel ? sel.toString().trim() : '';
                    const isInsideCanvas = !!e.target.closest('.page-canvas');
                    if (text.length > 0 && isInsideCanvas) {
                        e.preventDefault();
                        const menuWidth = 280;
                        const menuHeight = 140;
                        let x = Math.max(10, Math.min(e.clientX, window.innerWidth - menuWidth - 10));
                        let y = Math.max(10, Math.min(e.clientY - menuHeight - 10, window.innerHeight - menuHeight - 10));
                        if (y < 60) y = e.clientY + 15;
                        setContextMenu({ x, y, text });
                    }
                }}
                style={{ display: viewMode === 'text' ? 'block' : 'none' }}
            >
                <div id="scroll-container" ref={scrollContainerRef} style={{ opacity: layoutReady ? 1 : 0, transition: 'opacity 0.3s ease' }}>
                    <div id="book-layer" ref={layerRef} className={`${engineClass} ${watermarkClass}`.trim()}>
                        {pages.map((page, pageIdx) => {
                            // Virtualization: Only render +/- 2 pages from current focus
                            const isVisible = Math.abs(page.page_number - currentDisplayPage) <= 2;
                            if (!isVisible) {
                                return <div key={page.id} className={`page-wrapper ${engineClass}`} data-page-number={page.page_number} style={{ width: '794px', height: '1183px' }}></div>;
                            }
                            const pageWatermarkClass = (activeEnginePrefix === 'history' && page.watermark !== false) ? watermarkClass : '';
                            return (
                            <div key={page.id} className={`page-wrapper ${engineClass}`} data-page-number={page.page_number}>
                                <div className={`page-canvas ${engineClass} ${pageWatermarkClass}`.trim()}>
                                    {page.manual_flag && <div className="manual-flag">{page.manual_flag}</div>}
                                    <BookPageRenderer
                                        blocks={ensureBlockArray(page.content_json)}
                                        pageNumber={page.page_number}
                                        highlightBlockIndex={Number(page.page_number) === Number(effectiveTargetPage) ? effectiveTargetBlock : null}
                                        highlightPhrase={Number(page.page_number) === Number(effectiveTargetPage) ? effectiveTargetPhrase : null}
                                        pageOffset={pageOffset}
                                        isCover={Boolean(page.is_cover || page.isCover)}
                                        hideHeader={Boolean(page.hideHeader)}
                                        hideFooter={Boolean(page.hideFooter)}
                                        authors={page.authors || ''}
                                        pageLabel={page.pageLabel || ''}
                                        bookTitle={book?.title || ''}
                                        courseCode={book?.course_code || ''}
                                        prefix={activeEnginePrefix}
                                        aiExploreEnabled={aiExploreEnabled}
                                        onAIExplore={(idx) => handleAIExplore(pageIdx, idx)}
                                        blockIdPrefix={`page-${page.page_number}-block-`}
                                        renderBlock={renderBookBlock}
                                        renderAfterBlock={(idx) => {
                                            const expKey = `${page.page_key}_${idx}`;
                                            if (!activeExplanations[expKey]) return null;
                                            return (
                                                <div className="inline-book-explanation">
                                                    <div className="inline-exp-header">
                                                        <span><i className="fas fa-sparkles"></i> {t('reader_miron_synthesis', 'Miron Synthesis')}</span>
                                                        <button onClick={() => setActiveExplanations(p => ({...p, [expKey]: false}))}>
                                                            <i className="fas fa-times"></i>
                                                        </button>
                                                    </div>
                                                    <div className="inline-exp-body" dangerouslySetInnerHTML={{ __html: DOMPurify.sanitize(marked.parse(activeExplanations[expKey] === true ? t('common_loading', 'Processing...') : (activeExplanations[expKey] || ''))) }}>
                                                    </div>
                                                </div>
                                            );
                                        }}
                                    />
                                </div>
                                {mappedQuestions[page.page_key] && (
                                    <PageQuestionsBlock 
                                        questions={mappedQuestions[page.page_key]} 
                                        pageNumber={page.page_number}
                                        pageKey={page.page_key}
                                        onExplain={(contentIndex, explanationText) => {
                                            const key = `${page.page_key}_${contentIndex}`;
                                            setActiveExplanations(prev => ({ ...prev, [key]: explanationText || "No explanation provided for this question." }));
                                            setTimeout(() => {
                                                const el = document.getElementById(`page-${page.page_number}-block-${contentIndex}`);
                                                if (el) {
                                                    el.scrollIntoView({ behavior: 'smooth', block: 'center' });
                                                    el.classList.add('highlight-block-anim');
                                                    setTimeout(() => el.classList.remove('highlight-block-anim'), 4000);
                                                }
                                            }, 100);
                                        }}
                                        onReport={(qId) => setReportQuestionId(qId)}
                                    />
                                )}
                            </div>
                        )})}
                    </div>
                </div>
                {(!layoutReady) && (
                    <div className="loading-spinner">
                        <BookLoader />
                    </div>
                )}
            </div>

            {/* --- TOC DRAWER --- */}
            <TableOfContents 
                isTocOpen={isTocOpen} 
                setIsTocOpen={setIsTocOpen} 
                tocData={tocData} 
                isSheetMode={viewMode !== 'text'}
                visualSheets={visualSheets}
                activeSheetIndex={activeVisualSheetIndex}
                onJumpToSheet={handleJumpToVisualSheet}
                onNavigate={(tocPage) => {
                    const targetIndex = Math.max(1, tocPage + pageOffset);
                    jumpToPage(targetIndex);
                }} 
            />

            {reportQuestionId && (
                <ReportModal 
                    questionId={reportQuestionId} 
                    source="book" 
                    onClose={() => setReportQuestionId(null)} 
                />
            )}

            {/* --- MINI MIRON OVERLAY --- */}
            {miniMironText && (
                <MiniMironOverlay 
                    context={miniMironText} 
                    onClose={() => setMiniMironText(null)} 
                />
            )}

            {contextMenu && (
                <div 
                    className="reader-ctx-menu" 
                    ref={menuRef}
                    style={{ left: contextMenu.x, top: contextMenu.y }}
                    onMouseDown={(e) => e.preventDefault()}
                    onTouchStart={(e) => e.stopPropagation()}
                >
                    <div 
                        className="ctx-drag-handle"
                        onMouseDown={handleDragStart}
                        onTouchStart={handleDragStart}
                    >
                        <div className="ctx-drag-bar"></div>
                    </div>
                    <div 
                        className="ctx-primary" 
                        onMouseDown={(e) => { e.preventDefault(); handleMenuAction('ask_miron'); }}
                        onTouchStart={(e) => { e.preventDefault(); e.stopPropagation(); handleMenuAction('ask_miron'); }}
                    >
                        <i className="fa-solid fa-wand-magic-sparkles"></i> <span>{t('ask_miron', 'Ask Miron')}</span>
                    </div>
                    <div className="ctx-grid" style={{marginTop: '8px'}}>
                        <div 
                            className="ctx-btn" 
                            onMouseDown={(e) => { e.preventDefault(); handleMenuAction('copy'); }}
                            onTouchStart={(e) => { e.preventDefault(); e.stopPropagation(); handleMenuAction('copy'); }}
                        >
                            <i className="fa-regular fa-copy"></i><span>{t('copy', 'Copy')}</span>
                        </div>
                        <div className="ctx-btn"><i className="fa-solid fa-highlighter"></i><span>{t('highlight', 'Highlight')}</span></div>
                        <div 
                            className="ctx-btn"
                            onMouseDown={(e) => e.preventDefault()}
                            onTouchStart={(e) => e.stopPropagation()}
                            onClick={(e) => { e.preventDefault(); e.stopPropagation(); handleMenuAction('share'); }}
                        >
                            <i className="fa-solid fa-share-nodes"></i><span>{t('share', 'Share')}</span>
                        </div>
                    </div>
                </div>
            )}

            <BookReaderUI 
                book={book}
                isUiVisible={isUiVisible}
                setIsUiVisible={setIsUiVisible}
                toggleTheme={handleToggleTheme}
                onClose={onClose}
                isTocOpen={isTocOpen}
                setIsTocOpen={setIsTocOpen}
                pages={pages}
                scrubberRef={scrubberRef}
                handleScrubberChange={handleScrubberChange}
                handleScrubberInput={handleScrubberInput}
                isJumpMode={isJumpMode}
                setIsJumpMode={setIsJumpMode}
                jumpInput={jumpInput}
                setJumpInput={setJumpInput}
                jumpToPage={jumpToPage}
                lastDisplayPage={lastDisplayPage}
                pageCountRef={pageCountRef}
                viewMode={viewMode}
                setViewMode={(mode) => {
                    setViewMode(mode);
                    if (mode !== 'text') {
                        setZoomDisplay(Math.round(visualScale * 100));
                    } else {
                        setZoomDisplay(Math.round(currentScale.current * 100));
                    }
                }}
                currentTheme={currentTheme}
                zoomDisplay={zoomDisplay}
                onZoomIn={handleZoomIn}
                onZoomOut={handleZoomOut}
                onZoomFit={handleZoomFit}
                onZoomReset={handleZoomReset}
                visualLangs={visualLangs}
                visualSheets={visualSheets}
                activeVisualSheetIndex={activeVisualSheetIndex}
                onJumpToVisualSheet={handleJumpToVisualSheet}
                onOpenAudio={() => {
                    window.dispatchEvent(new CustomEvent('miron:open-live-session', {
                        detail: {
                            fromBook: true,
                            book: {
                                id: book?.id,
                                title: book?.title,
                                course_code: book?.course_code,
                                cover_url: book?.cover_url || null,
                                toc: tocData?.length ? tocData : (book?.toc || []),
                                page_offset: pageOffset || book?.page_offset || 0,
                                prefix: activeEnginePrefix || book?.prefix || '',
                                icon: book?.icon || null,
                                friendly_name: book?.friendly_name || null
                            }
                        }
                    }));
                }}
            />
        </div>
    );
};

export default BookReader;