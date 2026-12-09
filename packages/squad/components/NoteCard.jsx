import React from 'react';
import { usePlatform } from '@linkup-platform/sdk-core';
import './NoteCard.css';

const NoteCard = ({ m, activeMenu, setActiveMenu, handleDownload, formatTime }) => {
    const { t } = usePlatform();
    const isMenuOpen = activeMenu?.msg?.id === m.id;
    
    return (
        <div 
            className="note-card"
            style={{ zIndex: isMenuOpen ? 100 : 1 }}
            onClick={(e) => {
                e.stopPropagation();
                if (isMenuOpen) {
                    setActiveMenu(null);
                    return;
                }
                
                let x = e.clientX || (e.touches && e.touches[0].clientX);
                let y = e.clientY || (e.touches && e.touches[0].clientY);
                
                if (!x || !y) {
                    const rect = e.currentTarget.getBoundingClientRect();
                    x = rect.left + rect.width / 2;
                    y = rect.top + rect.height / 2;
                }
                
                const menuW = 140;
                const menuH = 100;
                
                if (x + menuW > window.innerWidth - 20) x = window.innerWidth - menuW - 20;
                if (y + menuH > window.innerHeight - 80) y = window.innerHeight - menuH - 80;
                if (y < 80) y = 80;
                
                setActiveMenu({ msg: m, x, y });
            }}
        >
            {m.forward_meta && (
                <div className="note-forward-indicator">
                    <div className="note-forward-bar"></div>
                    <div className="note-forward-info">
                        <span className="note-forward-label">{t('forwarded_message', 'Forwarded message')}</span>
                        <span className="note-forward-from">
                            {m.forward_meta.original_sender_name || 'Classmate'}
                            {m.forward_meta.original_conversation_title && (
                                <span className="note-forward-origin"> • {m.forward_meta.original_conversation_title}</span>
                            )}
                        </span>
                    </div>
                </div>
            )}
            {m.text && <div className="note-text">{m.text}</div>}
    
            {m.attachments?.map((att, i) => (
                <div key={i} className="note-attachment" style={{ width: '100%' }}>
                    {att.type === 'book_quote' ? (
                        <div className="chat-book-quote-card" style={{ marginTop: '6px' }}>
                            <div className="cbq-topbar">
                                <div className="cbq-book-info">
                                    <span className="cbq-type-badge"><i className="fas fa-bookmark"></i> {t('textbook_excerpt', 'TEXTBOOK EXCERPT')}</span>
                                    <span className="cbq-title">{att.book_title || att.course_code || t('ml_curriculum_book', 'Textbook')}</span>
                                </div>
                                <span className="cbq-page-pill">{t('ml_badge_page', 'Page {p}').replace('{p}', String(att.page_number))}</span>
                            </div>
                            <div className="cbq-body">
                                <p className="cbq-text">{att.text}</p>
                            </div>
                            {att.book_id && (
                                <div 
                                    className="cbq-footer"
                                    onClick={(e) => {
                                        e.stopPropagation();
                                        window.dispatchEvent(new CustomEvent('navigate-tab', {
                                            detail: {
                                                tab: 'study',
                                                payload: {
                                                    action: 'resume_book',
                                                    book_id: att.book_id,
                                                    title: att.book_title,
                                                    course_code: att.course_code,
                                                    page: att.page_number
                                                }
                                            }
                                        }));
                                    }}
                                >
                                    <span>{t('read_in_book', 'Read in Book')}</span>
                                    <i className="fas fa-arrow-right"></i>
                                </div>
                            )}
                        </div>
                    ) : att.type && att.type.startsWith('image/') ? (
                        <img src={att.url} alt="Note Attachment" className="note-image" />
                    ) : (
                        <div className="note-file-box" onClick={(e) => { e.stopPropagation(); handleDownload(att.url, att.name); }}>
                            <div className="note-file-icon"><i className="fas fa-file"></i></div>
                            <div className="note-file-info">
                                <span className="note-file-name">{att.name}</span>
                                <span className="note-file-size">{(att.size / 1024 / 1024).toFixed(2)} MB</span>
                            </div>
                        </div>
                    )}
                </div>
            ))}
            <span className="note-time">{formatTime(m.created_at)}</span>
        </div>
    );
};

export default NoteCard;