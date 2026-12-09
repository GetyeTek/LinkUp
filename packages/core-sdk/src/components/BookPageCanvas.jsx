import React, { useState, useEffect, useRef } from 'react';
import { getComponent } from '../ComponentRegistry.js';
import './BookPageCanvas.css';

const baseCanvasWidth = 794;

const BookPageCanvas = ({
    blocks = [],
    pageNumber = 1,
    pageOffset = 0,
    isCover = false,
    watermark = true,
    bookTitle = '',
    courseCode = '',
    prefix = '',
    focusedBlockIndex = null,
    isSpotlightActive = false,
    renderBlock = null,
    className = ''
}) => {
    const viewportRef = useRef(null);
    const scrollContainerRef = useRef(null);
    const layerRef = useRef(null);
    const [scale, setScale] = useState(1);
    const [layoutReady, setLayoutReady] = useState(false);

    const RegisteredPageRenderer = getComponent('book-page-renderer');
    const resolvePrefix = getComponent('book-prefix-resolver');
    const activeEnginePrefix = resolvePrefix
        ? resolvePrefix(courseCode, bookTitle, prefix)
        : (prefix || '');
    const engineClass = activeEnginePrefix
        ? (activeEnginePrefix === 'emte' ? 'engine-emte engine-emerging' : `engine-${activeEnginePrefix}`)
        : '';
    const watermarkClass = (activeEnginePrefix === 'history' && watermark !== false) ? 'history-watermark' : '';

    useEffect(() => {
        const updateScale = () => {
            if (!viewportRef.current || !scrollContainerRef.current || !layerRef.current) return;
            const vw = viewportRef.current.clientWidth;
            const fitScale = Math.min((vw - 16) / baseCanvasWidth, 1.0);
            setScale(fitScale);

            const unscaledH = layerRef.current.offsetHeight;
            scrollContainerRef.current.style.width = `${baseCanvasWidth * fitScale}px`;
            scrollContainerRef.current.style.height = `${unscaledH * fitScale}px`;
            layerRef.current.style.transform = `scale(${fitScale})`;
            setLayoutReady(true);
        };

        updateScale();

        const ro = new ResizeObserver(updateScale);
        if (viewportRef.current) ro.observe(viewportRef.current);
        if (layerRef.current) ro.observe(layerRef.current);

        return () => ro.disconnect();
    }, [blocks]);

    // Smoothly glide the focused block to the top ceiling during spotlight, or center on standard reading
    useEffect(() => {
        if (focusedBlockIndex === null || focusedBlockIndex === undefined || !layoutReady) return;
        const timer = setTimeout(() => {
            const el = document.getElementById(`bpc-block-${focusedBlockIndex}`);
            if (el && viewportRef.current) {
                const targetY = isSpotlightActive
                    ? Math.max(0, (el.offsetTop * scale) - (14 * scale))
                    : (el.offsetTop * scale) - (viewportRef.current.clientHeight / 2) + ((el.offsetHeight * scale) / 2);
                viewportRef.current.scrollTo({
                    top: Math.max(0, targetY),
                    behavior: 'smooth'
                });
            }
        }, 80);
        return () => clearTimeout(timer);
    }, [focusedBlockIndex, scale, layoutReady, isSpotlightActive]);

    return (
        <div className={`bpc-viewport ${className}`} ref={viewportRef}>
            <div className="bpc-scroll-container" ref={scrollContainerRef} style={{ opacity: layoutReady ? 1 : 0 }}>
                <div className={`bpc-layer ${engineClass} ${watermarkClass}`.trim()} ref={layerRef}>
                    <div className={`bpc-page-wrapper page-wrapper ${engineClass}`.trim()} data-page-number={pageNumber}>
                        <div className={`bpc-page-canvas page-canvas ${engineClass} ${watermarkClass} ${isSpotlightActive ? 'is-spotlight-active' : ''}`.trim()}>
                            {RegisteredPageRenderer ? (
                                <RegisteredPageRenderer
                                    blocks={blocks}
                                    pageNumber={pageNumber}
                                    pageOffset={pageOffset}
                                    isCover={isCover}
                                    bookTitle={bookTitle}
                                    courseCode={courseCode}
                                    prefix={activeEnginePrefix}
                                    focusedBlockIndex={focusedBlockIndex}
                                    isSpotlightActive={isSpotlightActive}
                                    blockIdPrefix="bpc-block-"
                                    renderBlock={renderBlock}
                                />
                            ) : (
                                <>
                                    {blocks.map((block, idx) => {
                                        const isFocused = idx === focusedBlockIndex;
                                        return (
                                            <div
                                                key={idx}
                                                id={`bpc-block-${idx}`}
                                                className={`bpc-block-target block-target-wrapper ${isFocused ? 'is-focused' : 'is-dimmed'}`}
                                            >
                                                {renderBlock ? (
                                                    renderBlock(block, idx, { bookTitle, courseCode, prefix: activeEnginePrefix })
                                                ) : (
                                                    <div className="book-block type-paragraph">
                                                        <div className="book-block-body">{block?.body || ''}</div>
                                                    </div>
                                                )}
                                            </div>
                                        );
                                    })}
                                    <div className="book-footer univ-footer">
                                        <span className="footer-title">{bookTitle}</span>
                                        <span className="footer-page">{pageNumber}</span>
                                    </div>
                                </>
                            )}
                        </div>
                    </div>
                </div>
            </div>
        </div>
    );
};

export default BookPageCanvas;