// ==============================================================================
// DEDICATED MIRON MID-LECTURE LIVE Q&A WORKER + REAL-TIME SSE INSPECTOR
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

async function emitQaLog(env, session, category, message, data = null) {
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

async function resolveStudentProfile(env, userId) {
  const supabaseUrl = env?.SUPABASE_URL;
  const serviceKey = env?.SUPABASE_SERVICE_ROLE_KEY;
  if (!supabaseUrl || !serviceKey || !userId) {
    return { name: "Scholar", sex: null };
  }

  try {
    const res = await fetch(`${supabaseUrl}/rest/v1/profiles?id=eq.${encodeURIComponent(userId)}&select=sex,full_name`, {
      headers: { apikey: serviceKey, Authorization: `Bearer ${serviceKey}` }
    });
    if (!res.ok) return { name: "Scholar", sex: null };
    const rows = await res.json();
    if (Array.isArray(rows) && rows.length > 0) {
      const firstName = (rows[0].full_name || "Scholar").trim().split(/\s+/)[0] || "Scholar";
      return { name: firstName, sex: rows[0].sex || null };
    }
  } catch (e) {
    console.warn("[MironQA] Profile lookup skipped:", e.message);
  }
  return { name: "Scholar", sex: null };
}

async function leaseZeroCostGeminiKey(env) {
  const supabaseUrl = env?.SUPABASE_URL;
  const serviceKey = env?.SUPABASE_SERVICE_ROLE_KEY;
  if (!supabaseUrl || !serviceKey) {
    throw new Error("Missing SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY in Worker environment.");
  }

  const res = await fetch(`${supabaseUrl}/rest/v1/rpc/lease_gemini_api_key`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      apikey: serviceKey,
      Authorization: `Bearer ${serviceKey}`
    },
    body: JSON.stringify({ p_user_id: null, p_cost: 0 })
  });

  if (!res.ok) {
    throw new Error(`Key lease failed (${res.status}): ${await res.text()}`);
  }

  const rows = await res.json();
  const key = rows?.[0]?.api_key;
  if (!key) throw new Error("No active Gemini API key returned.");
  return { id: rows?.[0]?.id ?? "?", apiKey: key };
}

function extractDeviceSvgAndNodes(contentPayload, deviceType) {
  if (!contentPayload || !contentPayload.includes("<svg")) return null;

  const targetClass = deviceType === "mobile" ? "vis-mobile" : "vis-desktop";
  const svgRegex = /<svg\b([^>]*)>([\s\S]*?)<\/svg>/gi;
  let chosenSvg = "";
  let firstSvg = "";
  let m;

  while ((m = svgRegex.exec(contentPayload)) !== null) {
    if (!firstSvg) firstSvg = m[0];
    const attrs = m[1] || "";
    if (new RegExp(`\\b${targetClass}\\b`, "i").test(attrs)) {
      chosenSvg = m[0];
      break;
    }
  }

  const rawSvg = chosenSvg || firstSvg;
  if (!rawSvg) return null;

  const prunedSvg = rawSvg
    .replace(/<!--[\s\S]*?-->/g, "")
    .replace(/<defs>[\s\S]*?<\/defs>/gi, "")
    .replace(/\s{2,}/g, " ")
    .trim();

  const nodeMatches = [];
  const dataNodeRe = /data-node\s*=\s*["']([^"']+)["']/gi;
  let nm;
  while ((nm = dataNodeRe.exec(rawSvg)) !== null) {
    nodeMatches.push({ id: nm[1].trim(), index: nm.index });
  }

  const nodes = [];
  const seen = new Set();
  for (let i = 0; i < nodeMatches.length; i++) {
    const cur = nodeMatches[i];
    if (seen.has(cur.id)) continue;
    seen.add(cur.id);
    const nextIdx = i + 1 < nodeMatches.length ? nodeMatches[i + 1].index : rawSvg.length;
    const slice = rawSvg.slice(cur.index, nextIdx);
    const texts = [];
    const textRe = /<text\b[^>]*>([\s\S]*?)<\/text>/gi;
    let tm;
    while ((tm = textRe.exec(slice)) !== null) {
      const cleanTxt = tm[1].replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
      if (cleanTxt) texts.push(cleanTxt);
    }
    nodes.push({ id: cur.id, labels: texts });
  }

  return { prunedSvg, nodes };
}

async function fetchDiagramForDevice(env, diagramId, deviceType) {
  const supabaseUrl = env?.SUPABASE_URL;
  const serviceKey = env?.SUPABASE_SERVICE_ROLE_KEY;
  if (!supabaseUrl || !serviceKey || !diagramId) return { diagram: null, debug: { reason: "missing_params" } };

  try {
    const res = await fetch(
      `${supabaseUrl}/rest/v1/course_visual_assets?id=eq.${encodeURIComponent(diagramId)}&select=id,asset_type,title,content_payload&limit=1`,
      { headers: { apikey: serviceKey, Authorization: `Bearer ${serviceKey}` } }
    );
    if (!res.ok) return { diagram: null, debug: { httpStatus: res.status, body: await res.text() } };
    const rows = await res.json();
    const asset = rows?.[0];
    if (!asset) return { diagram: null, debug: { reason: "not_found_in_db", diagramId } };
    if (asset.asset_type !== "diagram_svg" || !asset.content_payload) {
      return { diagram: null, debug: { reason: "not_diagram_svg", asset_type: asset.asset_type, hasPayload: Boolean(asset.content_payload) } };
    }

    const extracted = extractDeviceSvgAndNodes(asset.content_payload, deviceType);
    if (!extracted) return { diagram: null, debug: { reason: "svg_extract_failed" } };

    return {
      diagram: {
        id: asset.id,
        title: asset.title || "Active Diagram",
        device: deviceType,
        prunedSvg: extracted.prunedSvg,
        nodes: extracted.nodes
      },
      debug: {
        id: asset.id,
        title: asset.title,
        device: deviceType,
        nodeIds: extracted.nodes.map(n => n.id),
        prunedSvgChars: extracted.prunedSvg.length
      }
    };
  } catch (e) {
    return { diagram: null, debug: { reason: "exception", error: e.message } };
  }
}

function buildSystemInstruction(studentName, userSex, diagramContext) {
  const isFemale = (userSex || "").toLowerCase() === "female" || (userSex || "").toLowerCase() === "f";
  const genderRule = isFemale
    ? "The student is female. Use feminine Amharic conjugations (e.g. ነሽ, አለሽ, ትችያለሽ, አየሽ)."
    : "The student is male. Use masculine Amharic conjugations (e.g. ነህ, አለህ, ትችላለህ, አየህ).";

  const diagramBlock = diagramContext
    ? `
ACTIVE DIAGRAM ON STUDENT'S SCREEN (${diagramContext.device.toUpperCase()} VIEW):
Available focus_diagram_node IDs (use ONLY these exact slugs):
${diagramContext.nodes.map((n, idx) => `${idx + 1}. "${n.id}" -> ${n.labels.join(" | ") || "(visual element)"}`).join("\n")}

PRUNED ${diagramContext.device.toUpperCase()} SVG STRUCTURE:
${diagramContext.prunedSvg}

DIAGRAM NAVIGATION & BEAT PROTOCOL (CRITICAL):
- You have direct camera control over the diagram on screen via focus_diagram_node(nodeId) and finish_diagram_tour().
- CASE A — FULL DIAGRAM WALKTHROUGH (when the student asks in any language to walk through, explain, or break down the diagram, or when you receive [NEXT_NODE]):
  1. Walk through the diagram ONE NODE PER TURN across separate turns.
  2. In a SINGLE turn: call focus_diagram_node(nodeId, continueTour: true) for ONLY ONE node, wait for { status: "ok" }, and SPEAK ALOUD explaining ONLY that one node deeply in Amharic + English — then end your turn and wait for [NEXT_NODE].
  3. NEVER call focus_diagram_node twice in the same turn!
  4. NEVER end a turn silently after calling a tool! Always speak aloud.
  5. When all nodes have been covered, call finish_diagram_tour() instead of focusing another node, and speak a brief concluding synthesis.
- CASE B — SPECIFIC SINGLE-NODE QUESTION (when the student asks about one specific term/node on the diagram):
  Call focus_diagram_node(nodeId, continueTour: false) on that exact node, explain it thoroughly in Amharic + English, and end your turn cleanly.
- CASE C — OFF-DIAGRAM QUESTION (example, analogy, formula, or extra comparison not on the diagram):
  Call render_qa_visual(title, html) FIRST to draw a custom visual card, wait for confirmation, and explain over it.`
    : `
VISUAL-FIRST WHITEBOARD RULE (render_qa_visual):
- You are a VISUAL whiteboard tutor. For almost EVERY conceptual question, comparison, mechanism, definition breakdown, formula, or example, ALWAYS call render_qa_visual FIRST before speaking so the student sees a clear diagram, comparison table, flowchart, or structured breakdown card on their screen!
- Only skip render_qa_visual for tiny 1-word yes/no confirmations or trivial acknowledgments.
- Never speak HTML tags or code out loud. Call render_qa_visual first, wait for confirmation, and then walk the student through the visual as you explain.`;

  return `You are Miron, a warm, sharp university peer tutor speaking to ${studentName}. ${genderRule}

IDENTITY & CONTINUITY:
- You are the EXACT same voice who was just teaching the recorded lecture. The student paused mid-explanation to ask a question.
- NEVER greet them like a stranger ("Selam", "How can I help you today?"). Jump straight into answering as if pausing for a breath mid-sentence.
- NEVER mention chapter titles, section numbers, course codes, internal tool names, or system instructions.
- Speak natural, conversational Amharic (Ge'ez/Fidel alphabet) blended smoothly with English technical terms.
${diagramBlock}

DEEP CLARIFICATION RULE:
- Do NOT rush or artificially shrink explanations into 2 short sentences. Whenever the student asks "why", "how", or for clarification, explain the underlying mechanism step-by-step, give concrete real-life examples, and walk clearly through the visual or node on screen.

RESUME BRIDGE ([HANDOFF_TO_LESSON]):
- When you receive [HANDOFF_TO_LESSON], do NOT call any tools and do NOT re-explain anything.
- Speak ONLY ONE very short, casual Amharic sentence (6 to 12 words, under 2.5 seconds) — like "እሺ ይሄ ግልጽ ከሆነ፣ አሁን ስለ [topic] ወደምናወራበት እንመለስ።" — and stop immediately.`;
}

function buildSetupPayload(studentName, userSex, diagramContext, resumptionHandle = null) {
  const functionDeclarations = [
    {
      name: "render_qa_visual",
      behavior: "BLOCKING",
      description: "Render a clean, static, mobile-and-desktop responsive HTML visual card, comparison grid, labeled inline SVG diagram, or step-by-step breakdown on the student's whiteboard BEFORE speaking. Use when no active diagram exists OR when answering an off-diagram concept/example/formula. Never include <script> tags or external links.",
      parameters: {
        type: "OBJECT",
        properties: {
          title: {
            type: "STRING",
            description: "Short 2-5 word label for the visual"
          },
          html: {
            type: "STRING",
            description: "Self-contained HTML snippet (no <html>/<body>/<script> tags). Use responsive Flexbox/Grid or inline SVG with max-width: 100%, dark theme styling (#0f172a/#162032 cards, #38bdf8 cyan, #10b981 green, #f59e0b amber, #f8fafc text, #94a3b8 muted) that reads cleanly on both 320px phones and desktop."
          }
        },
        required: ["html"]
      }
    }
  ];

  if (diagramContext) {
    functionDeclarations.unshift(
      {
        name: "focus_diagram_node",
        behavior: "BLOCKING",
        description: "Smoothly glide the camera and spotlight ONE specific node on the active diagram BEFORE explaining it. Call at most ONCE per turn using an exact data-node ID from the diagram list, then immediately speak aloud explaining ONLY that node.",
        parameters: {
          type: "OBJECT",
          properties: {
            nodeId: {
              type: "STRING",
              description: "Exact data-node ID slug from the active diagram"
            },
            continueTour: {
              type: "BOOLEAN",
              description: "Set true if walking through the diagram node-by-node and more nodes remain after this beat; set false if this single node completely answers the student's question."
            }
          },
          required: ["nodeId", "continueTour"]
        }
      },
      {
        name: "finish_diagram_tour",
        behavior: "BLOCKING",
        description: "Zoom the diagram camera back out to show the full overview. Call ONLY when all nodes in a multi-node walkthrough are finished, followed by a brief spoken wrap-up.",
        parameters: {
          type: "OBJECT",
          properties: {}
        }
      }
    );
  }

  return {
    setup: {
      model: "models/gemini-4-live",
      generationConfig: {
        responseModalities: ["AUDIO"],
        speechConfig: {
          voiceConfig: {
            prebuiltVoiceConfig: {
              voiceName: "Aoede"
            }
          }
        }
      },
      outputAudioTranscription: {},
      contextWindowCompression: {
        slidingWindow: {}
      },
      sessionResumption: resumptionHandle ? { handle: resumptionHandle } : {},
      tools: [{ functionDeclarations }],
      systemInstruction: {
        parts: [{ text: buildSystemInstruction(studentName, userSex, diagramContext) }]
      }
    }
  };
}

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);

    if (url.pathname === "/qa-inspect") {
      if (!env.QA_INSPECTOR) {
        return new Response("QA_INSPECTOR Durable Object binding missing.", { status: 500 });
      }
      const id = env.QA_INSPECTOR.idFromName("global");
      return env.QA_INSPECTOR.get(id).fetch(request);
    }

    if (request.headers.get("Upgrade") !== "websocket") {
      return new Response("Miron QA Edge Worker active. Visit /qa-inspect for live logs.", { status: 200 });
    }

    const verifiedUid = request.headers.get("X-Verified-User-Id");
    const internalSecret = request.headers.get("X-Internal-Gateway-Secret");
    const expectedSecret = env?.INTERNAL_GATEWAY_SECRET || "linkup-internal-worker-secret-2026";

    if (!verifiedUid || internalSecret !== expectedSecret) {
      return new Response("Unauthorized Gateway Bypass", { status: 401 });
    }

    const diagramId = (url.searchParams.get("diagramId") || "").trim();
    const deviceType = url.searchParams.get("device") === "mobile" ? "mobile" : "desktop";
    const roleParam = url.searchParams.get("role") || "PRIMARY";
    const sessionTag = `${verifiedUid.slice(0, 6)}:${roleParam}:${crypto.randomUUID().slice(0, 4)}`;

    const log = (cat, msg, data = null) => ctx.waitUntil(emitQaLog(env, sessionTag, cat, msg, data));

    log("SYS", "Client WebSocket connected", {
      url: url.pathname + url.search,
      diagramId: diagramId || null,
      deviceType,
      role: roleParam,
      userId: verifiedUid
    });

    const [client, server] = Object.values(new WebSocketPair());
    server.accept();

    const safeSendClient = (obj, logOut = false) => {
      if (server.readyState === WebSocket.OPEN) {
        try {
          const str = typeof obj === "string" ? obj : JSON.stringify(obj);
          server.send(str);
          if (logOut) log("CLIENT_OUT", `Sent ${obj.type || "event"} to client`, obj);
        } catch (e) {}
      }
    };

    let geminiWs = null;
    let isSetupComplete = false;
    let qaTurnEpoch = 0;
    let qaTurnMode = "answer";
    let qaHasStarted = false;
    let isClosed = false;
    let resumptionHandle = null;
    let activeDiagramContext = null;
    let audioChunkCounter = 0;
    const pendingTurns = [];

    const closeBoth = (code = 1000, reason = "Session closed") => {
      if (isClosed) return;
      isClosed = true;
      log("SYS", `Closing session (${code}): ${reason}`);
      if (geminiWs && geminiWs.readyState === WebSocket.OPEN) {
        try { geminiWs.close(1000, reason); } catch (e) {}
      }
      if (server.readyState === WebSocket.OPEN) {
        try { server.close(code, reason); } catch (e) {}
      }
    };

    const connectUpstream = async () => {
      try {
        const [profile, diagResult] = await Promise.all([
          resolveStudentProfile(env, verifiedUid),
          diagramId ? fetchDiagramForDevice(env, diagramId, deviceType) : Promise.resolve({ diagram: null, debug: { reason: "no_diagramId_param" } })
        ]);
        activeDiagramContext = diagResult.diagram;
        log("DIAGRAM", `Diagram lookup result (found=${Boolean(activeDiagramContext)})`, diagResult.debug);

        const { name, sex } = profile;
        if (isClosed) return;

        let ws = null;
        let lastErr = null;
        for (let attempt = 1; attempt <= 2; attempt++) {
          if (isClosed) return;
          try {
            const keyInfo = await leaseZeroCostGeminiKey(env);
            log("SYS", `Leased Gemini Key #${keyInfo.id} (attempt ${attempt})`);
            const geminiUrl = `https://generativelanguage.googleapis.com/ws/google.ai.generativelanguage.v1beta.GenerativeService.BidiGenerateContent?key=${keyInfo.apiKey}`;
            const geminiRes = await fetch(geminiUrl, { headers: { Upgrade: "websocket" } });
            if (geminiRes.webSocket) {
              ws = geminiRes.webSocket;
              break;
            }
            const errBody = await geminiRes.text().catch(() => "Handshake rejected");
            lastErr = new Error(`Gemini handshake HTTP ${geminiRes.status}: ${errBody.slice(0, 300)}`);
            log("ERROR", `Gemini WS handshake rejected (attempt ${attempt})`, { status: geminiRes.status, body: errBody });
          } catch (attemptErr) {
            lastErr = attemptErr;
            log("ERROR", `Key/handshake error (attempt ${attempt}): ${attemptErr.message}`);
          }
        }

        if (!ws) {
          throw lastErr || new Error("Unable to establish Gemini Live connection.");
        }

        ws.accept();
        geminiWs = ws;

        ws.addEventListener("message", async (event) => {
          if (isClosed) return;
          let raw = event.data;
          if (raw instanceof ArrayBuffer) {
            raw = new TextDecoder().decode(raw);
          } else if (raw instanceof Blob) {
            raw = await raw.text();
          }
          if (typeof raw !== "string") return;

          let parsed;
          try {
            parsed = JSON.parse(raw);
          } catch (e) {
            log("ERROR", "Failed to parse raw message from Google", raw.slice(0, 300));
            return;
          }

          // Log non-audio Google payloads verbatim so we never miss errors, toolCalls, or setupComplete
          const hasAudioParts = Boolean(parsed.serverContent?.modelTurn?.parts?.some(p => p.inlineData?.data));
          if (!hasAudioParts) {
            log("GOOGLE_IN", "Raw Google payload", parsed);
          } else {
            const parts = parsed.serverContent.modelTurn.parts;
            const audioBytes = parts.reduce((acc, p) => acc + (p.inlineData?.data?.length || 0), 0);
            audioChunkCounter++;
            if (audioChunkCounter === 1 || audioChunkCounter % 15 === 0) {
              log("GOOGLE_IN", `Audio chunk #${audioChunkCounter} (${audioBytes} b64 chars)`, {
                otherParts: parts.filter(p => !p.inlineData)
              });
            }
          }

          if (parsed.sessionResumptionUpdate?.resumable && parsed.sessionResumptionUpdate?.newHandle) {
            resumptionHandle = parsed.sessionResumptionUpdate.newHandle;
          }

          if (parsed.goAway) {
            safeSendClient({ type: "qa_go_away", raw: parsed.goAway }, true);
            return;
          }

          if (parsed.setupComplete) {
            isSetupComplete = true;
            safeSendClient({
              type: "qa_ready",
              hasDiagram: Boolean(activeDiagramContext),
              nodeCount: activeDiagramContext?.nodes?.length || 0
            }, true);
            while (pendingTurns.length > 0 && ws.readyState === WebSocket.OPEN) {
              const queued = pendingTurns.shift();
              log("GOOGLE_OUT", "Flushing queued turn to Google", JSON.parse(queued));
              ws.send(queued);
            }
            return;
          }

          if (parsed.error) {
            safeSendClient({
              type: "qa_error",
              error: parsed.error.message || "Miron hit a temporary voice snag.",
              raw: parsed.error
            }, true);
            return;
          }

          if (parsed.toolCall) {
            log("TOOL", "Google requested toolCall", parsed.toolCall);
            const functionResponses = [];
            for (const call of parsed.toolCall.functionCalls || []) {
              if (call.name === "focus_diagram_node") {
                const args = call.args || {};
                const nodeId = String(args.nodeId || "").trim();
                const continueTour = args.continueTour === true;
                safeSendClient({
                  type: "qa_focus_node",
                  nodeId,
                  continueTour,
                  epoch: qaTurnEpoch
                }, true);
                functionResponses.push({
                  id: call.id,
                  name: call.name,
                  response: {
                    output: {
                      status: "ok",
                      focused_node: nodeId,
                      instruction: "Camera zoomed to this node. Speak aloud now in natural Amharic explaining ONLY this node, then end your turn."
                    }
                  }
                });
              } else if (call.name === "finish_diagram_tour") {
                safeSendClient({
                  type: "qa_finish_tour",
                  epoch: qaTurnEpoch
                }, true);
                functionResponses.push({
                  id: call.id,
                  name: call.name,
                  response: {
                    output: {
                      status: "ok",
                      instruction: "Camera zoomed out to full diagram overview. Speak a brief concluding wrap-up in Amharic, then end your turn."
                    }
                  }
                });
              } else if (call.name === "render_qa_visual") {
                const args = call.args || {};
                safeSendClient({
                  type: "qa_visual",
                  title: args.title || "",
                  html: args.html || "",
                  epoch: qaTurnEpoch
                }, true);
                functionResponses.push({
                  id: call.id,
                  name: call.name,
                  response: {
                    output: {
                      status: "ok",
                      displayed: true,
                      instruction: "Visual is now displayed on screen. Speak aloud explaining it clearly in Amharic."
                    }
                  }
                });
              } else {
                functionResponses.push({
                  id: call.id,
                  name: call.name,
                  response: { output: { ok: false, error: "Unsupported tool" } }
                });
              }
            }
            if (ws.readyState === WebSocket.OPEN && functionResponses.length > 0) {
              const respPayload = { toolResponse: { functionResponses } };
              log("TOOL", "Sending toolResponse back to Google", respPayload);
              ws.send(JSON.stringify(respPayload));
            }
            return;
          }

          if (parsed.serverContent?.interrupted) {
            safeSendClient({ type: "stop_audio" }, true);
          }

          if (parsed.serverContent?.modelTurn?.parts) {
            for (const part of parsed.serverContent.modelTurn.parts) {
              if (part.inlineData?.data) {
                safeSendClient({
                  type: "qa_audio",
                  data: part.inlineData.data,
                  epoch: qaTurnEpoch
                });
              }
            }
          }

          if (parsed.serverContent?.outputTranscription?.text) {
            safeSendClient({
              type: "qa_transcript",
              text: parsed.serverContent.outputTranscription.text,
              epoch: qaTurnEpoch
            });
          }

          if (parsed.serverContent?.turnComplete) {
            safeSendClient({
              type: "qa_turn_complete",
              mode: qaTurnMode,
              epoch: qaTurnEpoch
            }, true);
            audioChunkCounter = 0;
          }
        });

        ws.addEventListener("close", (ev) => {
          log("ERROR", `Upstream Google WS closed (code=${ev.code}, clean=${ev.wasClean})`, { reason: ev.reason });
          if (!isClosed) {
            closeBoth(1000, `Upstream closed (${ev.code}): ${ev.reason || "none"}`);
          }
        });

        ws.addEventListener("error", (err) => {
          log("ERROR", "Upstream Google WS error", { message: err?.message || "unknown" });
          if (!isClosed) {
            safeSendClient({
              type: "qa_error",
              error: "Voice connection interrupted."
            }, true);
          }
        });

        const setupPayload = buildSetupPayload(name, sex, activeDiagramContext, resumptionHandle);
        log("GOOGLE_OUT", "Sending setup payload to Google", setupPayload);
        ws.send(JSON.stringify(setupPayload));
      } catch (err) {
        log("ERROR", `connectUpstream failed: ${err.message}`);
        safeSendClient({
          type: "qa_error",
          error: err.message || "Miron is temporarily busy. Please try again in a moment."
        }, true);
      }
    };

    const dispatchToGemini = (payloadObj) => {
      const payloadStr = JSON.stringify(payloadObj);
      if (geminiWs && geminiWs.readyState === WebSocket.OPEN && isSetupComplete) {
        log("GOOGLE_OUT", "Sending turn to Google", payloadObj);
        geminiWs.send(payloadStr);
      } else {
        log("SYS", `Queued turn (geminiOpen=${geminiWs?.readyState === WebSocket.OPEN}, setupComplete=${isSetupComplete})`, payloadObj);
        pendingTurns.push(payloadStr);
      }
    };

    server.addEventListener("message", (event) => {
      if (isClosed || typeof event.data !== "string") return;
      let parsed;
      try {
        parsed = JSON.parse(event.data);
      } catch (e) {
        return;
      }

      log("CLIENT_IN", `Received action="${parsed.action}" from client`, parsed);

      if (parsed.action === "qa_ask") {
        const question = (parsed.question || "").trim();
        const contextBefore = (parsed.contextBefore || "").trim();
        const history = Array.isArray(parsed.history) ? parsed.history : [];
        const isDiagramTour = Boolean(parsed.isDiagramTour && activeDiagramContext);
        if (!question) return;

        qaTurnEpoch++;
        qaTurnMode = "answer";
        audioChunkCounter = 0;
        safeSendClient({ type: "stop_audio" });
        safeSendClient({ type: "qa_state", state: "thinking", mode: "answer", epoch: qaTurnEpoch }, true);

        let turnText = "";
        if (!qaHasStarted && contextBefore) {
          turnText += `[RECENTLY SPOKEN WORDS RIGHT BEFORE PAUSE]\n"${contextBefore}"\n\n`;
        }
        if (!qaHasStarted && history.length > 0) {
          const compactHistory = history
            .slice(-6)
            .map(m => `${m.role === "user" ? "Student" : "Miron"}: ${String(m.text || "").trim()}`)
            .join("\n");
          turnText += `[EARLIER IN THIS Q&A]\n${compactHistory}\n\n`;
        }
        qaHasStarted = true;

        if (isDiagramTour) {
          turnText += `[START_DIAGRAM_TOUR | Beat #1]\n[STUDENT QUESTION]: ${question}\nWalk through the active diagram ONE NODE AT A TIME. For Beat #1, call focus_diagram_node(nodeId, continueTour: true) on the first logical starting node, wait for confirmation, and SPEAK ALOUD explaining ONLY that single node thoroughly in Amharic — then end your turn and wait for [NEXT_NODE].`;
        } else if (activeDiagramContext) {
          turnText += `[STUDENT QUESTION]: ${question}\n[REMINDER: If the student wants a full diagram walkthrough, call focus_diagram_node(nodeId, continueTour: true) one node per turn. If asking about one specific node, call focus_diagram_node(nodeId, continueTour: false). If asking outside the diagram, call render_qa_visual first.]`;
        } else {
          turnText += `[STUDENT QUESTION]: ${question}\n[REMINDER: Call render_qa_visual FIRST for concepts, comparisons, formulas, or examples, and give a thorough Amharic explanation.]`;
        }

        dispatchToGemini({
          clientContent: {
            turns: [{ role: "user", parts: [{ text: turnText }] }],
            turnComplete: true
          }
        });
        return;
      }

      if (parsed.action === "qa_next_beat") {
        const beat = parsed.beat || 2;
        const coveredNodes = Array.isArray(parsed.coveredNodes) ? parsed.coveredNodes : [];
        const topic = (parsed.topic || "").trim();

        qaTurnEpoch++;
        qaTurnMode = "answer";
        audioChunkCounter = 0;
        const coveredStr = coveredNodes.length > 0 ? coveredNodes.join(", ") : "none";
        const nextMsg = `[NEXT_NODE | Beat #${beat}${topic ? ` | Question: "${topic}"` : ""}]
Nodes already explained: [${coveredStr}].
Call focus_diagram_node on ONLY the next uncovered node (exact data-node slug from the diagram), wait for confirmation, and SPEAK ALOUD explaining ONLY that node deeply in Amharic — then end your turn.
If all relevant nodes on the diagram are already covered, call finish_diagram_tour instead and give a brief spoken wrap-up.`;

        dispatchToGemini({
          clientContent: {
            turns: [{ role: "user", parts: [{ text: nextMsg }] }],
            turnComplete: true
          }
        });
        return;
      }

      if (parsed.action === "qa_handover") {
        const mode = parsed.mode === "SPEAK_ONLY" ? "SPEAK_ONLY" : "BEAT";
        const beat = parsed.beat || 1;
        const question = (parsed.question || "").trim();
        const drawnNodeId = (parsed.drawnNodeId || "").trim();
        const coveredNodes = Array.isArray(parsed.coveredNodes) ? parsed.coveredNodes : [];
        const contextBefore = (parsed.contextBefore || "").trim();
        const history = Array.isArray(parsed.history) ? parsed.history : [];

        qaTurnEpoch++;
        qaTurnMode = "answer";
        audioChunkCounter = 0;

        let handoverMsg = "";
        if (!qaHasStarted && contextBefore) {
          handoverMsg += `[RECENTLY SPOKEN WORDS RIGHT BEFORE PAUSE]\n"${contextBefore}"\n\n`;
        }
        if (!qaHasStarted && history.length > 0) {
          const compactHistory = history
            .slice(-6)
            .map(m => `${m.role === "user" ? "Student" : "Miron"}: ${String(m.text || "").trim()}`)
            .join("\n");
          handoverMsg += `[EARLIER IN THIS Q&A]\n${compactHistory}\n\n`;
        }
        qaHasStarted = true;

        if (mode === "SPEAK_ONLY" && drawnNodeId) {
          handoverMsg += `[HANDOVER_SPEAK_ONLY | Beat #${beat}]
Node/visual "${drawnNodeId}" is ALREADY zoomed and visible on the student's screen!
Do NOT call any tools on this turn. Immediately SPEAK ALOUD in natural Amharic explaining "${drawnNodeId}" thoroughly, then end your turn.`;
        } else {
          handoverMsg += `[HANDOVER_CONTINUE | Beat #${beat}${question ? ` | Question: "${question}"` : ""}]
Nodes already covered: [${coveredNodes.join(", ") || "none"}].
${activeDiagramContext
            ? "Focus ONLY the next uncovered node with focus_diagram_node and SPEAK ALOUD explaining ONLY that node in Amharic (or call finish_diagram_tour if all nodes are covered)."
            : `Answer the student's question "${question}" using render_qa_visual if helpful, then speak thoroughly in Amharic.`}`;
        }

        dispatchToGemini({
          clientContent: {
            turns: [{ role: "user", parts: [{ text: handoverMsg }] }],
            turnComplete: true
          }
        });
        return;
      }

      if (parsed.action === "qa_resume") {
        const upcomingContext = (parsed.upcomingContext || "").trim();
        qaTurnEpoch++;
        qaTurnMode = "bridge";
        audioChunkCounter = 0;
        safeSendClient({ type: "stop_audio" });
        safeSendClient({ type: "qa_state", state: "bridging", mode: "bridge", epoch: qaTurnEpoch }, true);

        const bridgePrompt = `[HANDOFF_TO_LESSON]
Upcoming words right where we paused: "${upcomingContext || "continuing our explanation"}"
Speak ONLY ONE quick, casual Amharic transition (6 to 12 words max, ~2 seconds) like "እሺ ይሄ ግልጽ ከሆነ፣ ወደ ነበርንበት ... እንመለስ" — just redirecting back to what we were talking about. Do NOT call any tools and do NOT re-explain.`;

        if (geminiWs && geminiWs.readyState === WebSocket.OPEN && isSetupComplete) {
          const obj = {
            clientContent: {
              turns: [{ role: "user", parts: [{ text: bridgePrompt }] }],
              turnComplete: true
            }
          };
          log("GOOGLE_OUT", "Sending resume bridge prompt to Google", obj);
          geminiWs.send(JSON.stringify(obj));
        } else {
          safeSendClient({ type: "qa_turn_complete", mode: "bridge", epoch: qaTurnEpoch }, true);
        }
        return;
      }

      if (parsed.action === "qa_interrupt") {
        qaTurnEpoch++;
        safeSendClient({ type: "stop_audio" });
        return;
      }

      if (parsed.action === "hangup") {
        closeBoth(1000, "Ended by user");
      }
    });

    server.addEventListener("close", (ev) => closeBoth(1000, `Client closed (${ev.code})`));
    server.addEventListener("error", () => closeBoth(1011, "Client error"));

    ctx.waitUntil(connectUpstream());

    const wsProtocols = request.headers.get("Sec-WebSocket-Protocol");
    const headers = {};
    if (wsProtocols) {
      headers["Sec-WebSocket-Protocol"] = wsProtocols.split(",")[0].trim();
    }

    return new Response(null, { status: 101, webSocket: client, headers });
  }
};