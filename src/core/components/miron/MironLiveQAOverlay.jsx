import React, { useState, useRef, useEffect, useMemo } from 'react';
import { usePlatform } from '@linkup-platform/sdk-core';
import MironConnectionRing from '../MironConnectionRing.jsx';
import MironQuizReviewStage from './MironQuizReviewStage.jsx';
import MironBookReviewStage from './MironBookReviewStage.jsx';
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
    qaMode = 'lecture_qa',
    mironAvatarUrl,
    connectionState,
    qaPhase,
    messages,
    liveTranscript,
    activeVisual,
    diagramAsset,
    focusedNodeId,
    onSelectDiagramNode,
    bookAsset = null,
    focusedBookStep = null,
    onSelectBookBlock,
    renderBookBlock,
    visualMode,
    setVisualMode,
    quizQuestions = [],
    focusedQuizStep = null,
    onSelectQuizQuestion,
    tourBeat,
    isTourActive,
    onStopTour,
    errorMsg,
    hasAskedQuestion,
    onAskQuestion,
    onRetryConnection,
    onDoneResume,
    onSkipBridge
}) => {
    const { t } = usePlatform();
    const [inputText, setInputText] = useState('');
    const [isLightTheme, setIsLightTheme] = useState(false);
    const [qaCcEnabled, setQaCcEnabled] = useState(false);
    const inputRef = useRef(null);
    const chatEndRef = useRef(null);
    const diagramStageRef = useRef(null);
    const cameraAnimRef = useRef(null);

    const diagramNodes = useMemo(() => {
        if (!diagramAsset?.content_payload) return [];
        const metaNodes = diagramAsset?.metadata?.camera_nodes;
        if (Array.isArray(metaNodes) && metaNodes.length > 0) return metaNodes;
        const matches = Array.from(diagramAsset.content_payload.matchAll(/data-node=["']([^"']+)["']/g)).map(m => m[1]);
        return Array.from(new Set(matches));
    }, [diagramAsset]);

    useEffect(() => {
        if (!isOpen) {
            setInputText('');
            setQaCcEnabled(false);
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

    // 60fps SVG Camera Director inside Q&A Diagram Stage
    useEffect(() => {
        if (!isOpen || !diagramAsset || visualMode !== 'diagram') return;
        const container = diagramStageRef.current;
        if (!container) return;

        const cardEl = container.querySelector('.vis-card');
        if (!cardEl) return;

        const isMobile = typeof window !== 'undefined' && window.innerWidth <= 768;
        const activeSvg = isMobile
            ? (container.querySelector('svg.vis-mobile') || container.querySelector('svg'))
            : (container.querySelector('svg.vis-desktop') || container.querySelector('svg'));
        if (!activeSvg) return;

        if (!activeSvg.getAttribute('data-default-view')) {
            activeSvg.setAttribute('data-default-view', activeSvg.getAttribute('viewBox') || (isMobile ? '0 0 360 480' : '0 0 780 320'));
        }
        const defaultViewStr = activeSvg.getAttribute('data-default-view');

        const animateViewBox = (targetBoxStr) => {
            const target = String(targetBoxStr || '').trim().split(/\s+/).map(Number);
            if (target.length !== 4 || target.some(isNaN)) return;

            cancelAnimationFrame(cameraAnimRef.current);
            const curStr = activeSvg.getAttribute('viewBox') || targetBoxStr;
            const start = curStr.trim().split(/\s+/).map(Number);
            if (start.length !== 4 || start.some(isNaN)) {
                activeSvg.setAttribute('viewBox', targetBoxStr);
                return;
            }

            const startTime = performance.now();
            const duration = 620;
            const step = (now) => {
                const progress = Math.min(1, (now - startTime) / duration);
                const ease = 1 - Math.pow(1 - progress, 3);
                const cur = [
                    start[0] + (target[0] - start[0]) * ease,
                    start[1] + (target[1] - start[1]) * ease,
                    start[2] + (target[2] - start[2]) * ease,
                    start[3] + (target[3] - start[3]) * ease
                ];
                activeSvg.setAttribute('viewBox', `${cur[0].toFixed(2)} ${cur[1].toFixed(2)} ${cur[2].toFixed(2)} ${cur[3].toFixed(2)}`);
                if (progress < 1) cameraAnimRef.current = requestAnimationFrame(step);
            };
            cameraAnimRef.current = requestAnimationFrame(step);
        };

        if (!focusedNodeId || focusedNodeId === 'overview') {
            cardEl.removeAttribute('data-active-node');
            cardEl.querySelectorAll('.vis-node').forEach(n => {
                n.classList.remove('is-focused');
                n.removeAttribute('data-is-active');
            });
            animateViewBox(defaultViewStr);
            return;
        }

        const normTarget = String(focusedNodeId).trim().toLowerCase();
        cardEl.setAttribute('data-active-node', focusedNodeId);
        let targetEl = null;
        cardEl.querySelectorAll('.vis-node').forEach(n => {
            const attr = (n.getAttribute('data-node') || '').trim().toLowerCase();
            const isMatch = attr === normTarget || attr === `node-${normTarget}` || `node-${attr}` === normTarget;
            n.classList.toggle('is-focused', isMatch);
            if (isMatch) {
                n.setAttribute('data-is-active', 'true');
                if (activeSvg.contains(n)) targetEl = n;
            } else {
                n.removeAttribute('data-is-active');
            }
        });

        if (targetEl) {
            let boxStr = targetEl.getAttribute('data-focus-box');
            if (!boxStr && typeof targetEl.getBBox === 'function') {
                try {
                    const b = targetEl.getBBox();
                    if (b && b.width > 0 && b.height > 0) {
                        const pad = isMobile ? 12 : 28;
                        boxStr = `${(b.x - pad).toFixed(2)} ${(b.y - pad).toFixed(2)} ${(b.width + pad * 2).toFixed(2)} ${(b.height + pad * 2).toFixed(2)}`;
                    }
                } catch (e) {}
            }
            if (boxStr) animateViewBox(boxStr);
        }

        return () => cancelAnimationFrame(cameraAnimRef.current);
    }, [isOpen, diagramAsset, visualMode, focusedNodeId]);

    if (!isOpen) return null;

    const isBridging = qaPhase === 'bridging';
    const isThinking = qaPhase === 'thinking';
    const isSpeaking = qaPhase === 'speaking';

    const statusLabel = isBridging
        ? t('ml_qa_returning', 'Returning to lesson...')
        : isThinking
            ? (isTourActive ? t('ml_qa_prep_beat', 'Preparing Beat #{n}...').replace('{n}', String(tourBeat)) : t('ml_qa_thinking', 'Miron is thinking...'))
            : isSpeaking
                ? (isTourActive ? t('ml_qa_explaining_beat', 'Explaining Beat #{n}...').replace('{n}', String(tourBeat)) : t('ml_qa_explaining', 'Miron is explaining...'))
                : connectionState === 'reconnecting'
                    ? t('ml_qa_reconnecting', 'Reconnecting to Miron...')
                    : connectionState === 'connecting'
                        ? t('miron_connecting', 'Connecting to Miron...')
                        : t('ml_qa_ready', 'Ask anything — lecture paused');

    const handleSubmit = (e) => {
        e.preventDefault();
        const trimmed = inputText.trim();
        if (!trimmed || isBridging) return;
        setInputText('');
        onAskQuestion(trimmed);
    };

    const lastUserMessage = [...messages].reverse().find(m => m.role === 'user');
    const latestMironBubble = liveTranscript || [...messages].reverse().find(m => m.role === 'miron')?.text || '';

    const showQuizReviewStage = qaMode === 'quiz_review' && Array.isArray(quizQuestions) && quizQuestions.length > 0;
    const showBookStage = qaMode === 'book_review' && Boolean(bookAsset);
    const showDiagramStage = !showQuizReviewStage && !showBookStage && Boolean(diagramAsset) && (visualMode === 'diagram' || !activeVisual);
    const showHtmlCardStage = !showQuizReviewStage && !showBookStage && !showDiagramStage && Boolean(activeVisual && visualMode === 'card');

    const speakingFallbackCaption = showQuizReviewStage
        ? (focusedQuizStep?.optionId === 'question'
            ? 'Analyzing the True/False statement...'
            : (focusedQuizStep?.optionId && focusedQuizStep?.optionId !== 'overview')
                ? `Explaining choice ${focusedQuizStep.optionId}...`
                : 'Explaining this missed question...')
        : showBookStage
            ? (focusedBookStep?.blockIndex !== null && focusedBookStep?.blockIndex !== undefined
                ? `Explaining Block #${focusedBookStep.blockIndex + 1} on Page ${bookAsset.pageNumber}...`
                : `Explaining Page ${bookAsset.pageNumber}...`)
            : (showDiagramStage && focusedNodeId
                ? `Explaining ${focusedNodeId.replace(/[-_]/g, ' ')}...`
                : 'Miron is explaining...');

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
                            <span className="ml-qa-name">{showQuizReviewStage ? t('ml_qa_quiz_review', 'Quiz Review') : 'Miron Live'}</span>
                            {isTourActive ? (
                                <span className="ml-qa-beat-tag">{t('ml_qa_beat', 'BEAT #{n}').replace('{n}', String(tourBeat))}</span>
                            ) : (
                                <span className="ml-qa-paused-tag">{t('ml_qa_lecture_paused', 'LECTURE PAUSED')}</span>
                            )}
                        </div>
                        <span className="ml-qa-status-text">{statusLabel}</span>
                    </div>
                </div>

                <div className="ml-qa-header-actions">
                    {isTourActive && (
                        <button
                            type="button"
                            className="ml-qa-stop-tour-btn"
                            onClick={onStopTour}
                            title={t('ml_qa_pause_walkthrough', 'Pause walkthrough')}
                        >
                            {t('ml_qa_stop_tour', 'Stop Tour')}
                        </button>
                    )}
                    {isBridging ? (
                        <button
                            type="button"
                            className="ml-qa-skip-btn"
                            onClick={onSkipBridge}
                        >
                            <span>{t('ml_qa_skip_to_lesson', 'Skip to Lesson')}</span>
                            <i className="fas fa-forward"></i>
                        </button>
                    ) : (
                        <button
                            type="button"
                            className="ml-qa-done-btn"
                            onClick={onDoneResume}
                        >
                            <i className="fas fa-play"></i>
                            <span>{hasAskedQuestion ? t('ml_qa_done_back', 'Done • Back to Lesson') : t('ml_qa_back_to_lesson', 'Back to Lesson')}</span>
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
                                <i className="fas fa-rotate-right"></i> {t('common_retry', 'Retry')}
                            </button>
                        )}
                    </div>
                )}

                {showQuizReviewStage ? (
                    <MironQuizReviewStage
                        questions={quizQuestions}
                        focusedStep={focusedQuizStep}
                        onSelectQuestion={onSelectQuizQuestion}
                        isSpeaking={isSpeaking}
                        ccEnabled={qaCcEnabled}
                        onToggleCc={() => setQaCcEnabled(prev => !prev)}
                    />
                ) : showBookStage ? (
                    <MironBookReviewStage
                        bookAsset={bookAsset}
                        focusedStep={focusedBookStep}
                        renderBookBlock={renderBookBlock}
                        onSelectBlock={onSelectBookBlock}
                        onAskQuestion={onAskQuestion}
                        hasAskedQuestion={hasAskedQuestion}
                        isSpeaking={isSpeaking}
                        hasDiagram={Boolean(diagramAsset)}
                        hasActiveVisual={Boolean(activeVisual)}
                        onSwitchVisualMode={setVisualMode}
                        ccEnabled={qaCcEnabled}
                        onToggleCc={() => setQaCcEnabled(prev => !prev)}
                    />
                ) : showDiagramStage ? (
                    <div className="ml-qa-visual-shell">
                        <div className="ml-qa-visual-bar">
                            <span className="ml-qa-visual-pill">
                                <i className="fas fa-diagram-project"></i>
                                {diagramAsset.title || t('ml_badge_diagram', 'Interactive Diagram')}
                            </span>
                            <div className="ml-qa-visual-bar-right">
                                {activeVisual && (
                                    <button
                                        type="button"
                                        className="ml-qa-switch-vis-btn"
                                        onClick={() => setVisualMode('card')}
                                    >
                                        <i className="fas fa-wand-magic-sparkles"></i> {t('ml_qa_view_card', 'View Card')}
                                    </button>
                                )}
                                {bookAsset && (
                                    <button
                                        type="button"
                                        className="ml-qa-switch-vis-btn"
                                        onClick={() => setVisualMode('book')}
                                    >
                                        <i className="fas fa-book-open"></i> {t('ml_badge_page', 'Page {p}').replace('{p}', String(bookAsset.pageNumber))}
                                    </button>
                                )}
                                <button
                                    type="button"
                                    className={`ml-qa-cc-btn ${qaCcEnabled ? 'active' : ''}`}
                                    onClick={() => setQaCcEnabled(prev => !prev)}
                                    title={t('ml_toggle_cc', 'Toggle Live Captions')}
                                >
                                    CC
                                </button>
                                {isSpeaking && (
                                    <span className="ml-qa-voice-wave">
                                        <span></span><span></span><span></span><span></span>
                                    </span>
                                )}
                            </div>
                        </div>

                        <div
                            className="ml-qa-diagram-stage"

                            ref={diagramStageRef}
                            dangerouslySetInnerHTML={{ __html: diagramAsset.content_payload }}
                        />

                        {!hasAskedQuestion && diagramNodes.length > 0 && (
                            <div className="ml-qa-diagram-chips">
                                <button
                                    type="button"
                                    className="ml-qa-starter-chip is-primary"
                                    onClick={() => onAskQuestion(t('ml_qa_walk_diagram_prompt', 'Walk me through this entire diagram step by step.'), { forceTour: true })}
                                >
                                    <i className="fas fa-route"></i> {t('ml_qa_walk_diagram', 'Walk me through this diagram')}
                                </button>
                                <button
                                    type="button"
                                    className="ml-qa-starter-chip"
                                    onClick={() => onAskQuestion(t('ml_qa_key_takeaway_prompt', 'Summarize the main relationship shown here.'))}
                                >
                                    <i className="fas fa-lightbulb"></i> {t('ml_qa_key_takeaway_btn', 'Key takeaway here')}
                                </button>
                            </div>
                        )}

                        {diagramNodes.length > 0 && (
                            <div className="ml-qa-node-rail">
                                <button
                                    type="button"
                                    className={`ml-qa-node-pill ${!focusedNodeId ? 'active' : ''}`}
                                    onClick={() => onSelectDiagramNode?.(null)}
                                >
                                    {t('ml_qa_overview', '↺ Overview')}
                                </button>
                                {diagramNodes.map((nSlug) => (
                                    <button
                                        key={nSlug}
                                        type="button"
                                        className={`ml-qa-node-pill ${focusedNodeId === nSlug ? 'active' : ''}`}
                                        onClick={() => onSelectDiagramNode?.(nSlug)}
                                    >
                                        {nSlug.replace(/[-_]/g, ' ')}
                                    </button>
                                ))}
                            </div>
                        )}
                    </div>
                ) : showHtmlCardStage ? (
                    <div className="ml-qa-visual-shell">
                        <div className="ml-qa-visual-bar">
                            <span className="ml-qa-visual-pill">
                                <i className="fas fa-wand-magic-sparkles"></i>
                                {activeVisual.title || t('ml_qa_whiteboard', 'Visual Whiteboard')}
                            </span>
                            <div className="ml-qa-visual-bar-right">
                                {diagramAsset && (
                                    <button
                                        type="button"
                                        className="ml-qa-switch-vis-btn"
                                        onClick={() => setVisualMode('diagram')}
                                    >
                                        <i className="fas fa-diagram-project"></i> {t('ml_qa_back_diagram', 'Back to Diagram')}
                                    </button>
                                )}
                                {bookAsset && (
                                    <button
                                        type="button"
                                        className="ml-qa-switch-vis-btn"
                                        onClick={() => setVisualMode('book')}
                                    >
                                        <i className="fas fa-book-open"></i> {t('ml_badge_page', 'Page {p}').replace('{p}', String(bookAsset.pageNumber))}
                                    </button>
                                )}
                                <button
                                    type="button"
                                    className={`ml-qa-cc-btn ${qaCcEnabled ? 'active' : ''}`}
                                    onClick={() => setQaCcEnabled(prev => !prev)}
                                    title={t('ml_toggle_cc', 'Toggle Live Captions')}
                                >
                                    CC
                                </button>
                                {isSpeaking && (
                                    <span className="ml-qa-voice-wave">
                                        <span></span><span></span><span></span><span></span>
                                    </span>
                                )}
                            </div>
                        </div>
                        <iframe
                            key={activeVisual.key}
                            className="ml-qa-visual-iframe"
                            title={activeVisual.title || t('ml_qa_whiteboard', 'Miron Visual Explanation')}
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
                                <h3>{t('ml_qa_hero_title', 'What would you like clarified?')}</h3>
                                <p>{t('ml_qa_hero_sub', 'Type a quick question below — Miron remembers what was just explained and will pick right back up when you’re done.')}</p>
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
                                            <span>{isBridging ? t('ml_qa_wrapping_up', 'Wrapping up and returning...') : t('ml_qa_thinking_short', 'Thinking...')}</span>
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

                {qaCcEnabled && (showQuizReviewStage || showBookStage || showDiagramStage || showHtmlCardStage) && (lastUserMessage || latestMironBubble || isThinking || isBridging || isSpeaking) && (
                    <div className="ml-qa-visual-caption-bar">
                        {lastUserMessage && (
                            <div className="ml-qa-caption-q">
                                <span>{t('ml_qa_you', 'You:')}</span> {lastUserMessage.text}
                            </div>
                        )}
                        <div className="ml-qa-caption-a">
                            {isThinking && !liveTranscript ? (
                                <span className="ml-qa-caption-pulse">
                                    {showQuizReviewStage
                                        ? t('ml_qa_reviewing_missed', 'Miron is reviewing your missed question...')
                                        : showBookStage
                                            ? t('ml_qa_reading_page', 'Miron is reading this page...')
                                            : showDiagramStage
                                                ? t('ml_qa_prep_exp', 'Miron is preparing explanation...')
                                                : t('ml_qa_sketching', 'Miron is sketching & preparing explanation...')}
                                </span>
                            ) : isBridging && !liveTranscript ? (
                                <span className="ml-qa-caption-pulse">{t('ml_qa_returning_short', 'Returning to the lecture...')}</span>
                            ) : (
                                <span>{latestMironBubble || speakingFallbackCaption}</span>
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
                    placeholder={
                        isBridging
                            ? t('ml_qa_returning', 'Returning to lecture...')
                            : (diagramAsset && bookAsset)
                                ? t('ml_qa_ph_both', 'Ask about this diagram, page, or any concept...')
                                : bookAsset
                                    ? t('ml_qa_ph_book', 'Ask about this page or any paragraph...')
                                    : diagramAsset
                                        ? t('ml_qa_ph_diagram', 'Ask about this diagram or any concept...')
                                        : t('ml_qa_ph_general', 'Type your question for Miron...')
                    }
                    disabled={isBridging}
                    maxLength={600}
                />
                <button
                    type="submit"
                    className="ml-qa-send-btn"
                    disabled={!inputText.trim() || isBridging}
                    title={t('ml_qa_send_title', 'Send Question')}
                >
                    <i className="fas fa-paper-plane"></i>
                </button>
            </form>
        </div>
    );
};

export default MironLiveQAOverlay;