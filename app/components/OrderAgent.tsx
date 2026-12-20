'use client';

import React, { useState, useEffect, useMemo, useCallback, useDeferredValue } from 'react';
import {
  Users,
  ShoppingBag,
  Wallet,
  Settings,
  Package,
  Plus,
  Search,
  X,
  RefreshCw,
  Copy,
  Check,
  ExternalLink,
  Pencil,
  Trash2,
  Eye,
  EyeOff,
  CheckCircle2,
  XCircle,
  MessageCircle,
  Download,
  Trophy,
  AlertTriangle,
  Camera,
  KeyRound,
  Megaphone,
  Loader2,
  Image as ImageIcon,
} from 'lucide-react';
import { ImageGalleryModal, GalleryImage } from './ImageGalleryModal';
import { BaseModal } from './BaseModal';
import { supabase } from '@/app/lib/supabase';
import { fetchAllOrders } from '@/app/lib/orderFetch';
import {
  filterOrdersForCurrentShop,
  filterAgentsForCurrentShop,
  filterStocksForCurrentShop,
  filterWalletsForCurrentShop,
  getCurrentShopSlug,
  safeInsertWithShop,
  stripShopMarker,
} from '@/app/lib/shopFilter';
import { STATUS_META, StatusBadge, StatusModal, InlineCostInput } from './OrderList';
import { resetNotifyTagForStatus } from '@/app/lib/notifyUtils';
import { computeDiscountAmount, parseOrderDiscount } from '@/app/lib/discountUtils';
import { normalizeLaoPhone, formatPhoneWithZero, getWhatsAppUrl } from '@/app/lib/phoneUtils';
import { cleanPhoneNumber } from '@/app/lib/authUtils';
import { uploadImageDirect, deleteImagesByUrls } from '@/app/lib/uploadImage';
import { copyToClipboard } from '@/app/lib/clipboard';
import {
  AGENT_PRODUCT_CATEGORIES,
  AgentCatalogProduct,
  AgentPayoutRequest,
  AgentProductStatus,
  AgentProfile,
  AgentStatus,
  AgentSystemSettings,
  CommissionLifecycle,
  DEFAULT_AGENT_SETTINGS,
  computeAgentFinancialSummary,
  encodeAgentNotes,
  fetchAgentCatalogProducts,
  fetchAgentPayouts,
  fetchAgentSystemSettings,
  formatMoneyInput,
  generateAgentCode,
  getAgentPortalLink,
  getAgentProductWholesalePrice,
  getOrderCommissionInfo,
  getWholesalePrice,
  hashAgentPin,
  parseAgentRow,
  parseMoneyInput,
  parseMoneyInputStr,
  parseOrderAgentMeta,
  saveAgentCatalogProducts,
  saveAgentPayouts,
  saveAgentSystemSettings,
  setOrderAgentMetaInNotes,
} from '@/app/lib/agentUtils';

const fmtKip = (n?: number | null) => Math.round(Number(n || 0)).toLocaleString('en-US');

const inputCls =
  'w-full h-9.5 bg-slate-50/90 dark:bg-slate-800/80 border border-slate-200/90 dark:border-slate-700 rounded-xl px-3 text-xs sm:text-sm font-medium text-slate-800 dark:text-slate-100 placeholder-slate-400 outline-none transition focus:bg-white dark:focus:bg-slate-800 focus:border-violet-500';
const lbl =
  'block text-[11px] font-bold text-slate-500 dark:text-slate-400 mb-1';
const primaryBtn =
  'inline-flex items-center justify-center gap-1.5 h-9 px-3.5 rounded-xl bg-violet-600 hover:bg-violet-700 text-white text-xs font-extrabold shadow-xs active:scale-95 transition-all disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer';
const secondaryBtn =
  'inline-flex items-center justify-center gap-1.5 h-9 px-3.5 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 text-xs font-bold hover:bg-slate-200 dark:hover:bg-slate-700 active:scale-95 transition-all disabled:opacity-50 cursor-pointer';

const PROD_STATUS_CFG: Record<AgentProductStatus, { label: string; cls: string }> = {
  in_stock: { label: 'ພ້ອມສົ່ງ', cls: 'bg-emerald-500 text-white' },
  preorder: { label: 'ພຣີອໍເດີ', cls: 'bg-indigo-600 text-white' },
  out_of_stock: { label: 'ໝົດຊົ່ວຄາວ', cls: 'bg-slate-600 text-white' },
};

const COMM_BADGE: Record<CommissionLifecycle, { label: string; cls: string }> = {
  pending: {
    label: 'ລໍປິດຍອດ',
    cls: 'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-500/15 dark:text-amber-300 dark:border-amber-500/30',
  },
  available: {
    label: 'ພ້ອມຈ່າຍ',
    cls: 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-500/15 dark:text-emerald-300 dark:border-emerald-500/30',
  },
  requested: {
    label: 'ແຈ້ງຖອນ',
    cls: 'bg-sky-50 text-sky-700 border-sky-200 dark:bg-sky-500/15 dark:text-sky-300 dark:border-sky-500/30',
  },
  paid: {
    label: 'ຈ່າຍແລ້ວ',
    cls: 'bg-violet-50 text-violet-700 border-violet-200 dark:bg-violet-500/15 dark:text-violet-300 dark:border-violet-500/30',
  },
  cancelled: {
    label: 'ຍົກເລີກ',
    cls: 'bg-slate-100 text-slate-500 border-slate-200 dark:bg-slate-800 dark:text-slate-400 dark:border-slate-700',
  },
};

type AgentSubTab = 'agents' | 'orders' | 'products' | 'payouts' | 'settings';
type AgentFilterType = 'all' | AgentStatus | 'top';
type OrderCommFilter = 'all' | 'pending' | 'available' | 'requested' | 'paid';

interface StockImportCandidate {
  id: string;
  name: string;
  costPrice: number;
  sellingPrice: number;
  wholesalePrice: number;
  quantity: number;
  imageUrl: string;
  notes: string;
  alreadyAdded: boolean;
}

export default function OrderAgent({
  onCreateOrder,
  onEdit,
  isActive = true,
}: {
  onCreateOrder?: (agentId: string) => void;
  onEdit?: (orderId: string) => void;
  isActive?: boolean;
}) {
  const [activeSubTab, setActiveSubTab] = useState<AgentSubTab>('agents');
  const [settings, setSettings] = useState<AgentSystemSettings>(DEFAULT_AGENT_SETTINGS);
  const [tempSettings, setTempSettings] = useState<AgentSystemSettings>(DEFAULT_AGENT_SETTINGS);
  const [savingSettings, setSavingSettings] = useState(false);

  const [rawAgents, setRawAgents] = useState<any[]>([]);
  const [orders, setOrders] = useState<any[]>([]);
  const [payouts, setPayouts] = useState<AgentPayoutRequest[]>([]);
  const [agentProducts, setAgentProducts] = useState<AgentCatalogProduct[]>([]);
  const [listLoading, setListLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const [toast, setToast] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const showToast = (text: string, type: 'success' | 'error' = 'success') => {
    setToast({ text, type });
    setTimeout(() => setToast(null), 2400);
  };

  const [copiedPortalLink, setCopiedPortalLink] = useState(false);

  // Add / Edit Agent Modal
  const [showAgentModal, setShowAgentModal] = useState(false);
  const [editingAgent, setEditingAgent] = useState<AgentProfile | null>(null);
  const [formName, setFormName] = useState('');
  const [formPhone, setFormPhone] = useState('');
  const [formPin, setFormPin] = useState('');
  const [formCustomRate, setFormCustomRate] = useState('');
  const [formSenderName, setFormSenderName] = useState('');
  const [formSenderPhone, setFormSenderPhone] = useState('');
  const [formBankName, setFormBankName] = useState('');
  const [formBankAccount, setFormBankAccount] = useState('');
  const [formSocialLink, setFormSocialLink] = useState('');
  const [formStatus, setFormStatus] = useState<AgentStatus>('active');
  const [formNotes, setFormNotes] = useState('');
  const [savingAgent, setSavingAgent] = useState(false);

  // Add / Edit Agent Product Modal
  const [showProductModal, setShowProductModal] = useState(false);
  const [editingProduct, setEditingProduct] = useState<AgentCatalogProduct | null>(null);
  const [prodName, setProdName] = useState('');
  const [prodCategory, setProdCategory] = useState(AGENT_PRODUCT_CATEGORIES[0]);
  const [prodStatus, setProdStatus] = useState<AgentProductStatus>('in_stock');
  const [prodStockNote, setProdStockNote] = useState('');
  const [prodShopCost, setProdShopCost] = useState('');
  const [prodWholesalePrice, setProdWholesalePrice] = useState('');
  const [prodRetailPrice, setProdRetailPrice] = useState('');
  const [prodVariants, setProdVariants] = useState('');
  const [prodDescription, setProdDescription] = useState('');
  const [prodImages, setProdImages] = useState<string[]>([]);
  const [prodIsActive, setProdIsActive] = useState(true);
  const [uploadingProdImg, setUploadingProdImg] = useState(false);
  const [savingProduct, setSavingProduct] = useState(false);
  const [confirmDeleteProdId, setConfirmDeleteProdId] = useState<string | null>(null);

  // Stock Import Modal (1-tap import from Shop Stock)
  const [showImportStockModal, setShowImportStockModal] = useState(false);
  const [stockCandidates, setStockCandidates] = useState<StockImportCandidate[]>([]);
  const [selectedStockIds, setSelectedStockIds] = useState<Set<string>>(new Set());
  const [stockSearch, setStockSearch] = useState('');
  const deferredStockSearch = useDeferredValue(stockSearch);
  const [loadingStock, setLoadingStock] = useState(false);
  const [importingStock, setImportingStock] = useState(false);

  // Filters
  const [search, setSearch] = useState('');
  const deferredSearch = useDeferredValue(search);
  const [statusFilter, setStatusFilter] = useState<AgentFilterType>('all');
  const [orderCommFilter, setOrderCommFilter] = useState<OrderCommFilter>('all');
  const [prodCatFilter, setProdCatFilter] = useState('ທັງໝົດ');
  const [selectedAgentId, setSelectedAgentId] = useState<string | null>(null);
  const [filterMonth, setFilterMonth] = useState('');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  // Order detail interactions
  const [statusModal, setStatusModal] = useState<string | null>(null);
  const [galleryImages, setGalleryImages] = useState<GalleryImage[]>([]);
  const [galleryIndex, setGalleryIndex] = useState(0);

  // Payout settlement modal
  const [settleModal, setSettleModal] = useState<{
    mode: 'request' | 'direct';
    payout?: AgentPayoutRequest;
    agent?: AgentProfile;
    amount: number;
    orderIds: string[];
  } | null>(null);
  const [settleSlipUrl, setSettleSlipUrl] = useState('');
  const [settleNote, setSettleNote] = useState('');
  const [recordWalletExpense, setRecordWalletExpense] = useState(true);
  const [uploadingSlip, setUploadingSlip] = useState(false);
  const [processingPayout, setProcessingPayout] = useState(false);

  // ── Data Loading ──────────────────────────────────────────────────────────
  const loadAll = useCallback(async (silent = false) => {
    if (!silent) setListLoading(true);
    else setRefreshing(true);
    try {
      const [cfg, payoutList, prodList, { data: agData }, { data: ordData }] = await Promise.all([
        fetchAgentSystemSettings(),
        fetchAgentPayouts(),
        fetchAgentCatalogProducts(),
        supabase.from('agents').select('*').order('created_at', { ascending: false }),
        fetchAllOrders(silent ? {} : { cacheTtlMs: 45_000 }),
      ]);
      setSettings(cfg);
      setTempSettings(cfg);
      setPayouts(payoutList);
      setAgentProducts(prodList);
      setRawAgents(filterAgentsForCurrentShop(agData || []));
      setOrders(filterOrdersForCurrentShop(ordData || []));
    } catch (err) {
      console.error('[OrderAgent] loadAll error:', err);
    } finally {
      setListLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    if (!isActive) return;
    loadAll(false);
    const chAgents = supabase
      .channel('agents_v3_rt')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'agents' }, () => loadAll(true))
      .subscribe();
    const chOrders = supabase
      .channel('orders_agent_v3_rt')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'orders' }, () => loadAll(true))
      .subscribe();
    const chNotes = supabase
      .channel('notes_agent_v3_rt')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'notes' }, () => {
        fetchAgentPayouts().then(setPayouts);
        fetchAgentCatalogProducts().then(setAgentProducts);
        fetchAgentSystemSettings().then(setSettings);
      })
      .subscribe();
    return () => {
      supabase.removeChannel(chAgents);
      supabase.removeChannel(chOrders);
      supabase.removeChannel(chNotes);
    };
  }, [isActive, loadAll]);

  const agents = useMemo(
    () => rawAgents.map((r) => parseAgentRow(r, settings)),
    [rawAgents, settings]
  );

  const agentById = useMemo(() => {
    const m = new Map<string, AgentProfile>();
    for (const a of agents) m.set(a.id, a);
    return m;
  }, [agents]);

  const financialByAgentId = useMemo(() => {
    const map = new Map<string, ReturnType<typeof computeAgentFinancialSummary>>();
    for (const ag of agents) {
      map.set(ag.id, computeAgentFinancialSummary(ag, orders, payouts, settings));
    }
    return map;
  }, [agents, orders, payouts, settings]);

  // Rank map (#1, #2, #3 by totalSales > 0)
  const rankByAgentId = useMemo(() => {
    const ranked = [...agents]
      .map((a) => ({ id: a.id, sales: financialByAgentId.get(a.id)?.totalSales || 0 }))
      .filter((x) => x.sales > 0)
      .sort((a, b) => b.sales - a.sales);
    const map = new Map<string, number>();
    ranked.forEach((item, idx) => map.set(item.id, idx + 1));
    return map;
  }, [agents, financialByAgentId]);

  const selectedAgent = useMemo(
    () => agents.find((a) => a.id === selectedAgentId) || null,
    [agents, selectedAgentId]
  );

  const pendingApprovals = useMemo(
    () => agents.filter((a) => a.status === 'pending'),
    [agents]
  );
  const pendingPayoutRequests = useMemo(
    () => payouts.filter((p) => p.status === 'requested'),
    [payouts]
  );
  const readyDirectAgents = useMemo(
    () => agents.filter((ag) => (financialByAgentId.get(ag.id)?.availableCommission || 0) > 0),
    [agents, financialByAgentId]
  );

  const globalKpis = useMemo(() => {
    let totalSales = 0;
    let totalReady = 0;
    let totalPaid = 0;
    let totalPending = 0;
    financialByAgentId.forEach((f) => {
      totalSales += f.totalSales;
      totalReady += f.availableCommission + f.requestedCommission;
      totalPaid += f.paidCommission;
      totalPending += f.pendingCommission;
    });
    return {
      activeCount: agents.filter((a) => a.status === 'active').length,
      pendingCount: pendingApprovals.length,
      totalSales,
      totalReady,
      totalPaid,
      totalPending,
    };
  }, [agents, financialByAgentId, pendingApprovals.length]);

  // All orders belonging to any agent in this shop
  const requestedOrderIdsGlobal = useMemo(() => {
    const s = new Set<string>();
    for (const p of payouts) {
      if (p.status === 'requested') {
        (p.orderIds || []).forEach((id) => s.add(String(id)));
      }
    }
    return s;
  }, [payouts]);

  const paidOrderIdsGlobal = useMemo(() => {
    const s = new Set<string>();
    for (const p of payouts) {
      if (p.status === 'paid') {
        (p.orderIds || []).forEach((id) => s.add(String(id)));
      }
    }
    return s;
  }, [payouts]);

  const allAgentOrders = useMemo(() => {
    return orders
      .filter((o) => {
        const aid = String(o?.agent_id || o?.agentId || '').trim();
        if (aid && agentById.has(aid)) return true;
        const meta = parseOrderAgentMeta(o?.notes);
        return Boolean(meta?.agentId && agentById.has(meta.agentId));
      })
      .map((o) => {
        const meta = parseOrderAgentMeta(o?.notes);
        const aid = String(o?.agent_id || o?.agentId || meta?.agentId || '').trim();
        const ag = agentById.get(aid) || null;
        const info = getOrderCommissionInfo(o, ag, settings, requestedOrderIdsGlobal);
        const effectiveStatus: CommissionLifecycle =
          info.status !== 'cancelled' && paidOrderIdsGlobal.has(String(o.id))
            ? 'paid'
            : info.status;
        return {
          order: o,
          agent: ag,
          info: { ...info, status: effectiveStatus },
        };
      })
      .sort((a, b) => {
        const tA = new Date(a.order.created_at || a.order.order_date || 0).getTime();
        const tB = new Date(b.order.created_at || b.order.order_date || 0).getTime();
        return tB - tA;
      });
  }, [orders, agentById, settings, requestedOrderIdsGlobal, paidOrderIdsGlobal]);

  const portalLink = getAgentPortalLink();

  // ── Quick Copy Helpers ────────────────────────────────────────────────────
  const handleCopyPortalLink = () => {
    copyToClipboard(portalLink).then((ok) => {
      if (!ok) return;
      setCopiedPortalLink(true);
      setTimeout(() => setCopiedPortalLink(false), 1800);
      showToast('ກັອບລິ້ງໜ້າຕົວແທນແລ້ວ');
    });
  };

  const buildAgentWelcomeText = (ag: AgentProfile) => {
    return [
      `🤝 ຂໍ້ມູນເຂົ້າລະບົບຕົວແທນຈຳໜ່າຍ`,
      `• ຊື່ຕົວແທນ: ${ag.agentName} (${ag.code})`,
      `• ເບີໂທເຂົ້າລະບົບ: ${ag.phone}`,
      `• ເຣດຄອມມິຊຊັນ: ${ag.effectiveRate}%`,
      `• ລິ້ງເຂົ້າລະບົບ: ${portalLink}`,
    ].join('\n');
  };

  const handleCopyAgentInfo = (ag: AgentProfile, e?: React.MouseEvent) => {
    if (e) e.stopPropagation();
    copyToClipboard(buildAgentWelcomeText(ag)).then((ok) => {
      if (!ok) return;
      showToast(`ກັອບຂໍ້ມູນ ${ag.code} ແລ້ວ`);
    });
  };

  const handleCopyBankAccount = (acc?: string, e?: React.MouseEvent) => {
    if (e) e.stopPropagation();
    if (!acc?.trim()) return;
    copyToClipboard(acc.trim()).then((ok) => {
      if (!ok) return;
      showToast('ກັອບເລກບັນຊີແລ້ວ');
    });
  };

  // ── Stock Import Modal Logic ──────────────────────────────────────────────
  const openImportStockModal = async () => {
    setShowImportStockModal(true);
    setStockSearch('');
    setLoadingStock(true);
    try {
      const { data } = await supabase.from('stocks').select('*');
      const scoped = filterStocksForCurrentShop(data || []);
      const existingNames = new Set(
        agentProducts.map((p) => p.name.trim().toLowerCase())
      );
      const candidates: StockImportCandidate[] = scoped
        .map((d: any) => {
          const name = String(d.itemName || d.item_name || '').trim();
          const costPrice = Number(d.costPrice ?? d.cost_price ?? 0) || 0;
          const sellingPrice = Number(d.sellingPrice ?? d.selling_price ?? 0) || 0;
          const defaultWholesale =
            sellingPrice > 0
              ? getWholesalePrice(sellingPrice, settings.generalRate)
              : costPrice > 0
              ? Math.round(costPrice * 1.2)
              : 0;
          const rawNotes = stripShopMarker(d.notes || '')
            .replace(/^#(ORDERING|INSTOCK)#\s*/i, '')
            .trim();
          return {
            id: String(d.id),
            name,
            costPrice,
            sellingPrice,
            wholesalePrice: defaultWholesale,
            quantity: Number(d.quantity || 0),
            imageUrl: String(d.imageUrl || d.image_url || ''),
            notes: rawNotes,
            alreadyAdded: existingNames.has(name.toLowerCase()),
          };
        })
        .filter((c) => Boolean(c.name));

      setStockCandidates(candidates);
      // Pre-select items not yet added that have wholesalePrice > 0
      const autoSel = new Set<string>();
      candidates.forEach((c) => {
        if (!c.alreadyAdded && c.wholesalePrice > 0) autoSel.add(c.id);
      });
      setSelectedStockIds(autoSel);
    } catch {
      showToast('ໂຫຼດຂໍ້ມູນສະຕັອກບໍ່ສຳເລັດ', 'error');
    } finally {
      setLoadingStock(false);
    }
  };

  const toggleSelectStockCandidate = (id: string) => {
    setSelectedStockIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const updateCandidateWholesale = (id: string, valStr: string) => {
    const num = parseMoneyInput(valStr);
    setStockCandidates((prev) =>
      prev.map((c) => (c.id === id ? { ...c, wholesalePrice: num } : c))
    );
  };

  const handleConfirmImportStock = async () => {
    const chosen = stockCandidates.filter(
      (c) => selectedStockIds.has(c.id) && c.wholesalePrice > 0
    );
    if (chosen.length === 0) {
      showToast('ກະລຸນາເລືອກສິນຄ້າ ແລະ ໃສ່ລາຄາສົ່ງ', 'error');
      return;
    }
    setImportingStock(true);
    try {
      const nowIso = new Date().toISOString();
      const imported: AgentCatalogProduct[] = chosen.map((c, idx) => ({
        id: `AGP-${Date.now()}-${idx}-${Math.random().toString(36).slice(2, 5)}`,
        name: c.name,
        category: AGENT_PRODUCT_CATEGORIES[0],
        description: c.notes || '',
        shopCost: c.costPrice,
        wholesalePrice: c.wholesalePrice,
        retailPrice: c.sellingPrice > 0 ? c.sellingPrice : undefined,
        priceGeneral: null,
        priceVip: null,
        priceVvip: null,
        images: c.imageUrl ? [c.imageUrl] : [],
        status: c.quantity > 0 ? 'in_stock' : 'preorder',
        stockNote: c.quantity > 0 ? `ມີສະຕັອກ ${c.quantity} ຊິ້ນ` : '',
        variants: '',
        isActive: true,
        createdAt: nowIso,
        updatedAt: nowIso,
      }));
      const nextList = [...imported, ...agentProducts];
      const ok = await saveAgentCatalogProducts(nextList);
      if (!ok) throw new Error('Import failed');
      setAgentProducts(nextList);
      setShowImportStockModal(false);
      showToast(`ດຶງສິນຄ້າ ${imported.length} ລາຍການສຳເລັດ`);
    } catch {
      showToast('ດຶງສິນຄ້າບໍ່ສຳເລັດ', 'error');
    } finally {
      setImportingStock(false);
    }
  };

  // ── Agent Product Catalog CRUD ────────────────────────────────────────────
  const openAddProductModal = () => {
    setEditingProduct(null);
    setProdName('');
    setProdCategory(AGENT_PRODUCT_CATEGORIES[0]);
    setProdStatus('in_stock');
    setProdStockNote('');
    setProdShopCost('');
    setProdWholesalePrice('');
    setProdRetailPrice('');
    setProdVariants('');
    setProdDescription('');
    setProdImages([]);
    setProdIsActive(true);
    setShowProductModal(true);
  };

  const openEditProductModal = (p: AgentCatalogProduct) => {
    setEditingProduct(p);
    setProdName(p.name);
    setProdCategory(p.category || AGENT_PRODUCT_CATEGORIES[0]);
    setProdStatus(p.status || 'in_stock');
    setProdStockNote(p.stockNote || '');
    setProdShopCost(p.shopCost ? String(p.shopCost) : '');
    const resolvedWholesale =
      p.wholesalePrice && p.wholesalePrice > 0
        ? p.wholesalePrice
        : getAgentProductWholesalePrice(p, 'General', settings.generalRate);
    setProdWholesalePrice(resolvedWholesale > 0 ? String(resolvedWholesale) : '');
    setProdRetailPrice(p.retailPrice ? String(p.retailPrice) : '');
    setProdVariants(p.variants || '');
    setProdDescription(p.description || '');
    setProdImages(Array.isArray(p.images) ? p.images : []);
    setProdIsActive(p.isActive !== false);
    setShowProductModal(true);
  };

  const handleUploadProductImages = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    if (files.length === 0) return;
    setUploadingProdImg(true);
    try {
      const uploaded: string[] = [];
      for (const f of files) {
        const url = await uploadImageDirect(f);
        if (url) uploaded.push(url);
      }
      setProdImages((prev) => [...prev, ...uploaded]);
      showToast(`ອັບໂຫຼດ ${uploaded.length} ຮູບແລ້ວ`);
    } catch {
      showToast('ອັບໂຫຼດຮູບບໍ່ສຳເລັດ', 'error');
    } finally {
      setUploadingProdImg(false);
      e.target.value = '';
    }
  };

  const handleSaveProduct = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!prodName.trim()) {
      showToast('ກະລຸນາກອກຊື່ສິນຄ້າ', 'error');
      return;
    }
    const shopCostNum = Math.max(0, Math.round(Number(prodShopCost) || 0));
    const wholesaleNum = Math.max(0, Math.round(Number(prodWholesalePrice) || 0));
    const retailNum = Math.max(0, Math.round(Number(prodRetailPrice) || 0));
    if (wholesaleNum <= 0) {
      showToast('ກະລຸນາກອກລາຄາສົ່ງຕົວແທນ', 'error');
      return;
    }
    setSavingProduct(true);
    try {
      const nowIso = new Date().toISOString();
      const nextProd: AgentCatalogProduct = {
        id: editingProduct?.id || `AGP-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        name: prodName.trim(),
        category: prodCategory || 'ອື່ນໆ',
        description: prodDescription.trim(),
        shopCost: shopCostNum,
        wholesalePrice: wholesaleNum,
        retailPrice: retailNum > 0 ? retailNum : undefined,
        priceGeneral: null,
        priceVip: null,
        priceVvip: null,
        images: prodImages,
        status: prodStatus,
        stockNote: prodStockNote.trim(),
        variants: prodVariants.trim(),
        isActive: prodIsActive,
        createdAt: editingProduct?.createdAt || nowIso,
        updatedAt: nowIso,
      };

      const nextList = editingProduct
        ? agentProducts.map((item) => (item.id === editingProduct.id ? nextProd : item))
        : [nextProd, ...agentProducts];

      const ok = await saveAgentCatalogProducts(nextList);
      if (!ok) throw new Error('Save failed');
      setAgentProducts(nextList);
      setShowProductModal(false);
      showToast(editingProduct ? 'ບັນທຶກສິນຄ້າແລ້ວ' : 'ເພີ່ມສິນຄ້າແລ້ວ');
    } catch {
      showToast('ບັນທຶກສິນຄ້າບໍ່ສຳເລັດ', 'error');
    } finally {
      setSavingProduct(false);
    }
  };

  const handleToggleProductActive = async (p: AgentCatalogProduct) => {
    const nextList = agentProducts.map((item) =>
      item.id === p.id ? { ...item, isActive: !item.isActive, updatedAt: new Date().toISOString() } : item
    );
    setAgentProducts(nextList);
    const ok = await saveAgentCatalogProducts(nextList);
    if (ok) {
      showToast(!p.isActive ? 'ເປີດສະແດງສິນຄ້າແລ້ວ' : 'ເຊື່ອງສິນຄ້າແລ້ວ');
    } else {
      loadAll(true);
    }
  };

  const handleDeleteProduct = async (id: string) => {
    setConfirmDeleteProdId(null);
    const target = agentProducts.find((item) => item.id === id);
    const nextList = agentProducts.filter((item) => item.id !== id);
    setAgentProducts(nextList);
    const ok = await saveAgentCatalogProducts(nextList);
    if (ok) {
      if (target?.images?.length) {
        void deleteImagesByUrls(target.images);
      }
      showToast('ລຶບສິນຄ້າແລ້ວ');
    } else {
      loadAll(true);
    }
  };

  // ── Agent CRUD ────────────────────────────────────────────────────────────
  const openCreateModal = () => {
    setEditingAgent(null);
    setFormName('');
    setFormPhone('');
    setFormPin('');
    setFormCustomRate('');
    setFormSenderName('');
    setFormSenderPhone('');
    setFormBankName('BCEL One');
    setFormBankAccount('');
    setFormSocialLink('');
    setFormStatus('active');
    setFormNotes('');
    setShowAgentModal(true);
  };

  const openEditModal = (ag: AgentProfile, e?: React.MouseEvent) => {
    if (e) e.stopPropagation();
    setEditingAgent(ag);
    setFormName(ag.agentName);
    setFormPhone(ag.phone);
    setFormPin('');
    setFormCustomRate(ag.commissionRate !== null ? String(ag.commissionRate) : '');
    setFormSenderName(ag.senderName || ag.agentName);
    setFormSenderPhone(ag.senderPhone || ag.phone);
    setFormBankName(ag.bankName || '');
    setFormBankAccount(ag.bankAccount || '');
    setFormSocialLink(ag.socialLink || '');
    setFormStatus(ag.status);
    setFormNotes(ag.notes || '');
    setShowAgentModal(true);
  };

  const handleSaveAgent = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!formName.trim() || !formPhone.trim()) {
      showToast('ກະລຸນາກອກຊື່ ແລະ ເບີໂທຕົວແທນ', 'error');
      return;
    }
    const cleanPhone = normalizeLaoPhone(formPhone.trim()) || formPhone.trim();
    if (formPin.trim() && (formPin.trim().length < 4 || formPin.trim().length > 6)) {
      showToast('ລະຫັດ PIN ຕ້ອງມີ 4-6 ຕົວເລກ', 'error');
      return;
    }

    setSavingAgent(true);
    try {
      const shopSlug = getCurrentShopSlug();
      const pinHash = formPin.trim()
        ? await hashAgentPin(formPin.trim(), cleanPhone)
        : editingAgent?.pinHash;

      const code =
        editingAgent?.code || generateAgentCode(agents.map((a) => a.code));

      const encodedNotes = encodeAgentNotes(
        formNotes,
        {
          code,
          pinHash,
          status: formStatus,
          commissionRate: formCustomRate.trim() !== '' ? Number(formCustomRate) : null,
          senderName: formSenderName.trim() || formName.trim(),
          senderPhone: normalizeLaoPhone(formSenderPhone.trim()) || cleanPhone,
          bankName: formBankName.trim(),
          bankAccount: formBankAccount.trim(),
          socialLink: formSocialLink.trim(),
        },
        shopSlug
      );

      if (editingAgent) {
        const { error } = await supabase
          .from('agents')
          .update({
            agent_name: formName.trim(),
            phone: cleanPhone,
            level: 'General',
            notes: encodedNotes,
          })
          .eq('id', editingAgent.id);
        if (error) throw error;
        showToast('ອັບເດດຂໍ້ມູນຕົວແທນແລ້ວ');
      } else {
        const cleanDigits = cleanPhoneNumber(cleanPhone);
        const dup = agents.find((a) => cleanPhoneNumber(a.phone) === cleanDigits);
        if (dup) {
          showToast(`ເບີໂທ ${cleanPhone} ມີໃນລະບົບແລ້ວ (${dup.agentName})`, 'error');
          setSavingAgent(false);
          return;
        }
        const { error } = await safeInsertWithShop(supabase, 'agents', {
          agent_name: formName.trim(),
          phone: cleanPhone,
          level: 'General',
          total_sales: 0,
          notes: encodedNotes,
          shop_id: shopSlug,
        });
        if (error) throw error;
        showToast(`ເພີ່ມຕົວແທນ ${formName.trim()} (${code}) ແລ້ວ`);
      }

      setShowAgentModal(false);
      await loadAll(true);
    } catch (err: any) {
      showToast(err?.message || 'ເກີດຂໍ້ຜິດພາດ', 'error');
    } finally {
      setSavingAgent(false);
    }
  };

  const handleUpdateAgentStatus = async (ag: AgentProfile, nextStatus: AgentStatus) => {
    try {
      const shopSlug = getCurrentShopSlug();
      const encodedNotes = encodeAgentNotes(
        ag.notes,
        {
          code: ag.code,
          pinHash: ag.pinHash,
          status: nextStatus,
          commissionRate: ag.commissionRate,
          senderName: ag.senderName,
          senderPhone: ag.senderPhone,
          bankName: ag.bankName,
          bankAccount: ag.bankAccount,
          socialLink: ag.socialLink,
        },
        shopSlug
      );
      const { error } = await supabase
        .from('agents')
        .update({ notes: encodedNotes })
        .eq('id', ag.id);
      if (error) throw error;
      showToast(
        nextStatus === 'active'
          ? `ອະນຸມັດ ${ag.agentName} ແລ້ວ`
          : nextStatus === 'suspended'
          ? `ລະງັບ ${ag.agentName} ແລ້ວ`
          : 'ອັບເດດສະຖານະແລ້ວ'
      );
      await loadAll(true);
    } catch {
      showToast('ອັບເດດສະຖານະບໍ່ສຳເລັດ', 'error');
    }
  };

  const handleDeleteAgent = async (id: string) => {
    setDeletingId(id);
    setConfirmDeleteId(null);
    try {
      const { error } = await supabase.from('agents').delete().eq('id', id);
      if (error) throw error;
      if (selectedAgentId === id) setSelectedAgentId(null);
      showToast('ລຶບຕົວແທນແລ້ວ');
      await loadAll(true);
    } catch {
      showToast('ລຶບບໍ່ສຳເລັດ', 'error');
    } finally {
      setDeletingId(null);
    }
  };

  // ── Order Status & Cost Helpers ───────────────────────────────────────────
  const updateOrderStatus = async (orderId: string, newStatus: string) => {
    setStatusModal(null);
    const order = orders.find((o) => o.id === orderId);
    if (!order) return;
    const updatedItems = (order.items || []).map((item: any) => ({ ...item, status: newStatus }));
    const nowIso = new Date().toISOString();
    const cleanedNotes = resetNotifyTagForStatus(order.notes, newStatus);
    const payload: any = { status: newStatus, items: updatedItems, status_updated_at: nowIso };
    if (cleanedNotes !== order.notes) payload.notes = cleanedNotes;

    setOrders((prev) => prev.map((o) => (o.id === orderId ? { ...o, ...payload } : o)));
    await supabase.from('orders').update(payload).eq('id', orderId);
  };

  const saveItemCost = async (orderId: string, itemIndex: number, newCostPerUnit: number) => {
    const order = orders.find((o) => o.id === orderId);
    if (!order) return;
    const updatedItems = [...(order.items || [])];
    if (updatedItems[itemIndex]) {
      updatedItems[itemIndex] = {
        ...updatedItems[itemIndex],
        cost: newCostPerUnit,
        _cost_updated_at: new Date().toISOString(),
      };
    }
    const total_cost = updatedItems.reduce(
      (sum, it) => sum + Number(it.cost || 0) * Math.max(1, Number(it.qty || 1)),
      0
    );
    const itemsSubtotal = updatedItems.reduce(
      (sum, it) => sum + Number(it.price || 0) * Math.max(1, Number(it.qty || 1)),
      0
    );
    const discountAmt = computeDiscountAmount(itemsSubtotal, parseOrderDiscount(order.notes));
    const calcSales = Math.max(0, itemsSubtotal - discountAmt);
    const total_profit =
      calcSales - total_cost - Number(order.shipping_fee || 0) - Number(order.total_expenses || 0);
    const updates = { total_cost, total_profit, items: updatedItems };
    setOrders((prev) => prev.map((o) => (o.id === orderId ? { ...o, ...updates } : o)));
    await supabase.from('orders').update(updates).eq('id', orderId);
  };

  // ── Payout Processing ─────────────────────────────────────────────────────
  const handleUploadSlip = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingSlip(true);
    try {
      const url = await uploadImageDirect(file);
      setSettleSlipUrl(url);
      showToast('ອັບໂຫຼດສະລິບແລ້ວ');
    } catch {
      showToast('ອັບໂຫຼດສະລິບບໍ່ສຳເລັດ', 'error');
    } finally {
      setUploadingSlip(false);
      e.target.value = '';
    }
  };

  const handleConfirmPayout = async () => {
    if (!settleModal || processingPayout) return;
    setProcessingPayout(true);
    try {
      const nowIso = new Date().toISOString();
      const shopSlug = getCurrentShopSlug();
      const payoutId =
        settleModal.mode === 'request' && settleModal.payout
          ? settleModal.payout.id
          : `PAY-${Date.now()}`;

      for (const oid of settleModal.orderIds) {
        const ord = orders.find((o) => String(o.id) === String(oid));
        if (!ord) continue;
        const ag =
          settleModal.agent ||
          agents.find((a) => a.id === (settleModal.payout?.agentId || ord.agent_id));
        const info = getOrderCommissionInfo(ord, ag, settings);
        const existingMeta = parseOrderAgentMeta(ord.notes);
        const updatedMeta = {
          agentId: ag?.id || ord.agent_id || existingMeta?.agentId || '',
          agentName: existingMeta?.agentName || ag?.agentName || '',
          agentCode: existingMeta?.agentCode || ag?.code || '',
          senderName: existingMeta?.senderName || ag?.senderName || '',
          senderPhone: existingMeta?.senderPhone || ag?.senderPhone || '',
          shipAsAgent: existingMeta?.shipAsAgent ?? settings.defaultShipAsAgent,
          mode: existingMeta?.mode || 'percent',
          ratePercent: info.ratePercent,
          commission: info.amount,
          wholesaleTotal: Math.max(0, info.salesTotal - info.amount),
          source: existingMeta?.source || 'admin',
          payoutId,
          paidAt: nowIso,
        };
        const nextNotes = setOrderAgentMetaInNotes(ord.notes, updatedMeta);
        await supabase.from('orders').update({ notes: nextNotes }).eq('id', ord.id);
      }

      let nextPayouts: AgentPayoutRequest[];
      const targetAgentName =
        settleModal.payout?.agentName || settleModal.agent?.agentName || 'ຕົວແທນ';

      if (settleModal.mode === 'request' && settleModal.payout) {
        nextPayouts = payouts.map((p) =>
          p.id === settleModal.payout!.id
            ? {
                ...p,
                status: 'paid',
                slipUrl: settleSlipUrl || p.slipUrl,
                note: settleNote.trim() || p.note,
                processedAt: nowIso,
              }
            : p
        );
      } else {
        const ag = settleModal.agent!;
        const directRecord: AgentPayoutRequest = {
          id: payoutId,
          shopSlug,
          agentId: ag.id,
          agentName: ag.agentName,
          agentCode: ag.code,
          agentPhone: ag.phone,
          amount: settleModal.amount,
          orderIds: settleModal.orderIds,
          bankName: ag.bankName,
          bankAccount: ag.bankAccount,
          status: 'paid',
          slipUrl: settleSlipUrl || undefined,
          note: settleNote.trim() || 'ໂອນຈ່າຍໂດຍກົງ',
          requestedAt: nowIso,
          processedAt: nowIso,
        };
        nextPayouts = [directRecord, ...payouts];
      }

      const ok = await saveAgentPayouts(nextPayouts, shopSlug);
      if (!ok) throw new Error('Save payout failed');

      // Optional auto-expense into Shop's Company Wallet (W-COMP)
      if (recordWalletExpense && settleModal.amount > 0) {
        try {
          const { data: allWallets } = await supabase.from('wallets').select('*');
          const shopWallets = filterWalletsForCurrentShop(allWallets || [], shopSlug);
          const compWallet =
            shopWallets.find((w: any) => w.type === 'W-COMP') || shopWallets[0];
          if (compWallet?.id) {
            await safeInsertWithShop(supabase, 'transactions', {
              shop_id: shopSlug,
              wallet_id: compWallet.id,
              type: 'expense',
              amount: settleModal.amount,
              notes: `#COMMISSION# ຈ່າຍຄອມຕົວແທນ: ${targetAgentName} (${settleModal.orderIds.length} ບິນ) [SHOP:${shopSlug}]`,
              date: nowIso,
            });
          }
        } catch (wErr) {
          console.warn('[OrderAgent] Wallet expense sync skipped:', wErr);
        }
      }

      setPayouts(nextPayouts);
      setSettleModal(null);
      setSettleSlipUrl('');
      setSettleNote('');
      showToast(`ໂອນຈ່າຍ ${fmtKip(settleModal.amount)} ₭ ສຳເລັດ`);
      await loadAll(true);
    } catch (err: any) {
      showToast(err?.message || 'ບັນທຶກການຈ່າຍເງິນບໍ່ສຳເລັດ', 'error');
    } finally {
      setProcessingPayout(false);
    }
  };

  const handleRejectPayout = async (payout: AgentPayoutRequest) => {
    const nextPayouts: AgentPayoutRequest[] = payouts.map((p) =>
      p.id === payout.id
        ? { ...p, status: 'rejected', processedAt: new Date().toISOString() }
        : p
    );
    const ok = await saveAgentPayouts(nextPayouts);
    if (ok) {
      setPayouts(nextPayouts);
      showToast('ປະຕິເສດຄຳຂໍຖອນເງິນແລ້ວ');
    }
  };

  const handleSaveSettings = async () => {
    setSavingSettings(true);
    try {
      const clean: AgentSystemSettings = {
        generalRate: Math.max(0, Math.min(80, Number(tempSettings.generalRate) || 0)),
        vipRate: Math.max(0, Math.min(80, Number(tempSettings.generalRate) || 0)),
        vvipRate: Math.max(0, Math.min(80, Number(tempSettings.generalRate) || 0)),
        minPayoutAmount: Math.max(0, Number(tempSettings.minPayoutAmount) || 0),
        defaultShipAsAgent: Boolean(tempSettings.defaultShipAsAgent),
        allowSelfRegistration: Boolean(tempSettings.allowSelfRegistration),
        announcement: (tempSettings.announcement || '').trim(),
      };
      const ok = await saveAgentSystemSettings(clean);
      if (!ok) throw new Error('Failed');
      setSettings(clean);
      setTempSettings(clean);
      showToast('ບັນທຶກການຕັ້ງຄ່າແລ້ວ');
    } catch {
      showToast('ບັນທຶກບໍ່ສຳເລັດ', 'error');
    } finally {
      setSavingSettings(false);
    }
  };

  // ── Filtered Lists ────────────────────────────────────────────────────────
  const filteredAgents = useMemo(() => {
    const q = deferredSearch.trim().toLowerCase();
    let list = agents.filter((a) => {
      if (statusFilter !== 'all' && statusFilter !== 'top' && a.status !== statusFilter) {
        return false;
      }
      if (!q) return true;
      return (
        a.agentName.toLowerCase().includes(q) ||
        a.phone.toLowerCase().includes(q) ||
        a.code.toLowerCase().includes(q) ||
        a.senderName.toLowerCase().includes(q)
      );
    });
    if (statusFilter === 'top') {
      list = [...list].sort(
        (a, b) =>
          (financialByAgentId.get(b.id)?.totalSales || 0) -
          (financialByAgentId.get(a.id)?.totalSales || 0)
      );
    }
    return list;
  }, [agents, deferredSearch, statusFilter, financialByAgentId]);

  const filteredAllAgentOrders = useMemo(() => {
    const q = deferredSearch.trim().toLowerCase();
    return allAgentOrders.filter(({ order, agent, info }) => {
      if (orderCommFilter !== 'all' && info.status !== orderCommFilter) return false;
      if (!q) return true;
      return (
        String(order.id || '').toLowerCase().includes(q) ||
        String(order.customer_name || '').toLowerCase().includes(q) ||
        String(order.phone || '').toLowerCase().includes(q) ||
        String(agent?.agentName || '').toLowerCase().includes(q) ||
        String(agent?.code || '').toLowerCase().includes(q) ||
        (order.items || []).some((it: any) => String(it?.name || '').toLowerCase().includes(q))
      );
    });
  }, [allAgentOrders, deferredSearch, orderCommFilter]);

  const filteredProducts = useMemo(() => {
    const q = deferredSearch.trim().toLowerCase();
    return agentProducts.filter((p) => {
      if (prodCatFilter !== 'ທັງໝົດ' && p.category !== prodCatFilter) return false;
      if (!q) return true;
      return (
        p.name.toLowerCase().includes(q) ||
        (p.description || '').toLowerCase().includes(q) ||
        (p.variants || '').toLowerCase().includes(q)
      );
    });
  }, [agentProducts, deferredSearch, prodCatFilter]);

  const filteredStockCandidates = useMemo(() => {
    const q = deferredStockSearch.trim().toLowerCase();
    if (!q) return stockCandidates;
    return stockCandidates.filter(
      (c) => c.name.toLowerCase().includes(q) || c.notes.toLowerCase().includes(q)
    );
  }, [stockCandidates, deferredStockSearch]);

  const payoutBadgeCount = pendingPayoutRequests.length + readyDirectAgents.length;

  return (
    <div className="w-full pb-10">
      {/* Floating Toast */}
      {toast && (
        <div className="fixed top-4 left-1/2 -translate-x-1/2 z-[9999] pointer-events-none">
          <div
            className={`px-4 py-2 rounded-full text-xs font-bold shadow-xl border backdrop-blur-md ${
              toast.type === 'success'
                ? 'bg-slate-900/95 text-white border-white/15'
                : 'bg-rose-600 text-white border-rose-400/30'
            }`}
          >
            {toast.text}
          </div>
        </div>
      )}

      {/* ── Compact 4-Card Summary Strip (OrderList / OrderStock Style) ── */}
      <div className="px-2 sm:px-0 mb-2.5 grid grid-cols-2 lg:grid-cols-4 gap-2">
        <div className="bg-white dark:bg-slate-900 rounded-2xl px-3 py-2.5 border border-slate-200/80 dark:border-slate-800 shadow-2xs flex items-center justify-between gap-2">
          <div className="min-w-0">
            <span className="text-[11px] font-bold text-slate-400 block">ຕົວແທນ</span>
            <p className="text-sm sm:text-base font-black text-slate-900 dark:text-white tabular-nums truncate">
              {globalKpis.activeCount} ຄົນ
            </p>
          </div>
          {globalKpis.pendingCount > 0 ? (
            <span className="px-2 py-0.5 rounded-lg bg-amber-100 dark:bg-amber-500/20 text-amber-800 dark:text-amber-300 text-[10.5px] font-black tabular-nums shrink-0">
              ລໍ {globalKpis.pendingCount}
            </span>
          ) : (
            <span className="px-2 py-0.5 rounded-lg bg-violet-50 dark:bg-violet-500/15 text-violet-700 dark:text-violet-300 text-[10.5px] font-extrabold tabular-nums shrink-0">
              {allAgentOrders.length} ບິນ
            </span>
          )}
        </div>

        <div className="bg-white dark:bg-slate-900 rounded-2xl px-3 py-2.5 border border-slate-200/80 dark:border-slate-800 shadow-2xs">
          <span className="text-[11px] font-bold text-slate-400 block">ຍອດຂາຍລວມ</span>
          <p className="text-sm sm:text-base font-black text-blue-600 dark:text-blue-400 font-mono tabular-nums truncate">
            {fmtKip(globalKpis.totalSales)} <span className="text-xs font-sans font-bold">₭</span>
          </p>
        </div>

        <div className="bg-white dark:bg-slate-900 rounded-2xl px-3 py-2.5 border border-slate-200/80 dark:border-slate-800 shadow-2xs">
          <span className="text-[11px] font-bold text-slate-400 block">ຄອມພ້ອມຈ່າຍ</span>
          <p className="text-sm sm:text-base font-black text-emerald-600 dark:text-emerald-400 font-mono tabular-nums truncate">
            {fmtKip(globalKpis.totalReady)} <span className="text-xs font-sans font-bold">₭</span>
          </p>
        </div>

        <div className="bg-white dark:bg-slate-900 rounded-2xl px-3 py-2.5 border border-slate-200/80 dark:border-slate-800 shadow-2xs">
          <span className="text-[11px] font-bold text-slate-400 block">ຈ່າຍແລ້ວ</span>
          <p className="text-sm sm:text-base font-black text-violet-600 dark:text-violet-400 font-mono tabular-nums truncate">
            {fmtKip(globalKpis.totalPaid)} <span className="text-xs font-sans font-bold">₭</span>
          </p>
        </div>
      </div>

      {/* ── Sleek Sticky Toolbar (Compact, Mobile-First) ── */}
      <div className="sticky top-0 z-30 bg-[var(--background)]/95 dark:bg-slate-900/95 backdrop-blur-xl mx-0 sm:-mx-6 lg:-mx-8 mb-2.5 sm:mb-3 border-b border-slate-200/80 dark:border-slate-800 shadow-2xs">
        <div className="bg-white/95 dark:bg-slate-900/95 px-2.5 sm:px-4 py-2 space-y-2">
          {/* Row 1: 5-Tab Segmented Bar (Fits 100% on Mobile Without Clipping) */}
          <div className="grid grid-cols-5 p-1 bg-slate-100/90 dark:bg-slate-800/80 rounded-xl gap-0.5">
            {(
              [
                {
                  id: 'agents' as const,
                  label: 'ຕົວແທນ',
                  icon: Users,
                  badge: pendingApprovals.length,
                  badgeCls: 'bg-amber-400 text-amber-950',
                },
                {
                  id: 'orders' as const,
                  label: 'ອໍເດີ',
                  icon: Package,
                  badge: allAgentOrders.length,
                  badgeCls: 'bg-slate-200 dark:bg-slate-700 text-slate-700 dark:text-slate-200',
                },
                {
                  id: 'products' as const,
                  label: 'ສິນຄ້າ',
                  icon: ShoppingBag,
                  badge: agentProducts.length,
                  badgeCls: 'bg-slate-200 dark:bg-slate-700 text-slate-700 dark:text-slate-200',
                },
                {
                  id: 'payouts' as const,
                  label: 'ຖອນເງິນ',
                  icon: Wallet,
                  badge: payoutBadgeCount,
                  badgeCls:
                    pendingPayoutRequests.length > 0
                      ? 'bg-rose-500 text-white'
                      : 'bg-emerald-500 text-white',
                },
                {
                  id: 'settings' as const,
                  label: 'ຕັ້ງຄ່າ',
                  icon: Settings,
                  badge: 0,
                  badgeCls: '',
                },
              ] as const
            ).map((t) => {
              const Icon = t.icon;
              const active = activeSubTab === t.id;
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => {
                    if (t.id === 'settings') setTempSettings(settings);
                    setActiveSubTab(t.id);
                  }}
                  className={`relative py-1.5 px-1 rounded-lg text-[10.5px] sm:text-xs font-extrabold flex flex-col sm:flex-row items-center justify-center gap-0.5 sm:gap-1.5 transition-all cursor-pointer min-w-0 ${
                    active
                      ? 'bg-white dark:bg-slate-900 text-violet-700 dark:text-violet-300 shadow-2xs'
                      : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5 shrink-0" />
                  <span className="truncate max-w-full leading-tight">{t.label}</span>
                  {t.badge > 0 && (
                    <span
                      className={`hidden sm:inline-flex px-1.5 rounded-full text-[9.5px] font-black leading-4 ${t.badgeCls}`}
                    >
                      {t.badge}
                    </span>
                  )}
                  {t.badge > 0 && (t.id === 'agents' || t.id === 'payouts') && (
                    <span
                      className={`sm:hidden absolute top-1 right-1.5 w-4 h-4 rounded-full text-[9px] font-black flex items-center justify-center ${t.badgeCls}`}
                    >
                      {t.badge}
                    </span>
                  )}
                </button>
              );
            })}
          </div>

          {/* Row 2: Search / Portal Link + Refresh + Primary Actions */}
          <div className="flex items-center gap-1.5">
            {activeSubTab === 'agents' || activeSubTab === 'orders' || activeSubTab === 'products' ? (
              <div className="relative flex-1 min-w-0">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder={
                    activeSubTab === 'agents'
                      ? 'ຄົ້ນຫາຊື່, ເບີໂທ, ລະຫັດ...'
                      : activeSubTab === 'orders'
                      ? 'ຄົ້ນຫາລູກຄ້າ, ຕົວແທນ, ບິນ...'
                      : 'ຄົ້ນຫາຊື່ສິນຄ້າ...'
                  }
                  className="w-full h-8 sm:h-9 pl-8 pr-7 rounded-xl bg-slate-50 dark:bg-slate-800/90 border border-slate-200/90 dark:border-slate-700 text-xs font-medium text-slate-800 dark:text-white placeholder-slate-400 outline-none focus:border-violet-500 focus:bg-white dark:focus:bg-slate-800"
                />
                {search && (
                  <button
                    type="button"
                    onClick={() => setSearch('')}
                    className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            ) : (
              <div className="flex-1 min-w-0 flex items-center gap-1.5 bg-slate-50 dark:bg-slate-800/70 border border-slate-200/80 dark:border-slate-700 rounded-xl h-8 sm:h-9 px-2.5">
                <span className="text-[11px] font-bold text-slate-500 dark:text-slate-400 truncate">
                  {portalLink}
                </span>
              </div>
            )}

            {/* Copy Agent Portal Link */}
            <button
              type="button"
              onClick={handleCopyPortalLink}
              title="ກັອບລິ້ງໜ້າຕົວແທນ"
              className={`h-8 sm:h-9 px-2.5 rounded-xl border text-[11px] font-extrabold inline-flex items-center gap-1 shrink-0 cursor-pointer active:scale-95 transition-all ${
                copiedPortalLink
                  ? 'bg-emerald-600 text-white border-emerald-600'
                  : 'bg-slate-100/90 dark:bg-slate-800 hover:bg-slate-200/80 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 border-slate-200/80 dark:border-slate-700'
              }`}
            >
              {copiedPortalLink ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
              <span className="hidden sm:inline">{copiedPortalLink ? 'ກັອບແລ້ວ' : 'ລິ້ງຕົວແທນ'}</span>
            </button>

            {/* Open Portal in New Tab */}
            <a
              href={portalLink}
              target="_blank"
              rel="noopener noreferrer"
              title="ເປີດໜ້າຕົວແທນ"
              className="w-8 h-8 sm:w-9 sm:h-9 rounded-xl bg-slate-100/90 dark:bg-slate-800 hover:bg-slate-200/80 dark:hover:bg-slate-700 border border-slate-200/80 dark:border-slate-700 text-slate-600 dark:text-slate-300 flex items-center justify-center shrink-0 active:scale-95"
            >
              <ExternalLink className="w-3.5 h-3.5" />
            </a>

            {/* Refresh */}
            <button
              type="button"
              onClick={() => loadAll(true)}
              disabled={refreshing}
              title="ຣີເຟຣຊ"
              className="w-8 h-8 sm:w-9 sm:h-9 rounded-xl bg-slate-100/90 dark:bg-slate-800 hover:bg-slate-200/80 dark:hover:bg-slate-700 border border-slate-200/80 dark:border-slate-700 text-slate-600 dark:text-slate-300 flex items-center justify-center shrink-0 cursor-pointer active:scale-95"
            >
              <RefreshCw
                className={`w-3.5 h-3.5 text-emerald-500 ${refreshing ? 'animate-spin' : ''}`}
              />
            </button>

            {/* Context Primary CTA */}
            {activeSubTab === 'agents' && (
              <button
                type="button"
                onClick={openCreateModal}
                className="inline-flex items-center gap-1 h-8 sm:h-9 px-3 rounded-xl bg-violet-600 hover:bg-violet-700 text-white text-xs font-extrabold shadow-xs shrink-0 cursor-pointer active:scale-95"
              >
                <Plus className="w-3.5 h-3.5 stroke-[2.6]" />
                <span>ເພີ່ມ</span>
              </button>
            )}

            {activeSubTab === 'products' && (
              <>
                <button
                  type="button"
                  onClick={openImportStockModal}
                  title="ດຶງສິນຄ້າຈາກສະຕັອກຮ້ານ"
                  className="inline-flex items-center gap-1 h-8 sm:h-9 px-2.5 rounded-xl bg-teal-50 dark:bg-teal-500/15 hover:bg-teal-100 text-teal-700 dark:text-teal-300 border border-teal-200/80 dark:border-teal-500/30 text-[11px] font-extrabold shrink-0 cursor-pointer active:scale-95"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>ດຶງສະຕັອກ</span>
                </button>
                <button
                  type="button"
                  onClick={openAddProductModal}
                  className="inline-flex items-center gap-1 h-8 sm:h-9 px-3 rounded-xl bg-violet-600 hover:bg-violet-700 text-white text-xs font-extrabold shadow-xs shrink-0 cursor-pointer active:scale-95"
                >
                  <Plus className="w-3.5 h-3.5 stroke-[2.6]" />
                  <span>ເພີ່ມ</span>
                </button>
              </>
            )}
          </div>

          {/* Row 3: Sub-Filter Pills */}
          {activeSubTab === 'agents' && (
            <div className="flex items-center gap-1 overflow-x-auto no-scrollbar">
              {(
                [
                  { id: 'all', label: 'ທັງໝົດ', count: agents.length },
                  {
                    id: 'active',
                    label: 'ໃຊ້ງານ',
                    count: agents.filter((a) => a.status === 'active').length,
                  },
                  {
                    id: 'top',
                    label: '🏆 ຂາຍດີ',
                    count: rankByAgentId.size,
                  },
                  ...(pendingApprovals.length > 0
                    ? [
                        {
                          id: 'pending' as const,
                          label: 'ລໍອະນຸມັດ',
                          count: pendingApprovals.length,
                        },
                      ]
                    : []),
                  ...(agents.some((a) => a.status === 'suspended')
                    ? [
                        {
                          id: 'suspended' as const,
                          label: 'ລະງັບ',
                          count: agents.filter((a) => a.status === 'suspended').length,
                        },
                      ]
                    : []),
                ] as const
              ).map((f) => {
                const active = statusFilter === f.id;
                return (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => setStatusFilter(f.id)}
                    className={`h-7 px-2.5 rounded-full text-[11px] font-bold border inline-flex items-center gap-1 shrink-0 transition-all cursor-pointer ${
                      active
                        ? 'bg-slate-800 dark:bg-white text-white dark:text-slate-900 border-slate-800 dark:border-white shadow-2xs'
                        : 'bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-200/90 dark:border-slate-700'
                    }`}
                  >
                    <span>{f.label}</span>
                    <span className="tabular-nums opacity-75">({f.count})</span>
                  </button>
                );
              })}
            </div>
          )}

          {activeSubTab === 'orders' && (
            <div className="flex items-center gap-1 overflow-x-auto no-scrollbar">
              {(
                [
                  { id: 'all', label: 'ທັງໝົດ', count: allAgentOrders.length },
                  {
                    id: 'pending',
                    label: 'ລໍປິດຍອດ',
                    count: allAgentOrders.filter((x) => x.info.status === 'pending').length,
                  },
                  {
                    id: 'available',
                    label: 'ພ້ອມຈ່າຍ',
                    count: allAgentOrders.filter((x) => x.info.status === 'available').length,
                  },
                  {
                    id: 'requested',
                    label: 'ແຈ້ງຖອນ',
                    count: allAgentOrders.filter((x) => x.info.status === 'requested').length,
                  },
                  {
                    id: 'paid',
                    label: 'ຈ່າຍແລ້ວ',
                    count: allAgentOrders.filter((x) => x.info.status === 'paid').length,
                  },
                ] as const
              ).map((f) => {
                const active = orderCommFilter === f.id;
                return (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => setOrderCommFilter(f.id)}
                    className={`h-7 px-2.5 rounded-full text-[11px] font-bold border inline-flex items-center gap-1 shrink-0 transition-all cursor-pointer ${
                      active
                        ? 'bg-slate-800 dark:bg-white text-white dark:text-slate-900 border-slate-800 dark:border-white shadow-2xs'
                        : 'bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-200/90 dark:border-slate-700'
                    }`}
                  >
                    <span>{f.label}</span>
                    <span className="tabular-nums opacity-75">({f.count})</span>
                  </button>
                );
              })}
            </div>
          )}

          {activeSubTab === 'products' && (
            <div className="flex items-center gap-1 overflow-x-auto no-scrollbar">
              {['ທັງໝົດ', ...AGENT_PRODUCT_CATEGORIES].map((cat) => {
                const active = prodCatFilter === cat;
                return (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => setProdCatFilter(cat)}
                    className={`h-7 px-2.5 rounded-full text-[11px] font-bold border shrink-0 transition-all cursor-pointer ${
                      active
                        ? 'bg-slate-800 dark:bg-white text-white dark:text-slate-900 border-slate-800 dark:border-white shadow-2xs'
                        : 'bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-200/90 dark:border-slate-700'
                    }`}
                  >
                    {cat}
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* ═══════════════════════════════════════════════════════════════════ */}
      {/* TAB 1: AGENTS LIST                                                  */}
      {/* ═══════════════════════════════════════════════════════════════════ */}
      {activeSubTab === 'agents' && (
        <div className="px-2 sm:px-0 space-y-2.5">
          {/* Compact Pending Approvals Strip */}
          {pendingApprovals.length > 0 && (
            <div className="rounded-2xl p-3 bg-amber-50/95 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-700/60 space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-black text-amber-900 dark:text-amber-300">
                  🔔 ລໍອະນຸມັດ ({pendingApprovals.length})
                </span>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                {pendingApprovals.map((ag) => (
                  <div
                    key={ag.id}
                    className="bg-white dark:bg-slate-900 rounded-xl px-3 py-2 border border-amber-200/80 dark:border-amber-800/50 flex items-center justify-between gap-2"
                  >
                    <div className="min-w-0">
                      <p className="text-xs sm:text-sm font-extrabold text-slate-900 dark:text-white truncate">
                        {ag.agentName}{' '}
                        <span className="text-[11px] font-mono text-indigo-600">({ag.code})</span>
                      </p>
                      <p className="text-[11px] text-slate-500 font-mono">
                        {formatPhoneWithZero(ag.phone)}
                      </p>
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => handleUpdateAgentStatus(ag, 'active')}
                        className="h-7 px-2.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-extrabold inline-flex items-center gap-1 cursor-pointer active:scale-95"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        <span>ອະນຸມັດ</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(ag.id)}
                        className="w-7 h-7 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-600 flex items-center justify-center cursor-pointer"
                      >
                        <XCircle className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {listLoading ? (
            <div className="py-16 flex flex-col items-center justify-center gap-2 text-slate-400">
              <Loader2 className="w-6 h-6 animate-spin text-violet-500" />
              <span className="text-xs font-bold">ກຳລັງໂຫຼດຕົວແທນ...</span>
            </div>
          ) : filteredAgents.length === 0 ? (
            <div className="py-12 bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 text-center space-y-2.5">
              <p className="text-xs sm:text-sm font-bold text-slate-500 dark:text-slate-400">
                ຍັງບໍ່ມີຕົວແທນໃນລາຍການນີ້
              </p>
              <button type="button" onClick={openCreateModal} className={primaryBtn}>
                <Plus className="w-4 h-4" />
                <span>ເພີ່ມຕົວແທນ</span>
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-2">
              {filteredAgents.map((ag) => {
                const fin = financialByAgentId.get(ag.id);
                const rank = rankByAgentId.get(ag.id);
                const readyAmt =
                  (fin?.availableCommission || 0) + (fin?.requestedCommission || 0);
                const initials = (ag.agentName || 'A').trim().slice(0, 2).toUpperCase();
                const waUrl = getWhatsAppUrl(ag.phone, buildAgentWelcomeText(ag));

                return (
                  <div
                    key={ag.id}
                    onClick={() => setSelectedAgentId(ag.id)}
                    className="bg-white dark:bg-slate-900 rounded-2xl p-3 border border-slate-200/80 dark:border-slate-800 shadow-2xs hover:border-violet-300 dark:hover:border-violet-600 transition-all cursor-pointer flex flex-col gap-2.5"
                  >
                    {/* Top Row: Avatar + Name/Code + Quick Actions */}
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-indigo-500 to-violet-600 text-white font-black text-xs flex items-center justify-center shrink-0">
                          {initials}
                        </div>
                        <div className="min-w-0">
                          <div className="flex items-center gap-1 flex-wrap">
                            <span className="text-[10px] font-mono font-black px-1.5 py-0.2 rounded bg-indigo-50 dark:bg-indigo-950/70 text-indigo-700 dark:text-indigo-300 border border-indigo-200/60 dark:border-indigo-800">
                              {ag.code}
                            </span>
                            <span className="text-[10px] font-extrabold px-1.5 py-0.2 rounded bg-emerald-50 dark:bg-emerald-500/15 text-emerald-700 dark:text-emerald-300">
                              ຄອມ {ag.effectiveRate}%
                            </span>
                            {rank && rank <= 3 && (
                              <span className="text-[10px] font-black px-1.5 py-0.2 rounded bg-amber-100 dark:bg-amber-500/20 text-amber-800 dark:text-amber-300 inline-flex items-center gap-0.5">
                                <Trophy className="w-2.5 h-2.5" />#{rank}
                              </span>
                            )}
                            {ag.status === 'suspended' && (
                              <span className="text-[10px] font-bold px-1.5 py-0.2 rounded bg-rose-100 text-rose-700">
                                ລະງັບ
                              </span>
                            )}
                          </div>
                          <h3 className="text-sm font-black text-slate-900 dark:text-white truncate mt-0.5 leading-snug">
                            {ag.agentName}
                          </h3>
                          <p className="text-[11px] text-slate-500 font-mono leading-tight">
                            {formatPhoneWithZero(ag.phone)} · {fin?.totalOrders || 0} ບິນ
                          </p>
                        </div>
                      </div>

                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={(e) => handleCopyAgentInfo(ag, e)}
                          title="ກັອບຂໍ້ມູນເຂົ້າລະບົບ"
                          className="w-7 h-7 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-indigo-50 text-slate-500 hover:text-indigo-600 flex items-center justify-center cursor-pointer"
                        >
                          <Copy className="w-3.5 h-3.5" />
                        </button>
                        {waUrl !== '#' && (
                          <a
                            href={waUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            onClick={(e) => e.stopPropagation()}
                            title="ສົ່ງ WhatsApp"
                            className="w-7 h-7 rounded-lg bg-emerald-50 dark:bg-emerald-500/15 hover:bg-emerald-100 text-emerald-600 dark:text-emerald-400 flex items-center justify-center"
                          >
                            <MessageCircle className="w-3.5 h-3.5" />
                          </a>
                        )}
                        <button
                          type="button"
                          onClick={(e) => openEditModal(ag, e)}
                          title="ແກ້ໄຂ"
                          className="w-7 h-7 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-violet-50 text-slate-500 hover:text-violet-600 flex items-center justify-center cursor-pointer"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setConfirmDeleteId(ag.id);
                          }}
                          title="ລຶບ"
                          className="w-7 h-7 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-rose-50 text-slate-400 hover:text-rose-600 flex items-center justify-center cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>

                    {/* Compact 3-Column Metrics */}
                    <div className="grid grid-cols-3 gap-1.5 bg-slate-50/90 dark:bg-slate-800/60 rounded-xl px-2.5 py-2 border border-slate-100 dark:border-slate-700/60">
                      <div className="min-w-0">
                        <span className="text-[10px] font-bold text-slate-400 block">ຍອດຂາຍ</span>
                        <span className="text-xs font-black text-slate-900 dark:text-white font-mono tabular-nums truncate block">
                          {fmtKip(fin?.totalSales)} ₭
                        </span>
                      </div>
                      <div className="min-w-0">
                        <span className="text-[10px] font-bold text-amber-600 dark:text-amber-400 block">
                          ລໍປິດຍອດ
                        </span>
                        <span className="text-xs font-black text-amber-700 dark:text-amber-300 font-mono tabular-nums truncate block">
                          {fmtKip(fin?.pendingCommission)} ₭
                        </span>
                      </div>
                      <div className="min-w-0">
                        <span className="text-[10px] font-bold text-emerald-600 dark:text-emerald-400 block">
                          ພ້ອມຈ່າຍ
                        </span>
                        <span className="text-xs font-black text-emerald-700 dark:text-emerald-300 font-mono tabular-nums truncate block">
                          {fmtKip(readyAmt)} ₭
                        </span>
                      </div>
                    </div>

                    {/* Compact Bottom Row */}
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[10.5px] font-semibold text-slate-400 truncate">
                        {ag.pinHash ? '🔐 ມີ PIN' : '⚠️ ບໍ່ມີ PIN'}
                        {ag.bankName ? ` · 🏦 ${ag.bankName}` : ''}
                      </span>
                      <div className="flex items-center gap-1.5 shrink-0">
                        {(fin?.availableCommission || 0) > 0 && (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setSettleSlipUrl('');
                              setSettleNote('');
                              setSettleModal({
                                mode: 'direct',
                                agent: ag,
                                amount: fin!.availableCommission,
                                orderIds: fin!.availableOrderIds,
                              });
                            }}
                            className="h-7 px-2.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-extrabold cursor-pointer active:scale-95"
                          >
                            ຈ່າຍຄອມ
                          </button>
                        )}
                        {onCreateOrder && ag.status === 'active' && (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              onCreateOrder(ag.id);
                            }}
                            className="h-7 px-2.5 rounded-lg bg-violet-50 hover:bg-violet-100 dark:bg-violet-500/15 text-violet-700 dark:text-violet-300 text-[11px] font-extrabold cursor-pointer active:scale-95"
                          >
                            + ສ້າງອໍເດີ
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* ═══════════════════════════════════════════════════════════════════ */}
      {/* TAB 2: ALL AGENT ORDERS FEED (NEW ESSENTIAL WORKFLOW)               */}
      {/* ═══════════════════════════════════════════════════════════════════ */}
      {activeSubTab === 'orders' && (
        <div className="px-2 sm:px-0 space-y-2">
          {listLoading ? (
            <div className="py-16 flex flex-col items-center justify-center gap-2 text-slate-400">
              <Loader2 className="w-6 h-6 animate-spin text-violet-500" />
              <span className="text-xs font-bold">ກຳລັງໂຫຼດອໍເດີຕົວແທນ...</span>
            </div>
          ) : filteredAllAgentOrders.length === 0 ? (
            <div className="py-12 bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 text-center">
              <p className="text-xs sm:text-sm font-bold text-slate-400">
                ຍັງບໍ່ມີອໍເດີຈາກຕົວແທນໃນໝວດນີ້
              </p>
            </div>
          ) : (
            filteredAllAgentOrders.map(({ order: ord, agent: ag, info: cInfo }) => {
              const cBadge = COMM_BADGE[cInfo.status];
              return (
                <div
                  key={ord.id}
                  className="bg-white dark:bg-slate-900 rounded-2xl p-3 border border-slate-200/80 dark:border-slate-800 shadow-2xs space-y-2"
                >
                  {/* Row 1: Order ID + Agent Badge + Customer + Status */}
                  <div className="flex flex-wrap items-center justify-between gap-1.5">
                    <div className="flex items-center gap-1.5 min-w-0 flex-wrap">
                      <span className="text-[11px] font-mono font-black px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300">
                        #{String(ord.id).slice(-6).toUpperCase()}
                      </span>
                      {ag && (
                        <button
                          type="button"
                          onClick={() => setSelectedAgentId(ag.id)}
                          className="text-[11px] font-extrabold px-2 py-0.5 rounded-md bg-violet-50 dark:bg-violet-500/15 text-violet-700 dark:text-violet-300 border border-violet-200/70 dark:border-violet-500/30 cursor-pointer hover:bg-violet-100"
                        >
                          🤝 {ag.code} · {ag.agentName}
                        </button>
                      )}
                      {cInfo.meta?.source === 'agent_portal' && (
                        <span className="text-[10px] font-extrabold px-1.5 py-0.5 rounded bg-sky-50 dark:bg-sky-500/15 text-sky-700 dark:text-sky-300">
                          ສັ່ງຜ່ານລິ້ງ
                        </span>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5 min-w-0 max-w-full">
                      <button
                        type="button"
                        onClick={() => setStatusModal(ord.id)}
                        className="cursor-pointer min-w-0 max-w-full"
                      >
                        <StatusBadge status={ord.status || 'ຮັບອໍເດີແລ້ວ'} />
                      </button>
                      {onEdit && (
                        <button
                          type="button"
                          onClick={() => onEdit(ord.id)}
                          className="h-7 px-2 rounded-lg bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 text-[11px] font-bold text-slate-700 dark:text-slate-200 cursor-pointer shrink-0"
                        >
                          ແກ້ໄຂ
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Row 2: Customer & Shipping Info */}
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600 dark:text-slate-300">
                    <div className="min-w-0 truncate">
                      <span className="font-extrabold text-slate-900 dark:text-white">
                        {ord.customer_name || 'ລູກຄ້າທົ່ວໄປ'}
                      </span>
                      {ord.phone && (
                        <span className="ml-1.5 font-mono text-[11px] text-slate-500">
                          {formatPhoneWithZero(ord.phone)}
                        </span>
                      )}
                      {(ord.transport || ord.province) && (
                        <span className="ml-1.5 text-[11px] text-slate-400">
                          · {[ord.transport, ord.district, ord.province].filter(Boolean).join(' · ')}
                        </span>
                      )}
                    </div>
                    <span className="text-[11px] font-mono text-slate-400 shrink-0">
                      {ord.order_date || (ord.created_at || '').slice(0, 10)}
                    </span>
                  </div>

                  {/* Row 3: Items & Inline Cost */}
                  <div className="space-y-1">
                    {(ord.items || []).map((it: any, iIdx: number) => (
                      <div
                        key={iIdx}
                        className="flex flex-wrap items-center justify-between gap-2 text-xs bg-slate-50 dark:bg-slate-800/50 px-2.5 py-1.5 rounded-xl min-w-0"
                      >
                        <div className="flex items-center gap-2 flex-1 min-w-[140px]">
                          {it.imageUrl || it.image_url ? (
                            <img
                              src={it.imageUrl || it.image_url}
                              alt=""
                              onClick={() => {
                                setGalleryImages([
                                  { url: it.imageUrl || it.image_url, title: it.name },
                                ]);
                                setGalleryIndex(0);
                              }}
                              className="w-8 h-8 rounded-lg object-cover shrink-0 cursor-pointer border border-slate-200 dark:border-slate-700"
                            />
                          ) : (
                            <div className="w-8 h-8 rounded-lg bg-slate-200/70 dark:bg-slate-700 flex items-center justify-center shrink-0 text-slate-400">
                              <ImageIcon className="w-3.5 h-3.5" />
                            </div>
                          )}
                          <div className="min-w-0">
                            <p className="font-bold text-slate-800 dark:text-slate-100 truncate">
                              {it.name} ×{it.qty || 1}
                            </p>
                            <p className="text-[10.5px] text-slate-500 font-mono">
                              {fmtKip(Number(it.price || 0) * Math.max(1, Number(it.qty || 1)))} ₭
                            </p>
                          </div>
                        </div>
                        <div className="shrink-0">
                          <InlineCostInput
                            orderId={ord.id}
                            value={Number(it.cost || 0)}
                            onSave={(_id, val) => saveItemCost(ord.id, iIdx, val)}
                          />
                        </div>
                      </div>
                    ))}
                  </div>

                  {/* Row 4: Sales & Commission Footer */}
                  <div className="flex flex-wrap items-center justify-between gap-1.5 pt-1.5 border-t border-slate-100 dark:border-slate-800 text-xs">
                    <span className="font-bold text-slate-500">
                      ຍອດຂາຍ:{' '}
                      <strong className="font-mono text-slate-900 dark:text-white">
                        {fmtKip(cInfo.salesTotal)} ₭
                      </strong>
                    </span>
                    <div className="flex items-center gap-1.5">
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10px] font-extrabold border ${cBadge.cls}`}
                      >
                        {cBadge.label}
                      </span>
                      <span className="font-mono font-black text-emerald-600 dark:text-emerald-400">
                        ຄອມ +{fmtKip(cInfo.amount)} ₭
                      </span>
                    </div>
                  </div>
                </div>
              );
            })
          )}
        </div>
      )}

      {/* ═══════════════════════════════════════════════════════════════════ */}
      {/* TAB 3: AGENT PRODUCT CATALOG                                        */}
      {/* ═══════════════════════════════════════════════════════════════════ */}
      {activeSubTab === 'products' && (
        <div className="px-2 sm:px-0">
          {filteredProducts.length === 0 ? (
            <div className="py-12 bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 text-center space-y-3">
              <p className="text-xs sm:text-sm font-bold text-slate-500 dark:text-slate-400">
                ຍັງບໍ່ມີສິນຄ້າສຳລັບຕົວແທນ
              </p>
              <div className="flex items-center justify-center gap-2">
                <button
                  type="button"
                  onClick={openImportStockModal}
                  className={secondaryBtn}
                >
                  <Download className="w-4 h-4 text-teal-600" />
                  <span>ດຶງຈາກສະຕັອກຮ້ານ</span>
                </button>
                <button type="button" onClick={openAddProductModal} className={primaryBtn}>
                  <Plus className="w-4 h-4" />
                  <span>ເພີ່ມສິນຄ້າ</span>
                </button>
              </div>
            </div>
          ) : (
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-2.5">
              {filteredProducts.map((p) => {
                const st = PROD_STATUS_CFG[p.status] || PROD_STATUS_CFG.in_stock;
                const cover = p.images?.[0] || '';
                const gPrice = getAgentProductWholesalePrice(p, 'General', settings.generalRate);
                const margin = gPrice - Number(p.shopCost || 0);
                return (
                  <div
                    key={p.id}
                    className={`bg-white dark:bg-slate-900 rounded-2xl border overflow-hidden shadow-2xs flex flex-col ${
                      p.isActive
                        ? 'border-slate-200/80 dark:border-slate-800'
                        : 'border-dashed border-slate-300 dark:border-slate-700 opacity-60'
                    }`}
                  >
                    <div className="relative aspect-square bg-slate-100 dark:bg-slate-800">
                      {cover ? (
                        <img
                          src={cover}
                          alt={p.name}
                          onClick={() => {
                            setGalleryImages(
                              p.images.map((url, idx) => ({
                                url,
                                title: `${p.name} (${idx + 1}/${p.images.length})`,
                              }))
                            );
                            setGalleryIndex(0);
                          }}
                          className="w-full h-full object-cover cursor-pointer"
                        />
                      ) : (
                        <div className="w-full h-full flex items-center justify-center text-slate-300 dark:text-slate-600">
                          <ImageIcon className="w-8 h-8" />
                        </div>
                      )}
                      <span
                        className={`absolute top-2 left-2 px-2 py-0.5 rounded-full text-[9.5px] font-black shadow-2xs ${st.cls}`}
                      >
                        {st.label}
                      </span>
                      {p.images.length > 1 && (
                        <span className="absolute bottom-2 right-2 px-1.5 py-0.5 rounded-md bg-black/60 text-white text-[9.5px] font-bold">
                          📷 {p.images.length}
                        </span>
                      )}
                      {!p.isActive && (
                        <span className="absolute top-2 right-2 px-2 py-0.5 rounded-full bg-slate-900/80 text-white text-[9.5px] font-bold">
                          ເຊື່ອງໄວ້
                        </span>
                      )}
                    </div>

                    <div className="p-2.5 flex-1 flex flex-col gap-1.5">
                      <div className="min-w-0">
                        <span className="text-[9.5px] font-bold text-violet-600 dark:text-violet-400">
                          {p.category}
                        </span>
                        <h4 className="text-xs font-black text-slate-900 dark:text-white line-clamp-2 leading-snug">
                          {p.name}
                        </h4>
                        {p.variants && (
                          <p className="text-[10px] text-slate-400 truncate">{p.variants}</p>
                        )}
                      </div>

                      <div className="rounded-xl bg-slate-50 dark:bg-slate-800/70 px-2 py-1.5 space-y-0.5 text-[10.5px]">
                        <div className="flex justify-between font-bold text-indigo-700 dark:text-indigo-300">
                          <span>ລາຄາສົ່ງ:</span>
                          <span className="font-mono font-black">{fmtKip(gPrice)} ₭</span>
                        </div>
                        <div className="flex justify-between text-slate-500">
                          <span>ທຶນຮ້ານ:</span>
                          <span className="font-mono font-bold">{fmtKip(p.shopCost)} ₭</span>
                        </div>
                        <div className="flex justify-between pt-0.5 border-t border-slate-200/70 dark:border-slate-700/60 font-bold">
                          <span className="text-slate-400">ກຳໄລຮ້ານ:</span>
                          <span
                            className={`font-mono font-black ${
                              margin >= 0
                                ? 'text-emerald-600 dark:text-emerald-400'
                                : 'text-rose-600 dark:text-rose-400'
                            }`}
                          >
                            {margin >= 0 ? '+' : ''}
                            {fmtKip(margin)} ₭
                          </span>
                        </div>
                      </div>

                      <div className="mt-auto grid grid-cols-3 gap-1 pt-0.5">
                        <button
                          type="button"
                          onClick={() => openEditProductModal(p)}
                          className="h-7 rounded-lg bg-indigo-50 hover:bg-indigo-100 dark:bg-indigo-500/15 text-indigo-700 dark:text-indigo-300 text-[10.5px] font-extrabold flex items-center justify-center gap-0.5 cursor-pointer"
                        >
                          <Pencil className="w-3 h-3" />
                          <span>ແກ້</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => handleToggleProductActive(p)}
                          className="h-7 rounded-lg bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 text-slate-600 dark:text-slate-300 flex items-center justify-center cursor-pointer"
                          title={p.isActive ? 'ເຊື່ອງສິນຄ້າ' : 'ສະແດງສິນຄ້າ'}
                        >
                          {p.isActive ? (
                            <Eye className="w-3.5 h-3.5" />
                          ) : (
                            <EyeOff className="w-3.5 h-3.5 text-amber-500" />
                          )}
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteProdId(p.id)}
                          className="h-7 rounded-lg bg-rose-50 hover:bg-rose-100 dark:bg-rose-500/15 text-rose-600 dark:text-rose-400 flex items-center justify-center cursor-pointer"
                          title="ລຶບ"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* ═══════════════════════════════════════════════════════════════════ */}
      {/* TAB 4: PAYOUTS & SETTLEMENTS                                        */}
      {/* ═══════════════════════════════════════════════════════════════════ */}
      {activeSubTab === 'payouts' && (
        <div className="px-2 sm:px-0 space-y-3">
          {/* 1. Pending Withdrawal Requests */}
          <div className="bg-white dark:bg-slate-900 p-3.5 rounded-2xl border border-slate-200/80 dark:border-slate-800 shadow-2xs space-y-2.5">
            <div className="flex items-center justify-between">
              <h3 className="text-xs sm:text-sm font-black text-slate-900 dark:text-white">
                💸 ຄຳຂໍຖອນເງິນ ({pendingPayoutRequests.length})
              </h3>
            </div>

            {pendingPayoutRequests.length === 0 ? (
              <p className="text-xs text-slate-400 py-4 text-center">ຍັງບໍ່ມີຄຳຂໍຖອນເງິນ</p>
            ) : (
              <div className="space-y-2">
                {pendingPayoutRequests.map((p) => (
                  <div
                    key={p.id}
                    className="p-3 rounded-xl bg-amber-50/70 dark:bg-amber-950/20 border border-amber-200/80 dark:border-amber-800/50 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5"
                  >
                    <div className="min-w-0 space-y-0.5">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span className="text-xs sm:text-sm font-black text-slate-900 dark:text-white">
                          {p.agentName}
                        </span>
                        {p.agentCode && (
                          <span className="text-[10px] font-mono font-bold px-1.5 py-0.2 rounded bg-indigo-100 text-indigo-700">
                            {p.agentCode}
                          </span>
                        )}
                        <span className="text-[11px] font-mono text-slate-500">
                          {formatPhoneWithZero(p.agentPhone)}
                        </span>
                      </div>
                      <div className="flex items-center gap-1.5 text-xs text-slate-600 dark:text-slate-300">
                        <span>
                          🏦 <strong>{p.bankName || '-'}</strong>:{' '}
                          <span className="font-mono">{p.bankAccount || '-'}</span>
                        </span>
                        {p.bankAccount && (
                          <button
                            type="button"
                            onClick={() => handleCopyBankAccount(p.bankAccount)}
                            className="px-1.5 py-0.5 rounded bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-[10px] font-bold text-indigo-600 cursor-pointer"
                          >
                            ກັອບເລກບັນຊີ
                          </button>
                        )}
                      </div>
                      <p className="text-[10.5px] text-slate-400">
                        {p.orderIds.length} ບິນ ·{' '}
                        {new Date(p.requestedAt).toLocaleString('lo-LA')}
                      </p>
                    </div>

                    <div className="flex items-center justify-between sm:justify-end gap-2 shrink-0">
                      <span className="text-base font-black font-mono text-emerald-700 dark:text-emerald-400">
                        {fmtKip(p.amount)} ₭
                      </span>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => {
                            setSettleSlipUrl('');
                            setSettleNote('');
                            setSettleModal({
                              mode: 'request',
                              payout: p,
                              amount: p.amount,
                              orderIds: p.orderIds,
                            });
                          }}
                          className="h-8 px-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-extrabold cursor-pointer active:scale-95"
                        >
                          ໂອນຈ່າຍ
                        </button>
                        <button
                          type="button"
                          onClick={() => handleRejectPayout(p)}
                          className="h-8 px-2.5 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-600 text-xs font-bold cursor-pointer"
                        >
                          ປະຕິເສດ
                        </button>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* 2. Ready for Direct Payout */}
          <div className="bg-white dark:bg-slate-900 p-3.5 rounded-2xl border border-slate-200/80 dark:border-slate-800 shadow-2xs space-y-2.5">
            <h3 className="text-xs sm:text-sm font-black text-slate-900 dark:text-white">
              ⚡ ຍອດພ້ອມຈ່າຍໂດຍກົງ ({readyDirectAgents.length})
            </h3>
            {readyDirectAgents.length === 0 ? (
              <p className="text-xs text-slate-400 py-4 text-center">ຍັງບໍ່ມີຍອດຄອມຄ້າງຈ່າຍ</p>
            ) : (
              <div className="divide-y divide-slate-100 dark:divide-slate-800">
                {readyDirectAgents.map((ag) => {
                  const fin = financialByAgentId.get(ag.id)!;
                  return (
                    <div
                      key={ag.id}
                      className="py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                    >
                      <div className="min-w-0">
                        <p className="text-xs sm:text-sm font-extrabold text-slate-900 dark:text-white">
                          {ag.agentName}{' '}
                          <span className="text-[11px] font-mono text-indigo-600">({ag.code})</span>
                        </p>
                        <div className="flex items-center gap-1.5 text-[11px] text-slate-500">
                          <span>
                            {fin.availableOrderIds.length} ບິນ · 🏦 {ag.bankName || '-'}{' '}
                            {ag.bankAccount || ''}
                          </span>
                          {ag.bankAccount && (
                            <button
                              type="button"
                              onClick={() => handleCopyBankAccount(ag.bankAccount)}
                              className="px-1.5 py-0.2 rounded bg-slate-100 dark:bg-slate-800 text-[10px] font-bold text-indigo-600 cursor-pointer"
                            >
                              ກັອບ
                            </button>
                          )}
                        </div>
                      </div>
                      <div className="flex items-center justify-between sm:justify-end gap-2.5">
                        <span className="text-sm sm:text-base font-black font-mono text-emerald-600 dark:text-emerald-400">
                          {fmtKip(fin.availableCommission)} ₭
                        </span>
                        <button
                          type="button"
                          onClick={() => {
                            setSettleSlipUrl('');
                            setSettleNote('');
                            setSettleModal({
                              mode: 'direct',
                              agent: ag,
                              amount: fin.availableCommission,
                              orderIds: fin.availableOrderIds,
                            });
                          }}
                          className="h-8 px-3 rounded-xl bg-violet-600 hover:bg-violet-700 text-white text-xs font-bold cursor-pointer active:scale-95"
                        >
                          ໂອນຈ່າຍ
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* 3. Payout History */}
          <div className="bg-white dark:bg-slate-900 p-3.5 rounded-2xl border border-slate-200/80 dark:border-slate-800 shadow-2xs space-y-2.5">
            <h3 className="text-xs sm:text-sm font-black text-slate-900 dark:text-white">
              📜 ປະຫວັດໂອນຈ່າຍ
            </h3>
            {payouts.filter((p) => p.status !== 'requested').length === 0 ? (
              <p className="text-xs text-slate-400 py-4 text-center">ຍັງບໍ່ມີປະຫວັດໂອນຈ່າຍ</p>
            ) : (
              <div className="divide-y divide-slate-100 dark:divide-slate-800">
                {payouts
                  .filter((p) => p.status !== 'requested')
                  .map((p) => (
                    <div
                      key={p.id}
                      className="py-2.5 flex items-center justify-between gap-2 text-xs"
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          <span className="font-extrabold text-slate-800 dark:text-white truncate">
                            {p.agentName}
                          </span>
                          <span
                            className={`px-1.5 py-0.2 rounded-full text-[10px] font-black shrink-0 ${
                              p.status === 'paid'
                                ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-500/20 dark:text-emerald-300'
                                : 'bg-rose-100 text-rose-700'
                            }`}
                          >
                            {p.status === 'paid' ? 'ໂອນແລ້ວ' : 'ປະຕິເສດ'}
                          </span>
                        </div>
                        <p className="text-[10.5px] text-slate-400 truncate mt-0.5">
                          {p.orderIds.length} ບິນ ·{' '}
                          {new Date(p.processedAt || p.requestedAt).toLocaleDateString('lo-LA')}
                          {p.note ? ` · ${p.note}` : ''}
                        </p>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <span className="font-mono font-black text-xs sm:text-sm text-slate-900 dark:text-white">
                          {fmtKip(p.amount)} ₭
                        </span>
                        {p.slipUrl && (
                          <button
                            type="button"
                            onClick={() => {
                              setGalleryImages([
                                { url: p.slipUrl!, title: `ສະລິບ ${p.agentName}` },
                              ]);
                              setGalleryIndex(0);
                            }}
                            className="px-2 py-1 rounded-lg bg-indigo-50 dark:bg-indigo-500/15 text-indigo-600 dark:text-indigo-300 text-[10.5px] font-bold cursor-pointer"
                          >
                            ສະລິບ
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* ═══════════════════════════════════════════════════════════════════ */}
      {/* TAB 5: CLEAN SETTINGS & AGENT ANNOUNCEMENT                          */}
      {/* ═══════════════════════════════════════════════════════════════════ */}
      {activeSubTab === 'settings' && (
        <div className="px-2 sm:px-0">
          <div className="bg-white dark:bg-slate-900 p-4 rounded-2xl border border-slate-200/80 dark:border-slate-800 shadow-2xs max-w-xl space-y-4">
            <h3 className="text-sm font-black text-slate-900 dark:text-white">
              ⚙️ ຕັ້ງຄ່າລະບົບຕົວແທນ
            </h3>

            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label className={lbl}>ຄອມມິຊຊັນມາດຕະຖານ (%)</label>
                <input
                  type="number"
                  min={0}
                  max={80}
                  step="0.5"
                  value={tempSettings.generalRate}
                  onChange={(e) => {
                    const val = Number(e.target.value);
                    setTempSettings({
                      ...tempSettings,
                      generalRate: val,
                      vipRate: val,
                      vvipRate: val,
                    });
                  }}
                  className={inputCls + ' font-mono font-bold'}
                />
              </div>

              <div>
                <label className={lbl}>ຖອນຂັ້ນຕ່ຳ (₭)</label>
                <input
                  type="text"
                  inputMode="numeric"
                  value={formatMoneyInput(tempSettings.minPayoutAmount)}
                  onChange={(e) =>
                    setTempSettings({
                      ...tempSettings,
                      minPayoutAmount: parseMoneyInput(e.target.value),
                    })
                  }
                  placeholder="50,000"
                  className={inputCls + ' font-mono font-bold'}
                />
              </div>
            </div>

            {/* Announcement Broadcast to Agent Portal */}
            <div>
              <label className={lbl}>
                <Megaphone className="w-3.5 h-3.5 inline mr-1 text-amber-500" />
                ປະກາດແຈ້ງເຕືອນໜ້າຕົວແທນ
              </label>
              <textarea
                rows={2}
                value={tempSettings.announcement || ''}
                onChange={(e) =>
                  setTempSettings({ ...tempSettings, announcement: e.target.value })
                }
                placeholder="ເຊັ່ນ: ສິນຄ້າລັອດໃໝ່ເຂົ້າແລ້ວ / ໂປຣໂມຊັນພິເສດສຳລັບຕົວແທນ..."
                className="w-full bg-slate-50/90 dark:bg-slate-800/80 border border-slate-200/90 dark:border-slate-700 rounded-xl p-2.5 text-xs sm:text-sm outline-none focus:border-violet-500"
              />
            </div>

            <div className="space-y-2 pt-1 border-t border-slate-100 dark:border-slate-800">
              <label className="flex items-center justify-between gap-3 p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/60 cursor-pointer">
                <span className="text-xs font-extrabold text-slate-800 dark:text-white">
                  📦 ສົ່ງໃນນາມຕົວແທນເປັນຄ່າເລີ່ມຕົ້ນ
                </span>
                <input
                  type="checkbox"
                  checked={tempSettings.defaultShipAsAgent}
                  onChange={(e) =>
                    setTempSettings({ ...tempSettings, defaultShipAsAgent: e.target.checked })
                  }
                  className="w-4.5 h-4.5 accent-violet-600 cursor-pointer"
                />
              </label>

              <label className="flex items-center justify-between gap-3 p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/60 cursor-pointer">
                <span className="text-xs font-extrabold text-slate-800 dark:text-white">
                  📝 ເປີດຮັບສະໝັກຕົວແທນຜ່ານລິ້ງ
                </span>
                <input
                  type="checkbox"
                  checked={tempSettings.allowSelfRegistration}
                  onChange={(e) =>
                    setTempSettings({ ...tempSettings, allowSelfRegistration: e.target.checked })
                  }
                  className="w-4.5 h-4.5 accent-violet-600 cursor-pointer"
                />
              </label>
            </div>

            <div className="flex justify-end">
              <button
                type="button"
                disabled={savingSettings}
                onClick={handleSaveSettings}
                className={primaryBtn}
              >
                <span>{savingSettings ? 'ກຳລັງບັນທຶກ...' : 'ບັນທຶກການຕັ້ງຄ່າ'}</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ═══════════════════════════════════════════════════════════════════ */}
      {/* MODAL: 1-TAP IMPORT FROM SHOP STOCK                                 */}
      {/* ═══════════════════════════════════════════════════════════════════ */}
      <BaseModal
        isOpen={showImportStockModal}
        onClose={() => setShowImportStockModal(false)}
        title="📥 ດຶງສິນຄ້າຈາກສະຕັອກຮ້ານ"
        maxWidth="max-w-lg"
        width="w-[95vw] sm:w-full"
        maxHeight="max-h-[88vh]"
        bodyClassName="p-3.5 sm:p-4 bg-white dark:bg-slate-900 space-y-3"
      >
        <div className="flex items-center gap-2">
          <div className="relative flex-1">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={stockSearch}
              onChange={(e) => setStockSearch(e.target.value)}
              placeholder="ຄົ້ນຫາສິນຄ້າໃນສະຕັອກ..."
              className="w-full h-8.5 pl-8 pr-3 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs outline-none focus:border-teal-500"
            />
          </div>
          <button
            type="button"
            onClick={() => {
              if (selectedStockIds.size === filteredStockCandidates.length) {
                setSelectedStockIds(new Set());
              } else {
                setSelectedStockIds(new Set(filteredStockCandidates.map((c) => c.id)));
              }
            }}
            className="h-8.5 px-2.5 rounded-xl bg-slate-100 dark:bg-slate-800 text-[11px] font-bold text-slate-700 dark:text-slate-300 shrink-0 cursor-pointer"
          >
            {selectedStockIds.size === filteredStockCandidates.length ? 'ຍົກເລີກທັງໝົດ' : 'ເລືອກທັງໝົດ'}
          </button>
        </div>

        {loadingStock ? (
          <div className="py-10 text-center text-xs text-slate-400">ກຳລັງໂຫຼດສະຕັອກ...</div>
        ) : filteredStockCandidates.length === 0 ? (
          <div className="py-10 text-center text-xs text-slate-400">ບໍ່ພົບສິນຄ້າໃນສະຕັອກ</div>
        ) : (
          <div className="max-h-[52vh] overflow-y-auto space-y-1.5 pr-0.5">
            {filteredStockCandidates.map((c) => {
              const checked = selectedStockIds.has(c.id);
              return (
                <div
                  key={c.id}
                  onClick={() => toggleSelectStockCandidate(c.id)}
                  className={`p-2.5 rounded-xl border flex items-center justify-between gap-2.5 cursor-pointer transition-all ${
                    checked
                      ? 'bg-teal-50/60 dark:bg-teal-950/30 border-teal-300 dark:border-teal-700'
                      : 'bg-slate-50/70 dark:bg-slate-800/50 border-slate-200/70 dark:border-slate-700/70'
                  }`}
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => {}}
                      className="w-4 h-4 accent-teal-600 shrink-0 pointer-events-none"
                    />
                    {c.imageUrl ? (
                      <img
                        src={c.imageUrl}
                        alt=""
                        className="w-10 h-10 rounded-lg object-cover shrink-0 border border-slate-200"
                      />
                    ) : (
                      <div className="w-10 h-10 rounded-lg bg-slate-200 dark:bg-slate-700 flex items-center justify-center shrink-0 text-slate-400">
                        <ImageIcon className="w-4 h-4" />
                      </div>
                    )}
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <p className="text-xs font-extrabold text-slate-900 dark:text-white truncate">
                          {c.name}
                        </p>
                        {c.alreadyAdded && (
                          <span className="text-[9.5px] font-bold px-1.5 py-0.2 rounded bg-slate-200 dark:bg-slate-700 text-slate-600 dark:text-slate-300 shrink-0">
                            ມີແລ້ວ
                          </span>
                        )}
                      </div>
                      <p className="text-[10.5px] text-slate-500 font-mono">
                        ທຶນ {fmtKip(c.costPrice)} · ຂາຍ {fmtKip(c.sellingPrice)} ₭
                      </p>
                    </div>
                  </div>

                  <div className="shrink-0 w-28" onClick={(e) => e.stopPropagation()}>
                    <span className="block text-[9.5px] font-bold text-indigo-600 dark:text-indigo-400 mb-0.5">
                      ລາຄາສົ່ງ (₭)
                    </span>
                    <input
                      type="text"
                      inputMode="numeric"
                      value={formatMoneyInput(c.wholesalePrice)}
                      onChange={(e) => updateCandidateWholesale(c.id, e.target.value)}
                      className="w-full h-7.5 px-2 rounded-lg bg-white dark:bg-slate-900 border border-indigo-200 dark:border-indigo-700 text-xs font-mono font-black text-right outline-none focus:border-indigo-500"
                    />
                  </div>
                </div>
              );
            })}
          </div>
        )}

        <div className="flex items-center justify-between pt-2 border-t border-slate-100 dark:border-slate-800">
          <span className="text-xs font-bold text-slate-500">
            ເລືອກແລ້ວ {selectedStockIds.size} ລາຍການ
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setShowImportStockModal(false)}
              className={secondaryBtn}
            >
              ຍົກເລີກ
            </button>
            <button
              type="button"
              disabled={importingStock || selectedStockIds.size === 0}
              onClick={handleConfirmImportStock}
              className={primaryBtn}
            >
              {importingStock ? 'ກຳລັງດຶງ...' : `ດຶງເຂົ້າ (${selectedStockIds.size})`}
            </button>
          </div>
        </div>
      </BaseModal>

      {/* ═══════════════════════════════════════════════════════════════════ */}
      {/* MODAL: ADD / EDIT AGENT PRODUCT                                     */}
      {/* ═══════════════════════════════════════════════════════════════════ */}
      <BaseModal
        isOpen={showProductModal}
        onClose={() => setShowProductModal(false)}
        title={editingProduct ? 'ແກ້ໄຂສິນຄ້າຕົວແທນ' : 'ເພີ່ມສິນຄ້າຕົວແທນ'}
        maxWidth="max-w-lg"
        width="w-[95vw] sm:w-full"
        maxHeight="max-h-[90vh]"
        bodyClassName="p-4 bg-white dark:bg-slate-900"
      >
        <form onSubmit={handleSaveProduct} className="space-y-3">
          <div>
            <label className={lbl}>ຮູບສິນຄ້າ</label>
            <div className="flex items-center gap-2 flex-wrap">
              {prodImages.map((url, idx) => (
                <div
                  key={`${url}-${idx}`}
                  className="relative w-16 h-16 rounded-xl overflow-hidden border border-slate-200 dark:border-slate-700 shrink-0"
                >
                  <img src={url} alt="" className="w-full h-full object-cover" />
                  <button
                    type="button"
                    onClick={() => setProdImages((prev) => prev.filter((_, i) => i !== idx))}
                    className="absolute top-0.5 right-0.5 w-4.5 h-4.5 rounded-full bg-black/70 text-white flex items-center justify-center cursor-pointer"
                  >
                    <X className="w-3 h-3" />
                  </button>
                </div>
              ))}
              <label className="w-16 h-16 rounded-xl border-2 border-dashed border-violet-300 dark:border-violet-700 bg-violet-50/50 dark:bg-violet-950/30 flex flex-col items-center justify-center text-violet-600 dark:text-violet-400 cursor-pointer hover:bg-violet-50 shrink-0">
                {uploadingProdImg ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <>
                    <Camera className="w-4 h-4" />
                    <span className="text-[9.5px] font-extrabold mt-0.5">ເພີ່ມຮູບ</span>
                  </>
                )}
                <input
                  type="file"
                  multiple
                  accept="image/*"
                  className="hidden"
                  onChange={handleUploadProductImages}
                  disabled={uploadingProdImg}
                />
              </label>
            </div>
          </div>

          <div>
            <label className={lbl}>ຊື່ສິນຄ້າ *</label>
            <input
              type="text"
              required
              value={prodName}
              onChange={(e) => setProdName(e.target.value)}
              placeholder="ຊື່ສິນຄ້າ..."
              className={inputCls}
            />
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
            <div>
              <label className={lbl}>ໝວດໝູ່</label>
              <select
                value={prodCategory}
                onChange={(e) => setProdCategory(e.target.value)}
                className={inputCls}
              >
                {AGENT_PRODUCT_CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className={lbl}>ສະຖານະ</label>
              <select
                value={prodStatus}
                onChange={(e) => setProdStatus(e.target.value as AgentProductStatus)}
                className={inputCls}
              >
                <option value="in_stock">ພ້ອມສົ່ງ</option>
                <option value="preorder">ພຣີອໍເດີ</option>
                <option value="out_of_stock">ໝົດຊົ່ວຄາວ</option>
              </select>
            </div>
            <div className="col-span-2 sm:col-span-1">
              <label className={lbl}>ໝາຍເຫດສະຕັອກ</label>
              <input
                type="text"
                value={prodStockNote}
                onChange={(e) => setProdStockNote(e.target.value)}
                placeholder="ເຊັ່ນ: ພຣີ 7 ມື້"
                className={inputCls}
              />
            </div>
          </div>

          <div className="rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200/80 dark:border-slate-700/70 p-3 space-y-2.5">
            <div className="grid grid-cols-3 gap-2">
              <div>
                <label className="block text-[10.5px] font-extrabold text-amber-700 dark:text-amber-400 mb-1">
                  🔒 ຕົ້ນທຶນຮ້ານ (₭)
                </label>
                <input
                  type="text"
                  inputMode="numeric"
                  value={formatMoneyInput(prodShopCost)}
                  onChange={(e) => setProdShopCost(parseMoneyInputStr(e.target.value))}
                  placeholder="0"
                  className={inputCls + ' font-mono font-bold bg-white dark:bg-slate-900'}
                />
              </div>

              <div>
                <label className="block text-[10.5px] font-extrabold text-indigo-700 dark:text-indigo-300 mb-1">
                  🏷️ ລາຄາສົ່ງ (₭) *
                </label>
                <input
                  type="text"
                  inputMode="numeric"
                  required
                  value={formatMoneyInput(prodWholesalePrice)}
                  onChange={(e) => setProdWholesalePrice(parseMoneyInputStr(e.target.value))}
                  placeholder="0"
                  className={inputCls + ' font-mono font-black bg-white dark:bg-slate-900'}
                />
              </div>

              <div>
                <label className="block text-[10.5px] font-bold text-slate-500 mb-1">
                  ແນະນຳຂາຍ (₭)
                </label>
                <input
                  type="text"
                  inputMode="numeric"
                  value={formatMoneyInput(prodRetailPrice)}
                  onChange={(e) => setProdRetailPrice(parseMoneyInputStr(e.target.value))}
                  placeholder="ບໍ່ບັງຄັບ"
                  className={inputCls + ' font-mono bg-white dark:bg-slate-900'}
                />
              </div>
            </div>

            {(Number(prodWholesalePrice) > 0 || Number(prodShopCost) > 0) && (() => {
              const shopMargin = (Number(prodWholesalePrice) || 0) - (Number(prodShopCost) || 0);
              return (
                <div className="flex items-center justify-between text-xs font-bold pt-1 border-t border-slate-200/70 dark:border-slate-700">
                  <span className="text-slate-500">ກຳໄລຮ້ານ / ຊິ້ນ:</span>
                  <span
                    className={`font-mono font-black ${
                      shopMargin >= 0 ? 'text-emerald-600' : 'text-rose-600'
                    }`}
                  >
                    {shopMargin >= 0 ? '+' : ''}
                    {fmtKip(shopMargin)} ₭
                  </span>
                </div>
              );
            })()}
          </div>

          <div>
            <label className={lbl}>ຕົວເລືອກ (ສີ / ໄຊສ໌)</label>
            <input
              type="text"
              value={prodVariants}
              onChange={(e) => setProdVariants(e.target.value)}
              placeholder="ສີດຳ, ສີຂາວ / S, M, L"
              className={inputCls}
            />
          </div>

          <div>
            <label className={lbl}>ລາຍລະອຽດສິນຄ້າ (ໃຫ້ຕົວແທນກັອບໂພສ)</label>
            <textarea
              rows={2}
              value={prodDescription}
              onChange={(e) => setProdDescription(e.target.value)}
              placeholder="ລາຍລະອຽດສິນຄ້າ..."
              className="w-full bg-slate-50/90 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 rounded-xl p-2.5 text-xs sm:text-sm outline-none focus:border-violet-500"
            />
          </div>

          <label className="flex items-center justify-between p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/60 cursor-pointer">
            <span className="text-xs font-extrabold text-slate-700 dark:text-slate-200">
              ສະແດງໃນໜ້າຕົວແທນ
            </span>
            <input
              type="checkbox"
              checked={prodIsActive}
              onChange={(e) => setProdIsActive(e.target.checked)}
              className="w-4 h-4 accent-violet-600"
            />
          </label>

          <div className="flex justify-end gap-2 pt-1">
            <button type="button" onClick={() => setShowProductModal(false)} className={secondaryBtn}>
              ຍົກເລີກ
            </button>
            <button
              type="submit"
              disabled={savingProduct || uploadingProdImg}
              className={primaryBtn}
            >
              {savingProduct ? 'ກຳລັງບັນທຶກ...' : 'ບັນທຶກ'}
            </button>
          </div>
        </form>
      </BaseModal>

      {/* ═══════════════════════════════════════════════════════════════════ */}
      {/* MODAL: ADD / EDIT AGENT                                             */}
      {/* ═══════════════════════════════════════════════════════════════════ */}
      <BaseModal
        isOpen={showAgentModal}
        onClose={() => setShowAgentModal(false)}
        title={editingAgent ? `ແກ້ໄຂຕົວແທນ (${editingAgent.code})` : 'ເພີ່ມຕົວແທນໃໝ່'}
        maxWidth="max-w-lg"
        width="w-[95vw] sm:w-full"
        maxHeight="max-h-[90vh]"
        bodyClassName="p-4 bg-white dark:bg-slate-900"
      >
        <form onSubmit={handleSaveAgent} className="space-y-3">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <div>
              <label className={lbl}>ຊື່ຕົວແທນ *</label>
              <input
                type="text"
                required
                value={formName}
                onChange={(e) => setFormName(e.target.value)}
                placeholder="ເຊັ່ນ: ນາງ ມະນີ"
                className={inputCls}
              />
            </div>
            <div>
              <label className={lbl}>ເບີໂທເຂົ້າລະບົບ *</label>
              <input
                type="tel"
                required
                value={formPhone}
                onChange={(e) => setFormPhone(e.target.value)}
                placeholder="20XXXXXXXX"
                className={inputCls + ' font-mono'}
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            <div>
              <label className={lbl}>
                <KeyRound className="w-3 h-3 inline mr-1" />
                {editingAgent ? 'PIN ໃໝ່ (ວ່າງ=ຄືເກົ່າ)' : 'ລະຫັດ PIN (4-6 ໂຕ)'}
              </label>
              <input
                type="text"
                inputMode="numeric"
                maxLength={6}
                value={formPin}
                onChange={(e) => setFormPin(e.target.value.replace(/\D/g, ''))}
                placeholder="1234"
                className={inputCls + ' font-mono tracking-widest'}
              />
            </div>
            <div>
              <label className={lbl}>% ຄອມ (ວ່າງ={settings.generalRate}%)</label>
              <input
                type="number"
                min={0}
                max={80}
                step="0.5"
                value={formCustomRate}
                onChange={(e) => setFormCustomRate(e.target.value)}
                placeholder={`${settings.generalRate}%`}
                className={inputCls + ' font-mono'}
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2.5 pt-2 border-t border-slate-100 dark:border-slate-800">
            <div>
              <label className={lbl}>ຊື່ຜູ້ຝາກ</label>
              <input
                type="text"
                value={formSenderName}
                onChange={(e) => setFormSenderName(e.target.value)}
                placeholder="ຊື່ຮ້ານຕົວແທນ"
                className={inputCls}
              />
            </div>
            <div>
              <label className={lbl}>ເບີຜູ້ຝາກ</label>
              <input
                type="tel"
                value={formSenderPhone}
                onChange={(e) => setFormSenderPhone(e.target.value)}
                placeholder="20XXXXXXXX"
                className={inputCls + ' font-mono'}
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            <div>
              <label className={lbl}>ທະນາຄານ</label>
              <input
                type="text"
                value={formBankName}
                onChange={(e) => setFormBankName(e.target.value)}
                placeholder="BCEL One"
                className={inputCls}
              />
            </div>
            <div>
              <label className={lbl}>ເລກບັນຊີ</label>
              <input
                type="text"
                value={formBankAccount}
                onChange={(e) => setFormBankAccount(e.target.value)}
                placeholder="160-12-00-XXXXXX"
                className={inputCls + ' font-mono'}
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            <div>
              <label className={lbl}>ສະຖານະ</label>
              <select
                value={formStatus}
                onChange={(e) => setFormStatus(e.target.value as AgentStatus)}
                className={inputCls}
              >
                <option value="active">ໃຊ້ງານປົກກະຕິ</option>
                <option value="pending">ລໍອະນຸມັດ</option>
                <option value="suspended">ລະງັບຊົ່ວຄາວ</option>
              </select>
            </div>
            <div>
              <label className={lbl}>ລິ້ງເຟສບຸກ / ຕິກຕັອກ</label>
              <input
                type="text"
                value={formSocialLink}
                onChange={(e) => setFormSocialLink(e.target.value)}
                placeholder="fb.com/..."
                className={inputCls}
              />
            </div>
          </div>

          <div>
            <label className={lbl}>ໝາຍເຫດ</label>
            <input
              type="text"
              value={formNotes}
              onChange={(e) => setFormNotes(e.target.value)}
              placeholder="ບັນທຶກເພີ່ມເຕີມ..."
              className={inputCls}
            />
          </div>

          <div className="flex items-center justify-end gap-2 pt-1">
            <button type="button" onClick={() => setShowAgentModal(false)} className={secondaryBtn}>
              ຍົກເລີກ
            </button>
            <button type="submit" disabled={savingAgent} className={primaryBtn}>
              {savingAgent ? 'ກຳລັງບັນທຶກ...' : 'ບັນທຶກ'}
            </button>
          </div>
        </form>
      </BaseModal>

      {/* ═══════════════════════════════════════════════════════════════════ */}
      {/* MODAL: AGENT DETAIL + ORDER HISTORY                                 */}
      {/* ═══════════════════════════════════════════════════════════════════ */}
      {selectedAgent && (
        <BaseModal
          isOpen={Boolean(selectedAgent)}
          onClose={() => setSelectedAgentId(null)}
          title={
            <div className="flex items-center gap-2 min-w-0">
              <span className="font-black truncate">{selectedAgent.agentName}</span>
              <span className="text-xs font-mono font-bold px-2 py-0.5 rounded-md bg-indigo-50 text-indigo-700">
                {selectedAgent.code}
              </span>
            </div>
          }
          maxWidth="max-w-2xl"
          width="w-[96vw] sm:w-full"
          maxHeight="max-h-[90vh]"
          bodyClassName="p-3.5 sm:p-4 bg-slate-50/80 dark:bg-slate-950 space-y-3"
        >
          {(() => {
            const fin = financialByAgentId.get(selectedAgent.id)!;
            const waUrl = getWhatsAppUrl(
              selectedAgent.phone,
              buildAgentWelcomeText(selectedAgent)
            );

            const agentOrders = orders
              .filter((o) => String(o.agent_id || '') === selectedAgent.id)
              .filter((o) => {
                if (!filterMonth) return true;
                const d = (o.order_date || o.created_at || '').slice(0, 7);
                return d === filterMonth;
              });

            return (
              <>
                <div className="bg-white dark:bg-slate-900 rounded-2xl p-3.5 border border-slate-200/80 dark:border-slate-800 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="space-y-0.5 text-xs text-slate-600 dark:text-slate-300">
                      <p>
                        📞 <strong className="font-mono">{formatPhoneWithZero(selectedAgent.phone)}</strong> · ຄອມ{' '}
                        <strong>{selectedAgent.effectiveRate}%</strong>
                      </p>
                      <p>
                        📦 ຜູ້ຝາກ: <strong>{selectedAgent.senderName}</strong> (
                        {formatPhoneWithZero(selectedAgent.senderPhone)})
                      </p>
                      {(selectedAgent.bankName || selectedAgent.bankAccount) && (
                        <p className="flex items-center gap-1.5 flex-wrap">
                          <span>
                            🏦 <strong>{selectedAgent.bankName}</strong>{' '}
                            <span className="font-mono">{selectedAgent.bankAccount}</span>
                          </span>
                          {selectedAgent.bankAccount && (
                            <button
                              type="button"
                              onClick={() => handleCopyBankAccount(selectedAgent.bankAccount)}
                              className="px-1.5 py-0.2 rounded bg-slate-100 dark:bg-slate-800 text-[10px] font-bold text-indigo-600 cursor-pointer"
                            >
                              ກັອບ
                            </button>
                          )}
                        </p>
                      )}
                    </div>

                    <div className="flex flex-wrap gap-1.5">
                      <button
                        type="button"
                        onClick={() => handleCopyAgentInfo(selectedAgent)}
                        className="h-8 px-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 text-slate-700 dark:text-slate-200 text-xs font-bold inline-flex items-center gap-1 cursor-pointer"
                      >
                        <Copy className="w-3.5 h-3.5" />
                        <span>ກັອບຂໍ້ມູນ</span>
                      </button>
                      {waUrl !== '#' && (
                        <a
                          href={waUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="h-8 px-2.5 rounded-xl bg-emerald-50 hover:bg-emerald-100 text-emerald-700 text-xs font-bold inline-flex items-center gap-1"
                        >
                          <MessageCircle className="w-3.5 h-3.5" />
                          <span>WhatsApp</span>
                        </a>
                      )}
                      {onCreateOrder && (
                        <button
                          type="button"
                          onClick={() => {
                            const id = selectedAgent.id;
                            setSelectedAgentId(null);
                            onCreateOrder(id);
                          }}
                          className="h-8 px-3 rounded-xl bg-violet-600 hover:bg-violet-700 text-white text-xs font-extrabold cursor-pointer"
                        >
                          + ສ້າງອໍເດີ
                        </button>
                      )}
                      {fin.availableCommission > 0 && (
                        <button
                          type="button"
                          onClick={() => {
                            setSettleSlipUrl('');
                            setSettleNote('');
                            setSettleModal({
                              mode: 'direct',
                              agent: selectedAgent,
                              amount: fin.availableCommission,
                              orderIds: fin.availableOrderIds,
                            });
                          }}
                          className="h-8 px-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-extrabold cursor-pointer"
                        >
                          ຈ່າຍ {fmtKip(fin.availableCommission)} ₭
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => openEditModal(selectedAgent)}
                        className="h-8 px-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 text-slate-700 dark:text-slate-200 text-xs font-bold cursor-pointer"
                      >
                        ແກ້ໄຂ
                      </button>
                    </div>
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5 pt-2 border-t border-slate-100 dark:border-slate-800">
                    <div className="p-2 rounded-xl bg-slate-50 dark:bg-slate-800/60">
                      <p className="text-[10px] font-bold text-slate-400">ຍອດຂາຍ</p>
                      <p className="text-xs sm:text-sm font-black font-mono text-slate-900 dark:text-white">
                        {fmtKip(fin.totalSales)} ₭
                      </p>
                    </div>
                    <div className="p-2 rounded-xl bg-amber-50/80 dark:bg-amber-950/30">
                      <p className="text-[10px] font-bold text-amber-700 dark:text-amber-400">ລໍປິດຍອດ</p>
                      <p className="text-xs sm:text-sm font-black font-mono text-amber-700 dark:text-amber-300">
                        {fmtKip(fin.pendingCommission)} ₭
                      </p>
                    </div>
                    <div className="p-2 rounded-xl bg-emerald-50/80 dark:bg-emerald-950/30">
                      <p className="text-[10px] font-bold text-emerald-700 dark:text-emerald-400">ພ້ອມຈ່າຍ</p>
                      <p className="text-xs sm:text-sm font-black font-mono text-emerald-700 dark:text-emerald-300">
                        {fmtKip(fin.availableCommission + fin.requestedCommission)} ₭
                      </p>
                    </div>
                    <div className="p-2 rounded-xl bg-violet-50/80 dark:bg-violet-950/30">
                      <p className="text-[10px] font-bold text-violet-700 dark:text-violet-400">ຈ່າຍແລ້ວ</p>
                      <p className="text-xs sm:text-sm font-black font-mono text-violet-700 dark:text-violet-300">
                        {fmtKip(fin.paidCommission)} ₭
                      </p>
                    </div>
                  </div>
                </div>

                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <h4 className="text-xs font-black text-slate-800 dark:text-white">
                      📦 ປະຫວັດອໍເດີ ({agentOrders.length} ບິນ)
                    </h4>
                    <input
                      type="month"
                      value={filterMonth}
                      onChange={(e) => setFilterMonth(e.target.value)}
                      className="h-7.5 px-2 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs font-bold"
                    />
                  </div>

                  {agentOrders.length === 0 ? (
                    <div className="bg-white dark:bg-slate-900 rounded-2xl p-6 text-center text-xs text-slate-400 border border-slate-200/70 dark:border-slate-800">
                      ຍັງບໍ່ມີອໍເດີ
                    </div>
                  ) : (
                    agentOrders.map((ord) => {
                      const rawInfo = getOrderCommissionInfo(
                        ord,
                        selectedAgent,
                        settings,
                        requestedOrderIdsGlobal
                      );
                      const effectiveStatus: CommissionLifecycle =
                        rawInfo.status !== 'cancelled' && paidOrderIdsGlobal.has(String(ord.id))
                          ? 'paid'
                          : rawInfo.status;
                      const cBadge = COMM_BADGE[effectiveStatus];

                      return (
                        <div
                          key={ord.id}
                          className="bg-white dark:bg-slate-900 rounded-2xl p-3 border border-slate-200/80 dark:border-slate-800 space-y-2"
                        >
                          <div className="flex flex-wrap items-center justify-between gap-1.5">
                            <div className="flex items-center gap-1.5 min-w-0">
                              <span className="text-[11px] font-mono font-black text-indigo-600">
                                #{String(ord.id).slice(-6).toUpperCase()}
                              </span>
                              <span className="text-xs font-extrabold text-slate-900 dark:text-white truncate">
                                {ord.customer_name || 'ລູກຄ້າທົ່ວໄປ'}
                              </span>
                              <span className="text-[10.5px] text-slate-400 font-mono">
                                {ord.order_date || (ord.created_at || '').slice(0, 10)}
                              </span>
                            </div>
                            <div className="flex flex-wrap items-center gap-1.5 min-w-0 max-w-full">
                              <button
                                type="button"
                                onClick={() => setStatusModal(ord.id)}
                                className="cursor-pointer min-w-0 max-w-full"
                              >
                                <StatusBadge status={ord.status || 'ຮັບອໍເດີແລ້ວ'} />
                              </button>
                              {onEdit && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setSelectedAgentId(null);
                                    onEdit(ord.id);
                                  }}
                                  className="px-2 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 text-[10.5px] font-bold text-slate-700 dark:text-slate-200 cursor-pointer"
                                >
                                  ແກ້ໄຂ
                                </button>
                              )}
                            </div>
                          </div>

                          <div className="space-y-1">
                            {(ord.items || []).map((it: any, iIdx: number) => (
                              <div
                                key={iIdx}
                                className="flex flex-wrap items-center justify-between gap-2 text-xs bg-slate-50 dark:bg-slate-800/50 px-2.5 py-1.5 rounded-xl min-w-0"
                              >
                                <div className="flex items-center gap-2 flex-1 min-w-[140px]">
                                  {it.imageUrl || it.image_url ? (
                                    <img
                                      src={it.imageUrl || it.image_url}
                                      alt=""
                                      onClick={() => {
                                        setGalleryImages([
                                          { url: it.imageUrl || it.image_url, title: it.name },
                                        ]);
                                        setGalleryIndex(0);
                                      }}
                                      className="w-8 h-8 rounded-lg object-cover shrink-0 cursor-pointer border border-slate-200"
                                    />
                                  ) : (
                                    <div className="w-8 h-8 rounded-lg bg-slate-200/70 dark:bg-slate-700 flex items-center justify-center shrink-0 text-slate-400">
                                      <ImageIcon className="w-3.5 h-3.5" />
                                    </div>
                                  )}
                                  <div className="min-w-0">
                                    <p className="font-bold text-slate-800 dark:text-slate-100 truncate">
                                      {it.name} ×{it.qty || 1}
                                    </p>
                                    <p className="text-[10.5px] text-slate-500 font-mono">
                                      {fmtKip(
                                        Number(it.price || 0) * Math.max(1, Number(it.qty || 1))
                                      )}{' '}
                                      ₭
                                    </p>
                                  </div>
                                </div>
                                <div className="shrink-0">
                                  <InlineCostInput
                                    orderId={ord.id}
                                    value={Number(it.cost || 0)}
                                    onSave={(_id, val) => saveItemCost(ord.id, iIdx, val)}
                                  />
                                </div>
                              </div>
                            ))}
                          </div>

                          <div className="flex flex-wrap items-center justify-between gap-1.5 pt-1.5 border-t border-slate-100 dark:border-slate-800 text-xs">
                            <span className="font-bold text-slate-500">
                              ຍອດຂາຍ:{' '}
                              <strong className="font-mono text-slate-900 dark:text-white">
                                {fmtKip(rawInfo.salesTotal)} ₭
                              </strong>
                            </span>
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span
                                className={`px-2 py-0.5 rounded-full text-[10px] font-extrabold border ${cBadge.cls}`}
                              >
                                {cBadge.label}
                              </span>
                              <span className="font-mono font-black text-emerald-600 dark:text-emerald-400">
                                +{fmtKip(rawInfo.amount)} ₭
                              </span>
                            </div>
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>
              </>
            );
          })()}
        </BaseModal>
      )}

      {/* ═══════════════════════════════════════════════════════════════════ */}
      {/* MODAL: CONFIRM PAYOUT + UPLOAD SLIP + WALLET SYNC                   */}
      {/* ═══════════════════════════════════════════════════════════════════ */}
      {settleModal && (
        <BaseModal
          isOpen={Boolean(settleModal)}
          onClose={() => setSettleModal(null)}
          title="💸 ຢືນຢັນໂອນຈ່າຍຄອມມິຊຊັນ"
          maxWidth="max-w-md"
          width="w-[94vw] sm:w-full"
          bodyClassName="p-4 bg-white dark:bg-slate-900 space-y-3.5"
        >
          {(() => {
            const bankName = settleModal.payout?.bankName || settleModal.agent?.bankName || '-';
            const bankAcc = settleModal.payout?.bankAccount || settleModal.agent?.bankAccount || '';
            return (
              <div className="p-3 rounded-2xl bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800/50 space-y-1">
                <p className="text-xs font-bold text-emerald-800 dark:text-emerald-300">
                  ໂອນໃຫ້: {settleModal.payout?.agentName || settleModal.agent?.agentName}
                </p>
                <p className="text-xl font-black font-mono text-emerald-700 dark:text-emerald-300">
                  {fmtKip(settleModal.amount)} ₭
                </p>
                <div className="flex items-center justify-between gap-2 pt-0.5 text-[11px] text-emerald-700 dark:text-emerald-400">
                  <span>
                    {settleModal.orderIds.length} ບິນ · 🏦 {bankName} {bankAcc}
                  </span>
                  {bankAcc && (
                    <button
                      type="button"
                      onClick={() => handleCopyBankAccount(bankAcc)}
                      className="px-2 py-0.5 rounded-lg bg-white dark:bg-slate-900 border border-emerald-200 text-[10.5px] font-extrabold text-emerald-700 cursor-pointer shrink-0"
                    >
                      ກັອບເລກບັນຊີ
                    </button>
                  )}
                </div>
              </div>
            );
          })()}

          <div>
            <label className={lbl}>ຮູບສະລິບໂອນເງິນ</label>
            <div className="flex items-center gap-2.5">
              <label className="h-9 px-3 rounded-xl bg-indigo-50 hover:bg-indigo-100 text-indigo-700 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer border border-indigo-200">
                <Camera className="w-3.5 h-3.5" />
                <span>{uploadingSlip ? 'ກຳລັງອັບໂຫຼດ...' : 'ແນບສະລິບ'}</span>
                <input
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={handleUploadSlip}
                  disabled={uploadingSlip}
                />
              </label>
              {settleSlipUrl && (
                <img
                  src={settleSlipUrl}
                  alt="slip"
                  className="w-10 h-10 rounded-xl object-cover border border-slate-200"
                />
              )}
            </div>
          </div>

          <div>
            <label className={lbl}>ໝາຍເຫດ</label>
            <input
              type="text"
              value={settleNote}
              onChange={(e) => setSettleNote(e.target.value)}
              placeholder="ເຊັ່ນ: ໂອນຜ່ານ BCEL One"
              className={inputCls}
            />
          </div>

          <label className="flex items-center justify-between gap-2 p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/60 cursor-pointer">
            <span className="text-xs font-bold text-slate-700 dark:text-slate-200">
              ບັນທຶກລາຍຈ່າຍເຂົ້າກະເປົາຮ້ານອັດຕະໂນມັດ
            </span>
            <input
              type="checkbox"
              checked={recordWalletExpense}
              onChange={(e) => setRecordWalletExpense(e.target.checked)}
              className="w-4 h-4 accent-emerald-600 cursor-pointer"
            />
          </label>

          <div className="flex justify-end gap-2 pt-1">
            <button type="button" onClick={() => setSettleModal(null)} className={secondaryBtn}>
              ຍົກເລີກ
            </button>
            <button
              type="button"
              disabled={processingPayout || uploadingSlip}
              onClick={handleConfirmPayout}
              className="h-9 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-extrabold cursor-pointer disabled:opacity-50"
            >
              {processingPayout ? 'ກຳລັງບັນທຶກ...' : 'ຢືນຢັນໂອນແລ້ວ'}
            </button>
          </div>
        </BaseModal>
      )}

      {/* Confirm Delete Agent */}
      {confirmDeleteId && (
        <BaseModal
          isOpen={Boolean(confirmDeleteId)}
          onClose={() => setConfirmDeleteId(null)}
          title="ລຶບຕົວແທນ"
          maxWidth="max-w-sm"
          bodyClassName="p-4 bg-white dark:bg-slate-900 space-y-3.5"
        >
          <div className="flex items-start gap-2.5 text-xs sm:text-sm text-slate-600 dark:text-slate-300">
            <AlertTriangle className="w-5 h-5 text-rose-500 shrink-0" />
            <p>ຕ້ອງການລຶບຕົວແທນຄົນນີ້ອອກຈາກລະບົບແທ້ບໍ?</p>
          </div>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setConfirmDeleteId(null)} className={secondaryBtn}>
              ຍົກເລີກ
            </button>
            <button
              type="button"
              disabled={Boolean(deletingId)}
              onClick={() => handleDeleteAgent(confirmDeleteId)}
              className="h-9 px-4 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-extrabold cursor-pointer"
            >
              ລຶບເລີຍ
            </button>
          </div>
        </BaseModal>
      )}

      {/* Confirm Delete Product */}
      {confirmDeleteProdId && (
        <BaseModal
          isOpen={Boolean(confirmDeleteProdId)}
          onClose={() => setConfirmDeleteProdId(null)}
          title="ລຶບສິນຄ້າ"
          maxWidth="max-w-sm"
          bodyClassName="p-4 bg-white dark:bg-slate-900 space-y-3.5"
        >
          <div className="flex items-start gap-2.5 text-xs sm:text-sm text-slate-600 dark:text-slate-300">
            <AlertTriangle className="w-5 h-5 text-rose-500 shrink-0" />
            <p>ຕ້ອງການລຶບສິນຄ້າລາຍການນີ້ອອກຈາກໜ້າຕົວແທນແທ້ບໍ?</p>
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setConfirmDeleteProdId(null)}
              className={secondaryBtn}
            >
              ຍົກເລີກ
            </button>
            <button
              type="button"
              onClick={() => handleDeleteProduct(confirmDeleteProdId)}
              className="h-9 px-4 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-extrabold cursor-pointer"
            >
              ລຶບເລີຍ
            </button>
          </div>
        </BaseModal>
      )}

      {/* Order Status Modal */}
      {statusModal && (
        <StatusModal
          current={orders.find((o) => o.id === statusModal)?.status || STATUS_META[0].value}
          onSelect={(newStatus) => updateOrderStatus(statusModal, newStatus)}
          onClose={() => setStatusModal(null)}
        />
      )}

      {/* Image Gallery */}
      <ImageGalleryModal
        isOpen={galleryImages.length > 0}
        images={galleryImages}
        initialIndex={galleryIndex}
        onClose={() => setGalleryImages([])}
      />
    </div>
  );
}
