import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import { unpackBookPayload } from './bookShield.js';

// --- SECURE PROXY ROUTING ---
// NOTE: Replace this placeholder with the actual URL Cloudflare gives you after deployment
const supabaseUrl = 'https://linkup-gateway.getyeteklu2.workers.dev';

const supabaseAnonKey = 'sb_publishable_B9mxFwLJl8WWw_Y9C28LtA_AfKYATEc';

const shieldFetch = async (input, init) => {
    const res = await fetch(input, init);
    const reqUrl = typeof input === 'string' ? input : (input?.url || '');
    if (res.ok && reqUrl.includes('/rest/v1/rpc/get_book_page_blocks')) {
        try {
            const raw = await res.clone().json();
            if (raw && raw._v === 1 && raw.s && raw.n && raw.d) {
                const unpacked = await unpackBookPayload(raw);
                const headers = new Headers(res.headers);
                headers.delete('content-length');
                headers.set('content-type', 'application/json');
                return new Response(JSON.stringify(unpacked), {
                    status: res.status,
                    statusText: res.statusText,
                    headers
                });
            }
        } catch (err) {
            console.warn('[BookShield] RPC unpack failed:', err.message);
        }
    }
    return res;
};

export const supabase = createClient(supabaseUrl, supabaseAnonKey, {
    global: { fetch: shieldFetch }
});