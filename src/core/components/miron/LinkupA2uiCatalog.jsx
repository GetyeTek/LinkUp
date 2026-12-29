import React, { createContext, useContext } from 'react';
import { z } from 'zod';
import { createComponentImplementation } from '@a2ui/react';
import { Catalog } from '@a2ui/web_core';
import { basicCatalog, BASIC_FUNCTIONS } from '@a2ui/web_core/catalogs/basic/v1';
import { DynamicStringSchema } from '@a2ui/web_core/v1_0';
import { proxyUrl, formatTime } from './useMironLecture.js';
import { renderMironMarkdown } from './mironMarkdown.js';

export const LINKUP_CATALOG_ID = 'https://linkup.edu.et/a2ui/v1/catalog.json';

export const LinkupA2uiHostContext = createContext({
    onOpenStudyItem: () => {},
    onZoomMedia: () => {}
});

const STUDY_TYPE_META = {
    micro_episode: { label: 'Episode', icon: 'fa-film', tone: 'is-micro' },
    book_audio_section: { label: 'Deep Dive', icon: 'fa-headphones', tone: 'is-audio' },
    amharic_note: { label: 'Amharic Note', icon: 'fa-book-open', tone: 'is-am' },
    cheat_sheet: { label: 'Cheat Sheet', icon: 'fa-bolt', tone: 'is-sheet' },
    flashcard_group: { label: 'Flashcards', icon: 'fa-layer-group', tone: 'is-cards' }
};

const resolveThumbSrc = (raw) => {
    if (!raw) return null;
    if (/^data:image\//i.test(raw)) return raw;
    return proxyUrl(raw);
};

const LinkupMediaFigureImpl = createComponentImplementation(
    {
        name: 'LinkupMediaFigure',
        schema: z.object({
            imageUrl: DynamicStringSchema,
            caption: DynamicStringSchema.optional(),
            courseCode: DynamicStringSchema.optional(),
            sectionTitle: DynamicStringSchema.optional()
        })
    },
    ({ props }) => {
        const { onZoomMedia } = useContext(LinkupA2uiHostContext);
        const src = resolveThumbSrc(props.imageUrl);
        if (!src) return null;
        const caption = props.caption || props.sectionTitle || 'Textbook Diagram';

        return (
            <div className="la2-media-card" onClick={() => onZoomMedia?.({ src, caption, courseCode: props.courseCode })}>
                <div className="la2-media-img-wrap">
                    <img src={src} alt={caption} loading="lazy" />
                    <span className="la2-media-zoom-pill">
                        <i className="fa-solid fa-magnifying-glass-plus"></i>
                    </span>
                </div>
                {(caption || props.courseCode) && (
                    <div className="la2-media-meta">
                        {props.courseCode && (
                            <span className="la2-media-course">{String(props.courseCode).replace(/_/g, ' ')}</span>
                        )}
                        <span className="la2-media-caption">{caption}</span>
                    </div>
                )}
            </div>
        );
    }
);

const LinkupStudyCardImpl = createComponentImplementation(
    {
        name: 'LinkupStudyCard',
        schema: z.object({
            itemJson: DynamicStringSchema
        })
    },
    ({ props }) => {
        const { onOpenStudyItem } = useContext(LinkupA2uiHostContext);
        let item = null;
        try {
            item = typeof props.itemJson === 'string' ? JSON.parse(props.itemJson) : props.itemJson;
        } catch (_) {
            item = null;
        }
        if (!item || !item.title) return null;

        const meta = STUDY_TYPE_META[item.item_type] || {
            label: String(item.item_type || 'Study').replace(/[_-]+/g, ' '),
            icon: 'fa-sparkles',
            tone: 'is-generic'
        };
        const thumb = resolveThumbSrc(item.thumbnail_url);

        return (
            <button
                type="button"
                className={`la2-study-card ${meta.tone}`}
                onClick={() => onOpenStudyItem?.(item)}
            >
                <div className={`la2-study-thumb ${thumb ? 'has-img' : 'is-icon'}`}>
                    {thumb ? (
                        <img src={thumb} alt={item.title} loading="lazy" />
                    ) : (
                        <div className="la2-study-icon-inner">
                            <i className={`fa-solid ${meta.icon}`}></i>
                        </div>
                    )}
                    {Number(item.duration_seconds) > 0 && (
                        <span className="la2-study-dur">{formatTime(item.duration_seconds)}</span>
                    )}
                </div>

                <div className="la2-study-body">
                    <div className="la2-study-pills">
                        <span className={`la2-type-pill ${meta.tone}`}>
                            <i className={`fa-solid ${meta.icon}`}></i> {meta.label}
                        </span>
                        {item.course_code && (
                            <span className="la2-course-pill">{String(item.course_code).replace(/_/g, ' ')}</span>
                        )}
                    </div>
                    <div className="la2-study-title">{item.title}</div>
                    {(item.subtitle || item.chapter_title) && (
                        <div className="la2-study-sub">{item.subtitle || item.chapter_title}</div>
                    )}
                </div>

                <span className="la2-study-go">
                    <i className="fa-solid fa-chevron-right"></i>
                </span>
            </button>
        );
    }
);

const LinkupCalloutImpl = createComponentImplementation(
    {
        name: 'LinkupCallout',
        schema: z.object({
            title: DynamicStringSchema.optional(),
            body: DynamicStringSchema,
            tone: DynamicStringSchema.optional()
        })
    },
    ({ props }) => {
        const tone = props.tone === 'gold' || props.tone === 'warn' ? props.tone : 'teal';
        return (
            <div className={`la2-callout tone-${tone}`}>
                {props.title && (
                    <div className="la2-callout-title">
                        <i className={`fa-solid ${tone === 'gold' ? 'fa-lightbulb' : tone === 'warn' ? 'fa-triangle-exclamation' : 'fa-sparkles'}`}></i>
                        <span>{props.title}</span>
                    </div>
                )}
                <div
                    className="la2-callout-body"
                    dangerouslySetInnerHTML={{ __html: renderMironMarkdown(props.body || '') }}
                />
            </div>
        );
    }
);

export const linkupA2uiCatalog = new Catalog(
    LINKUP_CATALOG_ID,
    '1.0',
    [
        ...basicCatalog.components.values(),
        LinkupMediaFigureImpl,
        LinkupStudyCardImpl,
        LinkupCalloutImpl
    ],
    BASIC_FUNCTIONS
);