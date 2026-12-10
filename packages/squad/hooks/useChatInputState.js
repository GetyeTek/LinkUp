import { useState, useRef, useEffect } from 'react';

const readDraft = (draftKey) => {
    if (!draftKey) return '';
    try {
        return localStorage.getItem(`linkup_draft_${draftKey}`) || '';
    } catch (e) {
        return '';
    }
};

const writeDraft = (draftKey, text) => {
    if (!draftKey) return;
    try {
        const storageKey = `linkup_draft_${draftKey}`;
        if (text && text.trim().length > 0) {
            localStorage.setItem(storageKey, text);
        } else {
            localStorage.removeItem(storageKey);
        }
        window.dispatchEvent(new CustomEvent('linkup:draft-changed', {
            detail: { draftKey, text: text && text.trim().length > 0 ? text : '' }
        }));
    } catch (e) {}
};

export const useChatInputState = (presenceChannelRef, setAlertNotice, draftKey = null, isEditing = false) => {
    const [input, setInput] = useState(() => readDraft(draftKey));
    const [pendingAttachments, setPendingAttachments] = useState([]);
    const [isUploading, setIsUploading] = useState(false);
    const [uploadProgress, setUploadProgress] = useState(0);
    
    const typingTimeoutRef = useRef(null);
    const localTypingRef = useRef(false);
    const prevDraftKeyRef = useRef(draftKey);

    useEffect(() => {
        if (prevDraftKeyRef.current !== draftKey) {
            prevDraftKeyRef.current = draftKey;
            if (!isEditing) {
                setInput(readDraft(draftKey));
            }
        }
    }, [draftKey, isEditing]);

    const handleInputChange = (val) => {
        setInput(val);
        if (!isEditing && draftKey) {
            writeDraft(draftKey, val);
        }
        if (presenceChannelRef.current) {
            const isTypingNow = val.length > 0;
            
            if (isTypingNow && !localTypingRef.current) {
                presenceChannelRef.current.track({ isTyping: true, updatedAt: Date.now() }).catch(e => console.error("Track error:", e));
                localTypingRef.current = true;
            } else if (!isTypingNow && localTypingRef.current) {
                presenceChannelRef.current.track({ isTyping: false, updatedAt: Date.now() }).catch(e => console.error("Track error:", e));
                localTypingRef.current = false;
            }
            
            if (typingTimeoutRef.current) clearTimeout(typingTimeoutRef.current);
            if (isTypingNow) {
                typingTimeoutRef.current = setTimeout(() => {
                    if (presenceChannelRef.current) presenceChannelRef.current.track({ isTyping: false, updatedAt: Date.now() });
                    localTypingRef.current = false;
                }, 2500);
            }
        }
    };

    const handleFileSelect = (e) => {
        const files = Array.from(e.target.files);
        if (!files.length) return;
        
        let validFiles = files;
        if (pendingAttachments.length + files.length > 10) {
            setAlertNotice({ title: "Limit Reached", msg: "You can only attach up to 10 files at once." });
            const remainingSlots = 10 - pendingAttachments.length;
            validFiles = files.slice(0, remainingSlots);
        }
        
        const oversized = validFiles.find(f => f.size > 10 * 1024 * 1024);
        if (oversized) {
            setAlertNotice({ title: "File too large", msg: "One or more files exceed the 10MB limit." });
            e.target.value = null;
            return;
        }
        
        const processed = validFiles.map(file => ({
            file,
            previewUrl: file.type.startsWith('image/') || file.type.startsWith('video/') ? URL.createObjectURL(file) : null
        }));
        
        setPendingAttachments(prev => [...prev, ...processed]);
        e.target.value = null;
    };

    const clearTypingPresence = () => {
        if (typingTimeoutRef.current) clearTimeout(typingTimeoutRef.current);
        if (presenceChannelRef.current && localTypingRef.current) {
            presenceChannelRef.current.track({ isTyping: false, updatedAt: Date.now() });
            localTypingRef.current = false;
        }
    };

    const clearDraft = () => {
        if (draftKey) writeDraft(draftKey, '');
    };

    return {
        input, setInput,
        pendingAttachments, setPendingAttachments,
        isUploading, setIsUploading,
        uploadProgress, setUploadProgress,
        handleInputChange, handleFileSelect, clearTypingPresence, clearDraft
    };
};