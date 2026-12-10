// ==============================================================================
// 1. THE UNIFIED API GATEWAY & REVERSE PROXY
// ==============================================================================
// ==============================================================================
// 0. BOOK SHIELD: INVISIBLE USER WATERMARKING (#4) + AES-GCM WIRE SCRAMBLING (#3A)
// ==============================================================================
const ZW_CHARS = ['\u200B', '\u200C', '\u200D', '\u2060'];
const WM_PREFIX = '\u200B\u2060\u200C\u200D';
const WM_SUFFIX = '\u200D\u200C\u2060\u200B';

const getBookShieldSeed = () => {
  const bytes = [0x4c, 0x69, 0x6e, 0x6b, 0x55, 0x70, 0x2d, 0x42, 0x6f, 0x6f, 0x6b, 0x2d, 0x53, 0x68, 0x69, 0x65, 0x6c, 0x64, 0x2d, 0x32, 0x30, 0x32, 0x36];
  return String.fromCharCode(...bytes);
};

function encodeUserWatermark(userId) {
  const hex = String(userId || '').replace(/[^a-f0-9]/gi, '').toLowerCase().slice(0, 32).padEnd(32, '0');
  let encoded = '';
  for (let i = 0; i < hex.length; i++) {
    const val = parseInt(hex[i], 16) || 0;
    encoded += ZW_CHARS[(val >> 2) & 3] + ZW_CHARS[val & 3];
  }
  return WM_PREFIX + encoded + WM_SUFFIX;
}

function injectWatermarkIntoText(text, wm) {
  if (typeof text !== 'string' || text.length < 18) return text;
  const clean = text.replace(/[\u200B\u200C\u200D\u2060\uFEFF]/g, '');
  // Slip into a safe plain-text sentence boundary outside HTML tags or bracket formulas if possible
  const match = clean.match(/^([^<>\[\]{}]{18,}?[.!?]\s+)([A-Z0-9])/);
  if (match) {
    const splitPos = match[1].length;
    return clean.slice(0, splitPos) + wm + clean.slice(splitPos);
  }
  return clean + wm;
}

function watermarkBlockList(blocks, wm) {
  if (!Array.isArray(blocks)) return blocks;
  let stamped = 0;
  return blocks.map((b) => {
    if (!b || typeof b !== 'object' || b.type === 'spacer' || b.type === 'divider') return b;
    if (stamped >= 4) return b;
    if (typeof b.body === 'string' && b.body.length >= 18) {
      stamped++;
      return { ...b, body: injectWatermarkIntoText(b.body, wm) };
    }
    if (typeof b.text === 'string' && b.text.length >= 18) {
      stamped++;
      return { ...b, text: injectWatermarkIntoText(b.text, wm) };
    }
    return b;
  });
}

function watermarkPageEntry(page, wm) {
  if (!page || typeof page !== 'object') return page;
  let cj = page.content_json;
  if (typeof cj === 'string') {
    try {
      const parsed = JSON.parse(cj);
      if (Array.isArray(parsed)) {
        return { ...page, content_json: watermarkBlockList(parsed, wm) };
      }
      if (parsed && Array.isArray(parsed.blocks)) {
        return { ...page, content_json: { ...parsed, blocks: watermarkBlockList(parsed.blocks, wm) } };
      }
      if (parsed && Array.isArray(parsed.content)) {
        return { ...page, content_json: { ...parsed, content: watermarkBlockList(parsed.content, wm) } };
      }
    } catch (e) {}
    return page;
  }
  if (Array.isArray(cj)) {
    return { ...page, content_json: watermarkBlockList(cj, wm) };
  }
  if (cj && Array.isArray(cj.blocks)) {
    return { ...page, content_json: { ...cj, blocks: watermarkBlockList(cj.blocks, wm) } };
  }
  if (cj && Array.isArray(cj.content)) {
    return { ...page, content_json: { ...cj, content: watermarkBlockList(cj.content, wm) } };
  }
  return page;
}

function applyWatermarkToBookPayload(payload, userId) {
  if (!payload || !userId) return payload;
  const wm = encodeUserWatermark(userId);
  if (Array.isArray(payload)) {
    return payload.map((entry) => watermarkPageEntry(entry, wm));
  }
  if (typeof payload !== 'object') return payload;
  const out = { ...payload };
  if (Array.isArray(out.pages)) {
    out.pages = out.pages.map((p) => watermarkPageEntry(p, wm));
  }
  if (out.block && typeof out.block === 'object') {
    out.block = watermarkBlockList([out.block], wm)[0];
  }
  if (typeof out.snippet === 'string' && out.snippet.length >= 18) {
    out.snippet = injectWatermarkIntoText(out.snippet, wm);
  }
  if (Array.isArray(out.questions)) {
    out.questions = out.questions.map((q) => {
      if (!q || typeof q !== 'object') return q;
      const copy = { ...q };
      if (typeof copy.explanation === 'string' && copy.explanation.length >= 18) {
        copy.explanation = injectWatermarkIntoText(copy.explanation, wm);
      }
      return copy;
    });
  }
  return out;
}

function bytesToBase64(bytes) {
  let bin = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    bin += String.fromCharCode.apply(null, bytes.subarray(i, i + chunk));
  }
  return btoa(bin);
}

function bytesToHex(bytes) {
  let hex = '';
  for (let i = 0; i < bytes.length; i++) {
    hex += bytes[i].toString(16).padStart(2, '0');
  }
  return hex;
}

async function encryptBookPayload(payload) {
  const saltBytes = crypto.getRandomValues(new Uint8Array(16));
  const ivBytes = crypto.getRandomValues(new Uint8Array(12));
  const keyMaterial = new TextEncoder().encode(`${getBookShieldSeed()}:${bytesToHex(saltBytes)}`);
  const keyDigest = await crypto.subtle.digest('SHA-256', keyMaterial);
  const aesKey = await crypto.subtle.importKey('raw', keyDigest, { name: 'AES-GCM' }, false, ['encrypt']);
  const plainBytes = new TextEncoder().encode(JSON.stringify(payload));
  const cipherBuf = await crypto.subtle.encrypt({ name: 'AES-GCM', iv: ivBytes }, aesKey, plainBytes);
  return {
    _v: 1,
    s: bytesToBase64(saltBytes),
    n: bytesToBase64(ivBytes),
    d: bytesToBase64(new Uint8Array(cipherBuf))
  };
}

async function resolveShieldUserId(request, env, ctx, supabaseUrl, anonKey) {
  const authHeader = request.headers.get('Authorization') || request.headers.get('authorization');
  if (!authHeader || !authHeader.startsWith('Bearer ')) return null;
  const token = authHeader.slice(7).trim();
  if (!token || token === anonKey) return null;

  const tokenDigestBuf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(token));
  const tokenKey = bytesToHex(new Uint8Array(tokenDigestBuf));
  const authCacheKey = new Request(`https://cache.linkup.internal/auth-uid/${tokenKey}`, { method: 'GET' });
  const edgeCache = caches.default;

  const cached = await edgeCache.match(authCacheKey);
  if (cached) {
    try {
      const info = await cached.json();
      if (info?.uid) return info.uid;
    } catch (e) {}
  }

  const res = await fetch(`${supabaseUrl}/auth/v1/user`, {
    headers: { 'Authorization': `Bearer ${token}`, 'apikey': anonKey }
  });
  if (!res.ok) return null;
  const userData = await res.json();
  const uid = userData?.id || null;
  if (uid) {
    const toCache = new Response(JSON.stringify({ uid }), {
      status: 200,
      headers: { 'Content-Type': 'application/json', 'Cache-Control': 'public, max-age=300, s-maxage=300' }
    });
    ctx.waitUntil(edgeCache.put(authCacheKey, toCache));
  }
  return uid;
}
export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    const REAL_SUPABASE_URL = env.SUPABASE_URL || 'https://ryaxynjczfwqyqvpmorl.supabase.co';
    const REAL_ANON_KEY = env.SUPABASE_ANON_KEY || 'sb_publishable_B9mxFwLJl8WWw_Y9C28LtA_AfKYATEc';

    // Security: Strict Origin Whitelist
    const ALLOWED_ORIGINS = [
      'https://linkup-one.pages.dev',
      'https://linkup.linkupdigitaltech.workers.dev',
      'https://getyetek.github.io',
      'https://getyeteklu2.github.io',
      'http://localhost:8080',
      'http://localhost:5173',
      'http://localhost:3000'
    ];

    console.log(`[Gateway] 🚀 Incoming Request: ${request.method} ${url.pathname}`);

    // Telegram Image Redirect Proxy (Zero-Storage Solution)
    if (url.pathname === '/telegram-image-proxy') {
      const channel = url.searchParams.get('channel');
      const id = url.searchParams.get('id');
      if (!channel || !id) {
        return new Response("Missing channel or id", { status: 400 });
      }

      const telegramUrl = `https://t.me/${channel}/${id}?embed=1`;
      
      try {
        const response = await fetch(telegramUrl, {
          headers: {
            'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36 TelegramBot (like TwitterBot)'
          }
        });

        if (!response.ok) {
          return new Response("Failed to fetch Telegram embed page", { status: 502 });
        }

        const html = await response.text();
        const regex = /background-image:\s*url\(\s*['"]?([^'")]+)['"]?\s*\)/i;
        const match = html.match(regex);

        if (match && match[1]) {
          const freshImgUrl = match[1];
          return new Response(null, {
            status: 302,
            headers: {
              'Location': freshImgUrl,
              'Cache-Control': 'public, s-maxage=3600, max-age=3600',
              'Access-Control-Allow-Origin': '*'
            }
          });
        }

        return new Response("Image URL not found in Telegram page", { status: 404 });
      } catch (err) {
        return new Response(`Error crawling Telegram: ${err.message}`, { status: 500 });
      }
    }
    // Audio Masking Reverse Proxy (GitHub Releases CDN Streamer)
    if (url.pathname.startsWith('/audio/')) {
      const parts = url.pathname.replace(/^\/audio\//, '').split('/');
      const courseTag = (parts[0] || '').trim().toLowerCase();
      const filename = parts.slice(1).join('/').trim();

      if (!courseTag || !filename) {
        return new Response("Missing course or filename in /audio/<course>/<filename>", { status: 400 });
      }

      if (request.method === 'OPTIONS') {
        return new Response(null, {
          headers: {
            'Access-Control-Allow-Origin': '*',
            'Access-Control-Allow-Methods': 'GET, HEAD, OPTIONS',
            'Access-Control-Allow-Headers': 'range, content-type',
            'Access-Control-Max-Age': '86400',
          }
        });
      }

      const ghReleaseTag = `audio-${courseTag}`;
      const targetGhUrl = `https://github.com/GetyeTek/LinkUp/releases/download/${ghReleaseTag}/${filename}`;

      const forwardHeaders = new Headers();
      const rangeHeader = request.headers.get('range') || request.headers.get('Range');
      if (rangeHeader) {
        forwardHeaders.set('Range', rangeHeader);
      }
      if (env.GITHUB_TOKEN) {
        forwardHeaders.set('Authorization', `Bearer ${env.GITHUB_TOKEN}`);
      }
      forwardHeaders.set('User-Agent', 'LinkUp-Audio-Gateway');

      try {
        const upstreamRes = await fetch(targetGhUrl, {
          method: request.method,
          headers: forwardHeaders,
          redirect: 'follow'
        });

        if (!upstreamRes.ok && upstreamRes.status !== 206) {
          return new Response(`Audio asset not found on CDN (${upstreamRes.status})`, {
            status: upstreamRes.status,
            headers: { 'Access-Control-Allow-Origin': '*' }
          });
        }

        const resHeaders = new Headers(upstreamRes.headers);
        resHeaders.set('Access-Control-Allow-Origin', '*');
        resHeaders.set('Access-Control-Allow-Methods', 'GET, HEAD, OPTIONS');
        resHeaders.set('Access-Control-Allow-Headers', 'range, content-type');
        resHeaders.set('Access-Control-Expose-Headers', 'content-range, content-length, accept-ranges');
        resHeaders.set('Cache-Control', 'public, max-age=31536000, immutable');

        return new Response(upstreamRes.body, {
          status: upstreamRes.status,
          statusText: upstreamRes.statusText,
          headers: resHeaders
        });
      } catch (err) {
        console.error(`[AudioGateway] Error fetching audio: ${err.message}`);
        return new Response(`Audio streaming error: ${err.message}`, {
          status: 502,
          headers: { 'Access-Control-Allow-Origin': '*' }
        });
      }
    }

    // A. Route Mission Control Inspector directly to Gemini Live worker
    if (url.pathname === '/inspect') {
      if (!env.GEMINI_WORKER) {
        console.error("[Gateway] ❌ FATAL: GEMINI_WORKER service binding missing!");
        return new Response(JSON.stringify({ error: "Gemini Live Worker unlinked" }), {
          status: 500,
          headers: { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' }
        });
      }
      return env.GEMINI_WORKER.fetch(request);
    }
    // A2. Route Miron QA Live Inspector directly to Miron QA worker
    if (url.pathname === '/qa-inspect') {
      if (!env.MIRON_QA_WORKER) {
        return new Response(JSON.stringify({ error: "Miron QA Worker unlinked" }), {
          status: 500,
          headers: { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' }
        });
      }
      return env.MIRON_QA_WORKER.fetch(request);
    }

    // B. Route AI Stage WebSocket connections directly to the Gemini Live edge worker service binding
    if (url.pathname === '/realtime-ai') {
      console.log(`[Gateway] 🔁 Forwarding /realtime-ai to GEMINI_WORKER service binding...`);
      if (!env.GEMINI_WORKER) {
          console.error("[Gateway] ❌ FATAL: GEMINI_WORKER service binding missing!");
          return new Response(JSON.stringify({error: "Gemini Live Worker unlinked"}), {status: 500, headers: {'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*'}});
      }

      if (request.headers.get("Upgrade") === "websocket") {
        const incomingOrigin = request.headers.get('Origin');
        if (incomingOrigin && !ALLOWED_ORIGINS.includes(incomingOrigin)) {
          console.error(`[Gateway] ⛔ Blocked unauthorized WebSocket origin: ${incomingOrigin}`);
          return new Response(JSON.stringify({ error: "Unauthorized Origin" }), { status: 403 });
        }

        let token = url.searchParams.get("token");
        const protocols = request.headers.get("Sec-WebSocket-Protocol");
        
        // Intercept token from WebSocket subprotocol array if not in URL
        if (!token && protocols && protocols.includes("access_token")) {
            const parts = protocols.split(',').map(p => p.trim());
            const idx = parts.indexOf("access_token");
            if (idx !== -1 && parts.length > idx + 1) {
                token = parts[idx + 1];
            }
        }

        if (!token) {
          console.error(`[Gateway] ⛔ Blocked WebSocket upgrade missing auth token`);
          return new Response(JSON.stringify({ error: "Missing Authentication Token" }), { status: 401 });
        }

        const authCheckRes = await fetch(`${REAL_SUPABASE_URL}/auth/v1/user`, {
          headers: { 'Authorization': `Bearer ${token}`, 'apikey': REAL_ANON_KEY }
        });
        if (!authCheckRes.ok) {
          console.error(`[Gateway] ⛔ Invalid auth token on WebSocket upgrade`);
          return new Response(JSON.stringify({ error: "Invalid Authentication Token" }), { status: 401 });
        }
        
        const authData = await authCheckRes.json();
        
        // Rewrite the request to inject the verified user ID and internal gateway secret
        const internalGatewaySecret = env.INTERNAL_GATEWAY_SECRET || 'linkup-internal-worker-secret-2026';
        const modifiedReqHeaders = new Headers(request.headers);
        modifiedReqHeaders.set('X-Verified-User-Id', authData.id);
        modifiedReqHeaders.set('X-Internal-Gateway-Secret', internalGatewaySecret);
        
        const doReq = new Request(request.url, {
            method: request.method,
            headers: modifiedReqHeaders,
            body: request.body
        });
        
        return env.GEMINI_WORKER.fetch(doReq);
      }

      // Ensure webhook HTTP POSTs also pass through transparently
      return env.GEMINI_WORKER.fetch(request);
    }
    // B2. Route dedicated Mid-Lecture Q&A WebSockets to MIRON_QA_WORKER
    if (url.pathname === '/miron-qa') {
      if (!env.MIRON_QA_WORKER) {
        return new Response(JSON.stringify({ error: "Miron QA Worker unlinked" }), {
          status: 500,
          headers: { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' }
        });
      }

      if (request.headers.get("Upgrade") === "websocket") {
        const incomingOrigin = request.headers.get('Origin');
        if (incomingOrigin && !ALLOWED_ORIGINS.includes(incomingOrigin)) {
          return new Response(JSON.stringify({ error: "Unauthorized Origin" }), { status: 403 });
        }

        let token = url.searchParams.get("token");
        const protocols = request.headers.get("Sec-WebSocket-Protocol");
        if (!token && protocols && protocols.includes("access_token")) {
          const parts = protocols.split(',').map(p => p.trim());
          const idx = parts.indexOf("access_token");
          if (idx !== -1 && parts.length > idx + 1) {
            token = parts[idx + 1];
          }
        }

        if (!token) {
          return new Response(JSON.stringify({ error: "Missing Authentication Token" }), { status: 401 });
        }

        const authCheckRes = await fetch(`${REAL_SUPABASE_URL}/auth/v1/user`, {
          headers: { 'Authorization': `Bearer ${token}`, 'apikey': REAL_ANON_KEY }
        });
        if (!authCheckRes.ok) {
          return new Response(JSON.stringify({ error: "Invalid Authentication Token" }), { status: 401 });
        }

        const authData = await authCheckRes.json();
        const internalGatewaySecret = env.INTERNAL_GATEWAY_SECRET || 'linkup-internal-worker-secret-2026';
        const modifiedReqHeaders = new Headers(request.headers);
        modifiedReqHeaders.set('X-Verified-User-Id', authData.id);
        modifiedReqHeaders.set('X-Internal-Gateway-Secret', internalGatewaySecret);

        const qaReq = new Request(request.url, {
          method: request.method,
          headers: modifiedReqHeaders,
          body: request.body
        });

        return env.MIRON_QA_WORKER.fetch(qaReq);
      }

      return env.MIRON_QA_WORKER.fetch(request);
    }

    // B. Clean Reverse Proxy to Supabase
    const incomingOrigin = request.headers.get('Origin');
    const requestedHeaders = request.headers.get('Access-Control-Request-Headers');
    const isExplicitOrigin = Boolean(incomingOrigin);
    const isOriginAllowed = isExplicitOrigin ? ALLOWED_ORIGINS.includes(incomingOrigin) : false;
    const resolvedCorsOrigin = isOriginAllowed ? incomingOrigin : ALLOWED_ORIGINS[0];
    
    // Identify Public Storage early for CORS bypass
    const isPublicStorage = url.pathname.startsWith('/storage/v1/object/public/');

    // 🔍 AUDIO DEBUG: log every request that touches an audio file
    const isAudioReq = isPublicStorage && /\.(mp3|m4a|wav|ogg|aac|opus)$/i.test(url.pathname);
    if (isAudioReq) {
      const h = (name) => request.headers.get(name) || '(none)';
      console.log(`[AudioDebug] ▶ ${request.method} ${url.pathname}${url.search}`);
      console.log(`[AudioDebug]   origin=${h('Origin')} | referer=${h('Referer')}`);
      console.log(`[AudioDebug]   range=${h('Range')} | accept=${h('Accept')}`);
      console.log(`[AudioDebug]   sec-fetch: dest=${h('Sec-Fetch-Dest')} mode=${h('Sec-Fetch-Mode')} site=${h('Sec-Fetch-Site')}`);
      console.log(`[AudioDebug]   acr-headers=${h('Access-Control-Request-Headers')} | acr-method=${h('Access-Control-Request-Method')}`);
      console.log(`[AudioDebug]   ua=${h('User-Agent')}`);
      console.log(`[AudioDebug]   colo=${request.cf && request.cf.colo} country=${request.cf && request.cf.country}`);
    }

    if (request.method === 'OPTIONS') {
      if (isPublicStorage) {
        return new Response(null, {
          headers: {
            'Access-Control-Allow-Origin': '*',
            'Access-Control-Allow-Methods': 'GET, HEAD, OPTIONS',
            'Access-Control-Allow-Headers': requestedHeaders || 'authorization, apikey, range, content-type',
            'Access-Control-Max-Age': '86400',
          }
        });
      }

      if (!isExplicitOrigin || !isOriginAllowed) {
        console.warn(`[Gateway] ⛔ Rejected Preflight from unapproved origin: ${incomingOrigin}`);
        return new Response(null, { status: 403 });
      }
      return new Response(null, {
        headers: {
          'Access-Control-Allow-Origin': incomingOrigin,
          'Access-Control-Allow-Methods': 'GET, POST, PUT, PATCH, DELETE, OPTIONS',
          'Access-Control-Allow-Headers': requestedHeaders || 'authorization, x-client-info, apikey, content-type, prefer, range, x-supabase-api-version',
          'Access-Control-Allow-Credentials': 'true',
          'Access-Control-Max-Age': '86400',
        }
      });
    }

    if (isExplicitOrigin && !isOriginAllowed && !isPublicStorage) {
      console.error(`[Gateway] ⛔ Blocked unauthorized request from: ${incomingOrigin}`);
      return new Response(JSON.stringify({ error: "Unauthorized environment" }), { 
        status: 403, 
        headers: { 'Content-Type': 'application/json' } 
      });
    }

    // C. Secure Phone + Password Authentication Resolver (Atomic SQL RPC)
    if (url.pathname === '/auth/phone-login') {
      if (request.method !== 'POST') {
        return new Response(JSON.stringify({ error: "METHOD_NOT_ALLOWED" }), { 
          status: 405, 
          headers: { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': resolvedCorsOrigin } 
        });
      }

      try {
        const { phone, password } = await request.json();
        if (!phone || !password) {
          return new Response(JSON.stringify({ error: "MISSING_FIELDS", message: "Phone and password are required." }), {
            status: 400,
            headers: { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': resolvedCorsOrigin }
          });
        }

        // 1. Single Atomic RPC Call to Supabase Database (Service Role Execution)
        const rpcRes = await fetch(`${REAL_SUPABASE_URL}/rest/v1/rpc/resolve_verified_phone_login_target`, {
          method: 'POST',
          headers: {
            'apikey': env.SUPABASE_SERVICE_ROLE_KEY,
            'Authorization': `Bearer ${env.SUPABASE_SERVICE_ROLE_KEY}`,
            'Content-Type': 'application/json'
          },
          body: JSON.stringify({ p_phone: phone })
        });

        if (!rpcRes.ok) {
          console.error(`[Gateway] Phone login target resolution failed: ${await rpcRes.text()}`);
          return new Response(JSON.stringify({ error: "SERVER_ERROR", message: "Database verification failed." }), {
            status: 500,
            headers: { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': resolvedCorsOrigin }
          });
        }

        const result = await rpcRes.json();

        // 2. Evaluate Status from PostgreSQL
        if (result.status !== 'OK') {
          const statusCodes = {
            'ACCOUNT_NOT_FOUND': 404,
            'UNVERIFIED_PHONE': 403,
            'SYNTHETIC_NO_PASSWORD': 400,
            'NO_EMAIL_ATTACHED': 400,
            'MISSING_FIELDS': 400
          };
          return new Response(JSON.stringify({
            error: result.status,
            message: result.message
          }), {
            status: statusCodes[result.status] || 400,
            headers: { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': resolvedCorsOrigin }
          });
        }

        // 3. Authenticate with Supabase GoTrue using resolved email
        const tokenRes = await fetch(`${REAL_SUPABASE_URL}/auth/v1/token?grant_type=password`, {
          method: 'POST',
          headers: {
            'apikey': REAL_ANON_KEY,
            'Content-Type': 'application/json'
          },
          body: JSON.stringify({ email: result.email, password })
        });

        const tokenData = await tokenRes.json();
        if (!tokenRes.ok) {
          return new Response(JSON.stringify({
            error: "INVALID_CREDENTIALS",
            message: "Invalid phone number or password. Please verify your credentials and try again."
          }), {
            status: 400,
            headers: { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': resolvedCorsOrigin }
          });
        }

        return new Response(JSON.stringify(tokenData), {
          status: 200,
          headers: {
            'Content-Type': 'application/json',
            'Access-Control-Allow-Origin': resolvedCorsOrigin,
            'Access-Control-Allow-Credentials': 'true'
          }
        });
      } catch (err) {
        console.error(`[Gateway] Phone login error: ${err.message}`);
        return new Response(JSON.stringify({ error: "INTERNAL_ERROR", message: err.message }), {
          status: 500,
          headers: { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': resolvedCorsOrigin }
        });
      }
    }

    const targetUrl = new URL(url.pathname + url.search, REAL_SUPABASE_URL);
    const modifiedHeaders = new Headers(request.headers);

    // Strip tracking headers for public storage to bypass Supabase's strict CORS rules upstream
    if (isPublicStorage) {
      modifiedHeaders.delete('Origin');
      modifiedHeaders.delete('Referer');
    }

    // Ensure apikey header is present for upstream Supabase dispatch
    if (!modifiedHeaders.get('apikey')) {
      modifiedHeaders.set('apikey', REAL_ANON_KEY);
    }
    if (!targetUrl.searchParams.has('apikey')) {
      targetUrl.searchParams.set('apikey', modifiedHeaders.get('apikey') || REAL_ANON_KEY);
    }

    // --- CLOUDFLARE GLOBAL EDGE CACHING LAYER (FREE TIER DEFENSE) ---
    const edgeCache = caches.default;
    const hasBypassParam = url.searchParams.has('nocache') || url.searchParams.has('cb') || url.searchParams.has('purge');

    // 1. Synthetic Cache Key & Book Shield Resolver for POST Book & Lecture Page Payloads
    let postCacheKey = null;
    let isShieldedBookPayload = false;
    let shieldUserId = null;
    const isBookReaderPost = request.method === 'POST' && url.pathname === '/functions/v1/book-reader';
    const isBookPageRpcPost = request.method === 'POST' && url.pathname === '/rest/v1/rpc/get_book_page_blocks';

    if (isBookReaderPost) {
      modifiedHeaders.set('X-Internal-Gateway-Secret', env.INTERNAL_GATEWAY_SECRET || 'linkup-internal-worker-secret-2026');
    }

    if (isBookReaderPost || isBookPageRpcPost) {
      try {
        const bodyClone = await request.clone().json();
        const shieldedActions = ['get_book_pages', 'get_book_mapped_questions', 'get_question_hint'];
        isShieldedBookPayload = isBookPageRpcPost || (isBookReaderPost && shieldedActions.includes(bodyClone?.action));

        if (isShieldedBookPayload) {
          shieldUserId = await resolveShieldUserId(request, env, ctx, REAL_SUPABASE_URL, REAL_ANON_KEY);
          if (!shieldUserId) {
            return new Response(JSON.stringify({ error: 'Authentication required to access curriculum materials.' }), {
              status: 401,
              headers: {
                'Content-Type': 'application/json',
                ...(isExplicitOrigin && isOriginAllowed ? { 'Access-Control-Allow-Origin': incomingOrigin, 'Access-Control-Allow-Credentials': 'true' } : {})
              }
            });
          }
        }

        if (!hasBypassParam) {
          if (isBookReaderPost) {
            const cacheableActions = ['get_book_pages', 'list_books', 'list_universities', 'get_book_mapped_questions', 'get_question_hint'];
            if (bodyClone.action && cacheableActions.includes(bodyClone.action)) {
              const sortedParams = Object.keys(bodyClone).sort().map(k => `${k}=${encodeURIComponent(String(bodyClone[k]))}`).join('&');
              postCacheKey = new Request(`https://cache.linkup.internal/book-reader-cache?${sortedParams}`, { method: 'GET' });
            }
          } else if (isBookPageRpcPost) {
            const pagesKey = Array.isArray(bodyClone.p_page_numbers)
              ? [...bodyClone.p_page_numbers].map(Number).filter(n => !isNaN(n)).sort((a, b) => a - b).join(',')
              : '';
            if (pagesKey) {
              const rpcKey = `book=${encodeURIComponent(String(bodyClone.p_book_id || ''))}&course=${encodeURIComponent(String(bodyClone.p_course_code || ''))}&pages=${pagesKey}`;
              postCacheKey = new Request(`https://cache.linkup.internal/book-page-rpc?${rpcKey}`, { method: 'GET' });
            }
          }
        }
      } catch (e) {}
    }

    // A. Intercept & Serve Cached POST Book Payload (0ms Supabase Egress + Per-User Shield)
    if (postCacheKey) {
      const cachedPostRes = await edgeCache.match(postCacheKey);
      if (cachedPostRes) {
        console.log(`[Gateway] ⚡ EDGE CACHE HIT (POST BOOK): ${url.pathname}`);
        const hitHeaders = new Headers(cachedPostRes.headers);
        if (isExplicitOrigin && isOriginAllowed) {
          hitHeaders.set('Access-Control-Allow-Origin', incomingOrigin);
          hitHeaders.set('Access-Control-Allow-Credentials', 'true');
        }
        hitHeaders.set('Access-Control-Expose-Headers', 'x-supabase-api-version, content-range, content-length, x-linkup-cache');
        hitHeaders.set('X-LinkUp-Cache', isShieldedBookPayload ? 'HIT-EDGE-SHIELD' : 'HIT-EDGE-POST');

        if (isShieldedBookPayload) {
          const cachedJson = await cachedPostRes.json();
          const watermarked = applyWatermarkToBookPayload(cachedJson, shieldUserId);
          const envelope = await encryptBookPayload(watermarked);
          hitHeaders.delete('content-length');
          hitHeaders.set('Content-Type', 'application/json');
          hitHeaders.set('Cache-Control', 'no-store');
          return new Response(JSON.stringify(envelope), {
            status: cachedPostRes.status,
            statusText: cachedPostRes.statusText,
            headers: hitHeaders
          });
        }

        return new Response(cachedPostRes.body, {
          status: cachedPostRes.status,
          statusText: cachedPostRes.statusText,
          headers: hitHeaders
        });
      }
    }

    // 2. Identify Public Cacheable GET Endpoints (Storage Assets, News Feed & Public Curriculum REST)
    const isPublicNewsFeed = request.method === 'GET' && url.pathname === '/functions/v1/news-feed';
    const isPublicCurriculumRest = request.method === 'GET' && (
      url.pathname === '/rest/v1/books' ||
      url.pathname === '/rest/v1/book_audio_lessons' ||
      url.pathname === '/rest/v1/course_visual_assets'
    );

    const hasRange = request.headers.has('range') || request.headers.has('Range');
    const isCacheableGet = !hasBypassParam && !hasRange && request.method === 'GET' && (isPublicStorage || isPublicNewsFeed || isPublicCurriculumRest);
    const isCfPopCacheableGet = !hasBypassParam && request.method === 'GET' && (isPublicStorage || isPublicNewsFeed || isPublicCurriculumRest);
    let getCacheKey = null;

    // B. Intercept & Serve Cached GET Assets
    if (isCacheableGet) {
      getCacheKey = new Request(url.toString(), { method: 'GET' });
      const cachedGetRes = await edgeCache.match(getCacheKey);
      if (cachedGetRes) {
        console.log(`[Gateway] ⚡ EDGE CACHE HIT (GET): ${url.pathname}`);
        if (isAudioReq) {
          console.log(`[AudioDebug] ◀ CACHE HIT status=${cachedGetRes.status} type=${cachedGetRes.headers.get('content-type')} length=${cachedGetRes.headers.get('content-length')}`);
        }
        const hitHeaders = new Headers(cachedGetRes.headers);
        if (isPublicStorage) {
          hitHeaders.set('Access-Control-Allow-Origin', '*');
          hitHeaders.delete('Access-Control-Allow-Credentials');
        } else if (isExplicitOrigin && isOriginAllowed) {
          hitHeaders.set('Access-Control-Allow-Origin', incomingOrigin);
          hitHeaders.set('Access-Control-Allow-Credentials', 'true');
        }
        hitHeaders.set('Access-Control-Expose-Headers', 'x-supabase-api-version, content-range, content-length, x-linkup-cache');
        hitHeaders.set('X-LinkUp-Cache', 'HIT-EDGE-GET');
        return new Response(cachedGetRes.body, {
          status: cachedGetRes.status,
          statusText: cachedGetRes.statusText,
          headers: hitHeaders
        });
      }
    }

    console.log(`[Gateway] 🔀 Proxying ${request.method} to: ${targetUrl.toString()}`);

    const init = {
      method: request.method,
      headers: modifiedHeaders,
      redirect: 'manual'
    };

    if (request.method !== 'GET' && request.method !== 'HEAD') {
      init.body = request.body;
    }

    // Direct Cloudflare edge cache directives (handles 206 byte-range audio slicing natively at POP)
    if (isCfPopCacheableGet) {
      const getTtl = isPublicStorage ? 2592000 : isPublicCurriculumRest ? 300 : 90;
      init.cf = {
        cacheEverything: true,
        cacheTtl: getTtl,
        cacheTtlByStatus: { "200-299": getTtl, 404: 1, "500-599": 0 }
      };
    }

    try {
      const response = await fetch(targetUrl.toString(), init);
      console.log(`[Gateway] ✅ Backend responded with HTTP ${response.status}`);
      if (isAudioReq) {
        console.log(`[AudioDebug] ◀ UPSTREAM status=${response.status} type=${response.headers.get('content-type')} length=${response.headers.get('content-length')} range=${response.headers.get('content-range')} accept-ranges=${response.headers.get('accept-ranges')}`);
        if (response.status >= 400) {
          response.clone().text().then(t => console.error(`[AudioDebug] ❌ upstream error body: ${t.slice(0, 300)}`)).catch(() => {});
        }
      }
      
      if (response.status === 101) return response;

      const responseHeaders = new Headers(response.headers);
      if (isPublicStorage) {
        responseHeaders.set('Access-Control-Allow-Origin', '*');
        responseHeaders.delete('Access-Control-Allow-Credentials');
      } else if (isExplicitOrigin && isOriginAllowed) {
        responseHeaders.set('Access-Control-Allow-Origin', incomingOrigin);
        responseHeaders.set('Access-Control-Allow-Credentials', 'true');
      }
      responseHeaders.set('Access-Control-Expose-Headers', 'x-supabase-api-version, content-range, content-length, x-linkup-cache');
      responseHeaders.set('X-LinkUp-Cache', 'MISS-UPSTREAM');

      // Populate Edge Cache on successful responses
      if (response.status === 200) {
        // Caching for Immutable Public Storage Assets
        if (isPublicStorage) {
          if (hasBypassParam) {
            responseHeaders.set('Cache-Control', 'no-cache, no-store, must-revalidate');
          } else {
            responseHeaders.set('Cache-Control', 'public, max-age=31536000, s-maxage=2592000, immutable');
            if (getCacheKey) {
              const toStore = new Response(response.clone().body, {
                status: response.status,
                statusText: response.statusText,
                headers: responseHeaders
              });
              ctx.waitUntil(edgeCache.put(getCacheKey, toStore));
              console.log(`[Gateway] 💾 Edge Cached Storage Asset: ${url.pathname}`);
            }
          }
        }

        // Caching for Public News Feed (90 seconds edge shield)
        if (isPublicNewsFeed && getCacheKey && !hasBypassParam) {
          responseHeaders.set('Cache-Control', 'public, max-age=30, s-maxage=90');
          const toStore = new Response(response.clone().body, {
            status: response.status,
            statusText: response.statusText,
            headers: responseHeaders
          });
          ctx.waitUntil(edgeCache.put(getCacheKey, toStore));
          console.log(`[Gateway] 💾 Edge Cached News Feed: ${url.pathname}`);
        }
        // Caching for Public Curriculum REST Reads (5-minute edge shield)
        if (isPublicCurriculumRest && getCacheKey && !hasBypassParam) {
          responseHeaders.set('Cache-Control', 'public, max-age=60, s-maxage=300');
          const toStore = new Response(response.clone().body, {
            status: response.status,
            statusText: response.statusText,
            headers: responseHeaders
          });
          ctx.waitUntil(edgeCache.put(getCacheKey, toStore));
          console.log(`[Gateway] 💾 Edge Cached Curriculum REST: ${url.pathname}`);
        }

        // Caching for Idempotent POST Book & Lecture Page Payloads (Stores Clean Payload Before User Shielding)
        if (postCacheKey && !hasBypassParam) {
          const maxAge = isBookPageRpcPost ? 3600 : 86400;
          const sMaxAge = isBookPageRpcPost ? 86400 : 604800;
          responseHeaders.set('Cache-Control', `public, max-age=${maxAge}, s-maxage=${sMaxAge}`);
          const toStore = new Response(response.clone().body, {
            status: response.status,
            statusText: response.statusText,
            headers: responseHeaders
          });
          ctx.waitUntil(edgeCache.put(postCacheKey, toStore));
          console.log(`[Gateway] 💾 Edge Cached POST Payload: ${url.pathname}`);
        }
      }

      if (isShieldedBookPayload && response.status === 200) {
        try {
          const rawJson = await response.json();
          const watermarked = applyWatermarkToBookPayload(rawJson, shieldUserId);
          const envelope = await encryptBookPayload(watermarked);
          responseHeaders.delete('content-length');
          responseHeaders.set('Content-Type', 'application/json');
          responseHeaders.set('Cache-Control', 'no-store');
          return new Response(JSON.stringify(envelope), {
            status: response.status,
            statusText: response.statusText,
            headers: responseHeaders
          });
        } catch (shieldErr) {
          console.error(`[Gateway] ❌ Book Shield processing failed: ${shieldErr.message}`);
        }
      }

      return new Response(response.body, {
        status: response.status,
        statusText: response.statusText,
        headers: responseHeaders
      });

    } catch (err) {
      console.error(`[Gateway] ❌ FATAL ERROR: ${err.message}`);
      return new Response(JSON.stringify({ error: "Gateway proxy error", details: err.message }), {
        status: 502,
        headers: { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' }
      });
    }
  }
};