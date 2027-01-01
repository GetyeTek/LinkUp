import { supabase } from '@linkup-platform/sdk-core';

// --- SECURE PROXY ROUTING ---
// Maintained strictly for Global Platform Services
const GATEWAY_BASE = 'https://linkup-gateway.getyeteklu2.workers.dev';

export const MIRON_ENDPOINT = `${GATEWAY_BASE}/functions/v1/miron-athena`;

const API_KEY = 'sb_publishable_B9mxFwLJl8WWw_Y9C28LtA_AfKYATEc';

export const invokeMironStream = async (payload, { onStatus, onChunk, onDone, onError, signal } = {}) => {
    const { data: { session } } = await supabase.auth.getSession();
    
    const response = await fetch(MIRON_ENDPOINT, {
        method: 'POST',
        headers: { 
            'Content-Type': 'application/json',
            'apikey': API_KEY,
            ...(session ? { 'Authorization': `Bearer ${session.access_token}` } : {})
        },
        body: JSON.stringify(payload),
        signal
    });
    
    if (!response.ok) {
        const errText = await response.text();
        const lower = (errText || '').toLowerCase();
        if (response.status === 503 || lower.includes('503') || lower.includes('unavailable') || lower.includes('overloaded') || lower.includes('capacity') || response.status === 429 || lower.includes('quota')) {
            throw new Error("MODEL_UNAVAILABLE_503: Miron is currently experiencing high campus traffic. The model is temporarily unavailable. Please tap retry in a moment.");
        }
                        if (response.status === 402 || lower.includes('insufficient_credits')) {
                    throw new Error("INSUFFICIENT_CREDITS: You've run out of LinkUp Credits. Complete daily missions to earn more, or upgrade to LinkUp Gold for unlimited Miron AI access.");
                }
        throw new Error("Miron is momentarily busy. Please try asking again in a few moments.");
    }

    if (!response.body) {
        throw new Error("Response body is not readable for streaming.");
    }

    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';

    while (true) {
        if (signal?.aborted) {
            try { await reader.cancel(); } catch (_) {}
            return;
        }
        const { value, done } = await reader.read();
        if (done || signal?.aborted) break;
        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split('\n');
        buffer = lines.pop() || '';

                    for (const line of lines) {
                const trimmed = line.trim();
                if (!trimmed || !trimmed.startsWith('data:')) continue;
                const jsonStr = trimmed.slice(5).trim();
                if (!jsonStr) continue;

                let event;
                try {
                    event = JSON.parse(jsonStr);
                } catch (e) {
                    console.warn('Failed to parse SSE JSON:', jsonStr, e);
                    continue;
                }

                if (event.type === 'status' && onStatus) {
                    onStatus(event.message, event);
                } else if (event.type === 'chunk' && onChunk) {
                    onChunk(event.delta);
                } else if (event.type === 'done' && onDone) {
                    onDone(event);
                } else if (event.type === 'error') {
                    const errorMsg = event.message || 'Miron stream error';
                    if (onError) onError(errorMsg);
                    throw new Error(errorMsg);
                }
            }
    }
};

export const invokeMiron = async (payload) => {
    let fullText = '';
    let finalPayload = {};
    return new Promise((resolve, reject) => {
        invokeMironStream(payload, {
            onChunk: (delta) => { fullText += delta; },
            onDone: (data) => {
                finalPayload = data;
                resolve({
                    response: fullText,
                    snapshots: finalPayload.snapshots,
                    quizzes: finalPayload.quizzes,
                    flashcards: finalPayload.flashcards,
                    a2ui_surfaces: finalPayload.a2ui_surfaces || [],
                    ui_command: finalPayload.ui_command,
                    thoughts: finalPayload.thoughts || []
                });
            },
            onError: reject
        }).catch(reject);
    });
};
export const invokeMironTTSStream = async (
    payload,
    { onAudioReady, onAudioChunk, onDone, onError, signal } = {}
) => {
    const { data: { session } } = await supabase.auth.getSession();

    const response = await fetch(MIRON_ENDPOINT, {
        method: 'POST',
        headers: {
            'Content-Type': 'application/json',
            'apikey': API_KEY,
            ...(session ? { 'Authorization': `Bearer ${session.access_token}` } : {})
        },
        body: JSON.stringify({ action: 'tts', ...payload }),
        signal
    });

    if (!response.ok) {
        const errText = await response.text().catch(() => '');
        throw new Error(errText || `TTS failed (${response.status})`);
    }

    if (!response.body) {
        throw new Error('TTS stream body is not readable.');
    }

    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';

    while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split('\n');
        buffer = lines.pop() || '';

        for (const line of lines) {
            const trimmed = line.trim();
            if (!trimmed || !trimmed.startsWith('data:')) continue;
            const jsonStr = trimmed.slice(5).trim();
            if (!jsonStr) continue;

            let event;
            try {
                event = JSON.parse(jsonStr);
            } catch (_) {
                continue;
            }

            if (event.type === 'audio_ready' && onAudioReady) {
                onAudioReady(event.audio_url);
            } else if (event.type === 'audio_chunk' && onAudioChunk) {
                onAudioChunk(event.data, event.sampleRate || 24000);
            } else if (event.type === 'done' && onDone) {
                onDone(event);
            } else if (event.type === 'error') {
                const msg = event.message || 'TTS stream error';
                if (onError) onError(msg);
                throw new Error(msg);
            }
        }
    }
};