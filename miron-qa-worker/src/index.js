// ==============================================================================
// DEDICATED MIRON MID-LECTURE LIVE Q&A WORKER (GEMINI 4 LIVE + DIAGRAM TOOLS)
// ==============================================================================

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
  return key;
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

  // Strip comments and <defs> noise to keep Gemini's context lean and fast
  const prunedSvg = rawSvg
    .replace(/<!--[\s\S]*?-->/g, "")
    .replace(/<defs>[\s\S]*?<\/defs>/gi, "")
    .replace(/\s{2,}/g, " ")
    .trim();

  // Extract every data-node slug and its inner <text> labels reliably (safe across nested <g> tags)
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
  if (!supabaseUrl || !serviceKey || !diagramId) return null;

  try {
    const res = await fetch(
      `${supabaseUrl}/rest/v1/course_visual_assets?id=eq.${encodeURIComponent(diagramId)}&select=id,asset_type,title,content_payload&limit=1`,
      { headers: { apikey: serviceKey, Authorization: `Bearer ${serviceKey}` } }
    );
    if (!res.ok) return null;
    const rows = await res.json();
    const asset = rows?.[0];
    if (!asset || asset.asset_type !== "diagram_svg" || !asset.content_payload) return null;

    const extracted = extractDeviceSvgAndNodes(asset.content_payload, deviceType);
    if (!extracted) return null;

    return {
      id: asset.id,
      title: asset.title || "Active Diagram",
      device: deviceType,
      prunedSvg: extracted.prunedSvg,
      nodes: extracted.nodes
    };
  } catch (e) {
    console.warn("[MironQA] Diagram fetch failed:", e.message);
    return null;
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
- CASE A — FULL DIAGRAM WALKTHROUGH (when the student asks to walk through, explain, or break down the whole diagram, or when you receive [NEXT_NODE]):
  1. Walk through the diagram ONE NODE PER TURN across separate turns.
  2. In a SINGLE turn: call focus_diagram_node(nodeId) for ONLY ONE node, wait for { status: "ok" }, and SPEAK ALOUD explaining ONLY that one node deeply in Amharic + English — then end your turn and wait for [NEXT_NODE].
  3. NEVER call focus_diagram_node twice in the same turn!
  4. NEVER end a turn silently after calling a tool! Always speak aloud.
  5. When all nodes have been covered, call finish_diagram_tour() instead of focusing another node, and speak a brief concluding synthesis.
- CASE B — SPECIFIC SINGLE-NODE QUESTION (when the student asks about one specific term/node on the diagram):
  Call focus_diagram_node(nodeId) on that exact node, explain it thoroughly in Amharic + English, and end your turn cleanly.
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
            }
          },
          required: ["nodeId"]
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
        thinkingConfig: {
          thinkingLevel: "MINIMAL"
        },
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

    if (request.headers.get("Upgrade") !== "websocket") {
      return new Response("Miron QA Edge Worker active.", { status: 200 });
    }

    const verifiedUid = request.headers.get("X-Verified-User-Id");
    const internalSecret = request.headers.get("X-Internal-Gateway-Secret");
    const expectedSecret = env?.INTERNAL_GATEWAY_SECRET || "linkup-internal-worker-secret-2026";

    if (!verifiedUid || internalSecret !== expectedSecret) {
      return new Response("Unauthorized Gateway Bypass", { status: 401 });
    }

    const diagramId = (url.searchParams.get("diagramId") || "").trim();
    const deviceType = url.searchParams.get("device") === "mobile" ? "mobile" : "desktop";

    const [client, server] = Object.values(new WebSocketPair());
    server.accept();

    const safeSendClient = (obj) => {
      if (server.readyState === WebSocket.OPEN) {
        try {
          server.send(typeof obj === "string" ? obj : JSON.stringify(obj));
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
    const pendingTurns = [];

    const closeBoth = (code = 1000, reason = "Session closed") => {
      if (isClosed) return;
      isClosed = true;
      if (geminiWs && geminiWs.readyState === WebSocket.OPEN) {
        try { geminiWs.close(1000, reason); } catch (e) {}
      }
      if (server.readyState === WebSocket.OPEN) {
        try { server.close(code, reason); } catch (e) {}
      }
    };

    const connectUpstream = async () => {
      try {
        const [profile, diagramCtx] = await Promise.all([
          resolveStudentProfile(env, verifiedUid),
          diagramId ? fetchDiagramForDevice(env, diagramId, deviceType) : Promise.resolve(null)
        ]);
        activeDiagramContext = diagramCtx;
        const { name, sex } = profile;
        if (isClosed) return;

        let ws = null;
        let lastErr = null;
        for (let attempt = 1; attempt <= 2; attempt++) {
          if (isClosed) return;
          try {
            const geminiKey = await leaseZeroCostGeminiKey(env);
            const geminiUrl = `https://generativelanguage.googleapis.com/ws/google.ai.generativelanguage.v1beta.GenerativeService.BidiGenerateContent?key=${geminiKey}`;
            const geminiRes = await fetch(geminiUrl, { headers: { Upgrade: "websocket" } });
            if (geminiRes.webSocket) {
              ws = geminiRes.webSocket;
              break;
            }
            const errBody = await geminiRes.text().catch(() => "Handshake rejected");
            lastErr = new Error(`Gemini handshake HTTP ${geminiRes.status}: ${errBody.slice(0, 180)}`);
          } catch (attemptErr) {
            lastErr = attemptErr;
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
            return;
          }

          if (parsed.sessionResumptionUpdate?.resumable && parsed.sessionResumptionUpdate?.newHandle) {
            resumptionHandle = parsed.sessionResumptionUpdate.newHandle;
          }

          if (parsed.goAway) {
            safeSendClient({ type: "qa_go_away" });
            return;
          }

          if (parsed.setupComplete) {
            isSetupComplete = true;
            safeSendClient({
              type: "qa_ready",
              hasDiagram: Boolean(activeDiagramContext),
              nodeCount: activeDiagramContext?.nodes?.length || 0
            });
            while (pendingTurns.length > 0 && ws.readyState === WebSocket.OPEN) {
              ws.send(pendingTurns.shift());
            }
            return;
          }

          if (parsed.error) {
            safeSendClient({
              type: "qa_error",
              error: parsed.error.message || "Miron hit a temporary voice snag."
            });
            return;
          }

          if (parsed.toolCall) {
            const functionResponses = [];
            for (const call of parsed.toolCall.functionCalls || []) {
              if (call.name === "focus_diagram_node") {
                const args = call.args || {};
                const nodeId = String(args.nodeId || "").trim();
                safeSendClient({
                  type: "qa_focus_node",
                  nodeId,
                  epoch: qaTurnEpoch
                });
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
                });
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
                });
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
              ws.send(JSON.stringify({ toolResponse: { functionResponses } }));
            }
            return;
          }

          if (parsed.serverContent?.interrupted) {
            safeSendClient({ type: "stop_audio" });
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
            });
          }
        });

        ws.addEventListener("close", () => {
          if (!isClosed) {
            closeBoth(1000, "Upstream closed");
          }
        });

        ws.addEventListener("error", () => {
          if (!isClosed) {
            safeSendClient({
              type: "qa_error",
              error: "Voice connection interrupted."
            });
          }
        });

        ws.send(JSON.stringify(buildSetupPayload(name, sex, activeDiagramContext, resumptionHandle)));
      } catch (err) {
        console.error("[MironQA] Init error:", err.message);
        safeSendClient({
          type: "qa_error",
          error: "Miron is temporarily busy. Please try again in a moment."
        });
      }
    };

    const dispatchToGemini = (payloadStr) => {
      if (geminiWs && geminiWs.readyState === WebSocket.OPEN && isSetupComplete) {
        geminiWs.send(payloadStr);
      } else {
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

      if (parsed.action === "qa_ask") {
        const question = (parsed.question || "").trim();
        const contextBefore = (parsed.contextBefore || "").trim();
        const history = Array.isArray(parsed.history) ? parsed.history : [];
        const isDiagramTour = Boolean(parsed.isDiagramTour && activeDiagramContext);
        if (!question) return;

        qaTurnEpoch++;
        qaTurnMode = "answer";
        safeSendClient({ type: "stop_audio" });
        safeSendClient({ type: "qa_state", state: "thinking", mode: "answer", epoch: qaTurnEpoch });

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
          turnText += `[START_DIAGRAM_TOUR | Beat #1]\n[STUDENT QUESTION]: ${question}\nWalk through the active diagram ONE NODE AT A TIME. For Beat #1, call focus_diagram_node on the first logical starting node, wait for confirmation, and SPEAK ALOUD explaining ONLY that single node thoroughly in Amharic — then end your turn and wait for [NEXT_NODE].`;
        } else if (activeDiagramContext) {
          turnText += `[STUDENT QUESTION]: ${question}\n[REMINDER: If this asks about a node on the active diagram, call focus_diagram_node(nodeId) first and explain clearly. If it asks outside the diagram, call render_qa_visual first.]`;
        } else {
          turnText += `[STUDENT QUESTION]: ${question}\n[REMINDER: Call render_qa_visual FIRST for concepts, comparisons, formulas, or examples, and give a thorough Amharic explanation.]`;
        }

        dispatchToGemini(JSON.stringify({
          clientContent: {
            turns: [{ role: "user", parts: [{ text: turnText }] }],
            turnComplete: true
          }
        }));
        return;
      }

      if (parsed.action === "qa_next_beat") {
        const beat = parsed.beat || 2;
        const coveredNodes = Array.isArray(parsed.coveredNodes) ? parsed.coveredNodes : [];
        const topic = (parsed.topic || "").trim();

        qaTurnEpoch++;
        qaTurnMode = "answer";
        // Notice: Do NOT send stop_audio here because Pre-Tickle fires while previous beat finishes playing!
        const coveredStr = coveredNodes.length > 0 ? coveredNodes.join(", ") : "none";
        const nextMsg = `[NEXT_NODE | Beat #${beat}${topic ? ` | Question: "${topic}"` : ""}]
Nodes already explained: [${coveredStr}].
Call focus_diagram_node on ONLY the next uncovered node (exact data-node slug from the diagram), wait for confirmation, and SPEAK ALOUD explaining ONLY that node deeply in Amharic — then end your turn.
If all relevant nodes on the diagram are already covered, call finish_diagram_tour instead and give a brief spoken wrap-up.`;

        dispatchToGemini(JSON.stringify({
          clientContent: {
            turns: [{ role: "user", parts: [{ text: nextMsg }] }],
            turnComplete: true
          }
        }));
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

        dispatchToGemini(JSON.stringify({
          clientContent: {
            turns: [{ role: "user", parts: [{ text: handoverMsg }] }],
            turnComplete: true
          }
        }));
        return;
      }

      if (parsed.action === "qa_resume") {
        const upcomingContext = (parsed.upcomingContext || "").trim();
        qaTurnEpoch++;
        qaTurnMode = "bridge";
        safeSendClient({ type: "stop_audio" });
        safeSendClient({ type: "qa_state", state: "bridging", mode: "bridge", epoch: qaTurnEpoch });

        const bridgePrompt = `[HANDOFF_TO_LESSON]
Upcoming words right where we paused: "${upcomingContext || "continuing our explanation"}"
Speak ONLY ONE quick, casual Amharic transition (6 to 12 words max, ~2 seconds) like "እሺ ይሄ ግልጽ ከሆነ፣ ወደ ነበርንበት ... እንመለስ" — just redirecting back to what we were talking about. Do NOT call any tools and do NOT re-explain.`;

        if (geminiWs && geminiWs.readyState === WebSocket.OPEN && isSetupComplete) {
          geminiWs.send(JSON.stringify({
            clientContent: {
              turns: [{ role: "user", parts: [{ text: bridgePrompt }] }],
              turnComplete: true
            }
          }));
        } else {
          safeSendClient({ type: "qa_turn_complete", mode: "bridge", epoch: qaTurnEpoch });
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

    server.addEventListener("close", () => closeBoth(1000, "Client closed"));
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