import { renderMissionControlHtml } from './missionControlHtml.js';

const STORAGE_KEY = 'mc_state_v1';

function getEatNowParts() {
  const now = new Date(Date.now() + 3 * 3600 * 1000);
  const iso = now.toISOString();
  return {
    monthKey: iso.slice(0, 7),
    dayKey: iso.slice(0, 10),
    hourKey: iso.slice(0, 13),
    timeStr: iso.slice(11, 19)
  };
}

function emptyCategoryMap() {
  return {
    rest: { req: 0, origin: 0, hit: 0, bytesBurned: 0, bytesSaved: 0, errors: 0 },
    rpc: { req: 0, origin: 0, hit: 0, bytesBurned: 0, bytesSaved: 0, errors: 0 },
    function: { req: 0, origin: 0, hit: 0, bytesBurned: 0, bytesSaved: 0, errors: 0 },
    storage: { req: 0, origin: 0, hit: 0, bytesBurned: 0, bytesSaved: 0, errors: 0 },
    auth: { req: 0, origin: 0, hit: 0, bytesBurned: 0, bytesSaved: 0, errors: 0 },
    realtime: { req: 0, origin: 0, hit: 0, bytesBurned: 0, bytesSaved: 0, errors: 0 }
  };
}

function createInitialState() {
  const { monthKey, dayKey } = getEatNowParts();
  return {
    monthKey,
    dayKey,
    totals: {
      reqTotal: 0,
      reqOrigin: 0,
      reqEdgeHit: 0,
      errors: 0,
      bytesBurned: 0,
      bytesSaved: 0,
      reqBytesTotal: 0,
      totalMs: 0,
      todayReq: 0,
      todayOrigin: 0,
      todayEdgeHit: 0,
      todayErrors: 0,
      todayBytesBurned: 0,
      todayBytesSaved: 0
    },
    byCategory: emptyCategoryMap(),
    routes: {},
    hourly: {},
    recentEvents: []
  };
}

export class TelemetryHub {
  constructor(ctx, env) {
    this.ctx = ctx;
    this.env = env;
    this.state = createInitialState();
    this.sseClients = new Set();
    this.lastWatcherSeenAt = 0;
    this.dirty = false;
    this.saveTimer = null;
    this.minuteBuckets = [];

    this.ctx.blockConcurrencyWhile(async () => {
      try {
        const stored = await this.ctx.storage.get(STORAGE_KEY);
        if (stored && typeof stored === 'object') {
          this.state = {
            ...createInitialState(),
            ...stored,
            totals: { ...createInitialState().totals, ...(stored.totals || {}) },
            byCategory: { ...emptyCategoryMap(), ...(stored.byCategory || {}) }
          };
        }
      } catch (e) {}
    });
  }

  isWatching() {
    return this.sseClients.size > 0 || (Date.now() - this.lastWatcherSeenAt < 30000);
  }

  scheduleSave() {
    this.dirty = true;
    if (this.saveTimer) return;
    this.saveTimer = setTimeout(() => {
      this.saveTimer = null;
      if (!this.dirty) return;
      this.dirty = false;
      this.ctx.waitUntil(this.ctx.storage.put(STORAGE_KEY, this.state));
    }, 3500);
  }

  rolloverClock() {
    const { monthKey, dayKey } = getEatNowParts();
    if (this.state.monthKey !== monthKey) {
      this.state = createInitialState();
      return;
    }
    if (this.state.dayKey !== dayKey) {
      this.state.dayKey = dayKey;
      this.state.totals.todayReq = 0;
      this.state.totals.todayOrigin = 0;
      this.state.totals.todayEdgeHit = 0;
      this.state.totals.todayErrors = 0;
      this.state.totals.todayBytesBurned = 0;
      this.state.totals.todayBytesSaved = 0;
    }
  }

  computeRpm() {
    const cutoff = Date.now() - 60000;
    this.minuteBuckets = this.minuteBuckets.filter(b => b.ts >= cutoff);
    return this.minuteBuckets.reduce((sum, b) => sum + b.count, 0);
  }

  applySummary(summary) {
    if (!summary || !Array.isArray(summary.routes)) return;
    this.rolloverClock();
    const { hourKey } = getEatNowParts();

    if (!this.state.hourly[hourKey]) {
      this.state.hourly[hourKey] = { hour: hourKey, req: 0, origin: 0, hit: 0, bytesBurned: 0, bytesSaved: 0, errors: 0 };
    }
    const hBucket = this.state.hourly[hourKey];
    let batchReqCount = 0;

    for (const r of summary.routes) {
      const cat = this.state.byCategory[r.category] ? r.category : 'rest';
      const req = r.req || 0;
      const origin = r.origin || 0;
      const hit = r.hit || 0;
      const errors = r.errors || 0;
      const burned = r.bytesBurned || 0;
      const saved = r.bytesSaved || 0;
      const totalMs = r.totalMs || 0;

      batchReqCount += req;

      this.state.totals.reqTotal += req;
      this.state.totals.reqOrigin += origin;
      this.state.totals.reqEdgeHit += hit;
      this.state.totals.errors += errors;
      this.state.totals.bytesBurned += burned;
      this.state.totals.bytesSaved += saved;
      this.state.totals.reqBytesTotal += (r.reqBytes || 0);
      this.state.totals.totalMs += totalMs;

      this.state.totals.todayReq += req;
      this.state.totals.todayOrigin += origin;
      this.state.totals.todayEdgeHit += hit;
      this.state.totals.todayErrors += errors;
      this.state.totals.todayBytesBurned += burned;
      this.state.totals.todayBytesSaved += saved;

      const cObj = this.state.byCategory[cat];
      cObj.req += req;
      cObj.origin += origin;
      cObj.hit += hit;
      cObj.errors += errors;
      cObj.bytesBurned += burned;
      cObj.bytesSaved += saved;

      hBucket.req += req;
      hBucket.origin += origin;
      hBucket.hit += hit;
      hBucket.errors += errors;
      hBucket.bytesBurned += burned;
      hBucket.bytesSaved += saved;

      const key = `${cat}:${r.label}`;
      if (!this.state.routes[key]) {
        this.state.routes[key] = {
          label: r.label,
          category: cat,
          req: 0,
          origin: 0,
          hit: 0,
          errors: 0,
          bytesBurned: 0,
          bytesSaved: 0,
          totalMs: 0
        };
      }
      const routeRec = this.state.routes[key];
      routeRec.req += req;
      routeRec.origin += origin;
      routeRec.hit += hit;
      routeRec.errors += errors;
      routeRec.bytesBurned += burned;
      routeRec.bytesSaved += saved;
      routeRec.totalMs += totalMs;
    }

    if (batchReqCount > 0) {
      this.minuteBuckets.push({ ts: Date.now(), count: batchReqCount });
    }

    // Prune hourly buckets to latest 24 hours
    const hKeys = Object.keys(this.state.hourly).sort();
    if (hKeys.length > 24) {
      for (const oldKey of hKeys.slice(0, hKeys.length - 24)) {
        delete this.state.hourly[oldKey];
      }
    }

    // Prune routes map if > 140 entries
    const rKeys = Object.keys(this.state.routes);
    if (rKeys.length > 140) {
      rKeys.sort((a, b) => (this.state.routes[b].bytesBurned + this.state.routes[b].req * 512) - (this.state.routes[a].bytesBurned + this.state.routes[a].req * 512));
      for (const dropKey of rKeys.slice(120)) {
        delete this.state.routes[dropKey];
      }
    }

    this.scheduleSave();
  }

  getSnapshot() {
    this.rolloverClock();
    const routesArr = Object.values(this.state.routes)
      .sort((a, b) => (b.bytesBurned - a.bytesBurned) || (b.req - a.req))
      .slice(0, 30);
    const hourlyArr = Object.values(this.state.hourly).sort((a, b) => a.hour.localeCompare(b.hour));

    return {
      monthKey: this.state.monthKey,
      dayKey: this.state.dayKey,
      rpm: this.computeRpm(),
      totals: this.state.totals,
      byCategory: this.state.byCategory,
      routes: routesArr,
      hourly: hourlyArr
    };
  }

  broadcastSse(payloadObj) {
    if (this.sseClients.size === 0) return;
    const encoded = new TextEncoder().encode(`data: ${JSON.stringify(payloadObj)}\n\n`);
    for (const client of this.sseClients) {
      client.writer.write(encoded).catch(() => {
        this.sseClients.delete(client);
      });
    }
  }

  async fetch(request) {
    const url = new URL(request.url);

    if (url.pathname === '/internal-ingest' && request.method === 'POST') {
      try {
        const body = await request.json();
        if (body.summary) this.applySummary(body.summary);
        if (Array.isArray(body.events) && body.events.length > 0) {
          for (const ev of body.events) {
            this.state.recentEvents.push(ev);
          }
          if (this.state.recentEvents.length > 120) {
            this.state.recentEvents = this.state.recentEvents.slice(-120);
          }
          this.scheduleSave();
        }

        if (this.sseClients.size > 0) {
          this.broadcastSse({
            snapshot: this.getSnapshot(),
            events: Array.isArray(body.events) ? body.events : []
          });
        }

        return new Response(JSON.stringify({ watching: this.isWatching() }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' }
        });
      } catch (e) {
        return new Response(JSON.stringify({ error: e.message }), { status: 400 });
      }
    }

    if (url.pathname === '/mission-control/clear' && request.method === 'POST') {
      this.state = createInitialState();
      this.minuteBuckets = [];
      await this.ctx.storage.put(STORAGE_KEY, this.state);
      this.broadcastSse({ snapshot: this.getSnapshot(), events: [] });
      return new Response(JSON.stringify({ ok: true }), {
        headers: { 'Content-Type': 'application/json' }
      });
    }

    if (url.pathname === '/mission-control/snapshot') {
      this.lastWatcherSeenAt = Date.now();
      return new Response(JSON.stringify({
        snapshot: this.getSnapshot(),
        recentEvents: this.state.recentEvents.slice(-60)
      }), {
        headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' }
      });
    }

    if (url.pathname === '/mission-control/stream') {
      this.lastWatcherSeenAt = Date.now();
      const { readable, writable } = new TransformStream();
      const writer = writable.getWriter();
      const clientObj = { writer };
      this.sseClients.add(clientObj);

      const enc = new TextEncoder();
      writer.write(enc.encode(`: connected\n\n`)).catch(() => {});

      const pingTimer = setInterval(() => {
        this.lastWatcherSeenAt = Date.now();
        writer.write(enc.encode(`: ping\n\n`)).catch(() => {
          clearInterval(pingTimer);
          this.sseClients.delete(clientObj);
        });
      }, 15000);

      request.signal.addEventListener('abort', () => {
        clearInterval(pingTimer);
        this.sseClients.delete(clientObj);
        try { writer.close(); } catch (e) {}
      });

      return new Response(readable, {
        headers: {
          'Content-Type': 'text/event-stream; charset=utf-8',
          'Cache-Control': 'no-cache, no-transform',
          'Connection': 'keep-alive',
          'X-Accel-Buffering': 'no'
        }
      });
    }

    return new Response('TelemetryHub Active', { status: 200 });
  }
}

export async function handleMissionControlRequest(request, env, ctx) {
  const url = new URL(request.url);
  const configuredKey = env.MISSION_CONTROL_KEY;

  if (url.pathname === '/mission-control') {
    const providedKey = url.searchParams.get('key') || request.headers.get('x-mc-key') || '';
    const authRequired = Boolean(configuredKey && providedKey !== configuredKey);
    return new Response(renderMissionControlHtml({ authRequired }), {
      headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' }
    });
  }

  if (configuredKey) {
    const providedKey = url.searchParams.get('key') || request.headers.get('x-mc-key') || '';
    if (providedKey !== configuredKey) {
      return new Response(JSON.stringify({ error: 'Unauthorized Mission Control key' }), {
        status: 401,
        headers: { 'Content-Type': 'application/json' }
      });
    }
  }

  if (!env.TELEMETRY_HUB) {
    return new Response(JSON.stringify({ error: 'TELEMETRY_HUB binding missing' }), {
      status: 500,
      headers: { 'Content-Type': 'application/json' }
    });
  }

  const hubId = env.TELEMETRY_HUB.idFromName('global-nasa-hud');
  const stub = env.TELEMETRY_HUB.get(hubId);
  return stub.fetch(request);
}

// ==============================================================================
// ISOLATE BATCH TRACKER (ZERO-IDLE-COST GATEWAY INTERCEPTOR)
// ==============================================================================
const isolateState = {
  watching: false,
  lastCheckAt: 0,
  lastFlushAt: 0,
  flushScheduled: false,
  routes: new Map(),
  events: []
};

export function classifySupabaseRoute(url, method, postAction = null) {
  const p = url.pathname;
  if (p.startsWith('/rest/v1/rpc/')) {
    const fn = p.slice('/rest/v1/rpc/'.length).split('/')[0];
    return { category: 'rpc', label: `rpc/${fn}` };
  }
  if (p.startsWith('/rest/v1/')) {
    const tbl = p.slice('/rest/v1/'.length).split('/')[0] || 'root';
    return { category: 'rest', label: `rest/${tbl}` };
  }
  if (p.startsWith('/functions/v1/')) {
    const fn = p.slice('/functions/v1/'.length).split('/')[0] || 'unknown';
    return { category: 'function', label: postAction ? `fn/${fn}:${postAction}` : `fn/${fn}` };
  }
  if (p.startsWith('/storage/v1/')) {
    const clean = p.replace(/^\/storage\/v1\/object\/(?:public|sign|authenticated)\//, '').replace(/^\/storage\/v1\//, '');
    const parts = clean.split('/').filter(Boolean);
    const shortName = parts.length > 2 ? `${parts[0]}/.../${parts[parts.length - 1]}` : parts.join('/');
    return { category: 'storage', label: `storage/${shortName || 'asset'}` };
  }
  if (p.startsWith('/auth/')) {
    const sub = p.replace(/^\/auth\/v1\//, '').replace(/^\/auth\//, '');
    return { category: 'auth', label: `auth/${sub || 'session'}` };
  }
  if (p.startsWith('/realtime/')) {
    return { category: 'realtime', label: 'realtime/ws' };
  }
  return { category: 'rest', label: `${method}:${p}` };
}

function recordIsolateTelemetry(env, ctx, entry) {
  if (!env?.TELEMETRY_HUB) return;

  const key = `${entry.category}:${entry.label}`;
  let agg = isolateState.routes.get(key);
  if (!agg) {
    agg = {
      label: entry.label,
      category: entry.category,
      req: 0,
      origin: 0,
      hit: 0,
      errors: 0,
      bytesBurned: 0,
      bytesSaved: 0,
      reqBytes: 0,
      totalMs: 0
    };
    isolateState.routes.set(key, agg);
  }

  const isErr = Number(entry.status) >= 400;
  agg.req += 1;
  if (entry.isHit) {
    agg.hit += 1;
    agg.bytesSaved += (entry.resBytes || 0);
  } else {
    agg.origin += 1;
    agg.bytesBurned += (entry.resBytes || 0);
  }
  if (isErr) agg.errors += 1;
  agg.reqBytes += (entry.reqBytes || 0);
  agg.totalMs += (entry.durationMs || 0);

  isolateState.events.push({
    time: getEatNowParts().timeStr,
    method: entry.method,
    category: entry.category,
    label: entry.label,
    path: entry.path,
    status: entry.status,
    durationMs: entry.durationMs,
    reqBytes: entry.reqBytes || 0,
    resBytes: entry.resBytes || 0,
    isHit: Boolean(entry.isHit),
    cacheTag: entry.cacheTag || '-'
  });
  if (isolateState.events.length > 25) {
    isolateState.events.shift();
  }

  const now = Date.now();
  const intervalMs = isolateState.watching ? 800 : (isolateState.lastFlushAt === 0 ? 1500 : 15000);
  const dueByCount = isolateState.watching ? isolateState.events.length >= 12 : isolateState.routes.size >= 35;

  if (now - isolateState.lastFlushAt >= intervalMs || dueByCount) {
    flushIsolateTelemetry(env, ctx);
  } else if (!isolateState.flushScheduled) {
    isolateState.flushScheduled = true;
    const delay = Math.max(250, intervalMs - (now - isolateState.lastFlushAt));
    try {
      ctx.waitUntil(new Promise(resolve => {
        setTimeout(() => {
          isolateState.flushScheduled = false;
          flushIsolateTelemetry(env, ctx).finally(resolve);
        }, delay);
      }));
    } catch (e) {
      isolateState.flushScheduled = false;
    }
  }
}

async function flushIsolateTelemetry(env, ctx) {
  if (!env?.TELEMETRY_HUB) return;
  if (isolateState.routes.size === 0 && isolateState.events.length === 0) return;

  isolateState.lastFlushAt = Date.now();
  const routesSnapshot = Array.from(isolateState.routes.values());
  const eventsSnapshot = isolateState.watching
    ? isolateState.events.splice(0, isolateState.events.length)
    : isolateState.events.slice(-8);

  if (!isolateState.watching) {
    isolateState.events = [];
  }
  isolateState.routes.clear();

  const p = (async () => {
    try {
      const hubId = env.TELEMETRY_HUB.idFromName('global-nasa-hud');
      const stub = env.TELEMETRY_HUB.get(hubId);
      const res = await stub.fetch('https://linkup-gateway.internal/internal-ingest', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          summary: { routes: routesSnapshot },
          events: eventsSnapshot
        })
      });
      if (res.ok) {
        const data = await res.json();
        isolateState.watching = Boolean(data?.watching);
        isolateState.lastCheckAt = Date.now();
      }
    } catch (e) {}
  })();

  try {
    ctx.waitUntil(p);
  } catch (e) {}
  return p;
}

export function wrapResponseWithTelemetry(request, env, ctx, response, responseHeaders, meta) {
  const cl = response.headers.get('content-length');
  const reqCl = parseInt(request.headers.get('content-length') || '0', 10) || meta.reqBytes || 0;
  const durationMs = Math.max(0, Date.now() - (meta.reqStart || Date.now()));

  if (cl !== null && /^\d+$/.test(cl)) {
    recordIsolateTelemetry(env, ctx, {
      ...meta,
      reqBytes: reqCl,
      resBytes: parseInt(cl, 10),
      status: response.status,
      durationMs
    });
    return new Response(response.body, {
      status: response.status,
      statusText: response.statusText,
      headers: responseHeaders
    });
  }

  if (!response.body || response.status === 101 || response.status === 204 || response.status === 304 || request.method === 'HEAD') {
    recordIsolateTelemetry(env, ctx, {
      ...meta,
      reqBytes: reqCl,
      resBytes: 0,
      status: response.status,
      durationMs
    });
    return new Response(response.body, {
      status: response.status,
      statusText: response.statusText,
      headers: responseHeaders
    });
  }

  let streamedBytes = 0;
  const ts = new TransformStream({
    transform(chunk, controller) {
      streamedBytes += chunk.byteLength;
      controller.enqueue(chunk);
    },
    flush() {
      recordIsolateTelemetry(env, ctx, {
        ...meta,
        reqBytes: reqCl,
        resBytes: streamedBytes,
        status: response.status,
        durationMs: Math.max(0, Date.now() - (meta.reqStart || Date.now()))
      });
    }
  });

  response.body.pipeTo(ts.writable).catch(() => {});

  return new Response(ts.readable, {
    status: response.status,
    statusText: response.statusText,
    headers: responseHeaders
  });
}

export function recordDirectTelemetry(request, env, ctx, meta) {
  const reqCl = parseInt(request.headers.get('content-length') || '0', 10) || meta.reqBytes || 0;
  recordIsolateTelemetry(env, ctx, {
    ...meta,
    reqBytes: reqCl,
    durationMs: Math.max(0, Date.now() - (meta.reqStart || Date.now()))
  });
}