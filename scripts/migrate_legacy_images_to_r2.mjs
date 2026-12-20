#!/usr/bin/env node
/**
 * Migrates legacy quota-locked Supabase Storage image URLs (frxgqrhaqjywdlowhdac.supabase.co)
 * to Cloudflare R2 and rewrites references in nf-preorder tables.
 *
 * Usage:
 *   node scripts/migrate_legacy_images_to_r2.mjs --dry-run
 *   node scripts/migrate_legacy_images_to_r2.mjs
 */

import fs from 'node:fs';
import path from 'node:path';

const LEGACY_HOST = 'frxgqrhaqjywdlowhdac.supabase.co';
const LEGACY_URL_RE = /https:\/\/frxgqrhaqjywdlowhdac\.supabase\.co\/storage\/v1\/object\/public\/[^\s"'\\}]+/g;
const WORKER_ORIGIN = 'https://myshop-preorder.web.app';
const DRY_RUN = process.argv.includes('--dry-run');

function loadEnvLocal() {
  const envPath = path.resolve(process.cwd(), '.env.local');
  if (!fs.existsSync(envPath)) {
    throw new Error('.env.local not found in current working directory');
  }
  const env = {};
  for (const line of fs.readFileSync(envPath, 'utf8').split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const eq = trimmed.indexOf('=');
    if (eq === -1) continue;
    env[trimmed.slice(0, eq).trim()] = trimmed.slice(eq + 1).trim();
  }
  return env;
}

async function fetchAllRows(baseUrl, anonKey, table) {
  const all = [];
  for (let from = 0; ; from += 1000) {
    const res = await fetch(`${baseUrl}/rest/v1/${table}?select=*`, {
      headers: {
        apikey: anonKey,
        Authorization: `Bearer ${anonKey}`,
        Range: `${from}-${from + 999}`,
      },
    });
    if (!res.ok) {
      throw new Error(`Failed to fetch ${table}: HTTP ${res.status}`);
    }
    const rows = await res.json();
    if (!Array.isArray(rows) || rows.length === 0) break;
    all.push(...rows);
    if (rows.length < 1000) break;
  }
  return all;
}

async function updateRow(baseUrl, anonKey, table, id, patch) {
  const res = await fetch(`${baseUrl}/rest/v1/${table}?id=eq.${encodeURIComponent(id)}`, {
    method: 'PATCH',
    headers: {
      apikey: anonKey,
      Authorization: `Bearer ${anonKey}`,
      'Content-Type': 'application/json',
      Prefer: 'return=minimal',
    },
    body: JSON.stringify(patch),
  });
  if (!res.ok) {
    const text = await res.text().catch(() => '');
    throw new Error(`PATCH ${table} id=${id} failed (${res.status}): ${text}`);
  }
}

function collectLegacyUrls(value, out) {
  if (typeof value === 'string') {
    const matches = value.match(LEGACY_URL_RE);
    if (matches) {
      for (const m of matches) out.add(m);
    }
    return;
  }
  if (Array.isArray(value)) {
    for (const item of value) collectLegacyUrls(item, out);
    return;
  }
  if (value && typeof value === 'object') {
    for (const v of Object.values(value)) collectLegacyUrls(v, out);
  }
}

function replaceUrlsDeep(value, urlMap) {
  if (typeof value === 'string') {
    let next = value;
    let changed = false;
    next = next.replace(LEGACY_URL_RE, (m) => {
      const replacement = urlMap.get(m);
      if (replacement && replacement !== m) {
        changed = true;
        return replacement;
      }
      return m;
    });
    return { value: next, changed };
  }
  if (Array.isArray(value)) {
    let changed = false;
    const arr = value.map((item) => {
      const res = replaceUrlsDeep(item, urlMap);
      if (res.changed) changed = true;
      return res.value;
    });
    return { value: changed ? arr : value, changed };
  }
  if (value && typeof value === 'object') {
    let changed = false;
    const obj = {};
    for (const [k, v] of Object.entries(value)) {
      const res = replaceUrlsDeep(v, urlMap);
      if (res.changed) changed = true;
      obj[k] = res.value;
    }
    return { value: changed ? obj : value, changed };
  }
  return { value, changed: false };
}

async function uploadToR2WithBackoff(uploadUrl, uploadKey, contentType, bytes) {
  for (let attempt = 1; attempt <= 5; attempt++) {
    const headers = {
      'Content-Type': contentType,
      Origin: WORKER_ORIGIN,
    };
    if (uploadKey) headers['X-Upload-Key'] = uploadKey;

    const res = await fetch(uploadUrl, {
      method: 'POST',
      headers,
      body: bytes,
    });

    if (res.status === 429) {
      const waitMs = attempt * 4000;
      await new Promise((r) => setTimeout(r, waitMs));
      continue;
    }

    if (!res.ok) {
      throw new Error(`R2 upload failed HTTP ${res.status}`);
    }
    const data = await res.json();
    if (!data?.ok || !data?.url) {
      throw new Error('R2 upload returned invalid JSON payload');
    }
    return data.url;
  }
  throw new Error('R2 upload exceeded rate-limit retries');
}

async function main() {
  const env = loadEnvLocal();
  const baseUrl = (env.NEXT_PUBLIC_SUPABASE_URL || '').trim();
  const anonKey = (env.NEXT_PUBLIC_SUPABASE_ANON_KEY || '').trim();
  const r2UploadUrl = (env.NEXT_PUBLIC_R2_UPLOAD_URL || '').trim();
  const r2UploadKey = (env.NEXT_PUBLIC_R2_UPLOAD_KEY || '').trim();

  if (!baseUrl || !anonKey) {
    throw new Error('Missing NEXT_PUBLIC_SUPABASE_URL or NEXT_PUBLIC_SUPABASE_ANON_KEY in .env.local');
  }
  if (!DRY_RUN && !r2UploadUrl) {
    throw new Error('Missing NEXT_PUBLIC_R2_UPLOAD_URL in .env.local');
  }

  const tables = ['orders', 'storefront_products', 'storefront_orders', 'storefront_settings', 'notes'];
  const tableRows = new Map();
  const uniqueLegacyUrls = new Set();

  for (const t of tables) {
    const rows = await fetchAllRows(baseUrl, anonKey, t);
    tableRows.set(t, rows);
    const prevCount = uniqueLegacyUrls.size;
    for (const r of rows) collectLegacyUrls(r, uniqueLegacyUrls);
    console.log(`[scan] ${t}: ${rows.length} rows (+${uniqueLegacyUrls.size - prevCount} unique legacy URLs)`);
  }

  console.log(`\nTotal unique ${LEGACY_HOST} image URLs found: ${uniqueLegacyUrls.size}`);
  if (uniqueLegacyUrls.size === 0) {
    console.log('Nothing to migrate. All image URLs are already off legacy storage.');
    return;
  }

  const urlList = Array.from(uniqueLegacyUrls);
  // Probe the first URL first so we stop immediately if legacy Supabase still returns HTTP 402
  const probe = await fetch(urlList[0], { method: 'HEAD' });
  console.log(`Legacy storage probe status: HTTP ${probe.status}`);
  if (probe.status === 402) {
    console.log(
      `\n[BLOCKED] ${LEGACY_HOST} still returns HTTP 402 (exceed_cached_egress_quota).\n` +
        'Unlock quota in Supabase Dashboard Billing (or wait for the monthly reset), then re-run this script.'
    );
    process.exit(DRY_RUN ? 0 : 2);
  }

  if (DRY_RUN) {
    console.log('Dry-run complete. Re-run without --dry-run to migrate images to R2.');
    return;
  }

  const urlMap = new Map();
  let migrated = 0;
  let failed = 0;

  for (const oldUrl of urlList) {
    try {
      const imgRes = await fetch(oldUrl);
      const ct = (imgRes.headers.get('content-type') || '').toLowerCase();
      if (!imgRes.ok || !ct.startsWith('image/')) {
        console.warn(`[skip] ${oldUrl} -> HTTP ${imgRes.status} (${ct || 'unknown'})`);
        failed++;
        continue;
      }
      const bytes = new Uint8Array(await imgRes.arrayBuffer());
      const newUrl = await uploadToR2WithBackoff(r2UploadUrl, r2UploadKey, ct, bytes);
      urlMap.set(oldUrl, newUrl);
      migrated++;
      if (migrated % 25 === 0 || migrated === urlList.length) {
        console.log(`Uploaded ${migrated}/${urlList.length} images to R2...`);
      }
    } catch (err) {
      console.warn(`[error] ${oldUrl}:`, err instanceof Error ? err.message : err);
      failed++;
    }
  }

  console.log(`\nRewriting database rows (${urlMap.size} mapped URLs, ${failed} skipped)...`);
  let updatedRows = 0;

  for (const t of tables) {
    const rows = tableRows.get(t) || [];
    for (const row of rows) {
      const patch = {};
      let rowChanged = false;
      for (const [col, val] of Object.entries(row)) {
        if (col === 'id' || col === 'created_at' || col === 'updated_at') continue;
        const replaced = replaceUrlsDeep(val, urlMap);
        if (replaced.changed) {
          patch[col] = replaced.value;
          rowChanged = true;
        }
      }
      if (rowChanged) {
        await updateRow(baseUrl, anonKey, t, row.id, patch);
        updatedRows++;
      }
    }
  }

  console.log(`Done! Updated ${updatedRows} rows across ${tables.length} tables.`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
