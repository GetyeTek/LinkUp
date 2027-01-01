import React, { useState, useEffect } from 'react';
import { supabase, usePlatform } from '@linkup-platform/sdk-core';
import './ActivityHub.css';

const ActivityHub = ({ onClose }) => {
    const { shell, sessionUser, user, t } = usePlatform();
    const [notifications, setNotifications] = useState([]);
    const [loading, setLoading] = useState(true);

    useEffect(() => {
        const fetchNotifications = async () => {
            const { data } = await supabase
                .from('notifications')
                .select('*')
                .eq('user_id', sessionUser.id)
                .order('created_at', { ascending: false })
                .limit(30);
            
            if (data) setNotifications(data);
            setLoading(false);
            
            // Mark all as read globally
            shell.markNotificationsRead();
        };

        fetchNotifications();
    }, [sessionUser.id]);

    const hasActionTarget = (n) => Boolean(n?.action_data?.action || n?.action_data?.url || n?.action_data?.tab);

    const extractCoinReward = (n) => {
        if (n?.action_data?.reward_coins) return Number(n.action_data.reward_coins);
        const hay = `${n?.title || ''} ${n?.description || ''}`;
        const m = hay.match(/\+(\d+)\s*(?:LinkUp\s*)?(?:Credits?|Coins?)/i);
        return m ? Number(m[1]) : 0;
    };

    const getActionMeta = (n) => {
        const ad = n?.action_data || {};
        const act = ad.action || '';
        if (act === 'open_missions') {
            if (ad.tab === 'milestones') return { label: t('activity_claim_credits', user?.sex, 'Claim Credits'), icon: 'fa-coins', tone: 'gold' };
            if (ad.tab === 'network') return { label: t('activity_view_network', user?.sex, 'View Network'), icon: 'fa-crown', tone: 'gold' };
            return { label: t('activity_open_tasks', user?.sex, 'Open Tasks'), icon: 'fa-coins', tone: 'gold' };
        }
        if (act === 'open_premium') return { label: t('activity_review_plan', user?.sex, 'View Gold'), icon: 'fa-crown', tone: 'gold' };
        if (act === 'open_chat') return { label: t('activity_open_chat', user?.sex, 'Open Chat'), icon: 'fa-comment-dots', tone: 'default' };
        if (act === 'open_profile') return { label: t('activity_open_profile', user?.sex, 'View Profile'), icon: 'fa-user', tone: 'gold' };
        if (act === 'open_home') return { label: t('activity_view_deadline', user?.sex, 'View Deadline'), icon: 'fa-calendar-day', tone: 'default' };
        if (['open_study', 'open_exams', 'open_flashcards', 'open_cheat_sheets', 'open_amharic_notes', 'open_notes_shelf', 'resume_book'].includes(act)) {
            return { label: t('activity_open_study', user?.sex, 'Open Study'), icon: 'fa-book-open', tone: 'default' };
        }
        if (act === 'open_discover' || act === 'open_explore_item') return { label: t('activity_explore', user?.sex, 'Explore'), icon: 'fa-compass', tone: 'default' };
        if (act === 'open_miron' || act === 'open_live_session') return { label: t('activity_open_miron', user?.sex, 'Open Miron'), icon: 'fa-sparkles', tone: 'default' };
        if (ad.url) return { label: t('activity_open_link', user?.sex, 'Open Link'), icon: 'fa-arrow-up-right-from-square', tone: 'default' };
        return { label: t('activity_view', user?.sex, 'View'), icon: 'fa-arrow-right', tone: 'default' };
    };

    const handleAction = (n) => {
        const ad = n?.action_data || {};
        const act = ad.action || '';
        if (!act && !ad.url && !ad.tab) return;

        if (ad.url && (act === 'external_link' || !act)) {
            window.open(ad.url, '_blank', 'noopener,noreferrer');
            onClose();
            return;
        }
        if (act === 'open_chat') {
            window.dispatchEvent(new CustomEvent('navigate-tab', { detail: { tab: 'connect', payload: ad } }));
            onClose();
            return;
        }
        if (act === 'open_profile') {
            window.dispatchEvent(new CustomEvent('navigate-tab', { detail: { tab: 'profile', payload: ad } }));
            onClose();
            return;
        }
        if (act === 'open_home') {
            window.dispatchEvent(new CustomEvent('navigate-tab', { detail: { tab: 'home', payload: ad } }));
            onClose();
            return;
        }
        if (act === 'open_discover' || act === 'open_explore_item') {
            window.dispatchEvent(new CustomEvent('navigate-tab', { detail: { tab: 'discover', payload: ad } }));
            onClose();
            return;
        }
        if (['open_study', 'open_exams', 'open_flashcards', 'open_cheat_sheets', 'open_amharic_notes', 'open_notes_shelf', 'resume_book'].includes(act)) {
            window.dispatchEvent(new CustomEvent('navigate-tab', { detail: { tab: 'study', payload: ad } }));
            onClose();
            return;
        }
        if (act === 'open_miron') {
            onClose();
            shell.openMiron?.(ad.prompt || null, Boolean(ad.autoSend));
            return;
        }
        if (act === 'open_live_session') {
            onClose();
            window.dispatchEvent(new CustomEvent('miron:open-live-session', { detail: ad.detail || ad }));
            return;
        }
        if (act === 'open_premium') {
            onClose();
            window.dispatchEvent(new CustomEvent('open-premium-modal'));
            return;
        }
        if (act === 'open_missions') {
            const targetSubTab = ['daily', 'network', 'milestones'].includes(ad.tab) ? ad.tab : 'daily';
            onClose();
            window.dispatchEvent(new CustomEvent('navigate-tab', {
                detail: { tab: 'profile', payload: { action: 'open_mission_control', tab: targetSubTab } }
            }));
            window.dispatchEvent(new CustomEvent('open-mission-control', { detail: { tab: targetSubTab } }));
            return;
        }
        if (ad.tab) {
            window.dispatchEvent(new CustomEvent('navigate-tab', { detail: { tab: ad.tab, payload: ad.payload || ad } }));
            onClose();
        }
    };

    const formatTime = (isoString) => {
        const date = new Date(isoString);
        const diffInMins = Math.floor((new Date() - date) / 60000);
        if (diffInMins < 60) return `${diffInMins}m ago`;
        const diffInHours = Math.floor(diffInMins / 60);
        if (diffInHours < 24) return `${diffInHours}h ago`;
        return `${Math.floor(diffInHours / 24)}d ago`;
    };

    return (
        <div className="activity-overlay" onClick={onClose}>
            <div className="pulse-container" onClick={e => e.stopPropagation()}>
                <header className="pulse-header" style={{ justifyContent: 'flex-start', gap: '1.5rem', alignItems: 'center' }}>
                    <button className="icon-button" onClick={onClose}>
                        <i className="fas fa-chevron-left"></i>
                    </button>
                    <h1 style={{ margin: 0, paddingBottom: '2px', color: 'var(--text-primary-dark)' }}>{t('activity_title', user?.sex, 'Activity')}</h1>
                </header>

                <main className="pulse-scroll">
                    <div className="pulse-section-label">{t('activity_recent', user?.sex, 'Recent Activity')}</div>
                    {loading ? (
                        <div style={{textAlign: 'center', padding: '2rem', color: '#888'}}><i className="fas fa-circle-notch fa-spin"></i> {t('activity_syncing', user?.sex, 'Synchronizing...')}</div>
                    ) : notifications.length === 0 ? (
                        <div style={{textAlign: 'center', padding: '3rem', color: '#666'}}>
                            <i className="fas fa-bell-slash" style={{fontSize: '2rem', marginBottom: '1rem'}}></i>
                            <p>{t('activity_empty', user?.sex, 'No new activity right now.')}</p>
                        </div>
                    ) : notifications.map(n => {
                        const actionable = hasActionTarget(n);
                        const coinReward = extractCoinReward(n);
                        const cta = getActionMeta(n);
                        const isRewardCard = n.type === 'reward' || coinReward > 0;
                        return (
                            <div
                                key={n.id}
                                className={`pulse-item type-${n.type} ${isRewardCard ? 'is-reward-card' : ''} ${!n.is_read ? 'unread' : ''}`}
                                style={actionable ? { cursor: 'pointer' } : undefined}
                                onClick={actionable ? () => handleAction(n) : undefined}
                            >
                                <div className={`p-icon-box ${isRewardCard ? 'is-reward' : ''}`}>
                                    <i className={`fa-solid ${n.icon || (coinReward > 0 ? 'fa-coins' : 'fa-bell')}`}></i>
                                    {coinReward > 0 && n.icon && n.icon !== 'fa-coins' && (
                                        <span className="p-icon-coin-dot"><i className="fas fa-coins"></i></span>
                                    )}
                                </div>
                                <div className="p-content">
                                    <div className="p-meta">
                                        <h3>{n.title}</h3>
                                        <div className="p-meta-right">
                                            {coinReward > 0 && (
                                                <span className="p-coin-pill">
                                                    <i className="fas fa-coins"></i> +{coinReward}
                                                </span>
                                            )}
                                            <span className="p-time">{formatTime(n.created_at)}</span>
                                            {!n.is_read && <span className="p-unread-dot" aria-label="Unread"></span>}
                                        </div>
                                    </div>
                                    <p className="p-desc">{n.description}</p>
                                    {n.insight && (
                                        <div className="miron-insight-box">"{n.insight}"</div>
                                    )}
                                    {actionable && (
                                        <div className="p-action-row">
                                            <button
                                                type="button"
                                                className={`p-btn primary ${cta.tone === 'gold' ? 'is-gold' : ''}`}
                                                onClick={(e) => { e.stopPropagation(); handleAction(n); }}
                                            >
                                                <i className={`fas ${cta.icon}`}></i>
                                                <span>{cta.label}</span>
                                                <i className="fas fa-arrow-right p-btn-arrow"></i>
                                            </button>
                                        </div>
                                    )}
                                </div>
                            </div>
                        );
                    })}
                </main>
            </div>
        </div>
    );
};

export default ActivityHub;