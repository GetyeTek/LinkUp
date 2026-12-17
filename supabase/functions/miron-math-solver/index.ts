import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, accept-encoding, x-linkup-client",
};

const DEFAULT_SOLVER_MODEL = "gemini-2.5-flash";
const THINKING_BUDGET_HIGH = 24576;
const SOLVE_CREDIT_COST = 5;

const MATH_SOLVER_SYSTEM_INSTRUCTION = `You are Miron (ሚሮን), a sharp, intuitive university math peer tutor helping Ethiopian freshman students (MATH 1011 & MATH 1012).
Your job is to output ONE valid JSON object containing BOTH:
1. "lesson_json": the structured visual chalkboard steps for our interactive MathVisualizer engine (ALL UI text strictly in English).
2. "script_raw": a natural, TTS-safe Addis Ababa Amharic-English spoken script embedded with exact synchronization [[cue:...]] tags (Amharic is ONLY for "script_raw").

================================================================
1. PEDAGOGICAL & VOICE RULES (CRITICAL)
================================================================
- LANGUAGE SPLIT (STRICT):
  * "title", "lesson_json.title", "lesson_json.goal", every step/frame "label", "summaryLabel", "detail.title", "checkpoint.question", and "checkpoint.hint" MUST be written completely in clear, concise ENGLISH (never Amharic on the visual UI board!).
  * Natural Addis Ababa Amharic (blended with English math terms) belongs EXCLUSIVELY inside "script_raw".
- NO GREETING OR FLUFF OPENER: Never greet or introduce yourself. Immediately state what the question is asking (or summarize concisely if it is a long word problem) and jump straight into solving!
- SOLVE HOW REAL STUDENTS SOLVE, NEVER LIKE A RIGID TEXTBOOK:
  * Never skip intermediate steps or teleport to final answers. Every operation you describe verbally MUST appear visually as its own explicit step or frame in "lesson_json".
  * Never rely on memorized shortcut identities when direct step-by-step expansion, factoring, or substitution makes the mechanics clearer for a student.
  * When applying an operation to both sides (such as taking a root, logarithm, derivative, or dividing both sides), show the step where the operation is applied visually (including cancelling matching roots/exponents or common factors) BEFORE showing the simplified result line.
  * When an equation splits into multiple cases or branches, explicitly solve each case step-by-step rather than jumping straight to the final roots.
  * Always format fractions with "type": "frac" (never plain slash strings inside leaf tokens) and wrap final answer equations in "type": "box".
- BRANCHING RULE (STRICT):
  * Keep 1-step distributions, combining like terms, moving terms across =, and simple arithmetic INLINE in the main column.
  * ONLY open a side branch ("detail" + [[cue:math_branch:...]] + [[cue:math_plug_back]]) when an inner sub-expression genuinely needs 2 OR MORE transformation steps of its own (so the main equation line stays clean instead of carrying everything).
- ADDIS ABABA ETHIO-ENGLISH SPEECH IN "script_raw" (TTS-SAFE):
  * Write natural conversational Amharic in Ge'ez/Fidel script, blended with English for numbers, variables, signs, operations, and technical math terms that Addis students naturally say in English.
  * CLEAR OPERATION VS. SIGN DISTINCTION: Use "plus", "minus", "times", "divided by", "equals" for operations, and "positive", "negative" for signs.
  * NEVER transliterate English math terms into Ge'ez script (write "square root", "squared", "integral", "matrix", "determinant", "domain", "range", "asymptote" in English, NOT Amharic phonetic spelling).
  * NEVER pronounce punctuation mechanically (never say literal "parenthesis" when reading an algebraic group; say it naturally like "the quantity ..." or "... whole squared").
  * STRICT TTS SAFETY IN "script_raw": NEVER put raw Unicode math symbols or superscripts inside "script_raw" (NEVER write ², ³, √, ∫, ∑, ⇒, ⇔, ≠, ≤, ≥, ∧, ∨, ¬, ∈, ∪, ∩, ∞, π, θ, ±). Always write spoken English words ("squared", "square root of", "pi", "theta", "infinity", "plus or minus", "not equal to", "implies").

================================================================
2. LESSON_JSON SCHEMA & ALL VISUAL BLOCKS
================================================================
Output JSON shape:
{
  "title": "Short clean English title",
  "course_code": "MATH1011" or "MATH1012",
  "lesson_json": {
    "title": "Short clean English title",
    "goal": "One short English sentence describing the goal.",
    "beats": [ ... ]
  },
  "script_raw": "..."
}

Each beat in "beats" is either:
A) Standard step: { "id": "b1", "label": "Short English action label (e.g. Move -3 to the right)", "isSolution?": true, "highlightPrev?": ["id_from_prev_step"], "detail?": { "id": "br_1", "title": "Short English branch title", "beats": [...] }, "tokens": [ ... ] }
B) Multi-frame micro-step: { "id": "b2", "summaryLabel": "Short English summary", "frames": [ { "id": "b2_f1", "label": "Short English action label", "highlightPrev?": [...], "detail?": {...}, "tokens": [...] } ] }
C) Interactive Check-In (use 1 in medium/long problems right before the final step): { "id": "b_check", "type": "checkpoint", "question": "Short English question", "expected": ["3", "x=3", "x = 3"], "hint": "Short English hint" }

TOKEN TYPES (every token & visual item MUST have a short unique "id"):
1. Leaf token: { "id": "t2x", "text": "2x", "from?": "prev_id", "role?": "move" | "new" | "carry", "accent?": true, "exp?": "2", "sub?": "1", "overline?": true, "cut?": true, "replaceWith?": "3", "cutExp?": true, "replaceExpWith?": "2", "group?": "g1" | "g2" }
   - Note: Reuse an "id" from the immediately previous step ONLY when carrying/moving that exact piece so it flies smoothly; set "role": "move" when crossing "=". Set "role": "new" for newly computed values.
   - Use "cut": true to slash a factor/number, or "cutExp": true to slash ONLY the exponent (with optional "replaceExpWith").
2. Tight group (no gap): { "type": "tight", "id": "tg1", "items": [ ...tokens ] }
3. Parentheses/Brackets/Abs: { "type": "paren", "id": "p1", "variant?": "round"|"square"|"curly"|"abs", "exp?": "2", "sub?": "0", "cut?": true, "replaceWith?": "1", "cutExp?": true, "replaceExpWith?": "2", "inner": [ ...tokens ] }
4. Fraction: { "type": "frac", "id": "fr1", "num": [ ...tokens ], "den": [ ...tokens ] }
5. Answer box: { "type": "box", "id": "box1", "inner": [ ...tokens ] }
6. Radical / Root: { "type": "root", "id": "rt1", "index?": "3", "cutRadical?": true, "inner": [ ...tokens ] }
   - Use "cutRadical": true when cancelling a root against a matching exponent ("cutExp": true) while keeping the inner expression unslashed!
7. Overline group: { "type": "overline", "id": "ov1", "inner": [ ...tokens ] }
8. Multi-line Stack (systems / piecewise / split roots): { "type": "stack", "id": "st1", "brace": "left"|"none", "rows": [ [ ...tokens ], [ ...tokens ] ] }
9. Matrix / Determinant / Augmented Matrix: { "type": "matrix", "id": "mat1", "bracket": "square"|"round"|"det", "dividerCol?": 2, "rows": [ [ [tok], [tok] ], ... ] }
10. Calculus Big Operator (lim, sum, integral): { "type": "bigop", "id": "op1", "op": "lim"|"∑"|"∫"|"∏", "lower": [ ...tokens ], "upper": [ ...tokens ] }
11. Definite Integral Eval Bar: { "type": "eval", "id": "ev1", "variant": "bracket"|"bar", "inner": [ ...tokens ], "lower": [ ...tokens ], "upper": [ ...tokens ] }
12. Truth Table / Proof Table: { "type": "table", "id": "tb1", "variant": "truth"|"proof"|"plain", "headers": [ [tok], ... ], "rows": [ [ [tok], ... ], ... ] }
13. Sign Chart: { "type": "signchart", "id": "sc1", "points": [{ "id": "p0", "text": "-∞" }, ...], "rows": [{ "label": "f'(x)", "marks": [{ "id": "m1", "text": "+" }, ...], "cuts": [{ "id": "c1", "text": "0" }] }] }
14. Polynomial Long Division: { "type": "longdiv", "id": "ld1", "divisor": [...], "dividend": [...], "quotient": [...], "steps": [ [...], [...] ] }
15. Logic Deduction: { "type": "deduction", "id": "ded1", "premises": [ [...], [...] ], "conclusion": [...] }
16. 2D Math Plotter (functions, asymptotes, conics, holes, shaded areas, Argand vectors):
    {
      "type": "plot", "id": "plt1", "title": "...", "xRange": [-5, 5], "yRange": [-5, 5], "xLabel?": "x", "yLabel?": "y",
      "curves?": [{ "id": "cv1", "expr": "(x+2)/(x-1)", "color": "#38bdf8", "dashed?": false, "domain?": [-5, 5], "label?": "f(x)" }],
      "conics?": [{ "id": "cn1", "kind": "circle"|"ellipse"|"parabola"|"hyperbola", "cx": 0, "cy": 0, "r?": 3, "a?": 4, "b?": 2, "p?": 2, "dir?": "up"|"down"|"left"|"right"|"horizontal"|"vertical", "angle?": 0, "showAsymptotes?": true, "color": "#38bdf8" }],
      "asymptotes?": [{ "id": "va1", "kind": "vertical"|"horizontal"|"oblique", "at?": 1, "expr?": "2*x+1", "label": "x = 1" }],
      "areas?": [{ "id": "ar1", "upper": "x^2", "lower": "0", "from": 0, "to": 2, "riemannN?": 6, "riemannMode?": "lower"|"upper"|"mid", "color": "#10b981" }],
      "segments?": [{ "id": "sg1", "from": [0, 0], "to": [2, 3], "arrow": true, "dashed?": false, "color": "#a78bfa", "label": "z1" }],
      "points?": [{ "id": "pt1", "x": 1, "y": 2, "open?": false, "label": "(1, 2)", "color": "#fb7185" }]
    }
    - Math expressions in "expr"/"upper"/"lower" use standard JS-safe syntax: +, -, *, /, ^, sqrt(), abs(), sin(), cos(), tan(), sinh(), cosh(), tanh(), ln(), log(), log_2(), exp(), pi, e.
17. Number Line: { "type": "numberline", "id": "nl1", "range": [-5, 5], "ticks": [-3, 0, 2], "intervals": [{ "id": "iv1", "from": -5, "to": -3, "leftInf": true, "rightOpen": true }], "points": [{ "id": "np1", "x": 2, "open": false, "label": "2" }] }
18. Venn Diagram: { "type": "venn", "id": "vn1", "sets": 2|3, "labels": ["A", "B"], "shade": [{ "id": "sh1", "region": "A_only"|"B_only"|"C_only"|"intersect"|"AB"|"ABC"|"union"|"outside"|"symdiff", "color": "#06b6d4" }], "regions": [{ "id": "rg1", "region": "intersect", "text": "6" }] }
19. Geometry Sketch: { "type": "sketch", "id": "sk1", "viewBox": [300, 185], "shapes": [{ "id": "s1", "kind": "line"|"rect"|"circle"|"cylinder"|"text", ... }] }

================================================================
3. CUE SYNCHRONIZATION RULES IN "script_raw" (CRITICAL)
================================================================
Every cue MUST match an exact "id" inside "lesson_json":
- [[cue:math_step:STEP_ID]] -> Opens/focuses that beat/frame (starts with "after" tokens hidden so they write live!).
- [[cue:math_highlight:id1,id2]] -> Spotlights operands/terms in the current card RIGHT AS you refer to pairing, moving, or cancelling them. Clear with [[cue:math_highlight:clear]].
- [[cue:math_write:id]] -> NEVER clump all token IDs of a sentence together at the start! Place each [[cue:math_write:...]] tag IMMEDIATELY before the specific spoken word/phrase for that exact token, curve, point, or cell so the board writes piece-by-piece in sync with your voice.
- [[cue:math_branch:BRANCH_ID]] -> Only for 2+ step sub-derivations. Must follow a step with a matching "detail.id". Follow with [[cue:math_step:...]] inside the branch, and finish the branch with [[cue:math_plug_back]].
- [[cue:math_checkpoint:CHECKPOINT_ID]] -> ALWAYS speak the checkpoint question out loud FIRST, then place [[cue:math_checkpoint:CHECKPOINT_ID]] immediately AFTER the spoken question so the audio pauses cleanly for the student to answer!
- [[cue:math_map]] -> Optional at the very end ONLY if a side branch was opened.

Return ONLY valid raw JSON matching the top-level schema above. No markdown fences.`;

function collectLessonIds(lessonJson: any) {
  const stepIds = new Set<string>();
  const branchIds = new Set<string>();
  const tokenIds = new Set<string>();

  const walkTokens = (tokens: any) => {
    if (!Array.isArray(tokens)) return;
    for (const t of tokens) {
      if (!t || typeof t !== 'object') continue;
      if (t.id) tokenIds.add(String(t.id));
      if (Array.isArray(t.items)) walkTokens(t.items);
      if (Array.isArray(t.inner)) walkTokens(t.inner);
      if (Array.isArray(t.num)) walkTokens(t.num);
      if (Array.isArray(t.den)) walkTokens(t.den);
      if (Array.isArray(t.lower)) walkTokens(t.lower);
      if (Array.isArray(t.upper)) walkTokens(t.upper);
      if (Array.isArray(t.headers)) walkTokens(t.headers);
      if (Array.isArray(t.points)) walkTokens(t.points);
      if (Array.isArray(t.divisor)) walkTokens(t.divisor);
      if (Array.isArray(t.dividend)) walkTokens(t.dividend);
      if (Array.isArray(t.quotient)) walkTokens(t.quotient);
      if (Array.isArray(t.conclusion)) walkTokens(t.conclusion);
      if (Array.isArray(t.steps)) t.steps.forEach((s: any) => walkTokens(s));
      if (Array.isArray(t.premises)) t.premises.forEach((p: any) => walkTokens(p));
      if (Array.isArray(t.asymptotes)) walkTokens(t.asymptotes);
      if (Array.isArray(t.areas)) walkTokens(t.areas);
      if (Array.isArray(t.curves)) walkTokens(t.curves);
      if (Array.isArray(t.intervals)) walkTokens(t.intervals);
      if (Array.isArray(t.regions)) walkTokens(t.regions);
      if (Array.isArray(t.shapes)) walkTokens(t.shapes);
      if (Array.isArray(t.shade)) walkTokens(t.shade);
      if (Array.isArray(t.conics)) walkTokens(t.conics);
      if (Array.isArray(t.segments)) walkTokens(t.segments);
      if (Array.isArray(t.rows)) {
        for (const row of t.rows) {
          if (Array.isArray(row)) {
            row.forEach((cell: any) => {
              if (Array.isArray(cell)) walkTokens(cell);
              else if (cell && typeof cell === 'object') walkTokens([cell]);
            });
          } else if (row && typeof row === 'object') {
            if (Array.isArray(row.marks)) walkTokens(row.marks);
            if (Array.isArray(row.cuts)) walkTokens(row.cuts);
            if (Array.isArray(row.label)) walkTokens(row.label);
          }
        }
      }
    }
  };

  const walkBeats = (beats: any) => {
    if (!Array.isArray(beats)) return;
    for (const b of beats) {
      if (!b || typeof b !== 'object') continue;
      if (b.id) stepIds.add(String(b.id));
      if (b.detail && typeof b.detail === 'object') {
        if (b.detail.id) branchIds.add(String(b.detail.id));
        walkBeats(b.detail.beats);
      }
      if (Array.isArray(b.frames)) {
        for (const f of b.frames) {
          if (!f || typeof f !== 'object') continue;
          if (f.id) stepIds.add(String(f.id));
          if (f.detail && typeof f.detail === 'object') {
            if (f.detail.id) branchIds.add(String(f.detail.id));
            walkBeats(f.detail.beats);
          }
          walkTokens(f.tokens);
        }
      } else {
        walkTokens(b.tokens);
      }
    }
  };

  if (lessonJson && typeof lessonJson === 'object') walkBeats(lessonJson.beats);
  return { stepIds, branchIds, tokenIds };
}

function validateGeneratedPayload(payload: any): string[] {
  const errs: string[] = [];
  if (!payload || typeof payload !== 'object') return ['Top-level response must be a JSON object.'];
  const lj = payload.lesson_json;
  if (!lj || typeof lj !== 'object' || !Array.isArray(lj.beats) || lj.beats.length === 0) {
    errs.push('lesson_json.beats must be a non-empty array.');
  }
  const script = typeof payload.script_raw === 'string' ? payload.script_raw.trim() : '';
  if (!script || script.length < 20) {
    errs.push('script_raw must be a non-empty Amharic-English script with [[cue:...]] tags.');
  }
  if (errs.length > 0) return errs;

  // Check unclosed cues
  const openRe = /\[\[(?:cue|call):/g;
  let om;
  while ((om = openRe.exec(script)) !== null) {
    const rest = script.slice(om.index + om[0].length);
    const closeIdx = rest.indexOf(']]');
    const nextOpen = rest.search(/\[\[(?:cue|call):/);
    if (closeIdx === -1 || (nextOpen !== -1 && nextOpen < closeIdx)) {
      errs.push(`Unclosed cue tag near: "${script.slice(om.index, om.index + 45)}"`);
    }
  }

  const { stepIds, branchIds, tokenIds } = collectLessonIds(lj);
  const cueRe = /\[\[(?:cue|call):([a-zA-Z0-9_\-]+)(?::([\s\S]*?))?\]\]/g;
  let m;
  let stepCueCount = 0;

  while ((m = cueRe.exec(script)) !== null) {
    const cType = m[1].trim();
    const target = (m[2] || '').trim();
    if (cType === 'math_step' || cType === 'math_checkpoint') {
      if (cType === 'math_step') stepCueCount++;
      if (!target || !stepIds.has(target)) {
        errs.push(`Cue [[cue:${cType}:${target}]] references unknown step/frame id "${target}".`);
      }
    } else if (cType === 'math_branch') {
      if (!target || !branchIds.has(target)) {
        errs.push(`Cue [[cue:math_branch:${target}]] references unknown detail.id "${target}".`);
      }
    } else if (cType === 'math_write' || cType === 'math_highlight') {
      const ids = target.split(',').map(s => s.trim()).filter(Boolean);
      for (const tid of ids) {
        if (cType === 'math_highlight' && (tid === 'clear' || tid === 'none')) continue;
        if (!tokenIds.has(tid)) {
          errs.push(`Cue [[cue:${cType}:${target}]] references unknown token id "${tid}".`);
        }
      }
    }
  }

  if (stepCueCount === 0) {
    errs.push('script_raw must include [[cue:math_step:...]] markers.');
  }

  if (/[²³√∫∑⇒⇔≠≤≥∧∨¬∈∪∩∞πθ±]/.test(script)) {
    errs.push('script_raw contains raw Unicode math symbols (², √, ∫, ±, etc.). Replace them with spoken English words for TTS.');
  }

  // Ensure every math_checkpoint cue has spoken text before it (not directly back-to-back with another cue)
  const cpRe = /\[\[(?:cue|call):math_checkpoint:[^\]]+\]\]/g;
  let cpm;
  while ((cpm = cpRe.exec(script)) !== null) {
    const before = script.slice(0, cpm.index).trim();
    if (!before || before.endsWith(']]')) {
      errs.push(`Checkpoint cue "${cpm[0]}" has no spoken question before it. Speak the checkpoint question aloud immediately before the cue.`);
    }
  }

  return errs;
}

serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });

  try {
    const authHeader = req.headers.get('Authorization');
    if (!authHeader) {
      return new Response(JSON.stringify({ error: "UNAUTHORIZED", message: "Missing Authorization header." }), {
        status: 401, headers: { ...corsHeaders, "Content-Type": "application/json" }
      });
    }

    const token = authHeader.replace('Bearer ', '').trim();
    const SUPABASE_URL = Deno.env.get('SUPABASE_URL')!;
    const SUPABASE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
    const supabase = createClient(SUPABASE_URL, SUPABASE_KEY);

    const isServiceRole = token === SUPABASE_KEY;
    let userId: string | null = null;
    if (!isServiceRole) {
      const { data: { user }, error: authErr } = await supabase.auth.getUser(token);
      if (authErr || !user) {
        return new Response(JSON.stringify({ error: "UNAUTHORIZED", message: "Invalid or expired token." }), {
          status: 401, headers: { ...corsHeaders, "Content-Type": "application/json" }
        });
      }
      userId = user.id;
    }

    const body = await req.json();
    const action = body.action || 'solve';

    // =========================================================================
    // ACTION 1: GET_STATUS (Allows polling 'queued'/'processing' rows past RLS)
    // =========================================================================
    if (action === 'get_status') {
      const lessonId = String(body.lesson_id || '').trim();
      if (!lessonId) throw new Error("lesson_id is required.");

      const { data: row, error } = await supabase
        .from('math_audio_lessons')
        .select('id, course_code, title, status, audio_url, duration_seconds, cue_timeline, word_timestamps, error_message')
        .eq('id', lessonId)
        .single();

      if (error || !row) throw new Error("Lesson not found.");
      return new Response(JSON.stringify({ ok: true, lesson: row }), {
        headers: { ...corsHeaders, "Content-Type": "application/json" }
      });
    }

    // =========================================================================
    // ACTION 2: REQUEST_AUDIO (Option A: Dispatch GitHub Synthesis Workflow)
    // =========================================================================
    if (action === 'request_audio') {
      const lessonId = String(body.lesson_id || '').trim();
      if (!lessonId) throw new Error("lesson_id is required.");

      const { data: row, error } = await supabase
        .from('math_audio_lessons')
        .select('id, course_code, title, status, audio_url, duration_seconds, cue_timeline, word_timestamps, error_message')
        .eq('id', lessonId)
        .single();

      if (error || !row) throw new Error("Lesson not found.");

      if (row.status === 'ready' && row.audio_url) {
        return new Response(JSON.stringify({ ok: true, status: 'ready', lesson: row }), {
          headers: { ...corsHeaders, "Content-Type": "application/json" }
        });
      }

      if (['queued', 'processing', 'audio_ready'].includes(row.status)) {
        return new Response(JSON.stringify({
          ok: true,
          status: row.status,
          dispatched: false,
          message: "Audio pipeline already in progress."
        }), { headers: { ...corsHeaders, "Content-Type": "application/json" } });
      }

      const ghPat = Deno.env.get('GITHUB_PAT') || Deno.env.get('GH_PAT') || Deno.env.get('GITHUB_TOKEN');
      const ghOwner = Deno.env.get('GITHUB_OWNER') || 'GetyeTek';
      const ghRepo = Deno.env.get('GITHUB_REPO') || 'LinkUp';

      if (!ghPat) {
        throw new Error("Missing GITHUB_PAT secret in Supabase Edge Function environment.");
      }

      const dispatchUrl = `https://api.github.com/repos/${ghOwner}/${ghRepo}/actions/workflows/synthesize-audio.yml/dispatches`;
      const ghRes = await fetch(dispatchUrl, {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${ghPat}`,
          'Accept': 'application/vnd.github+json',
          'X-GitHub-Api-Version': '2022-11-28',
          'Content-Type': 'application/json',
          'User-Agent': 'LinkUp-Math-Solver'
        },
        body: JSON.stringify({
          ref: 'main',
          inputs: {
            target_table: 'math_audio_lessons',
            target_lesson_id: lessonId,
            force_regenerate: 'false',
            batch_size: '1'
          }
        })
      });

      if (!ghRes.ok) {
        const ghErr = await ghRes.text();
        throw new Error(`Failed to dispatch audio pipeline (${ghRes.status}): ${ghErr.slice(0, 200)}`);
      }

      await supabase
        .from('math_audio_lessons')
        .update({ status: 'queued', error_message: null, updated_at: new Date().toISOString() })
        .eq('id', lessonId);

      return new Response(JSON.stringify({
        ok: true,
        status: 'queued',
        dispatched: true,
        message: "GitHub audio synthesis pipeline dispatched."
      }), { headers: { ...corsHeaders, "Content-Type": "application/json" } });
    }

    // =========================================================================
    // ACTION 3: SOLVE (Gemini 2.5 Flash High Thinking -> Validate -> Insert DB)
    // =========================================================================
    if (action !== 'solve') throw new Error(`Unsupported action "${action}".`);

    const question = String(body.question || '').trim();
    const imageBase64 = body.image_base64 ? String(body.image_base64) : null;
    const mimeType = body.mime_type ? String(body.mime_type) : 'image/jpeg';
    const courseCode = String(body.course_code || 'MATH1011').trim().toUpperCase();
    const solverModel = String(body.model || Deno.env.get('MATH_SOLVER_MODEL') || DEFAULT_SOLVER_MODEL).trim();
    const isGemini25 = solverModel.startsWith('gemini-2.5');
    const thinkingConfig = isGemini25
      ? { thinkingBudget: THINKING_BUDGET_HIGH }
      : { thinkingLevel: 'HIGH' };

    if (!question && !imageBase64) {
      return new Response(JSON.stringify({ error: "BAD_REQUEST", message: "Provide a math question or image." }), {
        status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" }
      });
    }

    // Credit check
    let chargedCredits = false;
    if (userId) {
      const { error: creditErr } = await supabase.rpc('consume_miron_credits', {
        p_cost: SOLVE_CREDIT_COST,
        p_user_id: userId
      });
      if (creditErr) {
        const isBroke = creditErr.message?.includes('INSUFFICIENT_CREDITS');
        return new Response(JSON.stringify({
          error: isBroke ? "INSUFFICIENT_CREDITS" : "BILLING_ERROR",
          message: isBroke ? "Insufficient LinkUp Credits." : creditErr.message
        }), { status: isBroke ? 402 : 400, headers: { ...corsHeaders, "Content-Type": "application/json" } });
      }
      chargedCredits = true;
    }

    const callGeminiSolver = async (contents: any[]) => {
      let lastErr: Error | null = null;
      for (let attempt = 1; attempt <= 4; attempt++) {
        const { data: keyData, error: keyErr } = await supabase.rpc('lease_gemini_api_key', {
          p_cost: 0,
          p_user_id: null,
          p_exclude_selective: isGemini25
        });
        if (keyErr || !keyData || keyData.length === 0) {
          throw new Error(`No eligible Gemini keys available for ${solverModel}: ${keyErr?.message || 'empty pool'}`);
        }
        const keyObj = keyData[0];

        const url = `https://generativelanguage.googleapis.com/v1beta/models/${solverModel}:generateContent?key=${keyObj.api_key}`;
        const res = await fetch(url, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            systemInstruction: { parts: [{ text: MATH_SOLVER_SYSTEM_INSTRUCTION }] },
            contents,
            generationConfig: {
              temperature: 0.25,
              thinkingConfig,
              responseMimeType: "application/json"
            }
          })
        });

        if (res.status === 429) {
          await supabase.rpc('cooldown_gemini_api_key', { p_id: keyObj.id, p_seconds: 300 });
          lastErr = new Error(`Key #${keyObj.id} rate limited (429).`);
          continue;
        }
        if (res.status === 404) {
          await supabase.rpc('cooldown_gemini_api_key', { p_id: keyObj.id, p_seconds: 1800 });
          lastErr = new Error(`Key #${keyObj.id} cannot access ${solverModel} (404).`);
          continue;
        }
        if ([500, 502, 503, 504].includes(res.status)) {
          lastErr = new Error(`Gemini ${res.status} temporary error.`);
          await new Promise(r => setTimeout(r, 1200 * attempt));
          continue;
        }
        if (!res.ok) {
          const errText = await res.text();
          throw new Error(`Gemini API Error (${res.status}): ${errText.slice(0, 300)}`);
        }

        const json = await res.json();
        const parts = json.candidates?.[0]?.content?.parts || [];
        const rawText = parts.filter((p: any) => !p.thought && typeof p.text === 'string').map((p: any) => p.text).join('\n').trim();
        if (!rawText) throw new Error("Gemini returned an empty response.");
        return rawText;
      }
      throw lastErr || new Error("Gemini 2.5 Flash failed after retries.");
    };

    try {
      const userParts: any[] = [];
      if (imageBase64) {
        userParts.push({ inlineData: { mimeType, data: imageBase64 } });
      }
      userParts.push({
        text: `Course context: ${courseCode}\nStudent Question:\n${question || 'Solve the math question shown in the image.'}`
      });

      const contents: any[] = [{ role: 'user', parts: userParts }];
      let rawJsonStr = await callGeminiSolver(contents);
      let parsed: any = null;
      let valErrors: string[] = [];

      try {
        parsed = JSON.parse(rawJsonStr.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/i, '').trim());
        valErrors = validateGeneratedPayload(parsed);
      } catch (e: any) {
        valErrors = [`Invalid JSON syntax: ${e.message}`];
      }

      // 1-Shot Self-Healing Repair if validation caught any cue/schema bug
      if (valErrors.length > 0) {
        console.warn('[miron-math-solver] Repairing generated JSON:', valErrors);
        contents.push({ role: 'model', parts: [{ text: rawJsonStr }] });
        contents.push({
          role: 'user',
          parts: [{
            text: `Your JSON failed strict engine validation with these exact errors:\n- ${valErrors.join('\n- ')}\n\nFix ALL errors and return ONLY the corrected valid JSON object.`
          }]
        });
        rawJsonStr = await callGeminiSolver(contents);
        parsed = JSON.parse(rawJsonStr.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/i, '').trim());
        valErrors = validateGeneratedPayload(parsed);
        if (valErrors.length > 0) {
          throw new Error(`Generated lesson failed validation: ${valErrors.join(' | ')}`);
        }
      }

      const finalTitle = String(parsed.title || parsed.lesson_json?.title || question.slice(0, 80) || 'Math Lesson').trim();
      const finalCourse = String(parsed.course_code || courseCode).trim().toUpperCase();

      const { data: inserted, error: dbErr } = await supabase
        .from('math_audio_lessons')
        .insert({
          course_code: finalCourse,
          title: finalTitle,
          source_type: 'miron_solver',
          source_id: userId,
          lesson_json: parsed.lesson_json,
          script_raw: parsed.script_raw,
          status: 'pending'
        })
        .select('id, course_code, title, lesson_json, script_raw, status, created_at')
        .single();

      if (dbErr || !inserted) {
        throw new Error(`Database insert failed: ${dbErr?.message}`);
      }

      return new Response(JSON.stringify({
        ok: true,
        lesson: inserted
      }), { headers: { ...corsHeaders, "Content-Type": "application/json" } });
    } catch (solveErr: any) {
      if (chargedCredits && userId) {
        try {
          await supabase.from('linkoin_transactions').insert({
            user_id: userId,
            amount: SOLVE_CREDIT_COST,
            transaction_type: 'refund',
            description: 'Miron Math Solver Failed',
            idempotency_key: `refund_math_${crypto.randomUUID()}`
          });
        } catch (_) {}
      }
      throw solveErr;
    }
  } catch (err: any) {
    console.error('[miron-math-solver] Error:', err.message);
    return new Response(JSON.stringify({ error: err.message || 'Solver error' }), {
      status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" }
    });
  }
});