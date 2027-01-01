import { useState, useEffect, useRef, useMemo } from 'react';

export const formatTime = (secs) => {
    if (isNaN(secs) || secs <= 0) return '0:00';
    const m = Math.floor(secs / 60);
    const s = Math.floor(secs % 60);
    return `${m}:${s < 10 ? '0' : ''}${s}`;
};

export const proxyUrl = (url) => {
    if (!url) return url;
    return url.replace(/https:\/\/[^/]+\.supabase\.co/gi, 'https://linkup-gateway.getyeteklu2.workers.dev');
};

export const cleanMicroImageBase = (s) => {
    return String(s || '').trim().replace(/\.(png|jpg|jpeg|webp|gif)$/i, '').toLowerCase();
};

export const ensureBlockArray = (raw) => {
    if (!raw) return [];
    if (Array.isArray(raw)) return raw;
    if (typeof raw === 'string') {
        try {
            const parsed = JSON.parse(raw);
            if (Array.isArray(parsed)) return parsed;
            if (parsed && typeof parsed === 'object') {
                if (Array.isArray(parsed.content)) return parsed.content;
                if (Array.isArray(parsed.blocks)) return parsed.blocks;
                return [parsed];
            }
        } catch (e) {
            console.warn('[Miron:JSONParseError] Failed to parse block JSON string:', e.message);
            return [];
        }
    }
    if (typeof raw === 'object') {
        if (Array.isArray(raw.content)) return raw.content;
        if (Array.isArray(raw.blocks)) return raw.blocks;
        const values = Object.values(raw);
        if (values.length > 0 && typeof values[0] === 'object') return values;
        return [raw];
    }
    return [];
};
export const safeJsonParse = (str) => {
    if (!str) return null;
    if (typeof str === 'object') return str;
    if (typeof str !== 'string') return null;
    try {
        return JSON.parse(str);
    } catch (e1) {
        try {
            const sanitized = str
                .replace(/[\r\n\t]+/g, ' ')
                .replace(/[\x00-\x1F\x7F]/g, ' ')
                .trim();
            return JSON.parse(sanitized);
        } catch (e2) {
            try {
                const cleanedCommas = str
                    .replace(/[\r\n\t]+/g, ' ')
                    .replace(/,\s*([\]}])/g, '$1')
                    .trim();
                return JSON.parse(cleanedCommas);
            } catch (e3) {
                console.warn('[Miron:safeJsonParse] Failed to parse JSON even after sanitization:', e3.message, str.slice(0, 100));
                return null;
            }
        }
    }
};

export const parseBulletItem = (rawText) => {
    if (!rawText) return { glyph: '—', content: '' };
    const trimmed = rawText.trim();

    // 1. Numbered lists (e.g. "1.", "2)", "10.")
    const numMatch = trimmed.match(/^(\d+[\.\)])\s*(.*)$/);
    if (numMatch) {
        return { glyph: numMatch[1], content: numMatch[2] || '' };
    }

    // 2. Common symbols and emojis
    const bulletSymbols = ['•', '·', '◦', '‣', '⁃', '-', '*', '⚡', '✔', '✖', '→', '>', '▶', '■', '◆', '👉', '💡', '📝', '📌'];
    for (const sym of bulletSymbols) {
        if (trimmed.startsWith(sym)) {
            return { glyph: sym, content: trimmed.slice(sym.length).trim() };
        }
    }

    return { glyph: '—', content: trimmed };
};

const normalizeQuoteText = (str) => {
    if (!str) return '';
    return String(str)
        .replace(/[\u200B\u200C\u200D\u2060\uFEFF]/g, '')
        .replace(/[\u201C\u201D]/g, '"')
        .replace(/[\u2018\u2019]/g, "'")
        .replace(/[\u2013\u2014]/g, '-')
        .replace(/\u00A0/g, ' ')
        .replace(/\s+/g, ' ')
        .trim();
};

const buildFlexiblePhraseRegex = (phrase) => {
    const tokens = normalizeQuoteText(phrase).split(/\s+/).filter(Boolean);
    if (tokens.length === 0) return null;
    const escaped = tokens.map(tok =>
        tok
            .replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
            .replace(/"/g, '["\u201C\u201D]')
            .replace(/'/g, "['\u2018\u2019]")
            .replace(/-/g, '[-\u2013\u2014]')
    );
    return new RegExp(escaped.join('(?:<[^>]+>|\\s)+'), 'i');
};
export const stripMironMarks = (blocks) => {
    if (!Array.isArray(blocks)) return [];
    return blocks.map((b) => {
        if (!b || typeof b !== 'object') return b;
        const cloned = JSON.parse(JSON.stringify(b));
        if (typeof cloned.body === 'string') {
            cloned.body = cloned.body.replace(/<mark\b[^>]*class=["'][^"']*miron-active-sentence[^"']*["'][^>]*>([\s\S]*?)<\/mark>/gi, '$1');
        }
        if (Array.isArray(cloned.items)) {
            cloned.items = cloned.items.map((it) => {
                if (typeof it === 'string') {
                    return it.replace(/<mark\b[^>]*class=["'][^"']*miron-active-sentence[^"']*["'][^>]*>([\s\S]*?)<\/mark>/gi, '$1');
                }
                if (it && typeof it.text === 'string') {
                    return {
                        ...it,
                        text: it.text.replace(/<mark\b[^>]*class=["'][^"']*miron-active-sentence[^"']*["'][^>]*>([\s\S]*?)<\/mark>/gi, '$1')
                    };
                }
                return it;
            });
        }
        return cloned;
    });
};

export const applySentenceHighlightToBlocks = (
    pageBlocks,
    blockIndex = 0,
    { phrase = null, sentenceIndex = null, autoLocateBlock = false } = {}
) => {
    if (!Array.isArray(pageBlocks) || pageBlocks.length === 0) {
        return { blocks: [], blockIndex: 0 };
    }

    let effectiveBlockIdx = (blockIndex !== null && blockIndex !== undefined && !isNaN(blockIndex))
        ? Number(blockIndex)
        : -1;

    if (phrase && autoLocateBlock) {
        const normPhrase = normalizeQuoteText(phrase).toLowerCase();
        const flexRe = buildFlexiblePhraseRegex(phrase);
        const blockMatchesPhrase = (blk) => {
            const rawText = typeof blk?.body === 'string'
                ? blk.body
                : (Array.isArray(blk?.items) ? blk.items.map(it => typeof it === 'string' ? it : (it?.text || '')).join(' ') : '');
            const normText = normalizeQuoteText(rawText).toLowerCase();
            const strippedText = normalizeQuoteText(rawText.replace(/<[^>]+>/g, ' ')).toLowerCase();
            return normText.includes(normPhrase) || strippedText.includes(normPhrase) || (flexRe ? flexRe.test(rawText) : false);
        };
        const curBlock = pageBlocks[effectiveBlockIdx];
        if (!blockMatchesPhrase(curBlock)) {
            const found = pageBlocks.findIndex(blockMatchesPhrase);
            if (found !== -1) effectiveBlockIdx = found;
        }
    }

    const processedBlocks = pageBlocks.map((b, idx) => {
        if (idx !== effectiveBlockIdx) return b;

        if (phrase) {
            const cloned = JSON.parse(JSON.stringify(b));
            const lowerPhrase = phrase.toLowerCase();
            const normPhrase = normalizeQuoteText(phrase).toLowerCase();
            const flexRe = buildFlexiblePhraseRegex(phrase);

            if (typeof cloned.body === 'string' && cloned.body.trim()) {
                const sentences = cloned.body.match(/[^.!?]+[.!?]+(?:\s+|$)|[^.!?]+$/g);
                if (sentences) {
                    let matched = false;
                    for (let i = 0; i < sentences.length; i++) {
                        const sNorm = normalizeQuoteText(sentences[i].replace(/<[^>]+>/g, ' ')).toLowerCase();
                        if (sentences[i].toLowerCase().includes(lowerPhrase) || sNorm.includes(normPhrase) || (flexRe && flexRe.test(sentences[i]))) {
                            const s = sentences[i];
                            sentences[i] = `<mark class="miron-active-sentence">${s.trim()}</mark>${s.endsWith(' ') ? ' ' : ''}`;
                            matched = true;
                            break;
                        }
                    }
                    if (matched) {
                        cloned.body = sentences.join('');
                        return cloned;
                    }
                }
                const foundIdx = cloned.body.toLowerCase().indexOf(lowerPhrase);
                if (foundIdx !== -1) {
                    const actualPhrase = cloned.body.slice(foundIdx, foundIdx + phrase.length);
                    cloned.body = cloned.body.slice(0, foundIdx) + `<mark class="miron-active-sentence">${actualPhrase}</mark>` + cloned.body.slice(foundIdx + phrase.length);
                    return cloned;
                }
                if (flexRe) {
                    const flexMatch = cloned.body.match(flexRe);
                    if (flexMatch) {
                        cloned.body = cloned.body.replace(flexRe, `<mark class="miron-active-sentence">${flexMatch[0]}</mark>`);
                        return cloned;
                    }
                }
            } else if (Array.isArray(cloned.items)) {
                for (let i = 0; i < cloned.items.length; i++) {
                    const itemText = typeof cloned.items[i] === 'string' ? cloned.items[i] : (cloned.items[i]?.text || '');
                    const itemNorm = normalizeQuoteText(itemText.replace(/<[^>]+>/g, ' ')).toLowerCase();
                    if (itemText.toLowerCase().includes(lowerPhrase) || itemNorm.includes(normPhrase) || (flexRe && flexRe.test(itemText))) {
                        const highlighted = `<mark class="miron-active-sentence">${itemText}</mark>`;
                        if (typeof cloned.items[i] === 'string') {
                            cloned.items[i] = highlighted;
                        } else {
                            cloned.items[i] = { ...cloned.items[i], text: highlighted };
                        }
                        return cloned;
                    }
                }
            }
            return cloned;
        }

        if (sentenceIndex !== null && sentenceIndex !== undefined) {
            const cloned = JSON.parse(JSON.stringify(b));
            if (typeof cloned.body === 'string' && cloned.body.trim()) {
                const matches = cloned.body.match(/[^.!?]+[.!?]+(?:\s+|$)|[^.!?]+$/g);
                if (matches && matches[sentenceIndex] !== undefined) {
                    const targetSentence = matches[sentenceIndex];
                    const highlighted = `<mark class="miron-active-sentence">${targetSentence.trim()}</mark>${targetSentence.endsWith(' ') ? ' ' : ''}`;
                    matches[sentenceIndex] = highlighted;
                    cloned.body = matches.join('');
                }
            } else if (Array.isArray(cloned.items) && cloned.items[sentenceIndex] !== undefined) {
                const targetItem = cloned.items[sentenceIndex];
                const itemText = typeof targetItem === 'string' ? targetItem : (targetItem?.text || '');
                if (itemText) {
                    const highlighted = `<mark class="miron-active-sentence">${itemText}</mark>`;
                    if (typeof targetItem === 'string') {
                        cloned.items[sentenceIndex] = highlighted;
                    } else {
                        cloned.items[sentenceIndex] = { ...targetItem, text: highlighted };
                    }
                }
            }
            return cloned;
        }

        return b;
    });

    return { blocks: processedBlocks, blockIndex: effectiveBlockIdx };
};

const resolveVisualAsset = (target, visualAssets) => {
    if (!target || !visualAssets) return null;
    if (visualAssets[target]) return visualAssets[target];
    const trimmed = String(target).trim();
    if (visualAssets[trimmed]) return visualAssets[trimmed];
    if (!/\.png$/i.test(trimmed) && visualAssets[`${trimmed}.png`]) {
        return visualAssets[`${trimmed}.png`];
    }
    const noExt = trimmed.replace(/\.(png|jpg|jpeg|webp|svg)$/i, '');
    if (visualAssets[noExt]) return visualAssets[noExt];
    const lower = trimmed.toLowerCase();
    const lowerNoExt = noExt.toLowerCase();
    for (const [k, v] of Object.entries(visualAssets)) {
        const kl = k.toLowerCase();
        if (kl === lower || kl === `${lower}.png` || kl.replace(/\.(png|jpg|jpeg|webp|svg)$/i, '') === lowerNoExt) {
            return v;
        }
    }
    return null;
};

const findSvgNodeElement = (svg, targetNode) => {
    if (!svg || !targetNode) return null;
    const exact = svg.querySelector(`[data-node="${targetNode}"]`);
    if (exact) return exact;
    const lower = String(targetNode).trim().toLowerCase();
    const candidates = svg.querySelectorAll('[data-node]');
    for (const el of candidates) {
        const attr = (el.getAttribute('data-node') || '').trim().toLowerCase();
        if (attr === lower || attr === `node-${lower}` || `node-${attr}` === lower) {
            return el;
        }
    }
    return null;
};

export const useMironLecture = ({
    audioLesson,
    visualAssets,
    cachedPageBlocks,
    sectionPages,
    selectedSection,
    cinemaContainerRef,
    notesDeckRef,
    viewMode = 'cinema',
    stage,
    isQAOpen = false,
    onLessonEnded
}) => {
    const [isPlaying, setIsPlaying] = useState(false);
    const [currentTime, setCurrentTime] = useState(0);
    const [duration, setDuration] = useState(0);
    const [playbackRate, setPlaybackRate] = useState(1.0);
    const [fitScale, setFitScale] = useState(0.47);
    const [isChromeVisible, setIsChromeVisible] = useState(true);
    const [isAudioBuffering, setIsAudioBuffering] = useState(false);
    const [brokenImageUrls, setBrokenImageUrls] = useState(() => new Set());
    const [completedQuizTimes, setCompletedQuizTimes] = useState(new Set());
    const [ccEnabled, setCcEnabled] = useState(false);
    const [isNotesCollapsed, setIsNotesCollapsed] = useState(false);
    const [dwellingNote, setDwellingNote] = useState(null);
    const [justLandedNoteKey, setJustLandedNoteKey] = useState(null);
    const prevBulletsTrackRef = useRef({ lessonId: null, count: 0, time: 0 });
    const dwellTimerRef = useRef(null);
    const landTimerRef = useRef(null);
    const [inFlightNote, setInFlightNote] = useState(null);
    const spotlightCardRef = useRef(null);
    const dwellingNoteRef = useRef(null);
    const flightSafetyTimerRef = useRef(null);
    dwellingNoteRef.current = dwellingNote;

    const audioRef = useRef(null);
    const progressBarRef = useRef(null);
    const pendingSeekTimeRef = useRef(0);
    const cameraAnimRef = useRef(null);
    const bboxCacheRef = useRef(new Map());
    const rafIdRef = useRef(null);
    const lastFocusedNodeRef = useRef(null);
    const hideTimeoutRef = useRef(null);
    const lastSimTickRef = useRef(performance.now());
    const lastUiSyncPerfRef = useRef(0);
    const prevResolvedCuesRef = useRef({ lessonId: null, cues: null });
    const simTimeAccRef = useRef(0);
    const nextCueTimeRef = useRef(Infinity);
    const lastReportedCueRef = useRef(null);
    const isAudioBufferingRef = useRef(false);
    const activeQuizDataRef = useRef(null);
    isAudioBufferingRef.current = isAudioBuffering;

    const markImageBroken = (url) => {
        if (!url) return;
        setBrokenImageUrls(prev => {
            if (prev.has(url)) return prev;
            const next = new Set(prev);
            next.add(url);
            return next;
        });
    };

    useEffect(() => {
        cancelAnimationFrame(cameraAnimRef.current);
        lastFocusedNodeRef.current = null;
        bboxCacheRef.current.clear();
        setBrokenImageUrls(new Set());
        setCompletedQuizTimes(new Set());
        setIsAudioBuffering(Boolean(audioLesson?.audio_url));
    }, [audioLesson?.id]);

    const isMicroLesson = Boolean(
        audioLesson?.is_micro_lesson ||
        (audioLesson?.bounds_manifest && Array.isArray(audioLesson.bounds_manifest.images)) ||
        (Array.isArray(audioLesson?.html_assets) && audioLesson.html_assets.length > 0)
    );

    // Gentle Lookahead Image Pre-warming (delayed 500ms so initial MP3 buffering gets 100% bandwidth)
    useEffect(() => {
        if (!audioLesson) return;
        const timer = setTimeout(() => {
            const urlsToWarm = [];
            const seen = new Set();
            const pushUrl = (rawUrl) => {
                if (!rawUrl) return;
                const proxied = proxyUrl(rawUrl);
                if (!seen.has(proxied)) {
                    seen.add(proxied);
                    urlsToWarm.push(proxied);
                }
            };

            if (isMicroLesson) {
                const bManifest = safeJsonParse(audioLesson.bounds_manifest) || audioLesson.bounds_manifest;
                const bImgs = Array.isArray(bManifest?.images) ? bManifest.images : [];
                bImgs.forEach(im => pushUrl(im?.image_url));
                const extReqs = Array.isArray(audioLesson.external_image_requests) ? audioLesson.external_image_requests : [];
                extReqs.forEach(ex => pushUrl(ex?.image_url));
            } else if (audioLesson.cue_timeline) {
                for (const cue of audioLesson.cue_timeline) {
                    if (cue.type === 'show_image' && cue.target && (cue.time || 0) >= Math.max(0, currentTime - 1)) {
                        const asset = resolveVisualAsset(cue.target, visualAssets);
                        const rawUrl = asset?.image_url || (/^https?:\/\//i.test(cue.target) ? cue.target : '');
                        pushUrl(rawUrl);
                        if (urlsToWarm.length >= 3) break;
                    }
                }
            }

            urlsToWarm.slice(0, 14).forEach(url => {
                const img = new Image();
                img.src = url;
                if (typeof img.decode === 'function') img.decode().catch(() => {});
            });
        }, 500);
        return () => clearTimeout(timer);
    }, [audioLesson?.id, isMicroLesson, visualAssets]);

    // Sync Audio/Simulator Loop: ~11fps React updates + instant sub-frame cue boundary precision
    useEffect(() => {
        simTimeAccRef.current = currentTime;
    }, [audioLesson?.id]);

    useEffect(() => {
        const UI_SYNC_INTERVAL_MS = 85;
        const updateTick = () => {
            const now = performance.now();
            const delta = (now - lastSimTickRef.current) / 1000;
            lastSimTickRef.current = now;

            if (audioRef.current && audioLesson?.audio_url && !audioRef.current.paused) {
                const cur = audioRef.current.currentTime;
                const crossedCue = cur >= nextCueTimeRef.current;
                if (crossedCue || (now - lastUiSyncPerfRef.current) >= UI_SYNC_INTERVAL_MS) {
                    lastUiSyncPerfRef.current = now;
                    setCurrentTime(cur);
                }
                if (duration <= 0 && audioRef.current.duration && !isNaN(audioRef.current.duration)) {
                    setDuration(audioRef.current.duration);
                }
            } else if (isPlaying && (!audioLesson?.audio_url || !audioRef.current?.src)) {
                simTimeAccRef.current += delta * playbackRate;
                if (duration > 0 && simTimeAccRef.current >= duration) {
                    simTimeAccRef.current = duration;
                    setCurrentTime(duration);
                    setIsPlaying(false);
                    return;
                }
                const crossedCue = simTimeAccRef.current >= nextCueTimeRef.current;
                if (crossedCue || (now - lastUiSyncPerfRef.current) >= UI_SYNC_INTERVAL_MS) {
                    lastUiSyncPerfRef.current = now;
                    setCurrentTime(simTimeAccRef.current);
                }
            }
            rafIdRef.current = requestAnimationFrame(updateTick);
        };

        if (isPlaying) {
            lastSimTickRef.current = performance.now();
            lastUiSyncPerfRef.current = 0;
            rafIdRef.current = requestAnimationFrame(updateTick);
        } else {
            cancelAnimationFrame(rafIdRef.current);
        }

        return () => cancelAnimationFrame(rafIdRef.current);
    }, [isPlaying, audioLesson, duration, playbackRate]);

    // Ghost Chrome Inactivity Engine (Stays visible while loading/paused; stays hidden by default on quiz until tapped outside)
    const resetInactivityTimer = () => {
        setIsChromeVisible(true);
        if (hideTimeoutRef.current) clearTimeout(hideTimeoutRef.current);
        if (typeof window !== 'undefined' && window.innerWidth >= 1024) return;
        if (isPlaying && !isAudioBufferingRef.current) {
            hideTimeoutRef.current = setTimeout(() => {
                setIsChromeVisible(false);
            }, 3500);
        }
    };

    useEffect(() => {
        if (activeQuizDataRef.current) {
            if (hideTimeoutRef.current) clearTimeout(hideTimeoutRef.current);
            return;
        }
        if (!isPlaying || isAudioBuffering) {
            setIsChromeVisible(true);
            if (hideTimeoutRef.current) clearTimeout(hideTimeoutRef.current);
        } else {
            resetInactivityTimer();
        }
        return () => {
            if (hideTimeoutRef.current) clearTimeout(hideTimeoutRef.current);
        };
    }, [isPlaying, isAudioBuffering]);

    // Resolve Micro-Lesson 4:3 Cinema Stage State (show_image + zoom + show_html + html_step + show_ext_image + clear_stage)
    const microStageState = useMemo(() => {
        if (!isMicroLesson || !audioLesson) return null;

        const bManifest = safeJsonParse(audioLesson.bounds_manifest) || audioLesson.bounds_manifest || {};
        const bImages = Array.isArray(bManifest.images) ? bManifest.images : [];
        const imgByBase = new Map();
        bImages.forEach(im => {
            const b = cleanMicroImageBase(im?.filename || im?.archive_file);
            if (b) imgByBase.set(b, im);
        });

        const htmlAssets = Array.isArray(audioLesson.html_assets) ? audioLesson.html_assets : [];
        const htmlById = new Map();
        htmlAssets.forEach(h => {
            if (h?.id) htmlById.set(String(h.id).trim(), h);
        });

        const extReqs = Array.isArray(audioLesson.external_image_requests) ? audioLesson.external_image_requests : [];
        const extById = new Map();
        extReqs.forEach(ex => {
            if (ex?.id) extById.set(String(ex.id).trim(), ex);
        });

        let mode = 'empty';
        let activeImgBase = '';
        let activeZoomNodeId = '';
        let activeHtmlId = '';
        let activeHtmlSteps = [];
        let activeExtId = '';

        const rawTimeline = Array.isArray(audioLesson.cue_timeline) ? audioLesson.cue_timeline : [];
        const timeline = [...rawTimeline].sort((a, b) => (Number(a.time) || 0) - (Number(b.time) || 0));
        for (let i = 0; i < timeline.length; i++) {
            const c = timeline[i];
            if ((Number(c.time) || 0) > currentTime + 0.04) break;
            const type = String(c.type || '').trim();
            const target = String(c.target || '').trim();

            if (type === 'show_image') {
                mode = 'image';
                activeImgBase = cleanMicroImageBase(target);
                activeZoomNodeId = '';
                activeHtmlId = '';
                activeHtmlSteps = [];
                activeExtId = '';
            } else if (type === 'zoom' || type === 'focus' || type === 'spotlight') {
                if (activeImgBase) {
                    mode = 'image';
                    activeZoomNodeId = (target === 'overview' || target === 'reset') ? '' : target;
                }
            } else if (type === 'overview' || type === 'zoom_reset') {
                if (activeImgBase) {
                    mode = 'image';
                    activeZoomNodeId = '';
                }
            } else if (type === 'show_html') {
                mode = 'html';
                activeHtmlId = target;
                activeHtmlSteps = [];
                activeImgBase = '';
                activeZoomNodeId = '';
                activeExtId = '';
            } else if (type === 'html_step') {
                if (activeHtmlId && target && !activeHtmlSteps.includes(target)) {
                    activeHtmlSteps.push(target);
                }
            } else if (type === 'show_ext_image') {
                mode = 'ext';
                activeExtId = target;
                activeImgBase = '';
                activeZoomNodeId = '';
                activeHtmlId = '';
                activeHtmlSteps = [];
            } else if (type === 'clear_stage' || type === 'clear_all' || type === 'reset_stage') {
                mode = 'empty';
                activeImgBase = '';
                activeZoomNodeId = '';
                activeHtmlId = '';
                activeHtmlSteps = [];
                activeExtId = '';
            }
        }

        const activeImageRec = activeImgBase ? (imgByBase.get(activeImgBase) || null) : null;
        const activeZoomNode = (activeImageRec && activeZoomNodeId && Array.isArray(activeImageRec.nodes))
            ? (activeImageRec.nodes.find(n => String(n.id) === activeZoomNodeId) || null)
            : null;
        const activeHtmlAsset = activeHtmlId ? (htmlById.get(activeHtmlId) || null) : null;
        const activeExtAsset = activeExtId ? (extById.get(activeExtId) || null) : null;
        const nextMicroCue = timeline.find(c => (Number(c.time) || 0) > currentTime);
        nextCueTimeRef.current = nextMicroCue ? Number(nextMicroCue.time) : Infinity;

        return {
            mode,
            activeImgBase,
            activeImageRec,
            activeZoomNodeId,
            activeZoomNode,
            activeHtmlAsset,
            activeHtmlSteps,
            activeExtAsset
        };
    }, [isMicroLesson, audioLesson, currentTime]);

    // Resolve Dual-Stage Cues (Diagram + Supporting Image), Camera & Persistent Notes
    const { activeDiagramCue, activeImageCue, activeNodeCue, activeBlockCue, activeBullets, activeQuizCue, activeCardCue } = useMemo(() => {
        if (!audioLesson?.cue_timeline || audioLesson.cue_timeline.length === 0) {
            return { activeDiagramCue: null, activeImageCue: null, activeNodeCue: null, activeBlockCue: null, activeBullets: [], activeQuizCue: null, activeCardCue: null };
        }
        const timeline = audioLesson.cue_timeline;
        let latestDiagram = null;
        let latestImage = null;
        let latestNode = null;
        let latestBlock = null;
        let latestQuiz = null;
        let latestCard = null;
        let currentBullets = [];
        let stageFocus = 'none'; // 'none' | 'diagram' | 'book' | 'image' | 'card'

        for (const cue of timeline) {
            if (cue.time <= currentTime) {
                if (cue.type === 'quiz' || cue.type === 'interactive_quiz') {
                    latestQuiz = cue;
                } else if (cue.type === 'card' || cue.type === 'intro' || cue.type === 'summary') {
                    latestCard = cue;
                    latestDiagram = null;
                    latestImage = null;
                    latestNode = null;
                    latestBlock = null;
                    stageFocus = 'card';
                } else if (cue.type === 'show_diagram') {
                    latestCard = null;
                    latestBlock = null;
                    stageFocus = 'diagram';
                    if (cue.target && cue.target.includes(':') && !resolveVisualAsset(cue.target, visualAssets)) {
                        const [assetKey, nodeKey] = cue.target.split(':');
                        latestDiagram = { ...cue, target: assetKey };
                        latestNode = { ...cue, type: 'zoom', target: nodeKey };
                    } else if (cue.target && cue.target.includes('#') && !resolveVisualAsset(cue.target, visualAssets)) {
                        const [assetKey, nodeKey] = cue.target.split('#');
                        latestDiagram = { ...cue, target: assetKey };
                        latestNode = { ...cue, type: 'zoom', target: nodeKey };
                    } else {
                        latestDiagram = cue;
                        latestNode = null;
                    }
                    latestImage = null;
                } else if (cue.type === 'clear_diagram' || cue.type === 'diagram:clear' || cue.type === 'hide_diagram') {
                    latestDiagram = null;
                    latestNode = null;
                    if (stageFocus === 'diagram') stageFocus = latestImage ? 'image' : 'none';
                } else if (cue.type === 'show_image') {
                    latestImage = cue;
                    latestCard = null;
                    if (stageFocus !== 'book') {
                        stageFocus = latestDiagram ? 'diagram' : 'image';
                    }
                } else if (cue.type === 'clear_image' || cue.type === 'image:clear' || cue.type === 'reset_image') {
                    latestImage = null;
                } else if (cue.type === 'clear_page' || cue.type === 'clear_block' || cue.type === 'page:clear' || cue.type === 'block:clear' || cue.type === 'unpin') {
                    latestBlock = null;
                    if (stageFocus === 'book') stageFocus = latestDiagram ? 'diagram' : (latestImage ? 'image' : 'none');
                } else if (cue.type === 'overview' || cue.type === 'zoom_reset') {
                    latestNode = { ...cue, type: 'zoom', target: 'overview' };
                    latestImage = null;
                    latestCard = null;
                    if (latestDiagram) stageFocus = 'diagram';
                } else if (cue.type === 'zoom' || cue.type === 'focus' || cue.type === 'spotlight') {
                    latestNode = cue;
                    latestCard = null;
                    if (cue.target === 'overview' || cue.target === 'reset' || cue.target === 'none') {
                        latestImage = null;
                    }
                    if (latestDiagram) stageFocus = 'diagram';
                } else if (cue.type === 'bullet' || cue.type === 'note' || cue.type === 'takeaway') {
                    const text = cue.target || '';
                    if (text && !currentBullets.includes(text)) {
                        currentBullets.push(text);
                    }
                } else if (cue.type === 'clear_notes' || cue.type === 'notes:clear' || cue.type === 'clear_bullets') {
                    currentBullets = [];
                } else if (cue.type === 'section' || cue.type === 'sub_section' || cue.type === 'subsection') {
                    currentBullets = [];
                    latestImage = null;
                    latestBlock = null;
                    latestDiagram = null;
                    latestNode = null;
                    latestCard = null;
                    stageFocus = 'none';
                } else if (cue.type === 'clear_all' || cue.type === 'reset_stage') {
                    currentBullets = [];
                    latestImage = null;
                    latestBlock = null;
                    latestDiagram = null;
                    latestNode = null;
                    latestCard = null;
                    stageFocus = 'none';
                } else if (['page_block', 'show_page', 'page', 'highlight', 'block', 'anchor_block'].includes(cue.type)) {
                    const rawTarget = String(cue.target || '').trim();
                    const parts = rawTarget.split(':');
                    let pageNum = null;
                    let blockIdx = 0;
                    let sentenceTarget = null;

                    if (parts.length === 1) {
                        const p = parseInt(parts[0], 10);
                        if (!isNaN(p)) pageNum = p;
                    } else if (parts.length === 2) {
                        pageNum = parseInt(parts[0], 10);
                        const b = parseInt(parts[1], 10);
                        if (!isNaN(b)) {
                            blockIdx = b;
                        } else {
                            sentenceTarget = parts.slice(1).join(':').trim();
                        }
                    } else if (parts.length >= 3) {
                        pageNum = parseInt(parts[0], 10);
                        const b = parseInt(parts[1], 10);
                        blockIdx = isNaN(b) ? 0 : b;
                        const rawSent = parts.slice(2).join(':').trim();
                        const sNum = parseInt(rawSent, 10);
                        sentenceTarget = (!isNaN(sNum) && String(sNum) === rawSent) ? sNum : rawSent;
                    } else if (rawTarget.match(/^B(\d+)/i)) {
                        blockIdx = parseInt(rawTarget.match(/^B(\d+)/i)[1], 10);
                    }

                    // Clear prior diagram & specimen when transitioning cleanly onto a textbook page
                    if (stageFocus === 'diagram') {
                        latestImage = null;
                    }
                    latestDiagram = null;
                    latestNode = null;
                    latestBlock = {
                        page: pageNum,
                        blockIndex: isNaN(blockIdx) ? 0 : blockIdx,
                        sentenceIndex: typeof sentenceTarget === 'number' ? sentenceTarget : null,
                        sentencePhrase: typeof sentenceTarget === 'string' && sentenceTarget ? sentenceTarget : null,
                        rawTarget: rawTarget,
                        time: cue.time
                    };
                    latestCard = null;
                    stageFocus = 'book';
                }
            } else {
                break;
            }
        }
        if (!isMicroLesson) {
            const nextCue = timeline.find(c => c.time > currentTime);
            nextCueTimeRef.current = nextCue ? nextCue.time : Infinity;
        }

        const effectiveDiagramCue = (stageFocus === 'diagram' || (stageFocus === 'image' && latestDiagram)) ? latestDiagram : null;
        const effectiveBlockCue = (stageFocus === 'book') ? latestBlock : null;
        const effectiveNodeCue = effectiveDiagramCue ? latestNode : null;
        const nextBullets = currentBullets || [];

        const sameCue = (a, b) => a === b || (Boolean(a && b) && a.time === b.time && a.type === b.type && a.target === b.target);
        const sameBlock = (a, b) => a === b || (Boolean(a && b) && a.time === b.time && a.page === b.page && a.blockIndex === b.blockIndex && a.rawTarget === b.rawTarget);
        const sameBullets = (a, b) => a === b || (Array.isArray(a) && Array.isArray(b) && a.length === b.length && a.every((v, i) => v === b[i]));

        const curLessonId = audioLesson?.id || 'sim';
        const prevWrap = prevResolvedCuesRef.current;
        if (prevWrap.lessonId === curLessonId && prevWrap.cues) {
            const p = prevWrap.cues;
            const dCue = sameCue(p.activeDiagramCue, effectiveDiagramCue) ? p.activeDiagramCue : effectiveDiagramCue;
            const iCue = sameCue(p.activeImageCue, latestImage) ? p.activeImageCue : latestImage;
            const nCue = sameCue(p.activeNodeCue, effectiveNodeCue) ? p.activeNodeCue : effectiveNodeCue;
            const bCue = sameBlock(p.activeBlockCue, effectiveBlockCue) ? p.activeBlockCue : effectiveBlockCue;
            const blts = sameBullets(p.activeBullets, nextBullets) ? p.activeBullets : nextBullets;
            const qCue = sameCue(p.activeQuizCue, latestQuiz) ? p.activeQuizCue : latestQuiz;
            const cCue = sameCue(p.activeCardCue, latestCard) ? p.activeCardCue : latestCard;

            if (
                dCue === p.activeDiagramCue &&
                iCue === p.activeImageCue &&
                nCue === p.activeNodeCue &&
                bCue === p.activeBlockCue &&
                blts === p.activeBullets &&
                qCue === p.activeQuizCue &&
                cCue === p.activeCardCue
            ) {
                return p;
            }

            const stabilized = {
                activeDiagramCue: dCue,
                activeImageCue: iCue,
                activeNodeCue: nCue,
                activeBlockCue: bCue,
                activeBullets: blts,
                activeQuizCue: qCue,
                activeCardCue: cCue
            };
            prevResolvedCuesRef.current = { lessonId: curLessonId, cues: stabilized };
            return stabilized;
        }

        const fresh = {
            activeDiagramCue: effectiveDiagramCue,
            activeImageCue: latestImage,
            activeNodeCue: effectiveNodeCue,
            activeBlockCue: effectiveBlockCue,
            activeBullets: nextBullets,
            activeQuizCue: latestQuiz,
            activeCardCue: latestCard
        };
        prevResolvedCuesRef.current = { lessonId: curLessonId, cues: fresh };
        return fresh;
    }, [audioLesson, currentTime, visualAssets]);

    const activeCue = activeImageCue || activeDiagramCue;

    // Resolve Active Visual Items & Page Block from Cache (Suppress missing/404 images cleanly)
    const rawDiagramAsset = activeDiagramCue ? resolveVisualAsset(activeDiagramCue.target, visualAssets) : null;
    const activeDiagramAsset = (rawDiagramAsset && rawDiagramAsset.asset_type !== 'diagram_svg')
        ? (rawDiagramAsset.image_url && !brokenImageUrls.has(proxyUrl(rawDiagramAsset.image_url)) ? rawDiagramAsset : null)
        : rawDiagramAsset;

    const rawImageAsset = activeImageCue ? (resolveVisualAsset(activeImageCue.target, visualAssets) || (
        /^https?:\/\//i.test(activeImageCue.target || '') ? {
            asset_type: 'image',
            image_url: activeImageCue.target,
            title: activeImageCue.target
        } : null
    )) : null;
    const proxiedActiveImgUrl = rawImageAsset?.image_url ? proxyUrl(rawImageAsset.image_url) : '';
    const activeImageAsset = (rawImageAsset && proxiedActiveImgUrl && !brokenImageUrls.has(proxiedActiveImgUrl))
        ? rawImageAsset
        : null;

    // Resolve Active Page Block data (Full Page Canvas with Sentence Highlighting)
    const activeBlockData = useMemo(() => {
        if (!activeBlockCue) return null;
        const targetPage = activeBlockCue.page || selectedSection?.page || 1;
        const pageBlocks = cachedPageBlocks[targetPage] || sectionPages || [];
        if (!pageBlocks || pageBlocks.length === 0) return null;

        const { blocks: processedBlocks, blockIndex: effectiveBlockIdx } = applySentenceHighlightToBlocks(
            pageBlocks,
            activeBlockCue.blockIndex,
            {
                phrase: activeBlockCue.sentencePhrase,
                sentenceIndex: activeBlockCue.sentenceIndex,
                autoLocateBlock: true
            }
        );

        return {
            page: targetPage,
            blockIndex: effectiveBlockIdx,
            blocks: processedBlocks
        };
    }, [activeBlockCue, cachedPageBlocks, sectionPages, selectedSection?.page]);

    const hasActiveNode = Boolean(activeNodeCue?.target && activeNodeCue.target !== 'overview' && activeNodeCue.target !== 'reset');
    const canShowExcerptWithVisual = Boolean(activeBlockData && !(activeDiagramAsset && activeImageAsset));
    const isDualStage = Boolean(
        (activeDiagramAsset && activeImageAsset) ||
        (canShowExcerptWithVisual && (activeImageAsset || activeDiagramAsset))
    );
    const latestBullet = activeBullets.length > 0 ? activeBullets[activeBullets.length - 1] : null;

    // Parse Bookend Presentation Card Payload (Strictly Intro & Summary) with bulletproof multi-line handling
    const activeCardData = useMemo(() => {
        if (!activeCardCue) return null;
        const raw = activeCardCue.target;
        let parsed = null;
        let defaultMode = activeCardCue.type === 'card' ? 'intro' : activeCardCue.type;

        if (raw && typeof raw === 'object') {
            parsed = raw;
        } else if (typeof raw === 'string') {
            const match = raw.match(/^([a-zA-Z0-9_\-]+):([\s\S]*)$/);
            if (match) {
                defaultMode = match[1];
                parsed = safeJsonParse(match[2]);
            } else {
                parsed = safeJsonParse(raw);
            }
        }

        if (parsed && typeof parsed === 'object') {
            const mode = (parsed.mode || defaultMode).toLowerCase();
            if (mode === 'intro' || mode === 'summary') {
                return {
                    mode,
                    ...parsed
                };
            }
        }
        return null;
    }, [activeCardCue]);

    // Parse Quiz Payload (Supports JSON string, prefix "mc:{...}", or object) with multi-line fault tolerance
    const activeQuizData = useMemo(() => {
        if (!activeQuizCue) return null;
        const isCompleted = completedQuizTimes.has(activeQuizCue.time) ||
            completedQuizTimes.has(Number(activeQuizCue.time)) ||
            completedQuizTimes.has(Number(Number(activeQuizCue.time).toFixed(2)));
        if (isCompleted) return null;

        const raw = activeQuizCue.target;
        if (!raw) return null;
        if (typeof raw === 'object') return raw;
        if (typeof raw === 'string') {
            const match = raw.match(/^(mc|tf):([\s\S]*)$/i);
            if (match) {
                const parsed = safeJsonParse(match[2]);
                if (parsed && typeof parsed === 'object') {
                    return { type: match[1].toLowerCase(), ...parsed };
                }
            }
            return safeJsonParse(raw);
        }
        return null;
    }, [activeQuizCue, completedQuizTimes]);
    activeQuizDataRef.current = activeQuizData;
    useEffect(() => {
        if (activeQuizData) {
            setIsChromeVisible(false);
            if (hideTimeoutRef.current) clearTimeout(hideTimeoutRef.current);
        } else if (!isPlaying || isAudioBuffering) {
            setIsChromeVisible(true);
        }
    }, [Boolean(activeQuizData)]);

        const lessonScopeId = audioLesson?.id || 'sim';
    const triggerLandingPulse = (noteKey) => {
        if (!noteKey) return;
        setJustLandedNoteKey(noteKey);
        if (landTimerRef.current) clearTimeout(landTimerRef.current);
        landTimerRef.current = setTimeout(() => {
            setJustLandedNoteKey(prev => (prev === noteKey ? null : prev));
        }, 950);
    };

    const completeInFlightNote = (noteKey) => {
        if (flightSafetyTimerRef.current) {
            clearTimeout(flightSafetyTimerRef.current);
            flightSafetyTimerRef.current = null;
        }
        setInFlightNote(prev => {
            if (!prev || (noteKey && prev.key !== noteKey)) return prev;
            console.log(`🎯 [MironNotePipeline] Touchdown complete for ${prev.key}`);
            return null;
        });
        if (noteKey) triggerLandingPulse(noteKey);
    };

    const launchDwellingNote = (reason = 'dwell-complete') => {
        if (dwellTimerRef.current) {
            clearTimeout(dwellTimerRef.current);
            dwellTimerRef.current = null;
        }
        const currentDwell = dwellingNoteRef.current;
        if (!currentDwell) return;

        const rect = spotlightCardRef.current?.getBoundingClientRect?.();
        const hasValidRect = Boolean(rect && rect.width > 0 && rect.height > 0);
        const fromRect = hasValidRect
            ? { left: rect.left, top: rect.top, width: rect.width, height: rect.height }
            : null;

        console.log(
            `🚀 [MironNotePipeline] Take-off (${reason}) for ${currentDwell.key} | hasFromRect=${hasValidRect}`,
            fromRect
        );

        dwellingNoteRef.current = null;
        setDwellingNote(null);

        if (fromRect) {
            if (flightSafetyTimerRef.current) clearTimeout(flightSafetyTimerRef.current);
            setInFlightNote({
                key: currentDwell.key,
                text: currentDwell.text,
                index: currentDwell.index,
                fromRect,
                toRect: null
            });
            flightSafetyTimerRef.current = setTimeout(() => {
                console.warn(`⏱️ [MironNotePipeline] Safety timeout finalized flight for ${currentDwell.key}`);
                completeInFlightNote(currentDwell.key);
            }, 950);
        } else {
            console.warn(`⚠️ [MironNotePipeline] No stage rect for ${currentDwell.key}; snap-docking directly`);
            triggerLandingPulse(currentDwell.key);
        }
    };

    const dockDwellingNote = () => launchDwellingNote('manual-tap');

    // Stage Spotlight Dwell & Physical Flight Trigger
    useEffect(() => {
        const prev = prevBulletsTrackRef.current;
        const count = activeBullets.length;
        const isSameLesson = prev.lessonId === lessonScopeId;
        const deltaCount = count - prev.count;
        const deltaTime = Math.abs(currentTime - prev.time);

        prevBulletsTrackRef.current = { lessonId: lessonScopeId, count, time: currentTime };

        const isFreshStartWithSingleNote = !isSameLesson && count === 1 && currentTime <= 1.5;

        if ((!isSameLesson && !isFreshStartWithSingleNote) || count === 0 || deltaCount < 0) {
            if (dwellTimerRef.current) {
                clearTimeout(dwellTimerRef.current);
                dwellTimerRef.current = null;
            }
            if (!isSameLesson && count > 0) {
                console.log(`⏭️ [MironNotePipeline] Lesson hydrated mid-track (${count} existing notes) -> snap-docked`);
            }
            dwellingNoteRef.current = null;
            setDwellingNote(null);
            setInFlightNote(null);
            setJustLandedNoteKey(null);
            return;
        }

        if (deltaCount === 0 && !isFreshStartWithSingleNote) return;

        const effectiveDelta = isFreshStartWithSingleNote ? 1 : deltaCount;
        console.log(
            `📝 [MironNotePipeline] Bullets updated: ${prev.count} -> ${count} | dt=${deltaTime.toFixed(2)}s | quiz=${Boolean(activeQuizData)} | card=${Boolean(activeCardData)}`
        );

        const isLiveNoteBurst = effectiveDelta >= 1 && (effectiveDelta === 1 || deltaTime < 2.2);
        if (isLiveNoteBurst && !activeQuizData && !activeCardData) {
            const idx = count - 1;
            const text = activeBullets[idx];
            const noteKey = `${lessonScopeId}::n${idx}`;

            if (dwellingNoteRef.current && dwellingNoteRef.current.key !== noteKey) {
                launchDwellingNote('preempted-by-next-note');
            }
            if (dwellTimerRef.current) clearTimeout(dwellTimerRef.current);

            const nextDwell = { index: idx, text, key: noteKey };
            dwellingNoteRef.current = nextDwell;
            setDwellingNote(nextDwell);
            console.log(`✨ [MironNotePipeline] Stage Spotlight ACTIVATED (#${idx + 1}): "${text.slice(0, 48)}" (dwell 2800ms)`);

            dwellTimerRef.current = setTimeout(() => {
                launchDwellingNote('dwell-timer-2800ms');
            }, 2800);
        } else {
            const skipReason = effectiveDelta > 1
                ? `scrub-jump (${effectiveDelta} notes over ${deltaTime.toFixed(1)}s)`
                : (activeQuizData ? 'quiz-active' : 'stage-card-active');
            console.log(`⏭️ [MironNotePipeline] Skipped stage spotlight (${skipReason}) -> docked directly`);
            if (dwellTimerRef.current) {
                clearTimeout(dwellTimerRef.current);
                dwellTimerRef.current = null;
            }
            dwellingNoteRef.current = null;
            setDwellingNote(null);
        }
    }, [activeBullets, lessonScopeId, currentTime, activeQuizData, activeCardData]);

    useEffect(() => {
        if ((activeQuizData || activeCardData) && dwellingNoteRef.current) {
            launchDwellingNote(activeQuizData ? 'quiz-interrupt' : 'card-interrupt');
        }
    }, [activeQuizData, activeCardData]);

    useEffect(() => {
        return () => {
            if (dwellTimerRef.current) clearTimeout(dwellTimerRef.current);
            if (landTimerRef.current) clearTimeout(landTimerRef.current);
            if (flightSafetyTimerRef.current) clearTimeout(flightSafetyTimerRef.current);
        };
    }, []);

    const dockedBullets = useMemo(() => {
        return activeBullets
            .map((text, idx) => ({
                index: idx,
                text,
                key: `${lessonScopeId}::n${idx}`
            }))
            .filter(item => !dwellingNote || item.key !== dwellingNote.key);
    }, [activeBullets, lessonScopeId, dwellingNote]);
// Auto-Pause Checkpoint Gate: pauses audio when an uncompleted quiz cue is reached
    useEffect(() => {
        if (activeQuizCue && activeQuizData && isPlaying) {
            const isCompleted = completedQuizTimes.has(activeQuizCue.time) ||
                completedQuizTimes.has(Number(activeQuizCue.time)) ||
                completedQuizTimes.has(Number(Number(activeQuizCue.time).toFixed(2)));
            if (!isCompleted) {
                if (audioRef.current && !audioRef.current.paused) {
                    audioRef.current.pause();
                }
                setIsPlaying(false);
                console.log(`🛑 [Miron Quiz Checkpoint] Auto-paused at ${activeQuizCue.time}s for interactive quiz`);
            }
        }
    }, [activeQuizCue, activeQuizData, completedQuizTimes, isPlaying]);

    const markQuizCompleted = (quizTime) => {
        if (quizTime === undefined) return;
        setCompletedQuizTimes(prev => {
            const next = new Set(prev);
            next.add(quizTime);
            next.add(Number(quizTime));
            next.add(Number(Number(quizTime).toFixed(2)));
            return next;
        });
    };

    const resumeFromQuiz = (quizTime) => {
        markQuizCompleted(quizTime);
        if (audioRef.current && audioLesson?.audio_url) {
            audioRef.current.play()
                .then(() => setIsPlaying(true))
                .catch(() => setIsPlaying(false));
        } else {
            setIsPlaying(true);
        }
    };

    // Auto-scroll Notes Deck to newest bullet
    useEffect(() => {
        if (notesDeckRef.current) {
            notesDeckRef.current.scrollTo({
                top: notesDeckRef.current.scrollHeight,
                behavior: 'smooth'
            });
        }
    }, [activeBullets?.length, notesDeckRef]);

    // Dynamic 60fps ViewBox Camera Interpolator
    const animateViewBox = (svg, targetBoxStr) => {
        if (!svg || !targetBoxStr) return;
        const target = targetBoxStr.trim().split(/\s+/).map(Number);
        if (target.length !== 4 || target.some(isNaN)) return;

        cancelAnimationFrame(cameraAnimRef.current);
        const currentBoxStr = svg.getAttribute('viewBox') || targetBoxStr;
        const start = currentBoxStr.trim().split(/\s+/).map(Number);
        if (start.length !== 4 || start.some(isNaN)) {
            svg.setAttribute('viewBox', targetBoxStr);
            return;
        }

        const startTime = performance.now();
        const duration = 650; // Smooth 650ms camera pan

        const step = (now) => {
            const elapsed = now - startTime;
            const progress = Math.min(1, elapsed / duration);
            const ease = 1 - Math.pow(1 - progress, 3); // ease-out cubic

            const cur = [
                start[0] + (target[0] - start[0]) * ease,
                start[1] + (target[1] - start[1]) * ease,
                start[2] + (target[2] - start[2]) * ease,
                start[3] + (target[3] - start[3]) * ease
            ];

            svg.setAttribute('viewBox', `${cur[0].toFixed(2)} ${cur[1].toFixed(2)} ${cur[2].toFixed(2)} ${cur[3].toFixed(2)}`);

            if (progress < 1) {
                cameraAnimRef.current = requestAnimationFrame(step);
            }
        };
        cameraAnimRef.current = requestAnimationFrame(step);
    };

    // Camera Director: Synchronizes ViewBox Pan/Zoom & CSS Node Spotlight (Guarded against blank SVGs)
    useEffect(() => {
        if (viewMode !== 'cinema' && viewMode !== 'anchor') return;
        if (activeQuizData || activeCardData) return;
        const container = cinemaContainerRef.current;
        if (!container) return;

        const cardEl = container.querySelector('.vis-card');
        if (!cardEl) return;

        const targetNode = activeNodeCue?.target || 'overview';
        const isCompactDesktop = isDualStage || viewMode === 'anchor';
        const diagramKey = activeDiagramAsset?.id || activeDiagramCue?.target || 'vis';
        const targetCompositeKey = `${diagramKey}::${targetNode}::${viewMode}::dual_${isDualStage}`;

        const isDomAlreadySynced =
            targetNode === 'overview' ||
            targetNode === 'reset' ||
            cardEl.getAttribute('data-active-node') === targetNode;
        if (lastFocusedNodeRef.current === targetCompositeKey && isDomAlreadySynced) return;
        lastFocusedNodeRef.current = targetCompositeKey;

        const isMobile = window.innerWidth <= 768;
        const activeSvg = isMobile
            ? (container.querySelector('svg.vis-mobile') || container.querySelector('svg'))
            : (container.querySelector('svg.vis-desktop') || container.querySelector('svg'));

        if (activeSvg && !activeSvg.getAttribute('data-default-view')) {
            activeSvg.setAttribute('data-default-view', activeSvg.getAttribute('viewBox') || (isMobile ? '0 0 360 520' : '0 0 780 340'));
        }
        const defaultViewStr = activeSvg?.getAttribute('data-default-view') || (isMobile ? '0 0 360 520' : '0 0 780 340');

        const clearSpotlight = () => {
            cardEl.removeAttribute('data-active-node');
            cardEl.querySelectorAll('.vis-node').forEach(n => {
                n.classList.remove('is-focused');
                n.removeAttribute('data-is-active');
            });
            if (activeSvg) animateViewBox(activeSvg, defaultViewStr);
        };

        if (!targetNode || targetNode === 'overview' || targetNode === 'reset') {
            clearSpotlight();
            return () => cancelAnimationFrame(cameraAnimRef.current);
        }

        const matchedEl = activeSvg ? findSvgNodeElement(activeSvg, targetNode) : findSvgNodeElement(cardEl, targetNode);
        if (!matchedEl) {
            // Never dim/hide nodes if target slug does not exist in this SVG
            clearSpotlight();
            return () => cancelAnimationFrame(cameraAnimRef.current);
        }

        // 1. Activate CSS Spotlight & Card Glow
        const normalizedTarget = String(targetNode).trim().toLowerCase();
        cardEl.setAttribute('data-active-node', targetNode);
        cardEl.querySelectorAll('.vis-node').forEach(n => {
            const attr = (n.getAttribute('data-node') || '').trim().toLowerCase();
            const isMatch = attr === normalizedTarget || attr === `node-${normalizedTarget}` || `node-${attr}` === normalizedTarget;
            n.classList.toggle('is-focused', isMatch);
            if (isMatch) n.setAttribute('data-is-active', 'true');
            else n.removeAttribute('data-is-active');
        });

        // 2. Drive ViewBox Camera Pan-and-Zoom
        if (activeSvg) {
            if (!isMobile && !isCompactDesktop) {
                animateViewBox(activeSvg, defaultViewStr);
                return () => cancelAnimationFrame(cameraAnimRef.current);
            }

            let retryRaf = 0;
            const applyCameraBox = () => {
                try {
                    const svgRect = activeSvg.getBoundingClientRect();
                    if ((svgRect.width === 0 || svgRect.height === 0) && !retryRaf) {
                        retryRaf = requestAnimationFrame(applyCameraBox);
                        return;
                    }
                    const cacheKey = `${diagramKey}::${targetNode}::${isMobile ? 'm' : 'd'}`;
                    let b = bboxCacheRef.current.get(cacheKey);
                    if (!b) {
                        const rawBox = matchedEl.getBBox();
                        if (rawBox && rawBox.width > 0 && rawBox.height > 0) {
                            let tx = 0;
                            let ty = 0;
                            if (matchedEl.transform?.baseVal?.numberOfItems > 0) {
                                for (let i = 0; i < matchedEl.transform.baseVal.numberOfItems; i++) {
                                    const item = matchedEl.transform.baseVal.getItem(i);
                                    if (item.type === 2) {
                                        tx += item.matrix.e;
                                        ty += item.matrix.f;
                                    }
                                }
                            }
                            b = { x: rawBox.x + tx, y: rawBox.y + ty, width: rawBox.width, height: rawBox.height };
                            bboxCacheRef.current.set(cacheKey, b);
                        }
                    }

                    if (b && b.width > 0 && b.height > 0) {
                        const padX = isMobile ? 10 : Math.max(42, b.width * 0.48);
                        const padY = isMobile ? 10 : Math.max(22, b.height * 0.16);
                        let vx = b.x - padX;
                        let vy = b.y - padY;
                        let vw = b.width + padX * 2;
                        let vh = b.height + padY * 2;

                        if (!isMobile) {
                            const defParts = defaultViewStr.trim().split(/\s+/).map(Number);
                            if (defParts.length === 4 && !defParts.some(isNaN)) {
                                const [defX, defY, defW, defH] = defParts;
                                const clampedLeft = Math.max(defX - 12, vx);
                                const clampedRight = Math.min(defX + defW + 12, vx + vw);
                                const clampedTop = Math.max(defY - 10, vy);
                                const clampedBottom = Math.min(defY + defH + 10, vy + vh);
                                vx = clampedLeft;
                                vy = clampedTop;
                                vw = Math.max(b.width + 24, clampedRight - clampedLeft);
                                vh = Math.max(b.height + 20, clampedBottom - clampedTop);
                            }
                        }

                        const calcBox = `${vx.toFixed(2)} ${vy.toFixed(2)} ${vw.toFixed(2)} ${vh.toFixed(2)}`;
                        animateViewBox(activeSvg, calcBox);
                    } else {
                        const boxStr = matchedEl.getAttribute('data-focus-box');
                        animateViewBox(activeSvg, boxStr || defaultViewStr);
                    }
                } catch (e) {
                    animateViewBox(activeSvg, defaultViewStr);
                }
            };
            applyCameraBox();

            return () => {
                if (retryRaf) cancelAnimationFrame(retryRaf);
                cancelAnimationFrame(cameraAnimRef.current);
            };
        }

        return () => cancelAnimationFrame(cameraAnimRef.current);
    }, [activeNodeCue, activeCue, viewMode, isDualStage, activeDiagramCue, activeDiagramAsset, activeQuizData, activeCardData, cinemaContainerRef]);


    // Fluid viewport, container-aware & dual-stage responsive scale engine
    useEffect(() => {
        const updateScale = () => {
            if (typeof window === 'undefined') return;
            const w = window.innerWidth;
            const stageW = cinemaContainerRef?.current?.clientWidth || w;
            if (w <= 768) {
                setFitScale(Math.min((w - 20) / 794, 0.52));
            } else if (isDualStage) {
                const availW = Math.min(stageW * 0.50, 640);
                setFitScale(Math.min(availW / 794, 0.82));
            } else {
                setFitScale(Math.min((stageW - 32) / 794, 1.0));
            }
        };
        updateScale();
        window.addEventListener('resize', updateScale);
        let ro;
        if (typeof ResizeObserver !== 'undefined' && cinemaContainerRef?.current) {
            ro = new ResizeObserver(updateScale);
            ro.observe(cinemaContainerRef.current);
        }
        return () => {
            window.removeEventListener('resize', updateScale);
            if (ro) ro.disconnect();
        };
    }, [isDualStage, cinemaContainerRef]);

    // Safe Manifest Parsing & Fallback (Guarantees visible chapter segments)
    const manifest = useMemo(() => {
        let raw = audioLesson?.sections_manifest;
        if (typeof raw === 'string') {
            try { raw = JSON.parse(raw); } catch (e) { raw = []; }
        }
        if (Array.isArray(raw) && raw.length > 0) return raw;
        if (duration > 0) {
            return [{
                section_tag: isMicroLesson ? `Ep ${audioLesson?.script_number || 1}` : '1.1',
                title: selectedSection?.title || audioLesson?.section_title || 'Core Lecture',
                start_time: 0,
                end_time: duration,
                duration: duration
            }];
        }
        return [];
    }, [audioLesson, duration, selectedSection, isMicroLesson]);

    // Active Section Resolution
    const activeSection = useMemo(() => {
        if (manifest.length === 0) return null;
        return manifest.find(s => currentTime >= s.start_time && currentTime <= s.end_time) || manifest[0];
    }, [manifest, currentTime]);

    const rearmQuizzesFromTime = (targetSec) => {
        setCompletedQuizTimes(prev => {
            if (prev.size === 0) return prev;
            let changed = false;
            const next = new Set();
            prev.forEach(qt => {
                if (Number(qt) < targetSec - 0.5) {
                    next.add(qt);
                } else {
                    changed = true;
                }
            });
            return changed ? next : prev;
        });
    };

    const handleJumpToSection = (sec) => {
        if (sec.start_time === undefined) return;
        rearmQuizzesFromTime(sec.start_time);
        simTimeAccRef.current = sec.start_time;
        if (audioRef.current && audioLesson?.audio_url) {
            audioRef.current.currentTime = sec.start_time;
        }
        setCurrentTime(sec.start_time);
    };

    // Live Cue Match & Dispatch Telemetry Logger
    useEffect(() => {
        if (activeCue !== lastReportedCueRef.current) {
            lastReportedCueRef.current = activeCue;
            if (activeCue) {
                const matchedAsset = visualAssets[activeCue.target];
                if (matchedAsset) {
                    console.log(`🟢 [Miron Visual Cue Fired] Time: ${currentTime.toFixed(2)}s | Target ID: "${activeCue.target}" | Type: ${matchedAsset.asset_type} -> MATCHED!`);
                } else {
                    console.warn(`⚠️ [Miron Cue Missing Asset] Time: ${currentTime.toFixed(2)}s | Cue Target: "${activeCue.target}" was NOT found in loaded visual assets!`, {
                        searchedTarget: activeCue.target,
                        availableAssetKeys: Object.keys(visualAssets)
                    });
                }
            } else if (currentTime > 0) {
                console.log(`⏱️ [Miron Cue] No cue active at ${currentTime.toFixed(2)}s (Showing default soundwave)`);
            }
        }
    }, [activeCue, currentTime, visualAssets]);

    // Pre-Chunk Word Timestamps into Stationary 1-Line Phrases (Zero Per-Word Jitter)
    const karaokeTimeline = useMemo(() => {
        const words = audioLesson?.word_timestamps;
        if (!Array.isArray(words) || words.length === 0) {
            return { chunks: [], wordToChunk: [] };
        }

        const MAX_CHARS = 36;
        const MAX_WORDS = 6;
        const chunks = [];
        const wordToChunk = new Array(words.length);

        let curChunk = [];
        let curChars = 0;

        for (let i = 0; i < words.length; i++) {
            const wObj = words[i];
            const wStr = String(wObj.word || '').trim();
            const addLen = (curChunk.length > 0 ? 1 : 0) + wStr.length;

            if (curChunk.length > 0 && (curChunk.length >= MAX_WORDS || (curChars + addLen) > MAX_CHARS)) {
                chunks.push(curChunk);
                curChunk = [];
                curChars = 0;
            }

            const chunkIdx = chunks.length;
            wordToChunk[i] = chunkIdx;
            curChunk.push({ ...wObj, globalIdx: i });
            curChars += (curChunk.length > 1 ? 1 : 0) + wStr.length;

            if (/[.!?።]$/.test(wStr)) {
                chunks.push(curChunk);
                curChunk = [];
                curChars = 0;
            }
        }

        if (curChunk.length > 0) {
            chunks.push(curChunk);
        }

        return { chunks, wordToChunk };
    }, [audioLesson?.word_timestamps]);

    // Active Stationary Karaoke Chunk
    const karaokeData = useMemo(() => {
        const words = audioLesson?.word_timestamps;
        if (!Array.isArray(words) || words.length === 0 || karaokeTimeline.chunks.length === 0) {
            return { activeWord: '', activeWordIdx: -1, chunkIdx: -1, sentenceSnippet: [] };
        }

        let lo = 0;
        let hi = words.length - 1;
        let activeIdx = 0;
        while (lo <= hi) {
            const mid = (lo + hi) >> 1;
            if (words[mid].start <= currentTime) {
                activeIdx = mid;
                lo = mid + 1;
            } else {
                hi = mid - 1;
            }
        }

        const safeIdx = activeIdx === -1 ? 0 : activeIdx;
        const chunkIdx = karaokeTimeline.wordToChunk[safeIdx] ?? 0;

        return {
            activeWord: words[safeIdx]?.word || '',
            activeWordIdx: safeIdx,
            chunkIdx,
            sentenceSnippet: karaokeTimeline.chunks[chunkIdx] || []
        };
    }, [audioLesson?.word_timestamps, karaokeTimeline, currentTime]);

    // Quiz Checkpoint Markers for Precision Scrubber
    const quizMarkers = useMemo(() => {
        if (!Array.isArray(audioLesson?.cue_timeline) || duration <= 0) return [];
        return audioLesson.cue_timeline
            .filter(c => c.type === 'quiz' || c.type === 'interactive_quiz')
            .map(c => ({
                time: c.time,
                pct: Math.max(1, Math.min(99, (c.time / duration) * 100)),
                completed: completedQuizTimes.has(c.time)
            }));
    }, [audioLesson, duration, completedQuizTimes]);

    // Transport Handlers
    const handleTogglePlay = () => {
        if (activeQuizData) return;
        if (!audioLesson?.audio_url) {
            lastSimTickRef.current = performance.now();
            setIsPlaying(prev => !prev);
            return;
        }
        if (!audioRef.current) return;
        if (!audioRef.current.paused) {
            audioRef.current.pause();
            setIsPlaying(false);
        } else {
            audioRef.current.play()
                .then(() => setIsPlaying(true))
                .catch((err) => {
                    console.error('❌ [Audio Playback Failed]:', err);
                    setIsPlaying(false);
                });
        }
    };

    const handleSeek = (e) => {
        if (!progressBarRef.current || duration <= 0) return;
        const rect = progressBarRef.current.getBoundingClientRect();
        const clickX = e.clientX - rect.left;
        const pct = Math.max(0, Math.min(1, clickX / rect.width));
        const targetTime = pct * duration;
        rearmQuizzesFromTime(targetTime);
        simTimeAccRef.current = targetTime;
        if (audioRef.current && audioLesson?.audio_url) {
            audioRef.current.currentTime = targetTime;
        }
        setCurrentTime(targetTime);
    };

    const handleSkip = (seconds) => {
        const target = Math.max(0, Math.min(duration, currentTime + seconds));
        rearmQuizzesFromTime(target);
        simTimeAccRef.current = target;
        if (audioRef.current && audioLesson?.audio_url) {
            audioRef.current.currentTime = target;
        }
        setCurrentTime(target);
    };

    const handleCycleSpeed = () => {
        const speeds = [1.0, 1.25, 1.5, 2.0];
        const nextIdx = (speeds.indexOf(playbackRate) + 1) % speeds.length;
        const nextSpeed = speeds[nextIdx];
        setPlaybackRate(nextSpeed);
        if (audioRef.current) {
            audioRef.current.playbackRate = nextSpeed;
        }
    };

        const pauseLecture = () => {
        if (audioRef.current && !audioRef.current.paused) {
            audioRef.current.pause();
        }
        setIsPlaying(false);
    };

    const playLecture = () => {
        if (activeQuizData) return;
        if (!audioLesson?.audio_url) {
            lastSimTickRef.current = performance.now();
            setIsPlaying(true);
            return;
        }
        if (audioRef.current) {
            audioRef.current.play()
                .then(() => setIsPlaying(true))
                .catch((err) => {
                    console.warn('⚠️ [Lecture Resume]:', err?.message);
                    setIsPlaying(false);
                });
        }
    };

    const seekToTime = (targetSec, { preserveCompletedQuizzes = false } = {}) => {
        const clamped = Math.max(0, Math.min(duration || audioLesson?.duration_seconds || targetSec, targetSec));
        if (!preserveCompletedQuizzes) {
            rearmQuizzesFromTime(clamped);
        }
        simTimeAccRef.current = clamped;
        pendingSeekTimeRef.current = clamped;
        if (audioRef.current && audioLesson?.audio_url) {
            try {
                audioRef.current.currentTime = clamped;
            } catch (e) {}
        }
        setCurrentTime(clamped);
    };
// Forensic Probing Audio Tag Handlers (Drives exact speaker-synced buffering state)
    const audioHandlers = {
        onPlay: () => {
            setIsPlaying(true);
            if (audioRef.current && audioRef.current.readyState < 3) {
                setIsAudioBuffering(true);
            }
        },
        onPlaying: () => {
            setIsPlaying(true);
            setIsAudioBuffering(false);
        },
        onPause: () => {
            setIsPlaying(false);
            setIsAudioBuffering(false);
        },
        onEnded: () => {
            setIsPlaying(false);
            setIsAudioBuffering(false);
            if (typeof onLessonEnded === 'function') {
                onLessonEnded();
            }
        },
        onTimeUpdate: () => {
            const el = audioRef.current;
            if (!el) return;
            if (!el.paused && el.readyState >= 3) {
                setIsAudioBuffering(false);
            }
            if (!el.paused) {
                setIsPlaying(true);
            }
            setCurrentTime(el.currentTime);
        },
        onLoadStart: () => {
            setIsAudioBuffering(true);
            console.log('⏳ [Audio Element] loadstart triggered:', audioLesson?.audio_url);
        },
        onCanPlay: () => {
            setIsAudioBuffering(false);
            console.log('🟢 [Audio Element] canplay triggered (Stream buffered)');
        },
        onStalled: () => {
            setIsAudioBuffering(true);
            console.warn('⚠️ [Audio Element] stalled (Data not arriving)');
        },
        onWaiting: () => {
            setIsAudioBuffering(true);
            console.warn('⚠️ [Audio Element] waiting for more frames');
        },
        onError: async () => {
            const targetUrl = proxyUrl(audioLesson?.audio_url);
            const el = audioRef.current;
            setIsPlaying(false);
            setIsAudioBuffering(false);

            console.group('🔬 [MIRON AUDIO DEEP DIAGNOSTIC PROBE]');
            console.error('❌ Native Audio Tag Crashed!');
            console.log('🔗 Target URL:', targetUrl);
            console.log('📊 DOM Media Element State:', {
                networkState: el?.networkState,
                readyState: el?.readyState,
                error: el?.error ? {
                    code: el.error.code,
                    message: el.error.message || '(Empty message from browser)',
                    codeMeaning: el.error.code === 4 ? 'MEDIA_ERR_SRC_NOT_SUPPORTED' : el.error.code === 3 ? 'MEDIA_ERR_DECODE' : el.error.code === 2 ? 'MEDIA_ERR_NETWORK' : 'MEDIA_ERR_ABORTED'
                } : null,
                currentSrc: el?.currentSrc
            });

            try {
                console.log('📡 1. Probing URL via fetch() to inspect HTTP Headers & CORS...');
                const t0 = performance.now();
                const res = await fetch(targetUrl, { method: 'GET' });
                const tDelta = (performance.now() - t0).toFixed(1);

                const headersObj = {};
                res.headers.forEach((val, key) => { headersObj[key] = val; });

                console.log(`📡 Fetch Result (${tDelta}ms) [HTTP ${res.status} ${res.statusText}]:`, {
                    ok: res.ok,
                    type: res.type,
                    headers: headersObj
                });

                const cType = res.headers.get('content-type') || '';
                if (!cType.includes('audio') && !cType.includes('mpeg')) {
                    console.error(`🚨 FATAL MIME MISMATCH: Server returned Content-Type: "${cType}". Browsers will REJECT this as non-audio! Expected "audio/mpeg".`);
                }

                try {
                    console.log('📡 2. Testing Byte-Range request (Range: bytes=0-1024)...');
                    const rangeRes = await fetch(targetUrl, {
                        headers: { 'Range': 'bytes=0-1024' }
                    });
                    console.log(`📡 Range Request Status: [HTTP ${rangeRes.status} ${rangeRes.statusText}] (Expected: 206 Partial Content)`);
                    if (rangeRes.status !== 206 && rangeRes.status !== 200) {
                        console.error('🚨 Range Request Warning: Storage server rejected byte range request!');
                    }
                } catch (rErr) {
                    console.error('🚨 Range Request fetch failed:', rErr);
                }

                if (res.ok) {
                    console.log('📡 3. Downloading byte buffer to test hardware audio decoder...');
                    const blob = await res.blob();
                    console.log(`📦 Buffer Size: ${(blob.size / 1024).toFixed(1)} KB | Blob Type: "${blob.type}"`);

                    const AudioCtx = window.AudioContext || window.webkitAudioContext;
                    if (AudioCtx) {
                        const actx = new AudioCtx();
                        try {
                            const arrayBuf = await blob.arrayBuffer();
                            const decoded = await actx.decodeAudioData(arrayBuf);
                            console.log('🎉 Web Audio Hardware Decoder SUCCESS:', {
                                sampleRate: decoded.sampleRate,
                                channels: decoded.numberOfChannels,
                                duration: `${decoded.duration.toFixed(2)}s`
                            });
                            console.log('💡 DIAGNOSIS: The audio file bitstream is 100% VALID. The failure is strictly browser <audio> tag stream negotiation!');
                        } catch (decErr) {
                            console.error('💥 Web Audio Hardware Decoder REJECTED bitstream! The MP3 header/framing is corrupt:', decErr);
                        } finally {
                            actx.close();
                        }
                    }
                } else {
                    const errBody = await res.text();
                    console.error('🚨 Non-200 Server Error Body:', errBody);
                }
            } catch (netErr) {
                console.error('🚨 Fetch Probe Completely Blocked (CORS failure or SSL drop):', netErr);
            }
            console.groupEnd();
        },
        onLoadedMetadata: () => {
            if (audioRef.current) {
                const seekTo = pendingSeekTimeRef.current || 0;
                if (seekTo > 0 && Math.abs(audioRef.current.currentTime - seekTo) > 0.5) {
                    audioRef.current.currentTime = seekTo;
                }
                setDuration(audioRef.current.duration || audioLesson?.duration_seconds || 0);
                audioRef.current.playbackRate = playbackRate;
                audioRef.current.play()
                    .then(() => setIsPlaying(true))
                    .catch((err) => {
                                            console.warn('⚠️ [Audio Autoplay Prevented by Browser]: Tap Play to begin lecture', err.message);
                    setIsPlaying(false);
                });
            }
        }
    };

    // Desktop Keyboard Shortcuts (Space/K: Play-Pause, Left/Right: Skip 10s, C: Captions)
    const keyHandlersRef = useRef({});
    keyHandlersRef.current = {
        togglePlay: handleTogglePlay,
        skip: handleSkip,
        toggleCc: () => setCcEnabled(prev => !prev),
        isQuizBlocked: Boolean(activeQuizData),
        isQAOpen: Boolean(isQAOpen)
    };

    useEffect(() => {
        if (stage !== 'studio') return;
        const onKeyDown = (e) => {
            if (keyHandlersRef.current.isQAOpen) return;
            if (e.metaKey || e.ctrlKey || e.altKey) return;
            const tag = e.target?.tagName;
            if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || e.target?.isContentEditable) return;

            if (e.code === 'Space' || e.key === 'k' || e.key === 'K') {
                if (keyHandlersRef.current.isQuizBlocked) return;
                e.preventDefault();
                keyHandlersRef.current.togglePlay();
            } else if (e.key === 'ArrowLeft') {
                e.preventDefault();
                keyHandlersRef.current.skip(-10);
            } else if (e.key === 'ArrowRight') {
                e.preventDefault();
                keyHandlersRef.current.skip(10);
            } else if (e.key === 'c' || e.key === 'C') {
                keyHandlersRef.current.toggleCc();
            }
        };
        window.addEventListener('keydown', onKeyDown);
        return () => window.removeEventListener('keydown', onKeyDown);
    }, [stage]);

    return {
        // Playback state & refs
        audioRef,
        progressBarRef,
        pendingSeekTimeRef,
        lastSimTickRef,
        isPlaying,
        setIsPlaying,
        isAudioBuffering,
        isSpeakingActive: isPlaying && !isAudioBuffering,
        markImageBroken,
        currentTime,
        setCurrentTime,
        duration,
        setDuration,
        playbackRate,
        setPlaybackRate,
        fitScale,
        isChromeVisible,
        setIsChromeVisible,
        resetInactivityTimer,

        // Cues & Stage resolution
        activeDiagramCue,
        activeImageCue,
        activeNodeCue,
        activeBlockCue,
        activeBullets,
        latestBullet,
        dwellingNote,
        dockedBullets,
        justLandedNoteKey,
        dockDwellingNote,
        inFlightNote,
        setInFlightNote,
        completeInFlightNote,
        spotlightCardRef,
        activeCue,
        activeDiagramAsset,
        activeImageAsset,
        activeBlockData,
        activeQuizCue,
        activeQuizData,
        markQuizCompleted,
        resumeFromQuiz,
        activeCardCue,
        activeCardData,
        hasActiveNode,
        isDualStage,

        // Navigation & Manifest
        manifest,
        activeSection,

        // Micro-Lesson Cinema State
        isMicroLesson,
        microStageState,

        // Subtitles & Stage UI Toggles
        karaokeData,
        ccEnabled,
        setCcEnabled,
        isNotesCollapsed,
        setIsNotesCollapsed,
        quizMarkers,

        // Handlers
        handleTogglePlay,
        handleSeek,
        handleSkip,
        handleCycleSpeed,
        handleJumpToSection,
        pauseLecture,
        playLecture,
        seekToTime,
        audioHandlers
    };
};