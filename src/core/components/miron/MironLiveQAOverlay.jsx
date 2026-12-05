import React, { useState, useRef, useEffect } from 'react';
import MironConnectionRing from '../MironConnectionRing.jsx';
import './MironLiveQAOverlay.css';

const buildSandboxedVisualDoc = (rawHtml, isLightTheme) => {
    const stripped = String(rawHtml || '')
        .replace(/<script\b[\s\S]*?<\/script>/gi, '')
        .replace(/\son[a-z]+\s*=\s*(['"])[\s\S]*?\1/gi, '');

    const bg = isLightTheme ? '#f8fafc' : '#0b1220';
    const cardBg = isLightTheme ? '#ffffff' : '#111827';
    const text = isLightTheme ? '#0f172a' : '#f8fafc';
    const muted = isLightTheme ? '#475569' : '#94a3b8';
    const border = isLightTheme ? '#e2e8f0' : '#1e293b';

    return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8" />
<meta name="viewport" content="width=device-width, initial-scale=1.0" />
<style>
  *, *::before, *::after { box-sizing: border-box; }
  html, body {
    margin: 0;
    padding: 0;
    width: 100%;
    min-height: 100%;
    background: ${bg};
    color: ${text};
    font-family: 'Plus Jakarta Sans', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
    overflow-x: hidden;
    -webkit-font-smoothing: antialiased;
  }
  body {
    padding: 14px;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
  }
  .qa-vis-root {
    width: 100%;
    max-width: 740px;
    margin: 0 auto;
    line-height: 1.5;
  }
  svg, img, table, pre, code {
    max-width: 100% !important;
    height: auto;
  }
  table {
    width: 100%;
    border-collapse: collapse;
    font-size: 0.88rem;
  }
  th, td {
    border: 1px solid ${border};
    padding: 8px 10px;
    text-align: left;
  }
  th {
    background: ${cardBg};
  }
  p, li { color: ${muted}; }
  h1, h2, h3, h4, strong, b { color: ${text}; }
</style>
</head>
<body>
  <div class="qa-vis-root">${stripped}</div>
</body>
</html>`;
};

const MironLiveQAOverlay = ({
    isOpen,
    mironAvatarUrl,
    connectionState,
    qaPhase,
    messages,
    liveTranscript,
    activeVisual,
    errorMsg,
    hasAskedQuestion,
    onAskQuestion,
    onRetryConnection,
    onDoneResume,
    onSkipBridge
}) => {
    const [inputText, setInputText] = useState('');
    const [isLightTheme, setIsLightTheme] = useState(false);
    const inputRef = useRef(null);
    const chatEndRef = useRef(null);

    useEffect(() => {
        if (!isOpen) {
            setInputText('');
            return;
        }
        const light = Boolean(
            typeof document !== 'undefined' &&
            (document.body.classList.contains('theme-light') || document.querySelector('.theme-light'))
        );
        setIsLightTheme(light);

        const focusTimer = setTimeout(() => {
            if (typeof window !== 'undefined' && window.innerWidth >= 768) {
                inputRef.current?.focus();
            }
        }, 180);
        return () => clearTimeout(focusTimer);
    }, [isOpen]);

    useEffect(() => {
        chatEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
    }, [messages.length, liveTranscript, qaPhase]);

    if (!isOpen) return null;

    const isBridging = qaPhase === 'bridging';
    const isThinking = qaPhase === 'thinking';
    const isSpeaking = qaPhase === 'speaking';

    const statusLabel = isBridging
        ? 'Returning to lesson...'
        : isThinking
            ? 'Miron is thinking...'
            : isSpeaking
                ? 'Miron is explaining...'
                : connectionState === 'reconnecting'
                    ? 'Reconnecting to Miron...'
                    : connectionState === 'connecting'
                        ? 'Connecting to Miron...'
                        : 'Ask anything — lecture paused';

    const handleSubmit = (e) => {
        e.preventDefault();
        const trimmed = inputText.trim();
        if (!trimmed || isBridging) return;
        setInputText('');
        onAskQuestion(trimmed);
    };

    const lastUserMessage = [...messages].reverse().find(m => m.role === 'user');
    const latestMironBubble = liveTranscript || [...messages].reverse().find(m => m.role === 'miron')?.text || '';

    return (
        <div className="ml-qa-overlay" onClick={(e) => e.stopPropagation()}>
            <header className="ml-qa-header">
                <div className="ml-qa-identity">
                    <div className="ml-qa-avatar-wrap">
                        <MironConnectionRing isConnected={connectionState === 'ready' || isSpeaking} />
                        <img
                            src={mironAvatarUrl}
                            alt="Miron"
                            className={`ml-qa-avatar ${isSpeaking ? 'is-speaking' : ''} ${isThinking ? 'is-thinking' : ''}`}
                        />
                    </div>
                    <div className="ml-qa-title-col">
                        <div className="ml-qa-title-row">
                            <span className="ml-qa-name">Miron Live</span>
                            <span className="ml-qa-paused-tag">LECTURE PAUSED</span>
                        </div>
                        <span className="ml-qa-status-text">{statusLabel}</span>
                    </div>
                </div>

                <div className="ml-qa-header-actions">
                    {isBridging ? (
                        <button
                            type="button"
                            className="ml-qa-skip-btn"
                            onClick={onSkipBridge}
                        >
                            <span>Skip to Lesson</span>
                            <i className="fas fa-forward"></i>
                        </button>
                    ) : (
                        <button
                            type="button"
                            className="ml-qa-done-btn"
                            onClick={onDoneResume}
                        >
                            <i className="fas fa-play"></i>
                            <span>{hasAskedQuestion ? 'Done • Back to Lesson' : 'Back to Lesson'}</span>
                        </button>
                    )}
                </div>
            </header>

            <div className="ml-qa-stage">
                {errorMsg && (
                    <div className="ml-qa-error-banner">
                        <i className="fas fa-triangle-exclamation"></i>
                        <span style={{ flex: 1 }}>{errorMsg}</span>
                        {onRetryConnection && (
                            <button
                                type="button"
                                className="ml-qa-retry-btn"
                                onClick={onRetryConnection}
                            >
                                <i className="fas fa-rotate-right"></i> Retry
                            </button>
                        )}
                    </div>
                )}

                {activeVisual ? (
                    <div className="ml-qa-visual-shell">
                        <div className="ml-qa-visual-bar">
                            <span className="ml-qa-visual-pill">
                                <i className="fas fa-wand-magic-sparkles"></i>
                                {activeVisual.title || 'Visual Whiteboard'}
                            </span>
                            {isSpeaking && (
                                <span className="ml-qa-voice-wave">
                                    <span></span><span></span><span></span><span></span>
                                </span>
                            )}
                        </div>
                        <iframe
                            key={activeVisual.key}
                            className="ml-qa-visual-iframe"
                            title={activeVisual.title || 'Miron Visual Explanation'}
                            sandbox=""
                            srcDoc={buildSandboxedVisualDoc(activeVisual.html, isLightTheme)}
                        />
                    </div>
                ) : (
                    <div className="ml-qa-conversation-stage">
                        {!hasAskedQuestion ? (
                            <div className="ml-qa-empty-hero">
                                <div className="ml-qa-hero-ring">
                                    <img src={mironAvatarUrl} alt="Miron" />
                                </div>
                                <h3>What would you like clarified?</h3>
                                <p>Type a quick question below — Miron remembers what was just explained and will pick right back up when you’re done.</p>
                            </div>
                        ) : (
                            <div className="ml-qa-feed">
                                {messages.map((m) => (
                                    <div key={m.id} className={`ml-qa-bubble-row ${m.role}`}>
                                        <div className={`ml-qa-bubble ${m.role}`}>
                                            {m.text}
                                        </div>
                                    </div>
                                ))}
                                {(isThinking || isBridging) && !liveTranscript && (
                                    <div className="ml-qa-bubble-row miron">
                                        <div className="ml-qa-bubble miron is-loading">
                                            <span className="ml-qa-dots">
                                                <i></i><i></i><i></i>
                                            </span>
                                            <span>{isBridging ? 'Wrapping up and returning...' : 'Thinking...'}</span>
                                        </div>
                                    </div>
                                )}
                                {liveTranscript && (
                                    <div className="ml-qa-bubble-row miron">
                                        <div className="ml-qa-bubble miron is-streaming">
                                            {liveTranscript}
                                        </div>
                                    </div>
                                )}
                                <div ref={chatEndRef} />
                            </div>
                        )}
                    </div>
                )}

                {activeVisual && (lastUserMessage || latestMironBubble || isThinking || isBridging) && (
                    <div className="ml-qa-visual-caption-bar">
                        {lastUserMessage && (
                            <div className="ml-qa-caption-q">
                                <span>You:</span> {lastUserMessage.text}
                            </div>
                        )}
                        <div className="ml-qa-caption-a">
                            {isThinking && !liveTranscript ? (
                                <span className="ml-qa-caption-pulse">Miron is sketching & preparing explanation...</span>
                            ) : isBridging && !liveTranscript ? (
                                <span className="ml-qa-caption-pulse">Returning to the lecture...</span>
                            ) : (
                                <span>{latestMironBubble}</span>
                            )}
                        </div>
                    </div>
                )}
            </div>

            <form className="ml-qa-input-dock" onSubmit={handleSubmit}>
                <input
                    ref={inputRef}
                    type="text"
                    className="ml-qa-input"
                    value={inputText}
                    onChange={(e) => setInputText(e.target.value)}
                    placeholder={isBridging ? 'Returning to lecture...' : 'Type your question for Miron...'}
                    disabled={isBridging}
                    maxLength={600}
                />
                <button
                    type="submit"
                    className="ml-qa-send-btn"
                    disabled={!inputText.trim() || isBridging}
                    title="Send Question"
                >
                    <i className="fas fa-paper-plane"></i>
                </button>
            </form>
        </div>
    );
};

export default MironLiveQAOverlay;