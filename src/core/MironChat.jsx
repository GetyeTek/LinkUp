import React, { useState, useEffect, useRef } from 'react';
import { invokeMiron, invokeMironStream, invokeMironTTSStream } from '../config/api.js';
import { supabase, getComponent, usePlatform, telemetry, MironVoiceIcon } from '@linkup-platform/sdk-core';
import { renderMironMarkdown } from './components/miron/mironMarkdown.js';
import LinkupA2uiRenderer from './components/miron/LinkupA2uiRenderer.jsx';
import InteractiveBoard from './components/InteractiveBoard.jsx';
import InlineBoardTrigger from './components/InlineBoardTrigger.jsx';
import InlineChatQuiz from './components/InlineChatQuiz.jsx';
import InlineChatCard from './components/InlineChatCard.jsx';
import MironThreadSidebar from './components/MironThreadSidebar.jsx';
import './MironChat.css';
const MathVisualizer = React.lazy(() => import('../../packages/heaven-academy/components/MathVisualizer/MathVisualizer.jsx'));
const CheatSheetViewer = React.lazy(() => import('../../packages/heaven-academy/components/CheatSheetViewer.jsx'));
const FlashcardArena = React.lazy(() => import('../../packages/heaven-academy/components/FlashcardArena.jsx'));
const AM_NOTE_RPCS = {
    outline: 'get_amharic_note_chapter_outline',
    page: 'get_amharic_note_page'
};

const MironMessageNode = React.memo(({ m, copiedId, handleCopyMessage, handleInlineCardRate, sendMessage, setActiveBoardPayload, onOpenMathLesson, onA2uiAction, onOpenStudyItem, onOpenTelemetry, ttsActiveId, ttsStatus, onToggleTts, t }) => {
    const isTtsActive = ttsActiveId === m.id;
    const msgTtsStatus = isTtsActive ? ttsStatus : 'idle';
    let flashcardDeckRendered = false;
    const renderedSurfaceIds = new Set();
    const renderedQuizIds = new Set();
    const renderedSnapshotIds = new Set();
    const parts = (m.text || '').split(/(\[SNAPSHOT_\d+\]|\[QUIZ_\d+\]|\[BOARD_[a-zA-Z0-9_\-]+\]|\[FLASHCARD_\d+\]|\[A2UI_[a-zA-Z0-9_\-]+\])/g);

    const renderedElements = parts.map((part, idx) => {
        const a2uiMatch = part.match(/\[A2UI_([a-zA-Z0-9_\-]+)\]/);
        if (a2uiMatch) {
            const targetKey = a2uiMatch[1];
            const surfaceSpec = (m.a2ui_surfaces || []).find(s => String(s.id) === targetKey || String(s.tag) === part);
            if (!surfaceSpec || renderedSurfaceIds.has(String(surfaceSpec.id))) return null;
            renderedSurfaceIds.add(String(surfaceSpec.id));
            return (
                <LinkupA2uiRenderer
                    key={idx}
                    surfaceSpec={surfaceSpec}
                    onAction={onA2uiAction}
                    onOpenStudyItem={onOpenStudyItem}
                />
            );
        }
        const boardMatch = part.match(/\[BOARD_([a-zA-Z0-9_\-]+)\]/);
        if (boardMatch) {
            return <InlineBoardTrigger key={idx} boardId={boardMatch[1]} onOpen={setActiveBoardPayload} />;
        }

        const quizMatch = part.match(/\[QUIZ_(\d+)\]/);
        if (quizMatch) {
            const quizId = parseInt(quizMatch[1], 10);
            if (renderedQuizIds.has(quizId)) return null;
            const quiz = m.quizzes?.find(q => q.id === quizId);
            if (!quiz) return null;
            renderedQuizIds.add(quizId);
            return <InlineChatQuiz key={idx} quiz={quiz} onSubmit={sendMessage} />;
        }

        const cardMatch = part.match(/\[FLASHCARD_\d+\]/);
        if (cardMatch) {
            if (!flashcardDeckRendered && m.flashcards && m.flashcards.length > 0) {
                flashcardDeckRendered = true;
                return <InlineChatCard key={idx} cards={m.flashcards} onRate={handleInlineCardRate} />;
            }
            return null;
        }

        const snapMatch = part.match(/\[SNAPSHOT_(\d+)\]/);
        if (snapMatch) {
            const snapId = parseInt(snapMatch[1], 10);
            if (renderedSnapshotIds.has(snapId)) return null;
            const snap = m.snapshots?.find(s => s.id === snapId);
            if (!snap) return null;
            renderedSnapshotIds.add(snapId);
            
            return (
                <div key={idx} className="inline-chat-snapshot">
                    <div className="snapshot-topbar">
                        <span><i className="fas fa-file-pdf"></i> {snap.book_title || snap.course_code}</span>
                        <span>Page {snap.page_number}</span>
                    </div>
                    <div className="snapshot-content">
                        {snap.blocks.map((b, i) => {
                            const Renderer = getComponent('book-block-renderer');
                            if (Renderer) return Renderer(b, i, { bookTitle: snap.book_title || snap.course_code });
                            return <div key={i} style={{color: 'red'}}>[Rendering Engine Disconnected]</div>;
                        })}
                    </div>
                </div>
            );
        }

        if (!part.trim()) return null;
        return (
            <div 
                key={idx} 
                className="miron-markdown-chunk"
                dangerouslySetInnerHTML={{ __html: renderMironMarkdown(part) }} 
            />
        );
    });

    if (m.isBroke) {
        return (
            <div className={`chat-node ${m.side}`}>
                <div className="miron-credit-out-card">
                    <div className="mcoc-header">
                        <div className="mcoc-crown-badge">
                            <i className="fa-solid fa-crown"></i>
                        </div>
                        <span className="mcoc-title">{t('miron_credits_exhausted_title', 'LinkUp Credits Exhausted')}</span>
                    </div>
                    <p className="mcoc-text">{m.text}</p>
                    <button 
                        className="mcoc-upgrade-btn" 
                        onClick={() => window.dispatchEvent(new CustomEvent('open-premium-modal'))}
                    >
                        <i className="fa-solid fa-crown"></i>
                        <span>{t('miron_upgrade_gold', 'Upgrade to LinkUp Gold')}</span>
                        <i className="fa-solid fa-arrow-right"></i>
                    </button>
                </div>
            </div>
        );
    }

    if (m.isHighTraffic) {
        return (
            <div className={`chat-node ${m.side}`}>
                <div className="miron-high-traffic-card">
                    <div className="mhtc-header">
                        <div className="mhtc-icon-badge">
                            <i className="fa-solid fa-server"></i>
                        </div>
                        <span className="mhtc-title">{t('miron_high_traffic_title', 'High Traffic Alert (503)')}</span>
                    </div>
                    <p className="mhtc-text">{m.text}</p>
                    <button 
                        className="mhtc-retry-btn" 
                        onClick={() => {
                            if (m.retryText && sendMessage) {
                                sendMessage(m.retryText);
                            }
                        }}
                    >
                        <i className="fa-solid fa-rotate-right"></i>
                        <span>{t('miron_retry_req', 'Retry Request')}</span>
                    </button>
                </div>
            </div>
        );
    }

    return (
        <div className={`chat-node ${m.side}`}>
            <div className="athena-bubble">
                {m.status && (() => {
                    const isThinkingState = m.statusKind === 'thinking' || /thinking|reasoning|በጥልቀት|እያሰብ|እያሰበ/i.test(m.status);
                    return isThinkingState ? (
                        <div className="miron-thinking-pill">
                            <span className="miron-thinking-orb"></span>
                            <span key={m.status} className="miron-thinking-label miron-headline-roll">{m.status}</span>
                            <span className="miron-thinking-dots">
                                <span></span><span></span><span></span>
                            </span>
                        </div>
                    ) : (
                        <div className="miron-streaming-status">
                            <i className="fa-solid fa-gear fa-spin"></i>
                            <span>{m.status}</span>
                        </div>
                    );
                })()}
                {renderedElements}
                {m.isStreaming && (
                    <span className="streaming-cursor"></span>
                )}
                {!flashcardDeckRendered && m.flashcards && m.flashcards.length > 0 && (
                    <InlineChatCard cards={m.flashcards} onRate={handleInlineCardRate} />
                )}
                {Array.isArray(m.quizzes) && m.quizzes
                    .filter(q => q && !renderedQuizIds.has(q.id))
                    .map((q) => (
                        <InlineChatQuiz key={`trail-quiz-${q.id}`} quiz={q} onSubmit={sendMessage} />
                    ))
                }
                {Array.isArray(m.a2ui_surfaces) && m.a2ui_surfaces
                    .filter(s => s && s.kind !== 'media' && !renderedSurfaceIds.has(String(s.id)))
                    .map((s) => (
                        <LinkupA2uiRenderer
                            key={`trail-${s.id}`}
                            surfaceSpec={s}
                            onAction={onA2uiAction}
                            onOpenStudyItem={onOpenStudyItem}
                        />
                    ))
                }
                {!m.isStreaming && m.ui_command?.action === 'open_math_lesson' && m.ui_command?.lesson && (
                    <button
                        type="button"
                        className="miron-open-math-btn"
                        onClick={() => onOpenMathLesson?.(m.ui_command.lesson)}
                    >
                        <i className="fa-solid fa-square-root-variable"></i>
                        <span>{m.ui_command.lesson.title || t('miron_open_math_board', 'Open Step-by-Step Board')}</span>
                        <i className="fa-solid fa-arrow-up-right-from-square"></i>
                    </button>
                )}
            </div>
            {!m.isStreaming && m.text && (
                <div className="athena-bubble-actions">
                    {m.side === 'miron' && (
                        <button
                            type="button"
                            className={`athena-tts-btn ${msgTtsStatus === 'loading' ? 'is-loading' : ''} ${msgTtsStatus === 'playing' ? 'is-playing' : ''} ${m.audio_url ? 'is-cached' : ''}`}
                            onClick={() => onToggleTts?.(m)}
                            title={msgTtsStatus === 'playing' || msgTtsStatus === 'loading' ? t('common_stop', 'Stop') : t('miron_listen', 'Listen')}
                        >
                            {msgTtsStatus === 'loading' ? (
                                <>
                                    <i className="fa-solid fa-circle-notch fa-spin"></i>
                                    <span>{t('miron_tts_loading', 'Loading...')}</span>
                                </>
                            ) : msgTtsStatus === 'playing' ? (
                                <>
                                    <span className="tts-eq-bars" aria-hidden="true">
                                        <span></span><span></span><span></span>
                                    </span>
                                    <span>{t('common_stop', 'Stop')}</span>
                                </>
                            ) : (
                                <>
                                    <i className={`fa-solid ${m.audio_url ? 'fa-volume-high' : 'fa-headphones'}`}></i>
                                    <span>{m.audio_url ? t('miron_tts_play', 'Play') : t('miron_tts_listen', 'Listen')}</span>
                                </>
                            )}
                        </button>
                    )}
                    <button 
                        className={`athena-copy-btn ${copiedId === m.id ? 'copied' : ''}`}
                        onClick={() => handleCopyMessage(m.id, m.text)}
                        title={t('common_copy', 'Copy message')}
                    >
                        <i className={`fa-${copiedId === m.id ? 'solid fa-check' : 'regular fa-copy'}`}></i>
                        <span>{copiedId === m.id ? t('common_copied', 'Copied') : t('common_copy', 'Copy')}</span>
                    </button>
                    {m.telemetry && (
                        <button
                            className="athena-telemetry-btn"
                            onClick={() => onOpenTelemetry?.(m.telemetry)}
                            title="Show latency telemetry"
                        >
                            <i className="fa-solid fa-gauge-high"></i>
                            <span>
                                {m.telemetry.client?.first_chunk_ms != null
                                    ? `${(m.telemetry.client.first_chunk_ms / 1000).toFixed(2)}s TTFT`
                                    : (m.telemetry.client?.first_any_token_ms != null
                                        ? `${(m.telemetry.client.first_any_token_ms / 1000).toFixed(2)}s TTFT`
                                        : 'Telemetry')}
                            </span>
                        </button>
                    )}
                </div>
            )}
        </div>
    );
}, (prevProps, nextProps) => {
    const wasCopied = prevProps.copiedId === prevProps.m.id;
    const isCopied = nextProps.copiedId === nextProps.m.id;
    const prevTts = prevProps.ttsActiveId === prevProps.m.id ? prevProps.ttsStatus : 'idle';
    const nextTts = nextProps.ttsActiveId === nextProps.m.id ? nextProps.ttsStatus : 'idle';
    return (
        prevProps.m.id === nextProps.m.id &&
        prevProps.m.text === nextProps.m.text &&
        prevProps.m.audio_url === nextProps.m.audio_url &&
        prevProps.m.status === nextProps.m.status &&
        prevProps.m.statusKind === nextProps.m.statusKind &&
        prevProps.m.isStreaming === nextProps.m.isStreaming &&
        prevProps.m.isHighTraffic === nextProps.m.isHighTraffic &&
        prevProps.m.ui_command === nextProps.m.ui_command &&
        prevProps.m.quizzes === nextProps.m.quizzes &&
        prevProps.m.flashcards === nextProps.m.flashcards &&
        prevProps.m.a2ui_surfaces === nextProps.m.a2ui_surfaces &&
        prevProps.m.telemetry === nextProps.m.telemetry &&
        wasCopied === isCopied &&
        prevTts === nextTts
    );
});

const MironChat = ({ 
    isOpen = false, 
    onClose, 
    contextPayload = null, 
    onClearContext = null,
    initialContext = null, 
    autoSend = false, 
    preloadedHistory = null, 
    initialTitle = null, 
    initialCourseCode = null 
}) => {
    const { sessionUser, user: userProfile, t } = usePlatform();
    const [avatarError, setAvatarError] = useState(false);
    const mironAvatarUrl = "https://linkup-gateway.getyeteklu2.workers.dev/storage/v1/object/public/avatars/Miron/20260706_101739.png";

    // Desktop Environment Detection
    const [isDesktop, setIsDesktop] = useState(() => typeof window !== 'undefined' && window.innerWidth >= 900);

    useEffect(() => {
        const handleResize = () => {
            const desk = window.innerWidth >= 900;
            setIsDesktop(desk);
            if (desk) setIsSidebarOpen(true);
        };
        window.addEventListener('resize', handleResize);
        return () => window.removeEventListener('resize', handleResize);
    }, []);

    // Multi-Thread States
    const [threads, setThreads] = useState([]);
    const [activeThread, setActiveThread] = useState(null);
    const [isSidebarOpen, setIsSidebarOpen] = useState(() => typeof window !== 'undefined' && window.innerWidth >= 900);
    const [messages, setMessages] = useState([]);
    const [input, setInput] = useState('');
    const [isTyping, setIsTyping] = useState(false);
    const [isLoadingMessages, setIsLoadingMessages] = useState(true);
    const [activeBoardPayload, setActiveBoardPayload] = useState(null);
    const [activeMathLesson, setActiveMathLesson] = useState(null);
    const [activeInlineResource, setActiveInlineResource] = useState(null);
    const [lang, setLang] = useState('am');
    const flowRef = useRef(null);
    const scrollAnchorRef = useRef(null);
    const isAutoScrollEnabled = useRef(true);
    const touchStartY = useRef(0);
    const mironTextareaRef = useRef(null);
    const prevContextKeyRef = useRef(null);
    const hasActiveSessionRef = useRef(false);
    const streamAbortRef = useRef(null);
    const activeRunRef = useRef(0);
    const activeTempRef = useRef({ userTempId: null, mironTempId: null, userInsertPromise: null });

    const cancelActiveGeneration = ({ discardUi = true } = {}) => {
        const hasRunning = Boolean(streamAbortRef.current) || Boolean(activeTempRef.current.mironTempId);
        activeRunRef.current += 1;
        if (streamAbortRef.current) {
            try { streamAbortRef.current.abort(); } catch (_) {}
            streamAbortRef.current = null;
        }
        const { userTempId, mironTempId, userInsertPromise } = activeTempRef.current;
        activeTempRef.current = { userTempId: null, mironTempId: null, userInsertPromise: null };

        if (discardUi && (userTempId || mironTempId)) {
            setMessages(prev => prev.filter(m => m.id !== userTempId && m.id !== mironTempId));
            if (userInsertPromise && typeof userInsertPromise.then === 'function') {
                userInsertPromise
                    .then((savedId) => {
                        if (savedId && savedId !== userTempId && !String(savedId).startsWith('temp-')) {
                            supabase.from('miron_messages').delete().eq('id', savedId).then(() => {}, () => {});
                        }
                    })
                    .catch(() => {});
            }
        }
        if (hasRunning) setIsTyping(false);
    };

    useEffect(() => {
        return () => cancelActiveGeneration({ discardUi: false });
    }, []);</content>

    useEffect(() => {
        if (mironTextareaRef.current) {
            mironTextareaRef.current.style.height = 'auto';
            mironTextareaRef.current.style.height = `${Math.min(mironTextareaRef.current.scrollHeight, 220)}px`;
        }
    }, [input]);
    useEffect(() => {
        if (!isOpen) return;
        const focusComposer = () => {
            const el = mironTextareaRef.current;
            if (!el) return;
            const prevActive = document.activeElement;
            el.focus({ preventScroll: true });
            if (prevActive && prevActive !== el && prevActive !== document.body && typeof prevActive.blur === 'function') {
                prevActive.blur();
            }
        };
        const rafId = requestAnimationFrame(focusComposer);
        const timerId = setTimeout(focusComposer, 60);
        return () => {
            cancelAnimationFrame(rafId);
            clearTimeout(timerId);
        };
    }, [isOpen]);

    // Track Dwell Time in Telemetry
    useEffect(() => {
        telemetry.switchFeature('miron');
        return () => telemetry.restorePreviousFeature();
    }, []);

    const [copiedId, setCopiedId] = useState(null);
    const [isThreadCopied, setIsThreadCopied] = useState(false);
    const [activeTelemetry, setActiveTelemetry] = useState(null);
    const [telemetryCopied, setTelemetryCopied] = useState(false);
    const [ttsActiveId, setTtsActiveId] = useState(null);
    const [ttsStatus, setTtsStatus] = useState('idle');
    const ttsAbortRef = useRef(null);
    const ttsAudioElRef = useRef(null);
    const ttsCtxRef = useRef(null);
    const ttsNextTimeRef = useRef(0);
    const ttsSourcesRef = useRef(new Set());
    const ttsStreamDoneRef = useRef(false);

    const stopMironTts = () => {
        if (ttsAbortRef.current) {
            try { ttsAbortRef.current.abort(); } catch (_) {}
            ttsAbortRef.current = null;
        }
        if (ttsAudioElRef.current) {
            try {
                ttsAudioElRef.current.pause();
                ttsAudioElRef.current.src = '';
            } catch (_) {}
            ttsAudioElRef.current = null;
        }
        ttsSourcesRef.current.forEach((src) => {
            try {
                src.stop();
                src.disconnect();
            } catch (_) {}
        });
        ttsSourcesRef.current.clear();
        if (ttsCtxRef.current) {
            ttsNextTimeRef.current = ttsCtxRef.current.currentTime;
        } else {
            ttsNextTimeRef.current = 0;
        }
        ttsStreamDoneRef.current = false;
        setTtsActiveId(null);
        setTtsStatus('idle');
    };

    useEffect(() => {
        if (!isOpen) stopMironTts();
    }, [isOpen]);

    useEffect(() => {
        return () => stopMironTts();
    }, []);

    const scheduleTtsPcmChunk = (base64Data, sampleRate = 24000, msgId) => {
        if (!base64Data) return;
        if (!ttsCtxRef.current) {
            ttsCtxRef.current = new (window.AudioContext || window.webkitAudioContext)({ sampleRate });
        }
        const ctx = ttsCtxRef.current;
        if (ctx.state === 'suspended') ctx.resume();

        const raw = atob(base64Data);
        const bytes = new Uint8Array(raw.length);
        for (let i = 0; i < raw.length; i++) bytes[i] = raw.charCodeAt(i);
        const pcm16 = new Int16Array(bytes.buffer);
        const sampleCount = pcm16.length;
        if (sampleCount === 0) return;

        const float32 = new Float32Array(sampleCount);
        for (let i = 0; i < sampleCount; i++) float32[i] = pcm16[i] / 32768.0;

        const fadeSamples = Math.min(36, Math.floor(sampleCount / 4));
        for (let i = 0; i < fadeSamples; i++) {
            const f = i / fadeSamples;
            float32[i] *= f;
            float32[sampleCount - 1 - i] *= f;
        }

        const buffer = ctx.createBuffer(1, sampleCount, sampleRate);
        buffer.getChannelData(0).set(float32);

        const source = ctx.createBufferSource();
        source.buffer = buffer;
        source.connect(ctx.destination);
        ttsSourcesRef.current.add(source);

        source.onended = () => {
            ttsSourcesRef.current.delete(source);
            if (ttsStreamDoneRef.current && ttsSourcesRef.current.size === 0) {
                setTtsActiveId(prev => (prev === msgId ? null : prev));
                setTtsStatus(prev => (ttsSourcesRef.current.size === 0 ? 'idle' : prev));
            }
        };

        const now = ctx.currentTime;
        if (ttsNextTimeRef.current < now) {
            ttsNextTimeRef.current = now + 0.12;
        }
        source.start(ttsNextTimeRef.current);
        ttsNextTimeRef.current += buffer.duration;
    };

    const playSavedAudioUrl = (url, msgId) => {
        if (!url) return;
        const audio = new Audio(url);
        ttsAudioElRef.current = audio;
        setTtsActiveId(msgId);
        setTtsStatus('playing');
        audio.onended = () => {
            if (ttsAudioElRef.current === audio) {
                ttsAudioElRef.current = null;
                setTtsActiveId(null);
                setTtsStatus('idle');
            }
        };
        audio.onerror = () => {
            if (ttsAudioElRef.current === audio) {
                ttsAudioElRef.current = null;
                setTtsActiveId(null);
                setTtsStatus('idle');
            }
        };
        audio.play().catch(() => {
            setTtsActiveId(null);
            setTtsStatus('idle');
        });
    };

    const handleToggleTts = async (msg) => {
        if (!msg?.id) return;
        if (ttsActiveId === msg.id && (ttsStatus === 'loading' || ttsStatus === 'playing')) {
            stopMironTts();
            return;
        }

        stopMironTts();

        if (msg.audio_url) {
            playSavedAudioUrl(msg.audio_url, msg.id);
            return;
        }

        if (!ttsCtxRef.current) {
            ttsCtxRef.current = new (window.AudioContext || window.webkitAudioContext)({ sampleRate: 24000 });
        }
        if (ttsCtxRef.current.state === 'suspended') {
            ttsCtxRef.current.resume().catch(() => {});
        }

        const ctrl = new AbortController();
        ttsAbortRef.current = ctrl;
        ttsStreamDoneRef.current = false;
        setTtsActiveId(msg.id);
        setTtsStatus('loading');

        let receivedChunk = false;

        try {
            await invokeMironTTSStream(
                {
                    message_id: msg.id,
                    text: msg.text,
                    lang
                },
                {
                    signal: ctrl.signal,
                    onAudioReady: (audioUrl) => {
                        if (ctrl.signal.aborted) return;
                        setMessages(prev => prev.map(item => item.id === msg.id ? { ...item, audio_url: audioUrl } : item));
                        playSavedAudioUrl(audioUrl, msg.id);
                    },
                    onAudioChunk: (b64, sampleRate) => {
                        if (ctrl.signal.aborted) return;
                        if (!receivedChunk) {
                            receivedChunk = true;
                            setTtsStatus('playing');
                        }
                        scheduleTtsPcmChunk(b64, sampleRate, msg.id);
                    },
                    onDone: (ev) => {
                        if (ctrl.signal.aborted) return;
                        ttsStreamDoneRef.current = true;
                        if (ev?.audio_url) {
                            setMessages(prev => prev.map(item => item.id === msg.id ? { ...item, audio_url: ev.audio_url } : item));
                        }
                        if (receivedChunk && ttsSourcesRef.current.size === 0) {
                            setTtsActiveId(null);
                            setTtsStatus('idle');
                        }
                    }
                }
            );
        } catch (err) {
            if (!ctrl.signal.aborted) {
                console.warn('[Miron TTS] Playback failed:', err?.message || err);
                stopMironTts();
            }
        }
    };

    // 1. Fetch Threads on Mount & Handle Conversation Handoffs
    useEffect(() => {
        if (!sessionUser?.id) return;

        const initThreads = async () => {
            try {
                const { data, error } = await supabase
                    .from('miron_threads')
                    .select('*')
                    .eq('user_id', sessionUser.id)
                    .order('is_pinned', { ascending: false })
                    .order('last_message_at', { ascending: false });

                if (error) throw error;
                if (data) {
                    const sortedData = data.sort((a, b) => {
                        if (a.is_pinned !== b.is_pinned) return a.is_pinned ? -1 : 1;
                        const timeA = new Date(a.last_message_at || a.created_at).getTime();
                        const timeB = new Date(b.last_message_at || b.created_at).getTime();
                        return timeB - timeA;
                    });
                    setThreads(sortedData);
                }

                if (preloadedHistory && preloadedHistory.length > 0) {
                    // Handoff from Mini Miron: Persist the pre-existing history instantly
                    const threadTitle = initialTitle || "Passage Study";
                    const { data: newThread, error: tErr } = await supabase
                        .from('miron_threads')
                        .insert({
                            user_id: sessionUser.id,
                            title: threadTitle,
                            course_code: initialCourseCode || null
                        })
                        .select()
                        .single();

                    if (!tErr && newThread) {
                        setActiveThread(newThread);
                        setThreads(prev => [newThread, ...prev]);

                        const dbMessages = preloadedHistory.map(m => ({
                            thread_id: newThread.id,
                            user_id: sessionUser.id,
                            role: m.side === 'miron' ? 'miron' : 'user',
                            text: m.text
                        }));
                        
                        await supabase.from('miron_messages').insert(dbMessages);
                        
                        setMessages(preloadedHistory.map((m, i) => ({
                            id: m.id || (Date.now() + i),
                            side: m.side === 'miron' ? 'miron' : 'user',
                            text: m.text
                        })));
                        setIsLoadingMessages(false);
                    }
                } else if (initialContext) {
                    // Kills the Twin Thread Race Condition:
                    // If autoSend is true, do NOT create a thread here. Let sendMessage lazily create exactly one.
                    if (autoSend) {
                        setActiveThread(null);
                        setMessages([]);
                        setIsLoadingMessages(false);
                    } else {
                        const titleMatch = initialContext.match(/\[Textbook Inquiry:\s*([^\|\]]+)/i);
                        const threadTitle = titleMatch ? titleMatch[1].trim() : "Textbook Study";
                        await createNewThread(threadTitle, null, initialContext);
                    }
                } else if (!hasActiveSessionRef.current) {
                    // Mount directly onto the fresh greeting canvas
                    setActiveThread(null);
                    setMessages([]);
                    setIsLoadingMessages(false);
                } else {
                    setIsLoadingMessages(false);
                }
            } catch (err) {
                console.error("[MironChat] Thread init error:", err);
                setIsLoadingMessages(false);
            }
        };

        initThreads();
    }, [sessionUser?.id]);

    // Ingest Dynamic Context Payload (Passage Study, Book Quotes, or Home Dock Inquiries) without unmounting
    useEffect(() => {
        if (!contextPayload || contextPayload.key === prevContextKeyRef.current || !sessionUser?.id) return;
        prevContextKeyRef.current = contextPayload.key;
        hasActiveSessionRef.current = true;

        const { text, autoSend: shouldAutoSend, preloadedHistory: history, title, courseCode } = contextPayload;

        if (history && history.length > 0) {
            const threadTitle = title || "Passage Study";
            supabase
                .from('miron_threads')
                .insert({
                    user_id: sessionUser.id,
                    title: threadTitle,
                    course_code: courseCode || null
                })
                .select()
                .single()
                .then(async ({ data: newThread, error: tErr }) => {
                    if (!tErr && newThread) {
                        setActiveThread(newThread);
                        setThreads(prev => [newThread, ...prev]);

                        const dbMessages = history.map(m => ({
                            thread_id: newThread.id,
                            user_id: sessionUser.id,
                            role: m.side === 'miron' ? 'miron' : 'user',
                            text: m.text
                        }));
                        await supabase.from('miron_messages').insert(dbMessages);

                        setMessages(history.map((m, i) => ({
                            id: m.id || (Date.now() + i),
                            side: m.side === 'miron' ? 'miron' : 'user',
                            text: m.text
                        })));
                        setIsLoadingMessages(false);
                    }
                });
        } else if (text) {
            if (shouldAutoSend) {
                sendMessage(text);
            } else {
                setInput(text);
            }
        }

        onClearContext?.();
    }, [contextPayload, sessionUser?.id]);

    const handleCopyMessage = (msgId, rawText) => {
        if (!rawText) return;
        const cleanText = rawText
            .replace(/\[SNAPSHOT_\d+\]/gi, '')
            .replace(/\[QUIZ_\d+\]/gi, '')
            .replace(/\[BOARD_[a-zA-Z0-9_\-]+\]/gi, '')
            .replace(/\[A2UI_[a-zA-Z0-9_\-]+\]/gi, '')
            .trim();

        navigator.clipboard.writeText(cleanText);
        setCopiedId(msgId);
        if (navigator.vibrate) navigator.vibrate(20);
        setTimeout(() => setCopiedId(null), 2000);
    };

    const handleCopyFullThread = () => {
        if (!messages || messages.length === 0) return;
        const title = activeThread?.title || "Miron Study Session";
        const transcript = messages
            .map((m, idx) => {
                const sender = m.side === 'user' ? '👤 User' : '✨ Miron';
                const blocks = [`[${idx + 1}] ${sender} (id=${m.id}):\n${m.text || '(empty text)'}`];

                if (Array.isArray(m.a2ui_surfaces) && m.a2ui_surfaces.length > 0) {
                    blocks.push(`A2UI_SURFACES (${m.a2ui_surfaces.length}):\n${JSON.stringify(m.a2ui_surfaces, null, 2)}`);
                }
                if (Array.isArray(m.quizzes) && m.quizzes.length > 0) {
                    blocks.push(`QUIZZES (${m.quizzes.length}):\n${JSON.stringify(m.quizzes, null, 2)}`);
                }
                if (Array.isArray(m.flashcards) && m.flashcards.length > 0) {
                    blocks.push(`FLASHCARDS (${m.flashcards.length}):\n${JSON.stringify(m.flashcards, null, 2)}`);
                }
                if (Array.isArray(m.snapshots) && m.snapshots.length > 0) {
                    blocks.push(`SNAPSHOTS (${m.snapshots.length}):\n${JSON.stringify(m.snapshots.map(s => ({ id: s.id, course_code: s.course_code, book_title: s.book_title, page_number: s.page_number, block_count: s.blocks?.length || 0 })), null, 2)}`);
                }
                if (m.ui_command) {
                    blocks.push(`UI_COMMAND:\n${JSON.stringify(m.ui_command, null, 2)}`);
                }
                if (m.telemetry) {
                    blocks.push(`TELEMETRY:\n${JSON.stringify(m.telemetry, null, 2)}`);
                }
                return blocks.join('\n\n');
            })
            .join('\n\n====================\n\n');

        const fullExport = `=== Thread: ${title} (id=${activeThread?.id || 'unsaved'}, lang=${lang}) ===\n\n${transcript}\n\n=== End of Thread ===`;
        if (navigator.clipboard?.writeText) {
            navigator.clipboard.writeText(fullExport).catch(() => {});
        } else {
            const ta = document.createElement('textarea');
            ta.value = fullExport;
            document.body.appendChild(ta);
            ta.select();
            try { document.execCommand('copy'); } catch (_) {}
            document.body.removeChild(ta);
        }
        setIsThreadCopied(true);
        if (navigator.vibrate) navigator.vibrate(25);
        setTimeout(() => setIsThreadCopied(false), 2000);
    };

    const handleInlineCardRate = async (difficulty, card) => {
        if (!card?.id) return;
        try {
            await supabase.rpc('record_flashcard_reviews_batch', {
                p_reviews: [{
                    card_id: card.id,
                    card_type: 'custom',
                    difficulty,
                    reviewed_at: new Date().toISOString()
                }]
            });
        } catch (e) {
            console.warn('[MironChat] Inline flashcard review error:', e);
        }
    };
    const handleOpenStudyItem = (item) => {
        if (!item) return;
        const dl = item.deep_link || {};
        const action = dl.action || '';

        if (item.source_table && item.source_id) {
            supabase.rpc('record_content_activity', {
                p_event: 'open',
                p_source_table: item.source_table,
                p_source_id: String(item.source_id),
                p_sub_key: String(item.sub_key || ''),
                p_progress_seconds: 0,
                p_duration_seconds: Number(item.duration_seconds || 0)
            }).then(() => {}, () => {});
        }

        if (action === 'play_micro' || action === 'play_book_audio') {
            window.dispatchEvent(new CustomEvent('miron:open-live-session', {
                detail: { item }
            }));
            return;
        }

        if (action === 'open_amharic_note' || action === 'open_cheat_sheet') {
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
            setActiveInlineResource({
                type: 'flashcards',
                courseCode: dl.course_code || item.course_code,
                title: dl.chapter_title || item.chapter_title || String(dl.course_code || item.course_code || '').replace(/_/g, ' ')
            });
        }
    };

    const handleA2uiAction = (action) => {
        if (!action) return;
        const evName = action.name || action.event?.name || '';
        const ctx = action.context || action.event?.context || {};

        if (evName === 'prompt_followup' && ctx.prompt) {
            sendMessage(String(ctx.prompt));
        } else if (evName === 'open_study_item' && ctx.item) {
            handleOpenStudyItem(ctx.item);
        } else if (ctx.prompt) {
            sendMessage(String(ctx.prompt));
        }
    };

    // 2. Load Messages for Active Thread
    const selectThread = async (thread) => {
        cancelActiveGeneration({ discardUi: false });
        setActiveThread(thread);
        setIsLoadingMessages(true);
        try {
            const { data, error } = await supabase
                .from('miron_messages')
                .select('*')
                .eq('thread_id', thread.id)
                .order('created_at', { ascending: false })
                .limit(60);

            if (error) throw error;
            setMessages([...(data || [])].reverse().map(m => ({
                id: m.id,
                side: m.role,
                text: m.text,
                thought: m.thought_process,
                snapshots: m.snapshots,
                quizzes: m.quizzes,
                flashcards: m.flashcards,
                a2ui_surfaces: m.a2ui_surfaces || null,
                ui_command: m.ui_command,
                audio_url: m.audio_url || null
            })));
        } catch (err) {
            console.error("[MironChat] Messages fetch error:", err);
        } finally {
            setIsLoadingMessages(false);
        }
    };

    // 3. Create New Thread Action
    const createNewThread = async (title = "New Conversation", courseCode = null, passage = null) => {
        if (!sessionUser?.id) return;
        setIsLoadingMessages(true);
        try {
            const { data, error } = await supabase
                .from('miron_threads')
                .insert({
                    user_id: sessionUser.id,
                    title,
                    course_code: courseCode,
                    context_passage: passage
                })
                .select()
                .single();

            if (error) throw error;

            setThreads(prev => [data, ...prev]);
            setActiveThread(data);
            
            const initialMessages = [];
            if (passage) {
                const userInitialText = `Regarding this passage: "${passage}"`;
                const { data: initialMsg } = await supabase
                    .from('miron_messages')
                    .insert({
                        thread_id: data.id,
                        user_id: sessionUser.id,
                        role: 'user',
                        text: userInitialText
                    })
                    .select()
                    .single();

                if (initialMsg) {
                    initialMessages.push({
                        id: initialMsg.id,
                        side: 'user',
                        text: userInitialText
                    });
                }
            }
            setMessages(initialMessages);
        } catch (err) {
            console.error("[MironChat] Create thread error:", err);
        } finally {
            setIsLoadingMessages(false);
        }
    };

    // 4. Delete Thread Action
    const deleteThread = async (threadId) => {
        try {
            if (activeThread?.id === threadId) {
                cancelActiveGeneration({ discardUi: false });
            }
            await supabase.from('miron_threads').delete().eq('id', threadId);
            setThreads(prev => {
                const filtered = prev.filter(t => t.id !== threadId);
                if (activeThread?.id === threadId) {
                    if (filtered.length > 0) {
                        selectThread(filtered[0]);
                    } else {
                        setActiveThread(null);
                        setMessages([]);
                        setIsLoadingMessages(false);
                    }
                }
                return filtered;
            });
        } catch (err) {
            console.error("[MironChat] Delete thread error:", err);
        }
    };</content>

    const handleWheel = (e) => {
        if (e.deltaY < 0) {
            // User explicitly wheeled up: pause auto-scroll
            isAutoScrollEnabled.current = false;
        } else if (e.deltaY > 0 && flowRef.current) {
            const { scrollHeight, scrollTop, clientHeight } = flowRef.current;
            if (scrollHeight - scrollTop - clientHeight < 280) {
                isAutoScrollEnabled.current = true;
            }
        }
    };

    const handleTouchStart = (e) => {
        touchStartY.current = e.touches[0].clientY;
    };

    const handleTouchMove = (e) => {
        const diff = e.touches[0].clientY - touchStartY.current;
        if (diff > 12) {
            // User pulled downward to read history: pause auto-scroll
            isAutoScrollEnabled.current = false;
        } else if (diff < -12 && flowRef.current) {
            const { scrollHeight, scrollTop, clientHeight } = flowRef.current;
            if (scrollHeight - scrollTop - clientHeight < 280) {
                isAutoScrollEnabled.current = true;
            }
        }
    };

    const handleScroll = (e) => {
        const { scrollHeight, scrollTop, clientHeight } = e.currentTarget;
        if (scrollHeight - scrollTop - clientHeight < 280) {
            isAutoScrollEnabled.current = true;
        }
    };

    // Auto-Scroll to Bottom: Instant zero-lag lock during stream, smooth on idle
    useEffect(() => {
        if (!flowRef.current) return;
        if (isTyping) {
            if (isAutoScrollEnabled.current) {
                flowRef.current.scrollTop = flowRef.current.scrollHeight;
            }
        } else if (scrollAnchorRef.current && isAutoScrollEnabled.current) {
            scrollAnchorRef.current.scrollIntoView({ behavior: 'smooth', block: 'end' });
        }
    }, [messages, isTyping]);

    const sendMessage = async (textToSend) => {
        if (!textToSend.trim() || isTyping) return;
        const tSendStart = performance.now();
        let tInvokeStart = null;
        let tFirstStatus = null;
        let tFirstThinking = null;
        let tFirstChunk = null;
        const runId = ++activeRunRef.current;
        const ctrl = new AbortController();
        streamAbortRef.current = ctrl;
        hasActiveSessionRef.current = true;
        isAutoScrollEnabled.current = true;
        setIsTyping(true);

        let currentThread = activeThread;
        const tempId = `temp-${Date.now()}`;
        const userMsg = { id: tempId, side: 'user', text: textToSend };
        
        // Optimistic UI Append with streaming placeholder and instant 0ms status
        const mironTempId = `miron-stream-${Date.now()}`;
        const initialStatus = lang === 'am' 
            ? 'ጥያቄህን እያየሁ ነው...' 
            : 'Miron is thinking...';
        const placeholderMironMsg = {
            id: mironTempId,
            side: 'miron',
            text: '',
            status: initialStatus,
            statusKind: 'thinking',
            isStreaming: true
        };

        activeTempRef.current = { userTempId: tempId, mironTempId, userInsertPromise: null };
        setMessages(prev => [...prev, userMsg, placeholderMironMsg]);

        // Lazy Thread Creation on first message send
        if (!currentThread) {
            const cleanBase = textToSend
                .replace(/^\[(?:Textbook Inquiry|Book Quote|Quiz Submission):?\s*([^\|\]]+).*?\]/is, '$1')
                .replace(/^\[[^\]]+\]\s*/g, '')
                .trim();
            const dynamicTitle = cleanBase.length > 38 ? cleanBase.slice(0, 38).trim() + '...' : (cleanBase || "Study Session");
            try {
                const { data: newThread, error: threadErr } = await supabase
                    .from('miron_threads')
                    .insert({
                        user_id: sessionUser.id,
                        title: dynamicTitle,
                        context_passage: initialContext || null
                    })
                    .select()
                    .single();

                if (threadErr) throw threadErr;
                if (runId !== activeRunRef.current || ctrl.signal.aborted) return;
                currentThread = newThread;
                setActiveThread(newThread);
                setThreads(prev => [newThread, ...prev]);
            } catch (e) {
                console.error("[MironChat] Failed to lazily create thread:", e);
            }
        } else {
            const nowIso = new Date().toISOString();
            
            supabase.from('miron_threads')
                .update({ last_message_at: nowIso })
                .eq('id', currentThread.id)
                .then(({ error }) => {
                    if (error) console.error("Thread update failed:", error);
                });
            
            setThreads(prev => {
                const updated = prev.map(t => t.id === currentThread.id ? { ...t, last_message_at: nowIso } : t);
                return updated.sort((a, b) => {
                    if (a.is_pinned !== b.is_pinned) return a.is_pinned ? -1 : 1;
                    const timeA = new Date(a.last_message_at || a.created_at).getTime();
                    const timeB = new Date(b.last_message_at || b.created_at).getTime();
                    return timeB - timeA;
                });
            });
        }

        const currentThreadId = currentThread?.id;

        // 1. Insert User Message to Database in parallel with Miron request
        let dbUserMsgId = tempId;
        const userMsgInsertPromise = currentThreadId
            ? supabase
                .from('miron_messages')
                .insert({
                    thread_id: currentThreadId,
                    user_id: sessionUser.id,
                    role: 'user',
                    text: textToSend
                })
                .select()
                .single()
                .then(({ data: savedUserMsg }) => {
                    if (savedUserMsg?.id) dbUserMsgId = savedUserMsg.id;
                    return dbUserMsgId;
                })
                .catch((e) => {
                    console.error("Failed to persist user message:", e);
                    return tempId;
                })
            : Promise.resolve(tempId);

        if (runId === activeRunRef.current) {
            activeTempRef.current.userInsertPromise = userMsgInsertPromise;
        }

        // 2. Stream Miron Edge Function Response directly at native wire speed
        let accumulatedText = '';

        const finalizeTurn = async (data, rawCompleteText) => {
            await userMsgInsertPromise;
            if (runId !== activeRunRef.current || ctrl.signal.aborted) return;
            let completeText = rawCompleteText || '';
            if (!data?.flashcards?.length) {
                completeText = completeText.replace(/\[FLASHCARD_\d+\]/g, '');
            }
            if (!data?.quizzes?.length) {
                completeText = completeText.replace(/\[QUIZ_\d+\]/g, '');
            }
            if (!data?.snapshots?.length) {
                completeText = completeText.replace(/\[SNAPSHOT_\d+\]/g, '');
            }
            completeText = completeText.replace(/\n{3,}/g, '\n\n').trim();
            let persistedCards = data?.flashcards || null;
            if (data?.flashcards && Array.isArray(data.flashcards) && data.flashcards.length > 0) {
                try {
                    const { data: savedCards } = await supabase.rpc('save_miron_flashcards', {
                        p_cards: data.flashcards
                    });
                    if (savedCards && savedCards.length > 0) {
                        persistedCards = savedCards;
                    }
                } catch (saveErr) {
                    console.warn('[MironChat] Failed to auto-persist custom cards:', saveErr);
                }
            }

            let savedAiMsg = null;
            if (currentThreadId) {
                const mironMsgPayload = {
                    thread_id: currentThreadId,
                    user_id: sessionUser.id,
                    role: 'miron',
                    text: completeText,
                    thought_process: null,
                    snapshots: data?.snapshots || null,
                    quizzes: data?.quizzes || null,
                    flashcards: persistedCards,
                    a2ui_surfaces: data?.a2ui_surfaces?.length ? data.a2ui_surfaces : null,
                    ui_command: data?.ui_command || null
                };

                const { data: aiMsgData, error: insertErr } = await supabase
                    .from('miron_messages')
                    .insert(mironMsgPayload)
                    .select()
                    .single();

                if (insertErr && (insertErr.code === 'PGRST204' || insertErr.message?.includes('flashcards') || insertErr.message?.includes('a2ui_surfaces'))) {
                    if (insertErr.message?.includes('a2ui_surfaces')) delete mironMsgPayload.a2ui_surfaces;
                    if (insertErr.message?.includes('flashcards')) delete mironMsgPayload.flashcards;
                    const { data: retryData } = await supabase
                        .from('miron_messages')
                        .insert(mironMsgPayload)
                        .select()
                        .single();
                    savedAiMsg = retryData;
                } else {
                    savedAiMsg = aiMsgData;
                }
            }

            setMessages(prev => prev.map(m => {
                if (m.id === tempId) return { ...m, id: dbUserMsgId };
                if (m.id === mironTempId) {
                    const tDone = performance.now();
                    const firstAny = (tFirstThinking != null && tFirstChunk != null)
                        ? Math.min(tFirstThinking, tFirstChunk)
                        : (tFirstThinking != null ? tFirstThinking : tFirstChunk);
                    const mergedTelemetry = {
                        provider_used: data?.telemetry?.provider_used || 'unknown',
                        fallback_reason: data?.telemetry?.fallback_reason || null,
                        client: {
                            pre_invoke_ms: tInvokeStart != null ? Math.round(tInvokeStart - tSendStart) : null,
                            first_status_ms: tFirstStatus != null ? Math.round(tFirstStatus - tSendStart) : null,
                            first_thinking_ms: tFirstThinking != null ? Math.round(tFirstThinking - tSendStart) : null,
                            first_chunk_ms: tFirstChunk != null ? Math.round(tFirstChunk - tSendStart) : null,
                            first_any_token_ms: firstAny != null ? Math.round(firstAny - tSendStart) : null,
                            total_ms: Math.round(tDone - tSendStart)
                        },
                        edge: data?.telemetry?.edge_ms || null,
                        phone: data?.telemetry?.phone || null
                    };
                    return {
                        id: savedAiMsg?.id || Date.now() + 1,
                        side: 'miron',
                        text: completeText,
                        snapshots: data?.snapshots,
                        quizzes: data?.quizzes,
                        flashcards: persistedCards,
                        a2ui_surfaces: data?.a2ui_surfaces || [],
                        ui_command: data?.ui_command,
                        telemetry: mergedTelemetry,
                        isStreaming: false,
                        status: null,
                        statusKind: null
                    };
                }
                return m;
            }));

            if (runId !== activeRunRef.current || ctrl.signal.aborted) return;
            if (data?.ui_command && (data.ui_command.action === 'draw_flow' || data.ui_command.action === 'draw')) {
                setActiveBoardPayload(data.ui_command);
            } else if (data?.ui_command?.action === 'open_math_lesson' && data.ui_command.lesson) {
                setActiveMathLesson(data.ui_command.lesson);
            }
            if (streamAbortRef.current === ctrl) streamAbortRef.current = null;
            activeTempRef.current = { userTempId: null, mironTempId: null, userInsertPromise: null };
            setIsTyping(false);
        };

        try {
            tInvokeStart = performance.now();
            await invokeMironStream({
                prompt: textToSend,
                history: messages.slice(-10),
                context: currentThread?.context_passage || initialContext,
                lang,
                sex: userProfile?.sex || null,
                name: userProfile?.full_name || null,
                thread_id: currentThreadId || null
            }, {
                signal: ctrl.signal,
                onStatus: (statusMessage, event) => {
                    if (runId !== activeRunRef.current || ctrl.signal.aborted) return;
                    if (tFirstStatus === null) tFirstStatus = performance.now();
                    const isRealThinking = event?.stage === 'thinking' || (!event?.stage && /thinking|reasoning|በጥልቀት|እያሰብ|እያሰበ/i.test(statusMessage || ''));
                    if (tFirstThinking === null && isRealThinking) {
                        tFirstThinking = performance.now();
                    }
                    const isThinkingUi = event?.kind === 'thinking' || isRealThinking;
                    setMessages(prev => prev.map(m => m.id === mironTempId ? {
                        ...m,
                        status: statusMessage,
                        statusKind: isThinkingUi ? 'thinking' : 'status'
                    } : m));
                },
                onChunk: (delta) => {
                    if (runId !== activeRunRef.current || ctrl.signal.aborted) return;
                    if (tFirstChunk === null) tFirstChunk = performance.now();
                    accumulatedText += delta;
                    setMessages(prev => prev.map(m => m.id === mironTempId ? { 
                        ...m, 
                        text: accumulatedText,
                        status: null,
                        statusKind: null,
                        isStreaming: true 
                    } : m));
                },
                onDone: async (data) => {
                    if (runId !== activeRunRef.current || ctrl.signal.aborted) return;
                    await finalizeTurn(data, accumulatedText);
                },
                onError: (err) => {
                    if (runId !== activeRunRef.current || ctrl.signal.aborted) return;
                    throw new Error(err);
                }
            });
        } catch (error) {
            if (runId !== activeRunRef.current || ctrl.signal.aborted || error?.name === 'AbortError') {
                return;
            }
            await userMsgInsertPromise;
            if (runId !== activeRunRef.current || ctrl.signal.aborted) return;
            console.error("Miron Communication Error:", error);
            const errMsg = String(error?.message || '').toLowerCase();
            const isBroke = errMsg.includes('402') || errMsg.includes('insufficient_credits') || errMsg.includes('insufficient linkup credits') || errMsg.includes('out of linkup credits');
            const is503 = errMsg.includes('503') || errMsg.includes('model_unavailable') || errMsg.includes('unavailable') || errMsg.includes('high traffic') || errMsg.includes('overloaded') || errMsg.includes('capacity');

            setMessages(prev => prev.map(m => {
                if (m.id === tempId) return { ...m, id: dbUserMsgId };
                if (m.id === mironTempId) {
                    if (isBroke) {
                        return { 
                            id: `broke-${Date.now()}`, 
                            side: 'miron', 
                            text: t('miron_credits_exhausted_desc', "You've used all your LinkUp Credits for this study session. Upgrade to LinkUp Gold for unlimited 24/7 Miron AI, complete exam archives, and live audio co-hosting."), 
                            isStreaming: false,
                            status: null,
                            isBroke: true 
                        };
                    }
                    if (is503) {
                        return {
                            id: `traffic-${Date.now()}`,
                            side: 'miron',
                            text: t('miron_high_traffic_desc', "Miron is currently experiencing high traffic across campus networks and the model is momentarily unavailable."),
                            isStreaming: false,
                            status: null,
                            isHighTraffic: true,
                            retryText: textToSend
                        };
                    }
                    return {
                        id: Date.now() + 1,
                        side: 'miron',
                        text: t('miron_error_fallback', "I apologize, but I am currently having trouble processing your request. Please try asking again in a moment."),
                        isStreaming: false,
                        status: null
                    };
                }
                return m;
            }));
            
            setIsTyping(false);
        }
    };

    const handleSend = () => {
        sendMessage(input);
        setInput('');
    };

    return (
        <div className={`miron-chat-overlay ${isOpen ? 'is-open' : 'is-hidden'}`}>
            <div className="athena-bg"></div>

            <MironThreadSidebar 
                isOpen={isDesktop ? true : isSidebarOpen}
                onClose={() => setIsSidebarOpen(false)}
                threads={threads}
                activeThreadId={activeThread?.id}
                onSelectThread={selectThread}
                onNewThread={() => {
                    cancelActiveGeneration({ discardUi: false });
                    setActiveThread(null);
                    setMessages([]);
                    setInput('');
                    setIsLoadingMessages(false);
                }}
                onDeleteThread={deleteThread}
            />

            <div className="athena-chat-stage">
                <header className="athena-header" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
                    <button 
                        className="athena-close" 
                        onClick={onClose} 
                        style={{ background: 'transparent' }} 
                        title={isDesktop ? t('miron_close_chat', 'Close Chat') : t('common_back', 'Back')}
                    >
                        <i className="fas fa-chevron-left"></i>
                    </button>
                    <button className="athena-sidebar-toggle" onClick={() => setIsSidebarOpen(true)} title={t('miron_history', 'Chat History')}>
                        <i className="fas fa-bars-staggered"></i>
                    </button>
                    <div className="athena-brand">
                        <div className="athena-orb" style={{ overflow: 'hidden' }}>
                            {!avatarError ? (
                                <img 
                                    src={mironAvatarUrl} 
                                    alt="Miron" 
                                    style={{ width: '100%', height: '100%', objectFit: 'cover', borderRadius: '50%' }} 
                                    onError={() => setAvatarError(true)} 
                                />
                            ) : (
                                <i className="fa-solid fa-sparkles" style={{fontSize: '0.8rem'}}></i>
                            )}
                        </div>
                        <h1 className="athena-title">{activeThread?.title || 'Miron'}</h1>
                    </div>
                </div>
                
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem' }}>
                    {messages.length > 0 && (
                        <button
                            type="button"
                            className={`athena-copy-thread-btn ${isThreadCopied ? 'copied' : ''}`}
                            onClick={handleCopyFullThread}
                            title="Copy entire thread + cards + telemetry"
                        >
                            <i className={`fa-${isThreadCopied ? 'solid fa-check' : 'regular fa-copy'}`}></i>
                            <span>{isThreadCopied ? 'Copied' : 'Copy All'}</span>
                        </button>
                    )}
                    <button 
                        type="button" 
                        className={`mini-lang-toggle-btn ${lang === 'am' ? 'am-active' : 'en-active'}`}
                        onClick={() => setLang(prev => prev === 'am' ? 'en' : 'am')}
                        disabled={isTyping}
                        title={lang === 'am' ? t('mini_switch_en', null, "Switch to English") : t('mini_switch_am', null, "Switch to Amharic")}
                    >
                        <span className="mini-lang-flag">{lang === 'am' ? '🇪🇹' : '🇬🇧'}</span>
                        <span className="mini-lang-label">{lang === 'am' ? 'አማርኛ' : 'EN'}</span>
                    </button>
                    <button 
                        className="athena-live-btn"
                        onClick={() => {
                            window.dispatchEvent(new CustomEvent('miron:open-live-session'));
                        }}
                        style={{ background: 'transparent', padding: 0, border: 'none', borderRadius: '50%', width: '38px', height: '38px', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center' }}
                    >
                        <MironVoiceIcon size={38} />
                    </button>
                </div>
            </header>

            {activeTelemetry && (() => {
                const c = activeTelemetry.client || {};
                const e = activeTelemetry.edge || {};
                const p = activeTelemetry.phone || {};
                const delta = (b, a) => (b != null && a != null) ? Math.max(0, b - a) : null;
                const rows = [
                    { label: 'Provider', text: `${activeTelemetry.provider_used || '?'}${activeTelemetry.fallback_reason ? ` (fallback: ${activeTelemetry.fallback_reason})` : ''}`, isMeta: true },
                    { label: '1. Client Pre-Invoke (DB thread/msg)', ms: c.pre_invoke_ms },
                    { label: '2. Edge Auth', ms: e.auth_done },
                    { label: '3. Edge Credits RPC', ms: delta(e.credits_done, e.auth_done) },
                    { label: '4. Edge Profile Fetch', ms: delta(e.profile_done, e.credits_done) },
                    { label: '5. Edge Bridge Config & Workers', ms: delta(e.bridge_cfg_done, e.profile_done) },
                    { label: '6. Edge Job Insert', ms: delta(e.job_inserted, e.bridge_cfg_done) },
                    { label: '7. Edge Realtime Sub + Doorbell', ms: delta(e.doorbell_sent, e.job_inserted) },
                    { label: '8. Pickup Wait (Doorbell -> Claim)', ms: delta(e.bridge_claimed, e.doorbell_sent) },
                    { label: '9. Phone Claim RPC', ms: p.claim_rpc_ms },
                    { label: '10. Phone Stream Subscribe', ms: p.stream_sub_ms },
                    { label: '11. Phone Slot Acquire/Boot', ms: p.slot_acquire_ms, note: p.mode ? `(${p.mode})` : '' },
                    { label: '12. Phone Configure / SysPrompt', ms: p.configure_ms },
                    { label: '13. Phone Thread Swap', ms: p.swap_ms },
                    { label: '14. AI Studio -> First Token (Any!)', ms: p.send_to_first_token_ms, highlight: true },
                    { label: '15. AI Studio Internal Wire TTFT', ms: p.wire_ttft_ms, note: p.transport ? `(${p.transport})` : '' },
                    { label: '16. Thinking -> First Output', ms: (p.send_to_first_output_ms != null && p.send_to_first_thought_ms != null) ? Math.max(0, p.send_to_first_output_ms - p.send_to_first_thought_ms) : null },
                    { label: '17. First Real Thinking', ms: c.first_thinking_ms },
                    { label: '18. Answer TTFT (First Word)', ms: c.first_chunk_ms, highlight: true },
                    { label: '19. Total Client Wall Time', ms: c.total_ms }
                ];
                const numericMs = rows.filter(r => !r.isMeta && !r.highlight && r.ms != null).map(r => r.ms);
                const maxStep = numericMs.length ? Math.max(...numericMs, 1) : 1;
                return (
                    <div className="miron-telemetry-backdrop" onClick={() => setActiveTelemetry(null)}>
                        <div className="miron-telemetry-modal" onClick={(ev) => ev.stopPropagation()}>
                            <div className="mtm-header">
                                <span>⏱ Pipeline Latency Telemetry</span>
                                <button onClick={() => setActiveTelemetry(null)}><i className="fa-solid fa-xmark"></i></button>
                            </div>
                            <div className="mtm-body">
                                {rows.map((r, i) => {
                                    if (r.isMeta) {
                                        return <div key={i} className="mtm-meta">{r.label}: <strong>{r.text}</strong></div>;
                                    }
                                    if (r.ms == null) return null;
                                    const pct = r.highlight ? 100 : Math.min(100, Math.max(3, Math.round((r.ms / maxStep) * 100)));
                                    const isHot = !r.highlight && r.ms >= 1500;
                                    return (
                                        <div key={i} className={`mtm-row ${r.highlight ? 'is-highlight' : ''} ${isHot ? 'is-hot' : ''}`}>
                                            <div className="mtm-row-top">
                                                <span>{r.label} {r.note || ''}</span>
                                                <strong>{r.ms} ms</strong>
                                            </div>
                                            {!r.highlight && (
                                                <div className="mtm-bar-bg"><div className="mtm-bar-fill" style={{ width: `${pct}%` }}></div></div>
                                            )}
                                        </div>
                                    );
                                })}
                            </div>
                            <div className="mtm-footer">
                                <button
                                    className="mtm-copy-btn"
                                    onClick={() => {
                                        navigator.clipboard.writeText(JSON.stringify(activeTelemetry, null, 2));
                                        setTelemetryCopied(true);
                                        setTimeout(() => setTelemetryCopied(false), 1800);
                                    }}
                                >
                                    <i className={`fa-${telemetryCopied ? 'solid fa-check' : 'regular fa-copy'}`}></i>
                                    <span>{telemetryCopied ? 'Copied JSON!' : 'Copy Telemetry JSON'}</span>
                                </button>
                            </div>
                        </div>
                    </div>
                );
            })()}
            {activeBoardPayload && (
                <InteractiveBoard 
                    payload={activeBoardPayload} 
                    onClose={() => setActiveBoardPayload(null)} 
                />
            )}
            {activeMathLesson && (
                <div className="miron-math-portal">
                    <React.Suspense fallback={null}>
                        <MathVisualizer
                            lessonData={activeMathLesson}
                            onClose={() => setActiveMathLesson(null)}
                        />
                    </React.Suspense>
                </div>
            )}
            {activeInlineResource && (
                <div className="miron-inline-resource-portal">
                    <React.Suspense fallback={
                        <div className="miron-inline-resource-loader">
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

            <main 
                className="athena-flow" 
                ref={flowRef}
                onWheel={handleWheel}
                onTouchStart={handleTouchStart}
                onTouchMove={handleTouchMove}
                onScroll={handleScroll}
            >
                {isLoadingMessages ? (
                    <div style={{ textAlign: 'center', margin: 'auto', color: 'var(--accent-teal)' }}>
                        <i className="fas fa-circle-notch fa-spin fa-2x"></i>
                    </div>
                ) : messages.length === 0 ? (
                    <div className="athena-welcome-container">
                        <div className="athena-welcome-logo">
                            <i className="fa-solid fa-sparkles"></i>
                        </div>
                        <h2>{t('miron_welcome_title', 'How can I help you with your courses?')}</h2>
                        <p>{t('miron_welcome_subtitle', 'Ask Miron about formulas, textbook concepts, or assignments.')}</p>
                    </div>
                ) : (
                    messages.filter(m => !m.text?.startsWith('[Quiz Submission:')).map(m => (
                        <MironMessageNode 
                            key={m.id}
                            m={m}
                            copiedId={copiedId}
                            handleCopyMessage={handleCopyMessage}
                            handleInlineCardRate={handleInlineCardRate}
                            sendMessage={sendMessage}
                            setActiveBoardPayload={setActiveBoardPayload}
                            onOpenMathLesson={setActiveMathLesson}
                            onA2uiAction={handleA2uiAction}
                            onOpenStudyItem={handleOpenStudyItem}
                            onOpenTelemetry={setActiveTelemetry}
                            ttsActiveId={ttsActiveId}
                            ttsStatus={ttsStatus}
                            onToggleTts={handleToggleTts}
                            t={t}
                        />
                    ))
                )}
                
                {isTyping && !messages.some(m => m.isStreaming) && (
                    <div className="chat-node miron">
                        <div className="athena-typing">
                            <div className="dot"></div>
                            <div className="dot"></div>
                            <div className="dot"></div>
                        </div>
                    </div>
                )}
                <div ref={scrollAnchorRef} style={{ height: '1px', minHeight: '1px', flexShrink: 0 }}></div>
            </main>

            <footer className="athena-input-area">
                <div className="capsule-dock">
                    <textarea 
                        ref={mironTextareaRef}
                        rows="1"
                        placeholder={t('miron_input_placeholder', 'Message Miron...')} 
                        value={input} 
                        onChange={(e) => setInput(e.target.value)}
                        onKeyDown={(e) => {
                            if (e.key === 'Enter' && e.shiftKey) {
                                e.preventDefault();
                                handleSend();
                            }
                        }}
                    />
                    {isTyping ? (
                        <button
                            type="button"
                            className="capsule-send is-stop"
                            onClick={() => cancelActiveGeneration({ discardUi: true })}
                            title={t('common_stop', 'Stop generating')}
                            aria-label="Stop generating"
                        >
                            <i className="fa-solid fa-stop"></i>
                        </button>
                    ) : (
                        <button type="button" className="capsule-send" onClick={handleSend} title={t('common_send', 'Send')}>
                            <i className="fa-solid fa-arrow-up"></i>
                        </button>
                    )}
                </div>
            </footer>
            </div>
        </div>
    );
};

export default MironChat;