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

async function exportTable(tableName, columns, orderColumn) {
  console.log(`\n🔍 Inspecting [${tableName}]...`);

  // 1. Fetch the N-th most recent record to set the cutoff boundary
  const { data: recentRows, error: recentErr } = await supabase
    .from(tableName)
    .select('id, created_at')
    .order(orderColumn, { ascending: false })
    .limit(KEEP_COUNT);

  if (recentErr) throw recentErr;

  if (!recentRows || recentRows.length &lt; KEEP_COUNT) {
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
  gzipStream.write(columns.map(c =&gt; escapeCsvValue(c)).join(',') + '\n');

  let fetched = 0;
  const pageSize = 500;
  const archivedIds = [];

  while (fetched &lt; olderCount) {
    const { data: rows, error: pageErr } = await supabase
      .from(tableName)
      .select(columns.join(','))
      .lt('created_at', cutoffTime)
      .order('created_at', { ascending: true })
      .range(fetched, fetched + pageSize - 1);

    if (pageErr) {
      gzipStream.end();
      throw pageErr;
    }

    if (!rows || rows.length === 0) break;

    for (const row of rows) {
      const line = columns.map(c =&gt; escapeCsvValue(row[c])).join(',') + '\n';
      gzipStream.write(line);
      archivedIds.push(row.id);
    }

    fetched += rows.length;
    process.stdout.write(`\r   ⏳ Progress: ${fetched} / ${olderCount} rows written...`);
  }

  gzipStream.end();

  await new Promise((resolve, reject) =&gt; {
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
  console.log(`🚀 === PHASE 1: Exporting Conduit History &amp; Logs ===`);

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
      // Delete in chunks of 500 by fetching IDs to delete
      const { data: toDelete, error: selectErr } = await supabase
        .from(item.tableName)
        .select('id')
        .lt('created_at', item.cutoffTime)
        .limit(500);

      if (selectErr) throw selectErr;
      if (!toDelete || toDelete.length === 0) break;

      const ids = toDelete.map(r =&gt; r.id);
      const { error: delErr } = await supabase
        .from(item.tableName)
        .delete()
        .in('id', ids);

      if (delErr) throw delErr;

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
  runExport().catch(err =&gt; {
    console.error('❌ Export failed:', err);
    process.exit(1);
  });
} else if (mode === '--prune') {
  runPrune().catch(err =&gt; {
    console.error('❌ Prune failed:', err);
    process.exit(1);
  });
} else {
  console.log('Usage: node scripts/archive-conduit-data.mjs [--export | --prune]');
  process.exit(1);
}