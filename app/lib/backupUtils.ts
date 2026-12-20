import { supabase } from '@/app/lib/supabase';
import { supabaseStorefront } from '@/app/lib/supabaseStorefront';
import { fetchAllOrders, fetchAllTransactions, fetchAllWallets, fetchStockRows } from '@/app/lib/orderFetch';
import {
  filterOrdersForCurrentShop,
  filterStocksForCurrentShop,
  filterNotesForCurrentShop,
  filterWalletsForCurrentShop,
  filterTransactionsForCurrentShop,
  filterAgentsForCurrentShop,
  isNamfonAlias,
} from '@/app/lib/shopFilter';

export interface BackupSummary {
  shopSlug: string;
  exportedAt: string;
  counts: {
    orders: number;
    stocks: number;
    wallets: number;
    transactions: number;
    agents: number;
    notes: number;
    storefrontProducts: number;
    storefrontCategories: number;
  };
}

export function getLastBackupTimestamp(shopSlug: string): string | null {
  if (typeof window === 'undefined') return null;
  const slug = (shopSlug || 'namfon').trim().toLowerCase();
  return localStorage.getItem(`last_backup_ts_${slug}`);
}

export async function exportShopDatabaseBackup(shopSlugRaw: string): Promise<BackupSummary> {
  const shopSlug = isNamfonAlias(shopSlugRaw)
    ? 'namfon'
    : (shopSlugRaw || 'namfon').trim().toLowerCase();

  const [ordersRes, stocksRes, walletsRes, txRes, agentsRes, notesRes] = await Promise.all([
    fetchAllOrders({ select: '*', shopScope: shopSlug }),
    fetchStockRows(undefined, { shopScope: shopSlug }),
    fetchAllWallets({ shopScope: shopSlug }),
    fetchAllTransactions({ shopScope: shopSlug }),
    supabase.from('agents').select('*'),
    supabase.from('notes').select('*').order('created_at', { ascending: false }),
  ]);

  const dbErr =
    ordersRes.error ||
    stocksRes.error ||
    walletsRes.error ||
    txRes.error ||
    agentsRes.error ||
    notesRes.error;
  if (dbErr) {
    throw new Error(dbErr.message || 'ດຶງຂໍ້ມູນສຳຮອງຈາກຖານຂໍ້ມູນບໍ່ສຳເລັດ');
  }

  const orders = filterOrdersForCurrentShop(ordersRes.data || [], shopSlug);
  const stocks = filterStocksForCurrentShop(stocksRes.data || [], shopSlug);
  const wallets = filterWalletsForCurrentShop(walletsRes.data || [], shopSlug);
  const allowedWalletIds = new Set<string>(wallets.map((w: any) => String(w.id)));
  const transactions = filterTransactionsForCurrentShop(txRes.data || [], allowedWalletIds, shopSlug);
  const agents = filterAgentsForCurrentShop(agentsRes.data || [], shopSlug).map((a: any) => {
    const copy = { ...a };
    delete copy.pin_hash;
    return copy;
  });
  const userNotes = filterNotesForCurrentShop(notesRes.data || [], shopSlug);

  // Include shop settings note (redacting any sensitive token/hash fields)
  const settingTitle =
    shopSlug === 'namfon' ? '___SYSTEM_SETTINGS___' : `___SYSTEM_SETTINGS_${shopSlug}___`;
  const rawSettingNote = (notesRes.data || []).find((n: any) => n?.title === settingTitle);
  let shopSettings: Record<string, any> | null = null;
  if (rawSettingNote?.content) {
    try {
      const parsed = JSON.parse(rawSettingNote.content);
      delete parsed.pinHash;
      delete parsed.pageAccessToken;
      shopSettings = parsed;
    } catch {}
  }

  let storefrontProducts: any[] = [];
  let storefrontCategories: any[] = [];
  let storefrontSettings: any = null;

  if (supabaseStorefront) {
    const [prodRes, stRes] = await Promise.all([
      supabaseStorefront.from('storefront_products').select('*'),
      supabaseStorefront
        .from('storefront_settings')
        .select('*')
        .eq('id', shopSlug)
        .maybeSingle(),
    ]);

    const sfErr = prodRes.error || stRes.error;
    if (sfErr) {
      throw new Error(sfErr.message || 'ດຶງຂໍ້ມູນໜ້າຮ້ານບໍ່ສຳເລັດ');
    }

    storefrontProducts = (prodRes.data || []).filter((p: any) => {
      const pShop = String(p?.shop_id || 'namfon').toLowerCase();
      return isNamfonAlias(pShop) ? shopSlug === 'namfon' : pShop === shopSlug;
    });
    storefrontSettings = stRes.data || null;
    const rawCats = storefrontSettings?.enabled_categories;
    if (Array.isArray(rawCats)) {
      storefrontCategories = rawCats;
    }
  }

  const exportedAt = new Date().toISOString();
  const payload = {
    meta: {
      app: 'PreOrder Shop System',
      version: '2.1',
      shopSlug,
      exportedAt,
      counts: {
        orders: orders.length,
        stocks: stocks.length,
        wallets: wallets.length,
        transactions: transactions.length,
        agents: agents.length,
        notes: userNotes.length,
        storefrontProducts: storefrontProducts.length,
        storefrontCategories: storefrontCategories.length,
      },
    },
    data: {
      shopSettings,
      storefrontSettings,
      orders,
      stocks,
      wallets,
      transactions,
      agents,
      notes: userNotes,
      storefrontProducts,
      storefrontCategories,
    },
  };

  if (typeof window !== 'undefined') {
    const jsonStr = JSON.stringify(payload, null, 2);
    const blob = new Blob([jsonStr], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const datePart = exportedAt.slice(0, 10);
    const a = document.createElement('a');
    a.href = url;
    a.download = `preorder-backup-${shopSlug}-${datePart}.json`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);

    localStorage.setItem(`last_backup_ts_${shopSlug}`, exportedAt);
  }

  return {
    shopSlug,
    exportedAt,
    counts: payload.meta.counts,
  };
}
