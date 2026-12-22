export { supabase } from './supabaseClient.js';
export { PlatformProvider, usePlatform } from './PlatformProvider.jsx';
export { registerComponent, getComponent } from './ComponentRegistry.js';
export { useGeminiAudio } from './hooks/useGeminiAudio.js';
export { useGlobalSwipe } from './hooks/useGlobalSwipe.js';
export { logQuestionAttempt, logBatchQuestionAttempts, evaluateQuestionAnswer } from './tracking.js';
export { telemetry } from './telemetry.js';
export { GoldBadge } from './components/GoldBadge.jsx';
export { default as FullscreenMediaGallery } from './components/FullscreenMediaGallery.jsx';
export { default as BookPageCanvas } from './components/BookPageCanvas.jsx';
export { default as MironVoiceIcon } from './components/MironVoiceIcon.jsx';
export { unpackBookPayload } from './bookShield.js';
export * from './deviceSession.js';
import translations from './translations.json';
export { translations };
const translateText = (lang, key, sexOrFallback = null, fallback = null) => {
    const activeLang = lang || (typeof localStorage !== 'undefined' && localStorage.getItem('linkup_language')) || 'en';
    const dict = translations[activeLang] || translations['en'] || {};
    const val = dict[key];
    if (val && typeof val === 'object') {
        const s = (sexOrFallback === 'male' || sexOrFallback === 'female') ? sexOrFallback : 'polite';
        return val[s] || val['polite'] || val['male'] || fallback || key;
    }
    if (typeof val === 'string') return val;
    if (typeof sexOrFallback === 'string' && sexOrFallback !== 'male' && sexOrFallback !== 'female') return sexOrFallback;
    return fallback || key;
};
export { translateText };
export const MIRON_AVATAR_URL = "https://linkup-gateway.getyeteklu2.workers.dev/storage/v1/object/public/avatars/Miron/20260706_101739.png";

export const getAvatarFallback = (name) => {
    if (!name || name === 'Deleted Account' || name === 'Unknown User') {
        return 'data:image/svg+xml;utf8,<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><rect width="100" height="100" fill="%231e1e1e"/><text x="50" y="65" font-size="45" text-anchor="middle">👻</text></svg>';
    }
    return `https://ui-avatars.com/api/?name=${encodeURIComponent(name)}&background=1e1e1e&color=42d7b8`;
};

export const getCachedBook = (query) => {
    if (!query) return null;
    try {
        const raw = localStorage.getItem('linkup_books_catalog');
        if (!raw) return null;
        const list = JSON.parse(raw);
        const q = String(query).trim().toLowerCase();
        return list.find(b => 
            (b.id && b.id.toLowerCase() === q) || 
            (b.course_code && b.course_code.toLowerCase() === q) ||
            (b.title && b.title.toLowerCase() === q)
        ) || null;
    } catch (e) {
        return null;
    }
};

export const getCachedBookCover = (query) => {
    return getCachedBook(query)?.cover_url || null;
};

export const getAvailableCourseTags = () => {
    try {
        const raw = localStorage.getItem('linkup_books_catalog');
        if (!raw) return [];
        const list = JSON.parse(raw);
        if (!Array.isArray(list)) return [];
        return list
            .filter(b => !b.isExamTrigger && !b.isFlashcardTrigger && !b.isCheatSheetTrigger && !b.isAmharicNotesTrigger)
            .map(b => ({
                code: b.course_code || '',
                name: b.friendly_name || (b.title || '').replace(/^General\s+/i, ''),
                title: b.title || '',
                icon: b.icon || 'fa-book-open'
            }))
            .filter((v, idx, arr) => arr.findIndex(t => t.name.toLowerCase() === v.name.toLowerCase()) === idx);
    } catch (e) {
        return [];
    }
};