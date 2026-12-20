// app/lib/stockCategories.ts
// Persistent stock categories (ໝວດໝູ່ສິນຄ້າສະຕັອກ).
//
// Why: categories used to exist ONLY as a `[CAT:name]` tag on individual stock rows,
// so a newly created category vanished unless a brand-new product was saved with it,
// and existing products could never be grouped. Categories are now persisted per shop
// in the `notes` table (same pattern as other shop settings) and merged with tags
// found on products. Product rows keep the exact same `#INSTOCK# [CAT:name] ...`
// notes format so the public `stock_catalog` view keeps working unchanged.

import { supabase } from './supabase';
import { isNamfonAlias } from './shopFilter';

export const MAX_CATEGORY_NAME_LENGTH = 48;

export const SUGGESTED_STOCK_CATEGORIES = [
  'ເສື້ອຜ້າ',
  'ເຄສໂທລະສັບ',
  'ກະເປົາ',
  'ເຄື່ອງສຳອາງ',
  'ຂອງຫຼິ້ນ',
  'ຂອງຕົກແຕ່ງ',
];

function normalizeShop(shopSlug?: string | null): string {
  const clean = (shopSlug || 'namfon').trim().toLowerCase() || 'namfon';
  return isNamfonAlias(clean) ? 'namfon' : clean;
}

export function getStockCategoriesNoteTitle(shopSlug?: string | null): string {
  const shop = normalizeShop(shopSlug);
  return shop === 'namfon' ? '___STOCK_CATEGORIES___' : `___STOCK_CATEGORIES_${shop}___`;
}

function cacheKey(shopSlug?: string | null): string {
  return `stock_categories_cache_${normalizeShop(shopSlug)}`;
}

/** Trims, collapses spaces, strips `[` `]` (tag delimiters) and caps length. */
export function sanitizeCategoryName(raw: string): string {
  return String(raw || '')
    .replace(/[[\]]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, MAX_CATEGORY_NAME_LENGTH);
}

/** De-duplicates (case-insensitive) while preserving the first-seen order. */
export function normalizeCategoryList(list: unknown): string[] {
  if (!Array.isArray(list)) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of list) {
    const name = sanitizeCategoryName(String(raw ?? ''));
    const key = name.toLowerCase();
    if (!name || seen.has(key)) continue;
    seen.add(key);
    out.push(name);
  }
  return out;
}

/** Saved order first, then any extra categories discovered on products (sorted). */
export function mergeStockCategories(saved: string[], fromItems: string[]): string[] {
  const base = normalizeCategoryList(saved);
  const known = new Set(base.map((n) => n.toLowerCase()));
  const extras = normalizeCategoryList(fromItems)
    .filter((n) => !known.has(n.toLowerCase()))
    .sort((a, b) => a.localeCompare(b));
  return [...base, ...extras];
}

export function categoryExists(list: string[], name: string): boolean {
  const key = sanitizeCategoryName(name).toLowerCase();
  return !!key && list.some((n) => n.toLowerCase() === key);
}

/** Exact `[CAT:name] ` prefix used inside stock notes (empty string when no category). */
export function buildCategoryTag(name: string): string {
  const clean = sanitizeCategoryName(name);
  return clean ? `[CAT:${clean}] ` : '';
}

export function readCachedStockCategories(shopSlug?: string | null): string[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = localStorage.getItem(cacheKey(shopSlug));
    return raw ? normalizeCategoryList(JSON.parse(raw)) : [];
  } catch {
    return [];
  }
}

function writeCachedStockCategories(shopSlug: string | null | undefined, list: string[]) {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(cacheKey(shopSlug), JSON.stringify(list));
  } catch {}
}

export async function loadStockCategories(shopSlug?: string | null): Promise<string[]> {
  const title = getStockCategoriesNoteTitle(shopSlug);
  try {
    const { data, error } = await supabase
      .from('notes')
      .select('id, content')
      .eq('title', title)
      .maybeSingle();
    if (error) throw error;
    const parsed = data?.content ? normalizeCategoryList(JSON.parse(data.content)) : [];
    writeCachedStockCategories(shopSlug, parsed);
    return parsed;
  } catch (err) {
    console.warn('loadStockCategories fallback to cache:', err);
    return readCachedStockCategories(shopSlug);
  }
}

export async function saveStockCategories(
  shopSlug: string | null | undefined,
  list: string[]
): Promise<string[]> {
  const normalized = normalizeCategoryList(list);
  writeCachedStockCategories(shopSlug, normalized);
  const title = getStockCategoriesNoteTitle(shopSlug);
  const serialized = JSON.stringify(normalized);

  const { data: existing, error: fetchErr } = await supabase
    .from('notes')
    .select('id')
    .eq('title', title)
    .maybeSingle();
  if (fetchErr) throw fetchErr;

  if (existing?.id) {
    const { error } = await supabase.from('notes').update({ content: serialized }).eq('id', existing.id);
    if (error) throw error;
  } else {
    const { error } = await supabase.from('notes').insert([{ title, content: serialized }]);
    if (error) throw error;
  }
  return normalized;
}

/** Deterministic soft color per category name, for chips and icons. */
const CATEGORY_TONES = [
  { bg: 'bg-teal-50 dark:bg-teal-500/15', text: 'text-teal-700 dark:text-teal-300', dot: 'bg-teal-500' },
  { bg: 'bg-indigo-50 dark:bg-indigo-500/15', text: 'text-indigo-700 dark:text-indigo-300', dot: 'bg-indigo-500' },
  { bg: 'bg-rose-50 dark:bg-rose-500/15', text: 'text-rose-700 dark:text-rose-300', dot: 'bg-rose-500' },
  { bg: 'bg-amber-50 dark:bg-amber-500/15', text: 'text-amber-700 dark:text-amber-300', dot: 'bg-amber-500' },
  { bg: 'bg-sky-50 dark:bg-sky-500/15', text: 'text-sky-700 dark:text-sky-300', dot: 'bg-sky-500' },
  { bg: 'bg-fuchsia-50 dark:bg-fuchsia-500/15', text: 'text-fuchsia-700 dark:text-fuchsia-300', dot: 'bg-fuchsia-500' },
  { bg: 'bg-emerald-50 dark:bg-emerald-500/15', text: 'text-emerald-700 dark:text-emerald-300', dot: 'bg-emerald-500' },
  { bg: 'bg-orange-50 dark:bg-orange-500/15', text: 'text-orange-700 dark:text-orange-300', dot: 'bg-orange-500' },
];

export function getCategoryTone(name: string) {
  let hash = 0;
  for (const ch of String(name || '')) hash = (hash * 31 + ch.codePointAt(0)!) >>> 0;
  return CATEGORY_TONES[hash % CATEGORY_TONES.length];
}
