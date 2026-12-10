import React, { useState, useEffect } from 'react';
import { getAvatarFallback, usePlatform } from '@linkup-platform/sdk-core';

const getDraftPreview = (keys) => {
    for (const k of keys) {
        if (!k) continue;
        try {
            const val = localStorage.getItem(`linkup_draft_${k}`);
            if (val && val.trim()) return val.trim();
        } catch (e) {}
    }
    return '';
};

const MessagesFeed = ({
    activeView,
    handleScroll,
    forwardTargetMsg,
    handleExecuteForward,
    shell,
    setIsNotesOpen,
    setToastNotice,
    conversations,
    handleChatClick,
    isSessionLive,
    onlineUsers,
    formatTime,
    activeChatId,
    isNotesOpen
}) => {
    const { t } = usePlatform();
    const [, setDraftTick] = useState(0);

    useEffect(() => {
        const refreshDrafts = () => setDraftTick(n => n + 1);
        window.addEventListener('linkup:draft-changed', refreshDrafts);
        return () => window.removeEventListener('linkup:draft-changed', refreshDrafts);
    }, []);

    const notesDraft = getDraftPreview(['my_notes']);

    return (
        <div id="messages-view" className={`hub-view ${activeView === 'messages' ? 'active' : ''}`} onScroll={handleScroll} style={{ overflowY: 'auto', height: '100%' }}>
            <div className="messages-list">
                
                {/* Static Miron Entry (Bot) */}
                <div className="messages-list-item miron-chat-card" onClick={() => {
                    handleChatClick('miron');
                }}>
                    <div className="miron-avatar-orb">
                        <span className="material-symbols-outlined">auto_awesome</span>
                    </div>
                    <div className="message-info">
                        <div className="name">Miron</div>
                        <div className="typewriter-wrapper">
                            <span className="typewriter-text">{t('connect_miron_typewriter', 'Ask me anything about your courses...')}</span>
                            <span className="blinking-cursor"></span>
                        </div>
                    </div>
                </div>

                {/* My Notes Entry */}
                <div 
                    className={`messages-list-item ${isNotesOpen ? 'active-chat-item' : ''}`} 
                    style={{ 
                        background: isNotesOpen ? 'rgba(66, 215, 184, 0.12)' : 'rgba(66, 215, 184, 0.05)', 
                        border: isNotesOpen ? '1px solid var(--accent-teal)' : '1px solid rgba(66, 215, 184, 0.2)' 
                    }} 
                    onClick={() => {
                        handleChatClick('notes');
                    }}
                >
                    <div style={{ width: '50px', height: '50px', borderRadius: '50%', background: '#42d7b8', color: '#000', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '1.2rem', flexShrink: 0 }}>
                        <i className="fas fa-bookmark"></i>
                    </div>
                    <div className="message-info">
                        <div className="name" style={{ color: '#42d7b8' }}>{t('my_notes', 'My Notes')}</div>
                        <div className="last-message">
                            {notesDraft ? (
                                <><span className="draft-prefix">{t('connect_draft_prefix', 'Draft: ')}</span>{notesDraft}</>
                            ) : (() => {
                                const note = conversations.find(c => c.type === 'notes');
                                if (!note) return t('my_notes_subtitle', 'Save thoughts, files, or links here...');
                                return note.last_message_text?.trim() || t('my_notes_subtitle', 'Save thoughts, files, or links here...');
                            })()}
                        </div>
                    </div>
                </div>

                {conversations
                    .filter(c => c.type === 'dm' || c.type === 'group')
                    .sort((a, b) => new Date(b.last_message_at || b.created_at || 0) - new Date(a.last_message_at || a.created_at || 0))
                    .map(chat => {
                        const isDm = chat.type === 'dm';
                        const isClass = !isDm && chat.metadata?.focus === 'Class';
                        const title = isDm ? chat.other_user_name : chat.title;
                        const avatar = isDm ? chat.other_user_avatar : chat.avatar_url;
                        const isActiveChat = activeChatId === chat.conversation_id;
                        return (
                            <div className={`messages-list-item ${isActiveChat ? 'active-chat-item' : ''}`} key={chat.conversation_id} onClick={() => handleChatClick(chat)}>
                                <div style={{ position: 'relative', width: '50px', height: '50px', flexShrink: 0 }}>
                                    {isDm ? (
                                        <img src={avatar || getAvatarFallback(title)} onError={(e) => { e.target.onerror = null; e.target.src = getAvatarFallback(title); }} alt="Avatar" style={{ width: '100%', height: '100%', borderRadius: '50%', objectFit: 'cover' }} />
                                    ) : (
                                        <>
                                            {isSessionLive(chat.metadata) && (
                                                <div className={`list-live-pulse-ring ${isClass ? 'square' : ''}`}></div>
                                            )}
                                            <div 
                                                className={`group-avatar-shell ${isClass ? 'avatar-shape-squircle' : 'avatar-shape-circle'}`}
                                                style={{ width: '100%', height: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '1.2rem', overflow: 'hidden', position: 'relative', zIndex: 2 }}
                                            >
                                                {chat.avatar_url ? (
                                                    <img src={chat.avatar_url} style={{width:'100%', height:'100%', objectFit:'cover'}} alt="Group" />
                                                ) : (
                                                    <i className={`fas ${isClass ? 'fa-chalkboard-user' : 'fa-layer-group'}`}></i>
                                                )}
                                            </div>
                                            <span className={`avatar-type-badge ${isClass ? 'class-badge' : 'squad-badge'}`} title={isClass ? 'Official Class Section' : 'Study Squad'}>
                                                <i className={`fas ${isClass ? 'fa-graduation-cap' : 'fa-users'}`}></i>
                                            </span>
                                        </>
                                    )}
                                    {isDm && onlineUsers.has(chat.other_user_id) && (
                                        <div style={{ position: 'absolute', bottom: '0', right: '0', width: '12px', height: '12px', background: '#42d7b8', borderRadius: '50%', border: '2px solid #1e1e1e', zIndex: 3 }}></div>
                                    )}
                                </div>
                                <div className="message-info">
                                    <div className="name" style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                                        {title}
                                        {!isDm && (
                                            <span className={`squad-type-pill ${isClass ? 'class-pill' : 'squad-pill'}`}>
                                                <i className={`fas ${isClass ? 'fa-graduation-cap' : 'fa-layer-group'}`}></i>
                                                {isClass ? 'CLASS' : (chat.metadata?.focus || 'SQUAD')}
                                            </span>
                                        )}
                                    </div>
                                    <div className="last-message">
                                        {(() => {
                                            const draft = getDraftPreview([chat.conversation_id, isDm && chat.other_user_id ? `dm_${chat.other_user_id}` : null]);
                                            if (draft) {
                                                return <><span className="draft-prefix">{t('connect_draft_prefix', 'Draft: ')}</span>{draft}</>;
                                            }
                                            return chat.last_message_text?.trim()
                                                ? chat.last_message_text
                                                : (isDm ? t('connect_no_messages_yet', 'No messages yet') : t('connect_group_established', 'Group established'));
                                        })()}
                                    </div>
                                </div>
                                <div className="message-meta">
                                    <span>{formatTime(chat.last_message_at)}</span>
                                    {chat.unread_count > 0 && <div className="unread-badge">{chat.unread_count > 99 ? '99+' : chat.unread_count}</div>}
                                </div>
                            </div>
                        )
                    })}
            </div>
        </div>
    );
};

export default MessagesFeed;