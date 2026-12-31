import React, { useEffect, useMemo, useRef, useState } from 'react';
import { A2uiSurface, MarkdownComponentContext } from '@a2ui/react';
import { MessageProcessor } from '@a2ui/web_core';
import { basicCatalog } from '@a2ui/web_core/catalogs/basic/v1';
import { openCourseSettings } from '@linkup-platform/sdk-core';
import { linkupA2uiCatalog, LinkupA2uiHostContext } from './LinkupA2uiCatalog.jsx';
import { renderMironMarkdown } from './mironMarkdown.js';
import './LinkupA2ui.css';

const MironA2uiMarkdown = ({ markdown, text }) => {
    const raw = markdown ?? text ?? '';
    return (
        <div
            className="la2-md-text"
            dangerouslySetInnerHTML={{ __html: renderMironMarkdown(raw) }}
        />
    );
};

class A2uiSurfaceErrorBoundary extends React.Component {
    constructor(props) {
        super(props);
        this.state = { hasError: false };
    }
    static getDerivedStateFromError() {
        return { hasError: true };
    }
    componentDidCatch(err) {
        console.warn('[LinkupA2ui] Surface render fallback:', err?.message || err);
    }
    render() {
        if (this.state.hasError) return null;
        return this.props.children;
    }
}

const LinkupA2uiSurfaceCard = ({ surfaceSpec, onAction, onOpenStudyItem, onZoomMedia }) => {
    const actionRef = useRef(onAction);
    actionRef.current = onAction;
    const [exploreExpanded, setExploreExpanded] = useState(false);

    const exploreTotalCount = useMemo(() => {
        if (surfaceSpec?.kind !== 'explore') return 0;
        const msgs = Array.isArray(surfaceSpec?.messages) ? surfaceSpec.messages : [];
        const upd = msgs.find((m) => Array.isArray(m?.updateComponents?.components));
        const root = upd?.updateComponents?.components?.find((c) => c?.id === 'root');
        return Array.isArray(root?.children) ? root.children.length : 0;
    }, [surfaceSpec]);

    const hasExploreOverflow = surfaceSpec?.kind === 'explore' && exploreTotalCount > 3;

    const effectiveMessages = useMemo(() => {
        const msgs = Array.isArray(surfaceSpec?.messages) ? surfaceSpec.messages : [];
        if (!hasExploreOverflow || exploreExpanded) return msgs;
        return msgs.map((m) => {
            if (!Array.isArray(m?.updateComponents?.components)) return m;
            return {
                ...m,
                updateComponents: {
                    ...m.updateComponents,
                    components: m.updateComponents.components.map((c) =>
                        c?.id === 'root' && Array.isArray(c.children)
                            ? { ...c, children: c.children.slice(0, 3) }
                            : c
                    )
                }
            };
        });
    }, [surfaceSpec, hasExploreOverflow, exploreExpanded]);

    const processor = useMemo(() => {
        return new MessageProcessor(
            [basicCatalog, linkupA2uiCatalog],
            (action) => {
                const evName = action?.event?.name || action?.name;
                if (evName === 'open_course_settings') {
                    openCourseSettings();
                    return;
                }
                actionRef.current?.(action);
            }
        );
    }, [surfaceSpec?.id, exploreExpanded]);

    const [surfaces, setSurfaces] = useState([]);

    useEffect(() => {
        const sync = () => setSurfaces(Array.from(processor.model.surfacesMap.values()));
        const subCreate = processor.onSurfaceCreated(sync);
        const subDelete = processor.onSurfaceDeleted(sync);

        if (effectiveMessages.length > 0) {
            try {
                processor.processMessages(effectiveMessages);
                sync();
            } catch (err) {
                console.warn('[LinkupA2ui] processMessages error:', err?.message || err);
            }
        }

        return () => {
            subCreate.unsubscribe();
            subDelete.unsubscribe();
        };
    }, [processor, effectiveMessages]);

    const hostValue = useMemo(
        () => ({ onOpenStudyItem, onZoomMedia }),
        [onOpenStudyItem, onZoomMedia]
    );

    if (!surfaces || surfaces.length === 0) return null;

    const kindCls = surfaceSpec?.kind ? `kind-${surfaceSpec.kind}` : '';
    const isAmharicExplore = /[\u1200-\u137F]/.test(surfaceSpec?.headerTitle || '');
    const remainingCount = Math.max(0, exploreTotalCount - 3);

    return (
        <A2uiSurfaceErrorBoundary>
            <LinkupA2uiHostContext.Provider value={hostValue}>
                <MarkdownComponentContext.Provider value={MironA2uiMarkdown}>
                    <div className={`linkup-a2ui-surface-wrap ${kindCls}`}>
                        {surfaceSpec?.headerTitle && (
                            <div className="la2-surface-header">
                                <i className={`fa-solid ${surfaceSpec.headerIcon || 'fa-layer-group'}`}></i>
                                <span>{surfaceSpec.headerTitle}</span>
                            </div>
                        )}
                        {surfaces.map((surface) => (
                            <A2uiSurface key={surface.id} surface={surface} />
                        ))}
                        {hasExploreOverflow && (
                            <button
                                type="button"
                                className="la2-explore-toggle"
                                onClick={() => setExploreExpanded((v) => !v)}
                            >
                                <span>
                                    {exploreExpanded
                                        ? (isAmharicExplore ? 'ያነሱ አሳይ' : 'Show less')
                                        : (isAmharicExplore
                                            ? `ተጨማሪ ${remainingCount} ግብዓቶችን አሳይ`
                                            : `Show ${remainingCount} more resource${remainingCount === 1 ? '' : 's'}`)}
                                </span>
                                <i className={`fa-solid fa-chevron-${exploreExpanded ? 'up' : 'down'}`}></i>
                            </button>
                        )}
                    </div>
                </MarkdownComponentContext.Provider>
            </LinkupA2uiHostContext.Provider>
        </A2uiSurfaceErrorBoundary>
    );
};

const getCourseSettingsActionLabel = (surfaceSpec) => {
    if (surfaceSpec?.kind !== 'actions') return null;
    const msgs = Array.isArray(surfaceSpec?.messages) ? surfaceSpec.messages : [];
    const upd = msgs.find((m) => Array.isArray(m?.updateComponents?.components));
    const comps = upd?.updateComponents?.components || [];
    const btn = comps.find((c) => (c?.action?.event?.name || c?.action?.name) === 'open_course_settings');
    if (!btn) return null;
    const txt = comps.find((c) => c?.id === btn.child);
    const rawLabel = typeof txt?.text === 'string' ? txt.text.trim() : '';
    const isAmharic = /[\u1200-\u137F]/.test(rawLabel);
    return isAmharic ? 'ኮርሶችን ያስተካክሉ' : 'Manage Courses';
};

const LinkupA2uiRenderer = ({ surfaceSpec, onAction, onOpenStudyItem }) => {
    const [zoomedMedia, setZoomedMedia] = useState(null);

    if (!surfaceSpec) return null;

    const courseSettingsLabel = getCourseSettingsActionLabel(surfaceSpec);
    if (courseSettingsLabel) {
        return (
            <div className="la2-action-cta-wrap">
                <button
                    type="button"
                    className="la2-action-cta-btn"
                    onClick={() => openCourseSettings()}
                >
                    <i className="fa-solid fa-sliders"></i>
                    <span>{courseSettingsLabel}</span>
                    <i className="fa-solid fa-arrow-right la2-action-cta-arrow"></i>
                </button>
            </div>
        );
    }

    return (
        <>
            <LinkupA2uiSurfaceCard
                surfaceSpec={surfaceSpec}
                onAction={onAction}
                onOpenStudyItem={onOpenStudyItem}
                onZoomMedia={setZoomedMedia}
            />
            {zoomedMedia && (
                <div className="la2-lightbox" onClick={() => setZoomedMedia(null)}>
                    <button type="button" className="la2-lightbox-close" onClick={() => setZoomedMedia(null)}>
                        <i className="fa-solid fa-xmark"></i>
                    </button>
                    <div className="la2-lightbox-inner" onClick={(e) => e.stopPropagation()}>
                        <img src={zoomedMedia.src} alt={zoomedMedia.caption || 'Visual Diagram'} />
                        {(zoomedMedia.caption || zoomedMedia.courseCode) && (
                            <div className="la2-lightbox-cap">
                                {zoomedMedia.courseCode && <strong>{String(zoomedMedia.courseCode).replace(/_/g, ' ')} • </strong>}
                                <span>{zoomedMedia.caption}</span>
                            </div>
                        )}
                    </div>
                </div>
            )}
        </>
    );
};

export default LinkupA2uiRenderer;