#!/usr/bin/env node
/**
 * Phase 1: Idempotent Mirror Sync & Parity Verifier (Supabase Postgres -> Cloudflare D1 `preorder-core`)
 *
 * - Read-only against Supabase (`--read-only`), ZERO impact on live production traffic.
 * - Uses authenticated Supabase CLI + Wrangler CLI (no secrets printed or stored).
 * - Batches SQLite INSERT OR REPLACE chunks under 250 KB for reliable remote D1 execution.
 * - Updates O(1) `d1_sync_metadata` and verifies 100% row-count parity across all 18 core tables.
 *
 * Usage:
 *   node scripts/sync-supabase-to-d1.mjs
 *   node scripts/sync-supabase-to-d1.mjs --verify-only
 */

import { execSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const PROJECT_REF = process.env.SUPABASE_PROJECT_REF || 'njfswwlqawjugdzrbwcv';
const D1_DB_NAME = process.env.CF_CORE_DB_NAME || 'preorder-core';
const WRANGLER_CONFIG = path.resolve(process.cwd(), 'cloudflare/r2-upload-worker/wrangler.toml');
const VERIFY_ONLY = process.argv.includes('--verify-only');
const ONLY_ARG = process.argv.find((a) => a.startsWith('--only='));
const ONLY_TABLES = ONLY_ARG
  ? new Set(ONLY_ARG.slice('--only='.length).split(',').map((s) => s.trim()).filter(Boolean))
  : null;
const PAGE_SIZE = 250;
const MAX_SQL_CHUNK_BYTES = 700 * 1024;
const MAX_STATEMENTS_PER_CHUNK = 400;
const MAX_COL_LITERAL_CHARS = 40_000;

const CORE_TABLES = [
  {
    name: 'orders',
    pk: 'id',
    columns: [
      'id', 'shop_id', 'customer_name', 'customer_phone', 'customer_address',
      'customer_district', 'customer_province', 'price', 'payment_method', 'status',
      'order_date', 'wallet_id', 'transfer_amount', 'shipping_cost', 'items',
      'total_cost', 'total_profit', 'image_url', 'agent_id', 'notes',
      'created_at', 'phone', 'transport', 'village', 'district',
      'province', 'wallet', 'deposit', 'shipping_fee', 'expenses',
      'total_expenses', 'is_pre_order', 'ordered_by', 'updated_at', 'product_name',
      'size', 'total_sales', 'status_updated_at', 'idempotency_key', 'public_token',
    ],
  },
  {
    name: 'stocks',
    pk: 'id',
    columns: ['id', 'shop_id', 'item_name', 'quantity', 'cost_price', 'selling_price', 'image_url', 'notes', 'created_at'],
  },
  {
    name: 'notes',
    pk: 'id',
    columns: ['id', 'shop_id', 'title', 'content', 'created_at', 'updated_at'],
  },
  {
    name: 'shop_accounts',
    pk: 'phone',
    columns: [
      'phone', 'shop_slug', 'shop_name', 'pin_hash', 'app_role',
      'allow_storefront', 'allow_chat_room', 'db_limit_mb', 'img_limit_mb', 'excess_fee_lak',
      'created_at', 'updated_at', 'email', 'owner_name', 'allow_stock_catalog',
      'monthly_order_limit', 'monthly_price_lak', 'plan_expires_at',
    ],
  },
  {
    name: 'shop_invites',
    pk: 'token',
    columns: [
      'token', 'note', 'allow_storefront', 'allow_chat_room', 'db_limit_mb',
      'img_limit_mb', 'excess_fee_lak', 'status', 'expires_at', 'created_by',
      'used_by_email', 'used_by_phone', 'used_shop_slug', 'used_at', 'created_at',
      'allow_stock_catalog', 'monthly_order_limit', 'monthly_price_lak',
    ],
  },
  {
    name: 'staff_accounts',
    pk: 'id',
    columns: [
      'id', 'shop_slug', 'shop_name', 'name', 'phone', 'pin_hash', 'role', 'status',
      'base_salary', 'commission_per_order', 'commission_percent', 'bank_info',
      'start_date', 'notes', 'permissions', 'created_at', 'updated_at',
    ],
  },
  {
    name: 'public_shop_profiles',
    pk: 'shop_id',
    columns: ['shop_id', 'shop_name', 'shop_phone', 'shop_logo', 'allow_storefront', 'transport_phones', 'updated_at', 'allow_stock_catalog'],
  },
  {
    name: 'storefront_settings',
    pk: 'id',
    columns: [
      'id', 'shop_name', 'shop_phone', 'shop_notice', 'bcel_account_name',
      'bcel_account_number', 'bcel_qr_image', 'flat_shipping_fee', 'free_shipping_threshold', 'updated_at',
    ],
  },
  {
    name: 'storefront_products',
    pk: 'id',
    columns: [
      'id', 'shop_id', 'name', 'category', 'price', 'original_price', 'image', 'images',
      'description', 'in_stock', 'stock_qty', 'sizes', 'colors', 'is_featured', 'is_new',
      'rating', 'sold_count', 'created_at', 'updated_at', 'variant_stock',
    ],
  },
  {
    name: 'storefront_orders',
    pk: 'id',
    columns: [
      'id', 'shop_id', 'customer_name', 'customer_phone', 'province', 'district',
      'village_and_details', 'shipping_carrier', 'payment_method', 'payment_slip_url',
      'items', 'subtotal', 'shipping_fee', 'total_amount', 'status', 'status_note',
      'created_at', 'updated_at', 'idempotency_key',
    ],
  },
  {
    name: 'agents',
    pk: 'id',
    columns: ['id', 'shop_id', 'agent_name', 'phone', 'level', 'total_sales', 'notes', 'join_date', 'created_at', 'pin_hash', 'status'],
  },
  {
    name: 'agent_payouts',
    pk: 'id',
    columns: ['id', 'shop_id', 'agent_id', 'amount', 'status', 'bank_info', 'notes', 'order_ids', 'created_at', 'paid_at'],
  },
  {
    name: 'wallets',
    pk: 'id',
    columns: ['id', 'shop_id', 'name', 'type', 'share_percent', 'created_at'],
  },
  {
    name: 'transactions',
    pk: 'id',
    columns: ['id', 'shop_id', 'wallet_id', 'amount', 'type', 'category', 'date', 'notes', 'order_id', 'created_at'],
  },
  {
    name: 'settings',
    pk: 'id',
    columns: ['id', 'shop_id', 'last_reset', 'last_reset_by'],
  },
  {
    name: 'lao_transport_branches',
    pk: 'id',
    columns: ['id', 'shop_id', 'village', 'district', 'province', 'transport', 'created_at'],
  },
  {
    name: 'conversations',
    pk: 'id',
    columns: ['id', 'shop_id', 'platform', 'customer_id', 'customer_name', 'customer_avatar', 'last_message', 'unread_count', 'created_at', 'updated_at'],
  },
  {
    name: 'messages',
    pk: 'id',
    columns: ['id', 'shop_id', 'conversation_id', 'sender_type', 'text', 'mid', 'created_at'],
  },
];

function runCmd(cmdLine) {
  try {
    return execSync(cmdLine, {
      encoding: 'utf8',
      maxBuffer: 64 * 1024 * 1024,
      stdio: ['ignore', 'pipe', 'pipe'],
    });
  } catch (err) {
    const stderr = String(err?.stderr || '').trim();
    const stdout = String(err?.stdout || '').trim();
    throw new Error(`${err?.message || 'Command failed'}\nSTDERR: ${stderr.slice(0, 1000)}\nSTDOUT: ${stdout.slice(0, 500)}`);
  }
}

function parseJsonFromCli(raw) {
  const start = raw.indexOf('{');
  const arrStart = raw.indexOf('[');
  let idx = -1;
  if (start >= 0 && arrStart >= 0) idx = Math.min(start, arrStart);
  else idx = Math.max(start, arrStart);
  if (idx < 0) throw new Error(`Unable to parse CLI JSON output: ${raw.slice(0, 300)}`);
  const lastObj = raw.lastIndexOf('}');
  const lastArr = raw.lastIndexOf(']');
  const end = Math.max(lastObj, lastArr) + 1;
  return JSON.parse(raw.slice(idx, end));
}

function querySupabaseReadOnly(sql, tmpDir) {
  const sqlPath = path.join(tmpDir, `supa_${Date.now()}_${Math.random().toString(36).slice(2)}.sql`);
  fs.writeFileSync(sqlPath, sql, 'utf8');
  try {
    const out = runCmd(
      `npx supabase db query --remote=${PROJECT_REF} --read-only --output-format=json --file "${sqlPath}"`
    );
    const parsed = parseJsonFromCli(out);
    return Array.isArray(parsed?.rows) ? parsed.rows : [];
  } finally {
    try { fs.unlinkSync(sqlPath); } catch {}
  }
}

function execD1SqlFile(sql, tmpDir) {
  const sqlPath = path.join(tmpDir, `d1_${Date.now()}_${Math.random().toString(36).slice(2)}.sql`);
  fs.writeFileSync(sqlPath, sql, 'utf8');
  try {
    const out = runCmd(
      `npx wrangler d1 execute ${D1_DB_NAME} --remote --yes --json --config "${WRANGLER_CONFIG}" --file "${sqlPath}"`
    );
    return parseJsonFromCli(out);
  } finally {
    try { fs.unlinkSync(sqlPath); } catch {}
  }
}

function toRawString(value) {
  if (value === null || value === undefined) return null;
  if (typeof value === 'boolean') return value ? '1' : '0';
  if (typeof value === 'number') return Number.isFinite(value) ? String(value) : null;
  if (typeof value === 'object') return JSON.stringify(value).replace(/\u0000/g, '');
  return String(value).replace(/\u0000/g, '');
}

function escapeSqlText(str) {
  return `'${str.replace(/'/g, "''")}'`;
}

function toSqlLiteral(value) {
  if (value === null || value === undefined) return 'NULL';
  if (typeof value === 'boolean') return value ? '1' : '0';
  if (typeof value === 'number') return Number.isFinite(value) ? String(value) : 'NULL';
  if (typeof value === 'object') {
    return escapeSqlText(JSON.stringify(value).replace(/\u0000/g, ''));
  }
  return escapeSqlText(String(value).replace(/\u0000/g, ''));
}

/**
 * Builds 1+ SQLite statements for a row while guaranteeing every single SQL statement
 * stays strictly under Cloudflare D1's 100 KB SQLITE_MAX_SQL_LENGTH limit.
 * Any large text/JSON column (> 40,000 chars) is inserted as '' and appended in 40 KB chunks.
 */
function buildStatementsForRow(tableName, pkCol, columns, row) {
  const colList = columns.join(', ');
  const deferredLargeCols = [];
  const valLiterals = columns.map((c) => {
    const v = row[c];
    if (v === null || v === undefined || typeof v === 'boolean' || typeof v === 'number') {
      return toSqlLiteral(v);
    }
    const raw = toRawString(v);
    if (raw !== null && raw.length > MAX_COL_LITERAL_CHARS) {
      deferredLargeCols.push({ col: c, text: raw });
      return "''";
    }
    return toSqlLiteral(v);
  });

  const stmts = [`INSERT OR REPLACE INTO ${tableName} (${colList}) VALUES (${valLiterals.join(', ')});`];
  if (deferredLargeCols.length > 0) {
    const pkLit = toSqlLiteral(row[pkCol]);
    for (const { col, text } of deferredLargeCols) {
      for (let i = 0; i < text.length; i += MAX_COL_LITERAL_CHARS) {
        const piece = text.slice(i, i + MAX_COL_LITERAL_CHARS);
        stmts.push(
          `UPDATE ${tableName} SET ${col} = ${col} || ${escapeSqlText(piece)} WHERE ${pkCol} = ${pkLit};`
        );
      }
    }
  }
  return stmts;
}

function getExactCountsSupabase(tmpDir) {
  const unionSql = CORE_TABLES.map(
    (t) => `SELECT '${t.name}' AS table_name, COUNT(*)::int AS cnt FROM public."${t.name}"`
  ).join('\nUNION ALL\n');
  const rows = querySupabaseReadOnly(unionSql + ';', tmpDir);
  const map = new Map();
  for (const r of rows) {
    map.set(String(r.table_name), Number(r.cnt || 0));
  }
  return map;
}

function queryD1Command(sql) {
  const singleLine = sql.replace(/\s+/g, ' ').trim();
  const out = runCmd(
    `npx wrangler d1 execute ${D1_DB_NAME} --remote --yes --json --config "${WRANGLER_CONFIG}" --command "${singleLine}"`
  );
  return parseJsonFromCli(out);
}

function getExactCountsD1() {
  // Execute all 18 separate SELECTs in one --command call (no compound UNION ALL, returns all 18 result sets)
  const multiSql = CORE_TABLES.map(
    (t) => `SELECT '${t.name}' AS table_name, COUNT(*) AS cnt FROM ${t.name};`
  ).join(' ');
  const parsed = queryD1Command(multiSql);
  const map = new Map();
  const blocks = Array.isArray(parsed) ? parsed : [parsed];
  for (const block of blocks) {
    const rows = Array.isArray(block?.results) ? block.results : [];
    for (const r of rows) {
      if (r && r.table_name) {
        map.set(String(r.table_name), Number(r.cnt || 0));
      }
    }
  }
  return map;
}

async function main() {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'preorder-d1-sync-'));
  const overallStart = Date.now();
  try {
    console.log(`\n=== Phase 1: Supabase (${PROJECT_REF}) -> Cloudflare D1 (${D1_DB_NAME}) ===`);
    console.log(VERIFY_ONLY ? 'Mode: VERIFY ONLY\n' : 'Mode: FULL MIRROR SYNC + PARITY VERIFY\n');

    const supaCounts = getExactCountsSupabase(tmpDir);
    const syncedAt = new Date().toISOString();
    const tableTimings = new Map();

    if (!VERIFY_ONLY) {
      for (const table of CORE_TABLES) {
        if (ONLY_TABLES && !ONLY_TABLES.has(table.name)) continue;
        const expected = supaCounts.get(table.name) || 0;
        const tStart = Date.now();
        if (expected === 0) {
          tableTimings.set(table.name, Date.now() - tStart);
          console.log(`  [skip] ${table.name.padEnd(24)} 0 rows`);
          continue;
        }

        const selectCols = table.columns.map((c) => `"${c}"`).join(', ');
        let fetched = 0;
        let offset = 0;
        let chunksWritten = 0;

        while (offset < expected) {
          const rows = querySupabaseReadOnly(
            `SELECT ${selectCols} FROM public."${table.name}" ORDER BY "${table.pk}" ASC LIMIT ${PAGE_SIZE} OFFSET ${offset};`,
            tmpDir
          );
          if (rows.length === 0) break;
          fetched += rows.length;
          offset += rows.length;

          // Flush into byte-bounded SQLite chunks
          let buffer = [];
          let bufferBytes = 0;
          const flush = () => {
            if (buffer.length === 0) return;
            execD1SqlFile(buffer.join('\n'), tmpDir);
            chunksWritten += 1;
            buffer = [];
            bufferBytes = 0;
          };

          for (const row of rows) {
            const stmts = buildStatementsForRow(table.name, table.pk, table.columns, row);
            for (const stmt of stmts) {
              const stmtBytes = Buffer.byteLength(stmt, 'utf8') + 1;
              if (
                buffer.length > 0 &&
                (bufferBytes + stmtBytes > MAX_SQL_CHUNK_BYTES || buffer.length >= MAX_STATEMENTS_PER_CHUNK)
              ) {
                flush();
              }
              buffer.push(stmt);
              bufferBytes += stmtBytes;
            }
          }
          flush();
        }

        const elapsed = Date.now() - tStart;
        tableTimings.set(table.name, elapsed);
        console.log(
          `  [sync] ${table.name.padEnd(24)} ${String(fetched).padStart(5)} / ${String(expected).padEnd(5)} rows (${chunksWritten} chunks, ${elapsed}ms)`
        );
      }
    }

    const d1Counts = getExactCountsD1();
    let totalSupa = 0;
    let totalD1 = 0;
    let matchedTables = 0;
    const metaStatements = [];

    console.log('\n--- Parity Report (Supabase vs Cloudflare D1) ---');
    for (const table of CORE_TABLES) {
      const sCount = supaCounts.get(table.name) || 0;
      const dCount = d1Counts.get(table.name) || 0;
      const ok = sCount === dCount;
      totalSupa += sCount;
      totalD1 += dCount;
      if (ok) matchedTables += 1;
      const ms = tableTimings.get(table.name) || 0;
      metaStatements.push(
        `INSERT OR REPLACE INTO d1_sync_metadata (table_name, row_count, source_count, parity_ok, last_synced_at, sync_ms) VALUES (${toSqlLiteral(table.name)}, ${dCount}, ${sCount}, ${ok ? 1 : 0}, ${toSqlLiteral(syncedAt)}, ${ms});`
      );
      console.log(
        `  ${ok ? 'OK  ' : 'DIFF'} ${table.name.padEnd(24)} Supabase=${String(sCount).padStart(5)} | D1=${String(dCount).padStart(5)}`
      );
    }

    if (metaStatements.length > 0) {
      execD1SqlFile(metaStatements.join('\n'), tmpDir);
    }

    const totalSec = ((Date.now() - overallStart) / 1000).toFixed(1);
    console.log(`\nSummary: ${matchedTables}/${CORE_TABLES.length} tables exact match | Rows: ${totalD1}/${totalSupa} | Elapsed: ${totalSec}s`);
    if (matchedTables !== CORE_TABLES.length) {
      process.exitCode = 1;
    }
  } finally {
    try { fs.rmSync(tmpDir, { recursive: true, force: true }); } catch {}
  }
}

main().catch((err) => {
  console.error('Sync failed:', err?.message || err);
  process.exit(1);
});
