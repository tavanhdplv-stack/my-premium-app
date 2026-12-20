import { supabase } from './supabase';
import { isNamfonAlias } from './shopFilter';

export type BatchAllocationMode = 'total_kip' | 'rate';

export interface OrderCostBatch {
  id: string;
  name: string;
  createdAt: string;
  updatedAt: string;
  status?: string;
  orderIds: string[];
  /** Actual total Kip transferred for this batch (primary driver for CNY -> Kip conversion) */
  totalKip: number;
  /** Effective or manually entered Kip-per-CNY rate */
  cnyRate: number;
  /** Which field drove the latest calculation */
  mode: BatchAllocationMode;
  /** Map of `${orderId}::${itemIndex}` -> unit cost in CNY (¥) */
  itemCnyMap: Record<string, number>;
  /** Admin / staff name who ordered this lot */
  orderedBy?: string;
  /** Last ISO timestamp when converted Kip costs were applied to orders */
  appliedAt?: string;
}

export interface BatchItemEntry {
  key: string;
  orderId: string;
  itemIndex: number;
  qty: number;
  cnyUnit: number;
}

export interface AllocatedItemResult {
  cnyUnit: number;
  lineCny: number;
  kipUnit: number;
  lineKip: number;
}

export interface BatchCnyAllocationResult {
  totalCny: number;
  effectiveTotalKip: number;
  effectiveRate: number;
  allocatedTotalKip: number;
  byKey: Record<string, AllocatedItemResult>;
}

const LAST_RATE_STORAGE_KEY = 'lastOrderBatchCnyRate';

export function makeBatchItemKey(orderId: string, itemIndex: number): string {
  return `${orderId}::${itemIndex}`;
}

type CostItem = { cost?: number; _cost_batch_id?: string; status?: string };

export function needsItemCost(item: CostItem): boolean {
  return Boolean(item && item.status !== 'ຍົກເລີກອໍເດີ' && !(Number(item.cost) > 0));
}

// Preserve selection order and the original item indices used by the CNY editor.
export function pendingCostSelection(
  selectedIds: string[],
  orders: Array<{ id: string; status?: string; items?: CostItem[] }>
) {
  const selected = new Set(selectedIds);
  const counts = new Map<string, number>();
  for (const order of orders) {
    if (!selected.has(order.id) || order.status === 'ຍົກເລີກອໍເດີ') continue;
    const count = order.items?.filter(needsItemCost).length;
    if (count) counts.set(order.id, count);
  }
  return {
    orderIds: [...selected].filter(id => counts.has(id)),
    count: [...counts.values()].reduce((sum, count) => sum + count, 0),
  };
}

export function belongsToCostBatch(
  batch: OrderCostBatch,
  key: string,
  item: CostItem
): boolean {
  if (!batch.appliedAt) return needsItemCost(item);
  if (!item || item.status === 'ຍົກເລີກອໍເດີ') return false;
  if (item._cost_batch_id) return item._cost_batch_id === batch.id;
  return Number(batch.itemCnyMap[key]) > 0;
}

export function batchItemTotals(batch: OrderCostBatch, orders: Array<{
  id: string;
  status?: string;
  items?: Array<{ qty?: number; cost?: number; status?: string; _cost_batch_id?: string }>;
}>) {
  let count = 0;
  let cny = 0;
  const orderIds = new Set<string>();
  for (const order of orders) {
    if (order.status === 'ຍົກເລີກອໍເດີ') continue;
    order.items?.forEach((item, index) => {
      const key = makeBatchItemKey(order.id, index);
      if (!belongsToCostBatch(batch, key, item)) return;
      orderIds.add(order.id);
      count++;
      cny += (Number(batch.itemCnyMap[key]) || 0) * Math.max(1, Number(item.qty) || 1);
    });
  }
  return { count, cny, orderIds };
}

export function getBatchNoteTitle(shopSlug?: string | null): string {
  const clean = (shopSlug || 'namfon').trim().toLowerCase() || 'namfon';
  return isNamfonAlias(clean) ? '___ORDER_COST_BATCHES___' : `___ORDER_COST_BATCHES_${clean}___`;
}

export function getBatchLocalCacheKey(shopSlug?: string | null): string {
  const clean = (shopSlug || 'namfon').trim().toLowerCase() || 'namfon';
  return `order_cost_batches_cache_${isNamfonAlias(clean) ? 'namfon' : clean}`;
}

export function getBatchOrderersNoteTitle(shopSlug?: string | null): string {
  const clean = (shopSlug || 'namfon').trim().toLowerCase() || 'namfon';
  return isNamfonAlias(clean)
    ? '___ORDER_BATCH_ORDERERS___'
    : `___ORDER_BATCH_ORDERERS_${clean}___`;
}

export function getBatchOrderersLocalCacheKey(shopSlug?: string | null): string {
  const clean = (shopSlug || 'namfon').trim().toLowerCase() || 'namfon';
  return `order_batch_orderers_cache_${isNamfonAlias(clean) ? 'namfon' : clean}`;
}

export function normalizeOrdererNames(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of raw) {
    const clean = String(item ?? '').trim();
    if (!clean) continue;
    const key = clean.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(clean);
  }
  return out;
}

export function getSavedLastCnyRate(): number {
  if (typeof window === 'undefined') return 0;
  try {
    const raw = Number(localStorage.getItem(LAST_RATE_STORAGE_KEY) || '0');
    return Number.isFinite(raw) && raw > 0 ? raw : 0;
  } catch {
    return 0;
  }
}

export function saveLastCnyRate(rate: number): void {
  if (typeof window === 'undefined') return;
  if (!Number.isFinite(rate) || rate <= 0) return;
  try {
    localStorage.setItem(LAST_RATE_STORAGE_KEY, String(Math.round(rate * 100) / 100));
  } catch {}
}

export function buildDefaultBatchName(existingBatches: OrderCostBatch[], now: Date = new Date()): string {
  const dd = String(now.getDate()).padStart(2, '0');
  const mm = String(now.getMonth() + 1).padStart(2, '0');
  const prefix = `ຮອບສັ່ງ ${dd}/${mm}`;
  const sameDayCount = existingBatches.filter((b) => String(b.name || '').startsWith(prefix)).length;
  return `${prefix} #${sameDayCount + 1}`;
}

/**
 * Allocates a batch's total Kip amount across items proportionally to their CNY (¥) cost.
 *
 * - In `total_kip` mode (primary): `effectiveRate = totalKip / totalCny`, and every item receives
 *   exact Kip cost proportional to its CNY weight, with largest-remainder rounding reconciliation
 *   so `sum(kipUnit * qty) === totalKip` exactly whenever any `qty === 1` item is present (and
 *   minimal remainder otherwise).
 * - In `rate` mode: `effectiveTotalKip = Math.round(totalCny * rate)` and each unit gets
 *   `Math.round(cnyUnit * rate)` reconciled to `effectiveTotalKip`.
 */
export function calculateBatchCnyAllocation(params: {
  entries: BatchItemEntry[];
  totalKipInput: number;
  rateInput: number;
  mode: BatchAllocationMode;
}): BatchCnyAllocationResult {
  const { entries, totalKipInput, rateInput, mode } = params;

  const cleanEntries = entries.map((e) => {
    const qty = Math.max(1, Math.round(Number(e.qty) || 1));
    const cnyUnit = Math.max(0, Number(e.cnyUnit) || 0);
    return {
      ...e,
      qty,
      cnyUnit,
      lineCny: cnyUnit * qty,
    };
  });

  const totalCny = cleanEntries.reduce((sum, e) => sum + e.lineCny, 0);

  let effectiveTotalKip = 0;
  let effectiveRate = 0;

  if (mode === 'total_kip') {
    effectiveTotalKip = Math.max(0, Math.round(Number(totalKipInput) || 0));
    effectiveRate = totalCny > 0 && effectiveTotalKip > 0 ? effectiveTotalKip / totalCny : 0;
  } else {
    effectiveRate = Math.max(0, Number(rateInput) || 0);
    effectiveTotalKip = totalCny > 0 && effectiveRate > 0 ? Math.round(totalCny * effectiveRate) : 0;
  }

  const byKey: Record<string, AllocatedItemResult> = {};

  if (totalCny <= 0 || effectiveTotalKip <= 0) {
    for (const e of cleanEntries) {
      byKey[e.key] = {
        cnyUnit: e.cnyUnit,
        lineCny: e.lineCny,
        kipUnit: 0,
        lineKip: 0,
      };
    }
    return {
      totalCny,
      effectiveTotalKip,
      effectiveRate,
      allocatedTotalKip: 0,
      byKey,
    };
  }

  interface WorkingRow {
    key: string;
    qty: number;
    cnyUnit: number;
    lineCny: number;
    exactUnitKip: number;
    kipUnit: number;
  }

  const working: WorkingRow[] = cleanEntries.map((e) => {
    if (e.lineCny <= 0) {
      return {
        key: e.key,
        qty: e.qty,
        cnyUnit: 0,
        lineCny: 0,
        exactUnitKip: 0,
        kipUnit: 0,
      };
    }
    const exactLineKip = (e.lineCny / totalCny) * effectiveTotalKip;
    const exactUnitKip = exactLineKip / e.qty;
    return {
      key: e.key,
      qty: e.qty,
      cnyUnit: e.cnyUnit,
      lineCny: e.lineCny,
      exactUnitKip,
      kipUnit: Math.max(0, Math.round(exactUnitKip)),
    };
  });

  // Reconcile rounding difference so sum(kipUnit * qty) matches effectiveTotalKip
  let allocatedTotalKip = working.reduce((s, r) => s + r.kipUnit * r.qty, 0);
  let diff = effectiveTotalKip - allocatedTotalKip;

  if (diff !== 0) {
    const positiveRows = working.filter((r) => r.lineCny > 0);
    const singleQtyRows = positiveRows.filter((r) => r.qty === 1);

    if (singleQtyRows.length > 0) {
      // Distribute any integer remainder across qty=1 items using largest-remainder ordering
      const step = diff > 0 ? 1 : -1;
      const ordered = [...singleQtyRows].sort((a, b) => {
        const errA = a.exactUnitKip - a.kipUnit;
        const errB = b.exactUnitKip - b.kipUnit;
        return step > 0 ? errB - errA : errA - errB;
      });
      let safety = 0;
      while (diff !== 0 && safety < 10000) {
        let changed = false;
        for (const row of ordered) {
          if (diff === 0) break;
          if (step < 0 && row.kipUnit <= 0) continue;
          row.kipUnit += step;
          diff -= step;
          changed = true;
        }
        if (!changed) break;
        safety++;
      }
    } else if (positiveRows.length > 0) {
      // All positive items have qty > 1: adjust whole units where it strictly reduces |diff|
      const sortedByQty = [...positiveRows].sort((a, b) => a.qty - b.qty);
      let improved = true;
      let guard = 0;
      while (improved && diff !== 0 && guard < 1000) {
        improved = false;
        guard++;
        for (const row of sortedByQty) {
          const step = diff > 0 ? 1 : -1;
          if (step < 0 && row.kipUnit <= 0) continue;
          const nextDiff = diff - step * row.qty;
          if (Math.abs(nextDiff) < Math.abs(diff)) {
            row.kipUnit += step;
            diff = nextDiff;
            improved = true;
          }
        }
      }
    }
  }

  allocatedTotalKip = working.reduce((s, r) => s + r.kipUnit * r.qty, 0);

  for (const row of working) {
    byKey[row.key] = {
      cnyUnit: row.cnyUnit,
      lineCny: row.lineCny,
      kipUnit: row.kipUnit,
      lineKip: row.kipUnit * row.qty,
    };
  }

  return {
    totalCny,
    effectiveTotalKip,
    effectiveRate,
    allocatedTotalKip,
    byKey,
  };
}

export function normalizeBatches(raw: any): OrderCostBatch[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((b) => b && typeof b === 'object' && typeof b.id === 'string')
    .map((b) => {
      const cleanOrderer = b.orderedBy ? String(b.orderedBy).trim() : '';
      return {
        id: String(b.id),
        name: String(b.name || 'ຮອບສັ່ງຊື້'),
        createdAt: String(b.createdAt || new Date().toISOString()),
        updatedAt: String(b.updatedAt || b.createdAt || new Date().toISOString()),
        status: b.status ? String(b.status) : undefined,
        orderIds: Array.isArray(b.orderIds) ? b.orderIds.map(String) : [],
        totalKip: Number(b.totalKip) || 0,
        cnyRate: Number(b.cnyRate) || 0,
        mode: (b.mode === 'rate' ? 'rate' : 'total_kip') as BatchAllocationMode,
        itemCnyMap:
          b.itemCnyMap && typeof b.itemCnyMap === 'object' ? { ...b.itemCnyMap } : {},
        orderedBy: cleanOrderer || undefined,
        appliedAt: b.appliedAt ? String(b.appliedAt) : undefined,
      };
    })
    .sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)));
}

export function readCachedOrderCostBatches(shopSlug?: string | null): OrderCostBatch[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = localStorage.getItem(getBatchLocalCacheKey(shopSlug));
    if (!raw) return [];
    return normalizeBatches(JSON.parse(raw));
  } catch {
    return [];
  }
}

function writeCachedOrderCostBatches(shopSlug: string | null | undefined, batches: OrderCostBatch[]): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(getBatchLocalCacheKey(shopSlug), JSON.stringify(batches));
  } catch {}
}

export async function loadOrderCostBatches(shopSlug?: string | null): Promise<OrderCostBatch[]> {
  const title = getBatchNoteTitle(shopSlug);
  try {
    const { data, error } = await supabase
      .from('notes')
      .select('id, content')
      .eq('title', title)
      .maybeSingle();
    if (error) throw error;
    if (data?.content) {
      const parsed = normalizeBatches(JSON.parse(data.content));
      writeCachedOrderCostBatches(shopSlug, parsed);
      return parsed;
    }
    writeCachedOrderCostBatches(shopSlug, []);
    return [];
  } catch (err) {
    console.warn('loadOrderCostBatches fallback to cache:', err);
    return readCachedOrderCostBatches(shopSlug);
  }
}

export async function saveOrderCostBatches(
  shopSlug: string | null | undefined,
  batches: OrderCostBatch[]
): Promise<OrderCostBatch[]> {
  const normalized = normalizeBatches(batches);
  writeCachedOrderCostBatches(shopSlug, normalized);
  const title = getBatchNoteTitle(shopSlug);
  const serialized = JSON.stringify(normalized);

  const { data: existing, error: fetchErr } = await supabase
    .from('notes')
    .select('id')
    .eq('title', title)
    .maybeSingle();
  if (fetchErr) throw fetchErr;

  if (existing?.id) {
    const { error: updErr } = await supabase
      .from('notes')
      .update({ content: serialized })
      .eq('id', existing.id);
    if (updErr) throw updErr;
  } else {
    const { error: insErr } = await supabase
      .from('notes')
      .insert([{ title, content: serialized }]);
    if (insErr) throw insErr;
  }

  return normalized;
}

export function readCachedBatchOrderers(shopSlug?: string | null): string[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = localStorage.getItem(getBatchOrderersLocalCacheKey(shopSlug));
    if (!raw) return [];
    return normalizeOrdererNames(JSON.parse(raw));
  } catch {
    return [];
  }
}

function writeCachedBatchOrderers(shopSlug: string | null | undefined, names: string[]): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(getBatchOrderersLocalCacheKey(shopSlug), JSON.stringify(names));
  } catch {}
}

export async function loadBatchOrderers(shopSlug?: string | null): Promise<string[]> {
  const title = getBatchOrderersNoteTitle(shopSlug);
  try {
    const { data, error } = await supabase
      .from('notes')
      .select('id, content')
      .eq('title', title)
      .maybeSingle();
    if (error) throw error;
    if (data?.content) {
      const parsed = normalizeOrdererNames(JSON.parse(data.content));
      writeCachedBatchOrderers(shopSlug, parsed);
      return parsed;
    }
    writeCachedBatchOrderers(shopSlug, []);
    return [];
  } catch (err) {
    console.warn('loadBatchOrderers fallback to cache:', err);
    return readCachedBatchOrderers(shopSlug);
  }
}

export async function saveBatchOrderers(
  shopSlug: string | null | undefined,
  names: string[]
): Promise<string[]> {
  const normalized = normalizeOrdererNames(names);
  writeCachedBatchOrderers(shopSlug, normalized);
  const title = getBatchOrderersNoteTitle(shopSlug);
  const serialized = JSON.stringify(normalized);

  const { data: existing, error: fetchErr } = await supabase
    .from('notes')
    .select('id')
    .eq('title', title)
    .maybeSingle();
  if (fetchErr) throw fetchErr;

  if (existing?.id) {
    const { error: updErr } = await supabase
      .from('notes')
      .update({ content: serialized })
      .eq('id', existing.id);
    if (updErr) throw updErr;
  } else {
    const { error: insErr } = await supabase
      .from('notes')
      .insert([{ title, content: serialized }]);
    if (insErr) throw insErr;
  }

  return normalized;
}
