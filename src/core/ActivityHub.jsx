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
            onClose();
            window.dispatchEvent(new CustomEvent('navigate-tab', { detail: { tab: 'profile' } }));
            setTimeout(() => window.dispatchEvent(new CustomEvent('open-mission-control', { detail: ad })), 120);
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
                        return (
                            <div
                                key={n.id}
                                className={`pulse-item type-${n.type} ${!n.is_read ? 'unread' : ''}`}
                                style={actionable ? { cursor: 'pointer' } : undefined}
                                onClick={actionable ? () => handleAction(n) : undefined}
                            >
                                <div className="p-icon-box"><i className={`fa-solid ${n.icon || 'fa-bell'}`}></i></div>
                                <div className="p-content">
                                    <div className="p-meta">
                                        <h3>{n.title}</h3>
                                        <span className="p-time">{formatTime(n.created_at)}</span>
                                    </div>
                                    <p className="p-desc">{n.description}</p>
                                    {n.insight && (
                                        <div className="miron-insight-box">"{n.insight}"</div>
                                    )}
                                    {actionable && (
                                        <div className="p-action-row">
                                            <button
                                                type="button"
                                                className="p-btn primary"
                                                onClick={(e) => { e.stopPropagation(); handleAction(n); }}
                                            >
                                                {t('activity_view', user?.sex, 'View')}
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