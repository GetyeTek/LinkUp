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
export { default as CourseSetupGrid } from './components/CourseSetupGrid.jsx';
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

export const MAX_ENROLLED_COURSES = 10;

export const normalizeCourseKey = (code) => {
    return String(code || '').trim().toUpperCase().replace(/\s+/g, '_');
};

export const getEnrolledCourseKeys = (userProfile) => {
    const raw = userProfile?.enrolled_courses;
    if (!Array.isArray(raw) || raw.length === 0) return null;
    const keys = raw.map(normalizeCourseKey).filter(Boolean);
    return keys.length > 0 ? new Set(keys) : null;
};

export const isCourseEnrolled = (userProfile, code) => {
    const enrolled = getEnrolledCourseKeys(userProfile);
    if (!enrolled) return true;
    const key = normalizeCourseKey(code);
    if (!key) return true;
    return enrolled.has(key);
};

export const formatCourseCodeLabel = (code) => {
    return String(code || '').trim().replace(/_/g, ' ').toUpperCase();
};

export const openCourseSettings = () => {
    if (typeof window === 'undefined') return;
    window.dispatchEvent(new CustomEvent('navigate-tab', {
        detail: {
            tab: 'profile',
            payload: { action: 'open_course_settings' }
        }
    }));
};

export const getCachedBook = (query) => {
    if (!query) return null;
    try {
        const raw = localStorage.getItem('linkup_books_catalog');
        if (!raw) return null;
        const list = JSON.parse(raw);
        const q = String(query).trim().toLowerCase();
        const qNorm = normalizeCourseKey(query);
        return list.find(b => 
            (b.id && b.id.toLowerCase() === q) || 
            (b.course_code && b.course_code.toLowerCase() === q) ||
            (b.course_code && qNorm && normalizeCourseKey(b.course_code) === qNorm) ||
            (b.title && b.title.toLowerCase() === q)
        ) || null;
    } catch (e) {
        return null;
    }
};

export const getCachedBookCover = (query) => {
    return getCachedBook(query)?.cover_url || null;
};
export const getFriendlyCourseName = (code, fallback = '') => {
    const raw = String(code || '').trim();
    if (!raw) return fallback;
    const book = getCachedBook(raw);
    if (book?.friendly_name) return String(book.friendly_name).trim();
    if (book?.title) return String(book.title).replace(/^General\s+/i, '').trim();
    return fallback || formatCourseCodeLabel(raw);
};

export const resolveThumbSrc = (raw) => {
    if (!raw || typeof raw !== 'string') return '';
    const trimmed = raw.trim();
    if (!trimmed) return '';
    if (/^data:image\//i.test(trimmed)) return trimmed;
    if (/^<svg\b/i.test(trimmed)) return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(trimmed)}`;
    return trimmed.replace(/https:\/\/[^/]+\.supabase\.co/gi, 'https://linkup-gateway.getyeteklu2.workers.dev');
};
export const formatFlashcardText = (raw) => {
    const src = String(raw || '');
    if (!src) return '';
    const escaped = src
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;');
    const restored = escaped.replace(/&lt;(\/?)(strong|em|b|i|br|sub|sup|code)\s*\/?&gt;/gi, (_, slash, tag) => {
        const lower = tag.toLowerCase();
        if (lower === 'br') return '<br />';
        return `<${slash}${lower}>`;
    });
    return restored
        .replace(/==([^=\n]+?)==/g, '<mark class="fc-hl">$1</mark>')
        .replace(/\*\*([^\*\n]+?)\*\*/g, '<strong class="fc-key">$1</strong>')
        .replace(/_{3,}/g, '<span class="fc-blank" aria-label="blank">&nbsp;</span>');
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