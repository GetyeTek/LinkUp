import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.45.4";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL") || "";
const SUPABASE_SERVICE_ROLE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || "";
const DEFAULT_MODEL = (Deno.env.get("SUMMARY_MODEL") || "").trim();
const DEFAULT_BATCH_SIZE = Math.max(1, Math.min(12, parseInt(Deno.env.get("SUMMARY_BATCH_SIZE") || "5", 10) || 5));
const KEYS_PER_MODEL = 2;
const FALLBACK_LADDER = [
  { model_id: "gemini-flash-lite-latest", needs_non_selective: false },
  { model_id: "gemini-2.5-flash-lite", needs_non_selective: true },
  { model_id: "gemini-3.1-flash-lite-preview", needs_non_selective: false },
  { model_id: "gemini-3.1-flash-lite", needs_non_selective: false },
  { model_id: "gemini-3.5-flash-lite", needs_non_selective: false },
  { model_id: "gemini-2.5-flash", needs_non_selective: true },
  { model_id: "gemini-3-flash-preview", needs_non_selective: false },
];
const REQUEST_TIMEOUT_MS = 32000;
const MAX_SOURCE_CHARS = 9000;

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

const verifiedAdminCache = new Map<string, number>();

async function isAuthorized(req: Request): Promise<boolean> {
  const auth = (req.headers.get("authorization") || "").trim();
  const apikey = (req.headers.get("apikey") || "").trim();
  const bearer = auth.toLowerCase().startsWith("bearer ") ? auth.slice(7).trim() : "";

  if (SUPABASE_SERVICE_ROLE_KEY && (bearer === SUPABASE_SERVICE_ROLE_KEY || apikey === SUPABASE_SERVICE_ROLE_KEY)) {
    return true;
  }

  const candidate = apikey.startsWith("sb_secret_") ? apikey : (bearer || apikey);
  if (!candidate || !SUPABASE_URL) return false;

  const now = Date.now();
  const cachedUntil = verifiedAdminCache.get(candidate) || 0;
  if (cachedUntil > now) return true;

  try {
    const verifyHeaders: Record<string, string> = { apikey: candidate };
    if (!candidate.startsWith("sb_secret_")) {
      verifyHeaders["Authorization"] = `Bearer ${candidate}`;
    }
    const res = await fetch(`${SUPABASE_URL.replace(/\/+$/, "")}/auth/v1/admin/users?per_page=1`, {
      method: "GET",
      headers: verifyHeaders,
    });
    if (res.ok) {
      verifiedAdminCache.set(candidate, now + 10 * 60 * 1000);
      return true;
    }
  } catch {}
  return false;
}

function cleanText(raw: unknown): string {
  return String(raw || "")
    .replace(/\[\[(?:cue|call):[^\]]*\]\]/gi, " ")
    .replace(/<\s*(?:short\s+pause|long\s+pause|pause|laugh(?:s|ing)?|chuckle(?:s|ing)?|giggle(?:s|ing)?|sigh(?:s|ing)?|breath(?:e|ing)?|deep\s+breath|inhale|exhale|gasp(?:s|ing)?|yawn(?:s|ing)?|cough(?:s|ing)?|throat[\s\-]clearing|whisper(?:s|ing)?|snort(?:s|ing)?|hum(?:s|ming)?|pause\s+\d+(?:\.\d+)?s?)\s*>/gi, " ")
    .replace(/<!--[\s\S]*?-->/g, " ")
    .replace(/<style\b[\s\S]*?<\/style>/gi, " ")
    .replace(/<script\b[\s\S]*?<\/script>/gi, " ")
    .replace(/<svg\b[\s\S]*?<\/svg>/gi, " [visual diagram] ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/\s+/g, " ")
    .trim();
}

function parseJsonSafe(raw: unknown): any {
  if (!raw) return null;
  if (typeof raw === "object") return raw;
  try {
    return JSON.parse(String(raw));
  } catch {
    return null;
  }
}

function normCourseUnderscore(code: unknown): string {
  return String(code || "").trim().toUpperCase().replace(/\s+/g, "_");
}

function normCourseSpace(code: unknown): string {
  return String(code || "").trim().toUpperCase().replace(/_+/g, " ").replace(/\s+/g, " ");
}

function clipForPrompt(text: string, maxChars = MAX_SOURCE_CHARS): string {
  if (text.length <= maxChars) return text;
  const head = Math.floor(maxChars * 0.6);
  const tail = maxChars - head - 20;
  return `${text.slice(0, head)}\n[...]\n${text.slice(-tail)}`;
}

function isUuidLike(s: string): boolean {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(s);
}

async function deactivateGeminiKey(supabase: any, keyId: unknown, reason: string): Promise<void> {
  if (keyId === undefined || keyId === null) return;
  try {
    const { error } = await supabase
      .from("api_keys")
      .update({ is_active: false, cooldown_until: null })
      .eq("id", keyId);
    if (error) {
      console.warn(`Failed to deactivate api_key #${keyId}: ${error.message}`);
    } else {
      console.warn(`Deactivated api_key #${keyId} (${reason})`);
    }
  } catch (err: any) {
    console.warn(`Error deactivating api_key #${keyId}: ${err?.message || err}`);
  }
}

function classifyGeminiError(status: number, body: string): {
  kind: "quota_hard" | "quota_daily" | "quota_rate" | "bad_key" | "transient" | "bad_model" | "bad_request";
  cooldownSec: number;
  detail: string;
} {
  const compact = String(body || "").replace(/\s+/g, " ").trim();
  const low = compact.toLowerCase();

  if (status === 404 || (status === 400 && /not found|not supported for generatecontent|unknown model|invalid model/i.test(low))) {
    return { kind: "bad_model", cooldownSec: 0, detail: compact.slice(0, 260) };
  }
  if (status === 429 || low.includes("resource_exhausted") || low.includes("quota")) {
    const isHardZero = /"quota_limit_value"\s*:\s*"0"/i.test(compact)
      || /"limit"\s*:\s*0\b/i.test(compact)
      || /limit\s*[:=]\s*0\b/i.test(compact)
      || /limit_value\s*[:=]\s*0\b/i.test(compact);
    const isDaily = !isHardZero && /perday|daily/i.test(compact);
    const delayMatch = compact.match(/"retryDelay"\s*:\s*"(\d+(?:\.\d+)?)s"/i)
      || compact.match(/retry in\s+(\d+(?:\.\d+)?)s/i);
    // Bench temporarily exhausted keys for 15-30 min so healthy keys take over cleanly
    const parsedDelay = delayMatch ? Math.max(60, Math.ceil(parseFloat(delayMatch[1]))) : (isDaily ? 1800 : 900);
    return {
      kind: isHardZero ? "quota_hard" : (isDaily ? "quota_daily" : "quota_rate"),
      cooldownSec: isHardZero ? 0 : Math.min(1800, Math.max(300, parsedDelay)),
      detail: compact.slice(0, 260),
    };
  }
  if (
    status === 401
    || (status === 403 && !low.includes("billing"))
    || /api_key_invalid|api key not valid|permission_denied|access_denied|consumer_suspended|account_deleted/i.test(low)
  ) {
    return { kind: "bad_key", cooldownSec: 0, detail: compact.slice(0, 260) };
  }
  if (status === 400) {
    return { kind: "bad_request", cooldownSec: 0, detail: compact.slice(0, 260) };
  }
  return { kind: "transient", cooldownSec: 20, detail: compact.slice(0, 260) };
}

function wordCount(str: string): number {
  return String(str || "").trim().split(/\s+/).filter(Boolean).length;
}

function sanitizeSummaryOutput(raw: string): string {
  return String(raw || "")
    .replace(/^```[\s\S]*?\n/, "")
    .replace(/\n?```$/, "")
    .replace(/^["'“”]+|["'“”]+$/g, "")
    .replace(/^(?:summary|description|overview)\s*:\s*/i, "")
    .replace(/\s+/g, " ")
    .trim();
}

function buildPromptForItem(item: any, sourceText: string, extraNote: string): {
  systemPrompt: string;
  userPrompt: string;
  minWords: number;
} {
  let targetRange = "55 to 90 words (3 to 4 crisp, dense sentences)";
  let formatGuidance = "State the exact core concepts, definitions, mechanisms, and exam takeaways explained.";
  let minWords = 28;

  if (item.item_type === "cheat_sheet") {
    targetRange = "60 to 100 words (3 to 4 crisp, dense sentences)";
    formatGuidance = "Highlight the exact visual concepts, key formulas/laws, side-by-side contrasts, exam traps, and note if a Dictionary/glossary of key terms is included.";
    minWords = 30;
  } else if (item.item_type === "amharic_note") {
    targetRange = "60 to 100 words (3 to 4 crisp, dense sentences)";
    formatGuidance = "This is an exhaustive Addis Ababa Amharic study note blended with English academic terms. Summarize in clear ENGLISH: the exact concepts taught, distinctions/formulas/traps covered, whether it includes Dictionary terms, and note that it is explained in natural Amharic.";
    minWords = 30;
  } else if (item.item_type === "micro_episode") {
    targetRange = "55 to 90 words (3 to 4 crisp, dense sentences)";
    formatGuidance = "This is a short animated Amharic video lesson. Summarize in clear ENGLISH the exact topics explained, notable examples or analogies used, and key exam takeaways so an AI tutor knows when to recommend watching it.";
    minWords = 26;
  } else if (item.item_type === "book_audio_section") {
    targetRange = "55 to 90 words (3 to 4 crisp, dense sentences)";
    formatGuidance = "This is a textbook deep-dive audio lecture segment. Summarize in clear ENGLISH the exact concepts, reasoning steps, examples, and exam nuances walked through.";
    minWords = 26;
  } else if (item.item_type === "flashcard_group") {
    targetRange = "45 to 75 words (2 to 4 crisp, dense sentences)";
    formatGuidance = "This is an active-recall flashcard deck for this section. Summarize the exact concepts, look-alike contrasts, formulas/rules, and tricky exam traps drilled by these cards.";
    minWords = 22;
  }

  const systemPrompt = [
    "You are LinkUp's curriculum cataloger writing ultra-useful study-resource descriptions for an AI study-plan tutor.",
    "STRICT RULES:",
    `- Output ONLY pure plain-English prose of ${targetRange}.`,
    "- ZERO filler openers (FORBIDDEN: 'This section covers', 'In this episode', 'This cheat sheet explores', 'Students will learn'). Start directly with the real concepts/content.",
    "- ZERO markdown bullets, headings, bold markers, quotes, or JSON.",
    "- Be concrete and accurate: name specific terms, processes, theories, formulas, contrasts, or exam traps that actually appear in the source text. Never invent facts not in the source.",
  ].join("\n");

  const headerLines = [
    `Material Type: ${item.item_type}`,
    `Course: ${item.course_code} | Chapter: ${item.chapter_num ?? "?"} (${item.chapter_title || "Untitled"})`,
    `Section: ${item.section_tag || "—"} | Title: ${item.title || "Untitled"}`,
    item.duration_seconds ? `Duration: ${Math.max(1, Math.round(item.duration_seconds / 60))} min` : "",
    Array.isArray(item.book_pages) && item.book_pages.length ? `Book Pages: ${item.book_pages.join(", ")}` : "",
    extraNote ? `Extra Info: ${extraNote}` : "",
  ].filter(Boolean).join("\n");

  const userPrompt = [
    headerLines,
    `Goal: ${formatGuidance}`,
    "",
    "--- SOURCE CONTENT ---",
    clipForPrompt(sourceText),
    "",
    "Write the concise, concept-dense plain-English summary now:",
  ].join("\n");

  return { systemPrompt, userPrompt, minWords };
}

async function fetchSourceContent(supabase: any, item: any): Promise<{ text: string; extraNote: string }> {
  const table = String(item.source_table || "");
  const sourceId = String(item.source_id || "");
  const meta = parseJsonSafe(item.meta) || {};
  const ccUnder = normCourseUnderscore(item.course_code);
  const ccSpace = normCourseSpace(item.course_code);

  if (table === "micro_lessons") {
    const { data, error } = await supabase
      .from("micro_lessons")
      .select("section_title, script_raw, bounds_manifest, keywords, duration_seconds")
      .eq("id", sourceId)
      .maybeSingle();
    if (error) throw new Error(`micro_lessons fetch: ${error.message}`);
    if (!data) return { text: "", extraNote: "" };
    const bm = parseJsonSafe(data.bounds_manifest);
    const visuals = (Array.isArray(bm?.images) ? bm.images : [])
      .flatMap((im: any) => (Array.isArray(im?.nodes) ? im.nodes : []))
      .map((n: any) => `${n?.label || ""}: ${n?.summary || ""}`.trim())
      .filter(Boolean)
      .join(" | ")
      .slice(0, 1500);
    const kw = Array.isArray(data.keywords) ? data.keywords.join(", ") : "";
    const parts = [
      kw ? `Keywords: ${kw}` : "",
      visuals ? `Illustrated Concepts: ${visuals}` : "",
      cleanText(data.script_raw),
    ].filter(Boolean);
    return { text: parts.join("\n\n"), extraNote: kw ? `Keywords: ${kw}` : "" };
  }

  if (table === "book_audio_lessons") {
    const { data, error } = await supabase
      .from("book_audio_lessons")
      .select("section_title, chapter_title, duration_seconds, sections_manifest, script_raw")
      .eq("id", sourceId)
      .maybeSingle();
    if (error) throw new Error(`book_audio_lessons fetch: ${error.message}`);
    if (!data) return { text: "", extraNote: "" };
    const fullClean = cleanText(data.script_raw);
    const manifest = parseJsonSafe(data.sections_manifest);
    const secIdx = Number(meta.section_index ?? (item.sub_key !== "" ? Number(item.sub_key) : 0));
    const totalDur = Math.max(1, Number(data.duration_seconds) || 1);

    let sliceText = fullClean;
    if (Array.isArray(manifest) && manifest[secIdx]) {
      const sec = manifest[secIdx];
      const startTime = Math.max(0, Number(sec.start_time) || 0);
      const endTime = Math.min(totalDur, Number(sec.end_time) || totalDur);
      const startRatio = Math.max(0, Math.min(1, startTime / totalDur));
      const endRatio = Math.max(startRatio + 0.08, Math.min(1, endTime / totalDur));
      const from = Math.floor(fullClean.length * startRatio);
      const to = Math.min(fullClean.length, Math.ceil(fullClean.length * endRatio));
      sliceText = fullClean.slice(from, to) || fullClean;
    }
    return { text: sliceText, extraNote: "" };
  }

  if (table === "cheat_sheet_pages" || table === "amharic_note_pages") {
    let rows: any[] = [];
    if (isUuidLike(sourceId)) {
      const { data, error } = await supabase
        .from(table)
        .select("page_number, page_type, section_id, section_title, short_title, keywords, html_content")
        .eq("id", sourceId);
      if (error) throw new Error(`${table} fetch by id: ${error.message}`);
      rows = data || [];
    } else {
      let query = supabase
        .from(table)
        .select("page_number, page_type, section_id, section_title, short_title, keywords, html_content")
        .in("course_code", [ccUnder, ccSpace])
        .eq("chapter_num", item.chapter_num)
        .eq("is_published", true)
        .order("page_number", { ascending: true });
      if (item.section_tag) {
        query = query.eq("section_id", item.section_tag);
      } else if (item.title) {
        query = query.eq("section_title", item.title);
      }
      const { data, error } = await query;
      if (error) throw new Error(`${table} fetch by section: ${error.message}`);
      rows = data || [];
      if (rows.length === 0 && meta.page_number) {
        const fallback = await supabase
          .from(table)
          .select("page_number, page_type, section_id, section_title, short_title, keywords, html_content")
          .in("course_code", [ccUnder, ccSpace])
          .eq("chapter_num", item.chapter_num)
          .eq("page_number", meta.page_number);
        rows = fallback.data || [];
      }
    }
    if (rows.length === 0) return { text: "", extraNote: "" };

    const hasGlossary = rows.some((r) => String(r.page_type || "").toLowerCase() === "glossary");
    const pageBudget = Math.max(900, Math.floor(MAX_SOURCE_CHARS / Math.max(1, rows.length)));
    const combined = rows
      .map((r) => {
        const label = `[${r.page_type === "glossary" ? "Dictionary Sheet" : `Sheet ${r.page_number}`}: ${r.short_title || r.section_title || ""}]`;
        return `${label} ${cleanText(r.html_content).slice(0, pageBudget)}`;
      })
      .join("\n\n");
    const kwList = Array.from(new Set(rows.flatMap((r) => (Array.isArray(r.keywords) ? r.keywords : [])))).slice(0, 18);
    const extraNote = `${rows.length} page(s)${hasGlossary ? " (includes Dictionary/glossary sheet)" : ""}${kwList.length ? ` | Keywords: ${kwList.join(", ")}` : ""}`;
    return { text: combined, extraNote };
  }

  if (table === "course_flashcards") {
    let query = supabase
      .from("course_flashcards")
      .select("card_type, difficulty, front, back, keywords, section_id, section_title")
      .in("course_code", [ccSpace, ccUnder])
      .eq("is_published", true);
    if (item.chapter_num !== null && item.chapter_num !== undefined) {
      query = query.eq("chapter_num", item.chapter_num);
    }
    if (item.section_tag) {
      query = query.eq("section_id", item.section_tag);
    } else if (item.title) {
      query = query.eq("section_title", item.title);
    }
    const { data, error } = await query.limit(60);
    if (error) throw new Error(`course_flashcards fetch: ${error.message}`);
    const cards = data || [];
    if (cards.length === 0) return { text: "", extraNote: "" };

    const diffCounts: Record<string, number> = {};
    const typeCounts: Record<string, number> = {};
    const kwSet = new Set<string>();
    for (const c of cards) {
      const d = String(c.difficulty || "core");
      const t = String(c.card_type || "qa");
      diffCounts[d] = (diffCounts[d] || 0) + 1;
      typeCounts[t] = (typeCounts[t] || 0) + 1;
      if (Array.isArray(c.keywords)) c.keywords.forEach((k: string) => kwSet.add(String(k)));
    }
    const sampled = cards.slice(0, 30).map((c: any, idx: number) =>
      `${idx + 1}. [${c.card_type || "qa"}/${c.difficulty || "core"}] Q: ${cleanText(c.front)} -> A: ${cleanText(c.back)}`
    ).join("\n");
    const extraNote = `${cards.length} cards | Difficulty: ${JSON.stringify(diffCounts)} | Types: ${Object.keys(typeCounts).join(", ")}${kwSet.size ? ` | Keywords: ${Array.from(kwSet).slice(0, 15).join(", ")}` : ""}`;
    return { text: sampled, extraNote };
  }

  // Generic future-proof fallback using indexed metadata
  const fallback = [
    item.title,
    item.subtitle,
    Array.isArray(item.keywords) ? `Keywords: ${item.keywords.join(", ")}` : "",
  ].filter(Boolean).join("\n");
  return { text: fallback, extraNote: "Metadata fallback" };
}
// Serialize concurrent read-merge-write updates targeting the same parent row within a run
const sourceWriteLocks = new Map<string, Promise<void>>();
async function withSourceLock<T>(key: string, fn: () => Promise<T>): Promise<T> {
  const prev = sourceWriteLocks.get(key) || Promise.resolve();
  let release!: () => void;
  const current = new Promise<void>((resolve) => { release = resolve; });
  sourceWriteLocks.set(key, prev.then(() => current));
  await prev;
  try {
    return await fn();
  } finally {
    release();
    if (sourceWriteLocks.get(key) === current) sourceWriteLocks.delete(key);
  }
}

async function writeSummaryBackToSource(supabase: any, item: any, summary: string): Promise<boolean> {
  const cleanSummary = String(summary || "").trim();
  if (!cleanSummary) return false;
  const table = String(item.source_table || "");
  const sourceId = String(item.source_id || "");
  const meta = parseJsonSafe(item.meta) || {};
  const ccUnder = normCourseUnderscore(item.course_code);
  const ccSpace = normCourseSpace(item.course_code);
  const nowIso = new Date().toISOString();

  try {
    if (table === "micro_lessons" && isUuidLike(sourceId)) {
      return await withSourceLock(`micro_lessons::${sourceId}`, async () => {
        const { data, error } = await supabase
          .from("micro_lessons")
          .select("metadata")
          .eq("id", sourceId)
          .maybeSingle();
        if (error || !data) return false;
        const nextMeta = { ...(parseJsonSafe(data.metadata) || {}), summary: cleanSummary };
        const { error: upErr } = await supabase
          .from("micro_lessons")
          .update({ metadata: nextMeta, updated_at: nowIso })
          .eq("id", sourceId);
        return !upErr;
      });
    }

    if (table === "book_audio_lessons" && isUuidLike(sourceId)) {
      const secIdx = Math.max(0, Number(meta.section_index ?? (item.sub_key !== "" ? Number(item.sub_key) : 0)) || 0);
      return await withSourceLock(`book_audio_lessons::${sourceId}`, async () => {
        const { data, error } = await supabase
          .from("book_audio_lessons")
          .select("sections_manifest, section_title, duration_seconds")
          .eq("id", sourceId)
          .maybeSingle();
        if (error || !data) return false;
        const rawManifest = parseJsonSafe(data.sections_manifest);
        let nextManifest: any[];
        if (Array.isArray(rawManifest) && rawManifest.length > secIdx) {
          nextManifest = rawManifest.map((entry, idx) =>
            idx === secIdx && entry && typeof entry === "object"
              ? { ...entry, summary: cleanSummary }
              : entry
          );
        } else if (secIdx === 0 && (!Array.isArray(rawManifest) || rawManifest.length === 0)) {
          nextManifest = [{
            section_tag: String(item.section_tag || ""),
            title: String(data.section_title || item.title || "Lecture"),
            start_time: 0,
            end_time: Number(data.duration_seconds) || 1,
            duration: Number(data.duration_seconds) || 1,
            summary: cleanSummary,
          }];
        } else {
          return false;
        }
        const { error: upErr } = await supabase
          .from("book_audio_lessons")
          .update({ sections_manifest: nextManifest, updated_at: nowIso })
          .eq("id", sourceId);
        return !upErr;
      });
    }

    if (table === "amharic_note_pages" || table === "cheat_sheet_pages") {
      const parentTable = table === "amharic_note_pages" ? "amharic_notes" : "cheat_sheets";
      const secKey = String(item.section_tag || item.title || "").trim();
      if (!secKey || item.chapter_num === null || item.chapter_num === undefined) return false;
      const lockKey = `${parentTable}::${ccUnder}::${item.chapter_num}`;
      return await withSourceLock(lockKey, async () => {
        const { data, error } = await supabase
          .from(parentTable)
          .select("id, metadata")
          .in("course_code", [ccUnder, ccSpace])
          .eq("chapter_num", item.chapter_num)
          .limit(1);
        if (error || !Array.isArray(data) || !data[0]) return false;
        const row = data[0];
        const curMeta = parseJsonSafe(row.metadata) || {};
        const curSums = (curMeta.section_summaries && typeof curMeta.section_summaries === "object") ? curMeta.section_summaries : {};
        const nextMeta = { ...curMeta, section_summaries: { ...curSums, [secKey]: cleanSummary } };
        const { error: upErr } = await supabase
          .from(parentTable)
          .update({ metadata: nextMeta, updated_at: nowIso })
          .eq("id", row.id);
        return !upErr;
      });
    }

    if (table === "course_flashcards") {
      const secKey = String(item.section_tag || item.title || "").trim();
      const targetCh = String(item.chapter_title || "").trim().toLowerCase();
      if (!secKey || !targetCh) return false;
      const lockKey = `book_flashcard_progress::${ccUnder}::${targetCh}`;
      return await withSourceLock(lockKey, async () => {
        const { data, error } = await supabase
          .from("book_flashcard_progress")
          .select("id, chapter_title, metadata")
          .in("course_code", [ccSpace, ccUnder]);
        if (error || !Array.isArray(data) || data.length === 0) return false;
        const match = data.find((r: any) => String(r.chapter_title || "").trim().toLowerCase() === targetCh);
        if (!match) return false;
        const curMeta = parseJsonSafe(match.metadata) || {};
        const curSums = (curMeta.section_summaries && typeof curMeta.section_summaries === "object") ? curMeta.section_summaries : {};
        const nextMeta = { ...curMeta, section_summaries: { ...curSums, [secKey]: cleanSummary } };
        const { error: upErr } = await supabase
          .from("book_flashcard_progress")
          .update({ metadata: nextMeta, updated_at: nowIso })
          .eq("id", match.id);
        return !upErr;
      });
    }
  } catch (err: any) {
    console.warn(`Source summary write-back failed (${table}/${sourceId}): ${err?.message || err}`);
  }
  return false;
}

async function loadLightestFirstLadder(supabase: any, overrideModel: string): Promise<Array<{ model_id: string; needs_non_selective: boolean }>> {
  let rows: any[] = [];
  try {
    const { data, error } = await supabase
      .from("gemini_model_ladder")
      .select("model_id, power_rank, needs_non_selective, cooldown_until, enabled")
      .eq("enabled", true)
      .order("power_rank", { ascending: false }); // Bottom-up: lightest models first!
    if (!error && Array.isArray(data) && data.length > 0) {
      const nowMs = Date.now();
      const ready = data.filter((r: any) => !r.cooldown_until || new Date(r.cooldown_until).getTime() <= nowMs);
      rows = ready.length > 0 ? ready : data;
    }
  } catch {}

  const list = (rows.length > 0 ? rows : FALLBACK_LADDER).map((r: any) => ({
    model_id: String(r.model_id).trim(),
    needs_non_selective: Boolean(r.needs_non_selective) || /^gemini-2\.5-flash/i.test(String(r.model_id)),
  }));

  if (overrideModel) {
    const filtered = list.filter((m) => m.model_id !== overrideModel);
    return [
      { model_id: overrideModel, needs_non_selective: /^gemini-2\.5-flash/i.test(overrideModel) },
      ...filtered,
    ];
  }
  return list;
}

async function callGeminiWithLadder(
  supabase: any,
  systemPrompt: string,
  userPrompt: string,
  minWords: number,
  ladder: Array<{ model_id: string; needs_non_selective: boolean }>,
  deadModelsInRun: Set<string>
): Promise<{ summary: string; modelUsed: string; noKeysLeft?: boolean }> {
  let lastError = "Unknown error";
  let anyKeyLeasedEver = false;
  const triedKeyModelPairs = new Set<string>();

  for (const modelSpec of ladder) {
    const modelId = modelSpec.model_id;
    // Only skip genuinely invalid models (404/not found), NEVER skip on 429 quota!
    if (deadModelsInRun.has(modelId)) continue;

    // Gemini 2.5 Flash variants do NOT work on selective keys; all other models use all 249 keys
    const excludeSelective = Boolean(modelSpec.needs_non_selective) || /^gemini-2\.5-flash/i.test(modelId);
    let useThinkingConfig = true;
    let shortOutputRetries = 0;
    let deadKeySkips = 0;

    for (let kTry = 1; kTry <= KEYS_PER_MODEL; kTry++) {
      const { data: leased, error: leaseErr } = await supabase.rpc("lease_gemini_api_key", {
        p_cost: 0,
        p_user_id: null,
        p_exclude_selective: excludeSelective,
      });

      if (leaseErr || !Array.isArray(leased) || leased.length === 0) {
        lastError = leaseErr?.message || "NO_API_KEYS_AVAILABLE";
        break; // Step to next model on ladder (non-2.5 models unlock 139 selective keys!)
      }

      anyKeyLeasedEver = true;
      const keyObj = leased[0];
      const keyId = keyObj.id ?? keyObj.selected_id;
      const apiKey = keyObj.api_key ?? keyObj.found_key;
      if (!apiKey) continue;

      const pairKey = `${keyId}::${modelId}`;
      if (triedKeyModelPairs.has(pairKey)) {
        break; // Reached already-tested key on this model, step up ladder for this task
      }
      triedKeyModelPairs.add(pairKey);

      const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(modelId)}:generateContent?key=${encodeURIComponent(apiKey)}`;
      const bodyPayload: any = {
        systemInstruction: { parts: [{ text: systemPrompt }] },
        contents: [
          {
            role: "user",
            parts: [
              {
                text: shortOutputRetries > 0
                  ? `${userPrompt}\n\nIMPORTANT: Your previous draft was too short. Write the full concrete summary naming specific concepts, distinctions, and exam traps.`
                  : userPrompt,
              },
            ],
          },
        ],
        generationConfig: {
          temperature: 0.25,
          maxOutputTokens: 280,
        },
      };
      if (useThinkingConfig) {
        bodyPayload.generationConfig.thinkingConfig = { thinkingLevel: "minimal" };
      }

      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);

      try {
        const res = await fetch(url, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(bodyPayload),
          signal: controller.signal,
        });

        if (!res.ok) {
          const errBody = await res.text();
          const info = classifyGeminiError(res.status, errBody);
          lastError = `[${modelId}] HTTP ${res.status} (${info.kind}): ${info.detail}`;
          if (res.status === 429) {
            const quotaId = errBody.match(/"quotaId"\s*:\s*"([^"]+)"/)?.[1];
            const quotaValue = errBody.match(/"quotaValue"\s*:\s*"([^"]+)"/)?.[1];
            console.warn(`429 key=${keyId} model=${modelId} quota=${quotaId} limit=${quotaValue}`);
          }

          // ONLY 404/unsupported marks a model dead; 429 quota is a KEY issue, NOT a dead model!
          if (info.kind === "bad_model") {
            deadModelsInRun.add(modelId);
            break;
          }
          if (info.kind === "bad_request" && useThinkingConfig && /thinking/i.test(info.detail)) {
            useThinkingConfig = false;
            triedKeyModelPairs.delete(pairKey);
            kTry--;
            continue;
          }
          if (res.status === 429) {
            await supabase.from("gemini_429_log").insert({ key_id: keyId, model_id: modelId, body: errBody.slice(0, 3000) });
          }
          if (info.kind === "quota_hard" || info.kind === "bad_key") {
            await deactivateGeminiKey(supabase, keyId, `${modelId} ${info.kind} HTTP ${res.status}`);
            if (deadKeySkips < 10) {
              deadKeySkips++;
              kTry--;
            }
            await sleep(200);
            continue;
          }
          if (info.cooldownSec > 0 && keyId !== undefined && keyId !== null) {
            try {
              await supabase.rpc("cooldown_gemini_api_key", { p_id: keyId, p_seconds: info.cooldownSec });
            } catch {}
          }
          if (info.kind === "bad_request") {
            break;
          }
          await sleep(info.kind === "transient" ? 800 : 250);
          continue;
        }

                const { error: usageErr } = await supabase.rpc("bump_gemini_key_usage", {
          p_key_id: keyId,
          p_model: modelId,
        });
        if (usageErr) console.warn("usage counter failed:", usageErr.message);
const json = await res.json();
        const candText = (json?.candidates?.[0]?.content?.parts || [])
          .filter((p: any) => !p.thought && typeof p.text === "string")
          .map((p: any) => p.text)
          .join(" ");
        const cleaned = sanitizeSummaryOutput(candText);

        if (wordCount(cleaned) < minWords) {
          shortOutputRetries++;
          lastError = `[${modelId}] Summary too short (${wordCount(cleaned)} words < ${minWords})`;
          if (shortOutputRetries <= 1) {
            triedKeyModelPairs.delete(pairKey);
            kTry--;
            await sleep(400);
            continue;
          }
          if (wordCount(cleaned) >= 12) {
            return { summary: cleaned, modelUsed: modelId };
          }
          continue;
        }

        return { summary: cleaned, modelUsed: modelId };
      } catch (err: any) {
        const msg = err?.name === "AbortError" ? `[${modelId}] Timeout after ${REQUEST_TIMEOUT_MS}ms` : String(err?.message || err);
        lastError = msg;
        await sleep(600);
      } finally {
        clearTimeout(timer);
      }
    }
  }

  if (!anyKeyLeasedEver) {
    return { summary: "", modelUsed: "", noKeysLeft: true };
  }
  throw new Error(`Ladder exhausted. Last error: ${lastError}`);
}

function svgToDataUri(rawSvg: string): string {
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(rawSvg)}`;
}

function validateAndNormalizeSvg(raw: string): string | null {
  if (!raw) return null;
  let cleaned = String(raw)
    .replace(/^```(?:svg|xml|html)?\s*/i, "")
    .replace(/\s*```$/i, "")
    .trim();

  const match = cleaned.match(/<svg\b[\s\S]*?<\/svg>/i);
  if (!match) return null;
  let svg = match[0].trim();

  if (/<script\b|<foreignObject\b|\bon[a-z]+\s*=|javascript:/i.test(svg)) {
    return null;
  }

  const shapeMatches = svg.match(/<(?:path|circle|rect|ellipse|polygon|polyline|line)\b/gi) || [];
  if (shapeMatches.length < 3 || svg.length < 320) {
    return null;
  }

  if (!/\bxmlns\s*=/i.test(svg)) {
    svg = svg.replace(/^<svg\b/i, '<svg xmlns="http://www.w3.org/2000/svg"');
  }
  if (!/\bviewBox\s*=/i.test(svg)) {
    svg = svg.replace(/^<svg\b/i, '<svg viewBox="0 0 400 300"');
  }
  return svg;
}

function buildThumbnailPrompt(item: any, scriptText: string): {
  systemPrompt: string;
  userPrompt: string;
} {
  const systemPrompt = [
    "You are LinkUp's visual vector designer creating crisp 4:3 educational thumbnails for university audio lessons.",
    "OUTPUT RULES:",
    "- Output ONLY raw valid <svg viewBox=\"0 0 400 300\" xmlns=\"http://www.w3.org/2000/svg\">...</svg> markup.",
    "- ZERO markdown code fences, ZERO commentary before or after the SVG.",
    "- NO <script>, NO <foreignObject>, NO inline event handlers.",
    "- ART DIRECTION: Dark obsidian/navy background (#090f1d to #131c31 linearGradient), subtle geometric grid or soft radial glow, and 1 bold, unmistakable conceptual vector diagram or visual metaphor representing the exact topic.",
    "- COLOR PALETTE: Teal (#42d7b8), Cyan (#38bdf8), Amber (#fbbf24), Purple (#c084fc), Crisp White (#f8fafc), muted slate (#334155).",
    "- THUMBNAIL LEGIBILITY: Cards render small (~74px wide). Use bold strokes (stroke-width 2.5 to 5), clean high-contrast shapes, and at most 1-3 short symbol/formula labels (never write paragraphs or tiny body text inside the SVG)."
  ].join("\n");

  const summaryText = String(item.summary || "").trim();
  const userPrompt = [
    `Course: ${normCourseSpace(item.course_code)}`,
    `Chapter: ${item.chapter_title || `Chapter ${item.chapter_num ?? ""}`}`,
    `Section: ${item.section_tag ? `${item.section_tag} - ` : ""}${item.title || "Lecture"}`,
    summaryText ? `\nSummary:\n${summaryText}` : "",
    scriptText ? `\nLecture Script Excerpt:\n${clipForPrompt(scriptText, 5500)}` : "",
    "\nGenerate the raw 400x300 SVG thumbnail now:"
  ].filter(Boolean).join("\n");

  return { systemPrompt, userPrompt };
}

async function loadBestFirstSvgLadder(supabase: any, overrideModel: string): Promise<Array<{ model_id: string; needs_non_selective: boolean }>> {
  let rows: any[] = [];
  try {
    const { data, error } = await supabase
      .from("gemini_model_ladder")
      .select("model_id, power_rank, needs_non_selective, cooldown_until, enabled")
      .eq("enabled", true)
      .order("power_rank", { ascending: true });
    if (!error && Array.isArray(data) && data.length > 0) {
      const nowMs = Date.now();
      const ready = data.filter((r: any) => !r.cooldown_until || new Date(r.cooldown_until).getTime() <= nowMs);
      rows = ready.length > 0 ? ready : data;
    }
  } catch {}

  const defaultSvgLadder = [
    { model_id: "gemini-3-flash-preview", needs_non_selective: false },
    { model_id: "gemini-2.5-flash", needs_non_selective: true },
    { model_id: "gemini-3.1-flash-lite-preview", needs_non_selective: false },
    { model_id: "gemini-2.5-flash-lite", needs_non_selective: true },
    { model_id: "gemini-flash-lite-latest", needs_non_selective: false },
  ];

  const list = (rows.length > 0 ? rows : defaultSvgLadder).map((r: any) => ({
    model_id: String(r.model_id).trim(),
    needs_non_selective: Boolean(r.needs_non_selective) || /^gemini-2\.5-flash/i.test(String(r.model_id)),
  }));

  if (overrideModel) {
    const filtered = list.filter((m) => m.model_id !== overrideModel);
    return [
      { model_id: overrideModel, needs_non_selective: /^gemini-2\.5-flash/i.test(overrideModel) },
      ...filtered,
    ];
  }
  return list;
}

async function callGeminiSvgWithLadder(
  supabase: any,
  systemPrompt: string,
  userPrompt: string,
  ladder: Array<{ model_id: string; needs_non_selective: boolean }>,
  deadModelsInRun: Set<string>
): Promise<{ svg: string; modelUsed: string; noKeysLeft?: boolean }> {
  let lastError = "Unknown error";
  let anyKeyLeasedEver = false;
  const triedKeyModelPairs = new Set<string>();

  for (const modelSpec of ladder) {
    const modelId = modelSpec.model_id;
    if (deadModelsInRun.has(modelId)) continue;

    const excludeSelective = Boolean(modelSpec.needs_non_selective) || /^gemini-2\.5-flash/i.test(modelId);
    let useThinkingConfig = true;
    let badSvgRetries = 0;
    let deadKeySkips = 0;

    for (let kTry = 1; kTry <= KEYS_PER_MODEL; kTry++) {
      const { data: leased, error: leaseErr } = await supabase.rpc("lease_gemini_api_key", {
        p_cost: 0,
        p_user_id: null,
        p_exclude_selective: excludeSelective,
      });

      if (leaseErr || !Array.isArray(leased) || leased.length === 0) {
        lastError = leaseErr?.message || "NO_API_KEYS_AVAILABLE";
        break;
      }

      anyKeyLeasedEver = true;
      const keyObj = leased[0];
      const keyId = keyObj.id ?? keyObj.selected_id;
      const apiKey = keyObj.api_key ?? keyObj.found_key;
      if (!apiKey) continue;

      const pairKey = `${keyId}::${modelId}`;
      if (triedKeyModelPairs.has(pairKey)) break;
      triedKeyModelPairs.add(pairKey);

      const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(modelId)}:generateContent?key=${encodeURIComponent(apiKey)}`;
      const bodyPayload: any = {
        systemInstruction: { parts: [{ text: systemPrompt }] },
        contents: [
          {
            role: "user",
            parts: [
              {
                text: badSvgRetries > 0
                  ? `${userPrompt}\n\nIMPORTANT: Your previous output was invalid or incomplete SVG. Output ONLY complete, valid <svg viewBox="0 0 400 300" xmlns="http://www.w3.org/2000/svg">...</svg> markup with clear vector shapes.`
                  : userPrompt,
              },
            ],
          },
        ],
        generationConfig: {
          temperature: 0.35,
          maxOutputTokens: 2400,
        },
      };
      if (useThinkingConfig) {
        bodyPayload.generationConfig.thinkingConfig = { thinkingLevel: "minimal" };
      }

      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);

      try {
        const res = await fetch(url, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(bodyPayload),
          signal: controller.signal,
        });

        if (!res.ok) {
          const errBody = await res.text();
          const info = classifyGeminiError(res.status, errBody);
          lastError = `[${modelId}] HTTP ${res.status} (${info.kind}): ${info.detail}`;

          if (info.kind === "bad_model") {
            deadModelsInRun.add(modelId);
            break;
          }
          if (info.kind === "bad_request" && useThinkingConfig && /thinking/i.test(info.detail)) {
            useThinkingConfig = false;
            triedKeyModelPairs.delete(pairKey);
            kTry--;
            continue;
          }
          if (res.status === 429) {
            await supabase.from("gemini_429_log").insert({ key_id: keyId, model_id: modelId, body: errBody.slice(0, 3000) });
          }
          if (info.kind === "quota_hard" || info.kind === "bad_key") {
            await deactivateGeminiKey(supabase, keyId, `${modelId} ${info.kind} HTTP ${res.status}`);
            if (deadKeySkips < 10) {
              deadKeySkips++;
              kTry--;
            }
            await sleep(200);
            continue;
          }
          if (info.cooldownSec > 0 && keyId !== undefined && keyId !== null) {
            try {
              await supabase.rpc("cooldown_gemini_api_key", { p_id: keyId, p_seconds: info.cooldownSec });
            } catch {}
          }
          if (info.kind === "bad_request") break;
          await sleep(info.kind === "transient" ? 800 : 250);
          continue;
        }

        await supabase.rpc("bump_gemini_key_usage", { p_key_id: keyId, p_model: modelId }).then(() => {}, () => {});

        const json = await res.json();
        const candText = (json?.candidates?.[0]?.content?.parts || [])
          .filter((p: any) => !p.thought && typeof p.text === "string")
          .map((p: any) => p.text)
          .join("\n");
        const validSvg = validateAndNormalizeSvg(candText);

        if (!validSvg) {
          badSvgRetries++;
          lastError = `[${modelId}] Invalid/empty SVG output`;
          if (badSvgRetries <= 1) {
            triedKeyModelPairs.delete(pairKey);
            kTry--;
            await sleep(300);
            continue;
          }
          continue;
        }

        return { svg: validSvg, modelUsed: modelId };
      } catch (err: any) {
        lastError = err?.name === "AbortError" ? `[${modelId}] Timeout after ${REQUEST_TIMEOUT_MS}ms` : String(err?.message || err);
        await sleep(600);
      } finally {
        clearTimeout(timer);
      }
    }
  }

  if (!anyKeyLeasedEver) {
    return { svg: "", modelUsed: "", noKeysLeft: true };
  }
  throw new Error(`SVG ladder exhausted. Last error: ${lastError}`);
}

function extractSectionTagSimple(str: unknown): string {
  const m = String(str || "").trim().match(/^(\d+(?:\.\d+)*)/);
  return m ? m[1] : "";
}

function buildNoteCoverPrompt(job: {
  kind: "chapter" | "section";
  tableLabel: string;
  course_code: string;
  chapter_num: number;
  chapter_title: string;
  section_id?: string;
  section_title?: string;
  page_type?: string;
  plan_summary?: string;
}): { systemPrompt: string; userPrompt: string } {
  const isGlossary = job.page_type === "glossary";
  const systemPrompt = [
    "You are LinkUp's editorial vector cover artist creating bold 4:3 mini-poster SVG covers for university study notes.",
    "OUTPUT RULES:",
    '- Output ONLY raw valid <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 320 240" preserveAspectRatio="xMidYMid slice">...</svg> markup.',
    "- ZERO markdown code fences, ZERO prose before or after the SVG.",
    "- NO <script>, NO <style>, NO <foreignObject>, NO inline event handlers, NO external URLs.",
    "- CRITICAL: NEVER use CSS variables (var(--...)) because these SVGs render inside isolated <img> tags! Use baked-in hex colors and linearGradient/radialGradient only.",
    "- ART DIRECTION: Rich dark obsidian/indigo/emerald/amber canvas with soft radial glow and 1 bold conceptual focal graphic centered in the middle 75% so it pops cleanly in both Dark and Light app cards.",
    isGlossary
      ? "- LEXICON STYLE: Warm amber/gold dictionary aesthetic (open glowing lexicon book, crisp index tabs, or search prism)."
      : "- TOPIC STYLE: Depict the exact subject visually (vector diagram, wave, curve, cell, balance scale, pyramid, circuit, globe, timeline, helix, or icon metaphor).",
    "- THUMBNAIL LEGIBILITY: Cards render as small as 86px wide. Use bold shapes and at most 0-3 giant bold symbols/numbers/short formula (font-size >= 28px). ZERO sentences or tiny text."
  ].join("\n");

  const userPrompt = [
    `Format: ${job.tableLabel} (${job.kind === "chapter" ? "Chapter Cover" : (isGlossary ? "Dictionary/Lexicon Cover" : "Section Cover")})`,
    `Course: ${normCourseSpace(job.course_code)}`,
    `Chapter ${job.chapter_num}: ${job.chapter_title || `Chapter ${job.chapter_num}`}`,
    job.kind === "section"
      ? `Section: ${job.section_id ? `${job.section_id} - ` : ""}${job.section_title || "Section"}`
      : "",
    job.kind === "chapter" && job.plan_summary
      ? `Overview: ${String(job.plan_summary).slice(0, 420)}`
      : "",
    "\nGenerate the raw 320x240 SVG cover now:"
  ].filter(Boolean).join("\n");

  return { systemPrompt, userPrompt };
}

type NoteCoverJob = {
  parentTable: "amharic_notes" | "cheat_sheets";
  pageTable: "amharic_note_pages" | "cheat_sheet_pages";
  fkCol: "note_id" | "sheet_id";
  kind: "chapter" | "section";
  parentId: string;
  course_code: string;
  chapter_num: number;
  chapter_title: string;
  plan_summary: string;
  section_id: string;
  section_title: string;
  sci_sec_key: string;
  page_type: "sheet" | "glossary";
  page_ids: string[];
};

async function collectMissingNoteCoverJobs(
  supabase: any,
  limit: number
): Promise<{ jobs: NoteCoverJob[]; autoCopied: number }> {
  const configs: Array<{
    parentTable: "amharic_notes" | "cheat_sheets";
    pageTable: "amharic_note_pages" | "cheat_sheet_pages";
    fkCol: "note_id" | "sheet_id";
  }> = [
    { parentTable: "amharic_notes", pageTable: "amharic_note_pages", fkCol: "note_id" },
    { parentTable: "cheat_sheets", pageTable: "cheat_sheet_pages", fkCol: "sheet_id" },
  ];

  const jobs: NoteCoverJob[] = [];
  let autoCopied = 0;
  const maxAutoCopies = 60;
  const nowIso = new Date().toISOString();

  for (const cfg of configs) {
    if (jobs.length >= limit) break;

    const { data: parents, error: pErr } = await supabase
      .from(cfg.parentTable)
      .select("id, course_code, chapter_num, chapter_title, plan_summary, thumbnail_svg")
      .eq("is_published", true)
      .order("course_code", { ascending: true })
      .order("chapter_num", { ascending: true });
    if (pErr || !Array.isArray(parents) || parents.length === 0) continue;

    const parentById = new Map<string, any>();
    for (const p of parents) parentById.set(String(p.id), p);

    // Query strictly missing/blank page covers so we never hit PostgREST's 1000-row cap
    const { data: missingPages, error: mpErr } = await supabase
      .from(cfg.pageTable)
      .select(`id, ${cfg.fkCol}, course_code, chapter_num, page_number, page_type, section_id, section_title, short_title, thumbnail_svg`)
      .or("thumbnail_svg.is.null,thumbnail_svg.eq.")
      .order("course_code", { ascending: true })
      .order("chapter_num", { ascending: true })
      .order("page_number", { ascending: true });
    if (mpErr) continue;

    const missingByParent = new Map<string, any[]>();
    for (const pg of (Array.isArray(missingPages) ? missingPages : [])) {
      const pid = String(pg[cfg.fkCol] || "");
      if (!parentById.has(pid)) continue;
      if (!missingByParent.has(pid)) missingByParent.set(pid, []);
      missingByParent.get(pid)!.push(pg);
    }

    for (const p of parents) {
      if (jobs.length >= limit) break;
      const pid = String(p.id);
      const missingChapterCover = !String(p.thumbnail_svg || "").trim();
      const chMissingPages = missingByParent.get(pid) || [];
      if (!missingChapterCover && chMissingPages.length === 0) continue;

      // Load existing valid covers in this single chapter for free sibling/parent reuse
      const { data: coveredPages } = await supabase
        .from(cfg.pageTable)
        .select("page_number, page_type, section_id, section_title, thumbnail_svg")
        .eq(cfg.fkCol, pid)
        .not("thumbnail_svg", "is", null)
        .neq("thumbnail_svg", "");

      const existingByGroup = new Map<string, string>();
      let firstValidChapterSvg = "";
      for (const cp of (Array.isArray(coveredPages) ? coveredPages : [])) {
        const clean = validateAndNormalizeSvg(String(cp.thumbnail_svg || ""));
        if (!clean) continue;
        if (!firstValidChapterSvg) firstValidChapterSvg = clean;
        const secTag = String(cp.section_id || extractSectionTagSimple(cp.section_title) || "").trim();
        const sciKey = secTag || String(cp.section_title || `p${cp.page_number}`).trim();
        const pType = String(cp.page_type || "").toLowerCase() === "glossary" ? "glossary" : "sheet";
        const gKey = `${sciKey}::${pType}`;
        if (!existingByGroup.has(gKey)) existingByGroup.set(gKey, clean);
      }

      const ccUnder = normCourseUnderscore(p.course_code);

      if (missingChapterCover) {
        if (firstValidChapterSvg && autoCopied < maxAutoCopies) {
          const { error: cpErr } = await supabase
            .from(cfg.parentTable)
            .update({ thumbnail_svg: firstValidChapterSvg, updated_at: nowIso })
            .eq("id", pid);
          if (!cpErr) autoCopied++;
        } else {
          jobs.push({
            parentTable: cfg.parentTable,
            pageTable: cfg.pageTable,
            fkCol: cfg.fkCol,
            kind: "chapter",
            parentId: pid,
            course_code: ccUnder,
            chapter_num: Number(p.chapter_num) || 1,
            chapter_title: String(p.chapter_title || `Chapter ${p.chapter_num || 1}`),
            plan_summary: String(p.plan_summary || ""),
            section_id: "",
            section_title: "",
            sci_sec_key: "",
            page_type: "sheet",
            page_ids: [],
          });
        }
      }

      if (chMissingPages.length > 0) {
        const grouped = new Map<string, {
          secTag: string;
          secTitle: string;
          sciKey: string;
          pageType: "sheet" | "glossary";
          ids: string[];
        }>();
        for (const pg of chMissingPages) {
          const secTag = String(pg.section_id || extractSectionTagSimple(pg.section_title) || "").trim();
          const sciKey = secTag || String(pg.section_title || `p${pg.page_number}`).trim();
          const pType = String(pg.page_type || "").toLowerCase() === "glossary" ? "glossary" : "sheet";
          const gKey = `${sciKey}::${pType}`;
          if (!grouped.has(gKey)) {
            grouped.set(gKey, {
              secTag,
              secTitle: String(pg.section_title || pg.short_title || `Section ${sciKey}`),
              sciKey,
              pageType: pType,
              ids: [],
            });
          }
          grouped.get(gKey)!.ids.push(String(pg.id));
        }

        for (const [gKey, grp] of grouped.entries()) {
          const reusable = existingByGroup.get(gKey) || "";
          if (reusable && autoCopied < maxAutoCopies) {
            const { error: uErr } = await supabase
              .from(cfg.pageTable)
              .update({ thumbnail_svg: reusable, updated_at: nowIso })
              .in("id", grp.ids);
            if (!uErr) {
              autoCopied += grp.ids.length;
              await syncNoteCoverToStudyIndex(supabase, cfg.pageTable, ccUnder, Number(p.chapter_num) || 1, grp.sciKey, grp.pageType, reusable);
            }
            continue;
          }
          if (jobs.length >= limit) break;
          jobs.push({
            parentTable: cfg.parentTable,
            pageTable: cfg.pageTable,
            fkCol: cfg.fkCol,
            kind: "section",
            parentId: pid,
            course_code: ccUnder,
            chapter_num: Number(p.chapter_num) || 1,
            chapter_title: String(p.chapter_title || `Chapter ${p.chapter_num || 1}`),
            plan_summary: String(p.plan_summary || ""),
            section_id: grp.secTag,
            section_title: grp.secTitle,
            sci_sec_key: grp.sciKey,
            page_type: grp.pageType,
            page_ids: grp.ids,
          });
        }
      }
    }
  }

  return { jobs, autoCopied };
}

async function syncNoteCoverToStudyIndex(
  supabase: any,
  pageTable: "amharic_note_pages" | "cheat_sheet_pages",
  ccUnder: string,
  chapterNum: number,
  sciSecKey: string,
  pageType: "sheet" | "glossary",
  svg: string
): Promise<void> {
  if (!sciSecKey) return;
  try {
    const sourceId = `${ccUnder}::ch${chapterNum}::${sciSecKey}`;
    const thumbUri = svgToDataUri(svg);
    let q = supabase
      .from("study_content_items")
      .update({ thumbnail_url: thumbUri, updated_at: new Date().toISOString() })
      .eq("source_table", pageTable)
      .eq("source_id", sourceId)
      .eq("is_active", true);
    if (pageType === "glossary") {
      q = q.or("thumbnail_url.is.null,thumbnail_url.eq.");
    }
    await q;
  } catch {}
}
serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (!(await isAuthorized(req))) {
    return new Response(JSON.stringify({ error: "Unauthorized: service_role required." }), {
      status: 401,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }

  let body: any = {};
  try {
    body = await req.json();
  } catch {}
  const runMode = String(body?.mode || "auto").trim().toLowerCase();
  const hasExplicitBatchSize = body?.batch_size !== undefined && body?.batch_size !== null && String(body.batch_size).trim() !== "";
  const summaryBatchSize = Math.max(1, Math.min(15, parseInt(String(hasExplicitBatchSize ? body.batch_size : Math.max(DEFAULT_BATCH_SIZE, 15)), 10) || 15));
  const thumbBatchSize = Math.max(1, Math.min(25, parseInt(String(hasExplicitBatchSize ? body.batch_size : 8), 10) || 8));
  const concurrency = Math.max(1, Math.min(12, parseInt(String(body?.concurrency || 6), 10) || 6));
  const overrideModel = String(body?.model || DEFAULT_MODEL).trim();

  const supabase = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, {
    auth: { persistSession: false },
  });

  // AUTO MODE (default): finish all missing summaries first, then fall through to thumbnails automatically
  if (runMode === "summary" || runMode === "auto") {
    const { data: claimedRows, error: claimErr } = await supabase.rpc("acquire_study_summary_jobs", { p_limit: summaryBatchSize });
    if (claimErr) {
      return new Response(JSON.stringify({ ok: false, error: claimErr.message }), { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } });
    }
    const jobs = Array.isArray(claimedRows) ? claimedRows : [];
    if (jobs.length > 0) {
      const ladder = await loadLightestFirstLadder(supabase, overrideModel);
      const deadModelsInRun = new Set<string>();
    let succeeded = 0, skipped = 0, failed = 0, haltedNoKeys = false, cursor = 0;
    const details: any[] = [];
    async function processSummaryOne(item: any) {
      if (haltedNoKeys) {
        await supabase.from("study_content_items").update({ summary_status: "pending", summary_locked_until: null, summary_attempts: Math.max(0, (item.summary_attempts || 1) - 1), updated_at: new Date().toISOString() }).eq("id", item.id);
        return;
      }
      try {
        const { text, extraNote } = await fetchSourceContent(supabase, item);
        if (!text || text.trim().length < 25) {
          await supabase.from("study_content_items").update({ summary_status: "skipped", summary_error: "Insufficient readable source content", summary_locked_until: null, summary_updated_at: new Date().toISOString() }).eq("id", item.id);
          skipped++;
          return;
        }
        const { systemPrompt, userPrompt, minWords } = buildPromptForItem(item, text, extraNote);
        const out = await callGeminiWithLadder(supabase, systemPrompt, userPrompt, minWords, ladder, deadModelsInRun);
        if (out.noKeysLeft) {
          haltedNoKeys = true;
          await supabase.from("study_content_items").update({ summary_status: "pending", summary_error: "No active Gemini API keys available", summary_locked_until: null, summary_attempts: Math.max(0, (item.summary_attempts || 1) - 1), updated_at: new Date().toISOString() }).eq("id", item.id);
          return;
        }
        await supabase.from("study_content_items").update({ summary: out.summary, summary_status: "done", summary_error: null, summary_model: out.modelUsed, summary_locked_until: null, summary_updated_at: new Date().toISOString() }).eq("id", item.id);
        const sourceSynced = await writeSummaryBackToSource(supabase, item, out.summary);
        succeeded++;
        details.push({ id: item.id, type: item.item_type, model: out.modelUsed, status: "done", source_synced: sourceSynced });
      } catch (err: any) {
        failed++;
        await supabase.from("study_content_items").update({ summary_status: "failed", summary_error: String(err?.message || err).slice(0, 500), summary_locked_until: null, updated_at: new Date().toISOString() }).eq("id", item.id);
      }
    }
    const workerCount = Math.min(concurrency, jobs.length);
    await Promise.all(Array.from({ length: workerCount }, async () => {
      while (cursor < jobs.length) {
        const idx = cursor++;
        if (idx >= jobs.length) break;
        await processSummaryOne(jobs[idx]);
      }
    }));
      return new Response(JSON.stringify({ ok: true, mode: "summary", requested_mode: runMode, claimed: jobs.length, succeeded, skipped, failed, halted_no_keys: haltedNoKeys, details }), { headers: { ...corsHeaders, "Content-Type": "application/json" } });
    }
    if (runMode === "summary") {
      return new Response(JSON.stringify({ ok: true, mode: "summary", requested_mode: runMode, claimed: 0, message: "All active items already summarized." }), { headers: { ...corsHeaders, "Content-Type": "application/json" } });
    }
  }

  // PHASE 2 (AUTO FALLTHROUGH OR EXPLICIT mode="thumbnails"): Generate & store SVG thumbnails for book_audio_section lessons
  if (runMode === "thumbnails" || runMode === "auto") {
    const ladder = await loadBestFirstSvgLadder(supabase, overrideModel);
    const deadModelsInRun = new Set<string>();

    const { data: claimedRows, error: claimErr } = await supabase.rpc("acquire_study_thumbnail_jobs", {
      p_limit: thumbBatchSize,
    });

    if (claimErr) {
      return new Response(JSON.stringify({ ok: false, error: claimErr.message }), {
        status: 500,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const jobs = Array.isArray(claimedRows) ? claimedRows : [];
    if (jobs.length === 0) {
      if (runMode === "thumbnails") {
        return new Response(JSON.stringify({
          ok: true,
          mode: "thumbnails",
          requested_mode: runMode,
          claimed: 0,
          message: "All active book_audio_section thumbnails are complete.",
        }), {
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }
    } else {

  let succeeded = 0;
  let skipped = 0;
  let failed = 0;
  let haltedNoKeys = false;
  const details: any[] = [];
  let cursor = 0;

  async function processThumbOne(item: any) {
    const meta = parseJsonSafe(item.meta) || {};
    const secIdx = Number(meta.section_index ?? (item.sub_key !== "" ? Number(item.sub_key) : 0)) || 0;

    if (haltedNoKeys) {
      await supabase
        .from("study_content_items")
        .update({
          meta: {
            ...meta,
            thumb_status: "pending",
            thumb_locked_until: null,
            thumb_attempts: Math.max(0, Number(meta.thumb_attempts || 1) - 1),
          },
          updated_at: new Date().toISOString(),
        })
        .eq("id", item.id);
      return;
    }

    try {
      const { text: scriptText } = await fetchSourceContent(supabase, item);
      const summaryText = String(item.summary || "").trim();

      if ((!scriptText || scriptText.trim().length < 25) && summaryText.length < 20) {
        await supabase
          .from("study_content_items")
          .update({
            meta: {
              ...meta,
              thumb_status: "skipped",
              thumb_error: "Insufficient script and summary context",
              thumb_locked_until: null,
            },
            updated_at: new Date().toISOString(),
          })
          .eq("id", item.id);
        skipped++;
        details.push({ id: item.id, title: item.title, status: "skipped" });
        return;
      }

      const { systemPrompt, userPrompt } = buildThumbnailPrompt(item, scriptText);
      const out = await callGeminiSvgWithLadder(supabase, systemPrompt, userPrompt, ladder, deadModelsInRun);

      if (out.noKeysLeft) {
        haltedNoKeys = true;
        await supabase
          .from("study_content_items")
          .update({
            meta: {
              ...meta,
              thumb_status: "pending",
              thumb_error: "No active Gemini API keys available (will retry next run)",
              thumb_locked_until: null,
              thumb_attempts: Math.max(0, Number(meta.thumb_attempts || 1) - 1),
            },
            updated_at: new Date().toISOString(),
          })
          .eq("id", item.id);
        details.push({ id: item.id, title: item.title, status: "requeued_no_keys" });
        return;
      }

      const thumbUri = svgToDataUri(out.svg);
      const { error: saveErr } = await supabase.rpc("save_book_audio_section_thumbnail", {
        p_lesson_id: item.source_id,
        p_section_index: secIdx,
        p_svg: out.svg,
        p_item_id: item.id,
        p_thumb_url: thumbUri,
        p_model: out.modelUsed,
      });

      if (saveErr) throw new Error(`save_book_audio_section_thumbnail: ${saveErr.message}`);

      succeeded++;
      details.push({
        id: item.id,
        title: item.title,
        section_index: secIdx,
        model: out.modelUsed,
        status: "done",
        svg_bytes: out.svg.length,
      });
    } catch (err: any) {
      failed++;
      const errMsg = String(err?.message || err).slice(0, 500);
      await supabase
        .from("study_content_items")
        .update({
          meta: {
            ...meta,
            thumb_status: "failed",
            thumb_error: errMsg,
            thumb_locked_until: null,
          },
          updated_at: new Date().toISOString(),
        })
        .eq("id", item.id);
      details.push({ id: item.id, title: item.title, status: "failed", error: errMsg });
    }
  }

  const workerCount = Math.min(concurrency, jobs.length);
  const workers = Array.from({ length: workerCount }, async () => {
    while (cursor < jobs.length) {
      const idx = cursor++;
      if (idx >= jobs.length) break;
      await processThumbOne(jobs[idx]);
    }
  });
  await Promise.all(workers);

    return new Response(
      JSON.stringify({
        ok: true,
        mode: "thumbnails",
        requested_mode: runMode,
        ladder_order: ladder.map((l) => l.model_id),
        dead_models: Array.from(deadModelsInRun),
        claimed: jobs.length,
        concurrency: workerCount,
        succeeded,
        skipped,
        failed,
        halted_no_keys: haltedNoKeys,
        details,
      }),
      { headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
    }
  }

  // PHASE 3 (AUTO FALLTHROUGH OR EXPLICIT mode="note_covers"): Missing Amharic Notes & Cheat Sheets SVG covers
  const { jobs: coverJobs, autoCopied } = await collectMissingNoteCoverJobs(supabase, thumbBatchSize);
  if (coverJobs.length === 0) {
    return new Response(
      JSON.stringify({
        ok: true,
        mode: "note_covers",
        requested_mode: runMode,
        claimed: 0,
        auto_copied: autoCopied,
        message: runMode === "auto"
          ? "All summaries, audio covers, and Amharic/Cheat Sheet covers are complete."
          : "All Amharic/Cheat Sheet covers are complete.",
      }),
      { headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  }

  const coverLadder = await loadBestFirstSvgLadder(supabase, overrideModel);
  const coverDeadModels = new Set<string>();
  let coverSucceeded = 0;
  let coverFailed = 0;
  let coverHaltedNoKeys = false;
  let coverCursor = 0;
  const coverDetails: any[] = [];

  async function processCoverOne(job: NoteCoverJob) {
    if (coverHaltedNoKeys) return;
    try {
      const tableLabel = job.parentTable === "amharic_notes" ? "Amharic Notes" : "Cheat Sheets";
      const { systemPrompt, userPrompt } = buildNoteCoverPrompt({
        kind: job.kind,
        tableLabel,
        course_code: job.course_code,
        chapter_num: job.chapter_num,
        chapter_title: job.chapter_title,
        section_id: job.section_id,
        section_title: job.section_title,
        page_type: job.page_type,
        plan_summary: job.plan_summary,
      });

      const out = await callGeminiSvgWithLadder(supabase, systemPrompt, userPrompt, coverLadder, coverDeadModels);
      if (out.noKeysLeft) {
        coverHaltedNoKeys = true;
        coverDetails.push({ course_code: job.course_code, chapter_num: job.chapter_num, kind: job.kind, status: "requeued_no_keys" });
        return;
      }

      const finalSvg = /\bpreserveAspectRatio\s*=/i.test(out.svg)
        ? out.svg
        : out.svg.replace(/^<svg\b/i, '<svg preserveAspectRatio="xMidYMid slice"');
      const nowIso = new Date().toISOString();

      if (job.kind === "chapter") {
        const { error: uErr } = await supabase
          .from(job.parentTable)
          .update({ thumbnail_svg: finalSvg, updated_at: nowIso })
          .eq("id", job.parentId);
        if (uErr) throw new Error(`${job.parentTable} update: ${uErr.message}`);
      } else {
        const { error: uErr } = await supabase
          .from(job.pageTable)
          .update({ thumbnail_svg: finalSvg, updated_at: nowIso })
          .in("id", job.page_ids);
        if (uErr) throw new Error(`${job.pageTable} update: ${uErr.message}`);
        await syncNoteCoverToStudyIndex(supabase, job.pageTable, job.course_code, job.chapter_num, job.sci_sec_key, job.page_type, finalSvg);
      }

      coverSucceeded++;
      coverDetails.push({
        table: job.kind === "chapter" ? job.parentTable : job.pageTable,
        course_code: job.course_code,
        chapter_num: job.chapter_num,
        kind: job.kind,
        section_id: job.section_id || null,
        pages_updated: job.kind === "chapter" ? 1 : job.page_ids.length,
        model: out.modelUsed,
        status: "done",
      });
    } catch (err: any) {
      coverFailed++;
      coverDetails.push({
        table: job.kind === "chapter" ? job.parentTable : job.pageTable,
        course_code: job.course_code,
        chapter_num: job.chapter_num,
        kind: job.kind,
        section_id: job.section_id || null,
        status: "failed",
        error: String(err?.message || err).slice(0, 300),
      });
    }
  }

  const coverWorkers = Math.min(concurrency, coverJobs.length);
  await Promise.all(Array.from({ length: coverWorkers }, async () => {
    while (coverCursor < coverJobs.length) {
      const idx = coverCursor++;
      if (idx >= coverJobs.length) break;
      await processCoverOne(coverJobs[idx]);
    }
  }));

  return new Response(
    JSON.stringify({
      ok: true,
      mode: "note_covers",
      requested_mode: runMode,
      claimed: coverJobs.length,
      auto_copied: autoCopied,
      succeeded: coverSucceeded,
      failed: coverFailed,
      halted_no_keys: coverHaltedNoKeys,
      details: coverDetails,
    }),
    { headers: { ...corsHeaders, "Content-Type": "application/json" } }
  );
});