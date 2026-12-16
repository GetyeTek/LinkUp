import React, { useState, useEffect, useLayoutEffect, useRef, useCallback } from 'react';
import { animate } from 'motion/react';
import {
  escapeHtml,
  validateAndSanitizeLessonJSON,
  renderTokenHtml,
  getBeatFrames,
  getBeatFinalTokens,
  getBeatSummaryLabel,
  getBeforeTokensFor,
  collectAccentIds
} from './mathEngine.js';
// TEMPORARY: Remove tempTestFixtures import + temp bar when backend feeds lessonData directly
import { TEMP_TEST_PRESETS } from './tempTestFixtures.js';
import './MathVisualizer.css';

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
  const activeAnimsRef = useRef([]);
  const dragMovedRef = useRef(false);
  const shouldAnimateHeroRef = useRef(true);
  const cameraOptsRef = useRef({ animateCamera: true, instantCamera: true });

  const viewportRef = useRef(null);
  const transformLayerRef = useRef(null);
  const stageInnerRef = useRef(null);
  const rowsRootRef = useRef(null);
  const connectorSvgRef = useRef(null);

  // React UI state for header, breadcrumbs, bottom dock, and temporary test controls
  const [hasLesson, setHasLesson] = useState(false);
  const [renderTick, setRenderTick] = useState(0);
  const [activeTempKey, setActiveTempKey] = useState(null);
  const [isPasteModalOpen, setIsPasteModalOpen] = useState(false);
  const [pasteInput, setPasteInput] = useState('');
  const [pasteMsg, setPasteMsg] = useState(null);

  const [uiSnapshot, setUiSnapshot] = useState({
    title: '',
    goal: '',
    beatBadge: 'Step 1 / 1',
    caption: '',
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
    return colNode.activeIdx === lastIdx && colNode.frameIdx >= Math.max(0, lastFrames.length - 1);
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
    const node = {
      id,
      title,
      beats,
      activeIdx: beats.length > 1 ? 1 : 0,
      frameIdx: 0,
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

    const frames = getBeatFrames(col.beats[col.activeIdx]);
    const curFrame = frames[Math.min(col.frameIdx || 0, Math.max(0, frames.length - 1))] || col.beats[col.activeIdx];
    const isNested = navPathRef.current.length > 1;
    const scopeLabel = isNested ? 'Detail' : 'Step';
    const dotText = frames.length > 1 ? ` • Dot ${col.frameIdx + 1}/${frames.length}` : '';

    const atStart = (col.activeIdx === 0 && col.frameIdx === 0 && !isNested);
    const atEndOfLevel = (col.activeIdx >= col.beats.length - 1 && col.frameIdx >= frames.length - 1);

    let nextDisabled = false;
    let nextLabel = '';
    if (atEndOfLevel) {
      if (isNested) {
        nextLabel = '✓ Plug Back Into Equation →';
      } else {
        nextDisabled = true;
        nextLabel = '✓ ተጠናቋል (Solution Reached)';
      }
    } else if (col.frameIdx < frames.length - 1) {
      nextLabel = `Next (${col.frameIdx + 2}/${frames.length}) →`;
    } else {
      nextLabel = isNested
        ? `Next Sub-step (${col.activeIdx + 2}/${col.beats.length}) →`
        : `Next Step (${col.activeIdx + 2}/${col.beats.length}) →`;
    }

    const breadcrumbs = navPathRef.current.map((colId, idx) => {
      const c = nodeRegistryRef.current.get(colId);
      return { id: colId, idx, label: idx === 0 ? 'Main' : (c?.title || 'Detail') };
    });

    setUiSnapshot({
      title: lesson.title,
      goal: lesson.goal,
      beatBadge: `${scopeLabel} ${col.activeIdx + 1}/${col.beats.length}${dotText}`,
      caption: curFrame?.say || curFrame?.label || '',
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

  const loadNormalizedLesson = useCallback((lessonObj) => {
    flushActiveAnimations();
    stopCameraTween();

    activeLessonRef.current = lessonObj;
    nodeRegistryRef.current.clear();
    nodeCounterRef.current = 0;
    isOverviewRef.current = false;
    pulseAnchorKeyRef.current = null;
    pendingPluckIdRef.current = null;
    pendingReturnIdRef.current = null;

    const root = createColumnNode({ title: lessonObj.title, beats: lessonObj.beats });
    rootNodeRef.current = root;
    navPathRef.current = [root.id];

    setHasLesson(true);
    triggerCanvasRender(true, { animateCamera: true, instantCamera: true });
  }, [flushActiveAnimations, stopCameraTween, triggerCanvasRender]);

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
      col.activeIdx = optBeatIdx;
      col.frameIdx = optFrameIdx || 0;
      syncBranchCompletionState(col);
    }
    triggerCanvasRender(true, { animateCamera: true });
  }, [triggerCanvasRender]);

  const jumpToStep = useCallback((colNode, targetIdx) => {
    if (!colNode || targetIdx < 0 || targetIdx >= colNode.beats.length) return;
    colNode.activeIdx = targetIdx;
    colNode.frameIdx = 0;
    isOverviewRef.current = false;
    syncBranchCompletionState(colNode);
    triggerCanvasRender(true, { animateCamera: true });
  }, [triggerCanvasRender]);

  const jumpFrame = useCallback((colNode, newFIdx) => {
    const frames = getBeatFrames(colNode.beats[colNode.activeIdx]);
    if (newFIdx < 0 || newFIdx >= frames.length) return;
    colNode.frameIdx = newFIdx;
    isOverviewRef.current = false;
    syncBranchCompletionState(colNode);
    triggerCanvasRender(true, { animateCamera: true });
  }, [triggerCanvasRender]);

  const openDetailBranch = useCallback((parentCol, beatIdx, frameIdx, frameObj) => {
    if (!frameObj?.detail?.beats?.length) return;
    flushActiveAnimations();

    parentCol.activeIdx = beatIdx;
    parentCol.frameIdx = frameIdx;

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
    const frames = getBeatFrames(col.beats[col.activeIdx]);

    if (col.frameIdx < frames.length - 1) {
      jumpFrame(col, col.frameIdx + 1);
      return;
    }
    if (col.activeIdx < col.beats.length - 1) {
      jumpToStep(col, col.activeIdx + 1);
      return;
    }
    if (navPathRef.current.length > 1) {
      returnToParent(navPathRef.current.length - 2);
    }
  }, [jumpFrame, jumpToStep, returnToParent]);

  const handlePrevStep = useCallback(() => {
    isOverviewRef.current = false;
    const col = getCurrentColNode();
    if (!col) return;

    if (col.frameIdx > 0) {
      jumpFrame(col, col.frameIdx - 1);
      return;
    }
    if (col.activeIdx > 0) {
      col.activeIdx--;
      const prevFrames = getBeatFrames(col.beats[col.activeIdx]);
      col.frameIdx = Math.max(0, prevFrames.length - 1);
      syncBranchCompletionState(col);
      triggerCanvasRender(true, { animateCamera: true });
      return;
    }
    if (navPathRef.current.length > 1) {
      returnToParent(navPathRef.current.length - 2);
    }
  }, [jumpFrame, returnToParent, triggerCanvasRender]);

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
      if (isOverviewRef.current) return true;
      return focusedCol
        && parentCol.id === focusedCol.id
        && beatIdx === focusedCol.activeIdx
        && frameIdx === focusedCol.frameIdx;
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
                setTimeout(() => handleNextStep(), 650);
              } else {
                fb.className = 'mv-cp-feedback is-hint';
                fb.textContent = `ትንሽ ሞክር! ፍንጭ፦ ${beat.hint}`;
              }
            };
            cpCard.querySelector('.mv-cp-submit').addEventListener('click', e => { e.stopPropagation(); checkAns(); });
            input.addEventListener('keydown', e => { if (e.key === 'Enter') checkAns(); });
            cpCard.querySelector('.mv-cp-skip').addEventListener('click', e => {
              e.stopPropagation();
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
          const branchKey = `${idx}:${fIdx}`;
          const existingBranch = colNode.childrenMap.get(branchKey);
          const shouldPulseLanded = pulseAnchorKeyRef.current && pulseAnchorKeyRef.current === `${colNode.id}:${branchKey}`;

          const hero = document.createElement('div');
          hero.dataset.branchAnchor = `${colNode.id}:${branchKey}`;
          hero.className = `mv-hero-card ${beat.isSolution ? 'is-solution' : ''} ${isFocusedCol ? 'is-focused' : ''}`;

          if (!isFocusedCol) {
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
            const btnText = existingBranch
              ? (existingBranch.completedLoop ? '✓ View Detail Branch →' : 'Focus Detail Branch →')
              : 'Explain how (እንዴት?) →';
            const explainBtnHtml = curFrame.detail
              ? `<button type="button" class="mv-go-deeper-btn ${existingBranch?.completedLoop ? 'is-done' : ''}">${btnText}</button>`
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
                if (dragMovedRef.current) return;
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

          const aWrap = document.createElement('div');
          aWrap.className = `mv-hero-after mv-no-scrollbar ${beforeTokens ? 'has-before' : ''}`;
          aWrap.innerHTML = `<div class="mv-math-line">${curFrame.tokens.map(renderTokenHtml).join('')}</div>`;
          if (shouldPulseLanded) {
            aWrap.querySelectorAll('.is-accent').forEach(el => el.classList.add('mv-plug-pulse'));
            pulseAnchorKeyRef.current = null;
          }
          hero.appendChild(aWrap);
          activeAfterEl = aWrap;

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
        const openFrameIndices = [];
        frames.forEach((_, fi) => { if (colNode.childrenMap.has(`${idx}:${fi}`)) openFrameIndices.push(fi); });
        const hasAnyDetail = frames.some(f => Boolean(f.detail));
        const finalTokens = getBeatFinalTokens(beat);

        const row = document.createElement('button');
        row.type = 'button';
        if (openFrameIndices.length) row.dataset.collapsedStep = `${colNode.id}:${idx}`;
        row.className = `mv-collapsed-row ${(isLastStep && beat.isSolution) ? 'is-solution' : ''}`;

        const dotBadge = frames.length > 1 ? `<span class="mv-mini-badge is-dots">${frames.length} dots</span>` : '';
        const branchBadge = openFrameIndices.length
          ? `<span class="mv-mini-badge is-branch">Branch</span>`
          : (hasAnyDetail ? `<span class="mv-mini-badge is-how">How</span>` : '');
        const solLabel = (isLastStep && beat.isSolution) ? `<div class="mv-collapsed-sol-tag mv-mono">መልስ (Solution)</div>` : '';

        row.innerHTML = `
          <div class="mv-collapsed-body">
            ${solLabel}
            <div class="mv-no-scrollbar" style="overflow-x:auto"><div class="mv-math-line-compact">${finalTokens.map(renderTokenHtml).join('')}</div></div>
            <div class="mv-collapsed-meta">
              <span class="mv-collapsed-label">${escapeHtml(getBeatSummaryLabel(beat))}</span>
              ${dotBadge}${branchBadge}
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

    const buildFoldedBranchCard = (colNode) => {
      const card = document.createElement('div');
      card.className = `mv-folded-card ${colNode.completedLoop ? '' : 'is-paused'}`;
      card.dataset.canvasColId = colNode.id;
      card.dataset.isFolded = 'true';

      const lastBeat = colNode.beats[colNode.beats.length - 1];
      const finalTokens = getBeatFinalTokens(lastBeat);
      const statusPill = colNode.completedLoop
        ? '<span class="mv-col-status is-done">✓ Done</span>'
        : `<span class="mv-col-status is-branch">Step ${colNode.activeIdx + 1}/${colNode.beats.length}</span>`;

      const bodyHtml = colNode.completedLoop
        ? `<div class="mv-folded-result mv-no-scrollbar"><div class="mv-math-line-compact"><span style="color:#34d399;margin-right:4px">=</span>${finalTokens.map(renderTokenHtml).join('')}</div></div>`
        : `<div class="mv-folded-paused-hint">Tap to finish explanation →</div>`;

      card.innerHTML = `
        <div class="mv-folded-top">
          <span class="mv-folded-title">${escapeHtml(colNode.title)}</span>
          ${statusPill}
        </div>
        ${bodyHtml}
      `;

      card.addEventListener('click', () => {
        if (dragMovedRef.current) return;
        focusColumnStep(colNode.id);
      });
      return card;
    };

    const buildCanvasSubtreeEl = (colNode, connectorSpecs, outFocusRefs) => {
      const wrapper = document.createElement('div');
      wrapper.className = 'mv-subtree-wrap';

      const isExpanded = !colNode.parentId || activeTrailSet.has(colNode.id);
      const isFocusedCol = colNode.id === focusedCol.id;

      let colBox;
      if (isExpanded) {
        colBox = document.createElement('div');
        colBox.className = `mv-canvas-column ${isFocusedCol ? 'is-active-col' : 'is-dimmed-col'}`;
        colBox.dataset.canvasColId = colNode.id;

        const header = document.createElement('div');
        header.className = 'mv-col-header';
        const statusBadge = colNode.parentId
          ? (colNode.completedLoop
              ? '<span class="mv-col-status is-done">✓ Done</span>'
              : '<span class="mv-col-status is-branch">Branch</span>')
          : '<span class="mv-col-status is-main">Main</span>';

        header.innerHTML = `
          <div style="min-width:0">
            <div class="mv-col-kind mv-mono ${colNode.parentId ? 'is-branch' : ''}">${colNode.parentId ? 'Detail Explanation' : 'Main Equation'}</div>
            <div class="mv-col-title">${escapeHtml(colNode.parentId ? colNode.title : 'Solving Steps')}</div>
          </div>
          ${statusBadge}
        `;
        header.addEventListener('click', () => {
          if (dragMovedRef.current) return;
          focusColumnStep(colNode.id);
        });
        colBox.appendChild(header);

        const built = buildColumnAccordion(colNode, isFocusedCol);
        colBox.appendChild(built.list);
        wrapper.appendChild(colBox);

        if (isFocusedCol) {
          outFocusRefs.colEl = colBox;
          outFocusRefs.heroCardEl = built.activeHeroCardEl;
          outFocusRefs.beforeEl = built.activeBeforeEl;
          outFocusRefs.afterEl = built.activeAfterEl;
        }
      } else {
        colBox = buildFoldedBranchCard(colNode);
        wrapper.appendChild(colBox);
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

      connectorSpecs.forEach(spec => {
        const parentColEl = rowsEl.querySelector(`[data-canvas-col-id="${spec.parentColId}"]`);
        const childColEl = rowsEl.querySelector(`[data-canvas-col-id="${spec.childColId}"]`);
        if (!parentColEl || !childColEl) return;

        const isParentFolded = parentColEl.dataset.isFolded === 'true';
        const isChildFolded = childColEl.dataset.isFolded === 'true';
        const rParentCol = parentColEl.getBoundingClientRect();
        const rChild = childColEl.getBoundingClientRect();
        const gutterX = rParentCol.right - stageRect.left + 14;

        const [anchorColId, anchorBeatIdx] = spec.anchorKey.split(':');
        const anchorCardEl = rowsEl.querySelector(`[data-branch-anchor="${spec.anchorKey}"]`);
        const collapsedStepEl = rowsEl.querySelector(`[data-collapsed-step="${anchorColId}:${anchorBeatIdx}"]`);

        const childFirstMathEl = isChildFolded
          ? (childColEl.querySelector('.mv-math-line-compact') || childColEl)
          : (childColEl.querySelector('.mv-collapsed-row .mv-math-line-compact, .mv-hero-card .mv-hero-before .mv-math-line, .mv-hero-card .mv-hero-after .mv-math-line') || childColEl);

        if (childFirstMathEl && childFirstMathEl !== childColEl) {
          childFirstMathEl.classList.add('mv-conn-underline-pluck');
        }

        const rChildFirst = childFirstMathEl.getBoundingClientRect();
        const targetChildX = isChildFolded
          ? (rChild.left - stageRect.left - 5)
          : (rChildFirst.left - stageRect.left - 7);
        const targetChildY = isChildFolded
          ? (rChild.top + rChild.height * 0.34 - stageRect.top)
          : (rChildFirst.bottom - stageRect.top - 1);

        // 1. OUTGOING PLUCK CURVE
        let pluckD = '';
        let dotX = 0;
        let dotY = 0;

        if (anchorCardEl && !isParentFolded) {
          const beforeLine = anchorCardEl.querySelector('.mv-hero-before');
          let pluckAnchorEl = null;
          if (beforeLine && spec.pluckIds?.length) {
            pluckAnchorEl = beforeLine.querySelector(`[data-tid="${spec.pluckIds[0]}"]`) || beforeLine.querySelector('.is-prev-focus');
          }

          if (pluckAnchorEl && beforeLine) {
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
          dotY = isParentFolded
            ? (rSrc.top + rSrc.height * 0.36 - stageRect.top)
            : (rSrc.top + rSrc.height * 0.5 - stageRect.top);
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
          const ctrl = animate(len, 0, {
            duration: 0.55,
            ease: [0.22, 1, 0.36, 1],
            onUpdate: v => { pluckPath.style.strokeDashoffset = `${v}`; }
          });
          activeAnimsRef.current.push({ ctrl });
        }

        // 2. INCOMING RETURN CURVE (Only when finished!)
        if (spec.completedLoop) {
          let rx1, ry1;
          if (isChildFolded) {
            const foldedMath = childColEl.querySelector('.mv-math-line-compact');
            if (foldedMath) foldedMath.classList.add('mv-conn-underline-return');
            rx1 = rChild.left - stageRect.left - 4;
            ry1 = rChild.top + rChild.height * 0.72 - stageRect.top;
          } else {
            const childCards = childColEl.querySelectorAll('.mv-hero-card, .mv-collapsed-row');
            const lastChildCard = childCards[childCards.length - 1] || childColEl;
            const childResultMath = lastChildCard.querySelector('.mv-hero-after .mv-math-line') || lastChildCard.querySelector('.mv-math-line-compact');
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
          }

          let returnD = '';
          if (anchorCardEl && !isParentFolded) {
            const afterLine = anchorCardEl.querySelector('.mv-hero-after');
            let landedAnchorEl = null;
            if (afterLine && spec.landedIds?.length) {
              landedAnchorEl = afterLine.querySelector(`[data-tid="${spec.landedIds[0]}"]`) || afterLine.querySelector('.is-accent');
            }

            if (landedAnchorEl && afterLine) {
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
            const ry2 = isParentFolded
              ? (rTgt.top + rTgt.height * 0.72 - stageRect.top)
              : (rTgt.top + rTgt.height * 0.65 - stageRect.top);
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
            const ctrl = animate(len, 0, {
              duration: 0.62,
              delay: 0.12,
              ease: [0.22, 1, 0.36, 1],
              onUpdate: v => { returnPath.style.strokeDashoffset = `${v}`; }
            });
            activeAnimsRef.current.push({ ctrl });
          }
        }
      });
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

      const cardCtrl = animate(heroCardEl, { scale: [0.985, 1], opacity: [0.88, 1] }, { duration: 0.24, ease: [0.22, 1, 0.36, 1] });
      activeAnimsRef.current.push({ ctrl: cardCtrl });

      afterEl.querySelectorAll('.mv-frac-bar').forEach(bar => {
        const ctrl = animate(bar, { scaleX: [0, 1] }, { duration: 0.34, delay: 0.12, ease: [0.22, 1, 0.36, 1] });
        activeAnimsRef.current.push({ ctrl });
      });
      afterEl.querySelectorAll('[data-box="true"]').forEach(box => {
        const ctrl = animate(box, { scale: [0.94, 1] }, { duration: 0.4, delay: 0.2, ease: [0.34, 1.56, 0.64, 1] });
        activeAnimsRef.current.push({ ctrl });
      });

      const tokens = Array.from(afterEl.querySelectorAll('[data-tid]'));
      const handledTargets = new Set();

      if (beforeEl) {
        tokens.forEach(targetEl => {
          const parentTid = targetEl.parentElement && targetEl.parentElement.closest('[data-tid]');
          if (parentTid && handledTargets.has(parentTid)) return;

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
          if (!sourceEl) return;

          const src = getLocalRect(sourceEl);
          const dst = getLocalRect(targetEl);
          if (src.width === 0 || dst.width === 0) return;

          handledTargets.add(targetEl);
          targetEl.style.opacity = '0';

          const clone = document.createElement('div');
          clone.className = `mv-flying-clone is-${flightType}`;
          clone.innerHTML = flightType === 'carry'
            ? escapeHtml(sourceEl.textContent.replace('የተያዘ', '').trim())
            : sourceEl.innerHTML;
          clone.style.left = `${src.left}px`;
          clone.style.top = `${src.top}px`;
          heroCardEl.appendChild(clone);

          const dx = dst.left - src.left;
          const dy = dst.top - src.top;

          if (flightType === 'stay') {
            const ctrl = animate(0, 1, {
              duration: 0.48,
              ease: [0.65, 0, 0.35, 1],
              onUpdate: p => {
                clone.style.transform = `translate3d(${dx * p}px, ${dy * p}px, 0)`;
              },
              onComplete: () => {
                if (clone.parentNode) clone.remove();
                targetEl.style.opacity = '1';
              }
            });
            activeAnimsRef.current.push({ ctrl, clone, targetEl });
          } else {
            const arcLift = Math.min(-18, dy * 0.15 - 22);
            let morphed = false;
            const ctrl = animate(0, 1, {
              duration: 0.6,
              ease: [0.65, 0, 0.35, 1],
              onUpdate: p => {
                if (!morphed && p >= 0.48) {
                  morphed = true;
                  clone.innerHTML = targetEl.innerHTML;
                }
                const arc = 4 * p * (1 - p);
                const cx = dx * p;
                const cy = dy * p + arcLift * arc;
                const sc = 1 + 0.16 * arc;
                clone.style.transform = `translate3d(${cx}px, ${cy}px, 0) scale(${sc})`;
              },
              onComplete: () => {
                if (clone.parentNode) clone.remove();
                targetEl.style.opacity = '1';
                const popCtrl = animate(targetEl, { scale: [1.12, 1] }, { duration: 0.22, ease: [0.22, 1, 0.36, 1] });
                activeAnimsRef.current.push({ ctrl: popCtrl, targetEl });
              }
            });
            activeAnimsRef.current.push({ ctrl, clone, targetEl });
          }
        });
      }

      tokens.forEach(el => {
        if (handledTargets.has(el)) return;
        const parentTid = el.parentElement && el.parentElement.closest('[data-tid]');
        if (parentTid && handledTargets.has(parentTid)) return;
        const delay = beforeEl ? 0.18 : 0.04;
        const ctrl = animate(el, { opacity: [0, 1], scale: [0.86, 1], y: [5, 0] }, {
          duration: 0.3,
          delay,
          ease: [0.34, 1.56, 0.64, 1]
        });
        activeAnimsRef.current.push({ ctrl, targetEl: el });
      });

      const slashDelay = beforeEl ? 0.42 : 0.16;
      afterEl.querySelectorAll('.mv-cut-line').forEach(line => {
        const ctrl = animate(1, 0, {
          duration: 0.32,
          delay: slashDelay,
          ease: [0.22, 1, 0.36, 1],
          onUpdate: v => { line.style.strokeDashoffset = `${v}`; }
        });
        activeAnimsRef.current.push({ ctrl });
      });
      afterEl.querySelectorAll('.mv-math-cut-inner').forEach(inner => {
        const ctrl = animate(inner, { opacity: [1, 0.36] }, { duration: 0.26, delay: slashDelay + 0.12 });
        activeAnimsRef.current.push({ ctrl });
      });
      afterEl.querySelectorAll('.mv-rep-badge').forEach(badge => {
        const ctrl = animate(badge, { opacity: [0, 1], scale: [0.4, 1], y: [6, 0] }, {
          duration: 0.34,
          delay: slashDelay + 0.2,
          ease: [0.34, 1.56, 0.64, 1]
        });
        activeAnimsRef.current.push({ ctrl });
      });
    };

    const connectorSpecs = [];
    const focusRefs = { colEl: null, heroCardEl: null, beforeEl: null, afterEl: null };

    rowsRootRef.current.innerHTML = '';
    const treeEl = buildCanvasSubtreeEl(rootNodeRef.current, connectorSpecs, focusRefs);
    rowsRootRef.current.appendChild(treeEl);

    // Measure & draw connectors at identity transform
    transformLayerRef.current.style.transform = 'translate3d(0px, 0px, 0) scale(1)';
    drawCanvasConnectors(connectorSpecs, pendingPluckIdRef.current, pendingReturnIdRef.current);
    pendingPluckIdRef.current = null;
    pendingReturnIdRef.current = null;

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

    // Restore current transform before gliding so there is zero snap
    applyTransformInstant(camStateRef.current);
    if (targetCam) {
      const dur = opts.cameraDuration !== undefined ? opts.cameraDuration : (opts.instantCamera ? 0 : 0.52);
      tweenCameraTo(targetCam, dur);
    }

    if (focusRefs.heroCardEl && shouldAnimateHeroRef.current && focusRefs.afterEl) {
      animateHeroTransition(focusRefs.heroCardEl, focusRefs.beforeEl, focusRefs.afterEl);
    }
  }, [renderTick, hasLesson, flushActiveAnimations, focusColumnStep, jumpToStep, jumpFrame, openDetailBranch, handleNextStep, tweenCameraTo]);

  // Pan, Pinch-Zoom & Wheel Interaction Listeners
  useEffect(() => {
    const vp = viewportRef.current;
    if (!vp) return;

    const activePointers = new Map();
    let dragBaseX = 0, dragBaseY = 0, dragStartX = 0, dragStartY = 0;
    let pinchStartDist = 0, pinchStartScale = 1, pinchWorldX = 0, pinchWorldY = 0;

    const onPointerDown = (e) => {
      if (e.target.closest('input, textarea, select')) return;
      stopCameraTween();

      activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (activePointers.size === 1) {
        dragMovedRef.current = false;
        dragStartX = e.clientX;
        dragStartY = e.clientY;
        dragBaseX = camStateRef.current.x;
        dragBaseY = camStateRef.current.y;
      } else if (activePointers.size === 2) {
        dragMovedRef.current = true;
        const pts = Array.from(activePointers.values());
        pinchStartDist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y) || 1;
        pinchStartScale = camStateRef.current.scale;
        const vpRect = vp.getBoundingClientRect();
        const midX = (pts[0].x + pts[1].x) * 0.5 - vpRect.left;
        const midY = (pts[0].y + pts[1].y) * 0.5 - vpRect.top;
        pinchWorldX = (midX - camStateRef.current.x) / camStateRef.current.scale;
        pinchWorldY = (midY - camStateRef.current.y) / camStateRef.current.scale;
      }
    };

    const onPointerMove = (e) => {
      if (!activePointers.has(e.pointerId)) return;
      activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY });

      if (activePointers.size === 1) {
        const dx = e.clientX - dragStartX;
        const dy = e.clientY - dragStartY;
        if (Math.hypot(dx, dy) > 6) dragMovedRef.current = true;
        if (dragMovedRef.current) {
          applyTransformInstant({
            ...camStateRef.current,
            x: dragBaseX + dx,
            y: dragBaseY + dy
          });
        }
      } else if (activePointers.size === 2) {
        const pts = Array.from(activePointers.values());
        const dist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y) || 1;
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

    const onWheel = (e) => {
      e.preventDefault();
      const factor = e.deltaY < 0 ? 1.12 : 1 / 1.12;
      zoomCanvasBy(factor, e.clientX, e.clientY, 0.14);
    };

    vp.addEventListener('pointerdown', onPointerDown);
    vp.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp);
    window.addEventListener('pointercancel', onPointerUp);
    vp.addEventListener('wheel', onWheel, { passive: false });

    return () => {
      vp.removeEventListener('pointerdown', onPointerDown);
      vp.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
      window.removeEventListener('pointercancel', onPointerUp);
      vp.removeEventListener('wheel', onWheel);
    };
  }, [stopCameraTween, zoomCanvasBy]);

  // Cleanup animations on unmount
  useEffect(() => {
    return () => {
      flushActiveAnimations();
      stopCameraTween();
    };
  }, [flushActiveAnimations, stopCameraTween]);

  // Temporary Building-Phase Helpers
  const handleSelectTempPreset = (preset) => {
    const check = validateAndSanitizeLessonJSON(preset.data);
    if (check.ok && check.data) {
      setActiveTempKey(preset.key);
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

  return (
    <div className="mv-overlay" onTouchStart={e => e.stopPropagation()}>
      {/* Top Header */}
      <header className="mv-header">
        <div className="mv-header-left">
          <button type="button" className="mv-back-icon-btn" onClick={onClose} aria-label="Close">
            <i className="fas fa-chevron-left"></i>
          </button>
          <span className="mv-header-title">Solving steps</span>
        </div>

        <div className="mv-header-actions">
          {uiSnapshot.hasBranches && (
            <button
              type="button"
              className={`mv-map-toggle-btn ${uiSnapshot.isOverview ? 'is-overview' : ''}`}
              onClick={handleToggleMapOverview}
            >
              {uiSnapshot.isOverview ? '🎯 Focus' : '🗺️ Map'}
            </button>
          )}
        </div>
      </header>

      {/* =====================================================================
          TEMPORARY BUILDING-PHASE TEST BAR (Remove once backend feeds JSON)
          ===================================================================== */}
      {!lessonData && (
        <div className="mv-temp-bar">
          <div className="mv-temp-inner mv-no-scrollbar">
            <span className="mv-temp-tag mv-mono">Test Populate:</span>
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
              className="mv-paste-btn"
              onClick={() => { setPasteMsg(null); setIsPasteModalOpen(true); }}
            >
              📥 Paste JSON
            </button>
          </div>
        </div>
      )}

      {/* Main Stage */}
      <main className="mv-stage">
        {hasLesson && (
          <div className="mv-top-strip">
            <div className="mv-top-strip-inner">
              <div className="mv-problem-card">
                <div className="mv-problem-meta">
                  <span className="mv-problem-eyebrow mv-mono">Solving Steps</span>
                  <span className="mv-beat-badge mv-mono">{uiSnapshot.beatBadge}</span>
                </div>
                <div className="mv-problem-title">{uiSnapshot.title}</div>
                <div className="mv-problem-goal">{uiSnapshot.goal}</div>
              </div>

              {uiSnapshot.breadcrumbs.length > 1 && (
                <div className="mv-breadcrumb-bar">
                  <div className="mv-breadcrumb-trail mv-no-scrollbar">
                    {uiSnapshot.breadcrumbs.map((crumb, i) => {
                      const isLast = i === uiSnapshot.breadcrumbs.length - 1;
                      return (
                        <React.Fragment key={crumb.id}>
                          {i > 0 && <span className="mv-crumb-sep">›</span>}
                          <button
                            type="button"
                            className={`mv-crumb-btn ${isLast ? 'is-current' : ''}`}
                            onClick={() => { if (!isLast) returnToParent(i); }}
                          >
                            {crumb.label}
                          </button>
                        </React.Fragment>
                      );
                    })}
                  </div>
                  <button
                    type="button"
                    className="mv-pop-btn"
                    onClick={() => returnToParent(uiSnapshot.breadcrumbs.length - 2)}
                  >
                    ← Back
                  </button>
                </div>
              )}
            </div>
          </div>
        )}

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
            {uiSnapshot.hasBranches && (
              <div className="mv-legend-pill">
                <span className="mv-legend-item is-pluck"><span className="mv-legend-line"></span> Pluck</span>
                <span className="mv-legend-item is-return"><span className="mv-legend-line"></span> Return</span>
              </div>
            )}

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
                🎯 Center
              </button>
              <button type="button" className="mv-hud-btn is-reset" title="Reset & Collapse All" onClick={handleResetAll}>
                ↺ Reset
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

      {/* Bottom Dock */}
      {hasLesson && (
        <footer className="mv-footer">
          <div className="mv-footer-inner">
            <div className="mv-caption-box">
              <span className="mv-caption-dot"></span>
              <p className="mv-caption-text mv-no-scrollbar">
                {uiSnapshot.caption || 'ማንኛውንም ደረጃ መንካት ወይም Next Step ን መጫን ትችላለህ።'}
              </p>
            </div>

            <div className="mv-nav-row">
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
            </div>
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
                placeholder='Paste JSON here... e.g. { "title": "...", "beats": [...] }'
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