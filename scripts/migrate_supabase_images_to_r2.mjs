// scripts/migrate_supabase_images_to_r2.mjs
// Migrates legacy Supabase Storage image URLs in database rows to Cloudflare R2.
// Usage:
//   node scripts/migrate_supabase_images_to_r2.mjs           (dry-run, read-only)
//   node scripts/migrate_supabase_images_to_r2.mjs --apply   (migrate & update DB rows)

import fs from 'node:fs';
import path from 'node:path';
import { createClient } from '@supabase/supabase-js';

const APPLY = process.argv.includes('--apply');
const ORIGIN = 'https://myshop-preorder.web.app';
const SUPABASE_IMG_REGEX = /https:\/\/[a-z0-9-]+\.supabase\.co\/storage\/v1\/object\/public\/images\/[^\s"'\\<>]+/gi;

function loadEnvLocal() {
  const envPath = path.resolve(process.cwd(), '.env.local');
  const env = { ...process.env };
  if (fs.existsSync(envPath)) {
    for (const line of fs.readFileSync(envPath, 'utf8').split(/\r?\n/)) {
      const m = line.match(/^\s*([A-Za-z0-9_]+)\s*=\s*(.+?)\s*$/);
      if (m && !env[m[1]]) {
        env[m[1]] = m[2].replace(/^['"]|['"]$/g, '');
      }
    }
  }
  return env;
}

const env = loadEnvLocal();
const supabaseUrl = (env.NEXT_PUBLIC_SUPABASE_URL || '').trim();
const supabaseKey = (env.NEXT_PUBLIC_SUPABASE_ANON_KEY || '').trim();
const r2UploadUrl = (env.NEXT_PUBLIC_R2_UPLOAD_URL || '').trim();
const r2UploadKey = (env.NEXT_PUBLIC_R2_UPLOAD_KEY || '').trim();

if (!supabaseUrl || !supabaseKey || !r2UploadUrl || !r2UploadKey) {
  console.error('Missing required env vars in .env.local (NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_ANON_KEY, NEXT_PUBLIC_R2_UPLOAD_URL, NEXT_PUBLIC_R2_UPLOAD_KEY).');
  process.exit(1);
}

const supabase = createClient(supabaseUrl, supabaseKey);
const migratedCache = new Map();

async function migrateSingleUrl(oldUrl) {
  if (migratedCache.has(oldUrl)) return migratedCache.get(oldUrl);
  const imgRes = await fetch(oldUrl);
  if (!imgRes.ok) {
    throw new Error(`Failed to download legacy image (HTTP ${imgRes.status})`);
  }
  const contentType = (imgRes.headers.get('content-type') || 'image/jpeg').split(';')[0].trim();
  const buf = await imgRes.arrayBuffer();

  const upRes = await fetch(r2UploadUrl, {
    method: 'POST',
    headers: {
      Origin: ORIGIN,
      'Content-Type': contentType,
      'X-Upload-Key': r2UploadKey,
    },
    body: buf,
  });
  const upJson = await upRes.json();
  if (!upRes.ok || !upJson?.ok || !upJson?.url) {
    throw new Error(`R2 upload failed (HTTP ${upRes.status}): ${upJson?.error || 'unknown'}`);
  }
  migratedCache.set(oldUrl, upJson.url);
  return upJson.url;
}

function findLegacyUrls(val, found = new Set()) {
  if (typeof val === 'string') {
    const matches = val.match(SUPABASE_IMG_REGEX);
    if (matches) matches.forEach((m) => found.add(m));
  } else if (Array.isArray(val)) {
    val.forEach((item) => findLegacyUrls(item, found));
  } else if (val && typeof val === 'object') {
    Object.values(val).forEach((v) => findLegacyUrls(v, found));
  }
  return found;
}

function replaceLegacyUrls(val, urlMap) {
  if (typeof val === 'string') {
    return val.replace(SUPABASE_IMG_REGEX, (m) => urlMap.get(m) || m);
  }
  if (Array.isArray(val)) {
    return val.map((item) => replaceLegacyUrls(item, urlMap));
  }
  if (val && typeof val === 'object') {
    const out = {};
    for (const [k, v] of Object.entries(val)) {
      out[k] = replaceLegacyUrls(v, urlMap);
    }
    return out;
  }
  return val;
}

const TARGET_TABLES = [
  'orders',
  'storefront_products',
  'storefront_orders',
  'storefront_settings',
  'stocks',
  'notes',
];

async function fetchAllRows(table) {
  const PAGE = 500;
  const rows = [];
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await supabase.from(table).select('*').range(from, from + PAGE - 1);
    if (error) throw new Error(`[${table}] ${error.message}`);
    if (!data || data.length === 0) break;
    rows.push(...data);
    if (data.length < PAGE) break;
  }
  return rows;
}

async function run() {
  console.log(`Mode: ${APPLY ? 'APPLY (will upload to R2 and update DB)' : 'DRY-RUN (read-only)'}`);
  let totalRowsAffected = 0;
  const allLegacyUrls = new Set();

  for (const table of TARGET_TABLES) {
    let rows;
    try {
      rows = await fetchAllRows(table);
    } catch (err) {
      console.error(`Error reading ${table}:`, err.message);
      continue;
    }

    const dirtyRows = [];
    for (const row of rows) {
      const urls = findLegacyUrls(row);
      if (urls.size > 0) {
        urls.forEach((u) => allLegacyUrls.add(u));
        dirtyRows.push({ row, urls });
      }
    }

    console.log(`[${table}] scanned ${rows.length} rows -> ${dirtyRows.length} rows contain legacy Supabase Storage URLs`);
    totalRowsAffected += dirtyRows.length;

    if (!APPLY || dirtyRows.length === 0) continue;

    let updatedCount = 0;
    for (const { row, urls } of dirtyRows) {
      const rowMap = new Map();
      for (const u of urls) {
        try {
          const newUrl = await migrateSingleUrl(u);
          rowMap.set(u, newUrl);
        } catch (err) {
          console.warn(`  Skip URL in ${table} id=${row.id}: ${err.message}`);
        }
      }
      if (rowMap.size === 0) continue;

      const patch = {};
      for (const [col, val] of Object.entries(row)) {
        if (col === 'id' || col === 'created_at') continue;
        const replaced = replaceLegacyUrls(val, rowMap);
        if (JSON.stringify(replaced) !== JSON.stringify(val)) {
          patch[col] = replaced;
        }
      }
      if (Object.keys(patch).length > 0) {
        const { error } = await supabase.from(table).update(patch).eq('id', row.id);
        if (error) {
          console.warn(`  Update failed on ${table} id=${row.id}: ${error.message}`);
        } else {
          updatedCount++;
        }
      }
    }
    console.log(`  [${table}] updated ${updatedCount}/${dirtyRows.length} rows to Cloudflare R2.`);
  }

  console.log(`\nSummary: ${totalRowsAffected} rows across ${TARGET_TABLES.length} tables reference ${allLegacyUrls.size} unique Supabase Storage image URLs.`);
  if (!APPLY) {
    console.log('Run with --apply once Supabase is unlocked to migrate all images to Cloudflare R2.');
  }
}

run().catch((err) => {
  console.error('Migration failed:', err.message);
  process.exit(1);
});
