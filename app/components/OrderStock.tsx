'use client';
import { fetchStockRows, invalidateOrderFetchCache } from '../lib/orderFetch';
import { catalogUrl, shareCatalog } from '../lib/stockShare';
import {
  buildCategoryTag,
  categoryExists,
  getCategoryTone,
  loadStockCategories,
  mergeStockCategories,
  readCachedStockCategories,
  sanitizeCategoryName,
  saveStockCategories,
} from '@/app/lib/stockCategories';
import { StockCategoryManager } from './stock/StockCategoryManager';
import { ExternalLink, LayoutGrid, Lock, Share2 } from 'lucide-react';
import Swal from 'sweetalert2';
import { isStockCatalogAllowedForShop } from '@/app/lib/authUtils';

import React, { useState, useEffect, useRef, useCallback, useMemo, useDeferredValue } from 'react';
import { supabase } from '@/app/lib/supabase';
import { uploadImageDirect, deleteImageByUrl } from '@/app/lib/uploadImage';
import {
  getCurrentShopSlug,
  filterStocksForCurrentShop,
  filterWalletsForCurrentShop,
  safeInsertWithShop,
  stripShopMarker,
} from '@/app/lib/shopFilter';
import {
  buildQuickSellOrderPayload,
  buildStockWriteoffCostTxPayload,
} from '@/app/lib/orderToStock';
import type { UserAccount } from './PhoneAuth';
import { ImageGalleryModal } from './ImageGalleryModal';
import { ResilientImage } from './ResilientImage';
import { BaseModal } from './BaseModal';
import {
  Plus,
  Pencil,
  Trash2,
  Clock,
  Search,
  X,
  Camera,
  RefreshCw,
  Minus,
  Package,
  Loader2,
  Check,
  CheckCircle2,
  AlertTriangle,
  Wallet,
  ZoomIn,
  FileText,
  TrendingUp,
  ShoppingBag,
  Phone,
  User,
  MapPin,
  ChevronRight,
} from 'lucide-react';

interface StockItem {
  id: string;
  category: string;
  itemName: string;
  quantity: number;
  costPrice: number;
  sellingPrice: number;
  imageUrl: string;
  notes: string;
  status: 'Ordering' | 'InStock';
  __createdAtVal: number;
}

type StockFilterTab = 'all' | 'ready' | 'low' | 'out' | 'ordering';

function isActiveStockItem(s: Pick<StockItem, 'quantity' | 'status'>): boolean {
  return s.quantity > 0 || s.status === 'Ordering';
}

function fmtNum(val: number | string): string {
  const n = Number(val) || 0;
  return Math.round(n).toLocaleString('en-US');
}

function formatNumberInput(val: string): string {
  if (!val) return '';
  const parts = String(val).split('.');
  parts[0] = parts[0].replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  return parts.join('.');
}

function cleanMovementNote(note?: string, type?: string): string {
  const raw = stripShopMarker(note || '')
    .replace(/^#STOCK#\s*/i, '')
    .trim();
  if (!raw || /^\?+$/.test(raw)) {
    return type === 'IN' ? 'ເພີ່ມສິນຄ້າເຂົ້າສາງ' : 'ຕັດສິນຄ້າອອກຈາກສາງ';
  }
  return raw;
}

interface OrderStockProps {
  currentUser?: UserAccount | null;
  onOpenCreatedOrder?: (order: any) => void;
  isActive?: boolean;
}

export default function OrderStock({ currentUser, onOpenCreatedOrder, isActive = true }: OrderStockProps = {}) {
  const [stocks, setStocks] = useState<StockItem[]>([]);
  const [listLoading, setListLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [defaultWalletId, setDefaultWalletId] = useState<string>('');

  // Toolbar & Filters
  const [search, setSearch] = useState('');
  const deferredSearch = useDeferredValue(search);
  const [filterTab, setFilterTab] = useState<StockFilterTab>('all');
  const [category, setCategory] = useState('');
  const [activeCategory, setActiveCategory] = useState('');
  const [savedCategories, setSavedCategories] = useState<string[]>(() =>
    readCachedStockCategories(getCurrentShopSlug())
  );
  const [catManagerOpen, setCatManagerOpen] = useState(false);
  const [catManagerInitialAssign, setCatManagerInitialAssign] = useState<string | null>(null);
  const [catManagerAutoFocus, setCatManagerAutoFocus] = useState(false);
  const categories = useMemo(
    () => mergeStockCategories(savedCategories, stocks.map((item) => item.category)),
    [savedCategories, stocks]
  );

  // Add / Edit Modal state
  const [formOpen, setFormOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [itemName, setItemName] = useState('');
  const [quantity, setQuantity] = useState('');
  const [costPrice, setCostPrice] = useState('');
  const [sellingPrice, setSellingPrice] = useState('');
  const [notes, setNotes] = useState('');
  const [status, setStatus] = useState<'Ordering' | 'InStock'>('InStock');
  const [imageFile, setImageFile] = useState<File | null>(null);
  const [imagePreviewUrl, setImagePreviewUrl] = useState('');
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState('');
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Item-level states
  const [detailItemId, setDetailItemId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [deleteModalItem, setDeleteModalItem] = useState<StockItem | null>(null);
  const [deleteCostMode, setDeleteCostMode] = useState<'keep_cost' | 'delete_cost'>('keep_cost');
  const [deleteError, setDeleteError] = useState('');
  const [deleteBanner, setDeleteBanner] = useState<string | null>(null);
  const [updatingQtyId, setUpdatingQtyId] = useState<string | null>(null);
  const [previewModalUrl, setPreviewModalUrl] = useState<{ url: string; title: string } | null>(
    null
  );

  // Quick Sell modal state
  const [sellItemId, setSellItemId] = useState<string | null>(null);
  const [sellQty, setSellQty] = useState(1);
  const [sellPrice, setSellPrice] = useState('');
  const [sellPhone, setSellPhone] = useState('');
  const [sellCustomerName, setSellCustomerName] = useState('');
  const [sellTransport, setSellTransport] = useState('');
  const [sellVillage, setSellVillage] = useState('');
  const [sellPaymentMethod, setSellPaymentMethod] = useState<'COD' | 'ຈ່າຍແລ້ວ'>('COD');
  const [sellDeposit, setSellDeposit] = useState('');
  const [sellStatus, setSellStatus] = useState<string>('ກຽມສົ່ງເຄື່ອງ');
  const [sellSaving, setSellSaving] = useState(false);
  const [sellError, setSellError] = useState('');
  const [saleBanner, setSaleBanner] = useState<{ msg: string; order: any } | null>(null);

  // Movement history modal
  const [movementModal, setMovementModal] = useState<StockItem | null>(null);
  const [movements, setMovements] = useState<any[]>([]);
  const [movementsLoading, setMovementsLoading] = useState(false);

  // Per-shop stock catalog share-link permission
  const [stockCatalogAllowed, setStockCatalogAllowed] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    const slug = (getCurrentShopSlug() || 'namfon').toLowerCase();
    if (slug === 'namfon' || slug === '2055796816') return true;
    return localStorage.getItem('allowStockCatalog') === 'true';
  });

  useEffect(() => {
    let active = true;
    const slug = (getCurrentShopSlug() || 'namfon').toLowerCase();
    isStockCatalogAllowedForShop(slug)
      .then((allowed) => {
        if (!active) return;
        setStockCatalogAllowed(allowed);
        if (typeof window !== 'undefined') {
          localStorage.setItem('allowStockCatalog', String(allowed));
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  const fetchStocks = useCallback(async (silent = false) => {
    if (!silent) setListLoading(true);
    else setRefreshing(true);
    try {
      const currentShop = getCurrentShopSlug();
      const [{ data, error }, loadedCats] = await Promise.all([
        fetchStockRows<Record<string, any>>(),
        loadStockCategories(currentShop),
      ]);
      setSavedCategories(loadedCats);
      if (data && !error) {
        const shopScopedData = filterStocksForCurrentShop(data);
        const arr: StockItem[] = shopScopedData.map((d: any) => {
          const createdAtVal = d.created_at
            ? new Date(d.created_at).getTime()
            : d.created_at_client || Date.now();

          let rawNotes = stripShopMarker(d.notes || '');
          let parsedStatus: 'Ordering' | 'InStock' = 'InStock';
          if (rawNotes.startsWith('#ORDERING#')) {
            parsedStatus = 'Ordering';
            rawNotes = rawNotes.replace('#ORDERING#', '').trim();
          } else if (rawNotes.startsWith('#INSTOCK#')) {
            parsedStatus = 'InStock';
            rawNotes = rawNotes.replace('#INSTOCK#', '').trim();
          }

          return {
            id: d.id,
            itemName: d.itemName || d.item_name || '',
            quantity: typeof d.quantity === 'number' ? d.quantity : Number(d.quantity) || 0,
            costPrice:
              typeof d.costPrice === 'number' ? d.costPrice : Number(d.cost_price) || 0,
            sellingPrice:
              typeof d.sellingPrice === 'number'
                ? d.sellingPrice
                : Number(d.selling_price) || 0,
            imageUrl: d.imageUrl || d.image_url || '',
            category: rawNotes.match(/^\[CAT:([^\]]+)\]/)?.[1] || '',
            notes: rawNotes.replace(/^\[CAT:[^\]]+\]\s*/, ''),
            status: parsedStatus,
            __createdAtVal: createdAtVal,
          };
        });
        arr.sort((a, b) => b.__createdAtVal - a.__createdAtVal);
        setStocks(arr);
        const mergedCats = mergeStockCategories(loadedCats, arr.map((item) => item.category));
        setActiveCategory((previous) =>
          !previous || mergedCats.includes(previous) ? previous : ''
        );
      }
    } finally {
      setListLoading(false);
      setRefreshing(false);
    }
  }, []);

  const stockInitRef = useRef(false);
  useEffect(() => {
    if (!isActive) return;
    if (!stockInitRef.current) {
      stockInitRef.current = true;
      fetchStocks(false);
      supabase
        .from('wallets')
        .select('*')
        .then(({ data }) => {
          if (data) {
            const shopWallets = filterWalletsForCurrentShop(data);
            const comp =
              shopWallets.find((w: any) => w.type === 'W-COMP') ||
              shopWallets.find((w: any) => w.type !== 'partner');
            if (comp?.id) setDefaultWalletId(String(comp.id));
          }
        });
    } else {
      fetchStocks(true);
    }

    let localTimer: ReturnType<typeof setTimeout> | null = null;
    const onLocalOrderUpdated = () => {
      if (localTimer) clearTimeout(localTimer);
      localTimer = setTimeout(() => {
        localTimer = null;
        fetchStocks(true);
      }, 200);
    };
    window.addEventListener('local_order_updated', onLocalOrderUpdated);
    const channel = supabase
      .channel('stocks_changes')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'stocks' }, () => {
        fetchStocks(true);
      })
      .subscribe();
    return () => {
      if (localTimer) clearTimeout(localTimer);
      window.removeEventListener('local_order_updated', onLocalOrderUpdated);
      supabase.removeChannel(channel);
    };
  }, [isActive, fetchStocks]);

  useEffect(() => {
    if (!saleBanner) return;
    const t = setTimeout(() => setSaleBanner(null), 6000);
    return () => clearTimeout(t);
  }, [saleBanner]);

  useEffect(() => {
    if (!deleteBanner) return;
    const t = setTimeout(() => setDeleteBanner(null), 5000);
    return () => clearTimeout(t);
  }, [deleteBanner]);

  useEffect(() => {
    return () => {
      if (imagePreviewUrl && imagePreviewUrl.startsWith('blob:')) {
        URL.revokeObjectURL(imagePreviewUrl);
      }
    };
  }, [imagePreviewUrl]);

  useEffect(() => {
    if (!movementModal) return;
    let cancelled = false;
    setMovementsLoading(true);
    supabase
      .from('stock_movements')
      .select('*')
      .eq('stock_id', movementModal.id)
      .order('created_at', { ascending: false })
      .then(
        ({ data }) => {
          if (cancelled) return;
          setMovements(data || []);
          setMovementsLoading(false);
        },
        () => {
          if (cancelled) return;
          setMovements([]);
          setMovementsLoading(false);
        }
      );
    return () => {
      cancelled = true;
    };
  }, [movementModal]);





  // Derived stats
  const stats = useMemo(() => {
    const activeItems = stocks.filter(isActiveStockItem);
    const total = activeItems.length;
    const totalPieces = stocks.reduce((s, i) => s + Math.max(0, i.quantity), 0);
    const totalValue = stocks.reduce(
      (s, i) => s + i.sellingPrice * Math.max(0, i.quantity),
      0
    );
    const totalCost = stocks.reduce(
      (s, i) => s + (i.costPrice || 0) * Math.max(0, i.quantity),
      0
    );
    const expectedProfit = totalValue - totalCost;
    const readyCount = stocks.filter((s) => s.quantity > 0 && s.status !== 'Ordering').length;
    const lowCount = stocks.filter((s) => s.quantity > 0 && s.quantity <= 5).length;
    const outCount = stocks.filter((s) => !isActiveStockItem(s)).length;
    const orderingCount = stocks.filter((s) => s.status === 'Ordering').length;
    return {
      total,
      totalPieces,
      totalValue,
      totalCost,
      expectedProfit,
      readyCount,
      lowCount,
      outCount,
      orderingCount,
    };
  }, [stocks]);

  const filteredStocks = useMemo(() => {
    let list = activeCategory ? stocks.filter(item => item.category === activeCategory) : stocks;
    if (filterTab === 'all') {
      list = list.filter(isActiveStockItem);
    } else if (filterTab === 'ready') {
      list = list.filter((s) => s.quantity > 0 && s.status !== 'Ordering');
    } else if (filterTab === 'low') {
      list = list.filter((s) => s.quantity > 0 && s.quantity <= 5);
    } else if (filterTab === 'out') {
      list = list.filter((s) => !isActiveStockItem(s));
    } else if (filterTab === 'ordering') {
      list = list.filter((s) => s.status === 'Ordering');
    }

    const q = deferredSearch.trim().toLowerCase();
    if (!q) return list;
    return list.filter(
      (s) =>
        s.itemName.toLowerCase().includes(q) || (s.notes || '').toLowerCase().includes(q)
    );
  }, [stocks, filterTab, deferredSearch, activeCategory]);

  const resetForm = () => {
    if (imagePreviewUrl && imagePreviewUrl.startsWith('blob:')) {
      URL.revokeObjectURL(imagePreviewUrl);
    }
    setEditingId(null);
    setItemName('');
    setQuantity('');
    setCostPrice('');
    setSellingPrice('');
    setNotes('');
    setCategory(activeCategory);
    setStatus('InStock');
    setImageFile(null);
    setImagePreviewUrl('');
    setFormError('');
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const openAddModal = () => {
    resetForm();
    setFormOpen(true);
  };

  const openEditModal = (item: StockItem) => {
    resetForm();
    setEditingId(item.id);
    setItemName(item.itemName);
    setQuantity(String(item.quantity));
    setCostPrice(item.costPrice ? String(item.costPrice) : '');
    setSellingPrice(item.sellingPrice ? String(item.sellingPrice) : '');
    setNotes(item.notes || '');
    setCategory(item.category);
    setStatus(item.status || 'InStock');
    setImagePreviewUrl(item.imageUrl || '');
    setFormOpen(true);
  };

  const handleFileSelection = (file: File) => {
    if (!file.type.startsWith('image/')) {
      setFormError('ຮອງຮັບສະເພາະໄຟລ໌ຮູບພາບ JPG, PNG, WEBP ເທົ່ານັ້ນ');
      return;
    }
    if (file.size > 8 * 1024 * 1024) {
      setFormError('ຂະໜາດໄຟລ໌ຕ້ອງບໍ່ເກີນ 8MB');
      return;
    }
    if (imagePreviewUrl && imagePreviewUrl.startsWith('blob:')) {
      URL.revokeObjectURL(imagePreviewUrl);
    }
    setImageFile(file);
    setImagePreviewUrl(URL.createObjectURL(file));
    setFormError('');
  };

  const handleSaveStock = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!itemName.trim() || quantity === '' || !sellingPrice) {
      setFormError('ກະລຸນາກອກຊື່ສິນຄ້າ, ຈຳນວນ ແລະ ລາຄາຂາຍໃຫ້ຄົບ');
      return;
    }

    setSaving(true);
    setFormError('');
    try {
      const existingItem = editingId ? stocks.find((s) => s.id === editingId) : null;
      const oldImageToDelete =
        imageFile && existingItem?.imageUrl
          ? existingItem.imageUrl
          : !imagePreviewUrl && existingItem?.imageUrl
          ? existingItem.imageUrl
          : '';

      let finalImageUrl = imagePreviewUrl && !imagePreviewUrl.startsWith('blob:') ? imagePreviewUrl : '';
      if (imageFile) {
        finalImageUrl = await uploadImageDirect(imageFile);
      } else if (!imagePreviewUrl) {
        finalImageUrl = '';
      }

      const currentShop = getCurrentShopSlug();
      const cleanCategory = sanitizeCategoryName(category);
      const taggedNotes = `${status === 'Ordering' ? '#ORDERING# ' : '#INSTOCK# '}${buildCategoryTag(cleanCategory)}${stripShopMarker(
        notes
      ).trim()} [SHOP:${currentShop}]`.trim();

      const qtyNum = Math.max(0, Number(quantity) || 0);
      const costNum = costPrice ? Math.max(0, Number(costPrice) || 0) : 0;
      const sellNum = Math.max(0, Number(sellingPrice) || 0);

      if (editingId) {
        const { error } = await supabase
          .from('stocks')
          .update({
            quantity: qtyNum,
            notes: taggedNotes,
            item_name: itemName.trim(),
            cost_price: costNum,
            selling_price: sellNum,
            image_url: finalImageUrl,
          })
          .eq('id', editingId);
        if (error) throw error;
      } else {
        const { error } = await safeInsertWithShop(supabase, 'stocks', {
          shop_id: currentShop,
          quantity: qtyNum,
          notes: taggedNotes,
          item_name: itemName.trim(),
          cost_price: costNum,
          selling_price: sellNum,
          image_url: finalImageUrl,
          created_at: new Date().toISOString(),
        });
        if (error) throw error;
      }

      if (oldImageToDelete && oldImageToDelete !== finalImageUrl) {
        void deleteImageByUrl(oldImageToDelete);
      }
      if (cleanCategory && !categoryExists(savedCategories, cleanCategory)) {
        try {
          const updatedCats = await saveStockCategories(currentShop, [...categories, cleanCategory]);
          setSavedCategories(updatedCats);
        } catch {}
      }
      setFormOpen(false);
      if (activeCategory && cleanCategory !== activeCategory) setActiveCategory('');
      resetForm();
      fetchStocks(true);
    } catch (err: any) {
      setFormError(`ເກີດຂໍ້ຜິດພາດ: ${err?.message || 'ບໍ່ສາມາດບັນທຶກໄດ້'}`);
    } finally {
      setSaving(false);
    }
  };

  const updateQty = async (item: StockItem, delta: number) => {
    const next = item.quantity + delta;
    if (next < 0 || updatingQtyId === item.id) return;

    setUpdatingQtyId(item.id);
    setStocks((prev) =>
      prev.map((s) => (s.id === item.id ? { ...s, quantity: next } : s))
    );

    try {
      const { error } = await supabase
        .from('stocks')
        .update({ quantity: next })
        .eq('id', item.id);
      if (error) throw error;

      await supabase.from('stock_movements').insert({
        stock_id: item.id,
        movement_type: delta > 0 ? 'IN' : 'OUT',
        quantity_change: Math.abs(delta),
        previous_quantity: item.quantity,
        new_quantity: next,
        notes: delta > 0 ? '#STOCK# ເພີ່ມຈຳນວນສິນຄ້າ' : '#STOCK# ຫຼຸດຈຳນວນສິນຄ້າ',
      });
    } catch {
      fetchStocks(true);
    } finally {
      setUpdatingQtyId(null);
    }
  };

  const toggleStatus = async (item: StockItem) => {
    const nextStatus: 'Ordering' | 'InStock' =
      item.status === 'Ordering' ? 'InStock' : 'Ordering';
    const currentShop = getCurrentShopSlug();
    const updatedNotes = `${
      nextStatus === 'Ordering' ? '#ORDERING# ' : '#INSTOCK# '
    }${buildCategoryTag(item.category)}${stripShopMarker(item.notes || '').trim()} [SHOP:${currentShop}]`.trim();

    setStocks((prev) =>
      prev.map((s) => (s.id === item.id ? { ...s, status: nextStatus } : s))
    );
    const { error } = await supabase
      .from('stocks')
      .update({ notes: updatedNotes })
      .eq('id', item.id);
    if (error) fetchStocks(true);
  };

  const buildStockRowNotes = (item: StockItem, nextCat: string, shopSlug: string) =>
    `${item.status === 'Ordering' ? '#ORDERING# ' : '#INSTOCK# '}${buildCategoryTag(nextCat)}${stripShopMarker(
      item.notes || ''
    ).trim()} [SHOP:${shopSlug}]`.trim();

  const handleCreateCategory = async (name: string): Promise<boolean> => {
    const clean = sanitizeCategoryName(name);
    if (!clean) return false;
    try {
      const shop = getCurrentShopSlug();
      const updated = await saveStockCategories(shop, [...categories, clean]);
      setSavedCategories(updated);
      return true;
    } catch {
      return false;
    }
  };

  const handleRenameCategory = async (oldName: string, newName: string): Promise<boolean> => {
    const clean = sanitizeCategoryName(newName);
    if (!clean) return false;
    try {
      const shop = getCurrentShopSlug();
      const nextList = categories.some((c) => c === oldName)
        ? categories.map((c) => (c === oldName ? clean : c))
        : [...categories, clean];
      const updatedCats = await saveStockCategories(shop, nextList);
      setSavedCategories(updatedCats);

      const affected = stocks.filter((s) => s.category === oldName);
      if (affected.length > 0) {
        const results = await Promise.all(
          affected.map((item) =>
            supabase
              .from('stocks')
              .update({ notes: buildStockRowNotes(item, clean, shop) })
              .eq('id', item.id)
          )
        );
        const failed = results.find((r) => r.error);
        if (failed?.error) throw failed.error;
        setStocks((prev) =>
          prev.map((s) => (s.category === oldName ? { ...s, category: clean } : s))
        );
      }
      if (activeCategory === oldName) setActiveCategory(clean);
      return true;
    } catch {
      fetchStocks(true);
      return false;
    }
  };

  const handleDeleteCategory = async (name: string): Promise<boolean> => {
    try {
      const shop = getCurrentShopSlug();
      const nextList = categories.filter((c) => c !== name);
      const updatedCats = await saveStockCategories(shop, nextList);
      setSavedCategories(updatedCats);

      const affected = stocks.filter((s) => s.category === name);
      if (affected.length > 0) {
        const results = await Promise.all(
          affected.map((item) =>
            supabase
              .from('stocks')
              .update({ notes: buildStockRowNotes(item, '', shop) })
              .eq('id', item.id)
          )
        );
        const failed = results.find((r) => r.error);
        if (failed?.error) throw failed.error;
        setStocks((prev) =>
          prev.map((s) => (s.category === name ? { ...s, category: '' } : s))
        );
      }
      if (activeCategory === name) setActiveCategory('');
      return true;
    } catch {
      fetchStocks(true);
      return false;
    }
  };

  const handleAssignCategory = async (name: string, selectedIds: string[]): Promise<boolean> => {
    try {
      const shop = getCurrentShopSlug();
      const selectedSet = new Set(selectedIds);
      const toUpdate: { item: StockItem; nextCat: string }[] = [];
      for (const item of stocks) {
        const wantIn = selectedSet.has(item.id);
        if (wantIn && item.category !== name) {
          toUpdate.push({ item, nextCat: name });
        } else if (!wantIn && item.category === name) {
          toUpdate.push({ item, nextCat: '' });
        }
      }
      if (toUpdate.length > 0) {
        const results = await Promise.all(
          toUpdate.map(({ item, nextCat }) =>
            supabase
              .from('stocks')
              .update({ notes: buildStockRowNotes(item, nextCat, shop) })
              .eq('id', item.id)
          )
        );
        const failed = results.find((r) => r.error);
        if (failed?.error) throw failed.error;

        const nextCatMap = new Map(toUpdate.map(({ item, nextCat }) => [item.id, nextCat]));
        setStocks((prev) =>
          prev.map((s) => (nextCatMap.has(s.id) ? { ...s, category: nextCatMap.get(s.id)! } : s))
        );
      }
      setActiveCategory(name);
      return true;
    } catch {
      fetchStocks(true);
      return false;
    }
  };

  const openDeleteModal = (item: StockItem) => {
    const totalCost = Math.max(0, Math.round((Number(item.quantity) || 0) * (Number(item.costPrice) || 0)));
    setDeleteError('');
    setDeleteCostMode(totalCost > 0 ? 'keep_cost' : 'delete_cost');
    setDeleteModalItem(item);
  };

  const handleConfirmDelete = async () => {
    const item = deleteModalItem;
    if (!item || deletingId) return;

    const totalCost = Math.max(0, Math.round((Number(item.quantity) || 0) * (Number(item.costPrice) || 0)));
    const shouldKeepCost = deleteCostMode === 'keep_cost' && totalCost > 0;

    setDeletingId(item.id);
    setDeleteError('');
    try {
      const shopSlug = getCurrentShopSlug();
      const nowIso = new Date().toISOString();

      if (shouldKeepCost) {
        const txPayload = buildStockWriteoffCostTxPayload(
          {
            itemName: item.itemName,
            quantity: item.quantity,
            costPrice: item.costPrice,
          },
          defaultWalletId,
          shopSlug,
          nowIso
        );
        if (txPayload) {
          const { error: txErr } = await safeInsertWithShop(supabase, 'transactions', txPayload);
          if (txErr) {
            setDeleteError(
              `ບໍ່ສາມາດບັນທຶກຕົ້ນທຶນລົງບັນຊີໄດ້: ${txErr.message || 'ກະລຸນາລອງໃໝ່'}`
            );
            return;
          }
        }
      }

      const { error } = await supabase.from('stocks').delete().eq('id', item.id);
      if (error) {
        setDeleteError(error.message || 'ລຶບບໍ່ສຳເລັດ ກະລຸນາລອງໃໝ່');
        return;
      }

      if (item.imageUrl) void deleteImageByUrl(item.imageUrl);
      invalidateOrderFetchCache();
      setStocks((prev) => prev.filter((s) => s.id !== item.id));
      setDetailItemId((prev) => (prev === item.id ? null : prev));
      setDeleteModalItem(null);

      if (totalCost > 0) {
        setDeleteBanner(
          shouldKeepCost
            ? `ລຶບ "${item.itemName}" ແລ້ວ • ເກັບຕົ້ນທຶນ ${fmtNum(totalCost)} ₭ ໄວ້ໃນບັນຊີ`
            : `ລຶບ "${item.itemName}" ແລະ ຕັດຕົ້ນທຶນ ${fmtNum(totalCost)} ₭ ອອກແລ້ວ`
        );
      } else {
        setDeleteBanner(`ລຶບ "${item.itemName}" ອອກຈາກສາງແລ້ວ`);
      }

      if (typeof window !== 'undefined') {
        window.dispatchEvent(
          new CustomEvent('local_order_updated', {
            detail: { type: 'stock_deleted', stockId: item.id, keepCost: shouldKeepCost },
          })
        );
      }
    } finally {
      setDeletingId(null);
    }
  };

  const detailItem = useMemo(
    () => (detailItemId ? stocks.find((s) => s.id === detailItemId) || null : null),
    [stocks, detailItemId]
  );

  const sellItem = useMemo(
    () => (sellItemId ? stocks.find((s) => s.id === sellItemId) || null : null),
    [stocks, sellItemId]
  );

  const openSellModal = (item: StockItem) => {
    if (item.quantity <= 0) {
      setDetailItemId(item.id);
      return;
    }
    setSellItemId(item.id);
    setSellQty(1);
    setSellPrice(item.sellingPrice ? String(item.sellingPrice) : '0');
    setSellPhone('');
    setSellCustomerName('');
    setSellTransport('');
    setSellVillage('');
    setSellPaymentMethod('COD');
    setSellDeposit('');
    setSellStatus('ກຽມສົ່ງເຄື່ອງ');
    setSellError('');
  };

  const handleConfirmQuickSell = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!sellItem || sellSaving) return;

    const unitPriceNum = Math.max(0, Number(sellPrice.replace(/,/g, '')) || 0);
    const qtyNum = Math.max(1, Math.min(sellItem.quantity, sellQty));
    const totalSalesNum = unitPriceNum * qtyNum;
    const depositNum =
      sellPaymentMethod === 'ຈ່າຍແລ້ວ'
        ? totalSalesNum
        : Math.max(0, Math.min(totalSalesNum, Number(sellDeposit.replace(/,/g, '')) || 0));

    if (!sellPhone.trim() && !sellCustomerName.trim()) {
      setSellError('ກະລຸນາໃສ່ເບີໂທ ຫຼື ຊື່ລູກຄ້າຢ່າງໜ້ອຍ 1 ຊ່ອງ');
      return;
    }

    setSellSaving(true);
    setSellError('');
    try {
      const shopSlug = getCurrentShopSlug();
      const orderId =
        typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
          ? crypto.randomUUID()
          : `ord-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
      const nowIso = new Date().toISOString();

      const orderPayload = buildQuickSellOrderPayload({
        orderId,
        stock: sellItem,
        quantity: qtyNum,
        unitPrice: unitPriceNum,
        customerName: sellCustomerName,
        phone: sellPhone,
        transport: sellTransport,
        village: sellVillage,
        paymentMethod: sellPaymentMethod,
        deposit: depositNum,
        status: sellStatus,
        walletId: defaultWalletId,
        orderedBy: currentUser?.staffName || '',
        staffId: currentUser?.isStaff ? currentUser.staffId : undefined,
        shopSlug,
        nowIso,
      });

      let { error: insertErr } = await supabase.from('orders').insert(orderPayload);
      if (insertErr && insertErr.message?.includes('shop_id')) {
        const retryPayload = { ...orderPayload };
        delete retryPayload.shop_id;
        const retry = await supabase.from('orders').insert(retryPayload);
        insertErr = retry.error;
      }
      if (insertErr) throw insertErr;

      // Deduct stock quantity & record movement
      const { data: latestStock } = await supabase
        .from('stocks')
        .select('quantity')
        .eq('id', sellItem.id)
        .maybeSingle();
      const prevQty = Math.max(0, Number(latestStock?.quantity ?? sellItem.quantity) || 0);
      const nextQty = Math.max(0, prevQty - qtyNum);

      await supabase.from('stocks').update({ quantity: nextQty }).eq('id', sellItem.id);
      await supabase.from('stock_movements').insert({
        stock_id: sellItem.id,
        movement_type: 'OUT',
        quantity_change: qtyNum,
        previous_quantity: prevQty,
        new_quantity: nextQty,
        reference_order_id: orderId,
        notes: `#STOCK# ຂາຍອອກໃຫ້ ${orderPayload.customer_name}`,
      });

      setStocks((prev) =>
        prev.map((s) => (s.id === sellItem.id ? { ...s, quantity: nextQty } : s))
      );

      window.dispatchEvent(
        new CustomEvent('local_order_updated', {
          detail: {
            type: 'new_order',
            status: orderPayload.status,
            hasCost: orderPayload.total_cost > 0,
          },
        })
      );

      setSellItemId(null);
      setSaleBanner({
        msg: `ຂາຍ "${sellItem.itemName}" x${qtyNum} ສຳເລັດແລ້ວ!`,
        order: orderPayload,
      });
    } catch (err: any) {
      setSellError(`ເກີດຂໍ້ຜິດພາດ: ${err?.message || 'ບໍ່ສາມາດສ້າງອໍເດີໄດ້'}`);
    } finally {
      setSellSaving(false);
    }
  };

  const unitProfitPreview = useMemo(() => {
    const s = Number(sellingPrice) || 0;
    const c = Number(costPrice) || 0;
    if (s <= 0) return null;
    return s - c;
  }, [sellingPrice, costPrice]);

  return (
    <div className="w-full pb-10">
      {/* ── Compact Modern Stock Overview & Share Card ── */}
      <section className="mx-2.5 sm:mx-0 mb-2.5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 shadow-[0_4px_18px_-6px_rgba(15,23,42,0.08)] overflow-hidden">
        {/* Top Row: Stock count summary + compact View / Share actions */}
        <div className="px-3.5 py-2.5 sm:px-4 sm:py-3 flex items-center justify-between gap-2 bg-gradient-to-r from-slate-50/90 via-white to-teal-50/40 dark:from-slate-900 dark:via-slate-900 dark:to-teal-950/30 border-b border-slate-100 dark:border-slate-800/80">
          <div className="min-w-0 flex items-center gap-2 flex-wrap">
            <span className="inline-flex items-center gap-1.5 text-sm sm:text-base font-black text-slate-900 dark:text-white tracking-tight">
              <span className="w-2 h-2 rounded-full bg-gradient-to-tr from-teal-500 to-emerald-400 shrink-0" />
              <span>{stats.total} ລາຍການ</span>
            </span>
            <span className="px-2 py-0.5 rounded-full bg-teal-50 dark:bg-teal-500/15 text-teal-700 dark:text-teal-300 text-[11px] font-extrabold tabular-nums border border-teal-200/70 dark:border-teal-500/25">
              {fmtNum(stats.totalPieces)} ຊິ້ນ
            </span>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            {stockCatalogAllowed ? (
              <>
                <a
                  href={catalogUrl(getCurrentShopSlug())}
                  target="_blank"
                  rel="noopener noreferrer"
                  title="ເບິ່ງໜ້າລູກຄ້າ"
                  aria-label="ເບິ່ງໜ້າລູກຄ້າ"
                  className="h-8 px-2.5 sm:px-3 rounded-xl bg-slate-100/90 dark:bg-slate-800 hover:bg-slate-200/80 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 border border-slate-200/80 dark:border-slate-700 text-[11px] font-bold inline-flex items-center gap-1 transition-all active:scale-95"
                >
                  <ExternalLink className="w-3.5 h-3.5 text-teal-600 dark:text-teal-400 shrink-0" />
                  <span className="hidden sm:inline">ໜ້າລູກຄ້າ</span>
                </a>
                <button
                  type="button"
                  onClick={() => shareCatalog(getCurrentShopSlug())}
                  className="h-8 px-3 rounded-xl bg-slate-900 dark:bg-teal-600 hover:bg-slate-800 dark:hover:bg-teal-500 text-white text-[11px] font-extrabold inline-flex items-center gap-1.5 shadow-xs transition-all active:scale-95 cursor-pointer"
                >
                  <Share2 className="w-3.5 h-3.5 shrink-0" />
                  <span>ແຊຣ໌</span>
                  <span className="hidden sm:inline">ໃຫ້ລູກຄ້າ</span>
                </button>
              </>
            ) : (
              <button
                type="button"
                onClick={() => {
                  void Swal.fire({
                    icon: 'info',
                    title: 'ລິ້ງສິນຄ້າໃນສາງຖືກປິດໄວ້',
                    text: 'ບັນຊີຮ້ານນີ້ຍັງບໍ່ໄດ້ເປີດສິດແຊຣ໌ລິ້ງສິນຄ້າໃນສາງ ກະລຸນາຕິດຕໍ່ຜູ້ດູແລລະບົບເພື່ອເປີດໃຊ້ງານ',
                    confirmButtonText: 'ຕົກລົງ',
                  });
                }}
                className="h-8 px-2.5 sm:px-3 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400 border border-slate-200/80 dark:border-slate-700 text-[11px] font-bold inline-flex items-center gap-1.5 cursor-pointer"
                title="ລິ້ງສິນຄ້າໃນສາງຍັງບໍ່ໄດ້ເປີດໃຊ້ງານ"
              >
                <Lock className="w-3.5 h-3.5 shrink-0" />
                <span>ລິ້ງສິນຄ້າປິດຢູ່</span>
              </button>
            )}
          </div>
        </div>

        {/* Bottom Row: Clean 3-Column Financial Strip */}
        <div className="grid grid-cols-3 divide-x divide-slate-100 dark:divide-slate-800/80">
          <div className="px-2.5 sm:px-4 py-2 sm:py-2.5 min-w-0">
            <span className="text-[10px] sm:text-[11px] font-bold text-slate-400 dark:text-slate-500 block truncate">
              ມູນຄ່າຂາຍ
            </span>
            <p className="text-xs sm:text-sm font-black text-blue-600 dark:text-sky-400 font-mono tabular-nums truncate mt-0.5">
              {fmtNum(stats.totalValue)}
              <span className="text-[10px] font-sans font-bold ml-0.5">₭</span>
            </p>
          </div>
          <div className="px-2.5 sm:px-4 py-2 sm:py-2.5 min-w-0">
            <span className="text-[10px] sm:text-[11px] font-bold text-slate-400 dark:text-slate-500 block truncate">
              ຕົ້ນທຶນລວມ
            </span>
            <p className="text-xs sm:text-sm font-black text-rose-600 dark:text-rose-400 font-mono tabular-nums truncate mt-0.5">
              {fmtNum(stats.totalCost)}
              <span className="text-[10px] font-sans font-bold ml-0.5">₭</span>
            </p>
          </div>
          <div className="px-2.5 sm:px-4 py-2 sm:py-2.5 min-w-0">
            <span className="text-[10px] sm:text-[11px] font-bold text-slate-400 dark:text-slate-500 block truncate">
              ກຳໄລຄາດໝາຍ
            </span>
            <p
              className={`text-xs sm:text-sm font-black font-mono tabular-nums truncate mt-0.5 ${
                stats.expectedProfit >= 0
                  ? 'text-emerald-600 dark:text-emerald-400'
                  : 'text-rose-600 dark:text-rose-400'
              }`}
            >
              {stats.expectedProfit > 0 ? '+' : ''}
              {fmtNum(stats.expectedProfit)}
              <span className="text-[10px] font-sans font-bold ml-0.5">₭</span>
            </p>
          </div>
        </div>
      </section>

      {/* ── Unified Sticky Search, Status & Category Control Bar ── */}
      <div className="sticky top-0 z-30 bg-[var(--background)]/95 dark:bg-slate-900/95 backdrop-blur-xl mx-0 sm:-mx-6 lg:-mx-8 mb-3 border-b border-slate-200/75 dark:border-slate-800 shadow-2xs">
        <div className="bg-white/95 dark:bg-slate-900/95 px-2.5 sm:px-4 py-2 space-y-2">
          {/* Row 1: Search + Refresh + Add Stock */}
          <div className="flex items-center gap-1.5 sm:gap-2">
            <div className="relative flex-1 min-w-0">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="ຄົ້ນຫາຊື່ສິນຄ້າ, ໝາຍເຫດ..."
                className="w-full h-9 pl-8.5 pr-7 rounded-xl bg-slate-100/80 dark:bg-slate-800/90 border border-slate-200/80 dark:border-slate-700 text-xs font-medium text-slate-800 dark:text-white placeholder-slate-400 outline-none focus:border-teal-500 focus:bg-white dark:focus:bg-slate-800 transition-colors"
              />
              {search && (
                <button
                  type="button"
                  onClick={() => setSearch('')}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            <button
              type="button"
              onClick={() => fetchStocks(true)}
              disabled={refreshing}
              title="ຣີເຟຣຊ"
              className="w-9 h-9 rounded-xl bg-slate-100/90 dark:bg-slate-800 hover:bg-slate-200/80 dark:hover:bg-slate-700 border border-slate-200/80 dark:border-slate-700 text-slate-600 dark:text-slate-300 flex items-center justify-center shrink-0 cursor-pointer active:scale-95 transition-all"
            >
              <RefreshCw
                className={`w-3.5 h-3.5 text-emerald-500 ${refreshing ? 'animate-spin' : ''}`}
              />
            </button>

            <button
              type="button"
              onClick={openAddModal}
              className="inline-flex items-center gap-1 h-9 px-3 sm:px-3.5 rounded-xl bg-gradient-to-r from-teal-500 to-emerald-600 hover:from-teal-600 hover:to-emerald-700 text-white text-xs font-extrabold shadow-sm shadow-teal-500/20 shrink-0 cursor-pointer active:scale-95 transition-all"
            >
              <Plus className="w-3.5 h-3.5 stroke-[2.6]" />
              <span>ເພີ່ມ</span>
              <span className="hidden sm:inline">ສິນຄ້າ</span>
            </button>
          </div>

          {/* Row 2: Compact Status Filter Pills */}
          <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
            {(
              [
                { id: 'all', label: 'ທັງໝົດ', count: stats.total, dot: '' },
                {
                  id: 'ready',
                  label: 'ພ້ອມຂາຍ',
                  count: stats.readyCount,
                  dot: 'bg-emerald-500',
                },
                {
                  id: 'low',
                  label: 'ໃກ້ໝົດ',
                  count: stats.lowCount,
                  dot: 'bg-amber-500',
                },
                {
                  id: 'out',
                  label: 'ໝົດສາງ',
                  count: stats.outCount,
                  dot: 'bg-rose-500',
                },
                ...(stats.orderingCount > 0
                  ? [
                      {
                        id: 'ordering' as const,
                        label: 'ກຳລັງສັ່ງ',
                        count: stats.orderingCount,
                        dot: 'bg-sky-500',
                      },
                    ]
                  : []),
              ] as const
            ).map((tf) => {
              const active = filterTab === tf.id;
              return (
                <button
                  key={tf.id}
                  type="button"
                  onClick={() => setFilterTab(tf.id)}
                  className={`h-7 px-2.5 rounded-full text-[11px] font-bold border inline-flex items-center gap-1 shrink-0 transition-all cursor-pointer ${
                    active
                      ? tf.id === 'low'
                        ? 'bg-amber-500 text-white border-amber-500 shadow-2xs'
                        : tf.id === 'out'
                        ? 'bg-rose-600 text-white border-rose-600 shadow-2xs'
                        : tf.id === 'ordering'
                        ? 'bg-sky-600 text-white border-sky-600 shadow-2xs'
                        : 'bg-slate-900 dark:bg-white text-white dark:text-slate-900 border-slate-900 dark:border-white shadow-2xs'
                      : 'bg-slate-50/90 dark:bg-slate-800/80 text-slate-600 dark:text-slate-300 border-slate-200/80 dark:border-slate-700 hover:border-slate-300'
                  }`}
                >
                  {tf.dot && !active && (
                    <span className={`w-1.5 h-1.5 rounded-full ${tf.dot}`} />
                  )}
                  <span>{tf.label}</span>
                  <span className="tabular-nums opacity-75">{tf.count}</span>
                </button>
              );
            })}
          </div>

          {/* Row 3: Slim Category Chips & Manage Button */}
          <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pt-1 border-t border-slate-100 dark:border-slate-800/80">
            <button
              type="button"
              aria-pressed={activeCategory === ''}
              onClick={() => setActiveCategory('')}
              className={`shrink-0 h-7 px-2.5 rounded-lg text-[11px] font-bold inline-flex items-center gap-1 transition-all active:scale-95 cursor-pointer ${
                activeCategory === ''
                  ? 'bg-teal-600 text-white shadow-2xs'
                  : 'bg-slate-100/80 dark:bg-slate-800/80 text-slate-600 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-slate-700'
              }`}
            >
              <span>ທຸກໝວດ</span>
              <span className="tabular-nums opacity-80">
                {filterTab === 'out' ? stats.outCount : stats.total}
              </span>
            </button>

            {categories.map((name) => {
              const isSelected = activeCategory === name;
              const tone = getCategoryTone(name);
              const catCount = stocks.filter(
                (it) =>
                  it.category === name &&
                  (filterTab === 'out' ? !isActiveStockItem(it) : isActiveStockItem(it))
              ).length;
              return (
                <button
                  key={name}
                  type="button"
                  aria-pressed={isSelected}
                  onClick={() => setActiveCategory(isSelected ? '' : name)}
                  className={`shrink-0 h-7 px-2.5 rounded-lg text-[11px] font-bold inline-flex items-center gap-1.5 transition-all active:scale-95 cursor-pointer ${
                    isSelected
                      ? 'bg-teal-600 text-white shadow-2xs'
                      : 'bg-slate-100/80 dark:bg-slate-800/80 text-slate-600 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-slate-700'
                  }`}
                >
                  <span
                    className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                      isSelected ? 'bg-white' : tone.dot
                    }`}
                  />
                  <span className="max-w-[110px] truncate">{name}</span>
                  <span className="tabular-nums opacity-75">{catCount}</span>
                </button>
              );
            })}

            {activeCategory && (
              <button
                type="button"
                onClick={() => {
                  setCatManagerInitialAssign(activeCategory);
                  setCatManagerAutoFocus(false);
                  setCatManagerOpen(true);
                }}
                className="shrink-0 h-7 px-2.5 rounded-lg bg-teal-50 dark:bg-teal-500/15 text-teal-700 dark:text-teal-300 border border-teal-200/80 dark:border-teal-500/30 text-[11px] font-bold inline-flex items-center gap-1 active:scale-95 transition-all cursor-pointer"
              >
                <Plus className="w-3 h-3 stroke-[2.5]" />
                <span>ເລືອກສິນຄ້າ</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => {
                setCatManagerInitialAssign(null);
                setCatManagerAutoFocus(true);
                setCatManagerOpen(true);
              }}
              className="shrink-0 h-7 px-2.5 rounded-lg text-teal-700 dark:text-teal-300 hover:bg-teal-50 dark:hover:bg-teal-500/15 border border-dashed border-teal-300/90 dark:border-teal-500/35 text-[11px] font-bold inline-flex items-center gap-1 active:scale-95 transition-all cursor-pointer"
            >
              {categories.length > 0 ? (
                <LayoutGrid className="w-3 h-3" />
              ) : (
                <Plus className="w-3 h-3 stroke-[2.6]" />
              )}
              <span>{categories.length > 0 ? 'ໝວດໝູ່' : 'ເພີ່ມໝວດ'}</span>
            </button>
          </div>
        </div>
      </div>

      {/* ── Delete Feedback Banner ── */}
      {deleteBanner && (
        <div className="px-2.5 sm:px-0 mb-3">
          <div className="p-3 rounded-2xl bg-slate-900 dark:bg-slate-800 text-white border border-slate-700/70 shadow-md flex items-center justify-between gap-2.5">
            <div className="flex items-center gap-2 min-w-0">
              <CheckCircle2 className="w-4.5 h-4.5 shrink-0 text-emerald-400" />
              <span className="text-xs sm:text-[13px] font-bold leading-snug">{deleteBanner}</span>
            </div>
            <button
              type="button"
              onClick={() => setDeleteBanner(null)}
              className="w-6 h-6 rounded-lg bg-white/10 hover:bg-white/20 flex items-center justify-center shrink-0 cursor-pointer"
              aria-label="ປິດແຈ້ງເຕືອນ"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      )}

      {/* ── Sale Success Banner (with 1-tap View Bill shortcut) ── */}
      {saleBanner && (
        <div className="px-2.5 sm:px-0 mb-3">
          <div className="p-3 rounded-2xl bg-gradient-to-r from-emerald-500 to-teal-600 text-white shadow-md shadow-emerald-500/25 flex items-center justify-between gap-2.5">
            <div className="flex items-center gap-2 min-w-0">
              <CheckCircle2 className="w-5 h-5 shrink-0 text-white" />
              <span className="text-xs sm:text-sm font-extrabold truncate">{saleBanner.msg}</span>
            </div>
            <div className="flex items-center gap-1.5 shrink-0">
              {onOpenCreatedOrder && (
                <button
                  type="button"
                  onClick={() => {
                    const ord = saleBanner.order;
                    setSaleBanner(null);
                    onOpenCreatedOrder(ord);
                  }}
                  className="px-2.5 py-1 rounded-xl bg-white text-emerald-700 text-[11px] font-black inline-flex items-center gap-0.5 shadow-2xs active:scale-95 cursor-pointer"
                >
                  <span>ເບິ່ງບິນ</span>
                  <ChevronRight className="w-3.5 h-3.5" />
                </button>
              )}
              <button
                type="button"
                onClick={() => setSaleBanner(null)}
                className="w-6 h-6 rounded-lg bg-white/15 hover:bg-white/25 flex items-center justify-center cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ── 2-Column E-Commerce Product Grid (Shopee / TikTok Shop Style) ── */}
      <div className="px-2.5 sm:px-0">
        {listLoading ? (
          <div className="py-16 flex flex-col items-center justify-center gap-2 text-slate-400">
            <Loader2 className="w-6 h-6 animate-spin text-teal-500" />
            <span className="text-xs font-bold">ກຳລັງໂຫຼດສິນຄ້າສະຕັອກ...</span>
          </div>
        ) : filteredStocks.length === 0 ? (
          <div className="py-14 text-center bg-white/85 dark:bg-slate-900/70 rounded-3xl border border-slate-200/70 dark:border-slate-800 space-y-3">
            <div className="w-12 h-12 rounded-2xl bg-slate-100 dark:bg-slate-800 text-slate-400 flex items-center justify-center mx-auto">
              <Package className="w-6 h-6" />
            </div>
            <p className="text-sm font-bold text-slate-500 dark:text-slate-400">
              {search ? 'ບໍ່ພົບສິນຄ້າທີ່ຄົ້ນຫາ' : 'ຍັງບໍ່ມີສິນຄ້າໃນໝວດນີ້'}
            </p>
            {!search && (
              <button
                type="button"
                onClick={openAddModal}
                className="inline-flex items-center gap-1.5 h-9 px-4 rounded-2xl bg-gradient-to-r from-teal-500 to-emerald-600 hover:from-teal-600 hover:to-emerald-700 text-white text-xs font-extrabold shadow-sm cursor-pointer active:scale-95"
              >
                <Plus className="w-4 h-4" />
                <span>ເພີ່ມສິນຄ້າໃໝ່</span>
              </button>
            )}
          </div>
        ) : (
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-2.5 sm:gap-3.5">
            {filteredStocks.map((item, stockIdx) => {
              const isOrdering = item.status === 'Ordering';
              const isOut = !isOrdering && item.quantity <= 0;
              const isLow = !isOrdering && item.quantity > 0 && item.quantity <= 5;
              const unitProfit = item.sellingPrice - (item.costPrice || 0);
              const hasImage = Boolean(item.imageUrl?.startsWith('http'));

              const badgeCfg = isOrdering
                ? { label: 'ກຳລັງສັ່ງ', cls: 'bg-sky-500/95 text-white' }
                : isOut
                ? { label: 'ໝົດສາງ', cls: 'bg-rose-600/95 text-white' }
                : isLow
                ? { label: 'ໃກ້ໝົດ', cls: 'bg-amber-500/95 text-white' }
                : { label: 'ພ້ອມຂາຍ', cls: 'bg-emerald-500/95 text-white' };

              return (
                <div
                  key={item.id}
                  role="button"
                  tabIndex={0}
                  onClick={() => openSellModal(item)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      openSellModal(item);
                    }
                  }}
                  className={`cv-grid-card group relative rounded-[20px] sm:rounded-[22px] bg-white dark:bg-slate-900 border border-slate-200/75 dark:border-slate-800 overflow-hidden shadow-[0_4px_16px_-4px_rgba(15,23,42,0.06)] hover:shadow-[0_12px_28px_-8px_rgba(15,23,42,0.14)] dark:shadow-[0_8px_22px_-8px_rgba(0,0,0,0.55)] hover:border-teal-300/80 dark:hover:border-teal-500/40 active:scale-[0.98] transition-all duration-200 flex flex-col text-left cursor-pointer ${
                    deletingId === item.id ? 'opacity-40 pointer-events-none' : ''
                  }`}
                >
                  {/* Top Square Product Image */}
                  <div className="aspect-square w-full relative overflow-hidden bg-gradient-to-br from-slate-50 via-slate-100/70 to-slate-100 dark:from-slate-800/80 dark:to-slate-900 flex items-center justify-center">
                    {hasImage ? (
                      <ResilientImage
                        src={item.imageUrl}
                        alt={item.itemName}
                        loading={stockIdx < 4 ? 'eager' : 'lazy'}
                        fetchPriority={stockIdx < 4 ? 'high' : undefined}
                        decoding="async"
                        iconClassName="w-8 h-8"
                        className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                      />
                    ) : (
                      <div className="w-14 h-14 sm:w-16 sm:h-16 rounded-2xl bg-white/85 dark:bg-slate-800/90 border border-slate-200/70 dark:border-slate-700/70 shadow-2xs flex items-center justify-center group-hover:scale-105 transition-transform duration-300">
                        <Package className="w-7 h-7 sm:w-8 sm:h-8 text-slate-300 dark:text-slate-600" />
                      </div>
                    )}

                    {/* Top-Left Status Pill */}
                    <span
                      className={`absolute top-2 left-2 z-10 px-2 py-0.5 rounded-full text-[10px] sm:text-[11px] font-extrabold tracking-tight shadow-sm backdrop-blur-md border border-white/25 inline-flex items-center gap-1 ${badgeCfg.cls}`}
                    >
                      <span className="w-1.5 h-1.5 rounded-full bg-white/95 shrink-0" />
                      <span>{badgeCfg.label}</span>
                    </span>

                    {/* Top-Right Frosted Glass Edit / Manage Button */}
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setDetailItemId(item.id);
                      }}
                      title="ແກ້ໄຂ / ຈັດການສິນຄ້າ"
                      aria-label="ແກ້ໄຂສິນຄ້າ"
                      className="absolute top-2 right-2 z-20 w-8 h-8 rounded-full bg-white/90 dark:bg-slate-900/85 hover:bg-teal-500 dark:hover:bg-teal-500 text-slate-700 dark:text-slate-200 hover:text-white backdrop-blur-md border border-white/80 dark:border-white/15 shadow-sm flex items-center justify-center active:scale-90 transition-all cursor-pointer"
                    >
                      <Pencil className="w-3.5 h-3.5" />
                    </button>

                    {/* Sold-Out Center Scrim */}
                    {isOut && (
                      <div className="absolute inset-0 bg-slate-950/30 backdrop-blur-[1px] flex items-center justify-center">
                        <span className="px-3 py-1 rounded-full bg-black/65 text-white text-[11px] font-black tracking-wide border border-white/20 shadow-md">
                          ສິນຄ້າໝົດ
                        </span>
                      </div>
                    )}

                    {/* Bottom-Right Stock Count Pill */}
                    <span className="absolute bottom-2 right-2 z-10 px-2 py-0.5 rounded-full bg-slate-900/70 dark:bg-black/70 backdrop-blur-md text-white text-[10px] sm:text-[11px] font-bold tabular-nums border border-white/15 shadow-xs">
                      ເຫຼືອ {fmtNum(item.quantity)}
                    </span>
                  </div>

                  {/* Clean, Airy Product Details */}
                  <div className="p-2.5 sm:p-3.5 flex-1 flex flex-col justify-between gap-2 w-full">
                    {item.category && <span className="text-xs font-semibold text-teal-700 dark:text-teal-300 break-words">{item.category}</span>}
                    <h3 className="text-[13px] sm:text-[14px] font-extrabold text-slate-800 dark:text-slate-100 leading-snug line-clamp-2">
                      {item.itemName || 'ສິນຄ້າບໍ່ມີຊື່'}
                    </h3>

                    <div className="space-y-1.5">
                      {/* Prominent Selling Price */}
                      <div className="flex items-baseline gap-0.5 text-blue-600 dark:text-sky-400">
                        <span className="text-[16px] sm:text-[18px] font-black font-mono tabular-nums tracking-tight leading-none">
                          {fmtNum(item.sellingPrice)}
                        </span>
                        <span className="text-[11px] sm:text-xs font-extrabold">₭</span>
                      </div>

                      {/* Subtle Cost & Profit Footer Row */}
                      <div className="pt-1.5 border-t border-slate-100 dark:border-slate-800/80 flex items-center justify-between gap-1 flex-wrap text-[10.5px] sm:text-[11px] tabular-nums">
                        <span className="text-slate-400 dark:text-slate-500 font-semibold truncate">
                          ທຶນ{' '}
                          <span className="font-mono font-bold text-rose-500 dark:text-rose-400">
                            {fmtNum(item.costPrice)}₭
                          </span>
                        </span>
                        <span
                          className={`px-1.5 py-0.5 rounded-md font-mono font-extrabold shrink-0 ${
                            unitProfit >= 0
                              ? 'bg-emerald-50 dark:bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'
                              : 'bg-rose-50 dark:bg-rose-500/15 text-rose-600 dark:text-rose-400'
                          }`}
                        >
                          {unitProfit >= 0 ? '+' : ''}
                          {fmtNum(unitProfit)}₭
                        </span>
                      </div>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}












      </div>

      {/* ── Quick Sell Modal (1-Tap From Product Card) ── */}
      <BaseModal
        isOpen={Boolean(sellItem)}
        onClose={() => {
          if (!sellSaving) setSellItemId(null);
        }}
        title="ຂາຍສິນຄ້າສະຕັອກ"
        icon={<ShoppingBag className="w-5 h-5 text-emerald-600" />}
        maxWidth="max-w-md"
        bodyClassName="p-4 sm:p-5 bg-slate-50/60 dark:bg-slate-900/60"
      >
        {sellItem &&
          (() => {
            const unitPriceNum = Math.max(0, Number(sellPrice.replace(/,/g, '')) || 0);
            const qtyNum = Math.max(1, Math.min(sellItem.quantity, sellQty));
            const totalSalesNum = unitPriceNum * qtyNum;
            const totalCostNum = (sellItem.costPrice || 0) * qtyNum;
            const totalProfitNum = totalSalesNum - totalCostNum;
            const hasImage = Boolean(sellItem.imageUrl?.startsWith('http'));

            return (
              <form onSubmit={handleConfirmQuickSell} className="space-y-3.5">
                {/* Product Mini Hero + Quantity & Price */}
                <div className="bg-white dark:bg-slate-800/90 rounded-2xl p-3 border border-slate-200/80 dark:border-slate-700/80 space-y-3 shadow-2xs">
                  <div className="flex items-center gap-3">
                    <div className="w-15 h-15 rounded-xl overflow-hidden bg-slate-100 dark:bg-slate-900 border border-slate-200/70 dark:border-slate-700 shrink-0 flex items-center justify-center">
                      {hasImage ? (
                        <ResilientImage
                          src={sellItem.imageUrl}
                          alt={sellItem.itemName}
                          iconClassName="w-5 h-5"
                          className="w-full h-full object-cover"
                        />
                      ) : (
                        <Package className="w-6 h-6 text-slate-400" />
                      )}
                    </div>
                    <div className="flex-1 min-w-0">
                      <h4 className="text-sm font-black text-slate-900 dark:text-white leading-snug line-clamp-2">
                        {sellItem.itemName}
                      </h4>
                      <div className="mt-1 flex items-center gap-1.5 flex-wrap">
                        <span className="px-2 py-0.5 rounded-full bg-teal-50 dark:bg-teal-500/15 text-teal-700 dark:text-teal-300 text-[10.5px] font-extrabold tabular-nums">
                          ຄົງເຫຼືອ {fmtNum(sellItem.quantity)} ຊິ້ນ
                        </span>
                        {sellItem.costPrice > 0 && (
                          <span className="text-[10.5px] font-mono font-bold text-slate-400">
                            ທຶນ {fmtNum(sellItem.costPrice)}₭
                          </span>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Qty Stepper + Editable Unit Price */}
                  <div className="grid grid-cols-2 gap-2.5 pt-2.5 border-t border-slate-100 dark:border-slate-700/70">
                    <div>
                      <span className="text-[10.5px] font-bold text-slate-400 block mb-1">
                        ຈຳນວນຂາຍ
                      </span>
                      <div className="h-10 inline-flex items-center justify-between w-full bg-slate-100/90 dark:bg-slate-900 rounded-xl p-1 border border-slate-200/80 dark:border-slate-700">
                        <button
                          type="button"
                          disabled={qtyNum <= 1}
                          onClick={() => setSellQty((q) => Math.max(1, q - 1))}
                          className="w-8 h-8 rounded-lg bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 flex items-center justify-center shadow-2xs active:scale-90 disabled:opacity-35 cursor-pointer"
                        >
                          <Minus className="w-3.5 h-3.5" />
                        </button>
                        <span className="text-sm font-black font-mono tabular-nums text-slate-900 dark:text-white">
                          {qtyNum}
                        </span>
                        <button
                          type="button"
                          disabled={qtyNum >= sellItem.quantity}
                          onClick={() => setSellQty((q) => Math.min(sellItem.quantity, q + 1))}
                          className="w-8 h-8 rounded-lg bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 flex items-center justify-center shadow-2xs active:scale-90 disabled:opacity-35 cursor-pointer"
                        >
                          <Plus className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>

                    <div>
                      <span className="text-[10.5px] font-bold text-slate-400 block mb-1">
                        ລາຄາຂາຍ/ຊິ້ນ (₭)
                      </span>
                      <div className="relative">
                        <input
                          type="text"
                          inputMode="numeric"
                          value={formatNumberInput(sellPrice)}
                          onChange={(e) => {
                            const raw = e.target.value.replace(/[^0-9]/g, '');
                            setSellPrice(raw);
                          }}
                          className="w-full h-10 px-3 pr-7 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-sm font-mono font-black text-blue-600 dark:text-sky-400 text-right outline-none focus:border-teal-500"
                        />
                        <span className="absolute right-2.5 top-1/2 -translate-y-1/2 text-xs font-bold text-slate-400 pointer-events-none">
                          ₭
                        </span>
                      </div>
                    </div>
                  </div>
                </div>

                {/* Customer Phone, Name & Shipping */}
                <div className="bg-white dark:bg-slate-800/90 rounded-2xl p-3.5 border border-slate-200/80 dark:border-slate-700/80 space-y-2.5 shadow-2xs">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <div>
                      <label className="text-[11px] font-extrabold text-slate-600 dark:text-slate-300 mb-1 flex items-center gap-1">
                        <Phone className="w-3.5 h-3.5 text-emerald-500" />
                        <span>ເບີໂທ / WhatsApp</span>
                      </label>
                      <input
                        type="tel"
                        inputMode="numeric"
                        autoFocus
                        value={sellPhone}
                        onChange={(e) => setSellPhone(e.target.value)}
                        placeholder="20XXXXXXXX"
                        className="w-full h-10 px-3 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-sm font-bold font-mono text-slate-900 dark:text-white placeholder-slate-400 outline-none focus:border-teal-500 focus:bg-white dark:focus:bg-slate-900"
                      />
                    </div>

                    <div>
                      <label className="text-[11px] font-extrabold text-slate-600 dark:text-slate-300 mb-1 flex items-center gap-1">
                        <User className="w-3.5 h-3.5 text-sky-500" />
                        <span>ຊື່ລູກຄ້າ</span>
                      </label>
                      <input
                        type="text"
                        value={sellCustomerName}
                        onChange={(e) => setSellCustomerName(e.target.value)}
                        placeholder="ລູກຄ້າທົ່ວໄປ"
                        className="w-full h-10 px-3 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-sm font-bold text-slate-900 dark:text-white placeholder-slate-400 outline-none focus:border-teal-500 focus:bg-white dark:focus:bg-slate-900"
                      />
                    </div>
                  </div>

                  {/* Quick Transport Pills */}
                  <div className="flex items-center gap-1.5 flex-wrap pt-0.5">
                    <span className="text-[11px] font-bold text-slate-400 mr-0.5">ຂົນສົ່ງ:</span>
                    {['ອານຸສິດ', 'ຮຸ່ງອາລຸນ', 'ຮັບເອງ'].map((tr) => {
                      const active = sellTransport === tr;
                      return (
                        <button
                          key={tr}
                          type="button"
                          onClick={() => setSellTransport(active ? '' : tr)}
                          className={`px-2.5 py-1 rounded-xl text-[11px] font-extrabold border transition-all cursor-pointer active:scale-95 ${
                            active
                              ? 'bg-teal-600 text-white border-teal-600 shadow-2xs'
                              : 'bg-slate-50 dark:bg-slate-900 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700'
                          }`}
                        >
                          {tr}
                        </button>
                      );
                    })}
                  </div>

                  <div className="relative">
                    <MapPin className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      type="text"
                      value={sellVillage}
                      onChange={(e) => setSellVillage(e.target.value)}
                      placeholder="ສາຂາ / ທີ່ຢູ່ຈັດສົ່ງ (ບໍ່ບັງຄັບ)..."
                      className="w-full h-9 pl-8.5 pr-3 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200/90 dark:border-slate-700 text-xs font-medium text-slate-800 dark:text-white placeholder-slate-400 outline-none focus:border-teal-500"
                    />
                  </div>
                </div>

                {/* Payment Method & Initial Status */}
                <div className="bg-white dark:bg-slate-800/90 rounded-2xl p-3.5 border border-slate-200/80 dark:border-slate-700/80 space-y-2.5 shadow-2xs">
                  <div className="grid grid-cols-2 gap-1.5 bg-slate-100 dark:bg-slate-900 p-1 rounded-xl">
                    <button
                      type="button"
                      onClick={() => setSellPaymentMethod('COD')}
                      className={`h-9 rounded-lg text-xs font-extrabold transition-all cursor-pointer ${
                        sellPaymentMethod === 'COD'
                          ? 'bg-white dark:bg-amber-500 text-amber-700 dark:text-white shadow-2xs'
                          : 'text-slate-500'
                      }`}
                    >
                      COD (ປາຍທາງ)
                    </button>
                    <button
                      type="button"
                      onClick={() => setSellPaymentMethod('ຈ່າຍແລ້ວ')}
                      className={`h-9 rounded-lg text-xs font-extrabold transition-all cursor-pointer ${
                        sellPaymentMethod === 'ຈ່າຍແລ້ວ'
                          ? 'bg-white dark:bg-emerald-600 text-emerald-700 dark:text-white shadow-2xs'
                          : 'text-slate-500'
                      }`}
                    >
                      ໂອນແລ້ວ (ຈ່າຍຄົບ)
                    </button>
                  </div>

                  {sellPaymentMethod === 'COD' && (
                    <div className="flex items-center gap-2">
                      <span className="text-[11px] font-bold text-slate-500 shrink-0">
                        ມັດຈຳ (ຖ້າມີ):
                      </span>
                      <div className="relative flex-1">
                        <input
                          type="text"
                          inputMode="numeric"
                          value={formatNumberInput(sellDeposit)}
                          onChange={(e) => {
                            const raw = e.target.value.replace(/[^0-9]/g, '');
                            setSellDeposit(raw);
                          }}
                          placeholder="0"
                          className="w-full h-9 px-3 pr-7 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs font-mono font-bold text-slate-800 dark:text-white text-right outline-none focus:border-amber-500"
                        />
                        <span className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[11px] font-bold text-slate-400">
                          ₭
                        </span>
                      </div>
                    </div>
                  )}

                  {/* Quick Order Status Selector */}
                  <div className="flex items-center gap-1.5 flex-wrap pt-0.5">
                    <span className="text-[11px] font-bold text-slate-400">ສະຖານະ:</span>
                    {['ກຽມສົ່ງເຄື່ອງ', 'ສົ່ງເຄື່ອງແລ້ວ', 'ໄດ້ຮັບເງິນແລ້ວ'].map((st) => {
                      const active = sellStatus === st;
                      return (
                        <button
                          key={st}
                          type="button"
                          onClick={() => setSellStatus(st)}
                          className={`px-2.5 py-1 rounded-xl text-[11px] font-extrabold border transition-all cursor-pointer active:scale-95 ${
                            active
                              ? st === 'ກຽມສົ່ງເຄື່ອງ'
                                ? 'bg-indigo-600 text-white border-indigo-600 shadow-2xs'
                                : st === 'ສົ່ງເຄື່ອງແລ້ວ'
                                ? 'bg-purple-600 text-white border-purple-600 shadow-2xs'
                                : 'bg-emerald-600 text-white border-emerald-600 shadow-2xs'
                              : 'bg-slate-50 dark:bg-slate-900 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700'
                          }`}
                        >
                          {st}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Live Total Bar */}
                <div className="px-3.5 py-2.5 rounded-2xl bg-emerald-50/90 dark:bg-emerald-500/10 border border-emerald-200/80 dark:border-emerald-500/25 flex items-center justify-between">
                  <div>
                    <span className="text-[11px] font-bold text-emerald-700/80 dark:text-emerald-300/80 block">
                      ຍອດລວມທັງໝົດ
                    </span>
                    <span className="text-[11px] font-mono font-bold text-emerald-600 dark:text-emerald-400">
                      ກຳໄລ {totalProfitNum >= 0 ? '+' : ''}
                      {fmtNum(totalProfitNum)} ₭
                    </span>
                  </div>
                  <p className="text-lg font-black font-mono tabular-nums text-emerald-700 dark:text-emerald-300">
                    {fmtNum(totalSalesNum)} <span className="text-xs font-sans">₭</span>
                  </p>
                </div>

                {sellError && (
                  <div className="p-2.5 rounded-xl bg-rose-50 dark:bg-rose-500/15 border border-rose-200 dark:border-rose-500/30 text-xs font-bold text-rose-600 dark:text-rose-300 flex items-center gap-2">
                    <AlertTriangle className="w-4 h-4 shrink-0" />
                    <span>{sellError}</span>
                  </div>
                )}

                <div className="flex items-center gap-2 pt-1">
                  <button
                    type="button"
                    disabled={sellSaving}
                    onClick={() => setSellItemId(null)}
                    className="h-11 px-4 rounded-2xl bg-slate-200/80 dark:bg-slate-800 text-slate-700 dark:text-slate-300 text-xs font-bold cursor-pointer disabled:opacity-50"
                  >
                    ຍົກເລີກ
                  </button>
                  <button
                    type="submit"
                    disabled={sellSaving}
                    className="flex-1 h-11 px-5 rounded-2xl bg-gradient-to-r from-emerald-500 to-teal-600 hover:from-emerald-600 hover:to-teal-700 text-white text-xs sm:text-[13px] font-extrabold shadow-md shadow-emerald-500/25 inline-flex items-center justify-center gap-1.5 cursor-pointer active:scale-95 disabled:opacity-50 transition-all"
                  >
                    {sellSaving ? (
                      <>
                        <Loader2 className="w-4 h-4 animate-spin" />
                        <span>ກຳລັງສ້າງອໍເດີ...</span>
                      </>
                    ) : (
                      <>
                        <ShoppingBag className="w-4 h-4" />
                        <span>ຢືນຢັນຂາຍ ({fmtNum(totalSalesNum)} ₭)</span>
                      </>
                    )}
                  </button>
                </div>
              </form>
            );
          })()}
      </BaseModal>

      {/* ── Product Detail Modal (Back View / Management Sheet) ── */}
      <BaseModal
        isOpen={!!detailItem && !formOpen && !movementModal && !previewModalUrl}
        onClose={() => setDetailItemId(null)}
        title="ລາຍລະອຽດສິນຄ້າ"
        icon={<Package className="w-5 h-5 text-teal-600" />}
        maxWidth="max-w-md"
        bodyClassName="p-4 sm:p-5 bg-slate-50/60 dark:bg-slate-900/60"
      >
        {detailItem &&
          (() => {
            const isOrdering = detailItem.status === 'Ordering';
            const isOut = !isOrdering && detailItem.quantity <= 0;
            const isLow = !isOrdering && detailItem.quantity > 0 && detailItem.quantity <= 5;
            const unitProfit = detailItem.sellingPrice - (detailItem.costPrice || 0);
            const totalStockValue =
              detailItem.sellingPrice * Math.max(0, detailItem.quantity);
            const totalStockProfit = unitProfit * Math.max(0, detailItem.quantity);
            const hasImage = Boolean(detailItem.imageUrl?.startsWith('http'));

            const badgeCfg = isOrdering
              ? { label: 'ກຳລັງສັ່ງ', cls: 'bg-sky-500 text-white' }
              : isOut
              ? { label: 'ໝົດສາງ', cls: 'bg-rose-600 text-white' }
              : isLow
              ? { label: 'ໃກ້ໝົດ', cls: 'bg-amber-500 text-white' }
              : { label: 'ພ້ອມຂາຍ', cls: 'bg-emerald-500 text-white' };

            return (
              <div className="space-y-3.5">
                {/* Large Product Image Showcase */}
                <div
                  onClick={() =>
                    hasImage &&
                    setPreviewModalUrl({
                      url: detailItem.imageUrl,
                      title: detailItem.itemName,
                    })
                  }
                  className={`relative w-full aspect-[16/11] rounded-2xl overflow-hidden bg-gradient-to-br from-slate-100 to-slate-200/70 dark:from-slate-800 dark:to-slate-900 border border-slate-200/80 dark:border-slate-700/80 flex items-center justify-center ${
                    hasImage ? 'cursor-pointer group' : ''
                  }`}
                >
                  {hasImage ? (
                    <>
                      <ResilientImage
                        src={detailItem.imageUrl}
                        alt={detailItem.itemName}
                        iconClassName="w-10 h-10"
                        className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                      />
                      <span className="absolute bottom-2.5 right-2.5 px-2.5 py-1 rounded-full bg-black/60 backdrop-blur-md text-white text-[11px] font-bold inline-flex items-center gap-1 border border-white/15">
                        <ZoomIn className="w-3.5 h-3.5" />
                        <span>ເບິ່ງຮູບໃຫຍ່</span>
                      </span>
                    </>
                  ) : (
                    <div className="flex flex-col items-center gap-1.5 text-slate-400 dark:text-slate-500">
                      <Package className="w-10 h-10" />
                      <span className="text-[11px] font-bold">ຍັງບໍ່ມີຮູບສິນຄ້າ</span>
                    </div>
                  )}

                  <span
                    className={`absolute top-2.5 left-2.5 px-2.5 py-1 rounded-full text-[11px] font-extrabold shadow-sm inline-flex items-center gap-1.5 border border-white/25 ${badgeCfg.cls}`}
                  >
                    <span className="w-1.5 h-1.5 rounded-full bg-white" />
                    <span>{badgeCfg.label}</span>
                  </span>
                </div>

                {/* Title & Notes */}
                <div className="bg-white dark:bg-slate-800/90 rounded-2xl p-3.5 border border-slate-200/75 dark:border-slate-700/80 space-y-2">
                  <h4 className="text-base sm:text-lg font-black text-slate-900 dark:text-white leading-snug">
                    {detailItem.itemName}
                  </h4>
                  {detailItem.notes && (
                    <div className="flex items-start gap-2 pt-1.5 border-t border-slate-100 dark:border-slate-700/70 text-xs text-slate-600 dark:text-slate-300">
                      <FileText className="w-3.5 h-3.5 text-slate-400 shrink-0 mt-0.5" />
                      <p className="leading-relaxed break-words">{detailItem.notes}</p>
                    </div>
                  )}
                </div>

                {/* 3-Column Price / Cost / Profit Breakdown */}
                <div className="grid grid-cols-3 gap-2">
                  <div className="bg-blue-50/80 dark:bg-blue-500/10 border border-blue-200/70 dark:border-blue-500/25 rounded-2xl p-2.5 text-center">
                    <span className="text-[10.5px] font-bold text-blue-600/80 dark:text-blue-300/80 block">
                      ລາຄາຂາຍ
                    </span>
                    <p className="text-sm sm:text-[15px] font-black font-mono text-blue-700 dark:text-sky-300 tabular-nums mt-0.5 truncate">
                      {fmtNum(detailItem.sellingPrice)}₭
                    </p>
                  </div>

                  <div className="bg-rose-50/80 dark:bg-rose-500/10 border border-rose-200/70 dark:border-rose-500/25 rounded-2xl p-2.5 text-center">
                    <span className="text-[10.5px] font-bold text-rose-600/80 dark:text-rose-300/80 block">
                      ຕົ້ນທຶນ
                    </span>
                    <p className="text-sm sm:text-[15px] font-black font-mono text-rose-600 dark:text-rose-300 tabular-nums mt-0.5 truncate">
                      {fmtNum(detailItem.costPrice)}₭
                    </p>
                  </div>

                  <div
                    className={`rounded-2xl p-2.5 text-center border ${
                      unitProfit >= 0
                        ? 'bg-emerald-50/80 dark:bg-emerald-500/10 border-emerald-200/70 dark:border-emerald-500/25'
                        : 'bg-rose-50/80 dark:bg-rose-500/10 border-rose-200/70 dark:border-rose-500/25'
                    }`}
                  >
                    <span
                      className={`text-[10.5px] font-bold block ${
                        unitProfit >= 0
                          ? 'text-emerald-600/80 dark:text-emerald-300/80'
                          : 'text-rose-600/80 dark:text-rose-300/80'
                      }`}
                    >
                      ກຳໄລ/ຊິ້ນ
                    </span>
                    <p
                      className={`text-sm sm:text-[15px] font-black font-mono tabular-nums mt-0.5 truncate ${
                        unitProfit >= 0
                          ? 'text-emerald-600 dark:text-emerald-300'
                          : 'text-rose-600 dark:text-rose-300'
                      }`}
                    >
                      {unitProfit >= 0 ? '+' : ''}
                      {fmtNum(unitProfit)}₭
                    </p>
                  </div>
                </div>

                {/* Total Stock Value Summary */}
                <div className="px-3.5 py-2.5 rounded-2xl bg-white dark:bg-slate-800/90 border border-slate-200/75 dark:border-slate-700/80 flex items-center justify-between gap-2 text-xs">
                  <div className="flex items-center gap-1.5 text-slate-500 dark:text-slate-400 font-bold">
                    <TrendingUp className="w-3.5 h-3.5 text-teal-500 shrink-0" />
                    <span>ມູນຄ່າລວມໃນສາງ ({fmtNum(detailItem.quantity)} ຊິ້ນ)</span>
                  </div>
                  <div className="text-right font-mono tabular-nums">
                    <span className="font-black text-slate-800 dark:text-white">
                      {fmtNum(totalStockValue)}₭
                    </span>
                    <span
                      className={`ml-1.5 text-[11px] font-extrabold ${
                        totalStockProfit >= 0
                          ? 'text-emerald-600 dark:text-emerald-400'
                          : 'text-rose-600 dark:text-rose-400'
                      }`}
                    >
                      ({totalStockProfit >= 0 ? '+' : ''}
                      {fmtNum(totalStockProfit)}₭)
                    </span>
                  </div>
                </div>

                {/* Quick Quantity Stepper & Status Switcher */}
                <div className="bg-white dark:bg-slate-800/90 rounded-2xl p-3.5 border border-slate-200/75 dark:border-slate-700/80 flex items-center justify-between gap-3">
                  <div>
                    <span className="text-[11px] font-bold text-slate-400 dark:text-slate-400 block">
                      ປັບຈຳນວນສະຕັອກດ່ວນ
                    </span>
                    <button
                      type="button"
                      onClick={() => toggleStatus(detailItem)}
                      className={`mt-1 inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-extrabold border cursor-pointer active:scale-95 transition-colors ${
                        detailItem.status === 'Ordering'
                          ? 'bg-sky-50 dark:bg-sky-500/15 text-sky-700 dark:text-sky-300 border-sky-200 dark:border-sky-500/30'
                          : 'bg-emerald-50 dark:bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-500/30'
                      }`}
                    >
                      <span
                        className={`w-1.5 h-1.5 rounded-full ${
                          detailItem.status === 'Ordering' ? 'bg-sky-500' : 'bg-emerald-500'
                        }`}
                      />
                      <span>
                        ສະຖານະ: {detailItem.status === 'Ordering' ? 'ກຳລັງສັ່ງ' : 'ພ້ອມຂາຍ'}
                      </span>
                    </button>
                  </div>

                  <div className="inline-flex items-center bg-slate-100 dark:bg-slate-900 rounded-2xl p-1 border border-slate-200/80 dark:border-slate-700">
                    <button
                      type="button"
                      disabled={detailItem.quantity <= 0 || updatingQtyId === detailItem.id}
                      onClick={() => updateQty(detailItem, -1)}
                      className="w-9 h-9 rounded-xl bg-white dark:bg-slate-800 hover:bg-rose-50 dark:hover:bg-rose-500/20 text-slate-700 dark:text-slate-200 hover:text-rose-600 flex items-center justify-center cursor-pointer active:scale-90 disabled:opacity-35 transition-colors shadow-2xs"
                      title="ຫຼຸດຈຳນວນ"
                    >
                      <Minus className="w-4 h-4" />
                    </button>
                    <span className="min-w-[54px] px-2 text-center text-base font-black font-mono tabular-nums text-slate-900 dark:text-white">
                      {fmtNum(detailItem.quantity)}
                    </span>
                    <button
                      type="button"
                      disabled={updatingQtyId === detailItem.id}
                      onClick={() => updateQty(detailItem, 1)}
                      className="w-9 h-9 rounded-xl bg-white dark:bg-slate-800 hover:bg-emerald-50 dark:hover:bg-emerald-500/20 text-slate-700 dark:text-slate-200 hover:text-emerald-600 flex items-center justify-center cursor-pointer active:scale-90 disabled:opacity-35 transition-colors shadow-2xs"
                      title="ເພີ່ມຈຳນວນ"
                    >
                      <Plus className="w-4 h-4" />
                    </button>
                  </div>
                </div>

                {/* Primary Management Actions (History / Edit / Delete) */}
                <div className="flex items-center gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => setMovementModal(detailItem)}
                    className="h-11 px-3.5 rounded-2xl bg-white dark:bg-slate-800 hover:bg-violet-50 dark:hover:bg-violet-500/15 border border-slate-200/90 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:text-violet-600 text-xs font-extrabold inline-flex items-center justify-center gap-1.5 cursor-pointer active:scale-95 transition-colors shrink-0"
                  >
                    <Clock className="w-4 h-4 text-violet-500" />
                    <span>ປະຫວັດ</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => openEditModal(detailItem)}
                    className="flex-1 h-11 px-4 rounded-2xl bg-gradient-to-r from-teal-500 to-emerald-600 hover:from-teal-600 hover:to-emerald-700 text-white text-xs sm:text-[13px] font-extrabold shadow-sm shadow-teal-500/25 inline-flex items-center justify-center gap-1.5 cursor-pointer active:scale-95 transition-all"
                  >
                    <Pencil className="w-4 h-4" />
                    <span>ແກ້ໄຂສິນຄ້າ</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => openDeleteModal(detailItem)}
                    className="w-11 h-11 rounded-2xl bg-rose-50 dark:bg-rose-500/15 hover:bg-rose-100 dark:hover:bg-rose-500/25 border border-rose-200/70 dark:border-rose-500/30 text-rose-600 dark:text-rose-400 flex items-center justify-center cursor-pointer active:scale-95 transition-colors shrink-0"
                    title="ລຶບສິນຄ້າ"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            );
          })()}
      </BaseModal>

      {/* ── Modern Delete Stock Modal (Choose Keep Cost vs Delete Cost) ── */}
      <BaseModal
        isOpen={Boolean(deleteModalItem)}
        onClose={() => {
          if (!deletingId) {
            setDeleteModalItem(null);
            setDeleteError('');
          }
        }}
        title="ລຶບສິນຄ້າອອກຈາກສາງ"
        icon={<Trash2 className="w-5 h-5 text-rose-500" />}
        maxWidth="max-w-md"
      >
        {deleteModalItem &&
          (() => {
            const totalCost = Math.max(
              0,
              Math.round((Number(deleteModalItem.quantity) || 0) * (Number(deleteModalItem.costPrice) || 0))
            );
            const hasImage = Boolean(deleteModalItem.imageUrl?.startsWith('http'));
            const isDeleting = deletingId === deleteModalItem.id;
            const isKeepCost = deleteCostMode === 'keep_cost' && totalCost > 0;

            return (
              <div className="space-y-3.5">
                {/* Compact Product Summary Card */}
                <div className="p-3 rounded-2xl bg-slate-50/90 dark:bg-slate-800/70 border border-slate-200/80 dark:border-slate-700/80 flex items-center gap-3">
                  <div className="w-12 h-12 rounded-xl overflow-hidden bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-700 shrink-0 flex items-center justify-center">
                    {hasImage ? (
                      <ResilientImage
                        src={deleteModalItem.imageUrl}
                        alt={deleteModalItem.itemName}
                        className="w-full h-full object-cover"
                        iconClassName="w-5 h-5"
                      />
                    ) : (
                      <Package className="w-5 h-5 text-slate-400" />
                    )}
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-black text-slate-900 dark:text-white truncate">
                      {deleteModalItem.itemName}
                    </p>
                    <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[11px] font-bold">
                      <span className="px-2 py-0.5 rounded-full bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 tabular-nums">
                        ຄົງເຫຼືອ {deleteModalItem.quantity} ຊິ້ນ
                      </span>
                      {totalCost > 0 && (
                        <span className="px-2 py-0.5 rounded-full bg-rose-50 dark:bg-rose-500/15 border border-rose-200/80 dark:border-rose-500/30 text-rose-600 dark:text-rose-300 tabular-nums">
                          ຕົ້ນທຶນລວມ {fmtNum(totalCost)} ₭
                        </span>
                      )}
                    </div>
                  </div>
                </div>

                {/* Accounting Cost Handling Options */}
                {totalCost > 0 ? (
                  <div className="space-y-2.5">
                    <p className="text-xs font-extrabold text-slate-600 dark:text-slate-300 px-0.5">
                      ເລືອກການຈັດການຕົ້ນທຶນໃນບັນຊີ
                    </p>

                    {/* Option 1: Keep Cost in Accounting */}
                    <button
                      type="button"
                      disabled={isDeleting}
                      onClick={() => setDeleteCostMode('keep_cost')}
                      className={`w-full p-3.5 rounded-2xl border text-left transition-all cursor-pointer active:scale-[0.99] ${
                        deleteCostMode === 'keep_cost'
                          ? 'bg-amber-50/75 dark:bg-amber-500/10 border-amber-500 ring-2 ring-amber-500/20 shadow-xs'
                          : 'bg-white dark:bg-slate-900/70 border-slate-200/90 dark:border-slate-700/80 hover:border-amber-300 dark:hover:border-amber-500/40'
                      }`}
                    >
                      <div className="flex items-start gap-2.5">
                        <span
                          className={`mt-0.5 w-5 h-5 rounded-full border-2 flex items-center justify-center shrink-0 transition-colors ${
                            deleteCostMode === 'keep_cost'
                              ? 'border-amber-500 bg-amber-500 text-white'
                              : 'border-slate-300 dark:border-slate-600'
                          }`}
                        >
                          {deleteCostMode === 'keep_cost' && <Check className="w-3 h-3 stroke-[3]" />}
                        </span>
                        <div className="min-w-0 flex-1 space-y-1">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="text-[13px] font-black text-slate-900 dark:text-white">
                              ບໍ່ລຶບຕົ້ນທຶນ (ເກັບໄວ້ໃນບັນຊີ)
                            </span>
                            <span className="px-2 py-0.5 rounded-full bg-amber-100 dark:bg-amber-500/20 text-amber-800 dark:text-amber-200 text-[10px] font-extrabold">
                              ບັນຊີຈິງ
                            </span>
                          </div>
                          <p className="text-[11.5px] leading-relaxed text-slate-600 dark:text-slate-400">
                            ລຶບສິນຄ້າອອກຈາກສາງ ແຕ່ຍັງນັບຕົ້ນທຶນ <strong className="text-slate-800 dark:text-slate-200 tabular-nums">{fmtNum(totalCost)} ₭</strong> ໄວ້ໃນບັນຊີລາຍຈ່າຍ (ສິນຄ້າເສຍຫາຍ / ຫາຍ / ໃຊ້ເອງ)
                          </p>
                          <div className="pt-0.5">
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-white/90 dark:bg-slate-800 border border-amber-200/80 dark:border-amber-500/30 text-[10.5px] font-extrabold text-amber-700 dark:text-amber-300 tabular-nums">
                              <Wallet className="w-3 h-3 shrink-0" />
                              <span>ຕົ້ນທຶນໃນບັນຊີ: ຄົງເດີມ {fmtNum(totalCost)} ₭</span>
                            </span>
                          </div>
                        </div>
                      </div>
                    </button>

                    {/* Option 2: Delete Cost as well */}
                    <button
                      type="button"
                      disabled={isDeleting}
                      onClick={() => setDeleteCostMode('delete_cost')}
                      className={`w-full p-3.5 rounded-2xl border text-left transition-all cursor-pointer active:scale-[0.99] ${
                        deleteCostMode === 'delete_cost'
                          ? 'bg-rose-50/75 dark:bg-rose-500/10 border-rose-500 ring-2 ring-rose-500/20 shadow-xs'
                          : 'bg-white dark:bg-slate-900/70 border-slate-200/90 dark:border-slate-700/80 hover:border-rose-300 dark:hover:border-rose-500/40'
                      }`}
                    >
                      <div className="flex items-start gap-2.5">
                        <span
                          className={`mt-0.5 w-5 h-5 rounded-full border-2 flex items-center justify-center shrink-0 transition-colors ${
                            deleteCostMode === 'delete_cost'
                              ? 'border-rose-500 bg-rose-500 text-white'
                              : 'border-slate-300 dark:border-slate-600'
                          }`}
                        >
                          {deleteCostMode === 'delete_cost' && <Check className="w-3 h-3 stroke-[3]" />}
                        </span>
                        <div className="min-w-0 flex-1 space-y-1">
                          <span className="text-[13px] font-black text-slate-900 dark:text-white block">
                            ລຶບຕົ້ນທຶນອອກໄປດ້ວຍ
                          </span>
                          <p className="text-[11.5px] leading-relaxed text-slate-600 dark:text-slate-400">
                            ລຶບສິນຄ້າ ແລະ ຕັດຍອດຕົ້ນທຶນ <strong className="text-rose-600 dark:text-rose-300 tabular-nums">{fmtNum(totalCost)} ₭</strong> ອອກຈາກບັນຊີ (ລົງຂໍ້ມູນຜິດ / ຄືນເຄື່ອງໄດ້ເງິນຄືນ)
                          </p>
                          <div className="pt-0.5">
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-white/90 dark:bg-slate-800 border border-rose-200/80 dark:border-rose-500/30 text-[10.5px] font-extrabold text-rose-600 dark:text-rose-300 tabular-nums">
                              <Trash2 className="w-3 h-3 shrink-0" />
                              <span>ຕົ້ນທຶນໃນບັນຊີ: ຕັດອອກ -{fmtNum(totalCost)} ₭</span>
                            </span>
                          </div>
                        </div>
                      </div>
                    </button>
                  </div>
                ) : (
                  <div className="p-3 rounded-2xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/80 dark:border-slate-700/70 text-xs font-medium text-slate-600 dark:text-slate-300">
                    ຕ້ອງການລຶບ <strong className="text-slate-900 dark:text-white">&ldquo;{deleteModalItem.itemName}&rdquo;</strong> ອອກຈາກສາງແທ້ບໍ? (ສິນຄ້ານີ້ບໍ່ມີຕົ້ນທຶນຄ້າງ 0 ₭)
                  </div>
                )}

                {deleteError && (
                  <div className="p-2.5 rounded-xl bg-rose-50 dark:bg-rose-500/15 border border-rose-200 dark:border-rose-500/30 text-xs font-bold text-rose-600 dark:text-rose-300 flex items-center gap-2">
                    <AlertTriangle className="w-4 h-4 shrink-0" />
                    <span>{deleteError}</span>
                  </div>
                )}

                {/* Action Buttons */}
                <div className="flex items-center gap-2 pt-1">
                  <button
                    type="button"
                    disabled={isDeleting}
                    onClick={() => {
                      setDeleteModalItem(null);
                      setDeleteError('');
                    }}
                    className="h-11 px-4 rounded-2xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-xs font-extrabold cursor-pointer active:scale-95 transition-all disabled:opacity-50"
                  >
                    ຍົກເລີກ
                  </button>
                  <button
                    type="button"
                    disabled={isDeleting}
                    onClick={handleConfirmDelete}
                    className={`flex-1 h-11 px-4 rounded-2xl text-white text-xs sm:text-[13px] font-extrabold shadow-sm inline-flex items-center justify-center gap-1.5 cursor-pointer active:scale-95 transition-all disabled:opacity-60 ${
                      isKeepCost
                        ? 'bg-gradient-to-r from-amber-500 to-orange-600 hover:from-amber-600 hover:to-orange-700 shadow-amber-500/25'
                        : 'bg-gradient-to-r from-rose-500 to-red-600 hover:from-rose-600 hover:to-red-700 shadow-rose-500/25'
                    }`}
                  >
                    {isDeleting ? (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    ) : (
                      <Trash2 className="w-4 h-4" />
                    )}
                    <span>
                      {isDeleting
                        ? 'ກຳລັງລຶບ...'
                        : totalCost > 0
                        ? isKeepCost
                          ? 'ລຶບສິນຄ້າ (ເກັບຕົ້ນທຶນໄວ້)'
                          : 'ລຶບສິນຄ້າ + ລຶບຕົ້ນທຶນ'
                        : 'ຢືນຢັນລຶບສິນຄ້າ'}
                    </span>
                  </button>
                </div>
              </div>
            );
          })()}
      </BaseModal>

      {/* ── Add / Edit Stock Modal ── */}
      <BaseModal
        isOpen={formOpen}
        onClose={() => {
          if (!saving) {
            setFormOpen(false);
            resetForm();
          }
        }}
        title={editingId ? 'ແກ້ໄຂສິນຄ້າສະຕັອກ' : 'ເພີ່ມສິນຄ້າເຂົ້າສາງ'}
        icon={<Package className="w-5 h-5 text-teal-600" />}
        maxWidth="max-w-md"
      >
        <form onSubmit={handleSaveStock} className="space-y-3.5">
          {/* Compact Photo Picker + Item Name */}
          <div className="flex items-center gap-3">
            <input
              ref={fileInputRef}
              type="file"
              accept="image/*"
              onChange={(e) => {
                if (e.target.files?.[0]) handleFileSelection(e.target.files[0]);
              }}
              className="hidden"
            />
            <div className="relative shrink-0">
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="w-20 h-20 rounded-2xl overflow-hidden bg-white dark:bg-slate-800 border-2 border-dashed border-slate-300 dark:border-slate-600 hover:border-teal-500 flex flex-col items-center justify-center gap-1 text-slate-400 hover:text-teal-600 transition-colors cursor-pointer"
              >
                {imagePreviewUrl ? (
                  <img
                    src={imagePreviewUrl}
                    alt="Preview"
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <>
                    <Camera className="w-5 h-5 text-teal-500" />
                    <span className="text-[10px] font-bold">ເພີ່ມຮູບ</span>
                  </>
                )}
              </button>
              {imagePreviewUrl && (
                <button
                  type="button"
                  onClick={() => {
                    if (imagePreviewUrl.startsWith('blob:')) {
                      URL.revokeObjectURL(imagePreviewUrl);
                    }
                    setImageFile(null);
                    setImagePreviewUrl('');
                    if (fileInputRef.current) fileInputRef.current.value = '';
                  }}
                  className="absolute -top-1.5 -right-1.5 w-6 h-6 rounded-full bg-rose-600 text-white flex items-center justify-center shadow-md cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            <div className="flex-1 min-w-0">
              <label className="text-xs font-extrabold text-slate-600 dark:text-slate-300 mb-1 block">
                ຊື່ສິນຄ້າ <span className="text-rose-500">*</span>
              </label>
              <input
                type="text"
                required
                value={itemName}
                onChange={(e) => setItemName(e.target.value)}
                placeholder="ເຊັ່ນ: ເສື້ອຍືດສີຂາວ M"
                className="w-full h-10 px-3 rounded-xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-sm font-bold text-slate-900 dark:text-white outline-none focus:border-teal-500"
              />
            </div>
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <label className="text-xs font-extrabold text-slate-600 dark:text-slate-300">
                ໝວດໝູ່
              </label>
              {category && (
                <button
                  type="button"
                  onClick={() => setCategory('')}
                  className="text-[11px] font-bold text-slate-400 hover:text-rose-500 cursor-pointer"
                >
                  ລ້າງໝວດ
                </button>
              )}
            </div>
            {categories.length > 0 && (
              <div className="flex flex-wrap gap-1.5">
                {categories.map((name) => {
                  const picked = category === name;
                  const tone = getCategoryTone(name);
                  return (
                    <button
                      key={name}
                      type="button"
                      onClick={() => setCategory(picked ? '' : name)}
                      className={`h-8 px-3 rounded-full text-xs font-extrabold inline-flex items-center gap-1.5 transition-all active:scale-95 cursor-pointer ${
                        picked
                          ? 'bg-teal-600 text-white shadow-sm shadow-teal-600/25'
                          : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-slate-700'
                      }`}
                    >
                      <span className={`w-1.5 h-1.5 rounded-full ${picked ? 'bg-white' : tone.dot}`} />
                      <span>{name}</span>
                    </button>
                  );
                })}
              </div>
            )}
            <input
              type="text"
              value={category}
              maxLength={48}
              onChange={(event) => setCategory(event.target.value.replace(/[[\]]/g, ''))}
              placeholder="ເລືອກຂ້າງເທິງ ຫຼື ພິມຊື່ໝວດໃໝ່..."
              className="w-full h-10 px-3.5 rounded-xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-sm font-bold text-slate-900 dark:text-white placeholder-slate-400 placeholder:font-medium outline-none focus:border-teal-500 transition-colors"
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="text-xs font-extrabold text-slate-600 dark:text-slate-300 mb-1 block">
                ຈຳນວນ <span className="text-rose-500">*</span>
              </label>
              <input
                type="text"
                inputMode="numeric"
                required
                value={formatNumberInput(quantity)}
                onChange={(e) => {
                  const raw = e.target.value.replace(/,/g, '');
                  if (/^\d*$/.test(raw)) setQuantity(raw);
                }}
                placeholder="0"
                className="w-full h-10 px-3 rounded-xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-sm font-mono font-bold text-slate-900 dark:text-white outline-none focus:border-teal-500 text-center"
              />
            </div>

            <div>
              <label className="text-xs font-extrabold text-slate-600 dark:text-slate-300 mb-1 block">
                ສະຖານະ
              </label>
              <div className="grid grid-cols-2 gap-1 bg-slate-200/70 dark:bg-slate-800 p-1 rounded-xl h-10">
                <button
                  type="button"
                  onClick={() => setStatus('InStock')}
                  className={`rounded-lg text-[11.5px] font-bold cursor-pointer transition-all ${
                    status === 'InStock'
                      ? 'bg-white dark:bg-teal-600 text-teal-700 dark:text-white shadow-2xs'
                      : 'text-slate-500'
                  }`}
                >
                  ພ້ອມຂາຍ
                </button>
                <button
                  type="button"
                  onClick={() => setStatus('Ordering')}
                  className={`rounded-lg text-[11.5px] font-bold cursor-pointer transition-all ${
                    status === 'Ordering'
                      ? 'bg-white dark:bg-sky-600 text-sky-700 dark:text-white shadow-2xs'
                      : 'text-slate-500'
                  }`}
                >
                  ກຳລັງສັ່ງ
                </button>
              </div>
            </div>
          </div>

          {/* Selling Price & Cost Price */}
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="text-xs font-extrabold text-slate-600 dark:text-slate-300 mb-1 block">
                ລາຄາຂາຍ (₭) <span className="text-rose-500">*</span>
              </label>
              <input
                type="text"
                inputMode="decimal"
                required
                value={formatNumberInput(sellingPrice)}
                onChange={(e) => {
                  const raw = e.target.value.replace(/,/g, '');
                  if (/^\d*\.?\d*$/.test(raw)) setSellingPrice(raw);
                }}
                placeholder="0"
                className="w-full h-10 px-3 rounded-xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-sm font-mono font-extrabold text-blue-600 dark:text-blue-400 outline-none focus:border-teal-500"
              />
            </div>

            <div>
              <label className="text-xs font-extrabold text-rose-500 dark:text-rose-400 mb-1 block">
                ຕົ້ນທຶນ (₭)
              </label>
              <input
                type="text"
                inputMode="decimal"
                value={formatNumberInput(costPrice)}
                onChange={(e) => {
                  const raw = e.target.value.replace(/,/g, '');
                  if (/^\d*\.?\d*$/.test(raw)) setCostPrice(raw);
                }}
                placeholder="0"
                className="w-full h-10 px-3 rounded-xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-sm font-mono font-bold text-rose-600 dark:text-rose-400 outline-none focus:border-rose-500"
              />
            </div>
          </div>

          {unitProfitPreview !== null && (
            <div className="px-3 py-1.5 rounded-xl bg-emerald-50/80 dark:bg-emerald-500/15 border border-emerald-200/70 dark:border-emerald-500/25 flex items-center justify-between text-xs">
              <span className="font-bold text-slate-600 dark:text-slate-300">ກຳໄລຕໍ່ຊິ້ນ:</span>
              <span
                className={`font-mono font-black ${
                  unitProfitPreview >= 0
                    ? 'text-emerald-600 dark:text-emerald-400'
                    : 'text-rose-600 dark:text-rose-400'
                }`}
              >
                {unitProfitPreview > 0 ? '+' : ''}
                {fmtNum(unitProfitPreview)} ₭
              </span>
            </div>
          )}

          {/* Notes */}
          <div>
            <label className="text-xs font-extrabold text-slate-600 dark:text-slate-300 mb-1 block">
              ໝາຍເຫດ
            </label>
            <input
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="ສີ, ໄຊສ໌, ແຫຼ່ງສັ່ງ..."
              className="w-full h-10 px-3 rounded-xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-sm text-slate-800 dark:text-white outline-none focus:border-teal-500"
            />
          </div>

          {formError && (
            <div className="p-2.5 rounded-xl bg-rose-50 dark:bg-rose-500/15 border border-rose-200 dark:border-rose-500/30 text-xs font-bold text-rose-600 dark:text-rose-300 flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0" />
              <span>{formError}</span>
            </div>
          )}

          <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
            <button
              type="button"
              disabled={saving}
              onClick={() => {
                setFormOpen(false);
                resetForm();
              }}
              className="h-10 px-4 rounded-xl bg-slate-200/70 dark:bg-slate-800 text-slate-700 dark:text-slate-300 text-xs font-bold cursor-pointer"
            >
              ຍົກເລີກ
            </button>
            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center gap-1.5 h-10 px-5 rounded-xl bg-teal-600 hover:bg-teal-700 text-white text-xs font-extrabold shadow-xs cursor-pointer active:scale-95 disabled:opacity-50"
            >
              {saving ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>ກຳລັງບັນທຶກ...</span>
                </>
              ) : (
                <>
                  <CheckCircle2 className="w-4 h-4" />
                  <span>{editingId ? 'ບັນທຶກການແກ້ໄຂ' : 'ບັນທຶກເຂົ້າສາງ'}</span>
                </>
              )}
            </button>
          </div>
        </form>
      </BaseModal>

      {/* ── Stock Movement History Modal ── */}
      <BaseModal
        isOpen={!!movementModal}
        onClose={() => setMovementModal(null)}
        title={movementModal ? `ປະຫວັດ: ${movementModal.itemName}` : 'ປະຫວັດການເຄື່ອນໄຫວ'}
        icon={<Clock className="w-5 h-5 text-teal-600" />}
        maxWidth="max-w-md"
      >
        {movementsLoading ? (
          <div className="py-10 flex items-center justify-center gap-2 text-slate-400 text-xs font-bold">
            <Loader2 className="w-5 h-5 animate-spin text-teal-500" />
            <span>ກຳລັງໂຫຼດ...</span>
          </div>
        ) : movements.length === 0 ? (
          <div className="py-10 text-center text-slate-400 text-xs font-bold">
            ຍັງບໍ່ມີປະຫວັດການເຄື່ອນໄຫວ
          </div>
        ) : (
          <div className="space-y-2 max-h-[55vh] overflow-y-auto pr-0.5">
            {movements.map((m: any) => {
              const isIn = m.movement_type === 'IN';
              return (
                <div
                  key={m.id}
                  className="p-3 rounded-xl bg-white dark:bg-slate-800 border border-slate-200/80 dark:border-slate-700 flex items-center justify-between gap-3"
                >
                  <div className="min-w-0">
                    <p className="text-xs font-bold text-slate-800 dark:text-slate-100 truncate">
                      {cleanMovementNote(m.notes, m.movement_type)}
                    </p>
                    <p className="text-[11px] font-mono text-slate-400 mt-0.5">
                      {new Date(m.created_at).toLocaleString('lo-LA')}
                    </p>
                  </div>
                  <span
                    className={`text-sm font-black font-mono tabular-nums px-2 py-0.5 rounded-lg shrink-0 ${
                      isIn
                        ? 'bg-emerald-50 dark:bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'
                        : 'bg-rose-50 dark:bg-rose-500/15 text-rose-600 dark:text-rose-400'
                    }`}
                  >
                    {isIn ? '+' : '-'}
                    {m.quantity_change}
                  </span>
                </div>
              );
            })}
          </div>
        )}
      </BaseModal>

      {/* ── Modern Stock Category Manager Sheet ── */}
      {catManagerOpen && (
        <StockCategoryManager
          key={`cat-mgr-${catManagerInitialAssign || 'list'}`}
          isOpen={true}
          onClose={() => {
            setCatManagerOpen(false);
            setCatManagerInitialAssign(null);
          }}
          categories={categories}
          items={stocks}
          initialAssignCategory={catManagerInitialAssign}
          autoFocusCreate={catManagerAutoFocus}
          onCreate={handleCreateCategory}
          onRename={handleRenameCategory}
          onDelete={handleDeleteCategory}
          onAssign={handleAssignCategory}
        />
      )}

      {/* ── Full-Screen Image Preview ── */}
      <ImageGalleryModal
        isOpen={!!previewModalUrl}
        onClose={() => setPreviewModalUrl(null)}
        images={previewModalUrl ? [previewModalUrl] : []}
      />
    </div>
  );
}
