import React from 'react';
import { renderBookBlock, resolveBookPrefix } from '../subjects/Registry.jsx';

export const normalizeBookCss = (rawCss) => {
    if (!rawCss) return '';
    return String(rawCss)
        .replace(/(border(?:-[a-z]+)?\s*:\s*[^;}]*?)(#000000|#000|black)\b/gi, '$1var(--book-border, #000)')
        .replace(/\b(background(?:-color)?\s*:\s*)(#ffffff|#fff|white)\s*;/gi, '$1var(--page-bg);')
        .replace(/\b(color\s*:\s*)(#000000|#000|#111111|#111|#222222|#222|black)\s*;/gi, '$1var(--text-color);');
};

const BookPageRenderer = ({
    blocks = [],
    pageNumber = 1,
    pageOffset = 0,
    isCover = false,
    bookTitle = '',
    courseCode = '',
    prefix = '',
    aiExploreEnabled = false,
    onAIExplore = null,
    focusedBlockIndex = null,
    isSpotlightActive = false,
    blockIdPrefix = 'bpc-block-',
    renderBlock = null,
    renderAfterBlock = null
}) => {
    const contentBlocks = Array.isArray(blocks) ? blocks : [];
    const activeEnginePrefix = resolveBookPrefix(courseCode, bookTitle, prefix);
    const blockFn = renderBlock || renderBookBlock;

    const hasFooterBlock = contentBlocks.some(b => Boolean(b?.type?.includes('footer') || b?.val !== undefined));
    const displayFallbackPage = (pageOffset > 0 && pageNumber - pageOffset > 0) ? (pageNumber - pageOffset) : pageNumber;
    const isCoverPage = Boolean(isCover || contentBlocks.some(b => b?.type === 'cover' || (typeof b?.type === 'string' && b.type.endsWith('-cover'))));
    const hasGlafCover = contentBlocks.some(b => b?.type === 'glaf-cover' || b?.type === 'cover');
    const hasGlafHeader = contentBlocks.some(b => b?.type === 'glaf-header' || b?.type === 'glaf-running-header');
    const showAutoGlafHeader = activeEnginePrefix === 'glaf' && !hasGlafCover && !hasGlafHeader;
    const isMcedCover = activeEnginePrefix === 'mced' && isCoverPage;
    const hasMcedBanner = contentBlocks.some(b => b?.type === 'mced-top-banner');
    const showAutoMcedBanner = activeEnginePrefix === 'mced' && !isMcedCover && !hasMcedBanner;
    const isHistoryCoverPage = activeEnginePrefix === 'history' && Boolean(isCover) && !contentBlocks.some(b => b?.type === 'cover' || b?.type === 'history-cover');

    const renderedBlocks = activeEnginePrefix === 'glaf'
        ? (() => {
            const arr = contentBlocks.map(b => (b ? { ...b } : b));
            for (let i = 0; i < arr.length - 1; i++) {
                const curr = arr[i];
                const next = arr[i + 1];
                if (!curr || !next) continue;
                const cType = curr.type || '';
                const nType = next.type || '';
                if ((cType === 'glaf-sub-header' || cType === 'sub-header' || cType === 'header') && nType === 'paragraph') {
                    const rawTitle = String(curr.body || curr.title || curr.text || '').trim();
                    const isNum = /^\d+(?:\s*\.\s*\d+)*\.?\s*/.test(rawTitle) || /^chapter\b/i.test(rawTitle);
                    const isSec = /^(module\s+introduction|introduction|course\s+objectives|objectives:?|summary|self[-\s]?check\s+(?:exercise|questions)|references)$/i.test(rawTitle);
                    const isItalic = Boolean(curr.italic || curr.level === 3);
                    if (!isNum && !isSec && !isItalic && rawTitle) {
                        const nextBody = String(next.body || next.text || '').trim();
                        if (/^[a-z]/.test(nextBody)) {
                            const titleWithColon = /[:：]$/.test(rawTitle) ? rawTitle : `${rawTitle}:`;
                            arr[i + 1] = {
                                ...next,
                                body: `<b>${titleWithColon}</b> ${nextBody}`,
                                ai_ready: Boolean(curr.ai_ready || next.ai_ready)
                            };
                            arr[i] = null;
                        }
                    }
                }
            }
            return arr;
        })()
        : contentBlocks;

    const renderSingleBlock = (block, idx) => {
        if (!block) return null;
        const blockActions = {
            bookTitle: bookTitle || '',
            courseCode: courseCode || '',
            prefix: activeEnginePrefix,
            aiExploreEnabled: Boolean(aiExploreEnabled),
            onAIExplore: onAIExplore ? () => onAIExplore(idx) : undefined
        };
        const isFooter = Boolean(block.type?.includes('footer') || block.val !== undefined || block.type === 'logic-footer');
        const isSpacer = block.type === 'spacer';
        const isFocused = idx === focusedBlockIndex;

        const wrapperClass = [
            'block-target-wrapper',
            isSpotlightActive ? 'bpc-block-target' : '',
            isSpotlightActive ? (isFocused ? 'is-focused' : 'is-dimmed') : '',
            isFooter ? 'is-footer-wrapper' : '',
            isSpacer ? 'is-spacer-wrapper' : ''
        ].filter(Boolean).join(' ');

        return (
            <React.Fragment key={idx}>
                <div id={`${blockIdPrefix}${idx}`} className={wrapperClass}>
                    {blockFn(block, idx, blockActions)}
                </div>
                {renderAfterBlock ? renderAfterBlock(idx) : null}
            </React.Fragment>
        );
    };

    const pageBlocksContent = (
        <>
            {showAutoGlafHeader && (
                <div className="glaf-running-header">Global Affairs Module</div>
            )}
            {showAutoMcedBanner && (
                <div className="mced-top-banner">MORAL AND CITIZENSHIP EDUCATION (MCED 1011)</div>
            )}
            {(() => {
                if (activeEnginePrefix === 'flen' || activeEnginePrefix === 'flen2') {
                    const bodyItems = [];
                    const footerItems = [];
                    renderedBlocks.forEach((b, idx) => {
                        if (!b) return;
                        const isFtr = Boolean(b.type?.includes('footer') || b.val !== undefined);
                        if (isFtr) footerItems.push({ b, idx });
                        else bodyItems.push({ b, idx });
                    });
                    return (
                        <>
                            {bodyItems.map(({ b, idx }) => renderSingleBlock(b, idx))}
                            {footerItems.map(({ b, idx }) => renderSingleBlock(b, idx))}
                        </>
                    );
                }

                return renderedBlocks.map((block, idx) => renderSingleBlock(block, idx));
            })()}
            {!hasFooterBlock && !isCoverPage && (
                <div className="block-target-wrapper is-footer-wrapper fallback-footer-wrapper">
                    {activeEnginePrefix === 'mced' ? (
                        <div className="book-footer univ-footer mced-footer">
                            <span>MoSHE</span>
                            <span className="footer-page">{displayFallbackPage}</span>
                        </div>
                    ) : (
                        <div className={`book-footer univ-footer ${activeEnginePrefix ? `${activeEnginePrefix}-footer` : ''}`}>
                            <span className="footer-page">{activeEnginePrefix === 'emte' ? `{ ${displayFallbackPage} }` : displayFallbackPage}</span>
                        </div>
                    )}
                </div>
            )}
        </>
    );

    if (isHistoryCoverPage) {
        return (
            <>
                <div className="history-bolt" style={{ top: '5px', left: '5px' }}></div>
                <div className="history-bolt" style={{ top: '5px', right: '5px' }}></div>
                <div className="history-bolt" style={{ bottom: '5px', left: '5px' }}></div>
                <div className="history-bolt" style={{ bottom: '5px', right: '5px' }}></div>
                <div className="history-cover-frame">
                    {pageBlocksContent}
                </div>
            </>
        );
    }

    return pageBlocksContent;
};

export default BookPageRenderer;