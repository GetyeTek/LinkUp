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
    const scaleRef = useRef(1);
    const lastScrollKeyRef = useRef('');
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

    const measureAndScale = () => {
        if (!viewportRef.current || !scrollContainerRef.current || !layerRef.current) return;
        const vw = viewportRef.current.clientWidth;
        if (vw <= 0) return;
        const fitScale = Math.min((vw - 16) / baseCanvasWidth, 1.0);
        if (Math.abs(fitScale - scaleRef.current) > 0.002) {
            scaleRef.current = fitScale;
            setScale(fitScale);
        }

        const unscaledH = layerRef.current.offsetHeight;
        scrollContainerRef.current.style.width = `${baseCanvasWidth * fitScale}px`;
        scrollContainerRef.current.style.height = `${unscaledH * fitScale}px`;
        layerRef.current.style.transform = `scale(${fitScale})`;
        setLayoutReady((prev) => (prev ? prev : true));
    };

    useEffect(() => {
        measureAndScale();
        const ro = new ResizeObserver(() => measureAndScale());
        if (viewportRef.current) ro.observe(viewportRef.current);
        if (layerRef.current) ro.observe(layerRef.current);
        return () => ro.disconnect();
    }, []);

    useEffect(() => {
        const rafId = requestAnimationFrame(measureAndScale);
        return () => cancelAnimationFrame(rafId);
    }, [pageNumber]);

    // Smoothly glide once per focus change to the active sentence (or block top during spotlight)
    useEffect(() => {
        if (focusedBlockIndex === null || focusedBlockIndex === undefined || !layoutReady) return;
        const scrollKey = `${pageNumber}::${focusedBlockIndex}::${isSpotlightActive}`;
        const blockEl = document.getElementById(`bpc-block-${focusedBlockIndex}`);
        const markEl = blockEl?.querySelector('.miron-active-sentence');
        const markKey = markEl ? `${scrollKey}::${markEl.textContent?.slice(0, 40) || ''}` : scrollKey;
        if (lastScrollKeyRef.current === markKey) return;
        lastScrollKeyRef.current = markKey;

        const timer = setTimeout(() => {
            const vp = viewportRef.current;
            const el = document.getElementById(`bpc-block-${focusedBlockIndex}`);
            if (!el || !vp) return;
            const activeMark = el.querySelector('.miron-active-sentence');
            if (activeMark) {
                const markRect = activeMark.getBoundingClientRect();
                const vpRect = vp.getBoundingClientRect();
                const desiredTop = vp.scrollTop + (markRect.top - vpRect.top) - (vp.clientHeight * 0.38);
                vp.scrollTo({ top: Math.max(0, desiredTop), behavior: 'smooth' });
                return;
            }
            const curScale = scaleRef.current || 1;
            const targetY = isSpotlightActive
                ? Math.max(0, (el.offsetTop * curScale) - (14 * curScale))
                : (el.offsetTop * curScale) - (vp.clientHeight / 2) + ((el.offsetHeight * curScale) / 2);
            vp.scrollTo({
                top: Math.max(0, targetY),
                behavior: 'smooth'
            });
        }, 60);
        return () => clearTimeout(timer);
    }, [pageNumber, focusedBlockIndex, blocks, layoutReady, isSpotlightActive]);

    return (
        <div className={`bpc-viewport ${className}`} ref={viewportRef}>
            <div className="bpc-scroll-container" ref={scrollContainerRef} style={{ opacity: layoutReady ? 1 : 0 }}>
                <div className={`bpc-layer theme-light ${engineClass} ${watermarkClass}`.trim()} ref={layerRef}>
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

export default React.memo(BookPageCanvas, (prev, next) => (
    prev.blocks === next.blocks &&
    prev.pageNumber === next.pageNumber &&
    prev.pageOffset === next.pageOffset &&
    prev.isCover === next.isCover &&
    prev.watermark === next.watermark &&
    prev.bookTitle === next.bookTitle &&
    prev.courseCode === next.courseCode &&
    prev.prefix === next.prefix &&
    prev.focusedBlockIndex === next.focusedBlockIndex &&
    prev.isSpotlightActive === next.isSpotlightActive &&
    prev.className === next.className
));