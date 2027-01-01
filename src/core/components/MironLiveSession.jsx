import React, { useState, useEffect, useRef } from 'react';
import { MotionConfig, LayoutGroup, motion } from 'motion/react';
import { usePlatform, supabase, getComponent, openCourseSettings, getFriendlyCourseName } from '@linkup-platform/sdk-core';
import { invokeBookReader } from '@linkup/heaven-academy/api.js';
import FloatingMironOrb from './FloatingMironOrb.jsx';
import MironConnectionRing from './MironConnectionRing.jsx';
import MironCatalogView from './miron/MironCatalogView.jsx';
import MironStudioStage from './miron/MironStudioStage.jsx';
import MironSimulatorModal from './miron/MironSimulatorModal.jsx';
import { useMironLecture, proxyUrl, ensureBlockArray, stripMironMarks } from './miron/useMironLecture.js';
import { useMironLiveQA } from './miron/useMironLiveQA.js';
import MironLiveQAOverlay from './miron/MironLiveQAOverlay.jsx';
import './MironLiveSession.css';

const CheatSheetViewer = React.lazy(() => import('../../../packages/heaven-academy/components/CheatSheetViewer.jsx'));
const FlashcardArena = React.lazy(() => import('../../../packages/heaven-academy/components/FlashcardArena.jsx'));
const AM_NOTE_RPCS = {
    outline: 'get_amharic_note_chapter_outline',
    page: 'get_amharic_note_page'
};

let mironMotionBrokenSession = false;

class MironMotionSafeRoot extends React.Component {
    constructor(props) {
        super(props);
        this.state = { motionFailed: mironMotionBrokenSession };
    }
    static getDerivedStateFromError() {
        mironMotionBrokenSession = true;
        return { motionFailed: true };
    }
    componentDidCatch(err) {
        mironMotionBrokenSession = true;
        console.error('❌ [MironNotePipeline] motion/react runtime error — engaging WAAPI fallback:', err?.message || err, err);
    }
    render() {
        return this.props.children(!this.state.motionFailed);
    }
}
const MironTickerTitle = ({ text, active = false }) => {
    const wrapRef = useRef(null);
    const measureRef = useRef(null);
    const [shouldScroll, setShouldScroll] = useState(false);

    useEffect(() => {
        if (!active) {
            setShouldScroll(false);
            return;
        }
        const check = () => {
            const w = wrapRef.current?.clientWidth || 0;
            const tw = measureRef.current?.scrollWidth || 0;
            setShouldScroll(w > 0 && tw > w + 6);
        };
        check();
        let ro;
        if (typeof ResizeObserver !== 'undefined' && wrapRef.current) {
            ro = new ResizeObserver(check);
            ro.observe(wrapRef.current);
        }
        window.addEventListener('resize', check);
        return () => {
            window.removeEventListener('resize', check);
            if (ro) ro.disconnect();
        };
    }, [text, active]);

    if (!active) {
        return <span className="ml-studio-section-name">{text}</span>;
    }

    const durationSec = Math.max(9, Math.min(24, Math.round((String(text || '').length) * 0.24)));

    return (
        <div className="ml-title-ticker-viewport" ref={wrapRef}>
            <span className="ml-title-ticker-measure" ref={measureRef}>{text}</span>
            <div
                className={`ml-title-ticker-track ${shouldScroll ? 'is-scrolling' : ''}`}
                style={shouldScroll ? { animationDuration: `${durationSec}s` } : undefined}
            >
                <span className="ml-title-ticker-item">{text}</span>
                {shouldScroll && (
                    <span className="ml-title-ticker-item" aria-hidden="true">{text}</span>
                )}
            </div>
        </div>
    );
};
const MironLiveSession = ({
    onClose,
    mironAvatarUrl,
    initialBook = null,
    fromBook = false,
    fromQuest = false,
    isSheetOpen = true,
    restoreNonce = 0,
    deepLinkItem = null,
    onConsumeDeepLink = null,
    onMinimizeToBook = null
}) => {
    const { t } = usePlatform();
    const renderBookBlock = getComponent('book-block-renderer');

    const BOOKS_CACHE_KEY = 'miron_books_catalog_v1';
    const READY_LESSONS_CACHE_KEY = 'miron_ready_lessons_v1';
    const READY_MICRO_CACHE_KEY = 'miron_ready_micro_lessons_v1';
    const CATALOG_TTL_MS = 60 * 60 * 1000;
    const normCourseKey = (c) => String(c || '').trim().toUpperCase().replace(/\s+/g, '_');

    // Navigation & Data State: 'course_select' | 'toc_select' | 'studio'
    const [stage, setStage] = useState(initialBook ? 'toc_select' : 'course_select');
    const [books, setBooks] = useState(() => {
        try {
            const cached = JSON.parse(localStorage.getItem(BOOKS_CACHE_KEY) || 'null');
            if (Array.isArray(cached?.data) && cached.data.length > 0) return cached.data;
            const legacy = JSON.parse(localStorage.getItem('linkup_books_catalog') || 'null');
            if (Array.isArray(legacy) && legacy.length > 0) {
                return legacy.filter(b => !b.isExamTrigger && !b.isFlashcardTrigger);
            }
        } catch (e) {}
        return [];
    });
    const [selectedBook, setSelectedBook] = useState(initialBook);

    useEffect(() => {
        if (!initialBook) return;
        const isSameBook = Boolean(selectedBook?.id && selectedBook.id === initialBook.id);
        const matched = books.find(b => b.id === initialBook.id);
        setSelectedBook(matched ? { ...matched, ...initialBook, custom_css: initialBook.custom_css || matched.custom_css, cover_url: initialBook.cover_url || matched.cover_url, toc: (initialBook.toc?.length ? initialBook.toc : matched.toc) } : initialBook);
        if (!isSameBook) {
            if (lectureEngine.audioRef.current) lectureEngine.audioRef.current.pause();
            lectureEngine.setIsPlaying(false);
            setStage('toc_select');
        }
    }, [initialBook?.id]);

    useEffect(() => {
        if (restoreNonce > 0 && isSheetOpen) {
            setViewState('full');
        }
    }, [restoreNonce, isSheetOpen]);

    useEffect(() => {
        if (!selectedBook?.id || books.length === 0) return;
        const matched = books.find(b => b.id === selectedBook.id);
        if (matched && (!selectedBook.custom_css || !selectedBook.cover_url || !selectedBook.toc?.length)) {
            setSelectedBook(prev => prev && prev.id === matched.id ? {
                ...matched,
                ...prev,
                custom_css: prev.custom_css || matched.custom_css,
                cover_url: prev.cover_url || matched.cover_url,
                toc: prev.toc?.length ? prev.toc : matched.toc
            } : prev);
        }
    }, [books, selectedBook?.id]);
    const [selectedSection, setSelectedSection] = useState(null);

    // Script-Driven Chapter Catalog & Playlist State (SWR hydrated for 0ms Continue)
    const [readyLessonRows, setReadyLessonRows] = useState(() => {
        try {
            const cached = JSON.parse(localStorage.getItem(READY_LESSONS_CACHE_KEY) || 'null');
            return Array.isArray(cached?.data) ? cached.data : [];
        } catch (e) { return []; }
    });
    const [readyMicroRows, setReadyMicroRows] = useState(() => {
        try {
            const cached = JSON.parse(localStorage.getItem(READY_MICRO_CACHE_KEY) || 'null');
            return Array.isArray(cached?.data) ? cached.data : [];
        } catch (e) { return []; }
    });
    const [chapterLessons, setChapterLessons] = useState([]);
    const [activeLessonIndex, setActiveLessonIndex] = useState(0);
    const [activeChapterTitle, setActiveChapterTitle] = useState('');
    const [selectedChapterKey, setSelectedChapterKey] = useState('');
    const [catalogVisualAssets, setCatalogVisualAssets] = useState({});
    const [isOutlineOpen, setIsOutlineOpen] = useState(false);

    // Session In-Memory Caches (Eliminate duplicate Supabase queries)
    const lessonCacheRef = useRef({});
    const assetsCacheRef = useRef({});
    const pageBlocksCacheRef = useRef({});
    const activeChapterLoadRef = useRef(0);

    // Progress & Resume Memory (localStorage)
    const PROGRESS_STORAGE_KEY = 'miron_lecture_progress_v1';
    const [resumeProgress, setResumeProgress] = useState(() => {
        try {
            const raw = localStorage.getItem(PROGRESS_STORAGE_KEY);
            return raw ? JSON.parse(raw) : null;
        } catch (e) { return null; }
    });
    const [completedLessonIds, setCompletedLessonIds] = useState(() => {
        try {
            const raw = localStorage.getItem(PROGRESS_STORAGE_KEY);
            const parsed = raw ? JSON.parse(raw) : null;
            return new Set(Array.isArray(parsed?.completedLessonIds) ? parsed.completedLessonIds : []);
        } catch (e) { return new Set(); }
    });
    const [lessonProgressMap, setLessonProgressMap] = useState(() => {
        try {
            const raw = localStorage.getItem(PROGRESS_STORAGE_KEY);
            const parsed = raw ? JSON.parse(raw) : null;
            return (parsed?.lessonProgressMap && typeof parsed.lessonProgressMap === 'object') ? parsed.lessonProgressMap : {};
        } catch (e) { return {}; }
    });

    // Audio Lesson, Visual Asset & Pre-Fetched Textbook Blocks Cache
    const [audioLesson, setAudioLesson] = useState(null);
    const [visualAssets, setVisualAssets] = useState({});
    const [cachedPageBlocks, setCachedPageBlocks] = useState({});
    const [sectionPages, setSectionPages] = useState([]);
    const [isLoadingLesson, setIsLoadingLesson] = useState(false);

    // Studio Player State
    const [viewState, setViewState] = useState('full');
    const [isDebugOpen, setIsDebugOpen] = useState(false);
    const [isSidebarOpen, setIsSidebarOpen] = useState(true);
    const [desktopSidebarTab, setDesktopSidebarTab] = useState('outline');
    const [isDesktopViewport, setIsDesktopViewport] = useState(() =>
        typeof window !== 'undefined' ? window.innerWidth >= 1024 : true
    );

    useEffect(() => {
        if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
        const mq = window.matchMedia('(min-width: 1024px)');
        const onChange = (e) => setIsDesktopViewport(e.matches);
        setIsDesktopViewport(mq.matches);
        if (typeof mq.addEventListener === 'function') {
            mq.addEventListener('change', onChange);
            return () => mq.removeEventListener('change', onChange);
        }
        mq.addListener(onChange);
        return () => mq.removeListener(onChange);
    }, []);

    // DOM & Element Refs
    const excerptCardRef = useRef(null);
    const cinemaContainerRef = useRef(null);
    const notesDeckRef = useRef(null);
    const overlayRef = useRef(null);
    const qaPausedTimeRef = useRef(0);
    const [qaDiagramAsset, setQaDiagramAsset] = useState(null);
    const [qaBookAsset, setQaBookAsset] = useState(null);
    const [activeInlineResource, setActiveInlineResource] = useState(null);
    const [isMicroLandscape, setIsMicroLandscape] = useState(false);
    const [isCssRotated, setIsCssRotated] = useState(false);
    const [autoplayCountdown, setAutoplayCountdown] = useState(null);
    const upNextItemRef = useRef(null);
    const liveQA = useMironLiveQA();

    const handleUpNextResolved = (item) => {
        upNextItemRef.current = item || null;
    };

    const handleCancelAutoplay = () => {
        setAutoplayCountdown(null);
    };

    const exitMicroLandscape = () => {
        setIsMicroLandscape(false);
        setIsCssRotated(false);
        try {
            if (typeof screen !== 'undefined' && screen.orientation && typeof screen.orientation.unlock === 'function') {
                screen.orientation.unlock();
            }
        } catch (e) {}
        try {
            if (typeof document !== 'undefined' && document.fullscreenElement && typeof document.exitFullscreen === 'function') {
                document.exitFullscreen().catch(() => {});
            }
        } catch (e) {}
    };

    const handleToggleMicroLandscape = () => {
        if (isMicroLandscape) {
            exitMicroLandscape();
            return;
        }
        setIsMicroLandscape(true);
        const alreadyWide = typeof window !== 'undefined' && window.innerWidth > window.innerHeight;
        setIsCssRotated(!alreadyWide);

        try {
            const el = overlayRef.current;
            if (el && typeof el.requestFullscreen === 'function' && !document.fullscreenElement) {
                el.requestFullscreen().catch(() => {});
            }
        } catch (e) {}

        if (!alreadyWide) {
            try {
                if (typeof screen !== 'undefined' && screen.orientation && typeof screen.orientation.lock === 'function') {
                    screen.orientation.lock('landscape')
                        .then(() => setIsCssRotated(false))
                        .catch(() => setIsCssRotated(true));
                }
            } catch (e) {
                setIsCssRotated(true);
            }
        }
    };

    useEffect(() => {
        if (!isMicroLandscape) return;
        const syncRotation = () => {
            if (typeof window === 'undefined') return;
            setIsCssRotated(!(window.innerWidth > window.innerHeight));
        };
        const onFsChange = () => {
            if (!document.fullscreenElement && typeof screen !== 'undefined' && window.innerWidth > window.innerHeight) {
                setIsCssRotated(false);
            }
        };
        window.addEventListener('resize', syncRotation);
        document.addEventListener('fullscreenchange', onFsChange);
        return () => {
            window.removeEventListener('resize', syncRotation);
            document.removeEventListener('fullscreenchange', onFsChange);
        };
    }, [isMicroLandscape]);

    useEffect(() => {
        if (stage !== 'studio' && isMicroLandscape) {
            exitMicroLandscape();
        }
    }, [stage, isMicroLandscape]);

    const recordStudyActivity = (event, { sourceTable, sourceId, subKey = '', progressSeconds = 0, durationSeconds = 0 } = {}) => {
        if (!sourceTable || !sourceId || String(sourceId).startsWith('sim-')) return;
        supabase
            .rpc('record_content_activity', {
                p_event: event,
                p_source_table: sourceTable,
                p_source_id: String(sourceId),
                p_sub_key: String(subKey || ''),
                p_progress_seconds: Math.round(Number(progressSeconds || 0)),
                p_duration_seconds: Math.round(Number(durationSeconds || 0))
            })
            .then(() => {})
            .catch(() => {});
    };

    useEffect(() => {
        console.info('🎬 [MironNotePipeline] Library probe:', {
            motionLoaded: Boolean(motion?.div),
            hasMotionConfig: Boolean(MotionConfig),
            hasLayoutGroup: Boolean(LayoutGroup)
        });
    }, []);

    const compareSectionTags = (tagA, tagB) => {
        const aParts = String(tagA || '999').split('.').map(n => parseInt(n, 10) || 0);
        const bParts = String(tagB || '999').split('.').map(n => parseInt(n, 10) || 0);
        const len = Math.max(aParts.length, bParts.length);
        for (let i = 0; i < len; i++) {
            const diff = (aParts[i] ?? -1) - (bParts[i] ?? -1);
            if (diff !== 0) return diff;
        }
        return 0;
    };

    const extractTagFromRow = (row) => {
        const manifestFirst = Array.isArray(row?.sections_manifest) && row.sections_manifest[0]?.section_tag;
        if (manifestFirst) return String(manifestFirst).trim();
        const m = String(row?.section_title || '').match(/^([0-9]+(?:\.[0-9]+)*)/);
        return m ? m[1] : '';
    };

    // Flatten chapterLessons (and multi-section manifests) into a unified script-defined sections list
    const chapterSections = React.useMemo(() => {
        const list = [];
        chapterLessons.forEach((lesson, lIdx) => {
            if (lesson.is_micro_lesson) {
                list.push({
                    key: `${lesson.id}::ep`,
                    lessonId: lesson.id,
                    lessonIndex: lIdx,
                    sectionTag: `Ep ${lesson.script_number || lIdx + 1}`,
                    title: lesson.section_title || `Episode ${lesson.script_number || lIdx + 1}`,
                    startTimeInLesson: 0,
                    endTimeInLesson: Number(lesson.duration_seconds || 0),
                    duration: Number(lesson.duration_seconds || 0),
                    pageNumber: 1
                });
                return;
            }
            let manifest = lesson.sections_manifest;
            if (typeof manifest === 'string') {
                try { manifest = JSON.parse(manifest); } catch (e) { manifest = []; }
            }
            if (Array.isArray(manifest) && manifest.length > 0) {
                manifest.forEach((sec, sIdx) => {
                    list.push({
                        key: `${lesson.id}::${sIdx}`,
                        lessonId: lesson.id,
                        lessonIndex: lIdx,
                        sectionTag: sec.section_tag || extractTagFromRow(lesson),
                        title: sec.title || lesson.section_title,
                        startTimeInLesson: Number(sec.start_time || 0),
                        endTimeInLesson: Number(sec.end_time || lesson.duration_seconds || 0),
                        duration: Number(sec.duration || lesson.duration_seconds || 0),
                        pageNumber: lesson.page_number || 1
                    });
                });
            } else {
                list.push({
                    key: `${lesson.id}::0`,
                    lessonId: lesson.id,
                    lessonIndex: lIdx,
                    sectionTag: extractTagFromRow(lesson),
                    title: lesson.section_title || 'Core Lecture',
                    startTimeInLesson: 0,
                    endTimeInLesson: Number(lesson.duration_seconds || 0),
                    duration: Number(lesson.duration_seconds || 0),
                    pageNumber: lesson.page_number || 1
                });
            }
        });
        return list;
    }, [chapterLessons]);

    const activateLessonAtIndex = (lessonsArr, targetIdx, seekOffset = 0, explicitTitle = null) => {
        const target = lessonsArr[targetIdx];
        if (!target) return;

        if (Array.isArray(target.cue_timeline)) {
            target.cue_timeline.sort((a, b) => (a.time || 0) - (b.time || 0));
        }

        const secTitle = explicitTitle || target.section_title || 'Lecture Track';
        setActiveLessonIndex(targetIdx);
        setSelectedSection({ title: secTitle, page: target.page_number || 1 });
        lectureEngine.pendingSeekTimeRef.current = seekOffset;
        setAudioLesson(target);
        lectureEngine.setDuration(target.duration_seconds || 0);
        lectureEngine.setCurrentTime(seekOffset);
        if (cachedPageBlocks[target.page_number]) {
            setSectionPages(cachedPageBlocks[target.page_number]);
        }

        if (target.audio_url && lectureEngine.audioRef.current && lectureEngine.audioRef.current.src === proxyUrl(target.audio_url)) {
            try {
                lectureEngine.audioRef.current.currentTime = seekOffset;
                lectureEngine.audioRef.current.play()
                    .then(() => lectureEngine.setIsPlaying(true))
                    .catch(() => lectureEngine.setIsPlaying(false));
            } catch (e) {}
        }
    };

    const handleAdvanceToNextLesson = () => {
        if (audioLesson?.id) {
            const finishedId = audioLesson.id;
            const totalDur = Math.floor(lectureEngine.duration || audioLesson.duration_seconds || 0);
            recordStudyActivity('complete', {
                sourceTable: audioLesson.is_micro_lesson ? 'micro_lessons' : 'book_audio_lessons',
                sourceId: finishedId,
                subKey: '',
                progressSeconds: totalDur,
                durationSeconds: totalDur
            });
            setCompletedLessonIds(prev => {
                const next = new Set(prev);
                next.add(finishedId);
                setLessonProgressMap(pm => {
                    const nextMap = { ...pm, [finishedId]: { currentTime: totalDur, duration: totalDur, pct: 100 } };
                    try {
                        const existing = JSON.parse(localStorage.getItem(PROGRESS_STORAGE_KEY) || '{}');
                        localStorage.setItem(PROGRESS_STORAGE_KEY, JSON.stringify({
                            ...existing,
                            completedLessonIds: Array.from(next),
                            lessonProgressMap: nextMap
                        }));
                    } catch (e) {}
                    return nextMap;
                });
                return next;
            });
        }

        if (audioLesson?.is_micro_lesson) {
            const smartNext = upNextItemRef.current;
            if (smartNext && smartNext.item_type === 'micro_episode') {
                setAutoplayCountdown({
                    secondsLeft: 5,
                    title: smartNext.title || 'Next Episode',
                    relatedItem: smartNext,
                    fallbackIndex: null
                });
                return;
            }
            if (activeLessonIndex + 1 < chapterLessons.length) {
                const nextIdx = activeLessonIndex + 1;
                const nextLesson = chapterLessons[nextIdx];
                setAutoplayCountdown({
                    secondsLeft: 5,
                    title: nextLesson?.section_title || 'Next Episode',
                    relatedItem: null,
                    fallbackIndex: nextIdx
                });
                return;
            }
        }

        if (activeLessonIndex + 1 < chapterLessons.length) {
            const nextIdx = activeLessonIndex + 1;
            const nextLesson = chapterLessons[nextIdx];
            console.log(`⏩ [MironLecture] Auto-advancing to next Deep Dive section: "${nextLesson.section_title}"`);
            activateLessonAtIndex(chapterLessons, nextIdx, 0);
        }
    };

    // Initialize Headless Lecture Engine
    const lectureEngine = useMironLecture({
        audioLesson,
        visualAssets,
        cachedPageBlocks,
        sectionPages,
        selectedSection,
        cinemaContainerRef,
        notesDeckRef,
        stage,
        isQAOpen: liveQA.isOpen,
        onLessonEnded: handleAdvanceToNextLesson
    });

    const extractSurroundingContext = (pausedSec) => {
        const words = Array.isArray(audioLesson?.word_timestamps) ? audioLesson.word_timestamps : [];
        if (words.length > 0) {
            const beforeWords = words.filter(w => (w.start ?? 0) <= pausedSec);
            const contextBefore = beforeWords.slice(-130).map(w => w.word).join(' ').trim();

            const resumeCursor = Math.max(0, pausedSec - 1.5);
            const upcomingWords = words.filter(w => (w.end ?? w.start ?? 0) >= resumeCursor);
            const upcomingContext = upcomingWords.slice(0, 18).map(w => w.word).join(' ').trim();

            return { contextBefore, upcomingContext };
        }

        const rawClean = String(audioLesson?.script_raw || '')
            .replace(/\[\[(?:cue|call):[^\]]*\]\]/g, ' ')
            .replace(/\s+/g, ' ')
            .trim();
        if (!rawClean) return { contextBefore: '', upcomingContext: '' };

        const allWords = rawClean.split(/\s+/).filter(Boolean);
        const totalDur = lectureEngine.duration || audioLesson?.duration_seconds || 1;
        const pct = Math.max(0, Math.min(1, pausedSec / totalDur));
        const splitIdx = Math.floor(allWords.length * pct);
        return {
            contextBefore: allWords.slice(Math.max(0, splitIdx - 130), splitIdx).join(' '),
            upcomingContext: allWords.slice(Math.max(0, splitIdx - 2), splitIdx + 18).join(' ')
        };
    };

    const handleOpenLiveQA = () => {
        const pausedAt = lectureEngine.currentTime || 0;
        qaPausedTimeRef.current = pausedAt;
        lectureEngine.pauseLecture();
        const { contextBefore } = extractSurroundingContext(pausedAt);

        const activeDiag = lectureEngine.activeDiagramAsset?.asset_type === 'diagram_svg'
            ? lectureEngine.activeDiagramAsset
            : null;
        const deviceType = (typeof window !== 'undefined' && window.innerWidth <= 768) ? 'mobile' : 'desktop';
        const nodeCount = activeDiag
            ? (Array.isArray(activeDiag.metadata?.camera_nodes) && activeDiag.metadata.camera_nodes.length > 0
                ? activeDiag.metadata.camera_nodes.length
                : Array.from(new Set(Array.from(String(activeDiag.content_payload || '').matchAll(/data-node=["']([^"']+)["']/g)).map(m => m[1]))).length)
            : 0;

        const activeBlock = lectureEngine.activeBlockData;
        const rawBookBlocks = activeBlock
            ? (cachedPageBlocks[activeBlock.page] || activeBlock.blocks || [])
            : [];
        const cleanBookBlocks = stripMironMarks(rawBookBlocks);
        const bookAssetForQa = (activeBlock && cleanBookBlocks.length > 0 && (selectedBook?.id || selectedBook?.course_code))
            ? {
                bookId: selectedBook?.id || '',
                bookTitle: selectedBook?.title || 'Curriculum Book',
                courseCode: selectedBook?.course_code || '',
                prefix: getComponent('book-prefix-resolver')?.(selectedBook?.course_code, selectedBook?.title, selectedBook?.prefix) || selectedBook?.prefix || '',
                pageOffset: selectedBook?.page_offset || 0,
                pageNumber: activeBlock.page,
                initialBlockIndex: activeBlock.blockIndex ?? null,
                blocks: cleanBookBlocks
            }
            : null;

        console.group('🎙️ [AskMiron] Button Tapped -> Launch Signal');
        console.log('pausedAt:', pausedAt);
        console.log('activeDiagramAsset:', lectureEngine.activeDiagramAsset ? {
            id: lectureEngine.activeDiagramAsset.id,
            asset_type: lectureEngine.activeDiagramAsset.asset_type,
            title: lectureEngine.activeDiagramAsset.title,
            payloadLen: lectureEngine.activeDiagramAsset.content_payload?.length || 0
        } : null);
        console.log('activeBookAsset:', bookAssetForQa ? {
            bookId: bookAssetForQa.bookId,
            pageNumber: bookAssetForQa.pageNumber,
            initialBlockIndex: bookAssetForQa.initialBlockIndex,
            blockCount: bookAssetForQa.blocks.length
        } : null);
        console.log('Signal -> openSession:', {
            diagramId: activeDiag?.id || '',
            deviceType,
            diagramNodeCount: nodeCount,
            bookId: bookAssetForQa?.bookId || '',
            pageNumber: bookAssetForQa?.pageNumber || null,
            blockIndex: bookAssetForQa?.initialBlockIndex ?? null,
            contextBeforeChars: contextBefore.length,
            contextBeforePreview: contextBefore.slice(-160)
        });
        console.groupEnd();

        if (activeDiag) {
            setQaDiagramAsset(activeDiag);
            setQaBookAsset(null);
            liveQA.openSession({
                contextBefore,
                diagramId: activeDiag.id,
                deviceType,
                diagramNodeCount: nodeCount
            });
        } else if (bookAssetForQa) {
            setQaDiagramAsset(null);
            setQaBookAsset(bookAssetForQa);
            liveQA.openBookReview({
                contextBefore,
                bookId: bookAssetForQa.bookId,
                courseCode: bookAssetForQa.courseCode,
                pageNumber: bookAssetForQa.pageNumber,
                blockIndex: bookAssetForQa.initialBlockIndex,
                bookBlockCount: bookAssetForQa.blocks.length
            });
        } else {
            setQaDiagramAsset(null);
            setQaBookAsset(null);
            liveQA.openSession({ contextBefore });
        }
    };

    const handleFinishLiveQA = () => {
        const pausedAt = qaPausedTimeRef.current || 0;
        const { upcomingContext } = extractSurroundingContext(pausedAt);
        liveQA.finishAndResume({
            upcomingContext,
            onResume: () => {
                const rewindTime = Math.max(0, pausedAt - 1.5);
                lectureEngine.seekToTime(rewindTime, { preserveCompletedQuizzes: true });
                lectureEngine.playLecture();
            }
        });
    };
    const handleSkipLiveQABridge = () => {
        liveQA.skipBridgeAndResume();
    };

    const handleQuizComplete = (quizTime, result) => {
        const missed = Array.isArray(result?.missedQuestions) ? result.missedQuestions : [];
        if (missed.length === 0) {
            lectureEngine.resumeFromQuiz(quizTime);
            return;
        }

        lectureEngine.markQuizCompleted(quizTime);
        const pausedAt = lectureEngine.currentTime || quizTime || 0;
        qaPausedTimeRef.current = pausedAt;
        lectureEngine.pauseLecture();

        const { contextBefore } = extractSurroundingContext(pausedAt);
        setQaDiagramAsset(null);
        setQaBookAsset(null);
        liveQA.openQuizReview({
            missedQuestions: missed,
            contextBefore
        });
    };

    // Determine currently active section item across unified chapterSections
    const activeSectionIndex = React.useMemo(() => {
        if (chapterSections.length === 0 || !audioLesson) return 0;
        const curT = lectureEngine.currentTime || 0;
        const foundIdx = chapterSections.findIndex(s =>
            s.lessonId === audioLesson.id &&
            curT >= Math.max(0, s.startTimeInLesson - 0.5) &&
            (curT <= s.endTimeInLesson || s.endTimeInLesson === 0)
        );
        if (foundIdx !== -1) return foundIdx;
        const fallbackIdx = chapterSections.findIndex(s => s.lessonId === audioLesson.id);
        return fallbackIdx !== -1 ? fallbackIdx : 0;
    }, [chapterSections, audioLesson, lectureEngine.currentTime]);

    // Persist active playback progress silently without re-rendering studio every 5s
    const lastSavedBucketRef = useRef(-1);
    useEffect(() => {
        if (stage !== 'studio' || !selectedBook || !audioLesson || String(audioLesson.id).startsWith('sim-')) return;
        const bucket = Math.floor((lectureEngine.currentTime || 0) / 5);
        if (bucket === lastSavedBucketRef.current && resumeProgress?.lessonId === audioLesson.id) return;
        lastSavedBucketRef.current = bucket;

        const curSec = chapterSections[activeSectionIndex];
        const curSecVal = Math.floor(lectureEngine.currentTime || 0);
        const durSecVal = Math.floor(lectureEngine.duration || audioLesson.duration_seconds || 0);
        const pctVal = durSecVal > 0 ? Math.min(100, Math.round((curSecVal / durSecVal) * 100)) : 0;

        setLessonProgressMap(prevMap => {
            const nextMap = {
                ...prevMap,
                [audioLesson.id]: { currentTime: curSecVal, duration: durSecVal, pct: pctVal }
            };
            const snapshot = {
                bookId: selectedBook.id,
                bookTitle: selectedBook.title,
                courseCode: selectedBook.course_code,
                chapterTitle: activeChapterTitle || audioLesson.chapter_title || `Chapter ${audioLesson.chapter_number || ''}`,
                lessonId: audioLesson.id,
                lessonKind: audioLesson.is_micro_lesson ? 'micro' : 'book',
                sectionTitle: curSec?.title || audioLesson.section_title,
                sectionTag: curSec?.sectionTag || '',
                currentTime: curSecVal,
                duration: durSecVal,
                updatedAt: Date.now(),
                completedLessonIds: Array.from(completedLessonIds),
                lessonProgressMap: nextMap
            };
            try {
                localStorage.setItem(PROGRESS_STORAGE_KEY, JSON.stringify(snapshot));
            } catch (e) {}
            if (bucket > 0 && (bucket % 3 === 0 || pctVal >= 92)) {
                recordStudyActivity('progress', {
                    sourceTable: audioLesson.is_micro_lesson ? 'micro_lessons' : 'book_audio_lessons',
                    sourceId: audioLesson.id,
                    subKey: '',
                    progressSeconds: curSecVal,
                    durationSeconds: durSecVal
                });
            }
            return nextMap;
        });
    }, [stage, selectedBook?.id, audioLesson?.id, Math.floor((lectureEngine.currentTime || 0) / 5)]);

    // 1. SWR Hydrate Published Curriculum Books, Audio Lectures & Micro-Lesson Video Episodes
    useEffect(() => {
        const now = Date.now();
        let shouldFetchBooks = true;
        let shouldFetchLessons = true;

        try {
            const cachedBooks = JSON.parse(localStorage.getItem(BOOKS_CACHE_KEY) || 'null');
            const hasTocInCache = Array.isArray(cachedBooks?.data) && cachedBooks.data.some(b => Array.isArray(b?.toc) && typeof b?.custom_css === 'string');
            if (hasTocInCache && cachedBooks.data.length > 0 && (now - (cachedBooks.ts || 0)) < CATALOG_TTL_MS) {
                shouldFetchBooks = false;
            }
            const cachedLessons = JSON.parse(localStorage.getItem(READY_LESSONS_CACHE_KEY) || 'null');
            if (Array.isArray(cachedLessons?.data) && cachedLessons.data.length > 0 && (now - (cachedLessons.ts || 0)) < CATALOG_TTL_MS) {
                shouldFetchLessons = false;
            }
        } catch (e) {}

        if (shouldFetchBooks) {
            supabase
                .from('books')
                .select('id, title, course_code, cover_url, page_offset, icon, friendly_name, prefix, toc, custom_css')
                .eq('is_published', true)
                .order('title', { ascending: true })
                .then(({ data }) => {
                    if (Array.isArray(data)) {
                        setBooks(data);
                        try {
                            localStorage.setItem(BOOKS_CACHE_KEY, JSON.stringify({ ts: Date.now(), data }));
                        } catch (e) {}
                    }
                });
        }

        if (shouldFetchLessons) {
            supabase
                .from('book_audio_lessons')
                .select('id, book_id, course_code, chapter_title, section_title, page_number, duration_seconds, sections_manifest, created_at')
                .eq('status', 'ready')
                .order('page_number', { ascending: true })
                .order('created_at', { ascending: true })
                .then(({ data }) => {
                    if (Array.isArray(data)) {
                        setReadyLessonRows(data);
                        try {
                            localStorage.setItem(READY_LESSONS_CACHE_KEY, JSON.stringify({ ts: Date.now(), data }));
                        } catch (e) {}
                    }
                });
        }

        // Always revalidate ready micro_lessons silently in background so newly published episodes appear immediately
        supabase
            .from('micro_lessons')
            .select('id, course_code, chapter_number, script_number, chapter_title, section_title, duration_seconds, bounds_manifest, created_at')
            .eq('status', 'ready')
            .order('chapter_number', { ascending: true })
            .order('script_number', { ascending: true })
            .then(({ data, error }) => {
                if (error) {
                    console.warn('[MironLiveSession] micro_lessons fetch error:', error.message);
                    return;
                }
                if (Array.isArray(data)) {
                    const slimRows = data.map(r => {
                        let bManifest = r.bounds_manifest;
                        if (typeof bManifest === 'string') {
                            try { bManifest = JSON.parse(bManifest); } catch (e) { bManifest = null; }
                        }
                        const bImgs = Array.isArray(bManifest?.images) ? bManifest.images : [];
                        const firstThumb = bImgs.find(im => im?.image_url)?.image_url || null;
                        return {
                            id: r.id,
                            course_code: r.course_code,
                            chapter_number: r.chapter_number,
                            script_number: r.script_number,
                            chapter_title: r.chapter_title,
                            section_title: r.section_title,
                            duration_seconds: r.duration_seconds,
                            thumbnail_url: firstThumb,
                            image_count: bImgs.length,
                            created_at: r.created_at
                        };
                    });
                    setReadyMicroRows(slimRows);
                    try {
                        localStorage.setItem(READY_MICRO_CACHE_KEY, JSON.stringify({ ts: Date.now(), data: slimRows }));
                    } catch (e) {}
                }
            });
    }, []);

    // Merge published books with any course codes that only have micro_lessons ready
    const displayBooks = React.useMemo(() => {
        const list = Array.isArray(books) ? [...books] : [];
        const knownCodes = new Set(list.map(b => normCourseKey(b.course_code)).filter(Boolean));

        readyMicroRows.forEach(m => {
            const nk = normCourseKey(m.course_code);
            if (!nk || knownCodes.has(nk)) return;
            knownCodes.add(nk);
            list.push({
                id: `micro_course::${nk}`,
                title: String(m.course_code || nk).replace(/_/g, ' '),
                course_code: String(m.course_code || nk).replace(/_/g, ' '),
                cover_url: null,
                toc: [],
                isSyntheticMicroCourse: true
            });
        });
        return list;
    }, [books, readyMicroRows]);
    // Fetch course_visual_assets when browsing a course so exact section_tag SVG diagrams can render cleanly
    useEffect(() => {
        if (!selectedBook?.course_code || (stage !== 'toc_select' && stage !== 'chapter_hub')) return;
        const courseCode = String(selectedBook.course_code).trim();
        const cacheKey = courseCode || selectedBook.id;
        if (assetsCacheRef.current[cacheKey]) {
            setCatalogVisualAssets(assetsCacheRef.current[cacheKey]);
            return;
        }
        supabase
            .from('course_visual_assets')
            .select('id, asset_type, section_tag, title, image_url, content_payload, metadata')
            .or(`course_code.eq."${courseCode}",course_code.eq."${courseCode.replace(/\s+/g, '_')}"`)
            .then(({ data }) => {
                if (!Array.isArray(data)) return;
                const map = {};
                data.forEach(a => { map[a.id] = a; });
                assetsCacheRef.current[cacheKey] = map;
                setCatalogVisualAssets(map);
            })
            .catch(() => {});
    }, [selectedBook?.id, selectedBook?.course_code, stage]);

    // 2. Dynamic Custom Book CSS Injection (Exact BookReader Normalization)
    useEffect(() => {
        const styleId = 'ml-lecture-book-css';
        let styleTag = document.getElementById(styleId);

        if (selectedBook?.custom_css) {
            if (!styleTag) {
                styleTag = document.createElement('style');
                styleTag.id = styleId;
                document.head.appendChild(styleTag);
            }
            const normalizeCss = getComponent('book-css-normalizer');
            const normalizedBookCss = normalizeCss
                ? normalizeCss(selectedBook.custom_css)
                : selectedBook.custom_css
                    .replace(/(border(?:-[a-z]+)?\s*:\s*[^;}]*?)(#000000|#000|black)\b/gi, '$1var(--book-border, #000)')
                    .replace(/\b(background(?:-color)?\s*:\s*)(#ffffff|#fff|white)\s*;/gi, '$1var(--page-bg);')
                    .replace(/\b(color\s*:\s*)(#000000|#000|#111111|#111|#222222|#222|black)\s*;/gi, '$1var(--text-color);');
            styleTag.textContent = normalizedBookCss
                .replace(/\.reader-root(?:\.theme-(?:light|dark))?\s+#book-layer/gi, '.bpc-layer')
                .replace(/#book-layer/gi, '.bpc-layer')
                .replace(/\.reader-root(?:\.theme-(?:light|dark))?/gi, '.bpc-layer');
        } else if (styleTag) {
            styleTag.remove();
        }

        return () => {
            const el = document.getElementById(styleId);
            if (el) el.remove();
        };
    }, [selectedBook?.id, selectedBook?.custom_css]);

    // Build Script-Driven Chapters List for a Book (Deterministic Chapter-Number Matching)
    const getChaptersForBook = (book) => {
        if (!book) return [];
        const bookCourseKey = normCourseKey(book.course_code);
        const bookRows = book.isSyntheticMicroCourse ? [] : readyLessonRows.filter(r => r.book_id === book.id);
        const microRows = bookCourseKey ? readyMicroRows.filter(m => normCourseKey(m.course_code) === bookCourseKey) : [];

        const WORD_NUMS = {
            one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10,
            eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17, eighteen: 18, nineteen: 19, twenty: 20
        };
        const ROMAN_NUMS = { i: 1, ii: 2, iii: 3, iv: 4, v: 5, vi: 6, vii: 7, viii: 8, ix: 9, x: 10, xi: 11, xii: 12 };
        const extractChNum = (str) => {
            const s = String(str || '').trim();
            if (!s) return null;
            const digitMatch = s.match(/(?:chapter|unit|ch|part|module)\s*[-:.#]?\s*0*(\d+)\b/i) || s.match(/^(\d+)\s*[-:.]\s+/);
            if (digitMatch) return parseInt(digitMatch[1], 10);
            const wordMatch = s.match(/(?:chapter|unit|ch|part|module)\s*[-:.]?\s*(one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen|eighteen|nineteen|twenty)\b/i);
            if (wordMatch) return WORD_NUMS[wordMatch[1].toLowerCase()] || null;
            const romanMatch = s.match(/(?:chapter|unit|ch|part|module)\s*[-:.]?\s*(xii|xi|x|ix|viii|vii|vi|iv|v|iii|ii|i)\b/i);
            if (romanMatch) return ROMAN_NUMS[romanMatch[1].toLowerCase()] || null;
            return null;
        };
        const normTitle = (t) => String(t || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
        const isNonChapterMatter = (t) => /^(preface|foreword|acknowledg?ments?|table of contents|contents|glossary|references?|bibliography|appendix|index)\b/i.test(String(t || '').trim());

        // Deterministic numbered TOC slots + recursive subsection title lookup from book.toc
        const realTocNodes = [];
        const tocTitleMap = {};
        const collectTocTitles = (nodes) => {
            if (!Array.isArray(nodes)) return;
            nodes.forEach(n => {
                const rawT = String(n?.title || '').trim();
                const tagM = rawT.match(/^(\d+(?:\.\d+)+)\b[\s:.-]*(.*)$/);
                if (tagM) {
                    const cleanSub = (tagM[2] || rawT).trim();
                    if (cleanSub && !tocTitleMap[tagM[1]]) {
                        tocTitleMap[tagM[1]] = cleanSub;
                    }
                }
                if (Array.isArray(n?.children) && n.children.length > 0) {
                    collectTocTitles(n.children);
                }
            });
        };
        let tocCursor = 0;
        (Array.isArray(book.toc) ? book.toc : []).forEach(node => {
            const title = String(node?.title || '').trim();
            if (!title || isNonChapterMatter(title)) return;
            const explicit = extractChNum(title);
            tocCursor = explicit || (tocCursor + 1);
            realTocNodes.push({ num: tocCursor, title, norm: normTitle(title), page: node?.page || (tocCursor * 1000) });
            if (Array.isArray(node?.children)) collectTocTitles(node.children);
        });

        const chapterMap = new Map();
        bookRows.forEach(row => {
            const chKey = (row.chapter_title || 'Core Chapter').trim();
            if (!chapterMap.has(chKey)) {
                const nCh = normTitle(chKey);
                const tocMatch = realTocNodes.find(tn => tn.norm === nCh || (nCh.length > 6 && (tn.norm.includes(nCh) || nCh.includes(tn.norm))));
                chapterMap.set(chKey, {
                    chapterTitle: chKey,
                    chapterNumber: extractChNum(chKey) || tocMatch?.num || null,
                    isReady: true,
                    rows: [],
                    sections: [],
                    microEpisodes: [],
                    totalDuration: 0,
                    totalMicroDuration: 0,
                    minPage: row.page_number || 9999
                });
            }
            const group = chapterMap.get(chKey);
            group.rows.push(row);
            group.totalDuration += Number(row.duration_seconds || 0);
            if (row.page_number && row.page_number < group.minPage) group.minPage = row.page_number;

            let manifest = row.sections_manifest;
            if (typeof manifest === 'string') {
                try { manifest = JSON.parse(manifest); } catch (e) { manifest = []; }
            }
            if (Array.isArray(manifest) && manifest.length > 0) {
                manifest.forEach(s => group.sections.push({
                    lessonId: row.id,
                    sectionTag: s.section_tag || extractTagFromRow(row),
                    title: s.title || row.section_title,
                    startTime: Number(s.start_time || 0),
                    duration: Number(s.duration || row.duration_seconds || 0),
                    thumbnail_svg: s.thumbnail_svg || ''
                }));
            } else {
                group.sections.push({
                    lessonId: row.id,
                    sectionTag: extractTagFromRow(row),
                    title: row.section_title,
                    startTime: 0,
                    duration: Number(row.duration_seconds || 0),
                    thumbnail_svg: ''
                });
            }
        });

        // Sort textbook chapters strictly by page order first and assign deterministic fallback numbers (1, 2, 3...)
        const orderedBookGroups = Array.from(chapterMap.values()).sort((a, b) => a.minPage - b.minPage);
        orderedBookGroups.forEach((grp, idx) => {
            if (!grp.chapterNumber) {
                grp.chapterNumber = idx + 1;
            }
        });

        // Merge micro_lessons episodes deterministically by chapter_number (deduplicated)
        microRows.forEach(m => {
            const chNum = Number(m.chapter_number);
            if (!chNum || isNaN(chNum)) return;
            let targetGroup = orderedBookGroups.find(grp => grp.chapterNumber === chNum) || null;
            if (!targetGroup) {
                const mapKey = `micro_ch_${chNum}`;
                if (!chapterMap.has(mapKey)) {
                    const tocMatch = realTocNodes.find(tn => tn.num === chNum);
                    const resolvedTitle = (m.chapter_title || tocMatch?.title || `Chapter ${chNum}`).trim();
                    const created = {
                        chapterTitle: resolvedTitle,
                        chapterNumber: chNum,
                        isReady: true,
                        rows: [],
                        sections: [],
                        microEpisodes: [],
                        totalDuration: 0,
                        totalMicroDuration: 0,
                        minPage: tocMatch?.page || (chNum * 1000)
                    };
                    chapterMap.set(mapKey, created);
                    orderedBookGroups.push(created);
                }
                targetGroup = chapterMap.get(mapKey);
            }
            targetGroup.isReady = true;
            if (!targetGroup.microEpisodes.some(ep => ep.id === m.id)) {
                targetGroup.microEpisodes.push(m);
                targetGroup.totalMicroDuration += Number(m.duration_seconds || 0);
            }
        });

        const readyChapters = orderedBookGroups.map((ch, idx) => {
            ch.sections.sort((a, b) => compareSectionTags(a.sectionTag, b.sectionTag));
            ch.microEpisodes.sort((a, b) => (a.script_number || 0) - (b.script_number || 0));
            ch.chapterKey = `ch-${ch.chapterNumber || idx + 1}::${ch.chapterTitle}`;
            ch.tocTitleMap = tocTitleMap;
            return ch;
        }).sort((a, b) => {
            if (a.chapterNumber && b.chapterNumber && a.chapterNumber !== b.chapterNumber) {
                return a.chapterNumber - b.chapterNumber;
            }
            return a.minPage - b.minPage;
        });

        // Append upcoming TOC chapters that don't have ready audio or video yet (dimmed "In Production")
        const readyTitlesLower = new Set(readyChapters.map(c => c.chapterTitle.toLowerCase()));
        const readyNums = new Set(readyChapters.map(c => c.chapterNumber).filter(Boolean));
        realTocNodes.forEach((tn, idx) => {
            const alreadyCovered = (tn.num && readyNums.has(tn.num)) || Array.from(readyTitlesLower).some(rt =>
                rt === tn.title.toLowerCase() || tn.title.toLowerCase().includes(rt) || rt.includes(tn.title.toLowerCase())
            );
            if (!alreadyCovered) {
                readyChapters.push({
                    chapterKey: `upcoming-${tn.num || idx}::${tn.title}`,
                    chapterTitle: tn.title,
                    chapterNumber: tn.num,
                    isReady: false,
                    rows: [],
                    sections: [],
                    microEpisodes: [],
                    totalDuration: 0,
                    totalMicroDuration: 0,
                    minPage: tn.page
                });
            }
        });

        return readyChapters;
    };

    const chaptersForSelectedBook = React.useMemo(
        () => getChaptersForBook(selectedBook),
        [selectedBook, readyLessonRows, readyMicroRows]
    );
    const selectedChapterGroup = React.useMemo(
        () => chaptersForSelectedBook.find(c => c.chapterKey === selectedChapterKey) || null,
        [chaptersForSelectedBook, selectedChapterKey]
    );

    // Navigation & Chapter Loader Handlers
    const handleSelectCourse = (book) => {
        setSelectedBook(book);
        setSelectedChapterKey('');
        setStage('toc_select');
    };

    const handleOpenChapterHub = (chapterGroup) => {
        if (!chapterGroup?.isReady) return;
        setSelectedChapterKey(chapterGroup.chapterKey);
        setStage('chapter_hub');
    };

    const handleSelectMicroChapter = async (chapterGroup, resumeTarget = null, explicitBook = null, preferredEpisodeId = null) => {
        const targetBook = explicitBook || selectedBook;
        const stubs = Array.isArray(chapterGroup?.microEpisodes) ? [...chapterGroup.microEpisodes] : [];
        if (!targetBook || stubs.length === 0) return;

        const loadId = ++activeChapterLoadRef.current;
        const MICRO_COLS = 'id, course_code, chapter_number, script_number, chapter_title, section_title, duration_seconds, audio_url, cue_timeline, word_timestamps, sections_manifest, bounds_manifest, html_assets, external_image_requests, asset_summary, script_raw';
        stubs.sort((a, b) => (a.script_number || 0) - (b.script_number || 0));

        const targetId = preferredEpisodeId || resumeTarget?.lessonId || stubs[0]?.id;
        const targetIdx = Math.max(0, stubs.findIndex(s => s.id === targetId));
        const activeStub = stubs[targetIdx] || stubs[0];

        setSelectedBook(targetBook);
        if (chapterGroup?.chapterKey) setSelectedChapterKey(chapterGroup.chapterKey);
        setIsOutlineOpen(false);
        setDesktopSidebarTab('related');
        setActiveChapterTitle(chapterGroup.chapterTitle || resumeTarget?.chapterTitle || `Chapter ${activeStub.chapter_number || 1}`);
        setStage('studio');

        const cachedHit = activeStub?.id ? lessonCacheRef.current[`micro::${activeStub.id}`] : null;
        setIsLoadingLesson(!cachedHit);

        try {
            const fullRow = cachedHit || await supabase
                .from('micro_lessons')
                .select(MICRO_COLS)
                .eq('id', activeStub.id)
                .maybeSingle()
                .then(({ data }) => {
                    if (!data) return null;
                    const parseIfJsonStr = (v) => {
                        if (typeof v !== 'string') return v;
                        try { return JSON.parse(v); } catch (e) { return v; }
                    };
                    const normalized = {
                        ...data,
                        bounds_manifest: parseIfJsonStr(data.bounds_manifest),
                        html_assets: parseIfJsonStr(data.html_assets),
                        external_image_requests: parseIfJsonStr(data.external_image_requests),
                        cue_timeline: parseIfJsonStr(data.cue_timeline),
                        word_timestamps: parseIfJsonStr(data.word_timestamps),
                        is_micro_lesson: true
                    };
                    if (Array.isArray(normalized.cue_timeline)) {
                        normalized.cue_timeline.sort((a, b) => (a.time || 0) - (b.time || 0));
                    }
                    lessonCacheRef.current[`micro::${normalized.id}`] = normalized;
                    return normalized;
                });

            if (activeChapterLoadRef.current !== loadId) return;
            if (!fullRow) {
                setChapterLessons([]);
                setAudioLesson(null);
                lectureEngine.setIsPlaying(false);
                return;
            }

            const immediatePlaylist = stubs.map(s => lessonCacheRef.current[`micro::${s.id}`] || { ...s, is_micro_lesson: true });
            const startIdx = Math.max(0, immediatePlaylist.findIndex(l => l.id === fullRow.id));
            const startTime = resumeTarget?.lessonId === fullRow.id
                ? Math.max(0, Math.min((fullRow.duration_seconds || 0) - 2, resumeTarget.currentTime || 0))
                : 0;

            setVisualAssets({});
            setCachedPageBlocks({});
            setSectionPages([]);
            setChapterLessons(immediatePlaylist);
            setActiveLessonIndex(startIdx);
            setSelectedSection({ title: fullRow.section_title, page: 1 });
            lectureEngine.pendingSeekTimeRef.current = startTime;
            setAudioLesson(fullRow);
            lectureEngine.setDuration(fullRow.duration_seconds || 0);
            lectureEngine.setCurrentTime(startTime);
            setIsLoadingLesson(false);
            recordStudyActivity('open', {
                sourceTable: 'micro_lessons',
                sourceId: fullRow.id,
                subKey: '',
                progressSeconds: startTime,
                durationSeconds: fullRow.duration_seconds || 0
            });

            if (fullRow.audio_url && lectureEngine.audioRef.current && lectureEngine.audioRef.current.src === proxyUrl(fullRow.audio_url)) {
                try {
                    lectureEngine.audioRef.current.currentTime = startTime;
                    lectureEngine.audioRef.current.play()
                        .then(() => lectureEngine.setIsPlaying(true))
                        .catch(() => lectureEngine.setIsPlaying(false));
                } catch (e) {}
            }

            // Background prefetch sibling episodes in this chapter
            const missingIds = stubs.map(s => s.id).filter(id => id && !lessonCacheRef.current[`micro::${id}`]);
            if (missingIds.length > 0) {
                setTimeout(async () => {
                    if (activeChapterLoadRef.current !== loadId) return;
                    try {
                        const { data: sibs } = await supabase
                            .from('micro_lessons')
                            .select(MICRO_COLS)
                            .in('id', missingIds);
                        if (activeChapterLoadRef.current !== loadId || !Array.isArray(sibs)) return;
                        sibs.forEach(r => {
                            const parseIfJsonStr = (v) => {
                                if (typeof v !== 'string') return v;
                                try { return JSON.parse(v); } catch (e) { return v; }
                            };
                            const norm = {
                                ...r,
                                bounds_manifest: parseIfJsonStr(r.bounds_manifest),
                                html_assets: parseIfJsonStr(r.html_assets),
                                external_image_requests: parseIfJsonStr(r.external_image_requests),
                                cue_timeline: parseIfJsonStr(r.cue_timeline),
                                word_timestamps: parseIfJsonStr(r.word_timestamps),
                                is_micro_lesson: true
                            };
                            if (Array.isArray(norm.cue_timeline)) {
                                norm.cue_timeline.sort((a, b) => (a.time || 0) - (b.time || 0));
                            }
                            lessonCacheRef.current[`micro::${norm.id}`] = norm;
                        });
                        const fullPlaylist = stubs.map(s => lessonCacheRef.current[`micro::${s.id}`] || { ...s, is_micro_lesson: true });
                        setChapterLessons(fullPlaylist);
                    } catch (e) {}
                }, 600);
            }
        } catch (err) {
            console.error('Failed to load micro lesson studio:', err);
        } finally {
            if (activeChapterLoadRef.current === loadId) {
                setIsLoadingLesson(false);
            }
        }
    };

    const handleSelectChapter = async (chapterGroup, resumeTarget = null, explicitBook = null, preferredKind = null, preferredEpisodeId = null) => {
        const targetBook = explicitBook || selectedBook;
        if (!targetBook || !chapterGroup?.isReady) return;

        const hasMicro = Array.isArray(chapterGroup.microEpisodes) && chapterGroup.microEpisodes.length > 0;
        const hasBook = Array.isArray(chapterGroup.rows) && chapterGroup.rows.length > 0;
        if (preferredKind === 'micro' || (hasMicro && preferredKind !== 'book' && (!hasBook || preferredEpisodeId || resumeTarget?.lessonKind === 'micro' || !resumeTarget))) {
            return handleSelectMicroChapter(chapterGroup, resumeTarget, targetBook, preferredEpisodeId);
        }

        const loadId = ++activeChapterLoadRef.current;
        const LESSON_COLS = 'id, book_id, course_code, chapter_title, section_title, page_number, duration_seconds, audio_url, cue_timeline, word_timestamps, sections_manifest, script_raw';
        const ASSET_COLS = 'id, asset_type, title, image_url, content_payload, metadata';
        const isTextbookCue = (t) => ['page_block', 'show_page', 'page', 'highlight', 'block', 'anchor_block'].includes(t);

        const sortedStubs = (Array.isArray(chapterGroup.rows) ? [...chapterGroup.rows] : []).sort((a, b) => {
            const tagDiff = compareSectionTags(extractTagFromRow(a), extractTagFromRow(b));
            if (tagDiff !== 0) return tagDiff;
            return (a.page_number || 0) - (b.page_number || 0);
        });

        let targetLessonId = resumeTarget?.lessonId || sortedStubs[0]?.id || null;
        const targetStub = sortedStubs.find(r => r.id === targetLessonId) || sortedStubs[0] || null;
        if (!targetLessonId && targetStub?.id) targetLessonId = targetStub.id;

        const courseCode = (targetBook.course_code || '').trim();
        const courseCacheKey = courseCode || targetBook.id;
        const offset = targetBook.page_offset || 0;
        const initialPageNum = targetStub?.page_number ? Math.max(1, targetStub.page_number + offset) : null;

        setSelectedBook(targetBook);
        if (chapterGroup?.chapterKey) setSelectedChapterKey(chapterGroup.chapterKey);
        setIsOutlineOpen(false);
        setActiveChapterTitle(chapterGroup.chapterTitle || resumeTarget?.chapterTitle || '');
        setStage('studio');

        const cachedLessonHit = targetLessonId ? lessonCacheRef.current[targetLessonId] : null;
        const cachedAssetsHit = assetsCacheRef.current[courseCacheKey];
        setIsLoadingLesson(!(cachedLessonHit && cachedAssetsHit));

        try {
            // 1. Fire Active Lesson + Course Visual Assets + Initial Page IN PARALLEL (Zero Waterfall)
            const lessonPromise = cachedLessonHit
                ? Promise.resolve(cachedLessonHit)
                : (targetLessonId
                    ? supabase
                        .from('book_audio_lessons')
                        .select(LESSON_COLS)
                        .eq('id', targetLessonId)
                        .maybeSingle()
                        .then(({ data }) => {
                            if (data) lessonCacheRef.current[data.id] = data;
                            return data || null;
                        })
                    : supabase
                        .from('book_audio_lessons')
                        .select(LESSON_COLS)
                        .eq('book_id', targetBook.id)
                        .eq('chapter_title', chapterGroup.chapterTitle)
                        .eq('status', 'ready')
                        .order('page_number', { ascending: true })
                        .limit(1)
                        .then(({ data }) => {
                            const row = Array.isArray(data) ? data[0] : null;
                            if (row) lessonCacheRef.current[row.id] = row;
                            return row || null;
                        }));

            const assetsPromise = cachedAssetsHit
                ? Promise.resolve(cachedAssetsHit)
                : (courseCode
                    ? supabase
                        .from('course_visual_assets')
                        .select(ASSET_COLS)
                        .or(`course_code.eq."${courseCode}",course_code.eq."${courseCode.replace(/\s+/g, '_')}"`)
                        .then(({ data }) => {
                            const map = {};
                            if (Array.isArray(data)) {
                                data.forEach(a => { map[a.id] = a; });
                            }
                            assetsCacheRef.current[courseCacheKey] = map;
                            return map;
                        })
                    : Promise.resolve({}));

            const initialPagePromise = (initialPageNum && !pageBlocksCacheRef.current[initialPageNum])
                ? supabase.rpc('get_book_page_blocks', {
                    p_book_id: targetBook.id,
                    p_course_code: targetBook.course_code,
                    p_page_numbers: [initialPageNum]
                }).then(({ data }) => {
                    if (Array.isArray(data)) {
                        data.forEach(p => {
                            pageBlocksCacheRef.current[p.page_number] = ensureBlockArray(p.content_json);
                        });
                    }
                })
                : Promise.resolve();

            const bookMetaPromise = (targetBook.id && !targetBook.custom_css)
                ? invokeBookReader({ action: 'get_book_pages', book_id: targetBook.id })
                    .then((data) => data ? {
                        custom_css: data.custom_css,
                        page_offset: data.page_offset,
                        prefix: data.prefix,
                        friendly_name: data.friendly_name,
                        toc: data.toc
                    } : null)
                    .catch(() => null)
                : Promise.resolve(null);

            const [activeLesson, assetMap, , hydratedBookMeta] = await Promise.all([lessonPromise, assetsPromise, initialPagePromise, bookMetaPromise]);
            if (activeChapterLoadRef.current !== loadId) return;
            if (hydratedBookMeta) {
                setSelectedBook(prev => prev && prev.id === targetBook.id ? { ...prev, ...hydratedBookMeta } : prev);
            }

            if (!activeLesson) {
                setChapterLessons([]);
                setAudioLesson(null);
                lectureEngine.setIsPlaying(false);
                return;
            }

            if (Array.isArray(activeLesson.cue_timeline)) {
                activeLesson.cue_timeline.sort((a, b) => (a.time || 0) - (b.time || 0));
            }

            setVisualAssets(assetMap);

            // Check any missing pages referenced in THIS lesson's cue_timeline
            const activePagesNeeded = new Set();
            if (activeLesson.page_number) {
                activePagesNeeded.add(Math.max(1, activeLesson.page_number + offset));
            }
            if (Array.isArray(activeLesson.cue_timeline)) {
                activeLesson.cue_timeline.forEach(cue => {
                    if (isTextbookCue(cue.type)) {
                        const pNum = parseInt(String(cue.target || '').trim().split(':')[0], 10);
                        if (!isNaN(pNum)) activePagesNeeded.add(pNum);
                    }
                });
            }
            const missingImmediatePages = Array.from(activePagesNeeded).filter(p => !pageBlocksCacheRef.current[p]);
            if (missingImmediatePages.length > 0) {
                const { data: extraPages } = await supabase.rpc('get_book_page_blocks', {
                    p_book_id: targetBook.id,
                    p_course_code: targetBook.course_code,
                    p_page_numbers: missingImmediatePages
                });
                if (activeChapterLoadRef.current !== loadId) return;
                if (Array.isArray(extraPages)) {
                    extraPages.forEach(p => {
                        pageBlocksCacheRef.current[p.page_number] = ensureBlockArray(p.content_json);
                    });
                }
            }

            setCachedPageBlocks({ ...pageBlocksCacheRef.current });

            // Build immediate playlist from stubs + cached full lessons so audio mounts RIGHT NOW
            const immediatePlaylist = sortedStubs.length > 0
                ? sortedStubs.map(s => lessonCacheRef.current[s.id] || s)
                : [activeLesson];
            const startIdx = Math.max(0, immediatePlaylist.findIndex(l => l.id === activeLesson.id));
            const startTime = resumeTarget?.lessonId === activeLesson.id
                ? Math.max(0, Math.min((activeLesson.duration_seconds || 0) - 2, resumeTarget.currentTime || 0))
                : 0;

            setChapterLessons(immediatePlaylist);
            setActiveLessonIndex(startIdx);
            setSelectedSection({ title: activeLesson.section_title, page: activeLesson.page_number || 1 });
            setSectionPages(pageBlocksCacheRef.current[activeLesson.page_number] || []);
            lectureEngine.pendingSeekTimeRef.current = startTime;
            setAudioLesson(activeLesson);
            lectureEngine.setDuration(activeLesson.duration_seconds || 0);
            lectureEngine.setCurrentTime(startTime);
            setIsLoadingLesson(false);

            if (activeLesson.audio_url && lectureEngine.audioRef.current && lectureEngine.audioRef.current.src === proxyUrl(activeLesson.audio_url)) {
                try {
                    lectureEngine.audioRef.current.currentTime = startTime;
                    lectureEngine.audioRef.current.play()
                        .then(() => lectureEngine.setIsPlaying(true))
                        .catch(() => lectureEngine.setIsPlaying(false));
                } catch (e) {}
            }

            // 2. Background Sibling Prefetch (Non-blocking — never delays initial playback)
            const effectiveChapterTitle = activeLesson.chapter_title || chapterGroup.chapterTitle;
            if (effectiveChapterTitle && !activeChapterTitle) {
                setActiveChapterTitle(effectiveChapterTitle);
            }
            const missingSiblingIds = sortedStubs
                .map(s => s.id)
                .filter(id => id && !lessonCacheRef.current[id]);

            if (missingSiblingIds.length > 0 || sortedStubs.length <= 1) {
                setTimeout(async () => {
                    if (activeChapterLoadRef.current !== loadId) return;
                    try {
                        let fetchedSiblings = [];
                        if (sortedStubs.length <= 1 && effectiveChapterTitle) {
                            const { data: allRows } = await supabase
                                .from('book_audio_lessons')
                                .select(LESSON_COLS)
                                .eq('book_id', targetBook.id)
                                .eq('chapter_title', effectiveChapterTitle)
                                .eq('status', 'ready')
                                .order('page_number', { ascending: true })
                                .order('created_at', { ascending: true });
                            fetchedSiblings = Array.isArray(allRows) ? allRows : [];
                        } else if (missingSiblingIds.length > 0) {
                            const { data: sibRows } = await supabase
                                .from('book_audio_lessons')
                                .select(LESSON_COLS)
                                .in('id', missingSiblingIds);
                            fetchedSiblings = Array.isArray(sibRows) ? sibRows : [];
                        }
                        if (activeChapterLoadRef.current !== loadId || fetchedSiblings.length === 0) return;

                        fetchedSiblings.forEach(r => {
                            if (Array.isArray(r.cue_timeline)) {
                                r.cue_timeline.sort((a, b) => (a.time || 0) - (b.time || 0));
                            }
                            lessonCacheRef.current[r.id] = r;
                        });

                        const fullList = (sortedStubs.length > 1
                            ? sortedStubs.map(s => lessonCacheRef.current[s.id] || s)
                            : fetchedSiblings
                        ).sort((a, b) => {
                            const tagDiff = compareSectionTags(extractTagFromRow(a), extractTagFromRow(b));
                            if (tagDiff !== 0) return tagDiff;
                            return (a.page_number || 0) - (b.page_number || 0);
                        });

                        const updatedIdx = fullList.findIndex(l => l.id === activeLesson.id);
                        setChapterLessons(fullList);
                        if (updatedIdx !== -1) setActiveLessonIndex(updatedIdx);

                        const bgPages = new Set();
                        fullList.forEach(l => {
                            if (l.page_number) bgPages.add(Math.max(1, l.page_number + offset));
                            if (Array.isArray(l.cue_timeline)) {
                                l.cue_timeline.forEach(cue => {
                                    if (isTextbookCue(cue.type)) {
                                        const pNum = parseInt(String(cue.target || '').trim().split(':')[0], 10);
                                        if (!isNaN(pNum)) bgPages.add(pNum);
                                    }
                                });
                            }
                        });
                        const missingBgPages = Array.from(bgPages).filter(p => !pageBlocksCacheRef.current[p]);
                        if (missingBgPages.length > 0) {
                            const { data: batchPages } = await supabase.rpc('get_book_page_blocks', {
                                p_book_id: targetBook.id,
                                p_course_code: targetBook.course_code,
                                p_page_numbers: missingBgPages
                            });
                            if (activeChapterLoadRef.current !== loadId) return;
                            if (Array.isArray(batchPages)) {
                                batchPages.forEach(p => {
                                    pageBlocksCacheRef.current[p.page_number] = ensureBlockArray(p.content_json);
                                });
                                setCachedPageBlocks({ ...pageBlocksCacheRef.current });
                            }
                        }
                    } catch (bgErr) {
                        console.warn('Background chapter prefetch skipped:', bgErr?.message);
                    }
                }, 700);
            }
        } catch (err) {
            console.error('Failed to load chapter studio:', err);
        } finally {
            if (activeChapterLoadRef.current === loadId) {
                setIsLoadingLesson(false);
            }
        }
    };

    const handleResumeLastSession = () => {
        if (!resumeProgress?.bookId) return;
        const targetBook = displayBooks.find(b => b.id === resumeProgress.bookId || (resumeProgress.courseCode && normCourseKey(b.course_code) === normCourseKey(resumeProgress.courseCode))) || {
            id: resumeProgress.bookId,
            title: resumeProgress.bookTitle || 'Curriculum Book',
            course_code: resumeProgress.courseCode || '',
            page_offset: 0
        };
        const chapters = getChaptersForBook(targetBook);
        const targetChapter = chapters.find(c => c.isReady && (
                c.chapterTitle === resumeProgress.chapterTitle ||
                c.microEpisodes?.some(ep => ep.id === resumeProgress.lessonId) ||
                c.rows?.some(r => r.id === resumeProgress.lessonId)
            ))
            || chapters.find(c => c.isReady)
            || {
                chapterTitle: resumeProgress.chapterTitle || 'Core Chapter',
                isReady: true,
                microEpisodes: resumeProgress.lessonKind === 'micro' && resumeProgress.lessonId ? [{
                    id: resumeProgress.lessonId,
                    chapter_title: resumeProgress.chapterTitle,
                    section_title: resumeProgress.sectionTitle,
                    duration_seconds: resumeProgress.duration || 0
                }] : [],
                rows: resumeProgress.lessonKind !== 'micro' && resumeProgress.lessonId ? [{
                    id: resumeProgress.lessonId,
                    chapter_title: resumeProgress.chapterTitle,
                    section_title: resumeProgress.sectionTitle,
                    duration_seconds: resumeProgress.duration || 0
                }] : []
            };
        handleSelectChapter(targetChapter, resumeProgress, targetBook, resumeProgress.lessonKind === 'micro' ? 'micro' : 'book');
    };

    const handleSelectSectionItem = (sectionItem) => {
        if (!sectionItem) return;
        setIsOutlineOpen(false);
        if (audioLesson && sectionItem.lessonId === audioLesson.id) {
            const targetTime = sectionItem.startTimeInLesson || 0;
            if (lectureEngine.audioRef.current && audioLesson.audio_url) {
                lectureEngine.audioRef.current.currentTime = targetTime;
                if (lectureEngine.audioRef.current.paused) {
                    lectureEngine.audioRef.current.play().then(() => lectureEngine.setIsPlaying(true)).catch(() => {});
                }
            }
            lectureEngine.setCurrentTime(targetTime);
            setSelectedSection(prev => ({ ...prev, title: sectionItem.title }));
        } else {
            activateLessonAtIndex(chapterLessons, sectionItem.lessonIndex, sectionItem.startTimeInLesson || 0, sectionItem.title);
        }
    };

    const handleStepSection = (delta) => {
        if (chapterSections.length === 0) return;
        const nextIdx = activeSectionIndex + delta;
        if (nextIdx >= 0 && nextIdx < chapterSections.length) {
            handleSelectSectionItem(chapterSections[nextIdx]);
        }
    };

        const handlePlayAutoplayNow = () => {
        const cur = autoplayCountdown;
        setAutoplayCountdown(null);
        if (!cur) return;
        if (cur.relatedItem) {
            handleSelectRelatedItem(cur.relatedItem);
        } else if (cur.fallbackIndex !== null && cur.fallbackIndex !== undefined) {
            activateLessonAtIndex(chapterLessons, cur.fallbackIndex, 0);
        }
    };

    useEffect(() => {
        if (!autoplayCountdown) return;
        if (autoplayCountdown.secondsLeft <= 0) {
            handlePlayAutoplayNow();
            return;
        }
        const tId = setTimeout(() => {
            setAutoplayCountdown(prev => prev ? { ...prev, secondsLeft: prev.secondsLeft - 1 } : null);
        }, 1000);
        return () => clearTimeout(tId);
    }, [autoplayCountdown]);

    const handleSelectRelatedItem = (item) => {
        if (!item) return;
        setAutoplayCountdown(null);
        const dl = item.deep_link || {};
        const action = dl.action || '';

        // Subtle skip signal if switching away early from current micro episode
        if (audioLesson?.id && !String(audioLesson.id).startsWith('sim-')) {
            const dur = Number(lectureEngine.duration || audioLesson.duration_seconds || 0);
            const cur = Number(lectureEngine.currentTime || 0);
            if (dur > 0 && cur > 2 && (cur / dur) < 0.25 && item.source_id !== audioLesson.id) {
                recordStudyActivity('skip', {
                    sourceTable: audioLesson.is_micro_lesson ? 'micro_lessons' : 'book_audio_lessons',
                    sourceId: audioLesson.id,
                    subKey: '',
                    progressSeconds: cur,
                    durationSeconds: dur
                });
            }
        }

        // Track open on the selected recommendation
        recordStudyActivity('open', {
            sourceTable: item.source_table,
            sourceId: item.source_id,
            subKey: item.sub_key || '',
            progressSeconds: 0,
            durationSeconds: item.duration_seconds || 0
        });

        const targetCodeKey = normCourseKey(dl.course_code || item.course_code);
        const targetBook = displayBooks.find(b => normCourseKey(b.course_code) === targetCodeKey || (dl.book_id && b.id === dl.book_id)) || selectedBook;

        if (action === 'play_micro' && dl.lesson_id) {
            const chapters = targetBook ? getChaptersForBook(targetBook) : [];
            const targetChapter = chapters.find(c => c.microEpisodes?.some(ep => ep.id === dl.lesson_id))
                || selectedChapterGroup
                || {
                    chapterTitle: dl.chapter_title || item.chapter_title || 'Visual Episodes',
                    chapterNumber: dl.chapter_num || item.chapter_num || 1,
                    isReady: true,
                    microEpisodes: [{ id: dl.lesson_id, chapter_number: dl.chapter_num || 1, chapter_title: dl.chapter_title || item.chapter_title, section_title: item.title, duration_seconds: item.duration_seconds || 0 }]
                };
            handleSelectMicroChapter(targetChapter, null, targetBook, dl.lesson_id);
            return;
        }

        if (action === 'play_book_audio' && dl.lesson_id) {
            if (isMicroLandscape) exitMicroLandscape();
            const startSec = Math.max(0, Number(dl.start_time || 0));
            if (audioLesson?.id === dl.lesson_id && !audioLesson.is_micro_lesson) {
                lectureEngine.seekToTime(startSec);
                lectureEngine.playLecture();
                return;
            }
            const chapters = targetBook ? getChaptersForBook(targetBook) : [];
            const targetChapter = chapters.find(c => c.rows?.some(r => r.id === dl.lesson_id))
                || {
                    chapterTitle: dl.chapter_title || item.chapter_title || 'Core Lecture',
                    isReady: true,
                    rows: [{ id: dl.lesson_id, chapter_title: dl.chapter_title || item.chapter_title, section_title: item.title, duration_seconds: item.duration_seconds || 0 }],
                    microEpisodes: []
                };
            handleSelectChapter(targetChapter, { lessonId: dl.lesson_id, currentTime: startSec, lessonKind: 'book' }, targetBook, 'book');
            return;
        }

        if (action === 'open_amharic_note' || action === 'open_cheat_sheet') {
            if (isMicroLandscape) exitMicroLandscape();
            lectureEngine.pauseLecture();
            setActiveInlineResource({
                type: action === 'open_amharic_note' ? 'amharic_note' : 'cheat_sheet',
                courseCode: dl.course_code || item.course_code,
                chapterNum: Number(dl.chapter_num || item.chapter_num || 1),
                chapterTitle: dl.chapter_title || item.chapter_title || '',
                pageNumber: Number(dl.page_number || 1)
            });
            return;
        }

        if (action === 'open_flashcards') {
            if (isMicroLandscape) exitMicroLandscape();
            lectureEngine.pauseLecture();
            setActiveInlineResource({
                type: 'flashcards',
                courseCode: dl.course_code || item.course_code,
                                    title: dl.chapter_title || item.chapter_title || getFriendlyCourseName(dl.course_code || item.course_code)
            });
            return;
        }
    };
    // Consume external deep-links (e.g. from Discover v2 Single River)
    useEffect(() => {
        if (!deepLinkItem) return;
        setViewState('full');
        handleSelectRelatedItem(deepLinkItem);
        onConsumeDeepLink?.();
    }, [deepLinkItem]);
// Script Simulation Engine
    const handleStartSimulation = async (rawScript) => {
        const raw = (rawScript || '').trim();
        if (!raw) return;

        let targetCourse = selectedBook?.course_code || 'ANTH 1012';
        if (Object.keys(visualAssets).length === 0) {
            const codeWithSpace = targetCourse.trim();
            const codeWithUnderscore = codeWithSpace.replace(/\s+/g, '_');
            const { data: assets } = await supabase
                .from('course_visual_assets')
                .select('*')
                .or(`course_code.eq."${codeWithSpace}",course_code.eq."${codeWithUnderscore}"`);

            if (Array.isArray(assets) && assets.length > 0) {
                const map = {};
                assets.forEach(a => { map[a.id] = a; });
                setVisualAssets(map);
            }
        }

        const targetPagesToSimulate = new Set([11, 12, 13]);
        const simTargetRegex = /\[\[(?:cue|call):(page_block|show_page|page|highlight|block):(\d+)/g;
        let pMatch;
        while ((pMatch = simTargetRegex.exec(raw)) !== null) {
            targetPagesToSimulate.add(parseInt(pMatch[2], 10));
        }

        let targetBook = selectedBook;
        if (!targetBook && Array.isArray(books) && books.length > 0) {
            targetBook = books.find(b => 
                (b.course_code || '').includes('ANTH') || 
                (b.title || '').toLowerCase().includes('anthro')
            ) || null;
            if (targetBook) {
                targetCourse = targetBook.course_code;
                setSelectedBook(targetBook);
            }
        }

        const { data: simPages, error: simPagesErr } = await supabase.rpc('get_book_page_blocks', {
            p_course_code: targetCourse,
            p_book_id: targetBook?.id || null,
            p_page_numbers: Array.from(targetPagesToSimulate)
        });

        console.group('🔍 [MironSimulator:Preload]');
        console.log('Target Course:', targetCourse, '| Book ID:', targetBook?.id || '(Auto-resolving in Postgres)');
        console.log('Target Page Numbers:', Array.from(targetPagesToSimulate));
        console.log('RPC Error:', simPagesErr);
        console.log('RPC Returned Rows:', simPages?.length || 0);

        if (Array.isArray(simPages) && simPages.length > 0) {
            if (!selectedBook && simPages[0]?.book_title) {
                setSelectedBook({
                    id: simPages[0].book_id,
                    title: simPages[0].book_title,
                    course_code: simPages[0].course_code
                });
            }
            const blocksMap = {};
            simPages.forEach(p => {
                const safeBlocks = ensureBlockArray(p.content_json);
                blocksMap[p.page_number] = safeBlocks;
                console.log(`  📄 Page ${p.page_number}: Parsed ${safeBlocks.length} block(s) -> Sample block[0]:`, safeBlocks[0]?.type || '(none)');
            });
            setCachedPageBlocks(blocksMap);
        } else {
            console.warn('⚠️ No page records returned for simulation pages:', Array.from(targetPagesToSimulate));
        }
        console.groupEnd();

        const cueRegex = /\[\[(?:cue|call):([a-zA-Z0-9_\-]+)(?::([\s\S]*?))?\]\]/g;
        const cues = [];
        const sections = [];
        let cleanText = '';
        let lastIdx = 0;
        let match;

        while ((match = cueRegex.exec(raw)) !== null) {
            cleanText += raw.slice(lastIdx, match.index);
            const wordCount = cleanText.trim().split(/\s+/).filter(Boolean).length;
            const cueType = match[1].trim();
            const rawTarget = (match[2] || '').trim();

            if (cueType === 'section' || cueType === 'section_start') {
                const parts = rawTarget.split(':');
                sections.push({
                    type: 'section',
                    tag: parts[0]?.trim() || '',
                    title: (parts.slice(1).join(':') || parts[0] || '').trim(),
                    wordCount
                });
            } else {
                cues.push({ type: cueType, target: rawTarget, wordCount });
            }
            lastIdx = match.index + match[0].length;
        }
        cleanText += raw.slice(lastIdx);
        const totalWords = cleanText.trim().split(/\s+/).filter(Boolean).length;
        const wordsPerSec = 2.4;
        const totalDuration = Math.max(40, Math.ceil(totalWords / wordsPerSec));

        const cueTimeline = cues.map(c => ({
            time: Number((c.wordCount / wordsPerSec).toFixed(2)),
            type: c.type,
            target: c.target
        })).sort((a, b) => a.time - b.time);

        let sectionsManifest = [];
        if (sections.length > 0) {
            sectionsManifest = sections.map((sec, idx) => {
                const startTime = Number((sec.wordCount / wordsPerSec).toFixed(2));
                const nextSec = sections[idx + 1];
                const endTime = nextSec ? Number((nextSec.wordCount / wordsPerSec).toFixed(2)) : totalDuration;
                return {
                    section_tag: sec.tag,
                    title: sec.title,
                    start_time: startTime,
                    end_time: endTime,
                    duration: Math.max(1, endTime - startTime)
                };
            });
        } else {
            sectionsManifest = [{
                section_tag: '1.1',
                title: 'Simulated Lecture',
                start_time: 0,
                end_time: totalDuration,
                duration: totalDuration
            }];
        }

        const simLesson = {
            id: 'sim-' + Date.now(),
            book_id: selectedBook?.id || null,
            course_code: targetCourse,
            section_title: sectionsManifest[0]?.title || 'Visual Simulation',
            cue_timeline: cueTimeline,
            sections_manifest: sectionsManifest,
            duration_seconds: totalDuration,
            audio_url: null
        };

        if (lectureEngine.audioRef.current) {
            lectureEngine.audioRef.current.pause();
            lectureEngine.audioRef.current.src = '';
        }

        setChapterLessons([simLesson]);
        setActiveLessonIndex(0);
        setActiveChapterTitle('Simulation Studio');
        setAudioLesson(simLesson);
        lectureEngine.setDuration(totalDuration);
        lectureEngine.setCurrentTime(0);
        setSelectedSection({ title: simLesson.section_title });
        lectureEngine.pendingSeekTimeRef.current = 0;
        lectureEngine.lastSimTickRef.current = performance.now();
        lectureEngine.setIsPlaying(true);
        setStage('studio');
        setIsDebugOpen(false);
    };

    const handleClose = () => {
        setAutoplayCountdown(null);
        if (isMicroLandscape) exitMicroLandscape();
        liveQA.closeImmediately();
        if (lectureEngine.audioRef.current) {
            lectureEngine.audioRef.current.pause();
            lectureEngine.audioRef.current.src = '';
        }
        lectureEngine.setIsPlaying(false);
        onClose();
    };

    const handleMinimizeBackToBook = () => {
        lectureEngine.pauseLecture();
        if (onMinimizeToBook) {
            onMinimizeToBook();
        } else {
            handleClose();
        }
    };

    const isShellVisible = isSheetOpen && viewState !== 'minimized';
    const renderSessionShell = (enableMotion) => (
        <div
            className={`ml-overlay ${isShellVisible ? 'is-open' : 'is-sheet-hidden'} ${isMicroLandscape && stage === 'studio' ? 'is-micro-landscape' : ''} ${isMicroLandscape && isCssRotated && stage === 'studio' ? 'is-css-rotated' : ''}`}
            style={fromQuest ? { zIndex: 13000 } : undefined}
            ref={overlayRef}
        >
            <div className="ml-ambient"></div>

            {/* Hidden Native Audio Element with Diagnostic Probe */}
            {audioLesson?.audio_url && (
                <audio 
                    ref={lectureEngine.audioRef}
                    src={proxyUrl(audioLesson.audio_url)}
                    preload="auto"
                    {...lectureEngine.audioHandlers}
                />
            )}

            {/* Top Navigation Bar with Ghost Auto-Hide */}
            <header 
                className={`ml-header ${stage === 'studio' ? 'studio-mode' : ''} ${stage === 'studio' && lectureEngine.isMicroLesson && !isDesktopViewport ? 'is-micro-header' : ''} ${!lectureEngine.isChromeVisible && stage === 'studio' && !(lectureEngine.isMicroLesson && !isDesktopViewport) ? 'is-hidden' : ''}`}
                onClick={(e) => { e.stopPropagation(); lectureEngine.resetInactivityTimer(); }}
            >
                <div className="ml-header-left">
                    {stage !== 'course_select' && (
                        <button 
                            className="ml-back-btn" 
                            onClick={() => {
                                if (stage === 'studio') {
                                    if (fromQuest) {
                                        handleClose();
                                        return;
                                    }
                                    if (lectureEngine.audioRef.current) lectureEngine.audioRef.current.pause();
                                    lectureEngine.setIsPlaying(false);
                                    try {
                                        const latest = JSON.parse(localStorage.getItem(PROGRESS_STORAGE_KEY) || 'null');
                                        if (latest) setResumeProgress(latest);
                                    } catch (e) {}
                                    setStage(selectedChapterGroup ? 'chapter_hub' : 'toc_select');
                                } else if (stage === 'micro_all') {
                                    setStage('chapter_hub');
                                } else if (stage === 'chapter_hub') {
                                    setStage('toc_select');
                                } else if (stage === 'toc_select') {
                                    if (fromBook && onMinimizeToBook) {
                                        handleMinimizeBackToBook();
                                    } else {
                                        if (lectureEngine.audioRef.current) lectureEngine.audioRef.current.pause();
                                        lectureEngine.setIsPlaying(false);
                                        setStage('course_select');
                                    }
                                }
                            }}
                            title={fromQuest && stage === 'studio' ? t('quest_back_to_quest', 'Back to Quest') : (fromBook && stage === 'toc_select' ? t('ml_back_to_book', 'Back to Book') : t('common_back', 'Back'))}
                        >
                            <i className="fas fa-chevron-left"></i>
                        </button>
                    )}
                </div>

                <div className="ml-header-center">
                    <div className="ml-avatar-mini-container">
                        <MironConnectionRing isConnected={true} />
                        <img
                            src={mironAvatarUrl}
                            alt="Miron"
                            className={`ml-avatar ${(lectureEngine.isSpeakingActive || liveQA.isStudioBridging) ? 'is-speaking' : ''}`}
                        />
                        {(lectureEngine.isSpeakingActive || liveQA.isStudioBridging) && (
                            <div className="ml-speaking-eq-pill" title={t('ml_speaking', 'Miron Speaking')}>
                                <span className="ml-eq-bar b1"></span>
                                <span className="ml-eq-bar b2"></span>
                                <span className="ml-eq-bar b3"></span>
                                <span className="ml-eq-bar b4"></span>
                            </div>
                        )}
                    </div>

                    <div className="ml-status">
                        {stage === 'studio' ? (
                            <button
                                type="button"
                                className="ml-studio-title-pill is-interactive"
                                onClick={(e) => {
                                    e.stopPropagation();
                                    if (typeof window !== 'undefined' && window.innerWidth >= 1024) {
                                        setIsSidebarOpen(true);
                                        setDesktopSidebarTab('outline');
                                    } else {
                                        setIsOutlineOpen(prev => !prev);
                                    }
                                    lectureEngine.resetInactivityTimer();
                                }}
                                title={t('ml_open_sections', 'Open Chapter Sections')}
                            >
                                {lectureEngine.isMicroLesson ? (
                                    <MironTickerTitle
                                        text={audioLesson?.section_title || chapterSections[activeSectionIndex]?.title || selectedSection?.title}
                                        active={!isDesktopViewport}
                                    />
                                ) : (
                                    <>
                                        <span className="ml-studio-section-name">
                                            {chapterSections[activeSectionIndex]?.sectionTag ? `${chapterSections[activeSectionIndex].sectionTag} • ` : ''}
                                            {chapterSections[activeSectionIndex]?.title || selectedSection?.title}
                                        </span>
                                        <i className="fas fa-chevron-down ml-title-caret"></i>
                                    </>
                                )}
                            </button>
                        ) : (
                            <span>
                                {stage === 'course_select'
                                    ? t('miron_what_studying_today', 'Select a Course')
                                    : stage === 'micro_all'
                                        ? `${selectedChapterGroup?.chapterTitle || selectedBook?.title || ''} • ${t('ml_all_videos', 'All Videos')}`
                                        : stage === 'chapter_hub'
                                            ? (selectedChapterGroup?.chapterTitle || selectedBook?.title || t('ml_chapter_hub', 'Chapter Hub'))
                                            : (selectedBook?.friendly_name || getFriendlyCourseName(selectedBook?.course_code, selectedBook?.title) || t('ml_course_fallback', 'Course'))}
                            </span>
                        )}
                    </div>
                </div>

                <div className="ml-header-right">
                    {stage === 'studio' && audioLesson && (
                        <button
                            type="button"
                            data-note-target={isDesktopViewport && !isSidebarOpen ? 'desktop-header-notes' : undefined}
                            className={`ml-sidebar-toggle-btn ${isSidebarOpen ? 'active' : ''} ${isDesktopViewport && !isSidebarOpen && lectureEngine.justLandedNoteKey ? 'is-receiving-note' : ''}`}
                            onClick={(e) => { e.stopPropagation(); setIsSidebarOpen(prev => !prev); }}
                            title={isSidebarOpen ? t('ml_collapse_panel', 'Collapse Studio Panel') : t('ml_open_panel', 'Open Takeaways & Outline Panel')}
                        >
                            <i className="fas fa-table-columns"></i>
                            <span className="ml-mode-label">{isSidebarOpen ? t('ml_panel', 'Panel') : t('ml_notes', 'Notes')}</span>
                            {!isSidebarOpen && lectureEngine.dockedBullets.length > 0 && (
                                <span className="ml-header-notes-count">{lectureEngine.dockedBullets.length}</span>
                            )}
                        </button>
                    )}
                    <button
                        className="ml-debug-sim-btn"
                        style={{ display: 'none' }}
                        onClick={(e) => { e.stopPropagation(); setIsDebugOpen(true); }}
                        title="Open Raw Script Visual Simulator"
                    >
                        <i className="fas fa-flask"></i>
                        <span className="ml-debug-sim-label">Simulate</span>
                    </button>
                    {(!fromBook || stage === 'studio') && (
                        <button
                            type="button"
                            className="ml-header-minimize-btn"
                            onClick={(e) => { e.stopPropagation(); setViewState('minimized'); }}
                            title={t('ml_minimize_orb', 'Minimize to Floating Orb')}
                        >
                            <i className="fas fa-compress-alt"></i>
                        </button>
                    )}
                    {fromBook ? (
                        stage === 'studio' && (
                            <button
                                type="button"
                                className="athena-close ml-sheet-minimize-btn"
                                onClick={handleMinimizeBackToBook}
                                title={t('ml_back_to_book', 'Minimize back to Book')}
                            >
                                <i className="fas fa-chevron-down"></i>
                            </button>
                        )
                    ) : (
                        stage === 'course_select' && (
                            <button className="athena-close" onClick={handleClose} style={{ color: '#ff5f5f' }} title={t('common_close', 'Close')}>
                                <i className="fas fa-times"></i>
                            </button>
                        )
                    )}
                </div>
            </header>

            {/* Interactive Workspace Body with Universal Tap-to-Wake */}
            <main
                className={`ml-classroom-body ${stage}`}
                onClick={(e) => {
                    if (e.target.closest('.ml-quiz-card, button, a, input, select, textarea, [role="button"]')) return;
                    if (stage === 'studio' && !lectureEngine.isChromeVisible) {
                        lectureEngine.resetInactivityTimer();
                    }
                }}
            >


                {/* STAGES 0, 1, 2 & 2B: COURSE GRID, CHAPTERS, CHAPTER HUB & ALL VIDEOS */}
                {stage !== 'studio' && (
                    <MironCatalogView
                        stage={stage}
                        books={displayBooks}
                        selectedBook={selectedBook}
                        chaptersForBook={chaptersForSelectedBook}
                        selectedChapter={selectedChapterGroup}
                        catalogVisualAssets={catalogVisualAssets}
                        readyLessonRows={readyLessonRows}
                        readyMicroRows={readyMicroRows}
                        completedLessonIds={completedLessonIds}
                        lessonProgressMap={lessonProgressMap}
                        resumeProgress={resumeProgress}
                        t={t}
                        onSelectCourse={handleSelectCourse}
                        onOpenChapterHub={handleOpenChapterHub}
                        onOpenAllMicro={() => setStage('micro_all')}
                        onSelectChapter={handleSelectChapter}
                        onResumeLastSession={handleResumeLastSession}
                        onOpenCourseSettings={() => { handleClose(); openCourseSettings(); }}
                    />
                )}

                {/* STAGE 2: STUDIO WORKSPACE & PLAYER */}
                {stage === 'studio' && (
                    <MironStudioStage
                        isLoadingLesson={isLoadingLesson}
                        audioLesson={audioLesson}
                        selectedBook={selectedBook}
                        selectedSection={selectedSection}
                        activeChapterTitle={activeChapterTitle}
                        chapterSections={chapterSections}
                        activeSectionIndex={activeSectionIndex}
                        completedLessonIds={completedLessonIds}
                        lessonProgressMap={lessonProgressMap}
                        isOutlineOpen={isOutlineOpen}
                        setIsOutlineOpen={setIsOutlineOpen}
                        isSidebarOpen={isSidebarOpen}
                        setIsSidebarOpen={setIsSidebarOpen}
                        desktopSidebarTab={desktopSidebarTab}
                        setDesktopSidebarTab={setDesktopSidebarTab}
                        isDesktopViewport={isDesktopViewport}
                        enableMotion={enableMotion}
                        overlayRef={overlayRef}
                        onSelectSectionItem={handleSelectSectionItem}
                        onSelectRelatedItem={handleSelectRelatedItem}
                        onStepSection={handleStepSection}
                        isMicroLandscape={isMicroLandscape}
                        isCssRotated={isCssRotated}
                        onToggleMicroLandscape={handleToggleMicroLandscape}
                        autoplayCountdown={autoplayCountdown}
                        onCancelAutoplay={handleCancelAutoplay}
                        onPlayAutoplayNow={handlePlayAutoplayNow}
                        onUpNextResolved={handleUpNextResolved}
                        onReturnToToc={() => setStage(selectedChapterGroup ? 'chapter_hub' : 'toc_select')}
                        onOpenLiveQA={handleOpenLiveQA}
                        onQuizComplete={handleQuizComplete}
                        isStudioBridging={liveQA.isStudioBridging}
                        bridgeCaption={liveQA.bridgeCaption}
                        onSkipBridge={handleSkipLiveQABridge}
                        sectionPages={sectionPages}
                        renderBookBlock={renderBookBlock}
                        mironAvatarUrl={mironAvatarUrl}
                        stage={stage}
                        cinemaContainerRef={cinemaContainerRef}
                        excerptCardRef={excerptCardRef}
                        notesDeckRef={notesDeckRef}
                        lectureEngine={lectureEngine}
                    />
                )}
            </main>

            {/* SCRIPT SIMULATOR MODAL */}
            <MironSimulatorModal
                isOpen={isDebugOpen}
                onClose={() => setIsDebugOpen(false)}
                onStartSimulation={handleStartSimulation}
            />
            {/* INLINE RELATED RESOURCE VIEWER (Amharic Notes / Cheat Sheets / Flashcards) */}
            {activeInlineResource && (
                <div className="ml-inline-resource-portal">
                    <React.Suspense fallback={
                        <div className="ml-inline-resource-loader">
                            <i className="fas fa-circle-notch fa-spin fa-2x"></i>
                        </div>
                    }>
                        {activeInlineResource.type === 'amharic_note' && (
                            <CheatSheetViewer
                                courseCode={activeInlineResource.courseCode}
                                chapterNum={activeInlineResource.chapterNum}
                                chapterTitle={activeInlineResource.chapterTitle}
                                initialPageNumber={activeInlineResource.pageNumber}
                                rpcs={AM_NOTE_RPCS}
                                cacheNamespace="am"
                                modeLabel="Amharic Notes"
                                personalize={true}
                                onClose={() => setActiveInlineResource(null)}
                            />
                        )}
                        {activeInlineResource.type === 'cheat_sheet' && (
                            <CheatSheetViewer
                                courseCode={activeInlineResource.courseCode}
                                chapterNum={activeInlineResource.chapterNum}
                                chapterTitle={activeInlineResource.chapterTitle}
                                initialPageNumber={activeInlineResource.pageNumber}
                                onClose={() => setActiveInlineResource(null)}
                            />
                        )}
                        {activeInlineResource.type === 'flashcards' && (
                            <FlashcardArena
                                deck={{
                                    course_code: activeInlineResource.courseCode,
                                    title: activeInlineResource.title
                                }}
                                onClose={() => setActiveInlineResource(null)}
                            />
                        )}
                    </React.Suspense>
                </div>
            )}
            {/* MID-LECTURE LIVE Q&A OVERLAY */}
            <MironLiveQAOverlay
                isOpen={liveQA.isOpen}
                qaMode={liveQA.qaMode}
                mironAvatarUrl={mironAvatarUrl}
                connectionState={liveQA.connectionState}
                qaPhase={liveQA.qaPhase}
                messages={liveQA.messages}
                liveTranscript={liveQA.liveTranscript}
                activeVisual={liveQA.activeVisual}
                diagramAsset={qaDiagramAsset}
                focusedNodeId={liveQA.focusedNodeId}
                onSelectDiagramNode={liveQA.jumpToDiagramNode}
                bookAsset={qaBookAsset}
                focusedBookStep={liveQA.focusedBookStep}
                onSelectBookBlock={liveQA.jumpToBookBlock}
                renderBookBlock={renderBookBlock}
                visualMode={liveQA.visualMode}
                setVisualMode={liveQA.setVisualMode}
                quizQuestions={liveQA.quizQuestions}
                focusedQuizStep={liveQA.focusedQuizStep}
                onSelectQuizQuestion={liveQA.jumpToQuizQuestion}
                tourBeat={liveQA.tourBeat}
                isTourActive={liveQA.isTourActive}
                onStopTour={liveQA.stopTour}
                errorMsg={liveQA.errorMsg}
                hasAskedQuestion={liveQA.hasAskedQuestion}
                onAskQuestion={liveQA.askQuestion}
                onRetryConnection={liveQA.retryConnection}
                onDoneResume={handleFinishLiveQA}
                onSkipBridge={handleSkipLiveQABridge}
            />
        </div>
    );

    return (
        <MironMotionSafeRoot>
            {(enableMotion) => (
                <>
                    {enableMotion ? (
                        <MotionConfig reducedMotion="user">
                            <LayoutGroup id="miron-studio-flight">
                                {renderSessionShell(true)}
                            </LayoutGroup>
                        </MotionConfig>
                    ) : (
                        renderSessionShell(false)
                    )}
                    {viewState === 'minimized' && (
                        <FloatingMironOrb
                            mironAvatarUrl={mironAvatarUrl}
                            isConnected={lectureEngine.isSpeakingActive}
                            onClick={() => setViewState('full')}
                        />
                    )}
                </>
            )}
        </MironMotionSafeRoot>
    );
};

export default MironLiveSession;