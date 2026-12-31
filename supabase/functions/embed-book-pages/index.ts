import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, accept-encoding",
};

const GEMINI_MODEL = "gemini-embedding-2";
const CHUNK_MAX_SIZE = 1000;
const CHUNK_OVERLAP = 200;
const DIMENSIONS = 768;
const DEFAULT_BATCH_SIZE = 50;

const EXCLUDED_COURSE_CODES = new Set(['MATH_1011', 'MATH_1012', 'SPSC_1011']);
const normalizeCourseCode = (code: any): string =>
  String(code || '').trim().toUpperCase().replace(/\s+/g, '_');

const NON_CHAPTER_TOC_RE = /^(?:cover\s*page|acknowledg(?:e)?ments?|table\s+of\s+(?:contents|figures|tables)|course\s+(?:contents|information|description|introduction|objectives?|policy|progress\s+evaluation)|module\s+(?:preface|overview|introduction|objectives?)|introduction\s+to\s+the\s+module|preface|foreword|abstract|glossary|references?|bibliography|reading\s+list|supplementary\s+readings?|appendix|appendices|approach\/methods\/strategies|assessment\s+and\s+evaluation|[ivx]+\.\s*course\b)/i;
const REAL_CHAPTER_TOC_RE = /^(?:chapter|unit|module|part)\s*(?:\d+|[ivxlcdm]+|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen|eighteen|nineteen|twenty)\b/i;

const isRealTocChapter = (node: any): boolean => {
  if (!node || typeof node !== 'object') return false;
  const title = String(node.title || '').replace(/\s+/g, ' ').trim();
  if (!title || NON_CHAPTER_TOC_RE.test(title)) return false;
  const kids = Array.isArray(node.children) ? node.children.length : 0;
  if (/^introduction$/i.test(title) && kids === 0) return false;
  if (REAL_CHAPTER_TOC_RE.test(title)) return true;
  // Catches Physics-style uppercase chapters ("PRELIMINARIES", "FLUID MECHANICS", etc.)
  return kids >= 2;
};

const WORD_NUMS: Record<string, number> = {
  one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10,
  eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17, eighteen: 18, nineteen: 19, twenty: 20
};
const ROMAN_NUMS: Record<string, number> = {
  i: 1, ii: 2, iii: 3, iv: 4, v: 5, vi: 6, vii: 7, viii: 8, ix: 9, x: 10,
  xi: 11, xii: 12, xiii: 13, xiv: 14, xv: 15, xvi: 16, xvii: 17, xviii: 18, xix: 19, xx: 20
};

const extractChapterNum = (str: string): number | null => {
  const s = String(str || '').trim();
  if (!s) return null;
  const digit = s.match(/(?:chapter|unit|ch|part|module)\s*[-:.#]?\s*0*(\d+)\b/i) || s.match(/^(\d+)\s*[-:.]\s+/);
  if (digit) return parseInt(digit[1], 10);
  const word = s.match(/(?:chapter|unit|ch|part|module)\s*[-:.]?\s*(twenty|nineteen|eighteen|seventeen|sixteen|fifteen|fourteen|thirteen|twelve|eleven|ten|nine|eight|seven|six|five|four|three|two|one)\b/i);
  if (word) return WORD_NUMS[word[1].toLowerCase()] || null;
  const roman = s.match(/(?:chapter|unit|ch|part|module)\s*[-:.]?\s*(xix|xviii|xvii|xvi|xv|xiv|xiii|xii|xi|viii|vii|vi|iv|ix|iii|ii|xx|x|v|i)\b/i);
  if (roman) return ROMAN_NUMS[roman[1].toLowerCase()] || null;
  return null;
};

const extractSectionTag = (str: string): string | null => {
  const s = String(str || '').trim();
  const lessonM = s.match(/\b(?:lesson|l)\s*[-:.]?\s*0*(\d+)\b/i);
  if (lessonM) return `L${lessonM[1]}`;
  const numM = s.match(/^([0-9]+(?:\.[0-9]+)*)/);
  return numM ? numM[1].replace(/\.+$/, '') : null;
};

const HTML_ENTITIES: Record<string, string> = {
  nbsp: ' ', amp: '&', lt: '<', gt: '>', quot: '"', apos: "'",
  rarr: '→', larr: '←', harr: '↔', times: '×', divide: '÷',
  minus: '−', plusmn: '±', deg: '°', le: '≤', ge: '≥', ne: '≠',
  asymp: '≈', ndash: '–', mdash: '—', rsquo: '’', lsquo: '‘',
  rdquo: '”', ldquo: '“', hellip: '…', bull: '•', middot: '·'
};

const cleanHtml = (val: any): string => {
  if (val === null || val === undefined) return '';
  let s = String(val);
  if (!s) return '';
  s = s.replace(/<svg\b[\s\S]*?<\/svg>/gi, ' ')
    .replace(/<br\s*\/?>/gi, ' ')
    .replace(/<sup\b[^>]*>([\s\S]*?)<\/sup>/gi, '^$1')
    .replace(/<sub\b[^>]*>([\s\S]*?)<\/sub>/gi, '_$1')
    .replace(/<[^>]+>/g, ' ');
  s = s.replace(/&([a-zA-Z]+);/g, (m, name) => {
    const k = name.toLowerCase();
    return HTML_ENTITIES[k] !== undefined ? HTML_ENTITIES[k] : m;
  }).replace(/&#(\d+);/g, (_, n) => {
    const code = parseInt(n, 10);
    return (!isNaN(code) && code > 0 && code < 1114111) ? String.fromCodePoint(code) : '';
  }).replace(/&#x([0-9a-fA-F]+);/g, (_, h) => {
    const code = parseInt(h, 16);
    return (!isNaN(code) && code > 0 && code < 1114111) ? String.fromCodePoint(code) : '';
  });
  return s.replace(/\s+/g, ' ').trim();
};

const extractItemText = (x: any): string => {
  if (x === null || x === undefined) return '';
  if (typeof x === 'string' || typeof x === 'number') return cleanHtml(x);
  if (typeof x !== 'object') return '';
  if (x.speaker !== undefined && x.text !== undefined) {
    const sp = cleanHtml(x.speaker);
    const tx = cleanHtml(x.text);
    return tx ? `${sp}: ${tx}` : sp;
  }
  if (x.top !== undefined && x.bot !== undefined) {
    return `(${cleanHtml(x.top)} / ${cleanHtml(x.bot)})`;
  }
  if (x.label !== undefined && Array.isArray(x.electrons)) {
    return `${cleanHtml(x.label)}: [${x.electrons.join(', ')}]`;
  }
  if (x.label !== undefined && Array.isArray(x.lines)) {
    return `${cleanHtml(x.label)} ${x.lines.map(cleanHtml).filter(Boolean).join(' ')}`.trim();
  }
  if (x.op !== undefined && Array.isArray(x.rows)) {
    const mat = x.rows.map((r: any) => Array.isArray(r) ? `[${r.map(extractItemText).join(', ')}]` : extractItemText(r)).join('; ');
    return `${cleanHtml(x.op)} -> ${mat}`;
  }
  const parts: string[] = [];
  for (const k of ['question', 'title', 'label', 'text', 'body', 'content', 'prompt']) {
    if (x[k] !== undefined && x[k] !== null && x[k] !== '') {
      const c = cleanHtml(x[k]);
      if (c) parts.push(c);
    }
  }
  if (x.table && Array.isArray(x.table.rows)) {
    x.table.rows.forEach((r: any) => {
      const cells = Array.isArray(r) ? r : (Array.isArray(r?.cells) ? r.cells : []);
      const rowTxt = cells.map(extractItemText).filter(Boolean).join(' | ');
      if (rowTxt) parts.push(rowTxt);
    });
  }
  return parts.join(' ').trim();
};

const extractText = (block: any): string => {
  if (!block || typeof block !== 'object') return '';
  const text: string[] = [];
  const pushField = (v: any) => {
    const c = cleanHtml(v);
    if (c) text.push(c);
  };

  for (const k of [
    'main', 'sub', 'title', 'subtitle', 'label', 'prompt',
    'instruction', 'instructions', 'intro', 'quote', 'author',
    'body', 'text', 'caption', 'note', 'summary', 'question',
    'explanation', 'conclusion', 'initial', 'result', 'symbol',
    'solution', 'extra'
  ]) {
    if (block[k] !== undefined && block[k] !== null) pushField(block[k]);
  }

  if (block.details && typeof block.details === 'object' && !Array.isArray(block.details)) {
    Object.keys(block.details).forEach((k) => {
      const v = cleanHtml(block.details[k]);
      if (v) text.push(`${k}: ${v}`);
    });
  }

  if (block.col1Header) pushField(block.col1Header);
  if (Array.isArray(block.col1Items)) block.col1Items.forEach((x: any) => { const s = extractItemText(x); if (s) text.push(s); });
  if (block.col2Header) pushField(block.col2Header);
  if (Array.isArray(block.col2Items)) block.col2Items.forEach((x: any) => { const s = extractItemText(x); if (s) text.push(s); });

  for (const ak of ['items', 'points', 'questions', 'equations', 'steps', 'exchanges', 'columns', 'premises', 'options', 'factors', 'subshells', 'words']) {
    if (Array.isArray(block[ak])) {
      const joined = block[ak].map(extractItemText).filter(Boolean).join(' ');
      if (joined) text.push(joined);
    }
  }

  if (Array.isArray(block.sections)) {
    block.sections.forEach((sec: any) => {
      if (!sec || typeof sec !== 'object') return;
      if (sec.title) pushField(sec.title);
      if (Array.isArray(sec.questions)) {
        sec.questions.forEach((q: any) => { const s = extractItemText(q); if (s) text.push(s); });
      }
      if (sec.body) pushField(sec.body);
    });
  }

  if (Array.isArray(block.headers)) {
    const hdr = block.headers.map(extractItemText).filter(Boolean).join(' | ');
    if (hdr) text.push(hdr);
  }
  if (Array.isArray(block.rows)) {
    block.rows.forEach((row: any) => {
      if (Array.isArray(row)) {
        const line = row.map(extractItemText).filter(Boolean).join(' | ');
        if (line) text.push(line);
      } else if (row && Array.isArray(row.values)) {
        const lbl = cleanHtml(row.label);
        text.push(`${lbl ? lbl + ': ' : ''}${row.values.join(' ')}`.trim());
      } else {
        const line = extractItemText(row);
        if (line) text.push(line);
      }
    });
  }
  return text.join(' ').replace(/\s+/g, ' ').trim();
};

const chunkText = (text: string): string[] => {
  const chunks: string[] = [];
  let start = 0;
  while (start < text.length) {
    let end = Math.min(start + CHUNK_MAX_SIZE, text.length);
    if (end < text.length) {
      const win = text.slice(start, end);
      let cut = Math.max(...['. ', '? ', '! ', '።', '\n'].map(s => win.lastIndexOf(s)));
      if (cut < CHUNK_MAX_SIZE / 2) cut = win.lastIndexOf(' ');
      if (cut >= CHUNK_MAX_SIZE / 2) end = start + cut + 1;
    }
    const piece = text.slice(start, end).trim();
    if (piece) chunks.push(piece);
    if (end >= text.length) break;
    start = end - CHUNK_OVERLAP;
    const space = text.indexOf(' ', start);
    if (space !== -1 && space < end) start = space + 1;
  }
  return chunks;
};

const SKIP_BLOCK_TYPES = new Set([
  'spacer', 'page-number', 'footer', 'logic-header', 'history-header',
  'math-running-header', 'flen-blank-lines', 'emte-logo-row',
  'reference', 'reference-item', 'geog-toc', 'logic-toc', 'econ-toc',
  'history-toc-table'
]);

const isNoiseBlock = (blockType: string): boolean => {
  const t = String(blockType || '').toLowerCase().trim();
  return !t || SKIP_BLOCK_TYPES.has(t) || /(?:^|-)(?:footer|cover|bib-item|reference)$/.test(t);
};

serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });

  const SUPABASE_URL = Deno.env.get('SUPABASE_URL');
  const SUPABASE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  const PINECONE_API_KEY = Deno.env.get('PINECONE_API_KEY');
  const PINECONE_HOST = Deno.env.get('PINECONE_INDEX_HOST');
  const expectedGatewaySecret = Deno.env.get('INTERNAL_GATEWAY_SECRET') || 'linkup-internal-worker-secret-2026';

  const authHeader = req.headers.get('Authorization') || '';
  const isGateway = req.headers.get('X-Internal-Gateway-Secret') === expectedGatewaySecret;
  const isServiceRole = Boolean(SUPABASE_KEY && authHeader === `Bearer ${SUPABASE_KEY}`);
  if (!isGateway && !isServiceRole) {
    return new Response(JSON.stringify({ error: 'Forbidden: Administrative or gateway authorization required.' }), {
      status: 403,
      headers: { ...corsHeaders, "Content-Type": "application/json" }
    });
  }

  if (!SUPABASE_URL || !SUPABASE_KEY || !PINECONE_API_KEY || !PINECONE_HOST) {
    return new Response(JSON.stringify({ error: "Server configuration error: Missing Supabase or Pinecone secrets." }), {
      status: 500,
      headers: { ...corsHeaders, "Content-Type": "application/json" }
    });
  }

  const supabase = createClient(SUPABASE_URL, SUPABASE_KEY);

  console.log(`\n[START] Embedding Pipeline (gemini-embedding-2) triggered at ${new Date().toISOString()}`);

  const url = new URL(req.url);
  let book_id = url.searchParams.get("book_id") || "";
  let batch_size = DEFAULT_BATCH_SIZE;

  const qBatch = url.searchParams.get("batch_size");
  if (qBatch) batch_size = Math.max(1, Math.min(100, Number(qBatch) || DEFAULT_BATCH_SIZE));

  try {
    if (req.method === "POST") {
      const body = await req.json().catch(() => ({}));
      if (body.book_id) book_id = String(body.book_id).trim();
      if (body.batch_size !== undefined) {
        batch_size = Math.max(1, Math.min(100, Number(body.batch_size) || DEFAULT_BATCH_SIZE));
      }
    }
  } catch (_) {}

  // Guard explicit book_id calls against excluded books (MATH 1011, MATH 1012, SPSC 1011)
  if (book_id) {
    const { data: requestedBook } = await supabase
      .from('books')
      .select('id, title, course_code')
      .eq('id', book_id)
      .maybeSingle();
    const reqCode = normalizeCourseCode(requestedBook?.course_code);
    if (reqCode && EXCLUDED_COURSE_CODES.has(reqCode)) {
      return new Response(JSON.stringify({
        status: 'skipped_excluded',
        message: `${reqCode} (${requestedBook?.title || book_id}) is currently excluded from embedding.`,
        processed: 0
      }), { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } });
    }
  }

  // If no book_id supplied, auto-pick the active non-excluded book orderly
  if (!book_id) {
    // 1. If a non-excluded book is already underway, stick with it until 100%
    const { data: recentCompleted } = await supabase
      .from('embedding_progress')
      .select('book_id')
      .eq('status', 'completed')
      .order('updated_at', { ascending: false })
      .limit(1)
      .maybeSingle();

    if (recentCompleted?.book_id) {
      const { data: rcBook } = await supabase
        .from('books')
        .select('course_code')
        .eq('id', recentCompleted.book_id)
        .maybeSingle();
      if (!EXCLUDED_COURSE_CODES.has(normalizeCourseCode(rcBook?.course_code))) {
        const { count } = await supabase
          .from('embedding_progress')
          .select('id', { count: 'exact', head: true })
          .eq('book_id', recentCompleted.book_id)
          .in('status', ['pending', 'failed']);

        if (count && count > 0) {
          book_id = recentCompleted.book_id;
        }
      }
    }

    // 2. If no book is underway (or previous one finished/excluded), pick the first published eligible book
    if (!book_id) {
      const { data: allBooks } = await supabase
        .from('books')
        .select('id, title, course_code')
        .eq('is_published', true)
        .order('title', { ascending: true });

      if (Array.isArray(allBooks)) {
        for (const b of allBooks) {
          if (EXCLUDED_COURSE_CODES.has(normalizeCourseCode(b.course_code))) continue;
          const { count } = await supabase
            .from('embedding_progress')
            .select('id', { count: 'exact', head: true })
            .eq('book_id', b.id)
            .in('status', ['pending', 'failed']);

          if (count && count > 0) {
            book_id = b.id;
            break;
          }
        }
      }
    }
  }

  if (!book_id) {
    return new Response(JSON.stringify({ 
      status: "all_complete", 
      message: "All books are 100% embedded! No pending jobs found in queue." 
    }), {
      status: 200,
      headers: { ...corsHeaders, "Content-Type": "application/json" }
    });
  }

  try {
    // 1. Acquire Locked Jobs
    const { data: jobs, error: jobsError } = await supabase.rpc('acquire_embedding_jobs', {
      p_book_id: book_id,
      p_batch_size: batch_size
    });
    if (jobsError) throw jobsError;

    if (!jobs || jobs.length === 0) {
      return new Response(JSON.stringify({ message: "No jobs to process.", processed: 0 }), {
        headers: { ...corsHeaders, "Content-Type": "application/json" }
      });
    }

    // 2. Fetch Book Metadata & TOC
    const { data: bookData, error: bookError } = await supabase
      .from('books')
      .select('title, course_code, toc, page_offset')
      .eq('id', book_id)
      .single();
    if (bookError) throw bookError;

    const courseCode = String(bookData.course_code || '').trim().toUpperCase().replace(/\s+/g, '_');
    const pageOffset = Number(bookData.page_offset) || 0;

    // 3. Flatten TOC & Resolve Every Node to Canonical Canvas Page via resolve_toc_book_page
    interface TocRawNode { order: number; rawPage: string; path: string[]; title: string; chapterNum: number | null }
    const topLevelChapterNumMap = new Map<string, number | null>();
    if (Array.isArray(bookData.toc)) {
      let seqCh = 0;
      for (const top of bookData.toc) {
        const t = String(top?.title || '').trim();
        if (!t) continue;
        if (isRealTocChapter(top)) {
          seqCh++;
          topLevelChapterNumMap.set(t, extractChapterNum(t) ?? seqCh);
        } else {
          topLevelChapterNumMap.set(t, null);
        }
      }
    }

    const rawTocNodes: TocRawNode[] = [];
    const flatten = (nodes: any[], parents: string[] = []) => {
      if (!Array.isArray(nodes)) return;
      for (const node of nodes) {
        const title = String(node?.title || '').trim();
        if (!title) continue;
        const path = [...parents, title];
        const rawPage = node?.page !== undefined && node?.page !== null ? String(node.page).trim() : '';
        if (rawPage) {
          const chNum = path[0] ? (topLevelChapterNumMap.get(path[0]) ?? extractChapterNum(path[0])) : null;
          rawTocNodes.push({ order: rawTocNodes.length, rawPage, path, title, chapterNum: chNum });
        }
        flatten(node?.children, path);
      }
    };
    flatten(bookData.toc);

    const flatTOC: { page: number; order: number; path: string[]; chapterNum: number | null }[] = [];
    for (let i = 0; i < rawTocNodes.length; i += 20) {
      const slice = rawTocNodes.slice(i, i + 20);
      const resolvedBatch = await Promise.all(
        slice.map(async (item) => {
          const { data: resolvedPage } = await supabase.rpc('resolve_toc_book_page', {
            p_book_id: book_id,
            p_raw_page: item.rawPage,
            p_page_offset: pageOffset,
            p_title: item.title
          });
          return resolvedPage ? { page: Number(resolvedPage), order: item.order, path: item.path, chapterNum: item.chapterNum } : null;
        })
      );
      resolvedBatch.forEach(r => { if (r) flatTOC.push(r); });
    }
    flatTOC.sort((a, b) => (a.page - b.page) || (a.order - b.order));

    const getTocContext = (canvasPage: number) => {
      let active: string[] = [];
      let chapterNum: number | null = null;
      for (const node of flatTOC) {
        if (node.page <= canvasPage) {
          active = node.path;
          chapterNum = node.chapterNum;
        } else break;
      }
      const deepest = active.length > 0 ? active[active.length - 1] : '';
      const sectionTag = deepest ? extractSectionTag(deepest) : null;
      return {
        tocPath: active,
        chapterPath: active.join(' / ') || "General Content",
        chapterNum,
        sectionTag
      };
    };

    // 4. Pre-fetch physical pages needed for this batch
    const pageNumbersToFetch = [...new Set(jobs.map((j: any) => j.page_number))];
    const { data: pagesData, error: pagesError } = await supabase
      .from('book_pages')
      .select('page_number, content_json')
      .eq('book_id', book_id)
      .in('page_number', pageNumbersToFetch);
    if (pagesError) throw pagesError;

    const pagesMap = new Map<number, any[]>();
    const printedPageMap = new Map<number, string>();
    (pagesData || []).forEach((p: any) => {
      const blocks = Array.isArray(p.content_json) ? p.content_json : [];
      pagesMap.set(p.page_number, blocks);
      const footerBlock = blocks.find((b: any) =>
        b && typeof b === 'object' &&
        String(b.type || '').toLowerCase().includes('footer') &&
        ((b.val !== undefined && b.val !== null) || (b.page !== undefined && b.page !== null))
      );
      const footerVal = footerBlock ? String(footerBlock.val ?? footerBlock.page ?? '').trim() : '';
      if (footerVal) {
        printedPageMap.set(p.page_number, footerVal);
      }
    });

    // Helper: embed a chunk with automatic key rotation on 429, 503, and banned/invalid/zero-quota keys
    const embedChunk = async (title: string, chunk: string, initialKeyId: number, initialKey: string) => {
      let keyId = initialKeyId;
      let apiKey = initialKey;
      const maxAttempts = 5;

      for (let attempt = 1; attempt <= maxAttempts; attempt++) {
        const geminiRes = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_MODEL}:embedContent?key=${apiKey}`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            model: `models/${GEMINI_MODEL}`,
            content: { parts: [{ text: `title: ${title} | text: ${chunk}` }] },
            taskType: "RETRIEVAL_DOCUMENT",
            outputDimensionality: DIMENSIONS
          })
        });

        if (!geminiRes.ok) {
          const errText = await geminiRes.text();
          const compact = errText.replace(/\s+/g, ' ').trim();
          const isBanned = geminiRes.status === 401 || geminiRes.status === 403 ||
            /PERMISSION_DENIED|ACCESS_DENIED|API_KEY_INVALID|CONSUMER_SUSPENDED|ACCOUNT_DELETED/i.test(compact);
          const isHardZero = geminiRes.status === 429 && (
            /"quota_limit_value"\s*:\s*"0"/i.test(compact) ||
            /"limit"\s*:\s*0\b/i.test(compact) ||
            /limit\s*[:=]\s*0\b/i.test(compact)
          );
          const isRetryable = geminiRes.status === 429 || geminiRes.status === 503 || isBanned;

          if (isBanned || isHardZero) {
            console.warn(`[GEMINI DEAD KEY ${keyId}] HTTP ${geminiRes.status} — deactivating and rotating...`);
            await supabase.from('api_keys').update({ is_active: false, cooldown_until: null }).eq('id', keyId);
          } else if (geminiRes.status === 429) {
            const isDaily = /PerDay/i.test(compact);
            console.warn(`[GEMINI 429] Cooling down key ${keyId} (${isDaily ? '1800s daily' : '120s'}) attempt ${attempt}...`);
            await supabase.rpc('cooldown_gemini_api_key', { p_id: keyId, p_seconds: isDaily ? 1800 : 120 });
          }

          if (isRetryable && attempt < maxAttempts) {
            if (geminiRes.status === 503) await new Promise(r => setTimeout(r, 800));
            const { data: leased } = await supabase.rpc('lease_gemini_api_key', {
              p_cost: 0,
              p_user_id: null,
              p_exclude_selective: false
            });
            const row = Array.isArray(leased) ? leased[0] : leased;
            if (row?.api_key) {
              keyId = row.id;
              apiKey = row.api_key;
              continue;
            }
          }
          throw new Error(`Gemini API Error (${geminiRes.status}) on Key ${keyId}: ${compact.slice(0, 200)}`);
        }

        const geminiData = await geminiRes.json();
        const vector = geminiData.embedding?.values;
        if (!Array.isArray(vector) || vector.length === 0) {
          throw new Error("Empty vector received from Gemini.");
        }
        return vector;
      }
      throw new Error("Failed to embed chunk after key rotations.");
    };

    // 5. Generate Embeddings & Collect Vectors for Batched Pinecone Upsert
    const pendingVectors: any[] = [];
    const jobsToCompleteNow: string[] = [];
    const jobsAwaitingUpsert: string[] = [];
    let failCount = 0;

    for (const job of jobs) {
      try {
        const pageContent = pagesMap.get(job.page_number);
        const block = pageContent?.[job.block_index];
        if (!block) {
          jobsToCompleteNow.push(job.job_id);
          continue;
        }

        const rawText = extractText(block);
        if (!rawText || rawText.length < 10 || isNoiseBlock(block.type)) {
          jobsToCompleteNow.push(job.job_id);
          continue;
        }

        const { tocPath, chapterPath, chapterNum, sectionTag } = getTocContext(job.page_number);
        const printedPage = printedPageMap.get(job.page_number) || (job.page_number - pageOffset > 0 ? String(job.page_number - pageOffset) : '');
        const textChunks = chunkText(rawText);

        for (let cIdx = 0; cIdx < textChunks.length; cIdx++) {
          const chunk = textChunks[cIdx];
          const vector = await embedChunk(chapterPath, chunk, job.api_key_id, job.api_key);
          const vectorId = `b_${book_id}_p${job.page_number}_blk${job.block_index}_c${cIdx}`;

          pendingVectors.push({
            id: vectorId,
            values: vector,
            metadata: {
              book_id,
              book_title: bookData.title,
              ...(courseCode && { course_code: courseCode }),
              chapter_title: chapterPath,
              ...(chapterNum !== null && { chapter_num: chapterNum }),
              ...(sectionTag && { section_tag: sectionTag }),
              toc_path: tocPath,
              ...(tocPath[0] && { toc_l1: tocPath[0] }),
              ...(tocPath[1] && { toc_l2: tocPath[1] }),
              ...(tocPath[2] && { toc_l3: tocPath[2] }),
              page_number: job.page_number,
              ...(printedPage && { printed_page: printedPage }),
              block_index: job.block_index,
              block_type: block.type || 'unknown',
              chunk_index: cIdx,
              total_chunks: textChunks.length,
              embedding_model: GEMINI_MODEL,
              text: chunk
            }
          });
        }

        jobsAwaitingUpsert.push(job.job_id);
      } catch (jobErr: any) {
        console.error(`[JOB FAILED] ${job.job_id}: ${jobErr?.message || jobErr}`);
        await supabase.rpc('fail_embedding_job', { p_job_id: job.job_id, p_error: String(jobErr?.message || jobErr) });
        failCount++;
      }
    }

    // 6. Batch Upsert to Pinecone (clean namespace = book_id, no _v2)
    if (pendingVectors.length > 0) {
      const cleanHost = PINECONE_HOST.replace(/\/$/, '').replace(/^https?:\/\//, '');
      for (let i = 0; i < pendingVectors.length; i += 100) {
        const batch = pendingVectors.slice(i, i + 100);
        const pineconeRes = await fetch(`https://${cleanHost}/vectors/upsert`, {
          method: 'POST',
          headers: {
            'Api-Key': PINECONE_API_KEY,
            'Content-Type': 'application/json'
          },
          body: JSON.stringify({
            vectors: batch,
            namespace: book_id
          })
        });

        if (!pineconeRes.ok) {
          const pErr = await pineconeRes.text();
          // Mark remaining awaiting jobs as failed if Pinecone rejected batch
          await Promise.all(
            jobsAwaitingUpsert.map(jid =>
              supabase.rpc('fail_embedding_job', { p_job_id: jid, p_error: `Pinecone Upsert Failed: ${pErr.slice(0, 200)}` })
            )
          );
          throw new Error(`Pinecone Upsert Failed (${pineconeRes.status}): ${pErr}`);
        }
      }
    }

    // 7. Complete all skipped & upserted jobs
    const allCompleted = [...jobsToCompleteNow, ...jobsAwaitingUpsert];
    await Promise.all(
      allCompleted.map(jid => supabase.rpc('complete_embedding_job', { p_job_id: jid }))
    );

    console.log(`[COMPLETE] Batch finished. Success: ${allCompleted.length} | Failed: ${failCount} | Vectors: ${pendingVectors.length}`);

    return new Response(JSON.stringify({
      status: "Pipeline finished",
      processed: jobs.length,
      success: allCompleted.length,
      failed: failCount,
      vectors_upserted: pendingVectors.length
    }), { headers: { ...corsHeaders, "Content-Type": "application/json" } });

  } catch (globalError: any) {
    console.error(`[FATAL PIPELINE CRASH] ${globalError?.message || globalError}`);
    return new Response(JSON.stringify({ error: globalError?.message || String(globalError) }), {
      status: 500,
      headers: { ...corsHeaders, "Content-Type": "application/json" }
    });
  }
});