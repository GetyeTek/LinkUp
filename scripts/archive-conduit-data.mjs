import { createClient } from '@supabase/supabase-js';
import fs from 'fs';
import path from 'path';
import zlib from 'zlib';

const SUPABASE_URL = process.env.SUPABASE_URL;
const SUPABASE_SERVICE_ROLE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;
const KEEP_COUNT = parseInt(process.env.KEEP_COUNT || '50', 10);
const ARCHIVE_DIR = path.resolve('archives');
const MANIFEST_PATH = path.join(ARCHIVE_DIR, '.pending_prune.json');

if (!SUPABASE_URL || !SUPABASE_SERVICE_ROLE_KEY) {
  console.error('❌ Missing SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY environment variables.');
  process.exit(1);
}

const supabase = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, {
  auth: { persistSession: false }
});

function escapeCsvValue(val) {
  if (val === null || val === undefined) return '';
  const str = typeof val === 'object' ? JSON.stringify(val) : String(val);
  if (str.includes(',') || str.includes('"') || str.includes('\n') || str.includes('\r')) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

async function fetchWithRetry(queryFn, maxAttempts = 3) {
  let attempt = 0;
  while (attempt < maxAttempts) {
    try {
      const res = await queryFn();
      if (res.error) throw res.error;
      return res.data;
    } catch (err) {
      attempt++;
      if (attempt >= maxAttempts) throw err;
      console.log(`\n⚠️ Query attempt ${attempt} hit hiccup (${err.message || err.code}). Retrying in 2s...`);
      await new Promise(r => setTimeout(r, 2000));
    }
  }
}

async function exportTable(tableName, columns, orderColumn) {
  console.log(`\n🔍 Inspecting [${tableName}]...`);

  // 1. Fetch the N-th most recent record to set the cutoff boundary
  const recentRows = await fetchWithRetry(() =>
    supabase
      .from(tableName)
      .select('id, created_at')
      .order(orderColumn, { ascending: false })
      .limit(KEEP_COUNT)
  );

  if (!recentRows || recentRows.length < KEEP_COUNT) {
    console.log(`ℹ️ [${tableName}] has fewer than ${KEEP_COUNT} rows. Nothing to archive.`);
    return null;
  }

  const cutoff = recentRows[recentRows.length - 1];
  const cutoffTime = cutoff.created_at;
  console.log(`🛡️ Preserving the newest ${recentRows.length} rows (Cutoff created_at: ${cutoffTime})`);

  // 2. Count rows strictly older than cutoff
  const { count: olderCount, error: countErr } = await supabase
    .from(tableName)
    .select('*', { count: 'exact', head: true })
    .lt('created_at', cutoffTime);

  if (countErr) throw countErr;

  if (!olderCount || olderCount === 0) {
    console.log(`ℹ️ [${tableName}] has no rows older than cutoff. Skipping.`);
    return null;
  }

  console.log(`📦 Found ${olderCount} rows to archive from [${tableName}].`);

  if (!fs.existsSync(ARCHIVE_DIR)) {
    fs.mkdirSync(ARCHIVE_DIR, { recursive: true });
  }

  const dateStamp = new Date().toISOString().replace(/[:.]/g, '-');
  const filename = `${tableName}_archive_${dateStamp}.csv.gz`;
  const filePath = path.join(ARCHIVE_DIR, filename);

  const fileStream = fs.createWriteStream(filePath);
  const gzipStream = zlib.createGzip({ level: 9 });
  gzipStream.pipe(fileStream);

  // Write CSV Header
  gzipStream.write(columns.map(c => escapeCsvValue(c)).join(',') + '\n');

  let fetched = 0;
  const pageSize = tableName === 'conduit_logs' ? 100 : 250;
  const archivedIds = [];
  const seenIds = new Set();
  let lastCreatedAt = null;

  while (fetched < olderCount) {
    let rawRows = await fetchWithRetry(() => {
      let q = supabase
        .from(tableName)
        .select(columns.join(','))
        .lt('created_at', cutoffTime)
        .order('created_at', { ascending: true })
        .limit(pageSize);

      if (lastCreatedAt) {
        q = q.gte('created_at', lastCreatedAt);
      }
      return q;
    });

    if (!rawRows || rawRows.length === 0) break;

    // Filter out rows already consumed that share the exact timestamp
    let rows = rawRows.filter(r => !seenIds.has(r.id));

    // Edge-case: If all returned rows were already seen because multiple rows share the same millisecond, step past it
    if (rows.length === 0) {
      rawRows = await fetchWithRetry(() =>
        supabase
          .from(tableName)
          .select(columns.join(','))
          .lt('created_at', cutoffTime)
          .gt('created_at', lastCreatedAt)
          .order('created_at', { ascending: true })
          .limit(pageSize)
      );
      if (!rawRows || rawRows.length === 0) break;
      rows = rawRows.filter(r => !seenIds.has(r.id));
      if (rows.length === 0) break;
    }

    for (const row of rows) {
      const line = columns.map(c => escapeCsvValue(row[c])).join(',') + '\n';
      gzipStream.write(line);
      archivedIds.push(row.id);
      seenIds.add(row.id);
    }

    fetched += rows.length;
    lastCreatedAt = rows[rows.length - 1].created_at;
    process.stdout.write(`\r   ⏳ Progress: ${fetched} / ${olderCount} rows written...`);
  }

  gzipStream.end();

  await new Promise((resolve, reject) => {
    fileStream.on('finish', resolve);
    fileStream.on('error', reject);
  });

  const stats = fs.statSync(filePath);
  const sizeMb = (stats.size / (1024 * 1024)).toFixed(2);
  console.log(`\n✅ Compressed archive saved: ${filename} (${sizeMb} MB)`);

  return {
    tableName,
    cutoffTime,
    archivedCount: archivedIds.length,
    filename
  };
}

async function runExport() {
  console.log(`🚀 === PHASE 1: Exporting Conduit History & Logs ===`);

  const historyManifest = await exportTable(
    'conduit_history',
    ['id', 'conduit_id', 'repo_name', 'sha', 'title', 'type', 'meta', 'ops', 'note', 'created_at'],
    'created_at'
  );

  const logsManifest = await exportTable(
    'conduit_logs',
    ['id', 'repo_name', 'type', 'data', 'created_at'],
    'created_at'
  );

  const manifest = {
    generatedAt: new Date().toISOString(),
    keepCount: KEEP_COUNT,
    tables: [historyManifest, logsManifest].filter(Boolean)
  };

  fs.writeFileSync(MANIFEST_PATH, JSON.stringify(manifest, null, 2));
  console.log(`📝 Manifest written to ${MANIFEST_PATH}`);
}

async function runPrune() {
  console.log(`\n🧹 === PHASE 2: Pruning Archived Rows from Supabase ===`);

  if (!fs.existsSync(MANIFEST_PATH)) {
    console.log(`ℹ️ No pending prune manifest found. Nothing to prune.`);
    return;
  }

  const manifest = JSON.parse(fs.readFileSync(MANIFEST_PATH, 'utf-8'));

  for (const item of manifest.tables) {
    console.log(`\n🗑️ Pruning [${item.tableName}] (older than ${item.cutoffTime})...`);
    
    let deletedCount = 0;
    while (true) {
      // Delete in safe micro-batches of 250 IDs
      const toDelete = await fetchWithRetry(() =>
        supabase
          .from(item.tableName)
          .select('id')
          .lt('created_at', item.cutoffTime)
          .limit(250)
      );

      if (!toDelete || toDelete.length === 0) break;

      const ids = toDelete.map(r => r.id);
      await fetchWithRetry(() =>
        supabase
          .from(item.tableName)
          .delete()
          .in('id', ids)
      );

      deletedCount += ids.length;
      process.stdout.write(`\r   🗑️ Deleted ${deletedCount} rows...`);
    }

    console.log(`\n✅ Completed pruning [${item.tableName}].`);
  }

  fs.unlinkSync(MANIFEST_PATH);
  console.log(`\n🎉 Prune complete! Removed temporary manifest.`);
}

const mode = process.argv[2];
if (mode === '--export') {
  runExport().catch(err => {
    console.error('❌ Export failed:', err);
    process.exit(1);
  });
} else if (mode === '--prune') {
  runPrune().catch(err => {
    console.error('❌ Prune failed:', err);
    process.exit(1);
  });
} else {
  console.log('Usage: node scripts/archive-conduit-data.mjs [--export | --prune]');
  process.exit(1);
}