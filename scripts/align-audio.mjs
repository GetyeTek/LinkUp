import { createClient } from '@supabase/supabase-js';
import { execSync } from 'child_process';
import fs from 'fs';
import path from 'path';

if (typeof globalThis.WebSocket === 'undefined') {
    try {
        const { default: WebSocket } = await import('ws');
        globalThis.WebSocket = WebSocket;
    } catch (e) {}
}

const SUPABASE_URL = process.env.SUPABASE_URL;
const SUPABASE_SERVICE_ROLE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;
const ALLOWED_TABLES = new Set(['book_audio_lessons', 'math_audio_lessons', 'micro_lessons']);
const TARGET_TABLE = (process.env.TARGET_TABLE || 'book_audio_lessons').trim();
if (!ALLOWED_TABLES.has(TARGET_TABLE)) {
    console.error(`❌ Invalid TARGET_TABLE "${TARGET_TABLE}". Must be book_audio_lessons, math_audio_lessons, or micro_lessons.`);
    process.exit(1);
}
const isMathTable = TARGET_TABLE === 'math_audio_lessons';
const isMicroTable = TARGET_TABLE === 'micro_lessons';
const BATCH_SIZE = parseInt(process.env.BATCH_SIZE || '20', 10);
const TARGET_LESSON_ID = (process.env.TARGET_LESSON_ID || '').trim();

if (!SUPABASE_URL || !SUPABASE_SERVICE_ROLE_KEY) {
    console.error('❌ Missing SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY in environment.');
    process.exit(1);
}

const supabase = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, {
    auth: { persistSession: false }
});

const sleep = (ms) => new Promise(resolve => setTimeout(resolve, ms));

function parseScriptCues(rawScript) {
    // Strip Gemini 3.8 inline vocal/pause tags BEFORE computing cue word indices so tags never shift cue_timeline
    const scriptText = String(rawScript || '').replace(/<\s*(?:short\s+pause|long\s+pause|pause|laugh(?:s|ing)?|chuckle(?:s|ing)?|giggle(?:s|ing)?|sigh(?:s|ing)?|breath(?:e|ing)?|deep\s+breath|inhale|exhale|gasp(?:s|ing)?|yawn(?:s|ing)?|cough(?:s|ing)?|throat[\s\-]clearing|whisper(?:s|ing)?|snort(?:s|ing)?|hum(?:s|ming)?|pause\s+\d+(?:\.\d+)?s?)\s*>/gi, ' ');
    const cueRegex = /\[\[(?:cue|call):([a-zA-Z0-9_\-]+)(?::([\s\S]*?))?\]\]/g;
    const visualCues = [];
    const sectionCues = [];
    let cleanText = '';
    let lastIdx = 0;
    let match;

    while ((match = cueRegex.exec(scriptText)) !== null) {
        const textBefore = scriptText.slice(lastIdx, match.index);
        cleanText += textBefore;

        const wordsBefore = cleanText.trim().split(/\s+/).filter(Boolean);
        const wordIndexBefore = wordsBefore.length - 1;
        const wordIndexAfter = wordsBefore.length;
        const cueType = match[1].trim();
        const rawTarget = (match[2] || '').trim();

        if (cueType === 'meta') {
            lastIdx = match.index + match[0].length;
            continue;
        }

        if (cueType === 'section' || cueType === 'section_start' || cueType === 'sub_section' || cueType === 'subsection') {
            const parts = rawTarget.split(':');
            const sectionTag = parts[0]?.trim() || '';
            const sectionTitle = (parts.slice(1).join(':') || sectionTag).trim();
            const isSubSection = cueType === 'sub_section' || cueType === 'subsection';

            sectionCues.push({
                type: 'section',
                isSubSection,
                tag: sectionTag,
                title: sectionTitle,
                wordIndexBefore,
                wordIndexAfter
            });
        } else {
            visualCues.push({
                orderIndex: visualCues.length,
                type: cueType,
                target: rawTarget,
                wordIndexBefore,
                wordIndexAfter
            });
        }

        lastIdx = match.index + match[0].length;
    }

    cleanText += scriptText.slice(lastIdx);
    cleanText = cleanText.replace(/\s+/g, ' ').trim();
    const scriptWords = cleanText.split(/\s+/).filter(Boolean);

    return { cleanText, scriptWords, visualCues, sectionCues };
}

async function getLeasedGeminiKey(excludeSelective = false) {
    const { data, error } = excludeSelective
        ? await supabase.rpc('lease_gemini_api_key', { p_exclude_selective: true })
        : await supabase.rpc('lease_gemini_api_key');
    if (error || !data || data.length === 0) {
        throw new Error(`Failed to lease Gemini API key${excludeSelective ? ' (non-selective)' : ''}: ${error?.message || 'No available keys'}`);
    }
    return data[0];
}

async function cooldownKey(keyId, seconds = 300) {
    try {
        await supabase.rpc('cooldown_gemini_api_key', { p_id: keyId, p_seconds: seconds });
    } catch (e) {
        console.warn(`Could not set cooldown for key ID ${keyId}:`, e.message);
    }
}

function getAudioDurationSeconds(filePath) {
    try {
        const out = execSync(`ffprobe -v error -show_entries format=duration -of default=noprint_wrappers=1:nokey=1 "${filePath}"`, { encoding: 'utf-8' });
        const val = parseFloat(out.trim());
        if (!isNaN(val) && val > 0) return Number(val.toFixed(2));
    } catch (e) {}
    return 0;
}

const VISUAL_LEAD_OFFSET = 0.22; // 220ms anticipatory visual priming
const MAX_FEASIBLE_CHARS_PER_SEC = 30.0; // Speech rate ceiling above which gap insertion is rejected
const MIN_SEC_PER_WORD = 0.11;

const AMHARIC_HOMOPHONE_MAP = {
    'ሐ': 'ሀ', 'ሑ': 'ሁ', 'ሒ': 'ሂ', 'ሓ': 'ሀ', 'ሔ': 'ሄ', 'ሕ': 'ህ', 'ሖ': 'ሆ',
    'ኀ': 'ሀ', 'ኁ': 'ሁ', 'ኂ': 'ሂ', 'ኃ': 'ሀ', 'ኄ': 'ሄ', 'ኅ': 'ህ', 'ኆ': 'ሆ',
    'ሃ': 'ሀ', 'ኃ': 'ሀ',
    'ሠ': 'ሰ', 'ሡ': 'ሱ', 'ሢ': 'ሲ', 'ሣ': 'ሳ', 'ሤ': 'ሴ', 'ሥ': 'ስ', 'ሦ': 'ሶ',
    'ዐ': 'አ', 'ዑ': 'ኡ', 'ዒ': 'ኢ', 'ዓ': 'አ', 'ዔ': 'ኤ', 'ዕ': 'እ', 'ዖ': 'ኦ',
    'ኣ': 'አ',
    'ፀ': 'ጸ', 'ፁ': 'ጹ', 'ፂ': 'ጺ', 'ፃ': 'ጻ', 'ፄ': 'ጼ', 'ፅ': 'ጽ', 'ፆ': 'ጾ'
};

function cleanPunct(str) {
    if (!str) return '';
    return str.replace(/[\p{P}\p{S}\s]+/gu, '').trim();
}

function normalizeToken(str) {
    const cleaned = cleanPunct(str).toLowerCase();
    if (!cleaned) return '';
    let out = '';
    for (const ch of cleaned) {
        out += AMHARIC_HOMOPHONE_MAP[ch] || ch;
    }
    return out;
}

function levenshteinDistance(s1, s2) {
    const m = s1.length;
    const n = s2.length;
    if (m === 0) return n;
    if (n === 0) return m;
    let prev = new Uint16Array(n + 1);
    let curr = new Uint16Array(n + 1);
    for (let j = 0; j <= n; j++) prev[j] = j;
    for (let i = 1; i <= m; i++) {
        curr[0] = i;
        for (let j = 1; j <= n; j++) {
            const cost = s1[i - 1] === s2[j - 1] ? 0 : 1;
            curr[j] = Math.min(prev[j] + 1, curr[j - 1] + 1, prev[j - 1] + cost);
        }
        [prev, curr] = [curr, prev];
    }
    return prev[n];
}

const AMHARIC_NUM_WORDS = {
    '1': 'አንድ', '2': 'ሁለት', '3': 'ሶስት', '4': 'አራት', '5': 'አምስት',
    '6': 'ስድስት', '7': 'ሰባት', '8': 'ስምንት', '9': 'ዘጠኝ', '10': 'አስር',
    '11': 'አስራአንድ', '12': 'አስራሁለት', '13': 'አስራሶስት'
};

function isGarbledPass2Token(word) {
    if (!word) return false;
    // Detect non-Ethiopic/non-Latin foreign scripts (e.g. Hangul "퀴즈")
    if (/[^\u1200-\u137F\u0020-\u024F\u2000-\u206F0-9]/.test(word)) return true;
    // Detect single-token mixed Ethiopic+Latin syllable typos (e.g. "ደግmo"), preserving valid prefixes/suffixes like "በpsychology"
    const cleanW = cleanPunct(word);
    const ethCount = (cleanW.match(/[\u1200-\u137F]/g) || []).length;
    const latCount = (cleanW.match(/[a-zA-Z]/g) || []).length;
    return ethCount >= 2 && latCount > 0 && latCount <= 2;
}

function computeWordSimilarity(norm1, norm2) {
    if (!norm1 && !norm2) return 1.0;
    if (!norm1 || !norm2) return 0.0;
    if (norm1 === norm2) return 1.0;
    if (AMHARIC_NUM_WORDS[norm1] === norm2 || AMHARIC_NUM_WORDS[norm2] === norm1) return 1.0;
    const maxLen = Math.max(norm1.length, norm2.length);
    if (maxLen === 0) return 1.0;
    const dist = levenshteinDistance(norm1, norm2);
    return (maxLen - dist) / maxLen;
}

// Memory-efficient Needleman-Wunsch DP with explicit Uint8Array backpointers (0=diag, 1=up, 2=left)
// Optional altSeqB supplies in-memory alias arrays (e.g., Flash English words aligned to Pass 2 transliterations)
function needlemanWunschAlign(seqA, seqB, altSeqB = null) {
    const M = seqA.length;
    const N = seqB.length;
    const GAP_PENALTY = -1.0;

    const normA = seqA.map(normalizeToken);
    const normB = seqB.map(normalizeToken);
    const altNormB = Array.isArray(altSeqB)
        ? altSeqB.map(list => Array.isArray(list) ? list.map(normalizeToken).filter(Boolean) : [])
        : null;

    const bestPairSim = (aNorm, jIdx) => {
        let best = computeWordSimilarity(aNorm, normB[jIdx]);
        if (altNormB && altNormB[jIdx] && altNormB[jIdx].length > 0 && aNorm) {
            for (const alt of altNormB[jIdx]) {
                const s = computeWordSimilarity(aNorm, alt);
                if (s > best) best = s;
            }
        }
        return best;
    };

    const stride = N + 1;
    const bp = new Uint8Array((M + 1) * stride);
    let prevRow = new Float64Array(stride);
    let currRow = new Float64Array(stride);

    for (let j = 0; j <= N; j++) {
        prevRow[j] = j * GAP_PENALTY;
        bp[j] = 2;
    }
    bp[0] = 0;

    for (let i = 1; i <= M; i++) {
        currRow[0] = i * GAP_PENALTY;
        const rowOffset = i * stride;
        bp[rowOffset] = 1;
        const aNorm = normA[i - 1];

        for (let j = 1; j <= N; j++) {
            const sim = bestPairSim(aNorm, j - 1);
            let matchScore;
            if (sim >= 0.99) matchScore = 3.5;
            else if (sim >= 0.78) matchScore = 2.4;
            else if (sim >= 0.58) matchScore = 1.0;
            else matchScore = -2.0;

            const diag = prevRow[j - 1] + matchScore;
            const up = prevRow[j] + GAP_PENALTY;
            const left = currRow[j - 1] + GAP_PENALTY;

            if (diag >= up && diag >= left) {
                currRow[j] = diag;
                bp[rowOffset + j] = 0;
            } else if (up >= left) {
                currRow[j] = up;
                bp[rowOffset + j] = 1;
            } else {
                currRow[j] = left;
                bp[rowOffset + j] = 2;
            }
        }
        [prevRow, currRow] = [currRow, prevRow];
    }

    const pairs = [];
    let i = M;
    let j = N;
    while (i > 0 || j > 0) {
        const dir = bp[i * stride + j];
        if (i > 0 && j > 0 && dir === 0) {
            const sim = bestPairSim(normA[i - 1], j - 1);
            pairs.push({ aIdx: i - 1, bIdx: j - 1, type: sim >= 0.58 ? 'match' : 'mismatch' });
            i--;
            j--;
        } else if (i > 0 && (j === 0 || dir === 1)) {
            pairs.push({ aIdx: i - 1, bIdx: null, type: 'a_only' });
            i--;
        } else {
            pairs.push({ aIdx: null, bIdx: j - 1, type: 'b_only' });
            j--;
        }
    }
    pairs.reverse();
    return pairs;
}

function containsNormalizedPhrase(normalizedScriptWords, chunkWords) {
    const chunkNorm = chunkWords.map(normalizeToken).filter(Boolean);
    if (chunkNorm.length === 0) return false;
    const probe = chunkNorm.slice(0, Math.min(3, chunkNorm.length));
    for (let i = 0; i <= normalizedScriptWords.length - probe.length; i++) {
        let ok = true;
        for (let k = 0; k < probe.length; k++) {
            if (computeWordSimilarity(normalizedScriptWords[i + k], probe[k]) < 0.78) {
                ok = false;
                break;
            }
        }
        if (ok) return true;
    }
    return false;
}

function reconcileDualPassTranscripts(pass1Tokens, pass2Tokens, scriptWords, hardwareDuration) {
    const pass1Words = pass1Tokens.map(t => t.word || '');
    const pass2WordStrings = pass2Tokens.map(t => t.word || '');
    const alignedPairs = needlemanWunschAlign(pass1Words, pass2WordStrings);
    const normalizedScriptWords = scriptWords.map(normalizeToken);

    const finalWords = [];
    const alignmentHints = [];
    const transliteratedLog = [];
    const restoredChunksLog = [];
    const pendingRescues = [];
    const blockedChunks = [];
    const issues = [];
    let restoredCount = 0;

    const insertWordsIntoSpan = (wordsArr, winStart, winEnd) => {
        const span = Math.max(0, winEnd - winStart);
        const totalC = wordsArr.reduce((acc, w) => acc + Math.max(2, cleanPunct(w).length), 0);
        if (span <= 0.02 || totalC === 0) return 0;
        let cursor = winStart;
        let inserted = 0;
        for (const w of wordsArr) {
            const weight = Math.max(2, cleanPunct(w).length) / totalC;
            const dur = span * weight;
            const wStart = Number(Math.min(winEnd, cursor).toFixed(2));
            const wEnd = Number(Math.min(winEnd, cursor + dur).toFixed(2));
            finalWords.push({ word: w, start: wStart, end: Math.max(wStart, wEnd) });
            alignmentHints.push([]);
            cursor += dur;
            inserted++;
        }
        return inserted;
    };

    let k = 0;
    while (k < alignedPairs.length) {
        const item = alignedPairs[k];

        if (item.type === 'match') {
            const tok = pass2Tokens[item.bIdx];
            const p1Tok = pass1Tokens[item.aIdx];
            const useCleanP1 = isGarbledPass2Token(tok.word) && p1Tok?.word && !isGarbledPass2Token(p1Tok.word);
            finalWords.push({
                word: useCleanP1 ? p1Tok.word : tok.word,
                start: Number(tok.start.toFixed(2)),
                end: Number(tok.end.toFixed(2))
            });
            alignmentHints.push(p1Tok?.word && p1Tok.word !== tok.word ? [p1Tok.word] : []);
            k++;
        } else if (item.type === 'mismatch') {
            // Preserve Pass 2's valid Ethiopic transliteration as-is; swap only if Pass 2 leaked foreign/garbled script
            const tok = pass2Tokens[item.bIdx];
            const p1Tok = pass1Tokens[item.aIdx];
            const start = Number(tok.start.toFixed(2));
            const end = Number(tok.end.toFixed(2));
            const useCleanP1 = isGarbledPass2Token(tok.word) && p1Tok?.word && !isGarbledPass2Token(p1Tok.word);

            finalWords.push({
                word: useCleanP1 ? p1Tok.word : tok.word,
                start,
                end
            });
            alignmentHints.push(p1Tok?.word ? [p1Tok.word] : []);

            if (p1Tok?.word && /[a-zA-Z]/.test(p1Tok.word) && !useCleanP1) {
                transliteratedLog.push({
                    pass2_word: tok.word,
                    flash_english: p1Tok.word,
                    start,
                    end
                });
            }
            k++;
        } else if (item.type === 'b_only') {
            const tok = pass2Tokens[item.bIdx];
            finalWords.push({
                word: tok.word,
                start: Number(tok.start.toFixed(2)),
                end: Number(tok.end.toFixed(2))
            });
            alignmentHints.push([]);
            k++;
        } else if (item.type === 'a_only') {
            const startPairIdx = k;
            const missingTokens = [];
            while (k < alignedPairs.length && alignedPairs[k].type === 'a_only') {
                missingTokens.push(pass1Tokens[alignedPairs[k].aIdx]);
                k++;
            }
            const missingChunk = missingTokens.map(t => t.word);

            const prevPair = startPairIdx > 0 ? alignedPairs[startPairIdx - 1] : null;
            const nextPair = k < alignedPairs.length ? alignedPairs[k] : null;
            const hasAdjacentPass2Unmatched = Boolean(
                (prevPair && (prevPair.type === 'b_only' || prevPair.type === 'mismatch')) ||
                (nextPair && (nextPair.type === 'b_only' || nextPair.type === 'mismatch'))
            );

            const lastGood = finalWords.length > 0 ? finalWords[finalWords.length - 1] : null;
            const prevEnd = lastGood ? lastGood.end : 0.0;
            const prevAnchorLabel = lastGood ? `${lastGood.word} (${prevEnd.toFixed(2)}s)` : '[Audio Start] (0.00s)';

            let nextToken = null;
            for (let f = k; f < alignedPairs.length; f++) {
                if (alignedPairs[f].bIdx !== null) {
                    nextToken = pass2Tokens[alignedPairs[f].bIdx];
                    break;
                }
            }

            const totalChars = missingChunk.reduce((acc, w) => acc + Math.max(2, cleanPunct(w).length), 0);
            const minFeasibleSec = Math.max(missingChunk.length * MIN_SEC_PER_WORD, totalChars / MAX_FEASIBLE_CHARS_PER_SEC);
            const inScript = containsNormalizedPhrase(normalizedScriptWords, missingChunk);

            const flashStarts = missingTokens.map(t => t.flashStart).filter(v => typeof v === 'number');
            const flashEnds = missingTokens.map(t => t.flashEnd).filter(v => typeof v === 'number');
            const flashMinStart = flashStarts.length > 0 ? Math.min(...flashStarts) : null;
            const flashMaxEnd = flashEnds.length > 0 ? Math.max(...flashEnds) : null;

            if (!nextToken) {
                const tailEnd = hardwareDuration > prevEnd ? hardwareDuration : prevEnd;
                const availTail = Math.max(0, tailEnd - prevEnd);
                if (availTail < minFeasibleSec) {
                    if (hasAdjacentPass2Unmatched && missingChunk.length <= 4 && totalChars <= 30) {
                        if (alignmentHints.length > 0) alignmentHints[alignmentHints.length - 1].push(...missingChunk);
                        continue;
                    }
                    if (missingChunk.length <= 2 && totalChars <= 15) {
                        issues.push({
                            severity: 'warning',
                            code: 'SINGLE_WORD_SEAM_SKIPPED',
                            message: `Skipped ${missingChunk.length} word(s) ("${missingChunk.join(' ')}") at ${availTail.toFixed(2)}s tail seam.`
                        });
                    } else {
                        pendingRescues.push({
                            missingChunk, totalChars, minFeasibleSec, inScript,
                            approxTime: prevEnd, flashMinStart, flashMaxEnd,
                            prevAnchorLabel, nextAnchorLabel: `[Audio End] (${tailEnd.toFixed(2)}s)`
                        });
                    }
                    continue;
                }

                const span = Math.min(availTail, Math.max(missingChunk.length * 0.45, totalChars / 12.0));
                const inserted = insertWordsIntoSpan(missingChunk, prevEnd, prevEnd + span);
                if (inserted > 0) {
                    restoredCount += inserted;
                    restoredChunksLog.push({
                        words: missingChunk.join(' '),
                        word_count: missingChunk.length,
                        start: Number(prevEnd.toFixed(2)),
                        end: Number((prevEnd + span).toFixed(2)),
                        gap_sec: Number(availTail.toFixed(2))
                    });
                }
                continue;
            }

            const nextStart = nextToken.start;
            const nextAnchorLabel = `${nextToken.word} (${nextStart.toFixed(2)}s)`;
            const realGap = nextStart - prevEnd;

            if (realGap < minFeasibleSec) {
                // Only treat small <=4 word splits as covered by an adjacent Pass 2 transliteration
                if (hasAdjacentPass2Unmatched && missingChunk.length <= 4 && totalChars <= 30) {
                    if (alignmentHints.length > 0 && prevPair && (prevPair.type === 'b_only' || prevPair.type === 'mismatch')) {
                        alignmentHints[alignmentHints.length - 1].push(...missingChunk);
                    }
                    if (missingChunk.some(w => /[a-zA-Z]/.test(w))) {
                        transliteratedLog.push({
                            pass2_word: prevPair && lastGood ? lastGood.word : nextToken.word,
                            flash_english: missingChunk.join(' '),
                            start: Number(prevEnd.toFixed(2)),
                            end: Number(nextStart.toFixed(2)),
                            covered_adjacent: true
                        });
                    }
                    continue;
                }

                // Harmless 1-2 word tight seam: clamp if >= 0.05s, or downgrade 0.00s seam to warning
                if (missingChunk.length <= 2 && totalChars <= 15) {
                    if (realGap >= 0.05) {
                        issues.push({
                            severity: 'warning',
                            code: 'TIGHT_GAP_CLAMPED',
                            message: `Clamped ${missingChunk.length} word(s) ("${missingChunk.join(' ')}") into tight ${realGap.toFixed(2)}s gap between ${prevAnchorLabel} and ${nextAnchorLabel}.`
                        });
                    } else {
                        issues.push({
                            severity: 'warning',
                            code: 'SINGLE_WORD_SEAM_SKIPPED',
                            message: `Skipped ${missingChunk.length} word(s) ("${missingChunk.join(' ')}") at ${realGap.toFixed(2)}s seam between ${prevAnchorLabel} and ${nextAnchorLabel}.`
                        });
                        continue;
                    }
                } else {
                    // Defer multi-word blocked chunks to nearby dead-zone rescue pass
                    pendingRescues.push({
                        missingChunk, totalChars, minFeasibleSec, inScript,
                        approxTime: prevEnd, flashMinStart, flashMaxEnd,
                        prevAnchorLabel, nextAnchorLabel
                    });
                    continue;
                }
            }

            let winStart = prevEnd;
            let winEnd = nextStart;
            const isOversizedGap = realGap > Math.max(6.0, totalChars * 0.45);
            if (isOversizedGap && flashMinStart !== null && flashMaxEnd !== null) {
                const clampedStart = Math.max(prevEnd, flashMinStart);
                const clampedEnd = Math.min(nextStart, flashMaxEnd);
                if ((clampedEnd - clampedStart) >= minFeasibleSec) {
                    winStart = clampedStart;
                    winEnd = clampedEnd;
                }
            }

            const inserted = insertWordsIntoSpan(missingChunk, winStart, winEnd);
            if (inserted > 0) {
                restoredCount += inserted;
                restoredChunksLog.push({
                    words: missingChunk.join(' '),
                    word_count: missingChunk.length,
                    start: Number(winStart.toFixed(2)),
                    end: Number(winEnd.toFixed(2)),
                    gap_sec: Number(realGap.toFixed(2))
                });
            }
        }
    }

    // Post-Stitch Dead-Zone Rescue Pass: catches chunks misaligned onto a 0s seam next to a real empty gap
    if (pendingRescues.length > 0 && finalWords.length > 0) {
        // 1. Trim abnormally stretched single Pass 2 words (> 2.5s) near a pending rescue that mask a real gap
        for (const cand of pendingRescues) {
            for (const wObj of finalWords) {
                const dur = wObj.end - wObj.start;
                if (dur > 2.5 && Math.abs(wObj.end - cand.approxTime) <= 3.0) {
                    const maxNatural = Math.min(1.5, Math.max(0.45, cleanPunct(wObj.word).length * 0.14));
                    wObj.end = Number((wObj.start + maxNatural).toFixed(2));
                }
            }
        }

        const consumedGapKeys = new Set();
        for (const cand of pendingRescues) {
            const ordered = [...finalWords].sort((a, b) => a.start - b.start);
            const searchMin = Math.max(0, (cand.flashMinStart !== null ? Math.min(cand.approxTime, cand.flashMinStart) : cand.approxTime) - 8.0);
            const searchMax = (cand.flashMaxEnd !== null ? Math.max(cand.approxTime, cand.flashMaxEnd) : cand.approxTime) + 12.0;

            const candidateGaps = [];
            for (let g = 0; g < ordered.length - 1; g++) {
                const gs = ordered[g].end;
                const ge = ordered[g + 1].start;
                const gd = ge - gs;
                const key = `${gs.toFixed(2)}-${ge.toFixed(2)}`;
                if (gd >= 1.2 && ge >= searchMin && gs <= searchMax && !consumedGapKeys.has(key)) {
                    candidateGaps.push({ gs, ge, gd, key, dist: Math.abs(gs - cand.approxTime) });
                }
            }
            if (hardwareDuration > ordered[ordered.length - 1].end) {
                const gs = ordered[ordered.length - 1].end;
                const ge = hardwareDuration;
                const gd = ge - gs;
                const key = `${gs.toFixed(2)}-${ge.toFixed(2)}`;
                if (gd >= 1.2 && ge >= searchMin && gs <= searchMax && !consumedGapKeys.has(key)) {
                    candidateGaps.push({ gs, ge, gd, key, dist: Math.abs(gs - cand.approxTime) });
                }
            }

            candidateGaps.sort((a, b) => a.dist - b.dist);
            const minRequired = cand.minFeasibleSec * 0.65;
            const singleGap = candidateGaps.find(g => g.gd >= minRequired);

            if (singleGap) {
                consumedGapKeys.add(singleGap.key);
                const inserted = insertWordsIntoSpan(cand.missingChunk, singleGap.gs, singleGap.ge);
                restoredCount += inserted;
                restoredChunksLog.push({
                    words: cand.missingChunk.join(' '),
                    word_count: cand.missingChunk.length,
                    start: Number(singleGap.gs.toFixed(2)),
                    end: Number(singleGap.ge.toFixed(2)),
                    gap_sec: Number(singleGap.gd.toFixed(2)),
                    rescued_nearby_gap: true
                });
                continue;
            }

            // Check if 2 adjacent gaps separated by minor noise tokens combine to >= minRequired
            if (candidateGaps.length >= 2) {
                const pair = candidateGaps.slice(0, 2).sort((a, b) => a.gs - b.gs);
                const combinedDur = pair[0].gd + pair[1].gd;
                if (combinedDur >= minRequired && (pair[1].gs - pair[0].ge) <= 3.5) {
                    consumedGapKeys.add(pair[0].key);
                    consumedGapKeys.add(pair[1].key);
                    const splitIdx = Math.max(1, Math.min(cand.missingChunk.length - 1, Math.round(cand.missingChunk.length * (pair[0].gd / combinedDur))));
                    const firstPart = cand.missingChunk.slice(0, splitIdx);
                    const secondPart = cand.missingChunk.slice(splitIdx);
                    restoredCount += insertWordsIntoSpan(firstPart, pair[0].gs, pair[0].ge);
                    restoredCount += insertWordsIntoSpan(secondPart, pair[1].gs, pair[1].ge);
                    restoredChunksLog.push({
                        words: cand.missingChunk.join(' '),
                        word_count: cand.missingChunk.length,
                        start: Number(pair[0].gs.toFixed(2)),
                        end: Number(pair[1].ge.toFixed(2)),
                        gap_sec: Number(combinedDur.toFixed(2)),
                        rescued_split_gaps: true
                    });
                    continue;
                }
            }

            const reason = cand.inScript ? 'INFEASIBLE_GAP_BLOCKED' : 'PASS1_HALLUCINATION_BLOCKED';
            blockedChunks.push({
                reason,
                words: cand.missingChunk.join(' '),
                word_count: cand.missingChunk.length,
                char_count: cand.totalChars,
                gap_sec: 0,
                min_feasible_sec: Number(cand.minFeasibleSec.toFixed(3)),
                prev_anchor: cand.prevAnchorLabel,
                next_anchor: cand.nextAnchorLabel,
                in_script_raw: cand.inScript
            });
            issues.push({
                severity: 'flagged',
                code: reason,
                message: `Refused to force-insert ${cand.missingChunk.length} words (${cand.totalChars} chars, needs >=${cand.minFeasibleSec.toFixed(2)}s) near ${cand.prevAnchorLabel} and ${cand.nextAnchorLabel}.`
            });
        }
    }

    // Keep finalWords and alignmentHints strictly chronological after any nearby-gap rescues
    const pairedOrder = finalWords.map((w, idx) => ({ w, hint: alignmentHints[idx] || [] }));
    pairedOrder.sort((a, b) => a.w.start - b.w.start);
    const sortedFinalWords = pairedOrder.map(p => p.w);
    const sortedHints = pairedOrder.map(p => p.hint);

    return {
        finalWords: sortedFinalWords,
        alignmentHints: sortedHints,
        restoredCount,
        transliteratedLog,
        restoredChunksLog,
        blockedChunks,
        issues
    };
}

const FLASH_RACE_MODELS = ['gemini-3.8-flash', 'gemini-2.5-flash', 'gemini-3.7-flash', 'gemini-3.6-flash', 'gemini-3.5-flash'];
const SELECTIVE_RESTRICTED_MODELS = new Set(['gemini-2.5-flash']);
const FLASH_WORKERS_PER_MODEL = parseInt(process.env.FLASH_WORKERS_PER_MODEL || '2', 10);
const PROBE_HEAD_START_MS = parseInt(process.env.PROBE_HEAD_START_MS || '5000', 10);

// In-Memory Adaptive Scoreboard: tracks health, speed, and 503 penalties across the marathon run
const MODEL_SCOREBOARD = new Map([
    ['gemini-3.8-flash', { successes: 6, failures503: 0, avgLatencyMs: 2200, penaltyScore: 0 }],
    ['gemini-2.5-flash', { successes: 5, failures503: 0, avgLatencyMs: 2300, penaltyScore: 0 }],
    ['gemini-3.7-flash', { successes: 5, failures503: 0, avgLatencyMs: 2400, penaltyScore: 0 }],
    ['gemini-3.6-flash', { successes: 4, failures503: 0, avgLatencyMs: 2600, penaltyScore: 0 }],
    ['gemini-3.5-flash', { successes: 3, failures503: 0, avgLatencyMs: 2900, penaltyScore: 0 }],
]);

function getRankedModels() {
    return [...MODEL_SCOREBOARD.entries()]
        .sort((a, b) => {
            const effLatencyA = a[1].avgLatencyMs + (a[1].penaltyScore * 2500);
            const effLatencyB = b[1].avgLatencyMs + (b[1].penaltyScore * 2500);
            return effLatencyA - effLatencyB;
        })
        .map(entry => entry[0]);
}

function recordModelOutcome(model, success, latencyMs, is503 = false) {
    const stats = MODEL_SCOREBOARD.get(model);
    if (!stats) return;
    if (success) {
        stats.successes += 1;
        stats.avgLatencyMs = Math.round(stats.avgLatencyMs * 0.7 + latencyMs * 0.3);
        stats.penaltyScore = Math.max(0, stats.penaltyScore - 2);
    } else {
        if (is503) {
            stats.failures503 += 1;
            stats.penaltyScore += 4; // Temporarily demote overloaded models
        } else {
            stats.penaltyScore += 1;
        }
    }
}

function parseTimestampToSeconds(ts) {
    if (typeof ts === 'number' && !isNaN(ts)) return Math.max(0, ts);
    const s = String(ts || '').trim();
    if (!s) return 0;
    if (/^\d+(?:\.\d+)?$/.test(s)) return Math.max(0, parseFloat(s));
    const parts = s.split(':').map(p => parseFloat(p));
    if (parts.some(isNaN)) return 0;
    if (parts.length === 3) return Math.max(0, parts[0] * 3600 + parts[1] * 60 + parts[2]);
    if (parts.length === 2) return Math.max(0, parts[0] * 60 + parts[1]);
    return 0;
}

async function leaseDistinctGeminiKeys(desiredCount = 3, excludeSelective = false) {
    const keyMap = new Map();
    const maxCalls = desiredCount + 3;
    for (let i = 0; i < maxCalls && keyMap.size < desiredCount; i++) {
        try {
            const k = await getLeasedGeminiKey(excludeSelective);
            if (k && !keyMap.has(k.id)) {
                keyMap.set(k.id, k);
            }
        } catch (err) {
            if (keyMap.size === 0 && i === maxCalls - 1) throw err;
        }
    }
    const keys = Array.from(keyMap.values());
    if (keys.length === 0) {
        throw new Error(`No Gemini API keys available to lease${excludeSelective ? ' (is_model_selective=false)' : ''}.`);
    }
    return keys;
}

function expandFlashChunksToWordTokens(chunks, hardwareDuration) {
    const tokens = [];
    for (const ch of chunks) {
        const cStart = parseTimestampToSeconds(ch.start);
        const cEnd = Math.max(cStart, parseTimestampToSeconds(ch.end));
        const clampedStart = hardwareDuration > 0 ? Math.min(hardwareDuration, cStart) : cStart;
        const clampedEnd = hardwareDuration > 0 ? Math.min(hardwareDuration, cEnd) : cEnd;

        const words = String(ch.text || '').trim().split(/\s+/).filter(Boolean);
        for (const w of words) {
            tokens.push({
                word: w,
                flashStart: Number(clampedStart.toFixed(2)),
                flashEnd: Number(clampedEnd.toFixed(2))
            });
        }
    }
    return tokens;
}

async function callFlashTranscriptRace(mp3Base64, hardwareDuration, issuesLog) {
    const durationHint = hardwareDuration > 0
        ? `The exact duration of this audio is ${hardwareDuration.toFixed(2)} seconds (${Math.floor(hardwareDuration / 60)}m ${(hardwareDuration % 60).toFixed(1)}s). Keep all timestamps within 00:00:00 to that exact end.`
        : '';

    const promptText = [
        `Transcribe this entire bilingual Amharic and English educational audio lecture verbatim, segmented into natural phrases or sentences (NOT single words).`,
        durationHint,
        `CRITICAL RULES:`,
        `1. Keep all English / Latin terms, acronyms, numbers, and quoted English textbook excerpts strictly in English Latin script.`,
        `2. Keep all Amharic speech strictly in Ethiopic (Fidel) script. Do NOT transliterate English words into Fidel, and do NOT translate Amharic into English.`,
        `3. Output a JSON array of objects, each containing "start" ("HH:MM:SS"), "end" ("HH:MM:SS"), and "text" (the verbatim phrase/sentence).`,
        `4. Transcribe the entire audio completely from start to finish without skipping spoken English quotes or Amharic explanations.`
    ].filter(Boolean).join('\n');

    const buildPayloadForModel = (modelName) => {
        const is25 = modelName.startsWith('gemini-2.5-');
        return {
            contents: [{
                parts: [
                    { text: promptText },
                    { inlineData: { mimeType: 'audio/mp3', data: mp3Base64 } }
                ]
            }],
            generationConfig: {
                temperature: 0.1,
                thinkingConfig: is25 ? { thinkingBudget: 2048 } : { thinkingLevel: 'MEDIUM' },
                responseMimeType: 'application/json',
                responseSchema: {
                    type: 'ARRAY',
                    items: {
                        type: 'OBJECT',
                        properties: {
                            start: { type: 'STRING' },
                            end: { type: 'STRING' },
                            text: { type: 'STRING' }
                        },
                        required: ['start', 'end', 'text']
                    }
                }
            }
        };
    };

    const maxAttemptsPerModel = 3;
    const racerTimeoutMs = Math.max(150000, Math.min(270000, Math.round((hardwareDuration || 600) * 350)));
    const raceController = new AbortController();

    // 1. Identify current #1 favorite model and prepare backup burst lanes
    const rankedModels = getRankedModels();
    let leadModel = rankedModels[0];
    let probeKey = null;

    if (SELECTIVE_RESTRICTED_MODELS.has(leadModel)) {
        try {
            const nonSelKeys = await leaseDistinctGeminiKeys(1, true);
            probeKey = nonSelKeys[0];
        } catch (nonSelErr) {
            const fallbackLead = rankedModels.find(m => !SELECTIVE_RESTRICTED_MODELS.has(m)) || 'gemini-3.8-flash';
            console.warn(`⚠️ No non-selective keys available for ${leadModel}; starting Lead Probe with ${fallbackLead}...`);
            leadModel = fallbackLead;
            const anyKeys = await leaseDistinctGeminiKeys(1, false);
            probeKey = anyKeys[0];
        }
    } else {
        const anyKeys = await leaseDistinctGeminiKeys(1, false);
        probeKey = anyKeys[0];
    }

    const backupLanes = [];
    for (let w = 2; w <= FLASH_WORKERS_PER_MODEL; w++) {
        backupLanes.push({ model: leadModel, workerId: w });
    }
    for (let i = 0; i < rankedModels.length; i++) {
        const m = rankedModels[i];
        if (m === leadModel) continue;
        for (let w = 1; w <= FLASH_WORKERS_PER_MODEL; w++) {
            backupLanes.push({ model: m, workerId: w });
        }
    }

    const executeLane = async (model, workerId, keyObj) => {
        const laneTag = `${model}#W${workerId}`;
        const excludeSel = SELECTIVE_RESTRICTED_MODELS.has(model);
        const startTime = Date.now();
        let currentKey = keyObj;
        let lastLaneErrMsg = 'Unknown error';

        for (let attempt = 1; attempt <= maxAttemptsPerModel; attempt++) {
            if (raceController.signal.aborted) {
                throw new Error(`[${laneTag}] Race settled.`);
            }

            if (attempt > 1) {
                try {
                    currentKey = await getLeasedGeminiKey(excludeSel);
                } catch (e) {
                    currentKey = keyObj;
                }
            }

            const attemptCtrl = new AbortController();
            const onRaceAbort = () => attemptCtrl.abort(new Error('Race winner found'));
            raceController.signal.addEventListener('abort', onRaceAbort, { once: true });
            const timerId = setTimeout(() => attemptCtrl.abort(new Error(`Timeout after ${racerTimeoutMs / 1000}s`)), racerTimeoutMs);

            try {
                const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${currentKey.api_key}`;
                const res = await fetch(url, {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify(buildPayloadForModel(model)),
                    signal: attemptCtrl.signal
                });

                if (!res.ok) {
                    const errText = await res.text();
                    const is503 = res.status === 503 || res.status === 500;
                    if (res.status === 429) {
                        await cooldownKey(currentKey.id, 300);
                    }
                    recordModelOutcome(model, false, Date.now() - startTime, is503);
                    throw new Error(`[${laneTag} | Key #${currentKey.id} | Try ${attempt}/${maxAttemptsPerModel}] HTTP ${res.status}: ${errText.slice(0, 200)}`);
                }

                const json = await res.json();
                const candidate = json.candidates?.[0];
                const parts = candidate?.content?.parts || [];
                const rawText = parts
                    .filter(p => !p.thought && typeof p.text === 'string')
                    .map(p => p.text)
                    .join('\n')
                    .trim();

                if (!rawText) {
                    const finishReason = candidate?.finishReason || json.promptFeedback?.blockReason || 'unknown';
                    recordModelOutcome(model, false, Date.now() - startTime, false);
                    throw new Error(`[${laneTag} | Key #${currentKey.id} | Try ${attempt}/${maxAttemptsPerModel}] Empty content (finishReason=${finishReason}).`);
                }

                const cleanedJson = rawText
                    .replace(/^```(?:json)?\s*/i, '')
                    .replace(/\s*```$/i, '')
                    .trim();

                const chunks = JSON.parse(cleanedJson);
                if (!Array.isArray(chunks) || chunks.length === 0) {
                    recordModelOutcome(model, false, Date.now() - startTime, false);
                    throw new Error(`[${laneTag} | Key #${currentKey.id} | Try ${attempt}/${maxAttemptsPerModel}] Parsed JSON was not a non-empty array.`);
                }

                const tokens = expandFlashChunksToWordTokens(chunks, hardwareDuration);
                if (tokens.length === 0) {
                    recordModelOutcome(model, false, Date.now() - startTime, false);
                    throw new Error(`[${laneTag} | Key #${currentKey.id} | Try ${attempt}/${maxAttemptsPerModel}] Chunks contained 0 valid words.`);
                }

                const latencyMs = Date.now() - startTime;
                recordModelOutcome(model, true, latencyMs, false);
                return { model, keyId: currentKey.id, attempt, chunks, tokens, latencyMs };
            } catch (err) {
                if (raceController.signal.aborted) throw err;
                const isTimeout = attemptCtrl.signal.aborted && !raceController.signal.aborted;
                lastLaneErrMsg = isTimeout
                    ? `[${laneTag} | Key #${currentKey.id} | Try ${attempt}/${maxAttemptsPerModel}] Timeout after ${racerTimeoutMs / 1000}s`
                    : (err?.message || String(err));

                if (attempt < maxAttemptsPerModel && !raceController.signal.aborted) {
                    const is503 = lastLaneErrMsg.includes('503') || lastLaneErrMsg.includes('500');
                    const jitter = is503 ? (600 + Math.floor(Math.random() * 1200)) : 200;
                    await sleep(jitter);
                }
            } finally {
                clearTimeout(timerId);
                raceController.signal.removeEventListener('abort', onRaceAbort);
            }
        }
        throw new Error(`[${laneTag}] Exhausted all ${maxAttemptsPerModel} attempts (${lastLaneErrMsg})`);
    };

    // 2. Adaptive Hedged Coordinator: Solo probe gets 5.0s head start
    return new Promise((resolve, reject) => {
        let settled = false;
        let activeCount = 0;
        let backupsStarted = false;
        const allErrors = [];

        const registerLane = (lanePromise, isLead = false) => {
            activeCount++;
            lanePromise.then(winner => {
                if (settled) return;
                settled = true;
                clearTimeout(headStartTimer);
                raceController.abort();

                if (isLead && !backupsStarted) {
                    console.log(`✨ [Adaptive Hedger] Solo Lead Probe (${winner.model}) won in ${(winner.latencyMs / 1000).toFixed(2)}s! Saved ${backupLanes.length} redundant API calls.`);
                } else {
                    console.log(`🏆 [Pass 1 Flash Winner] ${winner.model} won in ${(winner.latencyMs / 1000).toFixed(2)}s (${winner.chunks.length} chunks).`);
                }
                resolve(winner);
            }).catch(err => {
                allErrors.push(err);
                activeCount--;

                if (isLead && !backupsStarted && !settled) {
                    clearTimeout(headStartTimer);
                    triggerBackups('Lead probe error/503');
                } else if (activeCount === 0 && backupsStarted && !settled) {
                    settled = true;
                    raceController.abort();
                    const errDetails = allErrors.map(e => e.message).join(' || ');
                    issuesLog.push({
                        severity: 'warning',
                        code: 'FLASH_RACE_FAILED',
                        message: `Pass 1 Flash Race failed across all lanes: ${errDetails}`
                    });
                    reject(new Error(`All Flash Pass 1 lanes failed: ${errDetails}`));
                }
            });
        };

        const triggerBackups = async (reason) => {
            if (backupsStarted || settled) return;
            backupsStarted = true;
            const restrictedLanes = backupLanes.filter(l => SELECTIVE_RESTRICTED_MODELS.has(l.model));
            const generalLanes = backupLanes.filter(l => !SELECTIVE_RESTRICTED_MODELS.has(l.model));
            console.warn(`⚡ [Adaptive Hedger] Unleashing ${backupLanes.length} backup burst lanes (${reason})...`);

            let nonSelKeys = [];
            let generalKeys = [];
            if (restrictedLanes.length > 0) {
                try {
                    nonSelKeys = await leaseDistinctGeminiKeys(restrictedLanes.length, true);
                } catch (nsErr) {
                    console.warn(`⚠️ Skipping ${restrictedLanes.length} selective-restricted lane(s) (gemini-2.5-flash): ${nsErr.message}`);
                }
            }
            if (generalLanes.length > 0) {
                try {
                    generalKeys = await leaseDistinctGeminiKeys(generalLanes.length, false);
                } catch (gErr) {
                    console.warn(`⚠️ Failed to lease general backup keys: ${gErr.message}`);
                }
            }

            let launched = 0;
            if (nonSelKeys.length > 0) {
                for (let i = 0; i < restrictedLanes.length && !settled; i++) {
                    const lane = restrictedLanes[i];
                    registerLane(executeLane(lane.model, lane.workerId, nonSelKeys[i % nonSelKeys.length]), false);
                    launched++;
                }
            }
            if (generalKeys.length > 0) {
                for (let i = 0; i < generalLanes.length && !settled; i++) {
                    const lane = generalLanes[i];
                    registerLane(executeLane(lane.model, lane.workerId, generalKeys[i % generalKeys.length]), false);
                    launched++;
                }
            }

            if (launched === 0 && activeCount === 0 && !settled) {
                settled = true;
                reject(new Error('No backup keys available after lead probe error.'));
            }
        };

        const headStartTimer = setTimeout(() => {
            if (!settled && !backupsStarted) {
                triggerBackups(`Probe exceeded ${PROBE_HEAD_START_MS / 1000}s head start`);
            }
        }, PROBE_HEAD_START_MS);

        console.log(`🎯 [Adaptive Hedger] Dispatching solo Lead Probe: "${leadModel}" (Scoreboard #1, 5.0s window)...`);
        registerLane(executeLane(leadModel, 1, probeKey), true);
    });
}
async function callGeminiTranscribe(mp3Base64, apiKeyObj, withTimestamps, maxSpotRetries = 3) {
    const url = `https://generativelanguage.googleapis.com/v1beta/models/gemini-transcribe-1:generateContent?key=${apiKeyObj.api_key}`;
    const audioTranscriptionConfig = withTimestamps
        ? { mode: "VERBATIM", wordTimestamp: true, languageCodes: ["am", "en"] }
        : { mode: "VERBATIM", languageCodes: ["am", "en"] };

    const payload = {
        contents: [{
            parts: [{
                inlineData: {
                    mimeType: "audio/mp3",
                    data: mp3Base64
                }
            }]
        }],
        generationConfig: { audioTranscriptionConfig }
    };

    const passTag = withTimestamps ? 'Pass2-TS' : 'Pass1-Text';
    let lastErr = null;
    const transcribeTimeoutMs = 180000;

    for (let spotAttempt = 1; spotAttempt <= maxSpotRetries; spotAttempt++) {
        const ctrl = new AbortController();
        const timerId = setTimeout(() => ctrl.abort(new Error(`Timeout after ${transcribeTimeoutMs / 1000}s`)), transcribeTimeoutMs);

        try {
            const res = await fetch(url, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(payload),
                signal: ctrl.signal
            });

            if (!res.ok) {
                const errText = await res.text();

                // 429: Key quota rate limit -> trigger 300s cooldown and immediately throw to rotate key
                if (res.status === 429) {
                    await cooldownKey(apiKeyObj.id, 300);
                    const rateLimitErr = new Error(`Gemini Transcribe (${passTag}) HTTP 429: ${errText}`);
                    rateLimitErr.rawOutput = errText;
                    rateLimitErr.status = 429;
                    throw rateLimitErr;
                }

                // 503 / 502 / 504 / 500: Temporary server/model capacity spikes -> retry on the spot with backoff
                if ([500, 502, 503, 504].includes(res.status)) {
                    const is503 = res.status === 503;
                    if (spotAttempt < maxSpotRetries) {
                        const delaySec = spotAttempt * 4;
                        console.warn(`⏳ [${passTag}] Model ${res.status} (${is503 ? 'High Demand Spike' : 'Server Error'}). On-the-spot retry ${spotAttempt}/${maxSpotRetries} in ${delaySec}s...`);
                        await sleep(delaySec * 1000);
                        continue;
                    }
                }

                const httpErr = new Error(`Gemini Transcribe (${passTag}) HTTP ${res.status}: ${errText}`);
                httpErr.rawOutput = errText;
                httpErr.status = res.status;
                throw httpErr;
            }

            const json = await res.json();
            const parts = json.candidates?.[0]?.content?.parts || [];

            if (!withTimestamps) {
                let fullText = '';
                for (const p of parts) {
                    if (p.text) fullText += p.text + ' ';
                    if (p.audioTranscription?.text) fullText += p.audioTranscription.text + ' ';
                }
                fullText = fullText.trim();
                if (!fullText) {
                    const emptyErr = new Error(`Gemini Transcribe Pass 1 returned empty text.`);
                    emptyErr.rawOutput = JSON.stringify(json);
                    throw emptyErr;
                }
                return { fullText, rawJson: json };
            }

            const rawWords = [];
            for (const p of parts) {
                if (Array.isArray(p.audioTranscription?.words)) {
                    rawWords.push(...p.audioTranscription.words);
                }
            }

            const words = rawWords.map(w => ({
                word: w.word || '',
                start: Number(parseFloat(w.startOffset || '0').toFixed(2)),
                end: Number(parseFloat(w.endOffset || '0').toFixed(2))
            }));

            if (words.length === 0) {
                const noWordsErr = new Error(`Gemini Transcribe Pass 2 returned empty words array.`);
                noWordsErr.rawOutput = JSON.stringify(json);
                throw noWordsErr;
            }

            return { words, rawJson: json };
        } catch (networkOrHttpErr) {
            const normalizedErr = (ctrl.signal.aborted && !networkOrHttpErr.status)
                ? new Error(`Gemini Transcribe (${passTag}) Timeout after ${transcribeTimeoutMs / 1000}s`)
                : networkOrHttpErr;
            lastErr = normalizedErr;
            if (normalizedErr.status === 429) throw normalizedErr;

            // Handle momentary socket resets/timeouts during fetch
            if (spotAttempt < maxSpotRetries && !normalizedErr.status) {
                const delaySec = spotAttempt * 4;
                console.warn(`🌐 [${passTag}] Network/timeout glitch (${normalizedErr.message}). On-the-spot retry ${spotAttempt}/${maxSpotRetries} in ${delaySec}s...`);
                await sleep(delaySec * 1000);
                continue;
            }
            throw normalizedErr;
        } finally {
            clearTimeout(timerId);
        }
    }
    throw lastErr;
}

async function runWithKeyRetry(label, taskFn, issuesLog, maxAttempts = 3) {
    let lastErr = null;
    for (let attempt = 1; attempt <= maxAttempts; attempt++) {
        const keyObj = await getLeasedGeminiKey();
        console.log(`🔑 [${label}] Leased API Key ID: #${keyObj.id} (Attempt ${attempt}/${maxAttempts})`);
        try {
            return await taskFn(keyObj);
        } catch (err) {
            lastErr = err;
            const errCode = err.status === 429 ? 'TRANSCRIBE_KEY_RATE_LIMITED'
                : (err.status === 503 ? 'TRANSCRIBE_MODEL_HIGH_DEMAND_503' : 'TRANSCRIBE_RETRY');
            issuesLog.push({
                severity: 'warning',
                code: errCode,
                message: `[${label}] Attempt ${attempt} with Key #${keyObj.id} failed: ${err.message}`
            });
            if (attempt < maxAttempts) {
                const rotateDelay = err.status === 503 ? 4000 : 1500;
                console.warn(`⚠️ [${label}] Attempt ${attempt} failed (${err.message}), rotating key in ${rotateDelay / 1000}s...`);
                await sleep(rotateDelay);
            }
        }
    }
    throw lastErr;
}

async function transcribeDualPassSurgical(mp3Base64, scriptWords, hardwareDuration) {
    const issues = [];

    // Pass 1: 3-Way Hedged Gemini Flash Race (Bilingual verbatim phrases + neighborhood hints)
    let pass1Tokens = [];
    let pass1FallbackUsed = false;
    let pass1Provider = 'script_raw (fallback)';
    try {
        console.log(`🔍 [Pass 1/3] Racing Gemini Flash 3.8/3.7/3.6/3.5 (Thinking: MEDIUM) for verbatim bilingual phrases...`);
        const raceWinner = await callFlashTranscriptRace(mp3Base64, hardwareDuration, issues);
        pass1Tokens = raceWinner.tokens;
        pass1Provider = `${raceWinner.model} (Key #${raceWinner.keyId})`;
        console.log(`📝 [Pass 1/3] ${pass1Provider} extracted ${pass1Tokens.length} verbatim tokens.`);
    } catch (p1Err) {
        pass1FallbackUsed = true;
        pass1Tokens = scriptWords.map(w => ({ word: w, flashStart: null, flashEnd: null }));
        issues.push({
            severity: 'warning',
            code: 'PASS1_FALLBACK_TO_SCRIPT',
            message: `Pass 1 Flash race failed (${p1Err.message}); fell back to script_raw tokens for surgical stitching.`
        });
        console.warn(`⚠️ [Pass 1/3] Flash race failed; falling back to script_raw (${pass1Tokens.length} words).`);
    }

    // Pass 2: Millisecond Acoustic Word Timestamps
    console.log(`⏱️ [Pass 2/3] Calling Gemini Transcribe 1 (Word Timestamps)...`);
    const pass2Res = await runWithKeyRetry('Pass2-Timestamps', (k) => callGeminiTranscribe(mp3Base64, k, true), issues);
    const pass2Tokens = pass2Res.words;
    console.log(`⏱️ [Pass 2/3] Extracted ${pass2Tokens.length} timestamped anchor tokens.`);

    // Pass 3: Surgical Gap-Only Stitching (Preserves Pass 2 transliterations, logs English equivalents)
    console.log(`🩺 [Pass 3/3] Reconciling Pass 1 & Pass 2 (preserving transliterations, filling genuine gaps)...`);
    const reconciled = reconcileDualPassTranscripts(pass1Tokens, pass2Tokens, scriptWords, hardwareDuration);
    const combinedIssues = [...issues, ...reconciled.issues];

    const lastWord = reconciled.finalWords[reconciled.finalWords.length - 1];
    const lastWordEnd = lastWord ? lastWord.end : 0;
    const finalDuration = Number((hardwareDuration > 0 ? Math.max(hardwareDuration, lastWordEnd) : lastWordEnd).toFixed(2));

    if (hardwareDuration > 0 && (hardwareDuration - lastWordEnd) > 5.0) {
        combinedIssues.push({
            severity: 'flagged',
            code: 'TRAILING_UNTRANSCRIBED_AUDIO',
            message: `Last transcribed word ends at ${lastWordEnd.toFixed(2)}s, leaving ${(hardwareDuration - lastWordEnd).toFixed(2)}s untranscribed before track end (${hardwareDuration}s).`
        });
    }

    // Sentry: Detect leading silence or >3.5s inter-word untranscribed dead zones
    const silenceGaps = [];
    if (reconciled.finalWords.length > 0 && reconciled.finalWords[0].start > 3.5) {
        const leadGap = Number(reconciled.finalWords[0].start.toFixed(2));
        silenceGaps.push({
            gap_sec: leadGap,
            between: `[Audio Start] (0.00s) -> "${reconciled.finalWords[0].word}" (${reconciled.finalWords[0].start}s)`
        });
        combinedIssues.push({
            severity: 'flagged',
            code: 'LEADING_SILENCE_GAP',
            message: `Detected ${leadGap}s untranscribed audio before first word "${reconciled.finalWords[0].word}".`
        });
    }
    for (let i = 0; i < reconciled.finalWords.length - 1; i++) {
        const curW = reconciled.finalWords[i];
        const nextW = reconciled.finalWords[i + 1];
        const gap = Number((nextW.start - curW.end).toFixed(2));
        if (gap > 3.5) {
            silenceGaps.push({
                gap_sec: gap,
                between: `"${curW.word}" (${curW.end}s) -> "${nextW.word}" (${nextW.start}s)`
            });
            combinedIssues.push({
                severity: 'flagged',
                code: 'UNTRANSCRIBED_SILENCE_GAP',
                message: `Detected ${gap}s dead-zone gap between "${curW.word}" (${curW.end}s) and "${nextW.word}" (${nextW.start}s) — possible double-dropped quote or long pause.`
            });
        }
    }

    return {
        duration: finalDuration,
        words: reconciled.finalWords,
        alignmentHints: reconciled.alignmentHints,
        stats: {
            pass1_provider: pass1Provider,
            pass1_word_count: pass1Tokens.length,
            pass2_word_count: pass2Tokens.length,
            reconciled_word_count: reconciled.finalWords.length,
            restored_count: reconciled.restoredCount,
            pass1_fallback_used: pass1FallbackUsed,
            transliterated_english_log: reconciled.transliteratedLog,
            restored_chunks_log: reconciled.restoredChunksLog,
            blocked_infeasible_chunks: reconciled.blockedChunks,
            silence_gaps: silenceGaps,
            issues: combinedIssues
        }
    };
}

function isEthiopicWord(word) {
    return /[\u1200-\u137F]/.test(word || '');
}

function buildScriptAlignmentMap(scriptWords, reconciledWords, alignmentHints = null) {
    const wordStrings = reconciledWords.map(w => w.word || '');
    const pairs = needlemanWunschAlign(scriptWords, wordStrings, alignmentHints);
    const scriptToReconciled = new Array(scriptWords.length).fill(null);
    let matchedCount = 0;

    for (const p of pairs) {
        if (p.aIdx !== null && p.bIdx !== null && p.type === 'match') {
            scriptToReconciled[p.aIdx] = p.bIdx;
            matchedCount++;
        }
    }

    // Sentry: Detect contiguous unmatched runs containing >= 6 Ethiopic words
    const droppedAmharicRuns = [];
    let spanStart = -1;
    let ethiopicInSpan = 0;

    const flushSpan = (endIdx) => {
        if (spanStart !== -1 && ethiopicInSpan >= 6) {
            droppedAmharicRuns.push({
                start_word_index: spanStart,
                end_word_index: endIdx,
                ethiopic_word_count: ethiopicInSpan,
                snippet: scriptWords.slice(spanStart, Math.min(endIdx + 1, spanStart + 10)).join(' ')
            });
        }
        spanStart = -1;
        ethiopicInSpan = 0;
    };

    for (let s = 0; s < scriptWords.length; s++) {
        if (scriptToReconciled[s] === null) {
            if (spanStart === -1) spanStart = s;
            if (isEthiopicWord(scriptWords[s])) ethiopicInSpan++;
        } else {
            flushSpan(s - 1);
        }
    }
    flushSpan(scriptWords.length - 1);

    const matchRate = scriptWords.length > 0 ? Number((matchedCount / scriptWords.length).toFixed(3)) : 1.0;
    return { scriptToReconciled, matchRate, droppedAmharicRuns };
}

function resolveScriptPositionTime(wordIndexBefore, wordIndexAfter, scriptWords, reconciledWords, scriptToReconciled, fallbackDuration, leadOffset) {
    if (!Array.isArray(reconciledWords) || reconciledWords.length === 0) {
        return { time: 0, distance: 0, ambiguous: true };
    }

    // Cue before any spoken word
    if (wordIndexBefore < 0 && wordIndexAfter <= 0) {
        return { time: 0, distance: 0, ambiguous: false };
    }

    // Cue at the very end of the script
    if (wordIndexAfter >= scriptWords.length) {
        for (let s = Math.min(wordIndexBefore, scriptWords.length - 1); s >= 0; s--) {
            if (scriptToReconciled[s] !== null) {
                const base = reconciledWords[scriptToReconciled[s]].end;
                return { time: Math.min(fallbackDuration, base), distance: wordIndexBefore - s, ambiguous: (wordIndexBefore - s) > 8 };
            }
        }
        return { time: fallbackDuration, distance: scriptWords.length, ambiguous: true };
    }

    // Prefer the acoustic onset of the next spoken word (wordIndexAfter)
    const targetIdx = Math.max(0, Math.min(scriptWords.length - 1, wordIndexAfter));
    if (scriptToReconciled[targetIdx] !== null) {
        const base = reconciledWords[scriptToReconciled[targetIdx]].start;
        return { time: Math.max(0, base - leadOffset), distance: 0, ambiguous: false };
    }

    // Interpolate proportionally between nearest matched left and right script words
    let leftS = -1;
    for (let s = targetIdx - 1; s >= 0; s--) {
        if (scriptToReconciled[s] !== null) {
            leftS = s;
            break;
        }
    }
    let rightS = -1;
    for (let s = targetIdx + 1; s < scriptWords.length; s++) {
        if (scriptToReconciled[s] !== null) {
            rightS = s;
            break;
        }
    }

    if (leftS !== -1 && rightS !== -1) {
        const leftTime = reconciledWords[scriptToReconciled[leftS]].end;
        const rightTime = reconciledWords[scriptToReconciled[rightS]].start;
        const gap = Math.max(0, rightTime - leftTime);

        let charsBefore = 0;
        let totalSpanChars = 0;
        for (let s = leftS + 1; s < rightS; s++) {
            const wLen = Math.max(2, cleanPunct(scriptWords[s]).length);
            if (s < targetIdx) charsBefore += wLen;
            totalSpanChars += wLen;
        }
        const ratio = totalSpanChars > 0 ? (charsBefore / totalSpanChars) : 0.5;
        const interp = leftTime + (gap * ratio);
        const minDist = Math.min(targetIdx - leftS, rightS - targetIdx);
        return { time: Math.max(0, interp - leadOffset), distance: minDist, ambiguous: minDist > 8 };
    }

    if (leftS !== -1) {
        const base = reconciledWords[scriptToReconciled[leftS]].end;
        return { time: Math.min(fallbackDuration, Math.max(0, base - leadOffset)), distance: targetIdx - leftS, ambiguous: (targetIdx - leftS) > 8 };
    }

    if (rightS !== -1) {
        const base = reconciledWords[scriptToReconciled[rightS]].start;
        return { time: Math.max(0, base - leadOffset), distance: rightS - targetIdx, ambiguous: (rightS - targetIdx) > 8 };
    }

    return { time: fallbackDuration, distance: scriptWords.length, ambiguous: true };
}

function resolvePrevWordEndTime(wordIndexBefore, scriptWords, reconciledWords, scriptToReconciled) {
    if (!Array.isArray(reconciledWords) || reconciledWords.length === 0) return null;
    for (let s = Math.min(wordIndexBefore, scriptWords.length - 1); s >= 0; s--) {
        if (scriptToReconciled[s] !== null) {
            return reconciledWords[scriptToReconciled[s]].end;
        }
    }
    return null;
}

function alignVisualCuesWithDP(visualCues, scriptWords, reconciledWords, scriptToReconciled, fallbackDuration) {
    const monotonicClamps = [];
    const lowConfidenceCues = [];
    const timeline = [];

    for (let i = 0; i < visualCues.length; i++) {
        const cue = visualCues[i];
        const isQuiz = cue.type === 'quiz' || cue.type === 'interactive_quiz' || cue.type === 'math_checkpoint';
        const leadOffset = isQuiz ? 0 : VISUAL_LEAD_OFFSET;

        const resolved = resolveScriptPositionTime(
            cue.wordIndexBefore,
            cue.wordIndexAfter,
            scriptWords,
            reconciledWords,
            scriptToReconciled,
            fallbackDuration,
            leadOffset
        );

        let rawTime = resolved.time;

        // Zero-clipping quiz gate: give trailing syllables & audio buffers full breathing room inside the pause
        if (isQuiz && cue.wordIndexBefore >= 0) {
            const exactPrevIdx = cue.wordIndexBefore < scriptToReconciled.length
                ? scriptToReconciled[cue.wordIndexBefore]
                : null;
            const exactPrevEnd = exactPrevIdx !== null ? reconciledWords[exactPrevIdx].end : null;

            if (exactPrevEnd !== null) {
                if (cue.wordIndexAfter >= scriptWords.length) {
                    rawTime = Math.min(Math.max(0, fallbackDuration - 0.08), exactPrevEnd + 0.45);
                } else if (rawTime > exactPrevEnd) {
                    const pauseSpan = rawTime - exactPrevEnd;
                    if (pauseSpan > 0.25) {
                        rawTime = Math.min(rawTime - 0.12, exactPrevEnd + Math.max(0.35, pauseSpan * 0.65));
                    } else {
                        rawTime = exactPrevEnd + (pauseSpan * 0.75);
                    }
                } else {
                    rawTime = Math.min(fallbackDuration, exactPrevEnd + 0.22);
                }
            } else if (cue.wordIndexAfter < scriptWords.length) {
                // If exact preceding word wasn't matched, anchor just before post-quiz speech starts instead of walking backwards
                rawTime = Math.max(0, rawTime - 0.15);
            }
        }

        let cueTime = Number(Math.min(fallbackDuration, Math.max(0, rawTime)).toFixed(2));

        if (resolved.ambiguous) {
            lowConfidenceCues.push({
                cue_index: i,
                type: cue.type,
                target: cue.target.slice(0, 60),
                nearest_anchor_word_distance: resolved.distance,
                resolved_time: cueTime
            });
        }

        // Strict monotonic order preservation — never allow cues to leapfrog out of script order
        if (timeline.length > 0 && cueTime < timeline[timeline.length - 1].time) {
            const prevTime = timeline[timeline.length - 1].time;
            monotonicClamps.push({
                cue_index: i,
                type: cue.type,
                target: cue.target.slice(0, 60),
                raw_time: cueTime,
                clamped_to: prevTime
            });
            cueTime = prevTime;
        }

        timeline.push({
            time: cueTime,
            type: cue.type,
            target: cue.target
        });
    }

    return { timeline, monotonicClamps, lowConfidenceCues };
}

function auditCueOrchestration(timeline, options = {}) {
    const isMicro = Boolean(options.isMicro);
    const issues = [];
    let hasDiagram = false;
    let lastQuizTime = null;
    let lastZoomTime = null;

    for (let i = 0; i < timeline.length; i++) {
        const c = timeline[i];

        if (c.type === 'show_diagram' || (isMicro && c.type === 'show_image')) hasDiagram = true;
        if (['clear_diagram', 'diagram:clear', 'hide_diagram', 'clear_stage', 'show_html', 'show_ext_image', 'clear_all', 'reset_stage', 'card', 'intro', 'summary'].includes(c.type)) {
            hasDiagram = false;
            lastZoomTime = null;
        }
        if (c.type === 'sub_section' || c.type === 'section') {
            hasDiagram = false;
            lastZoomTime = null;
            lastQuizTime = null; // Reset quiz gate for new subsection/section
        }
        if (c.type === 'zoom' || c.type === 'focus' || c.type === 'spotlight' || c.type === 'overview' || c.type === 'zoom_reset') {
            if (!hasDiagram) {
                issues.push({
                    severity: 'flagged',
                    code: 'ORPHAN_ZOOM_BEFORE_DIAGRAM',
                    message: `Camera cue ${c.type}:${c.target} at ${c.time}s fired before any show_diagram cue.`
                });
            }
            if (lastZoomTime !== null) {
                const delta = Number((c.time - lastZoomTime).toFixed(2));
                if (delta > 0 && delta < 1.0) {
                    issues.push({
                        severity: 'warning',
                        code: 'RAPID_CAMERA_FLICKER',
                        message: `Camera cue ${c.type}:${c.target} at ${c.time}s fired only ${delta}s after previous zoom (650ms pan may flicker).`
                    });
                }
            }
            lastZoomTime = c.time;
        }

        if (c.type === 'quiz' || c.type === 'interactive_quiz') {
            lastQuizTime = c.time;
            let jsonStr = c.target;
            const m = c.target.match(/^(mc|tf):([\s\S]*)$/i);
            if (m) jsonStr = m[2].trim();
            try {
                JSON.parse(jsonStr.replace(/[\r\n\t]+/g, ' '));
            } catch (e) {
                issues.push({
                    severity: 'flagged',
                    code: 'INVALID_QUIZ_JSON',
                    message: `Quiz cue at ${c.time}s contains invalid JSON: ${e.message}`
                });
            }
        }

        if (c.type === 'card' || c.type === 'summary' || c.type === 'intro') {
            const isSummary = c.type === 'summary' || /^summary:/i.test(c.target);
            if (isSummary && lastQuizTime !== null && c.time >= lastQuizTime) {
                issues.push({
                    severity: 'flagged',
                    code: 'SUMMARY_AFTER_OR_AT_QUIZ',
                    message: `Summary card at ${c.time}s landed at/after quiz at ${lastQuizTime}s.`
                });
            }
        }

        if (i > 0) {
            const prev = timeline[i - 1];
            if (prev.type === 'show_image' && c.type === 'clear_image' && Math.abs(c.time - prev.time) < 0.05) {
                issues.push({
                    severity: 'warning',
                    code: 'IMAGE_CLEAR_COLLISION',
                    message: `show_image and clear_image collided at ${c.time}s.`
                });
            }
        }
    }

    return issues;
}

function ensureBlockArrayLocal(raw) {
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
}

async function auditDatabaseReferences(lesson, timeline) {
    const issues = [];
    const missingAssets = [];
    const missingSvgNodes = [];
    const highlightMismatches = [];

    const codeWithSpace = (lesson.course_code || '').trim().replace(/_/g, ' ');
    const codeWithUnderscore = codeWithSpace.replace(/\s+/g, '_');

    // 1. Verify course_visual_assets & SVG data-nodes
    const assetMap = {};
    const assetNodesMap = {};
    if (codeWithSpace) {
        try {
            const { data: assets, error: assetErr } = await supabase
                .from('course_visual_assets')
                .select('id, asset_type, content_payload, image_url')
                .or(`course_code.eq."${codeWithSpace}",course_code.eq."${codeWithUnderscore}"`);

            if (assetErr) {
                issues.push({
                    severity: 'warning',
                    code: 'DB_ASSET_VERIFY_SKIPPED',
                    message: `Could not query course_visual_assets: ${assetErr.message}`
                });
            } else if (Array.isArray(assets)) {
                for (const a of assets) {
                    assetMap[a.id] = a;
                    if (a.content_payload) {
                        const nodes = new Set();
                        for (const m of a.content_payload.matchAll(/data-node=["']([^"']+)["']/g)) {
                            nodes.add(m[1]);
                        }
                        assetNodesMap[a.id] = nodes;
                    }
                }

                let activeDiagramId = null;
                for (const c of timeline) {
                    if (['clear_diagram', 'diagram:clear', 'hide_diagram', 'sub_section', 'section', 'clear_all', 'reset_stage', 'card', 'intro', 'summary'].includes(c.type)) {
                        activeDiagramId = null;
                        continue;
                    }
                    if (c.type === 'show_diagram') {
                        let assetId = (c.target || '').trim();
                        let inlineNode = null;
                        if (assetId && !assetMap[assetId]) {
                            if (assetId.includes(':')) {
                                [assetId, inlineNode] = assetId.split(':');
                            } else if (assetId.includes('#')) {
                                [assetId, inlineNode] = assetId.split('#');
                            }
                        }

                        if (!assetMap[assetId]) {
                            missingAssets.push({ time: c.time, type: 'diagram', target: c.target });
                            issues.push({
                                severity: 'flagged',
                                code: 'MISSING_VISUAL_ASSET',
                                message: `Diagram asset "${c.target}" (at ${c.time}s) was not found in course_visual_assets for "${codeWithSpace}".`
                            });
                            activeDiagramId = null;
                        } else {
                            activeDiagramId = assetId;
                            if (inlineNode && assetNodesMap[assetId] && !assetNodesMap[assetId].has(inlineNode)) {
                                missingSvgNodes.push({ time: c.time, diagram: assetId, node: inlineNode });
                                issues.push({
                                    severity: 'flagged',
                                    code: 'MISSING_SVG_NODE',
                                    message: `SVG node "${inlineNode}" (at ${c.time}s) does not exist in diagram "${assetId}".`
                                });
                            }
                        }
                    } else if (c.type === 'show_image') {
                        const target = (c.target || '').trim();
                        if (target && !/^https?:\/\//i.test(target)) {
                            const imgAsset = assetMap[target];
                            if (!imgAsset || !imgAsset.image_url) {
                                missingAssets.push({ time: c.time, type: 'image', target });
                                issues.push({
                                    severity: 'flagged',
                                    code: 'MISSING_IMAGE_ASSET',
                                    message: `Image asset "${target}" (at ${c.time}s) was not found (or lacks image_url) in course_visual_assets.`
                                });
                            }
                        }
                    } else if (c.type === 'zoom' || c.type === 'focus' || c.type === 'spotlight') {
                        const nodeSlug = (c.target || '').trim();
                        if (nodeSlug && nodeSlug !== 'overview' && nodeSlug !== 'reset' && activeDiagramId) {
                            const diag = assetMap[activeDiagramId];
                            const nodesSet = assetNodesMap[activeDiagramId];
                            if (diag?.asset_type === 'diagram_svg' && nodesSet && !nodesSet.has(nodeSlug)) {
                                missingSvgNodes.push({ time: c.time, diagram: activeDiagramId, node: nodeSlug });
                                issues.push({
                                    severity: 'flagged',
                                    code: 'MISSING_SVG_NODE',
                                    message: `Camera node "${nodeSlug}" (at ${c.time}s) was not found in SVG "${activeDiagramId}".`
                                });
                            }
                        }
                    }
                }
            }
        } catch (e) {
            issues.push({
                severity: 'warning',
                code: 'DB_ASSET_VERIFY_SKIPPED',
                message: `Asset audit threw exception: ${e.message}`
            });
        }
    }

    // 2. Verify textbook pages & highlight phrase matches via get_book_page_blocks RPC
    const pageCueTypes = new Set(['page_block', 'show_page', 'page', 'highlight', 'block', 'anchor_block']);
    const pagesToCheck = new Set();
    const highlightChecks = [];

    for (const c of timeline) {
        if (!pageCueTypes.has(c.type)) continue;
        const parts = String(c.target || '').trim().split(':');
        const pNum = parseInt(parts[0], 10);
        if (isNaN(pNum)) continue;
        pagesToCheck.add(pNum);

        if (parts.length >= 2) {
            let blockIdx = 0;
            let phrase = null;
            if (parts.length === 2) {
                const b = parseInt(parts[1], 10);
                if (!isNaN(b)) blockIdx = b;
                else phrase = parts.slice(1).join(':').trim();
            } else {
                const b = parseInt(parts[1], 10);
                blockIdx = isNaN(b) ? 0 : b;
                const rawSent = parts.slice(2).join(':').trim();
                const sNum = parseInt(rawSent, 10);
                if (isNaN(sNum) || String(sNum) !== rawSent) phrase = rawSent;
            }
            if (phrase) {
                highlightChecks.push({ time: c.time, page: pNum, blockIdx, phrase });
            }
        }
    }

    if (pagesToCheck.size > 0 && lesson.book_id) {
        try {
            const { data: batchPages, error: pagesErr } = await supabase.rpc('get_book_page_blocks', {
                p_book_id: lesson.book_id,
                p_course_code: lesson.course_code,
                p_page_numbers: Array.from(pagesToCheck)
            });

            if (pagesErr) {
                issues.push({
                    severity: 'warning',
                    code: 'DB_PAGE_VERIFY_SKIPPED',
                    message: `Could not verify textbook pages via RPC: ${pagesErr.message}`
                });
            } else {
                const pageBlocksMap = {};
                if (Array.isArray(batchPages)) {
                    for (const p of batchPages) {
                        pageBlocksMap[p.page_number] = ensureBlockArrayLocal(p.content_json);
                    }
                }

                for (const pNum of pagesToCheck) {
                    if (!pageBlocksMap[pNum] || pageBlocksMap[pNum].length === 0) {
                        issues.push({
                            severity: 'flagged',
                            code: 'MISSING_TEXTBOOK_PAGE',
                            message: `Referenced textbook page ${pNum} returned 0 blocks from get_book_page_blocks.`
                        });
                    }
                }

                const normalizeQ = (s) => String(s || '')
                    .replace(/[\u201C\u201D]/g, '"')
                    .replace(/[\u2018\u2019]/g, "'")
                    .replace(/[\u2013\u2014]/g, '-')
                    .replace(/\u00A0/g, ' ')
                    .replace(/<[^>]+>/g, ' ')
                    .replace(/\s+/g, ' ')
                    .trim()
                    .toLowerCase();

                for (const hc of highlightChecks) {
                    const blocks = pageBlocksMap[hc.page];
                    if (!blocks || blocks.length === 0) continue;
                    const lowerPhrase = hc.phrase.toLowerCase();
                    const normPhrase = normalizeQ(hc.phrase);
                    const found = blocks.some(b => {
                        const text = typeof b?.body === 'string'
                            ? b.body
                            : (Array.isArray(b?.items) ? b.items.map(it => typeof it === 'string' ? it : (it?.text || '')).join(' ') : '');
                        return text.toLowerCase().includes(lowerPhrase) || normalizeQ(text).includes(normPhrase);
                    });
                    if (!found) {
                        highlightMismatches.push(hc);
                        issues.push({
                            severity: 'flagged',
                            code: 'HIGHLIGHT_PHRASE_MISMATCH',
                            message: `Highlight phrase at ${hc.time}s on page ${hc.page} did not match any block text: "${hc.phrase.slice(0, 70)}..."`
                        });
                    }
                }
            }
        } catch (e) {
            issues.push({
                severity: 'warning',
                code: 'DB_PAGE_VERIFY_SKIPPED',
                message: `Page/highlight audit threw exception: ${e.message}`
            });
        }
    }

    return { issues, missingAssets, missingSvgNodes, highlightMismatches };
}

function collectMathLessonIds(lessonJson) {
    const stepIds = new Set();
    const branchIds = new Set();
    const tokenIds = new Set();

    const walkTokens = (tokens) => {
        if (!Array.isArray(tokens)) return;
        for (const t of tokens) {
            if (!t || typeof t !== 'object') continue;
            if (t.id) tokenIds.add(String(t.id));
            if (Array.isArray(t.items)) walkTokens(t.items);
            if (Array.isArray(t.inner)) walkTokens(t.inner);
            if (Array.isArray(t.num)) walkTokens(t.num);
            if (Array.isArray(t.den)) walkTokens(t.den);
            if (Array.isArray(t.lower)) walkTokens(t.lower);
            if (Array.isArray(t.upper)) walkTokens(t.upper);
            if (Array.isArray(t.headers)) walkTokens(t.headers);
            if (Array.isArray(t.points)) walkTokens(t.points);
            if (Array.isArray(t.divisor)) walkTokens(t.divisor);
            if (Array.isArray(t.dividend)) walkTokens(t.dividend);
            if (Array.isArray(t.quotient)) walkTokens(t.quotient);
            if (Array.isArray(t.conclusion)) walkTokens(t.conclusion);
            if (Array.isArray(t.steps)) t.steps.forEach(s => walkTokens(s));
            if (Array.isArray(t.premises)) t.premises.forEach(p => walkTokens(p));
            if (Array.isArray(t.asymptotes)) walkTokens(t.asymptotes);
            if (Array.isArray(t.areas)) walkTokens(t.areas);
            if (Array.isArray(t.curves)) walkTokens(t.curves);
            if (Array.isArray(t.intervals)) walkTokens(t.intervals);
            if (Array.isArray(t.regions)) walkTokens(t.regions);
            if (Array.isArray(t.shapes)) walkTokens(t.shapes);
            if (Array.isArray(t.shade)) walkTokens(t.shade);
            if (Array.isArray(t.conics)) walkTokens(t.conics);
            if (Array.isArray(t.segments)) walkTokens(t.segments);
            if (Array.isArray(t.rows)) {
                for (const row of t.rows) {
                    if (Array.isArray(row)) {
                        row.forEach(cell => {
                            if (Array.isArray(cell)) walkTokens(cell);
                            else if (cell && typeof cell === 'object') walkTokens([cell]);
                        });
                    } else if (row && typeof row === 'object') {
                        if (Array.isArray(row.marks)) walkTokens(row.marks);
                        if (Array.isArray(row.cuts)) walkTokens(row.cuts);
                        if (Array.isArray(row.label)) walkTokens(row.label);
                    }
                }
            }
        }
    };

    const walkBeats = (beats) => {
        if (!Array.isArray(beats)) return;
        for (const b of beats) {
            if (!b || typeof b !== 'object') continue;
            if (b.id) stepIds.add(String(b.id));
            if (b.detail && typeof b.detail === 'object') {
                if (b.detail.id) branchIds.add(String(b.detail.id));
                walkBeats(b.detail.beats);
            }
            if (Array.isArray(b.frames)) {
                for (const f of b.frames) {
                    if (!f || typeof f !== 'object') continue;
                    if (f.id) stepIds.add(String(f.id));
                    if (f.detail && typeof f.detail === 'object') {
                        if (f.detail.id) branchIds.add(String(f.detail.id));
                        walkBeats(f.detail.beats);
                    }
                    walkTokens(f.tokens);
                }
            } else {
                walkTokens(b.tokens);
            }
        }
    };

    if (lessonJson && typeof lessonJson === 'object') {
        walkBeats(lessonJson.beats);
    }
    return { stepIds, branchIds, tokenIds };
}

function auditMathCueReferences(lesson, timeline) {
    const issues = [];
    const { stepIds, branchIds, tokenIds } = collectMathLessonIds(lesson.lesson_json);

    for (const c of timeline) {
        const target = String(c.target || '').trim();
        if (c.type === 'math_step' || c.type === 'math_checkpoint') {
            if (target && !stepIds.has(target)) {
                issues.push({
                    severity: 'flagged',
                    code: 'MISSING_MATH_STEP_ID',
                    message: `Cue [[cue:${c.type}:${target}]] at ${c.time}s does not match any step/frame ID in lesson_json.`
                });
            }
        } else if (c.type === 'math_branch') {
            if (target && !branchIds.has(target)) {
                issues.push({
                    severity: 'flagged',
                    code: 'MISSING_MATH_BRANCH_ID',
                    message: `Cue [[cue:math_branch:${target}]] at ${c.time}s does not match any detail branch ID in lesson_json.`
                });
            }
        } else if (c.type === 'math_write' || c.type === 'math_highlight') {
            const ids = target.split(',').map(s => s.trim()).filter(Boolean);
            for (const tid of ids) {
                if (c.type === 'math_highlight' && (tid === 'clear' || tid === 'none')) continue;
                if (!tokenIds.has(tid)) {
                    issues.push({
                        severity: 'flagged',
                        code: 'MISSING_MATH_TOKEN_ID',
                        message: `Cue [[cue:${c.type}:${target}]] at ${c.time}s references unknown token ID "${tid}".`
                    });
                }
            }
        }
    }

    return { issues, missingAssets: [], missingSvgNodes: [], highlightMismatches: [] };
}
function auditMicroLessonCueReferences(lesson, timeline) {
    const issues = [];
    const missingAssets = [];
    const missingSvgNodes = [];

    const cleanBase = (s) => String(s || '').trim().replace(/\.(png|jpg|jpeg|webp|gif)$/i, '').toLowerCase();
    const boundsMap = new Map();
    const boundsImages = Array.isArray(lesson.bounds_manifest?.images) ? lesson.bounds_manifest.images : [];
    for (const im of boundsImages) {
        const base = cleanBase(im.filename || im.archive_file);
        if (!base) continue;
        boundsMap.set(base, new Set((im.nodes || []).map(n => String(n.id))));
    }

    const htmlIds = new Set();
    const htmlStepsMap = new Map();
    if (Array.isArray(lesson.html_assets)) {
        for (const h of lesson.html_assets) {
            if (h?.id) {
                const hid = String(h.id).trim();
                htmlIds.add(hid);
                const stepSet = new Set();
                if (Array.isArray(h.steps)) h.steps.forEach(s => { if (s) stepSet.add(String(s).trim()); });
                if (typeof h.html === 'string') {
                    for (const sm of h.html.matchAll(/data-step=["']([^"']+)["']/g)) {
                        stepSet.add(String(sm[1]).trim());
                    }
                }
                htmlStepsMap.set(hid, stepSet);
            }
        }
    }

    const extIds = new Set();
    if (Array.isArray(lesson.external_image_requests)) {
        for (const e of lesson.external_image_requests) {
            if (e?.id) extIds.add(String(e.id).trim());
        }
    }

    let activeImgBase = null;
    let activeHtmlId = null;
    for (const c of timeline) {
        const target = String(c.target || '').trim();
        if (c.type === 'show_image') {
            activeHtmlId = null;
            const b = cleanBase(target);
            if (!boundsMap.has(b)) {
                missingAssets.push({ time: c.time, type: 'image', target });
                issues.push({ severity: 'flagged', code: 'MISSING_MICRO_IMAGE', message: `Image "${target}" at ${c.time}s not found in bounds_manifest.` });
                activeImgBase = null;
            } else {
                activeImgBase = b;
            }
        } else if (c.type === 'zoom' || c.type === 'focus' || c.type === 'spotlight') {
            if (target && target !== 'overview' && target !== 'reset') {
                if (!activeImgBase) {
                    issues.push({ severity: 'flagged', code: 'ORPHAN_ZOOM_NO_IMAGE', message: `Zoom "${target}" at ${c.time}s fired without an active show_image.` });
                } else if (!boundsMap.get(activeImgBase)?.has(target)) {
                    missingSvgNodes.push({ time: c.time, image: activeImgBase, node: target });
                    issues.push({ severity: 'flagged', code: 'MISSING_BOUND_NODE', message: `Bound node "${target}" at ${c.time}s not found in image "${activeImgBase}".` });
                }
            }
        } else if (c.type === 'show_html') {
            activeImgBase = null;
            if (!htmlIds.has(target)) {
                activeHtmlId = null;
                missingAssets.push({ time: c.time, type: 'html', target });
                issues.push({ severity: 'flagged', code: 'MISSING_HTML_ASSET', message: `HTML scene "${target}" at ${c.time}s not found in html_assets.` });
            } else {
                activeHtmlId = target;
            }
        } else if (c.type === 'html_step') {
            if (!activeHtmlId) {
                issues.push({ severity: 'flagged', code: 'ORPHAN_HTML_STEP', message: `html_step "${target}" at ${c.time}s fired with no active show_html.` });
            } else if (!htmlStepsMap.get(activeHtmlId)?.has(target)) {
                issues.push({ severity: 'flagged', code: 'MISSING_HTML_STEP_NODE', message: `html_step "${target}" at ${c.time}s not found in HTML scene "${activeHtmlId}".` });
            }
        } else if (c.type === 'show_ext_image') {
            activeImgBase = null;
            activeHtmlId = null;
            if (!extIds.has(target)) {
                missingAssets.push({ time: c.time, type: 'ext_image', target });
                issues.push({ severity: 'flagged', code: 'MISSING_EXT_IMAGE_REQUEST', message: `External image "${target}" at ${c.time}s not found in external_image_requests.` });
            }
        } else if (['clear_stage', 'clear_all', 'reset_stage', 'sub_section', 'section'].includes(c.type)) {
            activeImgBase = null;
            activeHtmlId = null;
        }
    }

    return { issues, missingAssets, missingSvgNodes, highlightMismatches: [] };
}
function buildSectionsManifestWithDP(sectionCues, scriptWords, reconciledWords, scriptToReconciled, totalDuration, defaultLesson) {
    if (!Array.isArray(sectionCues) || sectionCues.length === 0) {
        const fallbackTag = (defaultLesson.section_title || '').match(/^([0-9]+(?:\.[0-9]+)*)/)?.[1] || '1.1';
        return [{
            section_tag: fallbackTag,
            title: defaultLesson.section_title || 'Core Lecture',
            start_time: 0,
            end_time: Number(Number(totalDuration).toFixed(2)),
            duration: Number(Number(totalDuration).toFixed(2))
        }];
    }

    const timedSections = [];
    for (const c of sectionCues) {
        const res = resolveScriptPositionTime(
            c.wordIndexBefore,
            c.wordIndexAfter,
            scriptWords,
            reconciledWords,
            scriptToReconciled,
            totalDuration,
            0
        );
        let startTime = Number(Math.min(totalDuration, Math.max(0, res.time)).toFixed(2));
        if (timedSections.length > 0 && startTime < timedSections[timedSections.length - 1].startTime) {
            startTime = timedSections[timedSections.length - 1].startTime;
        }
        timedSections.push({
            tag: c.tag,
            title: c.title,
            startTime
        });
    }

    return timedSections.map((sec, idx) => {
        const nextSec = timedSections[idx + 1];
        const endTime = nextSec ? nextSec.startTime : Number(Number(totalDuration).toFixed(2));
        const span = Math.max(0, endTime - sec.startTime);
        return {
            section_tag: sec.tag,
            title: sec.title,
            start_time: sec.startTime,
            end_time: endTime,
            duration: Number(span.toFixed(2))
        };
    });
}

async function processAlignment(lesson) {
    const lessonDisplayTitle = lesson.chapter_title
        ? `${lesson.chapter_title} -> ${lesson.section_title}`
        : (lesson.title || 'Math Lesson');
    console.log(`\n======================================================`);
    console.log(`⏱️ [Acoustic Alignment | ${TARGET_TABLE}] [${lesson.course_code}] ${lessonDisplayTitle} (ID: ${lesson.id})`);
    console.log(`======================================================`);

    const tempDir = path.join(process.cwd(), 'temp_audio');
    if (!fs.existsSync(tempDir)) fs.mkdirSync(tempDir, { recursive: true });

    const finalMp3File = path.join(tempDir, `${lesson.id}_final.mp3`);

    const sanitizedFolder = isMathTable
        ? 'math'
        : (lesson.course_code || 'misc')
            .toLowerCase()
            .trim()
            .replace(/\s+/g, '_')
            .replace(/[^a-z0-9_\-]/g, '');
    const storagePath = `${sanitizedFolder}/${lesson.id}.mp3`;

    try {
        const { scriptWords, visualCues, sectionCues } = parseScriptCues(lesson.script_raw);
        console.log(`🎯 Cues detected: ${visualCues.length} visual/camera/bullet events | ${sectionCues.length} section markers | Script words: ${scriptWords.length}`);

        const releaseTag = `audio-${sanitizedFolder}`;
        let audioBuffer = null;

        if (lesson.audio_url && !lesson.audio_url.includes('supabase.co')) {
            console.log(`📥 Downloading audio asset from Gateway/CDN: ${lesson.audio_url}`);
            try {
                const dlRes = await fetch(lesson.audio_url);
                if (dlRes.ok) {
                    audioBuffer = Buffer.from(await dlRes.arrayBuffer());
                } else {
                    console.warn(`⚠️ Gateway fetch returned HTTP ${dlRes.status}, trying gh release download...`);
                }
            } catch (fetchErr) {
                console.warn(`⚠️ Gateway fetch failed (${fetchErr.message}), trying gh release download...`);
            }

            if (!audioBuffer) {
                try {
                    execSync(`gh release download "${releaseTag}" -p "${lesson.id}.mp3" -O "${finalMp3File}" --clobber`, { stdio: 'pipe' });
                    audioBuffer = fs.readFileSync(finalMp3File);
                } catch (ghErr) {
                    console.warn(`⚠️ gh release download fallback failed: ${ghErr.message}`);
                }
            }
        }

        if (!audioBuffer) {
            console.log(`📥 Downloading audio asset from Supabase storage: ${storagePath}`);
            const { data: dlBlob, error: dlErr } = await supabase.storage
                .from('book-audio-lectures')
                .download(storagePath);

            if (dlErr || !dlBlob) {
                throw new Error(`Audio asset not found on CDN or bucket. Run synthesis workflow first: ${dlErr?.message}`);
            }
            audioBuffer = Buffer.from(await dlBlob.arrayBuffer());
        }

        fs.writeFileSync(finalMp3File, audioBuffer);

        const trueDuration = getAudioDurationSeconds(finalMp3File);
        console.log(`⏱️ Verified hardware duration: ${trueDuration}s`);

        const mp3Bytes = fs.readFileSync(finalMp3File);
        const mp3Base64 = mp3Bytes.toString('base64');

        const result = await transcribeDualPassSurgical(mp3Base64, scriptWords, trueDuration);
        const words = result.words;
        const finalDuration = result.duration;
        console.log(`⏱️ Final Acoustic Duration: ${finalDuration}s | Reconciled Words: ${words.length} (Restored: ${result.stats.restored_count}, Blocked Gaps: ${result.stats.blocked_infeasible_chunks.length})`);

        const { scriptToReconciled, matchRate, droppedAmharicRuns } = buildScriptAlignmentMap(scriptWords, words, result.alignmentHints);
        console.log(`🧬 Script ↔ Reconciled Transcript DP Match Rate: ${(matchRate * 100).toFixed(1)}% | Dropped Amharic Runs: ${droppedAmharicRuns.length}`);

        const { timeline: visualTimeline, monotonicClamps, lowConfidenceCues } = alignVisualCuesWithDP(
            visualCues,
            scriptWords,
            words,
            scriptToReconciled,
            finalDuration
        );
        const sectionsManifest = buildSectionsManifestWithDP(
            sectionCues,
            scriptWords,
            words,
            scriptToReconciled,
            finalDuration,
            lesson
        );

        // Inject bundled sub_section markers into cue_timeline so stage/notes reset cleanly during playback & seeking
        const subSectionEvents = sectionCues
            .map((sc, idx) => ({ sc, sec: sectionsManifest[idx] }))
            .filter(item => item.sc.isSubSection && item.sec)
            .map(item => ({
                time: item.sec.start_time,
                type: 'sub_section',
                target: item.sec.section_tag || item.sec.title
            }));

        if (subSectionEvents.length > 0) {
            visualTimeline.push(...subSectionEvents);
            visualTimeline.sort((a, b) => a.time - b.time);
        }

        console.log(`🎯 Aligned Events: ${visualTimeline.length} | Sections in Manifest: ${sectionsManifest.length}`);

        const orchestrationIssues = isMathTable ? [] : auditCueOrchestration(visualTimeline, { isMicro: isMicroTable });
        const dbAudit = isMathTable
            ? auditMathCueReferences(lesson, visualTimeline)
            : (isMicroTable
                ? auditMicroLessonCueReferences(lesson, visualTimeline)
                : await auditDatabaseReferences(lesson, visualTimeline));
        const allAlignmentIssues = [...result.stats.issues, ...orchestrationIssues, ...dbAudit.issues];

        for (const run of droppedAmharicRuns) {
            allAlignmentIssues.push({
                severity: 'flagged',
                code: 'DROPPED_AMHARIC_RUN',
                message: `${run.ethiopic_word_count} contiguous Amharic words in script_raw went unmatched around index ${run.start_word_index}: "${run.snippet}..."`
            });
        }

        if (matchRate < 0.65) {
            allAlignmentIssues.push({
                severity: 'flagged',
                code: 'LOW_SCRIPT_ALIGNMENT_CONFIDENCE',
                message: `Script-to-transcript DP match rate is only ${(matchRate * 100).toFixed(1)}% (< 65%).`
            });
        }
        if (lowConfidenceCues.length > 0) {
            allAlignmentIssues.push({
                severity: 'warning',
                code: 'AMBIGUOUS_CUE_ANCHORS',
                message: `${lowConfidenceCues.length} cue(s) fell back to distant interpolated anchors (> 8 words away).`
            });
        }
        if (monotonicClamps.length > 0) {
            allAlignmentIssues.push({
                severity: 'warning',
                code: 'MONOTONIC_CLAMPS_APPLIED',
                message: `${monotonicClamps.length} cue(s) were clamped forward to preserve script sequence.`
            });
        }

        const existingSanity = (lesson.sanity_check && typeof lesson.sanity_check === 'object') ? lesson.sanity_check : {};
        const synthNotes = Array.isArray(existingSanity.synthesis?.notes) ? existingSanity.synthesis.notes : [];
        const combinedNotes = [...synthNotes, ...allAlignmentIssues];
        const overallStatus = combinedNotes.some(n => n.severity === 'flagged')
            ? 'flagged'
            : (combinedNotes.some(n => n.severity === 'warning') ? 'warning' : 'clean');

        const mergedSanity = {
            ...existingSanity,
            overall_status: overallStatus,
            checked_at: new Date().toISOString(),
            alignment: {
                pass1_provider: result.stats.pass1_provider,
                pass1_word_count: result.stats.pass1_word_count,
                pass2_word_count: result.stats.pass2_word_count,
                reconciled_word_count: result.stats.reconciled_word_count,
                restored_count: result.stats.restored_count,
                pass1_fallback_used: result.stats.pass1_fallback_used,
                script_dp_match_rate: matchRate,
                transliterated_english_log: result.stats.transliterated_english_log,
                restored_chunks_log: result.stats.restored_chunks_log,
                blocked_infeasible_chunks: result.stats.blocked_infeasible_chunks,
                silence_gaps: result.stats.silence_gaps,
                dropped_amharic_runs: droppedAmharicRuns,
                missing_assets: dbAudit.missingAssets,
                missing_svg_nodes: dbAudit.missingSvgNodes,
                highlight_mismatches: dbAudit.highlightMismatches,
                monotonic_clamps: monotonicClamps,
                low_confidence_cues: lowConfidenceCues,
                issues: allAlignmentIssues
            }
        };

        console.log(`🛡️ Sanity Audit Status: ${overallStatus.toUpperCase()} (${allAlignmentIssues.length} alignment issue(s))`);

        const commitPayload = {
            duration_seconds: finalDuration,
            cue_timeline: visualTimeline,
            ...(isMathTable ? {} : { sections_manifest: sectionsManifest }),
            word_timestamps: words,
            sanity_check: mergedSanity,
            status: 'ready',
            error_message: null,
            updated_at: new Date().toISOString()
        };

        let { error: dbError } = await supabase
            .from(TARGET_TABLE)
            .update(commitPayload)
            .eq('id', lesson.id);

        if (dbError && dbError.message && dbError.message.includes('sanity_check')) {
            console.warn('⚠️ Column "sanity_check" not found in DB yet; committing alignment without sanity_check.');
            delete commitPayload.sanity_check;
            const retryRes = await supabase
                .from(TARGET_TABLE)
                .update(commitPayload)
                .eq('id', lesson.id);
            dbError = retryRes.error;
        }

        if (dbError) throw new Error(`DB commit failed: ${dbError.message}`);

        console.log(`🎉 Lesson #${lesson.id} successfully aligned and marked READY!`);
    } catch (err) {
        console.error(`❌ Alignment failed for #${lesson.id}:`, err.message);
        const existingSanity = (lesson.sanity_check && typeof lesson.sanity_check === 'object') ? lesson.sanity_check : {};
        const updatePayload = {
            status: 'failed',
            error_message: `[Alignment Failure] ${err.message}`,
            sanity_check: {
                ...existingSanity,
                overall_status: 'flagged',
                checked_at: new Date().toISOString(),
                alignment: {
                    error: err.message,
                    issues: [{ severity: 'flagged', code: 'ALIGNMENT_FAILED', message: err.message }]
                }
            },
            updated_at: new Date().toISOString()
        };
        if (err.rawOutput) {
            updatePayload.raw_transcribe_output = typeof err.rawOutput === 'string' ? err.rawOutput : JSON.stringify(err.rawOutput);
        }

        const { error: updateErr } = await supabase
            .from(TARGET_TABLE)
            .update(updatePayload)
            .eq('id', lesson.id);

        if (updateErr) {
            delete updatePayload.raw_transcribe_output;
            delete updatePayload.sanity_check;
            await supabase
                .from(TARGET_TABLE)
                .update(updatePayload)
                .eq('id', lesson.id);
        }
        throw err;
    } finally {
        if (fs.existsSync(finalMp3File)) fs.unlinkSync(finalMp3File);
    }
}

async function main() {
    console.log(`🚀 Starting Miron Acoustic Alignment Engine`);
    console.log(`🗄️ Target Table: ${TARGET_TABLE}`);
    if (TARGET_LESSON_ID) console.log(`🎯 Targeted Lesson ID: ${TARGET_LESSON_ID}`);
    console.log(`⚙️ Config: Batch Size: ${BATCH_SIZE}`);

    let lessons = [];

    if (TARGET_LESSON_ID) {
        const { data, error } = await supabase
            .from(TARGET_TABLE)
            .select('*')
            .eq('id', TARGET_LESSON_ID);

        if (error) {
            console.error(`❌ Failed to fetch targeted lesson:`, error.message);
            process.exit(1);
        }
        lessons = data || [];
    } else {
        const RETRY_FAILED = process.env.RETRY_FAILED === 'true';
        const statusList = RETRY_FAILED ? ['audio_ready', 'failed'] : ['audio_ready'];

        // Course-locked sequential batching: finish one course completely before touching the next
        const { data: nextCourseData, error: courseErr } = await supabase
            .from(TARGET_TABLE)
            .select('course_code')
            .in('status', statusList)
            .order('created_at', { ascending: true })
            .limit(1);

        if (courseErr) {
            console.error('❌ Failed to determine active course from database:', courseErr.message);
            process.exit(1);
        }

        if (!nextCourseData || nextCourseData.length === 0) {
            console.log('✨ No lessons requiring alignment found. Everything up to date.');
            return;
        }

        const activeCourse = nextCourseData[0].course_code;
        console.log(`🔒 [Course-Sequential Lock] Active Course: "${activeCourse}"`);

        const { data, error } = await supabase
            .from(TARGET_TABLE)
            .select('*')
            .eq('course_code', activeCourse)
            .in('status', statusList)
            .order('created_at', { ascending: true })
            .limit(BATCH_SIZE);
        if (error) {
            console.error('❌ Failed to fetch queue from database:', error.message);
            process.exit(1);
        }
        lessons = data || [];
    }

    if (lessons.length === 0) {
        console.log('✨ No lessons requiring alignment found. Everything up to date.');
        return;
    }

    console.log(`📋 Found ${lessons.length} lesson(s) to align.`);

    let hasErrors = false;
    for (const lesson of lessons) {
        try {
            await processAlignment(lesson);
            await sleep(1500);
        } catch (e) {
            hasErrors = true;
        }
    }

    if (hasErrors) {
        console.error('\n💥 One or more lessons failed alignment. Failing runner.');
        process.exit(1);
    }

    console.log(`\n🏁 Alignment batch completed successfully.`);
}

main().catch(err => {
    console.error('Fatal runner crash:', err);
    process.exit(1);
});