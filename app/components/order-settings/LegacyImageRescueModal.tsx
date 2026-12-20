'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  ArrowUpDown,
  CheckCircle2,
  CloudUpload,
  ImageIcon,
  ImagePlus,
  Loader2,
  RefreshCw,
  Sparkles,
  X,
} from 'lucide-react';
import { BaseModal } from '@/app/components/BaseModal';
import { supabase } from '@/app/lib/supabase';
import { fetchAllOrders } from '@/app/lib/orderFetch';
import { filterOrdersForCurrentShop } from '@/app/lib/shopFilter';
import {
  getItemImageUrl,
  isLegacyQuotaLockedImageUrl,
  uploadImageDirect,
} from '@/app/lib/uploadImage';

interface OrderItemLike {
  id?: string;
  name?: string;
  qty?: number;
  price?: number;
  status?: string;
  imageUrl?: string;
  image_url?: string;
  image?: string;
  [key: string]: unknown;
}

interface OrderRowLike {
  id: string;
  customer_name?: string;
  phone?: string;
  customer_phone?: string;
  status?: string;
  created_at?: string;
  status_updated_at?: string;
  image_url?: string;
  items?: OrderItemLike[];
}

interface LegacyImageSlot {
  key: string; // `${orderId}::${itemIdx}` or `${orderId}::order`
  orderId: string;
  itemIdx: number | null; // null means order-level image_url
  url: string;
  orderCode: string;
  customerName: string;
  itemName: string;
  orderStatus: string;
  createdAt: string;
}

interface QueuedFile {
  file: File;
  previewUrl: string;
}

type FilterMode = 'active' | 'arrived' | 'preparing' | 'all';
type BatchSortOrder = 'selected' | 'oldest' | 'newest';

const CLOSED_STATUSES = new Set([
  'ຍົກເລີກອໍເດີ',
  'ໄດ້ຮັບເງິນແລ້ວ',
  'ສົ່ງເຄື່ອງແລ້ວ',
  'ສົ່ງເຄື່ອງໃຫ້ລູກຄ້າແລ້ວ',
  'ປິດບິນແລ້ວ',
]);

/**
 * Attempts to extract image bytes strictly from local browser cache (Cache Storage,
 * HTTP disk cache via force-cache CORS, or CORS-enabled HTMLImageElement -> Canvas).
 * Returns null if the browser cached the image opaquely (no-CORS) or does not have it cached.
 */
async function tryExtractCachedImageFile(url: string, filenameBase: string): Promise<File | null> {
  // 1) Try Service Worker Cache Storage first (if present)
  if (typeof caches !== 'undefined') {
    try {
      const cached = await caches.match(url);
      if (cached && cached.ok && cached.type !== 'opaque') {
        const blob = await cached.blob();
        if (blob.size > 0 && blob.type.startsWith('image/')) {
          return new File([blob], `${filenameBase}.jpg`, { type: blob.type });
        }
      }
    } catch {
      // ignore
    }
  }

  // 2) Try browser HTTP disk cache with force-cache (CORS)
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 5000);
    try {
      const res = await fetch(url, {
        cache: 'force-cache',
        mode: 'cors',
        signal: controller.signal,
      });
      if (res.ok) {
        const blob = await res.blob();
        if (blob.size > 0 && (blob.type.startsWith('image/') || blob.type === '')) {
          const mime = blob.type.startsWith('image/') ? blob.type : 'image/jpeg';
          return new File([blob], `${filenameBase}.jpg`, { type: mime });
        }
      }
    } finally {
      clearTimeout(timer);
    }
  } catch {
    // Expected when server returns 402 or CORS cache entry is missing
  }

  // 3) Try loading via <img> with crossOrigin="anonymous" -> Canvas
  try {
    const blob = await new Promise<Blob | null>((resolve) => {
      const img = new Image();
      img.crossOrigin = 'anonymous';
      const timer = setTimeout(() => resolve(null), 4500);
      img.onload = () => {
        clearTimeout(timer);
        try {
          const w = img.naturalWidth || img.width;
          const h = img.naturalHeight || img.height;
          if (!w || !h) {
            resolve(null);
            return;
          }
          const canvas = document.createElement('canvas');
          canvas.width = w;
          canvas.height = h;
          const ctx = canvas.getContext('2d');
          if (!ctx) {
            resolve(null);
            return;
          }
          ctx.drawImage(img, 0, 0, w, h);
          canvas.toBlob((out) => resolve(out), 'image/webp', 0.85);
        } catch {
          resolve(null);
        }
      };
      img.onerror = () => {
        clearTimeout(timer);
        resolve(null);
      };
      img.src = url;
    });
    if (blob && blob.size > 0) {
      return new File([blob], `${filenameBase}.webp`, { type: blob.type || 'image/webp' });
    }
  } catch {
    // ignore
  }

  return null;
}

export function LegacyImageRescueModal({
  isOpen,
  onClose,
}: {
  isOpen: boolean;
  onClose: () => void;
}) {
  const [loading, setLoading] = useState(false);
  const [orders, setOrders] = useState<OrderRowLike[]>([]);
  const [filterMode, setFilterMode] = useState<FilterMode>('active');

  // Queued manual replacement files mapped by slot.key
  const [queuedMap, setQueuedMap] = useState<Record<string, QueuedFile>>({});
  const [rawBatchFiles, setRawBatchFiles] = useState<File[]>([]);
  const [batchSortOrder, setBatchSortOrder] = useState<BatchSortOrder>('selected');

  // Progress / status states
  const [autoRunning, setAutoRunning] = useState(false);
  const [savingBatch, setSavingBatch] = useState(false);
  const [singleSavingKey, setSingleSavingKey] = useState<string | null>(null);
  const [progressMsg, setProgressMsg] = useState<string | null>(null);
  const [resultBanner, setResultBanner] = useState<{
    type: 'success' | 'warn' | 'error';
    text: string;
  } | null>(null);

  const batchInputRef = useRef<HTMLInputElement>(null);
  const singleInputRef = useRef<HTMLInputElement>(null);
  const singleTargetSlotRef = useRef<LegacyImageSlot | null>(null);

  const revokeQueuedPreviews = useCallback((map: Record<string, QueuedFile>) => {
    Object.values(map).forEach((entry) => {
      try {
        URL.revokeObjectURL(entry.previewUrl);
      } catch {}
    });
  }, []);

  const scanLegacyOrders = useCallback(async () => {
    setLoading(true);
    setResultBanner(null);
    try {
      const { data } = await fetchAllOrders();
      const shopOrders = filterOrdersForCurrentShop(data || []) as OrderRowLike[];
      setOrders(shopOrders);
    } catch (err) {
      console.error('Legacy image scan failed:', err);
      setResultBanner({
        type: 'error',
        text: 'ບໍ່ສາມາດໂຫຼດລາຍການອໍເດີໄດ້ ກະລຸນາລອງໃໝ່',
      });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (isOpen) {
      void scanLegacyOrders();
    } else {
      setQueuedMap((prev) => {
        revokeQueuedPreviews(prev);
        return {};
      });
      setRawBatchFiles([]);
      setProgressMsg(null);
      setResultBanner(null);
    }
  }, [isOpen, scanLegacyOrders, revokeQueuedPreviews]);

  // Extract all legacy image slots across current shop orders (newest first)
  const allLegacySlots = useMemo<LegacyImageSlot[]>(() => {
    const sortedOrders = [...orders].sort((a, b) => {
      const ta = new Date(a.created_at || 0).getTime();
      const tb = new Date(b.created_at || 0).getTime();
      return tb - ta;
    });

    const slots: LegacyImageSlot[] = [];
    for (const o of sortedOrders) {
      const orderCode = o.id.slice(-6).toUpperCase();
      const customerName = (o.customer_name || 'ລູກຄ້າທົ່ວໄປ').trim();
      const orderStatus = (o.status || '').trim();
      const createdAt = o.created_at || '';
      const items = Array.isArray(o.items) ? o.items : [];
      let foundItemLegacy = false;

      items.forEach((it, idx) => {
        if (!it || it.status === 'ຍົກເລີກອໍເດີ') return;
        const url = getItemImageUrl(it, o.image_url, items.length === 1);
        if (isLegacyQuotaLockedImageUrl(url)) {
          foundItemLegacy = true;
          slots.push({
            key: `${o.id}::${idx}`,
            orderId: o.id,
            itemIdx: idx,
            url,
            orderCode,
            customerName,
            itemName: (it.name || `ສິນຄ້າ #${idx + 1}`).trim(),
            orderStatus,
            createdAt,
          });
        }
      });

      if (!foundItemLegacy && o.image_url && isLegacyQuotaLockedImageUrl(o.image_url)) {
        slots.push({
          key: `${o.id}::order`,
          orderId: o.id,
          itemIdx: null,
          url: o.image_url,
          orderCode,
          customerName,
          itemName: 'ຮູບຫຼັກອໍເດີ',
          orderStatus,
          createdAt,
        });
      }
    }
    return slots;
  }, [orders]);

  const counts = useMemo(() => {
    let active = 0;
    let arrived = 0;
    let preparing = 0;
    for (const s of allLegacySlots) {
      if (!CLOSED_STATUSES.has(s.orderStatus)) active++;
      if (s.orderStatus === 'ເຄື່ອງມາຮອດແລ້ວ' || s.orderStatus === 'ຂອງມາຮອດແລ້ວ') arrived++;
      if (s.orderStatus === 'ກຽມສົ່ງເຄື່ອງ') preparing++;
    }
    return { active, arrived, preparing, all: allLegacySlots.length };
  }, [allLegacySlots]);

  const visibleSlots = useMemo(() => {
    if (filterMode === 'all') return allLegacySlots;
    if (filterMode === 'arrived') {
      return allLegacySlots.filter(
        (s) => s.orderStatus === 'ເຄື່ອງມາຮອດແລ້ວ' || s.orderStatus === 'ຂອງມາຮອດແລ້ວ'
      );
    }
    if (filterMode === 'preparing') {
      return allLegacySlots.filter((s) => s.orderStatus === 'ກຽມສົ່ງເຄື່ອງ');
    }
    return allLegacySlots.filter((s) => !CLOSED_STATUSES.has(s.orderStatus));
  }, [allLegacySlots, filterMode]);

  // Apply batch files sequentially to visibleSlots (#1, #2, #3...)
  const applyBatchFiles = useCallback(
    (files: File[], sortOrder: BatchSortOrder, targetSlots: LegacyImageSlot[]) => {
      if (!files.length || !targetSlots.length) return;
      const ordered = [...files];
      if (sortOrder === 'oldest') {
        ordered.sort((a, b) => a.lastModified - b.lastModified);
      } else if (sortOrder === 'newest') {
        ordered.sort((a, b) => b.lastModified - a.lastModified);
      }
      setQueuedMap((prev) => {
        revokeQueuedPreviews(prev);
        const next: Record<string, QueuedFile> = {};
        const count = Math.min(ordered.length, targetSlots.length);
        for (let i = 0; i < count; i++) {
          const slot = targetSlots[i];
          const f = ordered[i];
          next[slot.key] = {
            file: f,
            previewUrl: URL.createObjectURL(f),
          };
        }
        return next;
      });
    },
    [revokeQueuedPreviews]
  );

  const handleBatchFilesSelected = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []).filter((f) => f.type.startsWith('image/'));
    e.target.value = '';
    if (!files.length) return;
    setRawBatchFiles(files);
    applyBatchFiles(files, batchSortOrder, visibleSlots);
    setResultBanner({
      type: 'warn',
      text: `ຈັບຄູ່ແລ້ວ ${Math.min(files.length, visibleSlots.length)} ຮູບຕາມລຳດັບ (#1 → #${Math.min(files.length, visibleSlots.length)}) — ກວດຮູບທຽບຊ້າຍ-ຂວາແລ້ວກົດ "ບັນທຶກທັງໝົດຂຶ້ນ R2"`,
    });
  };

  const handleCycleSortOrder = () => {
    const nextOrder: BatchSortOrder =
      batchSortOrder === 'selected'
        ? 'oldest'
        : batchSortOrder === 'oldest'
        ? 'newest'
        : 'selected';
    setBatchSortOrder(nextOrder);
    if (rawBatchFiles.length > 0) {
      applyBatchFiles(rawBatchFiles, nextOrder, visibleSlots);
    }
  };

  /** Atomically writes uploaded R2 URLs into Supabase grouped by orderId (safe for multi-item orders). */
  const persistUploadedReplacements = useCallback(
    async (
      replacements: Array<{ slot: LegacyImageSlot; newR2Url: string }>
    ): Promise<{ updatedOrders: number; failedOrders: number }> => {
      const byOrder = new Map<string, Array<{ slot: LegacyImageSlot; newR2Url: string }>>();
      for (const r of replacements) {
        const list = byOrder.get(r.slot.orderId) || [];
        list.push(r);
        byOrder.set(r.slot.orderId, list);
      }

      let updatedOrders = 0;
      let failedOrders = 0;
      const nowIso = new Date().toISOString();

      for (const [orderId, list] of byOrder.entries()) {
        const existing = orders.find((o) => o.id === orderId);
        if (!existing) continue;

        const nextItems = Array.isArray(existing.items) ? existing.items.map((it) => ({ ...it })) : [];
        let nextOrderImageUrl = existing.image_url;

        for (const { slot, newR2Url } of list) {
          if (slot.itemIdx !== null && nextItems[slot.itemIdx]) {
            nextItems[slot.itemIdx] = {
              ...nextItems[slot.itemIdx],
              imageUrl: newR2Url,
              image_url: newR2Url,
            };
            delete nextItems[slot.itemIdx].image;
            if (nextItems.length === 1 && isLegacyQuotaLockedImageUrl(nextOrderImageUrl)) {
              nextOrderImageUrl = newR2Url;
            }
          } else {
            nextOrderImageUrl = newR2Url;
          }
        }

        const payload: Record<string, unknown> = {
          items: nextItems,
          status_updated_at: nowIso,
        };
        if (nextOrderImageUrl !== existing.image_url) {
          payload.image_url = nextOrderImageUrl;
        }

        const { error } = await supabase.from('orders').update(payload).eq('id', orderId);
        if (error) {
          console.error('Failed to persist rescued R2 URLs for order', orderId, error);
          failedOrders++;
        } else {
          updatedOrders++;
          setOrders((prev) =>
            prev.map((o) =>
              o.id === orderId
                ? {
                    ...o,
                    items: nextItems,
                    image_url: nextOrderImageUrl,
                    status_updated_at: nowIso,
                  }
                : o
            )
          );
        }
      }

      if (updatedOrders > 0 && typeof window !== 'undefined') {
        window.dispatchEvent(
          new CustomEvent('local_order_updated', {
            detail: { type: 'images_rescued', count: updatedOrders },
          })
        );
      }

      return { updatedOrders, failedOrders };
    },
    [orders]
  );

  // Mode A: 1-Click Auto-Rescue from local browser cache -> Cloudflare R2
  const handleAutoRescueFromCache = async () => {
    if (autoRunning || savingBatch || visibleSlots.length === 0) return;
    setAutoRunning(true);
    setResultBanner(null);

    let rescuedCount = 0;
    let skippedCount = 0;
    const uploadedBatch: Array<{ slot: LegacyImageSlot; newR2Url: string }> = [];

    try {
      for (let i = 0; i < visibleSlots.length; i++) {
        const slot = visibleSlots[i];
        setProgressMsg(
          `ກຳລັງກວດແຄຊ ${i + 1}/${visibleSlots.length} (ຍ້າຍແລ້ວ ${rescuedCount} • ຂ້າມ ${skippedCount})`
        );
        const cachedFile = await tryExtractCachedImageFile(
          slot.url,
          `rescue_${slot.orderCode}_${slot.itemIdx ?? 'main'}`
        );
        if (!cachedFile) {
          skippedCount++;
          continue;
        }
        try {
          const newR2Url = await uploadImageDirect(cachedFile);
          if (newR2Url && !isLegacyQuotaLockedImageUrl(newR2Url)) {
            uploadedBatch.push({ slot, newR2Url });
            rescuedCount++;
          } else {
            skippedCount++;
          }
        } catch {
          skippedCount++;
        }
      }

      if (uploadedBatch.length > 0) {
        setProgressMsg(`ກຳລັງບັນທຶກລິ້ງ R2 ໃໝ່ ${uploadedBatch.length} ຮູບລົງຖານຂໍ້ມູນ...`);
        await persistUploadedReplacements(uploadedBatch);
      }

      if (rescuedCount > 0 && skippedCount === 0) {
        setResultBanner({
          type: 'success',
          text: `🎉 ຍ້າຍຮູບອັດຕະໂນມັດຂຶ້ນ Cloudflare R2 ສຳເລັດຄົບທັງໝົດ ${rescuedCount} ຮູບແລ້ວ! ພະນັກງານທຸກເຄື່ອງເບິ່ງເຫັນທັນທີ`,
        });
      } else if (rescuedCount > 0) {
        setResultBanner({
          type: 'warn',
          text: `✅ ຍ້າຍອັດຕະໂນມັດໄດ້ ${rescuedCount} ຮູບ • ຍັງເຫຼືອ ${skippedCount} ຮູບທີ່ Chrome ລ໋ອກ CORS — ໃຊ້ໂໝດກົດຄ້າງບັນທຶກແລ້ວ "ເລືອກຫຼາຍຮູບຕາມລຳດັບ" ດ້ານລຸ່ມໄດ້ເລີຍ`,
        });
      } else {
        setResultBanner({
          type: 'warn',
          text: `Chrome ບລັອກການອ່ານແຄຊອັດຕະໂນມັດ (${skippedCount} ຮູບ) ເນື່ອງຈາກຮູບຖືກແຄຊແບບບໍ່ມີ CORS — ກະລຸນາກົດຄ້າງທີ່ຮູບດ້ານລຸ່ມເພື່ອບັນທຶກຕາມລຳດັບ #1, #2, #3 ແລ້ວກົດ "ເລືອກຫຼາຍຮູບຕາມລຳດັບ" ເພື່ອອັບຂຶ້ນ R2 ທີດຽວໄດ້ເລີຍ`,
        });
      }
    } finally {
      setProgressMsg(null);
      setAutoRunning(false);
    }
  };

  // Mode B (Batch): Upload all queued replacement photos to Cloudflare R2
  const queuedEntries = useMemo(
    () =>
      visibleSlots
        .filter((s) => Boolean(queuedMap[s.key]))
        .map((s) => ({ slot: s, queued: queuedMap[s.key] })),
    [visibleSlots, queuedMap]
  );

  const handleSaveAllQueued = async () => {
    if (savingBatch || autoRunning || queuedEntries.length === 0) return;
    setSavingBatch(true);
    setResultBanner(null);
    const uploadedBatch: Array<{ slot: LegacyImageSlot; newR2Url: string }> = [];
    let failedUpload = 0;

    try {
      for (let i = 0; i < queuedEntries.length; i++) {
        const { slot, queued } = queuedEntries[i];
        setProgressMsg(
          `ກຳລັງອັບໂຫຼດຂຶ້ນ R2 (${i + 1}/${queuedEntries.length}) • #${slot.orderCode}...`
        );
        try {
          const newR2Url = await uploadImageDirect(queued.file);
          if (newR2Url) {
            uploadedBatch.push({ slot, newR2Url });
          } else {
            failedUpload++;
          }
        } catch {
          failedUpload++;
        }
      }

      if (uploadedBatch.length > 0) {
        setProgressMsg(`ກຳລັງບັນທຶກລົງຖານຂໍ້ມູນ ${uploadedBatch.length} ຮູບ...`);
        await persistUploadedReplacements(uploadedBatch);
        const doneKeys = new Set(uploadedBatch.map((u) => u.slot.key));
        setQueuedMap((prev) => {
          const next = { ...prev };
          doneKeys.forEach((k) => {
            if (next[k]) {
              try {
                URL.revokeObjectURL(next[k].previewUrl);
              } catch {}
              delete next[k];
            }
          });
          return next;
        });
        setRawBatchFiles([]);
      }

      setResultBanner({
        type: failedUpload > 0 ? 'warn' : 'success',
        text:
          failedUpload > 0
            ? `ບັນທຶກຂຶ້ນ R2 ສຳເລັດ ${uploadedBatch.length} ຮູບ, ລົ້ມເຫຼວ ${failedUpload} ຮູບ`
            : `🎉 ບັນທຶກຂຶ້ນ Cloudflare R2 ສຳເລັດຄົບ ${uploadedBatch.length} ຮູບແລ້ວ! ພະນັກງານທຸກເຄື່ອງເບິ່ງເຫັນທັນທີ`,
      });
    } finally {
      setProgressMsg(null);
      setSavingBatch(false);
    }
  };

  // Mode B (Single): Replace 1 image immediately
  const handleSingleFileSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    const slot = singleTargetSlotRef.current;
    if (!file || !slot) return;
    setSingleSavingKey(slot.key);
    setResultBanner(null);
    try {
      const newR2Url = await uploadImageDirect(file);
      await persistUploadedReplacements([{ slot, newR2Url }]);
      setResultBanner({
        type: 'success',
        text: `✅ ອັບເດດຮູບ #${slot.orderCode} (${slot.itemName}) ຂຶ້ນ Cloudflare R2 ສຳເລັດ!`,
      });
    } catch (err: any) {
      setResultBanner({
        type: 'error',
        text: `ອັບໂຫຼດບໍ່ສຳເລັດ: ${err?.message || 'ກະລຸນາລອງໃໝ່'}`,
      });
    } finally {
      setSingleSavingKey(null);
    }
  };

  const sortOrderLabel =
    batchSortOrder === 'selected'
      ? 'ຕາມລຳດັບທີ່ເລືອກ'
      : batchSortOrder === 'oldest'
      ? 'ເກົ່າ → ໃໝ່'
      : 'ໃໝ່ → ເກົ່າ';

  return (
    <BaseModal
      isOpen={isOpen}
      onClose={() => {
        if (!autoRunning && !savingBatch) onClose();
      }}
      title="ກູ້ຄືນຮູບເກົ່າຂຶ້ນ Cloudflare R2"
      icon={<CloudUpload className="w-5 h-5 text-amber-500" />}
      maxWidth="max-w-2xl"
    >
      <div className="space-y-3">
        {/* Warning Strip: Do not clear cache */}
        <div className="px-3 py-2.5 rounded-xl bg-amber-50/90 dark:bg-amber-950/35 border border-amber-200 dark:border-amber-500/35 text-[11.5px] text-amber-900 dark:text-amber-200 flex items-start gap-2">
          <AlertTriangle className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
          <div className="leading-snug">
            <strong>ສຳລັບແອັດມິນເທົ່ານັ້ນ:</strong> ເປີດໜ້ານີ້ບົນເຄື່ອງທີ່ຍັງເຫັນຮູບເກົ່າຢູ່ (ຫ້າມລ້າງແຄຊ Chrome) ແລ້ວກົດ <strong>&ldquo;ຍ້າຍອັດຕະໂນມັດ&rdquo;</strong> ຫຼື ກົດຄ້າງບັນທຶກຮູບຕາມລຳດັບ #1, #2, #3 ແລ້ວອັບໂຫຼດຂຶ້ນ R2 ທີດຽວ
          </div>
        </div>

        {/* Status Filter Pills */}
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <div className="flex items-center gap-1 flex-wrap">
            {(
              [
                { id: 'active', label: 'ອໍເດີຄ້າງຢູ່', count: counts.active },
                { id: 'arrived', label: 'ມາຮອດແລ້ວ', count: counts.arrived },
                { id: 'preparing', label: 'ກຽມສົ່ງ', count: counts.preparing },
                { id: 'all', label: 'ທັງໝົດ', count: counts.all },
              ] as const
            ).map((f) => {
              const active = filterMode === f.id;
              return (
                <button
                  key={f.id}
                  type="button"
                  disabled={autoRunning || savingBatch}
                  onClick={() => {
                    setFilterMode(f.id);
                    setQueuedMap((prev) => {
                      revokeQueuedPreviews(prev);
                      return {};
                    });
                    setRawBatchFiles([]);
                  }}
                  className={`h-7.5 px-2.5 rounded-full text-[11px] font-bold border inline-flex items-center gap-1 cursor-pointer transition-all ${
                    active
                      ? 'bg-slate-900 dark:bg-white text-white dark:text-slate-900 border-slate-900 dark:border-white'
                      : 'bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700'
                  }`}
                >
                  <span>{f.label}</span>
                  <span className="tabular-nums opacity-80">({f.count})</span>
                </button>
              );
            })}
          </div>

          <button
            type="button"
            disabled={loading || autoRunning || savingBatch}
            onClick={() => void scanLegacyOrders()}
            className="h-7.5 px-2.5 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-600 dark:text-slate-300 text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>ສະແກນໃໝ່</span>
          </button>
        </div>

        {/* Action Bar: Mode A (Auto) + Mode B (Sequential Batch Picker) */}
        {visibleSlots.length > 0 && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            <button
              type="button"
              disabled={autoRunning || savingBatch}
              onClick={() => void handleAutoRescueFromCache()}
              className="h-10 px-3 rounded-xl bg-gradient-to-r from-indigo-600 to-violet-600 hover:from-indigo-700 hover:to-violet-700 text-white text-xs font-extrabold shadow-xs inline-flex items-center justify-center gap-1.5 cursor-pointer active:scale-[0.98] disabled:opacity-55"
            >
              {autoRunning ? (
                <Loader2 className="w-4 h-4 animate-spin shrink-0" />
              ) : (
                <Sparkles className="w-4 h-4 shrink-0" />
              )}
              <span>ຍ້າຍຈາກແຄຊຂຶ້ນ R2 ອັດຕະໂນມັດ ({visibleSlots.length})</span>
            </button>

            <button
              type="button"
              disabled={autoRunning || savingBatch}
              onClick={() => batchInputRef.current?.click()}
              className="h-10 px-3 rounded-xl bg-gradient-to-r from-amber-500 to-orange-500 hover:from-amber-600 hover:to-orange-600 text-white text-xs font-extrabold shadow-xs inline-flex items-center justify-center gap-1.5 cursor-pointer active:scale-[0.98] disabled:opacity-55"
            >
              <ImagePlus className="w-4 h-4 shrink-0" />
              <span>ເລືອກຫຼາຍຮູບຕາມລຳດັບ (#1 → #{visibleSlots.length})</span>
            </button>
          </div>
        )}

        {/* Hidden file inputs */}
        <input
          ref={batchInputRef}
          type="file"
          multiple
          accept="image/*"
          onChange={handleBatchFilesSelected}
          className="hidden"
        />
        <input
          ref={singleInputRef}
          type="file"
          accept="image/*"
          onChange={handleSingleFileSelected}
          className="hidden"
        />

        {/* Batch Confirm Strip (when replacement photos are queued) */}
        {queuedEntries.length > 0 && (
          <div className="p-2.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/35 border border-emerald-200 dark:border-emerald-500/40 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 flex-wrap">
              <button
                type="button"
                disabled={savingBatch}
                onClick={handleCycleSortOrder}
                className="h-8 px-2.5 rounded-lg bg-white dark:bg-slate-800 border border-emerald-300/80 dark:border-emerald-600/40 text-emerald-700 dark:text-emerald-300 text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer"
                title="ສະຫຼັບລຳດັບການຈັບຄູ່ຮູບ"
              >
                <ArrowUpDown className="w-3.5 h-3.5" />
                <span>ລຳດັບ: {sortOrderLabel}</span>
              </button>
              <button
                type="button"
                disabled={savingBatch}
                onClick={() => {
                  setQueuedMap((prev) => {
                    revokeQueuedPreviews(prev);
                    return {};
                  });
                  setRawBatchFiles([]);
                }}
                className="h-8 px-2 rounded-lg bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-500 text-[11px] font-bold cursor-pointer"
              >
                ລ້າງຄິວ
              </button>
            </div>

            <button
              type="button"
              disabled={savingBatch || autoRunning}
              onClick={() => void handleSaveAllQueued()}
              className="h-9 px-3.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-black shadow-sm inline-flex items-center gap-1.5 cursor-pointer active:scale-95 disabled:opacity-55"
            >
              {savingBatch ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <CheckCircle2 className="w-4 h-4" />
              )}
              <span>ບັນທຶກທັງໝົດຂຶ້ນ R2 ({queuedEntries.length} ຮູບ)</span>
            </button>
          </div>
        )}

        {/* Progress / Feedback Banner */}
        {progressMsg && (
          <div className="px-3 py-2 rounded-xl bg-blue-50 dark:bg-blue-950/40 border border-blue-200 dark:border-blue-500/35 text-xs font-bold text-blue-700 dark:text-blue-300 flex items-center gap-2">
            <Loader2 className="w-4 h-4 animate-spin shrink-0" />
            <span>{progressMsg}</span>
          </div>
        )}
        {resultBanner && (
          <div
            className={`px-3 py-2 rounded-xl border text-xs font-bold leading-snug ${
              resultBanner.type === 'success'
                ? 'bg-emerald-50 dark:bg-emerald-950/35 border-emerald-200 dark:border-emerald-500/35 text-emerald-700 dark:text-emerald-300'
                : resultBanner.type === 'error'
                ? 'bg-rose-50 dark:bg-rose-950/35 border-rose-200 dark:border-rose-500/35 text-rose-700 dark:text-rose-300'
                : 'bg-amber-50 dark:bg-amber-950/35 border-amber-200 dark:border-amber-500/35 text-amber-800 dark:text-amber-200'
            }`}
          >
            {resultBanner.text}
          </div>
        )}

        {/* List of Legacy Images */}
        <div className="max-h-[48vh] overflow-y-auto space-y-2 pr-0.5">
          {loading ? (
            <div className="py-12 flex flex-col items-center justify-center gap-2 text-slate-400">
              <Loader2 className="w-6 h-6 animate-spin text-amber-500" />
              <span className="text-xs font-bold">ກຳລັງສະແກນຫາຮູບເກົ່າຈາກ Supabase...</span>
            </div>
          ) : visibleSlots.length === 0 ? (
            <div className="py-12 text-center rounded-2xl bg-emerald-50/70 dark:bg-emerald-950/20 border border-emerald-200/80 dark:border-emerald-500/30 space-y-1.5 px-4">
              <CheckCircle2 className="w-9 h-9 text-emerald-500 mx-auto" />
              <p className="text-sm font-black text-emerald-700 dark:text-emerald-300">
                ບໍ່ມີຮູບເກົ່າຄ້າງໃນໝວດນີ້ແລ້ວ!
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                ຮູບສິນຄ້າທັງໝົດຢູ່ບົນ Cloudflare R2 ຮຽບຮ້ອຍ ພະນັກງານທຸກເຄື່ອງເບິ່ງເຫັນປົກກະຕິ
              </p>
            </div>
          ) : (
            visibleSlots.map((slot, idx) => {
              const queued = queuedMap[slot.key];
              const isSavingThis = singleSavingKey === slot.key;
              return (
                <div
                  key={slot.key}
                  className={`p-2.5 rounded-2xl border flex items-center gap-2.5 transition-colors ${
                    queued
                      ? 'bg-emerald-50/60 dark:bg-emerald-950/25 border-emerald-300 dark:border-emerald-500/40'
                      : 'bg-white dark:bg-slate-800/70 border-slate-200/80 dark:border-slate-700/70'
                  }`}
                >
                  {/* Sequence Number */}
                  <span className="w-7 h-7 rounded-lg bg-slate-900 dark:bg-white text-white dark:text-slate-900 text-xs font-black font-mono flex items-center justify-center shrink-0">
                    {idx + 1}
                  </span>

                  {/* Cached Original Image (native <img> without crossOrigin so Chrome displays opaque cached image & allows long-press Save) */}
                  <div className="relative w-14 h-14 rounded-xl overflow-hidden border border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-900 shrink-0 flex items-center justify-center">
                    <img
                      src={slot.url}
                      alt={slot.itemName}
                      className="w-full h-full object-cover"
                      onError={(e) => {
                        (e.currentTarget as HTMLImageElement).style.display = 'none';
                      }}
                    />
                    <ImageIcon className="w-5 h-5 text-slate-300 absolute -z-10" />
                  </div>

                  {/* Side-by-side new preview if queued */}
                  {queued && (
                    <>
                      <ArrowRight className="w-4 h-4 text-emerald-500 shrink-0" />
                      <div className="relative w-14 h-14 rounded-xl overflow-hidden border-2 border-emerald-500 bg-white shrink-0">
                        <img
                          src={queued.previewUrl}
                          alt="ຮູບໃໝ່"
                          className="w-full h-full object-cover"
                        />
                        <button
                          type="button"
                          onClick={() => {
                            setQueuedMap((prev) => {
                              const next = { ...prev };
                              if (next[slot.key]) {
                                try {
                                  URL.revokeObjectURL(next[slot.key].previewUrl);
                                } catch {}
                                delete next[slot.key];
                              }
                              return next;
                            });
                          }}
                          className="absolute top-0.5 right-0.5 w-4.5 h-4.5 rounded-full bg-slate-900/75 text-white flex items-center justify-center cursor-pointer"
                          title="ຍົກເລີກຮູບນີ້"
                        >
                          <X className="w-3 h-3" />
                        </button>
                      </div>
                    </>
                  )}

                  {/* Order & Item Info */}
                  <div className="min-w-0 flex-1 space-y-0.5">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <span className="text-[10px] font-mono font-black px-1.5 py-0.5 rounded bg-blue-50 dark:bg-blue-500/15 text-blue-600 dark:text-blue-300">
                        #{slot.orderCode}
                      </span>
                      <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-700 text-slate-600 dark:text-slate-300 truncate max-w-[120px]">
                        {slot.orderStatus || 'ບໍ່ມີສະຖານະ'}
                      </span>
                    </div>
                    <p className="text-xs font-extrabold text-slate-900 dark:text-white truncate">
                      {slot.itemName}
                    </p>
                    <p className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 truncate">
                      {slot.customerName}
                    </p>
                  </div>

                  {/* Single Replace Button */}
                  <button
                    type="button"
                    disabled={isSavingThis || autoRunning || savingBatch}
                    onClick={() => {
                      singleTargetSlotRef.current = slot;
                      singleInputRef.current?.click();
                    }}
                    className="h-8 px-2.5 rounded-xl bg-slate-100 dark:bg-slate-700 hover:bg-blue-600 hover:text-white text-slate-700 dark:text-slate-200 text-[11px] font-extrabold inline-flex items-center gap-1 shrink-0 cursor-pointer active:scale-95 disabled:opacity-50 transition-colors"
                    title="ເລືອກ 1 ຮູບອັບຂຶ້ນ R2 ແທນທັນທີ"
                  >
                    {isSavingThis ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <ImagePlus className="w-3.5 h-3.5" />
                    )}
                    <span className="hidden xs:inline sm:inline">ປ່ຽນຮູບ</span>
                  </button>
                </div>
              );
            })
          )}
        </div>
      </div>
    </BaseModal>
  );
}
