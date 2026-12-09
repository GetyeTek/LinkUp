import { useState, useRef, useEffect, useCallback } from 'react';
import { supabase } from '@linkup-platform/sdk-core';

const QA_WS_URL = 'wss://linkup-gateway.getyeteklu2.workers.dev/miron-qa';
const CONNECT_TIMEOUT_MS = 5000;
const FAILOVER_STALL_MS = 4500;
const PRE_TICKLE_LEAD_MS = 1100;
const STANDBY_REFRESH_MS = 95000; // Rotate before Google's 120s 1008 inactivity timeout
const MAX_CONSECUTIVE_FAILOVERS = 4;

export const useMironLiveQA = () => {
    const [isOpen, setIsOpen] = useState(false);
    const [qaMode, setQaMode] = useState('lecture_qa'); // 'lecture_qa' | 'quiz_review'
    const [isStudioBridging, setIsStudioBridging] = useState(false);
    const [bridgeCaption, setBridgeCaption] = useState('');
    const [connectionState, setConnectionState] = useState('idle');
    const [qaPhase, setQaPhase] = useState('idle');
    const [messages, setMessages] = useState([]);
    const [liveTranscript, setLiveTranscript] = useState('');
    const [activeVisual, setActiveVisual] = useState(null);
    const [focusedNodeId, setFocusedNodeId] = useState(null);
    const [visualMode, setVisualMode] = useState('none');
    const [focusedBookStep, setFocusedBookStep] = useState(null);
    const [quizQuestions, setQuizQuestions] = useState([]);
    const [focusedQuizStep, setFocusedQuizStep] = useState(null);
    const [tourBeat, setTourBeat] = useState(0);
    const [isTourActive, setIsTourActive] = useState(false);
    const [errorMsg, setErrorMsg] = useState(null);
    const [hasAskedQuestion, setHasAskedQuestion] = useState(false);

    // Dual-Socket Hot-Standby Pool
    const slotSeqRef = useRef(0);
    const activeSlotRef = useRef(null);
    const standbySlotRef = useRef(null);
    const standbyRefreshTimerRef = useRef(null);
    const pendingHandoverModeRef = useRef(null);
    const consecutiveFailoversRef = useRef(0);

    // Audio-Clock + SyncQueue + Pre-Tickle Refs
    const audioCtxRef = useRef(null);
    const nextStartTimeRef = useRef(0);
    const prevTurnTailAudioTimeRef = useRef(0);
    const activeSourcesRef = useRef(new Set());
    const syncQueueRef = useRef([]);
    const syncSeqRef = useRef(0);
    const rafLoopRef = useRef(null);

    // Mode, Tour & Turn Tracking Refs
    const qaModeRef = useRef('lecture_qa');
    const isSessionActiveRef = useRef(false);
    const isOpenRef = useRef(false);
    const isBridgingRef = useRef(false);
    const tourActiveRef = useRef(false);
    const tourBeatRef = useRef(0);
    const tourTopicRef = useRef('');
    const coveredNodesRef = useRef([]);
    const coveredQuizQuestionsRef = useRef([]);
    const coveredBlocksRef = useRef([]);
    const quizQuestionsRef = useRef([]);
    const currentTurnEndedRef = useRef(false);
    const currentTurnFinishedTourRef = useRef(false);
    const tickleDispatchedForBeatRef = useRef(false);
    const awaitingAudioSinceRef = useRef(null);
    const turnAudioChunksRef = useRef(0);
    const beatDrawnNodeIdRef = useRef(null);
    const turnAutoNudgedRef = useRef(false);

    // Session Context Refs
    const diagramMetaRef = useRef({ diagramId: '', deviceType: 'desktop', nodeCount: 0 });
    const bookMetaRef = useRef({ bookId: '', courseCode: '', pageNumber: null, blockIndex: null, blockCount: 0 });
    const initialContextRef = useRef('');
    const messagesRef = useRef([]);
    const pendingTurnsRef = useRef([]);
    const resumeCallbackRef = useRef(null);
    const transcriptAccRef = useRef('');
    const activeEpochRef = useRef(0);
    const bridgeThinkTimerRef = useRef(null);
    const bridgePostTurnTimerRef = useRef(null);
    const drainPollRef = useRef(null);

    useEffect(() => {
        messagesRef.current = messages;
    }, [messages]);

    const ensureAudioContext = useCallback(() => {
        if (typeof window === 'undefined') return null;
        if (!audioCtxRef.current || audioCtxRef.current.state === 'closed') {
            const AudioCtx = window.AudioContext || window.webkitAudioContext;
            if (AudioCtx) {
                audioCtxRef.current = new AudioCtx({ sampleRate: 24000 });
            }
        }
        if (audioCtxRef.current && audioCtxRef.current.state === 'suspended') {
            audioCtxRef.current.resume().catch(() => {});
        }
        return audioCtxRef.current;
    }, []);

    const stopAudio = useCallback(() => {
        activeSourcesRef.current.forEach((src) => {
            try {
                src.stop();
                src.disconnect();
            } catch (e) {}
        });
        activeSourcesRef.current.clear();
        if (audioCtxRef.current) {
            nextStartTimeRef.current = audioCtxRef.current.currentTime;
            prevTurnTailAudioTimeRef.current = audioCtxRef.current.currentTime;
        } else {
            nextStartTimeRef.current = 0;
            prevTurnTailAudioTimeRef.current = 0;
        }
    }, []);

    const playPcmChunk = useCallback((base64Data) => {
        if (!base64Data) return;
        const ctx = ensureAudioContext();
        if (!ctx) return;

        const rawStr = atob(base64Data);
        const len = rawStr.length;
        const bytes = new Uint8Array(len);
        for (let i = 0; i < len; i++) bytes[i] = rawStr.charCodeAt(i);

        const evenLen = len - (len % 2);
        if (evenLen <= 0) return;

        const pcm16 = new Int16Array(bytes.buffer, 0, evenLen / 2);
        const sampleCount = pcm16.length;
        if (sampleCount === 0) return;

        const float32 = new Float32Array(sampleCount);
        for (let i = 0; i < sampleCount; i++) {
            float32[i] = pcm16[i] / 32768.0;
        }

        const fadeSamples = Math.min(36, Math.floor(sampleCount / 4));
        for (let i = 0; i < fadeSamples; i++) {
            const factor = i / fadeSamples;
            float32[i] *= factor;
            float32[sampleCount - 1 - i] *= factor;
        }

        const buffer = ctx.createBuffer(1, sampleCount, 24000);
        buffer.getChannelData(0).set(float32);

        const source = ctx.createBufferSource();
        source.buffer = buffer;
        source.connect(ctx.destination);

        activeSourcesRef.current.add(source);
        source.onended = () => {
            activeSourcesRef.current.delete(source);
        };

        const now = ctx.currentTime;
        if (nextStartTimeRef.current < now) {
            nextStartTimeRef.current = now + 0.04;
        }
        source.start(nextStartTimeRef.current);
        nextStartTimeRef.current += buffer.duration;
    }, [ensureAudioContext]);

    const getRemainingAudioMs = useCallback(() => {
        if (!audioCtxRef.current) return 0;
        const rem = nextStartTimeRef.current - audioCtxRef.current.currentTime;
        return rem > 0 ? Math.ceil(rem * 1000) : 0;
    }, []);

    const executeSyncedTool = useCallback((task) => {
        if (task.type === 'focus_node') {
            if (task.nodeId) {
                setFocusedNodeId(task.nodeId);
                setVisualMode('diagram');
                if (!coveredNodesRef.current.includes(task.nodeId)) {
                    coveredNodesRef.current.push(task.nodeId);
                }
            }
        } else if (task.type === 'finish_tour') {
            setFocusedNodeId(null);
            setVisualMode('diagram');
        } else if (task.type === 'render_visual') {
            setActiveVisual({
                title: task.title || 'Visual Whiteboard',
                html: task.html || '',
                key: `${Date.now()}_${Math.random().toString(36).slice(2, 6)}`
            });
            setVisualMode('card');
        } else if (task.type === 'book_focus') {
            setFocusedBookStep({
                page: task.page ?? bookMetaRef.current.pageNumber,
                blockIndex: task.blockIndex,
                quote: task.quote || ''
            });
            setVisualMode('book');
            if (task.blockIndex !== null && task.blockIndex !== undefined && !coveredBlocksRef.current.includes(task.blockIndex)) {
                coveredBlocksRef.current.push(task.blockIndex);
            }
        } else if (task.type === 'book_finish') {
            setFocusedBookStep(null);
            setVisualMode('book');
        } else if (task.type === 'quiz_focus') {
            const normalizedOpt = task.optionId === 'overview' ? null : task.optionId;
            setFocusedQuizStep({ questionId: task.questionId, optionId: normalizedOpt });
            if (task.questionId && !coveredQuizQuestionsRef.current.includes(String(task.questionId))) {
                coveredQuizQuestionsRef.current.push(String(task.questionId));
            }
        } else if (task.type === 'quiz_finish') {
            setFocusedQuizStep((prev) => prev ? { ...prev, optionId: null } : null);
        }
    }, []);

    const scheduleToolForTurn = useCallback((task) => {
        const now = audioCtxRef.current ? audioCtxRef.current.currentTime : 0;
        const isFinishOp = task.type === 'finish_tour' || task.type === 'quiz_finish' || task.type === 'book_finish';
        let targetAudioTime;
        if (isFinishOp && (turnAudioChunksRef.current > 0 || nextStartTimeRef.current > prevTurnTailAudioTimeRef.current)) {
            targetAudioTime = Math.max(now, nextStartTimeRef.current);
        } else {
            targetAudioTime = Math.max(now, prevTurnTailAudioTimeRef.current);
        }

        if (!audioCtxRef.current || targetAudioTime <= now + 0.015) {
            executeSyncedTool(task);
        } else {
            syncQueueRef.current.push({ ...task, seq: ++syncSeqRef.current, targetAudioTime });
        }
    }, [executeSyncedTool]);

    const clearBridgeTimers = useCallback(() => {
        if (drainPollRef.current) {
            clearInterval(drainPollRef.current);
            drainPollRef.current = null;
        }
        if (bridgeThinkTimerRef.current) {
            clearTimeout(bridgeThinkTimerRef.current);
            bridgeThinkTimerRef.current = null;
        }
        if (bridgePostTurnTimerRef.current) {
            clearTimeout(bridgePostTurnTimerRef.current);
            bridgePostTurnTimerRef.current = null;
        }
    }, []);

    const closeSlot = useCallback((slot, reason = '') => {
        if (!slot) return;
        slot.closed = true;
        if (slot.connectTimer) {
            clearTimeout(slot.connectTimer);
            slot.connectTimer = null;
        }
        try {
            if (slot.ws.readyState === WebSocket.OPEN && reason === 'teardown') {
                slot.ws.send(JSON.stringify({ action: 'hangup' }));
            }
            slot.ws.close(1000, reason || 'Closed');
        } catch (e) {}
    }, []);

    const teardownSession = useCallback(() => {
        isSessionActiveRef.current = false;
        isOpenRef.current = false;
        isBridgingRef.current = false;
        tourActiveRef.current = false;
        awaitingAudioSinceRef.current = null;
        pendingHandoverModeRef.current = null;
        consecutiveFailoversRef.current = 0;

        if (standbyRefreshTimerRef.current) {
            clearInterval(standbyRefreshTimerRef.current);
            standbyRefreshTimerRef.current = null;
        }
        if (rafLoopRef.current) {
            cancelAnimationFrame(rafLoopRef.current);
            rafLoopRef.current = null;
        }
        clearBridgeTimers();
        stopAudio();

        syncQueueRef.current = [];
        pendingTurnsRef.current = [];
        coveredNodesRef.current = [];
        coveredBlocksRef.current = [];
        coveredQuizQuestionsRef.current = [];
        quizQuestionsRef.current = [];
        resumeCallbackRef.current = null;
        transcriptAccRef.current = '';

        closeSlot(activeSlotRef.current, 'teardown');
        activeSlotRef.current = null;
        closeSlot(standbySlotRef.current, 'teardown');
        standbySlotRef.current = null;

        setIsOpen(false);
        setQaMode('lecture_qa');
        qaModeRef.current = 'lecture_qa';
        setIsStudioBridging(false);
        setBridgeCaption('');
        setConnectionState('idle');
        setQaPhase('idle');
        setMessages([]);
        setLiveTranscript('');
        setActiveVisual(null);
        setFocusedNodeId(null);
        setFocusedBookStep(null);
        setVisualMode('none');
        setQuizQuestions([]);
        setFocusedQuizStep(null);
        setTourBeat(0);
        setIsTourActive(false);
        setErrorMsg(null);
        setHasAskedQuestion(false);
    }, [clearBridgeTimers, closeSlot, stopAudio]);

    const finalizeBridgeAndResume = useCallback(() => {
        const cb = resumeCallbackRef.current;
        resumeCallbackRef.current = null;
        teardownSession();
        if (typeof cb === 'function') cb();
    }, [teardownSession]);

    const waitForAudioDrainThen = useCallback((onDrained) => {
        if (drainPollRef.current) clearInterval(drainPollRef.current);
        if (bridgePostTurnTimerRef.current) clearTimeout(bridgePostTurnTimerRef.current);

        const finishWithBreath = () => {
            if (drainPollRef.current) {
                clearInterval(drainPollRef.current);
                drainPollRef.current = null;
            }
            if (bridgePostTurnTimerRef.current) {
                clearTimeout(bridgePostTurnTimerRef.current);
                bridgePostTurnTimerRef.current = null;
            }
            setTimeout(() => onDrained(), 240);
        };

        if (activeSourcesRef.current.size === 0 && getRemainingAudioMs() <= 20) {
            finishWithBreath();
            return;
        }

        drainPollRef.current = setInterval(() => {
            if (activeSourcesRef.current.size === 0 && getRemainingAudioMs() <= 20) {
                finishWithBreath();
            }
        }, 60);

        bridgePostTurnTimerRef.current = setTimeout(() => finishWithBreath(), 16000);
    }, [getRemainingAudioMs]);

    const createSocketSlotRef = useRef(null);
    const ensureWarmStandbyRef = useRef(null);
    const triggerFailoverRef = useRef(null);
    const dispatchNextBeatRef = useRef(null);

    const dispatchHandoverOnSlot = useCallback((slot, handoverMode) => {
        if (!slot || slot.closed || slot.ws.readyState !== WebSocket.OPEN) return;

        awaitingAudioSinceRef.current = performance.now();
        turnAudioChunksRef.current = 0;
        turnAutoNudgedRef.current = false;
        transcriptAccRef.current = '';
        setLiveTranscript('');
        setQaPhase('thinking');

        const historySnapshot = messagesRef.current.slice(-6);
        slot.ws.send(JSON.stringify({
            action: 'qa_handover',
            mode: handoverMode,
            beat: tourBeatRef.current || 1,
            question: tourTopicRef.current || '',
            drawnNodeId: beatDrawnNodeIdRef.current || '',
            coveredNodes: coveredNodesRef.current,
            coveredBlocks: coveredBlocksRef.current,
            coveredQuestions: coveredQuizQuestionsRef.current,
            missedQuestions: quizQuestionsRef.current,
            contextBefore: initialContextRef.current || '',
            history: historySnapshot
        }));
    }, []);

    const promoteStandbyNow = useCallback((handoverMode) => {
        const promoted = standbySlotRef.current;
        standbySlotRef.current = null;
        if (!promoted || promoted.closed) return;

        promoted.role = 'PRIMARY';
        activeSlotRef.current = promoted;
        pendingHandoverModeRef.current = null;
        setConnectionState('ready');
        setErrorMsg(null);

        dispatchHandoverOnSlot(promoted, handoverMode);
        setTimeout(() => ensureWarmStandbyRef.current?.(), 60);
    }, [dispatchHandoverOnSlot]);

    const triggerStandbyFailover = useCallback((customReason = null) => {
        if (!isSessionActiveRef.current || isBridgingRef.current) return;

        consecutiveFailoversRef.current += 1;
        if (consecutiveFailoversRef.current > MAX_CONSECUTIVE_FAILOVERS) {
            awaitingAudioSinceRef.current = null;
            setConnectionState('error');
            setQaPhase('idle');
            setErrorMsg(customReason || 'Connection stalled repeatedly. Tap Retry to reconnect.');
            return;
        }

        const handoverMode = beatDrawnNodeIdRef.current ? 'SPEAK_ONLY' : 'BEAT';
        const oldActive = activeSlotRef.current;
        activeSlotRef.current = null;
        closeSlot(oldActive, customReason || 'Failover');

        const stby = standbySlotRef.current;
        if (stby && stby.ready && !stby.closed) {
            promoteStandbyNow(handoverMode);
        } else if (stby && !stby.closed) {
            pendingHandoverModeRef.current = handoverMode;
            activeSlotRef.current = stby;
            activeSlotRef.current.role = 'PRIMARY';
            standbySlotRef.current = null;
            setConnectionState('reconnecting');
        } else {
            pendingHandoverModeRef.current = handoverMode;
            setConnectionState('reconnecting');
            createSocketSlotRef.current?.('PRIMARY').then((newPrimary) => {
                if (newPrimary && isSessionActiveRef.current) {
                    activeSlotRef.current = newPrimary;
                }
            });
        }
    }, [closeSlot, promoteStandbyNow]);

    triggerFailoverRef.current = triggerStandbyFailover;

    const ensureWarmStandby = useCallback(async () => {
        if (!isSessionActiveRef.current || isBridgingRef.current) return;
        if (!standbySlotRef.current || standbySlotRef.current.closed) {
            const stby = await createSocketSlotRef.current?.('STANDBY');
            if (stby && isSessionActiveRef.current && !isBridgingRef.current) {
                standbySlotRef.current = stby;
            } else if (stby) {
                closeSlot(stby, 'Session ended during warm-up');
            }
        }
        if (standbyRefreshTimerRef.current) clearInterval(standbyRefreshTimerRef.current);
        standbyRefreshTimerRef.current = setInterval(() => {
            const stby = standbySlotRef.current;
            if (!tourActiveRef.current && awaitingAudioSinceRef.current === null) {
                if (stby) {
                    standbySlotRef.current = null;
                    closeSlot(stby, 'Idle tour complete');
                }
                clearInterval(standbyRefreshTimerRef.current);
                standbyRefreshTimerRef.current = null;
                return;
            }
            if (stby && stby.ready && (performance.now() - stby.openedAt > STANDBY_REFRESH_MS)) {
                standbySlotRef.current = null;
                closeSlot(stby, 'Proactive 95s standby refresh');
                ensureWarmStandby();
            }
        }, 15000);
    }, [closeSlot]);

    ensureWarmStandbyRef.current = ensureWarmStandby;

    const createSocketSlot = useCallback(async (role) => {
        if (!isSessionActiveRef.current) return null;

        let session = null;
        try {
            const res = await supabase.auth.getSession();
            session = res?.data?.session || null;
        } catch (e) {}

        if (!isSessionActiveRef.current) return null;
        if (!session?.access_token || !session?.user?.id) {
            if (role === 'PRIMARY') {
                setConnectionState('error');
                setErrorMsg('Please sign in to ask Miron live questions.');
            }
            return null;
        }

        const { diagramId, deviceType } = diagramMetaRef.current;
        const { bookId, courseCode, pageNumber, blockIndex } = bookMetaRef.current;
        const params = new URLSearchParams({
            s: String(Date.now()),
            role,
            mode: qaModeRef.current || 'lecture_qa'
        });
        if (qaModeRef.current === 'lecture_qa' && diagramId) {
            params.set('diagramId', diagramId);
            params.set('device', deviceType || 'desktop');
        } else if (qaModeRef.current === 'book_review' && pageNumber && (bookId || courseCode)) {
            if (bookId) params.set('bookId', bookId);
            if (courseCode) params.set('courseCode', courseCode);
            params.set('pageNumber', String(pageNumber));
            if (blockIndex !== null && blockIndex !== undefined) {
                params.set('blockIndex', String(blockIndex));
            }
        }

        const slot = {
            id: ++slotSeqRef.current,
            role,
            ws: null,
            ready: false,
            closed: false,
            openedAt: performance.now(),
            connectTimer: null
        };

        const fullWsUrl = `${QA_WS_URL}?${params.toString()}`;
        console.log(`🌐 [MironQA|WS] Dialing slot #${slot.id} (${role} | ${qaModeRef.current}):`, fullWsUrl);
        const ws = new WebSocket(fullWsUrl, ['access_token', session.access_token]);
        slot.ws = ws;

        slot.connectTimer = setTimeout(() => {
            if (slot.closed || slot.ready || !isSessionActiveRef.current) return;
            if (slot === activeSlotRef.current) {
                triggerFailoverRef.current?.('5s connect timeout');
            } else if (slot === standbySlotRef.current) {
                standbySlotRef.current = null;
                closeSlot(slot, 'Standby 5s timeout');
                if (tourActiveRef.current || awaitingAudioSinceRef.current !== null) {
                    setTimeout(() => ensureWarmStandbyRef.current?.(), 400);
                }
            }
        }, CONNECT_TIMEOUT_MS);

        ws.onopen = () => {
            if (slot.closed || !isSessionActiveRef.current) return;
            console.log(`🟢 [MironQA|WS] Slot #${slot.id} (${role}) OPEN in ${Math.round(performance.now() - slot.openedAt)}ms`);
            if (slot === activeSlotRef.current) {
                while (pendingTurnsRef.current.length > 0 && ws.readyState === WebSocket.OPEN) {
                    const queued = pendingTurnsRef.current.shift();
                    console.log(`📤 [MironQA|SendQueued #${slot.id}]`, queued);
                    ws.send(JSON.stringify(queued));
                }
            }
        };

        ws.onmessage = (event) => {
            if (slot.closed || !isSessionActiveRef.current || typeof event.data !== 'string') return;
            let msg;
            try {
                msg = JSON.parse(event.data);
            } catch (e) {
                return;
            }
            if (msg.type !== 'qa_audio' && msg.type !== 'qa_transcript') {
                console.log(`📥 [MironQA|Recv #${slot.id} (${role})]`, msg);
            }

            if (msg.type === 'qa_ready') {
                if (slot.connectTimer) {
                    clearTimeout(slot.connectTimer);
                    slot.connectTimer = null;
                }
                slot.ready = true;

                if (slot.role === 'STANDBY') {
                    if (pendingHandoverModeRef.current && (!activeSlotRef.current || !activeSlotRef.current.ready)) {
                        promoteStandbyNow(pendingHandoverModeRef.current);
                    }
                    return;
                }

                consecutiveFailoversRef.current = 0;
                setConnectionState('ready');
                setErrorMsg(null);

                if (pendingHandoverModeRef.current) {
                    const mode = pendingHandoverModeRef.current;
                    pendingHandoverModeRef.current = null;
                    dispatchHandoverOnSlot(slot, mode);
                }
                return;
            }

            if (msg.type === 'qa_go_away') {
                if (slot === standbySlotRef.current) {
                    standbySlotRef.current = null;
                    closeSlot(slot, 'Standby goAway');
                    if (tourActiveRef.current) ensureWarmStandbyRef.current?.();
                } else if (slot === activeSlotRef.current && !isBridgingRef.current) {
                    triggerFailoverRef.current?.('Server goAway');
                }
                return;
            }

            if (slot !== activeSlotRef.current) return;

            if (msg.type === 'stop_audio') {
                stopAudio();
                syncQueueRef.current = [];
                return;
            }

            if (msg.type === 'qa_state') {
                if (typeof msg.epoch === 'number') activeEpochRef.current = msg.epoch;
                if (msg.state === 'thinking') {
                    transcriptAccRef.current = '';
                    setLiveTranscript('');
                    setQaPhase('thinking');
                } else if (msg.state === 'bridging') {
                    transcriptAccRef.current = '';
                    setBridgeCaption('');
                    setQaPhase('bridging');
                }
                return;
            }

            if (msg.type === 'qa_focus_node') {
                if (typeof msg.epoch === 'number' && msg.epoch < activeEpochRef.current) return;
                beatDrawnNodeIdRef.current = msg.nodeId;
                if (typeof msg.continueTour === 'boolean' && !currentTurnFinishedTourRef.current) {
                    tourActiveRef.current = msg.continueTour;
                    setIsTourActive(msg.continueTour);
                    if (msg.continueTour && tourBeatRef.current === 0) {
                        tourBeatRef.current = 1;
                        setTourBeat(1);
                    }
                }
                scheduleToolForTurn({ type: 'focus_node', nodeId: msg.nodeId });
                if (turnAudioChunksRef.current === 0) {
                    awaitingAudioSinceRef.current = performance.now();
                }
                return;
            }

            if (msg.type === 'qa_book_focus') {
                if (typeof msg.epoch === 'number' && msg.epoch < activeEpochRef.current) return;
                beatDrawnNodeIdRef.current = `block:${msg.blockIndex}`;
                if (typeof msg.continueTour === 'boolean' && !currentTurnFinishedTourRef.current) {
                    tourActiveRef.current = msg.continueTour;
                    setIsTourActive(msg.continueTour);
                    if (msg.continueTour && tourBeatRef.current === 0) {
                        tourBeatRef.current = 1;
                        setTourBeat(1);
                    }
                }
                scheduleToolForTurn({
                    type: 'book_focus',
                    page: msg.page,
                    blockIndex: msg.blockIndex,
                    quote: msg.quote || ''
                });
                if (turnAudioChunksRef.current === 0) {
                    awaitingAudioSinceRef.current = performance.now();
                }
                return;
            }

            if (msg.type === 'qa_book_finish') {
                if (typeof msg.epoch === 'number' && msg.epoch < activeEpochRef.current) return;
                currentTurnFinishedTourRef.current = true;
                scheduleToolForTurn({ type: 'book_finish' });
                if (turnAudioChunksRef.current === 0) {
                    awaitingAudioSinceRef.current = performance.now();
                }
                return;
            }

            if (msg.type === 'qa_finish_tour') {
                if (typeof msg.epoch === 'number' && msg.epoch < activeEpochRef.current) return;
                currentTurnFinishedTourRef.current = true;
                scheduleToolForTurn({ type: 'finish_tour' });
                if (turnAudioChunksRef.current === 0) {
                    awaitingAudioSinceRef.current = performance.now();
                }
                return;
            }

            if (msg.type === 'qa_visual') {
                if (typeof msg.epoch === 'number' && msg.epoch < activeEpochRef.current) return;
                beatDrawnNodeIdRef.current = msg.title || 'visual';
                scheduleToolForTurn({ type: 'render_visual', title: msg.title, html: msg.html });
                if (turnAudioChunksRef.current === 0) {
                    awaitingAudioSinceRef.current = performance.now();
                }
                return;
            }

            if (msg.type === 'qa_quiz_focus') {
                if (typeof msg.epoch === 'number' && msg.epoch < activeEpochRef.current) return;
                beatDrawnNodeIdRef.current = `${msg.questionId}::${msg.optionId}`;
                if (typeof msg.continueTour === 'boolean' && !currentTurnFinishedTourRef.current) {
                    tourActiveRef.current = msg.continueTour;
                    setIsTourActive(msg.continueTour);
                    if (msg.continueTour && tourBeatRef.current === 0) {
                        tourBeatRef.current = 1;
                        setTourBeat(1);
                    }
                }
                scheduleToolForTurn({
                    type: 'quiz_focus',
                    questionId: msg.questionId,
                    optionId: msg.optionId
                });
                if (turnAudioChunksRef.current === 0) {
                    awaitingAudioSinceRef.current = performance.now();
                }
                return;
            }

            if (msg.type === 'qa_quiz_finish') {
                if (typeof msg.epoch === 'number' && msg.epoch < activeEpochRef.current) return;
                currentTurnFinishedTourRef.current = true;
                scheduleToolForTurn({ type: 'quiz_finish' });
                if (turnAudioChunksRef.current === 0) {
                    awaitingAudioSinceRef.current = performance.now();
                }
                return;
            }

            if (msg.type === 'qa_audio') {
                if (typeof msg.epoch === 'number' && msg.epoch < activeEpochRef.current) return;
                if (bridgeThinkTimerRef.current) {
                    clearTimeout(bridgeThinkTimerRef.current);
                    bridgeThinkTimerRef.current = null;
                }
                awaitingAudioSinceRef.current = null;
                consecutiveFailoversRef.current = 0;
                turnAudioChunksRef.current += 1;
                setQaPhase(prev => (prev === 'bridging' ? 'bridging' : 'speaking'));
                playPcmChunk(msg.data);
                return;
            }

            if (msg.type === 'qa_transcript') {
                if (typeof msg.epoch === 'number' && msg.epoch < activeEpochRef.current) return;
                const chunk = msg.text || '';
                if (chunk) {
                    transcriptAccRef.current += chunk;
                    const textNow = transcriptAccRef.current.trim();
                    if (isBridgingRef.current) {
                        setBridgeCaption(textNow);
                    } else {
                        setLiveTranscript(textNow);
                    }
                }
                return;
            }

            if (msg.type === 'qa_turn_complete') {
                if (typeof msg.epoch === 'number' && msg.epoch < activeEpochRef.current) return;
                awaitingAudioSinceRef.current = null;
                if (bridgeThinkTimerRef.current) {
                    clearTimeout(bridgeThinkTimerRef.current);
                    bridgeThinkTimerRef.current = null;
                }

                const now = audioCtxRef.current ? audioCtxRef.current.currentTime : 0;
                prevTurnTailAudioTimeRef.current = Math.max(now, nextStartTimeRef.current);

                const finalSpoken = transcriptAccRef.current.trim();
                transcriptAccRef.current = '';

                if (msg.mode === 'bridge' || isBridgingRef.current) {
                    if (finalSpoken) setBridgeCaption(finalSpoken);
                    waitForAudioDrainThen(() => {
                        if (isBridgingRef.current) finalizeBridgeAndResume();
                    });
                    return;
                }

                if (tourActiveRef.current && turnAudioChunksRef.current === 0 && !turnAutoNudgedRef.current) {
                    turnAutoNudgedRef.current = true;
                    triggerFailoverRef.current?.('Silent turn');
                    return;
                }

                setLiveTranscript('');
                if (finalSpoken) {
                    setMessages(prev => [...prev, { id: `m_${Date.now()}`, role: 'miron', text: finalSpoken }]);
                }

                if (currentTurnFinishedTourRef.current) {
                    tourActiveRef.current = false;
                    setIsTourActive(false);
                    if (standbySlotRef.current) {
                        const oldStby = standbySlotRef.current;
                        standbySlotRef.current = null;
                        closeSlot(oldStby, 'Tour finished');
                    }
                    waitForAudioDrainThen(() => {
                        if (isSessionActiveRef.current && !isBridgingRef.current) {
                            setQaPhase('idle');
                        }
                    });
                } else if (tourActiveRef.current) {
                    currentTurnEndedRef.current = true;
                    tickleDispatchedForBeatRef.current = false;
                } else {
                    waitForAudioDrainThen(() => {
                        if (isSessionActiveRef.current && !isBridgingRef.current && !tourActiveRef.current) {
                            setQaPhase('idle');
                        }
                    });
                }
                return;
            }

            if (msg.type === 'qa_error' || msg.error) {
                awaitingAudioSinceRef.current = null;
                if (isBridgingRef.current) {
                    finalizeBridgeAndResume();
                    return;
                }
                triggerFailoverRef.current?.(msg.error || 'Voice error');
            }
        };

        ws.onerror = () => {
            if (slot.closed || !isSessionActiveRef.current) return;
        };

        ws.onclose = () => {
            if (slot.closed) return;
            slot.closed = true;
            slot.ready = false;
            if (slot.connectTimer) {
                clearTimeout(slot.connectTimer);
                slot.connectTimer = null;
            }

            if (slot === standbySlotRef.current) {
                standbySlotRef.current = null;
                if (isSessionActiveRef.current && !isBridgingRef.current && (tourActiveRef.current || awaitingAudioSinceRef.current !== null)) {
                    setTimeout(() => ensureWarmStandbyRef.current?.(), 700);
                }
                return;
            }

            if (slot === activeSlotRef.current && isSessionActiveRef.current) {
                if (isBridgingRef.current) {
                    finalizeBridgeAndResume();
                } else {
                    triggerFailoverRef.current?.('Socket closed');
                }
            }
        };

        return slot;
    }, [closeSlot, dispatchHandoverOnSlot, finalizeBridgeAndResume, playPcmChunk, promoteStandbyNow, scheduleToolForTurn, stopAudio, waitForAudioDrainThen]);

    createSocketSlotRef.current = createSocketSlot;

    const dispatchNextBeat = useCallback(() => {
        const slot = activeSlotRef.current;
        if (!slot || slot.closed || !slot.ready || !tourActiveRef.current || isBridgingRef.current) return;

        const mode = qaModeRef.current;
        const maxAllowedBeats = mode === 'quiz_review'
            ? Math.max(2, (quizQuestionsRef.current.length || 1) + 2)
            : mode === 'book_review'
                ? Math.max(4, (bookMetaRef.current.blockCount || 4) + 3)
                : Math.max(4, (diagramMetaRef.current.nodeCount || 3) + 2);

        if (tourBeatRef.current >= maxAllowedBeats) {
            tourActiveRef.current = false;
            setIsTourActive(false);
            return;
        }

        tourBeatRef.current += 1;
        setTourBeat(tourBeatRef.current);
        currentTurnEndedRef.current = false;
        turnAudioChunksRef.current = 0;
        beatDrawnNodeIdRef.current = null;
        turnAutoNudgedRef.current = false;
        awaitingAudioSinceRef.current = performance.now();

        const payload = mode === 'quiz_review'
            ? {
                action: 'qa_next_beat',
                beat: tourBeatRef.current,
                coveredQuestions: coveredQuizQuestionsRef.current
            }
            : mode === 'book_review'
                ? {
                    action: 'qa_next_beat',
                    beat: tourBeatRef.current,
                    coveredBlocks: coveredBlocksRef.current,
                    topic: tourTopicRef.current
                }
                : {
                    action: 'qa_next_beat',
                    beat: tourBeatRef.current,
                    coveredNodes: coveredNodesRef.current,
                    topic: tourTopicRef.current
                };

        slot.ws.send(JSON.stringify(payload));
    }, []);

    dispatchNextBeatRef.current = dispatchNextBeat;

    const startSyncLoop = useCallback(() => {
        if (rafLoopRef.current) cancelAnimationFrame(rafLoopRef.current);

        const tick = (nowPerf) => {
            if (!isSessionActiveRef.current) return;

            if (syncQueueRef.current.length > 0 && audioCtxRef.current) {
                const audNow = audioCtxRef.current.currentTime;
                while (syncQueueRef.current.length > 0 && audNow >= syncQueueRef.current[0].targetAudioTime) {
                    const task = syncQueueRef.current.shift();
                    executeSyncedTool(task);
                }
            }

            const bufMs = audioCtxRef.current
                ? Math.max(0, (nextStartTimeRef.current - audioCtxRef.current.currentTime) * 1000)
                : 0;

            if (tourActiveRef.current && currentTurnEndedRef.current && !currentTurnFinishedTourRef.current && !tickleDispatchedForBeatRef.current) {
                if (bufMs <= PRE_TICKLE_LEAD_MS) {
                    tickleDispatchedForBeatRef.current = true;
                    dispatchNextBeatRef.current?.();
                }
            }

            if (awaitingAudioSinceRef.current !== null && !isBridgingRef.current) {
                if (nowPerf - awaitingAudioSinceRef.current > FAILOVER_STALL_MS) {
                    awaitingAudioSinceRef.current = null;
                    triggerFailoverRef.current?.('Silent stall > 4.5s');
                }
            }

            rafLoopRef.current = requestAnimationFrame(tick);
        };

        rafLoopRef.current = requestAnimationFrame(tick);
    }, [executeSyncedTool]);

    const openSession = useCallback(async ({ contextBefore = '', diagramId = '', deviceType = 'desktop', diagramNodeCount = 0 } = {}) => {
        clearBridgeTimers();
        stopAudio();
        ensureAudioContext();

        closeSlot(activeSlotRef.current, 'Reset');
        activeSlotRef.current = null;
        closeSlot(standbySlotRef.current, 'Reset');
        standbySlotRef.current = null;

        qaModeRef.current = 'lecture_qa';
        setQaMode('lecture_qa');
        isSessionActiveRef.current = true;
        isOpenRef.current = true;
        isBridgingRef.current = false;
        tourActiveRef.current = false;
        tourBeatRef.current = 0;
        tourTopicRef.current = '';
        coveredNodesRef.current = [];
        coveredBlocksRef.current = [];
        coveredQuizQuestionsRef.current = [];
        quizQuestionsRef.current = [];
        syncQueueRef.current = [];
        pendingTurnsRef.current = [];
        pendingHandoverModeRef.current = null;
        consecutiveFailoversRef.current = 0;
        awaitingAudioSinceRef.current = null;

        diagramMetaRef.current = { diagramId: diagramId || '', deviceType: deviceType || 'desktop', nodeCount: diagramNodeCount || 0 };
        bookMetaRef.current = { bookId: '', courseCode: '', pageNumber: null, blockIndex: null, blockCount: 0 };
        initialContextRef.current = contextBefore;
        transcriptAccRef.current = '';

        setIsOpen(true);
        setIsStudioBridging(false);
        setBridgeCaption('');
        setConnectionState('connecting');
        setQaPhase('idle');
        setMessages([]);
        setLiveTranscript('');
        setActiveVisual(null);
        setFocusedNodeId(null);
        setFocusedBookStep(null);
        setVisualMode(diagramId ? 'diagram' : 'none');
        setQuizQuestions([]);
        setFocusedQuizStep(null);
        setTourBeat(0);
        setIsTourActive(false);
        setErrorMsg(null);
        setHasAskedQuestion(false);

        startSyncLoop();

        const primary = await createSocketSlot('PRIMARY');
        if (primary && isSessionActiveRef.current) {
            activeSlotRef.current = primary;
        }
    }, [clearBridgeTimers, closeSlot, createSocketSlot, ensureAudioContext, startSyncLoop, stopAudio]);

    const openBookReview = useCallback(async ({
        contextBefore = '',
        bookId = '',
        courseCode = '',
        pageNumber = null,
        blockIndex = null,
        bookBlockCount = 0
    } = {}) => {
        if (!pageNumber || (!bookId && !courseCode)) return;

        clearBridgeTimers();
        stopAudio();
        ensureAudioContext();

        closeSlot(activeSlotRef.current, 'Reset');
        activeSlotRef.current = null;
        closeSlot(standbySlotRef.current, 'Reset');
        standbySlotRef.current = null;

        qaModeRef.current = 'book_review';
        setQaMode('book_review');
        isSessionActiveRef.current = true;
        isOpenRef.current = true;
        isBridgingRef.current = false;
        tourActiveRef.current = false;
        tourBeatRef.current = 0;
        tourTopicRef.current = '';
        coveredNodesRef.current = [];
        coveredBlocksRef.current = [];
        coveredQuizQuestionsRef.current = [];
        quizQuestionsRef.current = [];
        syncQueueRef.current = [];
        pendingTurnsRef.current = [];
        pendingHandoverModeRef.current = null;
        consecutiveFailoversRef.current = 0;
        awaitingAudioSinceRef.current = null;

        diagramMetaRef.current = { diagramId: '', deviceType: 'desktop', nodeCount: 0 };
        bookMetaRef.current = {
            bookId: bookId || '',
            courseCode: courseCode || '',
            pageNumber,
            blockIndex: blockIndex ?? null,
            blockCount: bookBlockCount || 0
        };
        initialContextRef.current = contextBefore;
        transcriptAccRef.current = '';

        setIsOpen(true);
        setIsStudioBridging(false);
        setBridgeCaption('');
        setConnectionState('connecting');
        setQaPhase('idle');
        setMessages([]);
        setLiveTranscript('');
        setActiveVisual(null);
        setFocusedNodeId(null);
        setFocusedBookStep(blockIndex !== null && blockIndex !== undefined
            ? { page: pageNumber, blockIndex, quote: '' }
            : null);
        setVisualMode('book');
        setQuizQuestions([]);
        setFocusedQuizStep(null);
        setTourBeat(0);
        setIsTourActive(false);
        setErrorMsg(null);
        setHasAskedQuestion(false);

        startSyncLoop();

        const primary = await createSocketSlot('PRIMARY');
        if (primary && isSessionActiveRef.current) {
            activeSlotRef.current = primary;
        }
    }, [clearBridgeTimers, closeSlot, createSocketSlot, ensureAudioContext, startSyncLoop, stopAudio]);

    const openQuizReview = useCallback(async ({ missedQuestions = [], contextBefore = '' } = {}) => {
        if (!Array.isArray(missedQuestions) || missedQuestions.length === 0) return;

        clearBridgeTimers();
        stopAudio();
        ensureAudioContext();

        closeSlot(activeSlotRef.current, 'Reset');
        activeSlotRef.current = null;
        closeSlot(standbySlotRef.current, 'Reset');
        standbySlotRef.current = null;

        qaModeRef.current = 'quiz_review';
        setQaMode('quiz_review');
        isSessionActiveRef.current = true;
        isOpenRef.current = true;
        isBridgingRef.current = false;
        const shouldAutoTour = missedQuestions.length > 1;
        tourActiveRef.current = shouldAutoTour;
        tourBeatRef.current = 1;
        tourTopicRef.current = 'Quiz Mistake Review';
        coveredNodesRef.current = [];
        coveredBlocksRef.current = [];
        coveredQuizQuestionsRef.current = [];
        quizQuestionsRef.current = missedQuestions;
        syncQueueRef.current = [];
        pendingTurnsRef.current = [];
        pendingHandoverModeRef.current = null;
        consecutiveFailoversRef.current = 0;
        currentTurnEndedRef.current = false;
        currentTurnFinishedTourRef.current = false;
        tickleDispatchedForBeatRef.current = false;
        turnAudioChunksRef.current = 0;
        beatDrawnNodeIdRef.current = null;
        turnAutoNudgedRef.current = false;
        awaitingAudioSinceRef.current = performance.now();

        diagramMetaRef.current = { diagramId: '', deviceType: 'desktop', nodeCount: 0 };
        bookMetaRef.current = { bookId: '', courseCode: '', pageNumber: null, blockIndex: null, blockCount: 0 };
        initialContextRef.current = contextBefore;
        transcriptAccRef.current = '';

        setIsOpen(true);
        setIsStudioBridging(false);
        setBridgeCaption('');
        setConnectionState('connecting');
        setQaPhase('thinking');
        setMessages([]);
        setLiveTranscript('');
        setActiveVisual(null);
        setFocusedNodeId(null);
        setFocusedBookStep(null);
        setVisualMode('quiz');
        setQuizQuestions(missedQuestions);
        setFocusedQuizStep({ questionId: missedQuestions[0].id, optionId: null });
        setTourBeat(1);
        setIsTourActive(shouldAutoTour);
        setErrorMsg(null);
        setHasAskedQuestion(true);

        pendingTurnsRef.current.push({
            action: 'qa_start_quiz_review',
            missedQuestions,
            contextBefore
        });

        startSyncLoop();

        const primary = await createSocketSlot('PRIMARY');
        if (primary && isSessionActiveRef.current) {
            activeSlotRef.current = primary;
            ensureWarmStandbyRef.current?.();
        }
    }, [clearBridgeTimers, closeSlot, createSocketSlot, ensureAudioContext, startSyncLoop, stopAudio]);

    const retryConnection = useCallback(async () => {
        if (!isSessionActiveRef.current) return;
        ensureAudioContext();
        consecutiveFailoversRef.current = 0;
        setErrorMsg(null);
        setConnectionState('connecting');

        closeSlot(activeSlotRef.current, 'Manual retry');
        activeSlotRef.current = null;
        const primary = await createSocketSlot('PRIMARY');
        if (primary && isSessionActiveRef.current) {
            activeSlotRef.current = primary;
        }
    }, [closeSlot, createSocketSlot, ensureAudioContext]);

    const askQuestion = useCallback((rawText, opts = {}) => {
        const clean = (rawText || '').trim();
        if (!clean || isBridgingRef.current) return;

        ensureAudioContext();
        stopAudio();
        syncQueueRef.current = [];
        transcriptAccRef.current = '';
        setLiveTranscript('');
        setErrorMsg(null);
        setHasAskedQuestion(true);
        setQaPhase('thinking');

        const mode = qaModeRef.current;
        const hasDiagram = Boolean(diagramMetaRef.current.diagramId);
        const startBookTour = Boolean(mode === 'book_review' && (opts.forceBookTour || opts.forceTour));
        const startDiagramTour = Boolean(mode === 'lecture_qa' && hasDiagram && opts.forceTour);
        const startTour = startDiagramTour || startBookTour;

        if (startBookTour) {
            coveredBlocksRef.current = [];
        } else if (startDiagramTour) {
            coveredNodesRef.current = [];
        }

        tourActiveRef.current = startTour;
        setIsTourActive(startTour);
        tourBeatRef.current = startTour ? 1 : 0;
        setTourBeat(startTour ? 1 : 0);
        tourTopicRef.current = clean;
        currentTurnEndedRef.current = false;
        currentTurnFinishedTourRef.current = false;
        tickleDispatchedForBeatRef.current = false;
        turnAudioChunksRef.current = 0;
        beatDrawnNodeIdRef.current = null;
        turnAutoNudgedRef.current = false;
        awaitingAudioSinceRef.current = performance.now();

        if (mode === 'book_review') {
            setVisualMode('book');
        } else if (mode === 'lecture_qa' && hasDiagram && !opts.keepCard) {
            setVisualMode('diagram');
        }

        const historySnapshot = messagesRef.current.slice(-6);
        setMessages(prev => [...prev, { id: `u_${Date.now()}`, role: 'user', text: clean }]);

        const payload = {
            action: 'qa_ask',
            question: clean,
            contextBefore: initialContextRef.current || '',
            isDiagramTour: startDiagramTour,
            isBookTour: startBookTour,
            ...(mode === 'quiz_review' ? { missedQuestions: quizQuestionsRef.current } : {}),
            ...(historySnapshot.length > 0 ? { history: historySnapshot } : {})
        };

        ensureWarmStandbyRef.current?.();

        const slot = activeSlotRef.current;
        if (slot && !slot.closed && slot.ws.readyState === WebSocket.OPEN) {
            console.log(`📤 [MironQA|Send #${slot.id}]`, payload);
            slot.ws.send(JSON.stringify(payload));
        } else {
            console.log('⏳ [MironQA|Queued] Socket not open yet:', payload);
            pendingTurnsRef.current.push(payload);
            if (connectionState === 'error') {
                retryConnection();
            }
        }
    }, [connectionState, ensureAudioContext, retryConnection, stopAudio]);

    const stopTour = useCallback(() => {
        tourActiveRef.current = false;
        setIsTourActive(false);
        currentTurnEndedRef.current = false;
        awaitingAudioSinceRef.current = null;
        syncQueueRef.current = [];
        stopAudio();
        setQaPhase('idle');
        if (activeSlotRef.current && activeSlotRef.current.ws.readyState === WebSocket.OPEN) {
            activeSlotRef.current.ws.send(JSON.stringify({ action: 'qa_interrupt' }));
        }
    }, [stopAudio]);
    const jumpToQuizQuestion = useCallback((questionId) => {
        if (qaModeRef.current !== 'quiz_review' || isBridgingRef.current) return;
        const targetId = String(questionId || '').trim();
        if (!targetId) return;

        ensureAudioContext();
        stopAudio();
        syncQueueRef.current = [];
        transcriptAccRef.current = '';
        setLiveTranscript('');
        setErrorMsg(null);

        tourActiveRef.current = false;
        setIsTourActive(false);
        currentTurnEndedRef.current = false;
        currentTurnFinishedTourRef.current = false;
        tickleDispatchedForBeatRef.current = false;
        turnAudioChunksRef.current = 0;
        beatDrawnNodeIdRef.current = targetId;
        turnAutoNudgedRef.current = false;
        awaitingAudioSinceRef.current = performance.now();

        setFocusedQuizStep({ questionId: targetId, optionId: null });
        setQaPhase('thinking');

        const payload = {
            action: 'qa_jump_quiz_question',
            questionId: targetId,
            missedQuestions: quizQuestionsRef.current,
            history: messagesRef.current.slice(-4)
        };

        ensureWarmStandbyRef.current?.();

        const slot = activeSlotRef.current;
        if (slot && !slot.closed && slot.ws.readyState === WebSocket.OPEN) {
            console.log(`🎯 [MironQA|QuizScrub #${slot.id}]`, payload);
            slot.ws.send(JSON.stringify(payload));
        } else {
            pendingTurnsRef.current.push(payload);
            if (connectionState === 'error') {
                retryConnection();
            }
        }
    }, [connectionState, ensureAudioContext, retryConnection, stopAudio]);
    const jumpToDiagramNode = useCallback((nodeId) => {
        if (isBridgingRef.current) return;
        const cleanId = nodeId ? String(nodeId).trim() : '';
        if (!cleanId) {
            tourActiveRef.current = false;
            setIsTourActive(false);
            setFocusedNodeId(null);
            setVisualMode('diagram');
            return;
        }

        ensureAudioContext();
        stopAudio();
        syncQueueRef.current = [];
        transcriptAccRef.current = '';
        setLiveTranscript('');
        setErrorMsg(null);
        setHasAskedQuestion(true);

        tourActiveRef.current = false;
        setIsTourActive(false);
        currentTurnEndedRef.current = false;
        currentTurnFinishedTourRef.current = false;
        tickleDispatchedForBeatRef.current = false;
        turnAudioChunksRef.current = 0;
        beatDrawnNodeIdRef.current = cleanId;
        turnAutoNudgedRef.current = false;
        awaitingAudioSinceRef.current = performance.now();

        setFocusedNodeId(cleanId);
        setVisualMode('diagram');
        setQaPhase('thinking');

        const payload = {
            action: 'qa_jump_diagram_node',
            nodeId: cleanId,
            history: messagesRef.current.slice(-4)
        };

        ensureWarmStandbyRef.current?.();

        const slot = activeSlotRef.current;
        if (slot && !slot.closed && slot.ws.readyState === WebSocket.OPEN) {
            console.log(`🎯 [MironQA|DiagramJump #${slot.id}]`, payload);
            slot.ws.send(JSON.stringify(payload));
        } else {
            pendingTurnsRef.current.push(payload);
            if (connectionState === 'error') {
                retryConnection();
            }
        }
    }, [connectionState, ensureAudioContext, retryConnection, stopAudio]);

    const jumpToBookBlock = useCallback((blockIndex) => {
        if (qaModeRef.current !== 'book_review' || isBridgingRef.current) return;
        if (blockIndex === null || blockIndex === undefined || isNaN(Number(blockIndex))) {
            tourActiveRef.current = false;
            setIsTourActive(false);
            setFocusedBookStep(null);
            setVisualMode('book');
            return;
        }

        const cleanIdx = Math.max(0, Math.floor(Number(blockIndex)));
        ensureAudioContext();
        stopAudio();
        syncQueueRef.current = [];
        transcriptAccRef.current = '';
        setLiveTranscript('');
        setErrorMsg(null);
        setHasAskedQuestion(true);

        tourActiveRef.current = false;
        setIsTourActive(false);
        currentTurnEndedRef.current = false;
        currentTurnFinishedTourRef.current = false;
        tickleDispatchedForBeatRef.current = false;
        turnAudioChunksRef.current = 0;
        beatDrawnNodeIdRef.current = `block:${cleanIdx}`;
        turnAutoNudgedRef.current = false;
        awaitingAudioSinceRef.current = performance.now();

        setFocusedBookStep({
            page: bookMetaRef.current.pageNumber,
            blockIndex: cleanIdx,
            quote: ''
        });
        setVisualMode('book');
        setQaPhase('thinking');

        const payload = {
            action: 'qa_jump_book_block',
            blockIndex: cleanIdx,
            pageNumber: bookMetaRef.current.pageNumber,
            history: messagesRef.current.slice(-4)
        };

        ensureWarmStandbyRef.current?.();

        const slot = activeSlotRef.current;
        if (slot && !slot.closed && slot.ws.readyState === WebSocket.OPEN) {
            console.log(`🎯 [MironQA|BookJump #${slot.id}]`, payload);
            slot.ws.send(JSON.stringify(payload));
        } else {
            pendingTurnsRef.current.push(payload);
            if (connectionState === 'error') {
                retryConnection();
            }
        }
    }, [connectionState, ensureAudioContext, retryConnection, stopAudio]);

    const finishAndResume = useCallback(({ upcomingContext = '', onResume } = {}) => {
        resumeCallbackRef.current = onResume || null;
        isOpenRef.current = false;
        tourActiveRef.current = false;
        setIsTourActive(false);
        setIsOpen(false);
        setLiveTranscript('');

        const slot = activeSlotRef.current;
        if (!hasAskedQuestion || !slot || slot.closed || slot.ws.readyState !== WebSocket.OPEN) {
            finalizeBridgeAndResume();
            return;
        }

        ensureAudioContext();
        stopAudio();
        clearBridgeTimers();
        syncQueueRef.current = [];
        awaitingAudioSinceRef.current = null;
        isBridgingRef.current = true;
        transcriptAccRef.current = '';
        setBridgeCaption('');
        setQaPhase('bridging');
        setIsStudioBridging(true);

        closeSlot(standbySlotRef.current, 'Bridging back');
        standbySlotRef.current = null;

        slot.ws.send(JSON.stringify({
            action: 'qa_resume',
            upcomingContext: upcomingContext || ''
        }));

        bridgeThinkTimerRef.current = setTimeout(() => {
            if (isBridgingRef.current) {
                finalizeBridgeAndResume();
            }
        }, 6000);
    }, [clearBridgeTimers, closeSlot, ensureAudioContext, finalizeBridgeAndResume, hasAskedQuestion, stopAudio]);

    const skipBridgeAndResume = useCallback(() => {
        finalizeBridgeAndResume();
    }, [finalizeBridgeAndResume]);

    useEffect(() => {
        return () => {
            isSessionActiveRef.current = false;
            if (rafLoopRef.current) cancelAnimationFrame(rafLoopRef.current);
            if (standbyRefreshTimerRef.current) clearInterval(standbyRefreshTimerRef.current);
            clearBridgeTimers();
            stopAudio();
            closeSlot(activeSlotRef.current, 'Unmount');
            closeSlot(standbySlotRef.current, 'Unmount');
            if (audioCtxRef.current && audioCtxRef.current.state !== 'closed') {
                audioCtxRef.current.close().catch(() => {});
            }
        };
    }, [clearBridgeTimers, closeSlot, stopAudio]);

    return {
        isOpen,
        qaMode,
        isStudioBridging,
        bridgeCaption,
        connectionState,
        qaPhase,
        messages,
        liveTranscript,
        activeVisual,
        focusedNodeId,
        setFocusedNodeId,
        focusedBookStep,
        setFocusedBookStep,
        visualMode,
        setVisualMode,
        quizQuestions,
        focusedQuizStep,
        setFocusedQuizStep,
        tourBeat,
        isTourActive,
        errorMsg,
        hasAskedQuestion,
        openSession,
        openBookReview,
        openQuizReview,
        jumpToQuizQuestion,
        jumpToDiagramNode,
        jumpToBookBlock,
        retryConnection,
        askQuestion,
        stopTour,
        finishAndResume,
        skipBridgeAndResume,
        closeImmediately: teardownSession
    };
};