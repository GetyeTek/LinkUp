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
const FORCE_REGENERATE = process.env.FORCE_REGENERATE === 'true';
const TARGET_LESSON_ID = (process.env.TARGET_LESSON_ID || '').trim();
const MAX_RUN_MINUTES = parseInt(process.env.MAX_RUN_MINUTES || '260', 10);
const START_TIME = Date.now();
const GATEWAY_URL = (process.env.GATEWAY_URL || 'https://linkup-gateway.getyeteklu2.workers.dev').replace(/\/$/, '');
const createdReleaseTags = new Set();

function ensureReleaseExists(tag, courseName) {
    if (createdReleaseTags.has(tag)) return;
    try {
        execSync(`gh release view "${tag}"`, { stdio: 'pipe' });
        createdReleaseTags.add(tag);
    } catch (e) {
        console.log(`📦 Creating new GitHub Release tag: ${tag}...`);
        execSync(`gh release create "${tag}" --title "Audio Lectures: ${courseName}" --notes "Automated CDN audio assets for ${courseName}"`, { stdio: 'inherit' });
        createdReleaseTags.add(tag);
    }
}

if (!SUPABASE_URL || !SUPABASE_SERVICE_ROLE_KEY) {
    console.error('❌ Missing SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY in environment.');
    process.exit(1);
}

const supabase = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, {
    auth: { persistSession: false }
});

const sleep = (ms) => new Promise(resolve => setTimeout(resolve, ms));

function cleanScriptForTTS(rawScript) {
    const quizCueRegex = /\[\[(?:cue|call):(?:quiz|interactive_quiz|math_checkpoint)(?::[\s\S]*?)?\]\]/gi;
    const cueRegex = /\[\[(?:cue|call):[a-zA-Z0-9_\-]+(?::[\s\S]*?)?\]\]/g;
    return rawScript
        .replace(quizCueRegex, ' <long pause> ')
        .replace(cueRegex, '')
        .replace(/\s+/g, ' ')
        .trim();
}

function auditRawScriptSyntax(rawScript) {
    const issues = [];
    const openCueRe = /\[\[(?:cue|call):/g;
    let openMatch;
    while ((openMatch = openCueRe.exec(rawScript)) !== null) {
        const rest = rawScript.slice(openMatch.index + openMatch[0].length);
        const closeIdx = rest.indexOf(']]');
        const nextOpenIdx = rest.search(/\[\[(?:cue|call):/);
        if (closeIdx === -1 || (nextOpenIdx !== -1 && nextOpenIdx < closeIdx)) {
            issues.push({
                severity: 'flagged',
                code: 'UNCLOSED_CUE_TAG',
                message: `Malformed or unclosed cue tag near index ${openMatch.index}: "${rawScript.slice(openMatch.index, openMatch.index + 60)}..."`
            });
        }
    }

    const cueRegex = /\[\[(?:cue|call):([a-zA-Z0-9_\-]+)(?::([\s\S]*?))?\]\]/g;
    let match;
    while ((match = cueRegex.exec(rawScript)) !== null) {
        const cueType = match[1].trim();
        const rawTarget = (match[2] || '').trim();

        if (['show_diagram', 'show_image', 'show_html', 'html_step', 'show_ext_image', 'zoom', 'focus', 'spotlight', 'highlight', 'show_page', 'page_block'].includes(cueType) && !rawTarget) {
            issues.push({
                severity: 'flagged',
                code: 'EMPTY_CUE_TARGET',
                message: `Cue [[cue:${cueType}]] has an empty target.`
            });
        }

        if (cueType === 'card' || cueType === 'intro' || cueType === 'summary') {
            let jsonStr = rawTarget;
            const prefixMatch = rawTarget.match(/^(intro|summary):([\s\S]*)$/i);
            if (prefixMatch) jsonStr = prefixMatch[2].trim();
            try {
                const parsed = JSON.parse(jsonStr);
                if (!parsed || typeof parsed !== 'object') throw new Error('Not an object');
            } catch (e) {
                issues.push({
                    severity: 'flagged',
                    code: 'INVALID_CARD_JSON',
                    message: `Invalid JSON inside [[cue:${cueType}]] payload: ${e.message}`
                });
            }
        }

        if (cueType === 'quiz' || cueType === 'interactive_quiz') {
            let jsonStr = rawTarget;
            const prefixMatch = rawTarget.match(/^(mc|tf):([\s\S]*)$/i);
            if (prefixMatch) jsonStr = prefixMatch[2].trim();
            try {
                const parsed = JSON.parse(jsonStr);
                if (!parsed || typeof parsed !== 'object') throw new Error('Not an object');
            } catch (e) {
                issues.push({
                    severity: 'flagged',
                    code: 'INVALID_QUIZ_JSON',
                    message: `Invalid JSON inside [[cue:${cueType}]] payload: ${e.message}`
                });
            }
        }
    }

    return issues;
}

async function getLeasedGeminiKey() {
    const { data, error } = await supabase.rpc('lease_gemini_api_key');
    if (error || !data || data.length === 0) {
        throw new Error(`Failed to lease Gemini API key: ${error?.message || 'No available keys'}`);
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

const MICRO_TTS_VOICES = [
    'Kore', 'Aoede', 'Charon', 'Rasalgethi', 'Sadaltager', 'Sulafat', 'Achird',
    'Iapetus', 'Algieba', 'Orus', 'Zephyr', 'Erinome', 'Umbriel', 'Schedar'
];
const PRIMARY_TTS_MODEL = 'gemini-3.8-flash-tts';
const FALLBACK_TTS_MODEL = 'gemini-3.8-flash-lite-tts';
let microVoiceRotationCursor = Math.floor(Math.random() * MICRO_TTS_VOICES.length);

function pickTtsVoiceForLesson(lesson) {
    if (!isMicroTable) return 'Aoede';
    const voice = MICRO_TTS_VOICES[microVoiceRotationCursor % MICRO_TTS_VOICES.length];
    microVoiceRotationCursor = (microVoiceRotationCursor + 1) % MICRO_TTS_VOICES.length;
    return voice;
}

async function generateSpeechTTS(text, apiKeyObj, voiceName = 'Aoede', ttsModel = PRIMARY_TTS_MODEL, maxSpotRetries = 3) {
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${ttsModel}:generateContent?key=${apiKeyObj.api_key}`;
    const payload = {
        contents: [{
            parts: [{ text: text }]
        }],
        generationConfig: {
            responseModalities: ["AUDIO"],
            speechConfig: {
                voiceConfig: {
                    prebuiltVoiceConfig: {
                        voiceName: voiceName
                    }
                }
            }
        }
    };
    const ttsTimeoutMs = 240000;

    for (let spotAttempt = 1; spotAttempt <= maxSpotRetries; spotAttempt++) {
        const ctrl = new AbortController();
        const timerId = setTimeout(() => ctrl.abort(new Error(`Gemini TTS (${ttsModel}) timeout after ${ttsTimeoutMs / 1000}s`)), ttsTimeoutMs);

        try {
            const res = await fetch(url, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(payload),
                signal: ctrl.signal
            });

            if (!res.ok) {
                const errText = await res.text();
                if (res.status === 429) {
                    await cooldownKey(apiKeyObj.id, 300);
                    const rateLimitErr = new Error(`Gemini TTS (${ttsModel}) error (429): ${errText}`);
                    rateLimitErr.status = 429;
                    throw rateLimitErr;
                }

                if ([500, 502, 503, 504].includes(res.status)) {
                    const is503 = res.status === 503;
                    if (spotAttempt < maxSpotRetries) {
                        const delaySec = spotAttempt * 3 + Math.floor(Math.random() * 2);
                        console.warn(`⏳ [TTS Spot-Retry] ${ttsModel} HTTP ${res.status} (${is503 ? 'High Demand' : 'Server Glitch'}). Retrying ${spotAttempt}/${maxSpotRetries} in ${delaySec}s...`);
                        await sleep(delaySec * 1000);
                        continue;
                    }
                }

                const httpErr = new Error(`Gemini TTS (${ttsModel}) error (${res.status}): ${errText}`);
                httpErr.status = res.status;
                throw httpErr;
            }

            const json = await res.json();
            const part = json.candidates?.[0]?.content?.parts?.[0];

            if (!part?.inlineData?.data) {
                throw new Error(`Gemini TTS (${ttsModel}) returned no audio data: ${JSON.stringify(json)}`);
            }

            return {
                base64Audio: part.inlineData.data,
                mimeType: part.inlineData.mimeType || 'audio/pcm',
                voiceName: voiceName,
                ttsModel: ttsModel
            };
        } catch (networkOrHttpErr) {
            const normalizedErr = (ctrl.signal.aborted && !networkOrHttpErr.status)
                ? new Error(`Gemini TTS (${ttsModel}) timeout after ${ttsTimeoutMs / 1000}s`)
                : networkOrHttpErr;

            if (normalizedErr.status === 429) throw normalizedErr;

            if (spotAttempt < maxSpotRetries && !normalizedErr.status) {
                const delaySec = spotAttempt * 3;
                console.warn(`🌐 [TTS Spot-Retry] ${ttsModel} glitch (${normalizedErr.message}). Retrying ${spotAttempt}/${maxSpotRetries} in ${delaySec}s...`);
                await sleep(delaySec * 1000);
                continue;
            }
            throw normalizedErr;
        } finally {
            clearTimeout(timerId);
        }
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

async function processSynthesis(lesson) {
    const lessonDisplayTitle = lesson.chapter_title
        ? `${lesson.chapter_title} -> ${lesson.section_title}`
        : (lesson.title || 'Math Lesson');
    console.log(`\n======================================================`);
    console.log(`🎙️ [TTS Synthesis | ${TARGET_TABLE}] [${lesson.course_code}] ${lessonDisplayTitle} (ID: ${lesson.id})`);
    console.log(`======================================================`);

    const tempDir = path.join(process.cwd(), 'temp_audio');
    if (!fs.existsSync(tempDir)) fs.mkdirSync(tempDir, { recursive: true });

    const rawAudioFile = path.join(tempDir, `${lesson.id}_raw.pcm`);
    const finalMp3File = path.join(tempDir, `${lesson.id}.mp3`);

    const sanitizedFolder = isMathTable
        ? 'math'
        : (lesson.course_code || 'misc')
            .toLowerCase()
            .trim()
            .replace(/\s+/g, '_')
            .replace(/[^a-z0-9_\-]/g, '');
    const releaseTag = `audio-${sanitizedFolder}`;
    const assetFilename = `${lesson.id}.mp3`;

    // Audio-preservation check: if MP3 already exists, skip TTS synthesis and execute alignment directly
    const hasExistingAudio = !FORCE_REGENERATE && lesson.audio_url && typeof lesson.duration_seconds === 'number' && lesson.duration_seconds > 0;
    if (hasExistingAudio && (lesson.status === 'audio_ready' || (lesson.status === 'failed' && lesson.error_message?.includes('Alignment')))) {
        console.log(`⏩ Audio already synthesized for #${lesson.id} (${lesson.audio_url}, ${lesson.duration_seconds}s). Skipping TTS synthesis, executing Acoustic Alignment...`);
        try {
            execSync(`node scripts/align-audio.mjs`, {
                stdio: 'inherit',
                env: {
                    ...process.env,
                    TARGET_TABLE,
                    TARGET_LESSON_ID: lesson.id
                }
            });
            console.log(`✅ [Auto-Pipeline] Acoustic Alignment completed successfully for #${lesson.id}!`);
            return;
        } catch (alignErr) {
            console.error(`⚠️ [Auto-Pipeline] Alignment failed for #${lesson.id}:`, alignErr.message);
            const alignWrapperErr = new Error(`[Alignment Step Failed] ${alignErr.message}`);
            alignWrapperErr.isAlignmentError = true;
            throw alignWrapperErr;
        }
    }

    try {
        const cleanText = cleanScriptForTTS(lesson.script_raw);
        console.log(`📝 Narration clean text: ${cleanText.length} characters`);

        await supabase
            .from(TARGET_TABLE)
            .update({ status: 'processing', updated_at: new Date().toISOString() })
            .eq('id', lesson.id);

        const scriptIssues = auditRawScriptSyntax(lesson.script_raw);
        const synthesisNotes = [...scriptIssues];

        let ttsResult = null;
        let lastTtsErr = null;
        const selectedVoice = pickTtsVoiceForLesson(lesson);

        // Stage 1: Exhaust 3 rotated keys x 3 spot retries on primary gemini-3.8-flash-tts FIRST
        for (let attempt = 1; attempt <= 3; attempt++) {
            const keyObj = await getLeasedGeminiKey();
            console.log(`🔑 [Primary TTS] Leased Key #${keyObj.id} (Attempt ${attempt}/3)`);
            try {
                console.log(`🔊 Calling ${PRIMARY_TTS_MODEL} (voice="${selectedVoice}")...`);
                ttsResult = await generateSpeechTTS(cleanText, keyObj, selectedVoice, PRIMARY_TTS_MODEL, 3);
                break;
            } catch (err) {
                lastTtsErr = err;
                const isRateLimit = err.status === 429 || err.message.includes('(429)');
                const isOverloaded = err.status === 503 || err.message.includes('503');
                synthesisNotes.push({
                    severity: 'warning',
                    code: isRateLimit ? 'TTS_KEY_RATE_LIMITED' : (isOverloaded ? 'TTS_MODEL_OVERLOADED_503' : 'TTS_ATTEMPT_RETRY'),
                    message: `[Primary] Attempt ${attempt} with Key #${keyObj.id} failed: ${err.message}`
                });
                if (attempt < 3) {
                    const rotateDelay = isOverloaded ? (4500 + Math.floor(Math.random() * 2000)) : 1500;
                    console.warn(`⚠️ [Primary TTS] Attempt ${attempt}/3 failed (${err.message}). Rotating key in ${(rotateDelay / 1000).toFixed(1)}s...`);
                    await sleep(rotateDelay);
                }
            }
        }

        // Stage 2: Last-resort fallback to lite ONLY if all 3 primary key rotations failed
        if (!ttsResult && isMicroTable) {
            console.warn(`↪️ [TTS Fallback] All 3 primary ${PRIMARY_TTS_MODEL} attempts failed — falling back to ${FALLBACK_TTS_MODEL}...`);
            synthesisNotes.push({
                severity: 'warning',
                code: 'TTS_FALLBACK_TO_LITE',
                message: `Primary ${PRIMARY_TTS_MODEL} failed across 3 keys; fell back to ${FALLBACK_TTS_MODEL}.`
            });
            for (let fbAttempt = 1; fbAttempt <= 2; fbAttempt++) {
                const keyObj = await getLeasedGeminiKey();
                console.log(`🔑 [Fallback TTS] Leased Key #${keyObj.id} (Attempt ${fbAttempt}/2)`);
                try {
                    ttsResult = await generateSpeechTTS(cleanText, keyObj, selectedVoice, FALLBACK_TTS_MODEL, 2);
                    break;
                } catch (fbErr) {
                    lastTtsErr = fbErr;
                    synthesisNotes.push({
                        severity: 'warning',
                        code: 'TTS_FALLBACK_RETRY',
                        message: `[Lite Fallback] Attempt ${fbAttempt} with Key #${keyObj.id} failed: ${fbErr.message}`
                    });
                    if (fbAttempt < 2) await sleep(2000);
                }
            }
        }

        if (!ttsResult) throw lastTtsErr;

        const { base64Audio, mimeType } = ttsResult;
        fs.writeFileSync(rawAudioFile, Buffer.from(base64Audio, 'base64'));

        console.log(`🎛️ Transcoding via FFmpeg to 32kbps mono MP3...`);
        if (mimeType.includes('pcm')) {
            execSync(`ffmpeg -y -f s16le -ar 24000 -ac 1 -i "${rawAudioFile}" -c:a libmp3lame -b:a 32k -ar 24000 "${finalMp3File}"`, { stdio: 'pipe' });
        } else {
            execSync(`ffmpeg -y -i "${rawAudioFile}" -c:a libmp3lame -b:a 32k -ar 24000 "${finalMp3File}"`, { stdio: 'pipe' });
        }

        const mp3Buffer = fs.readFileSync(finalMp3File);
        const trueDuration = getAudioDurationSeconds(finalMp3File);
        const charsPerSec = trueDuration > 0 ? Number((cleanText.length / trueDuration).toFixed(2)) : 0;
        console.log(`✅ MP3 Created: ${(mp3Buffer.length / 1024).toFixed(1)} KB | Verified Duration: ${trueDuration}s | Rate: ${charsPerSec} chars/s`);

        if (trueDuration < 3 || mp3Buffer.length < 5000) {
            synthesisNotes.push({
                severity: 'flagged',
                code: 'EMPTY_OR_CORRUPT_AUDIO',
                message: `Audio unusually short/small: ${trueDuration}s, ${mp3Buffer.length} bytes.`
            });
        } else if (cleanText.length > 100 && (charsPerSec > 32 || charsPerSec < 4)) {
            synthesisNotes.push({
                severity: 'flagged',
                code: 'SPEECH_RATE_ANOMALY',
                message: `Unusual TTS speech rate (${charsPerSec} chars/s for ${cleanText.length} chars over ${trueDuration}s) — check for truncation or looping.`
            });
        }

        const hasFlagged = synthesisNotes.some(n => n.severity === 'flagged');
        const hasWarning = synthesisNotes.some(n => n.severity === 'warning');
        const synthesisSanity = {
            overall_status: hasFlagged ? 'flagged' : (hasWarning ? 'warning' : 'clean'),
            checked_at: new Date().toISOString(),
            synthesis: {
                char_count: cleanText.length,
                actual_duration_sec: trueDuration,
                chars_per_sec: charsPerSec,
                voice_name: ttsResult.voiceName || selectedVoice,
                tts_model: ttsResult.ttsModel || 'gemini-3.8-flash-tts',
                mp3_bytes: mp3Buffer.length,
                duration_anomaly: synthesisNotes.some(n => n.code === 'SPEECH_RATE_ANOMALY' || n.code === 'EMPTY_OR_CORRUPT_AUDIO'),
                notes: synthesisNotes
            }
        };

        console.log(`☁️ Uploading MP3 to GitHub Release: ${releaseTag}/${assetFilename}`);
        ensureReleaseExists(releaseTag, isMathTable ? 'Math Lessons' : (lesson.course_code || sanitizedFolder));
        execSync(`gh release upload "${releaseTag}" "${finalMp3File}" --clobber`, { stdio: 'pipe' });

        const publicUrl = `${GATEWAY_URL}/audio/${sanitizedFolder}/${assetFilename}`;
        const versionedUrl = `${publicUrl}?v=${Date.now()}`;

        const updatePayload = {
            audio_url: versionedUrl,
            duration_seconds: trueDuration,
            status: 'audio_ready',
            error_message: null,
            sanity_check: synthesisSanity,
            updated_at: new Date().toISOString()
        };

        let { error: dbError } = await supabase
            .from(TARGET_TABLE)
            .update(updatePayload)
            .eq('id', lesson.id);

        if (dbError && dbError.message && dbError.message.includes('sanity_check')) {
            console.warn('⚠️ Column "sanity_check" not found in DB yet; saving without sanity_check.');
            delete updatePayload.sanity_check;
            const retryRes = await supabase
                .from(TARGET_TABLE)
                .update(updatePayload)
                .eq('id', lesson.id);
            dbError = retryRes.error;
        }

        if (dbError) throw new Error(`DB update failed: ${dbError.message}`);

        console.log(`🎉 Audio Synthesis complete for #${lesson.id}! Status is now AUDIO_READY.`);

        // 🔗 AUTO-CHAIN: Seamlessly trigger Acoustic Alignment in the same runner step
        console.log(`\n⚡ [Auto-Pipeline] Executing Acoustic Alignment for #${lesson.id}...`);
        try {
            execSync(`node scripts/align-audio.mjs`, {
                stdio: 'inherit',
                env: {
                    ...process.env,
                    TARGET_TABLE,
                    TARGET_LESSON_ID: lesson.id
                }
            });
            console.log(`✅ [Auto-Pipeline] Acoustic Alignment completed successfully for #${lesson.id}!`);
        } catch (alignErr) {
            console.error(`⚠️ [Auto-Pipeline] Alignment failed for #${lesson.id} (Audio preserved at ${releaseTag}/${assetFilename}):`, alignErr.message);
            const alignWrapperErr = new Error(`[Alignment Step Failed] Audio synthesized successfully, but alignment failed: ${alignErr.message}`);
            alignWrapperErr.isAlignmentError = true;
            throw alignWrapperErr;
        }
    } catch (err) {
        if (err.isAlignmentError) {
            // align-audio.mjs already recorded the exact alignment failure payload in Supabase.
            // Do not overwrite DB status with [TTS Failure]!
            throw err;
        }
        console.error(`❌ Synthesis failed for #${lesson.id}:`, err.message);
        const failPayload = {
            status: 'failed',
            error_message: `[TTS Failure] ${err.message}`,
            sanity_check: {
                overall_status: 'flagged',
                checked_at: new Date().toISOString(),
                synthesis: {
                    error: err.message,
                    notes: [{ severity: 'flagged', code: 'TTS_FAILED', message: err.message }]
                }
            },
            updated_at: new Date().toISOString()
        };
        const { error: failErr } = await supabase
            .from(TARGET_TABLE)
            .update(failPayload)
            .eq('id', lesson.id);
        if (failErr && failErr.message && failErr.message.includes('sanity_check')) {
            delete failPayload.sanity_check;
            await supabase.from(TARGET_TABLE).update(failPayload).eq('id', lesson.id);
        }
        throw err;
    } finally {
        if (fs.existsSync(rawAudioFile)) fs.unlinkSync(rawAudioFile);
        if (fs.existsSync(finalMp3File)) fs.unlinkSync(finalMp3File);
    }
}

async function main() {
    console.log(`🚀 Starting Miron Speech Synthesis Engine`);
    console.log(`🗄️ Target Table: ${TARGET_TABLE}`);
    if (TARGET_LESSON_ID) console.log(`🎯 Targeted Lesson ID: ${TARGET_LESSON_ID}`);
    console.log(`⚙️ Config: Batch Size: ${BATCH_SIZE} | Force Regenerate: ${FORCE_REGENERATE}`);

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
        if (!data || data.length === 0) {
            console.log(`✨ Lesson #${TARGET_LESSON_ID} not found.`);
            return;
        }

        await processSynthesis(data[0]);
        console.log(`\n🏁 Single lesson synthesis completed.`);
        return;
    }

    let totalProcessed = 0;
    let totalErrors = 0;
    let iteration = 0;

    console.log(`🔄 Marathon Loop Activated (Max Budget: ${MAX_RUN_MINUTES} min • Batch Size: ${BATCH_SIZE})`);

    while (true) {
        iteration++;
        const elapsedMinutes = (Date.now() - START_TIME) / (60 * 1000);
        if (elapsedMinutes >= MAX_RUN_MINUTES) {
            console.log(`\n⏳ [Time Budget] Approaching runner time limit (${elapsedMinutes.toFixed(1)} / ${MAX_RUN_MINUTES} min). Gracefully completing run.`);
            break;
        }

        const statusList = FORCE_REGENERATE
            ? ['pending', 'audio_ready', 'failed', 'ready']
            : ['pending', 'failed'];

        // 1. Lock onto earliest unfinished course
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
            console.log('\n🎉 [Queue Completed] Zero pending lessons remain across all courses! Everything is up to date.');
            break;
        }

        const activeCourse = nextCourseData[0].course_code;
        console.log(`\n======================================================`);
        console.log(`🔒 [Course Lock] Iteration #${iteration} • Active: "${activeCourse}"`);
        console.log(`⏱️ Elapsed: ${elapsedMinutes.toFixed(1)}m / ${MAX_RUN_MINUTES}m budget | Total Completed: ${totalProcessed} | Errors: ${totalErrors}`);
        console.log(`======================================================`);

        // 2. Fetch batch for locked course
        const { data: lessons, error } = await supabase
            .from(TARGET_TABLE)
            .select('*')
            .eq('course_code', activeCourse)
            .in('status', statusList)
            .order('created_at', { ascending: true })
            .limit(BATCH_SIZE);

        if (error) {
            console.error(`❌ Failed to fetch queue for course "${activeCourse}":`, error.message);
            process.exit(1);
        }

        if (!lessons || lessons.length === 0) {
            console.log(`✨ Course "${activeCourse}" has no more pending lessons in this pass. Checking next course...`);
            await sleep(2000);
            continue;
        }

        console.log(`📋 Processing batch of ${lessons.length} lesson(s) for "${activeCourse}"...`);

        let batchErrors = 0;
        for (const lesson of lessons) {
            const currentElapsed = (Date.now() - START_TIME) / (60 * 1000);
            if (currentElapsed >= MAX_RUN_MINUTES) {
                console.log(`⏳ Marathon budget limit reached before lesson #${lesson.id}. Stopping batch gracefully.`);
                break;
            }

            try {
                await processSynthesis(lesson);
                totalProcessed++;
                await sleep(1500);
            } catch (err) {
                batchErrors++;
                totalErrors++;
                console.warn(`⚠️ Lesson #${lesson.id} failed, continuing with remaining batch...`);
            }
        }

        if (batchErrors === lessons.length && lessons.length > 0) {
            console.warn(`⚠️ Entire batch encountered issues. Cooling down 6s before next iteration...`);
            await sleep(6000);
        }
    }

    console.log(`\n🏁 Marathon runner finished: ${totalProcessed} lesson(s) processed, ${totalErrors} error(s).`);
    if (totalErrors > 0 && totalProcessed === 0) {
        console.error('\n💥 All attempted lessons in this marathon run failed.');
        process.exit(1);
    }
}

main().catch(err => {
    console.error('Fatal runner crash:', err);
    process.exit(1);
});