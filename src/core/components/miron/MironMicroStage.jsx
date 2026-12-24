import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { proxyUrl } from './useMironLecture.js';

const applyHtmlProgressiveSteps = (iframe, revealedIds) => {
    try {
        const doc = iframe?.contentDocument;
        if (!doc) return;
        const revealedSet = new Set(revealedIds || []);
        doc.querySelectorAll('[data-step]').forEach((el) => {
            const sid = String(el.getAttribute('data-step') || '').trim();
            if (revealedSet.has(sid)) {
                el.setAttribute('data-revealed', 'true');
                el.classList.add('ml-step-on');
            } else {
                el.removeAttribute('data-revealed');
                el.classList.remove('ml-step-on');
            }
        });
    } catch (e) {}
};

const fitHtmlSceneToIframe = (iframe) => {
    try {
        const doc = iframe?.contentDocument;
        if (!doc || !doc.body) return;
        const root = doc.body.firstElementChild;
        if (!root) return;
        root.style.transform = '';
        root.style.transformOrigin = '';
        root.style.height = '';
        root.style.width = '';
        const availH = doc.documentElement.clientHeight;
        const availW = doc.documentElement.clientWidth;
        if (availH <= 0 || availW <= 0) return;
        const naturalOverflowH = root.scrollHeight;
        if (naturalOverflowH > availH + 2) {
            const bg = doc.defaultView ? doc.defaultView.getComputedStyle(root).background : '';
            if (bg) doc.body.style.background = bg;
            const scale = Math.max(0.48, (availH - 2) / naturalOverflowH);
            root.style.height = `${naturalOverflowH}px`;
            root.style.width = `${Math.round(availW / scale)}px`;
            root.style.transformOrigin = 'top left';
            root.style.transform = `scale(${scale.toFixed(4)})`;
        }
    } catch (e) {}
};

const computeCameraStyle = (box) => {
    if (!Array.isArray(box) || box.length !== 4) {
        return { transform: 'translate(0%, 0%) scale(1)' };
    }
    const [ymin, xmin, ymax, xmax] = box.map(Number);
    if ([ymin, xmin, ymax, xmax].some(isNaN) || ymax <= ymin || xmax <= xmin) {
        return { transform: 'translate(0%, 0%) scale(1)' };
    }
    const bw = Math.max(0.04, (xmax - xmin) / 1000);
    const bh = Math.max(0.04, (ymax - ymin) / 1000);
    const cx = (xmin + xmax) / 2000;
    const cy = (ymin + ymax) / 2000;
    const scale = Math.min(3.4, Math.max(1.12, Math.min(0.78 / bw, 0.78 / bh)));
    let tx = 0.5 - cx * scale;
    let ty = 0.5 - cy * scale;
    tx = Math.min(0, Math.max(1 - scale, tx));
    ty = Math.min(0, Math.max(1 - scale, ty));
    return {
        transform: `translate(${(tx * 100).toFixed(3)}%, ${(ty * 100).toFixed(3)}%) scale(${scale.toFixed(3)})`
    };
};

const MironMicroStage = ({
    audioLesson,
    microStageState,
    isSpeakingActive = false,
    isAudioBuffering = false,
    mironAvatarUrl,
    onMarkImageBroken,
    t
}) => {
    const wrapRef = useRef(null);
    const iframeRef = useRef(null);
    const loadedHtmlIdRef = useRef('');
    const latestHtmlStepsRef = useRef([]);
    const [boxDims, setBoxDims] = useState({ width: 480, height: 360 });
    const [failedImgSrc, setFailedImgSrc] = useState('');
    const [failedExtSrc, setFailedExtSrc] = useState('');

    const mode = microStageState?.mode || 'empty';
    const activeImageRec = microStageState?.activeImageRec || null;
    const activeZoomNode = microStageState?.activeZoomNode || null;
    const activeHtmlAsset = microStageState?.activeHtmlAsset || null;
    const activeHtmlSteps = microStageState?.activeHtmlSteps || [];
    const activeExtAsset = microStageState?.activeExtAsset || null;
    latestHtmlStepsRef.current = activeHtmlSteps;

    // Fit 4:3 Cinema Frame tightly inside available viewport without cropping or clipping
    useLayoutEffect(() => {
        const updateBox = () => {
            const el = wrapRef.current;
            if (!el) return;
            const availW = el.clientWidth;
            const availH = el.clientHeight;
            if (availW <= 0 || availH <= 0) return;

            const ratio = 4 / 3;
            let w = availW;
            let h = w / ratio;
            if (h > availH) {
                h = availH;
                w = h * ratio;
            }
            setBoxDims({
                width: Math.max(160, Math.floor(w)),
                height: Math.max(120, Math.floor(h))
            });
        };
        updateBox();
        let ro;
        if (typeof ResizeObserver !== 'undefined' && wrapRef.current) {
            ro = new ResizeObserver(updateBox);
            ro.observe(wrapRef.current);
        }
        window.addEventListener('resize', updateBox);
        return () => {
            window.removeEventListener('resize', updateBox);
            if (ro) ro.disconnect();
        };
    }, []);

    // Load HTML scene srcdoc only when scene ID changes, then drive progressive [data-step] reveals
    const htmlId = activeHtmlAsset?.id || '';
    useEffect(() => {
        const iframe = iframeRef.current;
        if (!iframe || mode !== 'html' || !activeHtmlAsset) {
            if (mode !== 'html') loadedHtmlIdRef.current = '';
            return;
        }

        if (loadedHtmlIdRef.current !== htmlId) {
            loadedHtmlIdRef.current = htmlId;
            iframe.onload = () => {
                fitHtmlSceneToIframe(iframe);
                requestAnimationFrame(() => {
                    requestAnimationFrame(() => {
                        applyHtmlProgressiveSteps(iframe, latestHtmlStepsRef.current);
                        fitHtmlSceneToIframe(iframe);
                    });
                });
                setTimeout(() => {
                    if (iframeRef.current === iframe) {
                        applyHtmlProgressiveSteps(iframe, latestHtmlStepsRef.current);
                    }
                }, 60);
            };
            iframe.srcdoc = `<!DOCTYPE html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><style>html,body{margin:0;padding:0;width:100%;height:100%;overflow:hidden;background:#000;}body>*:first-child{width:100%!important;height:100%!important;max-width:100%!important;max-height:100%!important;aspect-ratio:auto!important;}[data-step]{transition:opacity .45s ease,transform .45s cubic-bezier(.22,.8,.36,1);}${activeHtmlAsset.css || ''}</style></head><body>${activeHtmlAsset.html || ''}</body></html>`;
        } else {
            applyHtmlProgressiveSteps(iframe, activeHtmlSteps);
        }
    }, [mode, htmlId, activeHtmlAsset, activeHtmlSteps.join(',')]);

    useEffect(() => {
        if (mode === 'html' && iframeRef.current?.srcdoc) {
            requestAnimationFrame(() => fitHtmlSceneToIframe(iframeRef.current));
        }
    }, [boxDims.width, boxDims.height, mode]);

    const zoomBox = activeZoomNode?.box || null;
    const cameraStyle = computeCameraStyle(zoomBox);
    const imgSrc = activeImageRec?.image_url ? proxyUrl(activeImageRec.image_url) : '';
    const extImgSrc = activeExtAsset?.image_url ? proxyUrl(activeExtAsset.image_url) : '';

    return (
        <div className="ml-micro-stage-wrap" ref={wrapRef}>
            <div
                className="ml-micro-stage-box"
                style={{ width: `${boxDims.width}px`, height: `${boxDims.height}px` }}
            >
                {/* LAYER 0: IDLE / CLEAR STAGE */}
                <div className={`ml-micro-layer ml-micro-empty-stage ${mode === 'empty' ? 'is-active' : ''}`}>
                    <div className="ml-soundwave-avatar-wrapper">
                        <img src={mironAvatarUrl} alt="Miron" className={isSpeakingActive ? 'pulsing' : ''} />
                    </div>
                    <h3 className="ml-micro-empty-title">{audioLesson?.section_title || 'Visual Episode'}</h3>
                    <p className="ml-micro-empty-sub">
                        {isAudioBuffering
                            ? t('ml_buffering_audio', 'Buffering Miron audio...')
                            : t('ml_listening', 'Listening to Miron explanation...')}
                    </p>
                </div>

                {/* LAYER 1: ILLUSTRATION + 60FPS SMOOTH ZOOM + BROKEN-IMAGE FALLBACK */}
                <div className={`ml-micro-layer ml-micro-img-layer ${mode === 'image' ? 'is-active' : ''}`}>
                    {imgSrc && failedImgSrc !== imgSrc ? (
                        <div className="ml-micro-camera" style={cameraStyle}>
                            <img
                                src={imgSrc}
                                alt={activeZoomNode?.label || activeImageRec?.filename || 'Episode visual'}
                                className="ml-micro-stage-img"
                                draggable="false"
                                onError={() => {
                                    setFailedImgSrc(imgSrc);
                                    onMarkImageBroken?.(imgSrc);
                                }}
                            />
                        </div>
                    ) : (
                        <div className="ml-micro-img-fallback">
                            <i className="fas fa-image"></i>
                            <h4>{activeZoomNode?.label || audioLesson?.section_title || 'Visual Scene'}</h4>
                            <p>{t('ml_visual_fallback', 'Continuing narration...')}</p>
                        </div>
                    )}
                    {activeZoomNode?.label && imgSrc && failedImgSrc !== imgSrc && (
                        <div className="ml-micro-node-badge">
                            <i className="fas fa-crosshairs"></i>
                            <span>{activeZoomNode.label}</span>
                        </div>
                    )}
                </div>

                {/* LAYER 2: ISOLATED 4:3 ANIMATED / PROGRESSIVE HTML SCENE */}
                <div className={`ml-micro-layer ml-micro-html-layer ${mode === 'html' ? 'is-active' : ''}`}>
                    <iframe
                        ref={iframeRef}
                        sandbox="allow-same-origin"
                        className="ml-micro-html-iframe"
                        title={activeHtmlAsset?.title || 'Visual Scene'}
                    />
                </div>

                {/* LAYER 3: EXTERNAL REFERENCE PHOTO OR EDITORIAL CARD */}
                <div className={`ml-micro-layer ml-micro-ext-layer ${mode === 'ext' ? 'is-active' : ''}`}>
                    {extImgSrc && failedExtSrc !== extImgSrc ? (
                        <>
                            <img
                                src={extImgSrc}
                                alt={activeExtAsset?.title || 'Reference'}
                                className="ml-micro-ext-img"
                                draggable="false"
                                onError={() => {
                                    setFailedExtSrc(extImgSrc);
                                    onMarkImageBroken?.(extImgSrc);
                                }}
                            />
                            {activeExtAsset?.title && (
                                <div className="ml-micro-node-badge">
                                    <i className="fas fa-camera"></i>
                                    <span>{activeExtAsset.title}</span>
                                </div>
                            )}
                        </>
                    ) : (
                        <div className="ml-micro-ext-card">
                            <span className="ml-micro-ext-pill">
                                <i className="fas fa-camera"></i> {t('ml_ref_scene', 'REAL-WORLD CONTEXT')}
                            </span>
                            <h4 className="ml-micro-ext-title">{activeExtAsset?.title || 'Visual Context'}</h4>
                            {activeExtAsset?.description && (
                                <p className="ml-micro-ext-desc">{activeExtAsset.description}</p>
                            )}
                        </div>
                    )}
                </div>
            </div>
        </div>
    );
};

export default MironMicroStage;