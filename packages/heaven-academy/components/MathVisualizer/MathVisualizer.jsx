import React, { useState, useEffect, useLayoutEffect, useRef, useCallback, useMemo } from 'react';
import { animate } from 'motion/react';
import { supabase } from '@linkup-platform/sdk-core';
import { invokeMathSolver } from '../../api.js';
import {
  escapeHtml,
  validateAndSanitizeLessonJSON,
  renderTokenHtml,
  getBeatFrames,
  getBeatFinalTokens,
  getBeatSummaryLabel,
  getBeforeTokensFor,
  collectAccentIds,
  indexLessonStructure
} from './mathEngine.js';
// TEMPORARY: Remove tempTestFixtures import + temp bar when backend feeds lessonData directly
import { TEMP_TEST_PRESETS } from './tempTestFixtures.js';
import './MathVisualizer.css';

const proxyAudioUrl = (url) => {
  if (!url) return url;
  return String(url).replace(/https:\/\/[^/]+\.supabase\.co/gi, 'https://linkup-gateway.getyeteklu2.workers.dev');
};

const formatAudioClock = (secs) => {
  if (!secs || isNaN(secs) || secs <= 0) return '0:00';
  const m = Math.floor(secs / 60);
  const s = Math.floor(secs % 60);
  return `${m}:${s < 10 ? '0' : ''}${s}`;
};

const MathVisualizer = ({ lessonData = null, onClose, onStepChange = null }) => {
  // Core Lesson & Tree State (kept in refs for synchronous DOM/SVG measurement, mirrored to React for HUD/header)
  const activeLessonRef = useRef(null);
  const nodeCounterRef = useRef(0);
  const rootNodeRef = useRef(null);
  const nodeRegistryRef = useRef(new Map());
  const navPathRef = useRef([]);

  const camStateRef = useRef({ x: 0, y: 0, scale: 1 });
  const camCtrlRef = useRef(null);
  const isOverviewRef = useRef(false);
  const pulseAnchorKeyRef = useRef(null);
  const pendingPluckIdRef = useRef(null);
  const pendingReturnIdRef = useRef(null);
  const pendingGuideReturnIdRef = useRef(null);
  const activeAnimsRef = useRef([]);
  const dragMovedRef = useRef(false);
  const shouldAnimateHeroRef = useRef(true);
  const cameraOptsRef = useRef({ animateCamera: true, instantCamera: true });

  // Audio Tutor Synchronization Refs
  const lessonIndexRef = useRef({ stepMap: new Map(), branchMap: new Map() });
  const isAudioModeRef = useRef(false);
  const audioProgressiveRef = useRef(false);
  const audioVisibleTokensRef = useRef(new Set());
  const audioNewlyRevealedTokensRef = useRef(new Set());
  const audioHighlightTokensRef = useRef(new Set());
  const lastProcessedCueIdxRef = useRef(-1);
  const lastAppliedAudioTimeRef = useRef(-1);
  const audioElRef = useRef(null);
  const audioProgressRef = useRef(null);
  const audioRafRef = useRef(null);
  const simTickPerfRef = useRef(performance.now());
  const simTimeAccRef = useRef(0);
  const completedCheckpointTimesRef = useRef(new Set());
  const audioPollTimerRef = useRef(null);
  // TEMPORARY: Holds exact raw AI/cloud payload for inspection copy
  const rawLessonJsonRef = useRef(null);

  const viewportRef = useRef(null);
  const transformLayerRef = useRef(null);
  const stageInnerRef = useRef(null);
  const rowsRootRef = useRef(null);
  const connectorSvgRef = useRef(null);

  // React UI state for header, breadcrumbs, bottom dock, and temporary test controls
  const [hasLesson, setHasLesson] = useState(false);
  const [renderTick, setRenderTick] = useState(0);
  const [activeTempKey, setActiveTempKey] = useState(null);
  const [isTempBarOpen, setIsTempBarOpen] = useState(!lessonData);
  const [isPasteModalOpen, setIsPasteModalOpen] = useState(false);
  const [pasteInput, setPasteInput] = useState('');
  const [pasteMsg, setPasteMsg] = useState(null);

  // Audio Player & Cloud Test Loader State
  const [audioAvailable, setAudioAvailable] = useState(false);
  const [isAudioMode, setIsAudioMode] = useState(false);
  const [isAudioPlaying, setIsAudioPlaying] = useState(false);
  const [isAudioBuffering, setIsAudioBuffering] = useState(false);
  const [audioCurrentTime, setAudioCurrentTime] = useState(0);
  const [audioDuration, setAudioDuration] = useState(0);
  const [audioPlaybackRate, setAudioPlaybackRate] = useState(1.0);
  const [ccEnabled, setCcEnabled] = useState(true);
  const [pausedForCheckpoint, setPausedForCheckpoint] = useState(null);
  const [cloudLessonsOpen, setCloudLessonsOpen] = useState(false);
  const [cloudLessons, setCloudLessons] = useState([]);
  const [cloudLoading, setCloudLoading] = useState(false);
  const [cloudError, setCloudError] = useState(null);
  const [audioPrepStatus, setAudioPrepStatus] = useState(null);
  const [isAskOpen, setIsAskOpen] = useState(false);
  const [askInput, setAskInput] = useState('');
  const [askModel, setAskModel] = useState('gemini-2.5-flash');
  const [askLoading, setAskLoading] = useState(false);
  const [askError, setAskError] = useState(null);
  const [jsonCopied, setJsonCopied] = useState(false);

  const [uiSnapshot, setUiSnapshot] = useState({
    title: '',
    breadcrumbs: [],
    hasBranches: false,
    isOverview: false,
    prevDisabled: true,
    nextDisabled: true,
    nextLabel: 'Next Step →'
  });

  const flushActiveAnimations = useCallback(() => {
    activeAnimsRef.current.forEach(item => {
      if (item.ctrl && typeof item.ctrl.stop === 'function') item.ctrl.stop();
      if (item.clone && item.clone.parentNode) item.clone.remove();
      if (item.onFlush) item.onFlush();
      if (item.targetEl) {
        item.targetEl.style.opacity = '1';
        item.targetEl.style.transform = '';
      }
    });
    activeAnimsRef.current = [];
  }, []);

  const stopCameraTween = useCallback(() => {
    if (camCtrlRef.current && typeof camCtrlRef.current.stop === 'function') {
      camCtrlRef.current.stop();
      camCtrlRef.current = null;
    }
  }, []);

  const getCurrentColNode = () => {
    const path = navPathRef.current;
    const id = path[path.length - 1];
    return nodeRegistryRef.current.get(id) || rootNodeRef.current;
  };

  const countOpenBranches = () => Math.max(0, nodeRegistryRef.current.size - 1);

  const isAtFinalStep = (colNode) => {
    if (!colNode || !colNode.beats.length) return false;
    const lastIdx = colNode.beats.length - 1;
    const lastFrames = getBeatFrames(colNode.beats[lastIdx]);
    const lastFIdx = Math.max(0, lastFrames.length - 1);
    const hasBefore = Boolean(getBeforeTokensFor(colNode, lastIdx, lastFIdx));
    const revealedOk = !hasBefore || Boolean(colNode.isRevealed);
    return colNode.activeIdx === lastIdx && colNode.frameIdx >= lastFIdx && revealedOk;
  };

  const markBranchFinished = (colNode) => {
    if (!colNode || !colNode.parentId || colNode.completedLoop) return false;
    colNode.completedLoop = true;
    pendingReturnIdRef.current = colNode.id;
    return true;
  };

  const syncBranchCompletionState = (colNode) => {
    if (!colNode || !colNode.parentId) return;
    if (isAtFinalStep(colNode)) {
      markBranchFinished(colNode);
    } else {
      colNode.completedLoop = false;
      if (pendingReturnIdRef.current === colNode.id) pendingReturnIdRef.current = null;
    }
  };

  const findPathToNode = (colId) => {
    const path = [];
    let cur = nodeRegistryRef.current.get(colId);
    while (cur) {
      path.unshift(cur.id);
      cur = cur.parentId ? nodeRegistryRef.current.get(cur.parentId) : null;
    }
    return path;
  };

  const createColumnNode = ({ title, beats, parentId = null, anchorBeatIdx = null, anchorFrameIdx = 0, highlightIds = [], landedIds = [] }) => {
    const id = `col_${++nodeCounterRef.current}`;
    const initialIdx = beats.length > 1 ? 1 : 0;
    const initialBeat = beats[initialIdx];
    const hasBeforeAtStart = initialIdx > 0 && initialBeat?.type !== 'checkpoint';
    const node = {
      id,
      title,
      beats,
      activeIdx: initialIdx,
      frameIdx: 0,
      isRevealed: !hasBeforeAtStart,
      parentId,
      anchorBeatIdx,
      anchorFrameIdx,
      highlightIds,
      landedIds,
      completedLoop: false,
      childrenMap: new Map()
    };
    nodeRegistryRef.current.set(id, node);
    return node;
  };

  const syncUiSnapshot = useCallback(() => {
    const lesson = activeLessonRef.current;
    const col = getCurrentColNode();
    if (!lesson || !col) return;

    const curBeat = col.beats[col.activeIdx];
    const frames = getBeatFrames(curBeat);
    const curFrame = frames[Math.min(col.frameIdx || 0, Math.max(0, frames.length - 1))] || curBeat;
    const isNested = navPathRef.current.length > 1;
    const hasBefore = curBeat?.type !== 'checkpoint' && Boolean(getBeforeTokensFor(col, col.activeIdx, col.frameIdx));

    const isInitialUnrevealed = col.beats.length > 1 && col.beats[1]?.type !== 'checkpoint' && col.activeIdx === 1 && col.frameIdx === 0 && !col.isRevealed;
    const atStart = !isNested && (col.activeIdx === 0 || isInitialUnrevealed) && col.frameIdx === 0;
    const atEndOfLevel = (col.activeIdx >= col.beats.length - 1 && col.frameIdx >= frames.length - 1) && (!hasBefore || col.isRevealed);

    let nextDisabled = false;
    let nextLabel = '';
    if (hasBefore && !col.isRevealed) {
      nextLabel = 'Next →';
    } else if (atEndOfLevel) {
      if (isNested) {
        nextLabel = '✓ Plug Back →';
      } else {
        nextDisabled = true;
        nextLabel = '✓ Done';
      }
    } else if (col.frameIdx < frames.length - 1) {
      nextLabel = `Next (${col.frameIdx + 2}/${frames.length}) →`;
    } else {
      nextLabel = `Next (${col.activeIdx + 2}/${col.beats.length}) →`;
    }

    const breadcrumbs = navPathRef.current.map((colId, idx) => {
      const c = nodeRegistryRef.current.get(colId);
      return { id: colId, idx, label: idx === 0 ? 'Main' : (c?.title || 'Detail') };
    });

    setUiSnapshot({
      title: lesson.title,
      breadcrumbs,
      hasBranches: countOpenBranches() > 0,
      isOverview: isOverviewRef.current,
      prevDisabled: atStart,
      nextDisabled,
      nextLabel
    });

    if (onStepChange && curFrame) {
      onStepChange(curFrame);
    }
  }, [onStepChange]);

  const triggerCanvasRender = useCallback((animateHero = true, camOpts = { animateCamera: true }) => {
    shouldAnimateHeroRef.current = animateHero;
    cameraOptsRef.current = camOpts;
    syncUiSnapshot();
    setRenderTick(t => t + 1);
  }, [syncUiSnapshot]);

  const resetAudioSessionState = useCallback(() => {
    if (audioElRef.current) {
      try { audioElRef.current.pause(); audioElRef.current.currentTime = 0; } catch (e) {}
    }
    cancelAnimationFrame(audioRafRef.current);
    clearTimeout(audioPollTimerRef.current);
    audioPollTimerRef.current = null;
    isAudioModeRef.current = false;
    audioProgressiveRef.current = false;
    audioVisibleTokensRef.current = new Set();
    audioNewlyRevealedTokensRef.current = new Set();
    audioHighlightTokensRef.current = new Set();
    lastProcessedCueIdxRef.current = -1;
    lastAppliedAudioTimeRef.current = -1;
    simTimeAccRef.current = 0;
    completedCheckpointTimesRef.current = new Set();
    setIsAudioMode(false);
    setIsAudioPlaying(false);
    setIsAudioBuffering(false);
    setAudioCurrentTime(0);
    setPausedForCheckpoint(null);
    setAudioPrepStatus(null);
  }, []);

  const loadNormalizedLesson = useCallback((lessonObj) => {
    flushActiveAnimations();
    stopCameraTween();
    resetAudioSessionState();
    rawLessonJsonRef.current = null;

    activeLessonRef.current = lessonObj;
    lessonIndexRef.current = indexLessonStructure(lessonObj);

    const hasTimeline = Array.isArray(lessonObj.cue_timeline) && lessonObj.cue_timeline.length > 0;
    const hasAudio = Boolean(lessonObj.audio_url || hasTimeline || lessonObj.id);
    setAudioAvailable(hasAudio);
    const inferredDur = lessonObj.duration_seconds
      || (hasTimeline ? Math.ceil((lessonObj.cue_timeline[lessonObj.cue_timeline.length - 1]?.time || 0) + 2) : 0);
    setAudioDuration(inferredDur || 0);

    nodeRegistryRef.current.clear();
    nodeCounterRef.current = 0;
    isOverviewRef.current = false;
    pulseAnchorKeyRef.current = null;
    pendingPluckIdRef.current = null;
    pendingReturnIdRef.current = null;
    pendingGuideReturnIdRef.current = null;

    const root = createColumnNode({ title: lessonObj.title, beats: lessonObj.beats });
    rootNodeRef.current = root;
    navPathRef.current = [root.id];

    setHasLesson(true);
    triggerCanvasRender(true, { animateCamera: true, instantCamera: true });
  }, [flushActiveAnimations, stopCameraTween, resetAudioSessionState, triggerCanvasRender]);

  // Feed prop updates automatically when backend supplies lessonData
  useEffect(() => {
    if (!lessonData) return;
    const check = validateAndSanitizeLessonJSON(lessonData);
    if (check.ok && check.data) {
      setActiveTempKey(null);
      loadNormalizedLesson(check.data);
    }
  }, [lessonData, loadNormalizedLesson]);

  // Navigation Handlers
  const focusColumnStep = useCallback((colId, optBeatIdx = null, optFrameIdx = null) => {
    const path = findPathToNode(colId);
    if (!path.length) return;
    navPathRef.current = path;
    isOverviewRef.current = false;
    const col = nodeRegistryRef.current.get(colId);
    if (col && optBeatIdx !== null) {
      if (optBeatIdx === 0 && col.beats.length > 1 && col.beats[1]?.type !== 'checkpoint') {
        col.activeIdx = 1;
        col.frameIdx = 0;
        col.isRevealed = false;
      } else {
        col.activeIdx = optBeatIdx;
        col.frameIdx = optFrameIdx || 0;
        col.isRevealed = true;
      }
      syncBranchCompletionState(col);
    }
    triggerCanvasRender(true, { animateCamera: true });
  }, [triggerCanvasRender]);

  const jumpToStep = useCallback((colNode, targetIdx) => {
    if (!colNode || targetIdx < 0 || targetIdx >= colNode.beats.length) return;
    if (targetIdx === 0 && colNode.beats.length > 1 && colNode.beats[1]?.type !== 'checkpoint') {
      colNode.activeIdx = 1;
      colNode.frameIdx = 0;
      colNode.isRevealed = false;
    } else {
      colNode.activeIdx = targetIdx;
      colNode.frameIdx = 0;
      colNode.isRevealed = true;
    }
    isOverviewRef.current = false;
    syncBranchCompletionState(colNode);
    triggerCanvasRender(true, { animateCamera: true });
  }, [triggerCanvasRender]);

  const jumpFrame = useCallback((colNode, newFIdx) => {
    const frames = getBeatFrames(colNode.beats[colNode.activeIdx]);
    if (newFIdx < 0 || newFIdx >= frames.length) return;
    colNode.frameIdx = newFIdx;
    colNode.isRevealed = true;
    isOverviewRef.current = false;
    syncBranchCompletionState(colNode);
    triggerCanvasRender(true, { animateCamera: true });
  }, [triggerCanvasRender]);

  const openDetailBranch = useCallback((parentCol, beatIdx, frameIdx, frameObj) => {
    if (!frameObj?.detail?.beats?.length) return;
    flushActiveAnimations();

    parentCol.activeIdx = beatIdx;
    parentCol.frameIdx = frameIdx;
    parentCol.isRevealed = true;

    const branchKey = `${beatIdx}:${frameIdx}`;
    let childCol = parentCol.childrenMap.get(branchKey);

    if (!childCol) {
      childCol = createColumnNode({
        title: frameObj.detail.title || frameObj.label || 'Detailed steps',
        beats: frameObj.detail.beats,
        parentId: parentCol.id,
        anchorBeatIdx: beatIdx,
        anchorFrameIdx: frameIdx,
        highlightIds: frameObj.highlightPrev || [],
        landedIds: collectAccentIds(frameObj.tokens)
      });
      parentCol.childrenMap.set(branchKey, childCol);
      pendingPluckIdRef.current = childCol.id;
    }

    navPathRef.current = findPathToNode(childCol.id);
    isOverviewRef.current = false;
    triggerCanvasRender(true, { animateCamera: true, cameraDuration: 0.68 });
  }, [flushActiveAnimations, triggerCanvasRender]);

  const returnToParent = useCallback((targetAncestorIdx) => {
    if (navPathRef.current.length <= 1) return;
    flushActiveAnimations();

    const leavingColId = navPathRef.current[navPathRef.current.length - 1];
    const leavingCol = nodeRegistryRef.current.get(leavingColId);

    if (leavingCol && isAtFinalStep(leavingCol)) {
      markBranchFinished(leavingCol);
      pendingGuideReturnIdRef.current = leavingCol.id;
      pulseAnchorKeyRef.current = `${leavingCol.parentId}:${leavingCol.anchorBeatIdx}:${leavingCol.anchorFrameIdx}`;
    }

    navPathRef.current = navPathRef.current.slice(0, targetAncestorIdx + 1);
    isOverviewRef.current = false;
    triggerCanvasRender(false, { animateCamera: true, cameraDuration: 0.68 });
  }, [flushActiveAnimations, triggerCanvasRender]);

  const handleNextStep = useCallback(() => {
    isOverviewRef.current = false;
    const col = getCurrentColNode();
    if (!col) return;
    const curBeat = col.beats[col.activeIdx];
    const frames = getBeatFrames(curBeat);
    const hasBefore = curBeat?.type !== 'checkpoint' && Boolean(getBeforeTokensFor(col, col.activeIdx, col.frameIdx));

    if (hasBefore && !col.isRevealed) {
      col.isRevealed = true;
      syncBranchCompletionState(col);
      triggerCanvasRender(true, { animateCamera: true });
      return;
    }

    if (col.frameIdx < frames.length - 1) {
      col.frameIdx++;
      col.isRevealed = false;
      syncBranchCompletionState(col);
      triggerCanvasRender(false, { animateCamera: true });
      return;
    }
    if (col.activeIdx < col.beats.length - 1) {
      col.activeIdx++;
      col.frameIdx = 0;
      const nextBeat = col.beats[col.activeIdx];
      col.isRevealed = nextBeat?.type === 'checkpoint';
      syncBranchCompletionState(col);
      triggerCanvasRender(nextBeat?.type === 'checkpoint', { animateCamera: true });
      return;
    }
    if (navPathRef.current.length > 1) {
      returnToParent(navPathRef.current.length - 2);
    }
  }, [returnToParent, triggerCanvasRender]);

  const handlePrevStep = useCallback(() => {
    isOverviewRef.current = false;
    const col = getCurrentColNode();
    if (!col) return;
    const curBeat = col.beats[col.activeIdx];
    const hasBefore = curBeat?.type !== 'checkpoint' && Boolean(getBeforeTokensFor(col, col.activeIdx, col.frameIdx));

    if (hasBefore && col.isRevealed) {
      col.isRevealed = false;
      syncBranchCompletionState(col);
      triggerCanvasRender(false, { animateCamera: true });
      return;
    }

    if (col.frameIdx > 0) {
      col.frameIdx--;
      col.isRevealed = true;
      syncBranchCompletionState(col);
      triggerCanvasRender(false, { animateCamera: true });
      return;
    }

    const minBeatIdx = (col.beats.length > 1 && col.beats[1]?.type !== 'checkpoint') ? 1 : 0;
    if (col.activeIdx > minBeatIdx) {
      col.activeIdx--;
      const prevFrames = getBeatFrames(col.beats[col.activeIdx]);
      col.frameIdx = Math.max(0, prevFrames.length - 1);
      col.isRevealed = true;
      syncBranchCompletionState(col);
      triggerCanvasRender(false, { animateCamera: true });
      return;
    }
    if (navPathRef.current.length > 1) {
      returnToParent(navPathRef.current.length - 2);
    }
  }, [returnToParent, triggerCanvasRender]);

  // Camera Helpers (Motion powered)
  const applyTransformInstant = (cam) => {
    camStateRef.current = { ...cam };
    if (transformLayerRef.current) {
      transformLayerRef.current.style.transform = `translate3d(${cam.x}px, ${cam.y}px, 0) scale(${cam.scale})`;
    }
  };

  const tweenCameraTo = useCallback((targetCam, duration = 0.52) => {
    stopCameraTween();
    if (duration <= 0) {
      applyTransformInstant(targetCam);
      return;
    }
    const start = { ...camStateRef.current };
    camCtrlRef.current = animate(0, 1, {
      duration,
      ease: [0.65, 0, 0.35, 1],
      onUpdate: (t) => {
        const next = {
          x: start.x + (targetCam.x - start.x) * t,
          y: start.y + (targetCam.y - start.y) * t,
          scale: start.scale + (targetCam.scale - start.scale) * t
        };
        applyTransformInstant(next);
      },
      onComplete: () => {
        camCtrlRef.current = null;
      }
    });
  }, [stopCameraTween]);

  const zoomCanvasBy = useCallback((factor, pivotClientX = null, pivotClientY = null, duration = 0.22) => {
    const vp = viewportRef.current;
    if (!vp) return;
    stopCameraTween();
    const vpRect = vp.getBoundingClientRect();
    const px = pivotClientX !== null ? pivotClientX - vpRect.left : vpRect.width * 0.5;
    const py = pivotClientY !== null ? pivotClientY - vpRect.top : vpRect.height * 0.5;
    const cur = camStateRef.current;
    const nextScale = Math.max(0.22, Math.min(1.65, cur.scale * factor));
    const worldX = (px - cur.x) / cur.scale;
    const worldY = (py - cur.y) / cur.scale;
    tweenCameraTo({ scale: nextScale, x: px - worldX * nextScale, y: py - worldY * nextScale }, duration);
  }, [stopCameraTween, tweenCameraTo]);

  // Render Tree DOM, SVG Gutter Connectors & Motion Token Flight
  useLayoutEffect(() => {
    if (!hasLesson || !rootNodeRef.current || !rowsRootRef.current || !connectorSvgRef.current || !stageInnerRef.current || !transformLayerRef.current || !viewportRef.current) {
      return;
    }

    flushActiveAnimations();

    const focusedCol = getCurrentColNode();
    const activeTrailSet = new Set(navPathRef.current);

    const shouldShowBranchOnCanvas = (parentCol, beatIdx, frameIdx, childCol) => {
      if (!childCol) return false;
      if (activeTrailSet.has(childCol.id)) return true;
      return isOverviewRef.current;
    };

    const buildFrameDotsBar = (frames, activeFIdx, onSelectFrame) => {
      const bar = document.createElement('div');
      bar.className = 'mv-dots-bar';

      const prevMicro = document.createElement('button');
      prevMicro.type = 'button';
      prevMicro.disabled = activeFIdx === 0;
      prevMicro.className = 'mv-dot-arrow-btn';
      prevMicro.textContent = '←';
      prevMicro.addEventListener('click', e => {
        e.stopPropagation();
        if (!dragMovedRef.current && activeFIdx > 0) onSelectFrame(activeFIdx - 1);
      });

      const dotsWrap = document.createElement('div');
      dotsWrap.className = 'mv-dots-group';
      frames.forEach((_, fi) => {
        const dot = document.createElement('button');
        dot.type = 'button';
        dot.className = fi === activeFIdx ? 'mv-dot-pip is-active' : 'mv-dot-pip';
        dot.addEventListener('click', e => {
          e.stopPropagation();
          if (!dragMovedRef.current) onSelectFrame(fi);
        });
        dotsWrap.appendChild(dot);
      });

      const nextMicro = document.createElement('button');
      nextMicro.type = 'button';
      nextMicro.disabled = activeFIdx >= frames.length - 1;
      nextMicro.className = 'mv-dot-arrow-btn';
      nextMicro.textContent = '→';
      nextMicro.addEventListener('click', e => {
        e.stopPropagation();
        if (!dragMovedRef.current && activeFIdx < frames.length - 1) onSelectFrame(activeFIdx + 1);
      });

      bar.appendChild(prevMicro);
      bar.appendChild(dotsWrap);
      bar.appendChild(nextMicro);
      return bar;
    };

    const buildColumnAccordion = (colNode, isFocusedCol) => {
      const list = document.createElement('div');
      list.className = 'mv-col-beats';

      let activeHeroCardEl = null;
      let activeBeforeEl = null;
      let activeAfterEl = null;

      colNode.beats.forEach((beat, idx) => {
        const isActive = idx === colNode.activeIdx;

        if (beat.type === 'checkpoint') {
          if (isActive) {
            const cpCard = document.createElement('div');
            cpCard.className = `mv-hero-card is-checkpoint ${isFocusedCol ? 'is-focused' : ''}`;
            cpCard.innerHTML = `
              <div class="mv-cp-header">
                <div class="mv-cp-badge">
                  <span class="mv-cp-dot"></span>
                  <span class="mv-mono">Check-In</span>
                </div>
                <button type="button" class="mv-cp-skip">ዝለል (Skip) →</button>
              </div>
              <div class="mv-cp-question">${escapeHtml(beat.question)}</div>
              <div class="mv-cp-form">
                <input type="text" placeholder="መልሱን ጻፍ..." class="mv-cp-input" />
                <button type="button" class="mv-cp-submit">አረጋግጥ</button>
              </div>
              <div class="mv-cp-feedback" style="display:none"></div>
            `;
            const input = cpCard.querySelector('.mv-cp-input');
            const fb = cpCard.querySelector('.mv-cp-feedback');
            const checkAns = () => {
              if (!isFocusedCol) focusColumnStep(colNode.id, idx, 0);
              const raw = input.value.trim().toLowerCase().replace(/\s+/g, '');
              const valid = beat.expected.some(a => a.toLowerCase().replace(/\s+/g, '') === raw);
              fb.style.display = 'block';
              if (valid) {
                fb.className = 'mv-cp-feedback is-ok';
                fb.textContent = 'ትክክል ነው! ጎበዝ — ቀጥል...';
                setTimeout(() => {
                  if (isAudioModeRef.current) resumeAudioAfterCheckpoint(pausedForCheckpoint?.time);
                  else handleNextStep();
                }, 650);
              } else {
                fb.className = 'mv-cp-feedback is-hint';
                fb.textContent = `ትንሽ ሞክር! ፍንጭ፦ ${beat.hint}`;
              }
            };
            cpCard.querySelector('.mv-cp-submit').addEventListener('click', e => { e.stopPropagation(); checkAns(); });
            input.addEventListener('keydown', e => { if (e.key === 'Enter') checkAns(); });
            cpCard.querySelector('.mv-cp-skip').addEventListener('click', e => {
              e.stopPropagation();
              if (isAudioModeRef.current) {
                resumeAudioAfterCheckpoint(pausedForCheckpoint?.time);
                return;
              }
              if (!isFocusedCol) focusColumnStep(colNode.id, idx + 1, 0);
              else handleNextStep();
            });
            list.appendChild(cpCard);
            activeHeroCardEl = cpCard;
          } else {
            const row = document.createElement('button');
            row.type = 'button';
            row.className = 'mv-collapsed-row is-checkpoint';
            row.innerHTML = `<span class="mv-collapsed-label" style="color:#a7f3d0">🎯 ${escapeHtml(beat.question)}</span><span class="mv-chevron">⌄</span>`;
            row.addEventListener('click', () => {
              if (dragMovedRef.current) return;
              if (isFocusedCol) jumpToStep(colNode, idx);
              else focusColumnStep(colNode.id, idx, 0);
            });
            list.appendChild(row);
          }
          return;
        }

        if (isActive) {
          const frames = getBeatFrames(beat);
          const fIdx = Math.min(colNode.frameIdx || 0, Math.max(0, frames.length - 1));
          const curFrame = frames[fIdx];
          const beforeTokens = getBeforeTokensFor(colNode, idx, fIdx);
          const hasProgressiveVisible = isAudioModeRef.current && audioProgressiveRef.current && audioVisibleTokensRef.current.size > 0;
          const showAfter = !isFocusedCol || !beforeTokens || Boolean(colNode.isRevealed) || hasProgressiveVisible;
          const branchKey = `${idx}:${fIdx}`;
          const existingBranch = colNode.childrenMap.get(branchKey);
          const shouldPulseLanded = pulseAnchorKeyRef.current && pulseAnchorKeyRef.current === `${colNode.id}:${branchKey}`;

          const hero = document.createElement('div');
          hero.dataset.branchAnchor = `${colNode.id}:${branchKey}`;
          hero.className = `mv-hero-card ${beat.isSolution ? 'is-solution' : ''} ${isFocusedCol ? 'is-focused' : ''}`;
          if (isFocusedCol && !showAfter) {
            hero.style.cursor = 'pointer';
            hero.addEventListener('click', e => {
              if (dragMovedRef.current || e.target.closest('button')) return;
              colNode.isRevealed = true;
              syncBranchCompletionState(colNode);
              triggerCanvasRender(true, { animateCamera: true });
            });
          } else if (!isFocusedCol) {
            hero.addEventListener('click', e => {
              if (dragMovedRef.current || e.target.closest('button')) return;
              focusColumnStep(colNode.id, idx, fIdx);
            });
          }

          if (beforeTokens) {
            const bWrap = document.createElement('div');
            bWrap.className = 'mv-hero-before mv-no-scrollbar';
            bWrap.innerHTML = `<div class="mv-math-line">${beforeTokens.map(renderTokenHtml).join('')}</div>`;
            bWrap.querySelectorAll('.is-accent').forEach(el => el.classList.remove('is-accent'));
            if (Array.isArray(curFrame.highlightPrev)) {
              curFrame.highlightPrev.forEach(hid => {
                const target = bWrap.querySelector(`[data-tid="${hid}"]`);
                if (target) target.classList.add('is-prev-focus');
              });
            }
            hero.appendChild(bWrap);
            activeBeforeEl = bWrap;

            const mid = document.createElement('div');
            mid.className = 'mv-hero-mid';
            const btnHiddenCls = !showAfter ? 'is-faded-out' : '';
            const explainBtnHtml = curFrame.detail
              ? `<button type="button" class="mv-go-deeper-btn ${existingBranch?.completedLoop ? 'is-done' : ''} ${btnHiddenCls}">Explain how →</button>`
              : '';

            mid.innerHTML = `
              <div class="mv-hero-arrow-rail">
                <div class="mv-hero-arrow-stem"></div>
                <svg class="mv-hero-arrow-head" viewBox="0 0 12 12" fill="none"><path d="M2 4L6 8.5L10 4" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>
              </div>
              <div class="mv-hero-mid-body">
                <div class="mv-hero-label">${escapeHtml(curFrame.label || '')}</div>
                ${explainBtnHtml}
              </div>
            `;
            if (curFrame.detail) {
              mid.querySelector('.mv-go-deeper-btn').addEventListener('click', e => {
                e.stopPropagation();
                if (dragMovedRef.current || !showAfter) return;
                openDetailBranch(colNode, idx, fIdx, curFrame);
              });
            }
            hero.appendChild(mid);
          } else {
            const topMeta = document.createElement('div');
            topMeta.className = 'mv-hero-top-meta mv-mono';
            topMeta.textContent = curFrame.label || 'መነሻ';
            hero.appendChild(topMeta);
          }

          if (showAfter) {
            const aWrap = document.createElement('div');
            aWrap.className = `mv-hero-after mv-no-scrollbar ${beforeTokens ? 'has-before' : ''}`;
            aWrap.innerHTML = `<div class="mv-math-line">${curFrame.tokens.map(renderTokenHtml).join('')}</div>`;
            if (shouldPulseLanded) {
              aWrap.querySelectorAll('.is-accent').forEach(el => el.classList.add('mv-plug-pulse'));
              pulseAnchorKeyRef.current = null;
            }
            hero.appendChild(aWrap);
            activeAfterEl = aWrap;
          }

          if (isAudioModeRef.current && isFocusedCol && audioHighlightTokensRef.current.size > 0) {
            audioHighlightTokensRef.current.forEach(hid => {
              hero.querySelectorAll(`[data-tid="${hid}"]`).forEach(el => el.classList.add('mv-live-highlight'));
            });
          }

          if (frames.length > 1) {
            hero.appendChild(buildFrameDotsBar(frames, fIdx, fNew => {
              if (isFocusedCol) jumpFrame(colNode, fNew);
              else focusColumnStep(colNode.id, idx, fNew);
            }));
          }

          list.appendChild(hero);
          activeHeroCardEl = hero;
          return;
        }

        if (idx === 0 && colNode.activeIdx === 1 && colNode.beats[1]?.type !== 'checkpoint' && colNode.frameIdx === 0) {
          return;
        }

        const isLastStep = idx === colNode.beats.length - 1;
        const frames = getBeatFrames(beat);
        const hasOpenBranch = frames.some((_, fi) => colNode.childrenMap.has(`${idx}:${fi}`));
        const finalTokens = getBeatFinalTokens(beat);

        const row = document.createElement('button');
        row.type = 'button';
        if (hasOpenBranch) row.dataset.collapsedStep = `${colNode.id}:${idx}`;
        row.className = `mv-collapsed-row ${(isLastStep && beat.isSolution) ? 'is-solution' : ''}`;

        const solLabel = (isLastStep && beat.isSolution) ? `<div class="mv-collapsed-sol-tag mv-mono">መልስ (Solution)</div>` : '';

        row.innerHTML = `
          <div class="mv-collapsed-body">
            ${solLabel}
            <div class="mv-no-scrollbar" style="overflow-x:auto"><div class="mv-math-line-compact">${finalTokens.map(renderTokenHtml).join('')}</div></div>
            <div class="mv-collapsed-meta">
              <span class="mv-collapsed-label">${escapeHtml(getBeatSummaryLabel(beat))}</span>
            </div>
          </div>
          <span class="mv-chevron">⌄</span>
        `;

        row.addEventListener('click', () => {
          if (dragMovedRef.current) return;
          if (isFocusedCol) jumpToStep(colNode, idx);
          else focusColumnStep(colNode.id, idx, 0);
        });
        list.appendChild(row);
      });

      return { list, activeHeroCardEl, activeBeforeEl, activeAfterEl };
    };

    const buildCanvasSubtreeEl = (colNode, connectorSpecs, outFocusRefs) => {
      const wrapper = document.createElement('div');
      wrapper.className = 'mv-subtree-wrap';

      const isFocusedCol = colNode.id === focusedCol.id;
      const showColHeader = colNode.parentId || navPathRef.current.length > 1 || isOverviewRef.current;

      const colBox = document.createElement('div');
      colBox.className = `mv-canvas-column ${isFocusedCol ? 'is-active-col' : 'is-dimmed-col'}`;
      colBox.dataset.canvasColId = colNode.id;

      if (showColHeader) {
        const header = document.createElement('div');
        header.className = 'mv-col-header';
        header.innerHTML = `<div class="mv-col-title">${escapeHtml(colNode.parentId ? colNode.title : 'Main')}</div>`;
        header.addEventListener('click', () => {
          if (dragMovedRef.current) return;
          focusColumnStep(colNode.id);
        });
        colBox.appendChild(header);
      }

      const built = buildColumnAccordion(colNode, isFocusedCol);
      colBox.appendChild(built.list);
      wrapper.appendChild(colBox);

      if (isFocusedCol) {
        outFocusRefs.colEl = colBox;
        outFocusRefs.heroCardEl = built.activeHeroCardEl;
        outFocusRefs.beforeEl = built.activeBeforeEl;
        outFocusRefs.afterEl = built.activeAfterEl;
      }

      const childBranches = [];
      colNode.beats.forEach((beat, idx) => {
        const frames = getBeatFrames(beat);
        frames.forEach((_, fi) => {
          const branchKey = `${idx}:${fi}`;
          const child = colNode.childrenMap.get(branchKey);
          if (child && shouldShowBranchOnCanvas(colNode, idx, fi, child)) {
            childBranches.push(child);
            connectorSpecs.push({
              parentColId: colNode.id,
              anchorKey: `${colNode.id}:${branchKey}`,
              childColId: child.id,
              pluckIds: child.highlightIds,
              landedIds: child.landedIds,
              completedLoop: child.completedLoop
            });
          }
        });
      });

      if (childBranches.length > 0) {
        const rightStack = document.createElement('div');
        rightStack.className = 'mv-right-stack';
        childBranches.forEach(childCol => {
          rightStack.appendChild(buildCanvasSubtreeEl(childCol, connectorSpecs, outFocusRefs));
        });
        wrapper.appendChild(rightStack);
      }

      return wrapper;
    };
    const drawCanvasConnectors = (connectorSpecs, animatePluckId, animateReturnId) => {
      const svgEl = connectorSvgRef.current;
      const rowsEl = rowsRootRef.current;
      const stageRect = stageInnerRef.current.getBoundingClientRect();

      svgEl.innerHTML = '';
      rowsEl.querySelectorAll('.mv-conn-underline-pluck, .mv-conn-underline-return').forEach(el => {
        el.classList.remove('mv-conn-underline-pluck', 'mv-conn-underline-return');
      });

      svgEl.setAttribute('viewBox', `0 0 ${stageRect.width} ${stageRect.height}`);

      const defs = document.createElementNS('http://www.w3.org/2000/svg', 'defs');
      defs.innerHTML = `
        <marker id="mv-arrow-pluck" viewBox="0 0 10 10" refX="7.5" refY="5" markerWidth="4.6" markerHeight="4.6" orient="auto-start-reverse">
          <path d="M 1 2 L 8.5 5 L 1 8 Q 3 5 1 2 z" fill="#f59e0b" />
        </marker>
        <marker id="mv-arrow-return" viewBox="0 0 10 10" refX="7.5" refY="5" markerWidth="4.6" markerHeight="4.6" orient="auto-start-reverse">
          <path d="M 1 2 L 8.5 5 L 1 8 Q 3 5 1 2 z" fill="#34d399" />
        </marker>
      `;
      svgEl.appendChild(defs);

      let guidePluckMeta = null;
      let guideReturnMeta = null;

      connectorSpecs.forEach(spec => {
        const parentColEl = rowsEl.querySelector(`[data-canvas-col-id="${spec.parentColId}"]`);
        const childColEl = rowsEl.querySelector(`[data-canvas-col-id="${spec.childColId}"]`);
        if (!parentColEl || !childColEl) return;

        const rParentCol = parentColEl.getBoundingClientRect();
        const gutterX = rParentCol.right - stageRect.left + 14;

        const [anchorColId, anchorBeatIdx] = spec.anchorKey.split(':');
        const anchorCardEl = rowsEl.querySelector(`[data-branch-anchor="${spec.anchorKey}"]`);
        const collapsedStepEl = rowsEl.querySelector(`[data-collapsed-step="${anchorColId}:${anchorBeatIdx}"]`);

        const childFirstMathEl = childColEl.querySelector('.mv-collapsed-row .mv-math-line-compact, .mv-hero-card .mv-hero-before .mv-math-line, .mv-hero-card .mv-hero-after .mv-math-line') || childColEl;
        if (childFirstMathEl && childFirstMathEl !== childColEl) {
          childFirstMathEl.classList.add('mv-conn-underline-pluck');
        }

        const rChildFirst = childFirstMathEl.getBoundingClientRect();
        const targetChildX = rChildFirst.left - stageRect.left - 7;
        const targetChildY = rChildFirst.bottom - stageRect.top - 1;

        // 1. OUTGOING PLUCK CURVE
        let pluckD = '';
        let dotX = 0;
        let dotY = 0;
        let sourceTokEl = null;

        if (anchorCardEl) {
          const beforeLine = anchorCardEl.querySelector('.mv-hero-before');
          let pluckAnchorEl = null;
          if (beforeLine && spec.pluckIds?.length) {
            pluckAnchorEl = beforeLine.querySelector(`[data-tid="${spec.pluckIds[0]}"]`) || beforeLine.querySelector('.is-prev-focus');
          }

          if (pluckAnchorEl && beforeLine) {
            sourceTokEl = pluckAnchorEl;
            pluckAnchorEl.classList.add('mv-conn-underline-pluck');
            const rTok = pluckAnchorEl.getBoundingClientRect();
            const rBefore = beforeLine.getBoundingClientRect();
            const isAtRightEdge = (rBefore.right - rTok.right < 22) && (rTok.top - rBefore.top < 18);

            if (isAtRightEdge) {
              dotX = rTok.right - stageRect.left + 3;
              dotY = rTok.bottom - stageRect.top - 1;
              const c1x = dotX + (targetChildX - dotX) * 0.52;
              const c2x = dotX + (targetChildX - dotX) * 0.48;
              pluckD = `M ${dotX} ${dotY} C ${c1x} ${dotY}, ${c2x} ${targetChildY}, ${targetChildX} ${targetChildY}`;
            } else {
              dotX = rTok.left + rTok.width * 0.5 - stageRect.left;
              const wrappedLowerLine = (rTok.top - rBefore.top > 18) && (rBefore.bottom - rTok.bottom < 14);
              const laneY = wrappedLowerLine
                ? Math.max(rTok.bottom - stageRect.top + 11, rBefore.bottom - stageRect.top + 3)
                : Math.min(rTok.top - stageRect.top - 11, rBefore.top - stageRect.top + 2);
              dotY = wrappedLowerLine ? (rTok.bottom - stageRect.top + 2) : (rTok.top - stageRect.top - 2);

              const rTurn = Math.max(4, Math.min(11, Math.abs(laneY - dotY), Math.max(4, (gutterX - dotX) * 0.35)));
              const dirY = laneY > dotY ? 1 : -1;
              const cornerY = laneY - dirY * rTurn;
              const bridgeMidX = (gutterX + targetChildX) * 0.5;
              pluckD = `M ${dotX} ${dotY} L ${dotX} ${cornerY} Q ${dotX} ${laneY}, ${dotX + rTurn} ${laneY} L ${gutterX} ${laneY} C ${bridgeMidX} ${laneY}, ${bridgeMidX} ${targetChildY}, ${targetChildX} ${targetChildY}`;
            }
          } else {
            const rAnchor = (beforeLine || anchorCardEl).getBoundingClientRect();
            dotX = rParentCol.right - stageRect.left + 2;
            dotY = rAnchor.top + rAnchor.height * 0.5 - stageRect.top;
            const midX = (dotX + targetChildX) * 0.5;
            pluckD = `M ${dotX} ${dotY} C ${midX} ${dotY}, ${midX} ${targetChildY}, ${targetChildX} ${targetChildY}`;
          }
        } else {
          const sourceEl = collapsedStepEl || parentColEl;
          const rSrc = sourceEl.getBoundingClientRect();
          dotX = rSrc.right - stageRect.left + 4;
          dotY = rSrc.top + rSrc.height * 0.42 - stageRect.top;
          const midX = (dotX + targetChildX) * 0.5;
          pluckD = `M ${dotX} ${dotY} C ${midX} ${dotY}, ${midX} ${targetChildY}, ${targetChildX} ${targetChildY}`;
        }

        const pluckPath = document.createElementNS('http://www.w3.org/2000/svg', 'path');
        pluckPath.setAttribute('d', pluckD);
        pluckPath.setAttribute('fill', 'none');
        pluckPath.setAttribute('stroke', '#f59e0b');
        pluckPath.setAttribute('stroke-width', '2.2');
        pluckPath.setAttribute('stroke-linecap', 'round');
        pluckPath.setAttribute('marker-end', 'url(#mv-arrow-pluck)');
        pluckPath.setAttribute('opacity', '0.92');
        svgEl.appendChild(pluckPath);

        const pluckDot = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
        pluckDot.setAttribute('cx', dotX);
        pluckDot.setAttribute('cy', dotY);
        pluckDot.setAttribute('r', '3.4');
        pluckDot.setAttribute('fill', '#f59e0b');
        svgEl.appendChild(pluckDot);

        if (animatePluckId && animatePluckId === spec.childColId) {
          const len = pluckPath.getTotalLength();
          pluckPath.style.strokeDasharray = `${len}`;
          pluckPath.style.strokeDashoffset = `${len}`;
          if (sourceTokEl) sourceTokEl.classList.add('mv-pluck-source-pulse');
          guidePluckMeta = { pathEl: pluckPath, length: len };
        }

        // 2. INCOMING RETURN CURVE (Only when finished!)
        if (spec.completedLoop) {
          const childCards = childColEl.querySelectorAll('.mv-hero-card, .mv-collapsed-row');
          const lastChildCard = childCards[childCards.length - 1] || childColEl;
          const childResultMath = lastChildCard.querySelector('.mv-hero-after .mv-math-line') || lastChildCard.querySelector('.mv-math-line-compact');
          let rx1, ry1;
          if (childResultMath) {
            childResultMath.classList.add('mv-conn-underline-return');
            const rRes = childResultMath.getBoundingClientRect();
            rx1 = rRes.left - stageRect.left - 6;
            ry1 = rRes.bottom - stageRect.top - 1;
          } else {
            const rFrom = lastChildCard.getBoundingClientRect();
            rx1 = rFrom.left - stageRect.left - 4;
            ry1 = rFrom.top + rFrom.height * 0.5 - stageRect.top;
          }

          let returnD = '';
          let landedTokEl = null;
          if (anchorCardEl) {
            const afterLine = anchorCardEl.querySelector('.mv-hero-after');
            let landedAnchorEl = null;
            if (afterLine && spec.landedIds?.length) {
              landedAnchorEl = afterLine.querySelector(`[data-tid="${spec.landedIds[0]}"]`) || afterLine.querySelector('.is-accent');
            }

            if (landedAnchorEl && afterLine) {
              landedTokEl = landedAnchorEl;
              landedAnchorEl.classList.add('mv-conn-underline-return');
              const rTok = landedAnchorEl.getBoundingClientRect();
              const rAfter = afterLine.getBoundingClientRect();
              const isAtRightEdge = (rAfter.right - rTok.right < 22) && (rAfter.bottom - rTok.bottom < 16);

              if (isAtRightEdge) {
                const rx2 = rTok.right - stageRect.left + 4;
                const ry2 = rTok.bottom - stageRect.top - 1;
                const midX = (rx1 + rx2) * 0.5;
                returnD = `M ${rx1} ${ry1} C ${midX} ${ry1}, ${midX} ${ry2}, ${rx2} ${ry2}`;
              } else {
                const wrappedTopLine = (rTok.top - rAfter.top < 14) && (rAfter.bottom - rTok.bottom > 18);
                const rx2 = rTok.left + rTok.width * 0.58 - stageRect.left;
                const ry2 = wrappedTopLine ? (rTok.top - stageRect.top - 2) : (rTok.bottom - stageRect.top + 3);
                const laneY = wrappedTopLine
                  ? Math.min(ry2 - 11, rAfter.top - stageRect.top + 2)
                  : Math.max(ry2 + 11, rAfter.bottom - stageRect.top - 1);

                const entryX = gutterX + 4;
                const bridgeMidX = (rx1 + entryX) * 0.5;
                const approachX = Math.min(entryX - 4, rx2 + 28);
                returnD = `M ${rx1} ${ry1} C ${bridgeMidX} ${ry1}, ${bridgeMidX} ${laneY}, ${entryX} ${laneY} L ${approachX} ${laneY} C ${rx2 + 12} ${laneY}, ${rx2 + 7} ${ry2 + (wrappedTopLine ? -4 : 5)}, ${rx2} ${ry2}`;
              }
            } else {
              const rAnchor = (afterLine || anchorCardEl).getBoundingClientRect();
              const rx2 = rParentCol.right - stageRect.left + 6;
              const ry2 = rAnchor.top + rAnchor.height * 0.5 - stageRect.top;
              const midX = (rx1 + rx2) * 0.5;
              returnD = `M ${rx1} ${ry1} C ${midX} ${ry1 + 14}, ${midX} ${ry2 + 14}, ${rx2} ${ry2}`;
            }
          } else {
            const targetEl = collapsedStepEl || parentColEl;
            const rTgt = targetEl.getBoundingClientRect();
            const rx2 = rTgt.right - stageRect.left + 6;
            const ry2 = rTgt.top + rTgt.height * 0.68 - stageRect.top;
            const midX = (rx1 + rx2) * 0.5;
            returnD = `M ${rx1} ${ry1} C ${midX} ${ry1 + 14}, ${midX} ${ry2 + 14}, ${rx2} ${ry2}`;
          }

          const returnPath = document.createElementNS('http://www.w3.org/2000/svg', 'path');
          returnPath.setAttribute('d', returnD);
          returnPath.setAttribute('fill', 'none');
          returnPath.setAttribute('stroke', '#34d399');
          returnPath.setAttribute('stroke-width', '2.2');
          returnPath.setAttribute('stroke-linecap', 'round');
          returnPath.setAttribute('marker-end', 'url(#mv-arrow-return)');
          returnPath.setAttribute('opacity', '0.94');
          svgEl.appendChild(returnPath);

          const returnDot = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
          returnDot.setAttribute('cx', rx1);
          returnDot.setAttribute('cy', ry1);
          returnDot.setAttribute('r', '3.4');
          returnDot.setAttribute('fill', '#34d399');
          svgEl.appendChild(returnDot);

          if (animateReturnId && animateReturnId === spec.childColId) {
            const len = returnPath.getTotalLength();
            returnPath.style.strokeDasharray = `${len}`;
            returnPath.style.strokeDashoffset = `${len}`;
            if (pendingGuideReturnIdRef.current === spec.childColId) {
              guideReturnMeta = { pathEl: returnPath, length: len, landedTokEl };
            } else {
              const ctrl = animate(len, 0, {
                duration: 0.72,
                delay: 0.2,
                ease: [0.22, 1, 0.36, 1],
                onUpdate: v => { returnPath.style.strokeDashoffset = `${v}`; }
              });
              activeAnimsRef.current.push({ ctrl });
            }
          }
        }
      });

      return { guidePluckMeta, guideReturnMeta };
    };

    const computeCameraForFocus = (targetEl, maxScale = 1.0, minScale = 0.35, padX = 24, padY = 44) => {
      const vpW = viewportRef.current.clientWidth || 360;
      const vpH = viewportRef.current.clientHeight || 500;
      const stageRect = stageInnerRef.current.getBoundingClientRect();
      const r = targetEl.getBoundingClientRect();

      const localL = r.left - stageRect.left;
      const localT = r.top - stageRect.top;
      const localR = r.right - stageRect.left;
      const localB = r.bottom - stageRect.top;
      const boxW = Math.max(100, localR - localL);
      const boxH = Math.max(100, localB - localT);

      const fitScale = Math.min((vpW - padX * 2) / boxW, (vpH - padY * 2) / boxH);
      const scale = Math.max(minScale, Math.min(maxScale, fitScale));
      const cx = (localL + localR) * 0.5;
      const cy = (localT + localB) * 0.5;

      return {
        scale,
        x: vpW * 0.5 - cx * scale,
        y: vpH * 0.5 - cy * scale
      };
    };

    const getTopLevelTokens = (containerEl) => {
      if (!containerEl) return [];
      return Array.from(containerEl.querySelectorAll('[data-tid]')).filter(el => {
        const parentTid = el.parentElement && el.parentElement.closest('[data-tid]');
        return !parentTid || !containerEl.contains(parentTid);
      });
    };

    const restoreTokenWithChildren = (el) => {
      if (!el) return;
      el.style.opacity = '1';
      el.style.transform = '';
      el.querySelectorAll('[data-tid]').forEach(ch => {
        ch.style.opacity = '1';
        ch.style.transform = '';
      });
    };

    const primeHeroForStoryReveal = (heroCardEl, beforeEl, afterEl) => {
      if (!heroCardEl || !afterEl) return;
      const topTokens = getTopLevelTokens(afterEl);
      const fracBars = Array.from(afterEl.querySelectorAll('.mv-frac-bar'));
      const cutLines = Array.from(afterEl.querySelectorAll('.mv-cut-line'));
      const repBadges = Array.from(afterEl.querySelectorAll('.mv-rep-badge'));
      const howBtn = heroCardEl.querySelector('.mv-go-deeper-btn');

      topTokens.forEach(t => { t.style.opacity = '0'; });
      fracBars.forEach(b => { b.style.transform = 'scaleX(0)'; });
                if (beforeEl && howBtn) {
        howBtn.style.opacity = '0';
        howBtn.style.pointerEvents = 'none';
      }
      const cutRadBars = Array.from(afterEl.querySelectorAll('.mv-root-body.is-cut-bar'));

      activeAnimsRef.current.push({
        onFlush: () => {
          topTokens.forEach(restoreTokenWithChildren);
          fracBars.forEach(b => { b.style.transform = ''; });
          cutLines.forEach(l => { l.style.strokeDashoffset = '0'; });
          cutRadBars.forEach(rb => { rb.style.opacity = '0.42'; });
          repBadges.forEach(b => { b.style.opacity = '1'; b.style.transform = ''; });
          if (howBtn) {
            howBtn.classList.remove('is-faded-out');
            howBtn.style.opacity = '1';
            howBtn.style.pointerEvents = 'auto';
            howBtn.style.transform = '';
          }
        }
      });
    };

    const animateHeroTransition = (heroCardEl, beforeEl, afterEl) => {
      if (!heroCardEl || !afterEl) return;
      const activeScale = camStateRef.current.scale || 1;
      const getLocalRect = (el) => {
        const cRect = heroCardEl.getBoundingClientRect();
        const eRect = el.getBoundingClientRect();
        return {
          left: (eRect.left - cRect.left) / activeScale,
          top: (eRect.top - cRect.top) / activeScale,
          width: eRect.width / activeScale,
          height: eRect.height / activeScale
        };
      };

      const topAfterTokens = getTopLevelTokens(afterEl);
      const fracBars = Array.from(afterEl.querySelectorAll('.mv-frac-bar'));
      const boxEls = Array.from(afterEl.querySelectorAll('[data-box="true"]'));
      const howBtn = heroCardEl.querySelector('.mv-go-deeper-btn');

      // PASS 1: READ ALL GEOMETRY BEFORE ANY DOM WRITES (Zero layout thrashing!)
      const flightSpecs = [];
      const newTokens = [];

      if (beforeEl) {
        topAfterTokens.forEach(targetEl => {
          const tid = targetEl.getAttribute('data-tid');
          const fromId = targetEl.getAttribute('data-from') || tid;
          const role = targetEl.getAttribute('data-role') || 'auto';
          const dropFrom = targetEl.getAttribute('data-drop-from');

          let sourceEl = null;
          let flightType = 'stay';

          if (dropFrom) {
            sourceEl = beforeEl.querySelector(`[data-hold-id="${dropFrom}"]`);
            if (sourceEl) flightType = 'carry';
          } else if (role !== 'new') {
            sourceEl = beforeEl.querySelector(`[data-tid="${fromId}"]`);
            if (sourceEl) flightType = (role === 'move') ? 'move' : 'stay';
          }

          if (!sourceEl) {
            newTokens.push(targetEl);
            return;
          }

          const src = getLocalRect(sourceEl);
          const dst = getLocalRect(targetEl);
          if (src.width === 0 || dst.width === 0) {
            newTokens.push(targetEl);
            return;
          }

          flightSpecs.push({
            targetEl,
            flightType,
            src,
            dst,
            cloneHtml: flightType === 'carry'
              ? escapeHtml(sourceEl.textContent.replace('የተያዘ', '').trim())
              : sourceEl.innerHTML,
            targetHtml: targetEl.innerHTML
          });
        });
      } else {
        topAfterTokens.forEach(el => newTokens.push(el));
      }

      // PASS 2: WRITE DOM ONCE & LAUNCH SEQUENCED MOTION ANIMATIONS
      const hasBefore = Boolean(beforeEl);
      const focusPrevEls = beforeEl ? Array.from(beforeEl.querySelectorAll('.is-prev-focus')) : [];
      focusPrevEls.forEach(el => {
        const ctrl = animate(el, { scale: [1, 1.05, 1] }, { duration: 0.36, ease: [0.22, 1, 0.36, 1] });
        activeAnimsRef.current.push({ ctrl });
      });

      const flightBaseDelay = hasBefore ? 0.14 : 0;
      let stayIdx = 0;
      let moveIdx = 0;

      flightSpecs.forEach(spec => {
        const { targetEl, flightType, src, dst, cloneHtml, targetHtml } = spec;
        targetEl.style.opacity = '0';

        const clone = document.createElement('div');
        clone.className = `mv-flying-clone is-${flightType}`;
        clone.innerHTML = cloneHtml;
        clone.style.left = `${src.left}px`;
        clone.style.top = `${src.top}px`;
        clone.style.opacity = '0';
        heroCardEl.appendChild(clone);

        const dx = dst.left - src.left;
        const dy = dst.top - src.top;

        if (flightType === 'stay') {
          const d = flightBaseDelay + (stayIdx++) * 0.025;
          const ctrl = animate(0, 1, {
            duration: 0.54,
            delay: d,
            ease: [0.22, 1, 0.36, 1],
            onUpdate: p => {
              clone.style.opacity = `${Math.min(1, p * 4)}`;
              clone.style.transform = `translate3d(${dx * p}px, ${dy * p}px, 0)`;
            },
            onComplete: () => {
              if (clone.parentNode) clone.remove();
              restoreTokenWithChildren(targetEl);
            }
          });
          activeAnimsRef.current.push({ ctrl, clone, targetEl, onFlush: () => restoreTokenWithChildren(targetEl) });
        } else {
          const d = flightBaseDelay + 0.08 + (moveIdx++) * 0.05;
          const arcLift = Math.min(-20, dy * 0.15 - 22);
          let morphed = false;
          const ctrl = animate(0, 1, {
            duration: 0.72,
            delay: d,
            ease: [0.35, 0, 0.25, 1],
            onUpdate: p => {
              clone.style.opacity = `${Math.min(1, p * 4)}`;
              if (!morphed && p >= 0.5) {
                morphed = true;
                clone.innerHTML = targetHtml;
              }
              const arc = 4 * p * (1 - p);
              const cx = dx * p;
              const cy = dy * p + arcLift * arc;
              const sc = 1 + 0.14 * arc;
              clone.style.transform = `translate3d(${cx}px, ${cy}px, 0) scale(${sc})`;
            },
            onComplete: () => {
              if (clone.parentNode) clone.remove();
              restoreTokenWithChildren(targetEl);
              const popCtrl = animate(targetEl, { scale: [1.1, 1] }, { duration: 0.26, ease: [0.22, 1, 0.36, 1] });
              activeAnimsRef.current.push({ ctrl: popCtrl, targetEl });
            }
          });
          activeAnimsRef.current.push({ ctrl, clone, targetEl, onFlush: () => restoreTokenWithChildren(targetEl) });
        }
      });

      if (hasBefore && howBtn) {
        howBtn.classList.remove('is-faded-out');
        const btnCtrl = animate(howBtn, { opacity: [0, 1], y: [5, 0] }, {
          duration: 0.36,
          delay: 0.68,
          ease: [0.22, 1, 0.36, 1],
          onComplete: () => {
            howBtn.style.opacity = '1';
            howBtn.style.pointerEvents = 'auto';
            howBtn.style.transform = '';
          }
        });
        activeAnimsRef.current.push({ ctrl: btnCtrl });
      }

      const newDelayStart = hasBefore ? (flightSpecs.length ? 0.58 : 0.3) : 0.05;
      newTokens.forEach((el, nIdx) => {
        const ctrl = animate(el, { opacity: [0, 1], scale: [0.78, 1], y: [8, 0] }, {
          duration: 0.4,
          delay: newDelayStart + nIdx * 0.045,
          ease: [0.34, 1.56, 0.64, 1]
        });
        activeAnimsRef.current.push({ ctrl, targetEl: el });
      });

      fracBars.forEach(bar => {
        const ctrl = animate(bar, { scaleX: [0, 1] }, {
          duration: 0.4,
          delay: hasBefore ? 0.5 : 0.12,
          ease: [0.22, 1, 0.36, 1]
        });
        activeAnimsRef.current.push({ ctrl });
      });

      boxEls.forEach(box => {
        const ctrl = animate(box, { scale: [0.92, 1] }, {
          duration: 0.45,
          delay: hasBefore ? 0.72 : 0.2,
          ease: [0.34, 1.56, 0.64, 1]
        });
        activeAnimsRef.current.push({ ctrl });
      });

      const slashDelay = hasBefore ? 0.82 : 0.22;
      afterEl.querySelectorAll('.mv-cut-line').forEach(line => {
        const ctrl = animate(1, 0, {
          duration: 0.36,
          delay: slashDelay,
          ease: [0.22, 1, 0.36, 1],
          onUpdate: v => { line.style.strokeDashoffset = `${v}`; }
        });
        activeAnimsRef.current.push({ ctrl });
      });
      afterEl.querySelectorAll('.mv-math-cut-inner').forEach(inner => {
        const ctrl = animate(inner, { opacity: [1, 0.36] }, { duration: 0.28, delay: slashDelay + 0.14 });
        activeAnimsRef.current.push({ ctrl });
      });
      afterEl.querySelectorAll('.mv-root-body.is-cut-bar').forEach(rb => {
        const ctrl = animate(rb, { borderTopColor: ['rgba(203,213,225,1)', 'rgba(203,213,225,0.35)'] }, { duration: 0.28, delay: slashDelay + 0.14 });
        activeAnimsRef.current.push({ ctrl });
      });
      afterEl.querySelectorAll('.mv-root-body.is-cut-bar').forEach(rb => {
        const ctrl = animate(rb, { borderTopColor: ['rgba(203,213,225,1)', 'rgba(203,213,225,0.35)'] }, { duration: 0.28, delay: slashDelay + 0.14 });
        activeAnimsRef.current.push({ ctrl });
      });
      afterEl.querySelectorAll('.mv-rep-badge').forEach(badge => {
        const ctrl = animate(badge, { opacity: [0, 1], scale: [0.4, 1], y: [6, 0] }, {
          duration: 0.38,
          delay: slashDelay + 0.22,
          ease: [0.34, 1.56, 0.64, 1]
        });
        activeAnimsRef.current.push({ ctrl });
      });
    };
    const animateProgressiveTokens = (heroCardEl, beforeEl, afterEl, visibleSet, newlySet) => {
      if (!heroCardEl || !afterEl) return;
      const activeScale = camStateRef.current.scale || 1;
      const getLocalRect = (el) => {
        const cRect = heroCardEl.getBoundingClientRect();
        const eRect = el.getBoundingClientRect();
        return {
          left: (eRect.left - cRect.left) / activeScale,
          top: (eRect.top - cRect.top) / activeScale,
          width: eRect.width / activeScale,
          height: eRect.height / activeScale
        };
      };

      const allTidEls = Array.from(afterEl.querySelectorAll('[data-tid]'));
      const isElRevealed = (el) => {
        let cur = el;
        while (cur && afterEl.contains(cur)) {
          const tid = cur.getAttribute('data-tid');
          if (tid && visibleSet.has(tid)) return true;
          cur = cur.parentElement?.closest('[data-tid]');
        }
        return Array.from(el.querySelectorAll('[data-tid]')).some(ch => visibleSet.has(ch.getAttribute('data-tid')));
      };

      const isElNewlyRevealed = (el) => {
        let cur = el;
        while (cur && afterEl.contains(cur)) {
          const tid = cur.getAttribute('data-tid');
          if (tid && newlySet.has(tid)) return true;
          cur = cur.parentElement?.closest('[data-tid]');
        }
        return Array.from(el.querySelectorAll('[data-tid]')).some(ch => newlySet.has(ch.getAttribute('data-tid')));
      };

      // Handle fraction bars & boxes based on child visibility
      afterEl.querySelectorAll('.mv-math-frac').forEach(fracEl => {
        const bar = fracEl.querySelector('.mv-frac-bar');
        if (!bar) return;
        const innerTids = Array.from(fracEl.querySelectorAll('[data-tid]'));
        const anyRev = innerTids.some(t => isElRevealed(t));
        const anyNew = innerTids.some(t => isElNewlyRevealed(t));
        if (!anyRev) {
          bar.style.transform = 'scaleX(0)';
        } else if (anyNew) {
          const ctrl = animate(bar, { scaleX: [0, 1] }, { duration: 0.34, ease: [0.22, 1, 0.36, 1] });
          activeAnimsRef.current.push({ ctrl });
        } else {
          bar.style.transform = '';
        }
      });

      const animQueue = [];
      allTidEls.forEach(el => {
        const tid = el.getAttribute('data-tid');
        if (!isElRevealed(el)) {
          el.style.opacity = '0';
          return;
        }
        const parentTidEl = el.parentElement?.closest('[data-tid]');
        const parentAlreadyAnim = parentTidEl && afterEl.contains(parentTidEl) && isElNewlyRevealed(parentTidEl) && !newlySet.has(tid);

        if (newlySet.has(tid) && !parentAlreadyAnim) {
          animQueue.push(el);
        } else {
          el.style.opacity = '1';
          el.querySelectorAll('.mv-cut-line').forEach(l => { l.style.strokeDashoffset = '0'; });
          el.querySelectorAll('.mv-math-cut-inner').forEach(i => { i.style.opacity = '0.36'; });
          el.querySelectorAll('.mv-root-body.is-cut-bar').forEach(rb => { rb.style.borderTopColor = 'rgba(203,213,225,0.35)'; });
          el.querySelectorAll('.mv-rep-badge').forEach(b => { b.style.opacity = '1'; });
        }
      });

      animQueue.forEach(targetEl => {
        const tid = targetEl.getAttribute('data-tid');
        const fromId = targetEl.getAttribute('data-from') || tid;
        const role = targetEl.getAttribute('data-role') || 'auto';
        const dropFrom = targetEl.getAttribute('data-drop-from');

        let sourceEl = null;
        if (beforeEl) {
          if (dropFrom) sourceEl = beforeEl.querySelector(`[data-hold-id="${dropFrom}"]`);
          else if (role !== 'new') sourceEl = beforeEl.querySelector(`[data-tid="${fromId}"]`);
        }

        if (sourceEl) {
          const src = getLocalRect(sourceEl);
          const dst = getLocalRect(targetEl);
          if (src.width > 0 && dst.width > 0) {
            targetEl.style.opacity = '0';
            const clone = document.createElement('div');
            clone.className = `mv-flying-clone is-${role === 'move' ? 'move' : 'stay'}`;
            clone.innerHTML = sourceEl.innerHTML;
            clone.style.left = `${src.left}px`;
            clone.style.top = `${src.top}px`;
            heroCardEl.appendChild(clone);

            const dx = dst.left - src.left;
            const dy = dst.top - src.top;
            const arcLift = role === 'move' ? Math.min(-20, dy * 0.15 - 22) : 0;
            let morphed = false;
            const ctrl = animate(0, 1, {
              duration: role === 'move' ? 0.58 : 0.44,
              ease: [0.22, 1, 0.36, 1],
              onUpdate: p => {
                if (!morphed && p >= 0.5) { morphed = true; clone.innerHTML = targetEl.innerHTML; }
                const arc = 4 * p * (1 - p);
                clone.style.transform = `translate3d(${dx * p}px, ${dy * p + arcLift * arc}px, 0) scale(${1 + (role === 'move' ? 0.12 * arc : 0)})`;
              },
              onComplete: () => {
                if (clone.parentNode) clone.remove();
                restoreTokenWithChildren(targetEl);
              }
            });
            activeAnimsRef.current.push({ ctrl, clone, targetEl, onFlush: () => restoreTokenWithChildren(targetEl) });
            return;
          }
        }

        const isSvgNode = targetEl instanceof SVGElement || Boolean(targetEl.classList?.contains('mv-svg-item'));
        const curvePaths = Array.from(targetEl.querySelectorAll('.mv-plot-curve'));
        if (curvePaths.length > 0) {
          targetEl.style.opacity = '1';
          curvePaths.forEach(p => {
            const cCtrl = animate(1, 0, {
              duration: 0.72,
              ease: [0.22, 1, 0.36, 1],
              onUpdate: v => { p.style.strokeDashoffset = `${v}`; }
            });
            activeAnimsRef.current.push({ ctrl: cCtrl, targetEl });
          });
        } else if (isSvgNode) {
          const ctrl = animate(targetEl, { opacity: [0, 1] }, { duration: 0.38, ease: [0.22, 1, 0.36, 1] });
          activeAnimsRef.current.push({ ctrl, targetEl });
        } else {
          const ctrl = animate(targetEl, { opacity: [0, 1], scale: [0.78, 1], y: [8, 0] }, {
            duration: 0.36,
            ease: [0.34, 1.56, 0.64, 1]
          });
          activeAnimsRef.current.push({ ctrl, targetEl });
        }

        targetEl.querySelectorAll('.mv-cut-line').forEach(line => {
          const cutCtrl = animate(1, 0, {
            duration: 0.34,
            delay: 0.18,
            ease: [0.22, 1, 0.36, 1],
            onUpdate: v => { line.style.strokeDashoffset = `${v}`; }
          });
          activeAnimsRef.current.push({ ctrl: cutCtrl });
        });
        targetEl.querySelectorAll('.mv-math-cut-inner').forEach(inner => {
          const fadeCtrl = animate(inner, { opacity: [1, 0.36] }, { duration: 0.25, delay: 0.3 });
          activeAnimsRef.current.push({ ctrl: fadeCtrl });
        });
        targetEl.querySelectorAll('.mv-root-body.is-cut-bar').forEach(rb => {
          const barCtrl = animate(rb, { borderTopColor: ['rgba(203,213,225,1)', 'rgba(203,213,225,0.35)'] }, { duration: 0.25, delay: 0.3 });
          activeAnimsRef.current.push({ ctrl: barCtrl });
        });
        targetEl.querySelectorAll('.mv-root-body.is-cut-bar').forEach(rb => {
          const barCtrl = animate(rb, { borderTopColor: ['rgba(203,213,225,1)', 'rgba(203,213,225,0.35)'] }, { duration: 0.25, delay: 0.3 });
          activeAnimsRef.current.push({ ctrl: barCtrl });
        });
        targetEl.querySelectorAll('.mv-rep-badge').forEach(badge => {
          const repCtrl = animate(badge, { opacity: [0, 1], scale: [0.4, 1], y: [6, 0] }, {
            duration: 0.34,
            delay: 0.35,
            ease: [0.34, 1.56, 0.64, 1]
          });
          activeAnimsRef.current.push({ ctrl: repCtrl });
        });
      });
    };

    const runGuidedCurveTransition = (curveMeta, startCam, endCam, onArrive) => {
      stopCameraTween();
      const { pathEl, length } = curveMeta;
      const vpW = viewportRef.current.clientWidth || 360;
      const vpH = viewportRef.current.clientHeight || 500;
      const baseBridgeScale = Math.max(0.32, Math.min(startCam.scale, endCam.scale) * 0.84);

      camCtrlRef.current = animate(0, 1, {
        duration: 0.92,
        ease: [0.42, 0, 0.24, 1],
        onUpdate: (p) => {
          const smoothP = p * p * (3 - 2 * p);
          const wBridge = Math.sin(Math.PI * p);

          pathEl.style.strokeDashoffset = `${length * (1 - p)}`;
          const pt = pathEl.getPointAtLength(Math.min(length, p * length));

          const curScale = startCam.scale + (endCam.scale - startCam.scale) * smoothP
            + (baseBridgeScale - (startCam.scale + (endCam.scale - startCam.scale) * smoothP)) * wBridge;

          const linearX = startCam.x + (endCam.x - startCam.x) * smoothP;
          const linearY = startCam.y + (endCam.y - startCam.y) * smoothP;
          const tipCamX = vpW * 0.5 - pt.x * curScale;
          const tipCamY = vpH * 0.5 - pt.y * curScale;

          applyTransformInstant({
            scale: curScale,
            x: linearX + (tipCamX - linearX) * (wBridge * 0.68),
            y: linearY + (tipCamY - linearY) * (wBridge * 0.68)
          });
        },
        onComplete: () => {
          camCtrlRef.current = null;
          applyTransformInstant(endCam);
          if (onArrive) onArrive();
        }
      });
    };

    const connectorSpecs = [];
    const focusRefs = { colEl: null, heroCardEl: null, beforeEl: null, afterEl: null };

    rowsRootRef.current.innerHTML = '';
    const treeEl = buildCanvasSubtreeEl(rootNodeRef.current, connectorSpecs, focusRefs);
    rowsRootRef.current.appendChild(treeEl);

    // Measure & draw connectors at identity transform
    transformLayerRef.current.style.transform = 'translate3d(0px, 0px, 0) scale(1)';
    const { guidePluckMeta, guideReturnMeta } = drawCanvasConnectors(connectorSpecs, pendingPluckIdRef.current, pendingReturnIdRef.current);
    pendingPluckIdRef.current = null;
    pendingReturnIdRef.current = null;
    pendingGuideReturnIdRef.current = null;

    const opts = cameraOptsRef.current || {};
    let targetCam = null;
    if (opts.animateCamera !== false) {
      if (isOverviewRef.current) {
        targetCam = computeCameraForFocus(stageInnerRef.current, 1.0, 0.24, 16, 20);
      } else if (focusRefs.heroCardEl && focusRefs.colEl) {
        const vpH = viewportRef.current.clientHeight || 500;
        const colRect = focusRefs.colEl.getBoundingClientRect();
        const heroRect = focusRefs.heroCardEl.getBoundingClientRect();
        const focusTarget = colRect.height <= vpH * 0.92 ? focusRefs.colEl : focusRefs.heroCardEl;
        targetCam = computeCameraForFocus(focusTarget, 1.02, 0.55, 18, 26);
        if (focusTarget === focusRefs.heroCardEl && heroRect.height < vpH * 0.45) {
          targetCam.scale = Math.min(1.02, computeCameraForFocus(focusRefs.colEl, 1.02, 0.72, 18, 26).scale);
          const stageRect = stageInnerRef.current.getBoundingClientRect();
          const hCx = ((heroRect.left + heroRect.right) * 0.5) - stageRect.left;
          const hCy = ((heroRect.top + heroRect.bottom) * 0.5) - stageRect.top;
          const vpW = viewportRef.current.clientWidth || 360;
          targetCam.x = vpW * 0.5 - hCx * targetCam.scale;
          targetCam.y = vpH * 0.48 - hCy * targetCam.scale;
        }
      }
    }

    // Restore current transform before starting smooth glide (zero snap!)
    const startCam = { ...camStateRef.current };
    applyTransformInstant(startCam);

    const isAudioProgressive = Boolean(
      isAudioModeRef.current &&
      audioProgressiveRef.current &&
      !focusedCol.isRevealed &&
      focusRefs.heroCardEl &&
      focusRefs.afterEl
    );
    const willAnimateHero = Boolean(!isAudioProgressive && focusRefs.heroCardEl && shouldAnimateHeroRef.current && focusRefs.afterEl);

    if (guidePluckMeta && targetCam) {
      if (willAnimateHero) {
        primeHeroForStoryReveal(focusRefs.heroCardEl, focusRefs.beforeEl, focusRefs.afterEl);
      }
      runGuidedCurveTransition(guidePluckMeta, startCam, targetCam, () => {
        if (willAnimateHero) {
          animateHeroTransition(focusRefs.heroCardEl, focusRefs.beforeEl, focusRefs.afterEl);
        }
      });
    } else if (guideReturnMeta && targetCam) {
      if (isAudioProgressive) {
        animateProgressiveTokens(focusRefs.heroCardEl, focusRefs.beforeEl, focusRefs.afterEl, audioVisibleTokensRef.current, audioNewlyRevealedTokensRef.current);
        audioNewlyRevealedTokensRef.current = new Set();
      }
      // Hold pulse until camera lands on the parent equation
      if (focusRefs.afterEl) {
        focusRefs.afterEl.querySelectorAll('.mv-plug-pulse').forEach(el => el.classList.remove('mv-plug-pulse'));
      }
      runGuidedCurveTransition(guideReturnMeta, startCam, targetCam, () => {
        if (focusRefs.afterEl) {
          focusRefs.afterEl.querySelectorAll('.is-accent').forEach(el => el.classList.add('mv-plug-pulse'));
        }
      });
    } else {
      if (targetCam) {
        const dur = opts.cameraDuration !== undefined ? opts.cameraDuration : (opts.instantCamera ? 0 : 0.48);
        tweenCameraTo(targetCam, dur);
      }
      if (isAudioProgressive) {
        animateProgressiveTokens(focusRefs.heroCardEl, focusRefs.beforeEl, focusRefs.afterEl, audioVisibleTokensRef.current, audioNewlyRevealedTokensRef.current);
        audioNewlyRevealedTokensRef.current = new Set();
      } else if (willAnimateHero) {
        primeHeroForStoryReveal(focusRefs.heroCardEl, focusRefs.beforeEl, focusRefs.afterEl);
        animateHeroTransition(focusRefs.heroCardEl, focusRefs.beforeEl, focusRefs.afterEl);
      }
    }
  }, [renderTick, hasLesson, flushActiveAnimations, focusColumnStep, jumpToStep, jumpFrame, openDetailBranch, handleNextStep, tweenCameraTo, stopCameraTween, triggerCanvasRender]);
  // Pan, Pinch-Zoom & Wheel Interaction Listeners
  useEffect(() => {
    const vp = viewportRef.current;
    if (!vp) return;

    const activePointers = new Map();
    let dragBaseX = 0, dragBaseY = 0, dragStartX = 0, dragStartY = 0;
    let pinchStartDist = 0, pinchStartScale = 1, pinchWorldX = 0, pinchWorldY = 0;

    const initPinchFromPointers = () => {
      const pts = Array.from(activePointers.values());
      if (pts.length < 2) return;
      pinchStartDist = Math.max(12, Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y));
      pinchStartScale = camStateRef.current.scale;
      const vpRect = vp.getBoundingClientRect();
      const midX = (pts[0].x + pts[1].x) * 0.5 - vpRect.left;
      const midY = (pts[0].y + pts[1].y) * 0.5 - vpRect.top;
      pinchWorldX = (midX - camStateRef.current.x) / camStateRef.current.scale;
      pinchWorldY = (midY - camStateRef.current.y) / camStateRef.current.scale;
    };

    const onPointerDown = (e) => {
      if (e.target.closest('input, textarea, select, .mv-hud')) return;
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      stopCameraTween();

      // Prune stale ghost pointers older than 12s
      const now = Date.now();
      for (const [pid, info] of activePointers.entries()) {
        if (now - info.ts > 12000) activePointers.delete(pid);
      }

      activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY, type: e.pointerType, ts: now });
      if (activePointers.size === 1) {
        dragMovedRef.current = false;
        dragStartX = e.clientX;
        dragStartY = e.clientY;
        dragBaseX = camStateRef.current.x;
        dragBaseY = camStateRef.current.y;
      } else if (activePointers.size === 2) {
        dragMovedRef.current = true;
        initPinchFromPointers();
      }
    };

    const onPointerMove = (e) => {
      if (!activePointers.has(e.pointerId)) return;
      if (e.pointerType === 'mouse' && (e.buttons & 1) === 0) {
        activePointers.delete(e.pointerId);
        return;
      }
      activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY, type: e.pointerType, ts: Date.now() });

      if (activePointers.size === 1) {
        const dx = e.clientX - dragStartX;
        const dy = e.clientY - dragStartY;
        if (!dragMovedRef.current && Math.hypot(dx, dy) > 6) {
          dragMovedRef.current = true;
          try { vp.setPointerCapture(e.pointerId); } catch {}
        }
        if (dragMovedRef.current) {
          applyTransformInstant({
            ...camStateRef.current,
            x: dragBaseX + dx,
            y: dragBaseY + dy
          });
        }
      } else if (activePointers.size === 2) {
        const pts = Array.from(activePointers.values());
        const dist = Math.max(12, Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y));
        const nextScale = Math.max(0.22, Math.min(1.65, pinchStartScale * (dist / pinchStartDist)));
        const vpRect = vp.getBoundingClientRect();
        const midX = (pts[0].x + pts[1].x) * 0.5 - vpRect.left;
        const midY = (pts[0].y + pts[1].y) * 0.5 - vpRect.top;
        applyTransformInstant({
          scale: nextScale,
          x: midX - pinchWorldX * nextScale,
          y: midY - pinchWorldY * nextScale
        });
      }
    };

    const onPointerUp = (e) => {
      try { if (vp.hasPointerCapture?.(e.pointerId)) vp.releasePointerCapture(e.pointerId); } catch {}
      activePointers.delete(e.pointerId);
      if (activePointers.size === 1) {
        const rem = Array.from(activePointers.values())[0];
        dragStartX = rem.x;
        dragStartY = rem.y;
        dragBaseX = camStateRef.current.x;
        dragBaseY = camStateRef.current.y;
      } else if (activePointers.size === 0) {
        setTimeout(() => { dragMovedRef.current = false; }, 60);
      }
    };

    // Hardware touch truth sync: purges any ghost pointers missed by pointerup/pointercancel
    const onTouchSync = (e) => {
      if (e.touches.length === 0) {
        activePointers.clear();
        setTimeout(() => { dragMovedRef.current = false; }, 60);
      } else if (e.touches.length === 1 && activePointers.size > 1) {
        const entries = Array.from(activePointers.entries());
        const latest = entries[entries.length - 1];
        activePointers.clear();
        if (latest) {
          const t = e.touches[0];
          activePointers.set(latest[0], { x: t.clientX, y: t.clientY, type: 'touch', ts: Date.now() });
          dragStartX = t.clientX;
          dragStartY = t.clientY;
          dragBaseX = camStateRef.current.x;
          dragBaseY = camStateRef.current.y;
        }
      }
    };

    const onWindowBlur = () => {
      activePointers.clear();
      dragMovedRef.current = false;
    };

    const onWheel = (e) => {
      e.preventDefault();
      const factor = e.deltaY < 0 ? 1.12 : 1 / 1.12;
      zoomCanvasBy(factor, e.clientX, e.clientY, 0.14);
    };

    vp.addEventListener('pointerdown', onPointerDown);
    vp.addEventListener('pointermove', onPointerMove);
    vp.addEventListener('pointerup', onPointerUp);
    vp.addEventListener('pointercancel', onPointerUp);
    vp.addEventListener('touchend', onTouchSync, { passive: true });
    vp.addEventListener('touchcancel', onTouchSync, { passive: true });
    window.addEventListener('pointerup', onPointerUp);
    window.addEventListener('pointercancel', onPointerUp);
    window.addEventListener('blur', onWindowBlur);
    vp.addEventListener('wheel', onWheel, { passive: false });

    return () => {
      vp.removeEventListener('pointerdown', onPointerDown);
      vp.removeEventListener('pointermove', onPointerMove);
      vp.removeEventListener('pointerup', onPointerUp);
      vp.removeEventListener('pointercancel', onPointerUp);
      vp.removeEventListener('touchend', onTouchSync);
      vp.removeEventListener('touchcancel', onTouchSync);
      window.removeEventListener('pointerup', onPointerUp);
      window.removeEventListener('pointercancel', onPointerUp);
      window.removeEventListener('blur', onWindowBlur);
      vp.removeEventListener('wheel', onWheel);
    };
  }, [stopCameraTween, zoomCanvasBy]);

  // Cleanup animations, audio timer & status poll on unmount
  useEffect(() => {
    return () => {
      flushActiveAnimations();
      stopCameraTween();
      cancelAnimationFrame(audioRafRef.current);
      clearTimeout(audioPollTimerRef.current);
    };
  }, [flushActiveAnimations, stopCameraTween]);

  // Temporary Building-Phase Helpers
  const handleSelectTempPreset = (preset) => {
    const check = validateAndSanitizeLessonJSON(preset.data);
    if (check.ok && check.data) {
      setActiveTempKey(preset.key);
      setIsTempBarOpen(false);
      loadNormalizedLesson(check.data);
    }
  };

  const handleRunPasteValidation = (andPlay) => {
    const raw = pasteInput.trim();
    if (!raw) {
      setPasteMsg({ ok: false, text: 'መጀመሪያ JSON እዚህ ለጥፍ!' });
      return;
    }
    const check = validateAndSanitizeLessonJSON(raw);
    if (!check.ok) {
      setPasteMsg({ ok: false, text: `✕ ${check.errors.join(' | ')}` });
      return;
    }
    setPasteMsg({
      ok: true,
      text: `✓ Valid! ${check.stats.beats} steps, ${check.stats.details} detail views, ${check.stats.trackedIds} tracked IDs`
    });
    if (andPlay) {
      setActiveTempKey('pasted');
      setIsTempBarOpen(false);
      loadNormalizedLesson(check.data);
      setIsPasteModalOpen(false);
    }
  };

  const handleToggleMapOverview = () => {
    if (countOpenBranches() === 0) return;
    isOverviewRef.current = !isOverviewRef.current;
    triggerCanvasRender(false, { animateCamera: true, cameraDuration: 0.48 });
  };

  const handleResetAll = () => {
    if (!activeLessonRef.current) return;
    loadNormalizedLesson(activeLessonRef.current);
  };
  // =========================================================================
  // AUDIO TUTOR ENGINE (Deterministic Sync, Progressive Writing & Branching)
  // =========================================================================
  const ensureColumnForBranchPath = useCallback((branchPath) => {
    let curCol = rootNodeRef.current;
    if (!curCol) return null;
    for (const branchKey of branchPath) {
      let child = curCol.childrenMap.get(branchKey);
      if (!child) {
        const [bStr, fStr] = branchKey.split(':');
        const bIdx = parseInt(bStr, 10);
        const fIdx = parseInt(fStr, 10) || 0;
        const beat = curCol.beats[bIdx];
        const frames = getBeatFrames(beat);
        const frameObj = frames[fIdx];
        if (!frameObj?.detail?.beats?.length) break;
        child = createColumnNode({
          title: frameObj.detail.title || frameObj.label || 'Detailed steps',
          beats: frameObj.detail.beats,
          parentId: curCol.id,
          anchorBeatIdx: bIdx,
          anchorFrameIdx: fIdx,
          highlightIds: frameObj.highlightPrev || [],
          landedIds: collectAccentIds(frameObj.tokens)
        });
        curCol.childrenMap.set(branchKey, child);
      }
      curCol = child;
    }
    return curCol;
  }, []);

  const stepHasWriteCuesInTimeline = useCallback((stepEntry, timeline, cueStartIdx) => {
    if (!stepEntry || !stepEntry.tokenIds || stepEntry.tokenIds.size === 0) return false;
    for (let i = cueStartIdx + 1; i < timeline.length; i++) {
      const c = timeline[i];
      if (c.type === 'math_step' || c.type === 'math_branch' || c.type === 'math_plug_back' || c.type === 'math_checkpoint') {
        break;
      }
      if (c.type === 'math_write' && c.target) {
        const tids = String(c.target).split(',').map(s => s.trim()).filter(Boolean);
        if (tids.some(tid => stepEntry.tokenIds.has(tid))) return true;
      }
    }
    return false;
  }, []);

  const resumeAudioAfterCheckpoint = useCallback((checkpointTime) => {
    if (checkpointTime !== undefined && checkpointTime !== null) {
      completedCheckpointTimesRef.current.add(Number(checkpointTime).toFixed(2));
    }
    setPausedForCheckpoint(null);
    if (!isAudioModeRef.current) return;
    if (audioElRef.current && activeLessonRef.current?.audio_url) {
      audioElRef.current.play()
        .then(() => setIsAudioPlaying(true))
        .catch(() => setIsAudioPlaying(false));
    } else {
      simTickPerfRef.current = performance.now();
      setIsAudioPlaying(true);
    }
  }, []);

  const syncAudioTimelineToTime = useCallback((targetTime, isScrubJump = false) => {
    const lesson = activeLessonRef.current;
    if (!lesson || !Array.isArray(lesson.cue_timeline) || lesson.cue_timeline.length === 0) return;

    const timeline = lesson.cue_timeline;
    const { stepMap, branchMap } = lessonIndexRef.current;

    const jumpedBackward = targetTime + 0.05 < lastAppliedAudioTimeRef.current;
    let activeCueIdx = -1;
    for (let i = 0; i < timeline.length; i++) {
      if ((timeline[i].time || 0) <= targetTime) activeCueIdx = i;
      else break;
    }

    const skippedMultiple = (activeCueIdx - lastProcessedCueIdxRef.current) > 1;
    const mustRebuild = isScrubJump || jumpedBackward || skippedMultiple || lastProcessedCueIdxRef.current === -1;

    if (!mustRebuild && activeCueIdx === lastProcessedCueIdxRef.current) {
      lastAppliedAudioTimeRef.current = targetTime;
      return;
    }

    const applyCueMutation = (cue, cueIdx, allowAnimations) => {
      const cType = cue.type;
      const cTarget = String(cue.target || '').trim();

      if (cType === 'math_step') {
        const entry = stepMap.get(cTarget);
        if (!entry) return { camOpts: null, animateHero: false };
        const col = ensureColumnForBranchPath(entry.branchPath);
        if (!col) return { camOpts: null, animateHero: false };

        col.activeIdx = entry.beatIdx;
        col.frameIdx = entry.frameIdx || 0;
        const usesProgressive = stepHasWriteCuesInTimeline(entry, timeline, cueIdx);
        col.isRevealed = !usesProgressive;

        audioProgressiveRef.current = usesProgressive;
        audioVisibleTokensRef.current = new Set();
        audioNewlyRevealedTokensRef.current = new Set();
        audioHighlightTokensRef.current = new Set();

        navPathRef.current = findPathToNode(col.id);
        isOverviewRef.current = false;
        syncBranchCompletionState(col);

        return {
          camOpts: { animateCamera: true, instantCamera: !allowAnimations, cameraDuration: 0.45 },
          animateHero: allowAnimations && !usesProgressive
        };
      }

      if (cType === 'math_highlight') {
        if (!cTarget || cTarget === 'clear' || cTarget === 'none') {
          audioHighlightTokensRef.current = new Set();
        } else {
          const tids = cTarget.split(',').map(s => s.trim()).filter(Boolean);
          audioHighlightTokensRef.current = new Set(tids);
        }
        return {
          camOpts: { animateCamera: false },
          animateHero: false
        };
      }

      if (cType === 'math_write') {
        const tids = cTarget.split(',').map(s => s.trim()).filter(Boolean);
        const col = getCurrentColNode();
        if (!col) return { camOpts: null, animateHero: false };
        audioProgressiveRef.current = true;
        const newly = new Set();
        tids.forEach(tid => {
          if (!audioVisibleTokensRef.current.has(tid)) newly.add(tid);
          audioVisibleTokensRef.current.add(tid);
        });
        audioNewlyRevealedTokensRef.current = newly;
        return {
          camOpts: { animateCamera: false },
          animateHero: allowAnimations
        };
      }

      if (cType === 'math_reveal') {
        const col = getCurrentColNode();
        if (!col) return { camOpts: null, animateHero: false };
        col.isRevealed = true;
        audioProgressiveRef.current = false;
        audioNewlyRevealedTokensRef.current = new Set();
        syncBranchCompletionState(col);
        return {
          camOpts: { animateCamera: true, instantCamera: !allowAnimations },
          animateHero: allowAnimations
        };
      }

      if (cType === 'math_branch') {
        const br = branchMap.get(cTarget);
        if (!br) return { camOpts: null, animateHero: false };
        const parentCol = ensureColumnForBranchPath(br.parentBranchPath);
        if (!parentCol) return { camOpts: null, animateHero: false };

        parentCol.activeIdx = br.beatIdx;
        parentCol.frameIdx = br.frameIdx;
        parentCol.isRevealed = true;

        let childCol = parentCol.childrenMap.get(br.branchKey);
        if (!childCol) {
          childCol = createColumnNode({
            title: br.detail.title || 'Detailed steps',
            beats: br.detail.beats,
            parentId: parentCol.id,
            anchorBeatIdx: br.beatIdx,
            anchorFrameIdx: br.frameIdx,
            highlightIds: br.highlightIds,
            landedIds: br.landedIds
          });
          parentCol.childrenMap.set(br.branchKey, childCol);
        }

        childCol.activeIdx = 0;
        childCol.frameIdx = 0;
        childCol.isRevealed = true;
        audioProgressiveRef.current = false;
        audioVisibleTokensRef.current = new Set();
        audioNewlyRevealedTokensRef.current = new Set();
        audioHighlightTokensRef.current = new Set();

        if (allowAnimations) pendingPluckIdRef.current = childCol.id;
        navPathRef.current = findPathToNode(childCol.id);
        isOverviewRef.current = false;

        return {
          camOpts: { animateCamera: true, instantCamera: !allowAnimations, cameraDuration: 0.68 },
          animateHero: allowAnimations
        };
      }

      if (cType === 'math_plug_back') {
        if (navPathRef.current.length <= 1) return { camOpts: null, animateHero: false };
        const leavingColId = navPathRef.current[navPathRef.current.length - 1];
        const leavingCol = nodeRegistryRef.current.get(leavingColId);
        if (leavingCol) {
          markBranchFinished(leavingCol);
          if (allowAnimations) {
            pendingGuideReturnIdRef.current = leavingCol.id;
            pulseAnchorKeyRef.current = `${leavingCol.parentId}:${leavingCol.anchorBeatIdx}:${leavingCol.anchorFrameIdx}`;
          }
        }
        navPathRef.current = navPathRef.current.slice(0, navPathRef.current.length - 1);
        isOverviewRef.current = false;

        const parentCol = getCurrentColNode();
        const usesProgressive = parentCol ? (() => {
          const b = parentCol.beats[parentCol.activeIdx];
          const fr = getBeatFrames(b)[parentCol.frameIdx || 0];
          const sId = fr?.id || b?.id;
          const entry = sId ? stepMap.get(sId) : null;
          return entry ? stepHasWriteCuesInTimeline(entry, timeline, cueIdx) : false;
        })() : false;

        if (parentCol) {
          parentCol.isRevealed = !usesProgressive;
          audioProgressiveRef.current = usesProgressive;
          audioVisibleTokensRef.current = new Set();
          audioNewlyRevealedTokensRef.current = new Set();
          audioHighlightTokensRef.current = new Set();
        }

        return {
          camOpts: { animateCamera: true, instantCamera: !allowAnimations, cameraDuration: 0.68 },
          animateHero: false
        };
      }

      if (cType === 'math_checkpoint') {
        const entry = stepMap.get(cTarget);
        if (entry) {
          const col = ensureColumnForBranchPath(entry.branchPath);
          if (col) {
            col.activeIdx = entry.beatIdx;
            col.frameIdx = 0;
            col.isRevealed = true;
            navPathRef.current = findPathToNode(col.id);
          }
        }
        isOverviewRef.current = false;
        audioProgressiveRef.current = false;
        audioHighlightTokensRef.current = new Set();

        const cpKey = Number(cue.time).toFixed(2);
        if (allowAnimations && !completedCheckpointTimesRef.current.has(cpKey)) {
          if (audioElRef.current && !audioElRef.current.paused) {
            try { audioElRef.current.pause(); } catch (e) {}
          }
          setIsAudioPlaying(false);
          setPausedForCheckpoint({ time: cue.time, stepId: cTarget });
        }

        return {
          camOpts: { animateCamera: true, instantCamera: !allowAnimations, cameraDuration: 0.45 },
          animateHero: allowAnimations
        };
      }

      if (cType === 'math_map' || cType === 'math_overview') {
        isOverviewRef.current = true;
        return {
          camOpts: { animateCamera: true, instantCamera: !allowAnimations, cameraDuration: 0.55 },
          animateHero: false
        };
      }

      if (cType === 'math_focus') {
        isOverviewRef.current = false;
        return {
          camOpts: { animateCamera: true, instantCamera: !allowAnimations, cameraDuration: 0.48 },
          animateHero: false
        };
      }

      return { camOpts: null, animateHero: false };
    };

    if (mustRebuild) {
      flushActiveAnimations();
      stopCameraTween();
      nodeRegistryRef.current.clear();
      nodeCounterRef.current = 0;
      isOverviewRef.current = false;
      pulseAnchorKeyRef.current = null;
      pendingPluckIdRef.current = null;
      pendingReturnIdRef.current = null;
      pendingGuideReturnIdRef.current = null;
      audioProgressiveRef.current = false;
      audioVisibleTokensRef.current = new Set();
      audioNewlyRevealedTokensRef.current = new Set();
      audioHighlightTokensRef.current = new Set();
      setPausedForCheckpoint(null);

      const root = createColumnNode({ title: lesson.title, beats: lesson.beats });
      rootNodeRef.current = root;
      navPathRef.current = [root.id];

      if (activeCueIdx >= 0) {
        for (let i = 0; i <= activeCueIdx; i++) {
          applyCueMutation(timeline[i], i, false);
        }
      } else {
        root.activeIdx = 0;
        root.frameIdx = 0;
        root.isRevealed = true;
      }

      lastProcessedCueIdxRef.current = activeCueIdx;
      lastAppliedAudioTimeRef.current = targetTime;
      triggerCanvasRender(false, { animateCamera: true, instantCamera: true });
      return;
    }

    let finalCamOpts = { animateCamera: false };
    let finalAnimateHero = false;
    for (let i = lastProcessedCueIdxRef.current + 1; i <= activeCueIdx; i++) {
      const res = applyCueMutation(timeline[i], i, true);
      if (res.camOpts) finalCamOpts = res.camOpts;
      if (res.animateHero) finalAnimateHero = true;
    }
    lastProcessedCueIdxRef.current = activeCueIdx;
    lastAppliedAudioTimeRef.current = targetTime;
    triggerCanvasRender(finalAnimateHero, finalCamOpts);
  }, [ensureColumnForBranchPath, stepHasWriteCuesInTimeline, flushActiveAnimations, stopCameraTween, triggerCanvasRender]);

  useEffect(() => {
    if (!isAudioMode || !isAudioPlaying) {
      cancelAnimationFrame(audioRafRef.current);
      return;
    }

    const tick = () => {
      const nowPerf = performance.now();
      const deltaSec = (nowPerf - simTickPerfRef.current) / 1000;
      simTickPerfRef.current = nowPerf;

      const hasRealAudio = Boolean(activeLessonRef.current?.audio_url && audioElRef.current?.src);
      let t = simTimeAccRef.current;

      if (hasRealAudio && audioElRef.current) {
        t = audioElRef.current.currentTime || 0;
        simTimeAccRef.current = t;
      } else {
        t += deltaSec * audioPlaybackRate;
        simTimeAccRef.current = t;
        if (audioDuration > 0 && t >= audioDuration) {
          setAudioCurrentTime(audioDuration);
          syncAudioTimelineToTime(audioDuration, false);
          setIsAudioPlaying(false);
          return;
        }
      }

      setAudioCurrentTime(t);
      syncAudioTimelineToTime(t, false);
      audioRafRef.current = requestAnimationFrame(tick);
    };

    simTickPerfRef.current = performance.now();
    audioRafRef.current = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(audioRafRef.current);
  }, [isAudioMode, isAudioPlaying, audioPlaybackRate, audioDuration, syncAudioTimelineToTime]);

  const launchReadyAudioPlayback = useCallback((lesson) => {
    isAudioModeRef.current = true;
    setIsAudioMode(true);
    setAudioPrepStatus(null);
    setPausedForCheckpoint(null);
    completedCheckpointTimesRef.current = new Set();
    lastProcessedCueIdxRef.current = -1;
    lastAppliedAudioTimeRef.current = -1;
    simTimeAccRef.current = 0;
    setAudioCurrentTime(0);
    syncAudioTimelineToTime(0, true);

    setTimeout(() => {
      if (lesson.audio_url && audioElRef.current) {
        audioElRef.current.currentTime = 0;
        audioElRef.current.playbackRate = audioPlaybackRate;
        audioElRef.current.play()
          .then(() => setIsAudioPlaying(true))
          .catch(() => setIsAudioPlaying(false));
      } else {
        simTickPerfRef.current = performance.now();
        setIsAudioPlaying(true);
      }
    }, 80);
  }, [audioPlaybackRate, syncAudioTimelineToTime]);

  const pollMathAudioUntilReady = useCallback((lessonId) => {
    clearTimeout(audioPollTimerRef.current);
    const tickPoll = async () => {
      try {
        const res = await invokeMathSolver({ action: 'get_status', lesson_id: lessonId });
        const row = res?.lesson;
        if (!row || activeLessonRef.current?.id !== lessonId) return;

        if (row.status === 'ready' && row.audio_url) {
          const merged = {
            ...activeLessonRef.current,
            audio_url: row.audio_url,
            duration_seconds: row.duration_seconds,
            cue_timeline: row.cue_timeline || [],
            word_timestamps: row.word_timestamps || []
          };
          activeLessonRef.current = merged;
          setAudioDuration(row.duration_seconds || 0);
          setRenderTick(t => t + 1);
          launchReadyAudioPlayback(merged);
          return;
        }

        if (row.status === 'failed') {
          setAudioPrepStatus({
            status: 'failed',
            message: row.error_message || 'Audio generation failed. Tap Teach me in audio to retry.'
          });
          return;
        }

        const statusLabels = {
          queued: 'Queued for Amharic voice synthesis...',
          processing: 'Generating Amharic voice...',
          audio_ready: 'Syncing chalkboard cues & timeline...'
        };
        setAudioPrepStatus({
          status: row.status,
          message: statusLabels[row.status] || 'Preparing your audio tutor...'
        });
        audioPollTimerRef.current = setTimeout(tickPoll, 4000);
      } catch (err) {
        setAudioPrepStatus({ status: 'error', message: err.message || 'Status poll failed.' });
      }
    };
    audioPollTimerRef.current = setTimeout(tickPoll, 3500);
  }, [launchReadyAudioPlayback]);

  const handleStartAudioLesson = async () => {
    const lesson = activeLessonRef.current;
    if (!lesson) return;

    const hasReadyMedia = Boolean(lesson.audio_url || (Array.isArray(lesson.cue_timeline) && lesson.cue_timeline.length > 0));
    if (hasReadyMedia) {
      launchReadyAudioPlayback(lesson);
      return;
    }

    if (!lesson.id || audioPrepStatus?.status === 'queued' || audioPrepStatus?.status === 'processing' || audioPrepStatus?.status === 'audio_ready') {
      return;
    }

    setAudioPrepStatus({ status: 'queued', message: 'Initiating Amharic audio pipeline...' });
    try {
      const res = await invokeMathSolver({ action: 'request_audio', lesson_id: lesson.id });
      if (res?.status === 'ready' && res?.lesson?.audio_url) {
        const merged = {
          ...activeLessonRef.current,
          audio_url: res.lesson.audio_url,
          duration_seconds: res.lesson.duration_seconds,
          cue_timeline: res.lesson.cue_timeline || [],
          word_timestamps: res.lesson.word_timestamps || []
        };
        activeLessonRef.current = merged;
        setAudioDuration(res.lesson.duration_seconds || 0);
        setRenderTick(t => t + 1);
        launchReadyAudioPlayback(merged);
        return;
      }
      setAudioPrepStatus({
        status: res?.status || 'queued',
        message: 'Pipeline started! Synthesizing voice & syncing cues...'
      });
      pollMathAudioUntilReady(lesson.id);
    } catch (err) {
      setAudioPrepStatus({ status: 'error', message: err.message || 'Could not start audio pipeline.' });
    }
  };

  const handleExitAudioMode = () => {
    resetAudioSessionState();
    if (activeLessonRef.current) {
      const lesson = activeLessonRef.current;
      flushActiveAnimations();
      stopCameraTween();
      nodeRegistryRef.current.clear();
      nodeCounterRef.current = 0;
      isOverviewRef.current = false;
      const root = createColumnNode({ title: lesson.title, beats: lesson.beats });
      rootNodeRef.current = root;
      navPathRef.current = [root.id];
      triggerCanvasRender(true, { animateCamera: true, instantCamera: true });
    }
  };

  const handleToggleAudioPlay = () => {
    if (pausedForCheckpoint) return;
    const hasRealAudio = Boolean(activeLessonRef.current?.audio_url && audioElRef.current);
    if (!hasRealAudio) {
      simTickPerfRef.current = performance.now();
      setIsAudioPlaying(v => !v);
      return;
    }
    if (audioElRef.current.paused) {
      audioElRef.current.play()
        .then(() => setIsAudioPlaying(true))
        .catch(() => setIsAudioPlaying(false));
    } else {
      audioElRef.current.pause();
      setIsAudioPlaying(false);
    }
  };

  const seekAudioTo = (targetSec) => {
    const maxD = audioDuration || activeLessonRef.current?.duration_seconds || targetSec;
    const clamped = Math.max(0, Math.min(maxD, targetSec));
    const nextCompleted = new Set();
    completedCheckpointTimesRef.current.forEach(k => {
      if (parseFloat(k) < clamped - 0.5) nextCompleted.add(k);
    });
    completedCheckpointTimesRef.current = nextCompleted;

    simTimeAccRef.current = clamped;
    if (audioElRef.current && activeLessonRef.current?.audio_url) {
      try { audioElRef.current.currentTime = clamped; } catch (e) {}
    }
    setAudioCurrentTime(clamped);
    syncAudioTimelineToTime(clamped, true);
  };

  const handleAudioBarScrub = (e) => {
    if (!audioProgressRef.current || audioDuration <= 0) return;
    const rect = audioProgressRef.current.getBoundingClientRect();
    const pct = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    seekAudioTo(pct * audioDuration);
  };

  const handleCycleAudioSpeed = () => {
    const speeds = [1.0, 1.25, 1.5, 2.0];
    const next = speeds[(speeds.indexOf(audioPlaybackRate) + 1) % speeds.length];
    setAudioPlaybackRate(next);
    if (audioElRef.current) audioElRef.current.playbackRate = next;
  };

  const activeCaptionWords = useMemo(() => {
    const words = activeLessonRef.current?.word_timestamps;
    if (!isAudioMode || !ccEnabled || !Array.isArray(words) || words.length === 0) return [];
    let lo = 0, hi = words.length - 1, activeIdx = 0;
    while (lo <= hi) {
      const mid = (lo + hi) >> 1;
      if ((words[mid].start || 0) <= audioCurrentTime) { activeIdx = mid; lo = mid + 1; }
      else hi = mid - 1;
    }
    const startIdx = Math.max(0, activeIdx - 2);
    const endIdx = Math.min(words.length, startIdx + 6);
    return words.slice(startIdx, endIdx).map((w, i) => ({
      ...w,
      isCurrent: (startIdx + i) === activeIdx
    }));
  }, [isAudioMode, ccEnabled, audioCurrentTime, hasLesson]);

  const audioCheckpointMarkers = useMemo(() => {
    const tl = activeLessonRef.current?.cue_timeline;
    if (!Array.isArray(tl) || audioDuration <= 0) return [];
    return tl
      .filter(c => c.type === 'math_checkpoint')
      .map(c => ({
        time: c.time,
        pct: Math.max(1, Math.min(99, (c.time / audioDuration) * 100))
      }));
  }, [hasLesson, audioDuration]);

  const handleFetchCloudMathLessons = async () => {
    setCloudLessonsOpen(v => !v);
    if (cloudLessonsOpen) return;
    setCloudLoading(true);
    setCloudError(null);
    try {
      const { data, error } = await supabase
        .from('math_audio_lessons')
        .select('id, course_code, title, lesson_json, script_raw, audio_url, duration_seconds, cue_timeline, word_timestamps, created_at')
        .eq('status', 'ready')
        .order('created_at', { ascending: false })
        .limit(10);
      if (error) throw error;
      setCloudLessons(data || []);
    } catch (err) {
      setCloudError(err.message || 'Could not load cloud math lessons.');
    } finally {
      setCloudLoading(false);
    }
  };

    const handleSelectCloudLesson = (row) => {
    const check = validateAndSanitizeLessonJSON(row);
    if (check.ok && check.data) {
      setActiveTempKey(`cloud_${row.id}`);
      setCloudLessonsOpen(false);
      setIsTempBarOpen(false);
      loadNormalizedLesson(check.data);
      rawLessonJsonRef.current = row;
    }
  };

  const handleAskMathAI = async () => {
    const q = askInput.trim();
    if (!q || askLoading) return;
    setAskLoading(true);
    setAskError(null);
    try {
      const res = await invokeMathSolver({ action: 'solve', question: q, model: askModel });
      const row = res?.lesson;
      const check = validateAndSanitizeLessonJSON(row);
      if (!check.ok || !check.data) {
        throw new Error((check.errors || []).join(' | ') || 'Invalid math lesson returned.');
      }
      setActiveTempKey(`ai_${row.id}`);
      setIsAskOpen(false);
      setIsTempBarOpen(false);
      loadNormalizedLesson(check.data);
      rawLessonJsonRef.current = row;
    } catch (err) {
      setAskError(err.message || 'Failed to solve question.');
    } finally {
      setAskLoading(false);
    }
  };

  // TEMPORARY: Copy active/raw lesson JSON for inspection
  const handleCopyLessonJson = async () => {
    const payload = rawLessonJsonRef.current || activeLessonRef.current;
    if (!payload) return;
    const text = JSON.stringify(payload, null, 2);
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(text);
      } else {
        throw new Error('Clipboard API unavailable');
      }
    } catch {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      try { document.execCommand('copy'); } catch {}
      document.body.removeChild(ta);
    }
    setJsonCopied(true);
    setTimeout(() => setJsonCopied(false), 1800);
  };

  return (
    <div className="mv-overlay" onTouchStart={e => e.stopPropagation()}>
      {/* Top Header */}
      <header className="mv-header">
        <div className="mv-header-left">
          <button type="button" className="mv-back-icon-btn" onClick={onClose} aria-label="Close">
            <i className="fas fa-chevron-left"></i>
          </button>

          {uiSnapshot.breadcrumbs.length > 1 ? (
            <div className="mv-header-crumbs mv-no-scrollbar">
              {uiSnapshot.breadcrumbs.map((crumb, i) => {
                const isLast = i === uiSnapshot.breadcrumbs.length - 1;
                return (
                  <React.Fragment key={crumb.id}>
                    {i > 0 && <span className="mv-header-crumb-sep">›</span>}
                    <button
                      type="button"
                      className={`mv-header-crumb-btn ${isLast ? 'is-current' : ''}`}
                      onClick={() => { if (!isLast) returnToParent(i); }}
                    >
                      {crumb.label}
                    </button>
                  </React.Fragment>
                );
              })}
            </div>
          ) : (
            <span className="mv-header-title">{uiSnapshot.title || 'Math Canvas'}</span>
          )}
        </div>

        <div className="mv-header-actions">
          {hasLesson && audioAvailable && !isAudioMode && (
            <button
              type="button"
              className="mv-header-audio-btn"
              disabled={Boolean(audioPrepStatus && !['failed', 'error'].includes(audioPrepStatus.status))}
              onClick={handleStartAudioLesson}
            >
              {audioPrepStatus && !['failed', 'error'].includes(audioPrepStatus.status)
                ? '⏳ Preparing Audio...'
                : '🎙️ Teach me in audio'}
            </button>
          )}
          {isAudioMode && (
            <button
              type="button"
              className="mv-header-audio-btn is-active"
              onClick={handleExitAudioMode}
            >
              ✕ Exit Audio
            </button>
          )}
          {uiSnapshot.hasBranches && (
            <button
              type="button"
              className={`mv-map-toggle-btn ${uiSnapshot.isOverview ? 'is-overview' : ''}`}
              onClick={handleToggleMapOverview}
            >
              {uiSnapshot.isOverview ? '🎯 Focus' : '🗺️ Map'}
            </button>
          )}
                    {!lessonData && hasLesson && (
            <button
              type="button"
              className={`mv-header-copy-btn ${jsonCopied ? 'is-copied' : ''}`}
              title="Temporary: Copy Lesson JSON"
              onClick={handleCopyLessonJson}
            >
              {jsonCopied ? '✓ Copied' : '📋 JSON'}
            </button>
          )}
{!lessonData && (
            <button
              type="button"
              className={`mv-header-test-btn ${isTempBarOpen ? 'is-open' : ''}`}
              title="Test Populate & Paste JSON"
              onClick={() => setIsTempBarOpen(v => !v)}
            >
              🧪
            </button>
          )}
        </div>
      </header>

      {/* =====================================================================
          TEMPORARY BUILDING-PHASE TEST BAR (Remove once backend feeds JSON)
          ===================================================================== */}
      {!lessonData && isTempBarOpen && (
        <div className="mv-temp-bar">
          <div className="mv-temp-inner mv-no-scrollbar">
            {TEMP_TEST_PRESETS.map(p => (
              <button
                key={p.key}
                type="button"
                className={`mv-temp-pill ${activeTempKey === p.key ? 'is-active' : ''}`}
                onClick={() => handleSelectTempPreset(p)}
              >
                {p.label}
              </button>
            ))}
            <button
              type="button"
              className={`mv-ask-btn ${isAskOpen ? 'is-open' : ''}`}
              onClick={() => { setIsAskOpen(v => !v); setCloudLessonsOpen(false); }}
            >
              ✨ Ask AI
            </button>
            <button
              type="button"
              className={`mv-cloud-btn ${cloudLessonsOpen ? 'is-open' : ''}`}
              onClick={() => { setIsAskOpen(false); handleFetchCloudMathLessons(); }}
            >
              ☁️ Cloud Audio
            </button>
            <button
              type="button"
              className="mv-paste-btn"
              onClick={() => { setPasteMsg(null); setIsPasteModalOpen(true); }}
            >
              📥 Paste JSON
            </button>
          </div>

          {isAskOpen && (
            <div className="mv-ask-panel">
              <div className="mv-ask-models">
                {[
                  { id: 'gemini-2.5-flash', label: '2.5 Flash' },
                  { id: 'gemini-4-hydrogen', label: '4 Hydrogen' },
                  { id: 'gemini-3.8-flash', label: '3.8 Flash' }
                ].map(m => (
                  <button
                    key={m.id}
                    type="button"
                    className={`mv-ask-model-pill ${askModel === m.id ? 'is-active' : ''}`}
                    onClick={() => setAskModel(m.id)}
                    disabled={askLoading}
                  >
                    {m.label}
                  </button>
                ))}
              </div>
              <div className="mv-ask-row">
                <input
                  type="text"
                  className="mv-ask-input"
                  placeholder="Ask any math question..."
                  value={askInput}
                  onChange={e => setAskInput(e.target.value)}
                  onKeyDown={e => { if (e.key === 'Enter') handleAskMathAI(); }}
                  disabled={askLoading}
                />
                <button
                  type="button"
                  className="mv-ask-go-btn"
                  disabled={askLoading || !askInput.trim()}
                  onClick={handleAskMathAI}
                >
                  {askLoading ? 'Thinking...' : 'Solve ✨'}
                </button>
              </div>
              {askError && <div className="mv-cloud-status is-err">⚠️ {askError}</div>}
            </div>
          )}

          {cloudLessonsOpen && (
            <div className="mv-cloud-panel">
              {cloudLoading && <div className="mv-cloud-status">Loading ready math lessons...</div>}
              {cloudError && <div className="mv-cloud-status is-err">⚠️ {cloudError}</div>}
              {!cloudLoading && !cloudError && cloudLessons.length === 0 && (
                <div className="mv-cloud-status">No ready math lessons in math_audio_lessons yet. Run the GitHub TTS workflow first!</div>
              )}
              {!cloudLoading && cloudLessons.map(row => (
                <button
                  key={row.id}
                  type="button"
                  className="mv-cloud-item"
                  onClick={() => handleSelectCloudLesson(row)}
                >
                  <span className="mv-cloud-item-title">{row.title}</span>
                  <span className="mv-cloud-item-meta mv-mono">
                    {row.course_code} • {formatAudioClock(row.duration_seconds)} • {(row.cue_timeline || []).length} cues
                  </span>
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Main Stage */}
      <main className="mv-stage">
        {/* Unified Virtual Infinite Canvas */}
        <div
          ref={viewportRef}
          className="mv-canvas-viewport"
          style={{ display: hasLesson ? 'block' : 'none' }}
        >
          <div ref={transformLayerRef} className="mv-canvas-transform">
            <div ref={stageInnerRef} className="mv-canvas-stage-inner">
              <svg ref={connectorSvgRef} className="mv-connector-svg"></svg>
              <div ref={rowsRootRef} className="mv-rows-root"></div>
            </div>
          </div>

          <div className="mv-hud">
            <div className="mv-hud-controls">
              <button type="button" className="mv-hud-btn" title="Zoom Out" onClick={() => zoomCanvasBy(1 / 1.24)}>−</button>
              {uiSnapshot.hasBranches && (
                <button
                  type="button"
                  className="mv-hud-btn is-fit"
                  title="Fit Entire Map"
                  onClick={() => {
                    isOverviewRef.current = true;
                    triggerCanvasRender(false, { animateCamera: true, cameraDuration: 0.45 });
                  }}
                >
                  Fit
                </button>
              )}
              <button type="button" className="mv-hud-btn" title="Zoom In" onClick={() => zoomCanvasBy(1.24)}>+</button>
              <button
                type="button"
                className="mv-hud-btn is-center"
                title="Re-center Active Step"
                onClick={() => {
                  isOverviewRef.current = false;
                  triggerCanvasRender(false, { animateCamera: true, cameraDuration: 0.45 });
                }}
              >
                🎯
              </button>
              <button type="button" className="mv-hud-btn is-reset" title="Reset & Collapse All" onClick={handleResetAll}>
                ↺
              </button>
            </div>
          </div>
        </div>
        {/* Empty State (before JSON is fed or test button tapped) */}
        {!hasLesson && (
          <div className="mv-empty-state">
            <div className="mv-empty-card">
              <div className="mv-empty-icon">📐</div>
              <div className="mv-empty-title">Math Step Visualizer Ready</div>
              <div className="mv-empty-desc">
                Select a temporary sample above or paste any valid step-by-step JSON to animate the virtual chalkboard canvas.
              </div>
              <button
                type="button"
                className="mv-modal-primary"
                style={{ width: '100%' }}
                onClick={() => { setPasteMsg(null); setIsPasteModalOpen(true); }}
              >
                📥 Paste JSON to Animate
              </button>
            </div>
          </div>
        )}
      </main>

      {/* Hidden Audio Element for Synced Tutor Playback */}
      {activeLessonRef.current?.audio_url && (
        <audio
          ref={audioElRef}
          src={proxyAudioUrl(activeLessonRef.current.audio_url)}
          preload="auto"
          style={{ display: 'none' }}
          onLoadStart={() => setIsAudioBuffering(true)}
          onCanPlay={() => setIsAudioBuffering(false)}
          onWaiting={() => setIsAudioBuffering(true)}
          onPlaying={() => { setIsAudioBuffering(false); setIsAudioPlaying(true); }}
          onPlay={() => setIsAudioPlaying(true)}
          onPause={() => setIsAudioPlaying(false)}
          onEnded={() => { setIsAudioPlaying(false); setIsAudioBuffering(false); }}
          onError={() => { setIsAudioPlaying(false); setIsAudioBuffering(false); }}
          onLoadedMetadata={() => {
            if (audioElRef.current?.duration && !isNaN(audioElRef.current.duration)) {
              setAudioDuration(audioElRef.current.duration);
            }
          }}
        />
      )}

      {/* Live Amharic CC Captions */}
      {isAudioMode && ccEnabled && activeCaptionWords.length > 0 && (
        <div className="mv-audio-cc-wrap">
          <div className="mv-audio-cc-pill">
            {activeCaptionWords.map((w, idx) => (
              <span key={idx} className={w.isCurrent ? 'mv-cc-word is-active' : 'mv-cc-word'}>
                {w.word}{' '}
              </span>
            ))}
          </div>
        </div>
      )}

      {/* Live Audio Preparation Pill (Option A GitHub Pipeline) */}
      {audioPrepStatus && !isAudioMode && (
        <div className="mv-audio-cc-wrap">
          <div className={`mv-audio-prep-pill ${['failed', 'error'].includes(audioPrepStatus.status) ? 'is-err' : ''}`}>
            <span>{['failed', 'error'].includes(audioPrepStatus.status) ? '⚠️' : '⏳'}</span>
            <span>{audioPrepStatus.message}</span>
          </div>
        </div>
      )}

      {/* Bottom Dock */}
      {hasLesson && (
        <footer className="mv-footer">
          <div className="mv-footer-inner">
            {isAudioMode ? (
              <div className="mv-audio-dock">
                {pausedForCheckpoint && (
                  <div className="mv-audio-checkpoint-notice">
                    ⏸️ Audio paused for Check-In — solve or skip above to continue!
                  </div>
                )}

                <div className="mv-audio-scrubber-row">
                  <span className="mv-audio-time mv-mono">{formatAudioClock(audioCurrentTime)}</span>
                  <div
                    ref={audioProgressRef}
                    className="mv-audio-track"
                    onClick={handleAudioBarScrub}
                  >
                    <div
                      className="mv-audio-fill"
                      style={{ width: `${audioDuration > 0 ? Math.min(100, (audioCurrentTime / audioDuration) * 100) : 0}%` }}
                    />
                    {audioCheckpointMarkers.map((m, i) => (
                      <span
                        key={i}
                        className="mv-audio-cp-pip"
                        style={{ left: `${m.pct}%` }}
                        title={`Check-In at ${formatAudioClock(m.time)}`}
                      />
                    ))}
                  </div>
                  <span className="mv-audio-time mv-mono">{formatAudioClock(audioDuration)}</span>
                </div>

                <div className="mv-audio-controls">
                  <button
                    type="button"
                    className="mv-audio-ctrl-btn"
                    onClick={() => seekAudioTo(audioCurrentTime - 10)}
                    title="Rewind 10s"
                  >
                    −10s
                  </button>

                  <button
                    type="button"
                    className={`mv-audio-play-btn ${isAudioPlaying ? 'is-playing' : ''}`}
                    disabled={Boolean(pausedForCheckpoint)}
                    onClick={handleToggleAudioPlay}
                  >
                    {pausedForCheckpoint ? 'Check-In' : isAudioBuffering ? '⏳' : isAudioPlaying ? '⏸ Pause' : '▶ Play'}
                  </button>

                  <button
                    type="button"
                    className="mv-audio-ctrl-btn"
                    onClick={() => seekAudioTo(audioCurrentTime + 10)}
                    title="Forward 10s"
                  >
                    +10s
                  </button>

                  <button
                    type="button"
                    className="mv-audio-pill-btn mv-mono"
                    onClick={handleCycleAudioSpeed}
                  >
                    {audioPlaybackRate}x
                  </button>

                  <button
                    type="button"
                    className={`mv-audio-pill-btn ${ccEnabled ? 'is-on' : ''}`}
                    onClick={() => setCcEnabled(v => !v)}
                  >
                    CC
                  </button>
                </div>
              </div>
            ) : (
              <div className="mv-nav-row">
                {uiSnapshot.breadcrumbs.length > 1 && (
                  <button
                    type="button"
                    className="mv-return-parent-btn"
                    title="Back to parent equation"
                    onClick={() => returnToParent(uiSnapshot.breadcrumbs.length - 2)}
                  >
                    ↩ Back
                  </button>
                )}
                <button
                  type="button"
                  className="mv-prev-btn"
                  disabled={uiSnapshot.prevDisabled}
                  onClick={handlePrevStep}
                  aria-label="Previous Step"
                >
                  ←
                </button>
                <button
                  type="button"
                  className="mv-next-btn"
                  disabled={uiSnapshot.nextDisabled}
                  onClick={handleNextStep}
                >
                  {uiSnapshot.nextLabel}
                </button>
                {audioAvailable && (
                  <button
                    type="button"
                    className="mv-teach-audio-btn"
                    disabled={Boolean(audioPrepStatus && !['failed', 'error'].includes(audioPrepStatus.status))}
                    onClick={handleStartAudioLesson}
                  >
                    {audioPrepStatus && !['failed', 'error'].includes(audioPrepStatus.status)
                      ? '⏳ Preparing...'
                      : '🎙️ Teach me in audio'}
                  </button>
                )}
              </div>
            )}
          </div>
        </footer>
      )}
      {/* Temporary Paste JSON Modal */}
      {isPasteModalOpen && (
        <div className="mv-modal-backdrop" onClick={() => setIsPasteModalOpen(false)}>
          <div className="mv-modal-card" onClick={e => e.stopPropagation()}>
            <div className="mv-modal-header">
              <div>
                <div className="mv-modal-title">Paste Lesson JSON</div>
                <div className="mv-modal-sub">Generic engine validator &amp; player</div>
              </div>
              <button type="button" className="mv-modal-close" onClick={() => setIsPasteModalOpen(false)}>✕</button>
            </div>

            <div className="mv-modal-body">
              <textarea
                className="mv-textarea mv-mono"
                rows={8}
                placeholder='Paste math JSON ({ "title": "...", "beats": [...] }) or full pipeline JSON ({ "lesson_json": {...}, "audio_url": "...", "cue_timeline": [...] })'
                value={pasteInput}
                onChange={e => setPasteInput(e.target.value)}
              />
              {pasteMsg && (
                <div className={`mv-validation-msg ${pasteMsg.ok ? 'is-ok' : 'is-err'}`}>
                  {pasteMsg.text}
                </div>
              )}
            </div>

            <div className="mv-modal-footer">
              <button type="button" className="mv-modal-secondary" onClick={() => handleRunPasteValidation(false)}>
                Check JSON
              </button>
              <button type="button" className="mv-modal-primary" onClick={() => handleRunPasteValidation(true)}>
                ✓ Validate &amp; Play
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default MathVisualizer;