// Cloudflare Worker Phases 3-4: PostgREST-compatible D1 Edge Gateway (`CORE_DB`)
// Supports:
//   - `notes` (strict JWT + shop_id isolation, global read-only banners)
//   - `stocks` (strict JWT + shop_id isolation for admin; public catalog via /core/rpc/get_public_stock_catalog)
//   - `storefront_products` (public read-only + JWT-protected mirror writes, JSON/bool fidelity)
//   - `storefront_settings` (public read-only + JWT-protected mirror writes)
//   - `public_shop_profiles` (public read-only + JWT-protected mirror writes, JSON/bool fidelity)
//   - Public RPCs: `/core/rpc/get_public_stock_catalog`, `/core/rpc/get_public_shop_profile`

import { publishShopRealtimeEvent } from './shopRealtimeRoom.js';

const GLOBAL_READONLY_NOTE_TITLES = new Set(['___BANNERS___', '___GLOBAL_HIDE_PROMO_BANNERS___', '___SYSTEM_PACKAGES___']);
const PRIMARY_ADMIN_DIGITS = new Set(['2055796816', '02055796816', '8562055796816']);

export const CORE_REST_TABLES = {
  notes: {
    pk: 'id',
    shopCol: 'shop_id',
    publicRead: false,
    columns: ['id', 'shop_id', 'title', 'content', 'created_at', 'updated_at'],
    jsonCols: new Set(),
    boolCols: new Set(),
    numCols: new Set(),
  },
  stocks: {
    pk: 'id',
    shopCol: 'shop_id',
    publicRead: false,
    columns: ['id', 'shop_id', 'item_name', 'quantity', 'cost_price', 'selling_price', 'image_url', 'notes', 'created_at'],
    jsonCols: new Set(),
    boolCols: new Set(),
    numCols: new Set(['quantity', 'cost_price', 'selling_price']),
  },
  storefront_products: {
    pk: 'id',
    shopCol: 'shop_id',
    publicRead: true,
    columns: [
      'id', 'shop_id', 'name', 'category', 'price', 'original_price', 'image', 'images',
      'description', 'in_stock', 'stock_qty', 'sizes', 'colors', 'is_featured', 'is_new',
      'rating', 'sold_count', 'created_at', 'updated_at', 'variant_stock',
    ],
    jsonCols: new Set(['images', 'sizes', 'colors', 'variant_stock']),
    boolCols: new Set(['in_stock', 'is_featured', 'is_new']),
    numCols: new Set(['price', 'original_price', 'stock_qty', 'rating', 'sold_count']),
  },
  storefront_settings: {
    pk: 'id',
    shopCol: null, // id IS 'main_settings' or shopSlug
    publicRead: true,
    columns: [
      'id', 'shop_name', 'shop_phone', 'shop_notice', 'bcel_account_name',
      'bcel_account_number', 'bcel_qr_image', 'flat_shipping_fee', 'free_shipping_threshold', 'updated_at',
    ],
    jsonCols: new Set(),
    boolCols: new Set(),
    numCols: new Set(['flat_shipping_fee', 'free_shipping_threshold']),
  },
  public_shop_profiles: {
    pk: 'shop_id',
    shopCol: 'shop_id',
    publicRead: true,
    columns: [
      'shop_id', 'shop_name', 'shop_phone', 'shop_logo', 'allow_storefront',
      'transport_phones', 'updated_at', 'allow_stock_catalog',
    ],
    jsonCols: new Set(['transport_phones']),
    boolCols: new Set(['allow_storefront', 'allow_stock_catalog']),
    numCols: new Set(),
  },
  orders: {
    pk: 'id',
    shopCol: 'shop_id',
    publicRead: false,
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
    jsonCols: new Set(['items', 'expenses']),
    boolCols: new Set(['is_pre_order']),
    numCols: new Set([
      'price', 'transfer_amount', 'shipping_cost', 'total_cost', 'total_profit',
      'deposit', 'shipping_fee', 'total_expenses', 'total_sales',
    ]),
  },
  storefront_orders: {
    pk: 'id',
    shopCol: 'shop_id',
    publicRead: false,
    columns: [
      'id', 'shop_id', 'customer_name', 'customer_phone', 'province', 'district',
      'village_and_details', 'shipping_carrier', 'payment_method', 'payment_slip_url',
      'items', 'subtotal', 'shipping_fee', 'total_amount', 'status', 'status_note',
      'created_at', 'updated_at', 'idempotency_key',
    ],
    jsonCols: new Set(['items']),
    boolCols: new Set(),
    numCols: new Set(['subtotal', 'shipping_fee', 'total_amount']),
  },
  wallets: {
    pk: 'id',
    shopCol: 'shop_id',
    publicRead: false,
    columns: ['id', 'shop_id', 'name', 'type', 'share_percent', 'created_at'],
    jsonCols: new Set(),
    boolCols: new Set(),
    numCols: new Set(['share_percent']),
  },
  transactions: {
    pk: 'id',
    shopCol: 'shop_id',
    publicRead: false,
    columns: ['id', 'shop_id', 'wallet_id', 'amount', 'type', 'category', 'date', 'notes', 'order_id', 'created_at'],
    jsonCols: new Set(),
    boolCols: new Set(),
    numCols: new Set(['amount']),
  },
  lao_transport_branches: {
    pk: 'id',
    shopCol: 'shop_id',
    publicRead: false,
    columns: ['id', 'shop_id', 'village', 'district', 'province', 'transport', 'created_at'],
    jsonCols: new Set(),
    boolCols: new Set(),
    numCols: new Set(),
  },
};

function isPrimaryRole(claims) {
  return claims?.app_role === 'primary_admin' || claims?.origin_role === 'primary_admin';
}

function normalizeShopSlug(raw) {
  const clean = String(raw || '').trim().toLowerCase().replace(/[^a-z0-9_-]/g, '');
  if (!clean || clean === 'namfon' || clean === 'main_settings' || clean === '2055796816' || clean === '02055796816') {
    return 'namfon';
  }
  return clean;
}

function buildShopScopeClause(tableName, schema, claims, isRead = true) {
  // Public read-only tables have no cross-tenant private secrets (filtered by caller's query params)
  if (isRead && schema.publicRead && !claims) {
    return { sql: '1=1', params: [] };
  }
  if (isPrimaryRole(claims)) {
    return { sql: '1=1', params: [] };
  }
  const shopSlug = normalizeShopSlug(claims?.shop_id);

  // storefront_settings uses `id` ('main_settings' for namfon, or shopSlug)
  if (tableName === 'storefront_settings') {
    if (isRead) return { sql: '1=1', params: [] };
    if (shopSlug === 'namfon') {
      return { sql: "id IN ('main_settings', 'namfon', '2055796816', '02055796816')", params: [] };
    }
    return { sql: 'id = ?', params: [shopSlug] };
  }

  if (!schema.shopCol) {
    return { sql: '1=1', params: [] };
  }

  if (shopSlug === 'namfon') {
    return {
      sql: `(${schema.shopCol} IN ('namfon', '2055796816', '02055796816') OR ${schema.shopCol} IS NULL)`,
      params: [],
    };
  }

  if (isRead && tableName === 'notes') {
    const globals = Array.from(GLOBAL_READONLY_NOTE_TITLES);
    const placeholders = globals.map(() => '?').join(', ');
    return {
      sql: `(shop_id = ? OR title IN (${placeholders}))`,
      params: [shopSlug, ...globals],
    };
  }

  if (isRead && schema.publicRead) {
    // Authenticated admin viewing public storefront tables may still query by shop_id
    return { sql: '1=1', params: [] };
  }

  return { sql: `${schema.shopCol} = ?`, params: [shopSlug] };
}

function parseInValues(raw) {
  let inner = raw.trim();
  if (inner.startsWith('(') && inner.endsWith(')')) {
    inner = inner.slice(1, -1);
  }
  if (!inner) return [];
  const out = [];
  let cur = '';
  let inQuotes = false;
  for (let i = 0; i < inner.length; i++) {
    const ch = inner[i];
    if (ch === '"' && inner[i - 1] !== '\\') {
      inQuotes = !inQuotes;
      continue;
    }
    if (ch === ',' && !inQuotes) {
      out.push(cur);
      cur = '';
      continue;
    }
    cur += ch;
  }
  out.push(cur);
  return out;
}

function coerceFilterVal(schema, col, rawVal) {
  if (schema.boolCols.has(col)) {
    const low = String(rawVal).toLowerCase();
    if (low === 'true' || low === '1') return 1;
    if (low === 'false' || low === '0') return 0;
  }
  if (schema.numCols.has(col)) {
    const n = Number(rawVal);
    if (Number.isFinite(n)) return n;
  }
  return rawVal;
}

function translateOperator(schema, colSet, col, expr, params) {
  if (!colSet.has(col)) return null;

  let negated = false;
  let rest = expr;
  if (rest.startsWith('not.')) {
    negated = true;
    rest = rest.slice(4);
  }

  const dotIdx = rest.indexOf('.');
  if (dotIdx <= 0) return null;
  const op = rest.slice(0, dotIdx);
  const val = rest.slice(dotIdx + 1);

  if (op === 'eq') {
    params.push(coerceFilterVal(schema, col, val));
    return negated ? `COALESCE(${col}, '') != ?` : `${col} = ?`;
  }
  if (op === 'neq') {
    params.push(coerceFilterVal(schema, col, val));
    return negated ? `${col} = ?` : `COALESCE(${col}, '') != ?`;
  }
  if (op === 'like') {
    params.push(val.replace(/\*/g, '%'));
    return negated ? `COALESCE(${col}, '') NOT LIKE ?` : `${col} LIKE ?`;
  }
  if (op === 'ilike') {
    params.push(val.replace(/\*/g, '%'));
    return negated ? `LOWER(COALESCE(${col}, '')) NOT LIKE LOWER(?)` : `LOWER(${col}) LIKE LOWER(?)`;
  }
  if (op === 'is') {
    if (val.toLowerCase() === 'null') {
      return negated ? `${col} IS NOT NULL` : `${col} IS NULL`;
    }
    if (val.toLowerCase() === 'true') return negated ? `${col} != 1` : `${col} = 1`;
    if (val.toLowerCase() === 'false') return negated ? `${col} != 0` : `${col} = 0`;
    return null;
  }
  if (op === 'in') {
    const vals = parseInValues(val).map((v) => coerceFilterVal(schema, col, v));
    if (vals.length === 0) return negated ? '1=1' : '1=0';
    const placeholders = vals.map(() => '?').join(', ');
    params.push(...vals);
    return negated ? `(${col} IS NULL OR ${col} NOT IN (${placeholders}))` : `${col} IN (${placeholders})`;
  }
  if (op === 'gt' || op === 'gte' || op === 'lt' || op === 'lte') {
    const sqlOp = op === 'gt' ? '>' : op === 'gte' ? '>=' : op === 'lt' ? '<' : '<=';
    params.push(coerceFilterVal(schema, col, val));
    return negated ? `NOT (${col} ${sqlOp} ?)` : `${col} ${sqlOp} ?`;
  }
  return null;
}

function parseOrClause(schema, colSet, rawOr, params) {
  let inner = String(rawOr || '').trim();
  if (inner.startsWith('(') && inner.endsWith(')')) {
    inner = inner.slice(1, -1);
  }
  if (!inner) return null;
  const parts = inner.split(',').map((s) => s.trim()).filter(Boolean);
  const subClauses = [];
  for (const part of parts) {
    const firstDot = part.indexOf('.');
    if (firstDot <= 0) return null;
    const col = part.slice(0, firstDot);
    const rest = part.slice(firstDot + 1);
    const clause = translateOperator(schema, colSet, col, rest, params);
    if (!clause) return null;
    subClauses.push(clause);
  }
  return subClauses.length > 0 ? `(${subClauses.join(' OR ')})` : null;
}

function buildWhereFromSearchParams(tableName, schema, searchParams, claims, isRead = true) {
  const colSet = new Set(schema.columns);
  const scope = buildShopScopeClause(tableName, schema, claims, isRead);
  const clauses = [scope.sql];
  const params = [...scope.params];

  for (const [key, value] of searchParams.entries()) {
    if (key === 'select' || key === 'order' || key === 'limit' || key === 'offset' || key === 'on_conflict') {
      continue;
    }
    if (key === 'or') {
      const orSql = parseOrClause(schema, colSet, value, params);
      if (!orSql) return { unsupported: true, reason: `Unsupported or filter: ${value}` };
      clauses.push(orSql);
      continue;
    }
    if (!colSet.has(key)) {
      return { unsupported: true, reason: `Unsupported filter column: ${key}` };
    }
    const clause = translateOperator(schema, colSet, key, value, params);
    if (!clause) {
      return { unsupported: true, reason: `Unsupported filter expr: ${key}=${value}` };
    }
    clauses.push(clause);
  }

  return { unsupported: false, whereSql: clauses.join(' AND '), params };
}

function parseSelectColumns(schema, rawSelect) {
  const colSet = new Set(schema.columns);
  const clean = String(rawSelect || '*').trim();
  if (!clean || clean === '*') return schema.columns;
  const cols = clean.split(',').map((c) => c.trim()).filter(Boolean);
  if (cols.length === 0) return schema.columns;
  for (const c of cols) {
    if (!colSet.has(c)) return null;
  }
  return cols;
}

function parseOrderBy(schema, rawOrder) {
  if (!rawOrder) return '';
  const colSet = new Set(schema.columns);
  const clauses = [];
  for (const seg of String(rawOrder).split(',')) {
    const parts = seg.trim().split('.');
    const col = parts[0]?.trim();
    if (!col || !colSet.has(col)) return null;
    const dir = parts[1]?.toLowerCase() === 'desc' ? 'DESC' : 'ASC';
    clauses.push(`${col} ${dir}`);
  }
  return clauses.length > 0 ? `ORDER BY ${clauses.join(', ')}` : '';
}

function hydrateRowForPostgrest(schema, row) {
  if (!row || typeof row !== 'object') return row;
  const out = { ...row };
  for (const col of schema.jsonCols) {
    if (Object.prototype.hasOwnProperty.call(out, col) && typeof out[col] === 'string') {
      try {
        out[col] = JSON.parse(out[col]);
      } catch {
        // leave string if malformed
      }
    }
  }
  for (const col of schema.boolCols) {
    if (Object.prototype.hasOwnProperty.call(out, col) && out[col] !== null && out[col] !== undefined) {
      out[col] = Boolean(out[col]);
    }
  }
  return out;
}

function serializeValueForSqlite(schema, col, val) {
  if (val === undefined || val === null) return null;
  if (schema.boolCols.has(col)) return val ? 1 : 0;
  if (schema.numCols.has(col)) {
    const n = Number(val);
    return Number.isFinite(n) ? n : null;
  }
  if (schema.jsonCols.has(col)) {
    return typeof val === 'string' ? val : JSON.stringify(val);
  }
  return typeof val === 'object' ? JSON.stringify(val) : String(val);
}

function postgrestResponse(body, status, corsHeaders, extraHeaders = {}) {
  return new Response(body === null ? null : JSON.stringify(body), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
      'X-Frame-Options': 'DENY',
      'Referrer-Policy': 'no-referrer',
      'X-Core-Backend': 'cloudflare-d1',
      ...corsHeaders,
      ...extraHeaders,
    },
  });
}

export async function handleCoreTableGet(tableName, request, env, corsHeaders, claims) {
  const schema = CORE_REST_TABLES[tableName];
  if (!schema) {
    return postgrestResponse({ message: `Unknown core table: ${tableName}` }, 404, corsHeaders);
  }
  if (!env.CORE_DB) {
    return postgrestResponse({ message: 'CORE_DB not configured' }, 503, corsHeaders);
  }

  const url = new URL(request.url);
  const cols = parseSelectColumns(schema, url.searchParams.get('select'));
  if (!cols) {
    return postgrestResponse({ message: 'Unsupported select columns' }, 501, corsHeaders);
  }

  const built = buildWhereFromSearchParams(tableName, schema, url.searchParams, claims, true);
  if (built.unsupported) {
    return postgrestResponse({ message: built.reason }, 501, corsHeaders);
  }

  const orderSql = parseOrderBy(schema, url.searchParams.get('order'));
  if (orderSql === null) {
    return postgrestResponse({ message: 'Unsupported order clause' }, 501, corsHeaders);
  }

  // Parse PostgREST `Range: start-end` header (used by supabase-js `.range(from, to)`)
  const rangeHeader = (request.headers.get('Range') || '').trim();
  let rangeOffset = null;
  let rangeLimit = null;
  const rangeMatch = rangeHeader.match(/^(\d+)-(\d+)$/);
  if (rangeMatch) {
    const start = Number(rangeMatch[1]);
    const end = Number(rangeMatch[2]);
    if (Number.isFinite(start) && Number.isFinite(end) && end >= start) {
      rangeOffset = start;
      rangeLimit = Math.min(2000, end - start + 1);
    }
  }

  const parsedLimit = url.searchParams.has('limit') ? Number(url.searchParams.get('limit')) : rangeLimit;
  const limit = parsedLimit !== null && Number.isFinite(parsedLimit)
    ? Math.min(2000, Math.max(0, Math.floor(parsedLimit)))
    : 500;
  const parsedOffset = url.searchParams.has('offset') ? Number(url.searchParams.get('offset')) : (rangeOffset ?? 0);
  const offset = Number.isFinite(parsedOffset) ? Math.max(0, Math.floor(parsedOffset)) : 0;

  const accept = (request.headers.get('Accept') || '').toLowerCase();
  const prefer = (request.headers.get('Prefer') || '').toLowerCase();
  const wantsObject = accept.includes('application/vnd.pgrst.object+json');
  const wantsCount = prefer.includes('count=exact') || request.method === 'HEAD';

  try {
    let totalCount = null;
    if (wantsCount) {
      const cntRow = await env.CORE_DB.prepare(`SELECT COUNT(*) AS cnt FROM ${tableName} WHERE ${built.whereSql}`)
        .bind(...built.params)
        .first();
      totalCount = Number(cntRow?.cnt || 0);
    }

    if (request.method === 'HEAD') {
      const range = totalCount && totalCount > 0 ? `0-${totalCount - 1}/${totalCount}` : `*/${totalCount ?? 0}`;
      return postgrestResponse(null, 200, corsHeaders, { 'Content-Range': range });
    }

    const sql = `SELECT ${cols.join(', ')} FROM ${tableName} WHERE ${built.whereSql} ${orderSql} LIMIT ? OFFSET ?`;
    const res = await env.CORE_DB.prepare(sql).bind(...built.params, limit, offset).all();
    const rawRows = Array.isArray(res?.results) ? res.results : [];
    const rows = rawRows.map((r) => hydrateRowForPostgrest(schema, r));

    const extraHeaders = {};
    if (wantsCount) {
      const end = rows.length > 0 ? offset + rows.length - 1 : 0;
      extraHeaders['Content-Range'] = rows.length > 0 ? `${offset}-${end}/${totalCount}` : `*/${totalCount}`;
    }

    if (wantsObject) {
      if (rows.length !== 1) {
        return postgrestResponse(
          {
            code: 'PGRST116',
            details: `The result contains ${rows.length} rows`,
            hint: null,
            message: 'JSON object requested, multiple (or no) rows returned',
          },
          406,
          corsHeaders,
          extraHeaders
        );
      }
      return postgrestResponse(rows[0], 200, corsHeaders, extraHeaders);
    }

    return postgrestResponse(rows, 200, corsHeaders, extraHeaders);
  } catch (err) {
    console.error(JSON.stringify({ event: 'core_table_get_error', tableName, shop: claims?.shop_id, msg: String(err?.message || err) }));
    return postgrestResponse({ message: `Core D1 ${tableName} read failed` }, 500, corsHeaders);
  }
}

export async function handleCoreTableMirror(tableName, request, env, corsHeaders, claims) {
  const schema = CORE_REST_TABLES[tableName];
  if (!schema) {
    return postgrestResponse({ ok: false, error: `Unknown core table: ${tableName}` }, 404, corsHeaders);
  }
  if (!env.CORE_DB) {
    return postgrestResponse({ ok: false, error: 'CORE_DB not configured' }, 503, corsHeaders);
  }
  let body;
  try {
    body = await request.json();
  } catch {
    return postgrestResponse({ ok: false, error: 'Invalid JSON body' }, 400, corsHeaders);
  }

  const op = String(body?.op || '').trim().toLowerCase();
  const nowIso = new Date().toISOString();
  const isPrimary = isPrimaryRole(claims);
  const callerShop = normalizeShopSlug(claims?.shop_id);
  const colSet = new Set(schema.columns);

  try {
    if (op === 'upsert') {
      const rows = Array.isArray(body?.rows) ? body.rows : [];
      if (rows.length === 0) return postgrestResponse({ ok: true, count: 0 }, 200, corsHeaders);
      const stmts = [];
      const colList = schema.columns.join(', ');
      const placeholders = schema.columns.map(() => '?').join(', ');

      const scope = buildShopScopeClause(tableName, schema, claims, false);
      const metaOnlyKeys = new Set([schema.pk, ...(schema.shopCol ? [schema.shopCol] : []), 'updated_at']);

      for (const r of rows.slice(0, 100)) {
        const pkVal = String(r?.[schema.pk] || '').trim();
        if (!pkVal) continue;
        // Enforce tenant ownership for non-primary callers
        if (!isPrimary && tableName === 'storefront_settings') {
          if (normalizeShopSlug(pkVal) !== callerShop) continue;
        }
        // Guard against partial-select rows (e.g. `{ id, updated_at }` from legacy PWA `.select('id, updated_at')`):
        // NEVER run `INSERT OR REPLACE` with only metadata columns, or every other column in D1 would be wiped to NULL!
        const presentKeys = Object.keys(r || {}).filter((k) => colSet.has(k));
        const hasBusinessCol = presentKeys.some((k) => !metaOnlyKeys.has(k));
        if (!hasBusinessCol) {
          const updClauses = [];
          const updParams = [];
          for (const col of presentKeys) {
            if (col === schema.pk) continue;
            if (col === schema.shopCol && !isPrimary) continue;
            updClauses.push(`${col} = ?`);
            updParams.push(serializeValueForSqlite(schema, col, r[col]));
          }
          if (updClauses.length > 0) {
            stmts.push(
              env.CORE_DB.prepare(
                `UPDATE ${tableName} SET ${updClauses.join(', ')} WHERE ${schema.pk} = ? AND ${scope.sql}`
              ).bind(...updParams, pkVal, ...scope.params)
            );
          }
          continue;
        }
        const values = schema.columns.map((col) => {
          if (col === schema.shopCol) {
            return isPrimary ? (r[col] ? String(r[col]).trim() : callerShop) : callerShop;
          }
          if (col === 'updated_at' && !r[col]) return nowIso;
          if (col === 'created_at' && !r[col]) return nowIso;
          return serializeValueForSqlite(schema, col, r[col]);
        });
        stmts.push(
          env.CORE_DB.prepare(`INSERT OR REPLACE INTO ${tableName} (${colList}) VALUES (${placeholders})`).bind(...values)
        );
      }
      if (stmts.length > 0) {
        await env.CORE_DB.batch(stmts);
        await publishShopRealtimeEvent(env, callerShop, {
          table: tableName,
          eventType: 'UPSERT',
          count: stmts.length,
        });
      }
      return postgrestResponse({ ok: true, count: stmts.length }, 200, corsHeaders);
    }

    if (op === 'update') {
      const queryStr = String(body?.query || '');
      const patch = body?.patch && typeof body.patch === 'object' ? body.patch : null;
      if (!patch) return postgrestResponse({ ok: false, error: 'Missing patch' }, 400, corsHeaders);

      const searchParams = new URLSearchParams(queryStr.startsWith('?') ? queryStr.slice(1) : queryStr);
      const built = buildWhereFromSearchParams(tableName, schema, searchParams, claims, false);
      if (built.unsupported) {
        return postgrestResponse({ ok: false, error: built.reason }, 400, corsHeaders);
      }

      const setClauses = [];
      const setParams = [];
      for (const [col, val] of Object.entries(patch)) {
        if (!colSet.has(col) || col === schema.pk) continue;
        if (col === schema.shopCol && !isPrimary) continue;
        setClauses.push(`${col} = ?`);
        setParams.push(serializeValueForSqlite(schema, col, val));
      }
      // Do NOT fabricate `updated_at = nowIso` here when the Supabase PATCH did not change `updated_at`:
      // diverging D1's `updated_at` from Supabase breaks optimistic concurrency checks on OrderForm edits.
      if (setClauses.length === 0) return postgrestResponse({ ok: true, changes: 0 }, 200, corsHeaders);

      const res = await env.CORE_DB.prepare(`UPDATE ${tableName} SET ${setClauses.join(', ')} WHERE ${built.whereSql}`)
        .bind(...setParams, ...built.params)
        .run();
      await publishShopRealtimeEvent(env, callerShop, {
        table: tableName,
        eventType: 'UPDATE',
        changes: Number(res?.meta?.changes || 0),
      });
      return postgrestResponse({ ok: true, changes: Number(res?.meta?.changes || 0) }, 200, corsHeaders);
    }

    if (op === 'delete') {
      const queryStr = String(body?.query || '');
      const searchParams = new URLSearchParams(queryStr.startsWith('?') ? queryStr.slice(1) : queryStr);
      const built = buildWhereFromSearchParams(tableName, schema, searchParams, claims, false);
      if (built.unsupported) {
        return postgrestResponse({ ok: false, error: built.reason }, 400, corsHeaders);
      }
      if (built.params.length === 0 && !queryStr.includes('=')) {
        return postgrestResponse({ ok: false, error: 'Refusing unfiltered delete' }, 400, corsHeaders);
      }
      const res = await env.CORE_DB.prepare(`DELETE FROM ${tableName} WHERE ${built.whereSql}`)
        .bind(...built.params)
        .run();
      await publishShopRealtimeEvent(env, callerShop, {
        table: tableName,
        eventType: 'DELETE',
        changes: Number(res?.meta?.changes || 0),
      });
      return postgrestResponse({ ok: true, changes: Number(res?.meta?.changes || 0) }, 200, corsHeaders);
    }

    return postgrestResponse({ ok: false, error: 'Unsupported mirror operation' }, 400, corsHeaders);
  } catch (err) {
    console.error(JSON.stringify({ event: 'core_table_mirror_error', tableName, op, shop: claims?.shop_id, msg: String(err?.message || err) }));
    return postgrestResponse({ ok: false, error: `Core D1 ${tableName} mirror failed` }, 500, corsHeaders);
  }
}

// ── Phase 4: Public Read-Only RPCs on Cloudflare D1 ─────────────────────────

/**
 * Exact Cloudflare D1 equivalent of `public.get_public_stock_catalog(p_shop_id)`
 * Never exposes `cost_price`!
 */
export async function handlePublicStockCatalogRpc(request, env, corsHeaders) {
  if (!env.CORE_DB) {
    return postgrestResponse({ message: 'CORE_DB not configured' }, 503, corsHeaders);
  }
  let body = {};
  try {
    body = (await request.json()) || {};
  } catch {}

  const targetShop = normalizeShopSlug(body?.p_shop_id || 'namfon');
  try {
    if (targetShop !== 'namfon') {
      const acct = await env.CORE_DB.prepare(
        'SELECT allow_stock_catalog FROM shop_accounts WHERE shop_slug = ? LIMIT 1'
      )
        .bind(targetShop)
        .first();
      if (!acct || !acct.allow_stock_catalog) {
        return postgrestResponse([], 200, corsHeaders);
      }
    }

    const res = await env.CORE_DB.prepare(
      'SELECT id, shop_id, item_name, selling_price, image_url, quantity, notes FROM stocks ORDER BY id ASC'
    ).all();
    const rows = Array.isArray(res?.results) ? res.results : [];

    const out = [];
    for (const s of rows) {
      const noteStr = String(s.notes || '');
      const shopTagMatch = noteStr.match(/\[SHOP:([a-z0-9_-]+)\]/i);
      const rawResolved = String(s.shop_id || '').trim() || (shopTagMatch ? shopTagMatch[1] : '') || 'namfon';
      const resolvedShop = normalizeShopSlug(rawResolved);
      if (resolvedShop !== targetShop) continue;

      const ordering = noteStr.startsWith('#ORDERING#');
      const catMatch = noteStr.match(/^#(?:ORDERING|INSTOCK)# \[CAT:([^\]]{1,48})\]/);
      out.push({
        id: s.id,
        item_name: s.item_name,
        selling_price: Number(s.selling_price || 0),
        image_url: s.image_url || null,
        quantity: Number(s.quantity || 0),
        shop: resolvedShop,
        ordering,
        category: catMatch ? catMatch[1] : '',
      });
    }

    return postgrestResponse(out, 200, corsHeaders);
  } catch (err) {
    console.error(JSON.stringify({ event: 'core_rpc_stock_catalog_error', targetShop, msg: String(err?.message || err) }));
    return postgrestResponse({ message: 'Stock catalog RPC failed' }, 500, corsHeaders);
  }
}

/**
 * Exact Cloudflare D1 equivalent of `public.get_public_shop_profile(p_shop_id)`
 * Uses `shop_accounts.phone` authoritatively and never leaks primary admin phone to sub-shops.
 */
export async function handlePublicShopProfileRpc(request, env, corsHeaders) {
  if (!env.CORE_DB) {
    return postgrestResponse({ message: 'CORE_DB not configured' }, 503, corsHeaders);
  }
  let body = {};
  try {
    body = (await request.json()) || {};
  } catch {}

  const slug = normalizeShopSlug(body?.p_shop_id || 'namfon');
  const isNamfon = slug === 'namfon';

  try {
    const [acct, prof, notePrimary, noteNamfonAlt] = await Promise.all([
      env.CORE_DB.prepare('SELECT shop_name, phone, allow_storefront, allow_stock_catalog FROM shop_accounts WHERE shop_slug = ? LIMIT 1')
        .bind(slug)
        .first(),
      env.CORE_DB.prepare('SELECT shop_name, shop_phone, shop_logo, allow_storefront, allow_stock_catalog, transport_phones FROM public_shop_profiles WHERE shop_id = ? LIMIT 1')
        .bind(slug)
        .first(),
      env.CORE_DB.prepare('SELECT content FROM notes WHERE title = ? LIMIT 1')
        .bind(isNamfon ? '___SYSTEM_SETTINGS___' : `___SYSTEM_SETTINGS_${slug}___`)
        .first(),
      isNamfon
        ? env.CORE_DB.prepare("SELECT content FROM notes WHERE title = '___SYSTEM_SETTINGS_namfon___' LIMIT 1").first()
        : Promise.resolve(null),
    ]);

    let shopName = '';
    let shopPhone = '';
    let acctPhone = '';
    let shopLogo = '';
    let bcelQr = '';
    let bcelName = '';
    let bcelNum = '';
    let bankAccounts = [];
    const normalizeWorkerTransportPhones = (tp) => {
      const validKeys = new Set(['anousith', 'hal', 'mixay', 'jt', 'unitel']);
      const rawEnabled = Array.isArray(tp?.enabled)
        ? Array.from(new Set(tp.enabled.map((k) => String(k || '').trim().toLowerCase()).filter((k) => validKeys.has(k))))
        : [];
      const cleanRules = {};
      if (tp?.paymentRules && typeof tp.paymentRules === 'object' && !Array.isArray(tp.paymentRules)) {
        for (const k of validKeys) {
          const entry = tp.paymentRules[k];
          if (!entry || typeof entry !== 'object') continue;
          const mode = String(entry.mode || '').trim().toLowerCase();
          if (mode === 'full') {
            cleanRules[k] = { mode: 'full' };
          } else if (mode === 'deposit') {
            const amt = Math.round(Number(entry.depositAmount) || 0);
            cleanRules[k] = { mode: 'deposit', depositAmount: amt > 0 ? Math.min(amt, 50000000) : 0 };
          }
        }
      }
      return {
        anousith: String(tp?.anousith || '').trim(),
        hal: String(tp?.hal || '').trim(),
        mixay: String(tp?.mixay || '').trim(),
        jt: String(tp?.jt || '').trim(),
        unitel: String(tp?.unitel || '').trim(),
        enabled: rawEnabled.length > 0 ? rawEnabled : ['anousith', 'hal'],
        ...(Object.keys(cleanRules).length > 0 ? { paymentRules: cleanRules } : {}),
      };
    };
    let transportPhones = normalizeWorkerTransportPhones(null);
    let allowSf = isNamfon;
    let allowStockCatalog = isNamfon;
    const DEFAULT_WA_GREETING = 'ສະບາຍດີ ຕ້ອງການສອບຖາມ / ສັ່ງຊື້ສິນຄ້າ 🛍️';
    const DEFAULT_WA_RESP_TIME = 'ຕອບໄວ 5 ນາທີ';
    const DEFAULT_FB_RESP_TIME = 'ຕອບໃນ 15-30 ນາທີ';
    const ALLOWED_THEMES = new Set(['cream', 'rose', 'minimal', 'dark']);
    let contactLinks = {
      bio: '',
      phone: '',
      whatsapp: '',
      whatsappMessage: DEFAULT_WA_GREETING,
      whatsappResponseTime: DEFAULT_WA_RESP_TIME,
      facebook: '',
      facebookResponseTime: DEFAULT_FB_RESP_TIME,
      instagram: '',
      instagramResponseTime: '',
      tiktok: '',
      tiktokResponseTime: '',
      location: '',
      responseTime: '',
      theme: 'cream',
      showStorefront: true,
      showStockCatalog: true,
    };

    if (acct) {
      if (String(acct.shop_name || '').trim()) shopName = String(acct.shop_name).trim();
      acctPhone = String(acct.phone || '').trim();
      if (acctPhone) shopPhone = acctPhone;
      allowSf = acct.allow_storefront !== null && acct.allow_storefront !== undefined ? Boolean(acct.allow_storefront) : isNamfon;
      allowStockCatalog = acct.allow_stock_catalog !== null && acct.allow_stock_catalog !== undefined ? Boolean(acct.allow_stock_catalog) : isNamfon;
    }

    if (prof) {
      if (String(prof.shop_name || '').trim()) shopName = String(prof.shop_name).trim();
      if (!acctPhone && String(prof.shop_phone || '').trim()) {
        const digits = String(prof.shop_phone).replace(/\D/g, '');
        if (isNamfon || !PRIMARY_ADMIN_DIGITS.has(digits)) {
          shopPhone = String(prof.shop_phone).trim();
        }
      }
      if (String(prof.shop_logo || '').trim()) shopLogo = String(prof.shop_logo).trim();
      if (prof.allow_storefront !== null && prof.allow_storefront !== undefined) {
        allowSf = Boolean(prof.allow_storefront);
      }
      if (prof.allow_stock_catalog !== null && prof.allow_stock_catalog !== undefined) {
        allowStockCatalog = Boolean(prof.allow_stock_catalog);
      }
      if (prof.transport_phones) {
        try {
          const tp = typeof prof.transport_phones === 'string' ? JSON.parse(prof.transport_phones) : prof.transport_phones;
          if (tp && typeof tp === 'object') {
            transportPhones = normalizeWorkerTransportPhones(tp);
          }
        } catch {}
      }
    }

    const parseNoteObj = (raw) => {
      const str = String(raw?.content || '').trim();
      if (!str.startsWith('{')) return null;
      try {
        const parsed = JSON.parse(str);
        return parsed && typeof parsed === 'object' ? parsed : null;
      } catch {
        return null;
      }
    };
    const primaryObj = parseNoteObj(notePrimary);
    const altObj = parseNoteObj(noteNamfonAlt);
    let s = null;
    if (primaryObj && altObj) {
      const pTs = Date.parse(String(primaryObj.updatedAt || '')) || 0;
      const aTs = Date.parse(String(altObj.updatedAt || '')) || 0;
      s = aTs > pTs ? { ...primaryObj, ...altObj } : { ...altObj, ...primaryObj };
      if (!s.contactLinks && altObj.contactLinks) s.contactLinks = altObj.contactLinks;
    } else {
      s = primaryObj || altObj;
    }
    if (s) {
      if (String(s?.shopName || '').trim()) shopName = String(s.shopName).trim();
      if (!acctPhone && String(s?.shopPhone || '').trim()) {
        const digits = String(s.shopPhone).replace(/\D/g, '');
        if (isNamfon || !PRIMARY_ADMIN_DIGITS.has(digits)) {
          shopPhone = String(s.shopPhone).trim();
        }
      }
      if (String(s?.shopLogo || '').trim()) shopLogo = String(s.shopLogo).trim();
      if (String(s?.bcelQrImage || '').trim()) bcelQr = String(s.bcelQrImage).trim();
      if (String(s?.bcelAccountName || '').trim()) bcelName = String(s.bcelAccountName).trim();
      if (String(s?.bcelAccountNumber || '').trim()) bcelNum = String(s.bcelAccountNumber).trim();
      if (Array.isArray(s?.bankAccounts)) {
        bankAccounts = s.bankAccounts
          .filter((b) => b && typeof b === 'object')
          .slice(0, 5)
          .map((b, idx) => ({
            id: String(b.id || `bank-${idx + 1}`).trim().slice(0, 40),
            bankName: String(b.bankName || (idx === 0 ? 'BCEL One' : `ທະນາຄານ ${idx + 1}`)).trim().slice(0, 50),
            accountName: String(b.accountName || '').trim().slice(0, 100),
            accountNumber: String(b.accountNumber || '').trim().slice(0, 60),
            qrImage: String(b.qrImage || '').trim().slice(0, 500),
          }))
          .filter((b) => b.qrImage || b.accountNumber || b.accountName);
      }
      if (s?.transportPhones && typeof s.transportPhones === 'object') {
        transportPhones = normalizeWorkerTransportPhones(s.transportPhones);
      }
      if (s?.contactLinks && typeof s.contactLinks === 'object') {
        const cl = s.contactLinks;
        const hasKey = (k) => Object.prototype.hasOwnProperty.call(cl, k) && cl[k] !== undefined && cl[k] !== null;
        const rawTheme = String(cl.theme || '').trim().toLowerCase();
        contactLinks = {
          bio: String(cl.bio || '').trim().slice(0, 180),
          phone: String(cl.phone || '').trim().slice(0, 40),
          whatsapp: String(cl.whatsapp || '').trim().slice(0, 160),
          whatsappMessage: hasKey('whatsappMessage') ? String(cl.whatsappMessage || '').trim().slice(0, 300) : DEFAULT_WA_GREETING,
          whatsappResponseTime: hasKey('whatsappResponseTime') ? String(cl.whatsappResponseTime || '').trim().slice(0, 60) : DEFAULT_WA_RESP_TIME,
          facebook: String(cl.facebook || '').trim().slice(0, 240),
          facebookResponseTime: hasKey('facebookResponseTime') ? String(cl.facebookResponseTime || '').trim().slice(0, 60) : DEFAULT_FB_RESP_TIME,
          instagram: String(cl.instagram || '').trim().slice(0, 160),
          instagramResponseTime: String(cl.instagramResponseTime || '').trim().slice(0, 60),
          tiktok: String(cl.tiktok || '').trim().slice(0, 160),
          tiktokResponseTime: String(cl.tiktokResponseTime || '').trim().slice(0, 60),
          location: String(cl.location || '').trim().slice(0, 140),
          responseTime: hasKey('responseTime') ? String(cl.responseTime || '').trim().slice(0, 80) : '',
          theme: ALLOWED_THEMES.has(rawTheme) ? rawTheme : 'cream',
          showStorefront: cl.showStorefront !== false,
          showStockCatalog: cl.showStockCatalog !== false,
        };
      }
    }

    if (!isNamfon) {
      const digits = shopPhone.replace(/\D/g, '');
      if (!digits || PRIMARY_ADMIN_DIGITS.has(digits)) {
        shopPhone = acctPhone || '';
      }
    }

    return postgrestResponse(
      {
        shopSlug: slug,
        shopName: shopName || (isNamfon ? 'ຮ້ານ ນໍ້າຝົນ' : 'PreOrder'),
        shopPhone: shopPhone || '',
        shopLogo: shopLogo || '',
        allowStorefront: isNamfon ? true : allowSf,
        allowStockCatalog: isNamfon ? true : allowStockCatalog,
        bcelQrImage: bcelQr || '',
        bcelAccountName: bcelName || '',
        bcelAccountNumber: bcelNum || '',
        bankAccounts,
        transportPhones,
        contactLinks,
      },
      200,
      corsHeaders
    );
  } catch (err) {
    console.error(JSON.stringify({ event: 'core_rpc_shop_profile_error', slug, msg: String(err?.message || err) }));
    return postgrestResponse({ message: 'Shop profile RPC failed' }, 500, corsHeaders);
  }
}

// ── Phase 7: Public Customer Order RPCs (/shipping, /order-items) & Checkout Mirror ─

const LOCKED_PUBLIC_ORDER_STATUSES = new Set([
  'ຍົກເລີກອໍເດີ',
  'ສົ່ງບິນແລ້ວ',
  'ສົ່ງເຄື່ອງແລ້ວ',
  'ສົ່ງເຄື່ອງໃຫ້ລູກຄ້າແລ້ວ',
  'ໄດ້ຮັບເງິນແລ້ວ',
  'ປິດບິນແລ້ວ',
]);

function timingSafeEqualBasic(a, b) {
  const sA = String(a || '');
  const sB = String(b || '');
  const maxLen = Math.max(sA.length, sB.length);
  let diff = sA.length ^ sB.length;
  for (let i = 0; i < maxLen; i++) {
    diff |= (i < sA.length ? sA.charCodeAt(i) : 0) ^ (i < sB.length ? sB.charCodeAt(i) : 0);
  }
  return diff === 0;
}

function sanitizePublicOrderRow(row, includePublicToken = false) {
  if (!row) return null;
  let parsedItems = [];
  if (Array.isArray(row.items)) {
    parsedItems = row.items;
  } else if (typeof row.items === 'string' && row.items.trim()) {
    try {
      const p = JSON.parse(row.items);
      if (Array.isArray(p)) parsedItems = p;
    } catch {}
  }
  const cleanItems = parsedItems.map((it) => {
    if (!it || typeof it !== 'object') return it;
    const copy = { ...it };
    delete copy.cost;
    delete copy._cost_by;
    delete copy.stockId;
    delete copy.wholesalePrice;
    return copy;
  });

  return {
    id: String(row.id),
    shop_id: row.shop_id ?? null,
    // Security: NEVER leak public_token to callers who did not already prove knowledge of the token/short-code!
    ...(includePublicToken ? { public_token: row.public_token ?? null } : {}),
    customer_name: row.customer_name ?? null,
    customer_phone: row.customer_phone ?? null,
    phone: row.phone ?? null,
    transport: row.transport ?? null,
    village: row.village ?? null,
    district: row.district ?? null,
    province: row.province ?? null,
    image_url: row.image_url ?? null,
    items: cleanItems,
    total_sales: row.total_sales !== null && row.total_sales !== undefined ? Number(row.total_sales) : null,
    price: row.price !== null && row.price !== undefined ? Number(row.price) : null,
    deposit: row.deposit !== null && row.deposit !== undefined ? Number(row.deposit) : null,
    transfer_amount: row.transfer_amount !== null && row.transfer_amount !== undefined ? Number(row.transfer_amount) : null,
    payment_method: row.payment_method ?? null,
    shipping_fee: row.shipping_fee !== null && row.shipping_fee !== undefined ? Number(row.shipping_fee) : null,
    status: row.status ?? null,
    notes: row.notes ?? null,
    order_date: row.order_date ?? null,
    ordered_by: row.ordered_by ?? null,
    created_at: row.created_at ?? null,
  };
}

export async function handlePublicOrderRpc(fnName, request, env, corsHeaders) {
  if (!env.CORE_DB) {
    return postgrestResponse({ message: 'CORE_DB not configured' }, 503, corsHeaders);
  }
  let body = {};
  try {
    body = (await request.json()) || {};
  } catch {}

  try {
    let row = null;
    let includeToken = false;
    if (fnName === 'get_public_order') {
      const orderId = String(body?.p_order_id || '').trim();
      const token = String(body?.p_token || '').trim();
      if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(orderId)) {
        return postgrestResponse(null, 200, corsHeaders);
      }
      const found = await env.CORE_DB.prepare(
        `SELECT id, shop_id, public_token, customer_name, customer_phone, phone, transport, village, district, province,
                image_url, items, total_sales, price, deposit, transfer_amount, payment_method,
                shipping_fee, status, notes, order_date, ordered_by, created_at
         FROM orders WHERE id = ? LIMIT 1`
      )
        .bind(orderId)
        .first();
      if (!found) {
        return postgrestResponse(null, 200, corsHeaders);
      }
      if (token && found.public_token && !timingSafeEqualBasic(token, found.public_token)) {
        return postgrestResponse(null, 200, corsHeaders);
      }
      includeToken = Boolean(token && found.public_token && timingSafeEqualBasic(token, found.public_token));
      row = found;
    } else if (fnName === 'get_public_order_by_code') {
      const prefix = String(body?.p_hex_prefix || '').trim().toLowerCase();
      if (!/^[0-9a-f]{14}$/.test(prefix)) {
        return postgrestResponse(null, 200, corsHeaders);
      }
      const res = await env.CORE_DB.prepare(
        `SELECT id, shop_id, public_token, customer_name, customer_phone, phone, transport, village, district, province,
                image_url, items, total_sales, price, deposit, transfer_amount, payment_method,
                shipping_fee, status, notes, order_date, ordered_by, created_at
         FROM orders
         WHERE public_token IS NOT NULL AND LOWER(SUBSTR(public_token, 1, 14)) = ?
         LIMIT 2`
      )
        .bind(prefix)
        .all();
      const matches = Array.isArray(res?.results) ? res.results : [];
      if (matches.length !== 1) {
        return postgrestResponse(null, 200, corsHeaders);
      }
      includeToken = true; // Caller already proved knowledge of the 56-bit secret short code
      row = matches[0];
    }

    return postgrestResponse(sanitizePublicOrderRow(row, includeToken), 200, corsHeaders);
  } catch (err) {
    console.error(JSON.stringify({ event: 'core_rpc_public_order_error', fnName, msg: String(err?.message || err) }));
    return postgrestResponse({ message: 'Public order RPC failed' }, 500, corsHeaders);
  }
}

export async function handlePublicOrderMirror(request, env, corsHeaders) {
  if (!env.CORE_DB) {
    return postgrestResponse({ ok: false, error: 'CORE_DB not configured' }, 503, corsHeaders);
  }
  const contentLen = Number(request.headers.get('Content-Length') || 0);
  if (Number.isFinite(contentLen) && contentLen > 128 * 1024) {
    return postgrestResponse({ ok: false, error: 'Payload too large' }, 413, corsHeaders);
  }
  let body;
  try {
    body = await request.json();
  } catch {
    return postgrestResponse({ ok: false, error: 'Invalid JSON body' }, 400, corsHeaders);
  }

  const orderId = String(body?.orderId || '').trim();
  const token = String(body?.token || '').trim();
  const patch = body?.patch && typeof body.patch === 'object' ? body.patch : null;
  if (!orderId || !patch || !token) {
    return postgrestResponse({ ok: false, error: 'Missing orderId, token, or patch' }, 400, corsHeaders);
  }

  try {
    const existing = await env.CORE_DB.prepare(
      'SELECT id, shop_id, status, public_token FROM orders WHERE id = ? LIMIT 1'
    )
      .bind(orderId)
      .first();
    if (!existing) {
      return postgrestResponse({ ok: false, error: 'Order not found' }, 404, corsHeaders);
    }
    // Security: ALWAYS require a non-empty stored public_token and timing-safe match (never bypass if null!)
    if (!existing.public_token || !timingSafeEqualBasic(token, existing.public_token)) {
      return postgrestResponse({ ok: false, error: 'Invalid order token' }, 403, corsHeaders);
    }
    if (LOCKED_PUBLIC_ORDER_STATUSES.has(String(existing.status || '').trim())) {
      return postgrestResponse({ ok: false, error: 'Order is locked' }, 403, corsHeaders);
    }

    const ALLOWED_PUBLIC_STATUS_PROMOTION = 'ກຽມສົ່ງເຄື່ອງ';
    const allowedTextCols = new Set(['transport', 'village', 'district', 'province', 'customer_phone']);
    const setClauses = [];
    const setParams = [];
    const nowIso = new Date().toISOString();

    for (const col of allowedTextCols) {
      if (Object.prototype.hasOwnProperty.call(patch, col) && patch[col] !== undefined) {
        setClauses.push(`${col} = ?`);
        setParams.push(patch[col] === null ? null : String(patch[col]).trim().slice(0, 300));
      }
    }
    if (Object.prototype.hasOwnProperty.call(patch, 'notes') && patch.notes !== undefined) {
      setClauses.push('notes = ?');
      setParams.push(patch.notes === null ? null : String(patch.notes).slice(0, 4000));
    }
    if (Object.prototype.hasOwnProperty.call(patch, 'status') && patch.status !== undefined) {
      const reqStatus = String(patch.status || '').trim();
      // Public customer links may ONLY promote status to 'ກຽມສົ່ງເຄື່ອງ' (never paid/delivered/cancelled!)
      if (reqStatus && reqStatus !== ALLOWED_PUBLIC_STATUS_PROMOTION) {
        return postgrestResponse({ ok: false, error: 'Forbidden status transition' }, 403, corsHeaders);
      }
      if (reqStatus === ALLOWED_PUBLIC_STATUS_PROMOTION) {
        setClauses.push('status = ?');
        setParams.push(ALLOWED_PUBLIC_STATUS_PROMOTION);
      }
    }
    if (Object.prototype.hasOwnProperty.call(patch, 'items') && patch.items !== undefined) {
      let arr = patch.items;
      if (typeof arr === 'string') {
        try { arr = JSON.parse(arr); } catch { return postgrestResponse({ ok: false, error: 'Invalid items JSON' }, 400, corsHeaders); }
      }
      if (!Array.isArray(arr) || arr.length > 50) {
        return postgrestResponse({ ok: false, error: 'Invalid items array' }, 400, corsHeaders);
      }
      const serialized = JSON.stringify(arr);
      if (serialized.length > 64 * 1024) {
        return postgrestResponse({ ok: false, error: 'Items payload too large' }, 413, corsHeaders);
      }
      setClauses.push('items = ?');
      setParams.push(serialized);
    }

    if (setClauses.length === 0) {
      return postgrestResponse({ ok: true, id: orderId, unchanged: true }, 200, corsHeaders);
    }

    const nextUpdatedAt =
      typeof patch.updated_at === 'string' && patch.updated_at.trim()
        ? patch.updated_at.trim().slice(0, 64)
        : nowIso;
    setClauses.push('updated_at = ?');
    setParams.push(nextUpdatedAt);

    await env.CORE_DB.prepare(`UPDATE orders SET ${setClauses.join(', ')} WHERE id = ?`)
      .bind(...setParams, orderId)
      .run();

    const shopId = normalizeShopSlug(existing.shop_id || 'namfon');
    await publishShopRealtimeEvent(env, shopId, {
      table: 'orders',
      eventType: 'UPDATE',
      recordId: orderId,
    });
    return postgrestResponse({ ok: true, id: orderId, shop_id: shopId }, 200, corsHeaders);
  } catch (err) {
    console.error(JSON.stringify({ event: 'core_public_order_mirror_error', orderId, msg: String(err?.message || err) }));
    return postgrestResponse({ ok: false, error: 'Public order mirror failed' }, 500, corsHeaders);
  }
}

export async function handlePublicStorefrontOrderMirror(request, env, corsHeaders) {
  if (!env.CORE_DB) {
    return postgrestResponse({ ok: false, error: 'CORE_DB not configured' }, 503, corsHeaders);
  }
  const contentLen = Number(request.headers.get('Content-Length') || 0);
  if (Number.isFinite(contentLen) && contentLen > 128 * 1024) {
    return postgrestResponse({ ok: false, error: 'Payload too large' }, 413, corsHeaders);
  }
  let body;
  try {
    body = await request.json();
  } catch {
    return postgrestResponse({ ok: false, error: 'Invalid JSON body' }, 400, corsHeaders);
  }

  const row = body?.row && typeof body.row === 'object' ? body.row : null;
  const id = String(row?.id || '').trim();
  if (!id || !/^[A-Za-z0-9_-]{6,80}$/.test(id)) {
    return postgrestResponse({ ok: false, error: 'Missing valid storefront order id' }, 400, corsHeaders);
  }
  const customerName = String(row?.customer_name || '').trim();
  const customerPhone = String(row?.customer_phone || '').trim();
  const items = Array.isArray(row?.items) ? row.items : null;
  const totalAmount = Number(row?.total_amount ?? 0);
  if (
    !customerName || customerName.length > 120 ||
    !customerPhone || customerPhone.length > 40 ||
    !items || items.length === 0 || items.length > 50 ||
    !Number.isFinite(totalAmount) || totalAmount < 0
  ) {
    return postgrestResponse({ ok: false, error: 'Invalid storefront order payload' }, 400, corsHeaders);
  }

  const schema = CORE_REST_TABLES.storefront_orders;
  const shopId = normalizeShopSlug(row.shop_id || 'namfon');
  const nowIso = new Date().toISOString();

  try {
    // Verify target shop actually exists (prevents phantom shop pollution)
    if (shopId !== 'namfon') {
      const shopExists = await env.CORE_DB.prepare('SELECT shop_slug FROM shop_accounts WHERE shop_slug = ? LIMIT 1')
        .bind(shopId)
        .first();
      if (!shopExists) {
        return postgrestResponse({ ok: false, error: 'Shop not found' }, 404, corsHeaders);
      }
    }

    // Only insert new storefront orders publicly (never overwrite an existing order)
    const existing = await env.CORE_DB.prepare('SELECT id FROM storefront_orders WHERE id = ? LIMIT 1')
      .bind(id)
      .first();
    if (existing) {
      return postgrestResponse({ ok: true, id, skipped: true }, 200, corsHeaders);
    }

    const colList = schema.columns.join(', ');
    const placeholders = schema.columns.map(() => '?').join(', ');
    const values = schema.columns.map((col) => {
      if (col === 'shop_id') return shopId;
      // Security: public checkout MUST always start in 'pending' status (never forged as paid/completed!)
      if (col === 'status') return 'pending';
      if (col === 'created_at' && !row[col]) return nowIso;
      if (col === 'updated_at' && !row[col]) return nowIso;
      return serializeValueForSqlite(schema, col, row[col]);
    });

    await env.CORE_DB.prepare(`INSERT INTO storefront_orders (${colList}) VALUES (${placeholders})`)
      .bind(...values)
      .run();

    await publishShopRealtimeEvent(env, shopId, {
      table: 'storefront_orders',
      eventType: 'INSERT',
      recordId: id,
    });
    return postgrestResponse({ ok: true, id, shop_id: shopId }, 200, corsHeaders);
  } catch (err) {
    console.error(JSON.stringify({ event: 'core_public_sf_order_mirror_error', id, msg: String(err?.message || err) }));
    return postgrestResponse({ ok: false, error: 'Public storefront order mirror failed' }, 500, corsHeaders);
  }
}

// Backwards-compatible exports for existing imports/tests
export function handleCoreNotesGet(request, env, corsHeaders, claims) {
  return handleCoreTableGet('notes', request, env, corsHeaders, claims);
}
export function handleCoreNotesMirror(request, env, corsHeaders, claims) {
  return handleCoreTableMirror('notes', request, env, corsHeaders, claims);
}
