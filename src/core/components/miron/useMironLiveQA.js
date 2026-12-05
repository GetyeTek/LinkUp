import { useState, useRef, useEffect, useCallback } from 'react';
import { supabase } from '@linkup-platform/sdk-core';

const QA_WS_URL = 'wss://linkup-gateway.getyeteklu2.workers.dev/miron-qa';
const CONNECT_TIMEOUT_MS = 5000;
const MAX_CONNECT_RETRIES = 3;

export const useMironLiveQA = () => {
    const [isOpen, setIsOpen] = useState(false);
    const [isStudioBridging, setIsStudioBridging] = useState(false);
    const [bridgeCaption, setBridgeCaption] = useState('');
    const [connectionState, setConnectionState] = useState('idle'); // 'idle' | 'connecting' | 'reconnecting' | 'ready' | 'error'
    const [qaPhase, setQaPhase] = useState('idle'); // 'idle' | 'thinking' | 'speaking' | 'bridging'
    const [messages, setMessages] = useState([]);
    const [liveTranscript, setLiveTranscript] = useState('');
    const [activeVisual, setActiveVisual] = useState(null);
    const [errorMsg, setErrorMsg] = useState(null);
    const [hasAskedQuestion, setHasAskedQuestion] = useState(false);

    const wsRef = useRef(null);
    const audioCtxRef = useRef(null);
    const nextStartTimeRef = useRef(0);
    const activeSourcesRef = useRef(new Set());
    const activeEpochRef = useRef(0);

    const isSessionActiveRef = useRef(false);
    const isBridgingRef = useRef(false);
    const isReadyRef = useRef(false);
    const reconnectAttemptsRef = useRef(0);
    const connectWatchdogRef = useRef(null);
    const reconnectTimerRef = useRef(null);
    const drainPollRef = useRef(null);
    const bridgeThinkTimerRef = useRef(null);
    const bridgePostTurnTimerRef = useRef(null);

    const initialContextRef = useRef('');
    const messagesRef = useRef([]);
    const pendingPayloadsRef = useRef([]);
    const unfulfilledQuestionRef = useRef(null);
    const needHistoryOnNextAskRef = useRef(false);
    const resumeCallbackRef = useRef(null);
    const transcriptAccRef = useRef('');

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
        } else {
            nextStartTimeRef.current = 0;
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

        const pcm16 = new Int16Array(bytes.buffer);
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
            nextStartTimeRef.current = now + 0.12;
        }
        source.start(nextStartTimeRef.current);
        nextStartTimeRef.current += buffer.duration;
    }, [ensureAudioContext]);

    const getRemainingAudioMs = useCallback(() => {
        if (!audioCtxRef.current) return 0;
        const rem = nextStartTimeRef.current - audioCtxRef.current.currentTime;
        return rem > 0 ? Math.ceil(rem * 1000) : 0;
    }, []);

    const clearAllTimers = useCallback(() => {
        if (connectWatchdogRef.current) {
            clearTimeout(connectWatchdogRef.current);
            connectWatchdogRef.current = null;
        }
        if (reconnectTimerRef.current) {
            clearTimeout(reconnectTimerRef.current);
            reconnectTimerRef.current = null;
        }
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

    const teardownSession = useCallback(() => {
        isSessionActiveRef.current = false;
        isBridgingRef.current = false;
        isReadyRef.current = false;
        reconnectAttemptsRef.current = 0;
        clearAllTimers();
        stopAudio();

        pendingPayloadsRef.current = [];
        unfulfilledQuestionRef.current = null;
        needHistoryOnNextAskRef.current = false;
        resumeCallbackRef.current = null;
        transcriptAccRef.current = '';

        if (wsRef.current) {
            try {
                if (wsRef.current.readyState === WebSocket.OPEN) {
                    wsRef.current.send(JSON.stringify({ action: 'hangup' }));
                }
                wsRef.current.close(1000, 'Session finished');
            } catch (e) {}
            wsRef.current = null;
        }

        setIsOpen(false);
        setIsStudioBridging(false);
        setBridgeCaption('');
        setConnectionState('idle');
        setQaPhase('idle');
        setMessages([]);
        setLiveTranscript('');
        setActiveVisual(null);
        setErrorMsg(null);
        setHasAskedQuestion(false);
    }, [clearAllTimers, stopAudio]);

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
            setTimeout(() => {
                onDrained();
            }, 240);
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

        // Safety cap after turnComplete has already fired so a broken AudioContext never locks forever
        bridgePostTurnTimerRef.current = setTimeout(() => {
            finishWithBreath();
        }, 16000);
    }, [getRemainingAudioMs]);

    const connectSocketRef = useRef(null);

    const scheduleReconnect = useCallback((reasonLabel = 'Connection lost') => {
        if (!isSessionActiveRef.current || isBridgingRef.current) return;

        if (reconnectAttemptsRef.current >= MAX_CONNECT_RETRIES) {
            setConnectionState('error');
            setQaPhase('idle');
            setErrorMsg(`${reasonLabel}. Tap Retry to reconnect.`);
            return;
        }

        reconnectAttemptsRef.current += 1;
        needHistoryOnNextAskRef.current = messagesRef.current.length > 0;
        setConnectionState('reconnecting');
        setErrorMsg(null);

        if (reconnectTimerRef.current) clearTimeout(reconnectTimerRef.current);
        reconnectTimerRef.current = setTimeout(() => {
            if (isSessionActiveRef.current && !isBridgingRef.current) {
                connectSocketRef.current?.();
            }
        }, 250);
    }, []);

    const connectSocket = useCallback(async () => {
        if (!isSessionActiveRef.current) return;

        if (connectWatchdogRef.current) {
            clearTimeout(connectWatchdogRef.current);
            connectWatchdogRef.current = null;
        }

        if (wsRef.current) {
            try {
                wsRef.current.onopen = null;
                wsRef.current.onmessage = null;
                wsRef.current.onerror = null;
                wsRef.current.onclose = null;
                wsRef.current.close(1000, 'Reconnecting');
            } catch (e) {}
            wsRef.current = null;
        }

        isReadyRef.current = false;
        setConnectionState(reconnectAttemptsRef.current > 0 ? 'reconnecting' : 'connecting');

        try {
            const { data: { session } } = await supabase.auth.getSession();
            if (!isSessionActiveRef.current) return;
            if (!session?.access_token || !session?.user?.id) {
                setConnectionState('error');
                setErrorMsg('Please sign in to ask Miron live questions.');
                return;
            }

            const ws = new WebSocket(`${QA_WS_URL}?s=${Date.now()}`, ['access_token', session.access_token]);
            wsRef.current = ws;

            // 5-second handshake watchdog: if qa_ready doesn't arrive within 5s, kill & retry on the spot
            connectWatchdogRef.current = setTimeout(() => {
                if (!isSessionActiveRef.current || isReadyRef.current) return;
                try {
                    ws.onopen = null;
                    ws.onmessage = null;
                    ws.onerror = null;
                    ws.onclose = null;
                    ws.close(1000, 'Connect timeout 5s');
                } catch (e) {}
                if (wsRef.current === ws) wsRef.current = null;
                scheduleReconnect('Connection timed out (5s)');
            }, CONNECT_TIMEOUT_MS);

            ws.onopen = () => {
                if (!isSessionActiveRef.current || wsRef.current !== ws) return;
                while (pendingPayloadsRef.current.length > 0 && ws.readyState === WebSocket.OPEN) {
                    ws.send(JSON.stringify(pendingPayloadsRef.current.shift()));
                }
            };

            ws.onmessage = (event) => {
                if (!isSessionActiveRef.current || wsRef.current !== ws || typeof event.data !== 'string') return;
                let msg;
                try {
                    msg = JSON.parse(event.data);
                } catch (e) {
                    return;
                }

                if (msg.type === 'qa_ready') {
                    if (connectWatchdogRef.current) {
                        clearTimeout(connectWatchdogRef.current);
                        connectWatchdogRef.current = null;
                    }
                    isReadyRef.current = true;
                    reconnectAttemptsRef.current = 0;
                    setConnectionState('ready');
                    setErrorMsg(null);

                    // Auto-replay interrupted question if connection dropped mid-answer
                    if (unfulfilledQuestionRef.current && ws.readyState === WebSocket.OPEN) {
                        const retryQ = unfulfilledQuestionRef.current;
                        const historySnapshot = messagesRef.current.filter(m => !(m.role === 'user' && m.text === retryQ)).slice(-6);
                        needHistoryOnNextAskRef.current = false;
                        setQaPhase('thinking');
                        ws.send(JSON.stringify({
                            action: 'qa_ask',
                            question: retryQ,
                            contextBefore: initialContextRef.current || '',
                            history: historySnapshot
                        }));
                    }
                    return;
                }

                if (msg.type === 'stop_audio') {
                    stopAudio();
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

                if (msg.type === 'qa_visual') {
                    if (typeof msg.epoch === 'number' && msg.epoch < activeEpochRef.current) return;
                    if (msg.html) {
                        setActiveVisual({
                            title: msg.title || 'Visual Whiteboard',
                            html: msg.html,
                            key: `${Date.now()}_${Math.random().toString(36).slice(2, 6)}`
                        });
                    }
                    return;
                }

                if (msg.type === 'qa_audio') {
                    if (typeof msg.epoch === 'number' && msg.epoch < activeEpochRef.current) return;
                    if (bridgeThinkTimerRef.current) {
                        clearTimeout(bridgeThinkTimerRef.current);
                        bridgeThinkTimerRef.current = null;
                    }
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
                    if (bridgeThinkTimerRef.current) {
                        clearTimeout(bridgeThinkTimerRef.current);
                        bridgeThinkTimerRef.current = null;
                    }

                    const finalSpoken = transcriptAccRef.current.trim();
                    transcriptAccRef.current = '';

                    if (msg.mode === 'bridge' || isBridgingRef.current) {
                        if (finalSpoken) setBridgeCaption(finalSpoken);
                        waitForAudioDrainThen(() => {
                            if (isBridgingRef.current) {
                                finalizeBridgeAndResume();
                            }
                        });
                        return;
                    }

                    // Clear streaming bubble immediately as we push final bubble -> fixes double-bubble bug!
                    unfulfilledQuestionRef.current = null;
                    setLiveTranscript('');
                    if (finalSpoken) {
                        setMessages(prev => [...prev, { id: `m_${Date.now()}`, role: 'miron', text: finalSpoken }]);
                    }
                    waitForAudioDrainThen(() => {
                        if (isSessionActiveRef.current && !isBridgingRef.current) {
                            setQaPhase('idle');
                        }
                    });
                    return;
                }

                if (msg.type === 'qa_error' || msg.error) {
                    if (connectWatchdogRef.current) {
                        clearTimeout(connectWatchdogRef.current);
                        connectWatchdogRef.current = null;
                    }
                    if (isBridgingRef.current) {
                        finalizeBridgeAndResume();
                        return;
                    }
                    scheduleReconnect(msg.error || 'Voice link interrupted');
                }
            };

            ws.onerror = () => {
                if (!isSessionActiveRef.current || wsRef.current !== ws) return;
                if (isBridgingRef.current) {
                    finalizeBridgeAndResume();
                    return;
                }
                scheduleReconnect('Connection interrupted');
            };

            ws.onclose = () => {
                if (!isSessionActiveRef.current || wsRef.current !== ws) return;
                if (connectWatchdogRef.current) {
                    clearTimeout(connectWatchdogRef.current);
                    connectWatchdogRef.current = null;
                }
                if (isBridgingRef.current) {
                    finalizeBridgeAndResume();
                    return;
                }
                scheduleReconnect('Disconnected unexpectedly');
            };
        } catch (err) {
            scheduleReconnect(err?.message || 'Unable to connect');
        }
    }, [finalizeBridgeAndResume, playPcmChunk, scheduleReconnect, stopAudio, waitForAudioDrainThen]);

    connectSocketRef.current = connectSocket;

    const openSession = useCallback(({ contextBefore = '' } = {}) => {
        clearAllTimers();
        stopAudio();
        ensureAudioContext();

        isSessionActiveRef.current = true;
        isBridgingRef.current = false;
        isReadyRef.current = false;
        reconnectAttemptsRef.current = 0;

        initialContextRef.current = contextBefore;
        pendingPayloadsRef.current = [];
        unfulfilledQuestionRef.current = null;
        needHistoryOnNextAskRef.current = false;
        transcriptAccRef.current = '';

        setIsOpen(true);
        setIsStudioBridging(false);
        setBridgeCaption('');
        setConnectionState('connecting');
        setQaPhase('idle');
        setMessages([]);
        setLiveTranscript('');
        setActiveVisual(null);
        setErrorMsg(null);
        setHasAskedQuestion(false);

        connectSocket();
    }, [clearAllTimers, connectSocket, ensureAudioContext, stopAudio]);

    const retryConnection = useCallback(() => {
        if (!isSessionActiveRef.current) return;
        ensureAudioContext();
        reconnectAttemptsRef.current = 0;
        setErrorMsg(null);
        connectSocket();
    }, [connectSocket, ensureAudioContext]);

    const askQuestion = useCallback((rawText) => {
        const clean = (rawText || '').trim();
        if (!clean || isBridgingRef.current) return;

        ensureAudioContext();
        stopAudio();
        transcriptAccRef.current = '';
        setLiveTranscript('');
        setErrorMsg(null);
        setHasAskedQuestion(true);
        setQaPhase('thinking');

        unfulfilledQuestionRef.current = clean;
        const historyToSend = needHistoryOnNextAskRef.current ? messagesRef.current.slice(-6) : [];
        needHistoryOnNextAskRef.current = false;

        setMessages(prev => [...prev, { id: `u_${Date.now()}`, role: 'user', text: clean }]);

        const payload = {
            action: 'qa_ask',
            question: clean,
            contextBefore: initialContextRef.current || '',
            ...(historyToSend.length > 0 ? { history: historyToSend } : {})
        };

        if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
            wsRef.current.send(JSON.stringify(payload));
        } else {
            pendingPayloadsRef.current.push(payload);
            if (connectionState === 'error') {
                reconnectAttemptsRef.current = 0;
                connectSocket();
            }
        }
    }, [connectSocket, connectionState, ensureAudioContext, stopAudio]);

    const finishAndResume = useCallback(({ upcomingContext = '', onResume } = {}) => {
        resumeCallbackRef.current = onResume || null;

        // Instant UI transition back to the Studio Stage so user never hangs on the Q&A screen!
        setIsOpen(false);
        setLiveTranscript('');

        if (!hasAskedQuestion || !wsRef.current || wsRef.current.readyState !== WebSocket.OPEN) {
            finalizeBridgeAndResume();
            return;
        }

        ensureAudioContext();
        stopAudio();
        clearAllTimers();
        isBridgingRef.current = true;
        transcriptAccRef.current = '';
        setBridgeCaption('');
        setQaPhase('bridging');
        setIsStudioBridging(true);

        wsRef.current.send(JSON.stringify({
            action: 'qa_resume',
            upcomingContext: upcomingContext || ''
        }));

        // Only triggers if Gemini fails to start sending ANY bridge audio within 6s
        bridgeThinkTimerRef.current = setTimeout(() => {
            if (isBridgingRef.current) {
                finalizeBridgeAndResume();
            }
        }, 6000);
    }, [clearAllTimers, ensureAudioContext, finalizeBridgeAndResume, hasAskedQuestion, stopAudio]);

    const skipBridgeAndResume = useCallback(() => {
        finalizeBridgeAndResume();
    }, [finalizeBridgeAndResume]);

    useEffect(() => {
        return () => {
            isSessionActiveRef.current = false;
            clearAllTimers();
            stopAudio();
            if (wsRef.current) {
                try { wsRef.current.close(1000, 'Unmount'); } catch (e) {}
            }
            if (audioCtxRef.current && audioCtxRef.current.state !== 'closed') {
                audioCtxRef.current.close().catch(() => {});
            }
        };
    }, [clearAllTimers, stopAudio]);

    return {
        isOpen,
        isStudioBridging,
        bridgeCaption,
        connectionState,
        qaPhase,
        messages,
        liveTranscript,
        activeVisual,
        errorMsg,
        hasAskedQuestion,
        openSession,
        retryConnection,
        askQuestion,
        finishAndResume,
        skipBridgeAndResume,
        closeImmediately: teardownSession
    };
};