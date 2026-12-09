import React from 'react';
import { usePlatform } from '@linkup-platform/sdk-core';
import './MessageContextMenu.css';

const MessageContextMenu = ({
    activeMenu,
    onClose,
    onReply,
    onCopy,
    onDownload,
    onDownloadAllRequest,
    onForward,
    onEdit,
    onPin,
    onDeleteRequest,
    canDownload = true,
    canForward = true,
    canPin = false,
    canDeleteAny = false
}) => {
    const { t } = usePlatform();
    if (!activeMenu) return null;
    const { msg, isMine, x, y } = activeMenu;

    return (
        <div className="unified-ctx-menu" style={{ left: x, top: y }}>
            {!isMine && (
                <button className="unified-ctx-btn" onClick={() => { onReply(msg); onClose(); }}>
                    <i className="fa-solid fa-reply"></i> {t('sq_ctx_reply', 'Reply')}
                </button>
            )}
            {msg.text && (
                <button className="unified-ctx-btn" onClick={() => { onCopy(msg.text); onClose(); }}>
                    <i className="fa-solid fa-copy"></i> {t('sq_ctx_copy', 'Copy Text')}
                </button>
            )}
            {(() => {
                const downloadableAttachments = msg.attachments?.filter(a => a && a.type !== 'poll' && a.type !== 'book_quote' && a.url) || [];
                return canDownload && downloadableAttachments.length > 0 && (
                    <button className="unified-ctx-btn" onClick={() => {
                        if (downloadableAttachments.length > 1) {
                            onDownloadAllRequest(downloadableAttachments);
                        } else {
                            onDownload(downloadableAttachments[0].url, downloadableAttachments[0].name);
                        }
                        onClose();
                    }}>
                        <i className="fa-solid fa-download"></i> {downloadableAttachments.length > 1 ? t('sq_ctx_dl_all', 'Download All Files') : t('sq_ctx_dl_file', 'Download File')}
                    </button>
                );
            })()}
            {canForward && (
                <button className="unified-ctx-btn" onClick={() => { onForward(msg); onClose(); }}>
                    <i className="fa-solid fa-share"></i> {t('sq_ctx_forward', 'Forward')}
                </button>
            )}
            {(() => {
                const isBookQuote = msg.attachments?.some(a => a?.type === 'book_quote');
                return isMine && !isBookQuote && (
                    <button className="unified-ctx-btn" onClick={() => { onEdit(msg); onClose(); }}>
                        <i className="fa-solid fa-pen"></i> {t('common_edit', 'Edit')}
                    </button>
                );
            })()}
            {canPin && (
                <button className="unified-ctx-btn" onClick={() => { onPin(msg); onClose(); }}>
                    <i className="fa-solid fa-thumbtack"></i> {t('mod_pin', 'Pin')}
                </button>
            )}
            {(() => {
                const isPoll = msg.attachments && msg.attachments.length > 0 && msg.attachments[0].type === 'poll';
                const pollData = isPoll ? msg.attachments[0].poll_data : null;
                // Security: RLS restricts UPDATE to sender. Admins should use "Admin Delete" instead of "Stop Poll".
                return isPoll && isMine && !pollData?.is_stopped && (
                    <button className="unified-ctx-btn" onClick={() => { onDeleteRequest(msg.id, true); onClose(); }}>
                        <i className="fa-solid fa-stop-circle"></i> {t('stop_poll', 'Stop Poll')}
                    </button>
                );
            })()}
            {(isMine || canDeleteAny) && (
                <button className="unified-ctx-btn delete" onClick={() => { onDeleteRequest(msg.id, false); onClose(); }}>
                    <i className="fa-solid fa-trash"></i> {isMine ? t('common_delete', 'Delete') : t('sq_ctx_admin_del', 'Admin Delete')}
                </button>
            )}
        </div>
    );
};

export default MessageContextMenu;