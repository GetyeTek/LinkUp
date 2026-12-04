import { supabase } from '@linkup-platform/sdk-core';

const GATEWAY_URL = 'https://linkup-gateway.getyeteklu2.workers.dev/functions/v1/telegram-auth';
const GATEWAY_ANON_KEY = 'sb_publishable_B9mxFwLJl8WWw_Y9C28LtA_AfKYATEc';
export const TG_OIDC_CTX_KEY = 'linkup_tg_oidc_ctx';

export function getTelegramRedirectUri() {
    if (window.location.href.startsWith('blob:')) {
        throw new Error('PREVIEW_UNSUPPORTED');
    }
    return window.location.origin + window.location.pathname;
}

export function extractTelegramOidcCallback(searchParams) {
    const state = searchParams.get('state');
    if (!state || !state.startsWith('lu_tg_')) return null;

    const code = searchParams.get('code');
    const error = searchParams.get('error');
    const errorDescription = searchParams.get('error_description');

    if (!code && !error) return null;
    return { state, code, error, errorDescription };
}

export async function startTelegramOidc({ mode = 'login', returnTab = null } = {}) {
    const redirectUri = getTelegramRedirectUri();
    const headers = {
        'Content-Type': 'application/json',
        'apikey': GATEWAY_ANON_KEY
    };

    if (mode === 'link') {
        const { data: { session } } = await supabase.auth.getSession();
        if (!session?.access_token) {
            throw new Error('You must be signed in to link your Telegram account.');
        }
        headers['Authorization'] = `Bearer ${session.access_token}`;
        sessionStorage.setItem(TG_OIDC_CTX_KEY, JSON.stringify({
            mode: 'link',
            returnTab,
            ts: Date.now()
        }));
    } else {
        sessionStorage.setItem(TG_OIDC_CTX_KEY, JSON.stringify({
            mode: 'login',
            returnTab: null,
            ts: Date.now()
        }));
    }

    const res = await fetch(GATEWAY_URL, {
        method: 'POST',
        headers,
        body: JSON.stringify({
            action: 'oidc_init',
            mode,
            redirect_uri: redirectUri,
            client_origin: redirectUri
        })
    });

    const data = await res.json();
    if (!res.ok || !data?.auth_url) {
        throw new Error(data?.error || 'Could not start Telegram login.');
    }

    window.location.href = data.auth_url;
}

export async function completeTelegramOidc({ code, state }) {
    const headers = {
        'Content-Type': 'application/json',
        'apikey': GATEWAY_ANON_KEY
    };

    const { data: { session } } = await supabase.auth.getSession();
    if (session?.access_token) {
        headers['Authorization'] = `Bearer ${session.access_token}`;
    }

    const res = await fetch(GATEWAY_URL, {
        method: 'POST',
        headers,
        body: JSON.stringify({
            action: 'oidc_callback',
            code,
            state
        })
    });

    const data = await res.json();
    if (!res.ok || data?.error) {
        throw new Error(data?.error || 'Telegram authentication failed.');
    }
    return data;
}