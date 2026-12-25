import React, { useState, useEffect, useMemo } from 'react';
import { supabase } from '@linkup-platform/sdk-core';
import { proxyUrl, formatTime } from './useMironLecture.js';
import './MironRelatedFeed.css';
const resolveThumbSrc = (raw) => {
    if (!raw) return null;
    if (/^data:image\//i.test(raw)) return raw;
    return proxyUrl(raw);
};

const TYPE_META = {
    micro_episode: { label: 'Episode', short: 'Episodes', icon: 'fa-film', tone: 'is-micro' },
    book_audio_section: { label: 'Deep Dive', short: 'Deep Dives', icon: 'fa-headphones', tone: 'is-audio' },
    amharic_note: { label: 'Amharic Note', short: 'Notes', icon: 'fa-book-open', tone: 'is-am' },
    cheat_sheet: { label: 'Cheat Sheet', short: 'Sheets', icon: 'fa-bolt', tone: 'is-sheet' },
    flashcard_group: { label: 'Flashcards', short: 'Cards', icon: 'fa-layer-group', tone: 'is-cards' }
};

const getTypeMeta = (itemType) => {
    if (TYPE_META[itemType]) return TYPE_META[itemType];
    const clean = String(itemType || 'study').replace(/[_-]+/g, ' ');
    return {
        label: clean.replace(/\b\w/g, c => c.toUpperCase()),
        short: clean.replace(/\b\w/g, c => c.toUpperCase()),
        icon: 'fa-sparkles',
        tone: 'is-generic'
    };
};

const BADGE_META = {
    up_next: { label: 'UP NEXT', icon: 'fa-forward-step', cls: 'is-upnext' },
    weak_spot: { label: 'WEAK SPOT', icon: 'fa-bullseye', cls: 'is-weak' },
    go_deeper: { label: 'GO DEEPER', icon: 'fa-arrow-up-right-from-square', cls: 'is-deeper' },
    resume: { label: 'RESUME', icon: 'fa-play', cls: 'is-resume' }
};

const MironRelatedFeed = ({
    sourceTable,
    sourceId,
    subKey = '',
    courseCode = '',
    chapterNum = null,
    limit = 18,
    variant = 'mobile', // 'mobile' | 'sidebar'
    onSelectItem,
    onUpNextResolved,
    t
}) => {
    const [feed, setFeed] = useState({ up_next: null, items: [], weak_topic_count: 0 });
    const [loading, setLoading] = useState(false);
    const [activeFilter, setActiveFilter] = useState('all');

    useEffect(() => {
        if (!sourceId && !courseCode) return;
        let cancelled = false;
        setLoading(true);
        setActiveFilter('all');

        supabase
            .rpc('get_related_study_feed', {
                p_source_table: sourceTable || null,
                p_source_id: sourceId ? String(sourceId) : null,
                p_sub_key: subKey || '',
                p_course_code: courseCode || null,
                p_chapter_num: chapterNum ? Number(chapterNum) : null,
                p_limit: limit
            })
            .then(({ data, error }) => {
                if (cancelled) return;
                if (error || !data) {
                    console.warn('[MironRelatedFeed] Feed unavailable:', error?.message);
                    setFeed({ up_next: null, items: [], weak_topic_count: 0 });
                    return;
                }
                const nextUp = data.up_next || null;
                setFeed({
                    up_next: nextUp,
                    items: Array.isArray(data.items) ? data.items : [],
                    weak_topic_count: Number(data.weak_topic_count || 0)
                });
                onUpNextResolved?.(nextUp);
            })
            .catch(() => {
                if (!cancelled) setFeed({ up_next: null, items: [], weak_topic_count: 0 });
            })
            .finally(() => {
                if (!cancelled) setLoading(false);
            });

        return () => { cancelled = true; };
    }, [sourceTable, sourceId, subKey, courseCode, chapterNum, limit]);

    const availableTypes = useMemo(() => {
        const seen = new Set();
        const list = [];
        for (const it of feed.items) {
            if (it?.item_type && !seen.has(it.item_type)) {
                seen.add(it.item_type);
                list.push(it.item_type);
            }
        }
        return list;
    }, [feed.items]);

    const filteredItems = useMemo(() => {
        if (activeFilter === 'all') return feed.items;
        return feed.items.filter(it => it.item_type === activeFilter);
    }, [feed.items, activeFilter]);

    const renderCard = (item, isHero = false) => {
        const meta = getTypeMeta(item.item_type);
        const badge = BADGE_META[item.primary_badge] || null;
        const pct = Math.min(100, Math.max(0, Number(item.progress_pct || 0)));
        const hasThumb = Boolean(item.thumbnail_url);

        return (
            <button
                key={`${item.id}-${isHero ? 'hero' : 'list'}`}
                type="button"
                className={`mrf-card ${meta.tone} ${isHero ? 'is-hero' : ''} ${item.is_completed ? 'is-done' : ''}`}
                onClick={() => onSelectItem?.(item)}
            >
                <div className={`mrf-media ${hasThumb ? 'has-img' : 'is-icon-tile'}`}>
                    {hasThumb ? (
                        <img
                            src={resolveThumbSrc(item.thumbnail_url)}
                            alt={item.title}
                            loading="lazy"
                        />
                    ) : (
                        <div className="mrf-icon-tile-inner">
                            <i className={`fas ${meta.icon}`}></i>
                        </div>
                    )}

                    {item.duration_seconds > 0 && (
                        <span className="mrf-dur-pill">{formatTime(item.duration_seconds)}</span>
                    )}
                    {item.is_locked && (
                        <span className="mrf-lock-pill" title="LinkUp Gold">
                            <i className="fas fa-lock"></i>
                        </span>
                    )}
                    {item.is_completed && !item.is_locked && (
                        <span className="mrf-done-pill">
                            <i className="fas fa-check"></i>
                        </span>
                    )}
                    {pct > 0 && (
                        <div className="mrf-prog-track">
                            <div
                                className={`mrf-prog-fill ${item.is_completed ? 'is-done' : ''}`}
                                style={{ width: `${pct}%` }}
                            ></div>
                        </div>
                    )}
                </div>

                <div className="mrf-body">
                    <div className="mrf-top-tags">
                        <span className={`mrf-type-pill ${meta.tone}`}>
                            <i className={`fas ${meta.icon}`}></i> {meta.label}
                        </span>
                        {badge && (
                            <span className={`mrf-smart-badge ${badge.cls}`}>
                                <i className={`fas ${badge.icon}`}></i> {badge.label}
                            </span>
                        )}
                    </div>

                    <h4 className="mrf-title">{item.title}</h4>

                    <div className="mrf-sub-row">
                        <span className="mrf-sub">
                            {String(item.subtitle || item.chapter_title || item.course_code?.replace(/_/g, ' ') || '')
                                .replace(/\s*•\s*Ep\s*\d+\b/gi, '')
                                .replace(/\bEp\s*\d+\s*•?\s*/gi, '')
                                .trim() || item.chapter_title || item.course_code?.replace(/_/g, ' ')}
                        </span>
                        {item.is_locked && <span className="mrf-gold-text">Gold</span>}
                    </div>
                </div>
            </button>
        );
    };

    if (loading) {
        return (
            <div className={`mrf-root is-${variant}`}>
                <div className="mrf-skeleton-list">
                    {[0, 1, 2, 3].map(i => (
                        <div key={i} className="mrf-skeleton-card">
                            <div className="mrf-sk-thumb"></div>
                            <div className="mrf-sk-lines">
                                <span className="mrf-sk-line w1"></span>
                                <span className="mrf-sk-line w2"></span>
                                <span className="mrf-sk-line w3"></span>
                            </div>
                        </div>
                    ))}
                </div>
            </div>
        );
    }

    if (!feed.up_next && feed.items.length === 0) {
        return (
            <div className={`mrf-root is-${variant}`}>
                <div className="mrf-empty">
                    <i className="fas fa-compass"></i>
                    <p>{t ? t('ml_related_empty', 'More linked audio lectures, notes & cheat sheets will appear here as your library grows.') : 'More linked study materials will appear here as your library grows.'}</p>
                </div>
            </div>
        );
    }

    return (
        <div className={`mrf-root is-${variant}`}>
            {feed.up_next && renderCard(feed.up_next, true)}

            {feed.items.length > 0 && (
                <div className="mrf-section">
                    {(availableTypes.length > 1 || feed.weak_topic_count > 0) && (
                        <div className="mrf-section-head is-compact">
                            <span>
                                <i className="fas fa-sparkles"></i> {t ? t('ml_related_for_you', 'Related') : 'Related'}
                            </span>
                            {feed.weak_topic_count > 0 && (
                                <span className="mrf-personal-chip">
                                    <i className="fas fa-bullseye"></i> {t ? t('ml_personalized', 'Tuned to you') : 'Tuned to you'}
                                </span>
                            )}
                        </div>
                    )}

                    {availableTypes.length > 1 && (
                        <div className="mrf-filters">
                            <button
                                type="button"
                                className={`mrf-fpill ${activeFilter === 'all' ? 'active' : ''}`}
                                onClick={() => setActiveFilter('all')}
                            >
                                {t ? t('ml_filter_all', 'All') : 'All'}
                            </button>
                            {availableTypes.map(tKey => {
                                const m = getTypeMeta(tKey);
                                return (
                                    <button
                                        key={tKey}
                                        type="button"
                                        className={`mrf-fpill ${activeFilter === tKey ? 'active' : ''}`}
                                        onClick={() => setActiveFilter(tKey)}
                                    >
                                        <i className={`fas ${m.icon}`}></i> {m.short}
                                    </button>
                                );
                            })}
                        </div>
                    )}

                    <div className="mrf-list">
                        {filteredItems.map(item => renderCard(item, false))}
                    </div>
                </div>
            )}
        </div>
    );
};

export default MironRelatedFeed;