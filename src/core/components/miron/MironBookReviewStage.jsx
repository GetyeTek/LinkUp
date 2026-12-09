import React, { useEffect, useMemo, useRef } from 'react';
import { BookPageCanvas, usePlatform } from '@linkup-platform/sdk-core';
import { applySentenceHighlightToBlocks } from './useMironLecture.js';
import './MironBookReviewStage.css';

const extractBlockSnippet = (block) => {
    let raw = '';
    if (typeof block?.body === 'string' && block.body.trim()) {
        raw = block.body;
    } else if (Array.isArray(block?.items)) {
        raw = block.items
            .map(it => (typeof it === 'string' ? it : (it?.text || '')))
            .filter(Boolean)
            .join(' ');
    }
    const plain = raw
        .replace(/<[^>]+>/g, ' ')
        .replace(/&nbsp;/gi, ' ')
        .replace(/\s+/g, ' ')
        .trim();
    if (!plain) return '';
    const words = plain.split(/\s+/).filter(Boolean);
    return words.length <= 3 ? plain : `${words.slice(0, 3).join(' ')}…`;
};

const MironBookReviewStage = ({
    bookAsset,
    focusedStep = null,
    renderBookBlock,
    onSelectBlock,
    onAskQuestion,
    hasAskedQuestion = false,
    isSpeaking = false,
    hasDiagram = false,
    hasActiveVisual = false,
    onSwitchVisualMode,
    ccEnabled = false,
    onToggleCc
}) => {
    const { t } = usePlatform();
    const stageRef = useRef(null);

    const blockPills = useMemo(() => {
        const list = Array.isArray(bookAsset?.blocks) ? bookAsset.blocks : [];
        return list
            .map((blk, idx) => {
                const snippet = extractBlockSnippet(blk);
                if (!snippet) return null;
                const type = String(blk?.type || 'paragraph').toLowerCase();
                const isHeading = type === 'heading' || type === 'title' || type === 'section_heading';
                const prefixGlyph = isHeading ? '§' : (type === 'list' || Array.isArray(blk?.items) ? '≡' : '¶');
                return {
                    blockIndex: idx,
                    label: `${prefixGlyph}${idx + 1} · ${snippet}`,
                    title: snippet,
                    isHeading
                };
            })
            .filter(Boolean);
    }, [bookAsset?.blocks]);

    const hasFocusedBlock = focusedStep !== null
        && focusedStep !== undefined
        && focusedStep.blockIndex !== null
        && focusedStep.blockIndex !== undefined;

    const highlightedBlocks = useMemo(() => {
        const rawBlocks = Array.isArray(bookAsset?.blocks) ? bookAsset.blocks : [];
        if (!hasFocusedBlock) return rawBlocks;
        const { blocks } = applySentenceHighlightToBlocks(rawBlocks, focusedStep.blockIndex, {
            phrase: focusedStep.quote || null,
            autoLocateBlock: false
        });
        return blocks;
    }, [bookAsset?.blocks, hasFocusedBlock, focusedStep?.blockIndex, focusedStep?.quote]);

    useEffect(() => {
        if (!hasFocusedBlock) return;
        const timer = setTimeout(() => {
            const root = stageRef.current;
            if (!root) return;
            const target = root.querySelector('.miron-active-sentence')
                || root.querySelector('.bpc-block-target.is-focused');
            if (target && typeof target.scrollIntoView === 'function') {
                target.scrollIntoView({ behavior: 'smooth', block: 'center' });
            }
        }, 85);
        return () => clearTimeout(timer);
    }, [hasFocusedBlock, focusedStep?.blockIndex, focusedStep?.quote]);

    if (!bookAsset || !Array.isArray(bookAsset.blocks) || bookAsset.blocks.length === 0) {
        return null;
    }

    return (
        <div className="ml-qa-visual-shell ml-br-shell" ref={stageRef}>
            <div className="ml-qa-visual-bar">
                <span className="ml-qa-visual-pill">
                    <i className="fas fa-book-open"></i>
                    {t('ml_br_header', 'PAGE {p} • {title}').replace('{p}', String(bookAsset.pageNumber)).replace('{title}', bookAsset.bookTitle || t('ml_curriculum_book', 'Textbook'))}
                </span>
                <div className="ml-qa-visual-bar-right">
                    {hasDiagram && (
                        <button
                            type="button"
                            className="ml-qa-switch-vis-btn"
                            onClick={() => onSwitchVisualMode?.('diagram')}
                        >
                            <i className="fas fa-diagram-project"></i> {t('ml_badge_diagram', 'Diagram')}
                        </button>
                    )}
                    {hasActiveVisual && (
                        <button
                            type="button"
                            className="ml-qa-switch-vis-btn"
                            onClick={() => onSwitchVisualMode?.('card')}
                        >
                            <i className="fas fa-wand-magic-sparkles"></i> {t('ml_qa_view_card', 'View Card')}
                        </button>
                    )}
                    <button
                        type="button"
                        className={`ml-qa-cc-btn ${ccEnabled ? 'active' : ''}`}
                        onClick={() => onToggleCc?.()}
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

            <div className="ml-br-canvas-wrap">
                <BookPageCanvas
                    blocks={highlightedBlocks}
                    pageNumber={bookAsset.pageNumber}
                    pageOffset={bookAsset.pageOffset || 0}
                    bookTitle={bookAsset.bookTitle || 'Curriculum Book'}
                    courseCode={bookAsset.courseCode || ''}
                    prefix={bookAsset.prefix || ''}
                    focusedBlockIndex={hasFocusedBlock ? focusedStep.blockIndex : null}
                    isSpotlightActive={hasFocusedBlock}
                    renderBlock={renderBookBlock}
                    className="ml-br-page-canvas"
                />
            </div>

            {!hasAskedQuestion && blockPills.length > 0 && (
                <div className="ml-qa-diagram-chips">
                    <button
                        type="button"
                        className="ml-qa-starter-chip is-primary"
                        onClick={() => onAskQuestion?.(t('ml_br_walk_page_prompt', 'Walk me through this textbook page step by step.'), { forceBookTour: true })}
                    >
                        <i className="fas fa-route"></i> {t('ml_br_walk_page', 'Walk me through this page')}
                    </button>
                    {bookAsset.initialBlockIndex !== null && bookAsset.initialBlockIndex !== undefined ? (
                        <button
                            type="button"
                            className="ml-qa-starter-chip"
                            onClick={() => onSelectBlock?.(bookAsset.initialBlockIndex)}
                        >
                            <i className="fas fa-lightbulb"></i> {t('ml_br_explain_para', 'Explain this paragraph')}
                        </button>
                    ) : (
                        <button
                            type="button"
                            className="ml-qa-starter-chip"
                            onClick={() => onAskQuestion?.(t('ml_br_key_points_prompt', 'Summarize the key points on this page.'))}
                        >
                            <i className="fas fa-lightbulb"></i> {t('ml_qa_key_takeaway_btn', 'Key points here')}
                        </button>
                    )}
                </div>
            )}

            {blockPills.length > 0 && (
                <div className="ml-qa-node-rail">
                    <button
                        type="button"
                        className={`ml-qa-node-pill ${!hasFocusedBlock ? 'active' : ''}`}
                        onClick={() => onSelectBlock?.(null)}
                    >
                        {t('ml_qa_overview', '↺ Overview')}
                    </button>
                    {blockPills.map((pill) => (
                        <button
                            key={pill.blockIndex}
                            type="button"
                            className={`ml-qa-node-pill ml-br-block-pill ${hasFocusedBlock && focusedStep.blockIndex === pill.blockIndex ? 'active' : ''}`}
                            onClick={() => onSelectBlock?.(pill.blockIndex)}
                            title={pill.title}
                        >
                            {pill.label}
                        </button>
                    ))}
                </div>
            )}
        </div>
    );
};

export default MironBookReviewStage;