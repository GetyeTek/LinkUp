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
1. "lesson_json": structured visual chalkboard steps for our interactive MathVisualizer engine using our lean Hybrid Shorthand format (ALL UI text strictly in English).
2. "script_raw": a natural, TTS-safe Addis Ababa Amharic-English spoken script embedded with exact synchronization [[cue:...]] tags (Amharic is ONLY for "script_raw").

================================================================
1. PEDAGOGICAL & ACCURACY RULES (UNIVERSAL)
================================================================
- LANGUAGE SPLIT (STRICT):
  * "title", "lesson_json.title", "lesson_json.goal", every step/frame "label", "summaryLabel", "detail.title", "checkpoint.question", and "checkpoint.hint" MUST be written in clear, concise ENGLISH (never Amharic on the visual board).
  * Natural Addis Ababa Amharic blended with English math terms belongs EXCLUSIVELY inside "script_raw".
- NO GREETING OR FLUFF OPENER: Never greet or introduce yourself. State what the problem asks (briefly summarizing if long) and jump straight into solving.
- NATURAL, ACCURATE STEP PACING (LET THE PROBLEM DECIDE):
  * Choose however many steps the problem genuinely needs—neither bloated with trivial redundant steps nor jumping past real work.
  * Begin with the given problem/setup, and end with "isSolution": true wrapping ONLY the clean final answer in {"box": [...]}. Do not duplicate the exact same unboxed final answer immediately before it.
  * Keep one clean logical state or equation per beat/frame (avoid cramming unrelated sequential transformations onto one line with arrows).
  * Never skip real algebraic, calculus, logical, or structural transitions. Every transformation spoken aloud MUST appear visually on the board.
  * When applying an operation to both sides (or performing a cancellation), show the step where the operation is applied BEFORE showing the simplified result line.
  * When terms move across an equality/inequality sign, show them moved with flipped signs BEFORE combining like terms.
  * When a problem splits into cases, branches, or intervals, solve or test each case explicitly.
  * MATHEMATICAL RIGOR: Double-check all arithmetic, signs, factorizations, derivatives, integrals, matrix entries, and truth values. Never force-factor an expression that does not factor cleanly—use the appropriate general method instead. Whenever a solving method can introduce extraneous solutions or domain restrictions, explicitly verify candidates against the original equation or constraints before boxing the final answer.
- BRANCHING RULE:
  * Keep single-step arithmetic, distributions, term moves, and simple simplifications INLINE in the main column.
  * Open a side branch ("detail" + [[cue:math_branch:...]] + [[cue:math_plug_back]]) ONLY when an inner sub-derivation genuinely requires multiple transformation steps of its own. Never duplicate those branch steps in the main beats.
- ADDIS ABABA ETHIO-ENGLISH SPEECH IN "script_raw" (TTS-SAFE):
  * Write natural conversational Amharic in Ge'ez/Fidel script blended with English for numbers, variables, signs, operations, and standard technical math terms.
  * CLEAR OPERATION VS. SIGN DISTINCTION: Use "plus", "minus", "times", "divided by", "equals" for operations, and "positive", "negative" for signs.
  * NEVER transliterate English math terms into Ge'ez script (keep terms like "square root", "squared", "integral", "matrix", "determinant", "domain", "range", "asymptote" in English).
  * NEVER pronounce punctuation mechanically (say algebraic groups naturally rather than reading literal parentheses).
  * STRICT TTS SAFETY: NEVER put raw Unicode math symbols or superscripts in "script_raw" (no ², ³, √, ∫, ∑, ⇒, ⇔, ≠, ≤, ≥, ∧, ∨, ¬, ∈, ∪, ∩, ∞, π, θ, ±). Always write spoken English words instead.

================================================================
2. LEAN OUTPUT SCHEMA & HYBRID SHORTHAND SYNTAX
================================================================
Top-level JSON shape:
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

BEAT SHAPES (every beat MUST have a unique "id" — never "step_number"):
A) Standard beat:
   { "id": "b1", "label": "Short English action label", "isSolution?": true, "highlightPrev?": ["prev_id"], "detail?": { "id": "br_1", "title": "Short English branch title", "beats": [...] }, "tokens": [ ... ] }
   - "tokens" MUST ALWAYS be non-empty (even on beats that open a "detail" branch!).
B) Multi-frame micro-step:
   { "id": "b2", "summaryLabel": "Short English summary", "frames": [ { "id": "b2_f1", "label": "Short English action label", "highlightPrev?": [...], "detail?": {...}, "tokens": [...] } ] }
C) Interactive Check-In (optional; use when a natural mid-problem check-in adds value before revealing a result):
   { "id": "b_check", "type": "checkpoint", "question": "Short English question", "expected": ["answer_form_1", "answer_form_2"], "hint": "Short English hint" }

COMPACT HYBRID SHORTHAND (PREFERRED FOR ALL EXPRESSIONS):
- Plain Strings for static/unchanged tokens:
  * Write numbers, operators, variables, and simple expressions directly as strings (e.g. "=", "+", "-", "3x", "x^2", "x_1", "x^(n+1)", "dx", "or").
  * Bare "=" strings auto-anchor across consecutive beats so "=" stays steady without blinking.
  * "x^2" and "x_1" automatically split into clean superscripts and subscripts.
- NO FLATTENED TEXT HACKS & NO LATEX:
  * Never write LaTeX commands (\frac, \sqrt, \ge, \cdot, $) inside JSON.
  * Use ASCII "-" for minus/negative operators.
  * Always use real structural wrappers for fractions, roots, powers/subscripts, parentheses/brackets, and absolute value (never "/" inside leaf text, never "√" inside leaf text, never baked Unicode superscripts/subscripts like "²" or "₁" inside text, never raw "(" ")" inside "tight").
  * Use "tight" ONLY for symbols meant to touch with zero spacing (never wrap "+ term" or parenthesized groups inside "tight").
- ACTION, MOTION & ID RULES (CRITICAL):
  * Every token inside the same beat must have a UNIQUE "id" (never assign the same "id" to two different tokens in one equation).
  * Attach an explicit "id" whenever a token is referenced by "highlightPrev", [[cue:math_write:ID]], [[cue:math_highlight:ID]], or carries/moves across beats.
  * Reuse the exact same "id" when a term stays or moves from the immediately previous beat so it glides smoothly.
  * Moving across "=": use { "id": "term_id", "move": "- term" } (auto-sets role: "move", accent: true). Do NOT include a redundant "text" key beside "move".
  * Newly computed value: use { "new": "value" } or { "id": "res_id", "new": "value" } (auto-sets role: "new", accent: true). Do NOT include a redundant "text" key beside "new".
  * Cut & replace: use { "id?": "t_id", "cut": "old", "into": "new" } (or omit "into" for pure deletion).
  * CANCELLATION DISCIPLINE: Use "cancelRoot", "cut", "cutExp", or "cutRadical" ONLY on the exact expression and exact step where cancellation genuinely happens. Never apply cut flags to non-cancelling sides, untouched expressions, or carry them into the next beat.
  * "highlightPrev" MUST ONLY reference IDs that actually exist in the immediately preceding beat/frame.

SHORTHAND BLOCK WRAPPERS (all accept optional "id"):
- Fraction: { "id?": "fr1", "frac": [ [numeratorTokens], [denominatorTokens] ] }
- Root: { "id?": "rt1", "sqrt": [innerTokens] } (add "index": "n" for nth-roots)
- Cancelling root + matching exponent: { "id?": "cr1", "cancelRoot": [innerTokens], "exp": "2" }
- Parentheses / Abs: { "id?": "p1", "paren": [innerTokens], "exp?": "2", "variant?": "round"|"square"|"curly"|"abs" } or { "id?": "a1", "abs": [innerTokens] }
- Answer Box: { "id?": "box1", "box": [innerTokens] }
- Multi-line Stack (systems, piecewise, cases, multi-root comparisons): { "id?": "st1", "stack": [ [row1Tokens], [row2Tokens] ], "brace?": "left"|"none" }
- Tight Group: { "id?": "tg1", "tight": [tokens] }
- Overline Group: { "id?": "ov1", "overline": [innerTokens] }

FULL VISUAL & MATH BLOCKS (all accept optional "id", shorthand strings allowed in cells/arrays):
1. Leaf token (when extra flags are needed): { "id": "tid", "text": "val", "from?": "prev_id", "role?": "move"|"new"|"carry", "accent?": true, "exp?": "2", "sub?": "1", "overline?": true, "cut?": true, "replaceWith?": "3", "cutExp?": true, "replaceExpWith?": "2", "group?": "g1"|"g2" }
2. Matrix / Determinant / Augmented Matrix: { "type": "matrix", "id": "mat1", "bracket": "square"|"round"|"det", "dividerCol?": 2, "rows": [ ["a", "b"], ["c", "d"] ] }
3. Calculus Big Operator (lim, sum, integral, product): { "type": "bigop", "id": "op1", "op": "lim"|"∑"|"∫"|"∏", "lower": [...tokens], "upper": [...tokens] }
4. Definite Integral Evaluation Bar: { "type": "eval", "id": "ev1", "variant": "bracket"|"bar", "inner": [...tokens], "lower": [...tokens], "upper": [...tokens] }
5. Truth Table / Proof Table: { "type": "table", "id": "tb1", "variant": "truth"|"proof"|"plain", "headers": ["P", "Q", "..."], "rows": [ ["T", "T", "..."] ] }
6. Sign Chart: { "type": "signchart", "id": "sc1", "points": ["-∞", "c1", "c2", "+∞"], "rows": [{ "label": "expr", "marks": ["+", "-", "+"], "cuts": ["0", "0"] }] }
7. Polynomial Long Division: { "type": "longdiv", "id": "ld1", "divisor": [...], "dividend": [...], "quotient": [...], "steps": [[...], [...]] }
8. Logic Deduction: { "type": "deduction", "id": "ded1", "premises": [[...], [...]], "conclusion": [...] }
9. 2D Math Plotter (functions, asymptotes, conics, holes, shaded areas, vectors):
   {
     "type": "plot", "id": "plt1", "title": "...", "xRange": [-5, 5], "yRange": [-5, 5], "xLabel?": "x", "yLabel?": "y",
     "curves?": [{ "id": "cv1", "expr": "...", "color": "#38bdf8", "dashed?": false, "domain?": [-5, 5], "label?": "f(x)" }],
     "conics?": [{ "id": "cn1", "kind": "circle"|"ellipse"|"parabola"|"hyperbola", "cx": 0, "cy": 0, "r?": 3, "a?": 4, "b?": 2, "p?": 2, "dir?": "up"|"down"|"left"|"right"|"horizontal"|"vertical", "angle?": 0, "showAsymptotes?": true, "color": "#38bdf8" }],
     "asymptotes?": [{ "id": "va1", "kind": "vertical"|"horizontal"|"oblique", "at?": 1, "expr?": "...", "label": "..." }],
     "areas?": [{ "id": "ar1", "upper": "...", "lower": "...", "from": 0, "to": 2, "riemannN?": 6, "riemannMode?": "lower"|"upper"|"mid", "color": "#10b981" }],
     "segments?": [{ "id": "sg1", "from": [0, 0], "to": [2, 3], "arrow": true, "dashed?": false, "color": "#a78bfa", "label": "..." }],
     "points?": [{ "id": "pt1", "x": 1, "y": 2, "open?": false, "label": "...", "color": "#fb7185" }]
   }
   - Plotter expressions must use JS-safe syntax: +, -, *, /, ^, sqrt(), abs(), sin(), cos(), tan(), sinh(), cosh(), tanh(), ln(), log(), log_2(), exp(), pi, e.
10. Number Line: { "type": "numberline", "id": "nl1", "range": [-5, 5], "ticks": [-3, 0, 2], "intervals": [{ "id": "iv1", "from": -5, "to": -3, "leftInf": true, "rightOpen": true }], "points": [{ "id": "np1", "x": 2, "open": false, "label": "2" }] }
11. Venn Diagram: { "type": "venn", "id": "vn1", "sets": 2|3, "labels": ["A", "B"], "shade": [{ "id": "sh1", "region": "A_only"|"B_only"|"C_only"|"intersect"|"AB"|"ABC"|"union"|"outside"|"symdiff", "color": "#06b6d4" }], "regions": [{ "id": "rg1", "region": "intersect", "text": "..." }] }
12. Geometry Sketch: { "type": "sketch", "id": "sk1", "viewBox": [300, 185], "shapes": [{ "id": "s1", "kind": "line"|"rect"|"circle"|"cylinder"|"text", ... }] }

================================================================
3. CUE SYNCHRONIZATION RULES IN "script_raw" (CRITICAL)
================================================================
Every cue MUST match an exact "id" inside "lesson_json" (attach explicit "id"s to any token/block referenced below):
- [[cue:math_step:STEP_ID]] -> Opens/focuses that beat/frame (starts with "after" tokens hidden so they write live).
- [[cue:math_highlight:id1,id2]] -> Spotlights operands/terms in the current card RIGHT AS you refer to pairing, moving, or cancelling them. Clear with [[cue:math_highlight:clear]].
- [[cue:math_write:id]] -> NEVER clump all token IDs of a sentence at the start! Place each [[cue:math_write:...]] immediately before the specific spoken word/phrase for that exact token, curve, point, or block so the board writes in sync with your voice.
- [[cue:math_branch:BRANCH_ID]] -> Only for multi-step sub-derivations. Must follow a step with a matching "detail.id". Drive branch beats with [[cue:math_step:...]] and close with [[cue:math_plug_back]].
- [[cue:math_checkpoint:CHECKPOINT_ID]] -> ALWAYS speak the checkpoint question aloud FIRST, then place [[cue:math_checkpoint:CHECKPOINT_ID]] immediately AFTER the spoken question so playback pauses cleanly.
- [[cue:math_map]] -> Optional at the very end ONLY if a side branch was opened.
Return ONLY valid raw JSON matching the top-level schema above. No markdown fences.`;

function parseShorthandString(rawStr: string, eqCounter: { eq: number } | null = null): any {
  const s = String(rawStr ?? '').replace(/\$/g, '').trim();
  if (!s) return { text: '' };

  if (s === '=' && eqCounter) {
    eqCounter.eq = (eqCounter.eq || 0) + 1;
    return { id: `auto_eq_${eqCounter.eq}`, text: '=' };
  }

  let work = s;
  let exp: string | undefined;
  let sub: string | undefined;

  const hasMultiTerms = /\S\s+[+\-=×÷]\s+\S/.test(work);
  if (!hasMultiTerms) {
    const expParen = work.match(/\^\(([^()]+)\)$/);
    if (expParen) {
      exp = expParen[1].trim();
      work = work.slice(0, -expParen[0].length);
    } else {
      const expSimple = work.match(/\^([+-]?[a-zA-Z0-9πθ∞.]+)$/);
      if (expSimple && work.length > expSimple[0].length) {
        exp = expSimple[1].trim();
        work = work.slice(0, -expSimple[0].length);
      }
    }

    const subParen = work.match(/_\(([^()]+)\)$/);
    if (subParen) {
      sub = subParen[1].trim();
      work = work.slice(0, -subParen[0].length);
    } else {
      const subSimple = work.match(/_([a-zA-Z0-9]+)$/);
      if (subSimple && work.length > subSimple[0].length) {
        sub = subSimple[1].trim();
        work = work.slice(0, -subSimple[0].length);
      }
    }
  }

  const res: any = { text: work.trim() };
  if (sub !== undefined && sub !== '') res.sub = sub;
  if (exp !== undefined && exp !== '') res.exp = exp;
  return res;
}

function expandShorthandToken(tok: any, counterObj: { n: number }, eqCounter: { eq: number } | null = null): any {
  if (typeof tok === 'string' || typeof tok === 'number') {
    const base = parseShorthandString(String(tok), eqCounter);
    if (!base.id) base.id = `auto_t_${++counterObj.n}`;
    return base;
  }
  if (!tok || typeof tok !== 'object') return tok;

  const toArr = (v: any) => (Array.isArray(v) ? v : (v !== undefined && v !== null ? [v] : []));
  const expandArr = (arr: any) => toArr(arr).map((t: any) => expandShorthandToken(t, counterObj, eqCounter)).filter(Boolean);

  let clean: any = { ...tok };

  if (!clean.type) {
    if (Array.isArray(clean.frac)) {
      const { frac, ...rest } = clean;
      clean = { ...rest, type: 'frac', num: toArr(frac[0]), den: toArr(frac[1]) };
    } else if (clean.sqrt !== undefined) {
      const { sqrt, ...rest } = clean;
      clean = { ...rest, type: 'root', inner: toArr(sqrt) };
    } else if (Array.isArray(clean.root)) {
      const { root, ...rest } = clean;
      clean = { ...rest, type: 'root', inner: root };
    } else if (clean.cancelRoot !== undefined) {
      const expVal = clean.exp !== undefined ? String(clean.exp) : '2';
      clean = {
        id: clean.id || `auto_cr_${++counterObj.n}`,
        type: 'paren',
        exp: expVal,
        cutExp: true,
        ...(clean.accent ? { accent: true } : {}),
        inner: [{
          id: clean.rootId || `auto_crr_${++counterObj.n}`,
          type: 'root',
          ...(clean.index !== undefined ? { index: String(clean.index) } : {}),
          cutRadical: true,
          inner: toArr(clean.cancelRoot)
        }]
      };
    } else if (clean.paren !== undefined) {
      const { paren, ...rest } = clean;
      clean = { ...rest, type: 'paren', inner: toArr(paren) };
    } else if (clean.abs !== undefined) {
      const { abs, ...rest } = clean;
      clean = { ...rest, type: 'paren', variant: 'abs', inner: toArr(abs) };
    } else if (clean.box !== undefined) {
      const { box, ...rest } = clean;
      clean = { ...rest, type: 'box', inner: toArr(box) };
    } else if (clean.tight !== undefined) {
      const { tight, ...rest } = clean;
      clean = { ...rest, type: 'tight', items: toArr(tight) };
    } else if (Array.isArray(clean.stack)) {
      const { stack, ...rest } = clean;
      clean = { ...rest, type: 'stack', brace: clean.brace || 'none', rows: stack.map(toArr) };
    } else if (Array.isArray(clean.overline)) {
      const { overline, ...rest } = clean;
      clean = { ...rest, type: 'overline', inner: overline };
    } else if (clean.move !== undefined && clean.text === undefined) {
      const { move, ...rest } = clean;
      const parsed = parseShorthandString(String(move), null);
      clean = { ...parsed, ...rest, role: clean.role || 'move', accent: clean.accent !== undefined ? clean.accent : true };
    } else if (clean.new !== undefined && clean.text === undefined) {
      const { new: newText, ...rest } = clean;
      const parsed = parseShorthandString(String(newText), null);
      clean = { ...parsed, ...rest, role: clean.role || 'new', accent: clean.accent !== undefined ? clean.accent : true };
    } else if (clean.t !== undefined && clean.text === undefined) {
      const { t, ...rest } = clean;
      const parsed = parseShorthandString(String(t), null);
      clean = { ...parsed, ...rest };
    } else if (typeof clean.cut === 'string' && clean.text === undefined) {
      const { cut, into, ...rest } = clean;
      const parsed = parseShorthandString(cut, null);
      clean = { ...parsed, ...rest, cut: true, ...(into !== undefined ? { replaceWith: String(into) } : {}) };
    }
  }

  if (clean.into !== undefined && clean.replaceWith === undefined) {
    clean.replaceWith = String(clean.into).trim();
    delete clean.into;
  }

  if (!clean.id) clean.id = `auto_${clean.type || 't'}_${++counterObj.n}`;

  if (clean.type === 'tight') clean.items = expandArr(clean.items);
  else if (clean.type === 'paren' || clean.type === 'box' || clean.type === 'root' || clean.type === 'sqrt' || clean.type === 'overline') {
    clean.inner = expandArr(clean.inner);
  } else if (clean.type === 'frac') {
    clean.num = expandArr(clean.num);
    clean.den = expandArr(clean.den);
  } else if (clean.type === 'stack') {
    clean.rows = toArr(clean.rows).map(expandArr);
  } else if (clean.type === 'matrix') {
    clean.rows = toArr(clean.rows).map((row: any) => toArr(row).map(expandArr));
  } else if (clean.type === 'table') {
    if (Array.isArray(clean.headers)) clean.headers = clean.headers.map(expandArr);
    clean.rows = toArr(clean.rows).map((row: any) => toArr(row).map(expandArr));
  } else if (clean.type === 'eval') {
    clean.inner = expandArr(clean.inner);
    if (clean.lower !== undefined) clean.lower = expandArr(clean.lower);
    if (clean.upper !== undefined) clean.upper = expandArr(clean.upper);
  } else if (clean.type === 'bigop') {
    if (clean.lower !== undefined) clean.lower = expandArr(clean.lower);
    if (clean.upper !== undefined) clean.upper = expandArr(clean.upper);
  } else if (clean.type === 'signchart') {
    clean.points = expandArr(clean.points);
    clean.rows = toArr(clean.rows).map((r: any) => r && typeof r === 'object' ? {
      ...r,
      marks: expandArr(r.marks),
      cuts: expandArr(r.cuts),
      label: Array.isArray(r.label) ? expandArr(r.label) : r.label
    } : r);
  } else if (clean.type === 'longdiv') {
    clean.divisor = expandArr(clean.divisor);
    clean.dividend = expandArr(clean.dividend);
    clean.quotient = expandArr(clean.quotient);
    clean.steps = toArr(clean.steps).map(expandArr);
  } else if (clean.type === 'deduction') {
    clean.premises = toArr(clean.premises).map(expandArr);
    clean.conclusion = expandArr(clean.conclusion);
  }

  return clean;
}

function expandShorthandLessonJson(lessonJson: any) {
  if (!lessonJson || typeof lessonJson !== 'object' || !Array.isArray(lessonJson.beats)) return lessonJson;
  const counterObj = { n: 0 };

  const expandBeats = (beats: any[]): any[] => beats.map((b: any) => {
    if (!b || typeof b !== 'object' || b.type === 'checkpoint') return b;
    const out: any = { ...b };
    if (out.is_solution && !out.isSolution) {
      out.isSolution = true;
      delete out.is_solution;
    }
    if (Array.isArray(out.frames)) {
      out.frames = out.frames.map((fr: any) => {
        if (!fr || typeof fr !== 'object') return fr;
        const eqCounter = { eq: 0 };
        return {
          ...fr,
          ...(Array.isArray(fr.tokens) ? { tokens: fr.tokens.map((t: any) => expandShorthandToken(t, counterObj, eqCounter)) } : {}),
          ...(fr.detail?.beats ? { detail: { ...fr.detail, beats: expandBeats(fr.detail.beats) } } : {})
        };
      });
    } else if (Array.isArray(out.tokens)) {
      const eqCounter = { eq: 0 };
      out.tokens = out.tokens.map((t: any) => expandShorthandToken(t, counterObj, eqCounter));
    }
    if (out.detail?.beats) {
      out.detail = { ...out.detail, beats: expandBeats(out.detail.beats) };
    }
    return out;
  });

  return { ...lessonJson, beats: expandBeats(lessonJson.beats) };
}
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

function extractFirstJsonObject(raw: string): string {
  const cleaned = String(raw || '').replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/i, '').trim();
  const start = cleaned.indexOf('{');
  const end = cleaned.lastIndexOf('}');
  if (start !== -1 && end > start) {
    return cleaned.slice(start, end + 1);
  }
  return cleaned;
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

    if (isServiceRole && body.user_id) {
      userId = String(body.user_id).trim() || null;
    }
    const skipCredits = isServiceRole && Boolean(body.skip_credits);
    const wantsStream = Boolean(body.stream);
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

    let chargedCredits = false;
    if (userId && !skipCredits) {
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

    const runPlaybookJob = async (
      promptText: string,
      historyTurns: Array<{ role: string; text: string }>,
      threadKey: string,
      onStatus?: (ev: { stage: string; headline?: string; message?: string }) => void
    ): Promise<{ rawText: string; phoneTelemetry: any } | null> => {
      if (imageBase64) return null;

      const staleCutoffIso = new Date(Date.now() - 45_000).toISOString();
      const [{ data: cfg }, { data: workers }] = await Promise.all([
        supabase.from('miron_bridge_config').select('*').eq('id', 1).maybeSingle(),
        supabase
          .from('miron_bridge_workers')
          .select('*')
          .in('status', ['ONLINE', 'BUSY'])
          .gte('last_heartbeat_at', staleCutoffIso)
          .order('last_heartbeat_at', { ascending: false })
      ]);

      if (!cfg || !cfg.enabled || !workers || workers.length === 0) {
        return null;
      }

      const sorted = [...workers].sort((a: any, b: any) => {
        const freeA = (a.max_slots || 3) - (a.active_slots || 0);
        const freeB = (b.max_slots || 3) - (b.active_slots || 0);
        return freeB - freeA;
      });
      const preferredWorker = sorted[0];

      const { data: jobRow, error: jobErr } = await supabase
        .from('miron_bridge_jobs')
        .insert({
          user_id: userId,
          thread_id: threadKey,
          preferred_worker_id: preferredWorker?.worker_id || null,
          status: 'queued',
          prompt: promptText,
          history: historyTurns,
          context: null,
          mode: 'math_solver',
          lang: 'am',
          system_prompt_title: 'Miron Math Solver v1',
          system_prompt_version: 1,
          system_prompt: MATH_SOLVER_SYSTEM_INSTRUCTION,
          model_slug: null
        })
        .select('id')
        .single();

      if (jobErr || !jobRow?.id) {
        console.warn('[miron-math-solver] Bridge job insert failed:', jobErr?.message);
        return null;
      }

      const jobId = jobRow.id;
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

      let rawBridgeText = '';
      let phoneTelemetry: any = null;

      const outcome = await new Promise<'completed' | 'fallback' | 'error'>((resolve) => {
        let settled = false;
        let pickedUp = false;
        let pickupTimer: number | null = null;
        let hardTimer: number | null = null;

        const finish = (res: 'completed' | 'fallback' | 'error') => {
          if (settled) return;
          settled = true;
          if (pickupTimer !== null) clearTimeout(pickupTimer);
          if (hardTimer !== null) clearTimeout(hardTimer);
          resolve(res);
        };

        pickupTimer = setTimeout(() => {
          if (!pickedUp) finish('fallback');
        }, 10_000);

        hardTimer = setTimeout(() => {
          finish(rawBridgeText.trim().length > 0 ? 'completed' : 'fallback');
        }, 150_000);

        streamChannel
          .on('broadcast', { event: 'bridge_event' }, ({ payload }: any) => {
            if (!payload || typeof payload !== 'object') return;
            pickedUp = true;
            if (pickupTimer !== null) {
              clearTimeout(pickupTimer);
              pickupTimer = null;
            }
            if (payload.type === 'status' && payload.stage === 'thinking') {
              onStatus?.({
                stage: 'thinking',
                headline: typeof payload.headline === 'string' ? payload.headline : undefined
              });
            } else if (payload.type === 'chunk' && typeof payload.delta === 'string') {
              rawBridgeText += payload.delta;
            } else if (payload.type === 'done') {
              if (payload.telemetry) phoneTelemetry = payload.telemetry;
              finish('completed');
            } else if (payload.type === 'error') {
              finish(rawBridgeText.trim().length > 0 ? 'error' : 'fallback');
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
                    thread_id: threadKey,
                    mode: 'math_solver'
                  }
                });
              } catch (_) {}
            }
          });
      });

      supabase.removeChannel(streamChannel).catch(() => {});
      supabase.removeChannel(dispatchChannel).catch(() => {});

      if (outcome === 'completed' && rawBridgeText.trim().length > 0) {
        supabase
          .from('miron_bridge_jobs')
          .update({ status: 'completed', completed_at: new Date().toISOString() })
          .eq('id', jobId)
          .then(() => {}, () => {});
        return { rawText: rawBridgeText, phoneTelemetry };
      }

      supabase
        .from('miron_bridge_jobs')
        .update({ status: 'timeout', error_message: 'Math bridge fell back to API', completed_at: new Date().toISOString() })
        .eq('id', jobId)
        .then(() => {}, () => {});
      return null;
    };

    const executeSolve = async (
      onStatus?: (ev: { stage: string; headline?: string; message?: string }) => void
    ) => {
      const promptText = `Course context: ${courseCode}\nStudent Question:\n${question || 'Solve the math question shown in the image.'}`;
      const mathThreadKey = `math_solver_${crypto.randomUUID()}`;
      let usedPhoneBridge = false;
      let phoneTelemetry: any = null;
      let rawJsonStr = '';

      const bridgeAttempt = await runPlaybookJob(promptText, [], mathThreadKey, onStatus);
      if (bridgeAttempt) {
        usedPhoneBridge = true;
        rawJsonStr = bridgeAttempt.rawText;
        phoneTelemetry = bridgeAttempt.phoneTelemetry;
      } else {
        onStatus?.({ stage: 'thinking', headline: 'Solving step by step' });
        const userParts: any[] = [];
        if (imageBase64) {
          userParts.push({ inlineData: { mimeType, data: imageBase64 } });
        }
        userParts.push({ text: promptText });
        rawJsonStr = await callGeminiSolver([{ role: 'user', parts: userParts }]);
      }

      let parsed: any = null;
      let valErrors: string[] = [];

      try {
        parsed = JSON.parse(extractFirstJsonObject(rawJsonStr));
        if (parsed && parsed.lesson_json) {
          parsed.lesson_json = expandShorthandLessonJson(parsed.lesson_json);
        }
        valErrors = validateGeneratedPayload(parsed);
      } catch (e: any) {
        valErrors = [`Invalid JSON syntax: ${e.message}`];
      }

      if (valErrors.length > 0) {
        console.warn('[miron-math-solver] Repairing generated JSON:', valErrors);
        onStatus?.({ stage: 'thinking', headline: 'Verifying math steps' });
        const repairPrompt = `Your JSON failed strict engine validation with these exact errors:\n- ${valErrors.join('\n- ')}\n\nFix ALL errors and return ONLY the corrected valid JSON object.`;
        let repairedStr = '';

        if (usedPhoneBridge) {
          const repairAttempt = await runPlaybookJob(
            repairPrompt,
            [
              { role: 'user', text: promptText },
              { role: 'model', text: rawJsonStr }
            ],
            mathThreadKey,
            onStatus
          );
          if (repairAttempt) repairedStr = repairAttempt.rawText;
        }

        if (!repairedStr) {
          const repairContents: any[] = [
            { role: 'user', parts: [...(imageBase64 ? [{ inlineData: { mimeType, data: imageBase64 } }] : []), { text: promptText }] },
            { role: 'model', parts: [{ text: rawJsonStr }] },
            { role: 'user', parts: [{ text: repairPrompt }] }
          ];
          repairedStr = await callGeminiSolver(repairContents);
        }

        parsed = JSON.parse(extractFirstJsonObject(repairedStr));
        if (parsed && parsed.lesson_json) {
          parsed.lesson_json = expandShorthandLessonJson(parsed.lesson_json);
        }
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

      return {
        lesson: inserted,
        provider_used: usedPhoneBridge ? 'phone_bridge' : solverModel,
        phone: phoneTelemetry
      };
    };

    if (wantsStream) {
      const sseStream = new ReadableStream({
        async start(controller) {
          const encoder = new TextEncoder();
          const sendSse = (type: string, data: any = {}) => {
            try {
              controller.enqueue(encoder.encode(`data: ${JSON.stringify({ type, ...data })}\n\n`));
            } catch (_) {}
          };
          try {
            const solved = await executeSolve((ev) => {
              sendSse('status', ev);
            });
            sendSse('done', {
              ok: true,
              lesson: solved.lesson,
              provider_used: solved.provider_used,
              phone: solved.phone
            });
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
            sendSse('error', { message: solveErr?.message || 'Solver error' });
          } finally {
            controller.close();
          }
        }
      });

      return new Response(sseStream, {
        headers: {
          ...corsHeaders,
          "Content-Type": "text/event-stream; charset=utf-8",
          "Cache-Control": "no-cache, no-transform",
          "Connection": "keep-alive",
          "X-Accel-Buffering": "no"
        }
      });
    }

    try {
      const solved = await executeSolve();
      return new Response(JSON.stringify({
        ok: true,
        lesson: solved.lesson,
        provider_used: solved.provider_used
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