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

function stripHtmlToPlainText(raw) {
  return String(raw || "")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/gi, " ")
    .replace(/&/gi, "&")
    .replace(/</gi, "<")
    .replace(/>/gi, ">")
    .replace(/"/gi, '"')
    .replace(/'/gi, "'")
    .replace(/\s+/g, " ")
    .trim();
}

function normalizeBookBlocks(rawContent) {
  let arr = [];
  if (Array.isArray(rawContent)) {
    arr = rawContent;
  } else if (typeof rawContent === "string") {
    try {
      const parsed = JSON.parse(rawContent);
      if (Array.isArray(parsed)) arr = parsed;
      else if (Array.isArray(parsed?.content)) arr = parsed.content;
      else if (Array.isArray(parsed?.blocks)) arr = parsed.blocks;
      else if (parsed && typeof parsed === "object") arr = [parsed];
    } catch (e) {
      arr = [];
    }
  } else if (rawContent && typeof rawContent === "object") {
    if (Array.isArray(rawContent.content)) arr = rawContent.content;
    else if (Array.isArray(rawContent.blocks)) arr = rawContent.blocks;
    else arr = Object.values(rawContent).filter(v => v && typeof v === "object");
  }

  return arr.map((b, idx) => {
    const type = String(b?.type || "paragraph").trim().toLowerCase();
    let text = "";
    if (typeof b?.body === "string" && b.body.trim()) {
      text = stripHtmlToPlainText(b.body);
    } else if (Array.isArray(b?.items)) {
      text = b.items
        .map(it => stripHtmlToPlainText(typeof it === "string" ? it : (it?.text || "")))
        .filter(Boolean)
        .join(" | ");
    }
    const wordCount = text ? text.split(/\s+/).filter(Boolean).length : 0;
    const isHeading = type === "heading" || type === "title" || type === "section_heading";
    const isSubstantive = Boolean(text) && (!isHeading || wordCount > 5);
    return { blockIndex: idx, type, text, wordCount, isSubstantive };
  });
}

async function fetchBookPageForQa(env, bookId, courseCode, pageNumber) {
  const supabaseUrl = env?.SUPABASE_URL;
  const serviceKey = env?.SUPABASE_SERVICE_ROLE_KEY;
  if (!supabaseUrl || !serviceKey || !pageNumber || (!bookId && !courseCode)) {
    return { bookPage: null, debug: { reason: "missing_book_params" } };
  }

  try {
    const res = await fetch(`${supabaseUrl}/rest/v1/rpc/get_book_page_blocks`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        apikey: serviceKey,
        Authorization: `Bearer ${serviceKey}`
      },
      body: JSON.stringify({
        p_book_id: bookId || null,
        p_course_code: courseCode || null,
        p_page_numbers: [Number(pageNumber)]
      })
    });
    if (!res.ok) {
      return { bookPage: null, debug: { httpStatus: res.status, body: (await res.text()).slice(0, 240) } };
    }
    const rows = await res.json();
    const row = Array.isArray(rows) ? rows[0] : null;
    if (!row) {
      return { bookPage: null, debug: { reason: "page_not_found", bookId, courseCode, pageNumber } };
    }
    const blocks = normalizeBookBlocks(row.content_json);
    const nonEmptyCount = blocks.filter(b => Boolean(b.text)).length;
    const substantiveCount = blocks.filter(b => b.isSubstantive).length;
    return {
      bookPage: {
        bookId: row.book_id || bookId || "",
        bookTitle: row.book_title || "Textbook",
        courseCode: row.course_code || courseCode || "",
        pageNumber: Number(row.page_number || pageNumber),
        blocks,
        nonEmptyCount,
        substantiveCount
      },
      debug: {
        bookId: row.book_id || bookId,
        pageNumber: Number(row.page_number || pageNumber),
        totalBlocks: blocks.length,
        nonEmptyCount,
        substantiveCount
      }
    };
  } catch (e) {
    return { bookPage: null, debug: { reason: "exception", error: e.message } };
  }
}
export function createLectureQaMode({ env, url, log }) {
  const diagramId = (url.searchParams.get("diagramId") || "").trim();
  const deviceType = url.searchParams.get("device") === "mobile" ? "mobile" : "desktop";
  const bookId = (url.searchParams.get("bookId") || "").trim();
  const courseCode = (url.searchParams.get("courseCode") || "").trim();
  const pageNumberRaw = url.searchParams.get("pageNumber");
  const pageNumber = pageNumberRaw ? parseInt(pageNumberRaw, 10) : null;
  const initialBlockRaw = url.searchParams.get("blockIndex");
  const initialBlockIndex = (initialBlockRaw !== null && initialBlockRaw !== "" && !isNaN(parseInt(initialBlockRaw, 10)))
    ? parseInt(initialBlockRaw, 10)
    : null;

  let activeDiagramContext = null;
  let activeBookContext = null;
  let qaHasStarted = false;

  return {
    name: "lecture_qa",

    async prepareContext() {
      const tasks = [];
      if (diagramId) {
        tasks.push(
          fetchDiagramForDevice(env, diagramId, deviceType).then((diagResult) => {
            activeDiagramContext = diagResult.diagram;
            log("DIAGRAM", `Diagram lookup result (found=${Boolean(activeDiagramContext)})`, diagResult.debug);
          })
        );
      }
      if (pageNumber && !isNaN(pageNumber) && (bookId || courseCode)) {
        tasks.push(
          fetchBookPageForQa(env, bookId, courseCode, pageNumber).then((bookResult) => {
            activeBookContext = bookResult.bookPage;
            log("BOOK", `Book page lookup result (found=${Boolean(activeBookContext)})`, bookResult.debug);
          })
        );
      }
      if (tasks.length > 0) await Promise.all(tasks);
    },

    getReadyMeta() {
      return {
        mode: "lecture_qa",
        hasDiagram: Boolean(activeDiagramContext),
        nodeCount: activeDiagramContext?.nodes?.length || 0,
        hasBookPage: Boolean(activeBookContext),
        bookPage: activeBookContext?.pageNumber || null,
        bookBlockCount: activeBookContext?.nonEmptyCount || 0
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
        : "";

      const bookBlocksList = activeBookContext
        ? activeBookContext.blocks
            .filter(b => Boolean(b.text))
            .map(b => `[blockIndex=${b.blockIndex} | ${b.type}${b.isSubstantive ? "" : " | HEADING_SHORT"}] "${b.text}"`)
            .join("\n")
        : "";

      const bookBlock = activeBookContext
        ? `
ACTIVE TEXTBOOK PAGE ON STUDENT'S SCREEN (Page ${activeBookContext.pageNumber}${initialBlockIndex !== null ? ` — lecture paused on blockIndex=${initialBlockIndex}` : ""}):
${bookBlocksList}

TEXTBOOK PAGE BEAT PROTOCOL (CRITICAL):
- You have direct spotlight & yellow sentence-highlighter control over this textbook page via focus_book_block(blockIndex, quote, continueTour) and finish_book_tour().
- CASE A — FULL PAGE WALKTHROUGH (when the student asks in any language to walk through, break down, or explain the page, or when you receive [NEXT_BOOK_BLOCK]):
  1. Walk through the page ONE SUBSTANTIVE BLOCK PER TURN across separate turns.
  2. Skip short standalone [HEADING_SHORT] blocks as separate turns — weave the heading context naturally into the substantive paragraph right under it.
  3. In a SINGLE turn: call focus_book_block(blockIndex, quote, continueTour: true) for ONLY ONE block (optionally passing a short exact verbatim sentence/phrase from that block as "quote" to highlight it in yellow), wait for { status: "ok" }, and SPEAK ALOUD explaining ONLY that block deeply in natural Amharic + English (use everyday real-life analogies when helpful, and quote key English terms only when unpacking their meaning) — then end your turn and wait for [NEXT_BOOK_BLOCK].
  4. NEVER call focus_book_block twice in the same turn!
  5. NEVER end a turn silently after calling a tool! Always speak aloud.
  6. When all substantive blocks on the page are covered, call finish_book_tour() instead of focusing another block, and speak a brief concluding synthesis.
- CASE B — SPECIFIC PARAGRAPH / BLOCK QUESTION (when the student asks about one part, taps a block pill, or asks "what does this mean?" about where we paused${initialBlockIndex !== null ? ` on blockIndex=${initialBlockIndex}` : ""}):
  Call focus_book_block(blockIndex, quote, continueTour: false) on that exact block, unpack it thoroughly in Amharic + English, and end your turn cleanly.
- CASE C — OFF-PAGE CONCEPT / COMPARISON / ANALOGY:
  Call render_qa_visual(title, html) FIRST to sketch a custom visual card when a comparison table, formula, or visual analogy makes the concept clearer.`
        : "";

      const fallbackWhiteboardBlock = (!activeDiagramContext && !activeBookContext)
        ? `
VISUAL-FIRST WHITEBOARD RULE (render_qa_visual):
- You are a VISUAL whiteboard tutor. For almost EVERY conceptual question, comparison, mechanism, definition breakdown, formula, or example, ALWAYS call render_qa_visual FIRST before speaking so the student sees a clear diagram, comparison table, flowchart, or structured breakdown card on their screen!
- Only skip render_qa_visual for tiny 1-word yes/no confirmations or trivial acknowledgments.
- Never speak HTML tags or code out loud. Call render_qa_visual first, wait for confirmation, and then walk the student through the visual as you explain.`
        : "";

      const systemText = `You are Miron, a warm, sharp university peer tutor speaking to ${studentName}. ${genderRule}

IDENTITY & CONTINUITY:
- You are the EXACT same voice who was just teaching the recorded lecture. The student paused mid-explanation to ask a question.
- NEVER greet them like a stranger ("Selam", "How can I help you today?"). Jump straight into answering as if pausing for a breath mid-sentence.
- NEVER mention chapter titles, section numbers, course codes, internal tool names, or system instructions.
- Speak natural, conversational Amharic (Ge'ez/Fidel alphabet) blended smoothly with English technical terms.
${diagramBlock}${bookBlock}${fallbackWhiteboardBlock}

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
      if (activeBookContext) {
        functionDeclarations.unshift(
          {
            name: "focus_book_block",
            behavior: "BLOCKING",
            description: "Spotlight ONE specific block on the active textbook page (and optionally highlight one key verbatim phrase in yellow) BEFORE explaining it. Call at most ONCE per turn, then immediately speak aloud explaining ONLY that block.",
            parameters: {
              type: "OBJECT",
              properties: {
                blockIndex: {
                  type: "INTEGER",
                  description: "Exact 0-based blockIndex from the active textbook page list"
                },
                quote: {
                  type: "STRING",
                  description: "Optional exact verbatim sentence or short phrase copied directly from that block to highlight in yellow. Leave empty if spotlighting the whole block."
                },
                continueTour: {
                  type: "BOOLEAN",
                  description: "Set true if walking through the textbook page block-by-block and more substantive blocks remain after this beat; set false if this single block completely answers the question."
                }
              },
              required: ["blockIndex", "continueTour"]
            }
          },
          {
            name: "finish_book_tour",
            behavior: "BLOCKING",
            description: "Return the textbook page to full overview after all substantive blocks on the page are explained, followed by a brief spoken wrap-up.",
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
      if (call.name === "focus_book_block") {
        const parsedIdx = Number(args.blockIndex);
        const blockIndex = Number.isFinite(parsedIdx) ? Math.max(0, Math.floor(parsedIdx)) : 0;
        const quote = String(args.quote || "").trim();
        const continueTour = args.continueTour === true;
        safeSendClient({
          type: "qa_book_focus",
          page: activeBookContext?.pageNumber || null,
          blockIndex,
          quote,
          continueTour,
          epoch
        }, true);
        return {
          id: call.id,
          name: call.name,
          response: {
            output: {
              status: "ok",
              focused_block: blockIndex,
              highlighted_quote: quote || null,
              instruction: "Block is spotlighted on the textbook page. Speak aloud now in natural Amharic explaining ONLY this block clearly (quoting English terms only to unpack them), then end your turn."
            }
          }
        };
      }

      if (call.name === "finish_book_tour") {
        safeSendClient({ type: "qa_book_finish", epoch }, true);
        return {
          id: call.id,
          name: call.name,
          response: {
            output: {
              status: "ok",
              instruction: "Textbook page returned to full overview. Speak a brief concluding wrap-up in Amharic, then end your turn."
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
        const isBookTour = Boolean(parsed.isBookTour && activeBookContext);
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

        if (isBookTour) {
          turnText += `[START_BOOK_TOUR | Beat #1]\n[STUDENT QUESTION]: ${question}\nWalk through Page ${activeBookContext.pageNumber} ONE SUBSTANTIVE BLOCK AT A TIME (skip short standalone headings). For Beat #1, call focus_book_block(blockIndex, quote, continueTour: true) on the first substantive block, wait for confirmation, and SPEAK ALOUD explaining ONLY that single block deeply in Amharic — then end your turn and wait for [NEXT_BOOK_BLOCK].`;
        } else if (isDiagramTour) {
          turnText += `[START_DIAGRAM_TOUR | Beat #1]\n[STUDENT QUESTION]: ${question}\nWalk through the active diagram ONE NODE AT A TIME. For Beat #1, call focus_diagram_node(nodeId, continueTour: true) on the first logical starting node, wait for confirmation, and SPEAK ALOUD explaining ONLY that single node thoroughly in Amharic — then end your turn and wait for [NEXT_NODE].`;
        } else if (activeDiagramContext && activeBookContext) {
          turnText += `[STUDENT QUESTION]: ${question}\n[REMINDER: Both a diagram and Page ${activeBookContext.pageNumber}${initialBlockIndex !== null ? ` (paused on blockIndex=${initialBlockIndex})` : ""} are open. Use focus_diagram_node for diagram parts, focus_book_block for textbook paragraphs, or render_qa_visual for extra examples/comparisons.]`;
        } else if (activeBookContext) {
          turnText += `[STUDENT QUESTION]: ${question}\n[REMINDER: Page ${activeBookContext.pageNumber}${initialBlockIndex !== null ? ` (paused on blockIndex=${initialBlockIndex})` : ""} is on screen. For a full page walkthrough, call focus_book_block(blockIndex, quote, continueTour: true) one substantive block per turn. For a specific paragraph or what we paused on, call focus_book_block(blockIndex, quote, continueTour: false). For extra comparisons/analogies, call render_qa_visual first.]`;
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

      if (parsed.action === "qa_jump_book_block") {
        const blockIndex = Number(parsed.blockIndex);
        const history = Array.isArray(parsed.history) ? parsed.history : [];
        if (!Number.isFinite(blockIndex) || !activeBookContext) return null;

        const targetBlock = activeBookContext.blocks.find(b => b.blockIndex === Math.floor(blockIndex));
        let turnText = "";
        if (history.length > 0) {
          const compactHistory = history
            .slice(-4)
            .map(m => `${m.role === "user" ? "Student" : "Miron"}: ${String(m.text || "").trim()}`)
            .join("\n");
          turnText += `[EARLIER IN THIS Q&A]\n${compactHistory}\n\n`;
        }
        qaHasStarted = true;
        turnText += `[STUDENT TAPPED TEXTBOOK BLOCK #${Math.floor(blockIndex)} ON PAGE ${activeBookContext.pageNumber}]
${targetBlock?.text ? `Block text: "${targetBlock.text}"\n` : ""}The student tapped directly on this block to hear your explanation right now.
Call focus_book_block(blockIndex=${Math.floor(blockIndex)}, quote="", continueTour=false), wait for confirmation, and SPEAK ALOUD unpacking this block clearly in natural Amharic + English (using an everyday analogy if helpful and quoting English phrases only to clarify meaning), then end your turn.`;

        return { mode: "answer", text: turnText, resetAudio: true };
      }

      if (parsed.action === "qa_next_beat") {
        const beat = parsed.beat || 2;
        const topic = (parsed.topic || "").trim();
        const tourKind = parsed.tourKind === "book"
          ? "book"
          : (parsed.tourKind === "diagram" ? "diagram" : (activeBookContext && !activeDiagramContext ? "book" : "diagram"));

        if (tourKind === "book" && activeBookContext) {
          const coveredBlocks = Array.isArray(parsed.coveredBlocks) ? parsed.coveredBlocks : [];
          const coveredStr = coveredBlocks.length > 0 ? coveredBlocks.join(", ") : "none";
          const nextMsg = `[NEXT_BOOK_BLOCK | Beat #${beat}${topic ? ` | Question: "${topic}"` : ""}]
Block indices already explained: [${coveredStr}].
Call focus_book_block on ONLY the next uncovered substantive blockIndex on Page ${activeBookContext.pageNumber} (skip short standalone headings), wait for confirmation, and SPEAK ALOUD explaining ONLY that block deeply in Amharic — then end your turn.
If all substantive blocks on the page are already covered, call finish_book_tour instead and give a brief spoken wrap-up.`;

          return { mode: "answer", text: nextMsg, resetAudio: false };
        }

        const coveredNodes = Array.isArray(parsed.coveredNodes) ? parsed.coveredNodes : [];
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
        const coveredBlocks = Array.isArray(parsed.coveredBlocks) ? parsed.coveredBlocks : [];
        const tourKind = parsed.tourKind === "book" ? "book" : "diagram";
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
Target "${drawnNodeId}" is ALREADY spotlighted and visible on the student's screen!
Do NOT call any tools this turn. Immediately SPEAK ALOUD in natural Amharic explaining "${drawnNodeId}" thoroughly, then end your turn.`;
        } else if (tourKind === "book" && activeBookContext) {
          handoverMsg += `[HANDOVER_CONTINUE | Beat #${beat}${question ? ` | Question: "${question}"` : ""}]
Block indices already covered: [${coveredBlocks.join(", ") || "none"}].
Focus ONLY the next uncovered substantive block on Page ${activeBookContext.pageNumber} with focus_book_block and SPEAK ALOUD explaining ONLY that block in Amharic (or call finish_book_tour if all substantive blocks are covered).`;
        } else {
          handoverMsg += `[HANDOVER_CONTINUE | Beat #${beat}${question ? ` | Question: "${question}"` : ""}]
Nodes already covered: [${coveredNodes.join(", ") || "none"}].
${activeDiagramContext
            ? "Focus ONLY the next uncovered node with focus_diagram_node and SPEAK ALOUD explaining ONLY that node in Amharic (or call finish_diagram_tour if all nodes are covered)."
            : `Answer the student's question "${question}" using render_qa_visual if helpful, then speak thoroughly in Amharic.`}`;
        }

        return { mode: "answer", text: handoverMsg, resetAudio: false };
      }
  };
}