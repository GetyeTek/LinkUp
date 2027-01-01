import { supabase, normalizeCourseKey } from '@linkup-platform/sdk-core';

const WORD_NUMS = {
    one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10,
    eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17, eighteen: 18
};
const ROMAN_NUMS = { i: 1, ii: 2, iii: 3, iv: 4, v: 5, vi: 6, vii: 7, viii: 8, ix: 9, x: 10, xi: 11, xii: 12 };

const NON_CHAPTER_RE = /^(preface|foreword|acknowledg?ments?|table of contents|contents|glossary|references?|bibliography|appendix|index|cover|course introduction|course objectives)\b/i;
const SKIP_CHILD_RE = /^(?:(?:chapter|unit)\s+)?(?:overview|summary|introduction|review|objectives?|learning objectives?|self[-\s]*check|exercises?|references?|bibliography|glossary)\b|^(?:core fields of philosophy|informal fallacies|logic and definition)\b/i;

// Session-scoped in-memory cache so switching chapters back and forth is 0ms instant
const chapterBundleCache = new Map();
let booksCatalogCache = null;

export const svgToDataUri = (svg) => {
    if (!svg || typeof svg !== 'string') return '';
    const trimmed = svg.trim();
    if (!/^<svg\b/i.test(trimmed)) return '';
    return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(trimmed)}`;
};

export const proxyMediaUrl = (url) => {
    if (!url) return '';
    return String(url).replace(/https:\/\/[^/]+\.supabase\.co/gi, 'https://linkup-gateway.getyeteklu2.workers.dev');
};

export const loadQuestBooksCached = async () => {
    if (booksCatalogCache) return booksCatalogCache;
    const { data } = await supabase
        .from('books')
        .select('id, course_code, title, friendly_name, icon, cover_url, toc')
        .eq('is_published', true);
    const bMap = {};
    (Array.isArray(data) ? data : []).forEach((b) => {
        const k = normalizeCourseKey(b.course_code);
        if (k && !bMap[k]) bMap[k] = b;
    });
    if (Object.keys(bMap).length > 0) booksCatalogCache = bMap;
    return bMap;
};
// Shared per-user cache + in-flight deduplication for user_course_state
let userStatesCache = { userId: null, map: null, inFlight: null };

export const loadUserCourseStatesCached = async (userId, { forceRefresh = false } = {}) => {
    if (!userId) return {};
    if (!forceRefresh && userStatesCache.userId === userId && userStatesCache.map) {
        return userStatesCache.map;
    }
    if (!forceRefresh && userStatesCache.userId === userId && userStatesCache.inFlight) {
        return userStatesCache.inFlight;
    }

    const request = (async () => {
        try {
            const { data, error } = await supabase
                .from('user_course_state')
                .select('*')
                .eq('user_id', userId);
            if (error) throw error;
            const sMap = {};
            (Array.isArray(data) ? data : []).forEach((st) => {
                const k = normalizeCourseKey(st.course_code);
                if (k) sMap[k] = st;
            });
            userStatesCache = { userId, map: sMap, inFlight: null };
            return sMap;
        } catch (err) {
            if (userStatesCache.userId === userId) {
                userStatesCache.inFlight = null;
            }
            return userStatesCache.userId === userId && userStatesCache.map ? userStatesCache.map : {};
        }
    })();

    userStatesCache = {
        userId,
        map: userStatesCache.userId === userId ? userStatesCache.map : null,
        inFlight: request
    };
    return request;
};

export const upsertCachedUserCourseState = (userId, courseCode, rowPayload) => {
    const k = normalizeCourseKey(courseCode);
    if (!userId || !k || userStatesCache.userId !== userId || !userStatesCache.map) return;
    userStatesCache.map = {
        ...userStatesCache.map,
        [k]: { ...(userStatesCache.map[k] || {}), ...rowPayload }
    };
};

export const getCachedChapterBundle = (courseCode, chapterNum) => {
    const key = `${normalizeCourseKey(courseCode)}::ch_${Number(chapterNum) || 1}`;
    return chapterBundleCache.get(key) || null;
};

export const cleanTitleNorm = (raw) => {
    return String(raw || '')
        .replace(/<[^>]+>/g, ' ')
        .replace(/^(?:(?:chapter|unit|part|module|lesson)\s*[-:.#]?\s*[0-9ivx]+|[0-9]+(?:\.[0-9]+)*)\s*[:.-]*\s*/i, '')
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, ' ')
        .trim();
};

export const extractChapterNum = (str) => {
    const s = String(str || '').trim();
    if (!s) return null;
    const digit = s.match(/(?:chapter|unit|ch|part|module)\s*[-:.#]?\s*0*(\d+)\b/i) || s.match(/^(\d+)\s*[-:.]\s+/);
    if (digit) return parseInt(digit[1], 10);
    const word = s.match(/(?:chapter|unit|ch|part|module)\s*[-:.]?\s*(one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen|eighteen)\b/i);
    if (word) return WORD_NUMS[word[1].toLowerCase()] || null;
    const roman = s.match(/(?:chapter|unit|ch|part|module)\s*[-:.]?\s*(xii|xi|x|ix|viii|vii|vi|iv|v|iii|ii|i)\b/i);
    if (roman) return ROMAN_NUMS[roman[1].toLowerCase()] || null;
    return null;
};

export const cleanSectionTag = (raw) => {
    const beforePipe = String(raw || '').split('|')[0].trim();
    const m = beforePipe.match(/^([0-9]+(?:\.[0-9]+)*)/);
    return m ? m[1].replace(/\.+$/, '') : '';
};

const extractLogicLessonNum = (rawTag, rawTitle, chapterNum) => {
    const sTitle = String(rawTitle || '').trim();
    const sTag = String(rawTag || '').split('|')[0].trim();

    const lessonFromTitle = sTitle.match(/\b(?:lesson|l)\s*[-:.]?\s*0*(\d+)\b/i);
    if (lessonFromTitle) return parseInt(lessonFromTitle[1], 10);

    const lessonFromTag = sTag.match(/^(?:lesson|l)\s*0*(\d+)\b/i);
    if (lessonFromTag) return parseInt(lessonFromTag[1], 10);

    const cleaned = cleanSectionTag(sTag) || cleanSectionTag(sTitle);
    if (cleaned) {
        const parts = cleaned.split('.').map(n => parseInt(n, 10)).filter(n => !isNaN(n));
        if (parts.length >= 2 && parts[0] === Number(chapterNum)) {
            return parts[1] > 0 ? parts[1] : 1;
        }
        if (parts.length >= 1 && parts[0] > 0) {
            return parts[0];
        }
    }
    return null;
};

export const extractBookChapters = (toc) => {
    if (!Array.isArray(toc) || toc.length === 0) return [];
    const out = [];
    const seen = new Set();
    let cursor = 0;

    toc.forEach((node) => {
        const rawTitle = String(node?.title || '').trim();
        if (!rawTitle || NON_CHAPTER_RE.test(rawTitle)) return;
        const explicit = extractChapterNum(rawTitle);
        cursor = explicit || (cursor + 1);
        if (seen.has(cursor)) return;
        seen.add(cursor);
        out.push({
            num: cursor,
            title: rawTitle,
            node
        });
    });

    return out.sort((a, b) => a.num - b.num);
};

export const extractTopLevelSections = (chapterObj, courseKey) => {
    const isLogic = courseKey === 'LOCT_1011';
    const chNum = chapterObj?.num || 1;
    const rawChildren = Array.isArray(chapterObj?.node?.children) ? chapterObj.node.children : [];

    const sections = [];
    const seenKeys = new Set();

    rawChildren.forEach((child, idx) => {
        const rawTitle = String(child?.title || '').trim();
        if (!rawTitle) return;
        const cleanLower = rawTitle.replace(/[:.\s]+$/, '').trim().toLowerCase();
        if (SKIP_CHILD_RE.test(rawTitle) || SKIP_CHILD_RE.test(cleanLower)) {
            return;
        }

        if (isLogic) {
            const lm = rawTitle.match(/^Lesson\s+(\d+)\s*[:.-]?\s*(.*)$/i);
            const lessonNum = lm ? parseInt(lm[1], 10) : (sections.length + 1);
            const displayTitle = lm ? (lm[2].trim() || rawTitle) : rawTitle;
            const secKey = `ch${chNum}_L${lessonNum}`;
            if (seenKeys.has(secKey)) return;
            seenKeys.add(secKey);
            sections.push({
                key: secKey,
                tag: `L${lessonNum}`,
                lessonNum,
                title: displayTitle,
                rawTitle,
                normTitle: cleanTitleNorm(displayTitle),
                order: lessonNum
            });
        } else {
            const tag = cleanSectionTag(rawTitle);
            const displayTitle = tag
                ? rawTitle.replace(new RegExp(`^${tag.replace(/\./g, '\\.')}[.:\\s-]*`), '').trim() || rawTitle
                : rawTitle;
            const secKey = tag ? `ch${chNum}_${tag}` : `ch${chNum}_idx${idx}`;
            if (seenKeys.has(secKey)) return;
            seenKeys.add(secKey);
            sections.push({
                key: secKey,
                tag: tag || `${chNum}.${sections.length + 1}`,
                lessonNum: sections.length + 1,
                title: displayTitle,
                rawTitle,
                normTitle: cleanTitleNorm(displayTitle),
                order: sections.length + 1
            });
        }
    });

    if (sections.length === 0) {
        return [{
            key: `ch${chNum}_all`,
            tag: `CH ${chNum}`,
            lessonNum: 1,
            title: chapterObj?.title || `Chapter ${chNum}`,
            rawTitle: chapterObj?.title || `Chapter ${chNum}`,
            normTitle: cleanTitleNorm(chapterObj?.title || ''),
            order: 1
        }];
    }

    return sections;
};

const tokenOverlapScore = (a, b) => {
    if (!a || !b) return 0;
    if (a === b) return 1;
    if (a.includes(b) || b.includes(a)) return 0.85;
    const setA = new Set(a.split(' ').filter(w => w.length >= 3));
    const setB = new Set(b.split(' ').filter(w => w.length >= 3));
    if (setA.size === 0 || setB.size === 0) return 0;
    let common = 0;
    setA.forEach(w => { if (setB.has(w)) common++; });
    return common / Math.max(1, Math.min(setA.size, setB.size));
};

// Chapter-locked, Logic-safe item -> top-level TOC section matcher
const matchItemToSection = (sections, chapterNum, courseKey, rawTag, rawTitle) => {
    if (!sections || sections.length === 0) return null;
    if (sections.length === 1) return sections[0].key;

    const isLogic = courseKey === 'LOCT_1011';
    const normItemTitle = cleanTitleNorm(rawTitle);

    if (isLogic) {
        const lessonNum = extractLogicLessonNum(rawTag, rawTitle, chapterNum);
        if (lessonNum !== null) {
            const byLesson = sections.find(s => s.lessonNum === lessonNum);
            if (byLesson) return byLesson.key;
        }
        let best = null;
        let bestScore = 0;
        sections.forEach(s => {
            const sc = tokenOverlapScore(normItemTitle, s.normTitle);
            if (sc > bestScore) { bestScore = sc; best = s; }
        });
        if (best && bestScore >= 0.45) return best.key;
        return sections[0].key;
    }

    const cleaned = cleanSectionTag(rawTag) || cleanSectionTag(rawTitle);
    if (cleaned) {
        const exact = sections.find(s => s.tag === cleaned);
        if (exact) return exact.key;

        const parents = sections
            .filter(s => s.tag && cleaned.startsWith(`${s.tag}.`))
            .sort((a, b) => b.tag.length - a.tag.length);
        if (parents.length > 0) return parents[0].key;
    }

    if (normItemTitle) {
        let best = null;
        let bestScore = 0;
        sections.forEach(s => {
            const sc = tokenOverlapScore(normItemTitle, s.normTitle);
            if (sc > bestScore) { bestScore = sc; best = s; }
        });
        if (best && bestScore >= 0.5) return best.key;
    }

    return sections[0].key;
};

export const readLocalLectureProgress = () => {
    try {
        const raw = JSON.parse(localStorage.getItem('miron_lecture_progress_v1') || 'null');
        return {
            completedIds: new Set(Array.isArray(raw?.completedLessonIds) ? raw.completedLessonIds : []),
            progressMap: (raw?.lessonProgressMap && typeof raw.lessonProgressMap === 'object') ? raw.lessonProgressMap : {}
        };
    } catch (e) {
        return { completedIds: new Set(), progressMap: {} };
    }
};

export const computeChapterMastery = (sections, chapterCheckpoint = {}) => {
    const secStates = chapterCheckpoint?.sections || {};
    const testable = (sections || []).filter(s => (s.flashcards?.length || 0) > 0);
    if (testable.length === 0) {
        const touchedCount = (sections || []).filter(s => Boolean(secStates[s.key]?.touched)).length;
        return { masteryPct: 0, slicePct: 0, masteredCount: 0, testableCount: 0, touchedCount, allTouched: (sections || []).length > 0 && touchedCount >= sections.length };
    }

    let totalWeighted = 0;
    let masteredCount = 0;
    testable.forEach((sec) => {
        const score = Math.max(0, Math.min(100, Number(secStates[sec.key]?.fc_mastery || 0)));
        totalWeighted += score;
        if (score >= 95) masteredCount++;
    });

    const touchedCount = (sections || []).filter(s => Boolean(secStates[s.key]?.touched)).length;
    const masteryPct = Math.round(totalWeighted / testable.length);
    const slicePct = Math.round(100 / testable.length);
    const allTouched = (sections || []).length > 0 && touchedCount >= sections.length;

    return {
        masteryPct,
        slicePct,
        masteredCount,
        testableCount: testable.length,
        touchedCount,
        allTouched
    };
};

export const refreshCourseActivityMap = async (courseCode, userId) => {
    if (!userId) return {};
    const normKey = normalizeCourseKey(courseCode);
    try {
        const { data } = await supabase
            .from('user_content_activity')
            .select('progress_pct, is_completed, study_content_items!inner(source_table, source_id, course_code)')
            .eq('user_id', userId)
            .eq('study_content_items.course_code', normKey);
        const activityMap = {};
        (Array.isArray(data) ? data : []).forEach((row) => {
            const sci = row.study_content_items;
            if (!sci?.source_id) return;
            const pct = row.is_completed ? 100 : Math.max(0, Math.min(100, Number(row.progress_pct || 0)));
            activityMap[`${sci.source_table}::${sci.source_id}`] = Math.max(
                activityMap[`${sci.source_table}::${sci.source_id}`] || 0,
                pct
            );
        });
        return activityMap;
    } catch (e) {
        return {};
    }
};

export const loadChapterQuestBundle = async ({ courseCode, book, chapterNum, userId, forceRefresh = false }) => {
    const normKey = normalizeCourseKey(courseCode || book?.course_code);
    const chNum = Number(chapterNum) || 1;
    const cacheKey = `${normKey}::ch_${chNum}`;

    if (!forceRefresh && chapterBundleCache.has(cacheKey)) {
        const cached = chapterBundleCache.get(cacheKey);
        return cached;
    }

    const chapters = extractBookChapters(book?.toc || []);
    const chapterObj = chapters.find(c => c.num === chNum) || { num: chNum, title: `Chapter ${chNum}`, node: {} };
    const topSections = extractTopLevelSections(chapterObj, normKey);

    const secBuckets = {};
    topSections.forEach(s => {
        secBuckets[s.key] = {
            ...s,
            amharicPages: [],
            amharicThumbUri: '',
            microLessons: [],
            deepDives: [],
            flashcards: []
        };
    });

    const codeSpaced = normKey.replace(/_/g, ' ');

    const codeVariants = normKey === codeSpaced ? [normKey] : [normKey, codeSpaced];

    const [amOutlineRes, csOutlineRes, microRes, audioRes, fcRes, activityMap] = await Promise.all([
        supabase.rpc('get_amharic_note_chapter_outline', { p_course_code: normKey, p_chapter_num: chNum }).then(r => r).catch(() => ({ data: null })),
        supabase.rpc('get_cheat_sheet_chapter_outline', { p_course_code: normKey, p_chapter_num: chNum }).then(r => r).catch(() => ({ data: null })),
        supabase
            .from('micro_lessons')
            .select('id, course_code, chapter_number, script_number, chapter_title, section_id, section_ids, section_title, duration_seconds, bounds_manifest')
            .eq('status', 'ready')
            .eq('chapter_number', chNum)
            .in('course_code', codeVariants)
            .order('script_number', { ascending: true })
            .then(r => r).catch(() => ({ data: [] })),
        (book?.id
            ? supabase
                .from('book_audio_lessons')
                .select('id, book_id, course_code, chapter_title, section_title, page_number, duration_seconds, sections_manifest')
                .eq('status', 'ready')
                .eq('book_id', book.id)
                .order('page_number', { ascending: true })
            : supabase
                .from('book_audio_lessons')
                .select('id, book_id, course_code, chapter_title, section_title, page_number, duration_seconds, sections_manifest')
                .eq('status', 'ready')
                .in('course_code', codeVariants)
                .order('page_number', { ascending: true })
        ).then(r => r).catch(() => ({ data: [] })),
        supabase
            .from('course_flashcards')
            .select('id, book_id, course_code, chapter_num, chapter_title, section_id, section_title, card_type, difficulty, hint, memory_hook, snippet, front, back, ref_page')
            .eq('chapter_num', chNum)
            .in('course_code', codeVariants)
            .or('is_published.eq.true,is_published.is.null')
            .order('ref_page', { ascending: true })
            .limit(400)
            .then(r => r).catch(() => ({ data: [] })),
        refreshCourseActivityMap(normKey, userId)
    ]);

    // 1. Amharic Note pages + real SVG thumbnails
    const amChapterThumb = svgToDataUri(amOutlineRes?.data?.thumbnail_svg);
    const amPages = Array.isArray(amOutlineRes?.data?.pages) ? amOutlineRes.data.pages : [];
    amPages.forEach((pg) => {
        const key = matchItemToSection(topSections, chNum, normKey, pg.section_id, pg.section_title || pg.short_title);
        if (key && secBuckets[key]) {
            secBuckets[key].amharicPages.push(pg);
            if (!secBuckets[key].amharicThumbUri) {
                secBuckets[key].amharicThumbUri = svgToDataUri(pg.thumbnail_svg) || amChapterThumb;
            }
        }
    });

    // 2. Micro Lessons + real bounds_manifest thumbnails
    const microRows = Array.isArray(microRes?.data) ? microRes.data : [];
    microRows.forEach((ml) => {
        const rawTag = ml.section_id || (Array.isArray(ml.section_ids) ? ml.section_ids[0] : '') || '';
        let thumbUrl = null;
        try {
            const bm = typeof ml.bounds_manifest === 'string' ? JSON.parse(ml.bounds_manifest) : ml.bounds_manifest;
            thumbUrl = (Array.isArray(bm?.images) ? bm.images : []).find(im => im?.image_url)?.image_url || null;
        } catch (e) {}
        const key = matchItemToSection(topSections, chNum, normKey, rawTag, ml.section_title);
        if (key && secBuckets[key]) {
            secBuckets[key].microLessons.push({
                id: ml.id,
                title: ml.section_title || `Episode ${ml.script_number || 1}`,
                script_number: ml.script_number || 1,
                duration_seconds: Number(ml.duration_seconds || 0),
                thumbnail_url: proxyMediaUrl(thumbUrl),
                chapter_title: ml.chapter_title || chapterObj.title,
                chapter_num: chNum,
                course_code: normKey
            });
        }
    });

    // 3. Deep Dives (book_audio_lessons) -> strictly this chapter, capped at 3, with real SVG thumbnails!
    const audioRows = (Array.isArray(audioRes?.data) ? audioRes.data : []).filter((bal) => {
        const rowCh = extractChapterNum(bal.chapter_title);
        return rowCh === chNum;
    });

    audioRows.forEach((bal) => {
        let manifest = bal.sections_manifest;
        if (typeof manifest === 'string') {
            try { manifest = JSON.parse(manifest); } catch (e) { manifest = []; }
        }
        const entries = (Array.isArray(manifest) && manifest.length > 0)
            ? manifest.map((sec, idx) => ({
                id: bal.id,
                sub_key: String(idx),
                tag: sec.section_tag || '',
                title: sec.title || bal.section_title || 'Deep Dive',
                start_time: Number(sec.start_time || 0),
                duration_seconds: Number(sec.duration || bal.duration_seconds || 0),
                thumbnail_url: svgToDataUri(sec.thumbnail_svg) || '',
                chapter_title: bal.chapter_title || chapterObj.title
            }))
            : [{
                id: bal.id,
                sub_key: '0',
                tag: '',
                title: bal.section_title || 'Deep Dive',
                start_time: 0,
                duration_seconds: Number(bal.duration_seconds || 0),
                thumbnail_url: '',
                chapter_title: bal.chapter_title || chapterObj.title
            }];

        entries.forEach((entry) => {
            const key = matchItemToSection(topSections, chNum, normKey, entry.tag, entry.title);
            if (key && secBuckets[key] && secBuckets[key].deepDives.length < 3) {
                secBuckets[key].deepDives.push({
                    ...entry,
                    chapter_num: chNum,
                    course_code: normKey
                });
            }
        });
    });

    // 4. Flashcards
    const fcRows = Array.isArray(fcRes?.data) ? fcRes.data : [];
    fcRows.forEach((cf) => {
        const key = matchItemToSection(topSections, chNum, normKey, cf.section_id, cf.section_title);
        if (key && secBuckets[key]) {
            secBuckets[key].flashcards.push({
                id: cf.id,
                book_id: cf.book_id || book?.id || null,
                ref_page: cf.ref_page || null,
                snippet: cf.snippet || '',
                front: cf.front,
                back: cf.back,
                hint: cf.hint || '',
                memory_hook: cf.memory_hook || '',
                card_type: cf.card_type || '',
                difficulty: cf.difficulty || '',
                section_id: cf.section_id || '',
                section_title: cf.section_title || '',
                ref: cf.ref_page ? `Page ${cf.ref_page}` : (cf.section_title || chapterObj.title),
                chapter_title: cf.chapter_title || chapterObj.title,
                is_mistake: false
            });
        }
    });

    // Hide empty sections AND single-material stub sections (often stray summaries)
    const countMaterialTypes = (sec) => (
        (sec.amharicPages.length > 0 ? 1 : 0) +
        (sec.microLessons.length > 0 ? 1 : 0) +
        (sec.deepDives.length > 0 ? 1 : 0) +
        (sec.flashcards.length > 0 ? 1 : 0)
    );
    const anyMaterialSections = Object.values(secBuckets).filter(sec => countMaterialTypes(sec) >= 1);
    const richSections = anyMaterialSections.filter(sec => countMaterialTypes(sec) >= 2);
    const nonEmptySections = richSections.length > 0 ? richSections : anyMaterialSections;

    const cheatSheetPages = Array.isArray(csOutlineRes?.data?.pages) ? csOutlineRes.data.pages : [];
    const cheatSheetThumbUri = svgToDataUri(csOutlineRes?.data?.thumbnail_svg);

    const bundle = {
        courseKey: normKey,
        courseTitle: book?.friendly_name || String(book?.title || normKey).replace(/^General\s+/i, ''),
        coverUrl: proxyMediaUrl(book?.cover_url),
        chapterNum: chNum,
        chapterTitle: chapterObj.title,
        chapters,
        sections: nonEmptySections,
        cheatSheetPages,
        cheatSheetThumbUri,
        amharicTotalPages: amPages.length,
        activityMap
    };

    chapterBundleCache.set(cacheKey, bundle);
    return bundle;
};

export const getLessonProgressPct = (sourceTable, lessonId, activityMap = {}) => {
    const local = readLocalLectureProgress();
    if (local.completedIds.has(lessonId)) return 100;
    const fromDb = activityMap[`${sourceTable}::${lessonId}`] || 0;
    const fromLocal = Number(local.progressMap[lessonId]?.pct || 0);
    return Math.max(fromDb, fromLocal);
};