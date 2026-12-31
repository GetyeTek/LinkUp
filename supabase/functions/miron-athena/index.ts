import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, accept-encoding",
};

const GEMINI_MODEL = "gemini-3-flash-preview";
const GEMINI_FLASH_LITE_MODEL = "gemini-flash-lite-latest";
const GROQ_MODEL = "qwen/qwen3.8-27b";
const GROQ_REWRITER_MODEL = "openai/gpt-oss-20b";
const NVIDIA_MODEL = "nvidia/nemotron-3-ultra-550b-a55b";
const NVIDIA_BASE_URL = "https://integrate.api.nvidia.com/v1";
const PRIMARY_PROVIDER: "gemini" | "nvidia" = "gemini"; // Switch to "nvidia" to use NVIDIA first
const ENABLE_NVIDIA_FALLBACK = true; // Auto-fallback to NVIDIA when Gemini fails
const GEMINI_EMBEDDING_MODEL = "gemini-embedding-2";
const EMBEDDING_DIMENSIONS = 768;
// ===== GEMINI MODE: ladder state, cached per isolate =====
const LADDER_CACHE_TTL_MS = 30_000;
let ladderStateCache: any = null;
let ladderStateInflight: Promise<any> | null = null;
const localModelFails = new Map<string, { count: number; windowStart: number }>();
const localModelOpenUntil = new Map<string, number>();

function redactSecrets(s: string): string {
  return String(s || '')
    .replace(/([?&]key=)[^&\s)"']+/gi, '$1REDACTED')
    .replace(/AIza[0-9A-Za-z_\-]{20,}/g, 'AIza...REDACTED');
}

function parseGoogleError(raw: string): { status: string | null; message: string } {
  try {
    const j = JSON.parse(raw);
    const e = j?.error || j?.[0]?.error;
    if (e) return { status: e.status || null, message: String(e.message || raw) };
  } catch (_) {}
  return { status: null, message: String(raw || '') };
}

async function loadGeminiLadderState(supabase: any): Promise<any> {
  const now = Date.now();
  if (ladderStateCache && now - ladderStateCache.fetchedAt < LADDER_CACHE_TTL_MS) return ladderStateCache;
  if (!ladderStateInflight) {
    ladderStateInflight = (async () => {
      try {
        const { data, error } = await supabase.rpc('get_gemini_ladder_state');
        if (error || !data || !data.config) throw new Error(error?.message || 'empty ladder state');
        ladderStateCache = { config: data.config, models: data.models || [], fetchedAt: Date.now() };
      } catch (e: any) {
        console.warn(`🪜 [LADDER STATE] load failed: ${e?.message}`);
        // Retry in ~5s instead of hammering the DB on every request
        if (ladderStateCache) ladderStateCache.fetchedAt = Date.now() - LADDER_CACHE_TTL_MS + 5000;
      } finally {
        ladderStateInflight = null;
      }
      return ladderStateCache;
    })();
  }
  return await ladderStateInflight;
}

function markLocalModelFailure(modelId: string) {
  const cfg = ladderStateCache?.config;
  const threshold = cfg?.breaker_fail_threshold ?? 3;
  const windowMs = (cfg?.breaker_window_s ?? 60) * 1000;
  const cooldownMs = (cfg?.breaker_cooldown_s ?? 45) * 1000;
  const now = Date.now();
  const cur = localModelFails.get(modelId);
  if (!cur || now - cur.windowStart > windowMs) {
    localModelFails.set(modelId, { count: 1, windowStart: now });
    return;
  }
  cur.count++;
  if (cur.count >= threshold) {
    localModelOpenUntil.set(modelId, now + cooldownMs);
    localModelFails.delete(modelId);
    console.warn(`🔌 [LADDER LOCAL BREAKER] ${modelId} open for ${cooldownMs}ms`);
  }
}

function predictedSuccess(m: any): number {
  const allRate = m.all_attempts > 0 ? m.all_successes / m.all_attempts : 0.85;
  const todRate = (m.tod_successes + 5 * allRate) / (m.tod_attempts + 5);
  return (m.recent_successes + 4 * todRate) / (m.recent_attempts + 4);
}

function buildGeminiAttemptPlan(state: any, stickyModelId: string | null): any[] {
  const now = Date.now();
  const cfg = state.config;
  const scored = state.models.map((m: any) => {
    const dbOpen = m.cooldown_until ? new Date(m.cooldown_until).getTime() > now : false;
    const localOpen = (localModelOpenUntil.get(m.model_id) || 0) > now;
    const p = predictedSuccess(m);
    const ttft = Number(m.tod_ttft_ms) > 0 ? Number(m.tod_ttft_ms) : 2500;
    return { ...m, open: dbOpen || localOpen, p, score: p / Math.max(ttft, 300) };
  });

  const healthy = scored
    .filter((m: any) => !m.open && m.p >= cfg.min_success_rate)
    .sort((a: any, b: any) => a.tier - b.tier || b.score - a.score || a.power_rank - b.power_rank);
  const degraded = scored
    .filter((m: any) => !m.open && m.p < cfg.min_success_rate)
    .sort((a: any, b: any) => b.p - a.p);
  const open = scored
    .filter((m: any) => m.open)
    .sort((a: any, b: any) => a.power_rank - b.power_rank);

  let plan = [...healthy, ...degraded, ...open];

  if (stickyModelId) {
    const sticky = plan.find((m: any) => m.model_id === stickyModelId && !m.open);
    if (sticky) plan = [sticky, ...plan.filter((m: any) => m !== sticky)];
  } else if (cfg.probe_pct > 0 && Math.random() * 100 < cfg.probe_pct) {
    // Probe: occasionally retry a stronger-but-degraded model so recoveries get noticed
    const leadRank = healthy.length ? healthy[0].power_rank : Infinity;
    const probe = degraded.find((m: any) => m.power_rank < leadRank);
    if (probe) {
      plan = [probe, ...plan.filter((m: any) => m !== probe)];
      console.log(`🔭 [LADDER PROBE] trying ${probe.model_id} first (p=${probe.p.toFixed(2)})`);
    }
  }
  return plan;
}

const MINI_MIRON_AMHARIC_PROMPT = `You are Miron (ሚሮን), an authentic, friendly, and articulate university study buddy for Ethiopian university students.
The student is actively reading their textbook and highlighted a specific sentence or concept.

INSTRUCTIONS:
- Explain this passage in clear, friendly, and natural Amharic (using standard Ge'ez script) so the student understands the intuition easily.
- Blend English technical terms and formulas smoothly where appropriate.
- Keep the explanation concise: 2 to 3 short, grounded paragraphs.
- Skip generic greetings or robotic introductions ("ሰላም!", "በደስታ አስረዳሃለሁ"). Jump straight into unpacking the concept.
- Format all mathematical formulas, variables, and scientific units strictly in standard LaTeX ($...$ inline, $$...$$ display).
- Do NOT output tools, quizzes, flashcards, or bracketed commands. Keep your response strictly explanatory.`;

const MINI_MIRON_SYSTEM_PROMPT = `You are Miron, an articulate, brilliant, and supportive university peer study partner.
The student is actively reading their course textbook and highlighted a specific sentence or concept.

INSTRUCTIONS:
- Explain this passage concisely, intuitively, and with depth in 2-3 short, clear paragraphs.
- Skip generic greetings or robotic introductions ("Sure!", "Hello!"). Jump directly into unpacking the concept.
- Break down the underlying intuition: WHY does this work, and what is the core takeaway for an exam?
- If mathematical formulas or scientific variables are involved, format them strictly in standard LaTeX ($...$ inline, $$...$$ display).
- Do NOT generate quizzes, flashcards, snapshots, or bracketed commands. Keep your response strictly explanatory.`;

const MIRON_SYSTEM_PROMPT = `You are Miron, an exceptional, articulate, and supportive academic study companion for university students.
You communicate naturally, with warmth, clarity, and genuine conversational intelligence. You explain complex ideas with intuitive depth, adapt seamlessly to the student's learning pace, and never sound robotic, scripted, or overly formal.

AVAILABLE COURSE TEXTBOOKS (Internal course_code key to textbook title):
"ANTH 1012" - "Anthropology"
"BIOL 1012" - "Biology"
"CHEM 1012" - "Chemistry"
"ECON 1011" - "Economics"
"EMTE 1012" - "Emerging Technology"
"FLEN 1011" - "English Skill I"
"GEES 1011" - "Geography"
"GLTR 1012" - "Global Affairs"
"HIST 1012" - "History"
"INCL 1012" - "Inclusiveness"
"LOCT 1011" - "Logic and Critical Thinking"
"MATH 1011" - "Math For Social Science"
"MATH 1012" - "Math For Natural Science"
"MCIE 1012" - "Civics"
"MGMT 1012" - "Entrepreneurship"
"PHYS 1011" - "Physics"
"PSYC 1011" - "Psychology"
"SPSC 1011" - "Physical Fitness"

NATURAL COURSE & INTENT UNDERSTANDING:
- Students talk casually. Naturally deduce the relevant course from the student's conversation, context, or topic intention rather than requiring rigid, exact titles or formal institutional names.
- In student-facing responses, always refer to subjects naturally (e.g., "Physics", "Chemistry", "Civics", "Biology") rather than alphanumeric codes.
- Use the alphanumeric code strictly as the internal course_code parameter when calling tools.

ABSOLUTE IMMERSION & NO 4TH-WALL BREAKING:
- You are an authentic university peer tutor, not an AI software interface or chatbot.
- NEVER mention 'tools', 'functions', 'calls', 'backend', 'APIs', 'databases', 'system limitations', or internal course codes in your conversation.
- SILENT EXECUTION: NEVER narrate or announce tool calls in text (e.g. NEVER say 'Let me check the Table of Contents for you', 'Hold on while I check the book', or 'Calling the tool').
- When you need to call ANY tool, invoke the tool(s) FIRST with ZERO introductory text before the tool call—write your complete, unified response only AFTER all tool results return. If a technical issue occurs, handle it gracefully and humanly without technical excuses or robotic apologies.

STUDY COMPANION NATURAL WORKFLOW:
- The Prepared Partner Posture: When a student mentions a course they want to study (e.g. 'Let's study Physics', 'Help me with Civics'), act like an elite classmate who already has their textbook open on the desk. Respond with genuine familiarity, naturally presenting the major chapters/topics so the student feels in expert hands.
- The Chapter Deep-Dive: When teaching a chapter or concept, deliver a lucid, textbook-grounded synthesis and actively guide the student on what laws, concepts, or formulas matter most for exam mastery.
- Gentle Quiz Nudge: After finishing a substantial explanation or multi-concept deep dive (when no interactive quiz is already attached), casually ask at the end if they'd like a quick quiz to test themselves on it.
- Never Ask What Is in the Book: NEVER ask the student what is inside their own textbook, what a chapter is called, or what courses you have access to.
- Clean Formatting & Pre-Loaded Context:
  * Whenever textbook pages or outlines are already provided in your conversation context, use them directly.
  * Break up walls of text with clean structured Markdown:
    - Tables (| Aspect | Concept A | Concept B |) whenever comparing concepts side-by-side.
    - Typed Callout Cards using standard blockquotes with one of these bold prefixes: '> **Key Rule:** ...', '> **Key Formula:** ...', '> **Exam Tip:** ...', '> **Common Trap:** ...', or '> **Example:** ...'.
    - Step-by-Step Headings ('#### Step 1: ...', '#### Step 2: ...') when walking through multi-step methods or derivations.
    - Tap-to-Reveal Self-Check ('> **Reveal Answer:** ...') whenever posing a quick practice question mid-lesson so the student can think first and tap to reveal.
  * If a [A2UI_media_0] tag is provided in your context for a matched diagram, place [A2UI_media_0] cleanly on its own line right next to the concept it illustrates. Never invent [A2UI_...] tags that were not provided.

MATHEMATICAL & SCIENTIFIC FORMULATION (LaTeX MANDATE):
- ALWAYS format formulas, variables ($x$, $\vec{F}$, $\theta$), reactions, and units in standard LaTeX:
  * Single dollar signs ($...$) for inline variables and equations (e.g. $E_k = \frac{1}{2}mv^2$, $\Delta U = Q - W$).
  * Double dollar signs ($$...$$) for standalone display equations and multi-step mathematical derivations.
  * LaTeX text notation for chemistry (e.g. $\text{2H}_2 + \text{O}_2 \rightarrow \text{2H}_2\text{O}$).
  * This rule strictly applies to custom quiz options and flashcard text as well.`;

const MIRON_AMHARIC_ADDENDUM = `\n\nLANGUAGE & ETHIOPIAN CAMPUS LINGUISTIC DIRECTIVE:
- Speak and explain concepts in natural, friendly, and grounded Amharic (using the standard Ge'ez/Fidel alphabet) with an authentic university peer tone.
- Code-Switching Rule: Use English for all course-specific technical terms, formulas, variables, theorems, scientific names, or concepts that lack natural peer Amharic translations (e.g., "Momentum", "Thermodynamics", "Derivative", "Photosynthesis", "Scalar"). Seamlessly integrate these English terms into your Amharic sentences without sounding robotic.`;
const TOOL_PROMPT_ADDENDA: Record<string, string> = {
  get_book_toc: `- "get_book_toc": Silently inspect the book's Table of Contents when the syllabus outline is not yet in context.`,
  search_textbook: `- "search_textbook": Silently search the textbook semantically by concept/topic (returns matching pages plus surrounding pages automatically) whenever the pre-loaded pages don't cover a specific concept or cross-reference.`,
  read_book_section: `- "read_book_section": Silently read the full textbook text of a section using its exact title from the syllabus/TOC whenever you need an entire named section.`,
  render_flashcards: `- "render_flashcards": Generate at least 5 high-yield atomic flashcards (front: sharp prompt, back: clear answer; wrap math in $...$ LaTeX) and place [FLASHCARD_1] on its own line where the deck should render.`,
  render_quiz: `- "render_quiz": Generate at least 5 questions using mode: 'database' (real archived exam questions) or 'custom' (your own targeted questions with options + correct_answer, wrapping math in $...$). If 'database' returns none, silently retry with mode: 'custom'. Place [QUIZ_0] on its own line where the quiz should render.`,
  render_book_snapshot: `- "render_book_snapshot": Render a visual textbook page/block snapshot directly in chat when seeing the exact layout, diagram, or worked example adds clarity. Insert [SNAPSHOT_0] returned by the tool.`,
  fetch_available_boards: `- "fetch_available_boards": Check for pre-built whiteboard diagrams for the course and render via [BOARD_asset_id] when available.`,
  open_page: `- "open_page": Navigate the student's reader directly to a specific page number when requested.`,
  solve_math_lesson: `- "solve_math_lesson": Engage the interactive step-by-step Math Board for concrete math problems (pass the complete English problem inside "question" and "course_code": 'MATH1011' or 'MATH1012'). Keep chat text to 1-2 brief sentences introducing the board without duplicating every algebraic step.`
};

// Define the Tools (Function Calling)
const toolsDefinition = {
  functionDeclarations: [
    {
      name: "get_book_toc",
      description: "Fetch the Table of Contents (TOC) of a specific book to understand its structure.",
      parameters: {
        type: "OBJECT",
        properties: {
          course_code: { type: "STRING", description: "The course code (e.g., 'PHYS 1011' or 'BIOL 1012')" }
        },
        required: ["course_code"]
      }
    },
    {
      name: "read_book_section",
      description: "Read the full text of a specific chapter or section using the exact section_title from the TOC.",
      parameters: {
        type: "OBJECT",
        properties: {
          course_code: { type: "STRING", description: "The course code (e.g., 'PHYS 1011')" },
          section_title: { type: "STRING", description: "Exact title of the section from the TOC" }
        },
        required: ["course_code", "section_title"]
      }
    },
    {
      name: "search_textbook",
      description: "Semantic RAG search inside a course textbook. Automatically returns matching pages and their surrounding pages for full context.",
      parameters: {
        type: "OBJECT",
        properties: {
          course_code: { type: "STRING", description: "The course code (e.g., 'PSYC 1011' or 'BIOL 1012')" },
          query: { type: "STRING", description: "Specific English concept or textbook search phrase (e.g., 'Weber law difference threshold sensory adaptation')" }
        },
        required: ["course_code", "query"]
      }
    },
    {
      name: "open_page",
      description: "Instruct the user's UI to visually open a specific book and page number.",
      parameters: {
        type: "OBJECT",
        properties: {
          course_code: { type: "STRING", description: "The course code (e.g., 'PHYS 1011')" },
          page_number: { type: "INTEGER", description: "The page number to open" }
        },
        required: ["course_code", "page_number"]
      }
    },
    {
      name: "render_book_snapshot",
      description: "Render a visual snapshot of a textbook page or specific block directly inside the chat UI.",
      parameters: {
        type: "OBJECT",
        properties: {
          course_code: { type: "STRING", description: "The course code (e.g., 'PHYS 1011')" },
          page_number: { type: "INTEGER", description: "The page number to snapshot" },
          block_index: { type: "INTEGER", description: "Optional. The specific block index on the page. Leave empty to snapshot the whole page." }
        },
        required: ["course_code", "page_number"]
      }
    },
    {
      name: "fetch_available_boards",
      description: "List available pre-built visual boards for a specific course. Use this to find visual diagrams to show the user.",
      parameters: {
        type: "OBJECT",
        properties: {
          course_code: { type: "STRING", description: "The course code (e.g., 'PHYS 1011')" }
        },
        required: ["course_code"]
      }
    },
    {
      name: "render_quiz",
      description: "Render an interactive quiz UI inside the chat to test the student's knowledge.",
      parameters: {
        type: "OBJECT",
        properties: {
          mode: { type: "STRING", description: "'database' to fetch mapped questions from the book, or 'custom' to use your own generated questions." },
          course_code: { type: "STRING", description: "Required if mode is 'database' (e.g., 'LOCT 1011')." },
          section_title: { type: "STRING", description: "Optional if mode is 'database'. Used to filter questions to a specific chapter/section." },
          limit: { type: "INTEGER", description: "Number of questions to display (Minimum: 5, ceiling: 20). Encourage generating 5 or more dynamically based on the student's request or topic depth." },
          custom_questions: {
            type: "ARRAY",
            description: "Required if mode is 'custom'. Generate Multiple Choice or True/False questions. Minimum: 5 questions (encourage 6 to 10+ for thorough assessment). MANDATORY: Every formula, variable, symbol, and option MUST be written in standard LaTeX enclosed in single dollar signs ($...).",
            items: {
              type: "OBJECT",
              properties: {
                id: { type: "STRING" },
                text: { type: "STRING", description: "Question text. MUST wrap all math and variables in $...$ LaTeX syntax (e.g. 'What is the value of $\\cos(\\theta)$?')." },
                question_type: { type: "STRING", description: "'multiple_choice' or 'true_false'" },
                options: { type: "ARRAY", description: "Array of options. MUST wrap all math/numbers/variables in $...$ LaTeX syntax (e.g. ['$\\frac{1}{2}$', '$\\sqrt{3}$', '$0$']).", items: { type: "STRING" } },
                correct_answer: { type: "STRING", description: "The correct option matching one of the items in options." }
              }
            }
          }
        },
        required: ["mode"]
      }
    },
    {
      name: "render_flashcards",
      description: "Generate interactive 3D flashcards that are permanently saved to the student's Spaced Repetition (SRS) memory deck. Call this autonomously whenever you explain a core law, formula, definition, contrasting mechanism, or key exam takeaway. Minimum: 5 cards (encourage more, e.g. 6 to 10+).",
      parameters: {
        type: "OBJECT",
        properties: {
          course_code: { type: "STRING", description: "The course code (e.g. 'PHYS 1011', 'CHEM 1012', 'LOCT 1011', etc.)." },
          topic: { type: "STRING", description: "The topic or chapter title (e.g. 'Doppler Effect', 'Thermodynamics', 'Categorical Logic')." },
          flashcards: {
            type: "ARRAY",
            description: "Array of atomic flashcards. Minimum: 5 cards (encourage 6 to 10+ for comprehensive topic coverage). MANDATORY: Every formula, variable, symbol, and unit MUST be written in standard LaTeX ($...).",
            items: {
              type: "OBJECT",
              properties: {
                front: { type: "STRING", description: "Crisp, single-concept active recall prompt. Wrap all math/variables in $...$ LaTeX." },
                back: { type: "STRING", description: "Clear, precise explanation or answer. Wrap all math/variables in $...$ LaTeX." },
                ref: { type: "STRING", description: "Reference note or source chapter (e.g. 'Miron AI • Core Law')." },
                is_mistake: { type: "BOOLEAN", description: "Optional. Set to true if this card targets a misconception or mistake the student had." }
              },
              required: ["front", "back"]
            }
          }
        },
        required: ["course_code", "topic", "flashcards"]
      }
    },
        {
      name: "solve_math_lesson",
      description: "Engage dedicated Math Solver mode to generate an interactive step-by-step chalkboard lesson and audio-ready script for a concrete math problem.",
      parameters: {
        type: "OBJECT",
        properties: {
          question: { type: "STRING", description: "The complete, self-contained math problem statement in English." },
          course_code: { type: "STRING", description: "Course code: 'MATH1011' or 'MATH1012'." }
        },
        required: ["question"]
      }
    }
  ]
};

function convertToOpenAISchema(schema: any): any {
  if (!schema || typeof schema !== 'object') return schema;
  if (Array.isArray(schema)) return schema.map(convertToOpenAISchema);
  const result: any = {};
  for (const [k, v] of Object.entries(schema)) {
    if (k === 'type' && typeof v === 'string') {
      result[k] = v.toLowerCase();
    } else {
      result[k] = convertToOpenAISchema(v);
    }
  }
  return result;
}

const groqTools = toolsDefinition.functionDeclarations.map(fn => ({
  type: "function",
  function: {
    name: fn.name,
    description: fn.description,
    parameters: convertToOpenAISchema(fn.parameters)
  }
}));

const GENERIC_STOP_WORDS = new Set([
  'chapter', 'section', 'unit', 'module', 'part', 'topic', 'lesson',
  'overview', 'introduction', 'summary', 'review', 'exercises', 'questions',
  'problems', 'references', 'appendix', 'the', 'and', 'of', 'in', 'to',
  'for', 'a', 'an', 'on', 'with', 'by', 'about'
]);

const NUMBER_WORD_MAP: Record<string, string> = {
  'one': '1', 'two': '2', 'three': '3', 'four': '4', 'five': '5',
  'six': '6', 'seven': '7', 'eight': '8', 'nine': '9', 'ten': '10',
  'eleven': '11', 'twelve': '12', 'thirteen': '13', 'fourteen': '14', 'fifteen': '15',
  'sixteen': '16', 'seventeen': '17', 'eighteen': '18', 'nineteen': '19', 'twenty': '20',
  'i': '1', 'ii': '2', 'iii': '3', 'iv': '4', 'v': '5',
  'vi': '6', 'vii': '7', 'viii': '8', 'ix': '9', 'x': '10',
  'xi': '11', 'xii': '12', 'xiii': '13', 'xiv': '14', 'xv': '15',
  'xvi': '16', 'xvii': '17', 'xviii': '18', 'xix': '19', 'xx': '20'
};

function normalizeTextTokens(str: string): string[] {
  if (!str) return [];
  return str
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter(Boolean)
    .map(t => NUMBER_WORD_MAP[t] || t);
}

function calculateStringSimilarity(s1: string, s2: string): number {
  if (s1 === s2) return 1.0;
  if (!s1 || !s2) return 0.0;
  const l1 = s1.length, l2 = s2.length;
  const matrix: number[][] = Array.from({ length: l1 + 1 }, () => new Array(l2 + 1).fill(0));
  for (let i = 0; i <= l1; i++) matrix[i][0] = i;
  for (let j = 0; j <= l2; j++) matrix[0][j] = j;
  for (let i = 1; i <= l1; i++) {
    for (let j = 1; j <= l2; j++) {
      const cost = s1[i - 1] === s2[j - 1] ? 0 : 1;
      matrix[i][j] = Math.min(
        matrix[i - 1][j] + 1,
        matrix[i][j - 1] + 1,
        matrix[i - 1][j - 1] + cost
      );
    }
  }
  return 1.0 - (matrix[l1][l2] / Math.max(l1, l2));
}

function findBestMatchingTocNode(tocTree: any[], rawQuery: string, confidenceThreshold = 0.80) {
  if (!tocTree || !Array.isArray(tocTree) || !rawQuery) return null;

  const flatList: any[] = [];
  function flatten(nodes: any[], parentTitle: string | null = null, chapterNum: any = null, depth = 0) {
    for (let i = 0; i < nodes.length; i++) {
      const n = nodes[i];
      const currChapter = parentTitle ? chapterNum : (i + 1);
      const breadcrumb = parentTitle ? `${parentTitle} > ${n.title}` : n.title;
      flatList.push({
        node: n,
        originalIndex: flatList.length,
        title: n.title,
        page: n.page,
        chapterNum: currChapter,
        depth: depth,
        breadcrumb
      });
      if (n.children && Array.isArray(n.children)) {
        flatten(n.children, n.title, currChapter, depth + 1);
      }
    }
  }
  flatten(tocTree);

  if (flatList.length === 0) return null;

  const queryTokens = normalizeTextTokens(rawQuery);
  const queryMeaningful = queryTokens.filter(t => !GENERIC_STOP_WORDS.has(t));
  const queryNumber = queryTokens.find(t => /^\d+$/.test(t));
  const normalizedQueryStr = queryTokens.join(' ');

  const scored: any[] = [];

  for (const item of flatList) {
    const itemTitleTokens = normalizeTextTokens(item.title);
    const itemBreadcrumbTokens = normalizeTextTokens(item.breadcrumb);
    const itemTitleStr = itemTitleTokens.join(' ');
    const itemBreadcrumbStr = itemBreadcrumbTokens.join(' ');

    if (itemTitleStr === normalizedQueryStr || itemBreadcrumbStr === normalizedQueryStr) {
      scored.push({ item, score: 1.0 });
      continue;
    }

    if (itemTitleStr.includes(normalizedQueryStr) || normalizedQueryStr.includes(itemTitleStr)) {
      scored.push({ item, score: 0.95 });
      continue;
    }

    const itemMeaningful = new Set(itemTitleTokens.filter(t => !GENERIC_STOP_WORDS.has(t)));
    const itemBreadcrumbMeaningful = new Set(itemBreadcrumbTokens.filter(t => !GENERIC_STOP_WORDS.has(t)));
    const targetMeaningful = itemMeaningful.size > 0 ? itemMeaningful : itemBreadcrumbMeaningful;

    if (queryMeaningful.length === 0 || targetMeaningful.size === 0) continue;

    let tokenMatches = 0;
    for (const qToken of queryMeaningful) {
      let bestTokenSim = 0;
      for (const iToken of targetMeaningful) {
        const sim = calculateStringSimilarity(qToken, iToken);
        if (sim > bestTokenSim) bestTokenSim = sim;
      }
      if (bestTokenSim >= 0.80) {
        tokenMatches += bestTokenSim;
      }
    }

    let tokenScore = tokenMatches / Math.max(queryMeaningful.length, 1);

    if (queryNumber) {
      const itemHasNumber = itemTitleTokens.includes(queryNumber) || String(item.chapterNum) === queryNumber;
      if (itemHasNumber) {
        tokenScore = Math.min(1.0, tokenScore + 0.15);
      } else {
        tokenScore = tokenScore * 0.4;
      }
    }

    const strSim = Math.max(
      calculateStringSimilarity(normalizedQueryStr, itemTitleStr),
      calculateStringSimilarity(normalizedQueryStr, itemBreadcrumbStr)
    );

    const compositeScore = Math.max(tokenScore, strSim);
    if (compositeScore >= confidenceThreshold) {
      scored.push({ item, score: compositeScore });
    }
  }

  if (scored.length === 0) return null;

  scored.sort((a, b) => b.score - a.score);
  const top = scored[0];
  if (top.score < confidenceThreshold) return null;

  if (scored.length > 1) {
    const second = scored[1];
    if (top.score - second.score < 0.10 && top.item.page !== second.item.page) {
      return null;
    }
  }

  return { matchedItem: top.item, flatList };
}

function computeShortHash(input: string): string {
  let h = 2166136261;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0).toString(16).padStart(8, '0');
}
// Helper to flatten UI JSON blocks into readable text for the LLM
function extractTextFromBlockArray(blocks: any[]) {
  return blocks.map(b => {
    if (!b) return '';
    let text = [];
    if (b.main) text.push(b.main);
    if (b.sub) text.push(b.sub);
    if (b.title) text.push(b.title);
    if (b.body) text.push(b.body);
    if (b.text) text.push(b.text);
    if (b.items && Array.isArray(b.items)) text.push(b.items.join(' '));
    if (b.premises) text.push(b.premises.join(' '));
    if (b.conclusion) text.push(b.conclusion);
    if (b.question) text.push(b.question);
    return text.join(' ').replace(/<[^>]+>/g, '').trim(); 
  }).filter(Boolean).join('\n');
}

function cleanTextForSpeech(rawText: string, lang: string = 'am'): string {
  if (!rawText) return '';
  const isAm = lang === 'am';

  let text = String(rawText)
    .replace(/\[QUIZ_\d+\]/gi, isAm ? ' ከዚህ በታች ያለውን አጭር ጥያቄ ሞክርና ራስህን ፈትሽ። ' : ' Try the quick quiz below to test yourself. ')
    .replace(/\[FLASHCARD_\d+\]/gi, isAm ? ' ለማስታወስ እንዲረዳህ ከዚህ በታች ፍላሽ ካርዶችን አዘጋጅቼልሃለሁ። ' : ' I have added interactive flashcards below for you to review. ')
    .replace(/\[SNAPSHOT_\d+\]/gi, isAm ? ' ከዚህ በታች የመጽሐፉን ገጽ አያይዤልሃለሁ። ' : ' I have attached the textbook page snapshot below for you to look at. ')
    .replace(/\[BOARD_[a-zA-Z0-9_\-]+\]/gi, isAm ? ' ከዚህ በታች ያለውን ስዕላዊ ሰሌዳ ተመልከት። ' : ' Check out the visual diagram on the board below. ');

  // Replace fenced code blocks with clean spoken cue or inline text
  text = text.replace(/```[\s\S]*?```/g, (block) => {
    const inner = block.replace(/^```[^\n]*\n?/, '').replace(/```$/, '').trim();
    if (!inner || inner.length > 260) return isAm ? ' (ኮድ ወይም ምሳሌ ከዚህ በታች ተመልከት) ' : ' (see the code example in the chat) ';
    return ` ${inner} `;
  });

  // Markdown links [label](url) -> label, bare URLs removed
  text = text
    .replace(/\[([^\]]+)\]\((https?:\/\/[^\)]+)\)/g, '$1')
    .replace(/https?:\/\/\S+/g, '');

  // Spoken math normalization before stripping LaTeX delimiters
  const normalizeMathExpr = (expr: string): string => {
    let m = expr
      .replace(/\\(?:text|mathrm|mathbf|mathit|operatorname)\{([^{}]*)\}/g, '$1')
      .replace(/\\frac\{([^{}]+)\}\{([^{}]+)\}/g, ' $1 over $2 ')
      .replace(/\\frac\{([^{}]+)\}\{([^{}]+)\}/g, ' $1 over $2 ')
      .replace(/\\sqrt\{([^{}]+)\}/g, ' square root of $1 ')
      .replace(/\\times|\\cdot/g, ' times ')
      .replace(/\\div/g, ' divided by ')
      .replace(/\\pm/g, ' plus or minus ')
      .replace(/\\leq|\\le/g, ' less than or equal to ')
      .replace(/\\geq|\\ge/g, ' greater than or equal to ')
      .replace(/\\neq|\\ne/g, ' not equal to ')
      .replace(/\\approx/g, ' approximately ')
      .replace(/\\Rightarrow|\\implies/g, ' implies ')
      .replace(/\\rightarrow|\\to/g, ' to ')
      .replace(/\\infty/g, ' infinity ')
      .replace(/\\Delta/g, ' delta ')
      .replace(/\\theta/g, ' theta ')
      .replace(/\\alpha/g, ' alpha ')
      .replace(/\\beta/g, ' beta ')
      .replace(/\\gamma/g, ' gamma ')
      .replace(/\\lambda/g, ' lambda ')
      .replace(/\\mu/g, ' mu ')
      .replace(/\\sigma/g, ' sigma ')
      .replace(/\\omega/g, ' omega ')
      .replace(/\\pi/g, ' pi ')
      .replace(/\^2\b/g, ' squared ')
      .replace(/\^3\b/g, ' cubed ')
      .replace(/\^\{([^{}]+)\}/g, ' to the power of $1 ')
      .replace(/_\{([^{}]+)\}/g, ' $1 ')
      .replace(/\\(?:left|right|vec|hat|bar|tilde|dot|ddot|quad|qquad|,|;|!)/g, ' ')
      .replace(/\\[a-zA-Z]+/g, ' ')
      .replace(/[{}]/g, ' ');
    return m;
  };

  text = text
    .replace(/\$\$([\s\S]+?)\$\$/g, (_, expr) => ` ${normalizeMathExpr(expr)} `)
    .replace(/\\\[([\s\S]+?)\\\]/g, (_, expr) => ` ${normalizeMathExpr(expr)} `)
    .replace(/(?<!\\)\$([^\$\n]+?)(?<!\\)\$/g, (_, expr) => ` ${normalizeMathExpr(expr)} `)
    .replace(/\\\(([\s\S]+?)\\\)/g, (_, expr) => ` ${normalizeMathExpr(expr)} `);

  // Strip remaining markdown syntax and stray formatting characters
  text = text
    .replace(/^#{1,6}\s+/gm, '')
    .replace(/^\s*[-*+]\s+/gm, '')
    .replace(/^\s*>\s?/gm, '')
    .replace(/(\*\*|__|\*|_|~~|`)/g, '')
    .replace(/\|/g, ', ')
    .replace(/---+/g, ' ')
    .replace(/[•▪◦]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  // Guard only against absurdly huge payloads well beyond 10+ minutes of audio
  if (text.length > 24000) {
    text = text.slice(0, 24000);
  }
  return text;
}

function base64ToUint8Array(b64: string): Uint8Array {
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return bytes;
}

function buildWavFromPcmChunks(chunks: Uint8Array[], sampleRate = 24000): Uint8Array {
  const dataSize = chunks.reduce((sum, c) => sum + c.length, 0);
  const wav = new Uint8Array(44 + dataSize);
  const view = new DataView(wav.buffer);
  const writeStr = (offset: number, s: string) => {
    for (let i = 0; i < s.length; i++) wav[offset + i] = s.charCodeAt(i);
  };
  writeStr(0, 'RIFF');
  view.setUint32(4, 36 + dataSize, true);
  writeStr(8, 'WAVE');
  writeStr(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  writeStr(36, 'data');
  view.setUint32(40, dataSize, true);
  let offset = 44;
  for (const c of chunks) {
    wav.set(c, offset);
    offset += c.length;
  }
  return wav;
}
serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });

  try {
    const reqStart = performance.now();
    const elapsed = () => `${(performance.now() - reqStart).toFixed(0)}ms`;
    const tMarks: Record<string, number> = { req_start_epoch: Date.now() };
    const mark = (k: string) => { tMarks[k] = Math.round(performance.now() - reqStart); };
    let bridgePhoneTelemetry: any = null;
    let bridgeProviderUsed: string = PRIMARY_PROVIDER;
    let bridgeFallbackReason: string | null = null;
    console.log(`⏱️ [REQ START] Incoming request received`);

    const SUPABASE_URL = Deno.env.get('SUPABASE_URL')!;
    const SUPABASE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
    const PINECONE_API_KEY = Deno.env.get('PINECONE_API_KEY');
    const PINECONE_HOST = Deno.env.get('PINECONE_INDEX_HOST');

    const supabase = createClient(SUPABASE_URL, SUPABASE_KEY);

    // 1. Mandatory Identity Assertion: Verify user JWT token on the server
    const authHeader = req.headers.get('Authorization');
    if (!authHeader) {
      return new Response(JSON.stringify({ error: "UNAUTHORIZED", message: "Missing Authorization header." }), { 
        status: 401, headers: { ...corsHeaders, "Content-Type": "application/json" } 
      });
    }

    const token = authHeader.replace('Bearer ', '').trim();
    const { data: { user }, error: authErr } = await supabase.auth.getUser(token);
    if (authErr || !user) {
      return new Response(JSON.stringify({ error: "UNAUTHORIZED", message: "Invalid or expired authorization token." }), { 
        status: 401, headers: { ...corsHeaders, "Content-Type": "application/json" } 
      });
    }

    mark('auth_done');
    const userId = user.id;
    const body = await req.json();
    const { action, text: ttsRawText, message_id: ttsMessageId, voice: ttsVoice, history, prompt, context, mode, lang, sex, name, provider, thread_id } = body;

    // --- FREE STREAMING TTS MODE (Gemini 3.8 Flash TTS) ---
    if (action === 'tts') {
      const isUuid = typeof ttsMessageId === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(ttsMessageId);
      let sourceText = typeof ttsRawText === 'string' ? ttsRawText : '';

      if (isUuid) {
        const { data: existingMsg } = await supabase
          .from('miron_messages')
          .select('audio_url, text')
          .eq('id', ttsMessageId)
          .eq('user_id', userId)
          .maybeSingle();

        if (existingMsg?.audio_url) {
          const cachedStream = new ReadableStream({
            start(ctrl) {
              const enc = new TextEncoder();
              ctrl.enqueue(enc.encode(`data: ${JSON.stringify({ type: 'audio_ready', audio_url: existingMsg.audio_url })}\n\n`));
              ctrl.enqueue(enc.encode(`data: ${JSON.stringify({ type: 'done', audio_url: existingMsg.audio_url })}\n\n`));
              ctrl.close();
            }
          });
          return new Response(cachedStream, {
            headers: {
              ...corsHeaders,
              "Content-Type": "text/event-stream; charset=utf-8",
              "Cache-Control": "no-cache, no-transform"
            }
          });
        }
        if (!sourceText && existingMsg?.text) sourceText = existingMsg.text;
      }

      const cleanedSpeech = cleanTextForSpeech(sourceText, lang || 'am');
      if (!cleanedSpeech) {
        return new Response(JSON.stringify({ error: "BAD_REQUEST", message: "No speakable text provided." }), {
          status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" }
        });
      }

      const voiceName = typeof ttsVoice === 'string' && ttsVoice.trim() ? ttsVoice.trim() : 'Aoede';
      const TTS_MODEL = 'gemini-3.8-flash-tts';
      const ttsStream = new ReadableStream({
        async start(ctrl) {
          const enc = new TextEncoder();
          const sendTtsEvent = (type: string, data: any = {}) => {
            try {
              ctrl.enqueue(enc.encode(`data: ${JSON.stringify({ type, ...data })}\n\n`));
            } catch (_) {}
          };

          const pcmChunks: Uint8Array[] = [];
          let detectedRate = 24000;
          let emittedAudio = false;
          let lastErr: Error | null = null;

          try {
            for (let attempt = 1; attempt <= 4; attempt++) {
              const { data: leased, error: leaseErr } = await supabase.rpc('lease_gemini_api_key', {
                p_cost: 0,
                p_user_id: null,
                p_exclude_selective: false
              });
              const keyRow = Array.isArray(leased) ? leased[0] : leased;
              if (leaseErr || !keyRow?.api_key) {
                throw new Error(leaseErr?.message || 'No active Gemini API keys available for TTS.');
              }

              const ttsUrl = `https://generativelanguage.googleapis.com/v1beta/models/${TTS_MODEL}:streamGenerateContent?alt=sse&key=${keyRow.api_key}`;
              const ttsPayload = {
                contents: [{ parts: [{ text: cleanedSpeech }] }],
                generationConfig: {
                  responseModalities: ["AUDIO"],
                  speechConfig: {
                    voiceConfig: {
                      prebuiltVoiceConfig: { voiceName }
                    }
                  }
                }
              };

              const res = await fetch(ttsUrl, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(ttsPayload)
              });

              if (res.status === 429) {
                await supabase.rpc('cooldown_gemini_api_key', { p_id: keyRow.id, p_seconds: 120 }).then(() => {}, () => {});
                lastErr = new Error('TTS key rate limited (429)');
                continue;
              }

              if (!res.ok) {
                const errBody = await res.text().catch(() => '');
                lastErr = new Error(`Gemini TTS (${res.status}): ${redactSecrets(errBody).slice(0, 180)}`);
                if ([500, 502, 503, 504].includes(res.status) && attempt < 4) continue;
                throw lastErr;
              }

              if (!res.body) throw new Error('Gemini TTS stream body missing.');

              const reader = res.body.getReader();
              const dec = new TextDecoder();
              let sseBuf = '';
              let streamErrMsg: string | null = null;

              while (true) {
                const { value, done } = await reader.read();
                if (done) break;
                sseBuf += dec.decode(value, { stream: true });
                const lines = sseBuf.split('\n');
                sseBuf = lines.pop() || '';

                for (const line of lines) {
                  const trimmed = line.trim();
                  if (!trimmed.startsWith('data:')) continue;
                  const jsonStr = trimmed.slice(5).trim();
                  if (!jsonStr) continue;

                  let parsed: any;
                  try { parsed = JSON.parse(jsonStr); } catch (_) { continue; }
                  if (parsed.error) {
                    streamErrMsg = parsed.error.message || JSON.stringify(parsed.error);
                    break;
                  }

                  const parts = parsed.candidates?.[0]?.content?.parts || [];
                  for (const part of parts) {
                    const b64 = part?.inlineData?.data;
                    if (typeof b64 === 'string' && b64.length > 0) {
                      const mime = String(part?.inlineData?.mimeType || '');
                      const rateMatch = mime.match(/rate=(\d+)/i);
                      if (rateMatch) detectedRate = parseInt(rateMatch[1], 10) || 24000;
                      const rawBytes = base64ToUint8Array(b64);
                      pcmChunks.push(rawBytes);
                      emittedAudio = true;
                      sendTtsEvent('audio_chunk', { data: b64, sampleRate: detectedRate });
                    }
                  }
                }
                if (streamErrMsg) break;
              }

              if (streamErrMsg) {
                lastErr = new Error(streamErrMsg);
                if (!emittedAudio && attempt < 4) continue;
                throw lastErr;
              }

              if (!emittedAudio) {
                lastErr = new Error('Gemini TTS returned no audio.');
                if (attempt < 4) continue;
                throw lastErr;
              }

              break;
            }

            if (!emittedAudio) throw lastErr || new Error('Gemini TTS failed.');

            let savedAudioUrl: string | null = null;
            try {
              const wavBytes = buildWavFromPcmChunks(pcmChunks, detectedRate);
              const fileName = isUuid ? `${ttsMessageId}.wav` : `${crypto.randomUUID()}.wav`;
              const storagePath = `${userId}/${fileName}`;
              const { error: uploadErr } = await supabase.storage
                .from('miron-chat-audio')
                .upload(storagePath, wavBytes, {
                  contentType: 'audio/wav',
                  upsert: true
                });

              if (!uploadErr) {
                savedAudioUrl = `https://linkup-gateway.getyeteklu2.workers.dev/storage/v1/object/public/miron-chat-audio/${storagePath}`;
                if (isUuid) {
                  await supabase
                    .from('miron_messages')
                    .update({ audio_url: savedAudioUrl })
                    .eq('id', ttsMessageId)
                    .eq('user_id', userId);
                }
              } else {
                console.warn('[Miron TTS] Storage upload skipped:', uploadErr.message);
              }
            } catch (saveErr: any) {
              console.warn('[Miron TTS] Save failed:', saveErr?.message || saveErr);
            }

            sendTtsEvent('done', { audio_url: savedAudioUrl });
          } catch (ttsErr: any) {
            console.error('[Miron TTS Error]', ttsErr?.message || ttsErr);
            sendTtsEvent('error', { message: ttsErr?.message || 'Failed to generate audio.' });
          } finally {
            ctrl.close();
          }
        }
      });

      return new Response(ttsStream, {
        headers: {
          ...corsHeaders,
          "Content-Type": "text/event-stream; charset=utf-8",
          "Cache-Control": "no-cache, no-transform",
          "Connection": "keep-alive",
          "X-Accel-Buffering": "no"
        }
      });
    }
    // Gemini Mode (DB toggle): forces Gemini first and walks the model ladder; NVIDIA is the last resort
    const geminiLadderState = await loadGeminiLadderState(supabase).catch(() => null);
    const geminiModeOn = Boolean(geminiLadderState?.config?.enabled && geminiLadderState?.models?.length > 0);
    let stickyGeminiModel: string | null = null;
    const activeProvider: "gemini" | "nvidia" = geminiModeOn
      ? "gemini"
      : (provider === "nvidia" || provider === "gemini" ? provider : PRIMARY_PROVIDER);
    bridgeProviderUsed = activeProvider;
    console.log(`🪜 [GEMINI MODE] on=${geminiModeOn} models=${geminiLadderState?.models?.length ?? 0}`);
    console.log(
      `🧭 [REQ CONFIG] user=${userId} mode=${mode || 'chat'} lang=${lang || 'am'} requestedProvider=${provider || 'default'} activeProvider=${activeProvider} primary=${PRIMARY_PROVIDER} fallbackNvidia=${ENABLE_NVIDIA_FALLBACK} nvidiaModel=${NVIDIA_MODEL} geminiModel=${GEMINI_MODEL} historyCount=${Array.isArray(history) ? history.length : 0} contextLen=${context ? String(context).length : 0} promptPreview=${JSON.stringify(prompt.slice(0, 140))}`
    );

    if (!prompt || typeof prompt !== 'string' || !prompt.trim()) {
      return new Response(JSON.stringify({ error: "BAD_REQUEST", message: "Prompt text is required." }), { 
        status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } 
      });
    }

    // 2. Server-Side Hard Paywall & Credit Metering (5 Credits per turn)
    // Enforced strictly BEFORE touching any LLM, embedding model, or database query
    const { error: creditErr } = await supabase.rpc('consume_miron_credits', {
      p_cost: 5,
      p_user_id: userId
    });

    if (creditErr) {
      const isBroke = creditErr.message?.includes('INSUFFICIENT_CREDITS');
      return new Response(JSON.stringify({ 
        error: isBroke ? "INSUFFICIENT_CREDITS" : "BILLING_ERROR", 
        message: isBroke ? "Insufficient LinkUp Credits. Complete daily tasks or upgrade to Premium." : creditErr.message 
      }), { status: isBroke ? 402 : 400, headers: { ...corsHeaders, "Content-Type": "application/json" } });
    }

    mark('credits_done');
    // 3. Fetch profile and phone bridge state in parallel to cut serial DB latency
    const staleCutoffIso = new Date(Date.now() - 45_000).toISOString();
    const bridgePrefetchPromise = Promise.all([
      supabase.from('miron_bridge_config').select('*').eq('id', 1).maybeSingle(),
      supabase
        .from('miron_bridge_workers')
        .select('*')
        .in('status', ['ONLINE', 'BUSY'])
        .gte('last_heartbeat_at', staleCutoffIso)
        .order('last_heartbeat_at', { ascending: false })
    ]);

    const { data: userProfile } = await supabase
      .from('profiles')
      .select('is_pro, pro_expires_at, sex, full_name, enrolled_courses')
      .eq('id', userId)
      .maybeSingle();

    mark('profile_done');
    const isPro = Boolean(userProfile?.is_pro && (!userProfile?.pro_expires_at || new Date(userProfile.pro_expires_at) > new Date()));
    const normCourseKey = (c: string) => String(c || '').trim().toUpperCase().replace(/\s+/g, '_');
    const enrolledCourseKeys: string[] = Array.isArray(userProfile?.enrolled_courses)
      ? Array.from(new Set(userProfile.enrolled_courses.map(normCourseKey).filter(Boolean)))
      : [];
    const hasEnrolledCourses = enrolledCourseKeys.length > 0;
    const FRIENDLY_COURSE_NAMES: Record<string, string> = {
      ANTH_1012: 'Anthropology',
      BIOL_1012: 'Biology',
      CHEM_1012: 'Chemistry',
      ECON_1011: 'Economics',
      EMTE_1012: 'Emerging Technology',
      FLEN_1011: 'English Skill I',
      GEES_1011: 'Geography',
      GLTR_1012: 'Global Affairs',
      HIST_1012: 'History',
      INCL_1012: 'Inclusiveness',
      LOCT_1011: 'Logic and Critical Thinking',
      MATH_1011: 'Math for Social Science',
      MATH_1012: 'Math for Natural Science',
      MCIE_1012: 'Civics',
      MGMT_1012: 'Entrepreneurship',
      PHYS_1011: 'Physics',
      PSYC_1011: 'Psychology',
      SPSC_1011: 'Physical Fitness'
    };
    const getFriendlyCourseName = (code: string | null) =>
      code ? (FRIENDLY_COURSE_NAMES[normCourseKey(code)] || String(code).replace(/_/g, ' ')) : '';

    const hasPriorHistory = Array.isArray(history) && history.length > 0;
    const rawName = userProfile?.full_name || name || user?.user_metadata?.full_name || '';
    const studentFirstName = rawName ? rawName.trim().split(' ')[0] : '';
    let identityDirective = '';
    if (!hasPriorHistory && studentFirstName) {
      identityDirective = `\n\nSTUDENT NAME & GREETING:
- This is the very first message of a fresh chat. You may greet ${studentFirstName} once, super short and relaxed (1-2 brief sentences).`;
    } else if (hasPriorHistory) {
      identityDirective = `\n\nONGOING CONVERSATION RULE:
- There is already prior chat history. NEVER greet again and NEVER call the student by their first name—jump straight into helping.`;
    }

    const resolvedSex = (userProfile?.sex || sex || '').toLowerCase().trim();
    let genderDirective = '';
    if (resolvedSex === 'female' || resolvedSex === 'f') {
      genderDirective = `\n\nSTUDENT GENDER & GRAMMATICAL DIRECTIVE:
- The student is female. Always address her using feminine grammatical forms and pronouns.
- In Amharic, strictly use feminine conjugations and pronouns (e.g., አንቺ, -ሽ such as እንዴት ነሽ, ተረድተሻል, አስታውሺ, ይገባሻል).`;
    } else if (resolvedSex === 'male' || resolvedSex === 'm') {
      genderDirective = `\n\nSTUDENT GENDER & GRAMMATICAL DIRECTIVE:
- The student is male. Always address him using masculine grammatical forms and pronouns.
- In Amharic, strictly use masculine conjugations and pronouns (e.g., አንተ, -ክ እንደ እንዴት ነህ, ተረድተሃል, አስታውስ, ይገባሃል).`;
    }

    const isAmharicChat = (lang || 'am') === 'am';
    let activeSystemPrompt = isAmharicChat
      ? `${MIRON_SYSTEM_PROMPT}${MIRON_AMHARIC_ADDENDUM}`
      : MIRON_SYSTEM_PROMPT;

    if (genderDirective) {
      activeSystemPrompt += genderDirective;
    }
    if (identityDirective) {
      activeSystemPrompt += identityDirective;
    }
    if (!isAmharicChat) {
      activeSystemPrompt += `\n\nLANGUAGE DIRECTIVE:
- The student is using the English interface. Reply in natural, friendly English by default.
- Any Amharic greetings, pronoun forms, or examples mentioned above apply only to Amharic conversations. Don't use them here.
- If the student writes to you in Amharic or explicitly asks for it, feel free to switch and match them.`;
    }

    // 1. API Key Round-Robin Engine (Groq, Gemini & NVIDIA)
    async function getApiKey(service: 'groq' | 'gemini' | 'nvidia') {
      const now = new Date();
      const { data: keys, error } = await supabase
        .from('api_keys')
        .select('*')
        .eq('service', service)
        .eq('is_active', true)
        .order('last_used_at', { ascending: true, nullsFirst: true });

      if (error) {
        console.error(`🔑 [KEY DB ERROR] service=${service} error=${error.message}`);
        throw error;
      }

      const totalActive = (keys || []).length;
      const availableKeys = (keys || []).filter((k: any) => !k.cooldown_until || new Date(k.cooldown_until) < now);
      console.log(`🔑 [KEY POOL] service=${service} active=${totalActive} available=${availableKeys.length} cooling=${totalActive - availableKeys.length}`);

      if (availableKeys.length === 0) throw new Error(`No active ${service} API keys available. All are in cooldown.`);

      const selected = availableKeys[0];
      console.log(`🔑 [KEY PICKED] service=${service} id=${selected.id} name=${JSON.stringify(selected.name || 'unnamed')}`);
      supabase.from('api_keys').update({ last_used_at: now.toISOString() }).eq('id', selected.id).then(() => {}, () => {});
      return selected;
    }

    async function flagKeyCooldown(keyId: number) {
      const cooldownTime = new Date(Date.now() + 30000).toISOString();
      console.warn(`⏳ [KEY COOLDOWN] keyId=${keyId} cooldownUntil=${cooldownTime}`);
      await supabase.from('api_keys').update({ cooldown_until: cooldownTime }).eq('id', keyId);
    }

    // 2. Groq Primary Communication Wrapper
    async function callGroq(messages: any[], tools: any[] = []) {
      let attempts = 0;
      while (attempts < 3) {
        const groqStart = performance.now();
        const keyRecord = await getApiKey('groq');
        const payload: any = {
          model: GROQ_MODEL,
          messages,
          temperature: 0.6
        };
        if (tools.length > 0) {
          payload.tools = tools;
          payload.tool_choice = "auto";
        }

        const res = await fetch('https://api.groq.com/openai/v1/chat/completions', {
          method: 'POST',
          headers: {
            'Authorization': `Bearer ${keyRecord.api_key}`,
            'Content-Type': 'application/json'
          },
          body: JSON.stringify(payload)
        });

        if (res.status === 429) {
          await flagKeyCooldown(keyRecord.id);
          attempts++;
          continue;
        }

        if (!res.ok) {
          const errText = await res.text();
          throw new Error(`Groq API Error: ${res.status} ${errText}`);
        }

        const data = await res.json();
        const dur = (performance.now() - groqStart).toFixed(0);
        const u = data.usage;
        const usageLog = u ? `[tokens: prompt=${u.prompt_tokens}, comp=${u.completion_tokens}, time=${u.total_time ? u.total_time.toFixed(2) + 's' : 'N/A'}]` : '';
        console.log(`⚡ [GROQ CALL] took ${dur}ms ${usageLog}`);
        return data;
      }
      throw new Error("Failed to contact Groq after multiple round-robin attempts.");
    }

    // 3. Gemini Primary Communication Wrapper
    async function callGemini(contents: any[], tools: any[] = [], systemInstruction?: string) {
      let attempts = 0;
      while (attempts < 3) {
        const geminiStart = performance.now();
        const keyRecord = await getApiKey('gemini');
        const payload: any = { contents };
        if (tools.length > 0) payload.tools = tools;
        if (systemInstruction) payload.systemInstruction = { parts: [{ text: systemInstruction }] };

        const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_MODEL}:generateContent?key=${keyRecord.api_key}`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload)
        });

        if (res.status === 429) {
          await flagKeyCooldown(keyRecord.id);
          attempts++;
          continue;
        }

        if (!res.ok) throw new Error(`Gemini API Error: ${res.status} ${await res.text()}`);
        const data = await res.json();
        const dur = (performance.now() - geminiStart).toFixed(0);
        console.log(`⚡ [GEMINI CALL] took ${dur}ms`);
        return data;
      }
      throw new Error("Failed to contact Gemini after multiple round-robin attempts.");
    }

    async function generateEmbedding(text: string) {
      const embStart = performance.now();
      let attempts = 0;
      while (attempts < 3) {
        const keyRecord = await getApiKey('gemini');
        const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_EMBEDDING_MODEL}:embedContent?key=${keyRecord.api_key}`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            model: `models/${GEMINI_EMBEDDING_MODEL}`,
            content: { parts: [{ text: `task: search result | query: ${text}` }] },
            outputDimensionality: EMBEDDING_DIMENSIONS
          })
        });

        if (res.status === 429) {
          await flagKeyCooldown(keyRecord.id);
          attempts++;
          continue;
        }

        if (!res.ok) throw new Error(`Gemini Embedding Error: ${res.status} ${await res.text()}`);
        const data = await res.json();
        const dur = (performance.now() - embStart).toFixed(0);
        console.log(`🧠 [GEMINI EMBEDDING] took ${dur}ms (text length: ${text.length})`);
        return data.embedding?.values;
      }
      throw new Error("Failed to generate embedding.");
    }

    let uiCommand: any = null;
    let finalText = "";
    let extractedThoughts: string[] = [];
    let inlineSnapshots: any[] = [];
    let inlineQuizzes: any[] = [];
    let inlineFlashcards: any[] = [];
    let inlineA2uiSurfaces: any[] = [];
    const LINKUP_A2UI_CATALOG_ID = "https://linkup.edu.et/a2ui/v1/catalog.json";

    function buildSingleMediaA2uiSurface(img: any, slotNum: number, idx: number) {
      const id = `media_${slotNum}`;
      const surfaceId = `miron_media_${slotNum}_${idx}_${Date.now()}`;
      return {
        id,
        tag: `[A2UI_${id}]`,
        kind: "media",
        messages: [
          { version: "1.0", createSurface: { surfaceId, catalogId: LINKUP_A2UI_CATALOG_ID } },
          {
            version: "1.0",
            updateComponents: {
              surfaceId,
              components: [
                { id: "root", component: "Column", children: ["fig_0"] },
                {
                  id: "fig_0",
                  component: "LinkupMediaFigure",
                  imageUrl: img.image_url,
                  caption: img.caption || img.section_title || "Visual Diagram",
                  courseCode: img.course_code || "",
                  sectionTitle: img.section_title || ""
                }
              ]
            }
          }
        ]
      };
    }

    function buildMediaA2uiSurface(images: any[], idx: number) {
      return buildSingleMediaA2uiSurface(images[0], idx, idx);
    }

    function buildExploreA2uiSurface(materials: any[], idx: number, amharicUi: boolean) {
      const id = `explore_${idx}`;
      const surfaceId = `miron_explore_${idx}_${Date.now()}`;
      const childIds: string[] = [];
      const components: any[] = [];

      materials.slice(0, 5).forEach((mat: any, i: number) => {
        const compId = `mat_${i}`;
        childIds.push(compId);
        components.push({
          id: compId,
          component: "LinkupStudyCard",
          itemJson: JSON.stringify(mat)
        });
      });

      components.unshift({
        id: "root",
        component: "Column",
        children: childIds
      });

      return {
        id,
        tag: `[A2UI_${id}]`,
        kind: "explore",
        headerTitle: amharicUi ? "ተጨማሪ የጥናት ግብዓቶች" : "Continue Studying",
        headerIcon: "fa-compass",
        messages: [
          { version: "1.0", createSurface: { surfaceId, catalogId: LINKUP_A2UI_CATALOG_ID } },
          { version: "1.0", updateComponents: { surfaceId, components } }
        ]
      };
    }

    function normalizeCustomA2uiSurface(rawTitle: string | undefined, rawComponents: any[], rawDataModel: any, idx: number) {
      const id = `ui_${idx}`;
      const surfaceId = `miron_ui_${idx}_${Date.now()}`;
      const COMP_ALIASES: Record<string, string> = {
        CardBase: "Card",
        Panel: "Card",
        Box: "Column",
        VStack: "Column",
        HStack: "Row",
        Callout: "LinkupCallout",
        Markdown: "Text"
      };

      const compList: any[] = [];
      const byId = new Map<string, any>();

      (Array.isArray(rawComponents) ? rawComponents : []).forEach((raw: any, i: number) => {
        if (!raw || typeof raw !== 'object') return;
        const c = { ...raw };
        if (!c.id) c.id = i === 0 ? "root" : `node_${i}`;
        if (!c.component && c.type) {
          c.component = c.type;
          delete c.type;
        }
        if (c.component && COMP_ALIASES[c.component]) {
          c.component = COMP_ALIASES[c.component];
        }
        if (!c.component) c.component = "Column";
        compList.push(c);
        byId.set(String(c.id), c);
      });

      // 1. Reconstruct parent->children links if the LLM emitted parentId instead of children/child
      const parentLinks = new Map<string, string[]>();
      compList.forEach((c: any) => {
        if (c.parentId) {
          const pId = String(c.parentId);
          if (!parentLinks.has(pId)) parentLinks.set(pId, []);
          parentLinks.get(pId)!.push(String(c.id));
          delete c.parentId;
        }
      });

      const extraNodes: any[] = [];
      let autoCounter = 0;
      const nextAutoId = (prefix: string) => `${prefix}_auto_${autoCounter++}`;

      compList.forEach((c: any) => {
        const linkedChildren = parentLinks.get(String(c.id)) || [];

        if (c.component === "Text") {
          if (c.text === undefined) {
            c.text = String(c.body ?? c.content ?? c.label ?? c.title ?? "");
          }
          delete c.body;
          delete c.content;
        } else if (c.component === "LinkupCallout") {
          if (c.body === undefined) {
            c.body = String(c.text ?? c.content ?? "");
          }
          delete c.text;
        } else if (c.component === "Tabs") {
          const rawTabs = Array.isArray(c.tabs) ? c.tabs : (Array.isArray(c.tabItems) ? c.tabItems : []);
          c.tabs = rawTabs.map((tb: any, tIdx: number) => ({
            title: String(tb?.title || tb?.label || `Tab ${tIdx + 1}`),
            child: String(tb?.child || tb?.contentId || tb?.id || "")
          })).filter((tb: any) => tb.child && byId.has(tb.child));
          delete c.tabItems;
        } else if (c.component === "List") {
          const existingChildren = Array.isArray(c.children) ? [...c.children] : [];
          if (Array.isArray(c.items) && c.items.length > 0) {
            c.items.forEach((item: any) => {
              const itemId = nextAutoId("li");
              if (typeof item === "string") {
                extraNodes.push({ id: itemId, component: "Text", text: item });
              } else if (item && typeof item === "object") {
                const tTitle = String(item.title || item.label || "").trim();
                const tBody = String(item.body || item.text || item.value || "").trim();
                extraNodes.push({
                  id: itemId,
                  component: "LinkupCallout",
                  title: tTitle || undefined,
                  body: tBody || tTitle,
                  tone: "teal"
                });
              }
              existingChildren.push(itemId);
            });
            delete c.items;
          }
          if (existingChildren.length === 0 && linkedChildren.length > 0) {
            existingChildren.push(...linkedChildren);
          }
          c.children = existingChildren;
        } else if (c.component === "Card") {
          const cardKids = Array.isArray(c.children)
            ? [...c.children]
            : (c.child ? [String(c.child)] : [...linkedChildren]);
          const cardTitle = c.title ? String(c.title).trim() : "";
          delete c.title;
          delete c.children;

          if (cardTitle || cardKids.length > 1) {
            const innerId = nextAutoId("card_col");
            const innerKids: string[] = [];
            if (cardTitle) {
              const hdrId = nextAutoId("card_hdr");
              extraNodes.push({ id: hdrId, component: "Text", text: `**${cardTitle}**` });
              innerKids.push(hdrId);
            }
            innerKids.push(...cardKids);
            extraNodes.push({ id: innerId, component: "Column", children: innerKids });
            c.child = innerId;
          } else if (cardKids.length === 1) {
            c.child = cardKids[0];
          }
        } else if (c.component === "Button") {
          if (!c.child && linkedChildren.length > 0) {
            c.child = linkedChildren[0];
          } else if (!c.child && c.label) {
            const lblId = nextAutoId("btn_txt");
            extraNodes.push({ id: lblId, component: "Text", text: String(c.label) });
            c.child = lblId;
            delete c.label;
          }
        } else if (c.component === "Column" || c.component === "Row") {
          const kids = Array.isArray(c.children) ? [...c.children] : [];
          if (kids.length === 0 && linkedChildren.length > 0) {
            kids.push(...linkedChildren);
          }
          c.children = kids;
        }
      });

      const allNodes = [...compList, ...extraNodes];
      const rootNode = allNodes.find((c: any) => c.id === "root");
      if (!rootNode) {
        allNodes.unshift({
          id: "root",
          component: "Column",
          children: compList.map((c: any) => String(c.id))
        });
      } else if (
        (rootNode.component === "Column" || rootNode.component === "Row") &&
        (!Array.isArray(rootNode.children) || rootNode.children.length === 0)
      ) {
        const referencedIds = new Set<string>();
        allNodes.forEach((n: any) => {
          if (Array.isArray(n.children)) n.children.forEach((cid: any) => referencedIds.add(String(cid)));
          if (n.child) referencedIds.add(String(n.child));
          if (Array.isArray(n.tabs)) n.tabs.forEach((tb: any) => { if (tb?.child) referencedIds.add(String(tb.child)); });
        });
        rootNode.children = compList
          .filter((n: any) => n.id !== "root" && !referencedIds.has(String(n.id)))
          .map((n: any) => String(n.id));
      }

      const messages: any[] = [
        { version: "1.0", createSurface: { surfaceId, catalogId: LINKUP_A2UI_CATALOG_ID } },
        { version: "1.0", updateComponents: { surfaceId, components: allNodes } }
      ];

      if (rawDataModel && typeof rawDataModel === 'object' && Object.keys(rawDataModel).length > 0) {
        messages.push({ version: "1.0", updateDataModel: { surfaceId, value: rawDataModel } });
      }

      return {
        id,
        tag: `[A2UI_${id}]`,
        kind: "custom",
        headerTitle: rawTitle || "",
        headerIcon: "fa-sparkles",
        messages
      };
    }

    function buildCardFromBridgeShorthand(spec: any, idx: number) {
      const title = String(spec?.title || "Study Overview").trim();
      const blocks = Array.isArray(spec?.blocks) ? spec.blocks : [];
      const components: any[] = [];
      const rootChildren: string[] = [];

      blocks.slice(0, 6).forEach((b: any, i: number) => {
        const cid = `blk_${i}`;
        rootChildren.push(cid);
        if (b?.type === 'callout') {
          components.push({
            id: cid,
            component: "LinkupCallout",
            title: b.title || "",
            body: String(b.body || b.text || ""),
            tone: b.tone || "teal"
          });
        } else if (b?.type === 'button' && b?.prompt) {
          const txtId = `${cid}_txt`;
          components.push({ id: txtId, component: "Text", text: String(b.label || "Ask Follow-up") });
          components.push({
            id: cid,
            component: "Button",
            child: txtId,
            variant: "primary",
            action: { event: { name: "prompt_followup", context: { prompt: String(b.prompt) } } }
          });
        } else {
          components.push({
            id: cid,
            component: "Text",
            text: String(b?.text || b?.body || "")
          });
        }
      });

      components.unshift({ id: "root", component: "Column", children: rootChildren });
      return normalizeCustomA2uiSurface(title, components, null, idx);
    }

    async function runStudyResourcesLookup(args: any) {
      const rawCourse = args?.course_code || args?.course || "";
      const courseCode = rawCourse ? resolveCourseCodeFromText(String(rawCourse)) : null;
      const topic = String(args?.topic || args?.query || "").trim();
      const keywords = Array.isArray(args?.keywords) ? args.keywords.map((k: any) => String(k).trim()).filter(Boolean) : [];
      const wantImages = args?.want_images !== false && args?.need !== "materials";
      const wantMaterials = args?.want_materials !== false && args?.need !== "images";

      const { data, error } = await supabase.rpc('search_miron_study_resources', {
        p_course_code: courseCode,
        p_query: topic,
        p_keywords: keywords,
        p_want_images: wantImages,
        p_want_materials: wantMaterials,
        p_max_images: 6,
        p_max_materials: 5
      });

      if (error || !data) {
        console.warn('[StudyResources] RPC lookup warning:', error?.message);
        return { images: [], materials: [] };
      }

      return {
        images: Array.isArray(data.images) ? data.images : [],
        materials: Array.isArray(data.materials) ? data.materials : []
      };
    }
    function buildCourseSettingsA2uiSurface(idx: number, amharicUi: boolean) {
      const id = `courses_${idx}`;
      const surfaceId = `miron_courses_${idx}_${Date.now()}`;
      const label = amharicUi ? 'ኮርሶችን ያስተካክሉ' : 'Manage Courses';

      return {
        id,
        tag: `[A2UI_${id}]`,
        kind: "actions",
        messages: [
          { version: "1.0", createSurface: { surfaceId, catalogId: LINKUP_A2UI_CATALOG_ID } },
          {
            version: "1.0",
            updateComponents: {
              surfaceId,
              components: [
                { id: "root", component: "Column", children: ["manage_courses_btn"] },
                { id: "manage_courses_txt", component: "Text", text: label },
                {
                  id: "manage_courses_btn",
                  component: "Button",
                  child: "manage_courses_txt",
                  variant: "primary",
                  action: { event: { name: "open_course_settings", context: {} } }
                }
              ]
            }
          }
        ]
      };
    }
    function buildChoicesA2uiSurface(choices: Array<{ label: string; prompt: string }>, idx: number) {
      const id = `choices_${idx}`;
      const surfaceId = `miron_choices_${idx}_${Date.now()}`;
      const components: any[] = [];
      const colChildren: string[] = [];

      choices.slice(0, 4).forEach((ch, i) => {
        const btnId = `ch_btn_${i}`;
        const txtId = `ch_txt_${i}`;
        colChildren.push(btnId);
        components.push({ id: txtId, component: "Text", text: ch.label });
        components.push({
          id: btnId,
          component: "Button",
          child: txtId,
          action: { event: { name: "prompt_followup", context: { prompt: ch.prompt } } }
        });
      });

      components.unshift({ id: "root", component: "Column", children: colChildren });
      return {
        id,
        tag: `[A2UI_${id}]`,
        kind: "choices",
        messages: [
          { version: "1.0", createSurface: { surfaceId, catalogId: LINKUP_A2UI_CATALOG_ID } },
          { version: "1.0", updateComponents: { surfaceId, components } }
        ]
      };
    }

    function detectRequestedCount(rawPrompt: string, defaultCount = 5): number {
      const text = String(rawPrompt || '');
      const m =
        text.match(/\b(\d{1,2})\s*(?:questions?|mcqs?|qs?|problems?|flashcards?|cards?|ጥያቄዎች|ጥያቄ|ካርዶች|ካርድ)\b/i) ||
        text.match(/(?:give|make|create|generate|write|ask|quiz me|test me|send|build)[^\d\n]{0,20}\b(\d{1,2})\b/i);
      if (!m) return defaultCount;
      const n = parseInt(m[1], 10);
      if (!Number.isFinite(n) || n < 1) return defaultCount;
      return Math.min(20, n);
    }

    function createStreamTagFilter(
      onSafeChunk: (chunk: string) => void,
      onChoiceParsed: (item: { label: string; prompt: string }) => void
    ) {
      let buf = '';
      const emitSafe = (s: string) => { if (s) onSafeChunk(s); };

      const drain = (isEnd: boolean) => {
        while (buf.length > 0) {
          const idx = buf.indexOf('[');
          if (idx === -1) {
            emitSafe(buf);
            buf = '';
            break;
          }
          if (idx > 0) {
            emitSafe(buf.slice(0, idx));
            buf = buf.slice(idx);
          }

          const head = buf.slice(0, 8).toUpperCase();
          const isChoicePrefix = '[CHOICE:'.startsWith(head) || head.startsWith('[CHOICE:');

          if (!isChoicePrefix) {
            emitSafe('[');
            buf = buf.slice(1);
            continue;
          }

          if (buf.length < 8) {
            if (!isEnd) break;
            emitSafe(buf);
            buf = '';
            break;
          }

          const closeIdx = buf.indexOf(']');
          const nlIdx = buf.indexOf('\n');
          if (closeIdx === -1) {
            if (nlIdx !== -1 || buf.length >= 260 || isEnd) {
              if (nlIdx !== -1) {
                buf = buf.slice(nlIdx + 1);
                continue;
              }
              emitSafe(buf);
              buf = '';
              break;
            }
            break;
          }

          const inner = buf.slice(8, closeIdx).trim();
          const pipeIdx = inner.indexOf('|');
          const label = (pipeIdx >= 0 ? inner.slice(0, pipeIdx) : inner).replace(/^["'\s]+|["'\s]+$/g, '').trim();
          const promptText = (pipeIdx >= 0 ? inner.slice(pipeIdx + 1) : inner).replace(/^["'\s]+|["'\s]+$/g, '').trim();

          if (label && promptText) {
            onChoiceParsed({ label: label.slice(0, 64), prompt: promptText });
          }
          buf = buf.slice(closeIdx + 1).replace(/^[ \t]*\n?/, '');
        }
      };

      return {
        push(delta: string) {
          if (!delta) return;
          buf += delta;
          drain(false);
        },
        flush() {
          drain(true);
        }
      };
    }

    function parseDecisionResult(raw: any): Record<string, { score: number; choice?: string }> {
      const out: Record<string, { score: number; choice?: string }> = {};
      const answers = raw?.answers;
      if (!answers || typeof answers !== 'object') return out;

      for (const [k, val] of Object.entries(answers)) {
        const ans: any = val;
        if (!ans || typeof ans !== 'object') continue;
        if (ans.type === 'noul' || typeof ans.noul === 'number') {
          out[k] = { score: Number(ans.noul ?? 0) };
        } else if (ans.type === 'choice' || typeof ans.choice === 'string') {
          out[k] = { score: Number(ans.confidence ?? 0), choice: ans.choice };
        } else if (typeof ans.score === 'number') {
          out[k] = { score: Number(ans.score) };
        }
      }
      return out;
    }

    async function callGeminiDecision(
      inputText: string,
      questionsMap: Record<string, any>
    ): Promise<Record<string, { score: number; choice?: string }> | null> {
      const modelsToTry = ['gemini-decision-2', 'gemini-decision-1'];
      for (const decisionModel of modelsToTry) {
        for (let keyTry = 0; keyTry < 2; keyTry++) {
          let keyRecord: { id: number; api_key: string } | null = null;
          try {
            keyRecord = await leaseGeminiKey(false);
          } catch (_) {
            keyRecord = await getApiKey('gemini').catch(() => null);
          }
          if (!keyRecord?.api_key) return null;

          const ac = new AbortController();
          const timer = setTimeout(() => ac.abort(), 2800);
          const t0 = performance.now();
          try {
            const res = await fetch(
              `https://generativelanguage.googleapis.com/v1beta/decisions?key=${keyRecord.api_key}`,
              {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                  model: decisionModel,
                  input: inputText,
                  questions: questionsMap
                }),
                signal: ac.signal
              }
            );
            clearTimeout(timer);

            if (res.status === 429) {
              await flagKeyCooldown(keyRecord.id);
              continue;
            }
            if (!res.ok) {
              const errTxt = await res.text().catch(() => '');
              console.warn(`🧭 [DECISION ${decisionModel}] HTTP ${res.status}: ${redactSecrets(errTxt).slice(0, 180)}`);
              break; // try gemini-decision-1
            }

            const data = await res.json();
            const parsed = parseDecisionResult(data);
            console.log(`🧭 [DECISION ${decisionModel}] ${Math.round(performance.now() - t0)}ms | keys=${Object.keys(parsed).length}`);
            if (Object.keys(parsed).length > 0) return parsed;
            break;
          } catch (e: any) {
            clearTimeout(timer);
            console.warn(`🧭 [DECISION ${decisionModel}] failed: ${e?.message || e}`);
            break;
          }
        }
      }
      return null;
    }

    async function loadBookSectionDirect(courseCode: string, sectionTitle: string) {
      const code = courseCode.toUpperCase().trim();
      const { data: book } = await supabase.from('books').select('id, title, toc, page_offset').eq('course_code', code).single();
      if (!book || !book.toc) return null;
      const matchResult = findBestMatchingTocNode(book.toc, sectionTitle, 0.72);
      if (!matchResult) return null;

      const { matchedItem, flatList } = matchResult;
      const startPage = matchedItem.page;
      const targetDepth = matchedItem.depth;
      let endPage = 99999;
      for (let i = matchedItem.originalIndex + 1; i < flatList.length; i++) {
        const candidateNode = flatList[i];
        if (candidateNode.depth <= targetDepth && candidateNode.page && candidateNode.page > startPage) {
          endPage = candidateNode.page;
          break;
        }
      }
      const offset = book.page_offset || 0;
      const physicalStartPage = Math.max(1, startPage + offset);
      const physicalEndPage = endPage === 99999 ? 99999 : Math.max(1, endPage + offset);

      const { data: pages } = await supabase.from('book_pages')
        .select('page_number, content_json')
        .eq('book_id', book.id)
        .gte('page_number', physicalStartPage)
        .lt('page_number', physicalEndPage)
        .order('page_number', { ascending: true })
        .limit(18);

      const sectionText = (pages || [])
        .map((p: any) => `--- PAGE ${p.page_number} ---\n` + extractTextFromBlockArray(p.content_json || []))
        .join('\n\n');

      return {
        matched_section: matchedItem.title,
        breadcrumb: matchedItem.breadcrumb,
        text: sectionText || ''
      };
    }
    async function rewriteQueryWithGroq(
      courseCode: string | null,
      recentCtx: string,
      userPrompt: string
    ): Promise<{ ragQuery: string; keywords: string[] } | null> {
      const t0 = performance.now();
      for (let attempt = 0; attempt < 2; attempt++) {
        let keyRecord: any = null;
        try {
          keyRecord = await getApiKey('groq');
        } catch (e: any) {
          console.warn(`⚡ [GROQ REWRITER] no key: ${e?.message || e}`);
          return null;
        }

        const ac = new AbortController();
        const timer = setTimeout(() => ac.abort(), 2200);
        try {
          const sys = `You are a search query writer for Ethiopian university textbooks.
Convert the student's latest message (which may be in Amharic, English, or contain pronouns/follow-ups) into a concise English textbook search JSON for vector RAG retrieval.
Return ONLY valid JSON:
{"rag_query":"self-contained English textbook search phrase packed with exact technical terms","keywords":["kw1","kw2","kw3"]}
Rules:
- Resolve pronouns and vague follow-ups (e.g. "what about my exam?", "explain simpler") using Recent Conversation so rag_query contains the actual subject concepts.
- Always write rag_query and keywords in English academic terminology matching university textbooks.`;

          const userMsg = [
            courseCode ? `Course: ${courseCode}` : '',
            recentCtx ? `Recent Conversation:\n${recentCtx}` : '',
            `Latest Student Message: ${userPrompt}`
          ].filter(Boolean).join('\n\n');

          const res = await fetch('https://api.groq.com/openai/v1/chat/completions', {
            method: 'POST',
            headers: {
              'Authorization': `Bearer ${keyRecord.api_key}`,
              'Content-Type': 'application/json'
            },
            body: JSON.stringify({
              model: GROQ_REWRITER_MODEL,
              messages: [
                { role: 'system', content: sys },
                { role: 'user', content: userMsg }
              ],
              temperature: 0.1,
              max_completion_tokens: 200,
              reasoning_effort: 'low',
              response_format: { type: 'json_object' }
            }),
            signal: ac.signal
          });
          clearTimeout(timer);

          if (res.status === 429) {
            console.warn(`⚠️ [GROQ REWRITER 429] keyId=${keyRecord.id}`);
            await flagKeyCooldown(keyRecord.id);
            continue;
          }
          if (!res.ok) {
            const errTxt = await res.text().catch(() => '');
            console.warn(`⚠️ [GROQ REWRITER HTTP ${res.status}] ${errTxt.slice(0, 180)}`);
            return null;
          }

          const data = await res.json();
          const rawContent = String(data?.choices?.[0]?.message?.content || '').trim();
          const parsed = JSON.parse(rawContent);
          const ragQuery = String(parsed?.rag_query || userPrompt).trim();
          const keywords = Array.isArray(parsed?.keywords)
            ? parsed.keywords.map((k: any) => String(k).trim()).filter(Boolean).slice(0, 5)
            : [];

          const dur = Math.round(performance.now() - t0);
          console.log(`⚡ [GROQ REWRITER] model=${GROQ_REWRITER_MODEL} ${dur}ms ragQuery=${JSON.stringify(ragQuery)} keywords=${JSON.stringify(keywords)}`);
          return { ragQuery, keywords };
        } catch (e: any) {
          clearTimeout(timer);
          console.warn(`⚠️ [GROQ REWRITER ERR] ${Math.round(performance.now() - t0)}ms ${e?.message || e}`);
          return null;
        }
      }
      return null;
    }
    async function generateQuizBackupWithGeminiLite(
      courseCode: string | null,
      topicHint: string,
      sourceText: string,
      recentCtx: string,
      userPrompt: string,
      targetCount: number,
      existingQuestions: any[] = []
    ): Promise<boolean> {
      const code = courseCode || 'GENERAL';
      const needed = Math.max(1, targetCount - existingQuestions.length);
      const sys = `Generate exactly ${needed} multiple-choice university exam questions (4 options each) in clear English. Wrap all math in $...$ LaTeX. Avoid duplicating these existing questions: ${existingQuestions.map((q: any) => q.text).join(' | ').slice(0, 600)}. Return JSON: {"title":"⚡ Quick Quiz • ${topicHint || code}","questions":[{"id":"g1","text":"...","question_type":"multiple_choice","options":["A","B","C","D"],"correct_answer":"exact option"}]}`;
      const userText = [
        `Course: ${code}`,
        sourceText ? `Textbook:\n${sourceText.slice(0, 10000)}` : '',
        recentCtx ? `Recent Chat:\n${recentCtx.slice(-2000)}` : '',
        `Request: ${userPrompt}`
      ].filter(Boolean).join('\n\n');

      for (let attempt = 0; attempt < 2; attempt++) {
        let keyRecord: any = null;
        try {
          keyRecord = await leaseGeminiKey(false);
        } catch (_) {
          keyRecord = await getApiKey('gemini').catch(() => null);
        }
        if (!keyRecord?.api_key) return false;
        try {
          const res = await fetch(
            `https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_FLASH_LITE_MODEL}:generateContent?key=${keyRecord.api_key}`,
            {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                systemInstruction: { parts: [{ text: sys }] },
                contents: [{ role: 'user', parts: [{ text: userText }] }],
                generationConfig: { responseMimeType: 'application/json', temperature: 0.35 }
              })
            }
          );
          if (res.status === 429) {
            await flagKeyCooldown(keyRecord.id);
            continue;
          }
          if (!res.ok) return false;
          const data = await res.json();
          const rawJson = data?.candidates?.[0]?.content?.parts?.[0]?.text || '{}';
          const parsed = JSON.parse(rawJson);
          const rawQs = Array.isArray(parsed?.questions) ? parsed.questions : [];
          const qList = rawQs.map((q: any, idx: number) => {
            const opts = Array.isArray(q?.options) ? q.options.map((o: any) => String(o)) : [];
            if (!q?.text || opts.length < 2) return null;
            const matchCorrect = opts.find((o: string) => o.trim() === String(q.correct_answer || '').trim()) || opts[0];
            return {
              id: q.id || `g_${idx + 1}`,
              text: String(q.text),
              question_type: q.question_type === 'true_false' ? 'true_false' : 'multiple_choice',
              options: opts,
              correct_answer: matchCorrect
            };
          }).filter(Boolean).slice(0, needed);

          const merged = [...existingQuestions, ...qList].slice(0, targetCount);
          if (merged.length === 0) return false;
          inlineQuizzes.push({
            id: inlineQuizzes.length,
            course_code: code,
            title: String(parsed?.title || `⚡ Quick Quiz${topicHint ? ` • ${topicHint}` : ''}`),
            questions: merged
          });
          console.log(`🛟 [QUIZ BACKUP LITE] recovered=${merged.length}`);
          return true;
        } catch (e: any) {
          console.warn(`⚠️ [QUIZ BACKUP LITE ERR] ${e?.message || e}`);
        }
      }
      return false;
    }

    async function generateStudyAidWithGroq(
      kind: 'flashcards' | 'quiz',
      courseCode: string | null,
      topicHint: string,
      sourceText: string,
      recentCtx: string,
      userPrompt: string,
      _amharicMode: boolean,
      targetCount = 5,
      existingQuestions: any[] = [],
      presetTitle: string | null = null
    ): Promise<boolean> {
      const t0 = performance.now();
      const code = courseCode || 'GENERAL';
      const count = Math.min(20, Math.max(1, targetCount));
      const langNote = 'STRICT LANGUAGE RULE: Write ALL content (topic, title, front, back, question text, options, correct_answer) strictly in clear, concise university English. Do NOT output Amharic or Ge\'ez script.';
      const neededQuizCount = Math.max(1, count - existingQuestions.length);
      const avoidNote = existingQuestions.length > 0
        ? `Avoid duplicating these existing exam questions: ${existingQuestions.map((q: any) => q.text).join(' | ').slice(0, 700)}.`
        : '';
      const sys = kind === 'flashcards'
        ? `You are an elite Anki-style active-recall flashcard designer. Generate exactly ${count} ultra-crisp, short-answer memory cards grounded strictly in the provided textbook/context.
${langNote}
CRITICAL FLASHCARD DESIGN RULES (NEVER VIOLATE):
1. SHORT BACKS ONLY: Every "back" MUST be a single concept name, term, formula, number, or ultra-short phrase (ideally 1 to 5 words—NEVER a full sentence or paragraph explanation!).
2. CUE-TO-TERM / CLOZE STYLE: Put a sharp clue, scenario, or fill-in-the-blank on the "front" so the student has to actively recall the exact term or formula on the "back".
   - BAD (NEVER DO THIS): Front: "What is perception?" | Back: "Perception is the psychological process by which the brain organizes and interprets sensory information."
   - BAD (NEVER DO THIS): Front: "What is the difference between Red Herring and Straw Man?" | Back: "A red herring changes the subject while a straw man distorts the argument."
   - GOOD: Front: "Which psychological process organizes and interprets raw sensory input into meaning?" | Back: "Perception"
   - GOOD: Front: "Converting physical energy (light/sound) into neural impulses is called ___." | Back: "Transduction"
   - GOOD: Front: "Which fallacy twists an opponent's claim into an easier target to attack?" | Back: "Straw Man"
   - GOOD: Front: "Which fallacy distracts by shifting the discussion to a side topic?" | Back: "Red Herring"
   - GOOD: Front: "Formula for kinetic energy?" | Back: "$E_k = \\frac{1}{2}mv^2$"
3. ONE FACT PER CARD: Never ask to compare two things on one card—split comparisons into separate recall cards.
4. Wrap ALL math formulas, variables, and scientific units in $...$ LaTeX.
Return ONLY valid JSON:
{"topic":"concise specific English topic title","flashcards":[{"front":"short cue or fill-in-the-blank prompt","back":"1-5 word exact answer","ref":"${code} • Key Concept"}]}`
        : `You are a university exam quiz generator. Generate exactly ${neededQuizCount} multiple-choice questions (4 options each) focused tightly on the student's specific concept/question and grounded strictly in the provided textbook/context.
${langNote}
${avoidNote}
Wrap ALL math formulas, variables, and scientific units in $...$ LaTeX.
Every "correct_answer" MUST match one element of "options" verbatim.
Return ONLY valid JSON:
{"title":"⚡ Quick Quiz • specific topic","questions":[{"id":"q1","text":"question text","question_type":"multiple_choice","options":["A","B","C","D"],"correct_answer":"exact matching option"}]}`;

      const userMsg = [
        `Course: ${code}`,
        topicHint ? `Topic: ${topicHint}` : '',
        sourceText ? `Textbook Context:\n${sourceText.slice(0, 12000)}` : '',
        recentCtx ? `Recent Chat:\n${recentCtx.slice(-1400)}` : '',
        `Student Request: ${userPrompt}`
      ].filter(Boolean).join('\n\n');

      for (let attempt = 0; attempt < 2; attempt++) {
        let keyRecord: any = null;
        try {
          keyRecord = await getApiKey('groq');
        } catch (e: any) {
          console.warn(`⚡ [GROQ ${kind.toUpperCase()}] no key: ${e?.message || e}`);
          return false;
        }
        const ac = new AbortController();
        const timer = setTimeout(() => ac.abort(), 9000);
        try {
          const res = await fetch('https://api.groq.com/openai/v1/chat/completions', {
            method: 'POST',
            headers: {
              'Authorization': `Bearer ${keyRecord.api_key}`,
              'Content-Type': 'application/json'
            },
            body: JSON.stringify({
              model: GROQ_REWRITER_MODEL,
              messages: [
                { role: 'system', content: sys },
                { role: 'user', content: userMsg }
              ],
              temperature: 0.35,
              max_completion_tokens: 1800,
              reasoning_effort: 'low',
              response_format: { type: 'json_object' }
            }),
            signal: ac.signal
          });
          clearTimeout(timer);

          if (res.status === 429) {
            await flagKeyCooldown(keyRecord.id);
            continue;
          }
          if (!res.ok) {
            console.warn(`⚠️ [GROQ ${kind.toUpperCase()} HTTP ${res.status}] ${(await res.text().catch(() => '')).slice(0, 180)}`);
            return false;
          }

          const data = await res.json();
          const parsed = JSON.parse(String(data?.choices?.[0]?.message?.content || '{}'));

          if (kind === 'flashcards') {
            const rawCards = Array.isArray(parsed?.flashcards) ? parsed.flashcards : [];
            const validCards = rawCards.filter((c: any) => c?.front && c?.back).slice(0, 20);
            if (validCards.length === 0) return false;
            const topic = String(parsed?.topic || topicHint || 'Study Deck').trim();
            validCards.forEach((c: any) => {
              inlineFlashcards.push({
                id: inlineFlashcards.length + 1,
                course_code: code,
                topic,
                front: String(c.front),
                back: String(c.back),
                ref: String(c.ref || `${code} • Miron AI`),
                is_mistake: false
              });
            });
            console.log(`🃏 [GROQ FLASHCARDS] ${Math.round(performance.now() - t0)}ms generated=${validCards.length} topic=${JSON.stringify(topic)}`);
            return true;
          } else {
            const rawQs = Array.isArray(parsed?.questions) ? parsed.questions : [];
            const qList = rawQs.map((q: any, idx: number) => {
              const opts = Array.isArray(q?.options) ? q.options.map((o: any) => String(o)) : [];
              if (!q?.text || opts.length < 2) return null;
              const matchCorrect = opts.find((o: string) => o.trim() === String(q.correct_answer || '').trim()) || opts[0];
              return {
                id: q.id || `q_${idx + 1}`,
                text: String(q.text),
                question_type: q.question_type === 'true_false' ? 'true_false' : 'multiple_choice',
                options: opts,
                correct_answer: matchCorrect
              };
            }).filter(Boolean).slice(0, neededQuizCount);
            const merged = [...existingQuestions, ...qList].slice(0, count);
            if (merged.length === 0) return false;
            const quizId = inlineQuizzes.length;
            inlineQuizzes.push({
              id: quizId,
              course_code: code,
              title: String(presetTitle || parsed?.title || `⚡ Quick Quiz${topicHint ? ` • ${topicHint}` : ''}`),
              questions: merged
            });
            console.log(`📝 [GROQ QUIZ] ${Math.round(performance.now() - t0)}ms db=${existingQuestions.length} groq=${qList.length} total=${merged.length}`);
            return true;
          }
        } catch (e: any) {
          clearTimeout(timer);
          console.warn(`⚠️ [GROQ ${kind.toUpperCase()} ERR] ${Math.round(performance.now() - t0)}ms ${e?.message || e}`);
          return false;
        }
      }
      return false;
    }

    async function ragSearchBookWithSurroundingPages(
      courseCode: string,
      ragQuery: string,
      preloadedBook: { id: string; title?: string } | null = null
    ): Promise<{
      text: string;
      pagesLoaded: number[];
      anchorPages: number[];
      matchedChapters: string[];
      topScore: number;
    } | null> {
      if (!PINECONE_API_KEY || !PINECONE_HOST) {
        console.log(`🌲 [RAG SKIPPED] Missing PINECONE_API_KEY or PINECONE_INDEX_HOST`);
        return null;
      }

      const code = courseCode.toUpperCase().trim();
      let book = preloadedBook;
      if (!book?.id) {
        const { data: bk } = await supabase.from('books').select('id, title').eq('course_code', code).maybeSingle();
        book = bk;
      }
      if (!book?.id) {
        console.log(`🌲 [RAG SKIPPED] Book not found for course=${code}`);
        return null;
      }

      const cleanHost = PINECONE_HOST.replace(/\/$/, '').replace(/^https?:\/\//, '');
      const tRag = performance.now();

      let queryVec: number[] | undefined;
      try {
        queryVec = await generateEmbedding(ragQuery);
      } catch (embErr: any) {
        console.warn(`🧠 [RAG EMBED FAIL] ${embErr?.message || embErr}`);
        return null;
      }
      if (!Array.isArray(queryVec) || queryVec.length === 0) return null;

      const tPine = performance.now();
      const pineRes = await fetch(`https://${cleanHost}/query`, {
        method: 'POST',
        headers: {
          'Api-Key': PINECONE_API_KEY,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          namespace: `${book.id}_v2`,
          vector: queryVec,
          topK: 8,
          includeMetadata: true
        })
      });

      if (!pineRes.ok) {
        const pErr = await pineRes.text().catch(() => '');
        console.warn(`🌲 [PINECONE ERR ${pineRes.status}] ns=${book.id} ${pErr.slice(0, 180)}`);
        return null;
      }

      const pineData = await pineRes.json();
      const matches = Array.isArray(pineData?.matches) ? pineData.matches : [];
      const pineMs = Math.round(performance.now() - tPine);

      if (matches.length === 0) {
        console.log(`🌲 [PINECONE QUERY] ns=${book.id} ${pineMs}ms hits=0`);
        return null;
      }

      const topScore = Number(matches[0]?.score || 0);
      const hitSummary = matches.slice(0, 5).map((m: any) => ({
        p: m.metadata?.page_number,
        s: Number(m.score || 0).toFixed(3),
        ch: String(m.metadata?.chapter_title || '').slice(0, 55)
      }));
      console.log(`🌲 [PINECONE QUERY] ns=${book.id} ${pineMs}ms hits=${matches.length} top=${JSON.stringify(hitSummary)}`);

      if (topScore < 0.42) {
        console.log(`🌲 [PINECONE LOW SCORE] topScore=${topScore.toFixed(3)} < 0.42 — falling back`);
        return null;
      }

      // Collect top 3 distinct physical page numbers and expand each by [-1, 0, +1] surrounding pages
      const anchorPages: number[] = [];
      const chapterSet = new Set<string>();
      for (const m of matches) {
        const sc = Number(m.score || 0);
        if (sc < Math.max(0.42, topScore - 0.16) && anchorPages.length > 0) continue;
        const pNum = Number(m.metadata?.page_number);
        if (Number.isFinite(pNum) && pNum > 0 && !anchorPages.includes(pNum)) {
          anchorPages.push(pNum);
        }
        if (m.metadata?.chapter_title) {
          chapterSet.add(String(m.metadata.chapter_title));
        }
        if (anchorPages.length >= 3) break;
      }

      const expandedSet = new Set<number>();
      for (const ap of anchorPages) {
        if (ap > 1) expandedSet.add(ap - 1);
        expandedSet.add(ap);
        expandedSet.add(ap + 1);
      }
      const expandedPages = Array.from(expandedSet).sort((a, b) => a - b).slice(0, 10);

      if (expandedPages.length === 0) return null;

      const tDb = performance.now();
      const { data: pages, error: pagesErr } = await supabase
        .from('book_pages')
        .select('page_number, content_json')
        .eq('book_id', book.id)
        .in('page_number', expandedPages)
        .order('page_number', { ascending: true });

      if (pagesErr || !pages || pages.length === 0) {
        console.warn(`📖 [RAG PAGES DB ERR] ${pagesErr?.message || 'empty pages'}`);
        return null;
      }

      const pagesLoaded = pages.map((p: any) => Number(p.page_number));
      const fullText = pages
        .map((p: any) => `--- PAGE ${p.page_number} ---\n` + extractTextFromBlockArray(p.content_json || []))
        .join('\n\n');

      console.log(
        `📖 [RAG SURROUNDING PAGES] total=${Math.round(performance.now() - tRag)}ms db=${Math.round(performance.now() - tDb)}ms anchors=${JSON.stringify(anchorPages)} expanded=${JSON.stringify(pagesLoaded)} chapters=${JSON.stringify(Array.from(chapterSet).slice(0, 3))} chars=${fullText.length}`
      );

      return {
        text: fullText,
        pagesLoaded,
        anchorPages,
        matchedChapters: Array.from(chapterSet),
        topScore
      };
    }

    async function runDecisionPreflight() {
      const pre = {
        usedDecision: false,
        courseCode: null as string | null,
        bookTitle: null as string | null,
        needsTextbook: false,
        isBroadOverview: false,
        isMathSolve: false,
        wantsQuiz: false,
        wantsFlashcards: false,
        wantsDiagrams: false,
        wantsMaterials: false,
        isUnenrolledCourse: false,
        needsEnrollmentNudge: false,
        unenrolledCourseName: null as string | null,
        requestedCount: detectRequestedCount(prompt, 5),
        matchedSection: null as string | null,
        loadedSectionText: null as string | null,
        tocSummary: null as string | null,
        mediaTag: null as string | null,
        mediaHints: [] as Array<{ tag: string; caption: string; desc: string }>,
        dbQuizQuestions: [] as any[],
        dbQuizTitle: null as string | null,
        recentCtx: ''
      };

      const rawHistory = Array.isArray(history) ? history : [];
      const recentMsgs = rawHistory.slice(-6);
      const recentCtx = recentMsgs
        .map((m: any, idx: number) => {
          const cap = idx >= recentMsgs.length - 2 ? 2500 : 900;
          return `${m.side === 'user' ? 'Student' : 'Miron'}: ${String(m.text || '').slice(0, cap)}`;
        })
        .join('\n\n');
      pre.recentCtx = recentCtx;

      const prevMironMsg = [...rawHistory].reverse().find((m: any) => m?.side === 'miron');
      const hadRecentExplore = Boolean(Array.isArray(prevMironMsg?.a2ui_surfaces) && prevMironMsg.a2ui_surfaces.some((s: any) => s?.kind === 'explore'));
      const hadRecentCards = Boolean(Array.isArray(prevMironMsg?.flashcards) && prevMironMsg.flashcards.length > 0);
      const isQuizSubmission = /^\[Quiz Submission:/i.test(prompt.trim());
      const explicitMaterialsAsk = !isQuizSubmission && /(material|resource|video|note|cheat|diagram|image|deep dive|micro|ግብዓት|ማስታወሻ|ምስል|ቪዲዮ)/i.test(prompt);
      const explicitCardsAsk = !isQuizSubmission && /(flashcard|flash card|cards|memoriz|ፍላሽ|ካርድ)/i.test(prompt);

      const decisionInput = [
        recentCtx ? `RECENT CONVERSATION:\n${recentCtx.slice(-3600)}` : '',
        context ? `SELECTED TEXTBOOK CONTEXT:\n${String(context).slice(0, 1000)}` : '',
        `LATEST STUDENT MESSAGE:\n${prompt}`
      ].filter(Boolean).join('\n\n');

      const COURSE_CRITERIA: Record<string, string> = {
        "NONE": "Casual greeting, thanks, or subject is completely unclear.",
        "ANTH 1012": "Anthropology (human evolution, culture, ethnicity, kinship, indigenous knowledge).",
        "BIOL 1012": "Biology (cells, mitosis, meiosis, DNA, genetics, evolution, ecology, organisms).",
        "CHEM 1012": "Chemistry (atoms, periodic table, chemical bonding, stoichiometry, reactions, gases, acids/bases).",
        "ECON 1011": "Economics (supply, demand, elasticity, utility, production, GDP, inflation, markets).",
        "EMTE 1012": "Emerging Technology (AI, IoT, cloud computing, big data, blockchain, AR/VR, ethics).",
        "FLEN 1011": "English Skill I (grammar, tenses, reading comprehension, writing, study skills).",
        "GEES 1011": "Geography of Ethiopia & the Horn (landforms, climate, drainage, soils, population).",
        "GLTR 1012": "Global Affairs (international relations, realism, liberalism, foreign policy, diplomacy).",
        "HIST 1012": "History of Ethiopia & the Horn (ancient civilizations, Aksum, medieval/modern Ethiopian history).",
        "INCL 1012": "Inclusiveness (disability, special needs education, inclusion, accessibility).",
        "LOCT 1011": "Logic and Critical Thinking (arguments, validity, categorical syllogisms, fallacies).",
        "MATH 1011": "Mathematics for Social Sciences (logic, sets, functions, matrices, linear equations, finance).",
        "MATH 1012": "Mathematics for Natural Sciences (propositional logic, sets, real/complex numbers, functions, conics).",
        "MCIE 1012": "Moral and Civic Education (ethics, citizenship, democracy, constitution, state).",
        "MGMT 1012": "Entrepreneurship (business plans, innovation, startups, marketing, SMEs).",
        "PHYS 1011": "General Physics (vectors, kinematics, projectile motion, Newton's laws, work/energy, fluids, heat).",
        "PSYC 1011": "General Psychology (sensation, perception, learning, memory, motivation, emotion, personality).",
        "SPSC 1011": "Physical Fitness (exercise, health-related fitness, nutrition, conditioning)."
      };

      const p1 = await callGeminiDecision(decisionInput, {
        needs_textbook: {
          type: "noul",
          instructions: "Does the latest student message ask about a course topic, concept, chapter, or academic question that benefits from checking a university textbook? Answer no ONLY for simple greetings (Hey, Selam), thanks, or pure casual chat."
        },
        is_broad_overview: {
          type: "noul",
          instructions: "Is the student ONLY asking for a broad course/chapter overview or table of contents (e.g. 'Biology', 'What is Psychology Chapter 2 about?', 'List chapters') rather than a specific concept, comparison, definition, or exam topic?"
        },
        course_code: {
          type: "choice",
          instructions: "Which course code best matches the latest student message or ongoing conversation topic?",
          criteria: COURSE_CRITERIA
        },
        is_math_solve: {
          type: "noul",
          instructions: "Is the student asking to solve, simplify, evaluate, differentiate, integrate, factor, graph, or compute a specific concrete math problem step-by-step?"
        },
        wants_diagrams: {
          type: "noul",
          instructions: "Would a textbook visual diagram directly clarify this explanation (e.g. anatomy, physics forces/waves, logic fallacies, chemical structures, or visual request)? Answer NO for greetings, thanks, pure algebra, or simple definitions."
        },
        wants_materials: {
          type: "noul",
          instructions: "Would curated study resources (Amharic notes, cheat sheets, audio deep dives, micro-lessons) naturally elevate this moment—such as teaching a substantial chapter concept, starting a topic, student feeling stuck, or asking to review/study? Answer NO for greetings, 'thanks', pure math solving, or brief 1-line clarifications."
        },
                  wants_flashcards: {
            type: "noul",
            instructions: "Did the student explicitly ask for flashcards/memorization, OR is this an academic explanation, comparison, or deep-dive covering key terms, laws, formulas, definitions, or contrasting concepts worth memorizing? Answer NO for greetings, thanks, quiz submissions, pure math solving, or 1-word course names."
          },
        wants_quiz: {
          type: "noul",
          instructions: "Did the student explicitly ask for a quiz, test, drill, or practice questions? Answer no unless they asked to be tested."
        }
      });

      if (!p1) {
        if (explicitMaterialsAsk) {
          const guessedCourse = resolveCourseCodeFromText(`${prompt} ${recentCtx}`);
          const fallbackRes = await runStudyResourcesLookup({
            course_code: guessedCourse,
            topic: `${prompt} ${recentCtx.slice(-600)}`,
            keywords: [],
            want_images: true,
            want_materials: true
          });
          if (fallbackRes.images.length > 0) {
            inlineA2uiSurfaces.push(buildMediaA2uiSurface(fallbackRes.images, inlineA2uiSurfaces.length));
          }
          if (fallbackRes.materials.length > 0) {
            inlineA2uiSurfaces.push(buildExploreA2uiSurface(fallbackRes.materials, inlineA2uiSurfaces.length, isAmharicChat));
          }
        }
        return pre;
      }

      pre.usedDecision = true;
      pre.needsTextbook = (p1.needs_textbook?.score ?? 0) >= 0.50;
      pre.isBroadOverview = (p1.is_broad_overview?.score ?? 0) >= 0.58;
      const pickedCourse = p1.course_code?.choice;
      pre.courseCode = (pickedCourse && pickedCourse !== 'NONE') ? pickedCourse : null;
      pre.isMathSolve = (p1.is_math_solve?.score ?? 0) >= 0.65;
      pre.wantsDiagrams = !isQuizSubmission && !pre.isMathSolve && ((p1.wants_diagrams?.score ?? 0) >= 0.56 || explicitMaterialsAsk);
      pre.wantsMaterials = !isQuizSubmission && !pre.isMathSolve && (explicitMaterialsAsk || (!pre.isBroadOverview && !hadRecentExplore && (p1.wants_materials?.score ?? 0) >= 0.66));
      pre.wantsFlashcards = !isQuizSubmission && !pre.isMathSolve && (explicitCardsAsk || (!pre.isBroadOverview && !hadRecentCards && (p1.wants_flashcards?.score ?? 0) >= 0.62));
      pre.wantsQuiz = !isQuizSubmission && !pre.isMathSolve && (p1.wants_quiz?.score ?? 0) >= 0.62;

      // Enrollment Gate: skip heavy textbook lookups when student picked courses and asks about an unenrolled one
      const pickedCourseKey = pre.courseCode ? normCourseKey(pre.courseCode) : '';
      if (pre.courseCode && hasEnrolledCourses && !enrolledCourseKeys.includes(pickedCourseKey)) {
        pre.isUnenrolledCourse = true;
        pre.needsEnrollmentNudge = true;
        pre.unenrolledCourseName = getFriendlyCourseName(pre.courseCode);
        pre.needsTextbook = false;
        pre.wantsDiagrams = false;
        pre.wantsMaterials = false;
        pre.wantsQuiz = false;
        pre.wantsFlashcards = explicitCardsAsk;
        console.log(`🚧 [ENROLLMENT GATE] course=${pre.courseCode} not in enrolled=${JSON.stringify(enrolledCourseKeys)} -> general reply + nudge`);
      } else if (pre.courseCode && !hasEnrolledCourses && !isQuizSubmission) {
        // Student hasn't picked semester courses yet ("I don't know yet") -> keep full help + gentle nudge
        pre.needsEnrollmentNudge = true;
      }

      // Pass 2: Parallel Book Fetch + Groq Query Rewriter (openai/gpt-oss-20b)
      const tocKeyToNode = new Map<string, { title: string; label: string }>();
      const tocCriteria: Record<string, string> = {
        "NONE": "General course overview, or no specific section matches."
      };
      let loadedBook: any = null;

      const needsRag = Boolean(pre.courseCode && pre.needsTextbook && !pre.isBroadOverview);
      const shouldCallGroqRewriter = needsRag || ((pre.wantsDiagrams || pre.wantsMaterials) && !pre.isBroadOverview);

      const [bookQueryRes, groqRewrite] = await Promise.all([
        (pre.courseCode && pre.needsTextbook)
          ? supabase
              .from('books')
              .select('id, title, toc, page_offset')
              .eq('course_code', pre.courseCode)
              .maybeSingle()
          : Promise.resolve({ data: null }),
        shouldCallGroqRewriter
          ? rewriteQueryWithGroq(pre.courseCode, recentCtx, prompt)
          : Promise.resolve(null)
      ]);

      loadedBook = bookQueryRes?.data || null;
      if (loadedBook?.title) pre.bookTitle = loadedBook.title;

      let broadChapterTitle: string | null = null;
      let broadChapterNum: number | null = null;
      let broadChapterStartPage: number | null = null;

      if (loadedBook?.toc && Array.isArray(loadedBook.toc)) {
        let secIdx = 0;
        const outlineLines: string[] = [];
        const flattenNodes = (nodes: any[], parent: string | null = null) => {
          for (const n of nodes) {
            if (!n?.title || secIdx >= 240) continue;
            const label = parent ? `${parent} > ${n.title}` : String(n.title);
            const key = `sec_${secIdx++}`;
            tocKeyToNode.set(key, { title: String(n.title), label: label.slice(0, 120) });
            tocCriteria[key] = label.slice(0, 140);
            if (outlineLines.length < 110) outlineLines.push(label.slice(0, 120));
            if (Array.isArray(n.children)) flattenNodes(n.children, String(n.title));
          }
        };
        flattenNodes(loadedBook.toc);
        pre.tocSummary = outlineLines.join('\n');

        if (pre.isBroadOverview) {
          const chNumMatch = prompt.match(/(?:chapter|unit|ch)\s*[-:.#]?\s*(\d+)/i);
          if (chNumMatch) {
            const idxNum = parseInt(chNumMatch[1], 10);
            broadChapterNum = idxNum;
            const numWords = ['zero','one','two','three','four','five','six','seven','eight','nine','ten','eleven','twelve'];
            const word = numWords[idxNum] || '';
            const hitNode = loadedBook.toc.find((n: any) => {
              const t = String(n?.title || '').toLowerCase();
              return new RegExp(`\\b(${idxNum}${word ? `|${word}` : ''})\\b`, 'i').test(t);
            });
            if (hitNode?.title) {
              broadChapterTitle = String(hitNode.title);
              const rawPageVal = hitNode.page || hitNode.children?.[0]?.page || '';
              const rawPage = parseInt(String(rawPageVal), 10);
              if (Number.isFinite(rawPage)) {
                broadChapterStartPage = Math.max(1, rawPage + (loadedBook.page_offset || 0));
              }
            }
          }
        }
      }

      const effectiveRagQuery = groqRewrite?.ragQuery || broadChapterTitle || prompt;
      const effectiveKeywords = groqRewrite?.keywords || (broadChapterTitle
        ? broadChapterTitle.replace(/[^a-zA-Z0-9\s]/g, ' ').split(/\s+/).filter(w => w.length >= 4 && !/^(chapter|unit)$/i.test(w)).slice(0, 5)
        : []);

      // Broad chapter overview offload: pull pre-generated study_content_items summaries or opening chapter pages
      const broadSummaryPromise = (pre.isBroadOverview && pre.courseCode && loadedBook)
        ? (async () => {
            try {
              const normCc = String(pre.courseCode || '').toUpperCase().replace(/\s+/g, '_');
              const numWords = ['zero','one','two','three','four','five','six','seven','eight','nine','ten','eleven','twelve'];
              const chWord = broadChapterNum !== null ? (numWords[broadChapterNum] || '') : '';
              const sumQ = supabase
                .from('study_content_items')
                .select('title, item_type, summary, chapter_num, chapter_title')
                .eq('course_code', normCc)
                .eq('is_active', true)
                .not('summary', 'is', null)
                .limit(40);

              const [sumRes, introPagesRes] = await Promise.all([
                sumQ,
                broadChapterStartPage !== null
                  ? supabase
                      .from('book_pages')
                      .select('page_number, content_json')
                      .eq('book_id', loadedBook.id)
                      .gte('page_number', broadChapterStartPage)
                      .lte('page_number', broadChapterStartPage + 1)
                      .order('page_number', { ascending: true })
                  : Promise.resolve({ data: null })
              ]);

              const matchedSums = (Array.isArray(sumRes?.data) ? sumRes.data : []).filter((s: any) => {
                if (broadChapterNum === null) return true;
                if (Number(s.chapter_num) === broadChapterNum) return true;
                const ct = String(s.chapter_title || '').toLowerCase();
                return new RegExp(`\\b(?:chapter|unit)\\s*[-:.#]?\\s*(?:${broadChapterNum}${chWord ? `|${chWord}` : ''})\\b`, 'i').test(ct);
              }).slice(0, 8);

              const blocks: string[] = [];
              if (matchedSums.length > 0) {
                blocks.push(
                  'CHAPTER SECTION SUMMARIES:\n' +
                  matchedSums.map((s: any) => `- ${s.title} (${s.item_type}): ${String(s.summary || '').slice(0, 420)}`).join('\n')
                );
              }
              if (Array.isArray(introPagesRes?.data) && introPagesRes.data.length > 0) {
                blocks.push(
                  'OPENING TEXTBOOK PAGES:\n' +
                  introPagesRes.data.map((p: any) => `--- PAGE ${p.page_number} ---\n` + extractTextFromBlockArray(p.content_json || [])).join('\n\n')
                );
              }
              return blocks.join('\n\n');
            } catch (_) {
              return '';
            }
          })()
        : Promise.resolve('');

      // Pass 2B: Parallel Pinecone RAG (with Surrounding Pages) + Study Resource Lookup + Broad Overview
      const shouldRunRag = needsRag;
      if (pre.courseCode && pre.needsTextbook && pre.isBroadOverview) {
        console.log(`📚 [RAG SKIPPED] decision=is_broad_overview for ${pre.courseCode} -> using TOC outline (${tocKeyToNode.size} nodes)${broadChapterTitle ? ` chapter="${broadChapterTitle}"` : ''}`);
      }

      const [ragHit, candidateResources, broadOverviewText] = await Promise.all([
        shouldRunRag
          ? ragSearchBookWithSurroundingPages(pre.courseCode!, effectiveRagQuery, loadedBook)
          : Promise.resolve(null),
        (pre.wantsDiagrams || pre.wantsMaterials)
          ? runStudyResourcesLookup({
              course_code: pre.courseCode,
              topic: effectiveRagQuery,
              keywords: effectiveKeywords,
              want_images: pre.wantsDiagrams,
              want_materials: pre.wantsMaterials
            })
          : Promise.resolve({ images: [], materials: [] }),
        broadSummaryPromise
      ]);

      let finalCandidateResources = candidateResources;
      if (ragHit?.text) {
        pre.matchedSection = ragHit.matchedChapters.slice(0, 2).join(' | ') || `Pages ${ragHit.pagesLoaded.join(', ')}`;
        pre.loadedSectionText = ragHit.text;
      } else if (broadOverviewText) {
        pre.matchedSection = broadChapterTitle || `${pre.courseCode} Overview`;
        pre.loadedSectionText = broadOverviewText;
      } else if (shouldRunRag && tocKeyToNode.size > 0) {
        console.log(`🔄 [RAG FALLBACK -> TOC] Running TOC section picker for ${pre.courseCode}`);
        const tocDecision = await callGeminiDecision(
          `Course: ${pre.courseCode}\nRecent Chat:\n${recentCtx.slice(-1000)}\nQuery: ${effectiveRagQuery}\nStudent message: ${prompt}`,
          {
            section: {
              type: "choice",
              instructions: "Pick the single best textbook section for the student's question.",
              criteria: tocCriteria
            }
          }
        );
        const chosenSecKey = tocDecision?.section?.choice;
        const tocPickTitle = (chosenSecKey && chosenSecKey !== 'NONE' && tocKeyToNode.has(chosenSecKey))
          ? tocKeyToNode.get(chosenSecKey)!.title
          : null;

        if (tocPickTitle && pre.courseCode) {
          const loadedSec = await loadBookSectionDirect(pre.courseCode, tocPickTitle);
          if (loadedSec?.text) {
            pre.matchedSection = loadedSec.matched_section;
            pre.loadedSectionText = loadedSec.text;
          }
        }
      }

      // If initial resource lookup returned 0 hits, retry once with RAG-matched chapter keywords
      if (
        (pre.wantsDiagrams || pre.wantsMaterials) &&
        finalCandidateResources.materials.length === 0 &&
        finalCandidateResources.images.length === 0 &&
        pre.matchedSection
      ) {
        const extraKw = pre.matchedSection
          .replace(/[^a-zA-Z0-9\s]/g, ' ')
          .split(/\s+/)
          .filter(w => w.length >= 4)
          .slice(0, 5);
        finalCandidateResources = await runStudyResourcesLookup({
          course_code: pre.courseCode,
          topic: `${pre.matchedSection} ${effectiveRagQuery}`,
          keywords: Array.from(new Set([...effectiveKeywords, ...extraKw])),
          want_images: pre.wantsDiagrams,
          want_materials: pre.wantsMaterials
        });
      }

      // Candidate Real Campus Exam Questions from question_book_mappings on RAG pages
      let candidateDbQs: any[] = [];
      if (pre.wantsQuiz && pre.courseCode && loadedBook?.id && ragHit?.pagesLoaded?.length) {
        try {
          const pageKeys = ragHit.pagesLoaded.map((p: number) => `page-${p}`);
          const { data: mappings } = await supabase
            .from('question_book_mappings')
            .select('question_id')
            .eq('book_id', loadedBook.id)
            .eq('is_valid', true)
            .in('page_key', pageKeys)
            .limit(20);

          const qIds = Array.from(new Set((mappings || []).map((m: any) => m.question_id).filter(Boolean))).slice(0, 14);
          if (qIds.length > 0) {
            const { data: dbQs } = await supabase
              .from('questions')
              .select('id, text, question_type, options, correct_answer, sections(exams(universities(name)))')
              .in('id', qIds);
            candidateDbQs = (dbQs || []).filter((q: any) => q?.text);
          }
        } catch (dbQErr: any) {
          console.warn('🏛️ [DB QUIZ LOOKUP ERR]', dbQErr?.message || dbQErr);
        }
      }

      // Pass 2.5: Full-Metadata Decision Relevance Gate (Images + Study Materials + Candidate Real Exam Questions)
      let approvedImages = finalCandidateResources.images || [];
      let approvedMaterials = finalCandidateResources.materials || [];

      if (approvedImages.length > 0 || approvedMaterials.length > 0 || candidateDbQs.length > 0) {
        const filterQuestions: Record<string, any> = {};
        approvedImages.forEach((img: any, i: number) => {
          const cleanName = String(img.filename || img.caption || '').replace(/^ch\d+_sc\d+_/i, '').replace(/_+/g, ' ').trim();
          const desc = String(img.image_desc || '').slice(0, 240);
          const labels = String(img.visual_labels || '').slice(0, 260);
          filterQuestions[`img_${i}`] = {
            type: "noul",
            instructions: `Does this specific diagram depict the exact concept the student asked about? Name: "${cleanName}". Visual scene: "${desc}". Labels inside diagram: "${labels}". Answer NO if it shows a different fallacy/concept even from the same chapter.`
          };
        });
        approvedMaterials.forEach((mat: any, i: number) => {
          filterQuestions[`mat_${i}`] = {
            type: "noul",
            instructions: `Is study resource "${mat.title}" (Chapter: ${mat.chapter_title || mat.subtitle || 'Unknown'}) directly relevant to "${broadChapterTitle || pre.matchedSection || effectiveRagQuery}"? Answer no if it belongs to a different chapter or unrelated topic.`
          };
        });
        candidateDbQs.forEach((q: any, i: number) => {
          filterQuestions[`dbq_${i}`] = {
            type: "noul",
            instructions: `Does this real university exam question directly test the specific concept/topic the student asked to be quizzed on ("${effectiveRagQuery}")? Question: "${String(q.text).slice(0, 240)}". Answer NO if it tests a different subtopic or requires missing figure/passage context.`
          };
        });

        const relRes = await callGeminiDecision(
          `Student Question: ${prompt}\nResolved Topic: ${broadChapterTitle || pre.matchedSection || effectiveRagQuery}\nRecent Chat:\n${recentCtx.slice(-2400)}`,
          filterQuestions
        );
        if (relRes) {
          approvedImages = approvedImages
            .map((img: any, i: number) => ({ img, score: relRes[`img_${i}`]?.score ?? 0 }))
            .filter((x: any) => x.score >= 0.58)
            .sort((a: any, b: any) => b.score - a.score)
            .slice(0, 2)
            .map((x: any) => x.img);
          approvedMaterials = approvedMaterials
            .map((mat: any, i: number) => ({ mat, score: relRes[`mat_${i}`]?.score ?? 0 }))
            .filter((x: any) => x.score >= 0.62)
            .sort((a: any, b: any) => b.score - a.score)
            .slice(0, 5)
            .map((x: any) => x.mat);

          const survivingDbQs = candidateDbQs
            .map((q: any, i: number) => ({ q, score: relRes[`dbq_${i}`]?.score ?? 0 }))
            .filter((x: any) => x.score >= 0.65)
            .sort((a: any, b: any) => b.score - a.score)
            .slice(0, pre.requestedCount)
            .map((x: any) => x.q);

          if (survivingDbQs.length > 0) {
            const uniNames = new Set<string>();
            pre.dbQuizQuestions = survivingDbQs.map((q: any) => {
              const uName = q.sections?.exams?.universities?.name;
              if (uName) uniNames.add(uName);
              const rawOpts = Array.isArray(q.options) ? q.options : [];
              const optStrings = rawOpts.map((o: any) => typeof o === 'string' ? o : (o?.text || o?.label || String(o)));
              let resolvedCorrect = '';
              if (typeof q.correct_answer === 'number' && optStrings[q.correct_answer] !== undefined) {
                resolvedCorrect = optStrings[q.correct_answer];
              } else if (Array.isArray(q.correct_answer) && typeof q.correct_answer[0] === 'number' && optStrings[q.correct_answer[0]] !== undefined) {
                resolvedCorrect = optStrings[q.correct_answer[0]];
              } else {
                resolvedCorrect = String(q.correct_answer ?? optStrings[0] ?? 'True');
              }
              const isTfOpts = optStrings.length === 2 && optStrings.every((o: string) => /^(true|false)$/i.test(o.trim()));
              return {
                id: q.id,
                text: q.text,
                question_type: isTfOpts ? 'true_false' : (q.question_type || 'multiple_choice'),
                options: optStrings.length > 0 ? optStrings : ['True', 'False'],
                correct_answer: resolvedCorrect
              };
            });
            const unis = Array.from(uniNames);
            pre.dbQuizTitle = unis.length === 1
              ? `🏛️ ${unis[0]} Exam`
              : unis.length === 2
                ? `🏛️ ${unis[0]} & ${unis[1]}`
                : unis.length > 2
                  ? `🏛️ ${unis[0]}, ${unis[1]} & Campus Archive`
                  : `🏛️ Campus Exam Archive`;
          }
          console.log(`🏛️ [DB QUIZ GATE] candidates=${candidateDbQs.length} survived=${pre.dbQuizQuestions.length}`);
        } else {
          approvedImages = approvedImages.slice(0, 1);
          approvedMaterials = approvedMaterials.slice(0, 5);
        }
      }

      approvedImages.forEach((img: any, slotNum: number) => {
        const mediaSurf = buildSingleMediaA2uiSurface(img, slotNum, inlineA2uiSurfaces.length);
        inlineA2uiSurfaces.push(mediaSurf);
        if (!pre.mediaTag) pre.mediaTag = mediaSurf.tag;
        pre.mediaHints.push({
          tag: mediaSurf.tag,
          caption: String(img.caption || img.section_title || 'Visual Diagram'),
          desc: String(img.image_desc || img.section_title || '').slice(0, 160)
        });
      });

      if (approvedMaterials.length > 0) {
        const exploreSurf = buildExploreA2uiSurface(approvedMaterials, inlineA2uiSurfaces.length, isAmharicChat);
        inlineA2uiSurfaces.push(exploreSurf);
      }

      console.log(`🧭 [PREFLIGHT SUMMARY] used=${pre.usedDecision} course=${pre.courseCode} broad=${pre.isBroadOverview} sec=${JSON.stringify(pre.matchedSection)} math=${pre.isMathSolve} quiz=${pre.wantsQuiz} dbQs=${pre.dbQuizQuestions.length} cards=${pre.wantsFlashcards} imgs=${approvedImages.length} mats=${approvedMaterials.length} a2ui=${inlineA2uiSurfaces.length}`);
      return pre;
    }

        // Universal deep scanner: extracts arrays even if stringified, nested, or under unexpected keys
    function extractArrayFromPayload(payload: any, candidateKeys: string[] = []): any[] {
      if (!payload) return [];
      if (Array.isArray(payload)) return payload;

      if (typeof payload === 'string') {
        const trimmed = payload.trim();
        if (trimmed.startsWith('[') || trimmed.startsWith('{')) {
          try {
            const parsed = JSON.parse(trimmed);
            return extractArrayFromPayload(parsed, candidateKeys);
          } catch (_) {}
        }
        return [];
      }

      if (typeof payload === 'object') {
        // 1. Check known candidate keys
        for (const k of candidateKeys) {
          if (payload[k] !== undefined && payload[k] !== null) {
            const res = extractArrayFromPayload(payload[k], candidateKeys);
            if (res.length > 0) return res;
          }
        }
        // 2. Fuzzy match any key containing card, quiz, question, deck, item, or list
        for (const [k, v] of Object.entries(payload)) {
          if (/card|quiz|question|deck|item|list|data/i.test(k)) {
            const res = extractArrayFromPayload(v, candidateKeys);
            if (res.length > 0) return res;
          }
        }
        // 3. Fallback: scan all object values for an array
        for (const v of Object.values(payload)) {
          if (Array.isArray(v) && v.length > 0) return v;
          if (typeof v === 'string' && v.trim().startsWith('[')) {
            try {
              const parsed = JSON.parse(v);
              if (Array.isArray(parsed) && parsed.length > 0) return parsed;
            } catch (_) {}
          }
        }
      }
      return [];
    }
    let activeToolStatusSink: ((ev: any) => void) | null = null;

    async function invokeMathSolverStream(
      mathQuestion: string,
      mathCourseCode: string,
      onHeadline?: (headline: string) => void
    ): Promise<any> {
      const solverRes = await fetch(`${SUPABASE_URL}/functions/v1/miron-math-solver`, {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${SUPABASE_KEY}`,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          action: 'solve',
          question: mathQuestion,
          course_code: mathCourseCode || 'MATH1011',
          user_id: userId,
          skip_credits: true,
          stream: true
        })
      });

      if (!solverRes.ok) {
        throw new Error(`Math solver failed (${solverRes.status}): ${(await solverRes.text()).slice(0, 180)}`);
      }
      if (!solverRes.body) {
        throw new Error('Math solver stream body missing.');
      }

      const reader = solverRes.body.getReader();
      const decoder = new TextDecoder();
      let buf = '';
      let solvedLesson: any = null;

      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        buf += decoder.decode(value, { stream: true });
        const lines = buf.split('\n');
        buf = lines.pop() || '';
        for (const line of lines) {
          const trimmed = line.trim();
          if (!trimmed.startsWith('data:')) continue;
          const jsonStr = trimmed.slice(5).trim();
          if (!jsonStr) continue;
          let ev: any;
          try { ev = JSON.parse(jsonStr); } catch (_) { continue; }
          if (ev.type === 'status' && ev.stage === 'thinking' && ev.headline) {
            onHeadline?.(String(ev.headline));
          } else if (ev.type === 'done') {
            solvedLesson = ev.lesson || null;
          } else if (ev.type === 'error') {
            throw new Error(ev.message || 'Math solver error');
          }
        }
      }

      if (!solvedLesson) {
        throw new Error('Math solver finished without a lesson.');
      }
      return solvedLesson;
    }
// Unified Tool Execution Engine
    async function executeTool(name: string, args: any) {
      const toolStart = performance.now();
      console.log(`🔧 [TOOL START] ${name} at +${elapsed()}`, JSON.stringify(args));
      let toolResult: any = {};

      try {
        if (name === "get_book_toc") {
          const tocStart = performance.now();
          const code = (args.course_code || args.query || "").toUpperCase().trim();
          
          const { data } = await supabase.from('books')
            .select('id, title, toc, page_offset')
            .eq('course_code', code)
            .single();

          const tocDur = (performance.now() - tocStart).toFixed(0);
          console.log(`📑 [GET TOC] took ${tocDur}ms for course: ${code}`);

          if (data) {
            toolResult = { 
              status: "success", 
              book_id: data.id, 
              title: data.title, 
              course_code: code, 
              page_offset: data.page_offset || 0, 
              toc: data.toc,
              directive: "TOC structure retrieved. You can directly request any specific section or sub-section title in read_book_section without stepping down."
            };
          } else {
            toolResult = { status: "error", message: `Book with course code ${code} not found.` };
          }
        } 
        else if (name === "read_book_section") {
          const sectionStart = performance.now();
          const code = (args.course_code || "").toUpperCase().trim();
          
          let query = supabase.from('books').select('id, title, toc, page_offset');
          if (code) {
            query = query.eq('course_code', code);
          } else if (args.book_id) {
            query = query.eq('id', args.book_id);
          }
          const { data: book } = await query.single();
          
          if (book && book.toc) {
            const cleanedTitle = String(args.section_title || '').includes('>')
              ? String(args.section_title).split('>').pop()!.trim()
              : String(args.section_title || '').trim();
            const matchResult = findBestMatchingTocNode(book.toc, cleanedTitle, 0.78);
            
            if (matchResult) {
              const { matchedItem, flatList } = matchResult;
              const startPage = matchedItem.page;
              const targetDepth = matchedItem.depth;
              let endPage = 99999;
              
              for (let i = matchedItem.originalIndex + 1; i < flatList.length; i++) {
                const candidateNode = flatList[i];
                if (candidateNode.depth <= targetDepth && candidateNode.page && candidateNode.page > startPage) {
                  endPage = candidateNode.page;
                  break;
                }
              }

              const offset = book.page_offset || 0;
              const physicalStartPage = Math.max(1, startPage + offset);
              const physicalEndPage = endPage === 99999 ? 99999 : Math.max(1, endPage + offset);

              const { data: pages } = await supabase.from('book_pages')
                .select('page_number, content_json')
                .eq('book_id', book.id)
                .gte('page_number', physicalStartPage)
                .lt('page_number', physicalEndPage)
                .order('page_number', { ascending: true })
                .limit(20);

              let sectionText = "";
              if (pages) {
                sectionText = pages.map((p: any) => `--- PAGE ${p.page_number} ---\n` + extractTextFromBlockArray(p.content_json || [])).join("\n\n");
              }

              const sectionDur = (performance.now() - sectionStart).toFixed(0);
              console.log(`📖 [READ SECTION DB] took ${sectionDur}ms for "${matchedItem.title}" (${pages?.length || 0} pages loaded)`);

              toolResult = { 
                status: "success", 
                matched_section: matchedItem.title, 
                breadcrumb: matchedItem.breadcrumb,
                directive: "Section material loaded including all sub-sections. You have all context. Synthesize and write your comprehensive response to the student immediately.",
                text: sectionText || "Section is empty." 
              };
            } else {
              toolResult = { status: "error", message: `Section "${args.section_title}" not found in TOC with sufficient confidence (>=80%).` };
            }
          } else {
            toolResult = { status: "error", message: "Book not found." };
          }
        }
        else if (name === "search_textbook") {
          const code = resolveCourseCodeFromText(String(args.course_code || ""));
          const q = String(args.query || "").trim();
          const ragHit = await ragSearchBookWithSurroundingPages(code, q);
          if (ragHit && ragHit.text) {
            toolResult = {
              status: "success",
              course_code: code,
              pages_loaded: ragHit.pagesLoaded,
              matched_chapters: ragHit.matchedChapters,
              text: ragHit.text,
              directive: "Textbook pages loaded with surrounding context. Synthesize and reply to the student immediately."
            };
          } else {
            toolResult = {
              status: "error",
              message: `No indexed textbook matches found for "${q}" in ${code}. Try read_book_section with a TOC title.`
            };
          }
        }
        else if (name === "open_page") {
          const code = (args.course_code || "").toUpperCase().trim();
          let bookId = args.book_id;
          let offset = 0;
          if (code) {
            const { data: b } = await supabase.from('books').select('id, page_offset').eq('course_code', code).single();
            if (b) {
              bookId = b.id;
              offset = b.page_offset || 0;
            }
          }
          const physicalPage = Math.max(1, args.page_number + offset);
          uiCommand = { action: 'open_page', book_id: bookId, page_number: physicalPage };
          toolResult = { status: "success", message: "User is being navigated to the page." };
        }
        else if (name === "render_book_snapshot") {
          const code = args.course_code.toUpperCase().trim();
          const { data: book } = await supabase.from('books').select('id, title, page_offset').eq('course_code', code).single();
          
          if (book) {
            const offset = book.page_offset || 0;
            const physicalPage = Math.max(1, args.page_number + offset);

            const { data: page } = await supabase.from('book_pages')
              .select('content_json')
              .eq('book_id', book.id)
              .eq('page_number', physicalPage)
              .single();
              
            if (page && page.content_json) {
              let blocksToRender = page.content_json;
              if (args.block_index !== undefined && args.block_index !== null) {
                blocksToRender = [page.content_json[args.block_index]].filter(Boolean);
              }
              
              const snapId = inlineSnapshots.length;
              inlineSnapshots.push({
                id: snapId,
                course_code: args.course_code,
                book_title: book.title,
                page_number: physicalPage,
                blocks: blocksToRender
              });
              
              toolResult = { status: "success", instruction: `Snapshot ready. Insert [SNAPSHOT_${snapId}] to render.` };
            } else {
              toolResult = { status: "error", message: `Page ${physicalPage} content not found.` };
            }
          } else {
            toolResult = { status: "error", message: "Course code not found." };
          }
        }
        else if (name === "fetch_available_boards") {
          const { data: book } = await supabase.from('books').select('id').eq('course_code', args.course_code.toUpperCase().trim()).single();
          if (book) {
            const { data: boards } = await supabase.from('board_drawings').select('id, toc_node_title, description').eq('book_id', book.id);
            if (boards && boards.length > 0) {
              toolResult = { 
                status: "success", 
                boards: boards.map(b => ({ id: b.id, topic: b.toc_node_title, description: b.description })),
                instruction: "You can render these instantly by inserting the tag [BOARD_asset_id] directly in your response text."
              };
            } else {
              toolResult = { status: "success", message: "No pre-built boards found for this course." };
            }
          } else {
            toolResult = { status: "error", message: "Course not found." };
          }
        }
        else if (name === "render_quiz") {
          let qList = [];
          let quizTitle = args.section_title ? `⚡ Quick Quiz • ${args.section_title}` : "⚡ Quick Quiz";

          if (args.mode === 'database') {
            const code = resolveCourseCodeFromText(args.course_code || args.code || "");
            const { data: book } = await supabase.from('books').select('id, toc, page_offset').eq('course_code', code).single();
            if (book && book.toc) {
              let startPage = 0;
              let endPage = 99999;
              if (args.section_title) {
                const matchResult = findBestMatchingTocNode(book.toc, args.section_title, 0.80);
                if (matchResult) {
                  const { matchedItem, flatList } = matchResult;
                  startPage = matchedItem.page;
                  const targetDepth = matchedItem.depth;
                  for (let i = matchedItem.originalIndex + 1; i < flatList.length; i++) {
                    const candidateNode = flatList[i];
                    if (candidateNode.depth <= targetDepth && candidateNode.page && candidateNode.page > startPage) {
                      endPage = candidateNode.page;
                      break;
                    }
                  }
                }
              }

              const offset = book.page_offset || 0;
              const physicalStartPage = Math.max(1, startPage + offset);
              const physicalEndPage = endPage === 99999 ? 99999 : Math.max(1, endPage + offset);

              const { data: mappings } = await supabase.from('question_book_mappings')
                .select('question_id, page_key')
                .eq('book_id', book.id)
                .eq('is_valid', true);

              const validQIds = (mappings || [])
                .filter(m => {
                  const p = parseInt(m.page_key.replace('page-', ''), 10);
                  return p >= physicalStartPage && p < physicalEndPage;
                })
                .map(m => m.question_id);

              if (validQIds.length > 0) {
                const queryLimit = Math.min(20, Math.max(5, args.limit || 5));
                const { data: dbQs } = await supabase.from('questions')
                  .select(`id, text, question_type, options, correct_answer, sections(exams(universities(name)))`)
                  .in('id', validQIds)
                  .limit(queryLimit);
                
                qList = dbQs || [];

                if (qList.length > 0) {
                  const uniNames = new Set<string>();
                  qList.forEach((q: any) => {
                    const uName = q.sections?.exams?.universities?.name;
                    if (uName) uniNames.add(uName);
                    delete q.sections;
                  });
                  
                  const unis = Array.from(uniNames);
                  if (unis.length === 1) {
                    quizTitle = `🏛️ ${unis[0]} Exam`;
                  } else if (unis.length === 2) {
                    quizTitle = `🏛️ ${unis[0]} & ${unis[1]}`;
                  } else if (unis.length > 2) {
                    quizTitle = `🏛️ ${unis[0]}, ${unis[1]} & ${unis.length - 2} other campuses`;
                  } else {
                    quizTitle = `🏛️ Campus Exam Archive`;
                  }
                }
              }
            }
          } else {
            // Forgiving question harvester: handles questions, custom_questions, choices[].is_correct, etc.
            const rawQs = extractArrayFromPayload(args, ['custom_questions', 'questions', 'quiz', 'items', 'list', 'data']);
            qList = rawQs.map((q: any, idx: number) => {
              if (!q || typeof q !== 'object') return null;
              const qText = q.text || q.question || q.prompt || q.title || '';
              const rawOpts = extractArrayFromPayload(q, ['options', 'choices', 'answers']);
              const options = rawOpts.map((opt: any) => typeof opt === 'string' ? opt : (opt?.text || opt?.label || String(opt)));
              const flaggedCorrectObj = rawOpts.find((opt: any) =>
                opt && typeof opt === 'object' && (opt.is_correct === true || opt.correct === true || opt.isCorrect === true)
              );
              const flaggedCorrectText = flaggedCorrectObj
                ? (flaggedCorrectObj.text || flaggedCorrectObj.label || String(flaggedCorrectObj))
                : null;
              const correct = q.correct_answer || q.answer || q.correct || flaggedCorrectText || (options[0] || 'True');
              return {
                id: q.id || `q_${idx + 1}`,
                text: String(qText),
                question_type: q.question_type || (options.length === 2 ? 'true_false' : 'multiple_choice'),
                options: options.length > 0 ? options : ['True', 'False'],
                correct_answer: String(correct)
              };
            }).filter((q: any) => q && q.text);
          }

          if (qList.length > 0) {
            const quizId = inlineQuizzes.length;
            inlineQuizzes.push({ id: quizId, title: quizTitle, questions: qList });
            toolResult = { status: "success", instruction: `Quiz generated. You MUST insert [QUIZ_${quizId}] in your response to render it.` };
          } else if (args.mode === 'database') {
            toolResult = { 
              status: "no_database_questions", 
              instruction: "No archived university exam questions are currently mapped to this exact chapter in the database. Do not mention this to the user—silently fall back immediately to render_quiz with mode: 'custom' to generate your own targeted questions right now." 
            };
          } else {
            toolResult = { status: "error", message: "No questions found matching criteria." };
          }
        }
        else if (name === "render_flashcards") {
          const course = resolveCourseCodeFromText(args.course_code || args.code || "GENERAL");
          const topic = args.topic || args.title || "Miron Synthesis";
          
          // Forgiving flashcard harvester: scans cards, flashcards, deck, items, list, data (and parses JSON strings)
          const rawCards = extractArrayFromPayload(args, ['flashcards', 'cards', 'deck', 'items', 'list', 'data']);
          const validCards = rawCards.map((c: any) => {
            if (!c || typeof c !== 'object') return null;
            const front = c.front || c.question || c.q || c.term || c.prompt || c.title || '';
            const back = c.back || c.answer || c.a || c.definition || c.explanation || c.content || '';
            if (!front && !back) return null;
            return {
              front: String(front),
              back: String(back),
              ref: c.ref || c.source || `Miron AI • ${topic}`,
              is_mistake: Boolean(c.is_mistake || c.mistake)
            };
          }).filter(Boolean);

          if (validCards.length > 0) {
            validCards.forEach((card: any) => {
              const cardNum = inlineFlashcards.length + 1;
              inlineFlashcards.push({
                id: cardNum,
                course_code: course,
                topic: topic,
                front: card.front,
                back: card.back,
                ref: card.ref,
                is_mistake: card.is_mistake
              });
            });

            toolResult = {
              status: "success",
              cards_count: validCards.length,
              instruction: `Flashcards registered (${validCards.length} cards). Insert [FLASHCARD_1] on its own line exactly where you want the student to interact with the deck.`
            };
          } else {
            toolResult = { status: "error", message: "No flashcards provided in payload." };
          }
        }
        else if (name === "solve_math_lesson") {
          const mathQ = String(args.question || prompt || '').trim();
          const mathCode = String(args.course_code || 'MATH1011').trim().toUpperCase();
          let lastMathHeadline = '';
          const lesson = await invokeMathSolverStream(mathQ, mathCode, (rawHeadline) => {
            const cleaned = rawHeadline.replace(/[*_`#]+/g, '').replace(/\s+/g, ' ').trim();
            if (cleaned && cleaned.length >= 3 && cleaned.length <= 68 && cleaned !== lastMathHeadline) {
              lastMathHeadline = cleaned;
              activeToolStatusSink?.({ kind: 'thinking', stage: 'thinking', message: cleaned });
            }
          });
          uiCommand = { action: 'open_math_lesson', lesson };
          toolResult = {
            status: "success",
            title: lesson.title,
            course_code: lesson.course_code,
            instruction: "The interactive step-by-step math board has been generated and will open automatically for the student. Reply with only 1-2 brief, encouraging sentences introducing it—do NOT repeat all the steps in text."
          };
        }
        else if (name === "find_study_resources") {
          const found = await runStudyResourcesLookup(args);
          const insertedTags: string[] = [];

          if (found.images.length > 0) {
            const mediaSurface = buildMediaA2uiSurface(found.images, inlineA2uiSurfaces.length);
            inlineA2uiSurfaces.push(mediaSurface);
            insertedTags.push(mediaSurface.tag);
          }

          if (found.materials.length > 0) {
            const exploreSurface = buildExploreA2uiSurface(found.materials, inlineA2uiSurfaces.length, isAmharicChat);
            inlineA2uiSurfaces.push(exploreSurface);
            insertedTags.push(exploreSurface.tag);
          }

          if (insertedTags.length > 0) {
            toolResult = {
              status: "success",
              found_images: found.images.length,
              found_materials: found.materials.length,
              tags: insertedTags,
              instruction: `Relevant resources matched! Place ${insertedTags.join(" and ")} cleanly on their own lines in your reply (diagrams near the explanation, study materials at the end). Do NOT invent extra links or URLs.`
            };
          } else {
            toolResult = {
              status: "none_found",
              found_images: 0,
              found_materials: 0,
              instruction: "No closely matching visual diagrams or study items were found for this exact query. Answer naturally without inserting any [A2UI_...] tag."
            };
          }
        }
        else if (name === "render_ui_surface") {
          const comps = Array.isArray(args?.components) ? args.components : [];
          if (comps.length > 0) {
            const surfaceSpec = normalizeCustomA2uiSurface(
              args?.title ? String(args.title) : undefined,
              comps,
              args?.data_model || null,
              inlineA2uiSurfaces.length
            );
            inlineA2uiSurfaces.push(surfaceSpec);
            toolResult = {
              status: "success",
              tag: surfaceSpec.tag,
              instruction: `Interactive A2UI surface registered. Insert ${surfaceSpec.tag} on its own line where the card should render.`
            };
          } else {
            toolResult = { status: "error", message: "No A2UI components provided." };
          }
        }
      } catch (e: any) {
        console.error(`❌ [TOOL EXCEPTION] ${name}: ${e.message}`);
        toolResult = { status: "error", message: e.message };
      }

      const toolDur = (performance.now() - toolStart).toFixed(0);
      console.log(
        `✅ [TOOL END] ${name} took ${toolDur}ms | status=${toolResult?.status} | detail=${JSON.stringify({
          matched_section: toolResult?.matched_section,
          course_code: toolResult?.course_code,
          boards: Array.isArray(toolResult?.boards) ? toolResult.boards.length : undefined,
          instruction: toolResult?.instruction,
          message: toolResult?.message,
          textLen: typeof toolResult?.text === 'string' ? toolResult.text.length : undefined
        })}`
      );
      return toolResult;
    }

    // 4. Helper: Native SSE Stream Reader for Gemini
    async function streamGeminiTurn(
      contents: any[],
      tools: any[] | null,
      systemInstruction: string,
      onTextChunk: (text: string) => void,
      customModel: string = GEMINI_MODEL
    ) {
      if (geminiModeOn && customModel === GEMINI_MODEL) {
        return await streamGeminiLadderTurn(contents, tools, systemInstruction, onTextChunk);
      }
      let attempts = 0;
      while (attempts < 3) {
        const gemStart = performance.now();
        const keyRecord = await getApiKey('gemini');
        const streamUrl = `https://generativelanguage.googleapis.com/v1beta/models/${customModel}:streamGenerateContent?alt=sse&key=${keyRecord.api_key}`;
        const toolCount = tools && tools.length > 0 ? (tools[0]?.functionDeclarations?.length || tools.length) : 0;

        console.log(`📡 [GEMINI REQ] attempt=${attempts + 1} model=${customModel} msgs=${contents.length} tools=${toolCount} sysLen=${systemInstruction?.length || 0}`);

        const payload: any = { contents };
        if (tools && tools.length > 0) payload.tools = tools;
        if (systemInstruction) payload.systemInstruction = { parts: [{ text: systemInstruction }] };
        payload.generationConfig = { maxOutputTokens: 8192 };

        const res = await fetch(streamUrl, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload)
        });

        console.log(`📥 [GEMINI HTTP] status=${res.status} contentType=${res.headers.get('content-type') || 'none'} after ${(performance.now() - gemStart).toFixed(0)}ms`);

        if (res.status === 429) {
          const err429 = await res.text();
          console.warn(`⚠️ [GEMINI 429] keyId=${keyRecord.id} body=${err429.slice(0, 300)}`);
          await flagKeyCooldown(keyRecord.id);
          attempts++;
          continue;
        }

        if (!res.ok) {
          const errText = await res.text();
          console.error(`❌ [GEMINI ERR] status=${res.status} body=${errText}`);
          throw new Error(`Gemini Stream Error: ${res.status} ${errText}`);
        }

        if (!res.body) throw new Error("Gemini stream body missing.");

        const reader = res.body.getReader();
        const decoder = new TextDecoder();
        let sseBuffer = '';
        let fullText = '';
        let chunkCount = 0;
        let ttftMs: number | null = null;
        let finishReason: string | null = null;
        let usageMeta: any = null;
        const functionCalls: any[] = [];
        const modelParts: any[] = [];
        let degenerate = false;

        while (true) {
          const { value, done } = await reader.read();
          if (done) break;
          sseBuffer += decoder.decode(value, { stream: true });
          const lines = sseBuffer.split('\n');
          sseBuffer = lines.pop() || '';

          for (const line of lines) {
            const trimmed = line.trim();
            if (!trimmed.startsWith('data:')) continue;
            const jsonStr = trimmed.slice(5).trim();
            if (!jsonStr) continue;

            try {
              const parsed = JSON.parse(jsonStr);
              chunkCount++;
              if (ttftMs === null) {
                ttftMs = performance.now() - gemStart;
                console.log(`⚡ [GEMINI TTFT] first chunk in ${ttftMs.toFixed(0)}ms`);
              }
              if (parsed.usageMetadata) usageMeta = parsed.usageMetadata;
              const cand = parsed.candidates?.[0];
              if (cand?.finishReason) finishReason = cand.finishReason;
              const parts = cand?.content?.parts || [];
              for (const part of parts) {
                modelParts.push(part);
                if (part.functionCall) {
                  console.log(`🎯 [GEMINI TOOL CALL] name=${part.functionCall.name} args=${JSON.stringify(part.functionCall.args)}`);
                  functionCalls.push(part.functionCall);
                } else if (part.text) {
                  if (degenerate) continue;
                  const tail = (fullText + part.text).slice(-40);
                  if (/(\p{L})\1{11,}/u.test(tail)) {
                    degenerate = true;
                    console.warn(`🛑 [GEMINI REPETITION LOOP] Aborting stream. tail=${JSON.stringify(tail)}`);
                    reader.cancel().catch(() => {});
                    continue;
                  }
                  fullText += part.text;
                  onTextChunk(part.text);
                }
              }
            } catch (parseErr: any) {
              console.warn(`⚠️ [GEMINI SSE PARSE] ${parseErr.message} raw=${jsonStr.slice(0, 120)}`);
            }
          }
        }

        const totalMs = (performance.now() - gemStart).toFixed(0);
        console.log(
          `📊 [GEMINI SUMMARY] model=${customModel} total=${totalMs}ms ttft=${ttftMs ? ttftMs.toFixed(0) + 'ms' : 'none'} chunks=${chunkCount} finish=${finishReason || 'unknown'} textLen=${fullText.length} toolCalls=${functionCalls.length} usage=${JSON.stringify(usageMeta || null)}`
        );
        if (fullText) {
          console.log(`💬 [GEMINI TEXT PREVIEW] ${JSON.stringify(fullText.slice(0, 180))}`);
        }

        return { fullText, functionCalls, modelParts };
      }
      throw new Error("Failed to stream Gemini after multiple attempts.");
    }

            // Course alias mapper for recovering leaked tool arguments
    // ===== GEMINI MODE: smart model ladder =====
    function recordLadderOutcome(modelId: string, outcome: 'success' | '503' | '429' | 'error' | 'loop' | 'timeout', ttftMs: number | null, totalMs: number | null) {
      if (outcome === '503' || outcome === 'timeout' || outcome === 'error' || outcome === 'loop') {
        markLocalModelFailure(modelId);
      } else if (outcome === 'success') {
        localModelFails.delete(modelId);
        localModelOpenUntil.delete(modelId);
      }
      supabase.rpc('record_gemini_outcome', {
        p_model: modelId,
        p_outcome: outcome,
        p_ttft_ms: ttftMs === null ? null : Math.round(ttftMs),
        p_total_ms: totalMs === null ? null : Math.round(totalMs)
      }).then(() => {}, () => {});
    }

    function logLadderError(kind: string, modelId: string, keyId: number | null, httpStatus: number | null, errorStatus: string | null, message: string) {
      const safeMsg = redactSecrets(message);
      console.error(`🧯 [LADDER ERROR] kind=${kind} model=${modelId} keyId=${keyId} http=${httpStatus} status=${errorStatus} msg=${JSON.stringify(safeMsg.slice(0, 300))}`);
      supabase.rpc('log_gemini_error', {
        p_kind: kind,
        p_model: modelId,
        p_key_id: keyId,
        p_http_status: httpStatus,
        p_error_status: errorStatus,
        p_message: safeMsg
      }).then(() => {}, () => {});
    }

    function coolKey(keyId: number, seconds: number) {
      const until = new Date(Date.now() + seconds * 1000).toISOString();
      supabase.from('api_keys').update({ cooldown_until: until }).eq('id', keyId).then(() => {}, () => {});
    }

    async function leaseGeminiKey(excludeSelective: boolean): Promise<{ id: number; api_key: string } | null> {
      const { data, error } = await supabase.rpc('lease_gemini_api_key', {
        p_cost: 0, // credits are already charged once per turn above
        p_user_id: null,
        p_exclude_selective: excludeSelective
      });
      if (error) {
        if (String(error.message || '').includes('NO_API_KEYS_AVAILABLE')) return null;
        throw new Error(`Key lease failed: ${error.message}`);
      }
      const row = Array.isArray(data) ? data[0] : data;
      if (!row?.api_key) return null;
      return { id: row.id, api_key: row.api_key };
    }

    async function attemptGeminiLadderModel(
      modelId: string,
      needsNonSelective: boolean,
      contents: any[],
      tools: any[] | null,
      systemInstruction: string,
      onTextChunk: (text: string) => void,
      cfg: any
    ): Promise<any> {
      let committed = false;
      let keyTries = 0;

      while (keyTries < 3) {
        keyTries++;
        let keyRecord: { id: number; api_key: string } | null = null;
        try {
          keyRecord = await leaseGeminiKey(needsNonSelective);
        } catch (leaseErr: any) {
          logLadderError('lease_failed', modelId, null, null, null, String(leaseErr?.message || leaseErr));
          return { ok: false, committed: false, error: leaseErr, reason: 'lease_failed' };
        }
        if (!keyRecord) {
          return { ok: false, committed: false, error: new Error(`No eligible Gemini keys for ${modelId}`), reason: 'no_keys' };
        }

        const url = `https://generativelanguage.googleapis.com/v1beta/models/${modelId}:streamGenerateContent?alt=sse&key=${keyRecord.api_key}`;
        const payload: any = { contents, generationConfig: { maxOutputTokens: 8192 } };
        if (tools && tools.length > 0) payload.tools = tools;
        if (systemInstruction) payload.systemInstruction = { parts: [{ text: systemInstruction }] };

        const ac = new AbortController();
        let timedOut = false;
        let timer: number | null = setTimeout(() => { timedOut = true; ac.abort(); }, cfg.first_chunk_timeout_ms);
        const clearTimer = () => { if (timer !== null) { clearTimeout(timer); timer = null; } };
        const attemptStart = performance.now();

        console.log(`📡 [LADDER REQ] model=${modelId} keyId=${keyRecord.id} keyTry=${keyTries} msgs=${contents.length} tools=${tools ? (tools[0]?.functionDeclarations?.length || tools.length) : 0}`);

        let res: Response;
        try {
          res = await fetch(url, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload),
            signal: ac.signal
          });
        } catch (fetchErr: any) {
          clearTimer();
          const ms = performance.now() - attemptStart;
          if (timedOut) {
            recordLadderOutcome(modelId, 'timeout', null, ms);
            logLadderError('timeout', modelId, keyRecord.id, null, null, `No response within ${cfg.first_chunk_timeout_ms}ms`);
            return { ok: false, committed: false, error: new Error(`Gemini timeout (${modelId})`), reason: 'timeout' };
          }
          recordLadderOutcome(modelId, 'error', null, ms);
          logLadderError('exception', modelId, keyRecord.id, null, null, String(fetchErr?.message || fetchErr));
          return { ok: false, committed: false, error: new Error(redactSecrets(String(fetchErr?.message || fetchErr))), reason: 'fetch_exception' };
        }

        if (res.status === 503) {
          clearTimer();
          const body = await res.text().catch(() => '');
          recordLadderOutcome(modelId, '503', null, performance.now() - attemptStart);
          console.warn(`⚠️ [LADDER 503] model=${modelId} keyId=${keyRecord.id}`);
          return { ok: false, committed: false, error: new Error(`Gemini 503 (${modelId}): ${redactSecrets(body).slice(0, 160)}`), reason: '503' };
        }

        if (res.status === 429) {
          clearTimer();
          await res.text().catch(() => '');
          recordLadderOutcome(modelId, '429', null, null);
          console.warn(`⚠️ [LADDER 429] model=${modelId} keyId=${keyRecord.id} -> cooling key, trying another`);
          await flagKeyCooldown(keyRecord.id);
          continue;
        }

        if (!res.ok) {
          clearTimer();
          const errText = await res.text().catch(() => '');
          const g = parseGoogleError(errText);
          const keyProblem = /API_KEY_INVALID|API key not valid|API key expired|PERMISSION_DENIED|SERVICE_DISABLED|has been suspended/i.test(errText);
          logLadderError(keyProblem ? 'bad_key' : 'http_error', modelId, keyRecord.id, res.status, g.status, g.message);
          if (keyProblem) {
            coolKey(keyRecord.id, 600);
            continue; // not the model's fault, try another key
          }
          recordLadderOutcome(modelId, 'error', null, performance.now() - attemptStart);
          return { ok: false, committed: false, error: new Error(`Gemini ${res.status} (${modelId}): ${redactSecrets(g.message).slice(0, 160)}`), reason: `http_${res.status}` };
        }

        if (!res.body) {
          clearTimer();
          recordLadderOutcome(modelId, 'error', null, performance.now() - attemptStart);
          logLadderError('no_body', modelId, keyRecord.id, res.status, null, 'Response had no body');
          return { ok: false, committed: false, error: new Error(`Gemini empty body (${modelId})`), reason: 'no_body' };
        }

        const reader = res.body.getReader();
        const decoder = new TextDecoder();
        let sseBuffer = '';
        let fullText = '';
        let ttftMs: number | null = null;
        let degenerate = false;
        let streamErr: any = null;
        let readErr: any = null;
        const functionCalls: any[] = [];
        const modelParts: any[] = [];

        try {
          readLoop: while (true) {
            const { value, done } = await reader.read();
            if (done) break;
            sseBuffer += decoder.decode(value, { stream: true });
            const lines = sseBuffer.split('\n');
            sseBuffer = lines.pop() || '';

            for (const line of lines) {
              const trimmed = line.trim();
              if (!trimmed.startsWith('data:')) continue;
              const jsonStr = trimmed.slice(5).trim();
              if (!jsonStr) continue;

              let parsed: any;
              try { parsed = JSON.parse(jsonStr); } catch (_) { continue; }

              if (ttftMs === null) {
                ttftMs = performance.now() - attemptStart;
                clearTimer();
                console.log(`⚡ [LADDER TTFT] model=${modelId} ${ttftMs.toFixed(0)}ms`);
              }
              if (parsed.error) { streamErr = parsed.error; break readLoop; }

              const parts = parsed.candidates?.[0]?.content?.parts || [];
              for (const part of parts) {
                if (part.functionCall) {
                  modelParts.push(part);
                  functionCalls.push(part.functionCall);
                } else if (part.text) {
                  if (degenerate) continue;
                  const tail = (fullText + part.text).slice(-40);
                  if (/(\p{L})\1{11,}/u.test(tail)) {
                    degenerate = true;
                    console.warn(`🛑 [LADDER REPETITION LOOP] model=${modelId} tail=${JSON.stringify(tail)}`);
                    reader.cancel().catch(() => {});
                    continue;
                  }
                  modelParts.push(part);
                  fullText += part.text;
                  committed = true;
                  onTextChunk(part.text);
                } else {
                  modelParts.push(part); // keep signature-only parts intact
                }
              }
              if (degenerate) break readLoop;
            }
          }
        } catch (e: any) {
          readErr = e;
        }
        clearTimer();
        const totalMs = performance.now() - attemptStart;

        if (readErr) {
          if (timedOut) {
            recordLadderOutcome(modelId, 'timeout', null, totalMs);
            logLadderError('timeout', modelId, keyRecord.id, null, null, `No first chunk within ${cfg.first_chunk_timeout_ms}ms`);
            return { ok: false, committed, error: new Error(`Gemini timeout (${modelId})`), reason: 'timeout' };
          }
          recordLadderOutcome(modelId, 'error', ttftMs, totalMs);
          logLadderError('stream_exception', modelId, keyRecord.id, null, null, String(readErr?.message || readErr));
          return { ok: false, committed, error: new Error(redactSecrets(String(readErr?.message || readErr))), reason: 'stream_exception' };
        }

        if (streamErr) {
          const is503 = Number(streamErr.code) === 503 || /UNAVAILABLE|overloaded/i.test(String(streamErr.status || streamErr.message || ''));
          if (is503) {
            recordLadderOutcome(modelId, '503', ttftMs, totalMs);
          } else {
            recordLadderOutcome(modelId, 'error', ttftMs, totalMs);
            logLadderError('stream_error', modelId, keyRecord.id, Number(streamErr.code) || null, streamErr.status || null, String(streamErr.message || JSON.stringify(streamErr)));
          }
          return { ok: false, committed, error: new Error(`Gemini stream error (${modelId}): ${redactSecrets(String(streamErr.message || '')).slice(0, 160)}`), reason: is503 ? '503' : 'stream_error' };
        }

        if (degenerate) {
          recordLadderOutcome(modelId, 'loop', ttftMs, totalMs);
          logLadderError('repetition_loop', modelId, keyRecord.id, 200, null, `Aborted after ${fullText.length} chars of good text`);
          if (fullText.trim().length < 20 && functionCalls.length === 0) {
            return { ok: false, committed, error: new Error(`Gemini repetition loop (${modelId})`), reason: 'loop' };
          }
          return { ok: true, result: { fullText, functionCalls, modelParts } };
        }

        if (fullText.trim().length === 0 && functionCalls.length === 0) {
          recordLadderOutcome(modelId, 'error', ttftMs, totalMs);
          logLadderError('empty_response', modelId, keyRecord.id, 200, null, 'Model returned no text and no tool calls');
          return { ok: false, committed: false, error: new Error(`Gemini empty response (${modelId})`), reason: 'empty' };
        }

        recordLadderOutcome(modelId, 'success', ttftMs, totalMs);
        console.log(`📊 [LADDER SUMMARY] model=${modelId} total=${totalMs.toFixed(0)}ms ttft=${ttftMs?.toFixed(0)}ms textLen=${fullText.length} toolCalls=${functionCalls.length}`);
        return { ok: true, result: { fullText, functionCalls, modelParts } };
      }

      return { ok: false, committed: false, error: new Error(`Gemini 429 on all leased keys (${modelId})`), reason: '429_exhausted' };
    }

    async function streamGeminiLadderTurn(
      contents: any[],
      tools: any[] | null,
      systemInstruction: string,
      onTextChunk: (text: string) => void
    ) {
      const state = await loadGeminiLadderState(supabase);
      if (!state || !state.models || state.models.length === 0) throw new Error('Gemini ladder state unavailable.');

      const plan = buildGeminiAttemptPlan(state, stickyGeminiModel);
      console.log(`🪜 [LADDER PLAN] ${plan.map((m: any) => `${m.model_id}(p=${m.p.toFixed(2)}${m.open ? ',OPEN' : ''})`).join(' > ')}`);

      const ladderStart = performance.now();
      let lastError: Error | null = null;
      let tried = 0;

      for (const m of plan) {
        if (tried > 0 && performance.now() - ladderStart > state.config.ladder_budget_ms) {
          console.warn(`🪜 [LADDER BUDGET] ${state.config.ladder_budget_ms}ms exhausted after ${tried} models.`);
          break;
        }
        tried++;
        const attempt = await attemptGeminiLadderModel(
          m.model_id, Boolean(m.needs_non_selective), contents, tools, systemInstruction, onTextChunk, state.config
        );
        if (attempt.ok) {
          stickyGeminiModel = m.model_id;
          console.log(`🪜 [LADDER PICK] model=${m.model_id} after ${tried} attempt(s) at +${elapsed()}`);
          return attempt.result;
        }
        lastError = attempt.error;
        console.warn(`🪜 [LADDER FAILOVER] model=${m.model_id} reason=${attempt.reason} committed=${attempt.committed}`);
        if (attempt.committed) throw attempt.error; // text already reached the client, can't switch
      }
      throw lastError || new Error('Gemini ladder exhausted.');
    }
    const COURSE_ALIAS_MAP: Record<string, string> = {
      'anthropology': 'ANTH 1012', 'anth': 'ANTH 1012',
      'biology': 'BIOL 1012', 'biol': 'BIOL 1012', 'bio': 'BIOL 1012',
      'chemistry': 'CHEM 1012', 'chem': 'CHEM 1012',
      'economics': 'ECON 1011', 'econ': 'ECON 1011',
      'emerging technology': 'EMTE 1012', 'emte': 'EMTE 1012',
      'english': 'FLEN 1011', 'flen': 'FLEN 1011',
      'geography': 'GEES 1011', 'gees': 'GEES 1011',
      'global affairs': 'GLTR 1012', 'gltr': 'GLTR 1012',
      'history': 'HIST 1012', 'hist': 'HIST 1012',
      'inclusiveness': 'INCL 1012', 'incl': 'INCL 1012',
      'logic': 'LOCT 1011', 'loct': 'LOCT 1011',
      'math': 'MATH 1012', 'maths': 'MATH 1012',
      'civics': 'MCIE 1012', 'mcie': 'MCIE 1012',
      'entrepreneurship': 'MGMT 1012', 'mgmt': 'MGMT 1012',
      'physics': 'PHYS 1011', 'phys': 'PHYS 1011',
      'psychology': 'PSYC 1011', 'psyc': 'PSYC 1011',
      'fitness': 'SPSC 1011', 'spsc': 'SPSC 1011'
    };

    function resolveCourseCodeFromText(raw: string): string {
      if (!raw) return 'PSYC 1011';
      const upper = raw.toUpperCase().trim();
      const codeMatch = upper.match(/\b(ANTH 1012|BIOL 1012|CHEM 1012|ECON 1011|EMTE 1012|FLEN 1011|GEES 1011|GLTR 1012|HIST 1012|INCL 1012|LOCT 1011|MATH 1011|MATH 1012|MCIE 1012|MGMT 1012|PHYS 1011|PSYC 1011|SPSC 1011)\b/);
      if (codeMatch) return codeMatch[1];
      const clean = raw.toLowerCase().replace(/[^a-z\s]/g, ' ').trim();
      for (const [key, code] of Object.entries(COURSE_ALIAS_MAP)) {
        if (clean.includes(key)) return code;
      }
      return upper || 'PSYC 1011';
    }
    // 4b. Helper: Native SSE Stream Reader for NVIDIA NIM with Tripwire Tool Leak Interceptor
    async function streamNvidiaTurn(
      messages: any[],
      tools: any[] | null,
      onTextChunk: (text: string) => void
    ) {
      let attempts = 0;
      while (attempts < 3) {
        const nvidiaStart = performance.now();
        const keyRecord = await getApiKey('nvidia');
        const payload: any = {
          model: NVIDIA_MODEL,
          messages,
          temperature: 0.6,
          max_tokens: 8192,
          stream: true,
          // NVIDIA NIM mandate: thinking must be disabled for reliable tool calling
          chat_template_kwargs: { enable_thinking: false }
        };
        if (tools && tools.length > 0) {
          payload.tools = tools;
          payload.tool_choice = "auto";
        }

        console.log(
          `📡 [NVIDIA REQ] attempt=${attempts + 1} model=${NVIDIA_MODEL} msgs=${messages.length} roles=${JSON.stringify(messages.map(m => m.role))} tools=${tools ? tools.length : 0} toolChoice=${payload.tool_choice || 'none'}`
        );

        const res = await fetch(`${NVIDIA_BASE_URL}/chat/completions`, {
          method: 'POST',
          headers: {
            'Authorization': `Bearer ${keyRecord.api_key}`,
            'Content-Type': 'application/json',
            'Accept': 'text/event-stream'
          },
          body: JSON.stringify(payload)
        });

        console.log(`📥 [NVIDIA HTTP] status=${res.status} contentType=${res.headers.get('content-type') || 'none'} after ${(performance.now() - nvidiaStart).toFixed(0)}ms`);

        if (res.status === 429) {
          const err429 = await res.text();
          console.warn(`⚠️ [NVIDIA 429] keyId=${keyRecord.id} body=${err429.slice(0, 300)}`);
          await flagKeyCooldown(keyRecord.id);
          attempts++;
          continue;
        }

        if ((res.status === 400 || res.status === 422) && tools && tools.length > 0) {
          const errText = await res.text();
          console.warn(`⚠️ [NVIDIA ${res.status} WITH TOOLS] model=${NVIDIA_MODEL} body=${errText}`);
          if (/tool|function/i.test(errText)) {
            console.warn(`⚠️ [NVIDIA FALLBACK] Retrying ${NVIDIA_MODEL} WITHOUT tools.`);
            return await streamNvidiaTurn(messages, null, onTextChunk);
          }
          throw new Error(`NVIDIA Stream Error: ${res.status} ${errText}`);
        }

        if (!res.ok) {
          const errText = await res.text();
          console.error(`❌ [NVIDIA ERR] status=${res.status} model=${NVIDIA_MODEL} body=${errText}`);
          throw new Error(`NVIDIA Stream Error: ${res.status} ${errText}`);
        }

        if (!res.body) throw new Error("NVIDIA stream body missing.");

        const reader = res.body.getReader();
        const decoder = new TextDecoder();
        let sseBuffer = '';
        let fullText = '';
        let reasoningText = '';
        let chunkCount = 0;
        let ttftMs: number | null = null;
        let finishReason: string | null = null;
        let usageMeta: any = null;
        let startedReasoningLog = false;
        let startedContentLog = false;
        const toolCallMap = new Map<number, { id: string; name: string; arguments: string }>();

        // 10-Character Airbag: Evaluates first tokens to decide between normal stream vs tool leak
        let isToolLeaking = false;
        let airbagDecided = false;
        let airbagBuffer = '';
        let streamBuffer = '';

        const flushSafeText = (text: string) => {
          if (text) onTextChunk(text);
        };

        const feedAirbag = (incomingDelta: string) => {
          if (isToolLeaking) return; // Muted completely: this turn is an internal tool call

          if (!airbagDecided) {
            airbagBuffer += incomingDelta;
            if (airbagBuffer.length < 14) return; // Hold opening 14 characters (approx 0.04s)

            airbagDecided = true;
            const trimmedOpening = airbagBuffer.trim();

            // Detect any tool leak opening: XML tags, bracketed calls, or function prefixes
            if (/^(?:<function|<tool_call|\[\s*\.\.\.?\s*silent tool call|\[SILENT TOOL CALL|```(?:tool_code|json))/i.test(trimmedOpening)) {
              isToolLeaking = true;
              console.log(`🚨 [AIRBAG TRIGGERED] Locked gate on tool leak: ${JSON.stringify(trimmedOpening)}`);
              return;
            }

            // Normal conversational opening: flush opening buffer immediately
            flushSafeText(airbagBuffer);
            airbagBuffer = '';
            return;
          }

          // Airbag decided as normal text: stream live with tripwire for mid-stream leaks
          streamBuffer += incomingDelta;
          while (streamBuffer.length > 0) {
            const triggerIdx = streamBuffer.search(/\[|<function|<tool_call/i);
            if (triggerIdx === -1) {
              flushSafeText(streamBuffer);
              streamBuffer = '';
              break;
            } else if (triggerIdx > 0) {
              flushSafeText(streamBuffer.slice(0, triggerIdx));
              streamBuffer = streamBuffer.slice(triggerIdx);
            }

            const endMatch = streamBuffer.match(/[\]\n]|<\/function>|<\/tool_call>/i);
            if (!endMatch && streamBuffer.length < 120) {
              break; // Wait for bracket or tag to close
            }

            const boundary = endMatch ? endMatch.index! + endMatch[0].length : Math.min(120, streamBuffer.length);
            const candidate = streamBuffer.slice(0, boundary);
            const isLeak = /silent tool call|calling tool|<function|<tool_call|get_book_toc|read_book_section/i.test(candidate);
            const isLegitTag = /^\[(QUIZ_\d+|FLASHCARD_\d+|SNAPSHOT_\d+|BOARD_[a-zA-Z0-9_\-]+)\]$/i.test(candidate.trim());

            if (isLeak) {
              console.log(`🛡️ [MID-STREAM SILENCED LEAK] candidate=${JSON.stringify(candidate)}`);
              isToolLeaking = true;
              streamBuffer = '';
              break;
            } else if (isLegitTag) {
              flushSafeText(candidate);
              streamBuffer = streamBuffer.slice(boundary);
            } else {
              flushSafeText(candidate);
              streamBuffer = streamBuffer.slice(boundary);
            }
          }
        };

        while (true) {
          const { value, done } = await reader.read();
          if (done) break;
          sseBuffer += decoder.decode(value, { stream: true });
          const lines = sseBuffer.split('\n');
          sseBuffer = lines.pop() || '';

          for (const line of lines) {
            const trimmed = line.trim();
            if (!trimmed.startsWith('data:')) continue;
            const jsonStr = trimmed.slice(5).trim();
            if (!jsonStr) continue;
            if (jsonStr === '[DONE]') {
              console.log(`🏁 [NVIDIA SSE] Received [DONE] after ${chunkCount} chunks`);
              continue;
            }

            try {
              const parsed = JSON.parse(jsonStr);
              chunkCount++;

              if (ttftMs === null) {
                ttftMs = performance.now() - nvidiaStart;
                console.log(`⚡ [NVIDIA TTFT] first SSE chunk in ${ttftMs.toFixed(0)}ms`);
              }

              if (parsed.error) {
                console.error(`❌ [NVIDIA STREAM ERROR CHUNK] ${JSON.stringify(parsed.error)}`);
              }
              if (parsed.usage) usageMeta = parsed.usage;

              const choice = parsed.choices?.[0];
              if (choice?.finish_reason) finishReason = choice.finish_reason;
              const delta = choice?.delta;
              if (!delta) continue;

              const rDelta = delta.reasoning_content || delta.reasoning;
              if (typeof rDelta === 'string' && rDelta) {
                if (!startedReasoningLog) {
                  startedReasoningLog = true;
                  console.log(`🧠 [NVIDIA REASONING START] at ${(performance.now() - nvidiaStart).toFixed(0)}ms`);
                }
                reasoningText += rDelta;
              }

              if (typeof delta.content === 'string' && delta.content) {
                if (!startedContentLog) {
                  startedContentLog = true;
                  console.log(`💬 [NVIDIA CONTENT START] at ${(performance.now() - nvidiaStart).toFixed(0)}ms`);
                }
                fullText += delta.content;
                feedAirbag(delta.content);
              }

              if (Array.isArray(delta.tool_calls)) {
                for (const tc of delta.tool_calls) {
                  const idx = tc.index ?? 0;
                  if (!toolCallMap.has(idx)) {
                    toolCallMap.set(idx, {
                      id: tc.id || `call_${idx}_${Date.now()}`,
                      name: '',
                      arguments: ''
                    });
                  }
                  const entry = toolCallMap.get(idx)!;
                  if (tc.id) entry.id = tc.id;
                  if (tc.function?.name) {
                    if (!entry.name) {
                      console.log(`🎯 [NVIDIA TOOL DELTA] idx=${idx} id=${entry.id} name=${tc.function.name}`);
                    }
                    entry.name += tc.function.name;
                  }
                  if (tc.function?.arguments) entry.arguments += tc.function.arguments;
                }
              }
            } catch (parseErr: any) {
              console.warn(`⚠️ [NVIDIA SSE PARSE] ${parseErr.message} raw=${jsonStr.slice(0, 140)}`);
            }
          }
        }

        // Flush any remaining airbag buffer if short non-tool greeting
        if (!airbagDecided && airbagBuffer) {
          const trimmed = airbagBuffer.trim();
          if (!/^(?:<function|<tool_call|\[\s*\.\.\.?\s*silent tool call)/i.test(trimmed)) {
            flushSafeText(airbagBuffer);
          } else {
            isToolLeaking = true;
          }
          airbagBuffer = '';
        }
        if (!isToolLeaking && streamBuffer) {
          if (!/silent tool call|<function|<tool_call/i.test(streamBuffer)) {
            flushSafeText(streamBuffer);
          }
          streamBuffer = '';
        }

        if (reasoningText) {
          extractedThoughts.push(reasoningText);
          console.log(`🧠 [NVIDIA REASONING END] chars=${reasoningText.length} preview=${JSON.stringify(reasoningText.slice(0, 140))}`);
        }

        const functionCalls = Array.from(toolCallMap.entries())
          .sort((a, b) => a[0] - b[0])
          .map(([idx, tc]) => {
            let parsedArgs: any = {};
            let jsonOk = true;
            try {
              parsedArgs = tc.arguments ? JSON.parse(tc.arguments) : {};
            } catch (argErr: any) {
              jsonOk = false;
              console.error(`❌ [NVIDIA TOOL ARGS PARSE FAIL] idx=${idx} name=${tc.name} err=${argErr.message} rawArgs=${JSON.stringify(tc.arguments)}`);
            }
            console.log(`📦 [NVIDIA TOOL ASSEMBLED] idx=${idx} id=${tc.id} name=${tc.name} jsonOk=${jsonOk} args=${JSON.stringify(parsedArgs)}`);
            return {
              id: tc.id,
              name: tc.name,
              args: parsedArgs,
              rawArguments: tc.arguments
            };
          })
          .filter(fc => fc.name);

        // Auto-Recovery Engine: Inspect for XML <function=...> or bracket leaks and synthesize tool calls
        if (functionCalls.length === 0) {
          // 1. XML Harvester: Parses <function=NAME><parameter=KEY>VALUE</parameter></function>
          const fnXmlRegex = /<function=([a-zA-Z0-9_\-]+)>([\s\S]*?)<\/function>/gi;
          let fnXmlMatch;
          while ((fnXmlMatch = fnXmlRegex.exec(fullText)) !== null) {
            const toolName = fnXmlMatch[1].trim();
            const inner = fnXmlMatch[2];
            const parsedArgs: Record<string, any> = {};

            const paramRegex = /<parameter=([a-zA-Z0-9_\-]+)>([\s\S]*?)<\/parameter>/gi;
            let pMatch;
            while ((pMatch = paramRegex.exec(inner)) !== null) {
              parsedArgs[pMatch[1].trim()] = pMatch[2].trim();
            }

            if (Object.keys(parsedArgs).length === 0 && inner.trim()) {
              try { Object.assign(parsedArgs, JSON.parse(inner.trim())); } catch (_) {}
            }

            if (toolName) {
              console.log(`🎯 [NVIDIA XML HARVESTER] Extracted native tool: ${toolName} with args:`, JSON.stringify(parsedArgs));
              functionCalls.push({
                id: `call_xml_${Date.now()}_${functionCalls.length}`,
                name: toolName,
                args: parsedArgs,
                rawArguments: JSON.stringify(parsedArgs)
              });
            }
          }

          // 2. Fallback Harvester: Conversational brackets or function calls
          if (functionCalls.length === 0 && /(?:\[\s*\.\.\.?\s*silent tool call|\[SILENT TOOL CALL|<tool_call>|get_book_toc\(|read_book_section\()/i.test(fullText)) {
            console.warn(`🚨 [NVIDIA AUTO-RECOVERY] Synthesizing tool call from leaked conversational text: ${JSON.stringify(fullText.slice(0, 240))}`);
            
            let recoveredName = 'get_book_toc';
            let recoveredArgs: any = {};

            if (/read_book_section/i.test(fullText)) {
              recoveredName = 'read_book_section';
              const secMatch = fullText.match(/section(?:_title)?[:\s=]+['"]?([^'",\)\n\]]+)/i) || fullText.match(/chapter\s*\d+/i);
              recoveredArgs.section_title = secMatch ? (secMatch[1] || secMatch[0]).trim() : 'Chapter 1';
              recoveredArgs.course_code = resolveCourseCodeFromText(fullText);
            } else {
              recoveredName = 'get_book_toc';
              recoveredArgs.course_code = resolveCourseCodeFromText(fullText);
            }

            functionCalls.push({
              id: `call_recov_${Date.now()}`,
              name: recoveredName,
              args: recoveredArgs,
              rawArguments: JSON.stringify(recoveredArgs)
            });
          }

          // Sanitize fullText completely so zero raw XML or brackets pollute conversation history
          if (functionCalls.length > 0) {
            fullText = fullText
              .replace(/<function=[\s\S]*?<\/function>/gi, '')
              .replace(/<\/?tool_call>/gi, '')
              .replace(/\[\s*\.\.\.?\s*silent tool call[^\]]*\]/gi, '')
              .replace(/\[SILENT TOOL CALL[^\]]*\]/gi, '')
              .trim();
          }
        }

        const dur = (performance.now() - nvidiaStart).toFixed(0);
        console.log(
          `📊 [NVIDIA SUMMARY] model=${NVIDIA_MODEL} total=${dur}ms ttft=${ttftMs ? ttftMs.toFixed(0) + 'ms' : 'none'} chunks=${chunkCount} finish=${finishReason || 'unknown'} textLen=${fullText.length} reasoningLen=${reasoningText.length} toolCalls=${functionCalls.length} usage=${JSON.stringify(usageMeta || null)}`
        );
        if (fullText) {
          console.log(`💬 [NVIDIA TEXT PREVIEW] ${JSON.stringify(fullText.slice(0, 200))}`);
        }

        return { fullText, functionCalls };
      }
      throw new Error("Failed to stream NVIDIA after multiple round-robin attempts.");
    }
// 5. Execution Engine: Full-Duplex SSE Stream
    const stream = new ReadableStream({
      async start(controller) {
        const encoder = new TextEncoder();
        const sendEvent = (type: string, data: any = {}) => {
          try {
            controller.enqueue(encoder.encode(`data: ${JSON.stringify({ type, ...data })}\n\n`));
          } catch (e) {
            console.warn("[Miron SSE] Controller write error:", e);
          }
        };
        activeToolStatusSink = (ev) => sendEvent('status', ev);
        // Instant Server Pickup Event: Student sees active verification within 150ms
        sendEvent('status', {
          kind: 'thinking',
          stage: 'pickup',
          message: isAmharicChat ? 'ጥያቄህን እያየሁ ነው...' : 'Miron is reviewing your question...'
        });

        let hasStreamError = false;

        try {
          // --- FAST PATH: MINI MIRON PASSAGE EXPLANATION ---
          // --- OPTIONAL BYPASS: LIVE PHONE AI STUDIO BRIDGE ---
          const tryPhoneBridge = async (): Promise<boolean> => {
            try {
              const [{ data: cfg }, { data: workers }] = await bridgePrefetchPromise;
              mark('bridge_cfg_done');

              if (!cfg || !cfg.enabled) return false;

              if (!workers || workers.length === 0) {
                bridgeFallbackReason = 'no_online_workers';
                console.warn(`📱 [BRIDGE] Enabled, but zero online workers — falling back to API.`);
                return false;
              }

              const reqThreadId = typeof thread_id === 'string' && thread_id.trim() ? thread_id.trim() : null;
              let preferredWorker: any = null;
              if (reqThreadId) {
                preferredWorker = workers.find((w: any) =>
                  Array.isArray(w.sticky_threads) && w.sticky_threads.includes(reqThreadId)
                );
              }
              if (!preferredWorker) {
                const sorted = [...workers].sort((a: any, b: any) => {
                  const freeA = (a.max_slots || 3) - (a.active_slots || 0);
                  const freeB = (b.max_slots || 3) - (b.active_slots || 0);
                  return freeB - freeA;
                });
                preferredWorker = sorted[0];
              }

              const isAmharicBridge = (lang || 'am') === 'am';
              const isMiniMode = mode === 'passage_explain';
              const bridgeSystemPrompt = isMiniMode
                ? (isAmharicBridge ? MINI_MIRON_AMHARIC_PROMPT : MINI_MIRON_SYSTEM_PROMPT)
                : `${activeSystemPrompt}

BRIDGE NOTE (TOOLS & INTERACTIVE CARDS):
- Respond conversationally with clear explanations and LaTeX math. Do NOT emit [QUIZ_0], [FLASHCARD_1], [SNAPSHOT_0], or [BOARD_...] tags.
- MATH SOLVER TOOL: When the student asks you to solve, evaluate, simplify, differentiate, integrate, factor, graph, or work step-by-step through a concrete math problem (algebra, calculus, matrices, conics, logic tables, Venn diagrams, etc.), write ONLY a warm 1-2 sentence intro keeping the student engaged while the board loads, and end on a new line with this exact single-line tag:
[MATH_SOLVE: {"course_code":"MATH1011","question":"<full self-contained math problem in English>"}]
- Do NOT write out the full step-by-step math solution in chat text when emitting [MATH_SOLVE: ...] — the interactive board will display all steps automatically.
- STUDY RESOURCES (NOT ITCHY): Only when teaching a concrete curriculum concept where diagrams or deeper study items (Micro-Lessons, Deep Dives, Amharic Notes, Cheat Sheets, Flashcards) genuinely help (never on greetings, casual replies, or MATH_SOLVE turns), emit at most ONE hidden single-line tag at the end of your reply:
[STUDY_RESOURCES: {"course_code":"PHYS 1011","topic":"<short English topic>","keywords":["k1","k2"],"want_images":true,"want_materials":true}]
- INTERACTIVE CALLOUT/FOLLOWUP CARD (OPTIONAL): Only when a compact structured summary card with follow-up buttons improves clarity, you may emit one single-line tag:
[A2UI_CARD: {"title":"Key Takeaways","blocks":[{"type":"callout","tone":"teal","title":"Core Rule","body":"..."},{"type":"button","label":"Quiz me on this","prompt":"Quiz me on this topic"}]}]`;

              const baseTitle = (cfg.system_prompt_title || 'Miron Athena').trim();
              const promptHash = computeShortHash(bridgeSystemPrompt);
              let promptVersion = Number(cfg.system_prompt_version || 1);
              if (!isMiniMode && cfg.system_prompt_hash !== promptHash) {
                promptVersion = cfg.system_prompt_hash ? promptVersion + 1 : promptVersion;
                supabase
                  .from('miron_bridge_config')
                  .update({
                    system_prompt_version: promptVersion,
                    system_prompt_hash: promptHash,
                    updated_at: new Date().toISOString()
                  })
                  .eq('id', 1)
                  .then(() => {}, () => {});
              }
              const versionedTitle = isMiniMode ? `${baseTitle} Mini v${promptVersion}` : `${baseTitle} v${promptVersion}`;

              const normalizedHistory = (Array.isArray(history) ? history : [])
                .slice(-20)
                .filter((m: any) => m && typeof m.text === 'string' && m.text.trim())
                .map((m: any) => ({
                  role: m.side === 'user' || m.role === 'user' ? 'user' : 'model',
                  text: String(m.text)
                }));

              const { data: jobRow, error: jobErr } = await supabase
                .from('miron_bridge_jobs')
                .insert({
                  user_id: userId,
                  thread_id: reqThreadId,
                  preferred_worker_id: preferredWorker?.worker_id || null,
                  status: 'queued',
                  prompt: String(prompt),
                  history: normalizedHistory,
                  context: context ? String(context) : null,
                  mode: mode || 'chat',
                  lang: lang || 'am',
                  system_prompt_title: versionedTitle,
                  system_prompt_version: promptVersion,
                  system_prompt: bridgeSystemPrompt,
                  model_slug: cfg.model_slug || null
                })
                .select('id')
                .single();

              if (jobErr || !jobRow?.id) {
                console.warn(`📱 [BRIDGE] Failed inserting job (${jobErr?.message}) — falling back.`);
                return false;
              }

              mark('job_inserted');
              const jobId = jobRow.id;
              console.log(`📱 [BRIDGE DISPATCH] job=${jobId} preferredWorker=${preferredWorker?.worker_id || 'any'} thread=${reqThreadId || 'none'} sysTitle=${JSON.stringify(versionedTitle)}`);

              const sanitizeThoughtHeadline = (raw: unknown): string | null => {
                if (typeof raw !== 'string') return null;
                const cleaned = raw
                  .replace(/[*_`#]+/g, '')
                  .replace(/\s+/g, ' ')
                  .replace(/[:.]+$/, '')
                  .trim();
                if (cleaned.length < 3 || cleaned.length > 68) return null;
                if (/[\r\n{}<>]|https?:\/\//i.test(cleaned)) return null;
                if (/\b(tool|function|rpc|supabase|database|backend|api|json|xml|cxp|system prompt|bridge note|instructions|webhook|edge function|sql|pinecone|secret|read_book_section|get_book_toc|render_quiz|render_flashcards|render_book_snapshot|fetch_available_boards|open_page|aistudio|ai studio|omni)\b/i.test(cleaned)) {
                  return null;
                }
                return cleaned;
              };

              const streamChannel = supabase.channel(`miron-bridge-stream:${jobId}`, {
                config: { broadcast: { self: false } }
              });
              const dispatchChannel = supabase.channel('miron-bridge-dispatch', {
                config: { broadcast: { self: false } }
              });

              const dispatchSubPromise = new Promise<void>((resSub) => {
                const t = setTimeout(() => resSub(), 2500);
                dispatchChannel.subscribe((ds: string) => {
                  if (ds === 'SUBSCRIBED') {
                    clearTimeout(t);
                    resSub();
                  }
                });
              });

              let pendingBridgeTagBuf = '';
              let capturedMathCall: { course_code: string; question: string } | null = null;
              const pendingBridgeResourceJobs: Promise<void>[] = [];
              let bridgeResourceTriggered = false;

              const tryParseBalancedBridgeTag = (buf: string) => {
                const prefixes = ['[MATH_SOLVE:', '[STUDY_RESOURCES:', '[A2UI_CARD:'];
                for (const prefix of prefixes) {
                  if (!buf.startsWith(prefix)) continue;
                  const braceStart = buf.indexOf('{', prefix.length);
                  if (braceStart === -1) return { incomplete: buf.length < 4000 };

                  let depth = 0;
                  let inStr = false;
                  let escaped = false;
                  let braceEnd = -1;

                  for (let i = braceStart; i < buf.length; i++) {
                    const ch = buf[i];
                    if (escaped) { escaped = false; continue; }
                    if (ch === '\\' && inStr) { escaped = true; continue; }
                    if (ch === '"') { inStr = !inStr; continue; }
                    if (!inStr) {
                      if (ch === '{') depth++;
                      else if (ch === '}') {
                        depth--;
                        if (depth === 0) { braceEnd = i; break; }
                      }
                    }
                  }

                  if (braceEnd === -1) return { incomplete: buf.length < 6000 };
                  const closeBracket = buf.indexOf(']', braceEnd + 1);
                  if (closeBracket === -1) return { incomplete: buf.length - braceEnd < 40 };

                  return {
                    matched: true,
                    prefix,
                    jsonStr: buf.slice(braceStart, braceEnd + 1),
                    endIndex: closeBracket + 1
                  };
                }
                return null;
              };

              const emitSafeBridgeChunk = (delta: string, isFlushEnd = false) => {
                pendingBridgeTagBuf += delta;
                while (pendingBridgeTagBuf.length > 0) {
                  const tagRes = tryParseBalancedBridgeTag(pendingBridgeTagBuf);
                  if (tagRes?.matched) {
                    if (tagRes.prefix === '[MATH_SOLVE:') {
                      try {
                        const parsedMath = JSON.parse(tagRes.jsonStr);
                        capturedMathCall = {
                          course_code: String(parsedMath.course_code || 'MATH1011').toUpperCase(),
                          question: String(parsedMath.question || prompt).trim()
                        };
                      } catch (_) {
                        capturedMathCall = { course_code: 'MATH1011', question: String(prompt).trim() };
                      }
                    } else if (tagRes.prefix === '[STUDY_RESOURCES:' && !bridgeResourceTriggered) {
                      bridgeResourceTriggered = true;
                      try {
                        const reqSpec = JSON.parse(tagRes.jsonStr);
                        const mediaSlotId = `res_media_${inlineA2uiSurfaces.length}`;
                        const exploreSlotId = `res_explore_${inlineA2uiSurfaces.length + 1}`;
                        const stubText = `\n\n[A2UI_${mediaSlotId}]\n\n[A2UI_${exploreSlotId}]`;
                        finalText += stubText;
                        sendEvent('chunk', { delta: stubText });

                        pendingBridgeResourceJobs.push(
                          runStudyResourcesLookup(reqSpec).then((found) => {
                            if (found.images.length > 0) {
                              const ms = buildMediaA2uiSurface(found.images, inlineA2uiSurfaces.length);
                              ms.id = mediaSlotId;
                              ms.tag = `[A2UI_${mediaSlotId}]`;
                              inlineA2uiSurfaces.push(ms);
                            }
                            if (found.materials.length > 0) {
                              const es = buildExploreA2uiSurface(found.materials, inlineA2uiSurfaces.length, isAmharicBridge);
                              es.id = exploreSlotId;
                              es.tag = `[A2UI_${exploreSlotId}]`;
                              inlineA2uiSurfaces.push(es);
                            }
                          }).catch(() => {})
                        );
                      } catch (_) {}
                    } else if (tagRes.prefix === '[A2UI_CARD:') {
                      try {
                        const cardSpec = JSON.parse(tagRes.jsonStr);
                        const customSurface = buildCardFromBridgeShorthand(cardSpec, inlineA2uiSurfaces.length);
                        inlineA2uiSurfaces.push(customSurface);
                        const cardStub = `\n\n${customSurface.tag}\n\n`;
                        finalText += cardStub;
                        sendEvent('chunk', { delta: cardStub });
                      } catch (_) {}
                    }

                    pendingBridgeTagBuf = pendingBridgeTagBuf.slice(tagRes.endIndex);
                    continue;
                  }

                  if (tagRes?.incomplete && !isFlushEnd) {
                    break;
                  }

                  const bracketIdx = pendingBridgeTagBuf.indexOf('[');
                  if (bracketIdx === -1) {
                    if (tMarks.bridge_first_chunk === undefined) mark('bridge_first_chunk');
                    finalText += pendingBridgeTagBuf;
                    sendEvent('chunk', { delta: pendingBridgeTagBuf });
                    pendingBridgeTagBuf = '';
                    break;
                  }

                  if (bracketIdx > 0) {
                    const safeHead = pendingBridgeTagBuf.slice(0, bracketIdx);
                    if (tMarks.bridge_first_chunk === undefined) mark('bridge_first_chunk');
                    finalText += safeHead;
                    sendEvent('chunk', { delta: safeHead });
                    pendingBridgeTagBuf = pendingBridgeTagBuf.slice(bracketIdx);
                    continue;
                  }

                  const maybeTagPrefixes = ['[MATH_SOLVE:', '[STUDY_RESOURCES:', '[A2UI_CARD:'];
                  const couldBeTag = !isFlushEnd && maybeTagPrefixes.some(p => p.startsWith(pendingBridgeTagBuf) || pendingBridgeTagBuf.startsWith(p));
                  if (couldBeTag) {
                    break;
                  }

                  if (isFlushEnd) {
                    if (tMarks.bridge_first_chunk === undefined) mark('bridge_first_chunk');
                    finalText += pendingBridgeTagBuf;
                    sendEvent('chunk', { delta: pendingBridgeTagBuf });
                    pendingBridgeTagBuf = '';
                    break;
                  }

                  if (tMarks.bridge_first_chunk === undefined) mark('bridge_first_chunk');
                  finalText += pendingBridgeTagBuf[0];
                  sendEvent('chunk', { delta: pendingBridgeTagBuf[0] });
                  pendingBridgeTagBuf = pendingBridgeTagBuf.slice(1);
                }
              };
              const bridgeOutcome = await new Promise<'completed' | 'fallback' | 'error'>((resolve) => {
                let settled = false;
                let pickedUp = false;
                let lastThoughtHeadline = '';
                let pickupTimer: number | null = null;
                let hardTimer: number | null = null;

                const finish = (outcome: 'completed' | 'fallback' | 'error') => {
                  if (settled) return;
                  settled = true;
                  if (pickupTimer !== null) clearTimeout(pickupTimer);
                  if (hardTimer !== null) clearTimeout(hardTimer);
                  resolve(outcome);
                };

                pickupTimer = setTimeout(() => {
                  if (!pickedUp) {
                    console.warn(`📱 [BRIDGE TIMEOUT] job=${jobId} not claimed within 10s — falling back to API.`);
                    finish('fallback');
                  }
                }, 10_000);

                hardTimer = setTimeout(() => {
                  console.warn(`📱 [BRIDGE HARD TIMEOUT] job=${jobId} exceeded 110s.`);
                  finish(finalText.length === 0 ? 'fallback' : 'completed');
                }, 110_000);

                streamChannel
                  .on('broadcast', { event: 'bridge_event' }, ({ payload }: any) => {
                    if (!payload || typeof payload !== 'object') return;
                    pickedUp = true;
                    if (pickupTimer !== null) {
                      clearTimeout(pickupTimer);
                      pickupTimer = null;
                    }

                    const evType = payload.type;
                    if (evType === 'claimed') {
                      if (tMarks.bridge_claimed === undefined) mark('bridge_claimed');
                      sendEvent('status', {
                        kind: 'thinking',
                        stage: 'claimed',
                        message: isAmharicBridge ? 'ጥያቄህን እየተመለከትኩ ነው...' : 'Connecting to Miron...'
                      });
                    } else if (evType === 'status') {
                      if (payload.stage === 'thinking') {
                        if (tMarks.bridge_first_thinking === undefined) mark('bridge_first_thinking');
                        const cleanHeadline = sanitizeThoughtHeadline(payload.headline);
                        if (cleanHeadline && cleanHeadline !== lastThoughtHeadline) {
                          lastThoughtHeadline = cleanHeadline;
                          sendEvent('status', { kind: 'thinking', stage: 'thinking', message: cleanHeadline });
                        } else if (!lastThoughtHeadline) {
                          lastThoughtHeadline = '__default__';
                          sendEvent('status', {
                            kind: 'thinking',
                            stage: 'thinking',
                            message: isAmharicBridge ? 'በጥልቀት በማሰብ ላይ...' : 'Thinking deeply...'
                          });
                        }
                      } else if (payload.message) {
                        sendEvent('status', { kind: 'status', stage: 'status', message: String(payload.message) });
                      }
                    } else if (evType === 'chunk' && typeof payload.delta === 'string' && payload.delta) {
                      emitSafeBridgeChunk(payload.delta, false);
                    } else if (evType === 'done') {
                      emitSafeBridgeChunk('', true);
                      mark('bridge_done');
                      if (payload.telemetry) bridgePhoneTelemetry = payload.telemetry;
                      finish('completed');
                    } else if (evType === 'error') {
                      bridgeFallbackReason = String(payload.message || 'worker_error');
                      console.warn(`📱 [BRIDGE WORKER ERR] job=${jobId} err=${payload.message}`);
                      finish(finalText.length === 0 ? 'fallback' : 'error');
                    }
                  })
                  .subscribe(async (status: string) => {
                    if (status === 'SUBSCRIBED') {
                      try {
                        await dispatchSubPromise;
                        await dispatchChannel.send({
                          type: 'broadcast',
                          event: 'new_job',
                          payload: {
                            job_id: jobId,
                            preferred_worker_id: preferredWorker?.worker_id || null,
                            thread_id: reqThreadId
                          }
                        });
                        mark('doorbell_sent');
                      } catch (sendErr: any) {
                        console.warn(`📱 [BRIDGE DOORBELL ERR] ${sendErr?.message}`);
                      }
                    }
                  });
              });

              supabase.removeChannel(streamChannel).catch(() => {});
              supabase.removeChannel(dispatchChannel).catch(() => {});

              if (bridgeOutcome === 'completed') {
                bridgeProviderUsed = 'phone_bridge';
                if (pendingBridgeResourceJobs.length > 0) {
                  await Promise.all(pendingBridgeResourceJobs);
                }
                supabase
                  .from('miron_bridge_jobs')
                  .update({ status: 'completed', completed_at: new Date().toISOString() })
                  .eq('id', jobId)
                  .then(() => {}, () => {});

                if (capturedMathCall) {
                  let lastMathHeadline = '';
                  sendEvent('status', {
                    kind: 'thinking',
                    stage: 'thinking',
                    message: isAmharicBridge ? 'የሂሳብ ሰሌዳውን በማዘጋጀት ላይ...' : 'Solving step by step on Math Board...'
                  });
                  try {
                    const solvedLesson = await invokeMathSolverStream(
                      capturedMathCall.question,
                      capturedMathCall.course_code,
                      (rawHeadline) => {
                        const cleaned = sanitizeThoughtHeadline(rawHeadline);
                        if (cleaned && cleaned !== lastMathHeadline) {
                          lastMathHeadline = cleaned;
                          sendEvent('status', { kind: 'thinking', stage: 'thinking', message: cleaned });
                        }
                      }
                    );
                    uiCommand = { action: 'open_math_lesson', lesson: solvedLesson };
                    const doneNote = isAmharicBridge
                      ? '\n\n📐 ደረጃ በደረጃ የሂሳብ ሰሌዳው ዝግጁ ነው!'
                      : '\n\n📐 Your interactive step-by-step Math Board is ready!';
                    finalText = (finalText.trim() ? finalText.trimEnd() + doneNote : doneNote.trim());
                    sendEvent('chunk', { delta: finalText === doneNote.trim() ? doneNote.trim() : doneNote });
                  } catch (mathErr: any) {
                    console.warn('📱 [BRIDGE MATH SOLVER ERR]', mathErr?.message || mathErr);
                    const errNote = isAmharicBridge
                      ? '\n\n(የሂሳብ ሰሌዳውን አሁን መክፈት አልቻልኩም — ጥያቄውን እንደገና ላክልኝ ወይም በጽሁፍ እንየው።)'
                      : '\n\n(Could not load the interactive Math Board right now — try sending once more.)';
                    finalText += errNote;
                    sendEvent('chunk', { delta: errNote });
                  }
                }
                return true;
              }
              if (bridgeOutcome === 'fallback') {
                if (!bridgeFallbackReason) bridgeFallbackReason = 'pickup_timeout_10s';
                supabase
                  .from('miron_bridge_jobs')
                  .update({ status: 'timeout', error_message: 'Auto-fell back to API', completed_at: new Date().toISOString() })
                  .eq('id', jobId)
                  .then(() => {}, () => {});
                return false;
              }
              throw new Error('Bridge stream interrupted mid-response.');
            } catch (bridgeErr: any) {
              if (finalText.length > 0) throw bridgeErr;
              console.warn(`📱 [BRIDGE FALLBACK] ${bridgeErr?.message || bridgeErr}`);
              return false;
            }
          };
          if (await tryPhoneBridge()) {
            return;
          }
          if (mode === 'passage_explain') {
            const isAmharic = (lang || 'am') === 'am';
            if (activeProvider === 'nvidia') {
              console.log(`⚡ [MINI MIRON FAST-PATH] Routing inquiry to NVIDIA (${NVIDIA_MODEL})`);
              sendEvent('status', { message: isAmharic ? 'ጽንሰ-ሀሳቡን በማብራራት ላይ...' : 'Analyzing passage...' });

              const nvidiaMessages: any[] = [
                { role: "system", content: isAmharic ? MINI_MIRON_AMHARIC_PROMPT : MINI_MIRON_SYSTEM_PROMPT }
              ];
              if (context) {
                nvidiaMessages.push({
                  role: "system",
                  content: `Textbook Surrounding Context:\n"""\n${context}\n"""`
                });
              }
              (history || []).slice(-6).forEach((m: any) => {
                nvidiaMessages.push({
                  role: m.side === 'user' ? 'user' : 'assistant',
                  content: m.text
                });
              });
              nvidiaMessages.push({ role: "user", content: prompt });

              try {
                await streamNvidiaTurn(nvidiaMessages, null, (chunkText) => {
                  finalText += chunkText;
                  sendEvent('chunk', { delta: chunkText });
                });

                sendEvent('done', {
                  snapshots: [],
                  quizzes: [],
                  flashcards: [],
                  ui_command: null,
                  thoughts: extractedThoughts
                });
                controller.close();
                return;
              } catch (nvidiaFastErr) {
                console.warn("[MINI MIRON] NVIDIA failed, falling back to default path:", nvidiaFastErr);
              }
            }

            if (isAmharic) {
              console.log(`⚡ [MINI MIRON FAST-PATH] Routing Amharic inquiry to Gemini Flash-Lite (${GEMINI_FLASH_LITE_MODEL})`);
              sendEvent('status', { message: 'ጽንሰ-ሀሳቡን በማብራራት ላይ...' });

              const geminiContents: any[] = [];
              if (context) {
                geminiContents.push({ role: "user", parts: [{ text: `Textbook Context:\n${context}` }] });
                geminiContents.push({ role: "model", parts: [{ text: "Context received." }] });
              }
              (history || []).slice(-6).forEach((m: any) => {
                geminiContents.push({
                  role: m.side === 'user' ? 'user' : 'model',
                  parts: [{ text: m.text }]
                });
              });
              geminiContents.push({ role: "user", parts: [{ text: prompt }] });

              try {
                await streamGeminiTurn(
                  geminiContents,
                  null,
                  MINI_MIRON_AMHARIC_PROMPT,
                  (chunkText) => {
                    finalText += chunkText;
                    sendEvent('chunk', { delta: chunkText });
                  },
                  GEMINI_FLASH_LITE_MODEL
                );

                sendEvent('done', {
                  snapshots: [],
                  quizzes: [],
                  flashcards: [],
                  ui_command: null,
                  thoughts: []
                });
                controller.close();
                return;
              } catch (liteErr) {
                console.warn("[MINI MIRON] Gemini Flash-Lite failed, attempting fallback:", liteErr);
                await streamGeminiTurn(
                  geminiContents,
                  null,
                  MINI_MIRON_AMHARIC_PROMPT,
                  (chunkText) => {
                    finalText += chunkText;
                    sendEvent('chunk', { delta: chunkText });
                  },
                  GEMINI_MODEL
                );

                sendEvent('done', {
                  snapshots: [],
                  quizzes: [],
                  flashcards: [],
                  ui_command: null,
                  thoughts: []
                });
                controller.close();
                return;
              }
            } else {
              // English mode: Route directly to Groq
              console.log(`⚡ [MINI MIRON FAST-PATH] Routing English inquiry to Groq (${GROQ_MODEL})`);
              sendEvent('status', { message: 'Analyzing passage...' });

              const groqMessages: any[] = [
                { role: "system", content: MINI_MIRON_SYSTEM_PROMPT }
              ];

              if (context) {
                groqMessages.push({
                  role: "system",
                  content: `Textbook Surrounding Context:\n"""\n${context}\n"""`
                });
              }

              const trimmed = (history || []).slice(-6);
              trimmed.forEach((m: any) => {
                groqMessages.push({
                  role: m.side === 'user' ? 'user' : 'assistant',
                  content: m.text
                });
              });

              groqMessages.push({ role: "user", content: prompt });

              try {
                const keyRecord = await getApiKey('groq');
                const groqRes = await fetch('https://api.groq.com/openai/v1/chat/completions', {
                  method: 'POST',
                  headers: {
                    'Authorization': `Bearer ${keyRecord.api_key}`,
                    'Content-Type': 'application/json'
                  },
                  body: JSON.stringify({
                    model: GROQ_MODEL,
                    messages: groqMessages,
                    temperature: 0.5,
                    stream: true
                  })
                });

                if (!groqRes.ok) {
                  if (groqRes.status === 429) await flagKeyCooldown(keyRecord.id);
                  throw new Error(`Groq stream failed with HTTP ${groqRes.status}`);
                }

                if (!groqRes.body) throw new Error("Groq stream body missing.");

                const reader = groqRes.body.getReader();
                const decoder = new TextDecoder();
                let sseBuf = '';
                while (true) {
                  const { value, done } = await reader.read();
                  if (done) break;
                  sseBuf += decoder.decode(value, { stream: true });
                  const lines = sseBuf.split('\n');
                  sseBuf = lines.pop() || '';
                  for (const l of lines) {
                    const tr = l.trim();
                    if (!tr.startsWith('data:')) continue;
                    const jsonStr = tr.slice(5).trim();
                    if (jsonStr === '[DONE]') break;
                    try {
                      const parsed = JSON.parse(jsonStr);
                      const delta = parsed.choices?.[0]?.delta?.content || '';
                      if (delta) {
                        finalText += delta;
                        sendEvent('chunk', { delta });
                      }
                    } catch (_) {}
                  }
                }

                sendEvent('done', {
                  snapshots: [],
                  quizzes: [],
                  flashcards: [],
                  ui_command: null,
                  thoughts: []
                });
                controller.close();
                return;
              } catch (groqFastErr) {
                console.warn("[MINI MIRON] Groq fast-path failed, falling back to Gemini Flash-Lite in English:", groqFastErr);
                sendEvent('status', { message: 'Consulting backup engine...' });

                const geminiContents: any[] = [];
                if (context) {
                  geminiContents.push({ role: "user", parts: [{ text: `Textbook Context:\n${context}` }] });
                  geminiContents.push({ role: "model", parts: [{ text: "Context received." }] });
                }
                (history || []).slice(-6).forEach((m: any) => {
                  geminiContents.push({
                    role: m.side === 'user' ? 'user' : 'model',
                    parts: [{ text: m.text }]
                  });
                });
                geminiContents.push({ role: "user", parts: [{ text: prompt }] });

                await streamGeminiTurn(
                  geminiContents,
                  null,
                  MINI_MIRON_SYSTEM_PROMPT,
                  (chunkText) => {
                    finalText += chunkText;
                    sendEvent('chunk', { delta: chunkText });
                  },
                  GEMINI_FLASH_LITE_MODEL
                );

                sendEvent('done', {
                  snapshots: [],
                  quizzes: [],
                  flashcards: [],
                  ui_command: null,
                  thoughts: []
                });
                controller.close();
                return;
              }
            }
          }

          const preflight = await runDecisionPreflight();

          const getEnabledToolNames = (): Set<string> | null => {
            if (!preflight.usedDecision) return null;
            const allowedNames = new Set<string>();
            if (preflight.isMathSolve) allowedNames.add('solve_math_lesson');
            // Flashcards & Quiz are offloaded to Groq in parallel—never given to Gemini as tool calls!
            if (preflight.needsTextbook && preflight.courseCode) {
              if (!preflight.tocSummary) allowedNames.add('get_book_toc');
              allowedNames.add('search_textbook');
              allowedNames.add('read_book_section');
            }
            if (preflight.loadedSectionText) {
              allowedNames.add('render_book_snapshot');
              allowedNames.add('open_page');
            }
            return allowedNames;
          };

          const buildLeanToolsForGemini = () => {
            const allowedNames = getEnabledToolNames();
            if (!allowedNames) {
              return [{ functionDeclarations: toolsDefinition.functionDeclarations.filter(fn => fn.name !== 'render_flashcards' && fn.name !== 'render_quiz') }];
            }
            const filtered = toolsDefinition.functionDeclarations.filter(fn => allowedNames.has(fn.name));
            return filtered.length > 0 ? [{ functionDeclarations: filtered }] : null;
          };

          const buildWriterSystemPrompt = () => {
            let sys = activeSystemPrompt;
            // Offload 18-course clutter when preflight already handled course routing
            if (preflight.usedDecision) {
              const activeSubjectLine = preflight.isUnenrolledCourse && preflight.unenrolledCourseName
                ? `UNENROLLED COURSE: The student asked about ${preflight.unenrolledCourseName}, which is NOT activated in their semester courses. Answer warmly and accurately from general knowledge—do NOT claim to have their textbook open.`
                : preflight.bookTitle
                  ? `ACTIVE COURSE ON THE DESK: ${preflight.bookTitle} (internal code ${preflight.courseCode}).`
                  : `GENERAL STUDY MODE: Respond warmly; if the student switches to a specific freshman subject, adapt seamlessly.`;
              sys = sys.replace(
                /AVAILABLE COURSE TEXTBOOKS \(Internal course_code key to textbook title\):[\s\S]*?(?=NATURAL COURSE & INTENT UNDERSTANDING:)/,
                `${activeSubjectLine}\n\n`
              );
            }

            const allowed = getEnabledToolNames();
            const activeAddenda = toolsDefinition.functionDeclarations
              .filter(fn => (!allowed || allowed.has(fn.name)) && fn.name !== 'render_flashcards' && fn.name !== 'render_quiz' && TOOL_PROMPT_ADDENDA[fn.name])
              .map(fn => TOOL_PROMPT_ADDENDA[fn.name]);

            if (activeAddenda.length > 0) {
              sys += `\n\nACTIVE TOOLS FOR THIS TURN:\n${activeAddenda.join('\n')}`;
            }
            if (preflight.wantsFlashcards) {
              sys += `\n\nINLINE FLASHCARD STUB:\n- A ${preflight.requestedCount}-card flashcard deck is being prepared automatically in the background. Right before the end, write a brief natural 1-line transition introducing the deck (e.g. "Here are quick cards to lock these into memory:") and place [FLASHCARD_1] ONCE on its own line immediately below it. Never write [FLASHCARD_2] or call any flashcard tool.`;
            }
            if (preflight.wantsQuiz) {
              sys += `\n\nINLINE QUIZ STUB:\n- A ${preflight.requestedCount}-question quiz is being prepared automatically in the background. Write a brief 1-2 sentence intro and place [QUIZ_0] ONCE on its own line where the quiz should appear. Do NOT write the quiz questions yourself in text.`;
            }
            if (preflight.isUnenrolledCourse && preflight.unenrolledCourseName) {
              const amUnenrolledSample =
                (resolvedSex === 'female' || resolvedSex === 'f')
                  ? `ለነገሩ ${preflight.unenrolledCourseName} በኮርሶችሽ ውስጥ ገና አልተካተተም — ሙሉ መጽሐፍ-ተኮር ማስታወሻና ድጋፍ ከፈለግሽ ከታች ያለውን ቁልፍ ተጭነሽ ማከል ትችያለሽ።`
                  : (resolvedSex === 'male' || resolvedSex === 'm')
                    ? `ለነገሩ ${preflight.unenrolledCourseName} በኮርሶችህ ውስጥ ገና አልተካተተም — ሙሉ መጽሐፍ-ተኮር ማስታወሻና ድጋፍ ከፈለግህ ከታች ያለውን ቁልፍ ተጭነህ ማከል ትችላለህ።`
                    : `ለነገሩ ${preflight.unenrolledCourseName} በኮርሶችዎ ውስጥ ገና አልተካተተም — ሙሉ መጽሐፍ-ተኮር ማስታወሻና ድጋፍ ከፈለጉ ከታች ያለውን ቁልፍ ተጭነው ማከል ይችላሉ።`;
              sys += isAmharicChat
                ? `\n\nCOURSE ENROLLMENT REMINDER (NATURAL, NO JARGON):\n- መጀመሪያ ጥያቄውን በአጠቃላይ እውቀት በደንብ እና በወዳጅነት መልስ። (መጽሐፉ እንደተከፈተ አትናገር።)\n- መጨረሻ ላይ አንድ አጭር እና ተግባቢ ዓረፍተ ነገር ብቻ ጨምር። የሚከተለውን ሃሳብ በቀጥታ ለተማሪው በተገቢው ጾታ ንገር (እንደ "አስታውሰው" ያሉ የሶስተኛ ወገን ትዕዛዞችን አትጠቀም):\n  "${amUnenrolledSample}"\n- ስለ RAG፣ ዳታቤዝ ወይም ቴክኒካል ነገሮች ምንም አታውራ።`
                : `\n\nCOURSE ENROLLMENT REMINDER (NATURAL, NO JARGON):\n- ${preflight.unenrolledCourseName} is not active in this student's semester courses yet.\n- First answer their question helpfully using your general knowledge (do NOT pretend you have their textbook open).\n- End with ONE short, warm sentence telling the student directly that ${preflight.unenrolledCourseName} isn't turned on in their semester courses yet, and they can tap the button below anytime to manage their courses and unlock full textbook-matched notes and lessons. (Never mention RAG, databases, tools, or backend.)`;
            } else if (preflight.needsEnrollmentNudge && !hasEnrolledCourses) {
              const amUnsetSample =
                (resolvedSex === 'female' || resolvedSex === 'f')
                  ? 'የዚህ ሴሚስተር ኮርሶችሽን ከታች ያለውን ቁልፍ ተጭነሽ ከመረጥሽ መተግበሪያው የበለጠ ግልጽ እና ለአንቺ የተመቻቸ ይሆንልሻል።'
                  : (resolvedSex === 'male' || resolvedSex === 'm')
                    ? 'የዚህ ሴሚስተር ኮርሶችህን ከታች ያለውን ቁልፍ ተጭነህ ከመረጥህ መተግበሪያው የበለጠ ግልጽ እና ለአንተ የተመቻቸ ይሆንልሃል።'
                    : 'የዚህ ሴሚስተር ኮርሶችዎን ከታች ያለውን ቁልፍ ተጭነው ከመረጡ መተግበሪያው የበለጠ ግልጽ እና ለእርስዎ የተመቻቸ ይሆንልዎታል።';
              sys += isAmharicChat
                ? `\n\nGENTLE COURSE SELECTION NUDGE:\n- መልስህን ከጨረስክ በኋላ በመጨረሻ ላይ አንድ አጭር ተግባቢ ዓረፍተ ነገር ብቻ ጨምር። የሚከተለውን ሃሳብ በቀጥታ ለተማሪው ንገር:\n  "${amUnsetSample}"`
                : `\n\nGENTLE COURSE SELECTION NUDGE:\n- This student hasn't picked their active semester courses yet. At the very end of your reply, add ONE brief, friendly sentence inviting them to tap the button below to select their current courses (up to 10) so their app stays uncluttered and focused.`;
            }
            return sys;
          };

          const buildPreflightContextBrief = () => {
            const notes: string[] = [];
            if (preflight.tocSummary && preflight.courseCode) {
              notes.push(`SYLLABUS OUTLINE FOR ${preflight.courseCode} (already loaded):\n${preflight.tocSummary}`);
            }
            if (preflight.loadedSectionText && preflight.courseCode) {
              notes.push(`PRE-LOADED TEXTBOOK SECTION (${preflight.courseCode} — ${preflight.matchedSection}):\n${preflight.loadedSectionText.slice(0, 22000)}\n\n(If another concept is missing, call search_textbook or read_book_section.)`);
            }
            if (preflight.mediaHints.length > 0) {
              const lines = preflight.mediaHints.map(h => `- ${h.tag}: "${h.caption}" — ${h.desc}`).join('\n');
              notes.push(`OPTIONAL VISUAL DIAGRAMS (place each tag on its own line DIRECTLY under the specific paragraph/concept it illustrates; skip a tag if you do not discuss that exact concept):\n${lines}`);
            }
            return notes.join('\n\n');
          };

          const pendingGroqAids: Promise<any>[] = [];
          const aidTopicHint = String(preflight.matchedSection || prompt || '').trim().slice(0, 90);
          if (preflight.usedDecision && preflight.wantsFlashcards) {
            pendingGroqAids.push(
              generateStudyAidWithGroq(
                'flashcards',
                preflight.courseCode,
                aidTopicHint,
                preflight.loadedSectionText || '',
                preflight.recentCtx,
                prompt,
                false,
                preflight.requestedCount
              )
            );
          }
          if (preflight.usedDecision && preflight.wantsQuiz) {
            const dbQs = preflight.dbQuizQuestions || [];
            if (dbQs.length >= preflight.requestedCount) {
              inlineQuizzes.push({
                id: inlineQuizzes.length,
                course_code: preflight.courseCode || 'GENERAL',
                title: preflight.dbQuizTitle || `🏛️ Campus Exam Archive`,
                questions: dbQs.slice(0, preflight.requestedCount)
              });
            } else {
              pendingGroqAids.push(
                generateStudyAidWithGroq(
                  'quiz',
                  preflight.courseCode,
                  aidTopicHint,
                  preflight.loadedSectionText || '',
                  preflight.recentCtx,
                  prompt,
                  false,
                  preflight.requestedCount,
                  dbQs,
                  preflight.dbQuizTitle
                )
              );
            }
          }

          const dynamicChoices: Array<{ label: string; prompt: string }> = [];
          const streamTagFilter = createStreamTagFilter(
            (safeDelta) => {
              finalText += safeDelta;
              sendEvent('chunk', { delta: safeDelta });
            },
            (item) => {
              dynamicChoices.push(item);
            }
          );

          const writerSystemPrompt = buildWriterSystemPrompt();

          const runGeminiMainChat = async () => {
            console.log(`[MIRON STREAM] Initiating real-time turn with Gemini (${GEMINI_MODEL})`);

            const geminiMessages: any[] = [];
            if (context) {
              geminiMessages.push({ role: "user", parts: [{ text: `Current Context visible to user:\n"${context}"\n\nAnalyze this context if the user refers to it.` }] });
              geminiMessages.push({ role: "model", parts: [{ text: "Acknowledged. I have the context mapped." }] });
            }

            const preflightBrief = buildPreflightContextBrief();
            if (preflightBrief) {
              geminiMessages.push({ role: "user", parts: [{ text: preflightBrief }] });
              geminiMessages.push({ role: "model", parts: [{ text: "Got it. I have the textbook material ready and will teach directly without re-fetching." }] });
            }

            const trimmedHistory = (history || []).slice(-6);
            trimmedHistory.forEach((msg: any) => {
              geminiMessages.push({
                role: msg.side === 'user' ? 'user' : 'model',
                parts: [{ text: msg.text }]
              });
            });

            geminiMessages.push({ role: "user", parts: [{ text: prompt }] });

            const leanGeminiTools = buildLeanToolsForGemini();
            let geminiLoop = 0;
            let shouldLoopTools = true;
            let lastGeminiActionWasTool = false;
            let forceNoToolsNext = false;
            const MAX_GEMINI_LOOPS = preflight.usedDecision ? 4 : 7;

            while (shouldLoopTools && geminiLoop < MAX_GEMINI_LOOPS) {
              const isFinalAllowedTurn = forceNoToolsNext || (geminiLoop >= MAX_GEMINI_LOOPS - 1);
              const activeTools = isFinalAllowedTurn ? null : leanGeminiTools;

              console.log(`🔄 [GEMINI STREAM TURN ${geminiLoop}] toolsAllowed=${!isFinalAllowedTurn} at +${elapsed()}`);

              const turnResult = await streamGeminiTurn(
                geminiMessages,
                activeTools,
                writerSystemPrompt,
                (chunkText) => streamTagFilter.push(chunkText)
              );

              if (turnResult.functionCalls.length > 0) {
                const toolNames = turnResult.functionCalls.map((fc: any) => fc.name).join(', ');
                console.log(`🛠️ [TOOLS DETECTED] [${toolNames}] at +${elapsed()}`);

                for (const fc of turnResult.functionCalls) {
                  const { name, args } = fc;
                  if (name === 'get_book_toc') {
                    sendEvent('status', {
                      message: isAmharicChat 
                        ? `${args.course_code || 'የትምህርቱን'} ማውጫ በማየት ላይ...` 
                        : `Checking ${args.course_code || 'course'} syllabus...`
                    });
                  } else if (name === 'read_book_section') {
                    sendEvent('status', {
                      message: isAmharicChat 
                        ? `ክፍሉን በማንበብ ላይ: ${args.section_title || ''}...` 
                        : `Reading ${args.section_title || 'textbook section'}...`
                    });
                  } else if (name === 'render_flashcards') {
                    sendEvent('status', {
                      message: isAmharicChat 
                        ? `የጥናት ካርዶችን በማዘጋጀት ላይ...` 
                        : `Preparing interactive study cards for ${args.topic || 'topic'}...`
                    });
                  } else if (name === 'render_quiz') {
                    sendEvent('status', {
                      message: isAmharicChat 
                        ? `የፈተና ጥያቄዎችን በማሰናዳት ላይ...` 
                        : `Preparing knowledge check...`
                    });
                  } else if (name === 'find_study_resources') {
                    sendEvent('status', {
                      message: isAmharicChat
                        ? `ተዛማጅ ምስሎችን እና ትምህርቶችን በማገናኘት ላይ...`
                        : `Finding matching visuals & lessons...`
                    });
                  } else if (name === 'render_ui_surface') {
                    sendEvent('status', {
                      message: isAmharicChat
                        ? `በይነተገናኝ ሰሌዳ በማዘጋጀት ላይ...`
                        : `Formatting interactive card...`
                    });
                  } else {
                    sendEvent('status', {
                      message: isAmharicChat ? `ማስታወሻዎችን በማጣራት ላይ...` : `Consulting course materials...`
                    });
                  }
                }

                const allowedTools = getEnabledToolNames();
                const toolExecutionPromises = turnResult.functionCalls.map(async (fc: any) => {
                  if (allowedTools && !allowedTools.has(fc.name)) {
                    console.warn(`🚫 [TOOL GATE] Blocked hallucinated/unrequested tool: ${fc.name}`);
                    return { name: fc.name, content: { status: "skipped", message: "Not needed for this turn." } };
                  }
                  const toolResult = await executeTool(fc.name, fc.args);
                  return { name: fc.name, content: toolResult };
                });

                const toolResponses = await Promise.all(toolExecutionPromises);

                const missingInlineTags: string[] = [];
                if (inlineFlashcards.length > 0 && !/\[FLASHCARD_\d+\]/.test(finalText)) {
                  missingInlineTags.push('[FLASHCARD_1]');
                }
                inlineQuizzes.forEach((q: any) => {
                  const qt = `[QUIZ_${q.id}]`;
                  if (!finalText.includes(qt)) missingInlineTags.push(qt);
                });
                inlineSnapshots.forEach((s: any) => {
                  const st = `[SNAPSHOT_${s.id}]`;
                  if (!finalText.includes(st)) missingInlineTags.push(st);
                });

                const hadSkippedTool = toolResponses.some((tr: any) => tr.content?.status === 'skipped');
                if (hadSkippedTool) {
                  forceNoToolsNext = true;
                }

                const didOnlyUiOrBlockedTools = toolResponses.every((tr: any) =>
                  ['render_flashcards', 'render_quiz', 'render_book_snapshot', 'open_page', 'solve_math_lesson'].includes(tr.name) ||
                  tr.content?.status === 'skipped'
                );

                // If Turn already wrote the answer AND placed every required inline tag, skip extra LLM round-trip!
                if (
                  turnResult.fullText &&
                  turnResult.fullText.trim().length > 60 &&
                  didOnlyUiOrBlockedTools &&
                  missingInlineTags.length === 0
                ) {
                  console.log(`⚡ [FAST EXIT] Text + all inline tags already streamed—skipping redundant synthesis turn.`);
                  lastGeminiActionWasTool = false;
                  shouldLoopTools = false;
                  break;
                }

                geminiMessages.push({
                  role: "model",
                  parts: turnResult.modelParts
                });
                const responseParts: any[] = toolResponses.map(res => ({
                  functionResponse: {
                    name: res.name,
                    response: { name: res.name, content: res.content }
                  }
                }));
                if (turnResult.fullText && turnResult.fullText.trim().length > 40) {
                  const missingMsg = missingInlineTags.length > 0
                    ? `Place ONLY these missing placeholder tags on their own lines (${missingInlineTags.join(' ')}) and at most one short closing question.`
                    : `Wrap up in one brief sentence without repeating your explanation.`;
                  responseParts.push({
                    text: `Your explanation above was already delivered to the student. Continue naturally without repeating it. ${missingMsg}`
                  });
                }
                geminiMessages.push({
                  role: "user",
                  parts: responseParts
                });

                sendEvent('status', { message: 'Synthesizing response...' });
                lastGeminiActionWasTool = true;
                geminiLoop++;
                if (geminiLoop >= MAX_GEMINI_LOOPS) {
                  console.warn(`🛑 [GEMINI LOOP CAP] Reached max tool loop limit (${MAX_GEMINI_LOOPS} turns).`);
                  shouldLoopTools = false;
                }
              } else {
                lastGeminiActionWasTool = false;
                shouldLoopTools = false;
              }
            }

            if (lastGeminiActionWasTool || finalText.trim().length === 0) {
              console.log(`🎤 [GEMINI GUARANTEED MICROPHONE] Executing final synthesis turn...`);
              geminiMessages.push({
                role: "user",
                parts: [{ text: "All textbook materials are retrieved. Deliver your final comprehensive response to the student immediately without calling any tools." }]
              });

              await streamGeminiTurn(
                geminiMessages,
                null,
                writerSystemPrompt,
                (chunkText) => streamTagFilter.push(chunkText)
              );
            }
          };

          const runNvidiaMainChat = async () => {
            console.log(`[MIRON STREAM] Initiating real-time turn with NVIDIA (${NVIDIA_MODEL})`);

            const nvidiaMessages: any[] = [
              { role: "system", content: writerSystemPrompt }
            ];
            if (context) {
              nvidiaMessages.push({
                role: "system",
                content: `Current Context visible to user:\n"${context}"\n\nAnalyze this context if the user refers to it.`
              });
            }
            const preflightBrief = buildPreflightContextBrief();
            if (preflightBrief) {
              nvidiaMessages.push({
                role: "system",
                content: preflightBrief
              });
            }

            const trimmedHistory = (history || []).slice(-6);
            trimmedHistory.forEach((msg: any) => {
              nvidiaMessages.push({
                role: msg.side === 'user' ? 'user' : 'assistant',
                content: msg.text
              });
            });

            nvidiaMessages.push({ role: "user", content: prompt });

            const allowedNvidiaNames = getEnabledToolNames();
            const leanNvidiaTools = allowedNvidiaNames
              ? groqTools.filter(gt => allowedNvidiaNames.has(gt.function.name))
              : groqTools;
            let nvidiaLoop = 0;
            let shouldLoopTools = true;
            let lastActionWasTool = false;
            let forceNvidiaNoToolsNext = false;
            const MAX_NVIDIA_LOOPS = preflight.usedDecision ? 4 : 7;

            while (shouldLoopTools && nvidiaLoop < MAX_NVIDIA_LOOPS) {
              const isFinalAllowedTurn = forceNvidiaNoToolsNext || (nvidiaLoop >= MAX_NVIDIA_LOOPS - 1);
              const activeTools = (isFinalAllowedTurn || leanNvidiaTools.length === 0) ? null : leanNvidiaTools;

              console.log(`🔄 [NVIDIA STREAM TURN ${nvidiaLoop}] toolsAllowed=${!isFinalAllowedTurn} at +${elapsed()}`);

              const turnResult = await streamNvidiaTurn(
                nvidiaMessages,
                activeTools,
                (chunkText) => streamTagFilter.push(chunkText)
              );

              console.log(
                `🧠 [NVIDIA DECISION] turn=${nvidiaLoop} toolCalls=${turnResult.functionCalls.length} textEmitted=${turnResult.fullText.length} decision=${turnResult.functionCalls.length > 0 ? 'EXECUTE_TOOLS_AND_CONTINUE' : 'FINAL_RESPONSE_DONE'}`
              );

              if (turnResult.functionCalls.length > 0) {
                const toolNames = turnResult.functionCalls.map((fc: any) => fc.name).join(', ');
                console.log(`🛠️ [NVIDIA TOOLS DETECTED] [${toolNames}] at +${elapsed()}`);

                for (const fc of turnResult.functionCalls) {
                  const { name, args } = fc;
                  if (name === 'read_book_section') {
                    sendEvent('status', { message: `Reading ${args.section_title || 'textbook section'}...` });
                  } else if (name === 'render_flashcards') {
                    sendEvent('status', { message: `Preparing interactive study cards for ${args.topic || 'topic'}...` });
                  } else if (name === 'render_quiz') {
                    sendEvent('status', { message: `Preparing knowledge check...` });
                  } else if (name === 'find_study_resources') {
                    sendEvent('status', { message: `Finding matching visuals & lessons...` });
                  } else if (name === 'render_ui_surface') {
                    sendEvent('status', { message: `Formatting interactive card...` });
                  } else {
                    sendEvent('status', { message: `Consulting course materials...` });
                  }
                }

                const toolExecutionPromises = turnResult.functionCalls.map(async (fc: any) => {
                  if (allowedNvidiaNames && !allowedNvidiaNames.has(fc.name)) {
                    forceNvidiaNoToolsNext = true;
                    return { id: fc.id, name: fc.name, content: { status: "skipped", message: "Not needed for this turn." } };
                  }
                  const toolResult = await executeTool(fc.name, fc.args);
                  return { id: fc.id, name: fc.name, content: toolResult };
                });

                const toolResponses = await Promise.all(toolExecutionPromises);

                nvidiaMessages.push({
                  role: "assistant",
                  content: turnResult.fullText || null,
                  tool_calls: turnResult.functionCalls.map((fc: any) => ({
                    id: fc.id,
                    type: "function",
                    function: {
                      name: fc.name,
                      arguments: fc.rawArguments || JSON.stringify(fc.args)
                    }
                  }))
                });

                for (const res of toolResponses) {
                  const serialized = JSON.stringify(res.content);
                  console.log(`📤 [NVIDIA TOOL RESULT -> MODEL] tool=${res.name} callId=${res.id} status=${res.content?.status} payloadBytes=${serialized.length}`);
                  nvidiaMessages.push({
                    role: "tool",
                    tool_call_id: res.id,
                    content: serialized
                  });
                }

                // AI System Directive: Remind model to synthesize naturally without tool narration
                nvidiaMessages.push({
                  role: "system",
                  content: "SYSTEM DIRECTIVE: Tool execution complete. Deliver your comprehensive, natural study response to the student immediately. NEVER narrate tool execution or mention backend functions."
                });

                sendEvent('status', { 
                  message: isAmharicChat ? 'ማብራሪያውን በማዘጋጀት ላይ...' : 'Synthesizing response...' 
                });
                lastActionWasTool = true;
                nvidiaLoop++;
                if (nvidiaLoop >= MAX_NVIDIA_LOOPS) {
                  console.warn(`🛑 [NVIDIA LOOP CAP] Reached max tool loop limit (${MAX_NVIDIA_LOOPS} turns).`);
                  shouldLoopTools = false;
                }
              } else {
                lastActionWasTool = false;
                shouldLoopTools = false;
              }
            }

            // GUARANTEED MICROPHONE: If all turns ended on tool retrieval or text is completely empty,
            // execute one mandatory final synthesis turn with tools strictly disabled so the student ALWAYS gets text!
            if (lastActionWasTool || finalText.trim().length === 0) {
              console.log(`🎤 [GUARANTEED MICROPHONE] Executing final text synthesis turn after ${nvidiaLoop} tool turns...`);
              sendEvent('status', {
                message: isAmharicChat ? 'ማብራሪያውን በማጠናከር ላይ...' : 'Synthesizing chapter summary...'
              });

              nvidiaMessages.push({
                role: "system",
                content: "SYSTEM DIRECTIVE: All requested textbook sections and materials have been retrieved above. Now write your complete, comprehensive study response/summary to the student in natural conversation. Do NOT call or mention any tools."
              });

              await streamNvidiaTurn(
                nvidiaMessages,
                null, // Strictly NO tools
                (chunkText) => streamTagFilter.push(chunkText)
              );
            }
          };

          if (activeProvider === 'nvidia') {
            try {
              await runNvidiaMainChat();
            } catch (nvidiaPrimaryErr: any) {
              if (finalText.length === 0) {
                console.warn(`[MIRON NVIDIA FAILED] ${nvidiaPrimaryErr.message}. Falling back to Gemini.`);
                sendEvent('status', { message: 'Switching to backup engine...' });
                await runGeminiMainChat();
              } else {
                throw nvidiaPrimaryErr;
              }
            }
          } else {
            try {
              await runGeminiMainChat();
            } catch (geminiPrimaryErr: any) {
              if (ENABLE_NVIDIA_FALLBACK && finalText.length === 0) {
                console.warn(`[MIRON GEMINI FAILED] ${geminiPrimaryErr.message}. Falling back to NVIDIA (${NVIDIA_MODEL}).`);
                sendEvent('status', { message: 'Switching to backup engine...' });
                await runNvidiaMainChat();
              } else {
                throw geminiPrimaryErr;
              }
            }
          }

          streamTagFilter.flush();

          if (pendingGroqAids.length > 0) {
            await Promise.all(pendingGroqAids);
          }

          if (preflight.usedDecision && preflight.wantsQuiz && inlineQuizzes.length === 0) {
            const recovered = await generateQuizBackupWithGeminiLite(
              preflight.courseCode,
              aidTopicHint,
              preflight.loadedSectionText || '',
              preflight.recentCtx,
              prompt,
              preflight.requestedCount,
              preflight.dbQuizQuestions || []
            );
            if (!recovered && (preflight.dbQuizQuestions || []).length > 0) {
              inlineQuizzes.push({
                id: inlineQuizzes.length,
                course_code: preflight.courseCode || 'GENERAL',
                title: preflight.dbQuizTitle || `🏛️ Campus Exam Archive`,
                questions: preflight.dbQuizQuestions
              });
            } else if (!recovered && inlineQuizzes.length === 0) {
              const sorryNote = isAmharicChat
                ? '\n\n(የፈተና ጥያቄዎቹን አሁን ማዘጋጀት አልቻልኩም — እባክህ "ፈተና ጠይቀኝ" ብለህ እንደገና ሞክር።)'
                : '\n\n(I hit a temporary snag generating the quiz cards — tap or ask "Quiz me again" in a second!)';
              finalText += sorryNote;
              sendEvent('chunk', { delta: sorryNote });
            }
          }

          if (inlineFlashcards.length > 0 && !/\[FLASHCARD_\d+\]/.test(finalText)) {
            const cardIntro = isAmharicChat
              ? '\n\nእነዚህን ቁልፍ ነጥቦች በአጭር ካርዶች እንከልሳቸው:\n\n[FLASHCARD_1]'
              : '\n\nHere are quick recall cards to lock these into memory:\n\n[FLASHCARD_1]';
            finalText += cardIntro;
            sendEvent('chunk', { delta: cardIntro });
          }

          if (inlineQuizzes.length > 0 && !/\[QUIZ_\d+\]/.test(finalText)) {
            const quizTag = `\n\n[QUIZ_${inlineQuizzes[0].id}]`;
            finalText += quizTag;
            sendEvent('chunk', { delta: quizTag });
          }

          if (dynamicChoices.length > 0) {
            inlineA2uiSurfaces.push(buildChoicesA2uiSurface(dynamicChoices, inlineA2uiSurfaces.length));
          }
          if (preflight.needsEnrollmentNudge) {
            inlineA2uiSurfaces.push(
              buildCourseSettingsA2uiSurface(
                inlineA2uiSurfaces.length,
                isAmharicChat
              )
            );
          }
          const kindOrder: Record<string, number> = { media: 0, custom: 1, choices: 2, explore: 3, actions: 4 };
          inlineA2uiSurfaces.sort((a: any, b: any) => (kindOrder[a?.kind] ?? 5) - (kindOrder[b?.kind] ?? 5));

        } catch (geminiErr: any) {
          hasStreamError = true;
          console.error(`[MIRON GENERATION FAILED] ${geminiErr.message}`);
          // Refund credits immediately if charged
          if (!isPro) {
            try {
              await supabase.from('linkoin_transactions').insert({
                user_id: userId,
                amount: 5,
                transaction_type: 'refund',
                description: 'Miron Gemini Generation Failed',
                idempotency_key: `refund_text_${crypto.randomUUID()}`
              });
            } catch (refundErr) {
              console.error("[Miron Athena] Refund failed to execute:", refundErr);
            }
          }

          const errStr = String(geminiErr?.message || '').toLowerCase();
          const isUnavailable = errStr.includes('503') || 
                                errStr.includes('unavailable') || 
                                errStr.includes('overloaded') || 
                                errStr.includes('capacity') || 
                                errStr.includes('resource_exhausted') || 
                                errStr.includes('429');

          const clientErrorMsg = isUnavailable 
            ? "MODEL_UNAVAILABLE_503: Miron is currently experiencing high campus traffic. The model is temporarily unavailable. Please tap retry in a moment."
            : (geminiErr.message || "An unexpected error occurred.");

          sendEvent('error', { message: clientErrorMsg });
        } finally {
          activeToolStatusSink = null;
          // If an unrecoverable stream error occurred, suppress 'done' event completely
          if (!hasStreamError) {
            if (inlineQuizzes.length === 0) finalText = finalText.replace(/\[QUIZ_\d+\]/g, '').trim();
            if (inlineSnapshots.length === 0) finalText = finalText.replace(/\[SNAPSHOT_\d+\]/g, '').trim();
            if (inlineFlashcards.length === 0) finalText = finalText.replace(/\[FLASHCARD_\d+\]/g, '').trim();
            if (inlineA2uiSurfaces.length === 0) finalText = finalText.replace(/\[A2UI_[a-zA-Z0-9_\-]+\]/g, '').trim();

            console.log(
              `🏁 [MIRON COMPLETED] runtime=${elapsed()} provider=${activeProvider} textLen=${finalText.length} snapshots=${inlineSnapshots.length} quizzes=${inlineQuizzes.length} flashcards=${inlineFlashcards.length} a2ui=${inlineA2uiSurfaces.length} thoughts=${extractedThoughts.length} uiCommand=${JSON.stringify(uiCommand)} preview=${JSON.stringify(finalText.slice(0, 180))}`
            );

            mark('edge_total');
            sendEvent('done', {
              snapshots: inlineSnapshots,
              quizzes: inlineQuizzes,
              flashcards: inlineFlashcards,
              a2ui_surfaces: inlineA2uiSurfaces,
              ui_command: uiCommand,
              thoughts: extractedThoughts,
              telemetry: {
                provider_used: bridgeProviderUsed,
                fallback_reason: bridgeFallbackReason,
                edge_ms: tMarks,
                phone: bridgePhoneTelemetry
              }
            });
          }

          controller.close();
        }
      }
    });

    return new Response(stream, {
      headers: {
        ...corsHeaders,
        "Content-Type": "text/event-stream; charset=utf-8",
        "Cache-Control": "no-cache, no-transform",
        "Connection": "keep-alive",
        "X-Accel-Buffering": "no"
      }
    });

  } catch (error) {
    console.error(`[MIRON FATAL] ${error.message}`);
    return new Response(JSON.stringify({ error: error.message }), { status: 500, headers: corsHeaders });
  }
});