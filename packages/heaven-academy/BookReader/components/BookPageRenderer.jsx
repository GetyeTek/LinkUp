import React from 'react';
import { renderBookBlock, resolveBookPrefix } from '../subjects/Registry.jsx';

export const normalizeBookCss = (rawCss) => {
    if (!rawCss) return '';
    return String(rawCss)
        .replace(/(border(?:-[a-z]+)?\s*:\s*[^;}]*?)(#000000|#000|black)\b/gi, '$1var(--book-border, #000)')
        .replace(/\b(background(?:-color)?\s*:\s*)(#ffffff|#fff|white)(\s*!important)?\s*;/gi, '$1var(--page-bg)$3;')
        .replace(/\b(color\s*:\s*)(#000000|#000|#111111|#111|#222222|#222|black)(\s*!important)?\s*;/gi, '$1var(--text-color)$3;');
};
const SNIPPET_MARK_STYLE = 'background:rgba(250,204,21,0.45);color:inherit;padding:1px 4px;border-radius:4px;box-shadow:0 0 10px rgba(250,204,21,0.35);box-decoration-break:clone;-webkit-box-decoration-break:clone;';

const injectSnippetMark = (rawHtml, phrase) => {
    if (!rawHtml || !phrase || typeof rawHtml !== 'string') return rawHtml;
    const tokens = String(phrase)
        .replace(/[\u200B-\u200D\uFEFF\u00AD]/g, '')
        .replace(/[\u201C\u201D]/g, '"')
        .replace(/[\u2018\u2019]/g, "'")
        .replace(/[\u2013\u2014]/g, '-')
        .trim()
        .split(/\s+/)
        .filter(Boolean);
    if (tokens.length === 0) return rawHtml;
    const esc = tokens.map(tok =>
        tok
            .replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
            .replace(/"/g, '["\u201C\u201D]')
            .replace(/'/g, "['\u2018\u2019]")
            .replace(/-/g, '[-\u2013\u2014]')
    );
    const flexRe = new RegExp(`(${esc.join('(?:<[^>]+>|\\s)+')})`, 'i');
    if (flexRe.test(rawHtml)) {
        return rawHtml.replace(flexRe, `<mark data-bpr-snippet="1" style="${SNIPPET_MARK_STYLE}">$1</mark>`);
    }
    if (tokens.length > 6) {
        const subRe = new RegExp(`(${esc.slice(0, 6).join('(?:<[^>]+>|\\s)+')})`, 'i');
        if (subRe.test(rawHtml)) {
            return rawHtml.replace(subRe, `<mark data-bpr-snippet="1" style="${SNIPPET_MARK_STYLE}">$1</mark>`);
        }
    }
    return rawHtml;
};

const BookPageRenderer = ({
    blocks = [],
    pageNumber = 1,
    pageOffset = 0,
    isCover = false,
    hideHeader = false,
    hideFooter = false,
    authors = '',
    pageLabel = '',
    bookTitle = '',
    courseCode = '',
    prefix = '',
    aiExploreEnabled = false,
    onAIExplore = null,
    focusedBlockIndex = null,
    isSpotlightActive = false,
    highlightBlockIndex = null,
    highlightPhrase = null,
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
    const hasLogicHeader = contentBlocks.some(b => b?.type === 'logic-header');
    const showAutoLogicHeader = activeEnginePrefix === 'logic' && !hideHeader && !hasLogicHeader;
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
        : activeEnginePrefix === 'logic'
            ? (() => {
                const arr = contentBlocks.map(b => (b ? { ...b } : b));
                const isSpacerLike = (b) => {
                    if (!b) return true;
                    if (b.type === 'spacer') return true;
                    const txt = String(b.body || b.text || b.title || '').trim();
                    return !txt && !b.svgCode && !b.url && !b.src && !Array.isArray(b.rows) && !Array.isArray(b.premises) && !Array.isArray(b.items);
                };
                for (let i = 0; i < arr.length; i++) {
                    const curr = arr[i];
                    if (!curr) continue;
                    const txt = [curr.body, curr.text, curr.title, curr.label].filter(Boolean).join(' ');
                    if (/Example[- ]?1/i.test(txt) && /Example[- ]?2/i.test(txt)) {
                        const argIndices = [];
                        for (let j = i + 1; j < arr.length && argIndices.length < 2; j++) {
                            const cand = arr[j];
                            if (cand && Array.isArray(cand.premises)) {
                                argIndices.push(j);
                            } else if (!isSpacerLike(cand)) {
                                break;
                            }
                        }
                        if (argIndices.length === 2) {
                            const a1 = arr[argIndices[0]];
                            const a2 = arr[argIndices[1]];
                            arr[argIndices[0]] = {
                                type: 'logic-examples-pair',
                                columns: [
                                    { premises: a1.premises, conclusion: a1.conclusion, solidLine: a1.solidLine },
                                    { premises: a2.premises, conclusion: a2.conclusion, solidLine: a2.solidLine }
                                ],
                                ai_ready: Boolean(a1.ai_ready || a2.ai_ready)
                            };
                            arr[argIndices[1]] = null;
                        }
                    }
                }
                return arr;
            })()
            : contentBlocks;

    const renderSingleBlock = (block, idx) => {
        if (!block) return null;
        const isHighlightedBlock = highlightBlockIndex !== null && idx === highlightBlockIndex;
        let displayBlock = block;
        if (isHighlightedBlock && highlightPhrase) {
            if (typeof block.body === 'string') {
                displayBlock = { ...block, body: injectSnippetMark(block.body, highlightPhrase) };
            } else if (Array.isArray(block.items)) {
                displayBlock = {
                    ...block,
                    items: block.items.map(it =>
                        typeof it === 'string'
                            ? injectSnippetMark(it, highlightPhrase)
                            : (it && typeof it.text === 'string' ? { ...it, text: injectSnippetMark(it.text, highlightPhrase) } : it)
                    )
                };
            }
        }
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
            isHighlightedBlock ? 'highlight-block-anim' : '',
            isFooter ? 'is-footer-wrapper' : '',
            isSpacer ? 'is-spacer-wrapper' : ''
        ].filter(Boolean).join(' ');

        return (
            <React.Fragment key={idx}>
                <div id={`${blockIdPrefix}${idx}`} className={wrapperClass}>
                    {blockFn(displayBlock, idx, blockActions)}
                </div>
                {renderAfterBlock ? renderAfterBlock(idx) : null}
            </React.Fragment>
        );
    };

    const pageBlocksContent = (
        <>
            {showAutoLogicHeader && (
                <div className="logic-header" />
            )}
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
            {!hasFooterBlock && !isCoverPage && !hideFooter && (
                <div className="block-target-wrapper is-footer-wrapper fallback-footer-wrapper">
                    {activeEnginePrefix === 'logic' ? (
                        <div className="book-footer univ-footer type-logic-footer logic-footer">
                            <span className="footer-authors logic-footer-authors">{authors || 'By: Teklay G. (AkU), Adane T. (MU), and Zelalem M. (HMU)'}</span>
                            <span className="footer-page logic-footer-page">{pageLabel || (displayFallbackPage <= 65 ? `Page ${displayFallbackPage}` : String(displayFallbackPage))}</span>
                        </div>
                    ) : activeEnginePrefix === 'mced' ? (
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