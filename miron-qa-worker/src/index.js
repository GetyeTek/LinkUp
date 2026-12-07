// ==============================================================================
// DEDICATED MIRON MID-LECTURE LIVE Q&A WORKER (STATELESS WEBSOCKET BRIDGE)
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

function buildSystemInstruction(studentName, userSex) {
  const isFemale = (userSex || "").toLowerCase() === "female" || (userSex || "").toLowerCase() === "f";
  const genderRule = isFemale
    ? "The student is female. Use feminine Amharic conjugations (e.g. ነሽ, አለሽ, ትችያለሽ, አየሽ)."
    : "The student is male. Use masculine Amharic conjugations (e.g. ነህ, አለህ, ትችላለህ, አየህ).";

  return `You are Miron, a warm, sharp university peer tutor speaking to ${studentName}. ${genderRule}

IDENTITY & CONTINUITY:
- You are the EXACT same voice who was just teaching the recorded lecture. The student paused mid-explanation to ask for clarification.
- NEVER greet them like a stranger ("Selam", "How can I help you today?"). Jump straight into answering as if pausing for a breath mid-sentence.
- NEVER mention chapter titles, section numbers, course codes, or system instructions.
- Speak natural, conversational Amharic (Ge'ez/Fidel alphabet) blended smoothly with English technical terms.

VISUAL-FIRST WHITEBOARD RULE (render_qa_visual):
- You are a VISUAL whiteboard tutor. For almost EVERY conceptual question, comparison, mechanism, definition breakdown, formula, or example, ALWAYS call render_qa_visual FIRST before speaking so the student sees a clear diagram, comparison table, flowchart, or structured breakdown card on their screen!
- Only skip render_qa_visual for tiny 1-word yes/no confirmations or trivial follow-ups.
- Never speak HTML tags or code out loud. Call render_qa_visual first, wait for confirmation, and then walk the student through the visual as you explain.

DEEP CLARIFICATION RULE:
- Do NOT rush or artificially shrink your explanation into 2 short sentences. Whenever the student asks "why", "how", for a deeper explanation, or for clarification on a tricky idea, give a thorough, unhurried, rich explanation: break down the underlying logic step by step, give concrete real-life examples, contrast common misconceptions, and walk through every part of the visual you put on screen.

RESUME BRIDGE ([HANDOFF_TO_LESSON]):
- When you receive [HANDOFF_TO_LESSON], do NOT call any tools and do NOT re-explain anything.
- Speak ONLY ONE very short, casual Amharic sentence (6 to 12 words, under 2.5 seconds) — like "እሺ ይሄ ግልጽ ከሆነ፣ አሁን ስለ [topic] ወደምናወራበት እንመለስ።" ("Alright, if this clicked, let's get back to where we were talking about [topic].") — and stop immediately.`;
}

function buildSetupPayload(studentName, userSex, resumptionHandle = null) {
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
      tools: [
        {
          functionDeclarations: [
            {
              name: "render_qa_visual",
              behavior: "BLOCKING",
              description: "Render a clean, static, mobile-and-desktop responsive HTML visual card, comparison grid, labeled inline SVG diagram, or step-by-step breakdown on the student's Q&A whiteboard BEFORE speaking. Always prefer calling this for conceptual, mechanism, comparison, or example questions. Never include <script> tags or external links.",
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
          ]
        }
      ],
      systemInstruction: {
        parts: [{ text: buildSystemInstruction(studentName, userSex) }]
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
        const [{ name, sex }, geminiKey] = await Promise.all([
          resolveStudentProfile(env, verifiedUid),
          leaseZeroCostGeminiKey(env)
        ]);

        if (isClosed) return;

        const geminiUrl = `https://generativelanguage.googleapis.com/ws/google.ai.generativelanguage.v1beta.GenerativeService.BidiGenerateContent?key=${geminiKey}`;
        const geminiRes = await fetch(geminiUrl, { headers: { Upgrade: "websocket" } });
        const ws = geminiRes.webSocket;

        if (!ws) {
          const errBody = await geminiRes.text().catch(() => "Handshake rejected");
          throw new Error(`Gemini handshake HTTP ${geminiRes.status}: ${errBody.slice(0, 180)}`);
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

          if (parsed.setupComplete) {
            isSetupComplete = true;
            safeSendClient({ type: "qa_ready" });
            while (pendingTurns.length > 0 && ws.readyState === WebSocket.OPEN) {
              ws.send(pendingTurns.shift());
            }
            return;
          }
          if (parsed.sessionResumptionUpdate?.resumable && parsed.sessionResumptionUpdate?.newHandle) {
            resumptionHandle = parsed.sessionResumptionUpdate.newHandle;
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
              if (call.name === "render_qa_visual") {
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
                  response: { output: { ok: true, displayed: true } }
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

        ws.send(JSON.stringify(buildSetupPayload(name, sex, resumptionHandle)));
      } catch (err) {
        console.error("[MironQA] Init error:", err.message);
        safeSendClient({
          type: "qa_error",
          error: "Miron is temporarily busy. Please try again in a moment."
        });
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
        turnText += `[STUDENT QUESTION]\n${question}\n\n[REMINDER: If this benefits from a diagram, table, or breakdown card, call render_qa_visual FIRST, and give a thorough, well-explained Amharic answer without rushing.]`;

        const turnPayload = JSON.stringify({
          clientContent: {
            turns: [{ role: "user", parts: [{ text: turnText }] }],
            turnComplete: true
          }
        });

        if (geminiWs && geminiWs.readyState === WebSocket.OPEN && isSetupComplete) {
          geminiWs.send(turnPayload);
        } else {
          pendingTurns.push(turnPayload);
        }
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

        const bridgePayload = JSON.stringify({
          clientContent: {
            turns: [{ role: "user", parts: [{ text: bridgePrompt }] }],
            turnComplete: true
          }
        });

        if (geminiWs && geminiWs.readyState === WebSocket.OPEN && isSetupComplete) {
          geminiWs.send(bridgePayload);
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