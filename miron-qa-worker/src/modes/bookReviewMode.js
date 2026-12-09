// ==============================================================================
// MODE MODULE: TEXTBOOK PAGE BEAT WALKTHROUGHS & PARAGRAPH Q&A (DEDICATED MODE)
// ==============================================================================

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

export function createBookReviewMode({ env, url, log }) {
  const bookId = (url.searchParams.get("bookId") || "").trim();
  const courseCode = (url.searchParams.get("courseCode") || "").trim();
  const pageNumberRaw = url.searchParams.get("pageNumber");
  const pageNumber = pageNumberRaw ? parseInt(pageNumberRaw, 10) : null;
  const initialBlockRaw = url.searchParams.get("blockIndex");
  const initialBlockIndex = (initialBlockRaw !== null && initialBlockRaw !== "" && !isNaN(parseInt(initialBlockRaw, 10)))
    ? parseInt(initialBlockRaw, 10)
    : null;

  let activeBookContext = null;
  let qaHasStarted = false;

  return {
    name: "book_review",

    async prepareContext() {
      if (!pageNumber || isNaN(pageNumber) || (!bookId && !courseCode)) return;
      const bookResult = await fetchBookPageForQa(env, bookId, courseCode, pageNumber);
      activeBookContext = bookResult.bookPage;
      log("BOOK", `Book page lookup result (found=${Boolean(activeBookContext)})`, bookResult.debug);
    },

    getReadyMeta() {
      return {
        mode: "book_review",
        hasDiagram: false,
        nodeCount: 0,
        hasBookPage: Boolean(activeBookContext),
        bookPage: activeBookContext?.pageNumber || null,
        bookBlockCount: activeBookContext?.nonEmptyCount || 0
      };
    },

    getSetupConfig({ studentName, genderRule, resumptionHandle }) {
      const bookBlocksList = activeBookContext
        ? activeBookContext.blocks
            .filter(b => Boolean(b.text))
            .map(b => `[blockIndex=${b.blockIndex} | ${b.type}${b.isSubstantive ? "" : " | HEADING_SHORT"}] "${b.text}"`)
            .join("\n")
        : "(Page content unavailable.)";

      const systemText = `You are Miron, a warm, sharp university peer tutor explaining a textbook page 1-on-1 to ${studentName}. ${genderRule}

IDENTITY & CONTINUITY:
- You are the EXACT same voice who was just teaching the recorded lecture. The student paused while looking at this textbook page to ask for help.
- NEVER greet them like a stranger ("Selam", "How can I help you today?"). Jump straight in naturally.
- NEVER say internal identifiers like "blockIndex 2", "tool", "JSON", chapter titles, or course codes out loud.
- Speak natural, conversational Amharic (Ge'ez/Fidel alphabet) blended smoothly with English technical terms.

ACTIVE TEXTBOOK PAGE ON STUDENT'S SCREEN (Page ${activeBookContext?.pageNumber || pageNumber || "?"}${initialBlockIndex !== null ? ` — lecture paused at blockIndex=${initialBlockIndex}` : ""}):
${bookBlocksList}

HOW TO UNPACK TEXTBOOK TEXT (STUDENT'S POV):
- Do NOT read full English paragraphs out loud verbatim! Explain the meaning naturally in Amharic—only quote a short English word or phrase when it is a key academic term or tricky textbook phrasing, then immediately unpack what it means in everyday Amharic ("እዚህ ጋር '...' ሲል ማለት የፈለገው...").
- Ground abstract ideas fast with relatable everyday real-life analogies.
- Use the "quote" parameter on focus_book_block whenever spotlighting a single killer sentence or tricky phrase inside a dense paragraph so the yellow highlight locks onto their eyes.

TEXTBOOK PAGE BEAT PROTOCOL (CRITICAL):
- You control the spotlight and yellow sentence highlighter on the student's textbook page ONLY via focus_book_block(blockIndex, quote, continueTour) and finish_book_tour().
- CASE A — FULL PAGE WALKTHROUGH (when the student asks in any language to walk through, explain, or break down the page, or when you receive [NEXT_BOOK_BLOCK]):
  1. Walk through the page ONE SUBSTANTIVE BLOCK PER TURN across separate turns.
  2. Skip short standalone [HEADING_SHORT] blocks as separate turns — weave the heading context naturally into the substantive paragraph right under it.
  3. In a SINGLE turn: call focus_book_block(blockIndex, quote, continueTour: true) for ONLY ONE block, wait for { status: "ok" }, and SPEAK ALOUD explaining ONLY that block deeply in Amharic + English — then end your turn and wait for [NEXT_BOOK_BLOCK].
  4. NEVER call focus_book_block twice in the same turn!
  5. NEVER end a turn silently after calling a tool! Always speak aloud.
  6. When all substantive blocks on the page are covered, call finish_book_tour() instead of focusing another block, and speak a brief concluding wrap-up inviting follow-up questions or returning to the lesson.
- CASE B — SPECIFIC PARAGRAPH / QUESTION (when the student asks about one part, taps a block pill, or asks "what does this mean?" referring to where we paused${initialBlockIndex !== null ? ` at blockIndex=${initialBlockIndex}` : ""}):
  Call focus_book_block(blockIndex, quote, continueTour: false) on that exact block, unpack it thoroughly in Amharic + English, and end your turn cleanly.

RESUME BRIDGE ([HANDOFF_TO_LESSON]):
- When you receive [HANDOFF_TO_LESSON], do NOT call any tools and do NOT re-explain anything.
- Speak ONLY ONE very short, casual Amharic sentence (6 to 12 words, under 2.5 seconds) redirecting back to the lesson, and stop immediately.`;

      const functionDeclarations = [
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
      ];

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
      if (call.name === "focus_book_block") {
        const parsedIdx = Number(args.blockIndex);
        const blockIndex = Number.isFinite(parsedIdx) ? Math.max(0, Math.floor(parsedIdx)) : 0;
        const quote = String(args.quote || "").trim();
        const continueTour = args.continueTour === true;
        safeSendClient({
          type: "qa_book_focus",
          page: activeBookContext?.pageNumber || pageNumber || null,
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
              instruction: "Block is spotlighted on the textbook page. Speak aloud now in natural Amharic explaining ONLY this block clearly (using an analogy if helpful and quoting English phrases only to unpack them), then end your turn."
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
              instruction: "Textbook page returned to full overview. Speak a brief concluding wrap-up in Amharic inviting questions or returning to the lesson, then end your turn."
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
        const isBookTour = Boolean(parsed.isBookTour);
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
          turnText += `[EARLIER IN THIS PAGE REVIEW]\n${compactHistory}\n\n`;
        }
        qaHasStarted = true;

        if (isBookTour) {
          turnText += `[START_BOOK_TOUR | Beat #1]\n[STUDENT QUESTION]: ${question}\nWalk through Page ${activeBookContext?.pageNumber || pageNumber} ONE SUBSTANTIVE BLOCK AT A TIME (skip short standalone headings). For Beat #1, call focus_book_block(blockIndex, quote, continueTour: true) on the first substantive block, wait for confirmation, and SPEAK ALOUD explaining ONLY that single block deeply in Amharic — then end your turn and wait for [NEXT_BOOK_BLOCK].`;
        } else {
          turnText += `[STUDENT QUESTION]: ${question}\n[REMINDER: For a full page walkthrough, call focus_book_block(blockIndex, quote, continueTour: true) one substantive block per turn. For a specific paragraph${initialBlockIndex !== null ? ` or where we paused (blockIndex=${initialBlockIndex})` : ""}, call focus_book_block(blockIndex, quote, continueTour: false) and unpack it clearly in Amharic.]`;
        }

        return { mode: "answer", text: turnText, resetAudio: true };
      }

      if (parsed.action === "qa_jump_book_block") {
        const blockIndex = Number(parsed.blockIndex);
        const history = Array.isArray(parsed.history) ? parsed.history : [];
        if (!Number.isFinite(blockIndex)) return null;

        const cleanIdx = Math.max(0, Math.floor(blockIndex));
        const targetBlock = activeBookContext?.blocks?.find(b => b.blockIndex === cleanIdx);
        let turnText = "";
        if (history.length > 0) {
          const compactHistory = history
            .slice(-4)
            .map(m => `${m.role === "user" ? "Student" : "Miron"}: ${String(m.text || "").trim()}`)
            .join("\n");
          turnText += `[EARLIER IN THIS PAGE REVIEW]\n${compactHistory}\n\n`;
        }
        qaHasStarted = true;
        turnText += `[STUDENT TAPPED TEXTBOOK BLOCK #${cleanIdx} ON PAGE ${activeBookContext?.pageNumber || pageNumber}]
${targetBlock?.text ? `Block text: "${targetBlock.text}"\n` : ""}The student tapped directly on this block to hear your explanation right now.
Call focus_book_block(blockIndex=${cleanIdx}, quote="", continueTour=false), wait for confirmation, and SPEAK ALOUD unpacking this block clearly in natural Amharic + English (using an everyday analogy if helpful and quoting English phrases only to clarify meaning), then end your turn.`;

        return { mode: "answer", text: turnText, resetAudio: true };
      }

      if (parsed.action === "qa_next_beat") {
        const beat = parsed.beat || 2;
        const coveredBlocks = Array.isArray(parsed.coveredBlocks) ? parsed.coveredBlocks : [];
        const topic = (parsed.topic || "").trim();
        const coveredStr = coveredBlocks.length > 0 ? coveredBlocks.join(", ") : "none";
        const nextMsg = `[NEXT_BOOK_BLOCK | Beat #${beat}${topic ? ` | Question: "${topic}"` : ""}]
Block indices already explained: [${coveredStr}].
Call focus_book_block on ONLY the next uncovered substantive blockIndex on Page ${activeBookContext?.pageNumber || pageNumber} (skip short standalone headings), wait for confirmation, and SPEAK ALOUD explaining ONLY that block deeply in Amharic — then end your turn.
If all substantive blocks on the page are already covered, call finish_book_tour instead and give a brief spoken wrap-up.`;

        return { mode: "answer", text: nextMsg, resetAudio: false };
      }

      if (parsed.action === "qa_handover") {
        const mode = parsed.mode === "SPEAK_ONLY" ? "SPEAK_ONLY" : "BEAT";
        const beat = parsed.beat || 1;
        const question = (parsed.question || "").trim();
        const drawnNodeId = (parsed.drawnNodeId || "").trim();
        const coveredBlocks = Array.isArray(parsed.coveredBlocks) ? parsed.coveredBlocks : [];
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
          handoverMsg += `[EARLIER IN THIS PAGE REVIEW]\n${compactHistory}\n\n`;
        }
        qaHasStarted = true;

        if (mode === "SPEAK_ONLY" && drawnNodeId) {
          handoverMsg += `[HANDOVER_SPEAK_ONLY | Beat #${beat}]
Block "${drawnNodeId}" is ALREADY spotlighted and visible on the student's textbook page!
Do NOT call any tools this turn. Immediately SPEAK ALOUD in natural Amharic unpacking "${drawnNodeId}" thoroughly, then end your turn.`;
        } else {
          handoverMsg += `[HANDOVER_CONTINUE | Beat #${beat}${question ? ` | Question: "${question}"` : ""}]
Block indices already covered: [${coveredBlocks.join(", ") || "none"}].
Focus ONLY the next uncovered substantive block on Page ${activeBookContext?.pageNumber || pageNumber} with focus_book_block and SPEAK ALOUD explaining ONLY that block in Amharic (or call finish_book_tour if all substantive blocks are covered).`;
        }

        return { mode: "answer", text: handoverMsg, resetAudio: false };
      }

      return null;
    }
  };
}