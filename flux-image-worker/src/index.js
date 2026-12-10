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
  'Access-Control-Allow-Headers': 'Content-Type, Authorization, X-Auth-Key',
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

function clampSteps(val, min, max, fallback) {
  const n = parseInt(val, 10);
  if (Number.isNaN(n)) return fallback;
  return Math.min(Math.max(n, min), max);
}

async function toArrayBuffer(data) {
  if (data instanceof ArrayBuffer) return data;
  if (ArrayBuffer.isView(data)) {
    return data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength);
  }
  return await new Response(data).arrayBuffer();
}

function detectImageMime(buffer) {
  const bytes = new Uint8Array(buffer);
  if (bytes.length >= 4 && bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4E && bytes[3] === 0x47) {
    return 'image/png';
  }
  if (bytes.length >= 3 && bytes[0] === 0xFF && bytes[1] === 0xD8 && bytes[2] === 0xFF) {
    return 'image/jpeg';
  }
  if (bytes.length >= 12 && bytes[0] === 0x52 && bytes[1] === 0x49 && bytes[2] === 0x46 && bytes[3] === 0x46) {
    return 'image/webp';
  }
  return 'image/png';
}

function arrayBufferToBase64(buffer) {
  const bytes = new Uint8Array(buffer);
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode.apply(null, bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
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
      form.append('steps', String(clampSteps(options.steps, 1, 50, 25)));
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
      num_steps: clampSteps(options.steps, 1, 50, 20),
      width: options.width || 1024,
      height: options.height || 1024,
      guidance: options.guidance || 3.5,
    };
    if (options.seed !== undefined) payload.seed = options.seed;
    result = await ai.run(model, payload);
  } else {
    const payload = {
      prompt,
      steps: clampSteps(options.steps, 1, 8, 4),
    };
    if (options.seed !== undefined) payload.seed = options.seed;
    result = await ai.run(model, payload);
  }

  let buffer = null;
  if (result && result.image) {
    const binary = atob(result.image);
    const len = binary.length;
    const bytes = new Uint8Array(len);
    for (let i = 0; i < len; i++) {
      bytes[i] = binary.charCodeAt(i);
    }
    buffer = bytes.buffer;
  } else if (result instanceof ReadableStream || result instanceof ArrayBuffer) {
    buffer = await toArrayBuffer(result);
  } else if (result && typeof result.arrayBuffer === 'function') {
    buffer = await result.arrayBuffer();
  }

  if (!buffer) {
    throw new Error(`Unrecognized image format returned from Workers AI for model: ${model}`);
  }

  return { buffer, mimeType: detectImageMime(buffer), modelUsed: model };
}
async function uploadToSupabase({ url, key, courseFolder, fileName, buffer, mimeType = 'image/png' }) {
  const storagePath = `${ROOT_FOLDER}/${courseFolder}/${fileName}`;
  const uploadEndpoint = `${url}/storage/v1/object/${BUCKET_NAME}/${storagePath}`;

  const res = await fetch(uploadEndpoint, {
    method: 'POST',
    headers: {
      'Authorization': `Bearer ${key}`,
      'apikey': key,
      'Content-Type': mimeType,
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
        const { course_code, name, prompt, description, model, options, test_mode } = body;
        const finalPrompt = prompt || description;
        const isTestMode = Boolean(test_mode);

        if (!finalPrompt || (!isTestMode && !name)) {
          return jsonResponse({ error: isTestMode ? 'Missing prompt' : 'Missing prompt or image name' }, 400);
        }

        const { buffer, mimeType, modelUsed } = await generateSingleImage(
          env.AI,
          finalPrompt,
          model || DEFAULT_MODEL,
          options || {}
        );

        const courseFolder = sanitizeSegment(course_code || 'MISC');
        const fileName = sanitizeSegment(name || `test_${Date.now()}.png`);

        if (isTestMode) {
          const base64 = arrayBufferToBase64(buffer);
          return jsonResponse({
            success: true,
            test_mode: true,
            model: modelUsed,
            filename: fileName,
            mime_type: mimeType,
            data_url: `data:${mimeType};base64,${base64}`,
            url: null,
          });
        }

        const { url: supaUrl, key: supaKey } = getSupabaseConfig(env, body);
        if (!supaUrl || !supaKey) {
          return jsonResponse({ error: 'Supabase credentials missing in Worker environment' }, 500);
        }

        const { storagePath, publicUrl } = await uploadToSupabase({
          url: supaUrl,
          key: supaKey,
          courseFolder,
          fileName,
          buffer,
          mimeType,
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
          test_mode: false,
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
        const { course_code, images, model: batchDefaultModel, options: batchOptions, test_mode } = body;
        const isTestMode = Boolean(test_mode);

        if (!Array.isArray(images) || images.length === 0) {
          return jsonResponse({ error: 'Payload must include an images array' }, 400);
        }

        const { url: supaUrl, key: supaKey } = getSupabaseConfig(env, body);
        if (!isTestMode && (!supaUrl || !supaKey)) {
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
            const { buffer, mimeType, modelUsed } = await generateSingleImage(
              env.AI,
              finalPrompt,
              itemModel,
              itemOptions
            );

            if (isTestMode) {
              results.push({
                status: 'fulfilled',
                test_mode: true,
                model: modelUsed,
                name: fileName,
                mime_type: mimeType,
                data_url: `data:${mimeType};base64,${arrayBufferToBase64(buffer)}`,
                url: null,
              });
              continue;
            }

            const { storagePath, publicUrl } = await uploadToSupabase({
              url: supaUrl,
              key: supaKey,
              courseFolder,
              fileName,
              buffer,
              mimeType,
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
              test_mode: false,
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
          test_mode: isTestMode,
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
