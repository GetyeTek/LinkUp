import { useState, useRef, useEffect, useCallback } from 'react';
import { supabase } from '@linkup-platform/sdk-core';

const QA_WS_URL = 'wss://linkup-gateway.getyeteklu2.workers.dev/miron-qa';

export const useMironLiveQA = () => {
    const [isOpen, setIsOpen] = useState(false);
    const [connectionState, setConnectionState] = useState('idle'); // 'idle' | 'connecting' | 'ready' | 'error'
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
    const pendingQuestionQueueRef = useRef([]);
    const initialContextRef = useRef('');
    const bridgeTimerRef = useRef(null);
    const bridgeFallbackTimerRef = useRef(null);
    const resumeCallbackRef = useRef(null);
    const transcriptAccRef = useRef('');
    const isClosingRef = useRef(false);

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

    const clearBridgeTimers = useCallback(() => {
        if (bridgeTimerRef.current) {
            clearTimeout(bridgeTimerRef.current);
            bridgeTimerRef.current = null;
        }
        if (bridgeFallbackTimerRef.current) {
            clearTimeout(bridgeFallbackTimerRef.current);
            bridgeFallbackTimerRef.current = null;
        }
    }, []);

    const teardownSession = useCallback(() => {
        isClosingRef.current = true;
        clearBridgeTimers();
        stopAudio();
        pendingQuestionQueueRef.current = [];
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
        setConnectionState('idle');
        setQaPhase('idle');
        setMessages([]);
        setLiveTranscript('');
        setActiveVisual(null);
        setErrorMsg(null);
        setHasAskedQuestion(false);
    }, [clearBridgeTimers, stopAudio]);

    const finalizeBridgeAndClose = useCallback(() => {
        const cb = resumeCallbackRef.current;
        resumeCallbackRef.current = null;
        teardownSession();
        if (typeof cb === 'function') cb();
    }, [teardownSession]);

    const openSession = useCallback(async ({ contextBefore = '' } = {}) => {
        isClosingRef.current = false;
        clearBridgeTimers();
        stopAudio();
        ensureAudioContext();

        initialContextRef.current = contextBefore;
        pendingQuestionQueueRef.current = [];
        transcriptAccRef.current = '';

        setIsOpen(true);
        setConnectionState('connecting');
        setQaPhase('idle');
        setMessages([]);
        setLiveTranscript('');
        setActiveVisual(null);
        setErrorMsg(null);
        setHasAskedQuestion(false);

        try {
            const { data: { session } } = await supabase.auth.getSession();
            if (!session?.access_token || !session?.user?.id) {
                setConnectionState('error');
                setErrorMsg('Please sign in to ask Miron live questions.');
                return;
            }

            const ws = new WebSocket(`${QA_WS_URL}?s=${Date.now()}`, ['access_token', session.access_token]);
            wsRef.current = ws;

            ws.onopen = () => {
                if (isClosingRef.current) return;
                while (pendingQuestionQueueRef.current.length > 0 && ws.readyState === WebSocket.OPEN) {
                    const nextPayload = pendingQuestionQueueRef.current.shift();
                    ws.send(JSON.stringify(nextPayload));
                }
            };

            ws.onmessage = (event) => {
                if (isClosingRef.current || typeof event.data !== 'string') return;
                let msg;
                try {
                    msg = JSON.parse(event.data);
                } catch (e) {
                    return;
                }

                if (msg.type === 'qa_ready') {
                    setConnectionState('ready');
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
                        setLiveTranscript('');
                        setQaPhase('bridging');
                    }
                    return;
                }

                if (msg.type === 'qa_visual') {
                    if (typeof msg.epoch === 'number' && msg.epoch < activeEpochRef.current) return;
                    if (msg.html) {
                        setActiveVisual({
                            title: msg.title || 'Visual Breakdown',
                            html: msg.html,
                            key: `${Date.now()}_${Math.random().toString(36).slice(2, 6)}`
                        });
                    }
                    return;
                }

                if (msg.type === 'qa_audio') {
                    if (typeof msg.epoch === 'number' && msg.epoch < activeEpochRef.current) return;
                    setQaPhase(prev => (prev === 'bridging' ? 'bridging' : 'speaking'));
                    playPcmChunk(msg.data);
                    return;
                }

                if (msg.type === 'qa_transcript') {
                    if (typeof msg.epoch === 'number' && msg.epoch < activeEpochRef.current) return;
                    const chunk = msg.text || '';
                    if (chunk) {
                        transcriptAccRef.current += chunk;
                        setLiveTranscript(transcriptAccRef.current.trim());
                    }
                    return;
                }

                if (msg.type === 'qa_turn_complete') {
                    if (typeof msg.epoch === 'number' && msg.epoch < activeEpochRef.current) return;
                    const finalSpoken = transcriptAccRef.current.trim();
                    if (msg.mode === 'bridge') {
                        if (finalSpoken) setLiveTranscript(finalSpoken);
                        const waitMs = getRemainingAudioMs() + 260;
                        clearBridgeTimers();
                        bridgeTimerRef.current = setTimeout(() => {
                            finalizeBridgeAndClose();
                        }, waitMs);
                        return;
                    }

                    if (finalSpoken) {
                        setMessages(prev => [...prev, { id: `m_${Date.now()}`, role: 'miron', text: finalSpoken }]);
                    }
                    const drainMs = getRemainingAudioMs();
                    setTimeout(() => {
                        if (!isClosingRef.current) {
                            setQaPhase(prev => (prev === 'bridging' ? 'bridging' : 'idle'));
                        }
                    }, Math.min(drainMs, 1500));
                    return;
                }

                if (msg.type === 'qa_error' || msg.error) {
                    setErrorMsg(msg.error || 'Miron voice link interrupted.');
                    setConnectionState('error');
                    setQaPhase('idle');
                    if (resumeCallbackRef.current) {
                        clearBridgeTimers();
                        finalizeBridgeAndClose();
                    }
                }
            };

            ws.onerror = () => {
                if (isClosingRef.current) return;
                setConnectionState('error');
                setErrorMsg('Connection interrupted. You can still skip back to the lesson.');
                if (resumeCallbackRef.current) {
                    finalizeBridgeAndClose();
                }
            };

            ws.onclose = () => {
                if (!isClosingRef.current && resumeCallbackRef.current) {
                    finalizeBridgeAndClose();
                }
            };
        } catch (err) {
            setConnectionState('error');
            setErrorMsg(err?.message || 'Unable to start live Q&A.');
        }
    }, [clearBridgeTimers, ensureAudioContext, finalizeBridgeAndClose, getRemainingAudioMs, playPcmChunk, stopAudio]);

    const askQuestion = useCallback((rawText) => {
        const clean = (rawText || '').trim();
        if (!clean || qaPhase === 'bridging') return;

        ensureAudioContext();
        stopAudio();
        transcriptAccRef.current = '';
        setLiveTranscript('');
        setErrorMsg(null);
        setHasAskedQuestion(true);
        setQaPhase('thinking');

        setMessages(prev => [...prev, { id: `u_${Date.now()}`, role: 'user', text: clean }]);

        const payload = {
            action: 'qa_ask',
            question: clean,
            contextBefore: initialContextRef.current || ''
        };

        if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
            wsRef.current.send(JSON.stringify(payload));
        } else {
            pendingQuestionQueueRef.current.push(payload);
        }
    }, [ensureAudioContext, qaPhase, stopAudio]);

    const finishAndResume = useCallback(({ upcomingContext = '', onResume } = {}) => {
        resumeCallbackRef.current = onResume || null;

        if (!hasAskedQuestion || !wsRef.current || wsRef.current.readyState !== WebSocket.OPEN) {
            finalizeBridgeAndClose();
            return;
        }

        ensureAudioContext();
        stopAudio();
        transcriptAccRef.current = '';
        setLiveTranscript('');
        setQaPhase('bridging');

        wsRef.current.send(JSON.stringify({
            action: 'qa_resume',
            upcomingContext: upcomingContext || ''
        }));

        clearBridgeTimers();
        bridgeFallbackTimerRef.current = setTimeout(() => {
            finalizeBridgeAndClose();
        }, 7000);
    }, [clearBridgeTimers, ensureAudioContext, finalizeBridgeAndClose, hasAskedQuestion, stopAudio]);

    const skipBridgeAndResume = useCallback(() => {
        finalizeBridgeAndClose();
    }, [finalizeBridgeAndClose]);

    useEffect(() => {
        return () => {
            isClosingRef.current = true;
            clearBridgeTimers();
            stopAudio();
            if (wsRef.current) {
                try { wsRef.current.close(1000, 'Unmount'); } catch (e) {}
            }
            if (audioCtxRef.current && audioCtxRef.current.state !== 'closed') {
                audioCtxRef.current.close().catch(() => {});
            }
        };
    }, [clearBridgeTimers, stopAudio]);

    return {
        isOpen,
        connectionState,
        qaPhase,
        messages,
        liveTranscript,
        activeVisual,
        errorMsg,
        hasAskedQuestion,
        openSession,
        askQuestion,
        finishAndResume,
        skipBridgeAndResume,
        closeImmediately: teardownSession
    };
};