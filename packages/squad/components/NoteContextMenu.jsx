import React from 'react';
import { usePlatform } from '@linkup-platform/sdk-core';
import './NoteContextMenu.css';

const NoteContextMenu = ({ activeMenu, handleCopy, handleDownload, deleteNote, onForward }) => {
    const { t } = usePlatform();
    if (!activeMenu) return null;
    
    return (
        <div className="notes-ctx-menu" style={{ left: activeMenu.x, top: activeMenu.y }}>
            {onForward && (
                <button className="notes-ctx-btn" onClick={() => onForward(activeMenu.msg)}>
                    <i className="fa-solid fa-share"></i> {t('sq_ctx_forward_note', 'Forward Note')}
                </button>
            )}
            {activeMenu.msg.text && (
                <button className="notes-ctx-btn" onClick={() => handleCopy(activeMenu.msg.text)}>
                    <i className="fa-solid fa-copy"></i> {t('sq_ctx_copy', 'Copy Text')}
                </button>
            )}
            {(() => {
                const fileAttachment = activeMenu.msg.attachments?.find(a => a && a.url && a.type !== 'book_quote' && a.type !== 'poll');
                return fileAttachment && (
                    <button className="notes-ctx-btn" onClick={() => handleDownload(fileAttachment.url, fileAttachment.name)}>
                        <i className="fa-solid fa-download"></i> {t('sq_ctx_dl_file', 'Download File')}
                    </button>
                );
            })()}
            <button className="notes-ctx-btn delete" onClick={() => deleteNote(activeMenu.msg.id)}>
                <i className="fa-solid fa-trash"></i> {t('notes_delete_note', 'Delete Note')}
            </button>
        </div>
    );
};

export default NoteContextMenu;