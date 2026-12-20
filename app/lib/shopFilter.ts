// app/lib/shopFilter.ts
// Multi-Shop Data Isolation and Tagging Helper

export function getCurrentShopSlug(): string {
  if (typeof window === 'undefined') return 'namfon';
  try {
    const sessionStr = localStorage.getItem('admin_phone_session');
    if (sessionStr) {
      const session = JSON.parse(sessionStr);
      if (session?.shopSlug) return String(session.shopSlug).trim().toLowerCase();
    }
  } catch (e) {}
  const raw = localStorage.getItem('shopSlug');
  return (raw ? String(raw).trim().toLowerCase() : 'namfon') || 'namfon';
}

export function isNamfonAlias(val?: string): boolean {
  if (!val) return false;
  const s = String(val).toLowerCase().replace(/\D/g, '');
  const slug = String(val).toLowerCase().trim();
  return slug === 'namfon' || s === '2055796816' || s === '02055796816';
}

export function canAccessChatRoom(user?: { shopSlug?: string; phone?: string; allowChatRoom?: boolean } | string, phone?: string): boolean {
  if (typeof user === 'object' && user !== null) {
    if (user.allowChatRoom === true) return true;
    if (isNamfonAlias(user.shopSlug) || isNamfonAlias(user.phone)) return true;
    return false;
  }
  if (isNamfonAlias(user) || isNamfonAlias(phone)) return true;
  if (!user && !phone) {
    if (typeof window !== 'undefined') {
      const storedAllowChat = localStorage.getItem('allowChatRoom');
      if (storedAllowChat === 'true') return true;
    }
    const currentSlug = getCurrentShopSlug();
    return isNamfonAlias(currentSlug);
  }
  return false;
}

function normalizeShop(slug?: string): string {
  let shop = (slug || getCurrentShopSlug()).trim().toLowerCase();
  if (isNamfonAlias(shop)) {
    shop = 'namfon';
  }
  return shop || 'namfon';
}

// ── Orders Isolation ────────────────────────────────────────────────────────
export function isOrderForCurrentShop(order: any, targetShop?: string): boolean {
  if (!order) return false;
  const shop = normalizeShop(targetShop);

  // 1. Explicit shop_id property
  if (order.shop_id) {
    let orderShop = String(order.shop_id).toLowerCase();
    if (isNamfonAlias(orderShop)) orderShop = 'namfon';
    return orderShop === shop;
  }

  // 2. Embedded in notes [SHOP:slug]
  if (order.notes && typeof order.notes === 'string') {
    const match = order.notes.match(/\[SHOP:([a-zA-Z0-9_-]+)\]/i);
    if (match && match[1]) {
      let matchedSlug = match[1].toLowerCase();
      if (isNamfonAlias(matchedSlug)) matchedSlug = 'namfon';
      return matchedSlug === shop;
    }
  }

  // 3. Embedded in ordered_by
  if (order.ordered_by && typeof order.ordered_by === 'string' && order.ordered_by.startsWith('shop:')) {
    let slug = order.ordered_by.replace('shop:', '').toLowerCase();
    if (isNamfonAlias(slug)) slug = 'namfon';
    return slug === shop;
  }

  // 4. Legacy untagged orders belong ONLY to default primary shop ('namfon')
  return shop === 'namfon';
}

export function filterOrdersForCurrentShop<T>(orders: T[], targetShop?: string): T[] {
  if (!Array.isArray(orders)) return [];
  const shop = normalizeShop(targetShop);
  return orders.filter(o => isOrderForCurrentShop(o, shop));
}

export function attachShopMarker(orderData: any, targetShop?: string): any {
  const shop = normalizeShop(targetShop);
  const currentNotes = orderData.notes || '';
  
  const hasMarker = typeof currentNotes === 'string' && /\[SHOP:[a-zA-Z0-9_-]+\]/i.test(currentNotes);
  const notesWithMarker = hasMarker ? currentNotes : (currentNotes ? `${currentNotes} [SHOP:${shop}]` : `[SHOP:${shop}]`);

  return {
    ...orderData,
    shop_id: shop,
    notes: notesWithMarker,
  };
}

// ── Wallets Isolation ───────────────────────────────────────────────────────
export function isWalletForCurrentShop(wallet: any, targetShop?: string): boolean {
  if (!wallet) return false;
  const shop = normalizeShop(targetShop);

  if (wallet.shop_id) {
    let wShop = String(wallet.shop_id).toLowerCase();
    if (isNamfonAlias(wShop)) wShop = 'namfon';
    return wShop === shop;
  }

  // Exact shop_id / wallet prefix check (never substring .includes to prevent 'myshop' matching 'shop')
  if (typeof wallet.id === 'string') {
    const wid = wallet.id.toLowerCase();
    if (
      wid === `w-comp-${shop}` ||
      wid.startsWith(`w-${shop}-`) ||
      wid.endsWith(`-${shop}`)
    ) {
      return true;
    }
  }

  // Legacy untagged wallets (W-COMP, W-1706076177480, W-1706076184189) belong only to namfon
  return shop === 'namfon';
}

export function filterWalletsForCurrentShop(wallets: any[], targetShop?: string): any[] {
  if (!Array.isArray(wallets)) return [];
  const shop = normalizeShop(targetShop);
  const filtered = wallets.filter(w => isWalletForCurrentShop(w, shop));

  // If a non-namfon shop has no wallets yet, provide a virtual default company wallet
  if (filtered.length === 0 && shop !== 'namfon') {
    return [
      {
        id: `W-COMP-${shop}`,
        name: 'ກະເປົາບໍລິສັດ',
        type: 'W-COMP',
        share_percent: 100,
        shop_id: shop,
        created_at: new Date().toISOString(),
      }
    ];
  }

  return filtered;
}

// ── Transactions Isolation ──────────────────────────────────────────────────
export function isTransactionForCurrentShop(
  tx: any,
  allowedWalletIds?: Set<string>,
  targetShop?: string
): boolean {
  if (!tx) return false;
  const shop = normalizeShop(targetShop);

  // 1. Explicit shop_id property
  if (tx.shop_id) {
    let tShop = String(tx.shop_id).toLowerCase();
    if (isNamfonAlias(tShop)) tShop = 'namfon';
    return tShop === shop;
  }

  // 2. Belongs to one of current shop's wallets
  const walletId = tx.wallet_id || tx.walletId;
  if (allowedWalletIds && walletId && allowedWalletIds.has(walletId)) {
    return true;
  }

  // 3. Embedded in note/notes [SHOP:slug]
  const noteText = tx.notes || tx.note || '';
  if (typeof noteText === 'string') {
    const match = noteText.match(/\[SHOP:([a-zA-Z0-9_-]+)\]/i);
    if (match && match[1]) {
      let matchedSlug = match[1].toLowerCase();
      if (isNamfonAlias(matchedSlug)) matchedSlug = 'namfon';
      return matchedSlug === shop;
    }
  }

  // Legacy untagged transactions belong to namfon
  return shop === 'namfon';
}

export function filterTransactionsForCurrentShop(
  txs: any[],
  allowedWalletIds?: Set<string>,
  targetShop?: string
): any[] {
  if (!Array.isArray(txs)) return [];
  const shop = normalizeShop(targetShop);
  return txs.filter(t => isTransactionForCurrentShop(t, allowedWalletIds, shop));
}

// ── Categories Isolation ────────────────────────────────────────────────────
export function isCategoryForCurrentShop(cat: any, targetShop?: string): boolean {
  if (!cat) return false;
  const shop = normalizeShop(targetShop);

  if (cat.shop_id) {
    let cShop = String(cat.shop_id).toLowerCase();
    if (isNamfonAlias(cShop)) cShop = 'namfon';
    return cShop === shop;
  }

  // Legacy untagged categories belong to ALL or namfon
  return true;
}

export function filterCategoriesForCurrentShop(cats: any[], targetShop?: string): any[] {
  if (!Array.isArray(cats)) return [];
  const shop = normalizeShop(targetShop);
  return cats.filter(c => isCategoryForCurrentShop(c, shop));
}

// ── Agents Isolation ────────────────────────────────────────────────────────
export function isAgentForCurrentShop(agent: any, targetShop?: string): boolean {
  if (!agent) return false;
  const shop = normalizeShop(targetShop);

  if (agent.shop_id) {
    let aShop = String(agent.shop_id).toLowerCase();
    if (isNamfonAlias(aShop)) aShop = 'namfon';
    return aShop === shop;
  }

  if (agent.notes && typeof agent.notes === 'string') {
    const match = agent.notes.match(/\[SHOP:([a-zA-Z0-9_-]+)\]/i);
    if (match && match[1]) {
      let matchedSlug = match[1].toLowerCase();
      if (isNamfonAlias(matchedSlug)) matchedSlug = 'namfon';
      return matchedSlug === shop;
    }
  }

  // Legacy untagged agents belong ONLY to namfon
  return shop === 'namfon';
}

export function filterAgentsForCurrentShop(agents: any[], targetShop?: string): any[] {
  if (!Array.isArray(agents)) return [];
  const shop = normalizeShop(targetShop);
  return agents.filter(a => isAgentForCurrentShop(a, shop));
}

// ── Stocks Isolation ────────────────────────────────────────────────────────
export function isStockForCurrentShop(stock: any, targetShop?: string): boolean {
  if (!stock) return false;
  const shop = normalizeShop(targetShop);

  if (stock.shop_id) {
    let sShop = String(stock.shop_id).toLowerCase();
    if (isNamfonAlias(sShop)) sShop = 'namfon';
    return sShop === shop;
  }

  if (stock.notes && typeof stock.notes === 'string') {
    const match = stock.notes.match(/\[SHOP:([a-zA-Z0-9_-]+)\]/i);
    if (match && match[1]) {
      let matchedSlug = match[1].toLowerCase();
      if (isNamfonAlias(matchedSlug)) matchedSlug = 'namfon';
      return matchedSlug === shop;
    }
  }

  // Legacy untagged stocks belong ONLY to namfon
  return shop === 'namfon';
}

export function filterStocksForCurrentShop(stocks: any[], targetShop?: string): any[] {
  if (!Array.isArray(stocks)) return [];
  const shop = normalizeShop(targetShop);
  return stocks.filter(s => isStockForCurrentShop(s, shop));
}

// ── Notes Isolation ─────────────────────────────────────────────────────────
/** Returns true for internal config/user records stored in the shared notes table. */
export function isSystemInternalNote(note: any): boolean {
  if (!note) return false;
  const title = String(note.title || '').trim();
  return (
    title.startsWith('___') ||
    /^__(SYSTEM|SHOP|FB|BANNERS|AGENT|EXPENSE|STORE)_/i.test(title)
  );
}

export function isNoteForCurrentShop(note: any, targetShop?: string): boolean {
  if (!note) return false;

  // System internal notes are never shown in general user notes UI
  if (isSystemInternalNote(note)) {
    return false;
  }

  const shop = normalizeShop(targetShop);

  if (note.shop_id) {
    let nShop = String(note.shop_id).toLowerCase();
    if (isNamfonAlias(nShop)) nShop = 'namfon';
    return nShop === shop;
  }

  const combined = (note.title || '') + ' ' + (note.content || '');
  const match = combined.match(/\[SHOP:([a-zA-Z0-9_-]+)\]/i);
  if (match && match[1]) {
    let matchedSlug = match[1].toLowerCase();
    if (isNamfonAlias(matchedSlug)) matchedSlug = 'namfon';
    return matchedSlug === shop;
  }

  // Legacy untagged notes belong ONLY to namfon
  return shop === 'namfon';
}

export function stripShopMarker(text?: string | null): string {
  if (!text) return '';
  return text.replace(/\s*\[SHOP:[a-zA-Z0-9_-]+\]/gi, '').trimEnd();
}

export function filterNotesForCurrentShop(notes: any[], targetShop?: string): any[] {
  if (!Array.isArray(notes)) return [];
  const shop = normalizeShop(targetShop);
  return notes.filter(n => isNoteForCurrentShop(n, shop));
}

// ── Safe Database Insert Helper ─────────────────────────────────────────────
// Gracefully handles inserting records even when 'shop_id' column hasn't been added yet in Postgres schema
const tableSupportsShopId: Record<string, boolean> = {};

export async function safeInsertWithShop(
  supabaseClient: any,
  table: string,
  recordOrRecords: any | any[]
) {
  const isArray = Array.isArray(recordOrRecords);
  const records = isArray ? recordOrRecords : [recordOrRecords];

  if (tableSupportsShopId[table] === false) {
    const stripped = records.map((r: any) => {
      const copy = { ...r };
      delete copy.shop_id;
      return copy;
    });
    return await supabaseClient.from(table).insert(isArray ? stripped : stripped[0]);
  }

  const res = await supabaseClient.from(table).insert(isArray ? records : records[0]);
  if (
    res.error &&
    (res.error.message?.includes('shop_id') ||
      res.error.code === 'PGRST204' ||
      res.error.code === '42703')
  ) {
    tableSupportsShopId[table] = false;
    const stripped = records.map((r: any) => {
      const copy = { ...r };
      delete copy.shop_id;
      return copy;
    });
    return await supabaseClient.from(table).insert(isArray ? stripped : stripped[0]);
  } else if (!res.error) {
    tableSupportsShopId[table] = true;
  }
  return res;
}

