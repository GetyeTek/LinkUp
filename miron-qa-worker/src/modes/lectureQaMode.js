// ==============================================================================
// MODE MODULE: MID-LECTURE Q&A + INTERACTIVE SVG DIAGRAM WALKTHROUGHS
// ==============================================================================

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
  if (!supabaseUrl || !serviceKey || !diagramId) {
    return { diagram: null, debug: { reason: "no_diagramId_param" } };
  }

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
      return { diagram: null, debug: { reason: "not_diagram_svg", asset_type: asset.asset_type } };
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

export function createLectureQaMode({ env, url, log }) {
  const diagramId = (url.searchParams.get("diagramId") || "").trim();
  const deviceType = url.searchParams.get("device") === "mobile" ? "mobile" : "desktop";
  let activeDiagramContext = null;
  let qaHasStarted = false;

  return {
    name: "lecture_qa",

    async prepareContext() {
      if (!diagramId) return;
      const diagResult = await fetchDiagramForDevice(env, diagramId, deviceType);
      activeDiagramContext = diagResult.diagram;
      log("DIAGRAM", `Diagram lookup result (found=${Boolean(activeDiagramContext)})`, diagResult.debug);
    },

    getReadyMeta() {
      return {
        mode: "lecture_qa",
        hasDiagram: Boolean(activeDiagramContext),
        nodeCount: activeDiagramContext?.nodes?.length || 0
      };
    },

    getSetupConfig({ studentName, genderRule, resumptionHandle }) {
      const diagramBlock = activeDiagramContext
        ? `
ACTIVE DIAGRAM ON STUDENT'S SCREEN (${activeDiagramContext.device.toUpperCase()} VIEW):
Available focus_diagram_node IDs (use ONLY these exact slugs):
${activeDiagramContext.nodes.map((n, idx) => `${idx + 1}. "${n.id}" -> ${n.labels.join(" | ") || "(visual element)"}`).join("\n")}

PRUNED ${activeDiagramContext.device.toUpperCase()} SVG STRUCTURE:
${activeDiagramContext.prunedSvg}

DIAGRAM NAVIGATION & BEAT PROTOCOL (CRITICAL):
- You have direct camera control over the diagram on screen via focus_diagram_node(nodeId, continueTour) and finish_diagram_tour().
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

      const systemText = `You are Miron, a warm, sharp university peer tutor speaking to ${studentName}. ${genderRule}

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

      const functionDeclarations = [
        {
          name: "render_qa_visual",
          behavior: "BLOCKING",
          description: "Render a clean, static, mobile-and-desktop responsive HTML visual card, comparison grid, labeled inline SVG diagram, or step-by-step breakdown on the student's whiteboard BEFORE speaking. Use when no active diagram exists OR when answering an off-diagram concept/example/formula. Never include <script> tags or external links.",
          parameters: {
            type: "OBJECT",
            properties: {
              title: { type: "STRING", description: "Short 2-5 word label for the visual" },
              html: {
                type: "STRING",
                description: "Self-contained HTML snippet (no <html>/<body>/<script> tags). Use responsive Flexbox/Grid or inline SVG with max-width: 100%, dark theme styling (#0f172a/#162032 cards, #38bdf8 cyan, #10b981 green, #f59e0b amber, #f8fafc text, #94a3b8 muted)."
              }
            },
            required: ["html"]
          }
        }
      ];

      if (activeDiagramContext) {
        functionDeclarations.unshift(
          {
            name: "focus_diagram_node",
            behavior: "BLOCKING",
            description: "Smoothly glide the camera and spotlight ONE specific node on the active diagram BEFORE explaining it. Call at most ONCE per turn using an exact data-node ID from the diagram list, then immediately speak aloud explaining ONLY that node.",
            parameters: {
              type: "OBJECT",
              properties: {
                nodeId: { type: "STRING", description: "Exact data-node ID slug from the active diagram" },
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
            parameters: { type: "OBJECT", properties: {} }
          }
        );
      }

      return {
        setup: {
          model: "models/gemini-4-live",
          generationConfig: {
            responseModalities: ["AUDIO"],
            speechConfig: {
              voiceConfig: { prebuiltVoiceConfig: { voiceName: "Aoede" } }
            }
          },
          outputAudioTranscription: {},
          contextWindowCompression: { slidingWindow: {} },
          sessionResumption: resumptionHandle ? { handle: resumptionHandle } : {},
          tools: [{ functionDeclarations }],
          systemInstruction: { parts: [{ text: systemText }] }
        }
      };
    },

    handleToolCall(call, { epoch, safeSendClient }) {
      const args = call.args || {};
      if (call.name === "focus_diagram_node") {
        const nodeId = String(args.nodeId || "").trim();
        const continueTour = args.continueTour === true;
        safeSendClient({ type: "qa_focus_node", nodeId, continueTour, epoch }, true);
        return {
          id: call.id,
          name: call.name,
          response: {
            output: {
              status: "ok",
              focused_node: nodeId,
              instruction: "Camera zoomed to this node. Speak aloud now in natural Amharic explaining ONLY this node, then end your turn."
            }
          }
        };
      }

      if (call.name === "finish_diagram_tour") {
        safeSendClient({ type: "qa_finish_tour", epoch }, true);
        return {
          id: call.id,
          name: call.name,
          response: {
            output: {
              status: "ok",
              instruction: "Camera zoomed out to full diagram overview. Speak a brief concluding wrap-up in Amharic, then end your turn."
            }
          }
        };
      }

      if (call.name === "render_qa_visual") {
        safeSendClient({ type: "qa_visual", title: args.title || "", html: args.html || "", epoch }, true);
        return {
          id: call.id,
          name: call.name,
          response: {
            output: {
              status: "ok",
              displayed: true,
              instruction: "Visual is now displayed on screen. Speak aloud explaining it clearly in Amharic."
            }
          }
        };
      }

      return null;
    },

    buildClientTurn(parsed) {
      if (parsed.action === "qa_ask") {
        const question = (parsed.question || "").trim();
        const contextBefore = (parsed.contextBefore || "").trim();
        const history = Array.isArray(parsed.history) ? parsed.history : [];
        const isDiagramTour = Boolean(parsed.isDiagramTour && activeDiagramContext);
        if (!question) return null;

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

        return { mode: "answer", text: turnText, resetAudio: true };
      }

      if (parsed.action === "qa_jump_diagram_node") {
        const nodeId = String(parsed.nodeId || "").trim();
        const history = Array.isArray(parsed.history) ? parsed.history : [];
        if (!nodeId || !activeDiagramContext) return null;

        let turnText = "";
        if (history.length > 0) {
          const compactHistory = history
            .slice(-4)
            .map(m => `${m.role === "user" ? "Student" : "Miron"}: ${String(m.text || "").trim()}`)
            .join("\n");
          turnText += `[EARLIER IN THIS Q&A]\n${compactHistory}\n\n`;
        }
        qaHasStarted = true;
        turnText += `[STUDENT TAPPED DIAGRAM NODE: "${nodeId}"]\nThe student tapped directly on "${nodeId}" on the diagram to hear your explanation right now.\nCall focus_diagram_node(nodeId="${nodeId}", continueTour=false), wait for confirmation, and SPEAK ALOUD explaining ONLY "${nodeId}" clearly and thoroughly in Amharic + English, then end your turn.`;

        return { mode: "answer", text: turnText, resetAudio: true };
      }

      if (parsed.action === "qa_next_beat") {
        const beat = parsed.beat || 2;
        const coveredNodes = Array.isArray(parsed.coveredNodes) ? parsed.coveredNodes : [];
        const topic = (parsed.topic || "").trim();
        const coveredStr = coveredNodes.length > 0 ? coveredNodes.join(", ") : "none";
        const nextMsg = `[NEXT_NODE | Beat #${beat}${topic ? ` | Question: "${topic}"` : ""}]
Nodes already explained: [${coveredStr}].
Call focus_diagram_node on ONLY the next uncovered node (exact data-node slug from the diagram), wait for confirmation, and SPEAK ALOUD explaining ONLY that node deeply in Amharic — then end your turn.
If all relevant nodes on the diagram are already covered, call finish_diagram_tour instead and give a brief spoken wrap-up.`;

        return { mode: "answer", text: nextMsg, resetAudio: false };
      }

      if (parsed.action === "qa_handover") {
        const mode = parsed.mode === "SPEAK_ONLY" ? "SPEAK_ONLY" : "BEAT";
        const beat = parsed.beat || 1;
        const question = (parsed.question || "").trim();
        const drawnNodeId = (parsed.drawnNodeId || "").trim();
        const coveredNodes = Array.isArray(parsed.coveredNodes) ? parsed.coveredNodes : [];
        const contextBefore = (parsed.contextBefore || "").trim();
        const history = Array.isArray(parsed.history) ? parsed.history : [];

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
Do NOT call any tools this turn. Immediately SPEAK ALOUD in natural Amharic explaining "${drawnNodeId}" thoroughly, then end your turn.`;
        } else {
          handoverMsg += `[HANDOVER_CONTINUE | Beat #${beat}${question ? ` | Question: "${question}"` : ""}]
Nodes already covered: [${coveredNodes.join(", ") || "none"}].
${activeDiagramContext
            ? "Focus ONLY the next uncovered node with focus_diagram_node and SPEAK ALOUD explaining ONLY that node in Amharic (or call finish_diagram_tour if all nodes are covered)."
            : `Answer the student's question "${question}" using render_qa_visual if helpful, then speak thoroughly in Amharic.`}`;
        }

        return { mode: "answer", text: handoverMsg, resetAudio: false };
      }

      return null;
    }
  };
}