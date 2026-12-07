// ==============================================================================
// QA INSPECTOR HUB (DURABLE OBJECT + REAL-TIME SSE LOG TERMINAL)
// ==============================================================================

export class QaInspectorHub {
  constructor(ctx, env) {
    this.ctx = ctx;
    this.env = env;
    this.logs = [];
    this.sseClients = new Set();

    this.ctx.blockConcurrencyWhile(async () => {
      try {
        const stored = await this.ctx.storage.get("qa_logs");
        if (Array.isArray(stored)) this.logs = stored;
      } catch (e) {}
    });
  }

  getHtml() {
    return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no" />
  <title>Miron QA Live Inspector</title>
  <style>
    * { box-sizing: border-box; margin: 0; padding: 0; }
    html, body {
      height: 100%;
      width: 100%;
      background: #070a12;
      color: #e2e8f0;
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, monospace;
      font-size: 12px;
      display: flex;
      flex-direction: column;
      overflow: hidden;
    }
    header {
      background: #0f172a;
      border-bottom: 1px solid #1e293b;
      padding: 10px 12px;
      display: flex;
      justify-content: space-between;
      align-items: center;
      gap: 8px;
      flex-shrink: 0;
    }
    .title-wrap { display: flex; align-items: center; gap: 8px; min-width: 0; }
    .dot { width: 9px; height: 9px; border-radius: 50%; background: #f59e0b; flex-shrink: 0; }
    .dot.ok { background: #10b981; box-shadow: 0 0 8px #10b981; }
    .dot.err { background: #f43f5e; }
    h1 { font-size: 13px; font-weight: 800; color: #f8fafc; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    .status-pill {
      font-size: 10px;
      padding: 2px 7px;
      border-radius: 99px;
      background: #1e293b;
      color: #94a3b8;
      white-space: nowrap;
    }
    #logs {
      flex: 1;
      overflow-y: auto;
      padding: 10px;
      display: flex;
      flex-direction: column;
      gap: 8px;
      -webkit-overflow-scrolling: touch;
    }
    .entry {
      background: #0f172a;
      border: 1px solid #1e293b;
      border-left: 3px solid #38bdf8;
      border-radius: 8px;
      padding: 8px 10px;
      display: flex;
      flex-direction: column;
      gap: 4px;
    }
    .entry.cat-ERROR { border-left-color: #f43f5e; background: rgba(244, 63, 94, 0.08); }
    .entry.cat-CLIENT_IN { border-left-color: #a855f7; }
    .entry.cat-GOOGLE_IN { border-left-color: #10b981; }
    .entry.cat-GOOGLE_OUT { border-left-color: #38bdf8; }
    .entry.cat-TOOL { border-left-color: #f59e0b; }
    .entry.cat-DIAGRAM { border-left-color: #06b6d4; }
    .entry.cat-QUIZ { border-left-color: #ec4899; }
    .meta {
      display: flex;
      justify-content: space-between;
      align-items: center;
      gap: 6px;
      flex-wrap: wrap;
      font-size: 10px;
      color: #64748b;
    }
    .badge {
      font-weight: 800;
      font-size: 9px;
      padding: 1px 6px;
      border-radius: 4px;
      background: #1e293b;
      color: #f8fafc;
      text-transform: uppercase;
    }
    .sess { color: #38bdf8; font-weight: 700; }
    .msg { color: #f1f5f9; word-break: break-word; line-height: 1.4; }
    .payload {
      background: #05080f;
      border: 1px solid #1e293b;
      border-radius: 6px;
      padding: 6px 8px;
      font-size: 10.5px;
      color: #94a3b8;
      white-space: pre-wrap;
      word-break: break-all;
      max-height: 240px;
      overflow-y: auto;
    }
    footer {
      background: #0f172a;
      border-top: 1px solid #1e293b;
      padding: 8px 10px calc(8px + env(safe-area-inset-bottom, 0px));
      display: flex;
      gap: 6px;
      flex-wrap: wrap;
      justify-content: space-between;
      align-items: center;
      flex-shrink: 0;
    }
    .btn-group { display: flex; gap: 6px; flex-wrap: wrap; }
    button {
      background: #1e293b;
      color: #f8fafc;
      border: 1px solid #334155;
      border-radius: 7px;
      padding: 7px 11px;
      font-size: 11px;
      font-weight: 700;
      cursor: pointer;
    }
    button.primary { background: #0284c7; border-color: #0284c7; color: #fff; }
    button.active { background: #065f46; border-color: #10b981; color: #6ee7b7; }
    .count { font-size: 10px; color: #94a3b8; }
  </style>
</head>
<body>
  <header>
    <div class="title-wrap">
      <div class="dot" id="dot"></div>
      <h1>Miron QA Inspector</h1>
    </div>
    <span class="status-pill" id="status">Connecting...</span>
  </header>

  <div id="logs"></div>

  <footer>
    <span class="count" id="count">0 logs</span>
    <div class="btn-group">
      <button class="primary" id="btn-copy" onclick="copyAll()">Copy Logs</button>
      <button id="btn-scroll" class="active" onclick="toggleScroll()">Auto-scroll: ON</button>
      <button onclick="clearServerLogs()">Clear</button>
    </div>
  </footer>

  <script>
    const logsEl = document.getElementById('logs');
    const dotEl = document.getElementById('dot');
    const statusEl = document.getElementById('status');
    const countEl = document.getElementById('count');
    const btnScroll = document.getElementById('btn-scroll');
    let autoScroll = true;
    const rawEntries = [];

    function esc(s) {
      return String(s).replace(/[&<>"]/g, c => ({ '&':'&','<':'<','>':'>','"':'"' }[c]));
    }

    function toggleScroll() {
      autoScroll = !autoScroll;
      btnScroll.textContent = 'Auto-scroll: ' + (autoScroll ? 'ON' : 'OFF');
      btnScroll.className = autoScroll ? 'active' : '';
      if (autoScroll) logsEl.scrollTop = logsEl.scrollHeight;
    }

    function renderEntry(item) {
      rawEntries.push(item);
      countEl.textContent = rawEntries.length + ' log(s)';
      const div = document.createElement('div');
      div.className = 'entry cat-' + (item.category || 'SYS');
      const dataStr = item.data !== null && item.data !== undefined
        ? (typeof item.data === 'string' ? item.data : JSON.stringify(item.data, null, 2))
        : '';
      div.innerHTML =
        '<div class="meta">' +
          '<span><span class="badge">' + esc(item.category || 'SYS') + '</span> <span class="sess">[' + esc(item.session || 'global') + ']</span></span>' +
          '<span>' + esc(item.time || '') + '</span>' +
        '</div>' +
        '<div class="msg">' + esc(item.message || '') + '</div>' +
        (dataStr ? '<pre class="payload">' + esc(dataStr) + '</pre>' : '');
      logsEl.appendChild(div);
      if (autoScroll) logsEl.scrollTop = logsEl.scrollHeight;
    }

    async function clearServerLogs() {
      rawEntries.length = 0;
      logsEl.innerHTML = '';
      countEl.textContent = '0 logs';
      try { await fetch('/qa-inspect?clear=1', { method: 'POST' }); } catch (e) {}
    }

    function copyAll() {
      const btn = document.getElementById('btn-copy');
      const txt = rawEntries.map(it => {
        const d = it.data !== null && it.data !== undefined
          ? '\\n' + (typeof it.data === 'string' ? it.data : JSON.stringify(it.data, null, 2))
          : '';
        return '[' + it.time + '] [' + it.session + '] [' + it.category + '] ' + it.message + d;
      }).join('\\n----------------------------------------\\n');

      const done = () => {
        btn.textContent = 'Copied!';
        setTimeout(() => { btn.textContent = 'Copy Logs'; }, 1500);
      };

      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(txt).then(done).catch(() => fallbackCopy(txt, done));
      } else {
        fallbackCopy(txt, done);
      }
    }

    function fallbackCopy(txt, done) {
      const ta = document.createElement('textarea');
      ta.value = txt;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      try { document.execCommand('copy'); } catch (e) {}
      document.body.removeChild(ta);
      done();
    }

    function connectSSE() {
      const es = new EventSource('/qa-inspect?stream=true');
      es.onopen = () => {
        dotEl.className = 'dot ok';
        statusEl.textContent = 'Live SSE';
      };
      es.onerror = () => {
        dotEl.className = 'dot err';
        statusEl.textContent = 'Reconnecting...';
      };
      es.onmessage = (e) => {
        try {
          const item = JSON.parse(e.data);
          renderEntry(item);
        } catch (err) {}
      };
    }
    connectSSE();
  </script>
</body>
</html>`;
  }

  async fetch(request) {
    const url = new URL(request.url);

    if (request.method === "POST" && url.pathname === "/internal-log") {
      try {
        const entry = await request.json();
        this.logs.push(entry);
        if (this.logs.length > 300) this.logs.shift();
        this.ctx.waitUntil(this.ctx.storage.put("qa_logs", this.logs));

        const ssePayload = new TextEncoder().encode(`data: ${JSON.stringify(entry)}\n\n`);
        for (const client of this.sseClients) {
          try {
            await client.writer.write(ssePayload);
          } catch (e) {
            this.sseClients.delete(client);
          }
        }
        return new Response("OK", { status: 200 });
      } catch (e) {
        return new Response(e.message, { status: 400 });
      }
    }

    if (request.method === "POST" && url.searchParams.get("clear") === "1") {
      this.logs = [];
      await this.ctx.storage.put("qa_logs", []);
      return new Response("Cleared", { status: 200 });
    }

    if (url.searchParams.get("stream") === "true" || request.headers.get("Accept") === "text/event-stream") {
      const { readable, writable } = new TransformStream();
      const writer = writable.getWriter();
      const clientObj = { writer };
      this.sseClients.add(clientObj);

      const enc = new TextEncoder();
      writer.write(enc.encode(`: connected\n\n`)).catch(() => {});
      for (const item of this.logs) {
        writer.write(enc.encode(`data: ${JSON.stringify(item)}\n\n`)).catch(() => {});
      }

      const pingTimer = setInterval(() => {
        writer.write(enc.encode(`: ping\n\n`)).catch(() => {
          clearInterval(pingTimer);
          this.sseClients.delete(clientObj);
        });
      }, 15000);

      request.signal.addEventListener("abort", () => {
        clearInterval(pingTimer);
        this.sseClients.delete(clientObj);
        try { writer.close(); } catch (e) {}
      });

      return new Response(readable, {
        headers: {
          "Content-Type": "text/event-stream; charset=utf-8",
          "Cache-Control": "no-cache, no-transform",
          "Connection": "keep-alive",
          "X-Accel-Buffering": "no",
          "Access-Control-Allow-Origin": "*"
        }
      });
    }

    return new Response(this.getHtml(), {
      headers: { "Content-Type": "text/html; charset=utf-8" }
    });
  }
}

export async function emitQaLog(env, session, category, message, data = null) {
  const entry = {
    id: crypto.randomUUID().slice(0, 8),
    time: new Date().toISOString().split("T")[1].slice(0, 12),
    session,
    category,
    message,
    data
  };
  console.log(`[MironQA|${session}|${category}] ${message}`, data ? JSON.stringify(data).slice(0, 400) : "");
  if (!env?.QA_INSPECTOR) return;
  try {
    const id = env.QA_INSPECTOR.idFromName("global");
    const stub = env.QA_INSPECTOR.get(id);
    await stub.fetch("https://miron-qa-worker/internal-log", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(entry)
    });
  } catch (e) {}
}