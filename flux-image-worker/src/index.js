/**
 * FLUX / Workers AI Image Worker with Supabase Storage (public_assets/tutor_images/)
 * - GET /api/models -> Curated list of supported image models (no extra secrets required)
 * - POST /api/generate -> Single image generation + upload + DB record
 * - POST /api/batch-generate -> Batch image generation + upload + DB record
 * - GET /api/browse -> List stored images in Supabase bucket
 * - DELETE /api/delete -> Delete an image from Supabase bucket
 */

const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, DELETE, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization',
};

const BUCKET_NAME = 'public_assets';
const ROOT_FOLDER = 'tutor_images';

const DEFAULT_MODEL = '@cf/black-forest-labs/flux-2-klein-4b';

const AVAILABLE_MODELS = [
  {
    id: '@cf/black-forest-labs/flux-2-klein-4b',
    name: 'FLUX.2 [klein] 4B',
    family: 'flux-2',
    inputFormat: 'multipart',
    approxFreeDailyImages: '75-95',
    notes: 'Fast distilled FLUX.2 model; best free-tier bulk balance.',
  },
  {
    id: '@cf/black-forest-labs/flux-2-klein-9b',
    name: 'FLUX.2 [klein] 9B',
    family: 'flux-2',
    inputFormat: 'multipart',
    approxFreeDailyImages: '7-15',
    notes: 'Stronger layout and text rendering on FLUX.2 architecture.',
  },
  {
    id: '@cf/black-forest-labs/flux-2-dev',
    name: 'FLUX.2 [dev]',
    family: 'flux-2',
    inputFormat: 'multipart',
    approxFreeDailyImages: '3-8',
    notes: 'High-fidelity FLUX.2 model with JSON prompt support; higher Neuron burn.',
  },
  {
    id: '@cf/leonardo/phoenix-1.0',
    name: 'Leonardo Phoenix 1.0',
    family: 'leonardo',
    inputFormat: 'json',
    approxFreeDailyImages: '3-14',
    notes: 'Strong stylized illustrations and prompt adherence.',
  },
  {
    id: '@cf/leonardo/lucid-origin',
    name: 'Leonardo Lucid Origin',
    family: 'leonardo',
    inputFormat: 'json',
    approxFreeDailyImages: '3-12',
    notes: 'High-detail visual generation on JSON payload.',
  },
  {
    id: '@cf/black-forest-labs/flux-1-schnell',
    name: 'FLUX.1 [schnell]',
    family: 'flux-1',
    inputFormat: 'json',
    approxFreeDailyImages: '180-230',
    notes: 'Ultra-fast 4-step generation; highest volume, weaker dense text.',
  },
];

function jsonResponse(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      ...CORS_HEADERS,
      'Content-Type': 'application/json',
    },
  });
}

function sanitizeSegment(str) {
  return (str || 'general')
    .trim()
    .replace(/\s+/g, '_')
    .replace(/[^a-zA-Z0-9_\-\.]/g, '');
}

function getSupabaseConfig(env, body = {}) {
  const url = (env.SUPABASE_URL || body.supabase_url || '').replace(/\/$/, '');
  const key = env.SUPABASE_SERVICE_ROLE_KEY || env.SUPABASE_SERVICE_KEY || env.SUPABASE_KEY || body.supabase_key || '';
  return { url, key };
}

function resolveModelId(requestedModel) {
  if (!requestedModel || typeof requestedModel !== 'string') {
    return DEFAULT_MODEL;
  }
  const trimmed = requestedModel.trim();
  const byId = AVAILABLE_MODELS.find(m => m.id === trimmed);
  if (byId) return byId.id;

  const byName = AVAILABLE_MODELS.find(m => m.name.toLowerCase() === trimmed.toLowerCase());
  if (byName) return byName.id;

  return trimmed;
}

async function generateSingleImage(ai, prompt, requestedModel = DEFAULT_MODEL, options = {}) {
  const model = resolveModelId(requestedModel);
  let result;

  if (model.includes('flux-2')) {
    const form = new FormData();
    form.append('prompt', prompt);
    form.append('width', String(options.width || 1024));
    form.append('height', String(options.height || 1024));
    if (options.guidance !== undefined) {
      form.append('guidance', String(options.guidance));
    }
    if (options.seed !== undefined) {
      form.append('seed', String(options.seed));
    }
    if (options.steps !== undefined && model.includes('flux-2-dev')) {
      form.append('steps', String(options.steps));
    }

    const formResponse = new Response(form);
    const formContentType = formResponse.headers.get('content-type') || 'multipart/form-data';

    result = await ai.run(model, {
      multipart: {
        body: formResponse.body,
        contentType: formContentType,
      },
    });
  } else if (model.includes('leonardo')) {
    const payload = {
      prompt,
      num_steps: options.steps || 20,
      width: options.width || 1024,
      height: options.height || 1024,
      guidance: options.guidance || 3.5,
    };
    if (options.seed !== undefined) payload.seed = options.seed;
    result = await ai.run(model, payload);
  } else {
    const payload = {
      prompt,
      steps: options.steps || 4,
    };
    if (options.seed !== undefined) payload.seed = options.seed;
    result = await ai.run(model, payload);
  }

  if (result && result.image) {
    const binary = atob(result.image);
    const len = binary.length;
    const bytes = new Uint8Array(len);
    for (let i = 0; i < len; i++) {
      bytes[i] = binary.charCodeAt(i);
    }
    return { buffer: bytes.buffer, modelUsed: model };
  } else if (result instanceof ReadableStream || result instanceof ArrayBuffer) {
    return { buffer: result, modelUsed: model };
  } else if (result && typeof result.arrayBuffer === 'function') {
    return { buffer: await result.arrayBuffer(), modelUsed: model };
  }

  throw new Error(`Unrecognized image format returned from Workers AI for model: ${model}`);
}

async function uploadToSupabase({ url, key, courseFolder, fileName, buffer }) {
  const storagePath = `${ROOT_FOLDER}/${courseFolder}/${fileName}`;
  const uploadEndpoint = `${url}/storage/v1/object/${BUCKET_NAME}/${storagePath}`;

  const res = await fetch(uploadEndpoint, {
    method: 'POST',
    headers: {
      'Authorization': `Bearer ${key}`,
      'apikey': key,
      'Content-Type': 'image/png',
      'x-upsert': 'true',
    },
    body: buffer,
  });

  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`Supabase Storage upload failed (${res.status}): ${errText}`);
  }

  const publicUrl = `${url}/storage/v1/object/public/${BUCKET_NAME}/${storagePath}`;
  return { storagePath, publicUrl };
}

function parseFilenameMeta(fileName) {
  const match = fileName.match(/^U(\d+)_(\d+)_sec([0-9.]+)_?(.*?)\.(?:png|jpg|jpeg)$/i);
  if (match) {
    const rawTitle = (match[4] || '')
      .replace(/_/g, ' ')
      .replace(/\b\w/g, c => c.toUpperCase());
    return {
      unit_number: parseInt(match[1], 10),
      section_tag: match[3],
      title: rawTitle || fileName,
    };
  }
  return { unit_number: null, section_tag: null, title: fileName };
}

async function recordAssetInSupabase({ url, key, courseFolder, fileName, storagePath, publicUrl, prompt, modelUsed }) {
  const meta = parseFilenameMeta(fileName);
  const endpoint = `${url}/rest/v1/course_visual_assets`;

  const payload = {
    id: fileName,
    course_code: courseFolder,
    asset_type: 'image_generated',
    unit_number: meta.unit_number,
    section_tag: meta.section_tag,
    title: meta.title,
    storage_path: storagePath,
    image_url: publicUrl,
    metadata: { prompt: prompt || '', model: modelUsed || DEFAULT_MODEL },
    updated_at: new Date().toISOString(),
  };

  try {
    const res = await fetch(endpoint, {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${key}`,
        'apikey': key,
        'Content-Type': 'application/json',
        'Prefer': 'resolution=merge-duplicates',
      },
      body: JSON.stringify(payload),
    });

    if (!res.ok) {
      const errText = await res.text();
      console.warn(`[Supabase DB Record Warning]: ${errText}`);
    }
  } catch (err) {
    console.warn(`[Supabase DB Record Error]: ${err.message}`);
  }
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const path = url.pathname;

    if (request.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: CORS_HEADERS });
    }

    try {
      // 0. List Curated Available Models (No extra secrets needed)
      if (path === '/api/models' && request.method === 'GET') {
        const search = (url.searchParams.get('search') || '').trim().toLowerCase();
        const family = (url.searchParams.get('family') || '').trim().toLowerCase();

        const filtered = AVAILABLE_MODELS.filter((m) => {
          const matchesSearch =
            !search ||
            m.id.toLowerCase().includes(search) ||
            m.name.toLowerCase().includes(search) ||
            m.notes.toLowerCase().includes(search);
          const matchesFamily = !family || m.family.toLowerCase() === family;
          return matchesSearch && matchesFamily;
        });

        return jsonResponse({
          success: true,
          default_model: DEFAULT_MODEL,
          count: filtered.length,
          models: filtered,
        });
      }

      // 1. Single Image Generation & Supabase Upload
      if (path === '/api/generate' && request.method === 'POST') {
        const body = await request.json();
        const { course_code, name, prompt, description, model, options } = body;
        const finalPrompt = prompt || description;

        if (!finalPrompt || !name) {
          return jsonResponse({ error: 'Missing prompt or image name' }, 400);
        }

        const { url: supaUrl, key: supaKey } = getSupabaseConfig(env, body);
        if (!supaUrl || !supaKey) {
          return jsonResponse({ error: 'Supabase credentials missing in Worker environment' }, 500);
        }

        const courseFolder = sanitizeSegment(course_code || 'MISC');
        const fileName = sanitizeSegment(name);

        const { buffer, modelUsed } = await generateSingleImage(
          env.AI,
          finalPrompt,
          model || DEFAULT_MODEL,
          options || {}
        );

        const { storagePath, publicUrl } = await uploadToSupabase({
          url: supaUrl,
          key: supaKey,
          courseFolder,
          fileName,
          buffer,
        });

        await recordAssetInSupabase({
          url: supaUrl,
          key: supaKey,
          courseFolder,
          fileName,
          storagePath,
          publicUrl,
          prompt: finalPrompt,
          modelUsed,
        });

        return jsonResponse({
          success: true,
          model: modelUsed,
          filename: fileName,
          course: courseFolder,
          storage_path: storagePath,
          url: publicUrl,
        });
      }

      // 2. Batch Generation & Upload
      if (path === '/api/batch-generate' && request.method === 'POST') {
        const body = await request.json();
        const { course_code, images, model: batchDefaultModel, options: batchOptions } = body;

        if (!Array.isArray(images) || images.length === 0) {
          return jsonResponse({ error: 'Payload must include an images array' }, 400);
        }

        const { url: supaUrl, key: supaKey } = getSupabaseConfig(env, body);
        if (!supaUrl || !supaKey) {
          return jsonResponse({ error: 'Supabase credentials missing in Worker environment' }, 500);
        }

        const courseFolder = sanitizeSegment(course_code || 'MISC');

        const results = [];
        for (const item of images) {
          const finalPrompt = item.prompt || item.description;
          const fileName = sanitizeSegment(item.name || `image_${Date.now()}.png`);
          const itemModel = item.model || batchDefaultModel || DEFAULT_MODEL;
          const itemOptions = { ...(batchOptions || {}), ...(item.options || {}) };

          try {
            const { buffer, modelUsed } = await generateSingleImage(
              env.AI,
              finalPrompt,
              itemModel,
              itemOptions
            );

            const { storagePath, publicUrl } = await uploadToSupabase({
              url: supaUrl,
              key: supaKey,
              courseFolder,
              fileName,
              buffer,
            });

            await recordAssetInSupabase({
              url: supaUrl,
              key: supaKey,
              courseFolder,
              fileName,
              storagePath,
              publicUrl,
              prompt: finalPrompt,
              modelUsed,
            });

            results.push({
              status: 'fulfilled',
              model: modelUsed,
              name: fileName,
              storage_path: storagePath,
              url: publicUrl,
            });
          } catch (err) {
            results.push({
              status: 'rejected',
              name: fileName,
              error: err.message,
            });
          }
        }

        return jsonResponse({
          success: true,
          course: courseFolder,
          total: images.length,
          results,
        });
      }

      // 3. Browse Stored Images in Supabase public_assets
      if (path === '/api/browse' && request.method === 'GET') {
        const { url: supaUrl, key: supaKey } = getSupabaseConfig(env);
        if (!supaUrl || !supaKey) {
          return jsonResponse({ error: 'Supabase credentials missing in Worker environment' }, 500);
        }

        const courseParam = url.searchParams.get('course') || '';
        const courseFolder = sanitizeSegment(courseParam);
        const prefix = courseParam ? `${ROOT_FOLDER}/${courseFolder}` : ROOT_FOLDER;

        const listEndpoint = `${supaUrl}/storage/v1/object/list/${BUCKET_NAME}`;
        const listRes = await fetch(listEndpoint, {
          method: 'POST',
          headers: {
            'Authorization': `Bearer ${supaKey}`,
            'apikey': supaKey,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            prefix: prefix,
            limit: 100,
            sortBy: { column: 'name', order: 'asc' },
          }),
        });

        if (!listRes.ok) {
          const err = await listRes.text();
          return jsonResponse({ error: `Supabase list error: ${err}` }, listRes.status);
        }

        const files = await listRes.json();
        const items = (Array.isArray(files) ? files : [])
          .filter(f => f.name !== '.emptyFolderPlaceholder')
          .map((f) => {
            const fullPath = `${prefix}/${f.name}`;
            return {
              filename: f.name,
              folder: courseFolder,
              storage_path: fullPath,
              size: f.metadata?.size || 0,
              created_at: f.created_at,
              url: `${supaUrl}/storage/v1/object/public/${BUCKET_NAME}/${fullPath}`,
            };
          });

        return jsonResponse({
          success: true,
          count: items.length,
          folder: courseFolder,
          items,
        });
      }

      // 4. Delete an Image from Supabase
      if (path === '/api/delete' && request.method === 'DELETE') {
        const { url: supaUrl, key: supaKey } = getSupabaseConfig(env);
        const body = await request.json();
        const { path: targetPath } = body;

        if (!targetPath) return jsonResponse({ error: 'Missing path' }, 400);

        const deleteEndpoint = `${supaUrl}/storage/v1/object/${BUCKET_NAME}`;
        await fetch(deleteEndpoint, {
          method: 'DELETE',
          headers: {
            'Authorization': `Bearer ${supaKey}`,
            'apikey': supaKey,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({ prefixes: [targetPath] }),
        });

        return jsonResponse({ success: true, deleted: targetPath });
      }

      return jsonResponse({ error: 'Endpoint not found', path }, 404);
    } catch (error) {
      return jsonResponse({ error: error.message || 'Worker Internal Error' }, 500);
    }
  },
};
