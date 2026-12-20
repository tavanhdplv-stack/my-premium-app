import { supabase } from '@/app/lib/supabase';
import {
  type CustomLaoBranch,
  cleanVillageForDirectory,
  stripDistrictPrefix,
  stripProvincePrefix,
  normalizeLaoKey,
} from '@/app/lib/laoAddressSmart';

const CACHE_KEY = 'nf_lao_custom_branches_v1';
const CACHE_TTL_MS = 15 * 1000; // 15 seconds (SWR: always fast from cache, fresh within seconds)

let memoryCache: { ts: number; data: CustomLaoBranch[] } | null = null;
let inFlightPromise: Promise<CustomLaoBranch[]> | null = null;

function readLocalCache(): { ts: number; data: CustomLaoBranch[] } | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = localStorage.getItem(CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed.ts === 'number' && Array.isArray(parsed.data)) {
      return { ts: parsed.ts, data: parsed.data as CustomLaoBranch[] };
    }
  } catch {
    // ignore storage errors
  }
  return null;
}

function writeLocalCache(data: CustomLaoBranch[]): void {
  const entry = { ts: Date.now(), data };
  memoryCache = entry;
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(CACHE_KEY, JSON.stringify(entry));
  } catch {
    // ignore quota errors
  }
}

export function getCachedCustomLaoBranches(): CustomLaoBranch[] {
  if (memoryCache) return memoryCache.data;
  const local = readLocalCache();
  if (local) {
    memoryCache = local;
    return local.data;
  }
  return [];
}

/**
 * Fetch verified custom Laos transport branches from Supabase (`lao_transport_branches`).
 * Uses short SWR caching (never caches empty [] across reloads) and deduplicates concurrent requests.
 */
export async function fetchCustomLaoBranches(options?: {
  force?: boolean;
}): Promise<CustomLaoBranch[]> {
  const now = Date.now();
  if (!options?.force) {
    if (memoryCache && memoryCache.data.length > 0 && now - memoryCache.ts < CACHE_TTL_MS) {
      return memoryCache.data;
    }
    const local = readLocalCache();
    if (local && local.data.length > 0 && now - local.ts < CACHE_TTL_MS) {
      memoryCache = local;
      return local.data;
    }
  }

  if (inFlightPromise && !options?.force) {
    return inFlightPromise;
  }

  inFlightPromise = (async () => {
    try {
      const { data, error } = await supabase
        .from('lao_transport_branches')
        .select('id, village, district, province, transport, shop_id, created_at')
        .order('created_at', { ascending: false })
        .limit(2000);

      if (error) {
        console.warn('[laoBranchesStore] fetch failed:', error.message);
        return getCachedCustomLaoBranches();
      }

      const rows: CustomLaoBranch[] = (data || [])
        .map((row: Record<string, unknown>) => ({
          id: typeof row.id === 'string' ? row.id : undefined,
          village: cleanVillageForDirectory(String(row.village || '')),
          district: stripDistrictPrefix(String(row.district || '')),
          province: stripProvincePrefix(String(row.province || '')),
          transport: typeof row.transport === 'string' ? row.transport : null,
          shop_id: typeof row.shop_id === 'string' ? row.shop_id : null,
          created_at: typeof row.created_at === 'string' ? row.created_at : null,
        }))
        .filter((r) => r.village.length >= 2 && r.district.length >= 2 && r.province.length >= 2);

      writeLocalCache(rows);
      return rows;
    } catch (err) {
      console.warn('[laoBranchesStore] unexpected fetch error:', err);
      return getCachedCustomLaoBranches();
    } finally {
      inFlightPromise = null;
    }
  })();

  return inFlightPromise;
}

/**
 * Save a newly verified Laos transport branch into Supabase (`lao_transport_branches`)
 * and immediately update local cache so both Admin and /shipping benefit right away.
 */
export async function saveCustomLaoBranch(input: {
  village: string;
  district: string;
  province: string;
  transport?: string | null;
  shopId?: string;
}): Promise<{
  ok: boolean;
  branch?: CustomLaoBranch;
  alreadyExists?: boolean;
  error?: string;
}> {
  const village = cleanVillageForDirectory(input.village);
  const district = stripDistrictPrefix(input.district);
  const province = stripProvincePrefix(input.province);
  const transport = input.transport ? input.transport.trim() || null : null;
  const shopId = (input.shopId || 'namfon').trim().toLowerCase() || 'namfon';

  if (village.length < 2 || district.length < 2 || province.length < 2) {
    return { ok: false, error: 'ຂໍ້ມູນບ້ານ/ສາຂາ, ເມືອງ ແລະ ແຂວງ ຍັງບໍ່ຄົບ' };
  }

  const normalizedEntry: CustomLaoBranch = { village, district, province, transport };

  const upsertIntoCache = (entry: CustomLaoBranch) => {
    const existing = getCachedCustomLaoBranches();
    const targetKey = `${normalizeLaoKey(entry.village)}|${normalizeLaoKey(entry.district)}|${normalizeLaoKey(entry.province)}`;
    const filtered = existing.filter(
      (item) =>
        `${normalizeLaoKey(item.village)}|${normalizeLaoKey(item.district)}|${normalizeLaoKey(item.province)}` !==
        targetKey
    );
    writeLocalCache([entry, ...filtered]);
  };

  try {
    const { data, error } = await supabase
      .from('lao_transport_branches')
      .insert({
        shop_id: shopId,
        village,
        district,
        province,
        transport,
      })
      .select('id, village, district, province, transport')
      .maybeSingle();

    if (error) {
      // Unique constraint violation -> branch is already saved in DB!
      if (error.code === '23505' || String(error.message || '').toLowerCase().includes('duplicate')) {
        upsertIntoCache(normalizedEntry);
        return { ok: true, branch: normalizedEntry, alreadyExists: true };
      }
      return { ok: false, error: error.message || 'ບັນທຶກສາຂາໃໝ່ບໍ່ສຳເລັດ' };
    }

    const saved: CustomLaoBranch = data
      ? {
          id: data.id,
          village: data.village,
          district: data.district,
          province: data.province,
          transport: data.transport,
          shop_id: (data as Record<string, unknown>).shop_id as string | null | undefined ?? shopId,
          created_at: (data as Record<string, unknown>).created_at as string | null | undefined ?? new Date().toISOString(),
        }
      : { ...normalizedEntry, shop_id: shopId, created_at: new Date().toISOString() };

    upsertIntoCache(saved);
    return { ok: true, branch: saved };
  } catch (err: unknown) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'ບັນທຶກສາຂາໃໝ່ບໍ່ສຳເລັດ',
    };
  }
}

/**
 * Update an existing learned Laos transport branch (used by Primary Admin Branch Manager).
 */
export async function updateCustomLaoBranch(
  id: string,
  input: {
    village: string;
    district: string;
    province: string;
    transport?: string | null;
  }
): Promise<{ ok: boolean; branch?: CustomLaoBranch; error?: string }> {
  const village = cleanVillageForDirectory(input.village);
  const district = stripDistrictPrefix(input.district);
  const province = stripProvincePrefix(input.province);
  const transport = input.transport ? input.transport.trim() || null : null;

  if (!id || village.length < 2 || district.length < 2 || province.length < 2) {
    return { ok: false, error: 'ຂໍ້ມູນບ້ານ/ສາຂາ, ເມືອງ ແລະ ແຂວງ ຍັງບໍ່ຄົບ' };
  }

  try {
    const { data, error } = await supabase
      .from('lao_transport_branches')
      .update({ village, district, province, transport })
      .eq('id', id)
      .select('id, village, district, province, transport, shop_id, created_at')
      .maybeSingle();

    if (error) {
      if (error.code === '23505') {
        return { ok: false, error: 'ມີສາຂານີ້ຢູ່ໃນຖານຂໍ້ມູນແລ້ວ' };
      }
      return { ok: false, error: error.message || 'ແກ້ໄຂບໍ່ສຳເລັດ' };
    }

    const updated: CustomLaoBranch = data
      ? {
          id: data.id,
          village: data.village,
          district: data.district,
          province: data.province,
          transport: data.transport,
          shop_id: data.shop_id,
          created_at: data.created_at,
        }
      : { id, village, district, province, transport };

    const nextList = getCachedCustomLaoBranches().map((item) =>
      item.id === id ? { ...item, ...updated } : item
    );
    writeLocalCache(nextList);
    return { ok: true, branch: updated };
  } catch (err: unknown) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'ແກ້ໄຂບໍ່ສຳເລັດ',
    };
  }
}

/**
 * Delete a learned Laos transport branch by ID (used by Primary Admin Branch Manager).
 */
export async function deleteCustomLaoBranch(
  id: string
): Promise<{ ok: boolean; error?: string }> {
  if (!id) return { ok: false, error: 'Missing branch ID' };
  try {
    const { error } = await supabase
      .from('lao_transport_branches')
      .delete()
      .eq('id', id);

    if (error) {
      return { ok: false, error: error.message || 'ລຶບບໍ່ສຳເລັດ' };
    }

    const nextList = getCachedCustomLaoBranches().filter((item) => item.id !== id);
    writeLocalCache(nextList);
    return { ok: true };
  } catch (err: unknown) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'ລຶບບໍ່ສຳເລັດ',
    };
  }
}
