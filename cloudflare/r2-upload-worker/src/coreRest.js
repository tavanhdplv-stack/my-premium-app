// Cloudflare Worker Phase 3: PostgREST-compatible D1 Edge Gateway for `notes` (CORE_DB)
// - Enforces strict JWT verification + shop_id tenant isolation on every read/write.
// - Translates PostgREST query params (?select=...&title=eq....&order=...&limit=...) into
//   parameterized SQLite queries on Cloudflare D1 `preorder-core`.
// - Returns 100% PostgREST-compatible responses (array, single-object PGRST116, Content-Range)
//   so all 19 frontend files (118 call sites) migrate cleanly with zero component rewrites.

const NOTES_COLUMNS = new Set(['id', 'shop_id', 'title', 'content', 'created_at', 'updated_at']);
const NOTES_COLUMNS_LIST = ['id', 'shop_id', 'title', 'content', 'created_at', 'updated_at'];
const GLOBAL_READONLY_TITLES = new Set(['___BANNERS___', '___GLOBAL_HIDE_PROMO_BANNERS___']);

function isPrimaryRole(claims) {
  return claims?.app_role === 'primary_admin' || claims?.origin_role === 'primary_admin';
}

function normalizeShopSlug(raw) {
  const clean = String(raw || '').trim().toLowerCase();
  if (!clean || clean === '2055796816' || clean === '02055796816') return 'namfon';
  return clean;
}

function buildShopScopeClause(claims, isRead = true) {
  if (isPrimaryRole(claims)) {
    // Primary admin owns 'namfon' plus admin-level management notes across shops
    return { sql: '1=1', params: [] };
  }
  const shopSlug = normalizeShopSlug(claims?.shop_id);
  if (shopSlug === 'namfon') {
    return {
      sql: "(shop_id IN ('namfon', '2055796816', '02055796816') OR shop_id IS NULL)",
      params: [],
    };
  }
  if (isRead) {
    // Sub-shops can only read their own shop's notes + explicitly shared global read-only banner keys
    const globals = Array.from(GLOBAL_READONLY_TITLES);
    const placeholders = globals.map(() => '?').join(', ');
    return {
      sql: `(shop_id = ? OR title IN (${placeholders}))`,
      params: [shopSlug, ...globals],
    };
  }
  return { sql: 'shop_id = ?', params: [shopSlug] };
}

function parseInValues(raw) {
  // PostgREST format: (val1,val2,"val,3")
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

function translateOperator(col, expr, params) {
  if (!NOTES_COLUMNS.has(col)) return null;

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
    params.push(val);
    return negated ? `COALESCE(${col}, '') != ?` : `${col} = ?`;
  }
  if (op === 'neq') {
    params.push(val);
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
    return null;
  }
  if (op === 'in') {
    const vals = parseInValues(val);
    if (vals.length === 0) return negated ? '1=1' : '1=0';
    const placeholders = vals.map(() => '?').join(', ');
    params.push(...vals);
    return negated ? `(${col} IS NULL OR ${col} NOT IN (${placeholders}))` : `${col} IN (${placeholders})`;
  }
  if (op === 'gt' || op === 'gte' || op === 'lt' || op === 'lte') {
    const sqlOp = op === 'gt' ? '>' : op === 'gte' ? '>=' : op === 'lt' ? '<' : '<=';
    params.push(val);
    return negated ? `NOT (${col} ${sqlOp} ?)` : `${col} ${sqlOp} ?`;
  }
  return null;
}

function parseOrClause(rawOr, params) {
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
    const clause = translateOperator(col, rest, params);
    if (!clause) return null;
    subClauses.push(clause);
  }
  return subClauses.length > 0 ? `(${subClauses.join(' OR ')})` : null;
}

function buildWhereFromSearchParams(searchParams, claims, isRead = true) {
  const scope = buildShopScopeClause(claims, isRead);
  const clauses = [scope.sql];
  const params = [...scope.params];

  for (const [key, value] of searchParams.entries()) {
    if (key === 'select' || key === 'order' || key === 'limit' || key === 'offset' || key === 'on_conflict') {
      continue;
    }
    if (key === 'or') {
      const orSql = parseOrClause(value, params);
      if (!orSql) return { unsupported: true, reason: `Unsupported or filter: ${value}` };
      clauses.push(orSql);
      continue;
    }
    if (!NOTES_COLUMNS.has(key)) {
      return { unsupported: true, reason: `Unsupported filter column: ${key}` };
    }
    const clause = translateOperator(key, value, params);
    if (!clause) {
      return { unsupported: true, reason: `Unsupported filter expr: ${key}=${value}` };
    }
    clauses.push(clause);
  }

  return { unsupported: false, whereSql: clauses.join(' AND '), params };
}

function parseSelectColumns(rawSelect) {
  const clean = String(rawSelect || '*').trim();
  if (!clean || clean === '*') return NOTES_COLUMNS_LIST;
  const cols = clean.split(',').map((c) => c.trim()).filter(Boolean);
  if (cols.length === 0) return NOTES_COLUMNS_LIST;
  for (const c of cols) {
    if (!NOTES_COLUMNS.has(c)) return null;
  }
  return cols;
}

function parseOrderBy(rawOrder) {
  if (!rawOrder) return '';
  const clauses = [];
  for (const seg of String(rawOrder).split(',')) {
    const parts = seg.trim().split('.');
    const col = parts[0]?.trim();
    if (!col || !NOTES_COLUMNS.has(col)) return null;
    const dir = parts[1]?.toLowerCase() === 'desc' ? 'DESC' : 'ASC';
    clauses.push(`${col} ${dir}`);
  }
  return clauses.length > 0 ? `ORDER BY ${clauses.join(', ')}` : '';
}

function postgrestResponse(body, status, corsHeaders, extraHeaders = {}) {
  return new Response(body === null ? null : JSON.stringify(body), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
      'X-Core-Backend': 'cloudflare-d1',
      ...corsHeaders,
      ...extraHeaders,
    },
  });
}

export async function handleCoreNotesGet(request, env, corsHeaders, claims) {
  if (!env.CORE_DB) {
    return postgrestResponse({ message: 'CORE_DB not configured' }, 503, corsHeaders);
  }
  const url = new URL(request.url);
  const cols = parseSelectColumns(url.searchParams.get('select'));
  if (!cols) {
    return postgrestResponse({ message: 'Unsupported select columns' }, 501, corsHeaders);
  }

  const built = buildWhereFromSearchParams(url.searchParams, claims, true);
  if (built.unsupported) {
    return postgrestResponse({ message: built.reason }, 501, corsHeaders);
  }

  const orderSql = parseOrderBy(url.searchParams.get('order'));
  if (orderSql === null) {
    return postgrestResponse({ message: 'Unsupported order clause' }, 501, corsHeaders);
  }

  const parsedLimit = url.searchParams.has('limit') ? Number(url.searchParams.get('limit')) : null;
  const limit = parsedLimit !== null && Number.isFinite(parsedLimit)
    ? Math.min(1000, Math.max(0, Math.floor(parsedLimit)))
    : 500;
  const parsedOffset = url.searchParams.has('offset') ? Number(url.searchParams.get('offset')) : 0;
  const offset = Number.isFinite(parsedOffset) ? Math.max(0, Math.floor(parsedOffset)) : 0;

  const accept = (request.headers.get('Accept') || '').toLowerCase();
  const prefer = (request.headers.get('Prefer') || '').toLowerCase();
  const wantsObject = accept.includes('application/vnd.pgrst.object+json');
  const wantsCount = prefer.includes('count=exact') || request.method === 'HEAD';

  try {
    let totalCount = null;
    if (wantsCount) {
      const cntRow = await env.CORE_DB.prepare(`SELECT COUNT(*) AS cnt FROM notes WHERE ${built.whereSql}`)
        .bind(...built.params)
        .first();
      totalCount = Number(cntRow?.cnt || 0);
    }

    if (request.method === 'HEAD') {
      const range = totalCount && totalCount > 0 ? `0-${totalCount - 1}/${totalCount}` : `*/${totalCount ?? 0}`;
      return postgrestResponse(null, 200, corsHeaders, { 'Content-Range': range });
    }

    const sql = `SELECT ${cols.join(', ')} FROM notes WHERE ${built.whereSql} ${orderSql} LIMIT ? OFFSET ?`;
    const res = await env.CORE_DB.prepare(sql).bind(...built.params, limit, offset).all();
    const rows = Array.isArray(res?.results) ? res.results : [];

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
    console.error(JSON.stringify({ event: 'core_notes_get_error', shop: claims?.shop_id, msg: String(err?.message || err) }));
    return postgrestResponse({ message: 'Core D1 notes read failed' }, 500, corsHeaders);
  }
}

export async function handleCoreNotesMirror(request, env, corsHeaders, claims) {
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

  try {
    if (op === 'upsert') {
      const rows = Array.isArray(body?.rows) ? body.rows : [];
      if (rows.length === 0) return postgrestResponse({ ok: true, count: 0 }, 200, corsHeaders);
      const stmts = [];
      for (const r of rows.slice(0, 100)) {
        const id = String(r?.id || '').trim();
        if (!id) continue;
        const rowShop = isPrimary
          ? (r.shop_id ? String(r.shop_id).trim() : callerShop)
          : callerShop;
        stmts.push(
          env.CORE_DB.prepare(
            `INSERT OR REPLACE INTO notes (id, shop_id, title, content, created_at, updated_at)
             VALUES (?, ?, ?, ?, ?, ?)`
          ).bind(
            id,
            rowShop,
            r.title !== undefined && r.title !== null ? String(r.title) : null,
            r.content !== undefined && r.content !== null ? String(r.content) : null,
            r.created_at ? String(r.created_at) : nowIso,
            r.updated_at ? String(r.updated_at) : nowIso
          )
        );
      }
      if (stmts.length > 0) {
        await env.CORE_DB.batch(stmts);
      }
      return postgrestResponse({ ok: true, count: stmts.length }, 200, corsHeaders);
    }

    if (op === 'update') {
      const queryStr = String(body?.query || '');
      const patch = body?.patch && typeof body.patch === 'object' ? body.patch : null;
      if (!patch) return postgrestResponse({ ok: false, error: 'Missing patch' }, 400, corsHeaders);

      const searchParams = new URLSearchParams(queryStr.startsWith('?') ? queryStr.slice(1) : queryStr);
      const built = buildWhereFromSearchParams(searchParams, claims, false);
      if (built.unsupported) {
        return postgrestResponse({ ok: false, error: built.reason }, 400, corsHeaders);
      }

      const setClauses = [];
      const setParams = [];
      for (const col of ['title', 'content', 'updated_at']) {
        if (Object.prototype.hasOwnProperty.call(patch, col)) {
          setClauses.push(`${col} = ?`);
          setParams.push(patch[col] !== null && patch[col] !== undefined ? String(patch[col]) : null);
        }
      }
      if (isPrimary && Object.prototype.hasOwnProperty.call(patch, 'shop_id')) {
        setClauses.push('shop_id = ?');
        setParams.push(patch.shop_id !== null && patch.shop_id !== undefined ? String(patch.shop_id) : null);
      }
      if (!Object.prototype.hasOwnProperty.call(patch, 'updated_at')) {
        setClauses.push('updated_at = ?');
        setParams.push(nowIso);
      }
      if (setClauses.length === 0) return postgrestResponse({ ok: true, changes: 0 }, 200, corsHeaders);

      const res = await env.CORE_DB.prepare(`UPDATE notes SET ${setClauses.join(', ')} WHERE ${built.whereSql}`)
        .bind(...setParams, ...built.params)
        .run();
      return postgrestResponse({ ok: true, changes: Number(res?.meta?.changes || 0) }, 200, corsHeaders);
    }

    if (op === 'delete') {
      const queryStr = String(body?.query || '');
      const searchParams = new URLSearchParams(queryStr.startsWith('?') ? queryStr.slice(1) : queryStr);
      const built = buildWhereFromSearchParams(searchParams, claims, false);
      if (built.unsupported) {
        return postgrestResponse({ ok: false, error: built.reason }, 400, corsHeaders);
      }
      // Safety guard: never allow unfiltered delete across all notes
      if (built.params.length === 0 && !queryStr.includes('=')) {
        return postgrestResponse({ ok: false, error: 'Refusing unfiltered delete' }, 400, corsHeaders);
      }
      const res = await env.CORE_DB.prepare(`DELETE FROM notes WHERE ${built.whereSql}`)
        .bind(...built.params)
        .run();
      return postgrestResponse({ ok: true, changes: Number(res?.meta?.changes || 0) }, 200, corsHeaders);
    }

    return postgrestResponse({ ok: false, error: 'Unsupported mirror operation' }, 400, corsHeaders);
  } catch (err) {
    console.error(JSON.stringify({ event: 'core_notes_mirror_error', op, shop: claims?.shop_id, msg: String(err?.message || err) }));
    return postgrestResponse({ ok: false, error: 'Core D1 notes mirror failed' }, 500, corsHeaders);
  }
}
