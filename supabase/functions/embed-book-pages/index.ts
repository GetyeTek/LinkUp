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

const WORD_NUMS: Record<string, number> = {
  one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10,
  eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17, eighteen: 18
};
const ROMAN_NUMS: Record<string, number> = {
  i: 1, ii: 2, iii: 3, iv: 4, v: 5, vi: 6, vii: 7, viii: 8, ix: 9, x: 10, xi: 11, xii: 12
};

const extractChapterNum = (str: string): number | null => {
  const s = String(str || '').trim();
  if (!s) return null;
  const digit = s.match(/(?:chapter|unit|ch|part|module)\s*[-:.#]?\s*0*(\d+)\b/i) || s.match(/^(\d+)\s*[-:.]\s+/);
  if (digit) return parseInt(digit[1], 10);
  const word = s.match(/(?:chapter|unit|ch|part|module)\s*[-:.]?\s*(one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen|eighteen)\b/i);
  if (word) return WORD_NUMS[word[1].toLowerCase()] || null;
  const roman = s.match(/(?:chapter|unit|ch|part|module)\s*[-:.]?\s*(xii|xi|x|ix|viii|vii|vi|iv|v|iii|ii|i)\b/i);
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

const extractText = (block: any): string => {
  if (!block || typeof block !== 'object') return '';
  const text: string[] = [];
  if (block.main) text.push(String(block.main));
  if (block.sub) text.push(String(block.sub));
  if (block.title) text.push(String(block.title));
  if (block.label) text.push(String(block.label));
  if (block.body) text.push(String(block.body));
  if (block.text) text.push(String(block.text));
  if (block.caption) text.push(String(block.caption));
  if (block.note) text.push(String(block.note));
  if (block.summary) text.push(String(block.summary));
  if (Array.isArray(block.items)) text.push(block.items.map((x: any) => typeof x === 'string' ? x : (x?.text || x?.title || '')).join(' '));
  if (Array.isArray(block.premises)) text.push(block.premises.join(' '));
  if (block.conclusion) text.push(String(block.conclusion));
  if (block.question) text.push(String(block.question));
  if (Array.isArray(block.options)) text.push(block.options.map((o: any) => typeof o === 'string' ? o : (o?.text || '')).join(' '));
  if (block.explanation) text.push(String(block.explanation));
  if (Array.isArray(block.headers)) text.push(block.headers.join(' | '));
  if (Array.isArray(block.rows)) {
    block.rows.forEach((row: any) => {
      if (Array.isArray(row)) text.push(row.map((c: any) => String(c ?? '')).join(' | '));
    });
  }
  return text.join(' ').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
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

const isNoiseBlock = (blockType: string): boolean => {
  const t = String(blockType || '').toLowerCase().trim();
  return t === 'spacer' || t === 'page-number' || t === 'footer' || t.endsWith('-footer');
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

  // If no book_id supplied, auto-pick the active book orderly
  if (!book_id) {
    // 1. If a book is already underway (has completed jobs AND pending jobs), stick with it until 100%
    const { data: recentCompleted } = await supabase
      .from('embedding_progress')
      .select('book_id')
      .eq('status', 'completed')
      .order('updated_at', { ascending: false })
      .limit(1)
      .maybeSingle();

    if (recentCompleted?.book_id) {
      const { count } = await supabase
        .from('embedding_progress')
        .select('id', { count: 'exact', head: true })
        .eq('book_id', recentCompleted.book_id)
        .in('status', ['pending', 'failed']);

      if (count && count > 0) {
        book_id = recentCompleted.book_id;
      }
    }

    // 2. If no book is underway (or previous one finished), pick the first published book with pending jobs
    if (!book_id) {
      const { data: allBooks } = await supabase
        .from('books')
        .select('id, title')
        .eq('is_published', true)
        .order('title', { ascending: true });

      if (Array.isArray(allBooks)) {
        for (const b of allBooks) {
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
    interface TocRawNode { order: number; rawPage: string; path: string[]; title: string }
    const rawTocNodes: TocRawNode[] = [];
    const flatten = (nodes: any[], parents: string[] = []) => {
      if (!Array.isArray(nodes)) return;
      for (const node of nodes) {
        const title = String(node?.title || '').trim();
        if (!title) continue;
        const path = [...parents, title];
        const rawPage = node?.page !== undefined && node?.page !== null ? String(node.page).trim() : '';
        if (rawPage) {
          rawTocNodes.push({ order: rawTocNodes.length, rawPage, path, title });
        }
        flatten(node?.children, path);
      }
    };
    flatten(bookData.toc);

    const flatTOC: { page: number; order: number; path: string[] }[] = [];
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
          return resolvedPage ? { page: Number(resolvedPage), order: item.order, path: item.path } : null;
        })
      );
      resolvedBatch.forEach(r => { if (r) flatTOC.push(r); });
    }
    flatTOC.sort((a, b) => (a.page - b.page) || (a.order - b.order));

    const getTocContext = (canvasPage: number) => {
      let active: string[] = [];
      for (const node of flatTOC) {
        if (node.page <= canvasPage) active = node.path;
        else break;
      }
      const chapterNum = active[0] ? extractChapterNum(active[0]) : null;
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
      const footerBlock = blocks.find((b: any) => b && typeof b === 'object' && String(b.type || '').toLowerCase().includes('footer') && b.val !== undefined && b.val !== null);
      if (footerBlock && String(footerBlock.val).trim()) {
        printedPageMap.set(p.page_number, String(footerBlock.val).trim());
      }
    });

    // Helper: embed a chunk with automatic key rotation on 429
    const embedChunk = async (title: string, chunk: string, initialKeyId: number, initialKey: string) => {
      let keyId = initialKeyId;
      let apiKey = initialKey;

      for (let attempt = 1; attempt <= 3; attempt++) {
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

        if (geminiRes.status === 429) {
          console.warn(`[GEMINI 429] Cooling down key ${keyId} (attempt ${attempt})...`);
          await supabase.rpc('cooldown_gemini_api_key', { p_id: keyId, p_seconds: 120 });
          if (attempt < 3) {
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
          throw new Error(`Gemini 429 Rate Limit on Key ${keyId}.`);
        }

        if (!geminiRes.ok) {
          const errText = await geminiRes.text();
          throw new Error(`Gemini API Error (${geminiRes.status}): ${errText.slice(0, 200)}`);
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