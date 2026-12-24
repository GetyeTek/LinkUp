import React from 'react';
import { createPortal } from 'react-dom';
import { BookPageCanvas, getComponent, usePlatform } from '@linkup-platform/sdk-core';
import { motion } from 'motion/react';

class MironMotionBoundary extends React.Component {
    constructor(props) {
        super(props);
        this.state = { hasError: false };
    }
    static getDerivedStateFromError() {
        return { hasError: true };
    }
    componentDidCatch(err) {
        console.warn('[MironNoteFlight] Motion fallback engaged:', err?.message || err);
    }
    render() {
        if (this.state.hasError) {
            return this.props.fallback ?? null;
        }
        return this.props.children;
    }
}
import { proxyUrl, formatTime, parseBulletItem } from './useMironLecture.js';
import MironQuizCard from './MironQuizCard.jsx';
import './MironQuizCard.css';
import MironStageCard from './MironStageCard.jsx';
import './MironStageCard.css';
import MironMicroStage from './MironMicroStage.jsx';
import MironRelatedFeed from './MironRelatedFeed.jsx';

const SPOTLIGHT_MOTION_PROPS = {
    initial: { opacity: 0, y: 20, scale: 0.93 },
    animate: { opacity: 1, y: 0, scale: 1 },
    transition: { type: 'spring', stiffness: 340, damping: 26, mass: 0.85 }
};

const FLIGHT_INITIAL = { x: 0, y: 0, scaleX: 1, scaleY: 1, opacity: 1 };
const FLIGHT_TRANSITION = { duration: 0.54, times: [0, 0.42, 1], ease: [0.22, 1, 0.36, 1] };

const MironPortalFlightCard = ({ flight, enableMotion, isLightTheme, onDone, parseBulletItem }) => {
    const waapiRef = React.useRef(null);
    const doneRef = React.useRef(false);
    const onDoneRef = React.useRef(onDone);
    const flightKeyRef = React.useRef(flight?.key);
    onDoneRef.current = onDone;
    flightKeyRef.current = flight?.key;

    const finishOnce = React.useCallback((source = 'complete') => {
        if (doneRef.current) return;
        doneRef.current = true;
        console.log(`🏁 [MironNotePipeline] Flight finished (${source}) for ${flightKeyRef.current}`);
        onDoneRef.current?.(flightKeyRef.current);
    }, []);

    const flightSpec = React.useMemo(() => {
        if (!flight?.fromRect || !flight?.toRect) return null;
        const dx = flight.toRect.left - flight.fromRect.left;
        const dy = flight.toRect.top - flight.fromRect.top;
        const sx = Math.max(0.16, flight.toRect.width / Math.max(1, flight.fromRect.width));
        const sy = Math.max(0.28, flight.toRect.height / Math.max(1, flight.fromRect.height));
        return {
            dx,
            dy,
            sx,
            sy,
            animate: {
                x: [0, dx * 0.45, dx],
                y: [0, dy * 0.45 - 16, dy],
                scaleX: [1, 1.03, sx],
                scaleY: [1, 1.03, sy],
                opacity: [1, 1, 0.88]
            },
            motionStyle: {
                left: `${flight.fromRect.left}px`,
                top: `${flight.fromRect.top}px`,
                width: `${flight.fromRect.width}px`,
                height: `${flight.fromRect.height}px`,
                originX: 0,
                originY: 0,
                transformOrigin: 'top left'
            },
            waapiStyle: {
                left: `${flight.fromRect.left}px`,
                top: `${flight.fromRect.top}px`,
                width: `${flight.fromRect.width}px`,
                height: `${flight.fromRect.height}px`,
                transformOrigin: 'top left'
            }
        };
    }, [flight?.key, flight?.fromRect, flight?.toRect]);

    React.useEffect(() => {
        doneRef.current = false;
        if (!flightSpec) return;

        const { dx, dy, sx, sy } = flightSpec;
        const engineLabel = enableMotion ? 'motion/react (portal)' : 'native-waapi (fallback portal)';

        console.log(
            `🛫 [MironNotePipeline] Flying ${flightKeyRef.current} via ${engineLabel} | delta=(${Math.round(dx)}px, ${Math.round(dy)}px) scale=(${sx.toFixed(2)}, ${sy.toFixed(2)})`
        );

        let anim = null;
        if (!enableMotion && waapiRef.current && typeof waapiRef.current.animate === 'function') {
            anim = waapiRef.current.animate(
                [
                    { transform: 'translate3d(0px, 0px, 0) scale(1, 1)', opacity: 1 },
                    { transform: `translate3d(${(dx * 0.45).toFixed(1)}px, ${(dy * 0.45 - 16).toFixed(1)}px, 0) scale(1.03, 1.03)`, opacity: 1, offset: 0.42 },
                    { transform: `translate3d(${dx.toFixed(1)}px, ${dy.toFixed(1)}px, 0) scale(${sx.toFixed(3)}, ${sy.toFixed(3)})`, opacity: 0.88 }
                ],
                { duration: 540, easing: 'cubic-bezier(0.22, 1, 0.36, 1)', fill: 'forwards' }
            );
            anim.onfinish = () => finishOnce('waapi-onfinish');
        }

        const safetyTimer = setTimeout(() => finishOnce('portal-safety-680ms'), 680);
        return () => {
            clearTimeout(safetyTimer);
            if (anim) {
                try { anim.cancel(); } catch (e) {}
            }
        };
    }, [flight?.key, flightSpec, enableMotion, finishOnce]);

    if (typeof document === 'undefined' || !flightSpec) return null;

    const { glyph, content } = parseBulletItem(flight.text);

    const cardBody = (
        <>
            <div className="ml-spotlight-badge-row">
                <span className="ml-spotlight-eyebrow">
                    <i className="fas fa-bolt"></i> KEY TAKEAWAY
                </span>
                <span className="ml-spotlight-index">#{flight.index + 1}</span>
            </div>
            <div className="ml-spotlight-body">
                <span className={`ml-studio-bullet-glyph ${/^\d/.test(glyph) ? 'is-number' : ''}`}>{glyph}</span>
                <span className="ml-spotlight-text">{content}</span>
            </div>
        </>
    );

    return createPortal(
        <div className={`ml-portal-flight-layer ${isLightTheme ? 'theme-light' : ''}`}>
            {enableMotion ? (
                <motion.div
                    key={`fly-${flight.key}`}
                    className="ml-stage-spotlight-card ml-portal-flight-card"
                    style={flightSpec.motionStyle}
                    initial={FLIGHT_INITIAL}
                    animate={flightSpec.animate}
                    transition={FLIGHT_TRANSITION}
                    onAnimationComplete={() => finishOnce('motion-complete')}
                >
                    {cardBody}
                </motion.div>
            ) : (
                <div
                    ref={waapiRef}
                    className="ml-stage-spotlight-card ml-portal-flight-card"
                    style={flightSpec.waapiStyle}
                >
                    {cardBody}
                </div>
            )}
        </div>,
        document.body
    );
};
const useMemoSubKey = (isMicroLesson, audioLesson, currentTime, duration) => {
    if (isMicroLesson || !audioLesson) return '';
    let raw = audioLesson.sections_manifest;
    if (typeof raw === 'string') {
        try { raw = JSON.parse(raw); } catch (e) { return ''; }
    }
    if (!Array.isArray(raw) || raw.length <= 1) return '';
    const idx = raw.findIndex(s => currentTime >= Number(s.start_time || 0) && currentTime <= Number(s.end_time || duration || 99999));
    return idx >= 0 ? String(idx) : '0';
};
const MironStudioStage = ({
    isLoadingLesson,
    audioLesson,
    selectedBook,
    selectedSection,
    activeChapterTitle = '',
    chapterSections = [],
    activeSectionIndex = 0,
    completedLessonIds = new Set(),
    lessonProgressMap = {},
    isOutlineOpen = false,
    setIsOutlineOpen,
    isSidebarOpen = true,
    setIsSidebarOpen,
    desktopSidebarTab = 'outline',
    setDesktopSidebarTab,
    isDesktopViewport = true,
    enableMotion = true,
    overlayRef,
    onSelectSectionItem,
    onSelectRelatedItem,
    onStepSection,
    isMicroLandscape = false,
    isCssRotated = false,
    onToggleMicroLandscape,
    autoplayCountdown = null,
    onCancelAutoplay,
    onPlayAutoplayNow,
    onUpNextResolved,
    onReturnToToc,
    onOpenLiveQA,
    onQuizComplete,
    isStudioBridging = false,
    bridgeCaption = '',
    onSkipBridge,
    sectionPages,
    renderBookBlock,
    mironAvatarUrl,
    stage,
    cinemaContainerRef,
    excerptCardRef,
    notesDeckRef,
    lectureEngine
}) => {
    const { t } = usePlatform();
    const {
        progressBarRef,
        isPlaying,
        isAudioBuffering,
        isSpeakingActive,
        markImageBroken,
        currentTime,
        duration,
        playbackRate,
        fitScale,
        isChromeVisible,
        setIsChromeVisible,
        resetInactivityTimer,
        activeDiagramAsset,
        activeImageAsset,
        activeNodeCue,
        activeBlockData,
        activeBullets,
        dwellingNote,
        dockedBullets = [],
        justLandedNoteKey,
        dockDwellingNote,
        inFlightNote,
        setInFlightNote,
        completeInFlightNote,
        spotlightCardRef,
        activeQuizCue,
        activeQuizData,
        resumeFromQuiz,
        activeCardData,
        hasActiveNode,
        isDualStage,
        isMicroLesson,
        microStageState,
        manifest,
        karaokeData,
        ccEnabled,
        setCcEnabled,
        isNotesCollapsed,
        setIsNotesCollapsed,
        quizMarkers,
        handleTogglePlay,
        handleSeek,
        seekToTime,
        handleSkip,
        handleCycleSpeed,
        handleJumpToSection
    } = lectureEngine;

    const railRef = React.useRef(null);
    const desktopNotesRef = React.useRef(null);
    const outlineListRef = React.useRef(null);
    const prevBulletCountRef = React.useRef(0);
    const userPinnedOutlineRef = React.useRef(false);
    const [isMobileNotesExpanded, setIsMobileNotesExpanded] = React.useState(false);
    const mobileExpandedListRef = React.useRef(null);

    const getOutlineSecPct = (sec, isActive) => {
        if (!sec?.lessonId) return 0;
        if (completedLessonIds.has(sec.lessonId)) return 100;
        const startT = Number(sec.startTimeInLesson || 0);
        const segDur = Number(sec.duration || 0);
        const liveT = isActive && audioLesson?.id === sec.lessonId ? currentTime : null;
        const cur = liveT !== null ? liveT : Number(lessonProgressMap[sec.lessonId]?.currentTime || 0);
        if (cur <= 0) return 0;
        if (segDur > 0 && !sec.manifestRef) {
            if (cur >= startT + segDur - 1) return 100;
            if (cur <= startT + 0.5) return 0;
            return Math.min(99, Math.max(4, Math.round(((cur - startT) / segDur) * 100)));
        }
        return Math.min(100, Math.max(0, Number(lessonProgressMap[sec.lessonId]?.pct || 0)));
    };

    const getOutlineDepthClass = (tag) => {
        const m = String(tag || '').trim().match(/^(\d+(?:\.\d+)*)/);
        if (!m) return '';
        const count = m[1].split('.').length;
        if (count >= 4) return 'is-depth-2';
        if (count === 3) return 'is-depth-1';
        return '';
    };

    React.useEffect(() => {
        if (!isOutlineOpen) return;
        const timer = setTimeout(() => {
            const activeEl = outlineListRef.current?.querySelector('.ml-outline-item.active');
            activeEl?.scrollIntoView({ behavior: 'smooth', block: 'center' });
        }, 90);
        return () => clearTimeout(timer);
    }, [isOutlineOpen]);
    const MotionDiv = enableMotion ? motion.div : 'div';
    const MotionButton = enableMotion ? motion.button : 'button';
    const MotionSpan = enableMotion ? motion.span : 'span';
    const mProps = (props) => (enableMotion ? props : {});

    React.useEffect(() => {
        if ((dockedBullets?.length || 0) === 0 && isMobileNotesExpanded) {
            setIsMobileNotesExpanded(false);
        }
        if (isMobileNotesExpanded && mobileExpandedListRef.current) {
            mobileExpandedListRef.current.scrollTo({
                top: mobileExpandedListRef.current.scrollHeight,
                behavior: 'smooth'
            });
        }
    }, [dockedBullets?.length, isMobileNotesExpanded]);

    // Auto-scroll Full Textbook Page smoothly to keep the active highlighted sentence centered
    React.useEffect(() => {
        if (!activeBlockData || activeQuizData || activeCardData) return;
        const timer = setTimeout(() => {
            const stageEl = cinemaContainerRef?.current;
            if (!stageEl) return;
            const target = stageEl.querySelector('.ml-live-book-stage .miron-active-sentence')
                || stageEl.querySelector('.ml-live-book-stage .bpc-block-target.is-focused');
            if (target && typeof target.scrollIntoView === 'function') {
                target.scrollIntoView({ behavior: 'smooth', block: 'center' });
            }
        }, 80);
        return () => clearTimeout(timer);
    }, [activeBlockData?.page, activeBlockData?.blockIndex, lectureEngine.activeBlockCue?.time, activeQuizData, activeCardData, cinemaContainerRef]);

    React.useEffect(() => {
        if (!railRef.current) return;
        const activeEl = railRef.current.querySelector('.ml-section-pill.active');
        if (activeEl) {
            activeEl.scrollIntoView({ behavior: 'smooth', block: 'nearest', inline: 'center' });
        }
    }, [activeSectionIndex]);

    React.useEffect(() => {
        const count = activeBullets?.length || 0;
        if (count === 0) {
            userPinnedOutlineRef.current = false;
        } else if (prevBulletCountRef.current === 0 && count > 0 && !userPinnedOutlineRef.current) {
            setDesktopSidebarTab?.('notes');
        }
        prevBulletCountRef.current = count;
        if (desktopNotesRef.current && dockedBullets.length > 0) {
            desktopNotesRef.current.scrollTo({
                top: desktopNotesRef.current.scrollHeight,
                behavior: 'smooth'
            });
        }
    }, [activeBullets?.length, dockedBullets.length, setDesktopSidebarTab]);
    const setInFlightNoteRef = React.useRef(setInFlightNote);
    const completeInFlightNoteRef = React.useRef(completeInFlightNote);
    setInFlightNoteRef.current = setInFlightNote;
    completeInFlightNoteRef.current = completeInFlightNote;

    // Resolve destination bounding rect on the frame after inFlightNote begins
    React.useLayoutEffect(() => {
        if (!inFlightNote?.key || inFlightNote.toRect) return;
        const targetKey = inFlightNote.key;

        if (desktopNotesRef.current) {
            desktopNotesRef.current.scrollTop = desktopNotesRef.current.scrollHeight;
        }
        if (mobileExpandedListRef.current) {
            mobileExpandedListRef.current.scrollTop = mobileExpandedListRef.current.scrollHeight;
        }

        const rafId = requestAnimationFrame(() => {
            const rootEl = overlayRef?.current || document;
            const candidateSelectors = [
                `[data-note-target="card:${targetKey}"]`,
                !isDesktopViewport ? '[data-note-target="mobile-slim-pill"]' : null,
                !isDesktopViewport ? '[data-note-target="mobile-chip"]' : null,
                isDesktopViewport ? '[data-note-target="desktop-outline-tab"]' : null,
                isDesktopViewport ? '[data-note-target="desktop-header-notes"]' : null
            ].filter(Boolean);

            let chosenSelector = null;
            let chosenRect = null;

            for (const sel of candidateSelectors) {
                const el = rootEl.querySelector(sel);
                if (el) {
                    const r = el.getBoundingClientRect();
                    if (r.width > 0 && r.height > 0) {
                        chosenSelector = sel;
                        chosenRect = { left: r.left, top: r.top, width: r.width, height: r.height };
                        break;
                    }
                }
            }

            if (chosenRect) {
                console.log(`📍 [MironNotePipeline] Target resolved: ${chosenSelector}`, chosenRect);
                setInFlightNoteRef.current?.(prev =>
                    prev && prev.key === targetKey ? { ...prev, toRect: chosenRect } : prev
                );
            } else {
                console.warn(`⚠️ [MironNotePipeline] No visible landing target found for ${targetKey} -> snap-docking`);
                completeInFlightNoteRef.current?.(targetKey);
            }
        });

        return () => cancelAnimationFrame(rafId);
    }, [inFlightNote?.key, Boolean(inFlightNote?.toRect), isDesktopViewport, overlayRef]);

    const effectiveSections = chapterSections.length > 0
        ? chapterSections
        : manifest.map((m, idx) => ({
            key: `sim::${idx}`,
            lessonId: audioLesson?.id,
            lessonIndex: 0,
            sectionTag: m.section_tag || `${idx + 1}`,
            title: m.title,
            startTimeInLesson: m.start_time || 0,
            endTimeInLesson: m.end_time || duration,
            duration: m.duration || duration,
            manifestRef: m
        }));

    const stageModeBadge = isMicroLesson
        ? {
            icon: microStageState?.mode === 'html' ? 'wand-magic-sparkles' : (microStageState?.mode === 'ext' ? 'camera' : 'film'),
            label: microStageState?.activeZoomNode?.label || t('ml_badge_visual_episode', 'Visual Episode'),
            isMicro: true
        }
        : activeQuizData
            ? { icon: 'brain', label: t('ml_badge_checkpoint', 'Checkpoint') }
            : activeCardData
                ? { icon: 'compass', label: activeCardData.mode === 'summary' ? t('ml_badge_recap', 'Recap') : t('ml_badge_roadmap', 'Roadmap') }
                : isDualStage
                    ? { icon: 'layer-group', label: t('ml_badge_split', 'Split View') }
                    : activeBlockData
                        ? { icon: 'book-open', label: t('ml_badge_page', 'Page {p}').replace('{p}', String(activeBlockData.page)) }
                        : activeImageAsset
                            ? { icon: 'image', label: t('ml_badge_specimen', 'Specimen') }
                            : activeDiagramAsset
                                ? { icon: 'diagram-project', label: t('ml_badge_diagram', 'Diagram') }
                                : null;

    const scrubPct = duration > 0 ? Math.min(100, Math.max(0, (currentTime / duration) * 100)) : 0;
    const showBridgeCaption = Boolean(isStudioBridging && ccEnabled && bridgeCaption);
    const showKaraoke = showBridgeCaption || (ccEnabled && !activeQuizData && !activeCardData && karaokeData?.sentenceSnippet?.length > 0);

    const resolvePrefix = getComponent('book-prefix-resolver');
    const activeBookPrefix = resolvePrefix
        ? resolvePrefix(selectedBook?.course_code, selectedBook?.title, selectedBook?.prefix)
        : (selectedBook?.prefix || '');
    const activeEngineClass = activeBookPrefix
        ? (activeBookPrefix === 'emte' ? 'engine-emte engine-emerging' : `engine-${activeBookPrefix}`)
        : '';

    const activeAsset = activeDiagramAsset || activeImageAsset;
    const showQuiz = Boolean(activeQuizData);
    const showCard = !showQuiz && Boolean(activeCardData);
    const showExcerpt = !showQuiz && !showCard && Boolean(activeBlockData) && isDualStage;
    const showDiagram = !showQuiz && !showCard && Boolean(activeDiagramAsset) && (!activeImageAsset || hasActiveNode || !activeBlockData);
    const showImage = !showQuiz && !showCard && Boolean(activeImageAsset);
    const isTripleStage = showExcerpt && showDiagram && showImage;
    const isMicroMobileYoutube = isMicroLesson && (!isDesktopViewport || isMicroLandscape);

    const [dragScrubPct, setDragScrubPct] = React.useState(null);
    const isDraggingScrubRef = React.useRef(false);

    React.useEffect(() => {
        isDraggingScrubRef.current = false;
        setDragScrubPct(null);
    }, [audioLesson?.id]);

    const computeScrubPctFromEvent = (e, rotateVertical) => {
        const el = progressBarRef.current;
        if (!el || duration <= 0) return 0;
        const rect = el.getBoundingClientRect();
        const ratio = rotateVertical
            ? (e.clientY - rect.top) / Math.max(1, rect.height)
            : (e.clientX - rect.left) / Math.max(1, rect.width);
        return Math.max(0, Math.min(100, ratio * 100));
    };

    const makeScrubHandlers = (rotateVertical) => ({
        onPointerDown: (e) => {
            e.stopPropagation();
            if (duration <= 0) return;
            isDraggingScrubRef.current = true;
            try { e.currentTarget.setPointerCapture?.(e.pointerId); } catch (err) {}
            setDragScrubPct(computeScrubPctFromEvent(e, rotateVertical));
        },
        onPointerMove: (e) => {
            if (!isDraggingScrubRef.current) return;
            e.stopPropagation();
            setDragScrubPct(computeScrubPctFromEvent(e, rotateVertical));
        },
        onPointerUp: (e) => {
            if (!isDraggingScrubRef.current) return;
            e.stopPropagation();
            const pct = computeScrubPctFromEvent(e, rotateVertical);
            isDraggingScrubRef.current = false;
            setDragScrubPct(null);
            try { e.currentTarget.releasePointerCapture?.(e.pointerId); } catch (err) {}
            if (duration > 0) {
                if (seekToTime) seekToTime((pct / 100) * duration);
                else handleSeek(e);
            }
        },
        onPointerCancel: () => {
            isDraggingScrubRef.current = false;
            setDragScrubPct(null);
        }
    });

    const displayScrubPct = dragScrubPct !== null ? dragScrubPct : scrubPct;
    const displayCurrentTime = dragScrubPct !== null && duration > 0 ? (dragScrubPct / 100) * duration : currentTime;
    const edgeScrubHandlers = makeScrubHandlers(Boolean(isCssRotated));
    const stdScrubHandlers = makeScrubHandlers(false);
    const relatedSourceTable = isMicroLesson ? 'micro_lessons' : 'book_audio_lessons';
    const relatedSourceId = audioLesson?.id && !String(audioLesson.id).startsWith('sim-') ? String(audioLesson.id) : null;
    const relatedSubKey = useMemoSubKey(isMicroLesson, audioLesson, currentTime, duration);
    const relatedCourseCode = audioLesson?.course_code || selectedBook?.course_code || '';
    const relatedChapterNum = isMicroLesson ? (audioLesson?.chapter_number || null) : null;

    return (
        <div className="ml-studio-viewport">
            {isLoadingLesson ? (
                <div className="ml-studio-loading-screen">
                    <i className="fas fa-circle-notch fa-spin"></i>
                    <span>{t('ml_loading_track', 'Loading synchronized lecture track...')}</span>
                </div>
            ) : !audioLesson ? (
                <div className="ml-studio-empty-card">
                    <div className="ml-empty-icon"><i className="fas fa-microphone-slash"></i></div>
                    <h2>{t('ml_audio_in_prod_title', 'Audio Lecture In Production')}</h2>
                    <p>{t('ml_audio_in_prod_desc', 'This section is scheduled for audio synthesis. You can read the textbook directly in the meantime.')}</p>
                    <button className="ml-btn-back-toc" onClick={onReturnToToc}>
                        <i className="fas fa-chevron-left"></i> {t('ml_return_syllabus', 'Return to Syllabus')}
                    </button>
                </div>
            ) : (
                <div className={`ml-studio-content-layout cinema ${isSidebarOpen ? 'has-desktop-sidebar' : 'sidebar-collapsed'} ${isMicroMobileYoutube ? 'is-micro-youtube' : ''}`}>
                    <div className={`ml-player-column ${isMicroMobileYoutube ? 'is-micro-youtube' : ''}`}>
                        <div
                            className="ml-cinema-stage" 
                            ref={cinemaContainerRef}
                            data-chrome-visible={isChromeVisible ? "true" : "false"}
                            data-is-playing={isSpeakingActive ? "true" : "false"}
                            data-has-notes={(activeBullets?.length || 0) > 0 ? "true" : "false"}
                            data-has-image={Boolean(activeImageAsset) ? "true" : "false"}
                            data-note-dwelling={Boolean(dwellingNote && !activeQuizData && !activeCardData) ? "true" : "false"}
                            data-dual-stage={isDualStage ? "true" : "false"}
                            data-has-quiz={Boolean(activeQuizData) ? "true" : "false"}
                            data-has-card={Boolean(!activeQuizData && activeCardData) ? "true" : "false"}
                            data-has-book={Boolean(!isMicroLesson && !activeQuizData && !activeCardData && activeBlockData && !isDualStage && !(activeDiagramAsset && activeImageAsset)) ? "true" : "false"}
                            data-is-micro={isMicroLesson ? "true" : "false"}
                            onClick={(e) => {
                                if (e.target.closest('.ml-quiz-card, button, a, input, select, textarea, [role="button"]')) return;
                                if (stage === 'studio') {
                                    e.stopPropagation();
                                    setIsChromeVisible(prev => {
                                        const next = !prev;
                                        if (next && isSpeakingActive) resetInactivityTimer();
                                        return next;
                                    });
                                }
                            }}
                        >
                            <div className={`ml-cinema-visual-frame ${isMicroLesson ? 'is-micro-cinema' : ''} ${!isMicroLesson && isTripleStage ? 'is-triple-stage' : ''} ${!isMicroLesson && isDualStage ? 'is-dual-stage' : ''} ${!isMicroLesson && !isDualStage && activeImageAsset ? 'is-single-image' : ''}`}>
                                {isMicroLesson ? (
                                    <MironMicroStage
                                        audioLesson={audioLesson}
                                        microStageState={microStageState}
                                        isSpeakingActive={isSpeakingActive}
                                        isAudioBuffering={isAudioBuffering}
                                        mironAvatarUrl={mironAvatarUrl}
                                        onMarkImageBroken={markImageBroken}
                                        t={t}
                                    />
                                ) : (
                                <>
                                {/* INTERACTIVE CHECKPOINT QUIZ (Keyed per cue time so multi-quiz tracks mount fresh) */}
                                {activeQuizData && (
                                    <MironQuizCard
                                        key={activeQuizCue?.time ?? 'quiz'}
                                        quizData={activeQuizData}
                                        onComplete={(result) => {
                                            if (onQuizComplete) onQuizComplete(activeQuizCue?.time, result);
                                            else resumeFromQuiz(activeQuizCue?.time);
                                        }}
                                    />
                                )}

                                {/* PRESENTATION BOOKEND (Intro Roadmap & Summary Recap) */}
                                {!activeQuizData && activeCardData && (
                                    <MironStageCard cardData={activeCardData} isPlaying={isPlaying} />
                                )}

                                {/* FULL A4 PAGE: Initial full-size textbook view before breakdown cue */}
                                {!activeQuizData && !activeCardData && activeBlockData && !isDualStage && (
                                    <BookPageCanvas
                                        blocks={activeBlockData.blocks}
                                        pageNumber={activeBlockData.page}
                                        pageOffset={selectedBook?.page_offset || 0}
                                        bookTitle={selectedBook?.title || 'Curriculum Book'}
                                        courseCode={selectedBook?.course_code || ''}
                                        prefix={activeBookPrefix}
                                        focusedBlockIndex={activeBlockData.blockIndex}
                                        isSpotlightActive={true}
                                        renderBlock={renderBookBlock}
                                        className="ml-live-book-stage"
                                    />
                                )}

                                {/* TIGHT EXCERPT CARD: Locked 794px virtual canvas clone (Hard-capped at 2 panes max) */}
                                {activeBlockData && isDualStage && !(activeDiagramAsset && activeImageAsset) && !activeQuizData && !activeCardData && (
                                    <div className="ml-stage-excerpt-pane">
                                        <div 
                                            className="ml-tight-scale-wrapper"
                                            style={{
                                                width: '794px',
                                                zoom: fitScale
                                            }}
                                        >
                                            <div 
                                                ref={excerptCardRef}
                                                className={`bpc-page-canvas page-canvas ml-tight-excerpt-card is-spotlight-active ${activeEngineClass}`.trim()}
                                            >
                                                <div className="bpc-block-target block-target-wrapper is-focused">
                                                    {renderBookBlock ? (
                                                        renderBookBlock(activeBlockData.blocks[activeBlockData.blockIndex], activeBlockData.blockIndex, {
                                                            bookTitle: selectedBook?.title,
                                                            courseCode: selectedBook?.course_code,
                                                            prefix: activeBookPrefix
                                                        })
                                                    ) : (
                                                        <div 
                                                            className="book-block type-paragraph"
                                                            dangerouslySetInnerHTML={{ __html: activeBlockData.blocks[activeBlockData.blockIndex]?.body || '' }} 
                                                        />
                                                    )}
                                                </div>
                                            </div>
                                        </div>
                                    </div>
                                )}

                                {/* PERSISTENT DIAGRAM PANE (Keyed cleanly per diagram to avoid SVG DOM leftovers) */}
                                {activeDiagramAsset && (!activeImageAsset || hasActiveNode || !activeBlockData) && !activeQuizData && !activeCardData && (
                                    <div className={`ml-stage-diagram-pane ${isDualStage && activeImageAsset ? 'is-docked' : 'is-hero'}`}>
                                        {activeDiagramAsset.asset_type === 'diagram_svg' ? (
                                            <div
                                                key={activeDiagramAsset.id || activeDiagramAsset.title || 'svg-diag'}
                                                className="ml-visual-card-svg"
                                                dangerouslySetInnerHTML={{ __html: activeDiagramAsset.content_payload }}
                                            />
                                        ) : (
                                            <div className="ml-visual-card-image">
                                                <img
                                                    src={proxyUrl(activeDiagramAsset.image_url)}
                                                    alt={activeDiagramAsset.title || 'Illustration'}
                                                    onError={() => markImageBroken(proxyUrl(activeDiagramAsset.image_url))}
                                                />
                                                <div className="ml-image-caption-pill">
                                                    <span>{activeDiagramAsset.title || 'Scene Concept'}</span>
                                                </div>
                                            </div>
                                        )}
                                    </div>
                                )}

                                {/* PERSISTENT SPECIMEN IMAGE PANE (Falls back to Node/Block if missing/broken) */}
                                {activeImageAsset && !activeQuizData && !activeCardData && (
                                    <div className="ml-stage-image-pane">
                                        <div className="ml-visual-card-image">
                                            <img
                                                src={proxyUrl(activeImageAsset.image_url)}
                                                alt={activeImageAsset.title || 'Supporting Specimen'}
                                                onError={() => markImageBroken(proxyUrl(activeImageAsset.image_url))}
                                            />
                                            <div className="ml-image-caption-pill">
                                                <span>{activeImageAsset.title || 'Scene Concept'}</span>
                                            </div>
                                        </div>
                                    </div>
                                )}

                                {/* DEFAULT SOUNDWAVE STAGE (Last resort when no visuals, cards, or blocks are active) */}
                                {!activeQuizData && !activeCardData && !activeBlockData && !activeDiagramAsset && !activeImageAsset && (
                                    <div className="ml-default-soundwave-stage">
                                        <div className="ml-soundwave-ambient-glow"></div>
                                        <div className="ml-soundwave-avatar-wrapper">
                                            <img src={mironAvatarUrl} alt="Miron" className={isSpeakingActive ? 'pulsing' : ''} />
                                            <div className="ml-soundwave-circle c1"></div>
                                            <div className="ml-soundwave-circle c2"></div>
                                        </div>
                                        <h3 className="ml-soundwave-topic">{selectedSection?.title}</h3>
                                        <p className="ml-soundwave-sub">
                                            {isAudioBuffering ? t('ml_buffering_audio', 'Buffering Miron audio...') : t('ml_listening', 'Listening to Miron explanation...')}
                                        </p>
                                    </div>
                                )}
                                </>
                                )}
                            </div>

                                                        {/* Phase 1: Main-Stage Spotlight Note (Makes room on stage, then physically takes off to dock) */}
                            {dwellingNote && !activeQuizData && !activeCardData && (() => {
                                const { glyph, content } = parseBulletItem(dwellingNote.text);
                                const staticSpotlight = (
                                    <div className="ml-stage-spotlight-slot">
                                        <div
                                            className="ml-stage-spotlight-card"
                                            onClick={(e) => { e.stopPropagation(); dockDwellingNote?.(); }}
                                        >
                                            <div className="ml-spotlight-badge-row">
                                                <span className="ml-spotlight-eyebrow">
                                                    <i className="fas fa-bolt"></i> {t('ml_key_takeaway', 'KEY TAKEAWAY')}
                                                </span>
                                                <span className="ml-spotlight-index">#{dwellingNote.index + 1}</span>
                                            </div>
                                            <div className="ml-spotlight-body">
                                                <span className={`ml-studio-bullet-glyph ${/^\d/.test(glyph) ? 'is-number' : ''}`}>{glyph}</span>
                                                <span className="ml-spotlight-text">{content}</span>
                                            </div>
                                        </div>
                                    </div>
                                );
                                return (
                                    <MironMotionBoundary fallback={staticSpotlight}>
                                        <div className="ml-stage-spotlight-slot">
                                            <MotionDiv
                                                ref={spotlightCardRef}
                                                key={dwellingNote.key}
                                                {...mProps(SPOTLIGHT_MOTION_PROPS)}
                                                className="ml-stage-spotlight-card"
                                                onClick={(e) => {
                                                    e.stopPropagation();
                                                    dockDwellingNote?.();
                                                }}
                                                title={t('ml_tap_dock_note', 'Tap to dock note')}
                                            >
                                                <div className="ml-spotlight-badge-row">
                                                    <span className="ml-spotlight-eyebrow">
                                                        <i className="fas fa-bolt"></i> {t('ml_key_takeaway', 'KEY TAKEAWAY')}
                                                    </span>
                                                    <span className="ml-spotlight-index">#{dwellingNote.index + 1}</span>
                                                </div>
                                                <div className="ml-spotlight-body">
                                                    <span className={`ml-studio-bullet-glyph ${/^\d/.test(glyph) ? 'is-number' : ''}`}>
                                                        {glyph}
                                                    </span>
                                                    <span className="ml-spotlight-text">{content}</span>
                                                </div>
                                            </MotionDiv>
                                        </div>
                                    </MironMotionBoundary>
                                );
                            })()}
{/* Subtle Desktop Stage Indicator Chip */}
                            {stageModeBadge && !isMicroLesson && (
                                <div className="ml-stage-mode-chip">
                                    <i className={`fas fa-${stageModeBadge.icon}`}></i>
                                    <span>{stageModeBadge.label}</span>
                                </div>
                            )}
                            {/* Persistent Top-Right HUD Controls (Ask Miron + Always-Accessible List) */}
                            {isMicroMobileYoutube && (
                                <>
                                    {showKaraoke && (
                                        <div className="ml-yt-caption-overlay">
                                            <div className="ml-karaoke-stream">
                                                {showBridgeCaption ? (
                                                    <span className="ml-karaoke-word active">{bridgeCaption}</span>
                                                ) : (
                                                    karaokeData.sentenceSnippet.map((wObj) => {
                                                        const isActiveWord = wObj.globalIdx === karaokeData.activeWordIdx;
                                                        return (
                                                            <span key={wObj.globalIdx} className={`ml-karaoke-word ${isActiveWord ? 'active' : ''}`}>
                                                                {wObj.word}{' '}
                                                            </span>
                                                        );
                                                    })
                                                )}
                                            </div>
                                        </div>
                                    )}

                                    <div
                                        className={`ml-yt-overlay ${(!isSpeakingActive || isChromeVisible) ? 'is-visible' : ''}`}
                                        onClick={(e) => {
                                            if (e.target.closest('button')) return;
                                            e.stopPropagation();
                                            setIsChromeVisible(prev => {
                                                const next = !prev;
                                                if (next && isSpeakingActive) resetInactivityTimer();
                                                return next;
                                            });
                                        }}
                                    >
                                        <div className="ml-yt-overlay-top">
                                            <button
                                                type="button"
                                                className={`ml-yt-pill-btn ${ccEnabled ? 'active' : ''}`}
                                                onClick={(e) => { e.stopPropagation(); setCcEnabled(prev => !prev); resetInactivityTimer(); }}
                                                title={t('ml_toggle_cc', 'Toggle Live Captions')}
                                            >
                                                CC
                                            </button>
                                            <button
                                                type="button"
                                                className="ml-yt-pill-btn"
                                                onClick={(e) => { e.stopPropagation(); handleCycleSpeed(); resetInactivityTimer(); }}
                                                title={t('ml_playback_speed', 'Playback Speed')}
                                            >
                                                {playbackRate}x
                                            </button>
                                        </div>

                                        <div className="ml-yt-overlay-center">
                                            <button
                                                type="button"
                                                className="ml-yt-icon-btn"
                                                onClick={(e) => { e.stopPropagation(); onStepSection && onStepSection(-1); resetInactivityTimer(); }}
                                                disabled={activeSectionIndex <= 0}
                                            >
                                                <i className="fas fa-backward-step"></i>
                                            </button>
                                            <button
                                                type="button"
                                                className="ml-yt-icon-btn is-skip"
                                                onClick={(e) => { e.stopPropagation(); handleSkip(-10); resetInactivityTimer(); }}
                                            >
                                                <i className="fas fa-rotate-left"></i>
                                                <span className="ml-skip-label">10</span>
                                            </button>
                                            <button
                                                type="button"
                                                className="ml-yt-play-btn"
                                                onClick={(e) => {
                                                    e.stopPropagation();
                                                    if (isStudioBridging && onSkipBridge) onSkipBridge();
                                                    else handleTogglePlay();
                                                    resetInactivityTimer();
                                                }}
                                            >
                                                <i className={`fas fa-${isPlaying ? 'pause' : 'play'}`}></i>
                                            </button>
                                            <button
                                                type="button"
                                                className="ml-yt-icon-btn is-skip"
                                                onClick={(e) => { e.stopPropagation(); handleSkip(10); resetInactivityTimer(); }}
                                            >
                                                <i className="fas fa-rotate-right"></i>
                                                <span className="ml-skip-label">10</span>
                                            </button>
                                            <button
                                                type="button"
                                                className="ml-yt-icon-btn"
                                                onClick={(e) => { e.stopPropagation(); onStepSection && onStepSection(1); resetInactivityTimer(); }}
                                                disabled={activeSectionIndex >= effectiveSections.length - 1}
                                            >
                                                <i className="fas fa-forward-step"></i>
                                            </button>
                                        </div>

                                        <div className="ml-yt-overlay-bottom">
                                            <span className="ml-yt-time-chip">
                                                {formatTime(displayCurrentTime)} <span>/ {formatTime(duration)}</span>
                                            </span>
                                            {onToggleMicroLandscape && (
                                                <button
                                                    type="button"
                                                    className="ml-yt-fs-btn"
                                                    onClick={(e) => { e.stopPropagation(); onToggleMicroLandscape(); resetInactivityTimer(); }}
                                                    title={isMicroLandscape ? t('ml_exit_fullscreen', 'Exit Fullscreen') : t('ml_fullscreen_landscape', 'Fullscreen Landscape')}
                                                >
                                                    <i className={`fas fa-${isMicroLandscape ? 'compress' : 'expand'}`}></i>
                                                </button>
                                            )}
                                        </div>
                                    </div>

                                    {autoplayCountdown && (
                                        <div className="ml-autoplay-overlay" onClick={(e) => e.stopPropagation()}>
                                            <div className="ml-autoplay-card">
                                                <span className="ml-autoplay-eyebrow">
                                                    <i className="fas fa-forward-step"></i> {t('ml_up_next_in', 'UP NEXT IN {s}S').replace('{s}', String(autoplayCountdown.secondsLeft))}
                                                </span>
                                                <h4 className="ml-autoplay-title">{autoplayCountdown.title}</h4>
                                                <div className="ml-autoplay-actions">
                                                    <button type="button" className="ml-autoplay-btn is-cancel" onClick={onCancelAutoplay}>
                                                        {t('common_cancel', 'Cancel')}
                                                    </button>
                                                    <button type="button" className="ml-autoplay-btn is-play" onClick={onPlayAutoplayNow}>
                                                        <i className="fas fa-play"></i> {t('ml_play_now', 'Play Now')}
                                                    </button>
                                                </div>
                                            </div>
                                        </div>
                                    )}

                                    <div
                                        className={`ml-yt-edge-scrub ${isAudioBuffering ? 'is-buffering' : ''} ${dragScrubPct !== null ? 'is-dragging' : ''}`}
                                        ref={progressBarRef}
                                        {...edgeScrubHandlers}
                                        title={t('ml_seek_section', 'Seek')}
                                    >
                                        <div className="ml-yt-edge-track">
                                            <div className="ml-yt-edge-fill" style={{ width: `${displayScrubPct}%` }}></div>
                                        </div>
                                        <span className="ml-yt-edge-thumb" style={{ left: `${displayScrubPct}%` }}></span>
                                    </div>
                                </>
                            )}

                            {!isMicroMobileYoutube && !activeQuizData && ((!isMicroLesson && onOpenLiveQA) || effectiveSections.length > 0) && (
                                <div className={`ml-stage-hud-actions ${!isChromeVisible ? 'is-chrome-hidden' : ''}`}>
                                    {effectiveSections.length > 0 && (
                                        <button
                                            type="button"
                                            className={`ml-hud-outline-btn ${isOutlineOpen ? 'active' : ''}`}
                                            onClick={(e) => {
                                                e.stopPropagation();
                                                if (isDesktopViewport) {
                                                    setIsSidebarOpen?.(true);
                                                    setDesktopSidebarTab?.('outline');
                                                } else {
                                                    setIsOutlineOpen?.(prev => !prev);
                                                }
                                            }}
                                            title={t('ml_chapter_outline', 'Chapter List & Progress')}
                                        >
                                            <i className="fas fa-list-ul"></i>
                                        </button>
                                    )}
                                    {!isMicroLesson && onOpenLiveQA && (
                                        <button
                                            type="button"
                                            className="ml-ask-miron-hud-btn is-in-cluster"
                                            onClick={(e) => {
                                                e.stopPropagation();
                                                onOpenLiveQA();
                                            }}
                                            title={t('ml_pause_ask_miron', 'Pause & Ask Miron')}
                                        >
                                            <span className="ml-ask-miron-pulse"></span>
                                            <i className="fas fa-hand-paper"></i>
                                            <span>{t('ask_miron', 'Ask Miron')}</span>
                                        </button>
                                    )}
                                </div>
                            )}

                            {/* Stationary 1-Line Live Karaoke Subtitles Pill */}
                            {!isMicroMobileYoutube && showKaraoke && (
                                <div
                                    className={`ml-karaoke-float ${!isChromeVisible ? 'is-docked-low' : ''} ${(activeBullets?.length || 0) > 0 && !isNotesCollapsed ? 'above-notes' : ''}`}
                                >
                                    <div className="ml-karaoke-stream">
                                        {showBridgeCaption ? (
                                            <span className="ml-karaoke-word active">{bridgeCaption}</span>
                                        ) : (
                                            karaokeData.sentenceSnippet.map((wObj) => {
                                                const isActiveWord = wObj.globalIdx === karaokeData.activeWordIdx;
                                                return (
                                                    <span key={wObj.globalIdx} className={`ml-karaoke-word ${isActiveWord ? 'active' : ''}`}>
                                                        {wObj.word}{' '}
                                                    </span>
                                                );
                                            })
                                        )}
                                    </div>
                                </div>
                            )}

                            {/* Mobile In-Place Live Takeaway Card (< 1024px Only; Desktop uses Right Sidebar) */}
                            {!isDesktopViewport && (dockedBullets?.length || 0) > 0 && !activeQuizData && !activeCardData && (() => {
                                const latestItem = dockedBullets[dockedBullets.length - 1];
                                const { glyph, content } = parseBulletItem(latestItem.text);
                                const isSlimTarget = !isNotesCollapsed && !isMobileNotesExpanded && Boolean(justLandedNoteKey);
                                const isChipTarget = isNotesCollapsed && Boolean(justLandedNoteKey);
                                const staticMobileFallback = (
                                    <div className="ml-mobile-note-bar" ref={notesDeckRef} onClick={(e) => { e.stopPropagation(); resetInactivityTimer(); }}>
                                        <div className="ml-mobile-note-pill" onClick={() => setIsMobileNotesExpanded(true)}>
                                            <div className="ml-mobile-note-content">
                                                <span className={`ml-studio-bullet-glyph ${/^\d/.test(glyph) ? 'is-number' : ''}`}>{glyph}</span>
                                                <span className="ml-mobile-note-text">{content}</span>
                                            </div>
                                        </div>
                                    </div>
                                );
                                return (
                                    <MironMotionBoundary fallback={staticMobileFallback}>
                                        <div
                                            className={`ml-mobile-note-bar ${isNotesCollapsed ? 'is-minimized' : ''}`}
                                            ref={notesDeckRef}
                                            onClick={(e) => { e.stopPropagation(); resetInactivityTimer(); }}
                                        >
                                            {isNotesCollapsed ? (
                                                <MotionButton
                                                    type="button"
                                                    data-note-target="mobile-chip"
                                                    className={`ml-mobile-note-chip ${justLandedNoteKey ? 'is-just-landed' : ''}`}
                                                    onClick={() => setIsNotesCollapsed(false)}
                                                    title={t('ml_show_takeaway', 'Show Live Takeaway')}
                                                >
                                                    <i className="fas fa-bolt"></i>
                                                    <span>{dockedBullets.length}</span>
                                                </MotionButton>
                                            ) : isMobileNotesExpanded ? (
                                                <div className="ml-mobile-note-pill is-expanded">
                                                    <div
                                                        className="ml-mobile-note-expanded-head"
                                                        onClick={() => setIsMobileNotesExpanded(false)}
                                                    >
                                                        <span className="ml-studio-notes-badge">
                                                            <i className="fas fa-bolt"></i> {t('ml_core_takeaways', 'CORE TAKEAWAYS ({n})').replace('{n}', String(dockedBullets.length))}
                                                        </span>
                                                        <div className="ml-mobile-note-actions">
                                                            <span className="ml-mobile-note-count" title={t('ml_collapse_takeaways', 'Collapse Takeaways')}>
                                                                <i className="fas fa-chevron-down"></i>
                                                            </span>
                                                            <button
                                                                type="button"
                                                                className="ml-mobile-note-min-btn"
                                                                onClick={(e) => { e.stopPropagation(); setIsMobileNotesExpanded(false); setIsNotesCollapsed(true); }}
                                                                title={t('ml_minimize_pill', 'Minimize Takeaway Pill')}
                                                            >
                                                                <i className="fas fa-minus"></i>
                                                            </button>
                                                        </div>
                                                    </div>
                                                    <div className="ml-mobile-note-expanded-list" ref={mobileExpandedListRef}>
                                                        {dockedBullets.map((bItem) => {
                                                            const item = parseBulletItem(bItem.text);
                                                            const isLanded = justLandedNoteKey === bItem.key;
                                                            const isFlyingHere = inFlightNote?.key === bItem.key;
                                                            return (
                                                                <div
                                                                    key={bItem.key}
                                                                    data-note-target={`card:${bItem.key}`}
                                                                    style={isFlyingHere ? { opacity: 0 } : undefined}
                                                                    className={`ml-mobile-note-expanded-row ${isLanded ? 'is-just-landed' : ''}`}
                                                                >
                                                                    <span className={`ml-studio-bullet-glyph ${/^\d/.test(item.glyph) ? 'is-number' : ''}`}>
                                                                        {item.glyph}
                                                                    </span>
                                                                    <span className="ml-mobile-note-text">{item.content}</span>
                                                                </div>
                                                            );
                                                        })}
                                                    </div>
                                                </div>
                                            ) : (
                                                <div
                                                    data-note-target="mobile-slim-pill"
                                                    className={`ml-mobile-note-pill ${justLandedNoteKey ? 'is-just-landed' : ''}`}
                                                    onClick={() => setIsMobileNotesExpanded(true)}
                                                >
                                                    <div className="ml-mobile-note-content" key={latestItem.key}>
                                                        <span className={`ml-studio-bullet-glyph ${/^\d/.test(glyph) ? 'is-number' : ''}`}>
                                                            {glyph}
                                                        </span>
                                                        <span className="ml-mobile-note-text">{content}</span>
                                                    </div>
                                                    <div className="ml-mobile-note-actions">
                                                        <span className="ml-mobile-note-count" title={t('ml_expand_takeaways', 'Expand All Takeaways')}>
                                                            <i className="fas fa-bolt"></i> {dockedBullets.length}
                                                            <i className="fas fa-chevron-up"></i>
                                                        </span>
                                                        <button
                                                            type="button"
                                                            className="ml-mobile-note-min-btn"
                                                            onClick={(e) => { e.stopPropagation(); setIsNotesCollapsed(true); }}
                                                            title={t('ml_minimize_pill', 'Minimize Takeaway Pill')}
                                                        >
                                                            <i className="fas fa-minus"></i>
                                                        </button>
                                                    </div>
                                                </div>
                                            )}
                                        </div>
                                    </MironMotionBoundary>
                                );
                            })()}
                        </div>

                    {/* BOTTOM TRANSPORT: OPTION A TWO-TIER STUDIO SCRUBBER (Hidden in mobile YouTube micro mode) */}
                    {!isMicroMobileYoutube && (
                    <div 
                        className={`ml-transport-bar ${!isChromeVisible ? 'is-hidden' : ''}`}
                        onClick={(e) => { e.stopPropagation(); resetInactivityTimer(); }}
                    >
                        {/* Tier 1: Script-Defined Section Rail + Outline Trigger */}
                        {effectiveSections.length > 0 && (
                            <div className="ml-section-rail-row">
                                <div className="ml-section-rail" ref={railRef}>
                                    {effectiveSections.map((sec, idx) => {
                                        const isActive = idx === activeSectionIndex;
                                        const isDone = idx < activeSectionIndex || (sec.lessonId && completedLessonIds.has(sec.lessonId));
                                        return (
                                            <button
                                                key={sec.key || idx}
                                                type="button"
                                                className={`ml-section-pill ${isActive ? 'active' : ''} ${isDone ? 'is-done' : ''}`}
                                                onClick={() => {
                                                    if (sec.manifestRef) handleJumpToSection(sec.manifestRef);
                                                    else if (onSelectSectionItem) onSelectSectionItem(sec);
                                                }}
                                                title={`${sec.sectionTag ? sec.sectionTag + ' • ' : ''}${sec.title}`}
                                            >
                                                {isDone && !isActive && <i className="fas fa-check ml-sec-check"></i>}
                                                <span className="ml-sec-pill-tag">{sec.sectionTag || t('ml_part_n', 'Part {n}').replace('{n}', String(idx + 1))}</span>
                                                <span className="ml-sec-pill-title">{sec.title}</span>
                                            </button>
                                        );
                                    })}
                                </div>

                            </div>
                        )}

                        {/* Tier 2: Full-Width Precision Scrubber with Quiz Checkpoints */}
                        <div className="ml-scrub-row">
                            <span className="ml-scrub-time">{formatTime(displayCurrentTime)}</span>
                            <div
                                className={`ml-scrub-track ${isAudioBuffering ? 'is-buffering' : ''} ${dragScrubPct !== null ? 'is-dragging' : ''}`}
                                ref={progressBarRef}
                                {...stdScrubHandlers}
                                title={isAudioBuffering ? t('common_loading', 'Loading audio...') : t('ml_seek_section', 'Seek within current section')}
                            >
                                <div className="ml-scrub-fill" style={{ width: `${displayScrubPct}%` }}></div>
                                {quizMarkers.map((qm, qIdx) => (
                                    <span
                                        key={qIdx}
                                        className={`ml-quiz-marker ${qm.completed ? 'is-completed' : ''}`}
                                        style={{ left: `${qm.pct}%` }}
                                        title={`${t('ml_checkpoint_quiz', 'Checkpoint Quiz')} (${formatTime(qm.time)})`}
                                    ></span>
                                ))}
                            </div>
                            <span className="ml-scrub-time is-end">{formatTime(duration)}</span>
                        </div>

                        {/* Tier 3: Mathematically Centered Controls */}
                        <div className="ml-transport-row">
                            <div className="ml-left-actions" style={{ gap: '6px' }}>
                                <button
                                    type="button"
                                    className={`ml-cc-btn ${ccEnabled ? 'active' : ''}`}
                                    onClick={() => setCcEnabled(prev => !prev)}
                                    title={t('ml_toggle_cc', 'Toggle Live Captions (C)')}
                                >
                                    CC
                                </button>
                                {/* Spotlight toggle removed per UX simplification */}
                            </div>

                            <div className="ml-center-playback-actions">
                                <button
                                    type="button"
                                    className="ml-section-step-btn"
                                    onClick={() => onStepSection && onStepSection(-1)}
                                    disabled={activeSectionIndex <= 0}
                                    title={t('ml_prev_section', 'Previous Section')}
                                >
                                    <i className="fas fa-backward-step"></i>
                                </button>

                                <button className="ml-skip-btn" onClick={() => handleSkip(-10)} title={t('ml_rewind_10', 'Rewind 10s (←)')}>
                                    <i className="fas fa-rotate-left"></i>
                                    <span className="ml-skip-label">10</span>
                                </button>

                                <button
                                    className="ml-main-play-btn"
                                    onClick={() => {
                                        if (isStudioBridging && onSkipBridge) onSkipBridge();
                                        else handleTogglePlay();
                                    }}
                                    title={isStudioBridging ? t('ml_resume_immediately', 'Resume Lesson Immediately') : t('ml_play_pause', 'Play / Pause (Space)')}
                                >
                                    <i className={`fas fa-${isPlaying ? 'pause' : 'play'}`}></i>
                                </button>

                                <button className="ml-skip-btn" onClick={() => handleSkip(10)} title={t('ml_forward_10', 'Forward 10s (→)')}>
                                    <i className="fas fa-rotate-right"></i>
                                    <span className="ml-skip-label">10</span>
                                </button>

                                <button
                                    type="button"
                                    className="ml-section-step-btn"
                                    onClick={() => onStepSection && onStepSection(1)}
                                    disabled={activeSectionIndex >= effectiveSections.length - 1}
                                    title={t('ml_next_section', 'Next Section')}
                                >
                                    <i className="fas fa-forward-step"></i>
                                </button>
                            </div>

                            <div className="ml-right-actions">
                                <button className="ml-speed-btn" onClick={handleCycleSpeed} title={t('ml_playback_speed', 'Playback Speed')}>
                                    <span>{playbackRate}x</span>
                                </button>
                            </div>
                        </div>
                    </div>
                    )}

                    {isMicroMobileYoutube && (
                        <div className="ml-micro-yt-scroll" onClick={(e) => e.stopPropagation()}>
                            {isMicroLandscape && (
                                <div className="ml-micro-ls-dock-head">
                                    <span className="ml-micro-ls-dock-title">
                                        {audioLesson?.section_title || selectedSection?.title}
                                    </span>
                                    <button
                                        type="button"
                                        className="ml-micro-ls-exit-btn"
                                        onClick={() => onToggleMicroLandscape?.()}
                                        title={t('ml_exit_fullscreen', 'Exit Fullscreen')}
                                    >
                                        <i className="fas fa-compress"></i>
                                    </button>
                                </div>
                            )}
                            <MironRelatedFeed
                                sourceTable={relatedSourceTable}
                                sourceId={relatedSourceId}
                                subKey={relatedSubKey}
                                courseCode={relatedCourseCode}
                                chapterNum={relatedChapterNum}
                                variant={isMicroLandscape ? 'sidebar' : 'mobile'}
                                onSelectItem={onSelectRelatedItem}
                                onUpNextResolved={onUpNextResolved}
                                t={t}
                            />
                        </div>
                    )}
                    </div>

                    {/* DESKTOP STUDIO SIDEBAR (>= 1024px): LIVE TAKEAWAYS & OUTLINE */}
                    {isDesktopViewport && isSidebarOpen && (
                        <aside className="ml-desktop-sidebar" onClick={(e) => e.stopPropagation()}>
                            <div className="ml-sidebar-header">
                                <div className="ml-sidebar-tabs">
                                    <button
                                        type="button"
                                        className={`ml-sidebar-tab ${desktopSidebarTab === 'related' ? 'active' : ''}`}
                                        onClick={() => {
                                            userPinnedOutlineRef.current = true;
                                            setDesktopSidebarTab?.('related');
                                        }}
                                    >
                                        <i className="fas fa-sparkles"></i>
                                        <span>{t('ml_tab_related', 'Related')}</span>
                                    </button>
                                    {(!isMicroLesson || dockedBullets.length > 0) && (
                                        <button
                                            type="button"
                                            data-note-target={desktopSidebarTab === 'outline' ? 'desktop-outline-tab' : undefined}
                                            className={`ml-sidebar-tab ${desktopSidebarTab === 'notes' ? 'active' : ''} ${desktopSidebarTab === 'outline' && justLandedNoteKey ? 'is-receiving-note' : ''}`}
                                            onClick={() => {
                                                userPinnedOutlineRef.current = false;
                                                setDesktopSidebarTab?.('notes');
                                            }}
                                        >
                                            <i className="fas fa-bolt"></i>
                                            <span>{t('ml_tab_takeaways', 'Notes')}</span>
                                            {dockedBullets.length > 0 && (
                                                <span className="ml-sidebar-tab-badge">{dockedBullets.length}</span>
                                            )}
                                        </button>
                                    )}
                                    <button
                                        type="button"
                                        className={`ml-sidebar-tab ${desktopSidebarTab === 'outline' ? 'active' : ''}`}
                                        onClick={() => {
                                            userPinnedOutlineRef.current = true;
                                            setDesktopSidebarTab?.('outline');
                                        }}
                                    >
                                        <i className="fas fa-list-ul"></i>
                                        <span>{t('ml_tab_outline', 'Outline')}</span>
                                        <span className="ml-sidebar-tab-count">{effectiveSections.length}</span>
                                    </button>
                                </div>
                                {setIsSidebarOpen && (
                                    <button
                                        type="button"
                                        className="ml-sidebar-collapse-btn"
                                        onClick={() => setIsSidebarOpen(false)}
                                        title={t('ml_collapse_cinema', 'Collapse Panel for Fullscreen Cinema')}
                                    >
                                        <i className="fas fa-angles-right"></i>
                                    </button>
                                )}
                            </div>

                            {desktopSidebarTab === 'related' ? (
                                <div className="ml-sidebar-body">
                                    <MironRelatedFeed
                                        sourceTable={relatedSourceTable}
                                        sourceId={relatedSourceId}
                                        subKey={relatedSubKey}
                                        courseCode={relatedCourseCode}
                                        chapterNum={relatedChapterNum}
                                        variant="sidebar"
                                        onSelectItem={onSelectRelatedItem}
                                        onUpNextResolved={onUpNextResolved}
                                        t={t}
                                    />
                                </div>
                            ) : desktopSidebarTab === 'notes' ? (
                                <div className="ml-sidebar-body" ref={desktopNotesRef}>
                                    <div className="ml-sidebar-now-card">
                                        <div className="ml-sidebar-now-top">
                                            <span className="ml-sidebar-now-eyebrow">
                                                <i className="fas fa-wave-square"></i> {t('ml_now_explaining', 'NOW EXPLAINING')}
                                            </span>
                                            {activeNodeCue?.target && (
                                                <span className="ml-sidebar-focus-chip">
                                                    {activeNodeCue.target.replace(/[-_]/g, ' ')}
                                                </span>
                                            )}
                                        </div>
                                        <div className="ml-sidebar-now-title">
                                            {effectiveSections[activeSectionIndex]?.sectionTag ? `${effectiveSections[activeSectionIndex].sectionTag} • ` : ''}
                                            {effectiveSections[activeSectionIndex]?.title || selectedSection?.title}
                                        </div>
                                    </div>

                                    {dockedBullets.length > 0 ? (
                                        <MironMotionBoundary
                                            fallback={
                                                <div className="ml-sidebar-bullets-list">
                                                    {dockedBullets.map((bItem) => {
                                                        const { glyph, content } = parseBulletItem(bItem.text);
                                                        return (
                                                            <div key={bItem.key} className="ml-sidebar-bullet-card">
                                                                <span className={`ml-studio-bullet-glyph ${/^\d/.test(glyph) ? 'is-number' : ''}`}>{glyph}</span>
                                                                <span className="ml-studio-bullet-text">{content}</span>
                                                            </div>
                                                        );
                                                    })}
                                                </div>
                                            }
                                        >
                                            <div className="ml-sidebar-bullets-list">
                                                {dockedBullets.map((bItem) => {
                                                    const { glyph, content } = parseBulletItem(bItem.text);
                                                    const isLanded = justLandedNoteKey === bItem.key;
                                                    const isFlyingHere = inFlightNote?.key === bItem.key;
                                                    return (
                                                        <MotionDiv
                                                            key={bItem.key}
                                                            data-note-target={`card:${bItem.key}`}
                                                            style={isFlyingHere ? { opacity: 0 } : undefined}
                                                            {...mProps({
                                                                layout: 'position',
                                                                transition: { type: 'spring', stiffness: 320, damping: 28 }
                                                            })}
                                                            className={`ml-sidebar-bullet-card ${isLanded ? 'is-just-landed' : ''}`}
                                                        >
                                                            <span className={`ml-studio-bullet-glyph ${/^\d/.test(glyph) ? 'is-number' : ''}`}>
                                                                {glyph}
                                                            </span>
                                                            <span className="ml-studio-bullet-text">{content}</span>
                                                        </MotionDiv>
                                                    );
                                                })}
                                            </div>
                                        </MironMotionBoundary>
                                    ) : (
                                        <div className="ml-sidebar-empty">
                                            <div className="ml-sidebar-empty-icon">
                                                <i className="fas fa-bolt"></i>
                                            </div>
                                            <h4>{dwellingNote ? t('ml_takeaway_on_stage', 'Takeaway On Stage') : t('ml_live_takeaways', 'Live Key Takeaways')}</h4>
                                            <p>
                                                {dwellingNote
                                                    ? t('ml_takeaway_gliding', 'Watch the main stage — this takeaway will glide over and dock here momentarily.')
                                                    : t('ml_takeaways_empty', 'Core concepts, definitions, and exam-ready points will stream onto the stage and dock here as Miron teaches.')}
                                            </p>
                                            <button
                                                type="button"
                                                className="ml-sidebar-empty-btn"
                                                onClick={() => {
                                                    userPinnedOutlineRef.current = true;
                                                    setDesktopSidebarTab?.('outline');
                                                }}
                                            >
                                                <i className="fas fa-list-ul"></i> {t('ml_browse_outline', 'Browse Chapter Outline')}
                                            </button>
                                        </div>
                                    )}
                                </div>
                            ) : (
                                <div className="ml-sidebar-body">
                                    <div className="ml-sidebar-outline-head">
                                        <span className="ml-outline-eyebrow">{t('ml_chapter_syllabus', 'CHAPTER SYLLABUS')}</span>
                                        <h4 className="ml-sidebar-outline-title">{activeChapterTitle || selectedBook?.title}</h4>
                                    </div>
                                    <div className="ml-sidebar-outline-list">
                                        {effectiveSections.map((sec, idx) => {
                                            const isActive = idx === activeSectionIndex;
                                            const secPct = getOutlineSecPct(sec, isActive);
                                            const isDone = !isActive && secPct >= 100;
                                            const depthCls = isMicroLesson ? '' : getOutlineDepthClass(sec.sectionTag);
                                            return (
                                                <button
                                                    key={sec.key || idx}
                                                    type="button"
                                                    className={`ml-outline-item ${depthCls} ${isActive ? 'active' : ''} ${isDone ? 'is-done' : ''}`}
                                                    onClick={() => {
                                                        if (sec.manifestRef) handleJumpToSection(sec.manifestRef);
                                                        else if (onSelectSectionItem) onSelectSectionItem(sec);
                                                    }}
                                                >
                                                    <div className="ml-outline-item-top">
                                                        <div className="ml-outline-item-left">
                                                            <span className={`ml-outline-status-dot ${isActive ? 'is-playing' : isDone ? 'is-done' : ''}`}>
                                                                {isActive ? <i className="fas fa-volume-high"></i> : isDone ? <i className="fas fa-check"></i> : (idx + 1)}
                                                            </span>
                                                            <div className="ml-outline-item-text">
                                                                <div className="ml-outline-tag-row">
                                                                    {sec.sectionTag && <span className="ml-outline-sec-tag">{sec.sectionTag}</span>}
                                                                    {isActive && <span className="ml-outline-now-pill">{t('ml_now_playing', 'Now')}</span>}
                                                                </div>
                                                                <span className="ml-outline-sec-name">{sec.title}</span>
                                                            </div>
                                                        </div>
                                                        <span className="ml-outline-duration">{formatTime(sec.duration)}</span>
                                                    </div>
                                                    {(secPct > 0 || isActive) && (
                                                        <div className="ml-outline-progress-track">
                                                            <div
                                                                className={`ml-outline-progress-fill ${isDone ? 'is-done' : ''}`}
                                                                style={{ width: `${secPct}%` }}
                                                            ></div>
                                                        </div>
                                                    )}
                                                </button>
                                            );
                                        })}
                                    </div>
                                </div>
                            )}
                        </aside>
                    )}
                    {/* SLIDE-UP CHAPTER OUTLINE SHEET */}
                    <MironPortalFlightCard
                        flight={inFlightNote}
                        enableMotion={enableMotion}
                        isLightTheme={Boolean(overlayRef?.current?.closest('.theme-light') || (typeof document !== 'undefined' && document.body.classList.contains('theme-light')))}
                        onDone={completeInFlightNote}
                        parseBulletItem={parseBulletItem}
                    />
                    {isOutlineOpen && (
                        <div className="ml-outline-backdrop" onClick={() => setIsOutlineOpen && setIsOutlineOpen(false)}>
                            <div className="ml-outline-sheet" onClick={(e) => e.stopPropagation()}>
                                <div className="ml-outline-header">
                                    <div>
                                        <span className="ml-outline-eyebrow">{t('ml_chapter_sections', 'CHAPTER SECTIONS')}</span>
                                        <h3 className="ml-outline-title">{activeChapterTitle || selectedBook?.title}</h3>
                                    </div>
                                    <button
                                        type="button"
                                        className="ml-outline-close"
                                        onClick={() => setIsOutlineOpen && setIsOutlineOpen(false)}
                                    >
                                        <i className="fas fa-times"></i>
                                    </button>
                                </div>
                                <div className="ml-outline-list" ref={outlineListRef}>
                                    {effectiveSections.map((sec, idx) => {
                                        const isActive = idx === activeSectionIndex;
                                        const secPct = getOutlineSecPct(sec, isActive);
                                        const isDone = !isActive && secPct >= 100;
                                        const depthCls = isMicroLesson ? '' : getOutlineDepthClass(sec.sectionTag);
                                        return (
                                            <button
                                                key={sec.key || idx}
                                                type="button"
                                                className={`ml-outline-item ${depthCls} ${isActive ? 'active' : ''} ${isDone ? 'is-done' : ''}`}
                                                onClick={() => {
                                                    if (sec.manifestRef) handleJumpToSection(sec.manifestRef);
                                                    else if (onSelectSectionItem) onSelectSectionItem(sec);
                                                }}
                                            >
                                                <div className="ml-outline-item-top">
                                                    <div className="ml-outline-item-left">
                                                        <span className={`ml-outline-status-dot ${isActive ? 'is-playing' : isDone ? 'is-done' : ''}`}>
                                                            {isActive ? <i className="fas fa-volume-high"></i> : isDone ? <i className="fas fa-check"></i> : (idx + 1)}
                                                        </span>
                                                        <div className="ml-outline-item-text">
                                                            <div className="ml-outline-tag-row">
                                                                {sec.sectionTag && <span className="ml-outline-sec-tag">{sec.sectionTag}</span>}
                                                                {isActive && <span className="ml-outline-now-pill">{t('ml_now_playing', 'Now')}</span>}
                                                            </div>
                                                            <span className="ml-outline-sec-name">{sec.title}</span>
                                                        </div>
                                                    </div>
                                                    <span className="ml-outline-duration">{formatTime(sec.duration)}</span>
                                                </div>
                                                {(secPct > 0 || isActive) && (
                                                    <div className="ml-outline-progress-track">
                                                        <div
                                                            className={`ml-outline-progress-fill ${isDone ? 'is-done' : ''}`}
                                                            style={{ width: `${secPct}%` }}
                                                        ></div>
                                                    </div>
                                                )}
                                            </button>
                                        );
                                    })}
                                </div>
                            </div>
                        </div>
                    )}

                </div>
            )}
        </div>
    );
};

export default MironStudioStage;