import React, { useState } from 'react';
import DOMPurify from 'dompurify';
import { getCachedBook } from '@linkup-platform/sdk-core';
import { resolveStyles, formatText, renderAIExtension, resolveAssetUrl } from './utils.jsx';

const bulletCharMap = {
    'arrow': '➢',
    'diamond': '❖',
    'check': '✓',
    'dot': '•',
    'star': '★',
    'square': '▪',
    'dash': '–',
    'default': '•'
};

export const resolveBookPrefix = (courseCode, bookTitle, explicitPrefix = null) => {
    if (explicitPrefix) return explicitPrefix;
    if (courseCode) {
        const cached = getCachedBook(courseCode);
        if (cached?.prefix) return cached.prefix;
    }
    if (bookTitle) {
        const cached = getCachedBook(bookTitle);
        if (cached?.prefix) return cached.prefix;
    }
    const title = (bookTitle || '').toLowerCase();
    if (title.includes('anthro')) return 'anthro';
    if (title.includes('biol')) return 'biol';
    if (title.includes('chem')) return 'chem';
    if (title.includes('econ')) return 'econ';
    if (title.includes('emerging') || title.includes('emte')) return 'emte';
    if (title.includes('geog')) return 'geog';
    if (title.includes('global') || title.includes('glaf')) return 'glaf';
    if (title.includes('hist')) return 'history';
    if (title.includes('inclus') || title.includes('snie')) return 'snie';
    if (title.includes('logic') || title.includes('loct') || title.includes('phil')) return 'logic';
    if (title.includes('logic') || title.includes('loct') || title.includes('phil')) return 'logic';
    if (title.includes('math')) return 'math';
    if (title.includes('civic') || title.includes('moral') || title.includes('mced')) return 'mced';
    if (title.includes('entre') || title.includes('mgmt')) return 'entre';
    if (title.includes('phys')) return 'phys';
    if (title.includes('psyc')) return 'psych';
    return '';
};

const DynamicImage = ({ src, alt, className, style, bookTitle, svgCode, fallbackText }) => {
    const [hasError, setHasError] = useState(false);

    if (svgCode) {
        let normalizedSvg = String(svgCode);
        let maxW = 600;
        const vbM = normalizedSvg.match(/viewBox\s*=\s*["']?\s*0\s+0\s+([0-9.]+)\s+([0-9.]+)/i);
        if (vbM) {
            maxW = parseFloat(vbM[1]) || 600;
        } else {
            const wM = normalizedSvg.match(/\bwidth\s*=\s*["']?([0-9.]+)/i);
            const hM = normalizedSvg.match(/\bheight\s*=\s*["']?([0-9.]+)/i);
            if (wM && hM) {
                maxW = parseFloat(wM[1]) || 600;
                normalizedSvg = normalizedSvg.replace(/<svg\b/i, `<svg viewBox="0 0 ${wM[1]} ${hM[1]}"`);
            }
        }
        if (!/\bwidth\s*=/i.test(normalizedSvg)) {
            normalizedSvg = normalizedSvg.replace(/<svg\b/i, '<svg width="100%"');
        }

        const safeSvg = DOMPurify.sanitize(normalizedSvg, {
            USE_PROFILES: { svg: true, svgFilters: true },
            ADD_TAGS: ['pattern', 'mask', 'clipPath', 'defs'],
            ADD_ATTR: ['viewBox', 'preserveAspectRatio', 'marker-end', 'text-anchor', 'dominant-baseline', 'transform', 'clip-path', 'mask', 'patternUnits', 'font-family', 'font-size', 'font-style', 'font-weight', 'width', 'height', 'fill', 'stroke', 'stroke-width', 'stroke-dasharray', 'x', 'y', 'x1', 'y1', 'x2', 'y2', 'cx', 'cy', 'r', 'points', 'd']
        });

        const svgWrapStyle = { ...style };
        delete svgWrapStyle.height;

        return (
            <div 
                className={`book-graphic-svg-wrap ${className || ''}`}
                style={{ width: '100%', maxWidth: `${maxW}px`, margin: '0 auto', display: 'flex', justifyContent: 'center', alignItems: 'center', ...svgWrapStyle }}
                dangerouslySetInnerHTML={{ __html: safeSvg }} 
            />
        );
    }

    if (!src || hasError) {
        return fallbackText ? <div className="glaf-img-fallback">{fallbackText}</div> : null;
    }

    const resolvedUrl = resolveAssetUrl(src, bookTitle);
    if (!resolvedUrl) return null;

    const imgStyle = { ...style };
    delete imgStyle.height;

    return (
        <img 
            src={resolvedUrl} 
            alt={alt || ""} 
            className={className} 
            decoding="async"
            style={{ width: 'auto', maxWidth: '100%', height: 'auto', display: 'block', margin: '0 auto', ...imgStyle }}
            onError={() => setHasError(true)}
        />
    );
};

export const renderBookBlock = (block, idx, actions) => {
    if (!block) return null;

    const style = resolveStyles(block);
    const bType = (typeof block.type === 'string' ? block.type : '') || 'paragraph';
    const bookTitle = actions?.bookTitle || block.bookTitle || '';
    const courseCode = actions?.courseCode || block.course_code || '';
    const prefix = resolveBookPrefix(courseCode, bookTitle, actions?.prefix || block.prefix);
    const effectiveBookTitle = bookTitle || (prefix === 'anthro' ? 'Anthropology' : '');
    const customClass = block.className || '';

    // Dynamic Class Synthesis: Base + Universal + Subject-Specific
    const subjectClass = prefix ? (prefix === 'logic' && (bType === 'header' || bType === 'sub-header') ? `${prefix}-sub-header` : `${prefix}-${bType}`) : '';
    const univClass = bType === 'paragraph' ? 'univ-p-block' : (bType === 'header' || bType.includes('head') ? 'univ-h-block' : '');
    const blockClass = `book-block type-${bType} ${univClass} ${subjectClass} ${customClass}`.trim();

        // 00. Logic & Critical Thinking Dedicated Primitives (LOCT 1011 / PHIL 1011)
    if (prefix === 'logic') {
        if (bType === 'logic-header') {
            return <div key={idx} className={`logic-running-header logic-header ${customClass}`} style={style} />;
        }

        if (bType === 'header' || bType === 'logic-section-header') {
            return (
                <div key={idx} className={`book-block type-header univ-h-block logic-sub-header level-1 ${customClass}`} style={style}>
                    <div className="book-block-body univ-h-block" style={{ fontWeight: 'bold' }}>
                        {formatText(block.body || block.text || block.title || '')}
                    </div>
                    {renderAIExtension(block, actions)}
                </div>
            );
        }

        if (bType === 'logic-footer') {
            const rawVal = block.val || block.page || '';
            const numMatch = String(rawVal).match(/\d+/);
            const num = numMatch ? parseInt(numMatch[0], 10) : null;
            const pageLabel = block.pageLabel || (num !== null ? (num <= 65 ? `Page ${num}` : `${num}`) : rawVal);
            return (
                <div key={idx} className={`book-footer univ-footer type-logic-footer logic-footer ${customClass}`} style={style}>
                    {block.authors && <span className="footer-authors logic-footer-authors">{formatText(block.authors)}</span>}
                    <span className="footer-page logic-footer-page">{formatText(String(pageLabel))}</span>
                </div>
            );
        }

        if (bType === 'title-page' || bType === 'logic-title-page') {
            return (
                <div key={idx} className={`logic-title-container ${customClass}`} style={style}>
                    {block.main && <div className="logic-title-main">{formatText(block.main)}</div>}
                    {block.sub && <div className="logic-title-sub">{formatText(block.sub)}</div>}
                    {block.contributors && (
                        <div className="logic-contributors">
                            {Array.isArray(block.contributors)
                                ? block.contributors.map((c, cI) => <div key={cI}>{formatText(c)}</div>)
                                : formatText(block.contributors)}
                        </div>
                    )}
                    {(block.date || block.location) && (
                        <div className="logic-title-date-block">
                            {block.date && <div>{formatText(block.date)}</div>}
                            {block.location && <div>{formatText(block.location)}</div>}
                        </div>
                    )}
                    {renderAIExtension(block, actions)}
                </div>
            );
        }

        if (bType === 'logic-activity') {
            return (
                <div key={idx} className={`logic-activity-box ${customClass}`} style={style}>
                    {(block.label || block.title) && (
                        <span className="logic-activity-label">{formatText(block.label || block.title)}</span>
                    )}
                    {block.body && <span>{formatText(block.body)}</span>}
                    {renderAIExtension(block, actions)}
                </div>
            );
        }

        if (bType === 'logic-note') {
            return (
                <div key={idx} className={`logic-note-box ${customClass}`} style={style}>
                    <span className="logic-note-label">{formatText(block.label || 'Note:')}</span>
                    <div className="logic-note-body">
                        {Array.isArray(block.lines)
                            ? block.lines.map((l, lI) => <div key={lI}>{formatText(l)}</div>)
                            : formatText(block.body || block.text || '')}
                    </div>
                    {renderAIExtension(block, actions)}
                </div>
            );
        }

        if (bType === 'logic-formula') {
            const rawBody = String(block.body || block.text || '');
            const hasRule = /-{4,}/.test(rawBody);
            if (hasRule) {
                const parts = rawBody.split(/-{4,}/);
                const preLines = parts[0].trim().split(/\n|(?<=\.)\s+/).map(s => s.trim()).filter(Boolean);
                const conLines = (parts[1] || '').trim().split(/\n|(?<=\.)\s+/).map(s => s.trim()).filter(Boolean);
                return (
                    <div key={idx} className={`logic-formula-box ${customClass}`} style={style}>
                        <div style={{ textAlign: 'left', display: 'inline-block' }}>
                            {preLines.map((l, lI) => <div key={`p-${lI}`}>{formatText(l)}</div>)}
                            <hr className="logic-argument-line" />
                            {conLines.map((l, lI) => <div key={`c-${lI}`}>{formatText(l)}</div>)}
                        </div>
                        {renderAIExtension(block, actions)}
                    </div>
                );
            }
            return (
                <div key={idx} className={`logic-formula-box ${customClass}`} style={style}>
                    {formatText(rawBody)}
                    {renderAIExtension(block, actions)}
                </div>
            );
        }

        if (bType === 'logic-quote') {
            return (
                <div key={idx} className={`logic-quote-block ${customClass}`} style={style}>
                    {formatText(block.body || block.text || '')}
                    {(block.author || block.citation) && (
                        <div style={{ textAlign: 'right', fontStyle: 'normal', marginTop: '4px' }}>
                            {formatText(block.author || block.citation)}
                        </div>
                    )}
                    {renderAIExtension(block, actions)}
                </div>
            );
        }

        if (bType === 'logic-example') {
            return (
                <div key={idx} className={`book-block type-logic-example ${customClass}`} style={style}>
                    <div>
                        <span className="logic-example-label">{formatText(block.label || block.title || 'Example:')}</span>
                    </div>
                    {Array.isArray(block.lines) ? (
                        <div className="logic-example-body">
                            {block.lines.map((l, lI) => <div key={lI}>{formatText(l)}</div>)}
                        </div>
                    ) : block.body ? (
                        <div className="logic-example-body">{formatText(block.body)}</div>
                    ) : null}
                    {renderAIExtension(block, actions)}
                </div>
            );
        }

        if (bType === 'logic-self-check') {
            const lineCount = block.lines !== undefined ? block.lines : 2;
            return (
                <div key={idx} className={`book-block type-logic-self-check ${customClass}`} style={style}>
                    <div className="logic-exercise-question">
                        {block.number !== undefined && <b>{formatText(String(block.number))}. </b>}
                        {formatText(block.question || block.body || '')}
                    </div>
                    {Array.from({ length: lineCount }).map((_, lIdx) => (
                        <div key={lIdx} className="logic-exercise-line" />
                    ))}
                    {renderAIExtension(block, actions)}
                </div>
            );
        }

        if (bType === 'logic-reference' || bType === 'reference') {
            return (
                <div key={idx} className={`logic-reference-item ${customClass}`} style={style}>
                    {formatText(block.body || block.text || '')}
                    {renderAIExtension(block, actions)}
                </div>
            );
        }

        if (bType === 'logic-footnote' || bType === 'footnote') {
            return (
                <div key={idx} className={`logic-footnote ${customClass}`} style={style}>
                    {block.number && <sup>{formatText(String(block.number))} </sup>}
                    {formatText(block.body || block.text || '')}
                </div>
            );
        }

        if (bType === 'bullet-list' && Array.isArray(block.items) && block.items.length >= 10 &&
            block.items.every(it => String(typeof it === 'object' && it !== null ? it.text : it).trim().length <= 24)) {
            return (
                <div key={idx} className={`logic-indicators-grid ${customClass}`} style={style}>
                    {block.items.map((item, bIdx) => (
                        <div key={bIdx}>{formatText(typeof item === 'object' && item !== null ? item.text : item)}</div>
                    ))}
                    {renderAIExtension(block, actions)}
                </div>
            );
        }
    }
    // 00. Logic & Critical Thinking Dedicated Primitives (LOCT 1011 / PHIL 1011)
    if (prefix === 'logic') {
        if (bType === 'logic-header') {
            return <div key={idx} className={`logic-header ${customClass}`} style={style} />;
        }

        if (bType === 'logic-footer') {
            const rawVal = block.val || block.page || '';
            const numMatch = String(rawVal).match(/\d+/);
            const num = numMatch ? parseInt(numMatch[0], 10) : null;
            const pageLabel = block.pageLabel || (num !== null ? (num <= 65 ? `Page ${num}` : `${num}`) : rawVal);
            return (
                <div key={idx} className={`book-footer univ-footer type-logic-footer logic-footer ${customClass}`} style={style}>
                    {block.authors && <span className="footer-authors logic-footer-authors">{formatText(block.authors)}</span>}
                    <span className="footer-page logic-footer-page">{formatText(String(pageLabel))}</span>
                </div>
            );
        }

        if (bType === 'title-page' || bType === 'logic-title-page') {
            return (
                <div key={idx} className={`logic-title-container ${customClass}`} style={style}>
                    {block.main && <div className="logic-title-main">{formatText(block.main)}</div>}
                    {block.sub && <div className="logic-title-sub">{formatText(block.sub)}</div>}
                    {block.contributors && (
                        <div className="logic-contributors">
                            {Array.isArray(block.contributors)
                                ? block.contributors.map((c, cI) => <div key={cI}>{formatText(c)}</div>)
                                : formatText(block.contributors)}
                        </div>
                    )}
                    {(block.date || block.location) && (
                        <div className="logic-title-date-block">
                            {block.date && <div>{formatText(block.date)}</div>}
                            {block.location && <div>{formatText(block.location)}</div>}
                        </div>
                    )}
                    {renderAIExtension(block, actions)}
                </div>
            );
        }

        if (bType === 'logic-activity') {
            return (
                <div key={idx} className={`logic-activity-box ${customClass}`} style={style}>
                    {(block.label || block.title) && (
                        <span className="logic-activity-label">{formatText(block.label || block.title)}</span>
                    )}
                    {block.body && <span>{formatText(block.body)}</span>}
                    {renderAIExtension(block, actions)}
                </div>
            );
        }

        if (bType === 'logic-note') {
            return (
                <div key={idx} className={`logic-note-box ${customClass}`} style={style}>
                    <span className="logic-note-label">{formatText(block.label || 'Note:')}</span>
                    <div className="logic-note-body">
                        {Array.isArray(block.lines)
                            ? block.lines.map((l, lI) => <div key={lI}>{formatText(l)}</div>)
                            : formatText(block.body || block.text || '')}
                    </div>
                    {renderAIExtension(block, actions)}
                </div>
            );
        }

        if (bType === 'logic-formula') {
            const rawBody = String(block.body || block.text || '');
            const hasRule = /-{4,}/.test(rawBody);
            if (hasRule) {
                const parts = rawBody.split(/-{4,}/);
                const preLines = parts[0].trim().split(/\n|(?<=\.)\s+/).map(s => s.trim()).filter(Boolean);
                const conLines = (parts[1] || '').trim().split(/\n|(?<=\.)\s+/).map(s => s.trim()).filter(Boolean);
                return (
                    <div key={idx} className={`logic-formula-box ${customClass}`} style={style}>
                        <div style={{ textAlign: 'left', display: 'inline-block' }}>
                            {preLines.map((l, lI) => <div key={`p-${lI}`}>{formatText(l)}</div>)}
                            <hr className="logic-argument-line" />
                            {conLines.map((l, lI) => <div key={`c-${lI}`}>{formatText(l)}</div>)}
                        </div>
                        {renderAIExtension(block, actions)}
                    </div>
                );
            }
            return (
                <div key={idx} className={`logic-formula-box ${customClass}`} style={style}>
                    {formatText(rawBody)}
                    {renderAIExtension(block, actions)}
                </div>
            );
        }

        if (bType === 'logic-quote') {
            return (
                <div key={idx} className={`logic-quote-block ${customClass}`} style={style}>
                    {formatText(block.body || block.text || '')}
                    {(block.author || block.citation) && (
                        <div style={{ textAlign: 'right', fontStyle: 'normal', marginTop: '4px' }}>
                            {formatText(block.author || block.citation)}
                        </div>
                    )}
                    {renderAIExtension(block, actions)}
                </div>
            );
        }

        if (bType === 'logic-examples-pair' || bType === 'examples-pair') {
            return (
                <div key={idx} className={`logic-examples-pair ${customClass}`} style={style}>
                    {(block.columns || block.examples || []).map((col, cIdx) => (
                        <div key={cIdx} className="logic-examples-col">
                            {col.label && <span className="logic-example-label">{formatText(col.label)}</span>}
                            {col.premises && Array.isArray(col.premises) && (
                                <div className="book-argument-block logic-argument-block">
                                    {col.premises.map((p, pI) => <div key={pI} className="book-argument-premise logic-argument-premise">{formatText(p)}</div>)}
                                    <hr className="book-argument-line logic-argument-line" />
                                    {col.conclusion && <div className="book-argument-conclusion logic-argument-conclusion">{formatText(col.conclusion)}</div>}
                                </div>
                            )}
                            {col.lines && Array.isArray(col.lines) && (
                                <div className="logic-example-body">
                                    {col.lines.map((l, lI) => <div key={lI}>{formatText(l)}</div>)}
                                </div>
                            )}
                            {col.body && <div className="logic-example-body">{formatText(col.body)}</div>}
                        </div>
                    ))}
                    {renderAIExtension(block, actions)}
                </div>
            );
        }

        if (bType === 'logic-example') {
            return (
                <div key={idx} className={`book-block type-logic-example ${customClass}`} style={style}>
                    <div>
                        <span className="logic-example-label">{formatText(block.label || block.title || 'Example:')}</span>
                    </div>
                    {Array.isArray(block.lines) ? (
                        <div className="logic-example-body">
                            {block.lines.map((l, lI) => <div key={lI}>{formatText(l)}</div>)}
                        </div>
                    ) : block.body ? (
                        <div className="logic-example-body">{formatText(block.body)}</div>
                    ) : null}
                    {renderAIExtension(block, actions)}
                </div>
            );
        }

        if (bType === 'logic-self-check') {
            const lineCount = block.lines !== undefined ? block.lines : 2;
            return (
                <div key={idx} className={`book-block type-logic-self-check ${customClass}`} style={style}>
                    <div className="logic-exercise-question">
                        {block.number !== undefined && <b>{formatText(String(block.number))}. </b>}
                        {formatText(block.question || block.body || '')}
                    </div>
                    {Array.from({ length: lineCount }).map((_, lIdx) => (
                        <div key={lIdx} className="logic-exercise-line" />
                    ))}
                    {renderAIExtension(block, actions)}
                </div>
            );
        }

        if (bType === 'logic-reference' || bType === 'reference') {
            return (
                <div key={idx} className={`logic-reference-item ${customClass}`} style={style}>
                    {formatText(block.body || block.text || '')}
                    {renderAIExtension(block, actions)}
                </div>
            );
        }

        if (bType === 'logic-footnote' || bType === 'footnote') {
            return (
                <div key={idx} className={`logic-footnote ${customClass}`} style={style}>
                    {block.number && <sup>{formatText(String(block.number))} </sup>}
                    {formatText(block.body || block.text || '')}
                </div>
            );
        }

        if (bType === 'bullet-list' && Array.isArray(block.items) && block.items.length >= 10 &&
            block.items.every(it => String(typeof it === 'object' && it !== null ? it.text : it).trim().length <= 24)) {
            return (
                <div key={idx} className={`logic-indicators-grid ${customClass}`} style={style}>
                    {block.items.map((item, bIdx) => (
                        <div key={bIdx}>{formatText(typeof item === 'object' && item !== null ? item.text : item)}</div>
                    ))}
                    {renderAIExtension(block, actions)}
                </div>
            );
        }
    }
    // 00b. Global Affairs Dedicated Primitives (GLAF---- / GLTR 1012)
    if (prefix === 'glaf') {
        const glafBulletMap = {
            'hand': '☞',
            'arrow': '➢',
            'arrow-alt': '➢',
            'check': '✓',
            'check-alt': '✓',
            'diamond': '❖',
            'diamond-alt': '❖',
            'dot': '•',
            'dot-alt': '•',
            'star': '✦',
            'default': '•'
        };

        if (bType === 'glaf-header' || bType === 'glaf-running-header') {
            return (
                <div key={idx} className={`glaf-running-header ${customClass}`} style={style}>
                    {formatText(block.title || block.body || 'Global Affairs Module')}
                </div>
            );
        }

        if (bType === 'glaf-cover' || bType === 'cover') {
            let authorsNode = null;
            if (Array.isArray(block.authors) && block.authors.length > 0) {
                const firstAuthor = String(block.authors[0]);
                const hasPrepared = /^prepared by/i.test(firstAuthor.trim());
                const firstLine = hasPrepared ? firstAuthor : `Prepared by: ${firstAuthor}`;
                authorsNode = (
                    <div className="glaf-cover-authors">
                        <div>{formatText(firstLine)}</div>
                        {block.authors.slice(1).map((a, aIdx) => <div key={aIdx}>{formatText(a)}</div>)}
                    </div>
                );
            } else if (block.authors) {
                authorsNode = <div className="glaf-cover-authors">{formatText(block.authors)}</div>;
            }

            return (
                <div key={idx} className={`glaf-cover-container ${customClass}`} style={style}>
                    <div className="glaf-cover-top">
                        <div>{formatText(block.institution || 'Ministry of Science and Higher Education (MoSHE)')}</div>
                        <div className="glaf-cover-sub">{formatText(block.subtitle || 'Common Course Teaching Module')}</div>
                        <div className="glaf-cover-title">{formatText(block.title || 'Course Title: Global Affairs')}</div>
                        <div className="glaf-cover-code">{formatText(block.code || 'Course Code: GLAF----')}</div>
                    </div>
                    {authorsNode}
                    <div className="glaf-cover-location">
                        <div>{formatText(block.location || 'Addis Ababa, Ethiopia')}</div>
                        <div>{formatText(block.date || 'September 2019')}</div>
                    </div>
                    {renderAIExtension(block, actions)}
                </div>
            );
        }

        if (bType === 'glaf-chapter-header' || bType === 'chapter-header') {
            const rawTitle = String(block.title || block.body || '');
            const chapPrefix = (block.number && !/^chapter/i.test(rawTitle.trim())) ? `Chapter ${block.number}: ` : '';
            return (
                <div key={idx} className={`glaf-chapter-title ${customClass}`} style={style}>
                    {formatText(chapPrefix + rawTitle)}
                    {renderAIExtension(block, actions)}
                </div>
            );
        }

        if (bType === 'glaf-sub-header' || bType === 'sub-header' || bType === 'header') {
            const rawText = String(block.body || block.title || block.text || '').trim();
            const isNumbered = /^\d+(?:\s*\.\s*\d+)*\.?\s*/.test(rawText) || /^chapter\b/i.test(rawText);
            const isSectionKeyword = /^(module\s+introduction|introduction|course\s+objectives|objectives:?|summary|self[-\s]?check\s+(?:exercise|questions)|references)$/i.test(rawText);
            let level = block.level || 1;
            if (block.italic || level === 3) {
                level = 3;
            } else if (!isNumbered && !isSectionKeyword) {
                level = 4;
            }
            return (
                <div key={idx} className={`glaf-sub-header level-${level} ${customClass}`} style={style}>
                    {formatText(rawText)}
                    {renderAIExtension(block, actions)}
                </div>
            );
        }

        if (bType === 'paragraph') {
            return (
                <div key={idx} className={`book-block type-paragraph univ-p-block ${customClass}`} style={style}>
                    {formatText(block.body || block.text || '')}
                    {renderAIExtension(block, actions)}
                </div>
            );
        }

        if (bType === 'glaf-brainstorm' || bType === 'brainstorming-box') {
            const boxStyle = { ...style };
            if (block.bg) boxStyle.backgroundColor = block.bg;
            if (block.borderColor) boxStyle.borderColor = block.borderColor;
            const bChar = glafBulletMap[block.bullet] || '☞';

            return (
                <div key={idx} className={`glaf-brainstorm-box ${customClass}`} style={boxStyle}>
                    <span className="glaf-brainstorm-title">{formatText(block.title || block.label || 'Brainstorming Question:')}</span>
                    {block.body && <div>{formatText(block.body)}</div>}
                    {Array.isArray(block.items) && block.items.map((it, iIdx) => (
                        <div key={iIdx} className="glaf-bullet-item">
                            <div className="glaf-bullet-char">{bChar}</div>
                            <div>{formatText(typeof it === 'object' && it !== null ? it.text : it)}</div>
                        </div>
                    ))}
                    {renderAIExtension(block, actions)}
                </div>
            );
        }

        if (bType === 'glaf-activity' || bType === 'activity-box' || bType === 'activity') {
            const boxStyle = { ...style };
            if (block.bg) boxStyle.backgroundColor = block.bg;
            if (block.borderColor) boxStyle.borderColor = block.borderColor;
            const bChar = glafBulletMap[block.bullet] || '☞';

            return (
                <div key={idx} className={`glaf-activity-box ${customClass}`} style={boxStyle}>
                    <span className="glaf-activity-tag">{formatText(block.label || block.title || 'Activity:')}</span>
                    {block.body && <div>{formatText(block.body)}</div>}
                    {Array.isArray(block.items) && block.items.map((it, iIdx) => (
                        <div key={iIdx} className="glaf-bullet-item">
                            <div className="glaf-bullet-char">{bChar}</div>
                            <div>{formatText(typeof it === 'object' && it !== null ? it.text : it)}</div>
                        </div>
                    ))}
                    {renderAIExtension(block, actions)}
                </div>
            );
        }

        if (bType === 'glaf-box' || bType === 'glaf-key-concepts' || bType === 'key-concepts') {
            let themeClass = '';
            if (block.theme === 'peach') themeClass = 'peach-theme';
            else if (block.theme === 'wto' || (block.title && block.title.includes('WTO'))) themeClass = 'wto-box';
            else if (block.theme === 'wb' || (block.title && block.title.includes('WB'))) themeClass = 'wb-box';
            else if (block.theme === 'imf' || (block.title && block.title.includes('IMF'))) themeClass = 'imf-box';

            const boxStyle = { ...style };
            if (block.bg) boxStyle.backgroundColor = block.bg;
            if (block.borderColor) boxStyle.borderColor = block.borderColor;
            const defaultChar = (bType === 'glaf-key-concepts' || bType === 'key-concepts') ? '☞' : '•';
            const bChar = block.bullet ? (glafBulletMap[block.bullet] || defaultChar) : defaultChar;

            return (
                <div key={idx} className={`glaf-box ${themeClass} ${customClass}`} style={boxStyle}>
                    {block.title && <span className="glaf-box-title">{formatText(block.title)}</span>}
                    {block.body && <div>{formatText(block.body)}</div>}
                    {Array.isArray(block.items) && block.items.map((it, iIdx) => (
                        <div key={iIdx} className="glaf-bullet-item">
                            <div className="glaf-bullet-char">{bChar}</div>
                            <div>{formatText(typeof it === 'object' && it !== null ? it.text : it)}</div>
                        </div>
                    ))}
                    {renderAIExtension(block, actions)}
                </div>
            );
        }

        if (bType === 'glaf-trio' || bType === 'trio-portraits') {
            const list = block.portraits || block.images || [];
            return (
                <div key={idx} className={`glaf-trio-portraits ${customClass}`} style={style}>
                    {list.map((p, pIdx) => {
                        const labelTxt = p.name || p.label || p.caption || '';
                        return (
                            <div key={pIdx} className="glaf-trio-item">
                                <DynamicImage 
                                    src={p.url || p.src} 
                                    alt={labelTxt} 
                                    bookTitle={effectiveBookTitle}
                                    fallbackText={`[Portrait: ${labelTxt || 'Image'}]`}
                                />
                                {(p.showLabel || (bType === 'trio-portraits' && p.caption)) && labelTxt && (
                                    <div className="glaf-trio-label">{formatText(labelTxt)}</div>
                                )}
                            </div>
                        );
                    })}
                    {renderAIExtension(block, actions)}
                </div>
            );
        }

        if (bType === 'glaf-bullet-list' || bType === 'bullet-list') {
            const bChar = glafBulletMap[block.bullet] || glafBulletMap['default'];
            return (
                <div key={idx} className={customClass} style={style}>
                    {(block.items || []).map((it, bIdx) => (
                        <div key={bIdx} className="glaf-bullet-item">
                            <div className="glaf-bullet-char">{bChar}</div>
                            <div>{formatText(typeof it === 'object' && it !== null ? it.text : it)}</div>
                        </div>
                    ))}
                    {renderAIExtension(block, actions)}
                </div>
            );
        }

        if (bType === 'numbered-list' || bType === 'ordered-list') {
            return (
                <div key={idx} className={`univ-list-block ${customClass}`} style={style}>
                    <ol style={{ paddingLeft: '25px', margin: '10px 0' }}>
                        {(block.items || block.points || []).map((li, lIdx) => (
                            <li key={lIdx} style={{ marginBottom: '6px', textAlign: 'justify', fontSize: '15px', lineHeight: '1.55' }}>
                                {formatText(typeof li === 'object' && li !== null ? li.text : li)}
                            </li>
                        ))}
                    </ol>
                    {renderAIExtension(block, actions)}
                </div>
            );
        }

        if (bType === 'glaf-figure' || bType === 'figure' || bType === 'graphic' || bType.includes('image') || block.url || block.src || block.imageUrl || block.img || block.svgCode) {
            const imgUrl = block.url || block.src || block.imageUrl || block.img;
            const captionText = block.caption || block.title || '';
            const figStyle = { ...style };
            delete figStyle.height;
            return (
                <div key={idx} className={`glaf-figure ${customClass}`} style={figStyle}>
                    <DynamicImage 
                        src={imgUrl} 
                        svgCode={block.svgCode} 
                        alt={captionText} 
                        bookTitle={effectiveBookTitle}
                        fallbackText={`[Figure unavailable${captionText ? `: ${captionText}` : ''}]`}
                    />
                    {captionText && <div className="glaf-figure-caption">{formatText(captionText)}</div>}
                    {block.source && <div className="glaf-table-source">{formatText(block.source)}</div>}
                    {renderAIExtension(block, actions)}
                </div>
            );
        }

        if (bType === 'glaf-table' || bType === 'table' || (block.rows && Array.isArray(block.rows))) {
            const shadedClass = block.shaded ? 'shaded' : '';
            return (
                <div key={idx} className={customClass} style={style}>
                    {block.title && <div style={{ fontWeight: 'bold', marginBottom: '6px' }}>{formatText(block.title)}</div>}
                    <table className={`glaf-table ${shadedClass} ${block.tableClass || ''}`}>
                        <tbody>
                            {(block.rows || []).map((row, rIdx) => (
                                <tr key={rIdx}>
                                    {Array.isArray(row) && row.map((cell, cIdx) => {
                                        const isHeader = (rIdx === 0 && block.headerStyle === true);
                                        const Tag = isHeader ? 'th' : 'td';
                                        const cellContent = typeof cell === 'object' && cell !== null ? cell.text : cell;
                                        const cellStyle = typeof cell === 'object' && cell !== null ? {
                                            backgroundColor: cell.bg || undefined,
                                            color: cell.color || undefined,
                                            textAlign: cell.align || undefined,
                                            fontWeight: cell.bold ? 'bold' : undefined,
                                            fontStyle: cell.italic ? 'italic' : undefined
                                        } : {};
                                        return (
                                            <Tag key={cIdx} colSpan={cell?.colSpan} rowSpan={cell?.rowSpan} style={cellStyle}>
                                                {formatText(cellContent)}
                                            </Tag>
                                        );
                                    })}
                                </tr>
                            ))}
                        </tbody>
                    </table>
                    {block.caption && <div className="glaf-table-caption">{formatText(block.caption)}</div>}
                    {block.source && <div className="glaf-table-source">{formatText(block.source)}</div>}
                    {renderAIExtension(block, actions)}
                </div>
            );
        }

        if (bType === 'glaf-toc' || bType === 'toc' || (block.entries && Array.isArray(block.entries))) {
            const entries = block.entries || block.items || [];
            return (
                <div key={idx} className={`glaf-toc-container ${customClass}`} style={style}>
                    {(block.showHeader || block.leftHeader || block.rightHeader) && (
                        <div className="glaf-toc-header-row">
                            <span>{formatText(block.leftHeader || 'Contents')}</span>
                            <span className="glaf-toc-header-dots"></span>
                            <span>{formatText(block.rightHeader || 'Page')}</span>
                        </div>
                    )}
                    {entries.map((entry, eIdx) => {
                        const text = typeof entry === 'string' ? entry : (entry.text || entry.label || entry.title || '');
                        const pg = typeof entry === 'object' && entry !== null ? (entry.page || '') : '';
                        if (eIdx === 0 && /^contents$/i.test(String(text).trim()) && !block.showHeader) {
                            return (
                                <div key={eIdx} className="glaf-toc-header-row">
                                    <span>{formatText(text)}</span>
                                    <span className="glaf-toc-header-dots"></span>
                                    <span>{formatText(pg || 'Page')}</span>
                                </div>
                            );
                        }
                        const lvl = typeof entry === 'object' && entry !== null ? (entry.level || 0) : 0;
                        return (
                            <div key={eIdx} className={`glaf-toc-item glaf-toc-level-${lvl}`}>
                                <span className="glaf-toc-text">{formatText(text)}</span>
                                <span className="glaf-toc-dots"></span>
                                <span className="glaf-toc-page">{pg}</span>
                            </div>
                        );
                    })}
                    {renderAIExtension(block, actions)}
                </div>
            );
        }

        if (bType === 'glaf-exercise' || bType === 'glaf-mcq' || bType === 'self-check') {
            let qNum = 0;
            return (
                <div key={idx} className={`glaf-exercise-box ${customClass}`} style={style}>
                    {block.title !== false && (
                        <div className="glaf-exercise-header">{formatText(block.title || 'Self-Check Exercise')}</div>
                    )}
                    {block.subHeader && (
                        <div className="glaf-exercise-sub">{formatText(block.subHeader)}</div>
                    )}
                    {Array.isArray(block.questions) && block.questions.map((q, qIdx) => {
                        const qText = typeof q === 'string' ? q : (q?.text || q?.question || '');
                        const trimmed = qText.trim();
                        if (/^HEADER\s*:/i.test(trimmed)) {
                            const headerText = trimmed.replace(/^HEADER\s*:\s*/i, '');
                            return <div key={qIdx} className="glaf-exercise-sub">{formatText(headerText)}</div>;
                        }
                        qNum++;
                        const hasManualNum = /^\d+[\.\)]/.test(trimmed);
                        const numChar = block.parenNum ? ')' : '.';
                        const prefixTxt = (block.numbered !== false && !hasManualNum) ? `${qNum}${numChar} ` : '';
                        return (
                            <div key={qIdx} className="glaf-mcq-item">
                                {prefixTxt}{formatText(qText)}
                                {typeof q === 'object' && Array.isArray(q.options) && (
                                    <div className="glaf-mcq-options">
                                        {q.options.map((opt, oIdx) => <div key={oIdx}>{formatText(opt)}</div>)}
                                    </div>
                                )}
                                {typeof q === 'object' && Array.isArray(q.subItems) && (
                                    <div style={{ marginTop: '4px' }}>
                                        {q.subItems.map((sub, sIdx) => (
                                            <div key={sIdx} className="glaf-bullet-item">
                                                <div className="glaf-bullet-char">☞</div>
                                                <div>{formatText(sub)}</div>
                                            </div>
                                        ))}
                                    </div>
                                )}
                            </div>
                        );
                    })}
                    {renderAIExtension(block, actions)}
                </div>
            );
        }

        if (bType === 'glaf-reference' || bType === 'reference-item' || bType === 'reference') {
            return (
                <div key={idx} className={`glaf-reference-item ${customClass}`} style={style}>
                    {formatText(block.body || block.text || '')}
                    {renderAIExtension(block, actions)}
                </div>
            );
        }

        if (bType === 'glaf-footer' || bType === 'footer') {
            return (
                <div key={idx} className={`book-footer univ-footer glaf-footer ${customClass}`} style={style}>
                    <span className="footer-page">{formatText(block.val || block.page || '')}</span>
                </div>
            );
        }
    }
// 0. Universal Unit & Chapter Headers for All Subjects
    const isUnitOrChapter = 
        (bType.includes('unit') && !bType.includes('outcomes') && !bType.includes('summary')) || 
        (bType.includes('chapter') && !bType.includes('outcomes') && !bType.includes('summary')) || 
        bType === 'title-page' ||
        (block.number && (block.title || bType === 'header' || bType.includes('head'))) ||
        (bType !== 'paragraph' && typeof block.body === 'string' && /^(chapter|unit)\s+([0-9]+|[a-z]+)\b/i.test(block.body.trim()));

    if (isUnitOrChapter) {
        const rawNum = String(block.number || block.label || '').trim();
        const isSubSection = /^\d+(\.\d+)+$/.test(rawNum);
        
        let formattedLabel = rawNum;
        if (!isSubSection && rawNum) {
            const hasPrefix = /^(unit|chapter|part|module)\b/i.test(rawNum);
            if (!hasPrefix) {
                // Deduce whether this subject is divided into Units or Chapters
                const usesUnit = ['anthro', 'history', 'snie', 'mced'].includes(prefix) || bType.includes('unit');
                const term = usesUnit ? 'Unit' : 'Chapter';
                formattedLabel = `${term} ${rawNum}`;
            }
        }

        const mainTitle = block.title || (isSubSection ? '' : block.body) || block.main || '';
        const isChapter = bType.includes('chapter');

        return (
            <div 
                key={idx} 
                className={`book-block type-unit-header type-chapter-header chapter-header ${prefix ? (isChapter ? `${prefix}-chapter-header` : `${prefix}-unit-header`) : ''} ${customClass}`} 
                style={style}
            >
                {formattedLabel && (
                    <div className={`book-block-label chapter-number ${prefix ? `${prefix}-unit-label ${prefix}-chapter-num` : ''}`}>
                        {formatText(formattedLabel)}
                    </div>
                )}
                {mainTitle && (
                    <h1 className={`book-block-title chapter-title ${prefix ? `${prefix}-unit-title ${prefix}-chapter-title` : ''}`}>
                        {formatText(mainTitle)}
                    </h1>
                )}
                {block.hours && (
                    <div className={`book-block-hours ${prefix ? `${prefix}-unit-hours` : ''}`}>
                        {formatText(block.hours)}
                    </div>
                )}
                {block.sub && (
                    <div className={`book-block-sub ${prefix ? `${prefix}-unit-sub ${prefix}-sub-header` : ''} ${block.level ? `level-${block.level}` : ''}`}>
                        {formatText(block.sub)}
                    </div>
                )}
                {renderAIExtension(block, actions)}
            </div>
        );
    }

    // 0b. Cover Pages & Sophisticated Title Layouts
    if (bType === 'cover' || bType.includes('-cover')) {
        let coverInner;

        if (prefix === 'math') {
            return (
                <div key={idx} className={`book-cover-container ${prefix}-cover-container ${block.socialTheme ? 'social-theme' : ''} ${customClass}`} style={style}>
                    {block.topTitle && <div className={`${prefix}-cover-top`}>{formatText(block.topTitle)}</div>}
                    <div className={`${prefix}-cover-main`}>
                        {block.title && <h1 className={`${prefix}-cover-title`}>{formatText(block.title)}</h1>}
                        {block.prepared && <div className={`${prefix}-cover-prepared`}>{formatText(block.prepared)}</div>}
                        {block.authors && <div className={`${prefix}-cover-authors`}>{formatText(block.authors)}</div>}
                        {block.moshe && <div className={`${prefix}-cover-moshe`}>{formatText(block.moshe)}</div>}
                    </div>
                    <div className={`${prefix}-cover-grid`}>
                        <div className={`${prefix}-cover-maroon`}></div>
                        <div className={`${prefix}-cover-teal`}></div>
                    </div>
                    {block.bottomTitle && <div className={`${prefix}-cover-bottom`}>{formatText(block.bottomTitle)}</div>}
                    {renderAIExtension(block, actions)}
                </div>
            );
        }

        coverInner = (
            <>
                {block.topTitle && <div className={`${prefix}-cover-top`}>{formatText(block.topTitle)}</div>}
                {block.logos && (
                    <div className={`${prefix}-cover-logos`}>
                        {block.logos.map((l, i) => <DynamicImage key={i} src={l.src} alt="Logo" bookTitle={bookTitle} />)}
                    </div>
                )}
                {block.title && <h1 className={`${prefix}-cover-title`}>{formatText(block.title)}</h1>}
                {block.subtitle && <h2 className={`${prefix}-cover-subtitle`}>{formatText(block.subtitle)}</h2>}
                {block.code && <div className={`${prefix}-cover-code`}>{formatText(block.code)}</div>}
                {block.institution && <div className={`${prefix}-cover-institution`}>{formatText(block.institution)}</div>}

                {prefix === 'mced' && block.authorGrid ? (
                    <table className={`${prefix}-cover-author-grid`}>
                        <tbody>
                            {block.authorGrid.map((r, rI) => (
                                <tr key={rI}>
                                    <td className="author-name">{formatText(r.name)}</td>
                                    <td className="author-title">{formatText(r.title)}</td>
                                    <td className="author-inst">{formatText(r.inst)}</td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                ) : prefix === 'psych' && block.contributorsList ? (
                    <div className={`${prefix}-cover-contributors`}>
                        {block.contributorsList.map((c, cI) => (
                            <div key={cI} className="contributor-item">
                                <span className="contributor-name">{formatText(c.name)}</span>
                                <span className="contributor-detail">{formatText(c.detail)}</span>
                            </div>
                        ))}
                    </div>
                ) : (
                    block.authors && <div className={`${prefix}-cover-authors ${prefix}-cover-authors-box`}>
                        {block.authorsTitle && <span className={`${prefix}-cover-authors-title`}>{formatText(block.authorsTitle)}</span>}
                        {Array.isArray(block.authors) ? (
                            <ul className={`${prefix}-cover-authors-list`}>
                                {block.authors.map((a, i) => <li key={i}>{formatText(a)}</li>)}
                            </ul>
                        ) : (
                            formatText(block.authors)
                        )}
                    </div>
                )}

                {block.overview && <div className={`${prefix}-cover-overview`}>{formatText(block.overview)}</div>}
                {block.credits && <div className={`${prefix}-cover-credits`} dangerouslySetInnerHTML={{__html: DOMPurify.sanitize(block.credits)}} />}
                {block.location && <div className={`${prefix}-cover-location`}>{formatText(block.location)}</div>}
                {block.date && <div className={`${prefix}-cover-date`}>{formatText(block.date)}</div>}
                {renderAIExtension(block, actions)}
            </>
        );

        return (
            <div key={idx} className={`book-cover-container ${prefix}-cover-container ${customClass}`} style={style}>
                {prefix === 'history' ? (
                    <div className={`${prefix}-cover-frame`}>
                        <div className={`${prefix}-bolt`} style={{top: -10, left: -10}}></div>
                        <div className={`${prefix}-bolt`} style={{top: -10, right: -10}}></div>
                        <div className={`${prefix}-bolt`} style={{bottom: -10, left: -10}}></div>
                        <div className={`${prefix}-bolt`} style={{bottom: -10, right: -10}}></div>
                        {coverInner}
                    </div>
                ) : coverInner}
            </div>
        );
    }

    // 0c. Bespoke STEM & Analytical Blocks
    if (bType === 'equation-row' || block.equationRow) {
        return (
            <div key={idx} className={`book-equation-row ${prefix ? `${prefix}-equation-row` : ''} ${customClass}`} style={style}>
                <div className={`book-eq-body ${prefix ? `${prefix}-eq-body` : ''}`}>{formatText(block.body || block.text)}</div>
                {block.num && <div className={`book-eq-num ${prefix ? `${prefix}-eq-num` : ''}`}>({block.num})</div>}
            </div>
        );
    }

    if (bType === 'factor-chain' && prefix === 'chem') {
        return (
            <div key={idx} className="chem-factor-chain">
                {block.chain.map((item, i) => (
                    <span key={i} className={item.op ? 'chem-factor-op' : 'chem-factor-term'}>{formatText(item.text || item)}</span>
                ))}
            </div>
        );
    }

    if (bType === 'orbital-diagram' && prefix === 'chem') {
        return (
            <div key={idx} className="chem-orbital-diagram">
                {block.symbol && <div className="chem-orbital-symbol">{formatText(block.symbol)}</div>}
                {block.groups?.map((g, i) => (
                    <div key={i} className="chem-orbital-group">
                        <div className="chem-orbital-boxes">
                            {g.boxes?.map((b, bi) => <div key={bi} className="chem-orbital-box">{formatText(b)}</div>)}
                        </div>
                        {g.label && <div className="chem-orbital-label">{formatText(g.label)}</div>}
                    </div>
                ))}
            </div>
        );
    }

    if (bType === 'ansoff-matrix' && prefix === 'entre') {
        return (
            <div key={idx} className="entre-ansoff-matrix">
                {block.quadrants?.map((q, i) => (
                    <div key={i} className="entre-ansoff-quadrant">
                        <div className="entre-label-axis">{formatText(q.label)}</div>
                        <div>{formatText(q.text)}</div>
                    </div>
                ))}
            </div>
        );
    }

    if (bType === 'form-row' && prefix === 'entre') {
        return (
            <div key={idx} className="entre-form-row">
                <span className="entre-form-label">{formatText(block.label)}</span>
                <span className="entre-form-line"></span>
            </div>
        );
    }

    if (bType === 'trio-portraits' && prefix === 'glaf') {
        return (
            <div key={idx} className="glaf-trio-portraits">
                {block.images?.map((img, i) => (
                    <div key={i} className="glaf-trio-item">
                        <DynamicImage src={img.src} alt={img.caption} bookTitle={bookTitle} />
                        {img.caption && <div>{formatText(img.caption)}</div>}
                    </div>
                ))}
            </div>
        );
    }

    // 1. Spacers & Dividers
    if (bType === 'spacer') {
        return <div key={idx} className={blockClass} style={{ height: block.height || '20px', flexGrow: block.flex || 0, ...style }} />;
    }

    if (bType === 'divider' || bType.includes('line') || bType === 'hr') {
        return <hr key={idx} className={`book-divider type-${bType} ${customClass}`} style={style} />;
    }

    // 2. Media, Figures & Graphics (Zero phantom fetches - only runs on real URLs or SVGs)
    if (block.url || block.src || block.imageUrl || block.img || block.svgCode || bType === 'graphic' || bType === 'figure' || bType.includes('image')) {
        const imgUrl = block.url || block.src || block.imageUrl || block.img;
        const captionText = block.caption || block.title || '';
        const containerStyle = { ...style };
        delete containerStyle.height;

        return (
            <div key={idx} className={`book-graphic-container univ-graphic-container type-${bType} ${prefix ? `${prefix}-figure ${prefix}-${bType}` : ''} ${customClass}`} style={containerStyle}>
                <DynamicImage 
                    src={imgUrl} 
                    svgCode={block.svgCode} 
                    alt={captionText || ""} 
                    className="book-graphic-img" 
                    bookTitle={bookTitle} 
                />
                {captionText && (
                    <div className={`book-graphic-caption univ-graphic-caption ${prefix ? `${prefix}-figure-caption` : ''}`}>
                        {formatText(captionText)}
                    </div>
                )}
                {block.source && (
                    <div className={`book-graphic-source ${prefix ? `${prefix}-source-line` : ''}`}>
                        {formatText(block.source)}
                    </div>
                )}
                {renderAIExtension(block, actions)}
            </div>
        );
    }

    // 3. Tables Matrix
    if (block.rows && Array.isArray(block.rows)) {
        return (
            <div key={idx} className={`book-table-wrapper type-${bType} ${customClass}`} style={style}>
                {block.title && (
                    <div className={`book-table-title ${prefix ? `${prefix}-table-caption` : ''}`}>
                        {formatText(block.title)}
                    </div>
                )}
                <table className={`book-table univ-table ${prefix ? `${prefix}-table ${prefix}-${bType}` : ''} ${customClass}`}>
                    <tbody>
                        {block.rows.map((row, rIdx) => (
                            <tr key={rIdx}>
                                {Array.isArray(row) && row.map((cell, cIdx) => {
                                    const isHeader = (rIdx === 0 && block.headerStyle !== false);
                                    const Tag = isHeader ? 'th' : 'td';
                                    const cellContent = typeof cell === 'object' && cell !== null ? cell.text : cell;
                                    const cellStyle = typeof cell === 'object' && cell !== null ? {
                                        backgroundColor: cell.bg || undefined,
                                        color: cell.color || undefined,
                                        textAlign: cell.align || undefined,
                                        fontWeight: cell.bold ? 'bold' : undefined,
                                        fontStyle: cell.italic ? 'italic' : undefined
                                    } : {};
                                    return (
                                        <Tag key={cIdx} colSpan={cell?.colSpan} rowSpan={cell?.rowSpan} style={cellStyle}>
                                            {formatText(cellContent)}
                                        </Tag>
                                    );
                                })}
                            </tr>
                        ))}
                    </tbody>
                </table>
                {renderAIExtension(block, actions)}
            </div>
        );
    }

    // 4. Lists & Iterables (Strict text/Unicode bullets, Callout/Reflection/Outcomes boxes)
    if (block.items && Array.isArray(block.items)) {
        const bChar = bulletCharMap[block.bullet] || bulletCharMap['default'];
        const explicitBulletImg = block.bulletImg || block.bulletUrl || null;
        const explicitIcon = block.iconUrl || block.icon || null;
        
        const anthroBulletMap = {
            'arrow': 'bullet-swirl.png',
            'diamond': 'bullet-spark.png',
            'check': 'bullet-check.png'
        };
        const bulletKey = block.bullet || (prefix === 'anthro' && bType === 'unit-outcomes' ? 'arrow' : null);
        const resolvedBulletImg = explicitBulletImg || (prefix === 'anthro' && bulletKey ? anthroBulletMap[bulletKey] : null);

        const isBox = bType.includes('box') || bType.includes('outcomes') || bType.includes('objective') || bType.includes('review') || bType.includes('callout') || bType.includes('prompt') || bType.includes('summary') || bType.includes('reflection') || bType.includes('activity');
        const baseBType = bType.replace(/-box$/, '');
        const coreBType = baseBType.replace(/^unit-/, '').replace(/^chapter-/, '');
        const boxClass = isBox ? (prefix ? `${prefix}-${bType} ${prefix}-${baseBType}-box ${prefix}-${coreBType}-box book-box-container` : 'book-box-container') : '';
        const titleClass = isBox ? (prefix ? `${prefix}-${bType}-title ${prefix}-${baseBType}-title ${prefix}-${coreBType}-title ${prefix}-${baseBType}-tag ${prefix}-${baseBType}-header ${prefix}-sub-header book-box-title` : 'book-box-title') : 'book-list-title';

        return (
            <div key={idx} className={`book-list-container univ-list-block type-${bType} ${boxClass} ${customClass}`} style={style}>
                {explicitIcon && (
                    <div className={`book-block-icon ${prefix ? `${prefix}-callout-icon` : ''}`}>
                        <DynamicImage src={explicitIcon} alt="" bookTitle={effectiveBookTitle} />
                    </div>
                )}
                <div className={`book-block-content ${explicitIcon || isBox ? (prefix ? `${prefix}-${baseBType}-content ${prefix}-${coreBType}-content ${prefix}-callout-content` : 'book-block-content') : ''}`}>
                    {block.title && <div className={titleClass}>{formatText(block.title)}</div>}
                    {block.subtitle && <div className={`book-list-subtitle ${prefix ? `${prefix}-${baseBType}-subtitle ${prefix}-sub-header` : ''}`}>{formatText(block.subtitle)}</div>}
                    {block.items.map((item, bIdx) => {
                        const itemContent = typeof item === 'object' && item !== null ? item.text : item;
                        return (
                            <div key={bIdx} className={`book-list-item ${prefix ? `${prefix}-list-item ${prefix}-bullet-item ${prefix}-arrow-list` : ''}`}>
                                {resolvedBulletImg ? (
                                    <DynamicImage src={resolvedBulletImg} alt="•" className={`book-bullet-img ${prefix ? `${prefix}-bullet-img` : ''}`} bookTitle={effectiveBookTitle} />
                                ) : isBox && !block.bullet ? null : (
                                    <div className={`book-bullet-char ${prefix ? `${prefix}-bullet-char` : ''}`}>{bChar}</div>
                                )}
                                <div className="book-list-text">
                                    {formatText(itemContent)}
                                    {item.subquestions && Array.isArray(item.subquestions) && (
                                        <ol className={`${prefix ? `${prefix}-review-subquestions` : 'review-subquestions'}`}>
                                            {item.subquestions.map((sq, sqIdx) => (
                                                <li key={sqIdx}>{formatText(typeof sq === 'object' && sq !== null ? sq.text : sq)}</li>
                                            ))}
                                        </ol>
                                    )}
                                </div>
                            </div>
                        );
                    })}
                </div>
                {renderAIExtension(block, actions)}
            </div>
        );
    }

    // 5. Key-Value Rows & TOC Dictionaries
    if (bType === 'kv-list' || bType.includes('toc') || (block.entries && Array.isArray(block.entries))) {
        const listItems = block.entries || block.items || [];
        const isToc = bType.includes('toc');
        const containerClass = isToc 
            ? `book-toc-container ${prefix ? `${prefix}-toc-container toc-container` : 'toc-container'}`
            : `book-kv-container ${prefix ? `${prefix}-kv-container` : ''}`;

        return (
            <div key={idx} className={`${containerClass} type-${bType} ${customClass}`} style={style}>
                {listItems.map((row, rIdx) => {
                    if (isToc || row.page !== undefined) {
                        const level = row.level || 0;
                        const levelClass = prefix ? `${prefix}-toc-level-${level} level-${level}` : `level-${level}`;
                        return (
                            <div key={rIdx} className={`book-toc-item ${prefix ? `${prefix}-toc-item toc-entry` : 'toc-entry'} ${levelClass}`}>
                                <span className={`book-toc-text ${prefix ? `${prefix}-toc-text toc-text` : 'toc-text'}`}>{formatText(row.text || row.label || row.title)}</span>
                                <span className={`book-toc-dots ${prefix ? `${prefix}-toc-dots toc-dots` : 'toc-dots'}`}></span>
                                <span className={`book-toc-page ${prefix ? `${prefix}-toc-page toc-page` : 'toc-page'}`}>{row.page}</span>
                            </div>
                        );
                    }
                    return (
                        <div key={rIdx} className={`book-kv-row ${prefix ? `${prefix}-kv-row` : ''}`}>
                            {row.label && <div className={`book-kv-label ${prefix ? `${prefix}-kv-label` : ''}`}>{formatText(row.label)}</div>}
                            {row.label && row.value && <div className={`book-kv-separator ${prefix ? `${prefix}-kv-separator` : ''}`}>:</div>}
                            {row.value && <div className={`book-kv-value ${prefix ? `${prefix}-kv-value` : ''}`}>{formatText(row.value)}</div>}
                            {row.text && <div className="book-kv-text">{formatText(row.text)}</div>}
                        </div>
                    );
                })}
                {renderAIExtension(block, actions)}
            </div>
        );
    }

    // 6. Logic & Proof Arguments (Premises + Line + Conclusion)
    if (block.premises && Array.isArray(block.premises)) {
        return (
            <div key={idx} className={`book-argument-block type-${bType} ${customClass}`} style={style}>
                {block.premises.map((p, pIdx) => (
                    <div key={pIdx} className="book-argument-premise">{formatText(p)}</div>
                ))}
                <hr className="book-argument-line" />
                {block.conclusion && <div className="book-argument-conclusion">{formatText(block.conclusion)}</div>}
                {renderAIExtension(block, actions)}
            </div>
        );
    }

    // 7. Footers
    if (bType.includes('footer')) {
        return (
            <div key={idx} className={`book-footer univ-footer type-${bType} ${prefix ? `${prefix}-footer` : ''} ${customClass}`} style={style}>
                {block.authors && <span className="footer-authors">{formatText(block.authors)}</span>}
                {block.title && <span className="footer-title">{formatText(block.title)}</span>}
                <span className="footer-page">{formatText(block.val || block.page || '')}</span>
            </div>
        );
    }

    // 8. Universal Polymorphic Element (Handles headings, paragraphs, callouts, notes, quotes)
    const mainText = block.body || block.text || block.main || block.question || null;
    const explicitIcon = block.iconUrl || block.icon || null;
    const isHeading = bType === 'header' || bType === 'sub-header' || bType === 'term-header' || bType.includes('head');
    const isRefOrBib = bType === 'reference' || bType.includes('bib');
    const isFootnote = bType === 'footnote';
    const isTerm = bType.includes('term');
    const isCalloutBox = bType.includes('callout') || bType.includes('box') || bType.includes('reflection') || bType.includes('reading') || bType.includes('review') || bType.includes('outcomes') || bType.includes('objective') || bType.includes('activity');
    const isEquation = bType.includes('equation') || bType === 'formula';
    const baseBType = bType.replace(/-box$/, '');

    const enhancedClass = [
        blockClass,
        isRefOrBib ? (prefix ? `${prefix}-reference ${prefix}-bib-item reference-block` : 'reference-block') : '',
        isFootnote ? (prefix ? `${prefix}-footnote` : '') : '',
        isTerm ? (prefix ? `${prefix}-term` : '') : '',
        isEquation ? (prefix ? `${prefix}-equation-box ${prefix}-formula-box` : '') : '',
        isCalloutBox ? (prefix ? `${prefix}-${baseBType}-box` : '') : '',
        bType.includes('brainstorm') ? (prefix ? `${prefix}-brainstorm-box` : '') : '',
        bType.includes('selftest') ? (prefix ? `${prefix}-selftest-box` : '') : '',
        bType.includes('prompt') ? (prefix ? `${prefix}-prompt-bar ${prefix}-prompt-box` : '') : '',
        bType.includes('summary') ? (prefix ? `${prefix}-summary-box summary-block` : 'summary-block') : ''
    ].filter(Boolean).join(' ');

    const titleClass = [
        'book-block-title',
        isHeading ? (prefix ? `${prefix}-sub-header ${prefix}-unit-title` : '') : '',
        isCalloutBox ? (prefix ? `${prefix}-${bType}-title ${prefix}-${baseBType}-title ${prefix}-${baseBType}-header ${prefix}-callout-title ${prefix}-reflection-title ${prefix}-reading-title` : '') : '',
        bType.includes('activity') ? (prefix ? `${prefix}-activity-tag` : '') : '',
        bType.includes('brainstorm') ? (prefix ? `${prefix}-brainstorm-title` : '') : '',
        bType.includes('selftest') ? (prefix ? `${prefix}-selftest-title` : '') : '',
        bType.includes('summary') ? (prefix ? `${prefix}-summary-title ${prefix}-summary-header summary-label` : 'summary-label') : ''
    ].filter(Boolean).join(' ');

    return (
        <div key={idx} className={enhancedClass} style={style}>
            {explicitIcon && (
                <div className={`book-block-icon ${prefix ? `${prefix}-callout-icon` : ''}`}>
                    <DynamicImage src={explicitIcon} alt="" bookTitle={effectiveBookTitle} />
                </div>
            )}
            <div className={`book-block-content ${explicitIcon || isCalloutBox ? (prefix ? `${prefix}-${bType}-content ${prefix}-callout-content` : 'book-block-content') : ''}`}>
                {(block.number || block.label) && (
                    <span className={`book-block-number ${prefix ? `${prefix}-chapter-num ${prefix}-sub-header-num ${prefix}-unit-label` : ''}`}>
                        {formatText(block.number || block.label)}
                    </span>
                )}
                {block.title && (
                    <h3 className={titleClass}>
                        {formatText(block.title)}
                    </h3>
                )}
                {block.sub && <div className={`book-block-sub ${prefix ? `${prefix}-sub-header` : ''} ${block.level ? `level-${block.level}` : ''}`}>{formatText(block.sub)}</div>}
                {block.subtitle && <div className={`book-block-subtitle ${prefix ? `${prefix}-sub-header` : ''} ${block.level ? `level-${block.level}` : ''}`}>{formatText(block.subtitle)}</div>}
                {mainText && (
                    <div className={`book-block-body ${isHeading ? (prefix ? `${prefix}-sub-header` : 'book-block-title') : 'univ-p-block'}`}>
                        {formatText(mainText)}
                    </div>
                )}
                {block.contributors && <div className="book-block-contributors">{formatText(block.contributors)}</div>}
                {renderAIExtension(block, actions)}
            </div>
        </div>
    );
};