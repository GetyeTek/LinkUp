const CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Authorization, X-Auth-Key",
};

const DEFAULT_CHAT_MODEL = "@cf/meta/llama-3.1-8b-instruct";
const CATALOG_CACHE_TTL_SECONDS = 600;

const FALLBACK_MODELS = [
  {
    id: "@cf/google/gemma-4-26b-a4b-it",
    name: "gemma-4-26b-a4b-it",
    task: "Text Generation",
    description: "Google Gemma 4 26B A4B MoE model with configurable thinking/reasoning.",
    tags: ["text-generation", "reasoning", "chat"],
  },
  {
    id: "@cf/meta/llama-3.3-70b-instruct-fp8-fast",
    name: "llama-3.3-70b-instruct-fp8-fast",
    task: "Text Generation",
    description: "Meta Llama 3.3 70B quantized fp8 fast instruct model.",
    tags: ["text-generation", "chat"],
  },
  {
    id: "@cf/meta/llama-3.1-8b-instruct",
    name: "llama-3.1-8b-instruct",
    task: "Text Generation",
    description: "Fast multilingual Meta Llama 3.1 8B instruct model.",
    tags: ["text-generation", "chat"],
  },
  {
    id: "@cf/meta/llama-3.2-3b-instruct",
    name: "llama-3.2-3b-instruct",
    task: "Text Generation",
    description: "Lightweight Llama 3.2 3B instruct model.",
    tags: ["text-generation", "chat"],
  },
  {
    id: "@cf/qwen/qwen2.5-coder-32b-instruct",
    name: "qwen2.5-coder-32b-instruct",
    task: "Text Generation",
    description: "Qwen 2.5 Coder 32B tuned for coding and reasoning.",
    tags: ["text-generation", "coding"],
  },
  {
    id: "@cf/deepseek-ai/deepseek-r1-distill-qwen-32b",
    name: "deepseek-r1-distill-qwen-32b",
    task: "Text Generation",
    description: "DeepSeek R1 distilled Qwen 32B reasoning model.",
    tags: ["text-generation", "reasoning"],
  },
  {
    id: "@cf/google/gemma-3-12b-it",
    name: "gemma-3-12b-it",
    task: "Text Generation",
    description: "Google Gemma 3 12B instruction-tuned model.",
    tags: ["text-generation", "chat"],
  },
  {
    id: "@cf/mistralai/mistral-small-3.1-24b-instruct",
    name: "mistral-small-3.1-24b-instruct",
    task: "Text Generation",
    description: "Mistral Small 3.1 24B instruction-tuned model.",
    tags: ["text-generation", "chat"],
  },
];

function jsonResponse(data, status = 200, extraHeaders = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      ...CORS_HEADERS,
      "Content-Type": "application/json; charset=utf-8",
      ...extraHeaders,
    },
  });
}

function checkAuth(request, env, url) {
  if (!env.AUTH_KEY) return null;
  const authHeader = request.headers.get("Authorization") || "";
  const bearer = authHeader.startsWith("Bearer ") ? authHeader.slice(7).trim() : "";
  const clientKey = request.headers.get("X-Auth-Key") || bearer || url.searchParams.get("key");
  if (!clientKey || clientKey !== env.AUTH_KEY) {
    return jsonResponse({ success: false, error: "Unauthorized" }, 401);
  }
  return null;
}

function normalizeModel(raw) {
  const id = raw.name || raw.id || "";
  const shortName = id.includes("/") ? id.split("/").slice(2).join("/") || id : id;
  const task = typeof raw.task === "object" && raw.task !== null
    ? raw.task.name || raw.task.description || "Unknown"
    : raw.task || "Unknown";

  const properties = Array.isArray(raw.properties) ? raw.properties : [];
  const tags = Array.isArray(raw.tags) ? raw.tags : [];

  return {
    id,
    name: shortName,
    task,
    description: raw.description || "",
    source: raw.source || null,
    tags,
    properties,
  };
}

async function fetchLiveCatalog(env) {
  const accountId = (env.CLOUDFLARE_ACCOUNT_ID || "").trim();
  const apiToken = (env.CLOUDFLARE_API_TOKEN || "").trim();

  if (!accountId || !apiToken) {
    return {
      ok: false,
      error: "Missing CLOUDFLARE_ACCOUNT_ID or CLOUDFLARE_API_TOKEN in Worker secrets.",
      models: [],
    };
  }

  const allModels = [];
  const perPage = 100;
  const maxPages = 10;

  for (let page = 1; page <= maxPages; page++) {
    const endpoint =
      `https://api.cloudflare.com/client/v4/accounts/${encodeURIComponent(accountId)}` +
      `/ai/models/search?per_page=${perPage}&page=${page}`;

    const res = await fetch(endpoint, {
      method: "GET",
      headers: {
        Authorization: `Bearer ${apiToken}`,
        "Content-Type": "application/json",
      },
    });

    let payload = null;
    try {
      payload = await res.json();
    } catch {
      return {
        ok: false,
        error: `Cloudflare catalog API returned invalid JSON (HTTP ${res.status}).`,
        models: [],
      };
    }

    if (!res.ok || !payload?.success) {
      const msg =
        payload?.errors?.[0]?.message ||
        payload?.messages?.[0]?.message ||
        `Cloudflare catalog API failed with HTTP ${res.status}`;
      return {
        ok: false,
        error: msg,
        models: [],
      };
    }

    const batch = Array.isArray(payload.result) ? payload.result : [];
    for (const item of batch) {
      allModels.push(normalizeModel(item));
    }

    const totalPages = payload?.result_info?.total_pages || 1;
    if (page >= totalPages || batch.length < perPage) {
      break;
    }
  }

  return {
    ok: true,
    error: null,
    models: allModels,
  };
}

async function getCatalog(env, ctx, forceRefresh = false) {
  const cacheKeyUrl = "https://ai-playground-worker.internal/catalog-v1";
  const cacheKey = new Request(cacheKeyUrl, { method: "GET" });

  if (!forceRefresh) {
    try {
      const cached = await caches.default.match(cacheKey);
      if (cached) {
        return await cached.json();
      }
    } catch {
      // Cache API may be unavailable in some dev contexts; ignore safely
    }
  }

  const live = await fetchLiveCatalog(env);
  if (live.ok && live.models.length > 0) {
    const data = {
      source: "cloudflare_api",
      fetched_at: new Date().toISOString(),
      live_error: null,
      models: live.models,
    };

    try {
      const cacheRes = new Response(JSON.stringify(data), {
        headers: {
          "Content-Type": "application/json",
          "Cache-Control": `public, max-age=${CATALOG_CACHE_TTL_SECONDS}`,
        },
      });
      ctx.waitUntil(caches.default.put(cacheKey, cacheRes));
    } catch {
      // Ignore cache write failures
    }

    return data;
  }

  return {
    source: "fallback",
    fetched_at: new Date().toISOString(),
    live_error: live.error || "Live catalog returned empty results.",
    models: FALLBACK_MODELS,
  };
}

function filterModels(models, taskParam, searchParam) {
  const taskFilter = (taskParam || "").trim().toLowerCase();
  const searchFilter = (searchParam || "").trim().toLowerCase();

  return models.filter((m) => {
    const matchesTask =
      !taskFilter ||
      taskFilter === "all" ||
      (m.task || "").toLowerCase().includes(taskFilter);

    const matchesSearch =
      !searchFilter ||
      (m.id || "").toLowerCase().includes(searchFilter) ||
      (m.name || "").toLowerCase().includes(searchFilter) ||
      (m.description || "").toLowerCase().includes(searchFilter);

    return matchesTask && matchesSearch;
  });
}

function extractReplyText(result) {
  if (typeof result === "string") return result;
  if (!result || typeof result !== "object") return "";
  if (typeof result.response === "string") return result.response;
  if (typeof result.generated_text === "string") return result.generated_text;
  if (Array.isArray(result.choices) && result.choices[0]?.message?.content) {
    return result.choices[0].message.content;
  }
  if (typeof result.text === "string") return result.text;
  return "";
}
function extractReasoningText(result) {
  if (!result || typeof result !== "object") return "";
  if (typeof result.reasoning_content === "string") return result.reasoning_content;
  if (typeof result.reasoning === "string") return result.reasoning;
  const msg = Array.isArray(result.choices) ? result.choices[0]?.message : null;
  if (msg) {
    if (typeof msg.reasoning_content === "string") return msg.reasoning_content;
    if (typeof msg.reasoning === "string") return msg.reasoning;
  }
  return "";
}

function buildOptionalNumber(val) {
  if (val === undefined || val === null || val === "") return undefined;
  const n = Number(val);
  return Number.isFinite(n) ? n : undefined;
}

export default {
  async fetch(request, env, ctx) {
    if (request.method === "OPTIONS") {
      return new Response(null, { status: 204, headers: CORS_HEADERS });
    }

    const url = new URL(request.url);
    const path = url.pathname;

    // Health check
    if (request.method === "GET" && (path === "/" || path === "/health")) {
      return jsonResponse({
        status: "online",
        service: "ai-playground-worker",
        has_ai_binding: Boolean(env.AI),
        has_account_id: Boolean(env.CLOUDFLARE_ACCOUNT_ID),
        has_api_token: Boolean(env.CLOUDFLARE_API_TOKEN),
        auth_enabled: Boolean(env.AUTH_KEY),
        endpoints: [
          "GET /api/models?task=Text+Generation&search=...&refresh=true",
          "GET /api/models/schema?model=@cf/...",
          "POST /api/chat",
          "POST /api/run",
        ],
      });
    }

    const authErr = checkAuth(request, env, url);
    if (authErr) return authErr;

    if (!env.AI) {
      return jsonResponse({ success: false, error: "Workers AI binding (env.AI) is not configured." }, 500);
    }

    try {
      // 1. Fetch available Workers AI models
      if (request.method === "GET" && (path === "/api/models" || path === "/models")) {
        const forceRefresh = url.searchParams.get("refresh") === "true";
        const taskParam = url.searchParams.get("task") || "";
        const searchParam = url.searchParams.get("search") || "";

        const catalog = await getCatalog(env, ctx, forceRefresh);
        const models = filterModels(catalog.models, taskParam, searchParam);

        const taskCounts = {};
        for (const m of catalog.models) {
          const t = m.task || "Unknown";
          taskCounts[t] = (taskCounts[t] || 0) + 1;
        }

        return jsonResponse({
          success: true,
          source: catalog.source,
          fetched_at: catalog.fetched_at,
          live_error: catalog.live_error,
          total_available: catalog.models.length,
          count: models.length,
          tasks: taskCounts,
          models,
        });
      }

      // 2. Fetch input/output JSON schema for a specific model
      if (request.method === "GET" && (path === "/api/models/schema" || path === "/models/schema")) {
        const model = (url.searchParams.get("model") || "").trim();
        if (!model) {
          return jsonResponse({ success: false, error: "Missing required query param: model" }, 400);
        }

        const accountId = (env.CLOUDFLARE_ACCOUNT_ID || "").trim();
        const apiToken = (env.CLOUDFLARE_API_TOKEN || "").trim();
        if (!accountId || !apiToken) {
          return jsonResponse(
            { success: false, error: "Missing CLOUDFLARE_ACCOUNT_ID or CLOUDFLARE_API_TOKEN for schema lookup." },
            500
          );
        }

        const schemaUrl =
          `https://api.cloudflare.com/client/v4/accounts/${encodeURIComponent(accountId)}` +
          `/ai/models/schema?model=${encodeURIComponent(model)}`;

        const res = await fetch(schemaUrl, {
          headers: {
            Authorization: `Bearer ${apiToken}`,
            "Content-Type": "application/json",
          },
        });

        const data = await res.json();
        if (!res.ok || !data?.success) {
          return jsonResponse(
            {
              success: false,
              error: data?.errors?.[0]?.message || `Failed to fetch schema (HTTP ${res.status})`,
            },
            res.status
          );
        }

        return jsonResponse({
          success: true,
          model,
          schema: data.result,
        });
      }

      // 3. Chat / Talk to a Workers AI model (supports streaming & non-streaming)
      if (request.method === "POST" && (path === "/api/chat" || path === "/chat" || path === "/api/talk")) {
        let body = {};
        try {
          body = await request.json();
        } catch {
          return jsonResponse({ success: false, error: "Invalid JSON body" }, 400);
        }

        const model = (body.model || DEFAULT_CHAT_MODEL).trim();
        const stream = Boolean(body.stream);
        const systemPrompt = typeof body.system === "string" ? body.system.trim() : "";

        let messages = Array.isArray(body.messages) ? body.messages : null;
        if ((!messages || messages.length === 0) && typeof body.prompt === "string" && body.prompt.trim()) {
          messages = [];
          if (systemPrompt) {
            messages.push({ role: "system", content: systemPrompt });
          }
          messages.push({ role: "user", content: body.prompt.trim() });
        } else if (messages && messages.length > 0 && systemPrompt && messages[0]?.role !== "system") {
          messages = [{ role: "system", content: systemPrompt }, ...messages];
        }

        if (!messages || messages.length === 0) {
          return jsonResponse({ success: false, error: "Provide either 'messages' array or 'prompt' string." }, 400);
        }

        const aiInput = {
          messages,
          stream,
        };

        const temperature = buildOptionalNumber(body.temperature);
        const maxTokens = buildOptionalNumber(body.max_tokens);
        const topP = buildOptionalNumber(body.top_p);
        const topK = buildOptionalNumber(body.top_k);
        const repetitionPenalty = buildOptionalNumber(body.repetition_penalty);
        const seed = buildOptionalNumber(body.seed);

        if (temperature !== undefined) aiInput.temperature = temperature;
        if (maxTokens !== undefined) aiInput.max_tokens = maxTokens;
        if (topP !== undefined) aiInput.top_p = topP;
        if (topK !== undefined) aiInput.top_k = topK;
        if (repetitionPenalty !== undefined) aiInput.repetition_penalty = repetitionPenalty;
        if (seed !== undefined) aiInput.seed = seed;

        if (body.chat_template_kwargs && typeof body.chat_template_kwargs === "object" && !Array.isArray(body.chat_template_kwargs)) {
          aiInput.chat_template_kwargs = body.chat_template_kwargs;
        }
        if (typeof body.thinking === "boolean") {
          aiInput.thinking = body.thinking;
        }
        if (typeof body.reasoning_effort === "string" && body.reasoning_effort.trim()) {
          aiInput.reasoning_effort = body.reasoning_effort.trim();
        }

        const startedAt = Date.now();
        const aiResult = await env.AI.run(model, aiInput);

        if (stream && aiResult instanceof ReadableStream) {
          return new Response(aiResult, {
            status: 200,
            headers: {
              ...CORS_HEADERS,
              "Content-Type": "text/event-stream; charset=utf-8",
              "Cache-Control": "no-cache, no-transform",
            },
          });
        }

        const latencyMs = Date.now() - startedAt;
        const reply = extractReplyText(aiResult);
        const reasoning = extractReasoningText(aiResult);

        return jsonResponse({
          success: true,
          model,
          reply,
          reasoning,
          latency_ms: latencyMs,
          usage: aiResult?.usage || null,
          raw: aiResult,
        });
      }

      // 4. Generic Workers AI model runner (for embeddings, image, or custom payloads)
      if (request.method === "POST" && (path === "/api/run" || path === "/run")) {
        let body = {};
        try {
          body = await request.json();
        } catch {
          return jsonResponse({ success: false, error: "Invalid JSON body" }, 400);
        }

        const model = (body.model || "").trim();
        if (!model) {
          return jsonResponse({ success: false, error: "Missing 'model' field." }, 400);
        }

        const input = body.input && typeof body.input === "object"
          ? body.input
          : Object.fromEntries(Object.entries(body).filter(([k]) => k !== "model"));

        const startedAt = Date.now();
        const aiResult = await env.AI.run(model, input);

        if (input.stream && aiResult instanceof ReadableStream) {
          return new Response(aiResult, {
            status: 200,
            headers: {
              ...CORS_HEADERS,
              "Content-Type": "text/event-stream; charset=utf-8",
              "Cache-Control": "no-cache, no-transform",
            },
          });
        }

        if (aiResult instanceof ReadableStream || aiResult instanceof ArrayBuffer || ArrayBuffer.isView(aiResult)) {
          return new Response(aiResult, {
            status: 200,
            headers: {
              ...CORS_HEADERS,
              "Content-Type": "application/octet-stream",
            },
          });
        }

        return jsonResponse({
          success: true,
          model,
          latency_ms: Date.now() - startedAt,
          result: aiResult,
        });
      }

      return jsonResponse({ success: false, error: "Endpoint not found", path }, 404);
    } catch (err) {
      return jsonResponse(
        {
          success: false,
          error: err?.message || "Workers AI gateway failure",
        },
        500
      );
    }
  },
};