import React, { useState, useEffect } from 'react';
import { usePlatform } from '@linkup-platform/sdk-core';

const getSquadDraft = (convId) => {
    if (!convId) return '';
    try {
        const val = localStorage.getItem(`linkup_draft_${convId}`);
        return val && val.trim() ? val.trim() : '';
    } catch (e) { return ''; }
};

const SquadsFeed = ({
    activeView,
    handleScroll,
    setIsGroupCreatorOpen,
    conversations,
    suggestedSquads,
    campusClasses,
    handleChatClick,
    isSessionLive,
    formatTime,
    forwardTargetMsg,
    setToastNotice,
    setGlobalNotice,
    setMountedChats,
    setActiveChatId,
    handleJoinSquad,
    joiningSquadId,
    activeChatId
}) => {
    const { t } = usePlatform();
    const [, setDraftTick] = useState(0);

    useEffect(() => {
        const refreshDrafts = () => setDraftTick(n => n + 1);
        window.addEventListener('linkup:draft-changed', refreshDrafts);
        return () => window.removeEventListener('linkup:draft-changed', refreshDrafts);
    }, []);
    
    const myClasses = conversations
        .filter(c => c.type === 'group' && c.metadata?.focus === 'Class')
        .sort((a, b) => new Date(b.last_message_at || b.created_at || 0) - new Date(a.last_message_at || a.created_at || 0));

    const mySquads = conversations
        .filter(c => c.type === 'group' && c.metadata?.focus !== 'Class')
        .sort((a, b) => new Date(b.last_message_at || b.created_at || 0) - new Date(a.last_message_at || a.created_at || 0));

    const handlePreviewJoin = (chat) => {
        if (forwardTargetMsg) {
            setToastNotice(t('sq_join_before_forward', 'You must join this group first to forward messages.'));
            return;
        }
        if (chat.metadata?.privacy === 'private') {
            setGlobalNotice(t('sq_private_group_notice', 'This group is private. You need an invite link to join.'));
            return;
        }
        const previewChat = {
            conversation_id: chat.conversation_id,
            type: 'group',
            title: chat.title,
            metadata: chat.metadata,
            is_preview: true
        };
        setMountedChats(prev => ({ ...prev, [chat.conversation_id]: previewChat }));
        setActiveChatId(chat.conversation_id);
    };

    return (
        <div id="squads-view" className={`hub-view ${activeView === 'squads' || activeView === 'class' ? 'active' : ''}`} onScroll={handleScroll} style={{ overflowY: 'auto', height: '100%', padding: '1.5rem' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1.5rem' }}>
                <h3 style={{ fontSize: '1.1rem', fontWeight: '600' }}>
                    {activeView === 'class' ? t('your_classes', 'Your Classes') : t('your_groups', 'Your Groups')}
                </h3>
                <button 
                    style={{ background: 'var(--accent-teal)', color: '#000', border: 'none', padding: '8px 16px', borderRadius: '10px', fontWeight: '700', cursor: 'pointer' }} 
                    onClick={() => setIsGroupCreatorOpen(activeView === 'class' ? 'class' : 'academic')}
                >
                    <i className="fas fa-plus"></i> {t('new', 'New')} {activeView === 'class' ? t('class_singular', 'Class') : t('group_singular', 'Group')}
                </button>
            </div>

            <div className="messages-list" style={{ padding: 0 }}>
                {activeView === 'class' ? (
                    /* --- CLASS VIEW PORT --- */
                    <>
                        {myClasses.length === 0 ? (
                            <div style={{ textAlign: 'center', color: '#666', padding: '2rem 1rem', fontStyle: 'italic', fontSize: '0.85rem' }}>
                                {t('connect_no_classes_joined', "You haven't joined any official classes yet.")}
                            </div>
                        ) : (
                            myClasses.map(chat => (
                                <div className={`messages-list-item ${activeChatId === chat.conversation_id ? 'active-chat-item' : ''}`} key={chat.conversation_id} onClick={() => handleChatClick(chat)}>
                                    <div style={{ position: 'relative', width: '50px', height: '50px', flexShrink: 0 }}>
                                        {isSessionLive(chat.metadata) && <div className="list-live-pulse-ring square"></div>}
                                        <div className="group-avatar-shell avatar-shape-squircle" style={{ width: '100%', height: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '1.2rem', overflow: 'hidden' }}>
                                            {chat.avatar_url ? <img src={chat.avatar_url} style={{width:'100%', height:'100%', objectFit:'cover'}} alt="Group" /> : <i className="fas fa-chalkboard-user"></i>}
                                        </div>
                                        <span className="avatar-type-badge class-badge" title="Official Class Section">
                                            <i className="fas fa-graduation-cap"></i>
                                        </span>
                                    </div>
                                    <div className="message-info">
                                        <div className="name" style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                                            {chat.title} 
                                            <span className="squad-type-pill class-pill"><i className="fas fa-graduation-cap"></i> {t('class_singular', 'CLASS')}</span>
                                        </div>
                                        <div className="last-message">
                                            {(() => {
                                                const draft = getSquadDraft(chat.conversation_id);
                                                return draft ? <><span className="draft-prefix">{t('connect_draft_prefix', 'Draft: ')}</span>{draft}</> : (chat.last_message_text || t('connect_class_established', 'Class established'));
                                            })()}
                                        </div>
                                    </div>
                                    <div className="message-meta">
                                        <span>{formatTime(chat.last_message_at)}</span>
                                        {chat.unread_count > 0 && <div className="unread-badge">{chat.unread_count > 99 ? '99+' : chat.unread_count}</div>}
                                    </div>
                                </div>
                            ))
                        )}

                        <div className="squads-delimiter"><span>{t('campus_classes', 'Campus Classes')}</span></div>
                        
                        {campusClasses.filter(c => !c.is_member).length > 0 ? (
                            campusClasses.filter(c => !c.is_member).map(chat => (
                                <div className="messages-list-item suggested" key={chat.conversation_id} onClick={() => handlePreviewJoin(chat)}>
                                    <div style={{ position: 'relative', width: '50px', height: '50px', flexShrink: 0 }}>
                                        {isSessionLive(chat.metadata) && <div className="list-live-pulse-ring square"></div>}
                                        <div className="group-avatar-shell avatar-shape-squircle" style={{ width: '100%', height: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '1.2rem', overflow: 'hidden' }}>
                                            {chat.avatar_url ? <img src={chat.avatar_url} style={{width:'100%', height:'100%', objectFit:'cover'}} alt="Class" /> : <i className="fas fa-chalkboard-user"></i>}
                                        </div>
                                        <span className="avatar-type-badge class-badge" title="Official Class Section">
                                            <i className="fas fa-graduation-cap"></i>
                                        </span>
                                    </div>
                                    <div className="message-info">
                                        <div className="name" style={{ display: 'flex', alignItems: 'center', gap: '6px', color: 'var(--text-primary-dark)' }}>
                                            {chat.title} 
                                            <span className="squad-type-pill class-pill"><i className="fas fa-graduation-cap"></i> {t('class_singular', 'CLASS')}</span>
                                            {chat.relevance_score >= 10 ? (
                                                <span style={{ fontSize: '0.65rem', background: 'rgba(255, 171, 64, 0.15)', color: '#ffab40', padding: '2px 6px', borderRadius: '4px' }}>{t('sq_friend_badge', 'Friend')}</span>
                                            ) : chat.relevance_score >= 5 ? (
                                                <span style={{ fontSize: '0.65rem', background: 'rgba(66, 215, 184, 0.15)', color: 'var(--accent-teal)', padding: '2px 6px', borderRadius: '4px' }}>{t('sq_dept_badge', 'Department')}</span>
                                            ) : null}
                                        </div>
                                        <div className="last-message" style={{color: '#888'}}>
                                            <i className="fas fa-user-circle" style={{marginRight: '4px'}}></i> {t('connect_by_owner', 'By {owner}').replace('{owner}', chat.owner_name)}
                                        </div>
                                    </div>
                                    <button className="squad-join-btn" style={{ minWidth: '70px', textAlign: 'center' }} onClick={(e) => handleJoinSquad(chat.conversation_id, e)} disabled={joiningSquadId === chat.conversation_id}>
                                        {joiningSquadId === chat.conversation_id ? <i className="fas fa-circle-notch fa-spin"></i> : t('join', 'Join')}
                                    </button>
                                </div>
                            ))
                        ) : (
                            <div style={{ textAlign: 'center', color: '#666', padding: '1rem', fontStyle: 'italic', fontSize: '0.85rem' }}>
                                {t('connect_no_campus_classes', 'No new classes available on your campus right now.')}
                            </div>
                        )}
                        
                        <div style={{ marginTop: '2rem', textAlign: 'center', padding: '1rem', background: 'rgba(255,255,255,0.02)', borderRadius: '12px', border: '1px dashed rgba(255,255,255,0.1)' }}>
                            <p style={{ margin: '0 0 10px 0', fontSize: '0.85rem', color: '#aaa' }}>{t('connect_cant_find_class', "Can't find your class section?")}</p>
                            <button style={{ background: 'transparent', color: 'var(--accent-teal)', border: '1px solid var(--accent-teal)', padding: '6px 12px', borderRadius: '8px', fontSize: '0.8rem', fontWeight: 600, cursor: 'pointer' }} onClick={() => setIsGroupCreatorOpen('class')}>
                                {t('connect_create_class_prompt', 'Create it and invite your batchmates')}
                            </button>
                        </div>
                    </>
                ) : (
                    /* --- STUDY GROUPS VIEW PORT --- */
                    <>
                        {mySquads.length === 0 ? (
                            <div style={{ textAlign: 'center', color: '#666', padding: '2rem 1rem', fontStyle: 'italic', fontSize: '0.85rem' }}>
                                {t('connect_no_groups_joined', "You haven't joined any academic groups yet.")}
                            </div>
                        ) : (
                            mySquads.map(chat => (
                                <div className={`messages-list-item ${activeChatId === chat.conversation_id ? 'active-chat-item' : ''}`} key={chat.conversation_id} onClick={() => handleChatClick(chat)}>
                                    <div style={{ position: 'relative', width: '50px', height: '50px', flexShrink: 0 }}>
                                        {isSessionLive(chat.metadata) && <div className="list-live-pulse-ring"></div>}
                                        <div className="group-avatar-shell avatar-shape-circle" style={{ width: '100%', height: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '1.2rem', overflow: 'hidden' }}>
                                            {chat.avatar_url ? <img src={chat.avatar_url} style={{width:'100%', height:'100%', objectFit:'cover'}} alt="Group" /> : <i className="fas fa-layer-group"></i>}
                                        </div>
                                        <span className="avatar-type-badge squad-badge" title="Study Group">
                                            <i className="fas fa-users"></i>
                                        </span>
                                    </div>
                                    <div className="message-info">
                                        <div className="name" style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                                            {chat.title} 
                                            <span className="squad-type-pill squad-pill"><i className="fas fa-layer-group"></i> {chat.metadata?.focus || 'SQUAD'}</span>
                                        </div>
                                        <div className="last-message">
                                            {(() => {
                                                const draft = getSquadDraft(chat.conversation_id);
                                                return draft ? <><span className="draft-prefix">{t('connect_draft_prefix', 'Draft: ')}</span>{draft}</> : (chat.last_message_text || t('connect_group_established', 'Group established'));
                                            })()}
                                        </div>
                                    </div>
                                    <div className="message-meta">
                                        <span>{formatTime(chat.last_message_at)}</span>
                                        {chat.unread_count > 0 && <div className="unread-badge">{chat.unread_count > 99 ? '99+' : chat.unread_count}</div>}
                                    </div>
                                </div>
                            ))
                        )}

                        <div className="squads-delimiter"><span>{t('suggested_groups', 'Suggested Groups')}</span></div>
                        
                        {suggestedSquads.length > 0 ? (
                            suggestedSquads.map(chat => (
                                <div className="messages-list-item suggested" key={chat.conversation_id} onClick={() => handlePreviewJoin(chat)}>
                                    <div style={{ position: 'relative', width: '50px', height: '50px', flexShrink: 0 }}>
                                        {isSessionLive(chat.metadata) && <div className="list-live-pulse-ring"></div>}
                                        <div className="group-avatar-shell avatar-shape-circle" style={{ width: '100%', height: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '1.2rem', overflow: 'hidden' }}>
                                            {chat.avatar_url ? <img src={chat.avatar_url} style={{width:'100%', height:'100%', objectFit:'cover'}} alt="Group" /> : <i className="fas fa-globe"></i>}
                                        </div>
                                        <span className="avatar-type-badge squad-badge" title="Study Group">
                                            <i className="fas fa-users"></i>
                                        </span>
                                    </div>
                                    <div className="message-info">
                                        <div className="name" style={{ display: 'flex', alignItems: 'center', gap: '6px', color: 'var(--text-primary-dark)' }}>
                                            {chat.title} 
                                            <span className="squad-type-pill squad-pill"><i className="fas fa-layer-group"></i> {chat.metadata?.focus || 'SQUAD'}</span>
                                        </div>
                                        <div className="last-message" style={{color: '#888'}}>
                                            <i className="fas fa-user" style={{marginRight: '4px'}}></i> {t('members_count', '{count} Members').replace('{count}', String(chat.member_count))}
                                        </div>
                                    </div>
                                    <button className="squad-join-btn" style={{ minWidth: '70px', textAlign: 'center' }} onClick={(e) => handleJoinSquad(chat.conversation_id, e)} disabled={joiningSquadId === chat.conversation_id}>
                                        {joiningSquadId === chat.conversation_id ? <i className="fas fa-circle-notch fa-spin"></i> : t('join', 'Join')}
                                    </button>
                                </div>
                            ))
                        ) : (
                            <div style={{ textAlign: 'center', color: '#666', padding: '1rem', fontStyle: 'italic', fontSize: '0.85rem' }}>
                                {t('connect_no_suggested_groups', 'No public study groups available right now. Be the first to create one!')}
                            </div>
                        )}
                    </>
                )}
            </div>
        </div>
    );
};

export default SquadsFeed;