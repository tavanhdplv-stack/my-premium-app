'use client';

import React, { Suspense, useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { supabase, syncSupabaseRealtimeAuth } from '@/app/lib/supabase';
import { isNamfonAlias } from '@/app/lib/shopFilter';
import { normalizeLaoPhone } from '@/app/lib/phoneUtils';
import { fetchWithTimeout } from '@/app/lib/fetchWithTimeout';
import { getAgentSessionJwt, setAgentSessionJwt } from '@/app/lib/sessionToken';
import { uploadImageDirect, getItemImageUrl } from '@/app/lib/uploadImage';
import { copyToClipboard } from '@/app/lib/clipboard';
import { ResilientImage } from '@/app/components/ResilientImage';
import {
  LAO_DISTRICTS,
  LAO_PROVINCES,
  SHIPPING_CARRIERS,
} from '@/app/storefront/storeData';
import {
  AGENT_SESSION_KEY,
  AGENT_SESSION_TTL,
  AgentPayoutRequest,
  AgentProfile,
  AgentSystemSettings,
  CommissionMode,
  DEFAULT_AGENT_SETTINGS,
  OrderAgentMeta,
  PublicAgentCatalogProduct,
  computeAgentFinancialSummary,
  formatMoneyInput,
  getAgentProductWholesalePrice,
  getOrderCommissionInfo,
  parseAgentRow,
  parseMoneyInput,
  parseMoneyInputStr,
  sanitizeAgentProductForPortal,
  setOrderAgentMetaInNotes,
} from '@/app/lib/agentUtils';

const AUTH_SESSION_ENDPOINT = (() => {
  const base = (process.env.NEXT_PUBLIC_SUPABASE_URL || '').trim().replace(/\/+$/, '');
  return base ? `${base}/functions/v1/auth-session` : '';
})();
const SUPABASE_ANON_KEY = (process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || '').trim();

async function callAgentAuthSession<T = any>(
  action: string,
  payload: Record<string, unknown> = {},
  tokenOverride?: string | null
): Promise<{ ok: boolean; data?: T; error?: string }> {
  if (!AUTH_SESSION_ENDPOINT || !SUPABASE_ANON_KEY) {
    return { ok: false, error: 'ບໍ່ສາມາດເຊື່ອມຕໍ່ເຊີບເວີໄດ້' };
  }
  const bearer = tokenOverride || getAgentSessionJwt() || SUPABASE_ANON_KEY;
  try {
    const res = await fetchWithTimeout(
      AUTH_SESSION_ENDPOINT,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          apikey: SUPABASE_ANON_KEY,
          Authorization: `Bearer ${bearer}`,
        },
        body: JSON.stringify({ action, ...payload }),
      },
      10_000
    );
    const data = await res.json().catch(() => null);
    if (res.ok && data?.ok) {
      return { ok: true, data: data as T };
    }
    return { ok: false, error: data?.error || `HTTP ${res.status}` };
  } catch {
    return { ok: false, error: 'ເຊື່ອມຕໍ່ເຊີບເວີບໍ່ສຳເລັດ ກະລຸນາລອງໃໝ່' };
  }
}
import {
  Banknote,
  Camera,
  Check,
  CheckCircle2,
  ClipboardCopy,
  Clock,
  Download,
  Handshake,
  LayoutDashboard,
  LogOut,
  Package,
  Plus,
  Search,
  ShoppingBag,
  Trash2,
  Truck,
  UserPlus,
  Wallet,
  X,
} from 'lucide-react';

interface DraftOrderItem {
  id: string;
  catalogProductId?: string;
  wholesalePrice?: number;
  name: string;
  description: string;
  qty: number;
  price: number;
  imageUrl: string;
}

const COMM_BADGE_UI = {
  pending: {
    label: 'ລໍປິດຍອດ',
    cls: 'bg-amber-50 text-amber-700 border-amber-200',
  },
  available: {
    label: 'ຖອນໄດ້ແລ້ວ',
    cls: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  },
  requested: {
    label: 'ລໍແອັດມິນໂອນ',
    cls: 'bg-sky-50 text-sky-700 border-sky-200',
  },
  paid: {
    label: 'ໂອນແລ້ວ ✅',
    cls: 'bg-violet-50 text-violet-700 border-violet-200',
  },
  cancelled: {
    label: 'ຍົກເລີກ',
    cls: 'bg-slate-100 text-slate-500 border-slate-200',
  },
} as const;

function AgentPortalContent() {
  const searchParams = useSearchParams();
  const rawShop = (searchParams.get('shop') || 'namfon').trim().toLowerCase();
  const shopSlug = isNamfonAlias(rawShop) ? 'namfon' : rawShop || 'namfon';

  // Branding & Settings
  const [shopName, setShopName] = useState('ຮ້ານ ນໍ້າຝົນ');
  const [shopLogo, setShopLogo] = useState('');
  const [shopPhone, setShopPhone] = useState('');
  const [settings, setSettings] = useState<AgentSystemSettings>(DEFAULT_AGENT_SETTINGS);

  // Auth & Session
  const [booting, setBooting] = useState(true);
  const [agent, setAgent] = useState<AgentProfile | null>(null);
  const [authMode, setAuthMode] = useState<'login' | 'register'>('login');

  // Login form
  const [loginPhone, setLoginPhone] = useState('');
  const [loginPin, setLoginPin] = useState('');
  const [authLoading, setAuthLoading] = useState(false);
  const [authError, setAuthError] = useState('');
  const [authSuccess, setAuthSuccess] = useState('');

  // Register form
  const [regName, setRegName] = useState('');
  const [regPhone, setRegPhone] = useState('');
  const [regPin, setRegPin] = useState('');
  const [regSenderName, setRegSenderName] = useState('');
  const [regBankName, setRegBankName] = useState('BCEL One');
  const [regBankAccount, setRegBankAccount] = useState('');
  const [regSocial, setRegSocial] = useState('');

  // Main Portal Navigation
  const [tab, setTab] = useState<'dashboard' | 'catalog' | 'orders' | 'wallet'>('dashboard');
  const [ordersSubTab, setOrdersSubTab] = useState<'create' | 'list'>('list');

  // Data (strictly sanitized in UI state — shopCost is NEVER exposed in DOM)
  const [products, setProducts] = useState<PublicAgentCatalogProduct[]>([]);
  const catalogShopCostMapRef = useRef<Map<string, number>>(new Map());
  const [productsLoading, setProductsLoading] = useState(false);
  const [myOrders, setMyOrders] = useState<any[]>([]);
  const [payouts, setPayouts] = useState<AgentPayoutRequest[]>([]);
  const [toast, setToast] = useState<string | null>(null);

  // Catalog filter
  const [catSearch, setCatSearch] = useState('');
  const [selectedCat, setSelectedCat] = useState('ທັງໝົດ');
  const [copiedProdId, setCopiedProdId] = useState<string | null>(null);

  // Create Dropship Order state
  const [draftItems, setDraftItems] = useState<DraftOrderItem[]>([
    { id: String(Date.now()), name: '', description: '', qty: 1, price: 0, imageUrl: '' },
  ]);
  const [uploadingItemId, setUploadingItemId] = useState<string | null>(null);
  const [custName, setCustName] = useState('');
  const [custPhone, setCustPhone] = useState('');
  const [transport, setTransport] = useState<string>(SHIPPING_CARRIERS[0]?.name || 'ອານຸສິດ (Anousith)');
  const [province, setProvince] = useState('');
  const [district, setDistrict] = useState('');
  const [village, setVillage] = useState('');
  const [payMethod, setPayMethod] = useState<'COD' | 'ຈ່າຍແລ້ວ'>('COD');
  const [depositAmt, setDepositAmt] = useState('');
  const [commMode, setCommMode] = useState<CommissionMode>('percent');
  const [customCommAmt, setCustomCommAmt] = useState('');
  const [shipAsAgent, setShipAsAgent] = useState(true);
  const [submittingOrder, setSubmittingOrder] = useState(false);

  // Order list filter
  const [orderSearch, setOrderSearch] = useState('');

  // Wallet & Profile edit state
  const [editBankName, setEditBankName] = useState('');
  const [editBankAccount, setEditBankAccount] = useState('');
  const [editSenderName, setEditSenderName] = useState('');
  const [editSenderPhone, setEditSenderPhone] = useState('');
  const [savingProfile, setSavingProfile] = useState(false);
  const [requestingPayout, setRequestingPayout] = useState(false);
  const [slipPreview, setSlipPreview] = useState<string | null>(null);

  const showToast = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(null), 2600);
  };

  // ── Boot: Load Shop Branding, Settings, and Saved Agent Session ───────────
  useEffect(() => {
    let active = true;
    const init = async () => {
      try {
        const pubRes = await callAgentAuthSession<{
          ok: true;
          profile?: { shopName?: string; shopPhone?: string; shopLogo?: string };
          settings?: Partial<AgentSystemSettings> | null;
        }>('get_agent_public_config', { shopSlug }, SUPABASE_ANON_KEY);
        if (!active) return;

        const cfg: AgentSystemSettings = {
          ...DEFAULT_AGENT_SETTINGS,
          ...(pubRes.data?.settings || {}),
        };
        if (pubRes.data?.profile) {
          setShopName(pubRes.data.profile.shopName || 'ຮ້ານຄ້າ');
          setShopLogo(pubRes.data.profile.shopLogo || '');
          setShopPhone(pubRes.data.profile.shopPhone || '');
        }
        setSettings(cfg);
        setShipAsAgent(cfg.defaultShipAsAgent);

        if (typeof window !== 'undefined') {
          const existingJwt = getAgentSessionJwt();
          const raw = localStorage.getItem(AGENT_SESSION_KEY);
          if (existingJwt && raw) {
            const parsed = JSON.parse(raw);
            if (
              parsed?.agentId &&
              parsed?.shopSlug === shopSlug &&
              parsed?.expiresAt > Date.now()
            ) {
              const meRes = await callAgentAuthSession<{ ok: true; agent: any }>(
                'agent_me',
                {},
                existingJwt
              );
              if (meRes.ok && meRes.data?.agent && active) {
                syncSupabaseRealtimeAuth(existingJwt);
                const profile = parseAgentRow(meRes.data.agent, cfg);
                if (profile.status === 'active') {
                  setAgent(profile);
                  setEditBankName(profile.bankName);
                  setEditBankAccount(profile.bankAccount);
                  setEditSenderName(profile.senderName);
                  setEditSenderPhone(profile.senderPhone);
                } else {
                  localStorage.removeItem(AGENT_SESSION_KEY);
                  setAgentSessionJwt(null);
                }
              } else {
                localStorage.removeItem(AGENT_SESSION_KEY);
                setAgentSessionJwt(null);
              }
            }
          } else if (raw && !existingJwt) {
            localStorage.removeItem(AGENT_SESSION_KEY);
          }
        }
      } catch (err) {
        console.error('[AgentPortal] init error:', err);
      } finally {
        if (active) setBooting(false);
      }
    };
    init();
    return () => {
      active = false;
    };
  }, [shopSlug]);

  // ── Load Agent's Orders, Payouts, and Catalog once Logged In ──────────────
  const loadAgentWorkspace = async (currentAgent: AgentProfile) => {
    try {
      // Strictly select only non-sensitive columns (NEVER fetch total_cost / total_profit)
      const [{ data: ordRows }, { data: rpcPayouts }] = await Promise.all([
        supabase
          .from('orders')
          .select(
            'id, customer_name, phone, customer_phone, transport, village, district, province, order_date, status, payment_method, deposit, shipping_fee, total_sales, price, items, notes, agent_id, created_at'
          )
          .eq('agent_id', currentAgent.id)
          .order('created_at', { ascending: false }),
        supabase.rpc('get_agent_own_payouts'),
      ]);

      // Sanitize items so internal cost/_cost_by are stripped even from item objects
      const sanitizedOrders = (ordRows || []).map((o: any) => ({
        ...o,
        items: Array.isArray(o.items)
          ? o.items.map((it: any) => ({
              id: it.id,
              name: it.name,
              description: it.description || '',
              qty: Number(it.qty) || 1,
              price: Number(it.price) || 0,
              status: it.status || o.status,
              imageUrl: it.imageUrl || it.image_url || '',
              tracking_code: it.tracking_code || '',
            }))
          : [],
      }));

      setMyOrders(sanitizedOrders);
      const payoutList = Array.isArray(rpcPayouts) ? (rpcPayouts as AgentPayoutRequest[]) : [];
      setPayouts(payoutList.filter((p) => p.agentId === currentAgent.id));
    } catch (err) {
      console.error('[AgentPortal] loadAgentWorkspace error:', err);
    }
  };

  useEffect(() => {
    if (!agent) return;
    loadAgentWorkspace(agent);

    setProductsLoading(true);
    callAgentAuthSession<{ ok: true; products: PublicAgentCatalogProduct[] }>('agent_catalog')
      .then((res) => {
        const activeList = Array.isArray(res.data?.products) ? res.data.products : [];
        catalogShopCostMapRef.current = new Map<string, number>();
        setProducts(activeList.map((p) => sanitizeAgentProductForPortal(p)));
      })
      .catch(() => {})
      .finally(() => setProductsLoading(false));

    const ch = supabase
      .channel(`agent_portal_orders_${agent.id}`)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'orders', filter: `agent_id=eq.${agent.id}` },
        () => loadAgentWorkspace(agent)
      )
      .subscribe();
    return () => {
      supabase.removeChannel(ch);
    };
  }, [agent, shopSlug]);

  // ── Auth Handlers ─────────────────────────────────────────────────────────
  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError('');
    setAuthSuccess('');
    if (!loginPhone.trim() || !loginPin.trim()) {
      setAuthError('ກະລຸນາກອກເບີໂທ ແລະ ລະຫັດ PIN');
      return;
    }
    setAuthLoading(true);
    try {
      const res = await callAgentAuthSession<{ ok: true; token: string; agent: any }>(
        'login_agent',
        { phone: loginPhone.trim(), pin: loginPin.trim(), shopSlug },
        SUPABASE_ANON_KEY
      );
      if (!res.ok || !res.data?.token || !res.data?.agent) {
        setAuthError(res.error || '❌ ເຂົ້າສູ່ລະບົບບໍ່ສຳເລັດ');
        return;
      }

      setAgentSessionJwt(res.data.token);
      syncSupabaseRealtimeAuth(res.data.token);
      const found = parseAgentRow(res.data.agent, settings);
      if (typeof window !== 'undefined') {
        localStorage.setItem(
          AGENT_SESSION_KEY,
          JSON.stringify({
            agentId: found.id,
            shopSlug,
            expiresAt: Date.now() + AGENT_SESSION_TTL,
          })
        );
      }
      setAgent(found);
      setEditBankName(found.bankName);
      setEditBankAccount(found.bankAccount);
      setEditSenderName(found.senderName);
      setEditSenderPhone(found.senderPhone);
      setLoginPin('');
    } catch (err: any) {
      setAuthError(err?.message || 'ເກີດຂໍ້ຜິດພາດ ກະລຸນາລອງໃໝ່');
    } finally {
      setAuthLoading(false);
    }
  };

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError('');
    setAuthSuccess('');
    if (!regName.trim() || !regPhone.trim() || regPin.trim().length < 4) {
      setAuthError('ກະລຸນາກອກຊື່, ເບີໂທ ແລະ ລະຫັດ PIN 4-6 ຕົວເລກ');
      return;
    }
    setAuthLoading(true);
    try {
      const normalized = normalizeLaoPhone(regPhone.trim()) || regPhone.trim();
      const res = await callAgentAuthSession<{ ok: true; code: string }>(
        'register_agent',
        {
          shopSlug,
          agentName: regName.trim(),
          phone: normalized,
          pin: regPin.trim(),
          senderName: regSenderName.trim() || regName.trim(),
          bankName: regBankName.trim(),
          bankAccount: regBankAccount.trim(),
          socialLink: regSocial.trim(),
        },
        SUPABASE_ANON_KEY
      );
      if (!res.ok || !res.data?.code) {
        setAuthError(res.error || 'ສະໝັກບໍ່ສຳເລັດ ກະລຸນາລອງໃໝ່');
        return;
      }

      const code = res.data.code;
      setAuthSuccess(
        `✅ ສົ່ງໃບສະໝັກສຳເລັດ! ລະຫັດຕົວແທນຂອງທ່ານແມ່ນ ${code} — ກະລຸນາລໍຖ້າແອັດມິນອະນຸມັດແລ້ວເຂົ້າສູ່ລະບົບໄດ້ເລີຍ`
      );
      setRegName('');
      setRegPhone('');
      setRegPin('');
      setRegSenderName('');
      setRegBankAccount('');
      setRegSocial('');
      setAuthMode('login');
      setLoginPhone(normalized);
    } catch (err: any) {
      setAuthError(err?.message || 'ສະໝັກບໍ່ສຳເລັດ ກະລຸນາລອງໃໝ່');
    } finally {
      setAuthLoading(false);
    }
  };

  const handleLogout = () => {
    if (typeof window !== 'undefined') {
      localStorage.removeItem(AGENT_SESSION_KEY);
    }
    setAgentSessionJwt(null);
    syncSupabaseRealtimeAuth(null);
    setAgent(null);
    setMyOrders([]);
    setPayouts([]);
    setTab('dashboard');
  };

  // ── Financials ────────────────────────────────────────────────────────────
  const fin = useMemo(() => {
    if (!agent) return null;
    return computeAgentFinancialSummary(agent, myOrders, payouts, settings);
  }, [agent, myOrders, payouts, settings]);

  const requestedOrderIdsSet = useMemo(() => {
    const s = new Set<string>();
    payouts
      .filter((p) => p.status === 'requested')
      .forEach((p) => p.orderIds.forEach((id) => s.add(String(id))));
    return s;
  }, [payouts]);

  // ── Catalog Helpers ───────────────────────────────────────────────────────
  const categories = useMemo(() => {
    const set = new Set<string>(['ທັງໝົດ']);
    products.forEach((p) => {
      if (p.category) set.add(p.category);
    });
    return Array.from(set);
  }, [products]);

  const filteredProducts = useMemo(() => {
    const q = catSearch.trim().toLowerCase();
    return products.filter((p) => {
      if (selectedCat !== 'ທັງໝົດ' && p.category !== selectedCat) return false;
      if (!q) return true;
      return (
        (p.name || '').toLowerCase().includes(q) ||
        (p.description || '').toLowerCase().includes(q)
      );
    });
  }, [products, catSearch, selectedCat]);

  const handleCopyProductPost = (p: PublicAgentCatalogProduct) => {
    const text = [
      `✨ ${p.name}`,
      p.variants ? `🎨 ຕົວເລືອກ: ${p.variants}` : '',
      p.description ? p.description : '',
      p.retailPrice && p.retailPrice > 0
        ? `💰 ລາຄາ: ${Number(p.retailPrice).toLocaleString()} ₭`
        : '',
      `📦 ສົນໃຈສັ່ງຊື້ທັກແຊັດໄດ້ເລີຍເດີ້ 💗`,
    ]
      .filter(Boolean)
      .join('\n');
    copyToClipboard(text).then((ok) => {
      if (!ok) return;
      setCopiedProdId(p.id);
      setTimeout(() => setCopiedProdId(null), 1800);
      showToast('ກັອບປີ້ແຄັບຊັນໄປໂພສແລ້ວ! 📋');
    });
  };

  const handleOrderFromCatalog = (p: PublicAgentCatalogProduct) => {
    if (!agent || p.status === 'out_of_stock') return;
    const wholesale = getAgentProductWholesalePrice(p, agent.level, agent.effectiveRate);
    const initialSellPrice =
      p.retailPrice && p.retailPrice > 0 ? Number(p.retailPrice) : wholesale;

    const newItem: DraftOrderItem = {
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      catalogProductId: p.id,
      wholesalePrice: wholesale,
      name: p.name,
      description: p.variants || '',
      qty: 1,
      price: initialSellPrice,
      imageUrl: p.images?.[0] || '',
    };
    setDraftItems((prev) => {
      if (prev.length === 1 && !prev[0].name.trim() && prev[0].price === 0) {
        return [newItem];
      }
      return [...prev, newItem];
    });
    setTab('orders');
    setOrdersSubTab('create');
    showToast(`ເພີ່ມ "${p.name}" ແລ້ວ — ໃສ່ລາຄາຂາຍໃຫ້ລູກຄ້າໄດ້ເລີຍ`);
  };

  // ── Draft Order Helpers ───────────────────────────────────────────────────
  const handleItemPhotoUpload = async (itemId: string, file: File) => {
    setUploadingItemId(itemId);
    try {
      const url = await uploadImageDirect(file, shopSlug);
      setDraftItems((prev) =>
        prev.map((it) => (it.id === itemId ? { ...it, imageUrl: url } : it))
      );
      showToast('ອັບໂຫຼດຮູບສຳເລັດ ✅');
    } catch {
      showToast('ອັບໂຫຼດຮູບບໍ່ສຳເລັດ');
    } finally {
      setUploadingItemId(null);
    }
  };

  const draftTotalSales = useMemo(
    () =>
      draftItems.reduce(
        (s, it) => s + (Number(it.price || 0) * Math.max(1, Number(it.qty || 1))),
        0
      ),
    [draftItems]
  );

  const hasAllCatalogWholesale = useMemo(() => {
    const named = draftItems.filter((it) => it.name.trim());
    return named.length > 0 && named.every((it) => Number(it.wholesalePrice || 0) > 0);
  }, [draftItems]);

  const draftCatalogWholesaleTotal = useMemo(
    () =>
      draftItems.reduce(
        (s, it) => s + (Number(it.wholesalePrice || 0) * Math.max(1, Number(it.qty || 1))),
        0
      ),
    [draftItems]
  );

  const draftCommission = useMemo(() => {
    if (!agent) return 0;
    if (hasAllCatalogWholesale) {
      return Math.max(0, Math.round(draftTotalSales - draftCatalogWholesaleTotal));
    }
    if (commMode === 'custom') {
      return Math.max(0, Math.round(Number(customCommAmt) || 0));
    }
    return Math.max(0, Math.round((draftTotalSales * agent.effectiveRate) / 100));
  }, [agent, hasAllCatalogWholesale, draftTotalSales, draftCatalogWholesaleTotal, commMode, customCommAmt]);

  const handleSubmitDropshipOrder = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!agent || submittingOrder) return;
    if (uploadingItemId !== null) {
      showToast('ກຳລຸນາລໍຖ້າໃຫ້ອັບໂຫຼດຮູບສິນຄ້າສຳເລັດກ່ອນ');
      return;
    }
    const validItems = draftItems.filter((it) => it.name.trim());
    if (validItems.length === 0) {
      showToast('ກະລຸນາເພີ່ມຢ່າງໜ້ອຍ 1 ລາຍການສິນຄ້າ');
      return;
    }
    if (!custName.trim() || !custPhone.trim()) {
      showToast('ກະລຸນາກອກຊື່ ແລະ ເບີໂທລູກຄ້າ');
      return;
    }

    setSubmittingOrder(true);
    try {
      const totalSales = validItems.reduce((s, it) => s + (Number(it.price) || 0) * Math.max(1, Number(it.qty) || 1), 0);
      const wholesaleTotal = hasAllCatalogWholesale
        ? draftCatalogWholesaleTotal
        : Math.max(0, totalSales - draftCommission);

      const agentMeta: OrderAgentMeta = {
        agentId: agent.id,
        agentName: agent.agentName,
        agentCode: agent.code,
        senderName: agent.senderName || agent.agentName,
        senderPhone: agent.senderPhone || agent.phone,
        shipAsAgent,
        mode: hasAllCatalogWholesale ? 'custom' : commMode,
        ratePercent: agent.effectiveRate,
        commission: draftCommission,
        wholesaleTotal,
        source: 'agent_portal',
      };

      const notesWithAgent = setOrderAgentMetaInNotes(`[SHOP:${shopSlug}]`, agentMeta);
      const cleanCustPhone = normalizeLaoPhone(custPhone.trim()) || custPhone.trim();

      const res = await callAgentAuthSession<{ ok: true; orderId: string }>('agent_create_order', {
        items: validItems.map((it) => ({
          id: it.id,
          catalogProductId: it.catalogProductId,
          name: it.name.trim(),
          description: it.description.trim(),
          qty: Math.max(1, Number(it.qty) || 1),
          price: Number(it.price) || 0,
          imageUrl: it.imageUrl || '',
        })),
        agentCode: agent.code,
        wholesaleTotal,
        customerName: custName.trim(),
        customerPhone: cleanCustPhone,
        paymentMethod: payMethod,
        transport,
        village: village.trim(),
        district: district.trim(),
        province: province.trim(),
        deposit: Number(depositAmt) || 0,
        notes: notesWithAgent,
      });
      if (!res.ok) throw new Error(res.error || 'ສົ່ງອໍເດີບໍ່ສຳເລັດ');

      // Reset draft form
      setDraftItems([
        { id: String(Date.now()), name: '', description: '', qty: 1, price: 0, imageUrl: '' },
      ]);
      setCustName('');
      setCustPhone('');
      setVillage('');
      setDepositAmt('');
      setCustomCommAmt('');
      setCommMode('percent');
      setOrdersSubTab('list');
      showToast('🎉 ສົ່ງອໍເດີເຂົ້າຮ້ານສຳເລັດແລ້ວ!');
      await loadAgentWorkspace(agent);
    } catch (err: any) {
      showToast(err?.message || 'ສົ່ງອໍເດີບໍ່ສຳເລັດ ກະລຸນາລອງໃໝ່');
    } finally {
      setSubmittingOrder(false);
    }
  };

  // ── Wallet & Profile Handlers ─────────────────────────────────────────────
  const handleSaveAgentProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!agent || savingProfile) return;
    setSavingProfile(true);
    try {
      const nextSenderName = editSenderName.trim() || agent.agentName;
      const nextSenderPhone = normalizeLaoPhone(editSenderPhone.trim()) || agent.phone;
      const res = await callAgentAuthSession<{ ok: true; notes?: string }>('agent_update_profile', {
        senderName: nextSenderName,
        senderPhone: nextSenderPhone,
        bankName: editBankName.trim(),
        bankAccount: editBankAccount.trim(),
      });
      if (!res.ok) throw new Error(res.error || 'Save failed');
      setAgent({
        ...agent,
        bankName: editBankName.trim(),
        bankAccount: editBankAccount.trim(),
        senderName: nextSenderName,
        senderPhone: nextSenderPhone,
        rawNotes: res.data?.notes || agent.rawNotes,
      });
      showToast('ບັນທຶກຂໍ້ມູນບັນຊີ & ຊື່ຜູ້ຝາກແລ້ວ ✅');
    } catch {
      showToast('ບັນທຶກບໍ່ສຳເລັດ');
    } finally {
      setSavingProfile(false);
    }
  };

  const handleRequestPayout = async () => {
    if (!agent || !fin || requestingPayout) return;
    if (fin.availableCommission < settings.minPayoutAmount) {
      showToast(`ຍອດຖອນຂັ້ນຕ່ຳແມ່ນ ${settings.minPayoutAmount.toLocaleString()} ₭`);
      return;
    }
    if (!agent.bankAccount.trim()) {
      showToast('ກະລຸນາກອກເລກບັນຊີທະນາຄານກ່ອນແຈ້ງຖອນເງິນ');
      return;
    }
    if (fin.availableOrderIds.length === 0) return;

    setRequestingPayout(true);
    try {
      const newReq: AgentPayoutRequest = {
        id: `PAY-${Date.now()}`,
        shopSlug,
        agentId: agent.id,
        agentName: agent.agentName,
        agentCode: agent.code,
        agentPhone: agent.phone,
        amount: fin.availableCommission,
        orderIds: fin.availableOrderIds,
        bankName: agent.bankName,
        bankAccount: agent.bankAccount,
        status: 'requested',
        requestedAt: new Date().toISOString(),
      };
      const { error: rpcErr } = await supabase.rpc('request_agent_payout', {
        p_request: newReq,
      });
      if (rpcErr) throw rpcErr;
      setPayouts((prev) => [newReq, ...prev]);
      showToast('💸 ສົ່ງຄຳຂໍຖອນເງິນສຳເລັດ! ລໍຖ້າແອັດມິນໂອນເດີ້');
    } catch {
      showToast('ແຈ້ງຖອນເງິນບໍ່ສຳເລັດ ກະລຸນາລອງໃໝ່');
    } finally {
      setRequestingPayout(false);
    }
  };

  const filteredMyOrders = useMemo(() => {
    const q = orderSearch.trim().toLowerCase();
    if (!q) return myOrders;
    return myOrders.filter(
      (o) =>
        String(o.id || '').toLowerCase().includes(q) ||
        String(o.customer_name || '').toLowerCase().includes(q) ||
        String(o.phone || '').toLowerCase().includes(q) ||
        (o.items || []).some((it: any) => String(it.name || '').toLowerCase().includes(q))
    );
  }, [myOrders, orderSearch]);

  // ── Loading Screen ────────────────────────────────────────────────────────
  if (booting) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-6">
        <div className="text-center space-y-3">
          <div className="w-10 h-10 border-4 border-violet-200 border-t-violet-600 rounded-full animate-spin mx-auto" />
          <p className="text-sm font-bold text-slate-500">ກຳລັງໂຫຼດລະບົບຕົວແທນ...</p>
        </div>
      </div>
    );
  }

  // ═════════════════════════════════════════════════════════════════════════
  // AUTH VIEW (LOGIN / SELF-REGISTRATION)
  // ═════════════════════════════════════════════════════════════════════════
  if (!agent) {
    return (
      <div className="min-h-screen bg-gradient-to-br from-indigo-50 via-white to-violet-50 flex items-center justify-center p-4">
        <div className="w-full max-w-md bg-white rounded-[28px] shadow-xl shadow-indigo-500/10 border border-slate-200/80 overflow-hidden">
          {/* Brand Header */}
          <div className="bg-gradient-to-r from-indigo-600 via-violet-600 to-purple-600 p-6 text-white text-center space-y-2">
            {shopLogo ? (
              <img
                src={shopLogo}
                alt={shopName}
                className="w-14 h-14 rounded-2xl object-cover mx-auto ring-2 ring-white/40 shadow-md"
              />
            ) : (
              <div className="w-14 h-14 rounded-2xl bg-white/15 backdrop-blur-sm mx-auto flex items-center justify-center ring-1 ring-white/30">
                <Handshake className="w-7 h-7 text-white" />
              </div>
            )}
            <h1 className="text-xl font-black tracking-tight">{shopName}</h1>
            <p className="text-xs text-indigo-100 font-semibold">
              ລະບົບຕົວແທນຈຳໜ່າຍ
            </p>
          </div>

          <div className="p-5 sm:p-6 space-y-4">
            {/* Switch Login / Register */}
            {settings.allowSelfRegistration && (
              <div className="grid grid-cols-2 p-1 bg-slate-100 rounded-2xl gap-1">
                <button
                  type="button"
                  onClick={() => {
                    setAuthMode('login');
                    setAuthError('');
                  }}
                  className={`py-2.5 rounded-xl text-xs font-extrabold transition-all cursor-pointer ${
                    authMode === 'login'
                      ? 'bg-white text-violet-700 shadow-sm'
                      : 'text-slate-500'
                  }`}
                >
                  ເຂົ້າສູ່ລະບົບ
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setAuthMode('register');
                    setAuthError('');
                    setAuthSuccess('');
                  }}
                  className={`py-2.5 rounded-xl text-xs font-extrabold transition-all cursor-pointer flex items-center justify-center gap-1 ${
                    authMode === 'register'
                      ? 'bg-white text-violet-700 shadow-sm'
                      : 'text-slate-500'
                  }`}
                >
                  <UserPlus className="w-3.5 h-3.5" />
                  <span>ສະໝັກຕົວແທນ</span>
                </button>
              </div>
            )}

            {authError && (
              <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-bold leading-relaxed">
                {authError}
              </div>
            )}
            {authSuccess && (
              <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-bold leading-relaxed">
                {authSuccess}
              </div>
            )}

            {authMode === 'login' ? (
              <form onSubmit={handleLogin} className="space-y-3.5">
                <div>
                  <label className="block text-[11px] font-bold text-slate-500 uppercase mb-1">
                    ເບີໂທຕົວແທນ
                  </label>
                  <input
                    type="tel"
                    required
                    value={loginPhone}
                    onChange={(e) => setLoginPhone(e.target.value)}
                    placeholder="20XXXXXXXX"
                    className="w-full h-11 px-4 rounded-xl bg-slate-50 border border-slate-200 text-sm font-mono font-bold outline-none focus:bg-white focus:border-violet-500 focus:ring-4 focus:ring-violet-500/10"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-slate-500 uppercase mb-1">
                    ລະຫັດ PIN (4-6 ຕົວເລກ)
                  </label>
                  <input
                    type="password"
                    inputMode="numeric"
                    maxLength={6}
                    required
                    value={loginPin}
                    onChange={(e) => setLoginPin(e.target.value.replace(/\D/g, ''))}
                    placeholder="••••"
                    className="w-full h-11 px-4 rounded-xl bg-slate-50 border border-slate-200 text-base font-mono tracking-[0.4em] font-bold outline-none focus:bg-white focus:border-violet-500 focus:ring-4 focus:ring-violet-500/10"
                  />
                </div>
                <button
                  type="submit"
                  disabled={authLoading}
                  className="w-full h-11 rounded-xl bg-gradient-to-r from-indigo-600 to-violet-600 hover:from-indigo-700 hover:to-violet-700 text-white text-sm font-black shadow-md shadow-indigo-500/25 active:scale-98 transition-all cursor-pointer disabled:opacity-50"
                >
                  {authLoading ? 'ກຳລັງກວດສອບ...' : 'ເຂົ້າສູ່ລະບົບຕົວແທນ'}
                </button>
              </form>
            ) : (
              <form onSubmit={handleRegister} className="space-y-3">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <div>
                    <label className="block text-[11px] font-bold text-slate-500 mb-1">ຊື່-ນາມສະກຸນ *</label>
                    <input
                      type="text"
                      required
                      value={regName}
                      onChange={(e) => setRegName(e.target.value)}
                      placeholder="ຊື່ຂອງທ່ານ"
                      className="w-full h-10 px-3 rounded-xl bg-slate-50 border border-slate-200 text-sm outline-none focus:border-violet-500"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold text-slate-500 mb-1">ເບີໂທ WhatsApp *</label>
                    <input
                      type="tel"
                      required
                      value={regPhone}
                      onChange={(e) => setRegPhone(e.target.value)}
                      placeholder="20XXXXXXXX"
                      className="w-full h-10 px-3 rounded-xl bg-slate-50 border border-slate-200 text-sm font-mono outline-none focus:border-violet-500"
                    />
                  </div>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <div>
                    <label className="block text-[11px] font-bold text-slate-500 mb-1">ຕັ້ງລະຫັດ PIN (4-6 ໂຕ) *</label>
                    <input
                      type="password"
                      inputMode="numeric"
                      maxLength={6}
                      required
                      value={regPin}
                      onChange={(e) => setRegPin(e.target.value.replace(/\D/g, ''))}
                      placeholder="ເຊັ່ນ: 1234"
                      className="w-full h-10 px-3 rounded-xl bg-slate-50 border border-slate-200 text-sm font-mono outline-none focus:border-violet-500"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold text-slate-500 mb-1">ຊື່ຮ້ານຕົວແທນ (ສົ່ງໃນນາມ)</label>
                    <input
                      type="text"
                      value={regSenderName}
                      onChange={(e) => setRegSenderName(e.target.value)}
                      placeholder="ຊື່ທີ່ຢາກໃຫ້ສະແດງເທິງໃບບິນ"
                      className="w-full h-10 px-3 rounded-xl bg-slate-50 border border-slate-200 text-sm outline-none focus:border-violet-500"
                    />
                  </div>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <div>
                    <label className="block text-[11px] font-bold text-slate-500 mb-1">ທະນາຄານຮັບຄອມມິຊຊັນ</label>
                    <input
                      type="text"
                      value={regBankName}
                      onChange={(e) => setRegBankName(e.target.value)}
                      placeholder="BCEL One"
                      className="w-full h-10 px-3 rounded-xl bg-slate-50 border border-slate-200 text-sm outline-none focus:border-violet-500"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold text-slate-500 mb-1">ເລກບັນຊີ / ຊື່ບັນຊີ</label>
                    <input
                      type="text"
                      value={regBankAccount}
                      onChange={(e) => setRegBankAccount(e.target.value)}
                      placeholder="160-12-..."
                      className="w-full h-10 px-3 rounded-xl bg-slate-50 border border-slate-200 text-sm font-mono outline-none focus:border-violet-500"
                    />
                  </div>
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-slate-500 mb-1">ລິ້ງ Facebook / TikTok</label>
                  <input
                    type="text"
                    value={regSocial}
                    onChange={(e) => setRegSocial(e.target.value)}
                    placeholder="ຊ່ອງທາງຂາຍຂອງທ່ານ"
                    className="w-full h-10 px-3 rounded-xl bg-slate-50 border border-slate-200 text-sm outline-none focus:border-violet-500"
                  />
                </div>
                <button
                  type="submit"
                  disabled={authLoading}
                  className="w-full h-11 rounded-xl bg-gradient-to-r from-violet-600 to-indigo-600 text-white text-sm font-black shadow-md active:scale-98 transition-all cursor-pointer disabled:opacity-50"
                >
                  {authLoading ? 'ກຳລັງສົ່ງໃບສະໝັກ...' : '📝 ສົ່ງໃບສະໝັກເປັນຕົວແທນ'}
                </button>
              </form>
            )}

            {shopPhone && (
              <p className="text-center text-[11px] text-slate-400 pt-1">
                ຕິດຕໍ່ຮ້ານ {shopName}: <span className="font-mono font-bold text-slate-600">{shopPhone}</span>
              </p>
            )}
          </div>
        </div>
      </div>
    );
  }

  // ═════════════════════════════════════════════════════════════════════════
  // LOGGED-IN AGENT PORTAL
  // ═════════════════════════════════════════════════════════════════════════
  return (
    <div className="min-h-screen bg-slate-50 pb-24 sm:pb-12">
      {/* Toast */}
      {toast && (
        <div className="fixed top-4 left-1/2 -translate-x-1/2 z-[9999] pointer-events-none">
          <div className="px-4 py-2.5 rounded-full bg-slate-900/95 text-white text-xs sm:text-sm font-bold shadow-xl border border-white/15">
            {toast}
          </div>
        </div>
      )}

      {/* Top Sticky Header */}
      <header className="sticky top-0 z-30 bg-white/90 backdrop-blur-lg border-b border-slate-200/80">
        <div className="max-w-5xl mx-auto px-4 h-14 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-indigo-600 to-violet-600 text-white flex items-center justify-center shrink-0 shadow-sm">
              <Handshake className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <p className="text-sm font-black text-slate-900 truncate leading-tight">
                {agent.agentName}
              </p>
              <p className="text-[10.5px] font-bold text-indigo-600 truncate">
                {agent.code} · ຕົວແທນຈຳໜ່າຍ · {shopName}
              </p>
            </div>
          </div>

          {/* Desktop Tabs */}
          <nav className="hidden sm:flex items-center gap-1 bg-slate-100 p-1 rounded-xl">
            {(
              [
                { id: 'dashboard', label: 'ໜ້າຫຼັກ', icon: LayoutDashboard },
                { id: 'catalog', label: 'ສິນຄ້າ & ລາຄາສົ່ງ', icon: ShoppingBag },
                { id: 'orders', label: 'ອໍເດີ', icon: Package },
                { id: 'wallet', label: 'ກະເປົາເງິນ', icon: Wallet },
              ] as const
            ).map((t) => {
              const Icon = t.icon;
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setTab(t.id)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-extrabold flex items-center gap-1.5 transition-all cursor-pointer ${
                    tab === t.id
                      ? 'bg-white text-violet-700 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                  <span>{t.label}</span>
                </button>
              );
            })}
          </nav>

          <button
            type="button"
            onClick={handleLogout}
            className="p-2 rounded-xl text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition-colors cursor-pointer"
            title="ອອກຈາກລະບົບ"
          >
            <LogOut className="w-4.5 h-4.5" />
          </button>
        </div>
      </header>

      <main className="max-w-5xl mx-auto px-3.5 sm:px-6 pt-4 sm:pt-6 space-y-5">
        {/* ═════════════════════════════════════════════════════════════════ */}
        {/* TAB 1: AGENT DASHBOARD                                            */}
        {/* ═════════════════════════════════════════════════════════════════ */}
        {tab === 'dashboard' && fin && (
          <div className="space-y-4">
            {settings.announcement?.trim() && (
              <div className="rounded-2xl px-4 py-3 bg-amber-50 border border-amber-200/90 text-amber-950 flex items-start gap-2.5 shadow-2xs">
                <span className="text-base leading-none mt-0.5 shrink-0">📢</span>
                <div className="min-w-0 text-xs leading-relaxed">
                  <span className="font-black block text-amber-900 mb-0.5">ປະກາດຈາກທາງຮ້ານ</span>
                  <p className="font-semibold text-amber-800 whitespace-pre-line break-words">
                    {settings.announcement.trim()}
                  </p>
                </div>
              </div>
            )}

            {/* Hero Partner Wallet Banner */}
            <div className="rounded-[24px] p-5 bg-gradient-to-br from-indigo-600 via-violet-600 to-purple-700 text-white shadow-lg shadow-indigo-500/20 space-y-4">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-white/15 text-[11px] font-extrabold backdrop-blur-xs">
                    🤝 ຕົວແທນຈຳໜ່າຍ · ລະຫັດ {agent.code}
                  </span>
                  <p className="text-xs text-indigo-100 font-semibold mt-3">
                    ຍອດຄອມມິຊຊັນຖອນໄດ້ແລ້ວ
                  </p>
                  <p className="text-3xl font-black font-mono tracking-tight mt-0.5">
                    {fin.availableCommission.toLocaleString()} <span className="text-base font-sans">₭</span>
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setTab('wallet')}
                  className="px-3.5 py-2 rounded-xl bg-white text-violet-700 text-xs font-black shadow-sm active:scale-95 cursor-pointer shrink-0"
                >
                  ຖອນເງິນ →
                </button>
              </div>

              <div className="grid grid-cols-3 gap-2 pt-3 border-t border-white/15 text-xs">
                <div>
                  <p className="text-[10.5px] text-indigo-200">ລໍຖ້າປິດຍອດ</p>
                  <p className="font-mono font-black text-sm">
                    {fin.pendingCommission.toLocaleString()} ₭
                  </p>
                </div>
                <div>
                  <p className="text-[10.5px] text-indigo-200">ຮັບແລ້ວທັງໝົດ</p>
                  <p className="font-mono font-black text-sm">
                    {fin.paidCommission.toLocaleString()} ₭
                  </p>
                </div>
                <div>
                  <p className="text-[10.5px] text-indigo-200">ຍອດຂາຍສະສົມ</p>
                  <p className="font-mono font-black text-sm">
                    {fin.totalSales.toLocaleString()} ₭
                  </p>
                </div>
              </div>
            </div>

            {/* Quick Actions */}
            <div className="grid grid-cols-2 gap-3">
              <button
                type="button"
                onClick={() => {
                  setTab('orders');
                  setOrdersSubTab('create');
                }}
                className="p-4 rounded-2xl bg-white border border-slate-200/80 shadow-xs hover:border-violet-300 flex items-center gap-3 text-left cursor-pointer active:scale-98 transition-all"
              >
                <div className="w-11 h-11 rounded-xl bg-violet-100 text-violet-700 flex items-center justify-center shrink-0">
                  <Plus className="w-5 h-5" />
                </div>
                <div className="min-w-0">
                  <p className="text-sm font-black text-slate-900 truncate">ສົ່ງອໍເດີໃໝ່</p>
                  <p className="text-[11px] text-slate-500 truncate">ຄີຍອໍເດີແທນລູກຄ້າ</p>
                </div>
              </button>

              <button
                type="button"
                onClick={() => setTab('catalog')}
                className="p-4 rounded-2xl bg-white border border-slate-200/80 shadow-xs hover:border-indigo-300 flex items-center gap-3 text-left cursor-pointer active:scale-98 transition-all"
              >
                <div className="w-11 h-11 rounded-xl bg-indigo-100 text-indigo-700 flex items-center justify-center shrink-0">
                  <ShoppingBag className="w-5 h-5" />
                </div>
                <div className="min-w-0">
                  <p className="text-sm font-black text-slate-900 truncate">ສິນຄ້າ & ລາຄາສົ່ງ</p>
                  <p className="text-[11px] text-slate-500 truncate">ໂຫຼດຮູບ & ກັອບໂພສ</p>
                </div>
              </button>
            </div>

            {/* Recent Orders */}
            <div className="bg-white rounded-2xl border border-slate-200/80 p-4 space-y-3 shadow-xs">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-black text-slate-900">📦 ອໍເດີຫຼ້າສຸດ ({myOrders.length})</h3>
                <button
                  type="button"
                  onClick={() => {
                    setTab('orders');
                    setOrdersSubTab('list');
                  }}
                  className="text-xs font-bold text-indigo-600 cursor-pointer"
                >
                  ເບິ່ງທັງໝົດ →
                </button>
              </div>
              {myOrders.length === 0 ? (
                <p className="text-xs text-slate-400 text-center py-6">
                  ຍັງບໍ່ມີອໍເດີ — ເລີ່ມສົ່ງອໍເດີທຳອິດໄດ້ເລີຍ!
                </p>
              ) : (
                <div className="divide-y divide-slate-100">
                  {myOrders.slice(0, 5).map((ord) => {
                    const info = getOrderCommissionInfo(ord, agent, settings, requestedOrderIdsSet);
                    const badge = COMM_BADGE_UI[info.status];
                    return (
                      <div key={ord.id} className="py-2.5 flex items-center justify-between gap-2 text-xs">
                        <div className="min-w-0">
                          <p className="font-extrabold text-slate-800 truncate">
                            {ord.customer_name || 'ລູກຄ້າ'}{' '}
                            <span className="font-mono text-[10.5px] text-slate-400">
                              #{String(ord.id).slice(-6).toUpperCase()}
                            </span>
                          </p>
                          <p className="text-[11px] text-slate-500 truncate">
                            {ord.status || 'ຮັບອໍເດີແລ້ວ'} · ຍອດ {info.salesTotal.toLocaleString()} ₭
                          </p>
                        </div>
                        <div className="text-right shrink-0">
                          <span className={`inline-block px-2 py-0.5 rounded-full text-[10px] font-extrabold border ${badge.cls}`}>
                            {badge.label}
                          </span>
                          <p className="font-mono font-black text-emerald-600 mt-0.5">
                            +{info.amount.toLocaleString()} ₭
                          </p>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        )}

        {/* ═════════════════════════════════════════════════════════════════ */}
        {/* TAB 2: CATALOG & MEDIA KIT                                        */}
        {/* ═════════════════════════════════════════════════════════════════ */}
        {tab === 'catalog' && (
          <div className="space-y-4">
            <div className="flex flex-col sm:flex-row gap-2.5">
              <div className="relative flex-1">
                <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={catSearch}
                  onChange={(e) => setCatSearch(e.target.value)}
                  placeholder="ຄົ້ນຫາສິນຄ້າ..."
                  className="w-full h-10 pl-10 pr-4 rounded-xl bg-white border border-slate-200 text-sm outline-none focus:border-violet-500"
                />
              </div>
              <div className="flex gap-1.5 overflow-x-auto pb-1">
                {categories.map((cat) => (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => setSelectedCat(cat)}
                    className={`px-3 py-1.5 rounded-xl text-xs font-bold whitespace-nowrap border cursor-pointer ${
                      selectedCat === cat
                        ? 'bg-violet-600 text-white border-violet-600'
                        : 'bg-white text-slate-600 border-slate-200'
                    }`}
                  >
                    {cat}
                  </button>
                ))}
              </div>
            </div>

            {productsLoading ? (
              <div className="bg-white rounded-2xl p-10 text-center text-sm text-slate-400">
                ກຳລັງໂຫຼດລາຍການສິນຄ້າ...
              </div>
            ) : filteredProducts.length === 0 ? (
              <div className="bg-white rounded-2xl p-10 text-center space-y-2 border border-slate-200/80">
                <p className="text-sm font-bold text-slate-600">ທາງຮ້ານຍັງບໍ່ທັນເພີ່ມສິນຄ້າຕົວແທນ</p>
                <p className="text-xs text-slate-400">
                  ທ່ານຍັງສາມາດກົດ &quot;ສົ່ງອໍເດີໃໝ່&quot; ເພື່ອອັບໂຫຼດຮູບສິນຄ້າພຣີອໍເດີເອງໄດ້ເລີຍ
                </p>
              </div>
            ) : (
              <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-3">
                {filteredProducts.map((p) => {
                  const retail = Number(p.retailPrice || 0);
                  const wholesale = getAgentProductWholesalePrice(p, agent.level, agent.effectiveRate);
                  const profit = Math.max(0, retail - wholesale);
                  const img = p.images?.[0] || '';
                  const isOut = p.status === 'out_of_stock';
                  return (
                    <div
                      key={p.id}
                      className="bg-white rounded-2xl border border-slate-200/80 overflow-hidden shadow-xs flex flex-col"
                    >
                      <div className="relative aspect-square bg-slate-100">
                        {img ? (
                          <img
                            src={img}
                            alt={p.name}
                            onClick={() => setSlipPreview(img)}
                            className="w-full h-full object-cover cursor-pointer"
                          />
                        ) : (
                          <div className="w-full h-full flex items-center justify-center text-slate-300">
                            <ShoppingBag className="w-10 h-10" />
                          </div>
                        )}
                        <span
                          className={`absolute top-2 left-2 px-2 py-0.5 rounded-full text-[10px] font-black shadow-xs ${
                            p.status === 'in_stock'
                              ? 'bg-emerald-500 text-white'
                              : p.status === 'preorder'
                              ? 'bg-indigo-600 text-white'
                              : 'bg-slate-700/85 text-white'
                          }`}
                        >
                          {p.status === 'in_stock'
                            ? 'ພ້ອມສົ່ງ'
                            : p.status === 'preorder'
                            ? 'ພຣີອໍເດີ'
                            : 'ໝົດຊົ່ວຄາວ'}
                        </span>
                        {p.images.length > 1 && (
                          <span className="absolute bottom-2 right-2 px-1.5 py-0.5 rounded-md bg-black/60 text-white text-[9.5px] font-bold">
                            📷 {p.images.length}
                          </span>
                        )}
                      </div>

                      <div className="p-3 flex-1 flex flex-col gap-2">
                        <div>
                          <h4 className="text-xs sm:text-sm font-extrabold text-slate-900 line-clamp-2 leading-snug">
                            {p.name}
                          </h4>
                          {(p.variants || p.stockNote) && (
                            <p className="text-[10px] text-slate-400 truncate mt-0.5">
                              {[p.variants, p.stockNote].filter(Boolean).join(' · ')}
                            </p>
                          )}
                        </div>

                        <div className="bg-indigo-50/70 rounded-xl p-2 space-y-1 text-[11px] border border-indigo-100">
                          <div className="flex justify-between items-baseline text-indigo-700 font-black">
                            <span className="text-[10.5px]">🏷️ ລາຄາສົ່ງ:</span>
                            <span className="font-mono text-sm">
                              {wholesale.toLocaleString()} ₭
                            </span>
                          </div>
                          {retail > 0 ? (
                            <div className="flex justify-between text-[10px] text-slate-500 pt-1 border-t border-indigo-200/60">
                              <span>ແນະນຳຂາຍ: {retail.toLocaleString()} ₭</span>
                              {profit > 0 && (
                                <span className="font-mono font-black text-emerald-600">
                                  +{profit.toLocaleString()} ₭
                                </span>
                              )}
                            </div>
                          ) : (
                            <p className="text-[10px] font-bold text-emerald-700 pt-0.5 border-t border-indigo-200/60">
                              ✨ ບວກກຳໄລຕັ້ງລາຄາຂາຍເອງໄດ້ເລີຍ
                            </p>
                          )}
                        </div>

                        <div className="mt-auto grid grid-cols-2 gap-1.5 pt-1">
                          <button
                            type="button"
                            onClick={() => handleCopyProductPost(p)}
                            className="py-1.5 px-2 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 text-[10.5px] font-bold flex items-center justify-center gap-1 cursor-pointer"
                          >
                            {copiedProdId === p.id ? (
                              <Check className="w-3.5 h-3.5 text-emerald-600" />
                            ) : (
                              <ClipboardCopy className="w-3.5 h-3.5" />
                            )}
                            <span>{copiedProdId === p.id ? 'ກັອບແລ້ວ' : 'ກັອບໂພສ'}</span>
                          </button>
                          {img ? (
                            <a
                              href={img}
                              download={`${p.name}.jpg`}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="py-1.5 px-2 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 text-[10.5px] font-bold flex items-center justify-center gap-1"
                            >
                              <Download className="w-3.5 h-3.5" />
                              <span>ໂຫຼດຮູບ</span>
                            </a>
                          ) : (
                            <div />
                          )}
                          <button
                            type="button"
                            disabled={isOut}
                            onClick={() => handleOrderFromCatalog(p)}
                            className="col-span-2 py-2 px-2 rounded-xl bg-violet-600 hover:bg-violet-700 disabled:bg-slate-300 text-white text-[11px] font-black flex items-center justify-center gap-1 cursor-pointer disabled:cursor-not-allowed active:scale-98"
                          >
                            <Plus className="w-3.5 h-3.5" />
                            <span>{isOut ? 'ສິນຄ້າໝົດຊົ່ວຄາວ' : 'ສັ່ງໃຫ້ລູກຄ້າ'}</span>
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

        {/* ═════════════════════════════════════════════════════════════════ */}
        {/* TAB 3: CREATE DROPSHIP ORDER & MY ORDERS                          */}
        {/* ═════════════════════════════════════════════════════════════════ */}
        {tab === 'orders' && (
          <div className="space-y-4">
            <div className="grid grid-cols-2 p-1 bg-slate-200/70 rounded-2xl gap-1 max-w-md">
              <button
                type="button"
                onClick={() => setOrdersSubTab('create')}
                className={`py-2 rounded-xl text-xs font-extrabold transition-all cursor-pointer ${
                  ordersSubTab === 'create'
                    ? 'bg-white text-violet-700 shadow-xs'
                    : 'text-slate-600'
                }`}
              >
                ➕ ສົ່ງອໍເດີໃໝ່
              </button>
              <button
                type="button"
                onClick={() => setOrdersSubTab('list')}
                className={`py-2 rounded-xl text-xs font-extrabold transition-all cursor-pointer ${
                  ordersSubTab === 'list'
                    ? 'bg-white text-violet-700 shadow-xs'
                    : 'text-slate-600'
                }`}
              >
                📋 ອໍເດີຂອງຂ້ອຍ ({myOrders.length})
              </button>
            </div>

            {ordersSubTab === 'create' ? (
              <form
                onSubmit={handleSubmitDropshipOrder}
                className="bg-white rounded-2xl border border-slate-200/80 p-4 sm:p-5 space-y-4 shadow-xs"
              >
                <div className="flex items-center justify-between">
                  <h3 className="text-sm sm:text-base font-black text-slate-900">
                    ➕ ສ້າງອໍເດີສົ່ງເຂົ້າຮ້ານ (Dropship)
                  </h3>
                  <button
                    type="button"
                    onClick={() => setTab('catalog')}
                    className="text-xs font-bold text-indigo-600 cursor-pointer"
                  >
                    + ເລືອກຈາກສິນຄ້າຮ້ານ
                  </button>
                </div>

                {/* Items List */}
                <div className="space-y-2.5">
                  {draftItems.map((it, idx) => (
                    <div
                      key={it.id}
                      className="p-3 rounded-xl bg-slate-50 border border-slate-200/80 space-y-2.5"
                    >
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-black text-slate-600">ສິນຄ້າ #{idx + 1}</span>
                        {draftItems.length > 1 && (
                          <button
                            type="button"
                            onClick={() =>
                              setDraftItems((prev) => prev.filter((x) => x.id !== it.id))
                            }
                            className="text-rose-500 p-1 cursor-pointer"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        )}
                      </div>

                      <div className="flex gap-2.5 items-start">
                        <label className="w-16 h-16 rounded-xl bg-white border border-dashed border-slate-300 flex flex-col items-center justify-center shrink-0 overflow-hidden cursor-pointer">
                          {it.imageUrl ? (
                            <img src={it.imageUrl} alt="" className="w-full h-full object-cover" />
                          ) : uploadingItemId === it.id ? (
                            <span className="text-[10px] font-bold text-indigo-600">...</span>
                          ) : (
                            <>
                              <Camera className="w-4 h-4 text-slate-400" />
                              <span className="text-[9px] font-bold text-slate-400">ຮູບ</span>
                            </>
                          )}
                          <input
                            type="file"
                            accept="image/*"
                            className="hidden"
                            onChange={(e) => {
                              const f = e.target.files?.[0];
                              if (f) handleItemPhotoUpload(it.id, f);
                            }}
                          />
                        </label>

                        <div className="flex-1 space-y-2 min-w-0">
                          <input
                            type="text"
                            required
                            value={it.name}
                            onChange={(e) =>
                              setDraftItems((prev) =>
                                prev.map((x) => (x.id === it.id ? { ...x, name: e.target.value } : x))
                              )
                            }
                            placeholder="ຊື່ສິນຄ້າ (ສີ / ໄຊສ໌)..."
                            className="w-full h-9 px-3 rounded-lg bg-white border border-slate-200 text-xs font-bold outline-none focus:border-violet-500"
                          />
                          <div className="grid grid-cols-2 gap-2">
                            <input
                              type="number"
                              min={1}
                              value={it.qty}
                              onChange={(e) =>
                                setDraftItems((prev) =>
                                  prev.map((x) =>
                                    x.id === it.id ? { ...x, qty: Number(e.target.value) || 1 } : x
                                  )
                                )
                              }
                              placeholder="ຈຳນວນ"
                              className="w-full h-9 px-3 rounded-lg bg-white border border-slate-200 text-xs font-mono font-bold outline-none focus:border-violet-500"
                            />
                            <input
                              type="text"
                              inputMode="numeric"
                              value={it.price ? formatMoneyInput(it.price) : ''}
                              onChange={(e) =>
                                setDraftItems((prev) =>
                                  prev.map((x) =>
                                    x.id === it.id ? { ...x, price: parseMoneyInput(e.target.value) } : x
                                  )
                                )
                              }
                              placeholder="ລາຄາຂາຍໃຫ້ລູກຄ້າ (₭)"
                              className="w-full h-9 px-3 rounded-lg bg-white border border-slate-200 text-xs font-mono font-bold outline-none focus:border-violet-500"
                            />
                          </div>
                          {Number(it.wholesalePrice || 0) > 0 && (
                            <div className="flex items-center justify-between text-[10.5px] bg-indigo-50/80 border border-indigo-100 rounded-lg px-2.5 py-1">
                              <span className="font-bold text-indigo-700">
                                🏷️ ລາຄາສົ່ງ: {Number(it.wholesalePrice).toLocaleString()} ₭/ຊິ້ນ
                              </span>
                              <span
                                className={`font-mono font-black ${
                                  (Number(it.price || 0) - Number(it.wholesalePrice || 0)) >= 0
                                    ? 'text-emerald-600'
                                    : 'text-rose-600'
                                }`}
                              >
                                ກຳໄລ:{' '}
                                {(Number(it.price || 0) - Number(it.wholesalePrice || 0)) * Math.max(1, Number(it.qty) || 1) >= 0 ? '+' : ''}
                                {(
                                  (Number(it.price || 0) - Number(it.wholesalePrice || 0)) *
                                  Math.max(1, Number(it.qty) || 1)
                                ).toLocaleString()}{' '}
                                ₭
                              </span>
                            </div>
                          )}
                        </div>
                      </div>
                    </div>
                  ))}

                  <button
                    type="button"
                    onClick={() =>
                      setDraftItems((prev) => [
                        ...prev,
                        {
                          id: `${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
                          name: '',
                          description: '',
                          qty: 1,
                          price: 0,
                          imageUrl: '',
                        },
                      ])
                    }
                    className="w-full py-2 rounded-xl border border-dashed border-violet-300 text-violet-700 bg-violet-50/50 text-xs font-extrabold cursor-pointer"
                  >
                    + ເພີ່ມລາຍການສິນຄ້າອີກ
                  </button>
                </div>

                {/* Customer Info */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 border-t border-slate-100">
                  <div>
                    <label className="block text-[11px] font-bold text-slate-500 mb-1">ຊື່ລູກຄ້າ / ຜູ້ຮັບ *</label>
                    <input
                      type="text"
                      required
                      value={custName}
                      onChange={(e) => setCustName(e.target.value)}
                      placeholder="ຊື່ລູກຄ້າ"
                      className="w-full h-10 px-3 rounded-xl bg-slate-50 border border-slate-200 text-sm outline-none focus:border-violet-500"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold text-slate-500 mb-1">ເບີໂທລູກຄ້າ *</label>
                    <input
                      type="tel"
                      required
                      value={custPhone}
                      onChange={(e) => setCustPhone(e.target.value)}
                      placeholder="20XXXXXXXX"
                      className="w-full h-10 px-3 rounded-xl bg-slate-50 border border-slate-200 text-sm font-mono outline-none focus:border-violet-500"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                  <div>
                    <label className="block text-[11px] font-bold text-slate-500 mb-1">ຂົນສົ່ງ</label>
                    <select
                      value={transport}
                      onChange={(e) => setTransport(e.target.value)}
                      className="w-full h-10 px-3 rounded-xl bg-slate-50 border border-slate-200 text-xs font-bold outline-none focus:border-violet-500"
                    >
                      {SHIPPING_CARRIERS.map((c) => (
                        <option key={c.id} value={c.name}>
                          {c.name}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold text-slate-500 mb-1">ແຂວງ</label>
                    <select
                      value={province}
                      onChange={(e) => {
                        setProvince(e.target.value);
                        setDistrict('');
                      }}
                      className="w-full h-10 px-3 rounded-xl bg-slate-50 border border-slate-200 text-xs font-bold outline-none focus:border-violet-500"
                    >
                      <option value="">— ເລືອກແຂວງ —</option>
                      {LAO_PROVINCES.map((p) => (
                        <option key={p} value={p}>
                          {p}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold text-slate-500 mb-1">ເມືອງ</label>
                    <select
                      value={district}
                      onChange={(e) => setDistrict(e.target.value)}
                      className="w-full h-10 px-3 rounded-xl bg-slate-50 border border-slate-200 text-xs font-bold outline-none focus:border-violet-500"
                    >
                      <option value="">— ເລືອກເມືອງ —</option>
                      {(LAO_DISTRICTS[province] || []).map((d) => (
                        <option key={d} value={d}>
                          {d}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                  <div>
                    <label className="block text-[11px] font-bold text-slate-500 mb-1">ບ້ານ / ສາຂາຂົນສົ່ງ</label>
                    <input
                      type="text"
                      value={village}
                      onChange={(e) => setVillage(e.target.value)}
                      placeholder="ຊື່ບ້ານ ຫຼື ສາຂາ"
                      className="w-full h-10 px-3 rounded-xl bg-slate-50 border border-slate-200 text-xs outline-none focus:border-violet-500"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold text-slate-500 mb-1">ການຊຳລະເງິນ</label>
                    <select
                      value={payMethod}
                      onChange={(e) => setPayMethod(e.target.value as 'COD' | 'ຈ່າຍແລ້ວ')}
                      className="w-full h-10 px-3 rounded-xl bg-slate-50 border border-slate-200 text-xs font-bold outline-none"
                    >
                      <option value="COD">COD (ເກັບປາຍທາງ)</option>
                      <option value="ຈ່າຍແລ້ວ">ໂອນຈ່າຍແລ້ວ</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold text-slate-500 mb-1">ມັດຈຳ (ຖ້າມີ ₭)</label>
                    <input
                      type="text"
                      inputMode="numeric"
                      value={formatMoneyInput(depositAmt)}
                      onChange={(e) => setDepositAmt(parseMoneyInputStr(e.target.value))}
                      placeholder="0"
                      className="w-full h-10 px-3 rounded-xl bg-slate-50 border border-slate-200 text-xs font-mono font-bold outline-none"
                    />
                  </div>
                </div>

                {/* Commission & Ship-As-Agent */}
                <div className="rounded-2xl bg-violet-50/70 border border-violet-200/80 p-3.5 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs font-black text-violet-900">💰 ສະຫຼຸບຍອດ &amp; ກຳໄລຕົວແທນ</span>
                    {hasAllCatalogWholesale ? (
                      <span className="px-2.5 py-1 rounded-lg bg-emerald-100 text-emerald-700 text-[10.5px] font-extrabold">
                        ຄຳນວນຈາກ (ລາຄາຂາຍ - ລາຄາສົ່ງ)
                      </span>
                    ) : (
                      <div className="flex gap-1 bg-white p-0.5 rounded-lg border border-violet-200">
                        <button
                          type="button"
                          onClick={() => setCommMode('percent')}
                          className={`px-2.5 py-1 rounded-md text-[11px] font-bold cursor-pointer ${
                            commMode === 'percent' ? 'bg-violet-600 text-white' : 'text-slate-600'
                          }`}
                        >
                          ອັດຕະໂນມັດ ({agent.effectiveRate}%)
                        </button>
                        <button
                          type="button"
                          onClick={() => setCommMode('custom')}
                          className={`px-2.5 py-1 rounded-md text-[11px] font-bold cursor-pointer ${
                            commMode === 'custom' ? 'bg-violet-600 text-white' : 'text-slate-600'
                          }`}
                        >
                          ກຳນົດເອງ (₭)
                        </button>
                      </div>
                    )}
                  </div>

                  {!hasAllCatalogWholesale && commMode === 'custom' && (
                    <input
                      type="text"
                      inputMode="numeric"
                      value={formatMoneyInput(customCommAmt)}
                      onChange={(e) => setCustomCommAmt(parseMoneyInputStr(e.target.value))}
                      placeholder="ໃສ່ກຳໄລທີ່ບວກເພີ່ມ (₭)"
                      className="w-full h-9 px-3 rounded-xl bg-white border border-violet-200 text-xs font-mono font-bold outline-none"
                    />
                  )}

                  <div className="space-y-1 text-xs pt-1">
                    {hasAllCatalogWholesale && (
                      <div className="flex items-center justify-between text-indigo-700 font-bold">
                        <span>🏷️ ຍອດລາຄາສົ່ງ (ທຶນຕົວແທນ):</span>
                        <span className="font-mono">{draftCatalogWholesaleTotal.toLocaleString()} ₭</span>
                      </div>
                    )}
                    <div className="flex items-center justify-between text-slate-600">
                      <span>ຍອດຂາຍລູກຄ້າ:</span>
                      <strong className="font-mono text-slate-900">{draftTotalSales.toLocaleString()} ₭</strong>
                    </div>
                    <div className="flex items-center justify-between font-black text-emerald-700 pt-1 border-t border-violet-200/70">
                      <span>ກຳໄລຂອງທ່ານ:</span>
                      <span className="font-mono text-sm">+{draftCommission.toLocaleString()} ₭</span>
                    </div>
                  </div>

                  <label className="flex items-center justify-between gap-2 pt-2 border-t border-violet-200/70 cursor-pointer">
                    <span className="text-xs font-bold text-slate-700">
                      📦 ສົ່ງໃນນາມຕົວແທນ ({agent.senderName})
                    </span>
                    <input
                      type="checkbox"
                      checked={shipAsAgent}
                      onChange={(e) => setShipAsAgent(e.target.checked)}
                      className="w-4.5 h-4.5 accent-violet-600"
                    />
                  </label>
                </div>

                <button
                  type="submit"
                  disabled={submittingOrder || uploadingItemId !== null}
                  className="w-full h-11 rounded-xl bg-gradient-to-r from-indigo-600 to-violet-600 text-white text-sm font-black shadow-md active:scale-98 cursor-pointer disabled:opacity-50"
                >
                  {submittingOrder
                    ? 'ກຳລັງສົ່ງອໍເດີ...'
                    : uploadingItemId !== null
                    ? 'ກຳລັງອັບໂຫຼດຮູບ...'
                    : '✅ ຢືນຢັນສົ່ງອໍເດີເຂົ້າຮ້ານ'}
                </button>
              </form>
            ) : (
              /* My Orders List */
              <div className="space-y-3">
                <div className="relative">
                  <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={orderSearch}
                    onChange={(e) => setOrderSearch(e.target.value)}
                    placeholder="ຄົ້ນຫາຊື່ລູກຄ້າ, ເບີໂທ, ຫຼື ຊື່ສິນຄ້າ..."
                    className="w-full h-10 pl-10 pr-4 rounded-xl bg-white border border-slate-200 text-sm outline-none focus:border-violet-500"
                  />
                </div>

                {filteredMyOrders.length === 0 ? (
                  <div className="bg-white rounded-2xl p-10 text-center text-xs text-slate-400 border border-slate-200/80">
                    ຍັງບໍ່ມີລາຍການອໍເດີ
                  </div>
                ) : (
                  filteredMyOrders.map((ord) => {
                    const info = getOrderCommissionInfo(ord, agent, settings, requestedOrderIdsSet);
                    const badge = COMM_BADGE_UI[info.status];
                    const remaining = Math.max(0, info.salesTotal - Number(ord.deposit || 0));
                    return (
                      <div
                        key={ord.id}
                        className="bg-white rounded-2xl border border-slate-200/80 p-4 space-y-2.5 shadow-xs"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <div className="flex items-center gap-2">
                              <span className="text-[11px] font-mono font-black text-indigo-600">
                                #{String(ord.id).slice(-6).toUpperCase()}
                              </span>
                              <span className="text-sm font-black text-slate-900">
                                {ord.customer_name || 'ລູກຄ້າ'}
                              </span>
                            </div>
                            <p className="text-xs text-slate-500 font-mono">
                              {ord.phone} · {ord.order_date || (ord.created_at || '').slice(0, 10)}
                            </p>
                          </div>
                          <span className="px-2.5 py-1 rounded-full bg-indigo-50 text-indigo-700 text-[11px] font-extrabold border border-indigo-200/70 shrink-0">
                            {ord.status || 'ຮັບອໍເດີແລ້ວ'}
                          </span>
                        </div>

                        <div className="space-y-1.5">
                          {(ord.items || []).map((it: any, idx: number) => {
                            const itemImg = getItemImageUrl(it, ord.image_url, (ord.items || []).length === 1);
                            return (
                            <div
                              key={idx}
                              className="flex items-center justify-between gap-2 bg-slate-50 rounded-xl p-2 text-xs"
                            >
                              <div className="flex items-center gap-2 min-w-0">
                                {itemImg ? (
                                  <ResilientImage
                                    src={itemImg}
                                    alt=""
                                    iconClassName="w-4 h-4"
                                    className="w-9 h-9 rounded-lg object-cover shrink-0"
                                  />
                                ) : (
                                  <div className="w-9 h-9 rounded-lg bg-slate-200 flex items-center justify-center shrink-0">
                                    <Package className="w-4 h-4 text-slate-400" />
                                  </div>
                                )}
                                <div className="min-w-0">
                                  <p className="font-bold text-slate-800 truncate">
                                    {it.name} ×{it.qty}
                                  </p>
                                  {it.tracking_code && (
                                    <p className="text-[10.5px] text-sky-600 font-mono font-bold">
                                      <Truck className="w-3 h-3 inline mr-1" />
                                      {it.tracking_code}
                                    </p>
                                  )}
                                </div>
                              </div>
                              <span className="font-mono font-bold text-slate-700 shrink-0">
                                {(Number(it.price || 0) * Math.max(1, Number(it.qty || 1))).toLocaleString()} ₭
                              </span>
                            </div>
                          );
                          })}
                        </div>

                        <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100 text-xs">
                          <span className="text-slate-500">
                            COD: <strong className="font-mono text-slate-800">{remaining.toLocaleString()} ₭</strong>
                          </span>
                          <div className="flex items-center gap-2">
                            <span className={`px-2 py-0.5 rounded-full text-[10px] font-extrabold border ${badge.cls}`}>
                              {badge.label}
                            </span>
                            <span className="font-mono font-black text-emerald-600">
                              ກຳໄລ +{info.amount.toLocaleString()} ₭
                            </span>
                          </div>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            )}
          </div>
        )}

        {/* ═════════════════════════════════════════════════════════════════ */}
        {/* TAB 4: WALLET & PAYOUT REQUESTS                                   */}
        {/* ═════════════════════════════════════════════════════════════════ */}
        {tab === 'wallet' && fin && (
          <div className="space-y-4">
            {/* Withdraw Card */}
            <div className="bg-white rounded-2xl border border-slate-200/80 p-5 shadow-xs space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <p className="text-xs font-bold text-slate-400 uppercase">ຍອດຄອມມິຊຊັນທີ່ຖອນໄດ້</p>
                  <p className="text-3xl font-black font-mono text-emerald-600 mt-0.5">
                    {fin.availableCommission.toLocaleString()} <span className="text-base font-sans">₭</span>
                  </p>
                  <p className="text-[11px] text-slate-500 mt-1">
                    ຈາກ {fin.availableOrderIds.length} ບິນທີ່ປິດຍອດແລ້ວ · ຂັ້ນຕ່ຳການຖອນ:{' '}
                    <strong className="font-mono">{settings.minPayoutAmount.toLocaleString()} ₭</strong>
                  </p>
                </div>

                <button
                  type="button"
                  disabled={
                    requestingPayout ||
                    fin.availableCommission < settings.minPayoutAmount ||
                    fin.availableOrderIds.length === 0
                  }
                  onClick={handleRequestPayout}
                  className="h-11 px-5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-black shadow-md shadow-emerald-500/20 active:scale-98 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed flex items-center justify-center gap-2 shrink-0"
                >
                  <Banknote className="w-4.5 h-4.5" />
                  <span>{requestingPayout ? 'ກຳລັງສົ່ງຄຳຂໍ...' : 'ແຈ້ງຖອນເງິນ'}</span>
                </button>
              </div>

              {fin.requestedCommission > 0 && (
                <div className="p-3 rounded-xl bg-sky-50 border border-sky-200 text-sky-800 text-xs font-bold flex items-center gap-2">
                  <Clock className="w-4 h-4 shrink-0" />
                  <span>
                    ກຳລັງລໍຖ້າແອັດມິນໂອນເງິນ: {fin.requestedCommission.toLocaleString()} ₭
                  </span>
                </div>
              )}
            </div>

            {/* Bank & White-label Sender Settings */}
            <form
              onSubmit={handleSaveAgentProfile}
              className="bg-white rounded-2xl border border-slate-200/80 p-4 sm:p-5 space-y-3 shadow-xs"
            >
              <h3 className="text-sm font-black text-slate-900">
                🏦 ບັນຊີຮັບຄອມມິຊຊັນ & ຂໍ້ມູນສົ່ງໃນນາມ
              </h3>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-bold text-slate-500 mb-1">ທະນາຄານ</label>
                  <input
                    type="text"
                    value={editBankName}
                    onChange={(e) => setEditBankName(e.target.value)}
                    placeholder="BCEL One / LDB"
                    className="w-full h-10 px-3 rounded-xl bg-slate-50 border border-slate-200 text-sm outline-none focus:border-violet-500"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-slate-500 mb-1">ເລກບັນຊີ / ຊື່ບັນຊີ</label>
                  <input
                    type="text"
                    value={editBankAccount}
                    onChange={(e) => setEditBankAccount(e.target.value)}
                    placeholder="160-12-..."
                    className="w-full h-10 px-3 rounded-xl bg-slate-50 border border-slate-200 text-sm font-mono outline-none focus:border-violet-500"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-slate-500 mb-1">ຊື່ຜູ້ຝາກ (ສົ່ງໃນນາມ)</label>
                  <input
                    type="text"
                    value={editSenderName}
                    onChange={(e) => setEditSenderName(e.target.value)}
                    className="w-full h-10 px-3 rounded-xl bg-slate-50 border border-slate-200 text-sm outline-none focus:border-violet-500"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-slate-500 mb-1">ເບີຜູ້ຝາກ (ສົ່ງໃນນາມ)</label>
                  <input
                    type="tel"
                    value={editSenderPhone}
                    onChange={(e) => setEditSenderPhone(e.target.value)}
                    className="w-full h-10 px-3 rounded-xl bg-slate-50 border border-slate-200 text-sm font-mono outline-none focus:border-violet-500"
                  />
                </div>
              </div>
              <div className="flex justify-end">
                <button
                  type="submit"
                  disabled={savingProfile}
                  className="h-9.5 px-4 rounded-xl bg-violet-600 hover:bg-violet-700 text-white text-xs font-extrabold cursor-pointer disabled:opacity-50"
                >
                  {savingProfile ? 'ກຳລັງບັນທຶກ...' : '💾 ບັນທຶກຂໍ້ມູນ'}
                </button>
              </div>
            </form>

            {/* Payout History */}
            <div className="bg-white rounded-2xl border border-slate-200/80 p-4 sm:p-5 space-y-3 shadow-xs">
              <h3 className="text-sm font-black text-slate-900">📜 ປະຫວັດການຖອນເງິນ</h3>
              {payouts.length === 0 ? (
                <p className="text-xs text-slate-400 text-center py-6">ຍັງບໍ່ມີປະຫວັດການຖອນເງິນ</p>
              ) : (
                <div className="divide-y divide-slate-100">
                  {payouts.map((p) => (
                    <div key={p.id} className="py-3 flex items-center justify-between gap-2 text-xs">
                      <div>
                        <div className="flex items-center gap-2">
                          <span className="font-mono font-black text-sm text-slate-900">
                            {p.amount.toLocaleString()} ₭
                          </span>
                          <span
                            className={`px-2 py-0.5 rounded-full text-[10px] font-extrabold ${
                              p.status === 'paid'
                                ? 'bg-emerald-100 text-emerald-700'
                                : p.status === 'requested'
                                ? 'bg-sky-100 text-sky-700'
                                : 'bg-rose-100 text-rose-700'
                            }`}
                          >
                            {p.status === 'paid'
                              ? 'ໂອນແລ້ວ ✅'
                              : p.status === 'requested'
                              ? 'ລໍຖ້າໂອນ'
                              : 'ປະຕິເສດ'}
                          </span>
                        </div>
                        <p className="text-[11px] text-slate-400 mt-0.5">
                          {p.orderIds.length} ບິນ · {new Date(p.requestedAt).toLocaleString('lo-LA')}
                        </p>
                      </div>
                      {p.slipUrl && (
                        <button
                          type="button"
                          onClick={() => setSlipPreview(p.slipUrl!)}
                          className="px-2.5 py-1.5 rounded-lg bg-indigo-50 text-indigo-700 text-[11px] font-bold cursor-pointer shrink-0"
                        >
                          ເບິ່ງສະລິບ
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}
      </main>

      {/* Mobile Bottom Navigation */}
      <nav className="sm:hidden fixed bottom-0 inset-x-0 z-30 bg-white/95 backdrop-blur-lg border-t border-slate-200 px-2 pb-[env(safe-area-inset-bottom)]">
        <div className="grid grid-cols-4 h-15 items-center">
          {(
            [
              { id: 'dashboard', label: 'ໜ້າຫຼັກ', icon: LayoutDashboard },
              { id: 'catalog', label: 'ສິນຄ້າ', icon: ShoppingBag },
              { id: 'orders', label: 'ອໍເດີ', icon: Package },
              { id: 'wallet', label: 'ກະເປົາ', icon: Wallet },
            ] as const
          ).map((t) => {
            const Icon = t.icon;
            const active = tab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setTab(t.id)}
                className={`flex flex-col items-center justify-center gap-0.5 py-1.5 rounded-xl cursor-pointer ${
                  active ? 'text-violet-700' : 'text-slate-400'
                }`}
              >
                <Icon className="w-5 h-5" />
                <span className={`text-[10px] ${active ? 'font-black' : 'font-semibold'}`}>
                  {t.label}
                </span>
              </button>
            );
          })}
        </div>
      </nav>

      {/* Slip Preview Modal */}
      {slipPreview && (
        <div
          onClick={() => setSlipPreview(null)}
          className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4"
        >
          <div className="relative max-w-sm w-full" onClick={(e) => e.stopPropagation()}>
            <button
              type="button"
              onClick={() => setSlipPreview(null)}
              className="absolute -top-10 right-0 w-8 h-8 rounded-full bg-white/20 text-white flex items-center justify-center cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
            <img src={slipPreview} alt="slip" className="w-full rounded-2xl shadow-2xl" />
          </div>
        </div>
      )}
    </div>
  );
}

export default function AgentPortalPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-slate-50 flex items-center justify-center">
          <div className="w-9 h-9 border-4 border-violet-200 border-t-violet-600 rounded-full animate-spin" />
        </div>
      }
    >
      <AgentPortalContent />
    </Suspense>
  );
}
