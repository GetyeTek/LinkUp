import { createClient } from '@supabase/supabase-js';
import crypto from 'crypto';

if (typeof globalThis.WebSocket === 'undefined') {
    try {
        const { default: WebSocket } = await import('ws');
        globalThis.WebSocket = WebSocket;
    } catch (e) {}
}

// ==============================================================================
// LINKUP PLUG-AND-PLAY BATCH CONTENT INDEXER & SIMILARITY LINKER
// - Batch-safe: safe to run after inserting 1 row or 5,000 rows
// - Skips unchanged items using SHA-256 content_hash (zero wasted API calls)
// - Ingredient-agnostic: add new study formats by pushing 1 adapter below
// ==============================================================================

const SUPABASE_URL = process.env.SUPABASE_URL;
const SUPABASE_SERVICE_ROLE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;
const EMBEDDING_MODEL = (process.env.EMBEDDING_MODEL || 'gemini-embedding-001').trim();
const EMBEDDING_DIM = 768;
const EMBED_BATCH_SIZE = Math.max(1, parseInt(process.env.EMBED_BATCH_SIZE || '6', 10));
const EMBED_MAX_CHARS = Math.max(200, parseInt(process.env.EMBED_MAX_CHARS || '1800', 10));
const EMBED_DELAY_MS = Math.max(0, parseInt(process.env.EMBED_DELAY_MS || '1400', 10));
const TARGET_COURSE = normCourse(process.env.TARGET_COURSE || '');
const ONLY_ADAPTERS = new Set(
    String(process.env.ONLY_ADAPTERS || '')
        .split(',')
        .map(s => s.trim())
        .filter(Boolean)
);
const RELINK_ONLY = process.env.RELINK_ONLY === 'true';
const FORCE_REEMBED = process.env.FORCE_REEMBED === 'true';
const MAX_EMBED_ITEMS = Math.max(1, parseInt(process.env.MAX_EMBED_ITEMS || '2000', 10));
const TOP_K_LINKS = Math.max(4, Math.min(60, parseInt(process.env.TOP_K_LINKS || '24', 10)));

if (!SUPABASE_URL || !SUPABASE_SERVICE_ROLE_KEY) {
    console.error('❌ Missing SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY.');
    process.exit(1);
}

const supabase = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, {
    auth: { persistSession: false }
});

const sleep = (ms) => new Promise(resolve => setTimeout(resolve, ms));

function normCourse(code) {
    return String(code || '').trim().toUpperCase().replace(/\s+/g, '_');
}

function parseJsonSafe(raw) {
    if (!raw) return null;
    if (typeof raw === 'object') return raw;
    try { return JSON.parse(raw); } catch (e) { return null; }
}

function stripHtmlAndCues(text) {
    return String(text || '')
        .replace(/\[\[(?:cue|call):[^\]]*\]\]/gi, ' ')
        .replace(/<style\b[\s\S]*?<\/style>/gi, ' ')
        .replace(/<script\b[\s\S]*?<\/script>/gi, ' ')
        .replace(/<[^>]+>/g, ' ')
        .replace(/&nbsp;/gi, ' ')
        .replace(/&amp;/gi, '&')
        .replace(/\s+/g, ' ')
        .trim();
}
function svgToDataUri(rawSvg) {
    if (!rawSvg || typeof rawSvg !== 'string') return null;
    const trimmed = rawSvg.trim();
    if (!/^<svg\b/i.test(trimmed) || !/<\/svg>\s*$/i.test(trimmed)) return null;
    return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(trimmed)}`;
}

function normKeywords(arr, maxLen = 25) {
    const out = [];
    const seen = new Set();
    for (const raw of (Array.isArray(arr) ? arr : [])) {
        const clean = String(raw || '').trim().toLowerCase().replace(/\s+/g, ' ');
        if (clean.length < 2 || seen.has(clean)) continue;
        seen.add(clean);
        out.push(clean);
        if (out.length >= maxLen) break;
    }
    return out;
}

function normPages(arr) {
    const set = new Set();
    for (const raw of (Array.isArray(arr) ? arr : [])) {
        const n = parseInt(raw, 10);
        if (!isNaN(n) && n > 0) set.add(n);
    }
    return Array.from(set).sort((a, b) => a - b);
}
function expandPageRanges(rawInput) {
    const set = new Set();
    const addRange = (a, b) => {
        const start = Math.max(1, Math.min(a, b));
        const end = Math.max(a, b);
        if (end - start > 120) { set.add(start); set.add(end); return; }
        for (let p = start; p <= end; p++) set.add(p);
    };
    const handleOne = (val) => {
        if (typeof val === 'number' && !isNaN(val) && val > 0) {
            set.add(Math.round(val));
        } else if (typeof val === 'string') {
            for (const part of val.split(/[,;]+/)) {
                const rm = part.trim().match(/^(\d+)\s*[-–—]\s*(\d+)$/);
                if (rm) addRange(parseInt(rm[1], 10), parseInt(rm[2], 10));
                else {
                    const n = parseInt(part.trim(), 10);
                    if (!isNaN(n) && n > 0) set.add(n);
                }
            }
        }
    };
    if (Array.isArray(rawInput)) {
        if (rawInput.length === 2 && rawInput.every(x => typeof x === 'number' && x > 0) && rawInput[1] >= rawInput[0] && (rawInput[1] - rawInput[0]) <= 80) {
            addRange(Math.round(rawInput[0]), Math.round(rawInput[1]));
        } else {
            rawInput.forEach(handleOne);
        }
    } else if (rawInput !== null && rawInput !== undefined) {
        handleOne(rawInput);
    }
    return Array.from(set).sort((a, b) => a - b);
}

const CHAPTER_WORD_MAP = {
    one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10,
    eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17, eighteen: 18, nineteen: 19, twenty: 20,
    i: 1, ii: 2, iii: 3, iv: 4, v: 5, vi: 6, vii: 7, viii: 8, ix: 9, x: 10,
    xi: 11, xii: 12, xiii: 13, xiv: 14, xv: 15, xvi: 16, xvii: 17, xviii: 18, xix: 19, xx: 20
};

function extractChapterNum(str) {
    const s = String(str || '').trim();
    const numMatch = s.match(/(?:chapter|unit|ch|part|module)\s*[-:.#]?\s*0*(\d+)\b/i)
        || s.match(/^(\d+)\s*[-:.]\s+/);
    if (numMatch) {
        const n = parseInt(numMatch[1], 10);
        return n >= 1 && n <= 25 ? n : null;
    }

    const wordMatch = s.match(/(?:chapter|unit|ch|part|module)\s*[-:.#]?\s*(twenty|nineteen|eighteen|seventeen|sixteen|fifteen|fourteen|thirteen|twelve|eleven|ten|nine|eight|seven|six|five|four|three|two|one|xix|xviii|xvii|xvi|xv|xiv|xiii|xii|xi|viii|vii|vi|iv|ix|iii|ii|xx|x|v|i)\b/i);
    if (wordMatch) {
        return CHAPTER_WORD_MAP[wordMatch[1].toLowerCase()] || null;
    }
    return null;
}

function extractSectionTag(str) {
    const m = String(str || '').trim().match(/^(\d+(?:\.\d+)*)/);
    return m ? m[1] : '';
}

function hashItem(item, embedText) {
    return crypto
        .createHash('sha256')
        .update(JSON.stringify({
            m: EMBEDDING_MODEL,
            t: item.item_type,
            c: item.course_code,
            ch: item.chapter_num,
            tag: item.section_tag,
            title: item.title,
            sum: String(item.summary || '').trim(),
            kw: item.keywords,
            e: embedText.slice(0, EMBED_MAX_CHARS)
        }))
        .digest('hex')
        .slice(0, 24);
}

function l2Normalize(vec) {
    let sumSq = 0;
    for (let i = 0; i < vec.length; i++) sumSq += vec[i] * vec[i];
    const norm = Math.sqrt(sumSq);
    if (!norm || !isFinite(norm)) return vec;
    return vec.map(v => Number((v / norm).toFixed(6)));
}

async function fetchAllRows(buildQuery, pageSize = 1000) {
    const rows = [];
    let from = 0;
    let curSize = Math.max(1, pageSize);
    let transientRetries = 0;
    while (true) {
        const { data, error } = await buildQuery().range(from, from + curSize - 1);
        if (error) {
            const msg = String(error.message || '');
            const isTimeout = /timeout|57014/i.test(msg);
            if (isTimeout && curSize > 1) {
                const nextSize = Math.max(1, Math.floor(curSize / 2));
                console.warn(`   ⏳ fetchAllRows timed out at pageSize=${curSize} (offset=${from}); retrying with pageSize=${nextSize}...`);
                curSize = nextSize;
                await sleep(500);
                continue;
            }
            if (transientRetries < 3) {
                transientRetries++;
                console.warn(`   ⚠️ fetchAllRows retry ${transientRetries}/3 (offset=${from}): ${msg}`);
                await sleep(1000 * transientRetries);
                continue;
            }
            throw error;
        }
        transientRetries = 0;
        if (!Array.isArray(data) || data.length === 0) break;
        rows.push(...data);
        if (data.length < curSize) break;
        from += data.length;
    }
    return rows;
}

async function getLeasedGeminiKey() {
    const { data, error } = await supabase.rpc('lease_gemini_api_key');
    if (error || !data || data.length === 0) {
        throw new Error(`No Gemini API keys available: ${error?.message || 'empty pool'}`);
    }
    return data[0];
}

async function cooldownKey(keyId, seconds = 300) {
    try {
        await supabase.rpc('cooldown_gemini_api_key', { p_id: keyId, p_seconds: seconds });
    } catch (e) {}
}

async function deactivateKey(keyId, reason = '') {
    try {
        const { error } = await supabase
            .from('api_keys')
            .update({ is_active: false, cooldown_until: null })
            .eq('id', keyId);
        if (error) {
            console.warn(`⚠️ Failed to deactivate key #${keyId}: ${error.message}`);
        } else {
            console.warn(`🚫 Deactivated API key #${keyId} (${reason})`);
        }
    } catch (e) {
        console.warn(`⚠️ Error deactivating key #${keyId}: ${e.message}`);
    }
}

function classifyGeminiError(status, errBody) {
    const compact = String(errBody || '').replace(/\s+/g, ' ').trim();
    const isBannedOrInvalid = status === 401
        || status === 403
        || /PERMISSION_DENIED|ACCESS_DENIED|API_KEY_INVALID|CONSUMER_SUSPENDED|ACCOUNT_DELETED/i.test(compact);
    const isHardZero = status === 429 && (
        /"quota_limit_value"\s*:\s*"0"/i.test(compact)
        || /"limit"\s*:\s*0\b/i.test(compact)
        || /limit\s*[:=]\s*0\b/i.test(compact)
        || /limit_value\s*[:=]\s*0\b/i.test(compact)
    );
    const isDaily = status === 429 && !isHardZero && /PerDay/i.test(compact);
    const delayMatch = compact.match(/"retryDelay"\s*:\s*"(\d+(?:\.\d+)?)s"/i)
        || compact.match(/retry in\s+(\d+(?:\.\d+)?)s/i);
    const parsedDelay = delayMatch ? Math.ceil(parseFloat(delayMatch[1])) : 45;
    const cooldownSec = isDaily ? 1800 : Math.min(90, Math.max(20, parsedDelay));
    return { compact, isBannedOrInvalid, isHardZero, isDaily, cooldownSec };
}

async function callEmbedRequest(apiKey, texts) {
    const cleanTexts = texts.map(text => (text || 'study concept').slice(0, EMBED_MAX_CHARS));
    if (cleanTexts.length === 1) {
        const url = `https://generativelanguage.googleapis.com/v1beta/models/${EMBEDDING_MODEL}:embedContent?key=${apiKey}`;
        const res = await fetch(url, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                model: `models/${EMBEDDING_MODEL}`,
                taskType: 'SEMANTIC_SIMILARITY',
                outputDimensionality: EMBEDDING_DIM,
                content: { parts: [{ text: cleanTexts[0] }] }
            })
        });
        if (!res.ok) return { ok: false, status: res.status, errBody: await res.text() };
        const json = await res.json();
        return { ok: true, vectors: [l2Normalize(json.embedding?.values || [])] };
    }

    const url = `https://generativelanguage.googleapis.com/v1beta/models/${EMBEDDING_MODEL}:batchEmbedContents?key=${apiKey}`;
    const res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
            requests: cleanTexts.map(t => ({
                model: `models/${EMBEDDING_MODEL}`,
                taskType: 'SEMANTIC_SIMILARITY',
                outputDimensionality: EMBEDDING_DIM,
                content: { parts: [{ text: t }] }
            }))
        })
    });
    if (!res.ok) return { ok: false, status: res.status, errBody: await res.text() };
    const json = await res.json();
    const embs = Array.isArray(json.embeddings) ? json.embeddings : [];
    if (embs.length !== cleanTexts.length) {
        throw new Error(`Expected ${cleanTexts.length} embeddings, got ${embs.length}.`);
    }
    return { ok: true, vectors: embs.map(e => l2Normalize(e.values || [])) };
}

async function embedBatchWithPool(texts, maxKeyRotations = 12) {
    let lastErr = null;
    for (let attempt = 1; attempt <= maxKeyRotations; attempt++) {
        const keyObj = await getLeasedGeminiKey();
        try {
            const out = await callEmbedRequest(keyObj.api_key, texts);
            if (!out.ok) {
                const { compact, isBannedOrInvalid, isHardZero, isDaily, cooldownSec } = classifyGeminiError(out.status, out.errBody);
                lastErr = new Error(`[Key #${keyObj.id} | size=${texts.length}] HTTP ${out.status}: ${compact.slice(0, 900)}`);

                if (isBannedOrInvalid) {
                    await deactivateKey(keyObj.id, `HTTP ${out.status} banned/denied`);
                    console.warn(`⚠️ Embed attempt ${attempt}/${maxKeyRotations} skipped banned/denied key: ${lastErr.message}`);
                    await sleep(400);
                    continue;
                }

                if (isHardZero) {
                    await deactivateKey(keyObj.id, 'quota_limit=0');
                    console.warn(`⚠️ Embed attempt ${attempt}/${maxKeyRotations} skipped zero-quota key: ${lastErr.message}`);
                    await sleep(400);
                    continue;
                }

                if (out.status === 429) {
                    await cooldownKey(keyObj.id, cooldownSec);
                }
                console.warn(`⚠️ Embed attempt ${attempt}/${maxKeyRotations} failed (${isDaily ? 'DAILY' : 'RATE'} cd=${cooldownSec}s): ${lastErr.message}`);

                // Auto-split only on real temporary per-minute 429 bursts
                if (out.status === 429 && !isDaily && texts.length > 1) {
                    const mid = Math.ceil(texts.length / 2);
                    console.log(`   ✂️ Auto-splitting batch ${texts.length} -> [${mid}, ${texts.length - mid}] to stay under per-minute token cap...`);
                    await sleep(1000);
                    const left = await embedBatchWithPool(texts.slice(0, mid), maxKeyRotations);
                    await sleep(900);
                    const right = await embedBatchWithPool(texts.slice(mid), maxKeyRotations);
                    return [...left, ...right];
                }

                await sleep(out.status === 503 ? 3500 : 1200);
                continue;
            }
            return out.vectors;
        } catch (err) {
            lastErr = err;
            if (attempt < maxKeyRotations) await sleep(1500);
        }
    }
    throw lastErr || new Error('Embedding batch failed across all rotated keys.');
}

// ==============================================================================
// PLUG-AND-PLAY SOURCE ADAPTERS
// Adding a brand-new ingredient later = add 1 adapter object to this array!
// ==============================================================================
const SOURCE_ADAPTERS = [
    // 1. Visual Micro Episodes
    {
        name: 'micro_lessons',
        sourceTable: 'micro_lessons',
        itemType: 'micro_episode',
        async load() {
            const rows = await fetchAllRows(() => {
                let q = supabase
                    .from('micro_lessons')
                    .select('id, course_code, chapter_number, script_number, chapter_title, section_id, section_ids, section_title, book_pages, keywords, metadata, duration_seconds, bounds_manifest, asset_summary, script_raw, status')
                    .eq('status', 'ready')
                    .order('id', { ascending: true });
                return q;
            }, 100);
            return rows
                .filter(r => !TARGET_COURSE || normCourse(r.course_code) === TARGET_COURSE)
                .map(r => {
                    const bm = parseJsonSafe(r.bounds_manifest);
                    const metaObj = parseJsonSafe(r.metadata) || {};
                    const sumObj = parseJsonSafe(r.asset_summary) || {};
                    const imgs = Array.isArray(bm?.images) ? bm.images : [];
                    const thumb = imgs.find(im => im?.image_url)?.image_url || null;
                    const cleanScript = stripHtmlAndCues(r.script_raw);
                    const cc = normCourse(r.course_code);
                    const chNum = Number(r.chapter_number) || extractChapterNum(r.chapter_title);

                    const secIds = Array.isArray(r.section_ids) && r.section_ids.length > 0
                        ? r.section_ids
                        : (Array.isArray(metaObj.section_ids) && metaObj.section_ids.length > 0
                            ? metaObj.section_ids
                            : (Array.isArray(sumObj.section_ids) ? sumObj.section_ids : []));
                    const sectionTag = String(r.section_id || metaObj.section_id || secIds[0] || extractSectionTag(r.section_title) || '').trim().replace(/[.:\s]+$/, '').trim();

                    const pagesRaw = (Array.isArray(r.book_pages) && r.book_pages.length > 0)
                        ? r.book_pages
                        : (metaObj.book_pages || sumObj.book_pages || []);
                    const bookPages = expandPageRanges(pagesRaw);

                    const kwRaw = (Array.isArray(r.keywords) && r.keywords.length > 0)
                        ? r.keywords
                        : (Array.isArray(metaObj.keywords) && metaObj.keywords.length > 0
                            ? metaObj.keywords
                            : (Array.isArray(sumObj.keywords) ? sumObj.keywords : []));
                    const kw = normKeywords([...kwRaw, r.section_title, r.chapter_title]);
                    const epSummary = String(metaObj.summary || sumObj.summary || '').replace(/\s+/g, ' ').trim() || null;

                    // Mine crisp English diagram node labels & summaries so even older Amharic episodes match English sheets accurately!
                    const visualEnglish = imgs
                        .flatMap(im => (Array.isArray(im?.nodes) ? im.nodes : []))
                        .map(n => `${n?.label || ''}: ${n?.summary || ''}`.trim())
                        .filter(Boolean)
                        .join(' | ')
                        .slice(0, 700);

                    const embedText = [
                        `${cc.replace(/_/g, ' ')} Chapter ${chNum || ''} ${r.chapter_title || ''}`,
                        `${sectionTag ? sectionTag + ' ' : ''}${r.section_title || ''}`,
                        epSummary ? `Summary: ${epSummary}` : '',
                        kwRaw.join(', '),
                        visualEnglish,
                        cleanScript.slice(0, 900)
                    ].filter(Boolean).join('\n');

                    return {
                        item: {
                            item_type: 'micro_episode',
                            source_table: 'micro_lessons',
                            source_id: String(r.id),
                            sub_key: '',
                            course_code: cc,
                            chapter_num: chNum || null,
                            chapter_title: r.chapter_title || (chNum ? `Chapter ${chNum}` : null),
                            section_tag: sectionTag,
                            section_order: Number(r.script_number) || 0,
                            title: r.section_title || `Episode ${r.script_number || 1}`,
                            subtitle: `${chNum ? `Ch ${chNum}` : cc.replace(/_/g, ' ')}${sectionTag ? ` • ${sectionTag}` : ''}`,
                            thumbnail_url: thumb,
                            duration_seconds: Math.round(Number(r.duration_seconds) || 0) || null,
                            summary: epSummary,
                            book_pages: bookPages,
                            keywords: kw,
                            search_text: `${cc} ${r.chapter_title || ''} ${sectionTag} ${r.section_title || ''} ${kw.join(' ')} ${epSummary || ''}`.toLowerCase(),
                            deep_link: {
                                action: 'play_micro',
                                lesson_id: r.id,
                                course_code: cc,
                                chapter_num: chNum || null,
                                chapter_title: r.chapter_title || null,
                                start_time: 0
                            },
                            meta: {
                                script_number: r.script_number || null,
                                section_ids: secIds
                            }
                        },
                        embedText
                    };
                });
        }
    },

    // 2. Deep-Dive Textbook Audio Lectures (split into section_manifest timestamps!)
    {
        name: 'book_audio_lessons',
        sourceTable: 'book_audio_lessons',
        itemType: 'book_audio_section',
        async load() {
            const rows = await fetchAllRows(() =>
                supabase
                    .from('book_audio_lessons')
                    .select('id, book_id, course_code, chapter_title, section_title, page_number, duration_seconds, sections_manifest, script_raw, status')
                    .eq('status', 'ready')
                    .order('id', { ascending: true }),
                50
            );
            const out = [];
            for (const r of rows) {
                const cc = normCourse(r.course_code);
                if (TARGET_COURSE && cc !== TARGET_COURSE) continue;

                const chNum = extractChapterNum(r.chapter_title);
                const totalDur = Math.max(1, Number(r.duration_seconds) || 1);
                const cleanFullScript = stripHtmlAndCues(r.script_raw);
                const rawManifest = parseJsonSafe(r.sections_manifest);
                const manifest = Array.isArray(rawManifest) && rawManifest.length > 0
                    ? rawManifest
                    : [{
                        section_tag: extractSectionTag(r.section_title) || '',
                        title: r.section_title || 'Lecture',
                        start_time: 0,
                        end_time: totalDur,
                        duration: totalDur
                    }];

                manifest.forEach((sec, idx) => {
                    const startTime = Math.max(0, Number(sec.start_time) || 0);
                    const endTime = Math.min(totalDur, Number(sec.end_time) || totalDur);
                    const dur = Math.max(1, Math.round(Number(sec.duration) || (endTime - startTime) || totalDur));
                    const startRatio = Math.max(0, Math.min(1, startTime / totalDur));
                    const endRatio = Math.max(startRatio + 0.08, Math.min(1, endTime / totalDur));
                    const sFrom = Math.floor(cleanFullScript.length * startRatio);
                    const sTo = Math.min(cleanFullScript.length, Math.ceil(cleanFullScript.length * endRatio));
                    const scriptSlice = cleanFullScript.slice(sFrom, Math.min(sFrom + 1800, sTo));

                    const secTag = String(sec.section_tag || extractSectionTag(sec.title || r.section_title) || '').trim();
                    const secTitle = String(sec.title || r.section_title || 'Lecture').trim();
                    const secSummary = String(sec.summary || '').replace(/\s+/g, ' ').trim() || null;
                    const pages = normPages([r.page_number]);
                    const embedText = [
                        `${cc.replace(/_/g, ' ')} ${r.chapter_title || ''}`,
                        `${secTag ? secTag + ' ' : ''}${secTitle}`,
                        secSummary ? `Summary: ${secSummary}` : '',
                        scriptSlice || cleanFullScript.slice(0, 1200)
                    ].filter(Boolean).join('\n');

                    out.push({
                        item: {
                            item_type: 'book_audio_section',
                            source_table: 'book_audio_lessons',
                            source_id: String(r.id),
                            sub_key: manifest.length > 1 ? String(idx) : '',
                            course_code: cc,
                            chapter_num: chNum || null,
                            chapter_title: r.chapter_title || null,
                            section_tag: secTag,
                            section_order: idx + (Number(r.page_number) || 0) * 100,
                            title: secTitle,
                            subtitle: `${secTag ? `${secTag} • ` : ''}${r.chapter_title || cc.replace(/_/g, ' ')}`,
                            thumbnail_url: svgToDataUri(sec.thumbnail_svg),
                            duration_seconds: dur,
                            summary: secSummary,
                            book_pages: pages,
                            keywords: normKeywords([r.chapter_title, secTitle, secTag]),
                            search_text: `${cc} ${r.chapter_title || ''} ${secTag} ${secTitle} ${secSummary || ''}`.toLowerCase(),
                            deep_link: {
                                action: 'play_book_audio',
                                lesson_id: r.id,
                                book_id: r.book_id,
                                course_code: cc,
                                chapter_title: r.chapter_title || null,
                                start_time: Number(startTime.toFixed(2))
                            },
                            meta: {
                                book_id: r.book_id,
                                page_number: r.page_number || null,
                                section_index: idx
                            }
                        },
                        embedText
                    });
                });
            }
            return out;
        }
    },

    // 3. Amharic Notes (grouped per chapter + section so Related Feed matches Flashcards & Deep Dives!)
    {
        name: 'amharic_note_pages',
        sourceTable: 'amharic_note_pages',
        itemType: 'amharic_note',
        async load() {
            const parents = await fetchAllRows(() =>
                supabase
                    .from('amharic_notes')
                    .select('id, course_code, chapter_num, chapter_title, is_published, is_free_override, thumbnail_svg, metadata')
                    .eq('is_published', true)
            );
            const parentMap = new Map(parents.map(p => [p.id, p]));
            const rows = await fetchAllRows(() =>
                supabase
                    .from('amharic_note_pages')
                    .select('id, note_id, course_code, chapter_num, page_number, page_type, section_id, section_title, short_title, html_content, keywords, book_pages, is_published, is_free_override, thumbnail_svg')
                    .eq('is_published', true)
                    .order('id', { ascending: true }),
                150
            );
            const groups = new Map();
            for (const r of rows) {
                const parent = parentMap.get(r.note_id);
                if (!parent) continue;
                const cc = normCourse(r.course_code);
                if (TARGET_COURSE && cc !== TARGET_COURSE) continue;
                const chNum = Number(r.chapter_num) || Number(parent.chapter_num) || 1;
                const secTag = String(r.section_id || extractSectionTag(r.section_title) || '').trim();
                const secKey = secTag || String(r.section_title || `p${r.page_number}`).trim();
                const gKey = `${cc}::ch${chNum}::${secKey}`;
                if (!groups.has(gKey)) {
                    groups.set(gKey, {
                        gKey,
                        rawCourseCode: r.course_code,
                        cc,
                        chNum,
                        chapterTitle: parent.chapter_title || `Chapter ${chNum}`,
                        sectionTag: secTag,
                        sectionTitle: r.section_title || r.short_title || `Section ${secKey}`,
                        sectionSummary: (parent.metadata?.section_summaries?.[secTag]) || (parent.metadata?.section_summaries?.[r.section_title]) || null,
                        chapterThumb: parent.thumbnail_svg || null,
                        sectionThumb: null,
                        chapterFreeOverride: parent.is_free_override,
                        firstPageFreeOverride: r.is_free_override,
                        firstPageNum: Number(r.page_number) || 1,
                        pages: [],
                        keywords: [],
                        shortTitles: [],
                        bodySnippets: [],
                        count: 0,
                        hasGlossary: false,
                        allGlossary: true
                    });
                }
                const g = groups.get(gKey);
                const pn = Number(r.page_number) || 1;
                if (pn < g.firstPageNum) {
                    g.firstPageNum = pn;
                    g.firstPageFreeOverride = r.is_free_override;
                }
                g.count += 1;
                if (r.page_type === 'glossary') g.hasGlossary = true;
                else g.allGlossary = false;
                if (!g.sectionThumb && r.thumbnail_svg) {
                    // Prefer teaching page cover over glossary cover when both exist
                    if (r.page_type !== 'glossary' || !g.sectionThumb) g.sectionThumb = r.thumbnail_svg;
                } else if (r.page_type !== 'glossary' && r.thumbnail_svg && g.sectionThumb !== r.thumbnail_svg) {
                    g.sectionThumb = r.thumbnail_svg;
                }
                if (Array.isArray(r.book_pages)) g.pages.push(...r.book_pages);
                if (Array.isArray(r.keywords)) g.keywords.push(...r.keywords);
                if (r.short_title) g.shortTitles.push(r.short_title);
                if (g.bodySnippets.length < 3 && r.html_content) {
                    g.bodySnippets.push(stripHtmlAndCues(r.html_content).slice(0, 620));
                }
            }

            return Array.from(groups.values()).map(g => {
                const kw = normKeywords([...g.keywords, g.sectionTitle, ...g.shortTitles]);
                const pages = normPages(g.pages);
                const unitLabel = g.allGlossary ? 'Dictionary' : `${g.count} ${g.count === 1 ? 'Page' : 'Pages'}`;
                const embedText = [
                    `${g.cc.replace(/_/g, ' ')} Chapter ${g.chNum} ${g.chapterTitle}`,
                    `${g.sectionTag ? g.sectionTag + ' ' : ''}${g.sectionTitle}`,
                    g.shortTitles.join(' • '),
                    g.sectionSummary ? `Summary: ${g.sectionSummary}` : '',
                    kw.join(', '),
                    g.bodySnippets.join('\n')
                ].filter(Boolean).join('\n');

                return {
                    item: {
                        item_type: 'amharic_note',
                        source_table: 'amharic_note_pages',
                        source_id: g.gKey,
                        sub_key: '',
                        course_code: g.cc,
                        chapter_num: g.chNum,
                        chapter_title: g.chapterTitle,
                        section_tag: g.sectionTag,
                        section_order: g.chNum * 100 + g.firstPageNum,
                        title: g.sectionTitle,
                        subtitle: `Ch ${g.chNum}${g.sectionTag ? ` • ${g.sectionTag}` : ''} • ${unitLabel}`,
                        thumbnail_url: svgToDataUri(g.sectionThumb || g.chapterThumb),
                        duration_seconds: null,
                        summary: g.sectionSummary || null,
                        book_pages: pages,
                        keywords: kw,
                        search_text: `${g.cc} ${g.chapterTitle} ${g.sectionTag} ${g.sectionTitle} ${g.shortTitles.join(' ')} ${kw.join(' ')} ${g.sectionSummary || ''}`.toLowerCase(),
                        deep_link: {
                            action: 'open_amharic_note',
                            course_code: g.rawCourseCode,
                            chapter_num: g.chNum,
                            chapter_title: g.chapterTitle,
                            page_number: g.firstPageNum,
                            section_id: g.sectionTag || null
                        },
                        meta: {
                            page_number: g.firstPageNum,
                            page_count: g.count,
                            section_id: g.sectionTag || null,
                            has_glossary: g.hasGlossary,
                            chapter_free_override: g.chapterFreeOverride,
                            page_free_override: g.firstPageFreeOverride
                        }
                    },
                    embedText
                };
            });
        }
    },

    // 4. Cheat Sheets (grouped per chapter + section so Related Feed matches Flashcards & Deep Dives!)
    {
        name: 'cheat_sheet_pages',
        sourceTable: 'cheat_sheet_pages',
        itemType: 'cheat_sheet',
        async load() {
            const parents = await fetchAllRows(() =>
                supabase
                    .from('cheat_sheets')
                    .select('id, course_code, chapter_num, chapter_title, is_published, is_free_override, thumbnail_svg, metadata')
                    .eq('is_published', true)
            );
            const parentMap = new Map(parents.map(p => [p.id, p]));
            const rows = await fetchAllRows(() =>
                supabase
                    .from('cheat_sheet_pages')
                    .select('id, sheet_id, course_code, chapter_num, page_number, page_type, section_id, section_title, short_title, html_content, keywords, book_pages, is_published, is_free_override, thumbnail_svg')
                    .eq('is_published', true)
                    .order('id', { ascending: true }),
                150
            );
            const groups = new Map();
            for (const r of rows) {
                const parent = parentMap.get(r.sheet_id);
                if (!parent) continue;
                const cc = normCourse(r.course_code);
                if (TARGET_COURSE && cc !== TARGET_COURSE) continue;
                const chNum = Number(r.chapter_num) || Number(parent.chapter_num) || 1;
                const secTag = String(r.section_id || extractSectionTag(r.section_title) || '').trim();
                const secKey = secTag || String(r.section_title || `p${r.page_number}`).trim();
                const gKey = `${cc}::ch${chNum}::${secKey}`;
                if (!groups.has(gKey)) {
                    groups.set(gKey, {
                        gKey,
                        rawCourseCode: r.course_code,
                        cc,
                        chNum,
                        chapterTitle: parent.chapter_title || `Chapter ${chNum}`,
                        sectionTag: secTag,
                        sectionTitle: r.section_title || r.short_title || `Section ${secKey}`,
                        sectionSummary: (parent.metadata?.section_summaries?.[secTag]) || (parent.metadata?.section_summaries?.[r.section_title]) || null,
                        chapterThumb: parent.thumbnail_svg || null,
                        sectionThumb: null,
                        chapterFreeOverride: parent.is_free_override,
                        firstPageFreeOverride: r.is_free_override,
                        firstPageNum: Number(r.page_number) || 1,
                        pages: [],
                        keywords: [],
                        shortTitles: [],
                        bodySnippets: [],
                        count: 0,
                        hasGlossary: false,
                        allGlossary: true
                    });
                }
                const g = groups.get(gKey);
                const pn = Number(r.page_number) || 1;
                if (pn < g.firstPageNum) {
                    g.firstPageNum = pn;
                    g.firstPageFreeOverride = r.is_free_override;
                }
                g.count += 1;
                if (r.page_type === 'glossary') g.hasGlossary = true;
                else g.allGlossary = false;
                if (!g.sectionThumb && r.thumbnail_svg) {
                    if (r.page_type !== 'glossary' || !g.sectionThumb) g.sectionThumb = r.thumbnail_svg;
                } else if (r.page_type !== 'glossary' && r.thumbnail_svg && g.sectionThumb !== r.thumbnail_svg) {
                    g.sectionThumb = r.thumbnail_svg;
                }
                if (Array.isArray(r.book_pages)) g.pages.push(...r.book_pages);
                if (Array.isArray(r.keywords)) g.keywords.push(...r.keywords);
                if (r.short_title) g.shortTitles.push(r.short_title);
                if (g.bodySnippets.length < 3 && r.html_content) {
                    g.bodySnippets.push(stripHtmlAndCues(r.html_content).slice(0, 620));
                }
            }

            return Array.from(groups.values()).map(g => {
                const kw = normKeywords([...g.keywords, g.sectionTitle, ...g.shortTitles]);
                const pages = normPages(g.pages);
                const unitLabel = g.allGlossary ? 'Dictionary' : `${g.count} ${g.count === 1 ? 'Sheet' : 'Sheets'}`;
                const embedText = [
                    `${g.cc.replace(/_/g, ' ')} Chapter ${g.chNum} ${g.chapterTitle}`,
                    `${g.sectionTag ? g.sectionTag + ' ' : ''}${g.sectionTitle}`,
                    g.shortTitles.join(' • '),
                    g.sectionSummary ? `Summary: ${g.sectionSummary}` : '',
                    kw.join(', '),
                    g.bodySnippets.join('\n')
                ].filter(Boolean).join('\n');

                return {
                    item: {
                        item_type: 'cheat_sheet',
                        source_table: 'cheat_sheet_pages',
                        source_id: g.gKey,
                        sub_key: '',
                        course_code: g.cc,
                        chapter_num: g.chNum,
                        chapter_title: g.chapterTitle,
                        section_tag: g.sectionTag,
                        section_order: g.chNum * 100 + g.firstPageNum,
                        title: g.sectionTitle,
                        subtitle: `Ch ${g.chNum}${g.sectionTag ? ` • ${g.sectionTag}` : ''} • ${unitLabel}`,
                        thumbnail_url: svgToDataUri(g.sectionThumb || g.chapterThumb),
                        duration_seconds: null,
                        summary: g.sectionSummary || null,
                        book_pages: pages,
                        keywords: kw,
                        search_text: `${g.cc} ${g.chapterTitle} ${g.sectionTag} ${g.sectionTitle} ${g.shortTitles.join(' ')} ${kw.join(' ')} ${g.sectionSummary || ''}`.toLowerCase(),
                        deep_link: {
                            action: 'open_cheat_sheet',
                            course_code: g.rawCourseCode,
                            chapter_num: g.chNum,
                            chapter_title: g.chapterTitle,
                            page_number: g.firstPageNum,
                            section_id: g.sectionTag || null
                        },
                        meta: {
                            page_number: g.firstPageNum,
                            page_count: g.count,
                            section_id: g.sectionTag || null,
                            has_glossary: g.hasGlossary,
                            chapter_free_override: g.chapterFreeOverride,
                            page_free_override: g.firstPageFreeOverride
                        }
                    },
                    embedText
                };
            });
        }
    },

    // 5. Course Flashcard Groups (grouped per chapter+section so feed stays clean!)
    {
        name: 'course_flashcards',
        sourceTable: 'course_flashcards',
        itemType: 'flashcard_group',
        async load() {
            const [rows, progRows] = await Promise.all([
                fetchAllRows(() =>
                    supabase
                        .from('course_flashcards')
                        .select('id, course_code, chapter_num, chapter_title, section_id, section_title, difficulty, ref_page, book_pages, keywords, front, back, is_published')
                        .eq('is_published', true)
                        .order('id', { ascending: true })
                ),
                fetchAllRows(() =>
                    supabase
                        .from('book_flashcard_progress')
                        .select('course_code, chapter_title, metadata')
                )
            ]);
            const progMetaMap = new Map();
            for (const pr of progRows) {
                if (pr && pr.metadata) {
                    const k = `${normCourse(pr.course_code)}::${String(pr.chapter_title || '').trim().toLowerCase()}`;
                    progMetaMap.set(k, pr.metadata);
                }
            }

            const groups = new Map();
            for (const r of rows) {
                const cc = normCourse(r.course_code);
                if (TARGET_COURSE && cc !== TARGET_COURSE) continue;
                const chNum = Number(r.chapter_num) || extractChapterNum(r.chapter_title) || 0;
                const secKey = String(r.section_id || r.section_title || r.chapter_title || 'core').trim();
                const gKey = `${cc}::${chNum}::${secKey}`;
                if (!groups.has(gKey)) {
                    groups.set(gKey, {
                        gKey,
                        rawCourseCode: r.course_code,
                        cc,
                        chNum: chNum || null,
                        chapterTitle: r.chapter_title || (chNum ? `Chapter ${chNum}` : cc.replace(/_/g, ' ')),
                        sectionId: String(r.section_id || extractSectionTag(r.section_title) || '').trim().replace(/[.:\s]+$/, ''),
                        sectionTitle: r.section_title || r.chapter_title || 'Key Concepts',
                        pages: [],
                        keywords: [],
                        samples: [],
                        difficultyCounts: { core: 0, tricky: 0, exam_boss: 0 },
                        count: 0
                    });
                }
                const g = groups.get(gKey);
                g.count += 1;
                const diff = String(r.difficulty || 'core').toLowerCase();
                if (g.difficultyCounts[diff] !== undefined) g.difficultyCounts[diff] += 1;
                if (r.ref_page) g.pages.push(r.ref_page);
                if (Array.isArray(r.book_pages)) g.pages.push(...r.book_pages);
                if (Array.isArray(r.keywords)) g.keywords.push(...r.keywords);
                if (g.samples.length < 8 && r.front) {
                    g.samples.push(`${stripHtmlAndCues(r.front).slice(0, 120)} — ${stripHtmlAndCues(r.back).slice(0, 90)}`);
                }
            }

            return Array.from(groups.values()).map(g => {
                const kw = normKeywords(g.keywords);
                const pages = normPages(g.pages);
                const pMeta = progMetaMap.get(`${g.cc}::${g.chapterTitle.toLowerCase()}`) || null;
                const secSum = (pMeta?.section_summaries?.[g.sectionId]) || (pMeta?.section_summaries?.[g.sectionTitle]) || null;
                const embedText = [
                    `${g.cc.replace(/_/g, ' ')} Chapter ${g.chNum || ''} ${g.chapterTitle}`,
                    `Flashcards: ${g.sectionId ? g.sectionId + ' ' : ''}${g.sectionTitle}`,
                    secSum ? `Summary: ${secSum}` : '',
                    kw.join(', '),
                    g.samples.join('\n')
                ].filter(Boolean).join('\n');

                return {
                    item: {
                        item_type: 'flashcard_group',
                        source_table: 'course_flashcards',
                        source_id: g.gKey,
                        sub_key: '',
                        course_code: g.cc,
                        chapter_num: g.chNum,
                        chapter_title: g.chapterTitle,
                        section_tag: g.sectionId || '',
                        section_order: (g.chNum || 0) * 100 + (pages[0] || 0),
                        title: g.sectionTitle,
                        subtitle: `${g.count} Flashcards • ${g.chNum ? `Ch ${g.chNum}` : g.cc.replace(/_/g, ' ')}`,
                        thumbnail_url: null,
                        duration_seconds: null,
                        summary: secSum || null,
                        book_pages: pages,
                        keywords: normKeywords([...kw, g.chapterTitle, g.sectionTitle]),
                        search_text: `${g.cc} ${g.chapterTitle} ${g.sectionId || ''} ${g.sectionTitle} ${kw.join(' ')} ${secSum || ''}`.toLowerCase(),
                        deep_link: {
                            action: 'open_flashcards',
                            course_code: g.rawCourseCode,
                            chapter_title: g.chapterTitle,
                            chapter_num: g.chNum,
                            section_id: g.sectionId || null
                        },
                        meta: { card_count: g.count, difficulty_counts: g.difficultyCounts }
                    },
                    embedText
                };
            });
        }
    }

    // FUTURE INGREDIENT TEMPLATE:
    // Drop a new object here (e.g. math_audio_lessons, podcasts, exam_drills)
    // returning [{ item: { item_type, source_table, source_id, sub_key, course_code, ... }, embedText }]
    // and the entire graph, ranking, and feed automatically ingest it!
];

async function run() {
    console.log('🧠 Starting LinkUp Plug-and-Play Study Content Linker');
    console.log(`⚙️ Model: ${EMBEDDING_MODEL} (${EMBEDDING_DIM}d) | Course: ${TARGET_COURSE || 'ALL'} | Relink Only: ${RELINK_ONLY} | Force Re-Embed: ${FORCE_REEMBED}`);

    const changedIds = new Set();

    if (!RELINK_ONLY) {
        // Load existing catalog index in paginated batches so unchanged rows cost 0 API calls
        const existingRows = await fetchAllRows(() => {
            let q = supabase
                .from('study_content_items')
                .select('id, source_table, source_id, sub_key, course_code, content_hash, embedding_model, is_active, embedding, summary, summary_status, thumbnail_url')
                .order('id', { ascending: true });
            if (TARGET_COURSE) q = q.eq('course_code', TARGET_COURSE);
            return q;
        }, 500);

        const existingMap = new Map();
        for (const r of existingRows) {
            existingMap.set(`${r.source_table}::${r.source_id}::${r.sub_key || ''}`, {
                id: r.id,
                hash: r.content_hash,
                model: r.embedding_model,
                isActive: r.is_active,
                hasEmbedding: Boolean(r.embedding),
                summary: r.summary ? String(r.summary).trim() : null,
                summaryStatus: r.summary_status || 'pending',
                thumbnailUrl: r.thumbnail_url || null
            });
        }
        console.log(`📦 Existing catalog items loaded: ${existingMap.size}`);

        const adapters = ONLY_ADAPTERS.size > 0
            ? SOURCE_ADAPTERS.filter(a => ONLY_ADAPTERS.has(a.name) || ONLY_ADAPTERS.has(a.itemType))
            : SOURCE_ADAPTERS;

        if (adapters.length === 0) {
            console.warn('⚠️ No matching adapters found for ONLY_ADAPTERS filter.');
            return;
        }

        const toUpsert = [];
        for (const adapter of adapters) {
            console.log(`\n🔌 Scanning adapter: ${adapter.name} -> ${adapter.itemType}`);
            const entries = await adapter.load();
            const seenKeys = new Set();
            let skipped = 0;
            let queued = 0;

            for (const entry of entries) {
                const { item, embedText } = entry;
                const key = `${item.source_table}::${item.source_id}::${item.sub_key || ''}`;
                seenKeys.add(key);

                const prev = existingMap.get(key);
                const sourceSummary = (item.summary && String(item.summary).trim()) ? String(item.summary).trim() : null;
                const effectiveSummary = sourceSummary || prev?.summary || null;
                const lines = embedText.split('\n');
                const effectiveEmbedText = (!sourceSummary && effectiveSummary)
                    ? [lines[0], lines[1], `Summary: ${effectiveSummary}`, ...lines.slice(2)].filter(Boolean).join('\n')
                    : embedText;
                const effectiveSearchText = (!sourceSummary && effectiveSummary && !item.search_text.includes(effectiveSummary.toLowerCase()))
                    ? `${item.search_text} ${effectiveSummary.toLowerCase()}`
                    : item.search_text;

                const contentHash = hashItem({ ...item, summary: effectiveSummary }, effectiveEmbedText);
                const isUnchanged = prev
                    && prev.isActive
                    && prev.hash === contentHash
                    && prev.hasEmbedding
                    && prev.model === EMBEDDING_MODEL
                    && !FORCE_REEMBED;

                if (isUnchanged) {
                    if (item.thumbnail_url && item.thumbnail_url !== prev.thumbnailUrl) {
                        await supabase
                            .from('study_content_items')
                            .update({ thumbnail_url: item.thumbnail_url, updated_at: new Date().toISOString() })
                            .eq('id', prev.id);
                    }
                    skipped++;
                    continue;
                }

                toUpsert.push({
                    item: {
                        ...item,
                        search_text: effectiveSearchText,
                        summary: sourceSummary,
                        content_hash: contentHash,
                        embedding_model: EMBEDDING_MODEL,
                        is_active: true,
                        indexed_at: new Date().toISOString(),
                        updated_at: new Date().toISOString()
                    },
                    hasSourceSummary: Boolean(sourceSummary),
                    embedText: effectiveEmbedText,
                    existingId: prev?.id || null,
                    existingSummaryStatus: prev?.summaryStatus || 'pending',
                    existingThumbnailUrl: prev?.thumbnailUrl || null
                });
                queued++;
            }

            // Soft-deactivate rows removed/unpublished from this source table
            const staleIds = [];
            for (const row of existingRows) {
                if (row.source_table !== adapter.sourceTable || !row.is_active) continue;
                const key = `${row.source_table}::${row.source_id}::${row.sub_key || ''}`;
                if (!seenKeys.has(key)) staleIds.push(row.id);
            }
            if (staleIds.length > 0) {
                console.log(`🧹 Deactivating ${staleIds.length} removed/unpublished item(s) from ${adapter.sourceTable}`);
                for (let i = 0; i < staleIds.length; i += 200) {
                    await supabase
                        .from('study_content_items')
                        .update({ is_active: false, updated_at: new Date().toISOString() })
                        .in('id', staleIds.slice(i, i + 200));
                }
            }

            console.log(`   Scanned ${entries.length} | Unchanged (skipped): ${skipped} | Queued: ${queued}`);
        }

        const workQueue = toUpsert.slice(0, MAX_EMBED_ITEMS);
        if (toUpsert.length > MAX_EMBED_ITEMS) {
            console.log(`⏳ Capped this batch at ${MAX_EMBED_ITEMS}/${toUpsert.length} items. Re-run to finish remaining.`);
        }

        if (workQueue.length === 0) {
            console.log('\n✨ Everything is already indexed and up to date!');
        } else {
            console.log(`\n🧬 Embedding & upserting ${workQueue.length} item(s) in chunks of ${EMBED_BATCH_SIZE}...`);
            for (let i = 0; i < workQueue.length; i += EMBED_BATCH_SIZE) {
                const chunk = workQueue.slice(i, i + EMBED_BATCH_SIZE);
                const texts = chunk.map(w => w.embedText);
                const vectors = await embedBatchWithPool(texts);

                const withSummary = [];
                const withoutSummary = [];
                chunk.forEach((w, idx) => {
                    const row = {
                        ...w.item,
                        embedding: `[${vectors[idx].join(',')}]`
                    };
                    if (!row.thumbnail_url && w.existingThumbnailUrl) {
                        row.thumbnail_url = w.existingThumbnailUrl;
                    }
                    if (w.hasSourceSummary && w.item.summary) {
                        row.summary = String(w.item.summary).trim();
                        row.summary_status = 'done';
                        row.summary_model = 'playbook';
                        row.summary_error = null;
                        row.summary_updated_at = new Date().toISOString();
                        withSummary.push(row);
                    } else {
                        delete row.summary;
                        row.summary_status = w.existingSummaryStatus || 'pending';
                        withoutSummary.push(row);
                    }
                });

                for (const batchRows of [withSummary, withoutSummary]) {
                    if (batchRows.length === 0) continue;
                    const { data: savedRows, error: upErr } = await supabase
                        .from('study_content_items')
                        .upsert(batchRows, { onConflict: 'source_table,source_id,sub_key' })
                        .select('id');

                    if (upErr) throw new Error(`Upsert failed: ${upErr.message}`);
                    for (const sr of (savedRows || [])) changedIds.add(sr.id);
                }

                console.log(`   ✅ Saved ${Math.min(i + EMBED_BATCH_SIZE, workQueue.length)}/${workQueue.length}`);
                if (i + EMBED_BATCH_SIZE < workQueue.length) await sleep(EMBED_DELAY_MS);
            }
        }
    }

    // Rebuild similarity graph inside Postgres in fast, timeout-proof chunks of 40 IDs
    console.log('\n🔗 Rebuilding pre-computed similarity graph (chunked)...');
    const allActiveRows = await fetchAllRows(() => {
        let q = supabase
            .from('study_content_items')
            .select('id, course_code')
            .eq('is_active', true);
        if (TARGET_COURSE) q = q.eq('course_code', TARGET_COURSE);
        return q;
    });

    const idsToRebuild = allActiveRows.map(r => r.id);
    if (idsToRebuild.length === 0) {
        console.log('   No active items to link.');
    } else {
        const LINK_CHUNK = 15;
        let totalWritten = 0;

        async function rebuildChunkWithRetry(batchIds, attempt = 1) {
            const { data: res, error } = await supabase.rpc('batch_rebuild_content_links', {
                p_item_ids: batchIds,
                p_course_code: null,
                p_top_k: TOP_K_LINKS
            });
            if (!error) return res?.links_written || 0;

            const isTimeout = /timeout|57014/i.test(error.message || '');
            if (isTimeout && batchIds.length > 1) {
                const mid = Math.ceil(batchIds.length / 2);
                console.warn(`   ⏳ Link chunk of ${batchIds.length} timed out; splitting -> [${mid}, ${batchIds.length - mid}]`);
                const left = await rebuildChunkWithRetry(batchIds.slice(0, mid), 1);
                const right = await rebuildChunkWithRetry(batchIds.slice(mid), 1);
                return left + right;
            }
            if (attempt < 3) {
                console.warn(`   ⚠️ Link chunk retry ${attempt}/3 (size=${batchIds.length}): ${error.message}`);
                await sleep(1200 * attempt);
                return rebuildChunkWithRetry(batchIds, attempt + 1);
            }
            throw new Error(`Chunked link rebuild failed (size=${batchIds.length}): ${error.message}`);
        }

        for (let i = 0; i < idsToRebuild.length; i += LINK_CHUNK) {
            const batchIds = idsToRebuild.slice(i, i + LINK_CHUNK);
            totalWritten += await rebuildChunkWithRetry(batchIds);
            console.log(`   🔗 Linked ${Math.min(i + LINK_CHUNK, idsToRebuild.length)}/${idsToRebuild.length} items (${totalWritten} edges total)`);
        }
        console.log(`   ✅ Graph complete: ${idsToRebuild.length} items, ${totalWritten} edges written.`);
    }

    console.log('\n🎉 Study content indexing & linking complete!');
}

run().catch(err => {
    console.error('❌ Linker crashed:', err.message);
    process.exit(1);
});