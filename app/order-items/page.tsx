'use client';

import React, { Suspense, useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { supabase } from '@/app/lib/supabase';
import { normalizeLaoPhone, getWhatsAppNumber } from '@/app/lib/phoneUtils';
import { decodeShortCodeToHexPrefix, extractShortCodeFromPathname } from '@/app/lib/shortLinkUtils';
import { uploadImageDirect } from '@/app/lib/uploadImage';
import { copyToClipboard } from '@/app/lib/clipboard';
import { ImageGalleryModal, GalleryImage } from '@/app/components/ImageGalleryModal';
import { ResilientImage } from '@/app/components/ResilientImage';
import {
  CLOSED_ORDER_STATUSES,
  SanitizedCustomerOrderItem,
  fetchShopBrandingForOrder,
  isItemArrivedStatus,
  isItemLockedForCustomer,
  isOrderEditableByCustomer,
  mergeCustomerSubmittedItems,
  sanitizeOrderItemForCustomer,
  setCustomerItemsSubmittedInNotes,
} from '@/app/lib/orderLinkUtils';
import {
  parseOrderDiscount,
  computeDiscountAmount,
  getDiscountLabel,
} from '@/app/lib/discountUtils';
import WhatsAppIcon from '@/app/storefront/components/WhatsAppIcon';
import {
  AlertCircle,
  Calculator,
  Camera,
  Check,
  CheckCircle2,
  Copy,
  ExternalLink,
  ImagePlus,
  Lock,
  Package,
  Pencil,
  Plus,
  Send,
  ShoppingBag,
  Trash2,
  User,
  X,
} from 'lucide-react';

interface OrderHeaderData {
  id: string;
  customer_name: string;
  phone: string;
  customer_phone?: string;
  status?: string;
  notes?: string;
  deposit?: number;
  order_date?: string;
  created_at?: string;
}

function createEmptyItem(): SanitizedCustomerOrderItem {
  return {
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    name: '',
    description: '',
    qty: 1,
    price: 0,
    status: 'ຮັບອໍເດີແລ້ວ',
    imageUrl: '',
    added_by: 'customer',
  };
}

function OrderItemsContent() {
  const searchParams = useSearchParams();
  const queryOrderId = searchParams.get('id') || searchParams.get('orderId') || '';
  const queryPublicToken = (searchParams.get('token') || '').trim();
  const queryShortCode = (searchParams.get('c') || '').trim();
  const pathShortCode = useMemo(
    () => (typeof window !== 'undefined' ? extractShortCodeFromPathname(window.location.pathname, 'i') : ''),
    []
  );
  const shortCode = queryShortCode || pathShortCode;
  const [resolvedOrderId, setResolvedOrderId] = useState(queryOrderId);
  const [resolvedPublicToken, setResolvedPublicToken] = useState(queryPublicToken);
  const orderId = resolvedOrderId || queryOrderId;
  const publicToken = resolvedPublicToken || queryPublicToken;

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [order, setOrder] = useState<OrderHeaderData | null>(null);
  const [items, setItems] = useState<SanitizedCustomerOrderItem[]>([]);

  // Shop branding (resolved strictly from public shop profile via order's shop_id)
  const [shopSlug, setShopSlug] = useState('');
  const [shopName, setShopName] = useState('');
  const [shopPhone, setShopPhone] = useState('');
  const [shopLogo, setShopLogo] = useState('');

  // Upload tracking + local object URL previews
  const [uploadingIds, setUploadingIds] = useState<Record<string, boolean>>({});
  const [localPreviews, setLocalPreviews] = useState<Record<string, string>>({});
  const localPreviewsRef = useRef<Record<string, string>>({});
  const [bulkUploadingCount, setBulkUploadingCount] = useState(0);

  // Form flow state
  const [attemptedSubmit, setAttemptedSubmit] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [actionToast, setActionToast] = useState<string | null>(null);
  const savedServerIdsRef = useRef<Set<string>>(new Set());
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [lastWaUrl, setLastWaUrl] = useState('');
  const [lastWaText, setLastWaText] = useState('');
  const [copiedMsg, setCopiedMsg] = useState(false);
  const [galleryImages, setGalleryImages] = useState<GalleryImage[]>([]);
  const [galleryIndex, setGalleryIndex] = useState(0);
  const [selectedItemIds, setSelectedItemIds] = useState<string[]>([]);
  const [confirmDialog, setConfirmDialog] = useState<{
    title: string;
    message: string;
    confirmLabel: string;
    onConfirm: () => void;
  } | null>(null);

  useEffect(() => {
    localPreviewsRef.current = localPreviews;
  }, [localPreviews]);

  useEffect(() => {
    return () => {
      Object.values(localPreviewsRef.current).forEach((url) => {
        try {
          URL.revokeObjectURL(url);
        } catch {}
      });
    };
  }, []);

  useEffect(() => {
    const shortHexPrefix = !queryOrderId && shortCode ? decodeShortCodeToHexPrefix(shortCode) : null;
    if (!queryOrderId && !shortHexPrefix) {
      setLoading(false);
      setErrorMsg('ບໍ່ພົບລະຫັດອໍເດີ ກະລຸນາກວດສອບລິ້ງທີ່ໄດ້ຮັບຈາກທາງຮ້ານ');
      return;
    }

    let cancelled = false;
    let liveChannel: ReturnType<typeof supabase.channel> | null = null;

    const attachRealtime = (targetId: string) => {
      if (!targetId || liveChannel || cancelled) return;
      liveChannel = supabase
        .channel(`order_items_live_${targetId}`)
        .on(
          'postgres_changes',
          { event: 'UPDATE', schema: 'public', table: 'orders', filter: `id=eq.${targetId}` },
          () => {
            fetchOrder(true);
          }
        )
        .subscribe();
    };

    const fetchOrder = async (silent: boolean = false) => {
      if (!silent) {
        setLoading(true);
        setErrorMsg('');
      }
      try {
        const { data: rpcData, error } = queryOrderId
          ? await supabase.rpc('get_public_order', {
              p_order_id: queryOrderId,
              ...(queryPublicToken ? { p_token: queryPublicToken } : {}),
            })
          : await supabase.rpc('get_public_order_by_code', {
              p_hex_prefix: shortHexPrefix,
            });
        const data = rpcData as any;

        if (cancelled) return;

        if (error || !data) {
          if (!silent) {
            setErrorMsg('ບໍ່ພົບຂໍ້ມູນອໍເດີນີ້ໃນລະບົບ ຫຼື ອໍເດີອາດຖືກລຶບແລ້ວ');
          }
          return;
        }

        if (data.id) {
          setResolvedOrderId(String(data.id));
          attachRealtime(String(data.id));
        }
        if (typeof data.public_token === 'string' && data.public_token.trim()) {
          setResolvedPublicToken(data.public_token.trim());
        }

        setOrder({
          id: data.id,
          customer_name: data.customer_name || 'ລູກຄ້າທົ່ວໄປ',
          phone: data.phone || '',
          customer_phone: data.customer_phone || '',
          status: data.status || 'ຮັບອໍເດີແລ້ວ',
          notes: data.notes || '',
          deposit: Number(data.deposit || 0),
          order_date: data.order_date,
          created_at: data.created_at,
        });

        const serverSanitized = Array.isArray(data.items)
          ? data.items.map((it: any, idx: number) => sanitizeOrderItemForCustomer(it, idx, data.status))
          : [];
        const prevServerIds = savedServerIdsRef.current;
        savedServerIdsRef.current = new Set(serverSanitized.map((it: any) => it.id));

        if (!silent) {
          setItems(serverSanitized);
          const branding = await fetchShopBrandingForOrder(data);
          setShopSlug(branding.shopSlug || '');
          setShopName(branding.shopName || '');
          setShopPhone(branding.shopPhone || '');
          if (branding.shopName && typeof document !== 'undefined') {
            document.title = `${branding.shopName} • ເພີ່ມລາຍການສິນຄ້າ`;
          }
          if (branding.shopLogo) setShopLogo(branding.shopLogo);
        } else {
          // Live sync: update priced/locked/arrived items & newly added shop items without discarding customer's unsaved drafts
          setItems((prevItems) => {
            const nextEditable = isOrderEditableByCustomer({ status: data.status, notes: data.notes });
            const merged: SanitizedCustomerOrderItem[] = [];
            const seen = new Set<string>();

            for (const srv of serverSanitized) {
              seen.add(srv.id);
              const local = prevItems.find((x) => x.id === srv.id);
              if (!local || isItemLockedForCustomer(srv, nextEditable)) {
                merged.push(srv);
              } else {
                // Keep customer's unsaved text/photo edits on unlocked items while updating server status/price
                merged.push({
                  ...local,
                  price: srv.price,
                  status: srv.status,
                });
              }
            }

            // Preserve unsaved local drafts not yet on server
            for (const local of prevItems) {
              if (!seen.has(local.id) && !prevServerIds.has(local.id)) {
                merged.push(local);
              }
            }
            return merged;
          });
        }
      } catch (err) {
        if (!silent) {
          console.error('Error loading order for customer item entry:', err);
          setErrorMsg('ເກີດຂໍ້ຜິດພາດໃນການດຶງຂໍ້ມູນອໍເດີ ກະລຸນາລອງໃໝ່ອີກຄັ້ງ');
        }
      } finally {
        if (!silent) setLoading(false);
      }
    };

    fetchOrder(false);
    if (queryOrderId) {
      attachRealtime(queryOrderId);
    }

    const handleVisible = () => {
      if (document.visibilityState === 'visible') {
        fetchOrder(true);
      }
    };
    document.addEventListener('visibilitychange', handleVisible);
    window.addEventListener('focus', handleVisible);

    return () => {
      cancelled = true;
      if (liveChannel) supabase.removeChannel(liveChannel);
      document.removeEventListener('visibilitychange', handleVisible);
      window.removeEventListener('focus', handleVisible);
    };
  }, [queryOrderId, queryPublicToken, shortCode]);

  const orderEditable = isOrderEditableByCustomer(order);
  const uploadingCount = Object.values(uploadingIds).filter(Boolean).length + bulkUploadingCount;
  const totalPieces = items.reduce((sum, it) => sum + Math.max(1, Number(it.qty) || 1), 0);
  const itemsSubtotal = items.reduce(
    (sum, it) => sum + (Number(it.price) || 0) * Math.max(1, Number(it.qty) || 1),
    0
  );
  const orderDiscount = parseOrderDiscount(order?.notes);
  const discountAmount = computeDiscountAmount(itemsSubtotal, orderDiscount);
  const totalSales = Math.max(0, itemsSubtotal - discountAmount);
  const depositAmount = Math.max(0, Number(order?.deposit || 0));
  const remainingAmount = Math.max(0, totalSales - depositAmount);
  const unpricedCount = items.filter((it) => !(Number(it.price) > 0)).length;
  const arrivedItemsList = items.filter((it) => isItemArrivedStatus(it.status, order?.status));
  const arrivedCount = arrivedItemsList.length;
  const arrivedPieces = arrivedItemsList.reduce((sum, it) => sum + Math.max(1, Number(it.qty) || 1), 0);
  const arrivedSales = arrivedItemsList.reduce(
    (sum, it) => sum + (Number(it.price) || 0) * Math.max(1, Number(it.qty) || 1),
    0
  );

  // Customer tap-to-sum calculator for priced items
  const pricedItems = items.filter((it) => Number(it.price) > 0);
  const selectedIdSet = new Set(selectedItemIds);
  const selectedPricedItems = items
    .map((it, idx) => ({ item: it, index: idx }))
    .filter(({ item }) => Number(item.price) > 0 && selectedIdSet.has(item.id));
  const selectedTotalAmount = selectedPricedItems.reduce(
    (sum, { item }) => sum + (Number(item.price) || 0) * Math.max(1, Number(item.qty) || 1),
    0
  );
  const selectedTotalPieces = selectedPricedItems.reduce(
    (sum, { item }) => sum + Math.max(1, Number(item.qty) || 1),
    0
  );

  const toggleSelectPricedItem = (id: string) => {
    setSelectedItemIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  const selectAllPricedItems = () => {
    setSelectedItemIds(pricedItems.map((it) => it.id));
  };

  const clearSelectedItems = () => {
    setSelectedItemIds([]);
  };

  const setItemField = (
    id: string,
    key: keyof SanitizedCustomerOrderItem,
    val: string | number
  ) => {
    setItems((prev) =>
      prev.map((it) => {
        if (it.id !== id) return it;
        if (isItemLockedForCustomer(it, orderEditable)) return it;
        return { ...it, [key]: val };
      })
    );
  };

  const showActionToast = (msg: string) => {
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    setActionToast(msg);
    toastTimerRef.current = setTimeout(() => setActionToast(null), 2200);
  };

  const openGalleryForItem = (clickedItemId: string) => {
    const imgs: GalleryImage[] = [];
    let targetIndex = 0;
    items.forEach((it, idx) => {
      const src = localPreviews[it.id] || it.imageUrl;
      if (src) {
        if (it.id === clickedItemId) targetIndex = imgs.length;
        imgs.push({
          url: src,
          title: it.name || `ສິນຄ້າ #${idx + 1}`,
          subtitle: Number(it.price) > 0 ? `${Number(it.price).toLocaleString()} ₭` : undefined,
        });
      }
    });
    if (imgs.length > 0) {
      setGalleryImages(imgs);
      setGalleryIndex(targetIndex);
    }
  };

  const requestDeletePhoto = (item: SanitizedCustomerOrderItem, idx: number) => {
    if (isItemLockedForCustomer(item, orderEditable)) return;
    setConfirmDialog({
      title: '🗑️ ຍືນຍັນການລຶບຮູບ?',
      message: `ຕ້ອງການລຶບຮູບພາບຂອງ "${item.name || `ສິນຄ້າ #${idx + 1}`}" ອອກແທ້ບໍ?`,
      confirmLabel: 'ລຶບຮູບເລີຍ',
      onConfirm: () => {
        setConfirmDialog(null);
        setItemField(item.id, 'imageUrl', '');
        showActionToast('ລຶບຮູບພາບແລ້ວ ✅');
      },
    });
  };

  const requestDeleteItem = (item: SanitizedCustomerOrderItem, idx: number) => {
    if (isItemLockedForCustomer(item, orderEditable) || deletingId) return;
    setConfirmDialog({
      title: '🗑️ ຍືນຍັນການລຶບລາຍການ?',
      message: `ຕ້ອງການລຶບ "${item.name || `ສິນຄ້າ #${idx + 1}`}" ອອກຈາກອໍເດີແທ້ບໍ?`,
      confirmLabel: 'ລຶບລາຍການ',
      onConfirm: () => {
        setConfirmDialog(null);
        void removeItem(item.id);
      },
    });
  };

  const removeItem = async (id: string) => {
    const target = items.find((it) => it.id === id);
    if (!target || isItemLockedForCustomer(target, orderEditable) || deletingId) return;

    const wasSavedOnServer = savedServerIdsRef.current.has(id);
    const prevItems = items;
    const nextLocalItems = items.filter((it) => it.id !== id);

    setItems(nextLocalItems);

    if (localPreviews[id]) {
      try {
        URL.revokeObjectURL(localPreviews[id]);
      } catch {}
      setLocalPreviews((prev) => {
        const next = { ...prev };
        delete next[id];
        return next;
      });
    }

    if (!wasSavedOnServer || !order) {
      showActionToast('ລຶບລາຍການແລ້ວ ✅');
      return;
    }

    setDeletingId(id);
    try {
      const serverSyncItems = nextLocalItems.filter((it) => savedServerIdsRef.current.has(it.id));
      const { data: rpcRes, error: updateErr } = await supabase.rpc('update_public_order_items', {
        p_order_id: order.id,
        p_items: serverSyncItems,
        p_submitted: true,
        ...(publicToken ? { p_token: publicToken } : {}),
      });

      if (updateErr) {
        if (String(updateErr.message || '').includes('ORDER_LOCKED')) {
          setItems(prevItems);
          showActionToast('ອໍເດີນີ້ຖືກລັອກແລ້ວ ບໍ່ສາມາດລຶບລາຍການໄດ້');
          return;
        }
        throw updateErr;
      }

      const resObj = (rpcRes && typeof rpcRes === 'object' ? rpcRes : {}) as Record<string, any>;
      savedServerIdsRef.current.delete(id);
      if (typeof resObj.notes === 'string') {
        setOrder((prev) => (prev ? { ...prev, notes: resObj.notes } : prev));
      }
      showActionToast('ລຶບອອກຈາກອໍເດີແລ້ວ ✅');
    } catch (err: any) {
      console.error('Error deleting saved item:', err);
      setItems(prevItems);
      showActionToast('ບໍ່ສາມາດລຶບລາຍການໄດ້: ' + (err?.message || 'ກະລຸນາລອງໃໝ່'));
    } finally {
      setDeletingId(null);
    }
  };

  const addSingleItem = () => {
    if (!orderEditable) return;
    const newItem = createEmptyItem();
    setItems((prev) => [...prev, newItem]);
    setTimeout(() => {
      document
        .getElementById(`item-card-${newItem.id}`)
        ?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }, 60);
  };

  const handleSingleImageUpload = async (
    itemId: string,
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !file.type.startsWith('image/')) return;

    const preview = URL.createObjectURL(file);
    setLocalPreviews((prev) => {
      if (prev[itemId]) {
        try {
          URL.revokeObjectURL(prev[itemId]);
        } catch {}
      }
      return { ...prev, [itemId]: preview };
    });
    setUploadingIds((prev) => ({ ...prev, [itemId]: true }));

    try {
      const url = await uploadImageDirect(file, shopSlug);
      setItems((prev) =>
        prev.map((it) => (it.id === itemId ? { ...it, imageUrl: url } : it))
      );
    } catch (err) {
      console.error('Failed to upload item image:', err);
      showActionToast('❌ ອັບໂຫຼດຮູບບໍ່ສຳເລັດ ກະລຸນາລອງໃໝ່');
    } finally {
      setUploadingIds((prev) => {
        const next = { ...prev };
        delete next[itemId];
        return next;
      });
      setLocalPreviews((prev) => {
        if (prev[itemId]) {
          try {
            URL.revokeObjectURL(prev[itemId]);
          } catch {}
        }
        const next = { ...prev };
        delete next[itemId];
        return next;
      });
    }
  };

  const handleBulkImageUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []).filter((f) =>
      f.type.startsWith('image/')
    );
    e.target.value = '';
    if (!files.length || !orderEditable) return;

    const created: { item: SanitizedCustomerOrderItem; file: File; preview: string }[] =
      files.map((file, idx) => {
        const item = {
          ...createEmptyItem(),
          id: `${Date.now()}-${idx}-${Math.random().toString(36).slice(2, 7)}`,
        };
        const preview = URL.createObjectURL(file);
        return { item, file, preview };
      });

    setItems((prev) => [...prev, ...created.map((c) => c.item)]);
    setLocalPreviews((prev) => {
      const next = { ...prev };
      created.forEach((c) => {
        next[c.item.id] = c.preview;
      });
      return next;
    });
    setUploadingIds((prev) => {
      const next = { ...prev };
      created.forEach((c) => {
        next[c.item.id] = true;
      });
      return next;
    });
    setBulkUploadingCount((c) => c + created.length);

    // Upload in batches of 3 for fast mobile experience without network congestion
    const BATCH_SIZE = 3;
    for (let i = 0; i < created.length; i += BATCH_SIZE) {
      const batch = created.slice(i, i + BATCH_SIZE);
      await Promise.all(
        batch.map(async ({ item, file, preview }) => {
          try {
            const url = await uploadImageDirect(file, shopSlug);
            setItems((prev) =>
              prev.map((it) => (it.id === item.id ? { ...it, imageUrl: url } : it))
            );
          } catch (err) {
            console.error('Bulk upload failed for item:', item.id, err);
            showActionToast('❌ ອັບໂຫຼດຮູບບາງລາຍການບໍ່ສຳເລັດ ກະລຸນາລອງໃໝ່');
          } finally {
            setUploadingIds((prev) => {
              const next = { ...prev };
              delete next[item.id];
              return next;
            });
            setLocalPreviews((prev) => {
              try {
                URL.revokeObjectURL(preview);
              } catch {}
              const next = { ...prev };
              delete next[item.id];
              return next;
            });
            setBulkUploadingCount((c) => Math.max(0, c - 1));
          }
        })
      );
    }
  };

  const buildWhatsAppText = (
    orderData: OrderHeaderData,
    submittedItems: SanitizedCustomerOrderItem[]
  ) => {
    const divider = '-----------------------------';
    const orderCode = `#${orderData.id.slice(-8).toUpperCase()}`;
    const itemLines = submittedItems.map((it, idx) => {
      const qty = Math.max(1, Number(it.qty) || 1);
      const qtyPart = qty > 1 ? ` (x${qty})` : '';
      return `${idx + 1}. ${it.name.trim()}${qtyPart}`;
    });

    return [
      `🛍️ ລູກຄ້າສົ່ງລາຍການສິນຄ້າແລ້ວ (${orderCode})`,
      `👤 ລູກຄ້າ: ${(orderData.customer_name || 'ລູກຄ້າ').trim()}`,
      orderData.phone ? `📞 ເບີໂທ: ${normalizeLaoPhone(orderData.phone)}` : '',
      divider,
      `📦 ລາຍການສິນຄ້າ (${submittedItems.length} ລາຍການ / ${submittedItems.reduce((s, it) => s + Math.max(1, Number(it.qty) || 1), 0)} ຊິ້ນ):`,
      ...itemLines,
      divider,
      `ລໍຖ້າທາງຮ້ານກວດສອບ ແລະ ແຈ້ງລາຄາລວມເດີ້ເຈົ້າ 🙏`,
    ]
      .filter(Boolean)
      .join('\n');
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!order || !orderEditable || uploadingCount > 0) return;
    setAttemptedSubmit(true);

    if (items.length === 0) {
      return;
    }

    const firstInvalid = items.find(
      (it) => !isItemLockedForCustomer(it, orderEditable) && !it.name.trim()
    );
    if (firstInvalid) {
      document
        .getElementById(`item-card-${firstInvalid.id}`)
        ?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      return;
    }

    setSaving(true);
    try {
      const { data: rpcRes, error: updateErr } = await supabase.rpc('update_public_order_items', {
        p_order_id: order.id,
        p_items: items,
        p_submitted: true,
        ...(publicToken ? { p_token: publicToken } : {}),
      });

      if (updateErr) {
        if (String(updateErr.message || '').includes('ORDER_LOCKED')) {
          showActionToast('ອໍເດີນີ້ຖືກຮ້ານຢືນຢັນ/ລັອກແລ້ວ ບໍ່ສາມາດແກ້ໄຂລາຍການເພີ່ມເຕີມໄດ້');
          return;
        }
        throw updateErr;
      }

      const resObj = (rpcRes && typeof rpcRes === 'object' ? rpcRes : {}) as Record<string, any>;
      const mergedItems = Array.isArray(resObj.items) ? resObj.items : items;
      const updatedNotes = typeof resObj.notes === 'string' ? resObj.notes : order.notes;
      const sanitizedSaved = mergedItems.map((it: any, idx: number) =>
        sanitizeOrderItemForCustomer(it, idx, order.status)
      );
      savedServerIdsRef.current = new Set(sanitizedSaved.map((it: any) => it.id));
      setItems(sanitizedSaved);
      setOrder((prev) => (prev ? { ...prev, notes: updatedNotes } : prev));

      const waText = buildWhatsAppText(order, sanitizedSaved);
      const effectiveShopPhone = shopPhone || (shopSlug === 'namfon' ? '020 5579 6816' : '');
      const waNum = getWhatsAppNumber(effectiveShopPhone);
      const waUrl = waNum
        ? `https://api.whatsapp.com/send?phone=${waNum}&text=${encodeURIComponent(waText)}`
        : `https://api.whatsapp.com/send?text=${encodeURIComponent(waText)}`;
      setLastWaText(waText);
      setLastWaUrl(waUrl);
      setSubmitted(true);
      setAttemptedSubmit(false);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } catch (err: any) {
      console.error('Error saving customer items:', err);
      showActionToast('ເກີດຂໍ້ຜິດພາດໃນການບັນທຶກ: ' + (err?.message || 'ກະລຸນາລອງໃໝ່'));
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-gradient-to-b from-slate-50 to-slate-100 flex flex-col items-center justify-center p-4">
        <div className="w-12 h-12 border-4 border-indigo-500/20 border-t-indigo-600 rounded-full animate-spin mb-4" />
        <p className="text-sm font-bold text-slate-600">ກຳລັງໂຫຼດຂໍ້ມູນອໍເດີ...</p>
      </div>
    );
  }

  if (errorMsg || !order) {
    return (
      <div className="min-h-screen bg-gradient-to-b from-slate-50 to-slate-100 flex flex-col items-center justify-center p-4 text-center">
        <div className="max-w-md w-full bg-white rounded-3xl p-6 sm:p-8 shadow-xl border border-slate-200/80 flex flex-col items-center gap-4">
          <div className="w-16 h-16 rounded-2xl bg-rose-50 text-rose-500 flex items-center justify-center shadow-inner">
            <AlertCircle className="w-9 h-9" />
          </div>
          <div>
            <h1 className="text-lg font-black text-slate-800">ບໍ່ພົບຂໍ້ມູນອໍເດີ</h1>
            <p className="text-xs sm:text-sm text-slate-500 mt-1 leading-relaxed">
              {errorMsg}
            </p>
          </div>
          <p className="text-[11px] text-slate-400 mt-2">
            ກະລຸນາຕິດຕໍ່ທາງຮ້ານເພື່ອຂໍລິ້ງໃໝ່ ຫຼື ກວດສອບຄວາມຖືກຕ້ອງຂອງລິ້ງ
          </p>
        </div>
      </div>
    );
  }

  // Success confirmation screen
  if (submitted) {
    const waTextToCopy = lastWaText || buildWhatsAppText(order, items);
    const effectiveShopPhone = shopPhone || (shopSlug === 'namfon' ? '020 5579 6816' : '');
    const fallbackWaNum = getWhatsAppNumber(effectiveShopPhone);
    const waUrlToUse =
      lastWaUrl ||
      (fallbackWaNum
        ? `https://api.whatsapp.com/send?phone=${fallbackWaNum}&text=${encodeURIComponent(waTextToCopy)}`
        : `https://api.whatsapp.com/send?text=${encodeURIComponent(waTextToCopy)}`);

    return (
      <div className="min-h-screen bg-gradient-to-b from-indigo-50/60 via-slate-50 to-slate-100 py-6 px-3 sm:px-6 flex flex-col items-center justify-center">
        <div className="max-w-lg w-full bg-white rounded-[28px] p-5 sm:p-8 shadow-xl border border-indigo-100 flex flex-col gap-5 relative overflow-hidden">
          <div className="absolute top-0 inset-x-0 h-2 bg-gradient-to-r from-indigo-500 via-violet-500 to-emerald-500" />

          <div className="flex flex-col items-center text-center gap-2 pt-2">
            <div className="relative">
              <div className="w-16 h-16 rounded-2xl bg-indigo-100 text-indigo-600 flex items-center justify-center shadow-sm overflow-hidden border-2 border-indigo-200">
                {shopLogo ? (
                  <ResilientImage
                    src={shopLogo}
                    alt={shopName}
                    iconClassName="w-6 h-6"
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <CheckCircle2 className="w-9 h-9 stroke-[2.5]" />
                )}
              </div>
              {shopLogo && (
                <div className="absolute -bottom-1 -right-1 w-6 h-6 bg-emerald-500 text-white rounded-full flex items-center justify-center border-2 border-white shadow-xs">
                  <CheckCircle2 className="w-4 h-4 stroke-[3]" />
                </div>
              )}
            </div>

            <h1 className="text-xl sm:text-2xl font-black text-slate-900 tracking-tight">
              ສົ່ງລາຍການສິນຄ້າສຳເລັດ!
            </h1>
            <p className="text-xs sm:text-sm text-slate-500 leading-relaxed max-w-sm">
              {shopName} ໄດ້ຮັບລາຍການສິນຄ້າທັງໝົດ <strong>{items.length} ລາຍການ</strong> ({totalPieces} ຊິ້ນ) ແລ້ວ — ທາງຮ້ານຈະກວດສອບ ແລະ ໃສ່ລາຄາສະຫຼຸບຍອດສົ່ງໃຫ້ທ່ານເດີ້ 💗
            </p>
          </div>

          {/* WhatsApp Notification CTA */}
          <div className="bg-gradient-to-br from-emerald-50 via-teal-50/60 to-emerald-100/50 border-2 border-emerald-500/30 rounded-2xl p-4 sm:p-5 flex flex-col items-center gap-3 text-center shadow-sm">
            <div className="flex items-center gap-2 text-[#128C7E] font-black text-sm sm:text-base">
              <span className="w-2.5 h-2.5 rounded-full bg-emerald-500 animate-ping inline-block" />
              <span>ແຈ້ງແມ່ຄ້າທາງ WhatsApp</span>
            </div>
            <p className="text-xs text-slate-600 max-w-sm leading-relaxed">
              ກົດປຸ່ມສີຂຽວດ້ານລຸ່ມເພື່ອສົ່ງລາຍການແຈ້ງໃຫ້ຮ້ານ ({shopPhone}) ຮັບຮູ້ ແລະ ຄິດໄລ່ລາຄາໃຫ້ໄວຂຶ້ນ:
            </p>

            <a
              href={waUrlToUse}
              target="_blank"
              rel="noopener noreferrer"
              className="w-full py-3.5 px-4 rounded-xl bg-[#25D366] hover:bg-[#20bd5a] active:scale-98 text-white font-black text-sm sm:text-base shadow-lg shadow-[#25D366]/30 flex items-center justify-center gap-2.5 transition-all cursor-pointer border border-[#25D366]"
            >
              <WhatsAppIcon className="w-5 h-5 fill-white shrink-0" />
              <span>ກົດສົ່ງລາຍການຫາ WhatsApp ແມ່ຄ້າ</span>
              <ExternalLink className="w-4 h-4 text-white/80 shrink-0" />
            </a>

            <button
              type="button"
              onClick={() => {
                void copyToClipboard(waTextToCopy);
                setCopiedMsg(true);
                setTimeout(() => setCopiedMsg(false), 2000);
              }}
              className="inline-flex items-center gap-1.5 text-xs text-emerald-800 hover:text-emerald-950 font-bold bg-white/80 hover:bg-white px-3 py-1.5 rounded-lg border border-emerald-200 transition-all cursor-pointer shadow-2xs"
            >
              <Copy className="w-3.5 h-3.5 text-emerald-700" />
              <span>{copiedMsg ? 'ຄັດລອກຂໍ້ຄວາມແລ້ວ! ✅' : 'ຄັດລອກລາຍການສຳຮອງ'}</span>
            </button>
          </div>

          {/* Summary Items List */}
          <div className="bg-slate-50 rounded-2xl p-3.5 border border-slate-200/80 flex flex-col gap-2">
            <div className="flex items-center justify-between text-xs font-black text-slate-600 px-1 gap-2">
              <span>📦 ລາຍການສິນຄ້າ ({items.length} ລາຍການ{totalPieces !== items.length ? ` • ${totalPieces} ຊິ້ນ` : ''})</span>
              <span className="font-mono text-indigo-700 shrink-0">
                {totalSales > 0 ? `${totalSales.toLocaleString()} ₭` : 'ລໍຖ້າລາຄາ'}
              </span>
            </div>
            {discountAmount > 0 && (
              <div className="flex items-center justify-between text-[11.5px] font-bold text-rose-600 bg-rose-50/90 border border-rose-200/80 rounded-xl px-3 py-1.5">
                <span>🎁 {getDiscountLabel(orderDiscount, discountAmount)}</span>
                <span className="font-mono font-extrabold">-{discountAmount.toLocaleString()} ₭</span>
              </div>
            )}
            <div className="flex flex-col divide-y divide-slate-100 rounded-xl border border-slate-200/70 bg-white overflow-hidden max-h-72 overflow-y-auto">
              {items.map((it, idx) => (
                <div key={it.id} className="flex items-center justify-between gap-2.5 p-2.5">
                  <div className="flex items-center gap-2.5 min-w-0">
                    {it.imageUrl ? (
                      <ResilientImage
                        src={it.imageUrl}
                        alt={it.name}
                        iconClassName="w-4 h-4"
                        className="w-11 h-11 rounded-lg object-cover border border-slate-200 shrink-0"
                      />
                    ) : (
                      <div className="w-11 h-11 rounded-lg bg-slate-100 border border-slate-200 flex items-center justify-center text-xs text-slate-400 font-bold shrink-0">
                        #{idx + 1}
                      </div>
                    )}
                    <div className="min-w-0">
                      <p className="text-xs sm:text-sm font-bold text-slate-900 break-words">
                        {idx + 1}. {it.name}
                      </p>
                      {Number(it.qty) > 1 && (
                        <p className="text-[11px] font-bold text-indigo-600">
                          ຈຳນວນ: x{Number(it.qty)}
                        </p>
                      )}
                    </div>
                  </div>
                  {Number(it.price) > 0 ? (
                    <span className="text-xs font-mono font-bold text-slate-800 shrink-0">
                      {(Number(it.price) * Math.max(1, Number(it.qty) || 1)).toLocaleString()} ₭
                    </span>
                  ) : (
                    <span className="text-[10px] font-bold text-amber-700 bg-amber-50 border border-amber-200 px-2 py-0.5 rounded-full shrink-0">
                      ລໍຖ້າລາຄາ
                    </span>
                  )}
                </div>
              ))}
            </div>
          </div>

          {orderEditable && (
            <button
              type="button"
              onClick={() => setSubmitted(false)}
              className="w-full py-3 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 font-bold text-xs flex items-center justify-center gap-1.5 transition-all cursor-pointer"
            >
              <Pencil className="w-3.5 h-3.5" />
              <span>ເພີ່ມ / ແກ້ໄຂລາຍການສິນຄ້າເພີ່ມເຕີມ</span>
            </button>
          )}
        </div>
      </div>
    );
  }

  return (
    <div
      className={`min-h-screen bg-gradient-to-b from-slate-100 via-slate-50 to-slate-100 py-3 sm:py-6 px-3 sm:px-6 flex flex-col items-center ${
        selectedPricedItems.length > 0 && orderEditable
          ? 'pb-52'
          : selectedPricedItems.length > 0 || orderEditable
          ? 'pb-36'
          : 'pb-12'
      }`}
    >
      {actionToast && (
        <div className="fixed top-4 left-1/2 -translate-x-1/2 z-[9999] px-4 py-2 rounded-full bg-slate-900/95 text-white text-xs font-bold shadow-xl border border-white/15 backdrop-blur-md whitespace-nowrap">
          {actionToast}
        </div>
      )}
      <div className="max-w-xl w-full flex flex-col gap-2.5">
        {/* Compact Unified Header & Order Summary Card */}
        <div className="bg-white rounded-3xl p-3.5 sm:p-4 shadow-sm border border-slate-200/90 flex flex-col gap-2.5">
          {/* Row 1: Shop + Customer + Order Code */}
          <div className="flex items-center justify-between gap-2.5">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="relative w-10 h-10 rounded-2xl bg-gradient-to-tr from-indigo-500 to-violet-500 text-white flex items-center justify-center font-black text-sm shadow-xs shrink-0 overflow-hidden border border-slate-100 ring-2 ring-indigo-500/15">
                {shopLogo ? (
                  <ResilientImage
                    src={shopLogo}
                    alt={shopName}
                    iconClassName="w-4 h-4"
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <ShoppingBag className="w-5 h-5" />
                )}
              </div>
              <div className="min-w-0">
                <h1 className="text-sm sm:text-base font-black text-slate-900 tracking-tight truncate leading-tight">
                  {shopName}
                </h1>
                <div className="flex items-center gap-1.5 text-[11px] text-slate-500 font-semibold mt-0.5 truncate">
                  <User className="w-3 h-3 text-slate-400 shrink-0" />
                  <span className="truncate text-slate-700 font-bold">{order.customer_name}</span>
                  {order.phone && (
                    <span className="font-mono text-slate-400 shrink-0">
                      • {normalizeLaoPhone(order.phone)}
                    </span>
                  )}
                </div>
              </div>
            </div>

            <span className="text-[10.5px] font-mono font-black bg-indigo-50 text-indigo-700 border border-indigo-200/80 px-2 py-0.5 rounded-lg shrink-0">
              #{order.id.slice(-8).toUpperCase()}
            </span>
          </div>

          {/* Row 2: Clean Single-Line Price Summary (No Duplication) */}
          <div className="bg-slate-50/90 rounded-2xl px-3.5 py-2.5 border border-slate-200/70 flex flex-col gap-1.5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-1.5 min-w-0">
                <span className="text-xs sm:text-sm font-black text-slate-800 tabular-nums">
                  {items.length} ລາຍການ
                </span>
                {totalPieces !== items.length && (
                  <span className="text-[11px] font-bold text-slate-400 tabular-nums">
                    ({totalPieces} ຊິ້ນ)
                  </span>
                )}
                {itemsSubtotal > 0 && unpricedCount > 0 && (
                  <span className="text-[10px] font-bold text-amber-700 bg-amber-50 border border-amber-200/80 px-1.5 py-0.5 rounded-md">
                    +{unpricedCount} ລໍຖ້າລາຄາ
                  </span>
                )}
              </div>

              <div className="text-right shrink-0">
                {itemsSubtotal > 0 ? (
                  <div className="flex items-baseline justify-end gap-1.5">
                    {discountAmount > 0 && (
                      <span className="text-[11px] font-mono font-semibold text-slate-400 line-through tabular-nums">
                        {itemsSubtotal.toLocaleString()}
                      </span>
                    )}
                    <span className="text-base sm:text-lg font-black text-indigo-700 font-mono tabular-nums leading-none">
                      {(depositAmount > 0 ? remainingAmount : totalSales).toLocaleString()}{' '}
                      <span className="text-xs font-sans font-bold">₭</span>
                    </span>
                  </div>
                ) : (
                  <span className="text-xs font-extrabold text-amber-700">
                    ລໍຖ້າລາຄາ
                  </span>
                )}
              </div>
            </div>

            {(discountAmount > 0 || depositAmount > 0) && itemsSubtotal > 0 && (
              <div className="flex flex-wrap items-center justify-between gap-1.5 pt-1.5 border-t border-slate-200/70 text-[11px]">
                <div className="flex flex-wrap items-center gap-1.5">
                  {discountAmount > 0 && (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-rose-50 text-rose-600 border border-rose-200/80 font-extrabold">
                      <span>{getDiscountLabel(orderDiscount, discountAmount)}</span>
                      <span className="font-mono">-{discountAmount.toLocaleString()} ₭</span>
                    </span>
                  )}
                  {depositAmount > 0 && (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-emerald-50 text-emerald-700 border border-emerald-200/80 font-extrabold">
                      <span>ມັດຈຳ</span>
                      <span className="font-mono">-{depositAmount.toLocaleString()} ₭</span>
                    </span>
                  )}
                </div>
                <span className="text-[10.5px] font-bold text-slate-400 ml-auto">
                  {depositAmount > 0 ? 'ຍອດຄ້າງຈ່າຍ' : 'ຍອດສຸດທິ'}
                </span>
              </div>
            )}
          </div>

          {/* Arrived Items Compact Bar (Only when items have arrived) */}
          {arrivedCount > 0 && (
            <div className="rounded-xl bg-emerald-50/90 border border-emerald-200/90 px-3 py-2 flex items-center justify-between gap-2 text-xs">
              <div className="flex items-center gap-1.5 min-w-0 text-emerald-800 font-extrabold">
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                <span className="truncate">
                  ມາຮອດແລ້ວ {arrivedCount}/{items.length} ລາຍການ
                  {arrivedPieces !== arrivedCount ? ` (${arrivedPieces} ຊິ້ນ)` : ''}
                </span>
              </div>
              <span className="text-xs sm:text-sm font-black font-mono text-emerald-700 tabular-nums shrink-0">
                {arrivedSales.toLocaleString()} ₭
              </span>
            </div>
          )}

          {/* Lock Notice (Only when read-only) */}
          {!orderEditable && (
            <div className="bg-amber-50/90 border border-amber-200/90 text-amber-900 rounded-xl px-3 py-2 flex items-center gap-2 text-[11.5px]">
              <Lock className="w-3.5 h-3.5 text-amber-600 shrink-0" />
              <span className="font-bold leading-snug">
                {order.status === 'ຍົກເລີກອໍເດີ'
                  ? 'ອໍເດີນີ້ຖືກຍົກເລີກແລ້ວ (ເບິ່ງລາຍການໄດ້ຢ່າງດຽວ)'
                  : CLOSED_ORDER_STATUSES.has((order.status || '').trim())
                  ? `ສະຖານະ "${order.status}" • ເບິ່ງລາຍການໄດ້ຢ່າງດຽວ`
                  : 'ບິນນີ້ປິດການເພີ່ມສິນຄ້າແລ້ວ • ເບິ່ງລາຍການໄດ້ຢ່າງດຽວ'}
              </span>
            </div>
          )}
        </div>

        {/* Compact Side-by-Side Add Buttons (Editable Mode Only) */}
        {orderEditable && (
          <div className="grid grid-cols-2 gap-2">
            <label className="flex items-center justify-center gap-1.5 py-2.5 px-3 rounded-2xl bg-gradient-to-r from-indigo-600 to-violet-600 hover:from-indigo-700 hover:to-violet-700 text-white font-extrabold text-xs shadow-sm shadow-indigo-500/25 active:scale-98 transition-all cursor-pointer">
              <Camera className="w-4 h-4 shrink-0" />
              <span className="truncate">ເພີ່ມຫຼາຍຮູບ</span>
              <input
                type="file"
                multiple
                accept="image/*"
                className="hidden"
                onChange={handleBulkImageUpload}
              />
            </label>

            <button
              type="button"
              onClick={addSingleItem}
              className="flex items-center justify-center gap-1.5 py-2.5 px-3 rounded-2xl bg-white hover:bg-slate-50 text-slate-800 border border-slate-200/90 hover:border-indigo-300 font-extrabold text-xs shadow-2xs active:scale-98 transition-all cursor-pointer"
            >
              <Plus className="w-4 h-4 text-indigo-600 stroke-[2.5] shrink-0" />
              <span className="truncate">ເພີ່ມ 1 ລາຍການ</span>
            </button>
          </div>
        )}

        {/* Items Form (Compact Bill-Style List) */}
        <form onSubmit={handleSubmit} className="flex flex-col gap-3">
          {items.length === 0 ? (
            <div className="bg-white rounded-3xl p-8 border-2 border-dashed border-slate-200 text-center flex flex-col items-center gap-3">
              <div className="w-14 h-14 rounded-2xl bg-indigo-50 text-indigo-500 flex items-center justify-center">
                <ImagePlus className="w-7 h-7" />
              </div>
              <div>
                <p className="text-sm font-black text-slate-800">
                  ຍັງບໍ່ມີລາຍການສິນຄ້າໃນອໍເດີນີ້
                </p>
                <p className="text-xs text-slate-500 mt-1">
                  ກົດປຸ່ມ <strong>&quot;ເພີ່ມຫຼາຍຮູບ&quot;</strong> ຫຼື <strong>&quot;ເພີ່ມ 1 ລາຍການ&quot;</strong> ດ້ານເທິງໄດ້ເລີຍ
                </p>
              </div>
            </div>
          ) : (
            <div className="bg-white rounded-3xl shadow-sm border border-slate-200/90 overflow-hidden">
              {/* Compact Bill List Header */}
              <div className="px-3.5 py-2.5 bg-slate-50/90 border-b border-slate-100 flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 min-w-0">
                  <Package className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                  <span className="text-xs font-black text-slate-700 truncate">
                    ລາຍການສິນຄ້າ ({items.length})
                  </span>
                  {pricedItems.length > 0 && (
                    <span className="hidden sm:inline-flex items-center gap-1 text-[10.5px] font-semibold text-indigo-600 ml-1">
                      • ຈິ້ມເພື່ອບວກຍອດ
                    </span>
                  )}
                </div>

                {pricedItems.length > 0 && (
                  <button
                    type="button"
                    onClick={
                      selectedPricedItems.length === pricedItems.length
                        ? clearSelectedItems
                        : selectAllPricedItems
                    }
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white hover:bg-indigo-50 text-indigo-700 border border-indigo-200/90 text-[11px] font-extrabold shrink-0 cursor-pointer active:scale-95 transition-all"
                  >
                    <Calculator className="w-3 h-3 shrink-0" />
                    <span>
                      {selectedPricedItems.length === pricedItems.length
                        ? 'ລ້າງທີ່ເລືອກ'
                        : 'ເລືອກບວກທັງໝົດ'}
                    </span>
                  </button>
                )}
              </div>

              {pricedItems.length > 0 && (
                <div className="sm:hidden px-3.5 py-1.5 bg-indigo-50/60 border-b border-indigo-100/80 flex items-center gap-1.5 text-[10.5px] font-bold text-indigo-700">
                  <Calculator className="w-3 h-3 shrink-0" />
                  <span>ຈິ້ມໃສ່ລາຍການທີ່ມີລາຄາແລ້ວ ເພື່ອບວກລວມຍອດ</span>
                </div>
              )}

              {/* Compact Bill Rows */}
              <div className="divide-y divide-slate-100">
                {items.map((item, idx) => {
                  const itemLocked = isItemLockedForCustomer(item, orderEditable);
                  const hasPrice = Number(item.price) > 0;
                  const isSelected = hasPrice && selectedIdSet.has(item.id);
                  const isArrived = isItemArrivedStatus(item.status, order?.status);
                  const isCancelledItem = item.status === 'ຍົກເລີກອໍເດີ';
                  const previewSrc = localPreviews[item.id] || item.imageUrl;
                  const isUploadingThis = Boolean(uploadingIds[item.id]);
                  const isMissingName =
                    attemptedSubmit && !itemLocked && !item.name.trim();
                  const qty = Math.max(1, Number(item.qty) || 1);
                  const lineTotal = (Number(item.price) || 0) * qty;

                  // 1. Compact Bill Row for Locked / Read-Only Items
                  if (itemLocked) {
                    return (
                      <div
                        key={item.id}
                        id={`item-card-${item.id}`}
                        onClick={hasPrice ? () => toggleSelectPricedItem(item.id) : undefined}
                        className={`px-3 py-2.5 flex items-center gap-2.5 transition-colors scroll-mt-6 ${
                          hasPrice ? 'cursor-pointer active:bg-indigo-50/80' : ''
                        } ${
                          isCancelledItem
                            ? 'opacity-60 bg-slate-50/40'
                            : isSelected
                            ? isArrived
                              ? 'bg-indigo-50/80'
                              : 'bg-indigo-50/75'
                            : isArrived
                            ? 'bg-emerald-50/60 hover:bg-emerald-50/90'
                            : 'bg-white hover:bg-slate-50/70'
                        }`}
                      >
                        {/* Compact Thumbnail */}
                        <div className="relative w-13 h-13 sm:w-14 sm:h-14 rounded-xl border border-slate-200/90 bg-slate-50 shrink-0 overflow-hidden flex items-center justify-center">
                          {previewSrc ? (
                            <ResilientImage
                              src={previewSrc}
                              alt={item.name || `Item ${idx + 1}`}
                              iconClassName="w-5 h-5"
                              onClick={(e) => {
                                e.stopPropagation();
                                openGalleryForItem(item.id);
                              }}
                              className="w-full h-full object-cover cursor-zoom-in"
                            />
                          ) : (
                            <span className="text-base">🛍️</span>
                          )}
                          <span
                            className={`absolute top-0.5 left-0.5 px-1 py-[1px] rounded text-[9px] font-black font-mono leading-tight shadow-2xs pointer-events-none ${
                              isSelected
                                ? 'bg-indigo-600 text-white'
                                : isArrived
                                ? 'bg-emerald-600 text-white'
                                : 'bg-slate-900/70 text-white'
                            }`}
                          >
                            #{idx + 1}
                          </span>
                          {isArrived && (
                            <span className="absolute bottom-0.5 right-0.5 w-4 h-4 rounded-full bg-emerald-500 text-white flex items-center justify-center shadow-xs ring-1 ring-white pointer-events-none">
                              <CheckCircle2 className="w-3 h-3" />
                            </span>
                          )}
                        </div>

                        {/* Middle: Name & Compact Meta */}
                        <div className="flex-1 min-w-0">
                          <p
                            className={`text-xs sm:text-sm font-bold text-slate-900 leading-snug line-clamp-2 break-words ${
                              isCancelledItem ? 'line-through text-slate-400' : ''
                            }`}
                          >
                            {item.name || `ສິນຄ້າ #${idx + 1}`}
                          </p>
                          <div className="flex flex-wrap items-center gap-1 mt-0.5">
                            <span className="text-[11px] font-semibold text-slate-400 font-mono">
                              x{qty}
                              {hasPrice && qty > 1
                                ? ` • ${Number(item.price).toLocaleString()} ₭`
                                : ''}
                            </span>
                            {isArrived && (
                              <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-md bg-emerald-100 text-emerald-800 text-[9.5px] font-extrabold">
                                ມາຮອດແລ້ວ
                              </span>
                            )}
                            {isCancelledItem && (
                              <span className="inline-flex items-center px-1.5 py-0.5 rounded-md bg-rose-50 text-rose-600 text-[9.5px] font-extrabold">
                                ຍົກເລີກ
                              </span>
                            )}
                            {!hasPrice && !isCancelledItem && (
                              <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-md bg-slate-100 text-slate-500 text-[9.5px] font-bold">
                                <Lock className="w-2.5 h-2.5" />
                                <span>ລັອກແລ້ວ</span>
                              </span>
                            )}
                          </div>
                        </div>

                        {/* Right: Price & Compact Tap-to-Sum Check */}
                        <div className="shrink-0 flex items-center gap-2">
                          <div className="text-right">
                            {hasPrice ? (
                              <span
                                className={`text-xs sm:text-sm font-mono font-extrabold tabular-nums ${
                                  isCancelledItem
                                    ? 'line-through text-slate-400'
                                    : isSelected
                                    ? 'text-indigo-700'
                                    : 'text-slate-900'
                                }`}
                              >
                                {lineTotal.toLocaleString()} ₭
                              </span>
                            ) : (
                              <span className="text-[10px] font-bold text-amber-700 bg-amber-50 border border-amber-200 px-1.5 py-0.5 rounded-md">
                                ລໍຖ້າລາຄາ
                              </span>
                            )}
                          </div>

                          {hasPrice && (
                            <span
                              className={`w-5 h-5 rounded-full flex items-center justify-center border-2 transition-all shrink-0 ${
                                isSelected
                                  ? 'bg-indigo-600 border-indigo-600 text-white shadow-2xs'
                                  : 'bg-white border-slate-300 text-transparent'
                              }`}
                              aria-hidden="true"
                            >
                              <Check className="w-3 h-3 stroke-[3]" />
                            </span>
                          )}
                        </div>
                      </div>
                    );
                  }

                  // 2. Compact Editable Row for Customer-Editable Items
                  return (
                    <div
                      key={item.id}
                      id={`item-card-${item.id}`}
                      className={`px-3 py-2.5 flex items-start gap-2.5 transition-colors scroll-mt-6 ${
                        isMissingName ? 'bg-rose-50/50' : 'bg-white'
                      }`}
                    >
                      {/* Compact Photo Picker */}
                      <div className="flex flex-col items-center gap-1 shrink-0">
                        <div className="relative w-14 h-14 sm:w-16 sm:h-16 rounded-xl border-2 border-dashed border-slate-200 bg-slate-50 overflow-hidden flex items-center justify-center">
                          {previewSrc ? (
                            <>
                              <ResilientImage
                                src={previewSrc}
                                alt={item.name || `Item ${idx + 1}`}
                                iconClassName="w-5 h-5"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  openGalleryForItem(item.id);
                                }}
                                className="w-full h-full object-cover cursor-zoom-in"
                              />
                              {isUploadingThis && (
                                <div className="absolute inset-0 bg-slate-900/55 flex flex-col items-center justify-center gap-0.5 text-white">
                                  <div className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                                  <span className="text-[8px] font-bold">ໂຫຼດ</span>
                                </div>
                              )}
                              {!isUploadingThis && (
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    requestDeletePhoto(item, idx);
                                  }}
                                  className="absolute top-0.5 right-0.5 w-5 h-5 rounded-full bg-black/65 hover:bg-rose-600 text-white flex items-center justify-center transition-colors cursor-pointer"
                                  title="ລຶບຮູບ"
                                >
                                  <X className="w-3 h-3 stroke-[2.5]" />
                                </button>
                              )}
                            </>
                          ) : (
                            <label className="w-full h-full flex flex-col items-center justify-center gap-0.5 text-slate-400 hover:text-indigo-600 hover:bg-indigo-50/50 transition-colors cursor-pointer p-1 text-center">
                              <Camera className="w-4.5 h-4.5" />
                              <span className="text-[9px] font-bold leading-tight">
                                ເພີ່ມຮູບ
                              </span>
                              <input
                                type="file"
                                accept="image/*"
                                className="hidden"
                                onChange={(e) => handleSingleImageUpload(item.id, e)}
                              />
                            </label>
                          )}
                          <span className="absolute top-0.5 left-0.5 px-1 py-[1px] rounded bg-slate-900/70 text-white text-[9px] font-black font-mono leading-tight pointer-events-none">
                            #{idx + 1}
                          </span>
                        </div>

                        {previewSrc && !isUploadingThis && (
                          <label className="text-[10px] font-bold text-indigo-600 hover:underline cursor-pointer">
                            ປ່ຽນຮູບ
                            <input
                              type="file"
                              accept="image/*"
                              className="hidden"
                              onChange={(e) => handleSingleImageUpload(item.id, e)}
                            />
                          </label>
                        )}
                      </div>

                      {/* Compact Editable Input */}
                      <div className="flex-1 min-w-0 flex flex-col gap-1.5">
                        <div className="flex items-center justify-between gap-2">
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-amber-50 text-amber-700 border border-amber-200/80 text-[10px] font-bold truncate">
                            ⏳ ລໍຖ້າຮ້ານໃສ່ລາຄາ
                          </span>
                          <button
                            type="button"
                            disabled={deletingId === item.id}
                            onClick={() => requestDeleteItem(item, idx)}
                            className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg text-rose-600 bg-rose-50 hover:bg-rose-100 border border-rose-200/70 text-[10.5px] font-bold transition-colors cursor-pointer shrink-0 disabled:opacity-50"
                            title="ລຶບລາຍການນີ້"
                          >
                            <Trash2 className="w-3 h-3" />
                            <span>{deletingId === item.id ? 'ກຳລັງລຶບ...' : 'ລຶບ'}</span>
                          </button>
                        </div>

                        <textarea
                          rows={2}
                          value={item.name}
                          onChange={(e) =>
                            setItemField(item.id, 'name', e.target.value)
                          }
                          placeholder="ຊື່ສິນຄ້າ / ສີ / ໄຊສ໌ / ຈຳນວນ..."
                          className={`w-full px-2.5 py-1.5 text-xs sm:text-sm rounded-xl border text-slate-900 font-bold outline-none transition-all resize-none ${
                            isMissingName
                              ? 'bg-rose-50/60 border-rose-400 focus:border-rose-500 focus:ring-2 focus:ring-rose-400/20'
                              : 'bg-slate-50 border-slate-200 focus:bg-white focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20'
                          }`}
                        />
                        {isMissingName && (
                          <p className="text-[10.5px] font-bold text-rose-600">
                            ກະລຸນາໃສ່ຊື່ສິນຄ້າ
                          </p>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* Add more items buttons at the bottom of the list */}
          {orderEditable && items.length > 0 && (
            <div className="grid grid-cols-2 gap-2">
              <label className="w-full py-2.5 px-3 rounded-2xl border border-dashed border-violet-300 bg-violet-50/50 hover:bg-violet-50 text-violet-700 font-extrabold text-xs flex items-center justify-center gap-1.5 transition-all cursor-pointer">
                <Camera className="w-4 h-4 shrink-0" />
                <span className="truncate">ເພີ່ມຫຼາຍຮູບ</span>
                <input
                  type="file"
                  multiple
                  accept="image/*"
                  className="hidden"
                  onChange={handleBulkImageUpload}
                />
              </label>
              <button
                type="button"
                onClick={addSingleItem}
                className="w-full py-2.5 px-3 rounded-2xl border border-dashed border-indigo-200 bg-indigo-50/40 hover:bg-indigo-50 text-indigo-700 font-extrabold text-xs flex items-center justify-center gap-1.5 transition-all cursor-pointer"
              >
                <Plus className="w-4 h-4 stroke-[2.5] shrink-0" />
                <span className="truncate">ເພີ່ມ 1 ລາຍການ</span>
              </button>
            </div>
          )}

          {attemptedSubmit &&
            orderEditable &&
            (items.length === 0 ||
              items.some(
                (it) => !isItemLockedForCustomer(it, orderEditable) && !it.name.trim()
              )) && (
              <div className="bg-rose-50 border-2 border-rose-300 text-rose-800 rounded-2xl p-3.5 flex items-start gap-2.5 text-xs">
                <AlertCircle className="w-4.5 h-4.5 text-rose-600 shrink-0 mt-0.5" />
                <div>
                  <strong className="font-black">
                    {items.length === 0
                      ? 'ກະລຸນາເພີ່ມສິນຄ້າຢ່າງໜ້ອຍ 1 ລາຍການກ່ອນບັນທຶກ'
                      : 'ກະລຸນາໃສ່ "ຊື່ສິນຄ້າ" ໃຫ້ຄົບທຸກລາຍການກ່ອນບັນທຶກ'}
                  </strong>
                </div>
              </div>
            )}
        </form>
      </div>

      {/* Floating Tap-to-Sum Calculator Bar */}
      {selectedPricedItems.length > 0 && (
        <div
          className={`fixed inset-x-0 z-45 px-3 sm:px-6 pointer-events-none ${
            orderEditable ? 'bottom-[78px]' : 'bottom-3'
          }`}
        >
          <div className="max-w-xl mx-auto pointer-events-auto rounded-2xl bg-slate-900/95 backdrop-blur-xl text-white p-3.5 shadow-2xl border border-white/15 space-y-2">
            <div className="flex items-center justify-between gap-3">
              <div className="min-w-0">
                <div className="flex items-center gap-1.5 text-[11px] font-bold text-indigo-300">
                  <Calculator className="w-3.5 h-3.5 shrink-0" />
                  <span>
                    ລວມທີ່ເລືອກ {selectedPricedItems.length} ລາຍການ
                    {selectedTotalPieces !== selectedPricedItems.length
                      ? ` (${selectedTotalPieces} ຊິ້ນ)`
                      : ''}
                  </span>
                </div>
                <p className="text-[11px] text-slate-300 truncate mt-0.5 font-mono">
                  {selectedPricedItems
                    .map(
                      ({ item, index }) =>
                        `#${index + 1} (${(
                          (Number(item.price) || 0) * Math.max(1, Number(item.qty) || 1)
                        ).toLocaleString()})`
                    )
                    .join(' + ')}
                </p>
              </div>

              <div className="text-right shrink-0">
                <span className="text-lg sm:text-xl font-black font-mono text-emerald-400 tabular-nums">
                  {selectedTotalAmount.toLocaleString()}{' '}
                  <span className="text-xs font-sans font-bold text-emerald-300">₭</span>
                </span>
              </div>
            </div>

            <div className="flex items-center justify-between gap-2 pt-1.5 border-t border-white/10">
              <span className="text-[10.5px] text-slate-400">
                ຈິ້ມອີກເທື່ອໜຶ່ງເພື່ອຍົກເລີກລາຍການນັ້ນ
              </span>
              <div className="flex items-center gap-1.5 shrink-0">
                {selectedPricedItems.length < pricedItems.length && (
                  <button
                    type="button"
                    onClick={selectAllPricedItems}
                    className="px-2.5 py-1 rounded-lg bg-indigo-500/25 hover:bg-indigo-500/40 text-indigo-200 text-[11px] font-bold cursor-pointer"
                  >
                    ເລືອກໝົດ
                  </button>
                )}
                <button
                  type="button"
                  onClick={clearSelectedItems}
                  className="px-2.5 py-1 rounded-lg bg-white/10 hover:bg-white/20 text-white text-[11px] font-bold cursor-pointer"
                >
                  ລ້າງ
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Sticky Bottom Submit Bar (Editable Mode Only) */}
      {orderEditable && (
        <div className="fixed bottom-0 inset-x-0 z-40 bg-white/95 backdrop-blur-lg border-t border-slate-200/90 shadow-[0_-8px_30px_rgba(0,0,0,0.08)] px-3 sm:px-6 py-3">
          <div className="max-w-xl mx-auto flex items-center justify-between gap-3">
            <div className="min-w-0">
              <p className="text-[11px] font-bold text-slate-400 uppercase tracking-wider">
                ລວມລາຍການ
              </p>
              <p className="text-xs sm:text-sm font-black text-slate-900 truncate">
                {items.length} ລາຍການ • {totalPieces} ຊິ້ນ
              </p>
            </div>

            <button
              type="button"
              onClick={handleSubmit}
              disabled={saving || uploadingCount > 0 || items.length === 0}
              className="flex-1 sm:flex-initial sm:min-w-[240px] py-3 px-4 rounded-2xl bg-gradient-to-r from-indigo-600 to-violet-600 hover:from-indigo-700 hover:to-violet-700 text-white font-black text-xs sm:text-sm shadow-lg shadow-indigo-500/25 active:scale-98 transition-all flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
            >
              {uploadingCount > 0 ? (
                <>
                  <div className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                  <span>ກຳລັງອັບໂຫຼດຮູບ ({uploadingCount})...</span>
                </>
              ) : saving ? (
                <>
                  <div className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                  <span>ກຳລັງບັນທຶກ...</span>
                </>
              ) : (
                <>
                  <Send className="w-4 h-4 shrink-0" />
                  <span>ບັນທຶກ ແລະ ສົ່ງລາຍການໃຫ້ຮ້ານ</span>
                </>
              )}
            </button>
          </div>
        </div>
      )}

      {/* Confirmation Dialog Before Deleting Photo or Item */}
      {confirmDialog && (
        <div
          className="fixed inset-0 z-[10001] bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setConfirmDialog(null)}
        >
          <div
            className="w-full max-w-sm bg-white rounded-3xl p-5 sm:p-6 shadow-2xl border border-slate-200 flex flex-col gap-4 text-center"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="w-12 h-12 rounded-2xl bg-rose-50 text-rose-600 flex items-center justify-center mx-auto">
              <Trash2 className="w-6 h-6" />
            </div>
            <div className="space-y-1.5">
              <h3 className="text-base sm:text-lg font-black text-slate-900">
                {confirmDialog.title}
              </h3>
              <p className="text-xs sm:text-sm text-slate-600 leading-relaxed break-words">
                {confirmDialog.message}
              </p>
            </div>
            <div className="flex items-center gap-2.5 pt-1">
              <button
                type="button"
                onClick={() => setConfirmDialog(null)}
                className="flex-1 py-2.5 px-4 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold text-xs sm:text-sm transition-colors cursor-pointer"
              >
                ຍົກເລີກ
              </button>
              <button
                type="button"
                onClick={confirmDialog.onConfirm}
                className="flex-1 py-2.5 px-4 rounded-xl bg-rose-500 hover:bg-rose-600 text-white font-black text-xs sm:text-sm shadow-md shadow-rose-500/25 transition-all active:scale-95 cursor-pointer"
              >
                {confirmDialog.confirmLabel}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Full-Screen Zoomable Image Gallery Modal */}
      <ImageGalleryModal
        images={galleryImages}
        initialIndex={galleryIndex}
        isOpen={galleryImages.length > 0}
        onClose={() => setGalleryImages([])}
      />
    </div>
  );
}

export default function OrderItemsPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-slate-50 flex items-center justify-center p-4">
          <div className="w-10 h-10 border-4 border-indigo-500/20 border-t-indigo-600 rounded-full animate-spin" />
        </div>
      }
    >
      <OrderItemsContent />
    </Suspense>
  );
}
