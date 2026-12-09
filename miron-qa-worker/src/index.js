// ==============================================================================
// MIRON QA EDGE WORKER — MODULAR MODE ROUTER (LECTURE Q&A | QUIZ REVIEW | ...)
// ==============================================================================
import { QaInspectorHub, emitQaLog } from "./inspector.js";
import { createLectureQaMode } from "./modes/lectureQaMode.js";
import { createQuizReviewMode } from "./modes/quizReviewMode.js";
import { createBookReviewMode } from "./modes/bookReviewMode.js";

export { QaInspectorHub };

const MODE_FACTORIES = {
  lecture_qa: createLectureQaMode,
  quiz_review: createQuizReviewMode,
  book_review: createBookReviewMode
};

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

    const modeKey = (url.searchParams.get("mode") || "lecture_qa").trim();
    const roleParam = url.searchParams.get("role") || "PRIMARY";
    const sessionTag = `${verifiedUid.slice(0, 6)}:${modeKey}:${roleParam}:${crypto.randomUUID().slice(0, 4)}`;
    const log = (cat, msg, data = null) => ctx.waitUntil(emitQaLog(env, sessionTag, cat, msg, data));

    const modeFactory = MODE_FACTORIES[modeKey] || MODE_FACTORIES.lecture_qa;
    const modeHandler = modeFactory({ env, url, log });

    log("SYS", "Client WebSocket connected", {
      url: url.pathname + url.search,
      mode: modeHandler.name,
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
    let isClosed = false;
    let resumptionHandle = null;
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
        const [profile] = await Promise.all([
          resolveStudentProfile(env, verifiedUid),
          modeHandler.prepareContext()
        ]);
        const { name, sex } = profile;
        const isFemale = (sex || "").toLowerCase() === "female" || (sex || "").toLowerCase() === "f";
        const genderRule = isFemale
          ? "The student is female. Use feminine Amharic conjugations (e.g. ነሽ, አለሽ, ትችያለሽ, አየሽ)."
          : "The student is male. Use masculine Amharic conjugations (e.g. ነህ, አለህ, ትችላለህ, አየህ).";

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

          const hasAudioParts = Boolean(parsed.serverContent?.modelTurn?.parts?.some(p => p.inlineData?.data));
          const isEmptyKeepalive = Object.keys(parsed).length === 0
            || (Object.keys(parsed).length === 1 && parsed.serverContent && Object.keys(parsed.serverContent).length === 0);

          if (!hasAudioParts && !isEmptyKeepalive) {
            log("GOOGLE_IN", "Raw Google payload", parsed);
          } else if (hasAudioParts) {
            const parts = parsed.serverContent.modelTurn.parts;
            const audioBytes = parts.reduce((acc, p) => acc + (p.inlineData?.data?.length || 0), 0);
            audioChunkCounter++;
            if (audioChunkCounter === 1 || audioChunkCounter % 20 === 0) {
              log("GOOGLE_IN", `Audio chunk #${audioChunkCounter} (${audioBytes} b64 chars)`);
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
              ...modeHandler.getReadyMeta()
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
              const res = modeHandler.handleToolCall(call, { epoch: qaTurnEpoch, safeSendClient });
              if (res) {
                functionResponses.push(res);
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

        const setupPayload = modeHandler.getSetupConfig({
          studentName: name,
          genderRule,
          resumptionHandle
        });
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
        return;
      }

      const modeTurn = modeHandler.buildClientTurn(parsed);
      if (modeTurn) {
        qaTurnEpoch++;
        qaTurnMode = modeTurn.mode || "answer";
        audioChunkCounter = 0;
        if (modeTurn.resetAudio) {
          safeSendClient({ type: "stop_audio" });
          safeSendClient({ type: "qa_state", state: "thinking", mode: qaTurnMode, epoch: qaTurnEpoch }, true);
        }
        dispatchToGemini({
          clientContent: {
            turns: [{ role: "user", parts: [{ text: modeTurn.text }] }],
            turnComplete: true
          }
        });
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