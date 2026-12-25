'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { supabase } from '@/app/lib/supabase';
import type { Agent } from '@/app/types';
import { Handshake, User, Package, Phone, Truck, Home, Building2, MapPin, Sparkles, CheckCircle2, XCircle, FileImage, ImagePlus, Check, Trash2, Calendar, Map, Hash, CreditCard, X, ArrowLeft, Link2 } from 'lucide-react';
import { BaseModal } from './BaseModal';
import { ImageGalleryModal, GalleryImage } from './ImageGalleryModal';
import { uploadImageDirect, deleteImageByUrl, deleteImagesByUrls } from '@/app/lib/uploadImage';
import { copyToClipboard } from '@/app/lib/clipboard';
import { CustomSelect } from './CustomSelect';
import { ResilientImage } from './ResilientImage';
import Swal from 'sweetalert2';
import { attachShopMarker, filterWalletsForCurrentShop, filterAgentsForCurrentShop, filterStocksForCurrentShop, getCurrentShopSlug } from '@/app/lib/shopFilter';
import { normalizeLaoPhone, resolvePrimaryAndBackupPhones } from '@/app/lib/phoneUtils';
import {
  DiscountType,
  OrderDiscount,
  parseOrderDiscount,
  setOrderDiscountInNotes,
  computeDiscountAmount,
} from '@/app/lib/discountUtils';
import {
  CLOSED_ORDER_STATUSES,
  getCustomerOrderItemsLink,
  isOrderCustomerItemsAllowed,
  setOrderCustomerItemsAllowedInNotes,
} from '@/app/lib/orderLinkUtils';
import {
  AgentProfile,
  AgentSystemSettings,
  CommissionMode,
  DEFAULT_AGENT_SETTINGS,
  OrderAgentMeta,
  fetchAgentSystemSettings,
  parseAgentRow,
  parseOrderAgentMeta,
  setOrderAgentMetaInNotes,
} from '@/app/lib/agentUtils';
import type { UserAccount } from '@/app/lib/authUtils';
import { getEffectivePermissions } from '@/app/lib/staffUtils';
import {
  type CustomLaoBranch,
  stripVillagePrefix,
  stripDistrictPrefix,
  stripProvincePrefix,
  suggestFromVillageInput,
  inferDistrictAndProvinceFromVillage,
  suggestDistricts,
  inferProvinceFromDistrict,
} from '@/app/lib/laoAddressSmart';
import {
  fetchCustomLaoBranches,
  getCachedCustomLaoBranches,
} from '@/app/lib/laoBranchesStore';


import {
  getEnabledTransportCarriers,
  getLocalTransportPhones,
  normalizeTransportName,
} from '@/app/lib/transportPhones';
const PROVINCES = [
  'ນະຄອນຫຼວງວຽງຈັນ', 'ຜົ້ງສາລີ', 'ຫຼວງນ້ຳທາ', 'ອຸດົມໄຊ', 'ບໍ່ແກ້ວ', 'ຫຼວງພະບາງ', 'ຫົວພັນ', 'ໄຊຍະບູລີ',
  'ຊຽງຂວາງ', 'ວຽງຈັນ', 'ບໍລິຄຳໄຊ', 'ຄຳມ່ວນ', 'ສະຫວັນນະເຂດ', 'ສາລະວັນ', 'ເຊກອງ', 'ຈຳປາສັກ', 'ອັດຕະປື', 'ໄຊສົມບູນ'
];
const PROVINCE_OPTIONS = [
  { value: '', label: '— ບໍ່ທັນລະບຸແຂວງ —' },
  ...PROVINCES.map(p => ({ value: p, label: p }))
];

const cleanTransportName = (val?: string) => normalizeTransportName(val);
const STATUSES = [
  'ຮັບອໍເດີແລ້ວ',
  'ສັ່ງເຄື່ອງແລ້ວ',
  'ເຄື່ອງມາຮອດແລ້ວ',
  'ກຽມສົ່ງເຄື່ອງ',
  'ສົ່ງເຄື່ອງໃຫ້ລູກຄ້າແລ້ວ',
  'ສົ່ງບິນແລ້ວ',
  'ແຈ້ງລູກຄ້າແລ້ວ',
  'ໄດ້ຮັບເງິນແລ້ວ',
  'ສິນຄ້າສະຕັອກ',
  'ຍົກເລີກອໍເດີ'
];
// WALLETS is now loaded dynamically from Firestore (see state below)

interface StockItem {
  id: string;
  itemName: string;
  quantity: number;
  costPrice: number;
  sellingPrice: number;
  imageUrl: string;
}

interface OrderItem {
  id: string;
  name: string;
  description?: string;
  qty: number;
  cost: number;
  price: number;
  imageUrl?: string;
  image_url?: string;
  stockId?: string;
  status?: string;
  added_by?: string;
  _cost_updated_at?: string;
  _cost_by?: string;
  cost_cny?: number;
  _cost_batch_id?: string;
}

interface Expense {
  id: string;
  name: string;
  amount: number;
}

// =====================================================================
// Design tokens — one source of truth so every field/card/button in the
// form shares the exact same height, radius, border and focus treatment.
// =====================================================================
const card = 'bg-white dark:bg-slate-900/40 rounded-2xl border border-slate-200/80 dark:border-slate-700/80 shadow-sm dark:shadow-none';
const pad = 'p-3 sm:p-5 lg:p-7';
const label = 'flex items-center gap-1.5 text-[11px] font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider mb-1.5';
const field =
  'w-full h-10 sm:h-12 bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700/80 rounded-xl px-3 sm:px-4 text-[14px] sm:text-[16px] text-slate-800 dark:text-slate-200 placeholder-slate-400 dark:placeholder-slate-500 outline-none transition-colors duration-150 focus:bg-white dark:focus:bg-slate-800 focus:border-violet-400 dark:focus:border-violet-500 focus:ring-4 focus:ring-violet-500/10 dark:focus:ring-violet-500/20';
const sectionTitle = 'flex items-center gap-2.5 text-[13px] font-bold text-slate-800 dark:text-slate-200 uppercase tracking-wide';
const chip = 'w-9 h-9 rounded-xl flex items-center justify-center shrink-0';
const primaryBtn =
  'inline-flex items-center justify-center gap-2 h-11 px-5 rounded-xl bg-violet-600 text-white text-sm font-bold shadow-md shadow-violet-500/25 hover:bg-violet-700 active:scale-[0.98] transition-all duration-150 disabled:opacity-60 disabled:shadow-none disabled:active:scale-100 motion-reduce:transition-none';
const ghostBtn =
  'inline-flex items-center justify-center gap-2 h-11 px-4 rounded-xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 text-sm font-semibold hover:border-rose-200 dark:hover:border-rose-900 hover:bg-rose-50 dark:hover:bg-rose-900/30 hover:text-rose-600 dark:hover:text-rose-400 active:scale-[0.98] transition-all duration-150 motion-reduce:transition-none';

// --- Pure helpers (module scope — no need to recreate on every render) ---
const formatNumber = (num: number | string) => {
  if (num === null || num === undefined || num === '') return '';
  const str = String(num);
  const parts = str.split('.');
  const intPart = parts[0].replace(/[^0-9-]/g, '');
  const decPart = parts.length > 1 ? '.' + parts[1].replace(/[^0-9]/g, '') : '';
  let formattedInt = intPart;
  if (intPart !== '' && intPart !== '-') {
    formattedInt = intPart.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  }
  return formattedInt + decPart;
};
const parseNumericInput = (val: string): string | null => {
  const raw = val.replace(/,/g, '');
  if (raw === '') return raw;
  if (/^\d*\.?\d*$/.test(raw)) return raw;
  return null;
};

const escapeHtml = (str: string) =>
  String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');

// --- Reusable field primitives ---
function MoneyInput({
  value,
  onChange,
  placeholder = '0',
  className = '',
}: {
  value: string | number;
  onChange: (raw: string) => void;
  placeholder?: string;
  className?: string;
}) {
  return (
    <input
      type="text"
      inputMode="decimal"
      value={value === 0 ? '' : formatNumber(value)}
      onChange={(e) => {
        const raw = parseNumericInput(e.target.value);
        if (raw !== null) onChange(raw);
      }}
      placeholder={placeholder}
      className={`${field} text-right tabular-nums font-bold ${className}`}
    />
  );
}

function SelectField(props: any) {
  return <CustomSelect {...props} />;
}

interface WalletOption {
  id: string;
  name: string;
}

export default function OrderForm({ currentUser, editId, preSelectedAgentId, onSuccess, resetTrigger, onCancel, isActive = true }: { currentUser?: UserAccount | null, editId?: string, preSelectedAgentId?: string, onSuccess?: (savedOrder?: any) => void, resetTrigger?: number, onCancel?: () => void, isActive?: boolean }) {
  const perms = getEffectivePermissions(currentUser);
  const isStaff = Boolean(currentUser?.isStaff);
  const defaultStaffOrderedBy = isStaff ? (currentUser?.staffName || '') : '';
  // --- State ---
  const [loading, setLoading] = useState(false);
  const submittingRef = useRef(false);
  const idempotencyKeyRef = useRef<string>('');
  const loadedUpdatedAtRef = useRef<string | null>(null);
  const remoteModifiedWhileOpenRef = useRef<boolean>(false);
  const selfUpdatingOrderRef = useRef<boolean>(false);
  const [reloadEditNonce, setReloadEditNonce] = useState(0);
  const [orderPublicToken, setOrderPublicToken] = useState<string>('');
  const [uploadingItemId, setUploadingItemId] = useState<string | null>(null);
  
  // AI Scan State
  const [isAIScanning, setIsAIScanning] = useState(false);
  
  // Announcement Modal State
  const [isAnnounceModalOpen, setIsAnnounceModalOpen] = useState(false);
  const [announceText, setAnnounceText] = useState('');
  const [isSavingAnnounce, setIsSavingAnnounce] = useState(false);

  // Load existing order for edit
  useEffect(() => {
      if (!editId) {
        const quickCust = typeof window !== 'undefined' ? localStorage.getItem('quickOrderCustomer') : null;
        if (quickCust && typeof window !== 'undefined') localStorage.removeItem('quickOrderCustomer');
        let initialPlatform = '';
        let initialCustName = quickCust || '';
        if (quickCust) {
          const match = quickCust.match(/^(Fb|FB|fb|TK|Tk|tk|TT|tt|ເຟສ|ຕຕ)\s*:\s*(.*)$/i);
          if (match) {
            const p = match[1].toUpperCase();
            if (p === 'FB' || match[1] === 'ເຟສ') initialPlatform = 'Fb';
            else if (p === 'TK' || p === 'TT' || match[1] === 'ຕຕ') initialPlatform = 'TK';
            initialCustName = match[2].trim();
          } else {
            initialPlatform = 'Fb';
          }
        }
        setCustomerPlatform(initialPlatform);
        setCustomerName(initialCustName); setPhone(''); setCustomerPhone(''); setAgentId(preSelectedAgentId || ''); setVillage(''); setDistrict('');
        setAgentCommMode('percent'); setAgentCommRate(''); setAgentCustomComm(''); setShipAsAgent(agentSettings.defaultShipAsAgent);
        setItems([{ id: Date.now().toString(), name: '', qty: 1, cost: 0, price: 0, status: 'ຮັບອໍເດີແລ້ວ' }]);
        setDeposit(''); setDiscountType('amount'); setDiscountValue(''); setShippingFee(''); setPaymentMethod('COD');
        setExpenses([]); setExpenseName(''); setExpenseAmount('');
        setImageUrl('');
        setImagePreviewUrl((prev) => {
          if (prev && prev.startsWith('blob:')) URL.revokeObjectURL(prev);
          return '';
        });
        setOrderedBy(defaultStaffOrderedBy);
        setOrderNotes('');
        setOrderPublicToken('');
        loadedUpdatedAtRef.current = null;
        remoteModifiedWhileOpenRef.current = false;
        idempotencyKeyRef.current =
          typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
            ? crypto.randomUUID()
            : `ord-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
        setMessage({ type: '', text: '' });
        
        const t = new Date();
        setOrderDate(`${t.getFullYear()}-${(t.getMonth()+1).toString().padStart(2,'0')}-${t.getDate().toString().padStart(2,'0')}`);
        setStatus(STATUSES[0]);
        setTransport('');
        setProvince('');
        return;
      }
    let cancelled = false;
    setImagePreviewUrl((prev) => {
      if (prev && prev.startsWith('blob:')) URL.revokeObjectURL(prev);
      return '';
    });
    const fetchOrder = async () => {
      try {
        const { data: d, error } = await supabase.from('orders').select('*').eq('id', editId).single();
        if (cancelled) return;
        if (d && !error) {
          const rawName = d.customer_name || '';
          let editPlatform = '';
          let editName = rawName;
          const match = rawName.match(/^(Fb|FB|fb|TK|Tk|tk|TT|tt|ເຟສ|ຕຕ)\s*:\s*(.*)$/i);
          if (match) {
            const p = match[1].toUpperCase();
            if (p === 'FB' || match[1] === 'ເຟສ') editPlatform = 'Fb';
            else if (p === 'TK' || p === 'TT' || match[1] === 'ຕຕ') editPlatform = 'TK';
            editName = match[2].trim();
          }
          setCustomerPlatform(editPlatform);
          setCustomerName(editName);
          setPhone(normalizeLaoPhone(d.phone));
          setCustomerPhone(normalizeLaoPhone(d.customer_phone));
          setTransport(cleanTransportName(d.transport) || '');
          setVillage(d.village || '');
          setDistrict(d.district || '');
          setProvince(d.province || '');
          setOrderDate(d.order_date || (() => {
            const t = new Date();
            return `${t.getFullYear()}-${(t.getMonth()+1).toString().padStart(2,'0')}-${t.getDate().toString().padStart(2,'0')}`;
          })());
          setStatus(d.status || STATUSES[0]);
          setWallet(d.wallet || '');
          setPaymentMethod(d.payment_method || 'COD');
          setDeposit(d.deposit?.toString() || '');
          setShippingFee(d.shipping_fee?.toString() || '');
          const usedItemIds = new Set<string>();
          setItems(d.items?.length 
            ? d.items.map((it: any) => {
                const { image_url: legacyImgUrl, image: legacyImg, ...restIt } = it || {};
                const id = it.id && !usedItemIds.has(it.id) ? it.id : crypto.randomUUID();
                usedItemIds.add(id);
                return {
                  ...restIt,
                  id,
                  description: it.description || '',
                  imageUrl: it.imageUrl || legacyImgUrl || legacyImg || '',
                  status: it.status || d.status || 'ຮັບອໍເດີແລ້ວ'
                };
              }) 
            : [{ id: Date.now().toString(), name: '', description: '', qty: 1, cost: 0, price: 0, status: 'ຮັບອໍເດີແລ້ວ' }]
          );
          setExpenses(d.expenses || []);
          setImageUrl(d.image_url || '');
          setAgentId(d.agent_id || '');
          setOrderedBy(d.ordered_by || '');
          setOrderNotes(d.notes || '');
          setOrderPublicToken(d.public_token || '');
          loadedUpdatedAtRef.current = d.updated_at || null;
          remoteModifiedWhileOpenRef.current = false;
          const parsedDisc = parseOrderDiscount(d.notes);
          if (parsedDisc) {
            setDiscountType(parsedDisc.type);
            setDiscountValue(String(parsedDisc.value));
          } else {
            setDiscountType('amount');
            setDiscountValue('');
          }
          const parsedAg = parseOrderAgentMeta(d.notes);
          if (parsedAg) {
            setAgentCommMode(parsedAg.mode || 'percent');
            if (parsedAg.ratePercent !== undefined && parsedAg.ratePercent !== null) {
              setAgentCommRate(String(parsedAg.ratePercent));
            }
            if (parsedAg.mode === 'custom' && parsedAg.commission !== undefined) {
              setAgentCustomComm(String(parsedAg.commission));
            } else {
              setAgentCustomComm('');
            }
            setShipAsAgent(parsedAg.shipAsAgent !== false);
          } else {
            setAgentCommMode('percent');
            setAgentCommRate('');
            setAgentCustomComm('');
            setShipAsAgent(true);
          }
        }
      } catch (err) {
        console.error('Error loading order:', err);
      }
    };
    fetchOrder();
    return () => {
      cancelled = true;
    };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editId, resetTrigger, reloadEditNonce]);

  // Track genuine concurrent updates from another device/customer while editing this order
  useEffect(() => {
    if (!editId || !isActive) return;
    const ch = supabase
      .channel(`order_form_watch_${editId}`)
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'orders' }, (payload) => {
        if (selfUpdatingOrderRef.current) return;
        const rowId = String((payload.new as { id?: string } | null)?.id || '').trim();
        if (rowId && rowId === editId) {
          remoteModifiedWhileOpenRef.current = true;
        }
      })
      .subscribe();
    return () => {
      supabase.removeChannel(ch);
    };
  }, [editId, isActive]);

  // Stock & Agent data
  const [stocks, setStocks] = useState<StockItem[]>([]);
  const [agents, setAgents] = useState<Agent[]>([]);
  const [agentProfiles, setAgentProfiles] = useState<AgentProfile[]>([]);
  const [agentSettings, setAgentSettings] = useState<AgentSystemSettings>(DEFAULT_AGENT_SETTINGS);
  const [agentId, setAgentId] = useState<string>('');
  const [agentCommMode, setAgentCommMode] = useState<CommissionMode>('percent');
  const [agentCommRate, setAgentCommRate] = useState<string>('');
  const [agentCustomComm, setAgentCustomComm] = useState<string>('');
  const [shipAsAgent, setShipAsAgent] = useState<boolean>(true);
  const [showStockModal, setShowStockModal] = useState(false);
  const [stockSearch, setStockSearch] = useState('');

  const handleSelectFromStock = (stock: StockItem) => {
    const newItem: OrderItem = {
      id: Date.now().toString(),
      name: stock.itemName,
      qty: 1,
      cost: stock.costPrice,
      _cost_updated_at: stock.costPrice > 0 ? new Date().toISOString() : undefined,
      _cost_by: currentUser?.staffName || orderedBy || '',
      price: stock.sellingPrice,
      imageUrl: stock.imageUrl,
      stockId: stock.id,
      status: 'ຮັບອໍເດີແລ້ວ'
    };
    if (items.length === 1 && items[0].name === '' && items[0].cost === 0 && items[0].price === 0) {
      setItems([newItem]);
    } else {
      setItems([...items, newItem]);
    }
    setShowStockModal(false);
    setStockSearch('');
  };


  useEffect(() => {
    if (!isActive) return;
    const fetchStocks = async () => {
      const { data, error } = await supabase.from('stocks').select('*');
      if (data && !error) {
        const filtered = filterStocksForCurrentShop(data);
        setStocks(filtered.map(d => ({
          id: d.id,
          itemName: d.item_name || '',
          quantity: Number(d.quantity) || 0,
          costPrice: Number(d.cost_price) || 0,
          sellingPrice: Number(d.selling_price) || 0,
          imageUrl: d.image_url || ''
        } as StockItem)));
      }
    };
    fetchStocks();
    const channel = supabase.channel('form_stocks')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'stocks' }, fetchStocks)
      .subscribe();
    return () => { supabase.removeChannel(channel); };
  }, [isActive]);

  useEffect(() => {
    if (!isActive) return;
    const fetchAgents = async () => {
      const [settings, { data, error }] = await Promise.all([
        fetchAgentSystemSettings(),
        supabase.from('agents').select('*'),
      ]);
      setAgentSettings(settings);
      if (data && !error) {
        const filtered = filterAgentsForCurrentShop(data);
        const profiles = filtered.map((d) => parseAgentRow(d, settings));
        setAgentProfiles(profiles);
        setAgents(filtered.map(d => ({
          id: d.id,
          agent_name: d.agent_name || d.name,
          phone: d.phone,
          level: d.level,
          total_sales: d.total_sales || d.initial_sales,
          notes: d.notes || '',
          created_at: d.join_date || d.created_at
        } as Agent)));
      }
    };
    fetchAgents();
    const channel = supabase.channel('form_agents')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'agents' }, fetchAgents)
      .subscribe();
    return () => { supabase.removeChannel(channel); };
  }, [isActive]);

  const selectedAgentProfile = agentProfiles.find((a) => a.id === agentId) || null;
  const effectiveFormRate = agentCommRate !== ''
    ? Math.max(0, Math.min(90, Number(agentCommRate) || 0))
    : (selectedAgentProfile?.effectiveRate ?? agentSettings.generalRate);

  const [message, setMessage] = useState({ type: '', text: '' });

  // Dynamic wallets from Firestore
  const [walletOptions, setWalletOptions] = useState<WalletOption[]>([]);

  // Customer & Order
  const [customerPlatform, setCustomerPlatform] = useState('');
  const [customerName, setCustomerName] = useState('');
  const [phone, setPhone] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [transport, setTransport] = useState('');
  const [village, setVillage] = useState('');
  const [district, setDistrict] = useState('');
  const [province, setProvince] = useState('');
  const [villageFocused, setVillageFocused] = useState(false);
  const [districtFocused, setDistrictFocused] = useState(false);
  const [customBranches, setCustomBranches] = useState<CustomLaoBranch[]>(() =>
    getCachedCustomLaoBranches()
  );

  useEffect(() => {
    let active = true;
    void fetchCustomLaoBranches({ force: true }).then((rows) => {
      if (active) setCustomBranches(rows);
    });
    return () => {
      active = false;
    };
  }, []);

  const villageSuggestions = useMemo(
    () =>
      suggestFromVillageInput(village, {
        currentProvince: province,
        customBranches,
        limit: 5,
      }),
    [village, province, customBranches]
  );

  const districtSuggestions = useMemo(
    () => suggestDistricts(district, province, 6),
    [district, province]
  );

  const handleVillageBlur = () => {
    setVillageFocused(false);
    const cleaned = stripVillagePrefix(village);
    if (cleaned !== village) setVillage(cleaned);
    if (cleaned) {
      const inferred = inferDistrictAndProvinceFromVillage(cleaned, {
        currentProvince: province,
        customBranches,
      });
      if (inferred) {
        if (!district.trim()) setDistrict(inferred.district);
        if (!province.trim()) setProvince(inferred.province);
      }
    }
  };

  const handleDistrictBlur = () => {
    setDistrictFocused(false);
    const cleaned = stripDistrictPrefix(district);
    if (cleaned !== district) setDistrict(cleaned);
    if (cleaned && !province.trim()) {
      const inferred = inferProvinceFromDistrict(cleaned);
      if (inferred) {
        setDistrict(inferred.district);
        setProvince(inferred.province);
      }
    }
  };
  const [orderedBy, setOrderedBy] = useState(defaultStaffOrderedBy);

  useEffect(() => {
    if (!editId && defaultStaffOrderedBy && !orderedBy) {
      setOrderedBy(defaultStaffOrderedBy);
    }
  }, [editId, defaultStaffOrderedBy]);

  const today = new Date();
  const [orderDate, setOrderDate] = useState(
    `${today.getFullYear()}-${(today.getMonth()+1).toString().padStart(2,'0')}-${today.getDate().toString().padStart(2,'0')}`
  );
  const [status, setStatus] = useState(STATUSES[0]);
  const [wallet, setWallet] = useState('');
  const [paymentMethod, setPaymentMethod] = useState<'COD' | 'ຈ່າຍແລ້ວ'>('COD');
  const [deposit, setDeposit] = useState<string>('');
  const DEFAULT_DEPOSIT_PRESETS = [20000, 50000, 100000];
  const [depositPresets, setDepositPresets] = useState<number[]>(DEFAULT_DEPOSIT_PRESETS);
  const [editingDepositPresets, setEditingDepositPresets] = useState(false);
  const [depositPresetDrafts, setDepositPresetDrafts] = useState<string[]>(['20000', '50000', '100000']);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    try {
      const slug = getCurrentShopSlug() || 'namfon';
      const raw = localStorage.getItem(`deposit_presets_${slug}`);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed) && parsed.length > 0) {
          const valid = parsed
            .map((v) => Math.max(0, Math.round(Number(v) || 0)))
            .filter((v) => v > 0)
            .slice(0, 3);
          if (valid.length > 0) {
            setDepositPresets(valid);
            setDepositPresetDrafts([
              String(valid[0] || 20000),
              String(valid[1] || 50000),
              String(valid[2] || 100000),
            ]);
          }
        }
      }
    } catch {
      // ignore storage errors
    }
  }, []);

  const handleSaveDepositPresets = () => {
    const cleaned = depositPresetDrafts
      .map((raw) => Math.max(0, Math.round(Number(String(raw).replace(/[^0-9]/g, '')) || 0)))
      .filter((v) => v > 0);
    const next = cleaned.length > 0 ? cleaned : DEFAULT_DEPOSIT_PRESETS;
    setDepositPresets(next);
    setDepositPresetDrafts([
      String(next[0] ?? ''),
      String(next[1] ?? ''),
      String(next[2] ?? ''),
    ]);
    if (typeof window !== 'undefined') {
      try {
        const slug = getCurrentShopSlug() || 'namfon';
        localStorage.setItem(`deposit_presets_${slug}`, JSON.stringify(next));
      } catch {}
    }
    setEditingDepositPresets(false);
  };

  const formatDepositChip = (amount: number) => {
    if (amount >= 1000 && amount % 1000 === 0) {
      return `${(amount / 1000).toLocaleString()}K`;
    }
    return amount.toLocaleString();
  };

  const [discountType, setDiscountType] = useState<DiscountType>('amount');
  const [discountValue, setDiscountValue] = useState<string>('');
  const [shippingFee, setShippingFee] = useState<string>('');

  // Items & Expenses
  const [items, setItems] = useState<OrderItem[]>([{ id: Date.now().toString(), name: '', qty: 1, cost: 0, price: 0 }]);
  const [orderNotes, setOrderNotes] = useState<string>('');
  const [copiedCustomerItemsLink, setCopiedCustomerItemsLink] = useState(false);
  const [expenses, setExpenses] = useState<Expense[]>([]);
  const [expenseName, setExpenseName] = useState('');
  const [expenseAmount, setExpenseAmount] = useState('');

  const [imageUrl, setImageUrl] = useState<string>('');
  const [imagePreviewUrl, setImagePreviewUrl] = useState<string>('');
  const [isUploading, setIsUploading] = useState<boolean>(false);
  const [galleryImages, setGalleryImages] = useState<GalleryImage[]>([]);
  const [galleryIndex, setGalleryIndex] = useState(0);

  // Load wallets from Firestore
  useEffect(() => {
    if (!isActive) return;
    const fetchWallets = async () => {
      const { data, error } = await supabase.from('wallets').select('*').order('created_at', { ascending: true });
      if (data && !error) {
        const filtered = filterWalletsForCurrentShop(data);
        const list: WalletOption[] = filtered.map(d => ({ id: d.id, name: d.name }));
        setWalletOptions(list);
        setWallet(prev => prev || list[0]?.name || '');
      }
    };
    fetchWallets();
    const channel = supabase.channel('form_wallets')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'wallets' }, fetchWallets)
      .subscribe();
    return () => { supabase.removeChannel(channel); };
  }, [isActive]);

  useEffect(() => {
    return () => {
      if (imagePreviewUrl) {
        URL.revokeObjectURL(imagePreviewUrl);
      }
    };
  }, [imagePreviewUrl]);

  const resetForm = () => {
    setCustomerPlatform('');
    setCustomerName(''); setPhone(''); setCustomerPhone(''); setAgentId(''); setVillage(''); setDistrict('');
    setAgentCommMode('percent'); setAgentCommRate(''); setAgentCustomComm(''); setShipAsAgent(agentSettings.defaultShipAsAgent);
    setItems([{ id: Date.now().toString(), name: '', description: '', qty: 1, cost: 0, price: 0 }]);
    setOrderNotes('');
    setDeposit(''); setDiscountType('amount'); setDiscountValue(''); setShippingFee(''); setPaymentMethod('COD');
    setExpenses([]); setExpenseName(''); setExpenseAmount('');
    setImageUrl('');
    if (imagePreviewUrl) {
      URL.revokeObjectURL(imagePreviewUrl);
      setImagePreviewUrl('');
    }
    setMessage({ type: '', text: '' });
    const t = new Date();
    setOrderDate(`${t.getFullYear()}-${(t.getMonth()+1).toString().padStart(2,'0')}-${t.getDate().toString().padStart(2,'0')}`);
    setStatus(STATUSES[0]);
    setOrderedBy(defaultStaffOrderedBy);
    setTransport('');
    setProvince('');
  };

  const handleManualResetForm = () => {
    if (editId) {
      // In edit mode, reload latest order data from DB instead of clearing all fields to blank
      setMessage({ type: '', text: '' });
      setReloadEditNonce((n) => n + 1);
      return;
    }
    // Clean up unsaved draft images from R2/Storage when user manually clears a new order form
    const draftUrls: (string | undefined)[] = [imageUrl];
    for (const it of items) {
      if (!it.stockId && it.imageUrl) draftUrls.push(it.imageUrl);
    }
    void deleteImagesByUrls(draftUrls);
    resetForm();
  };

  const handleImageUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (!file.type.startsWith('image/')) {
      setMessage({ type: 'error', text: 'ກະລຸນາເລືອກໄຟລ໌ຮູບພາບເທົ່ານັ້ນ' });
      return;
    }

    if (imagePreviewUrl) {
      URL.revokeObjectURL(imagePreviewUrl);
    }

    const prevImageUrl = imageUrl;
    const previewUrl = URL.createObjectURL(file);
    setImagePreviewUrl(previewUrl);
    setImageUrl('');
    setIsUploading(true);
    setMessage({ type: '', text: '' });

    try {
      const url = await uploadImageDirect(file);
      setImageUrl(url);
      if (prevImageUrl && prevImageUrl !== url) {
        void deleteImageByUrl(prevImageUrl);
      }
      setMessage({ type: 'success', text: 'ອັບໂຫຼດຮູບສຳເລັດ!' });
      setTimeout(() => setMessage({ type: '', text: '' }), 2500);
    } catch (err) {
      console.error('Error uploading image:', err);
      setMessage({ type: 'error', text: `❌ ເກີດຂໍ້ຜິດພາດໃນການອັບໂຫຼດຮູບ: ${err instanceof Error ? err.message : 'Unknown error'}` });
    } finally {
      setIsUploading(false);
      e.target.value = '';
    }
  };

  const removeImage = () => {
    if (imageUrl) {
      void deleteImageByUrl(imageUrl);
    }
    if (imagePreviewUrl) {
      URL.revokeObjectURL(imagePreviewUrl);
      setImagePreviewUrl('');
    }
    setImageUrl('');
  };

  // --- Items Logic ---
  const updateItem = (id: string, fieldName: keyof OrderItem, val: string | number) => {
    const nextItems = items.map(item => {
      if (item.id !== id) return item;
      const safeVal =
        fieldName === 'qty'
          ? Math.max(0, Math.floor(Number(val) || 0))
          : val;
      const updated: OrderItem = { ...item, [fieldName]: safeVal };
      if (fieldName === 'imageUrl') {
        delete updated.image_url;
      }

      // Auto-update specific item status when cost is added or removed
      if (fieldName === 'cost') {
        const numVal = Number(val) || 0;
        if (numVal !== Number(item.cost || 0)) {
          updated._cost_updated_at = new Date().toISOString();
          updated._cost_by = currentUser?.staffName || orderedBy || '';
          delete updated.cost_cny;
          delete updated._cost_batch_id;
        }
        if (numVal > 0 && (!item.status || item.status === 'ຮັບອໍເດີແລ້ວ')) {
          updated.status = 'ສັ່ງເຄື່ອງແລ້ວ';
        } else if (numVal <= 0 && item.status === 'ສັ່ງເຄື່ອງແລ້ວ') {
          updated.status = 'ຮັບອໍເດີແລ້ວ';
        }
      }
      return updated;
    });

    setItems(nextItems);

    // Synchronize overall order status outside the state updater to keep updaters pure
    const allItemsOrdered = nextItems.every(it =>
      it.status && it.status !== 'ຮັບອໍເດີແລ້ວ' && it.status !== 'ຍົກເລີກອໍເດີ'
    );
    const noItemsOrdered = nextItems.every(it =>
      !it.status || it.status === 'ຮັບອໍເດີແລ້ວ'
    );

    if (allItemsOrdered && status === 'ຮັບອໍເດີແລ້ວ') {
      setStatus('ສັ່ງເຄື່ອງແລ້ວ');
    } else if (noItemsOrdered && status !== 'ຮັບອໍເດີແລ້ວ' && status !== 'ຍົກເລີກອໍເດີ') {
      setStatus('ຮັບອໍເດີແລ້ວ');
    }
  };

  const applyStockToItem = (id: string, stock: StockItem) => {
    const recordedAt = new Date().toISOString();
    setItems(prev => prev.map(item => item.id === id ? {
      ...item,
      name: stock.itemName,
      cost: stock.costPrice || 0,
      price: stock.sellingPrice || 0,
      imageUrl: stock.imageUrl || '',
      stockId: stock.id,
      _cost_updated_at: stock.costPrice > 0 ? recordedAt : undefined,
      _cost_by: currentUser?.staffName || orderedBy || '',
      _cost_batch_id: undefined,
      cost_cny: undefined,
    } : item));
  };

  const handleItemImageUpload = async (id: string, e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    const prevItem = items.find(i => i.id === id);
    const prevUrl = !prevItem?.stockId ? (prevItem?.imageUrl || prevItem?.image_url || '') : '';
    setUploadingItemId(id);
    try {
      const url = await uploadImageDirect(file);
      setItems((prev) =>
        prev.map((item) => {
          if (item.id !== id) return item;
          const nextItem: OrderItem = { ...item, imageUrl: url };
          delete nextItem.image_url;
          return nextItem;
        })
      );
      if (prevUrl && prevUrl !== url) {
        void deleteImageByUrl(prevUrl);
      }
      
      setMessage({ type: 'success', text: 'ອັບໂຫຼດຮູບສຳເລັດ' });
      setTimeout(() => setMessage({ type: '', text: '' }), 3000);
    } catch (error) {
      console.error('Error uploading image:', error);
      setMessage({ type: 'error', text: 'ເກີດຂໍ້ຜິດພາດໃນການອັບໂຫຼດຮູບ' });
      setTimeout(() => setMessage({ type: '', text: '' }), 3000);
    } finally {
      setUploadingItemId(null);
    }
  };


  const handleBulkImageUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    if (!files.length) return;

    setLoading(true);
    setMessage({ type: 'info', text: 'ກຳລັງອັບໂຫຼດຮູບພາບ...' });
    
    try {
      const newItems: OrderItem[] = [];
      for (const file of files) {
        const url = await uploadImageDirect(file);
        newItems.push({
          id: Date.now().toString() + Math.random().toString(36).substr(2, 9),
          name: '',
          qty: 1,
          cost: 0,
          price: 0,
          imageUrl: url,
          status: 'ຮັບອໍເດີແລ້ວ'
        });
      }
      
      setItems(prev => {
        if (prev.length === 1 && prev[0].name === '' && prev[0].cost === 0 && prev[0].price === 0 && !prev[0].imageUrl) {
          return newItems;
        }
        return [...prev, ...newItems];
      });
      
      setMessage({ type: 'success', text: `ອັບໂຫຼດສຳເລັດ ${newItems.length} ຮູບພາບ!` });
    } catch (error) {
      console.error(error);
      setMessage({ type: 'error', text: 'ເກີດຂໍ້ຜິດພາດໃນການອັບໂຫຼດບາງຮູບພາບ' });
    } finally {
      setLoading(false);
      setTimeout(() => setMessage({ type: '', text: '' }), 3000);
    }
  };

    const removeItem = async (id: string) => {
    if (items.length <= 1) return;
    
    const itemToDelete = items.find(i => i.id === id);
    if (!itemToDelete) return;
    
    const itemName = itemToDelete.name ? `"${itemToDelete.name}"` : 'ລາຍການນີ້';
    
    const result = await Swal.fire({
      title: '🗑️ ຍືນຍັນການລຶບ?',
      html: `ຕ້ອງການລຶບ <b>${escapeHtml(itemName)}</b> ອອກຈາກອໍເດີ ຫຼືບໍ່?`,
      icon: 'warning',
      showCancelButton: true,
      confirmButtonText: '✅ ລຶບເລີຍ',
      cancelButtonText: '❌ ຍົກເລີກ',
      confirmButtonColor: '#ef4444',
      cancelButtonColor: '#64748b',
      
      customClass: { popup: 'rounded-2xl' }
    });
    
    if (result.isConfirmed) {
      if (itemToDelete.imageUrl && !itemToDelete.stockId) {
        void deleteImageByUrl(itemToDelete.imageUrl);
      }
      setItems(items => items.filter(item => item.id !== id));
    }
  };

  const confirmDeleteItemImage = async (id: string, name?: string) => {
    const targetItem = items.find(i => i.id === id);
    const itemName = name ? `"${name}"` : 'ລາຍການນີ້';
    const result = await Swal.fire({
      title: '🗑️ ຍືນຍັນການລຶບຮູບ?',
      html: `ຕ້ອງການລຶບຮູບພາບຂອງ <b>${escapeHtml(itemName)}</b> ອອກແທ້ບໍ?`,
      icon: 'warning',
      showCancelButton: true,
      confirmButtonText: '✅ ລຶບຮູບເລີຍ',
      cancelButtonText: '❌ ຍົກເລີກ',
      confirmButtonColor: '#ef4444',
      cancelButtonColor: '#64748b',
      customClass: { popup: 'rounded-2xl' },
    });
    if (result.isConfirmed) {
      if (targetItem?.imageUrl && !targetItem?.stockId) {
        void deleteImageByUrl(targetItem.imageUrl);
      }
      updateItem(id, 'imageUrl', '');
    }
  };

  const openItemGallery = (clickedItemId: string) => {
    const imgs: GalleryImage[] = [];
    let targetIndex = 0;
    items.forEach((it, idx) => {
      if (it.imageUrl) {
        if (it.id === clickedItemId) targetIndex = imgs.length;
        imgs.push({
          url: it.imageUrl,
          title: it.name || `ສິນຄ້າ #${idx + 1}`,
          subtitle: `ຈຳນວນ: x${it.qty || 1}`,
        });
      }
    });
    if (imgs.length > 0) {
      setGalleryImages(imgs);
      setGalleryIndex(targetIndex);
    }
  };
  const addItem = () => {
    setItems([...items, { id: Date.now().toString() + Math.random().toString(36).substr(2, 5), name: '', description: '', qty: 1, cost: 0, price: 0, status: 'ຮັບອໍເດີແລ້ວ' }]);
  };

  /* AI Scan removed */;

  // --- Expenses Logic ---
  const addExpense = () => {
    if (!expenseName.trim() || !expenseAmount) return;
    setExpenses([...expenses, { id: Date.now().toString(), name: expenseName, amount: Number(expenseAmount) }]);
    setExpenseName('');
    setExpenseAmount('');
  };
  const removeExpense = (id: string) => {
    setExpenses(expenses.filter(e => e.id !== id));
  };

  // --- Calculations (unchanged) ---
  const activeItems = items.filter(item => item.status !== 'ຍົກເລີກອໍເດີ');
  const itemsSubtotal = activeItems.reduce((sum, item) => sum + (item.price * item.qty), 0);
  const parsedDiscountNum = Math.max(0, Number(discountValue) || 0);
  const activeDiscount: OrderDiscount | null =
    parsedDiscountNum > 0
      ? {
          type: discountType,
          value: discountType === 'percent' ? Math.min(100, parsedDiscountNum) : Math.round(parsedDiscountNum),
        }
      : null;
  const discountAmount = computeDiscountAmount(itemsSubtotal, activeDiscount);
  const totalSales = Math.max(0, itemsSubtotal - discountAmount);
  const totalCost = activeItems.reduce((sum, item) => sum + (item.cost * item.qty), 0);
  const totalShipping = Number(shippingFee) || 0;
  const totalExpenses = expenses.reduce((sum, e) => sum + e.amount, 0);
  const totalProfit = totalSales - totalCost - totalShipping - totalExpenses;
  const totalOutlay = totalCost + totalShipping + totalExpenses;
  const imageSource = imagePreviewUrl || imageUrl;

  // --- Save Action ---
  const handleSave = async () => {
    if (submittingRef.current || loading) return;
    submittingRef.current = true;
    setLoading(true);
    let handedOffToResetTimer = false;
    try {
      const generatedId = editId || crypto.randomUUID();
      const nonBlankItems = items.filter((it) => {
        const hasText = Boolean(it.name?.trim() || it.description?.trim());
        const hasImg = Boolean(it.imageUrl || it.image_url);
        const hasMoney = Number(it.price) > 0 || Number(it.cost) > 0;
        return hasText || hasImg || hasMoney;
      });
      const firstItem = nonBlankItems[0] || { name: '', price: 0 };
      const finalItems = nonBlankItems.map((it) => {
        const cleanItem: Record<string, any> = {
          ...it,
          qty: Math.max(1, Number(it.qty) || 1),
          description: it.description?.trim() || '',
          imageUrl: (it.imageUrl || '').trim(),
          status: it.status || (editId ? 'ຮັບອໍເດີແລ້ວ' : (status || 'ຮັບອໍເດີແລ້ວ')),
        };
        delete cleanItem.image_url;
        delete cleanItem.image;
        return cleanItem;
      });

      const trimmedName = (customerName || '').trim();
      let finalCustomerName = trimmedName;
      if (customerPlatform) {
        const stripped = trimmedName.replace(/^(fb|tk|tt|facebook|tiktok|ເຟສ|ຕຕ)\s*:\s*/i, '');
        finalCustomerName = stripped ? `${customerPlatform}: ${stripped}` : `${customerPlatform}: ລູກຄ້າທົ່ວໄປ`;
      } else {
        finalCustomerName = trimmedName || 'ລູກຄ້າທົ່ວໄປ';
      }

      let computedNotes = editId ? orderNotes : '';
      if (agentId && selectedAgentProfile) {
        const existingMeta = parseOrderAgentMeta(orderNotes);
        const calcCommission =
          agentCommMode === 'custom'
            ? Math.max(0, Math.round(Number(agentCustomComm) || 0))
            : Math.max(0, Math.round((Number(totalSales) * effectiveFormRate) / 100));
        const nextAgentMeta: OrderAgentMeta = {
          agentId: selectedAgentProfile.id,
          agentName: selectedAgentProfile.agentName,
          agentCode: selectedAgentProfile.code,
          senderName: selectedAgentProfile.senderName || selectedAgentProfile.agentName,
          senderPhone: selectedAgentProfile.senderPhone || selectedAgentProfile.phone,
          shipAsAgent,
          mode: agentCommMode,
          ratePercent: effectiveFormRate,
          commission: calcCommission,
          wholesaleTotal: Math.max(0, Math.round(Number(totalSales) - calcCommission)),
          source: existingMeta?.source || 'admin',
          ...(existingMeta?.payoutId && existingMeta.agentId === selectedAgentProfile.id
            ? { payoutId: existingMeta.payoutId, paidAt: existingMeta.paidAt }
            : {}),
        };
        computedNotes = setOrderAgentMetaInNotes(computedNotes, nextAgentMeta);
      } else {
        computedNotes = setOrderAgentMetaInNotes(computedNotes, null);
      }
      computedNotes = setOrderDiscountInNotes(computedNotes, activeDiscount);
      if (currentUser?.isStaff && currentUser.staffId) {
        const staffTag = `[STAFF:${currentUser.staffId}]`;
        if (!computedNotes.includes('[STAFF:')) {
          computedNotes = computedNotes ? `${computedNotes} ${staffTag}` : staffTag;
        }
      }

      const resolvedPhones = resolvePrimaryAndBackupPhones(phone, customerPhone);

      const numericDeposit = Number(deposit) || 0;
      const effectivePaymentMethod =
        numericDeposit > 0 && Number(totalSales) > 0 && numericDeposit < Number(totalSales)
          ? 'COD'
          : paymentMethod;

      const orderData: Record<string, any> = {
        id: generatedId,
        customer_name: finalCustomerName,
        product_name: firstItem.name,
        size: 'N/A',
        price: Number(totalSales),
        total_sales: Number(totalSales),
        payment_method: effectivePaymentMethod,
        status: status,
        phone: resolvedPhones.phone,
        customer_phone: resolvedPhones.customerPhone || null,
        transport,
        village: stripVillagePrefix(village),
        district: stripDistrictPrefix(district),
        province: stripProvincePrefix(province),
        order_date: orderDate,
        wallet,
        deposit: Number(deposit) || 0,
        shipping_fee: totalShipping,
        items: finalItems,
        expenses: expenses,
        total_cost: totalCost,
        total_profit: totalProfit,
        total_expenses: totalExpenses,
        image_url: imageUrl || '',
        agent_id: agentId || null,
        is_pre_order: agentId ? true : false,
        ordered_by: orderedBy || defaultStaffOrderedBy || '',
        ...(editId || computedNotes ? { notes: computedNotes } : {}),
      };

      const finalOrderData = attachShopMarker(orderData);

      if (editId) {
        const nextUpdatedAt = new Date().toISOString();
        const runOrderUpdate = async (withUpdatedAtGuard: boolean) => {
          const payload = { ...finalOrderData, updated_at: nextUpdatedAt };
          let q = supabase.from('orders').update(payload).eq('id', editId);
          if (withUpdatedAtGuard && loadedUpdatedAtRef.current) {
            q = q.eq('updated_at', loadedUpdatedAtRef.current);
          }
          let res = await q.select('*');
          if (res.error && res.error.message?.includes('shop_id')) {
            delete finalOrderData.shop_id;
            const retryPayload = { ...finalOrderData, updated_at: nextUpdatedAt };
            let rq = supabase.from('orders').update(retryPayload).eq('id', editId);
            if (withUpdatedAtGuard && loadedUpdatedAtRef.current) {
              rq = rq.eq('updated_at', loadedUpdatedAtRef.current);
            }
            res = await rq.select('*');
          }
          return res;
        };

        selfUpdatingOrderRef.current = true;
        let updatedRows: any[] | null = null;
        let updateError: any = null;
        try {
          // 1. Try optimistic concurrency update first (with full `.select('*')` so D1 mirror receives the complete row)
          const first = await runOrderUpdate(Boolean(loadedUpdatedAtRef.current));
          updatedRows = first.data;
          updateError = first.error;

          // 2. If 0 rows matched on Supabase, check whether a genuine concurrent edit occurred while open.
          //    If NOT, the mismatch is due to prior D1 vs Supabase `updated_at` drift (e.g. customer link submit or status toggle),
          //    so retry by `id` and heal both Supabase & D1 cleanly.
          if (!updateError && loadedUpdatedAtRef.current && (!updatedRows || updatedRows.length === 0)) {
            if (remoteModifiedWhileOpenRef.current) {
              setMessage({ type: 'error', text: 'ອໍເດີນີ້ຖືກແກ້ໄຂຈາກອຸປະກອນອື່ນກ່ອນໜ້ານີ້ ກະລຸນາໂຫຼດຂໍ້ມູນໃໝ່ກ່ອນບັນທຶກ' });
              return;
            }
            const fallback = await runOrderUpdate(false);
            updatedRows = fallback.data;
            updateError = fallback.error;
          }
        } finally {
          selfUpdatingOrderRef.current = false;
        }

        if (updateError) {
          setMessage({ type: 'error', text: `ເກີດຂໍ້ຜິດພາດໃນການແກ້ໄຂ: ${updateError.message}` });
          return;
        }
        if (!updatedRows || updatedRows.length === 0) {
          setMessage({ type: 'error', text: 'ບໍ່ພົບອໍເດີນີ້ ຫຼື ບໍ່ມີສິດແກ້ໄຂ ກະລຸນາໂຫຼດຂໍ້ມູນໃໝ່' });
          return;
        }
        loadedUpdatedAtRef.current = updatedRows[0]?.updated_at || nextUpdatedAt;
        remoteModifiedWhileOpenRef.current = false;
        setMessage({ type: 'success', text: 'ແກ້ໄຂອໍເດີສຳເລັດແລ້ວ! ກຳລັງເປີດໃບບິນ...' });
      } else {
        // Direct order creation compatible with live Supabase schema
        let { error } = await supabase.from('orders').insert({
          ...finalOrderData,
          created_at: new Date().toISOString(),
        });

        if (error && error.message?.includes('shop_id')) {
          delete finalOrderData.shop_id;
          const retry = await supabase.from('orders').insert({
            ...finalOrderData,
            created_at: new Date().toISOString(),
          });
          error = retry.error;
        }

        if (error) {
          setMessage({
            type: 'error',
            text: `ເກີດຂໍ້ຜິດພາດໃນການບັນທຶກ: ${error.message || 'ກະລຸນາລອງໃໝ່ອີກຄັ້ງ'}`,
          });
          return;
        }

        // Deduct warehouse stock automatically on new order
        for (const item of items) {
          if (item.stockId && item.qty > 0) {
            const { data: currentStock } = await supabase.from('stocks').select('quantity').eq('id', item.stockId).single();
            if (currentStock) {
              await supabase.from('stocks').update({
                quantity: currentStock.quantity - item.qty
              }).eq('id', item.stockId);
              await supabase.from('stock_movements').insert({
                stock_id: item.stockId,
                movement_type: 'OUT',
                quantity_change: item.qty,
                previous_quantity: currentStock.quantity,
                new_quantity: currentStock.quantity - item.qty,
                reference_order_id: orderData.id,
                notes: 'ขายออกผ่านหน้าสร้างอໍເດີ'
              });
            }
          }
        }

        if (agentId && totalSales > 0) {
          const { data: currentAgent } = await supabase.from('agents').select('total_sales').eq('id', agentId).single();
          if (currentAgent) {
            await supabase.from('agents').update({
              total_sales: (currentAgent.total_sales || 0) + totalSales
            }).eq('id', agentId);
          }
        }
        setMessage({ type: 'success', text: 'ບັນທຶກອໍເດີສຳເລັດແລ້ວ! ກຳລັງເປີດໃບບິນ...' });
      }

      window.dispatchEvent(new CustomEvent('local_order_updated', {
        detail: { type: editId ? 'order_updated' : 'new_order', status: orderData.status, hasCost: totalCost > 0 }
      }));

      const completeOrder = {
        ...finalOrderData,
        created_at: new Date().toISOString(),
      };

      handedOffToResetTimer = true;
      setTimeout(() => {
        resetForm();
        idempotencyKeyRef.current =
          typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
            ? crypto.randomUUID()
            : `ord-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
        submittingRef.current = false;
        setLoading(false);
        if (onSuccess) onSuccess(completeOrder);
      }, 350);
    } catch (error) {
      console.error(error);
      setMessage({ type: 'error', text: 'ເກີດຂໍ້ຜິດພາດໃນການບັນທຶກ.' });
    } finally {
      if (!handedOffToResetTimer) {
        submittingRef.current = false;
        setLoading(false);
      }
    }
  };
  const handleSetAnnouncement = async () => {
    try {
      const { data: exist } = await supabase.from('notes').select('content').eq('title', '___SHOP_ANNOUNCEMENT___').maybeSingle();
      setAnnounceText(exist?.content || '');
      setIsAnnounceModalOpen(true);
    } catch (e) {
      console.error(e);
      setAnnounceText('');
      setIsAnnounceModalOpen(true);
    }
  };

  const saveAnnouncement = async () => {
    setIsSavingAnnounce(true);
    try {
      const { data: exist } = await supabase.from('notes').select('id').eq('title', '___SHOP_ANNOUNCEMENT___').maybeSingle();
      if (exist) {
        const { error: updateError } = await supabase.from('notes').update({ content: announceText.trim() }).eq('id', exist.id);
        if (updateError) throw updateError;
      } else {
        const { error: insertError } = await supabase.from('notes').insert([{ title: '___SHOP_ANNOUNCEMENT___', content: announceText.trim() }]);
        if (insertError) throw insertError;
      }
      
      // Let page.tsx know to refetch and instantly update on THIS device
      window.dispatchEvent(new CustomEvent('local_announcement_updated', { detail: announceText.trim() }));
      
      // Broadcast to ALL OTHER devices instantly
      supabase.channel('global_announcements').send({
        type: 'broadcast',
        event: 'new_announcement',
        payload: { content: announceText.trim() },
      });
      
      setIsAnnounceModalOpen(false);
      
      Swal.fire({
        title: 'ສຳເລັດ!',
        text: 'ບັນທຶກຂໍ້ຄວາມປະກາດແລ້ວ',
        icon: 'success',
        timer: 2000,
        showConfirmButton: false,
        toast: true,
        position: 'top-end'
      });
    } catch (err) {
      Swal.fire('ຜິດພາດ', 'ບໍ່ສາມາດບັນທຶກໄດ້', 'error');
    } finally {
      setIsSavingAnnounce(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-transparent animate-[fadeIn_0.35s_ease-out]">
      {/* Announcement Modal */}
      <BaseModal
        isOpen={isAnnounceModalOpen}
        onClose={() => setIsAnnounceModalOpen(false)}
        title="ປະກາດແຈ້ງເຕືອນ (Announcement)"
        icon={<svg viewBox="0 0 24 24" fill="currentColor" className="w-6 h-6 text-indigo-500"><path d="M21 7.24a2.25 2.25 0 00-1.12-1.95l-6.75-3.9a2.25 2.25 0 00-2.26 0l-6.75 3.9A2.25 2.25 0 003 7.24v9.52a2.25 2.25 0 001.12 1.95l6.75 3.9a2.25 2.25 0 002.26 0l6.75-3.9A2.25 2.25 0 0021 16.76V7.24zm-9 11.26L5.25 14.6V9.4l6.75 3.9v5.2zm1.5-6.06L6.75 8.54l6.75-3.9 6.75 3.9-6.75 3.9zm.75 6.06v-5.2l6.75-3.9v5.2l-6.75 3.9z"/></svg>}
        maxWidth="max-w-lg"
      >
        <div className="space-y-4">
          <p className="text-sm text-slate-500 dark:text-slate-400">
            ພິມຂໍ້ຄວາມແຈ້ງເຕືອນເພື່ອໃຫ້ທຸກຄົນໃນລະບົບເຫັນເປັນແຖບກະພริบ. (ຖ້າຕ້ອງການປິດປະກາດ ໃຫ້ລຶບຂໍ້ຄວາມອອກແລ້ວກົດບັນທຶກ)
          </p>
          <textarea
            value={announceText}
            onChange={(e) => setAnnounceText(e.target.value)}
            placeholder="ຕົວຢ່າງ: ມື້ນີ້ປິດຮັບອໍເດີແລ້ວເດີ້..."
            className="w-full min-h-[120px] p-4 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-2xl text-base focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20 outline-none resize-none transition-all shadow-inner"
          />
          <div className="flex justify-end gap-3 pt-2">
            <button
              onClick={() => setIsAnnounceModalOpen(false)}
              className="px-5 py-2.5 rounded-xl text-sm font-bold text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
            >
              ຍົກເລີກ
            </button>
            <button
              onClick={saveAnnouncement}
              disabled={isSavingAnnounce}
              className="px-6 py-2.5 rounded-xl text-sm font-bold text-white bg-indigo-600 hover:bg-indigo-700 active:scale-95 transition-all flex items-center justify-center min-w-[120px]"
            >
              {isSavingAnnounce ? (
                <div className="w-5 h-5 border-2 border-white/30 border-t-white rounded-full animate-spin" />
              ) : (
                'ບັນທຶກປະກາດ'
              )}
            </button>
          </div>
        </div>
      </BaseModal>

      {/* Floating status toast */}
      {message.text && (
        <div className="fixed top-5 left-1/2 -translate-x-1/2 z-[60] animate-[toastIn_0.2s_ease-out]">
          <div
            className={`px-5 py-3 rounded-2xl border shadow-lg shadow-slate-900/5 text-sm font-bold backdrop-blur-sm ${
              message.type === 'success'
                ? 'bg-emerald-50/95 border-emerald-200 text-emerald-700'
                : 'bg-rose-50/95 border-rose-200 text-rose-700'
            }`}
          >
            {message.text}
          </div>
        </div>
      )}

      <div className="max-w-6xl mx-auto px-2 sm:px-6 lg:px-8 pt-4 sm:pt-8 pb-16 lg:pb-16 flex flex-col gap-3 sm:gap-5 lg:gap-6">
        {/* Page header */}
        <div className="flex flex-row items-center justify-between mb-0 sm:mb-2 px-1 sm:px-0">
          <div className="flex items-center gap-2.5 sm:gap-3">
            {onCancel && (
              <button
                type="button"
                onClick={onCancel}
                className="w-9 h-9 sm:w-10 sm:h-10 rounded-xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 flex items-center justify-center text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700 active:scale-95 transition-all shadow-xs cursor-pointer"
                title="ກັບຄືນ"
              >
                <ArrowLeft className="w-5 h-5" />
              </button>
            )}
            <h1 className="text-xl sm:text-2xl font-extrabold tracking-tight text-slate-900 dark:text-white">
              {editId ? 'ແກ້ໄຂອໍເດີ' : 'ສ້າງບິນໃໝ່'}
            </h1>
          </div>
          <div className="flex items-center gap-2">
            <button onClick={handleManualResetForm} title="ຣີເຊັດຟອມ" className="w-9 h-9 sm:w-10 sm:h-10 rounded-xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 flex items-center justify-center text-slate-500 dark:text-slate-400 hover:bg-slate-50 dark:hover:bg-slate-700 transition-colors cursor-pointer">
              <svg viewBox="0 0 24 24" fill="none" strokeWidth={2} stroke="currentColor" className="w-5 h-5"><path strokeLinecap="round" strokeLinejoin="round" d="M16.023 9.348h4.992v-.001M2.985 19.644v-4.992m0 0h4.992m-4.993 0 3.181 3.183a8.25 8.25 0 0 0 13.803-3.7M4.031 9.865a8.25 8.25 0 0 1 13.803-3.7l3.181 3.182m0-4.991v4.99" /></svg>
            </button>
          </div>
        </div>

        {/* Customer Info Card */}
        <section className={`${card} ${pad}`}>
          {/* Section Header */}
          <div className="flex items-center gap-3 mb-6 pb-4 border-b border-slate-100">
            <div className="w-9 h-9 rounded-xl bg-blue-50 flex items-center justify-center shrink-0">
              <svg viewBox="0 0 24 24" fill="currentColor" className="w-5 h-5 text-blue-500"><path d="M12 2C6.477 2 2 6.477 2 12s4.477 10 10 10 10-4.477 10-10S17.523 2 12 2zm0 18c-4.411 0-8-3.589-8-8s3.589-8 8-8 8 3.589 8 8-3.589 8-8 8zm0-13a3 3 0 100 6 3 3 0 000-6zm0 4a1 1 0 110-2 1 1 0 010 2zm-4.5 5c0-1.527 2.128-2.5 4.5-2.5s4.5.973 4.5 2.5v1h-9v-1z"/></svg>
            </div>
            <div>
              <h2 className="text-sm font-extrabold text-slate-800 dark:text-white">ຂໍ້ມູນລູກຄ້າ ແລະ ການຈັດສົ່ງ</h2>
              <p className="text-[11px] text-slate-400 mt-0.5">ກອກຂໍ້ມູນລູກຄ້າ ແລະ ທີ່ຢູ່ຈັດສົ່ງ</p>
            </div>
          </div>

          {/* Row 1: Orderer (Left) + Customer Name (Right) + Backup Phone (Left) + WhatsApp Phone (Right) */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4 mb-3 sm:mb-4">
            <div>
              <label className={label}><User className="w-3 h-3 sm:w-3.5 sm:h-3.5" /> ຜູ້ສັ່ງ</label>
              <input
                type="text"
                value={orderedBy}
                onChange={e => setOrderedBy(e.target.value)}
                placeholder="ໃຜຄີຍອໍເດີ"
                className={`${field} bg-indigo-50/60 dark:bg-indigo-500/10`}
              />
            </div>

            <div>
              <div className="flex items-center justify-between gap-1 mb-1.5">
                <label className={`${label} !mb-0`}>
                  <Package className="w-3 h-3 sm:w-3.5 sm:h-3.5" /> ຊື່ລູກຄ້າ
                </label>
                {/* Modern Icon Selector for Platform */}
                <div className="flex items-center gap-1 bg-slate-100 dark:bg-slate-800 p-0.5 rounded-lg border border-slate-200/80 dark:border-slate-700/80 shrink-0">
                  <button
                    type="button"
                    onClick={() => setCustomerPlatform('')}
                    title="ລູກຄ້າທົ່ວໄປ"
                    className={`w-6 h-6 rounded-md flex items-center justify-center transition-all cursor-pointer ${
                      customerPlatform === ''
                        ? 'bg-white dark:bg-slate-700 text-slate-700 dark:text-slate-200 shadow-2xs font-bold text-[10px]'
                        : 'text-slate-400 hover:text-slate-600 dark:hover:text-slate-300'
                    }`}
                  >
                    <User className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setCustomerPlatform(customerPlatform === 'Fb' ? '' : 'Fb')}
                    title="Facebook"
                    className={`w-6 h-6 rounded-md flex items-center justify-center transition-all cursor-pointer ${
                      customerPlatform === 'Fb'
                        ? 'bg-[#1877F2] text-white shadow-xs scale-105'
                        : 'text-slate-400 hover:text-[#1877F2]'
                    }`}
                  >
                    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 320 512" fill="currentColor" className="w-3 h-3">
                      <path d="M279.14 288l14.22-92.66h-88.91v-60.13c0-25.35 12.42-50.06 52.24-50.06h40.42V6.26S260.43 0 225.36 0c-73.22 0-121.08 44.38-121.08 124.72v70.62H22.89V288h81.39v224h100.17V288z"/>
                    </svg>
                  </button>
                  <button
                    type="button"
                    onClick={() => setCustomerPlatform(customerPlatform === 'TK' ? '' : 'TK')}
                    title="TikTok"
                    className={`w-6 h-6 rounded-md flex items-center justify-center transition-all cursor-pointer ${
                      customerPlatform === 'TK'
                        ? 'bg-black text-white shadow-xs scale-105'
                        : 'text-slate-400 hover:text-slate-900 dark:hover:text-white'
                    }`}
                  >
                    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 448 512" fill="currentColor" className="w-3 h-3">
                      <path d="M448,209.91a210.06,210.06,0,0,1-122.77-39.25V349.38A162.55,162.55,0,1,1,185,188.31V278.2a74.62,74.62,0,1,0,52.23,71.18V0l88,0a121.18,121.18,0,0,0,1.86,22.17h0A122.18,122.18,0,0,0,381,102.39a121.43,121.43,0,0,0,67,20.14Z"/>
                    </svg>
                  </button>
                </div>
              </div>
              <div className="relative">
                <input
                  type="text"
                  value={customerName}
                  onChange={e => setCustomerName(e.target.value)}
                  placeholder={
                    customerPlatform === 'Fb'
                      ? 'ຊື່ລູກຄ້າ Facebook...'
                      : customerPlatform === 'TK'
                      ? 'ຊື່ລູກຄ້າ TikTok...'
                      : 'ລູກຄ້າທົ່ວໄປ'
                  }
                  className={`${field} ${
                    customerPlatform === 'Fb'
                      ? '!border-blue-400 dark:!border-blue-500 !pl-9.5'
                      : customerPlatform === 'TK'
                      ? '!border-slate-400 dark:!border-slate-500 !pl-9.5'
                      : ''
                  }`}
                />
                {customerPlatform === 'Fb' && (
                  <div className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 rounded-full bg-[#1877F2] text-white flex items-center justify-center pointer-events-none shadow-xs">
                    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 320 512" fill="currentColor" className="w-2.5 h-2.5">
                      <path d="M279.14 288l14.22-92.66h-88.91v-60.13c0-25.35 12.42-50.06 52.24-50.06h40.42V6.26S260.43 0 225.36 0c-73.22 0-121.08 44.38-121.08 124.72v70.62H22.89V288h81.39v224h100.17V288z"/>
                    </svg>
                  </div>
                )}
                {customerPlatform === 'TK' && (
                  <div className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 rounded-full bg-black text-white flex items-center justify-center pointer-events-none shadow-xs">
                    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 448 512" fill="currentColor" className="w-2.5 h-2.5">
                      <path d="M448,209.91a210.06,210.06,0,0,1-122.77-39.25V349.38A162.55,162.55,0,1,1,185,188.31V278.2a74.62,74.62,0,1,0,52.23,71.18V0l88,0a121.18,121.18,0,0,0,1.86,22.17h0A122.18,122.18,0,0,0,381,102.39a121.43,121.43,0,0,0,67,20.14Z"/>
                    </svg>
                  </div>
                )}
              </div>
            </div>

            <div>
              <label className={label}><Phone className="w-3 h-3 sm:w-3.5 sm:h-3.5 text-emerald-500" /> ເບີ WhatsApp (ຫຼັກ)</label>
              <input
                type="tel"
                value={phone}
                onChange={e => setPhone(e.target.value)}
                onBlur={() => setPhone(prev => normalizeLaoPhone(prev))}
                placeholder="20XXXXXXXX"
                className={field}
              />
            </div>

            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label className={label}><Truck className="w-3 h-3 sm:w-3.5 sm:h-3.5 text-blue-500" /> ເບີໂທສຳຮອງ</label>
                {customerPhone && (
                  <button
                    type="button"
                    onClick={() => setCustomerPhone('')}
                    className="text-[10px] font-bold text-rose-500 hover:text-rose-600 dark:hover:text-rose-400 hover:underline cursor-pointer"
                    title="ລຶບເບີສຳຮອງອອກ"
                  >
                    ລຶບເບີສຳຮອງ
                  </button>
                )}
              </div>
              <div className="relative">
                <input
                  type="tel"
                  value={customerPhone}
                  onChange={e => setCustomerPhone(e.target.value)}
                  onBlur={() => {
                    const resolved = resolvePrimaryAndBackupPhones(phone, customerPhone);
                    setPhone(resolved.phone);
                    setCustomerPhone(resolved.customerPhone);
                  }}
                  placeholder="20XXXXXXXX (ຖ້າມີ)"
                  className={`${field} bg-blue-50/40 dark:bg-blue-500/10 border-blue-200/80 dark:border-blue-500/30 text-blue-900 dark:text-blue-300 font-semibold pr-8`}
                />
                {customerPhone && (
                  <button
                    type="button"
                    onClick={() => setCustomerPhone('')}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 p-1 cursor-pointer"
                    title="ລຶບເບີສຳຮອງ"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            </div>
          </div>

          {/* Row 2: Transport + Village + District + Province */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
            <div>
              <label className={label}><Truck className="w-3 h-3 sm:w-3.5 sm:h-3.5" /> ຂົນສົ່ງ</label>
              <div className="relative">
                <SelectField
                  value={transport}
                  onChange={setTransport}
                  options={(() => {
                    const enabled = getEnabledTransportCarriers(
                      typeof window !== 'undefined' ? getLocalTransportPhones() : null
                    );
                    const opts = [
                      { value: '', label: '— ບໍ່ທັນລະບຸຂົນສົ່ງ —' },
                      ...enabled.map((c) => ({ value: c.id, label: c.name })),
                    ];
                    if (transport && !opts.some((o) => o.value === transport)) {
                      opts.push({ value: transport, label: transport });
                    }
                    return opts;
                  })()}
                  placeholder="— ເລືອກຂົນສົ່ງ —"
                  className={transport ? "text-violet-600 dark:text-violet-400 font-bold bg-violet-50/60 dark:bg-violet-500/10" : ""}
                />
              </div>
            </div>

            <div className="relative">
              <label className={label}><Home className="w-3 h-3 sm:w-3.5 sm:h-3.5" /> ບ້ານ / ສາຂາ</label>
              <input
                type="text"
                autoComplete="off"
                value={village}
                onFocus={() => {
                  setVillageFocused(true);
                  void fetchCustomLaoBranches().then((rows) => setCustomBranches(rows));
                }}
                onBlur={handleVillageBlur}
                onChange={e => setVillage(e.target.value)}
                placeholder="ຊື່ບ້ານ ຫຼື ສາຂາ..."
                className={field}
              />
              {villageFocused && villageSuggestions.length > 0 && (
                <div className="absolute left-0 right-0 top-full mt-1 z-30 rounded-xl bg-white dark:bg-slate-900 border border-blue-200 dark:border-slate-700 shadow-lg overflow-hidden">
                  <div className="px-2.5 py-1 bg-blue-50/70 dark:bg-slate-800/90 border-b border-blue-100 dark:border-slate-700 flex items-center gap-1 text-[10px] font-extrabold text-blue-700 dark:text-blue-300">
                    <Sparkles className="w-3 h-3 shrink-0" />
                    <span>ແຕະເພື່ອຕື່ມ ເມືອງ &amp; ແຂວງ ອັດຕະໂນມັດ</span>
                  </div>
                  <div className="max-h-44 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800">
                    {villageSuggestions.map((s) => (
                      <button
                        key={`${s.village}-${s.district}-${s.province}`}
                        type="button"
                        onMouseDown={(e) => e.preventDefault()}
                        onClick={() => {
                          setVillage(s.village);
                          setDistrict(s.district);
                          setProvince(s.province);
                          setVillageFocused(false);
                        }}
                        className="w-full px-2.5 py-2 text-left hover:bg-blue-50 dark:hover:bg-slate-800 flex items-center justify-between gap-2 transition-colors cursor-pointer"
                      >
                        <div className="min-w-0">
                          <div className="text-xs font-extrabold text-slate-800 dark:text-white truncate">
                            {s.village}
                          </div>
                          <div className="text-[10.5px] font-semibold text-slate-500 dark:text-slate-400 truncate">
                            ເມືອງ {s.district} • {s.province}
                          </div>
                        </div>
                        <span
                          className={`shrink-0 px-1.5 py-0.5 rounded-md text-[9.5px] font-extrabold ${
                            s.source === 'custom'
                              ? 'bg-violet-50 text-violet-700 dark:bg-violet-950/60 dark:text-violet-300'
                              : 'bg-blue-50 text-blue-700 dark:bg-blue-950/60 dark:text-blue-300'
                          }`}
                        >
                          {s.source === 'custom' ? 'ຖານຂໍ້ມູນຮ້ານ' : 'ສາຂາລາວ'}
                        </span>
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>

            <div className="relative">
              <label className={label}><Building2 className="w-3 h-3 sm:w-3.5 sm:h-3.5" /> ເມືອງ</label>
              <input
                type="text"
                autoComplete="off"
                value={district}
                onFocus={() => setDistrictFocused(true)}
                onBlur={handleDistrictBlur}
                onChange={e => setDistrict(e.target.value)}
                placeholder="ຊື່ເມືອງ"
                className={field}
              />
              {districtFocused && districtSuggestions.length > 0 && (
                <div className="absolute left-0 right-0 top-full mt-1 z-30 rounded-xl bg-white dark:bg-slate-900 border border-indigo-200 dark:border-slate-700 shadow-lg overflow-hidden">
                  <div className="max-h-40 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800">
                    {districtSuggestions.map((d) => (
                      <button
                        key={`${d.district}-${d.province}`}
                        type="button"
                        onMouseDown={(e) => e.preventDefault()}
                        onClick={() => {
                          setDistrict(d.district);
                          setProvince(d.province);
                          setDistrictFocused(false);
                        }}
                        className="w-full px-2.5 py-2 text-left hover:bg-indigo-50 dark:hover:bg-slate-800 flex items-center justify-between gap-2 transition-colors cursor-pointer"
                      >
                        <span className="text-xs font-extrabold text-slate-800 dark:text-white truncate">
                          {d.district}
                        </span>
                        <span className="text-[10.5px] font-bold text-indigo-600 dark:text-indigo-300 shrink-0">
                          {d.province}
                        </span>
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>

            <div>
              <label className={label}><MapPin className="w-3 h-3 sm:w-3.5 sm:h-3.5" /> ແຂວງ</label>
              <SelectField
                value={province}
                onChange={setProvince}
                options={PROVINCE_OPTIONS}
                placeholder="— ເລືອກແຂວງ —"
                className=""
              />
            </div>
          </div>
        </section>

        {/* Agent / Dropship Partner Card */}
        <section className={`${card} p-3.5 sm:p-5`}>
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-8 h-8 rounded-xl bg-violet-50 dark:bg-violet-500/15 text-violet-600 dark:text-violet-400 flex items-center justify-center shrink-0">
                <Handshake className="w-4.5 h-4.5" />
              </div>
              <div className="min-w-0">
                <h2 className="text-xs sm:text-sm font-extrabold text-slate-800 dark:text-white leading-tight">
                  ຕົວແທນຈຳໜ່າຍ (Dropship / ຄອມມິຊຊັນ)
                </h2>
                <p className="text-[10.5px] text-slate-400">
                  ເລືອກຕົວແທນຫາກເປັນອໍເດີຜ່ານຕົວແທນ (ຄິດຄອມມິຊຊັນ & ສົ່ງໃນນາມອັດຕະໂນມັດ)
                </p>
              </div>
            </div>

            <div className="w-full sm:w-64 shrink-0">
              <select
                value={agentId}
                onChange={(e) => {
                  const nextId = e.target.value;
                  setAgentId(nextId);
                  if (nextId) {
                    const found = agentProfiles.find((a) => a.id === nextId);
                    setAgentCommMode('percent');
                    setAgentCommRate(found ? String(found.effectiveRate) : '');
                    setAgentCustomComm('');
                    setShipAsAgent(agentSettings.defaultShipAsAgent);
                  } else {
                    setAgentCommRate('');
                    setAgentCustomComm('');
                  }
                }}
                className={`${field} !h-9.5 text-xs font-bold`}
              >
                <option value="">— ບໍ່ຜ່ານຕົວແທນ (ຂາຍຕົງ) —</option>
                {agentProfiles
                  .filter((a) => a.status === 'active' || a.id === agentId)
                  .map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.code} · {a.agentName} ({a.effectiveRate}%)
                    </option>
                  ))}
              </select>
            </div>
          </div>

          {selectedAgentProfile && (() => {
            const liveSubtotal = items
              .filter((it) => it.status !== 'ຍົກເລີກອໍເດີ')
              .reduce(
                (s, it) => s + (Number(it.price || 0) * Math.max(1, Number(it.qty || 1))),
                0
              );
            const discValNum = Number(discountValue) || 0;
            const liveDiscAmt = computeDiscountAmount(
              liveSubtotal,
              discValNum > 0 ? { type: discountType, value: discValNum } : null
            );
            const liveSales = Math.max(0, liveSubtotal - liveDiscAmt);
            const liveCommission =
              agentCommMode === 'custom'
                ? Math.max(0, Math.round(Number(agentCustomComm) || 0))
                : Math.max(0, Math.round((liveSales * effectiveFormRate) / 100));
            const liveWholesale = Math.max(0, liveSales - liveCommission);

            return (
              <div className="mt-3.5 pt-3.5 border-t border-slate-100 dark:border-slate-800 space-y-3">
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                  {/* Mode Switcher */}
                  <div>
                    <label className={label}>ຮູບແບບຄຳນວນກຳໄລຕົວແທນ</label>
                    <div className="grid grid-cols-2 p-0.5 bg-slate-100 dark:bg-slate-800 rounded-xl border border-slate-200/70 dark:border-slate-700">
                      <button
                        type="button"
                        onClick={() => setAgentCommMode('percent')}
                        className={`py-1.5 rounded-lg text-[11px] font-bold transition-all cursor-pointer ${
                          agentCommMode === 'percent'
                            ? 'bg-white dark:bg-slate-900 text-violet-600 dark:text-violet-400 shadow-2xs'
                            : 'text-slate-500'
                        }`}
                      >
                        ອັດຕະໂນມັດ (%)
                      </button>
                      <button
                        type="button"
                        onClick={() => setAgentCommMode('custom')}
                        className={`py-1.5 rounded-lg text-[11px] font-bold transition-all cursor-pointer ${
                          agentCommMode === 'custom'
                            ? 'bg-white dark:bg-slate-900 text-violet-600 dark:text-violet-400 shadow-2xs'
                            : 'text-slate-500'
                        }`}
                      >
                        ກຳນົດເອງ (₭)
                      </button>
                    </div>
                  </div>

                  {/* Rate or Custom Amount Input */}
                  {agentCommMode === 'percent' ? (
                    <div>
                      <label className={label}>ເປີເຊັນຄອມມິຊຊັນ (%)</label>
                      <input
                        type="number"
                        min={0}
                        max={90}
                        step="0.5"
                        value={agentCommRate !== '' ? agentCommRate : String(selectedAgentProfile.effectiveRate)}
                        onChange={(e) => setAgentCommRate(e.target.value)}
                        className={`${field} !h-9 text-xs font-mono font-bold`}
                      />
                    </div>
                  ) : (
                    <div>
                      <label className={label}>ກຳໄລ/ຄອມມິຊຊັນຕົວແທນ (₭)</label>
                      <MoneyInput
                        value={agentCustomComm}
                        onChange={setAgentCustomComm}
                        placeholder="ເຊັ່ນ: 30,000"
                        className="!h-9 text-xs font-mono font-bold w-full"
                      />
                    </div>
                  )}

                  {/* Live Summary Pill */}
                  <div className="rounded-xl bg-violet-50/80 dark:bg-violet-950/30 border border-violet-200/70 dark:border-violet-800/60 px-3 py-2 flex flex-col justify-center">
                    <div className="flex items-center justify-between text-[10.5px] text-slate-500 dark:text-slate-400">
                      <span>ຍອດສົ່ງຮ້ານ:</span>
                      <span className="font-mono font-bold text-slate-700 dark:text-slate-200">
                        {liveWholesale.toLocaleString()} ₭
                      </span>
                    </div>
                    <div className="flex items-center justify-between text-xs font-black text-violet-700 dark:text-violet-300 mt-0.5">
                      <span>ກຳໄລຕົວແທນ:</span>
                      <span className="font-mono">+{liveCommission.toLocaleString()} ₭</span>
                    </div>
                  </div>
                </div>

                {/* Ship As Agent Toggle */}
                <div className="flex items-center justify-between gap-3 rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200/80 dark:border-slate-700/70 px-3 py-2.5">
                  <div className="min-w-0">
                    <p className="text-xs font-extrabold text-slate-800 dark:text-slate-100">
                      📦 ສົ່ງສິນຄ້າໃນນາມຕົວແທນ (White-label)
                    </p>
                    <p className="text-[10.5px] text-slate-500 dark:text-slate-400 truncate mt-0.5">
                      {shipAsAgent
                        ? `ໃບປຣິ້ນບິນຈະໃຊ້ຊື່ຜູ້ຝາກ: "${selectedAgentProfile.senderName}" (${selectedAgentProfile.senderPhone || '-'})`
                        : 'ໃບປຣິ້ນບິນຈະໃຊ້ຊື່ຮ້ານຫຼັກຕາມປົກກະຕິ'}
                    </p>
                  </div>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={shipAsAgent}
                    onClick={() => setShipAsAgent(!shipAsAgent)}
                    className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors cursor-pointer ${
                      shipAsAgent ? 'bg-violet-600' : 'bg-slate-300 dark:bg-slate-600'
                    }`}
                  >
                    <span
                      className={`inline-block h-4.5 w-4.5 transform rounded-full bg-white shadow-sm transition-transform ${
                        shipAsAgent ? 'translate-x-5.5' : 'translate-x-0.5'
                      }`}
                    />
                  </button>
                </div>
              </div>
            );
          })()}
        </section>

        {/* Order Items Card */}
        <section className={`${card} ${pad}`}>
          <div className="flex flex-wrap items-center justify-between gap-2 mb-4 sm:mb-5">
            <div className="flex items-center gap-2 text-sm font-extrabold text-slate-800 dark:text-slate-200">
              <svg viewBox="0 0 24 24" fill="currentColor" className="w-5 h-5 text-indigo-500"><path d="M21 7.24a2.25 2.25 0 00-1.12-1.95l-6.75-3.9a2.25 2.25 0 00-2.26 0l-6.75 3.9A2.25 2.25 0 003 7.24v9.52a2.25 2.25 0 001.12 1.95l6.75 3.9a2.25 2.25 0 002.26 0l6.75-3.9A2.25 2.25 0 0021 16.76V7.24zm-9 11.26L5.25 14.6V9.4l6.75 3.9v5.2zm1.5-6.06L6.75 8.54l6.75-3.9 6.75 3.9-6.75 3.9zm.75 6.06v-5.2l6.75-3.9v5.2l-6.75 3.9z"/></svg>
              ລາຍການສິນຄ້າ
              <span className="ml-1 normal-case tracking-normal text-[11px] font-bold text-slate-400 bg-slate-100 dark:bg-slate-800 px-2 py-0.5 rounded-full">
                {items.length} ລາຍການ
              </span>
            </div>
            {editId ? (
              <button
                type="button"
                onClick={async () => {
                  const link = getCustomerOrderItemsLink(editId, orderPublicToken);
                  if (!link) return;
                  if (CLOSED_ORDER_STATUSES.has((status || '').trim())) {
                    Swal.fire({
                      toast: true,
                      position: 'top',
                      icon: 'warning',
                      title: `ບິນນີ້ຢູ່ສະຖານະ "${status}" ບໍ່ສາມາດເປີດສິດເພີ່ມສິນຄ້າໄດ້`,
                      showConfirmButton: false,
                      timer: 2200,
                    });
                    return;
                  }
                  if (!isOrderCustomerItemsAllowed(orderNotes)) {
                    const updatedNotes = setOrderCustomerItemsAllowedInNotes(orderNotes, true);
                    setOrderNotes(updatedNotes);
                    selfUpdatingOrderRef.current = true;
                    let error: any = null;
                    try {
                      const res = await supabase
                        .from('orders')
                        .update({ notes: updatedNotes })
                        .eq('id', editId);
                      error = res.error;
                    } finally {
                      selfUpdatingOrderRef.current = false;
                    }
                    if (error) {
                      Swal.fire({
                        toast: true,
                        position: 'top',
                        icon: 'error',
                        title: 'ບໍ່ສາມາດເປີດສິດບິນນີ້ໄດ້ ກະລຸນາລອງໃໝ່',
                        showConfirmButton: false,
                        timer: 2000,
                      });
                      return;
                    }
                  }
                  copyToClipboard(`🛍️ ລິ້ງເພີ່ມສິນຄ້າດ້ວຍຕົນເອງ (ຮູບ + ຊື່ສິນຄ້າ):\n${link}`).then((ok) => {
                    if (!ok) return;
                    setCopiedCustomerItemsLink(true);
                    setTimeout(() => setCopiedCustomerItemsLink(false), 2000);
                  });
                }}
                className={`inline-flex items-center gap-1.5 text-[11px] font-bold px-3 py-1.5 rounded-xl border transition-all cursor-pointer active:scale-95 ${
                  copiedCustomerItemsLink
                    ? 'bg-emerald-50 text-emerald-700 border-emerald-300 dark:bg-emerald-500/20 dark:text-emerald-300 dark:border-emerald-600'
                    : 'bg-indigo-50 hover:bg-indigo-100 text-indigo-700 border-indigo-200 dark:bg-indigo-500/15 dark:text-indigo-300 dark:border-indigo-500/30'
                }`}
              >
                {copiedCustomerItemsLink ? <Check className="w-3.5 h-3.5" /> : <Link2 className="w-3.5 h-3.5" />}
                <span>{copiedCustomerItemsLink ? 'ເປີດສິດ & ຄັດລອກແລ້ວ ✅' : 'ເປີດສິດ & ຄັດລອກລິ້ງໃຫ້ລູກຄ້າ'}</span>
              </button>
            ) : (
              <span className="text-[11px] font-semibold text-indigo-600 dark:text-indigo-400 bg-indigo-50 dark:bg-indigo-500/10 px-2.5 py-1 rounded-full">
                💡 ບັນທຶກໄວ້ແລ້ວເປີດສິດໃນບິນ ⚙️ ໃຫ້ລູກຄ້າເພີ່ມສິນຄ້າເອງໄດ້
              </span>
            )}
          </div>

          <div className="space-y-4">
            {items.map((item, index) => {
              const itemProfit = (item.price - item.cost) * item.qty;
              return (
                <div key={item.id} className="relative bg-white dark:bg-slate-800/40 border border-slate-200/80 dark:border-slate-700 rounded-2xl p-4 sm:p-5 shadow-sm hover:border-violet-300/80 dark:hover:border-violet-500/80 hover:shadow-md transition-all duration-200 group">
                  
                  {/* Item Header with Index, Status Selector & Delete button */}
                  <div className="flex items-center justify-between gap-2 mb-3 pb-2.5 border-b border-slate-100 dark:border-slate-700/60">
                    <div className="flex items-center gap-2">
                      <span className="flex items-center justify-center w-6 h-6 rounded-lg bg-slate-100 dark:bg-slate-700 text-slate-700 dark:text-slate-300 text-xs font-black">
                        #{index + 1}
                      </span>
                      <span className="text-[11px] font-bold text-slate-500 dark:text-slate-400">
                        ສະຖານະ:
                      </span>
                      <div className="relative">
                        <select
                          value={item.status || 'ຮັບອໍເດີແລ້ວ'}
                          onChange={(e) => updateItem(item.id, 'status', e.target.value)}
                          className={`appearance-none text-[11px] sm:text-xs font-bold rounded-lg pl-2.5 pr-6 py-1 outline-none transition-all cursor-pointer border shadow-2xs ${
                            (item.status === 'ສັ່ງເຄື່ອງແລ້ວ')
                              ? 'bg-orange-50 text-orange-700 border-orange-200 dark:bg-orange-500/20 dark:text-orange-300 dark:border-orange-500/30'
                              : (item.status === 'ຮັບອໍເດີແລ້ວ' || !item.status)
                              ? 'bg-blue-50 text-blue-700 border-blue-200 dark:bg-blue-500/20 dark:text-blue-300 dark:border-blue-500/30'
                              : (item.status === 'ສົ່ງເຄື່ອງແລ້ວ' || item.status === 'ສົ່ງເຄື່ອງໃຫ້ລູກຄ້າແລ້ວ')
                              ? 'bg-purple-50 text-purple-700 border-purple-200 dark:bg-purple-500/20 dark:text-purple-300 dark:border-purple-500/30'
                              : (item.status === 'ສົ່ງບິນແລ້ວ')
                              ? 'bg-cyan-50 text-cyan-700 border-cyan-200 dark:bg-cyan-500/20 dark:text-cyan-300 dark:border-cyan-500/30'
                              : (item.status === 'ແຈ້ງລູກຄ້າແລ້ວ')
                              ? 'bg-fuchsia-50 text-fuchsia-700 border-fuchsia-200 dark:bg-fuchsia-500/20 dark:text-fuchsia-300 dark:border-fuchsia-500/30'
                              : (item.status === 'ເຄື່ອງມາຮອດແລ້ວ')
                              ? 'bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-500/20 dark:text-rose-300 dark:border-rose-500/30'
                              : (item.status === 'ກຽມສົ່ງເຄື່ອງ')
                              ? 'bg-indigo-50 text-indigo-700 border-indigo-200 dark:bg-indigo-500/20 dark:text-indigo-300 dark:border-indigo-500/30'
                              : (item.status === 'ສິນຄ້າສະຕັອກ')
                              ? 'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-500/20 dark:text-amber-300 dark:border-amber-500/30'
                              : (item.status === 'ໄດ້ຮັບເງິນແລ້ວ')
                              ? 'bg-lime-50 text-lime-700 border-lime-200 dark:bg-lime-500/20 dark:text-lime-300 dark:border-lime-500/30'
                              : (item.status === 'ຍົກເລີກອໍເດີ')
                              ? 'bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-500/20 dark:text-rose-300 dark:border-rose-500/30'
                              : 'bg-slate-50 text-slate-700 border-slate-200 dark:bg-slate-700/50 dark:text-slate-300 dark:border-slate-600'
                          }`}
                        >
                          {STATUSES.map(s => (
                            <option key={s} value={s} className="bg-white dark:bg-slate-800 text-slate-800 dark:text-slate-100 font-semibold">
                              {s}
                            </option>
                          ))}
                        </select>
                        <svg viewBox="0 0 20 20" fill="currentColor" className="w-3.5 h-3.5 text-current opacity-70 absolute right-1.5 top-1/2 -translate-y-1/2 pointer-events-none">
                          <path fillRule="evenodd" d="M5.23 7.21a.75.75 0 011.06.02L10 11.168l3.71-3.938a.75.75 0 111.08 1.04l-4.25 4.5a.75.75 0 01-1.08 0l-4.25-4.5a.75.75 0 01.02-1.06z" clipRule="evenodd" />
                        </svg>
                      </div>
                    </div>

                    {items.length > 1 && (
                      <button
                        type="button"
                        onClick={() => removeItem(item.id)}
                        title="ລຶບລາຍການ"
                        className="text-slate-400 hover:text-rose-500 dark:text-slate-500 dark:hover:text-rose-400 p-1 rounded-lg hover:bg-rose-50 dark:hover:bg-rose-900/30 transition-colors"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                  
                  <div className="grid grid-cols-1 lg:grid-cols-12 gap-3 sm:gap-5 lg:gap-6">
                    {/* Image Uploader & Name */}
                    <div className="lg:col-span-5 flex items-start gap-3 sm:gap-4">
                      <div className="flex flex-col items-center gap-1 shrink-0">
                        <label className={`${label} self-start`}>ຮູບພາບ</label>
                        <div className="w-16 h-16 sm:w-20 sm:h-20 relative rounded-2xl border-2 border-dashed border-slate-200 dark:border-slate-700 bg-slate-50/50 dark:bg-slate-900/50 hover:bg-violet-50/50 dark:hover:bg-violet-900/30 hover:border-violet-300 dark:hover:border-violet-500 transition-all duration-200 overflow-hidden group/img">
                          {item.imageUrl ? (
                            <>
                              <ResilientImage
                                src={item.imageUrl}
                                alt={item.name || ''}
                                onClick={() => openItemGallery(item.id)}
                                iconClassName="w-5 h-5"
                                className="w-full h-full object-cover cursor-zoom-in"
                                title="ຄລິກເພື່ອຂະຫຍາຍເບິ່ງຮູບ"
                              />
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  confirmDeleteItemImage(item.id, item.name);
                                }}
                                className="absolute top-1 right-1 w-5 h-5 rounded-full bg-black/65 hover:bg-rose-600 text-white flex items-center justify-center shadow-sm transition-colors cursor-pointer"
                                title="ລຶບຮູບ"
                              >
                                <X className="w-3 h-3 stroke-[2.5]" />
                              </button>
                            </>
                          ) : uploadingItemId === item.id ? (
                            <div className="w-full h-full flex items-center justify-center">
                              <div className="w-5 h-5 border-2 border-violet-200 border-t-violet-600 rounded-full animate-spin" />
                            </div>
                          ) : (
                            <label className="w-full h-full flex flex-col items-center justify-center cursor-pointer text-slate-400 group-hover/img:text-violet-600 transition-colors" title="ເພີ່ມຮູບ">
                              <svg viewBox="0 0 24 24" fill="none" strokeWidth={1.5} stroke="currentColor" className="w-5 h-5 sm:w-6 sm:h-6 mb-1"><path strokeLinecap="round" strokeLinejoin="round" d="M2.25 15.75l5.159-5.159a2.25 2.25 0 013.182 0l5.159 5.159m-1.5-1.5l1.409-1.409a2.25 2.25 0 013.182 0l2.909 2.909M3.75 21h16.5A2.25 2.25 0 0022.5 18.75V5.25A2.25 2.25 0 0020.25 3H3.75A2.25 2.25 0 001.5 5.25v13.5A2.25 2.25 0 003.75 21z" /></svg>
                              <span className="text-[9px] sm:text-[10px] font-bold">ເພີ່ມຮູບ</span>
                              <input type="file" accept="image/*" className="hidden" onChange={(e) => handleItemImageUpload(item.id, e)} disabled={uploadingItemId !== null} />
                            </label>
                          )}
                        </div>
                        {item.imageUrl && uploadingItemId !== item.id && (
                          <label className="text-[10px] font-bold text-violet-600 dark:text-violet-400 hover:underline cursor-pointer">
                            ປ່ຽນຮູບ
                            <input type="file" accept="image/*" className="hidden" onChange={(e) => handleItemImageUpload(item.id, e)} disabled={uploadingItemId !== null} />
                          </label>
                        )}
                      </div>
                      <div className="flex-1 min-w-0">
                        <label className={label}>ຊື່ສິນຄ້າ</label>
                        <input
                          type="text"
                          value={item.name}
                          onChange={(e) => updateItem(item.id, 'name', e.target.value)}
                          placeholder="ເຊັ່ນ: ເສື້ອຢືດ ສີຂາວ M..."
                          className={`${field} font-bold w-full`}
                        />
                      </div>
                    </div>

                    {/* Financials Grid */}
                    <div className={`lg:col-span-7 grid grid-cols-2 ${perms.canViewCostProfit ? 'sm:grid-cols-4' : 'sm:grid-cols-2'} gap-3 sm:gap-4 items-start`}>
                      <div>
                        <label className={label}>ຈຳນວນ</label>
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => updateItem(item.id, 'qty', Math.max(1, (item.qty || 1) - 1))}
                            className="h-10 sm:h-12 w-9 sm:w-10 shrink-0 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 border border-slate-200/80 dark:border-slate-700 text-slate-700 dark:text-slate-200 font-black text-base flex items-center justify-center active:scale-95 transition-all cursor-pointer select-none"
                            aria-label="ຫຼຸດຈຳນວນ"
                          >
                            −
                          </button>
                          <input
                            type="text"
                            inputMode="numeric"
                            pattern="[0-9]*"
                            value={item.qty === 0 ? '' : String(item.qty)}
                            onChange={(e) => {
                              const digits = e.target.value.replace(/\D/g, '');
                              updateItem(item.id, 'qty', digits === '' ? 0 : parseInt(digits, 10));
                            }}
                            onBlur={() => {
                              if (!item.qty || item.qty < 1) updateItem(item.id, 'qty', 1);
                            }}
                            placeholder="1"
                            className={`${field} text-center tabular-nums font-bold w-full px-1.5`}
                          />
                          <button
                            type="button"
                            onClick={() => updateItem(item.id, 'qty', (item.qty || 0) + 1)}
                            className="h-10 sm:h-12 w-9 sm:w-10 shrink-0 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 border border-slate-200/80 dark:border-slate-700 text-slate-700 dark:text-slate-200 font-black text-base flex items-center justify-center active:scale-95 transition-all cursor-pointer select-none"
                            aria-label="ເພີ່ມຈຳນວນ"
                          >
                            +
                          </button>
                        </div>
                      </div>
                      <div>
                        <label className={label}>ລາຄາຂາຍ</label>
                        <MoneyInput value={item.price} onChange={(v) => updateItem(item.id, 'price', Number(v))} placeholder="0" className="font-semibold w-full" />
                      </div>
                      {perms.canViewCostProfit && (
                        <>
                          <div className="flex flex-col">
                            <label className={label}>ກຳໄລ</label>
                            <div className={`h-10 sm:h-12 rounded-xl px-3 sm:px-4 flex items-center justify-between w-full border ${itemProfit > 0 ? 'bg-emerald-50 border-emerald-200 dark:bg-emerald-500/10 dark:border-emerald-500/20' : itemProfit < 0 ? 'bg-rose-50 border-rose-200 dark:bg-rose-500/10 dark:border-rose-500/20' : 'bg-slate-50 border-slate-200 dark:bg-slate-800/50 dark:border-slate-700/80'}`}>
                              <span className={`text-[14px] sm:text-[16px] font-extrabold tabular-nums tracking-tight ${itemProfit > 0 ? 'text-emerald-600 dark:text-emerald-400' : itemProfit < 0 ? 'text-rose-600 dark:text-rose-400' : 'text-slate-400'}`}>
                                {itemProfit > 0 && '+'}{formatNumber(itemProfit)}
                              </span>
                              <span className="text-[10px] font-bold text-slate-400">₭</span>
                            </div>
                          </div>
                          <div>
                            <label className={`${label} text-rose-500 dark:text-rose-400`}>ຕົ້ນທຶນ</label>
                            <MoneyInput value={item.cost} onChange={(v) => updateItem(item.id, 'cost', Number(v))} placeholder="0" className="font-semibold text-rose-500 dark:text-rose-400 w-full" />
                          </div>
                        </>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Action buttons (Moved from top to bottom) */}
          <div className="flex flex-wrap items-center justify-end gap-1.5 sm:gap-2 mt-4 pt-1">
            <label className="cursor-pointer h-8 sm:h-9 px-2 sm:px-3.5 rounded-lg bg-sky-50 dark:bg-sky-500/10 text-sky-600 dark:text-sky-400 text-[11px] sm:text-xs font-bold hover:bg-sky-100 dark:hover:bg-sky-500/20 active:scale-95 transition-all duration-150 flex items-center gap-1 sm:gap-1.5 shrink-0">
              <svg viewBox="0 0 24 24" fill="currentColor" className="w-3.5 h-3.5 sm:w-4 sm:h-4"><path d="M19 3H5c-1.11 0-2 .9-2 2v14c0 1.1.89 2 2 2h14c1.1 0 2-.9 2-2V5c0-1.1-.9-2-2-2zm0 16H5V5h14v14zm-5.04-6.71l-2.75 3.54-1.96-2.36L6.5 17h11l-3.54-4.71z"/></svg>
              ອັບໂຫຼດຫຼາຍຮູບ
              <input type="file" multiple accept="image/*" className="hidden" onChange={handleBulkImageUpload} />
            </label>
            <button type="button" onClick={() => setShowStockModal(true)} className="h-8 sm:h-9 px-2 sm:px-3.5 rounded-lg bg-emerald-50 dark:bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 text-[11px] sm:text-xs font-bold hover:bg-emerald-100 dark:hover:bg-emerald-500/20 active:scale-95 transition-all duration-150 flex items-center gap-1 sm:gap-1.5 shrink-0 cursor-pointer">
              <svg viewBox="0 0 24 24" fill="currentColor" className="w-3.5 h-3.5 sm:w-4 sm:h-4"><path d="M21 19V5c0-1.1-.9-2-2-2H5c-1.1 0-2 .9-2 2v14c0 1.1.9 2 2 2h14c1.1 0 2-.9 2-2zM8.5 13.5l2.5 3.01L14.5 12l4.5 6H5l3.5-4.5z"/></svg>
              ເພີ່ມຈາກສະຕັອກ
            </button>
            <button type="button" onClick={addItem} className="h-8 sm:h-9 px-2 sm:px-3.5 rounded-lg bg-indigo-50 dark:bg-indigo-500/10 text-indigo-600 dark:text-indigo-400 text-[11px] sm:text-xs font-bold hover:bg-indigo-100 dark:hover:bg-indigo-500/20 active:scale-95 transition-all duration-150 flex items-center gap-1 sm:gap-1.5 shrink-0 cursor-pointer">
              <svg viewBox="0 0 24 24" fill="none" strokeWidth={2.5} stroke="currentColor" className="w-3.5 h-3.5 sm:w-4 sm:h-4"><path strokeLinecap="round" strokeLinejoin="round" d="M12 4.5v15m7.5-7.5h-15" /></svg>
              ເພີ່ມລາຍການ
            </button>
          </div>

          {/* Compact Unified Row: Discount (Left) + Deposit (Right) */}
          <div className="mt-4 pt-3.5 border-t border-dashed border-slate-200 dark:border-slate-700">
            <div className="rounded-2xl p-3 sm:p-3.5 bg-slate-50/90 dark:bg-slate-800/50 border border-slate-200/80 dark:border-slate-700/70 space-y-2.5">
              <div className="grid grid-cols-2 gap-2.5 sm:gap-3.5 items-end">
                {/* Left: Customer Discount (ສ່ວນຫຼຸດ) */}
                <div className="flex flex-col gap-1.5 min-w-0">
                  <div className="flex items-center justify-between gap-1 min-w-0">
                    <div className="flex items-center gap-1.5 text-[11.5px] sm:text-xs font-extrabold text-slate-700 dark:text-slate-200 min-w-0">
                      <div className="w-6 h-6 rounded-lg bg-rose-100/90 dark:bg-rose-500/20 text-rose-600 dark:text-rose-400 flex items-center justify-center shrink-0">
                        <svg viewBox="0 0 24 24" fill="none" strokeWidth={2.2} stroke="currentColor" className="w-3.5 h-3.5">
                          <path strokeLinecap="round" strokeLinejoin="round" d="M9.568 3H5.25A2.25 2.25 0 003 5.25v4.318c0 .597.237 1.17.659 1.591l9.581 9.581c.699.699 1.78.872 2.607.33a18.095 18.095 0 005.223-5.223c.542-.827.369-1.908-.33-2.607L11.16 3.66A2.25 2.25 0 009.568 3z" />
                          <path strokeLinecap="round" strokeLinejoin="round" d="M6 6h.008v.008H6V6z" />
                        </svg>
                      </div>
                      <span className="truncate">ສ່ວນຫຼຸດ</span>
                    </div>

                    {/* Ultra-Compact Kip / % Switcher */}
                    <div className="inline-flex bg-white dark:bg-slate-900 p-0.5 rounded-lg border border-slate-200/80 dark:border-slate-700 shrink-0">
                      <button
                        type="button"
                        onClick={() => {
                          if (discountType !== 'amount') {
                            setDiscountType('amount');
                            setDiscountValue(discountAmount > 0 ? String(discountAmount) : '');
                          }
                        }}
                        className={`px-1.5 sm:px-2 h-5.5 rounded-md text-[10.5px] font-black transition-all cursor-pointer ${
                          discountType === 'amount'
                            ? 'bg-rose-600 text-white shadow-2xs'
                            : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
                        }`}
                      >
                        ₭
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          if (discountType !== 'percent') {
                            setDiscountType('percent');
                            setDiscountValue('');
                          }
                        }}
                        className={`px-1.5 sm:px-2 h-5.5 rounded-md text-[10.5px] font-black transition-all cursor-pointer ${
                          discountType === 'percent'
                            ? 'bg-rose-600 text-white shadow-2xs'
                            : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
                        }`}
                      >
                        %
                      </button>
                    </div>
                  </div>

                  {discountType === 'amount' ? (
                    <MoneyInput
                      value={discountValue}
                      onChange={setDiscountValue}
                      placeholder="0"
                      className="w-full text-rose-600 dark:text-rose-400 font-extrabold bg-white dark:bg-slate-900 border-slate-200/90 dark:border-slate-700"
                    />
                  ) : (
                    <div className="relative">
                      <input
                        type="number"
                        inputMode="decimal"
                        min="0"
                        max="100"
                        step="any"
                        value={discountValue}
                        onChange={(e) => {
                          const raw = e.target.value;
                          if (raw === '') {
                            setDiscountValue('');
                            return;
                          }
                          const num = Number(raw);
                          if (!Number.isNaN(num)) {
                            setDiscountValue(String(Math.min(100, Math.max(0, num))));
                          }
                        }}
                        placeholder="0"
                        className={`${field} w-full text-right pr-8 text-rose-600 dark:text-rose-400 font-extrabold bg-white dark:bg-slate-900 border-slate-200/90 dark:border-slate-700 tabular-nums`}
                      />
                      <span className="absolute right-3 top-1/2 -translate-y-1/2 text-xs font-black text-rose-500 pointer-events-none">
                        %
                      </span>
                    </div>
                  )}
                </div>

                {/* Right: Deposit (ຍອດເງິນມັດຈຳ) */}
                <div className="flex flex-col gap-1.5 min-w-0">
                  <div className="flex items-center justify-between gap-1 min-w-0">
                    <div className="flex items-center gap-1.5 text-[11.5px] sm:text-xs font-extrabold text-slate-700 dark:text-slate-200 min-w-0">
                      <div className="w-6 h-6 rounded-lg bg-amber-100/90 dark:bg-amber-500/20 text-amber-600 dark:text-amber-400 flex items-center justify-center shrink-0">
                        <svg viewBox="0 0 24 24" fill="none" strokeWidth={2} stroke="currentColor" className="w-3.5 h-3.5">
                          <path strokeLinecap="round" strokeLinejoin="round" d="M12 6v12m-3-2.818l.879.659c1.171.879 3.07.879 4.242 0 1.172-.879 1.172-2.303 0-3.182C13.536 12.219 12.768 12 12 12c-.725 0-1.45-.22-2.003-.659-1.106-.879-1.106-2.303 0-3.182s2.9-.879 4.006 0l.415.33M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
                        </svg>
                      </div>
                      <span className="truncate">ມັດຈຳ (₭)</span>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      {Number(deposit) > 0 && (
                        <button
                          type="button"
                          onClick={() => {
                            setDeposit('');
                            if (paymentMethod === 'ຈ່າຍແລ້ວ') setPaymentMethod('COD');
                          }}
                          className="text-[10.5px] font-bold text-slate-400 hover:text-rose-500 transition-colors cursor-pointer"
                        >
                          ລ້າງ
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => {
                          if (!editingDepositPresets) {
                            setDepositPresetDrafts([
                              String(depositPresets[0] ?? ''),
                              String(depositPresets[1] ?? ''),
                              String(depositPresets[2] ?? ''),
                            ]);
                          }
                          setEditingDepositPresets((v) => !v);
                        }}
                        title="ຕັ້ງຄ່າປຸ່ມຍອດມັດຈຳໄວ"
                        aria-label="ຕັ້ງຄ່າປຸ່ມຍອດມັດຈຳໄວ"
                        className={`w-6 h-6 rounded-lg border flex items-center justify-center transition-colors cursor-pointer ${
                          editingDepositPresets
                            ? 'bg-amber-500 text-white border-amber-500'
                            : 'bg-white dark:bg-slate-900 text-slate-500 dark:text-slate-400 border-slate-200/90 dark:border-slate-700 hover:text-amber-600 hover:border-amber-300'
                        }`}
                      >
                        <svg viewBox="0 0 24 24" fill="none" strokeWidth={2} stroke="currentColor" className="w-3.5 h-3.5">
                          <path strokeLinecap="round" strokeLinejoin="round" d="M9.594 3.94c.09-.542.56-.94 1.11-.94h2.593c.55 0 1.02.398 1.11.94l.213 1.281c.063.374.313.686.645.87.074.04.147.083.22.127.324.196.72.257 1.075.124l1.217-.456a1.125 1.125 0 011.37.49l1.296 2.247a1.125 1.125 0 01-.26 1.431l-1.003.827c-.293.24-.438.613-.431.992a6.759 6.759 0 010 .255c-.007.378.138.75.43.99l1.005.828c.424.35.534.954.26 1.43l-1.298 2.247a1.125 1.125 0 01-1.369.491l-1.217-.456c-.355-.133-.75-.072-1.076.124a6.57 6.57 0 01-.22.128c-.331.183-.581.495-.644.869l-.213 1.28c-.09.543-.56.941-1.11.941h-2.594c-.55 0-1.02-.398-1.11-.94l-.213-1.281c-.062-.374-.312-.686-.644-.87a6.52 6.52 0 01-.22-.127c-.325-.196-.72-.257-1.076-.124l-1.217.456a1.125 1.125 0 01-1.369-.49l-1.297-2.247a1.125 1.125 0 01.26-1.431l1.004-.827c.292-.24.437-.613.43-.992a6.932 6.932 0 010-.255c.007-.378-.138-.75-.43-.99l-1.004-.828a1.125 1.125 0 01-.26-1.43l1.297-2.247a1.125 1.125 0 011.37-.491l1.216.456c.356.133.751.072 1.076-.124.072-.044.146-.087.22-.128.332-.183.582-.495.644-.869l.214-1.281z" />
                          <path strokeLinecap="round" strokeLinejoin="round" d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
                        </svg>
                      </button>
                    </div>
                  </div>

                  <MoneyInput
                    value={deposit}
                    onChange={(val) => {
                      setDeposit(val);
                      const num = Number(val) || 0;
                      if (totalSales > 0 && num >= totalSales) {
                        setPaymentMethod('ຈ່າຍແລ້ວ');
                      } else if (paymentMethod === 'ຈ່າຍແລ້ວ' && num > 0 && num < totalSales) {
                        setPaymentMethod('COD');
                      }
                    }}
                    placeholder="0"
                    className="w-full text-amber-600 dark:text-amber-400 font-extrabold bg-white dark:bg-slate-900 border-slate-200/90 dark:border-slate-700"
                  />
                </div>
              </div>

              {/* Inline Deposit Preset Settings Panel (when gear tapped) */}
              {editingDepositPresets && (
                <div className="p-2.5 rounded-xl bg-amber-50/90 dark:bg-amber-950/30 border border-amber-200/90 dark:border-amber-500/35 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-extrabold text-amber-800 dark:text-amber-200">
                      ⚙️ ຕັ້ງຄ່າປຸ່ມຍອດມັດຈຳໄວ (₭)
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        setDepositPresets(DEFAULT_DEPOSIT_PRESETS);
                        setDepositPresetDrafts(['20000', '50000', '100000']);
                        if (typeof window !== 'undefined') {
                          try {
                            const slug = getCurrentShopSlug() || 'namfon';
                            localStorage.removeItem(`deposit_presets_${slug}`);
                          } catch {}
                        }
                      }}
                      className="text-[10.5px] font-bold text-amber-700 dark:text-amber-300 hover:underline cursor-pointer"
                    >
                      ຄ່າເລີ່ມຕົ້ນ
                    </button>
                  </div>
                  <div className="grid grid-cols-3 gap-1.5">
                    {[0, 1, 2].map((idx) => (
                      <MoneyInput
                        key={idx}
                        value={depositPresetDrafts[idx] || ''}
                        onChange={(val) =>
                          setDepositPresetDrafts((prev) => {
                            const next = [...prev];
                            next[idx] = val;
                            return next;
                          })
                        }
                        placeholder={`ປຸ່ມ ${idx + 1}`}
                        className="w-full h-8 text-xs font-extrabold text-amber-700 dark:text-amber-300 bg-white dark:bg-slate-900 border-amber-200 dark:border-amber-700/60"
                      />
                    ))}
                  </div>
                  <div className="flex items-center justify-end gap-1.5">
                    <button
                      type="button"
                      onClick={() => setEditingDepositPresets(false)}
                      className="h-7 px-2.5 rounded-lg bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-[11px] font-bold text-slate-600 dark:text-slate-300 cursor-pointer"
                    >
                      ຍົກເລີກ
                    </button>
                    <button
                      type="button"
                      onClick={handleSaveDepositPresets}
                      className="h-7 px-3 rounded-lg bg-amber-500 hover:bg-amber-600 text-white text-[11px] font-extrabold shadow-2xs cursor-pointer active:scale-95"
                    >
                      ບັນທຶກປຸ່ມ
                    </button>
                  </div>
                </div>
              )}

              {/* Quick Deposit Presets + Full Transfer (ໂອນເຕັມ) */}
              {(() => {
                const isFullTransferActive =
                  totalSales > 0 && Number(deposit) === totalSales && paymentMethod === 'ຈ່າຍແລ້ວ';
                return (
                  <div className="space-y-1">
                    <span className="text-[10px] font-extrabold text-amber-600/90 dark:text-amber-400/90 px-0.5">
                      ມັດຈຳໄວ / ໂອນເຕັມ
                    </span>
                    <div className="grid grid-cols-4 gap-1.5">
                      {depositPresets.map((preset, idx) => {
                        const isSelected =
                          Number(deposit) === preset && !isFullTransferActive;
                        return (
                          <button
                            key={`${preset}_${idx}`}
                            type="button"
                            onClick={() => {
                              if (isSelected) {
                                setDeposit('');
                                if (paymentMethod === 'ຈ່າຍແລ້ວ') setPaymentMethod('COD');
                              } else {
                                setDeposit(String(preset));
                                if (totalSales > 0 && preset >= totalSales) {
                                  setPaymentMethod('ຈ່າຍແລ້ວ');
                                } else if (paymentMethod === 'ຈ່າຍແລ້ວ') {
                                  setPaymentMethod('COD');
                                }
                              }
                            }}
                            className={`h-7.5 rounded-xl text-[10.5px] sm:text-[11px] font-extrabold border transition-all cursor-pointer active:scale-95 truncate px-1 ${
                              isSelected
                                ? 'bg-amber-500 text-white border-amber-500 shadow-2xs'
                                : 'bg-amber-50/70 dark:bg-amber-500/10 text-amber-700 dark:text-amber-300 border-amber-200/80 dark:border-amber-500/30 hover:bg-amber-100/80'
                            }`}
                            title={`ມັດຈຳ ${preset.toLocaleString()} ₭`}
                          >
                            {formatDepositChip(preset)}
                          </button>
                        );
                      })}
                      <button
                        type="button"
                        disabled={totalSales <= 0}
                        onClick={() => {
                          if (isFullTransferActive) {
                            setDeposit('');
                            setPaymentMethod('COD');
                          } else if (totalSales > 0) {
                            setDeposit(String(totalSales));
                            setPaymentMethod('ຈ່າຍແລ້ວ');
                          }
                        }}
                        className={`h-7.5 rounded-xl text-[10.5px] sm:text-[11px] font-extrabold border transition-all cursor-pointer active:scale-95 disabled:opacity-45 disabled:cursor-not-allowed truncate px-1 ${
                          isFullTransferActive
                            ? 'bg-emerald-600 text-white border-emerald-600 shadow-2xs'
                            : 'bg-emerald-50/80 dark:bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-200/90 dark:border-emerald-500/35 hover:bg-emerald-100/90'
                        }`}
                        title={
                          totalSales > 0
                            ? `ໂອນເຕັມ ${totalSales.toLocaleString()} ₭`
                            : 'ປ້ອນລາຄາສິນຄ້າກ່ອນ'
                        }
                      >
                        ✓ ໂອນເຕັມ
                      </button>
                    </div>
                  </div>
                );
              })()}

              {/* Compact Quick Discount Preset Chips */}
              <div className="space-y-1">
                <span className="text-[10px] font-extrabold text-rose-500/90 dark:text-rose-400/90 px-0.5">
                  ສ່ວນຫຼຸດໄວ
                </span>
                <div className="flex items-center gap-1.5">
                  <div className="grid grid-cols-4 gap-1.5 flex-1">
                  {(discountType === 'percent'
                    ? [5, 10, 15, 20]
                    : [10000, 20000, 50000, 100000]
                  ).map((preset) => {
                    const isSelected = Number(discountValue) === preset;
                    return (
                      <button
                        key={preset}
                        type="button"
                        onClick={() => setDiscountValue(isSelected ? '' : String(preset))}
                        className={`h-7 rounded-xl text-[10.5px] sm:text-[11px] font-extrabold border transition-all cursor-pointer active:scale-95 ${
                          isSelected
                            ? 'bg-rose-600 text-white border-rose-600 shadow-2xs'
                            : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 border-slate-200/80 dark:border-slate-700 hover:border-rose-300 hover:text-rose-600'
                        }`}
                      >
                        {discountType === 'percent' ? `-${preset}%` : `-${(preset / 1000).toLocaleString()}K`}
                      </button>
                    );
                  })}
                </div>
                  {parsedDiscountNum > 0 && (
                    <button
                      type="button"
                      onClick={() => setDiscountValue('')}
                      className="h-7 px-2 rounded-xl text-[10.5px] font-bold bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-700 text-slate-500 hover:text-rose-600 cursor-pointer shrink-0"
                    >
                      ລ້າງ
                    </button>
                  )}
                </div>
              </div>

              {/* Compact Inline Summary (Shown only when discount or deposit is entered) */}
              {(discountAmount > 0 || (Number(deposit) > 0 && totalSales > 0)) && (
                <div className="flex flex-wrap items-center justify-between gap-2 px-2.5 py-1.5 rounded-xl bg-white dark:bg-slate-900/80 border border-slate-200/80 dark:border-slate-700/70 text-[11px]">
                  {discountAmount > 0 ? (
                    <span className="font-bold text-rose-600 dark:text-rose-400 tabular-nums">
                      ຫຼຸດ{discountType === 'percent' ? ` ${activeDiscount?.value}%` : ''}: -{formatNumber(discountAmount)} ₭
                    </span>
                  ) : (
                    <span className="font-semibold text-slate-500 dark:text-slate-400">ຍອດຄ້າງຊຳລະ (COD):</span>
                  )}
                  <span className="font-black text-amber-600 dark:text-amber-400 tabular-nums ml-auto">
                    {Number(deposit) > 0
                      ? `COD: ${formatNumber(Math.max(0, totalSales - (Number(deposit) || 0)))} ₭`
                      : `ເຫຼືອ: ${formatNumber(totalSales)} ₭`}
                  </span>
                </div>
              )}
            </div>
          </div>
        </section>

        {/* Order Details Card */}
        <section className={`${card} ${pad}`}>
          <div className="grid grid-cols-2 md:grid-cols-4 gap-5">
            <div>
              <div className="flex items-center gap-2 mb-1.5">
                <svg viewBox="0 0 24 24" fill="currentColor" className="w-4 h-4 text-blue-500"><path d="M19 4h-1V2h-2v2H8V2H6v2H5c-1.11 0-1.99.9-1.99 2L3 20c0 1.1.89 2 2 2h14c1.1 0 2-.9 2-2V6c0-1.1-.9-2-2-2zm0 16H5V10h14v10zm0-12H5V6h14v2z"/></svg>
                <label className="text-[11px] font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider mb-0">ວັນທີຮັບອໍເດີ</label>
              </div>
              <input type="date" value={orderDate} onChange={e => setOrderDate(e.target.value)} className={`${field} font-bold text-center`} />
            </div>

            <div>
              <div className="flex items-center gap-2 mb-1.5">
                <svg viewBox="0 0 24 24" fill="currentColor" className="w-4 h-4 text-blue-400"><path d="M20 12c0-1.1.9-2 2-2V6c0-1.1-.9-2-2-2H4c-1.1 0-2 .9-2 2v4c1.1 0 2 .9 2 2s-.9 2-2 2v4c0 1.1.9 2 2 2h16c1.1 0 2-.9 2-2v-4c-1.1 0-2-.9-2-2zm-7 2h-2v-2h2v2zm0-4h-2V8h2v2z"/></svg>
                <label className="text-[11px] font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider mb-0">ສະຖານະອໍເດີ</label>
              </div>
              <SelectField value={status} onChange={setStatus} options={STATUSES} className="font-bold text-blue-600 dark:text-blue-400 bg-blue-50/50 dark:bg-blue-500/10" />
            </div>

            <div>
              <div className="flex items-center gap-2 mb-1.5">
                <svg viewBox="0 0 24 24" fill="currentColor" className="w-4 h-4 text-purple-500"><path d="M21 7.28V5c0-1.1-.9-2-2-2H5c-1.1 0-2 .9-2 2v14c0 1.1.9 2 2 2h14c1.1 0 2-.9 2-2v-2.28A2 2 0 0022 15V9a2 2 0 00-1-1.72zM20 15h-4V9h4v6zM5 19V5h14v2h-6c-1.1 0-2 .9-2 2v6c0 1.1.9 2 2 2h6v2H5z"/></svg>
                <label className="text-[11px] font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider mb-0">ກະເປົາຮັບເງິນ</label>
              </div>
              <SelectField value={wallet} onChange={setWallet} options={walletOptions.length > 0 ? walletOptions.map(w => w.name) : ['—']} className="font-semibold text-purple-700 dark:text-purple-400 bg-purple-50/50 dark:bg-purple-500/10" />
            </div>

            <div>
              <div className="flex items-center gap-2 mb-1.5">
                <svg viewBox="0 0 24 24" fill="currentColor" className="w-4 h-4 text-emerald-500"><path d="M11.8 10.9c-2.27-.59-3-1.2-3-2.15 0-1.09 1.01-1.85 2.7-1.85 1.78 0 2.44.85 2.5 2.1h2.21c-.07-1.72-1.12-3.3-3.21-3.81V3h-3v2.16c-1.94.42-3.5 1.68-3.5 3.61 0 2.31 1.91 3.46 4.7 4.13 2.5.6 3 1.48 3 2.41 0 .69-.49 1.79-2.7 1.79-2.06 0-2.87-.92-2.98-2.1h-2.2c.12 2.19 1.76 3.42 3.68 3.83V21h3v-2.15c1.95-.37 3.5-1.5 3.5-3.55 0-2.84-2.43-3.81-4.7-4.4z"/></svg>
                <label className="text-[11px] font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider mb-0">ການຊຳລະ</label>
              </div>
              <div className="flex bg-slate-100 dark:bg-slate-800 p-1 rounded-xl gap-1 h-11">
                <button
                  type="button"
                  onClick={() => setPaymentMethod('COD')}
                  className={`flex-1 h-full text-[13px] font-bold rounded-lg transition-all duration-150 ${paymentMethod === 'COD' ? 'bg-white dark:bg-slate-700 text-orange-600 dark:text-orange-400 shadow-sm' : 'text-slate-500 hover:text-slate-700 dark:text-slate-400 dark:hover:text-slate-200'}`}
                >
                  <span className="flex items-center justify-center gap-1.5">
                    <svg viewBox="0 0 24 24" fill="none" strokeWidth={2.5} stroke="currentColor" className="w-3.5 h-3.5"><path strokeLinecap="round" strokeLinejoin="round" d="M8.25 18.75a1.5 1.5 0 01-3 0m3 0a1.5 1.5 0 00-3 0m3 0h6m-9 0H3.375a1.125 1.125 0 01-1.125-1.125V14.25m17.25 4.5a1.5 1.5 0 01-3 0m3 0a1.5 1.5 0 00-3 0m3 0h1.125c.621 0 1.129-.504 1.09-1.124a17.902 17.902 0 00-3.213-9.193 2.056 2.056 0 00-1.58-.86H14.25M16.5 18.75h-2.25m0-11.177v-.63c0-.621-.504-1.125-1.125-1.125H4.125C3.504 5.818 3 6.322 3 6.943v10.982a1.125 1.125 0 001.125 1.125h1.5m8.25-13.5V18.75m0-13.5h-2.25" /></svg>
                    COD
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setPaymentMethod('ຈ່າຍແລ້ວ');
                    const curDep = Number(deposit) || 0;
                    if (totalSales > 0 && curDep > 0 && curDep < totalSales) {
                      setDeposit(String(totalSales));
                    }
                  }}
                  className={`flex-1 h-full text-[13px] font-bold rounded-lg transition-all duration-150 ${paymentMethod === 'ຈ່າຍແລ້ວ' ? 'bg-white dark:bg-slate-700 text-emerald-600 dark:text-emerald-400 shadow-sm' : 'text-slate-500 hover:text-slate-700 dark:text-slate-400 dark:hover:text-slate-200'}`}
                >
                  <span className="flex items-center justify-center gap-1.5">
                    <svg viewBox="0 0 24 24" fill="none" strokeWidth={2.5} stroke="currentColor" className="w-3.5 h-3.5"><path strokeLinecap="round" strokeLinejoin="round" d="M4.5 12.75l6 6 9-13.5"/></svg>
                    ຈ່າຍແລ້ວ
                  </span>
                </button>
              </div>
            </div>
          </div>
        </section>

        {/* Summary & Save Card */}
        <section className={`${card} ${pad} overflow-hidden relative`}>
          <div className="absolute top-0 right-0 w-64 h-64 bg-blue-50 dark:bg-blue-900/10 rounded-full blur-3xl -mr-20 -mt-20 pointer-events-none"></div>
          <div className="relative flex flex-col xl:flex-row items-center justify-between gap-8 xl:gap-4">
            <div className={`grid grid-cols-2 ${perms.canViewCostProfit ? 'md:grid-cols-4' : 'md:grid-cols-2'} gap-6 md:gap-10 w-full xl:w-auto flex-1`}>
              <div className="flex flex-col items-center xl:items-start text-center xl:text-left">
                <span className="text-[11px] font-bold text-slate-400 uppercase tracking-widest mb-1">
                  {discountAmount > 0 ? 'ຍອດຂາຍສຸດທິ' : 'ຍອດຂາຍ'}
                </span>
                <span className="text-2xl sm:text-3xl font-extrabold text-slate-800 dark:text-white tabular-nums">
                  {formatNumber(totalSales)} <span className="text-lg">K</span>
                </span>
                {discountAmount > 0 && (
                  <span className="text-[11px] font-bold text-rose-500 tabular-nums mt-0.5">
                    <span className="line-through text-slate-400 mr-1">{formatNumber(itemsSubtotal)}</span>
                    (-{formatNumber(discountAmount)} ₭)
                  </span>
                )}
              </div>
              <div className="flex flex-col items-center xl:items-start text-center xl:text-left">
                <span className="text-[11px] font-bold text-amber-500 uppercase tracking-widest mb-1">ມັດຈຳ</span>
                <span className="text-2xl sm:text-3xl font-extrabold text-amber-500 tabular-nums">
                  {formatNumber(deposit || 0)} <span className="text-lg">K</span>
                </span>
              </div>
              {perms.canViewCostProfit && (
                <>
                  <div className="flex flex-col items-center xl:items-start text-center xl:text-left">
                    <span className="text-[11px] font-bold text-rose-500 uppercase tracking-widest mb-1">ຕົ້ນທຶນ</span>
                    <span className="text-2xl sm:text-3xl font-extrabold text-rose-500 tabular-nums">
                      {formatNumber(totalOutlay)} <span className="text-lg">K</span>
                    </span>
                  </div>
                  <div className="flex flex-col items-center xl:items-start text-center xl:text-left">
                    <span className={`text-[11px] font-bold uppercase tracking-widest mb-1 ${totalProfit >= 0 ? 'text-emerald-500' : 'text-rose-500'}`}>ກຳໄລຄາດໝາຍ</span>
                    <span className={`text-3xl sm:text-4xl font-black tabular-nums tracking-tight ${totalProfit >= 0 ? 'text-emerald-500' : 'text-rose-500'}`}>
                      {totalProfit > 0 && '+'}{formatNumber(totalProfit)} <span className="text-xl">K</span>
                    </span>
                  </div>
                </>
              )}
            </div>
            
            <div className="w-full xl:w-auto shrink-0 flex items-center gap-3">
              {onCancel && (
                <button
                  type="button"
                  onClick={onCancel}
                  className="flex-1 xl:flex-initial xl:w-32 h-14 sm:h-16 text-base rounded-[20px] bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-600 dark:text-slate-300 font-bold active:scale-95 transition-all flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <ArrowLeft className="w-5 h-5" />
                  <span>ຍົກເລີກ</span>
                </button>
              )}
              <button onClick={handleSave} disabled={loading || isUploading || uploadingItemId !== null} className={`${onCancel ? 'flex-[2]' : 'w-full'} xl:w-56 h-14 sm:h-16 text-lg rounded-[20px] bg-[#4f46e5] hover:bg-[#4338ca] text-white font-bold shadow-lg shadow-indigo-500/30 flex items-center justify-center gap-2 active:scale-95 transition-all cursor-pointer`}>
                {loading ? (
                  <>
                    <div className="w-6 h-6 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                    ກຳລັງບັນທຶກ...
                  </>
                ) : (isUploading || uploadingItemId !== null) ? (
                  <>
                    <div className="w-6 h-6 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                    ອັບໂຫຼດຮູບ...
                  </>
                ) : (
                  <>
                    <svg viewBox="0 0 24 24" fill="currentColor" className="w-6 h-6">
                      <path fillRule="evenodd" d="M2.25 12c0-5.385 4.365-9.75 9.75-9.75s9.75 4.365 9.75 9.75-4.365 9.75-9.75 9.75S2.25 17.385 2.25 12zm13.36-1.814a.75.75 0 10-1.22-.872l-3.236 4.53L9.53 12.22a.75.75 0 00-1.06 1.06l2.25 2.25a.75.75 0 001.14-.094l4.5-6.3z" clipRule="evenodd" />
                    </svg>
                    {editId ? 'ບັນທຶກການແກ້ໄຂ' : 'ບັນທຶກ'}
                  </>
                )}
              </button>
            </div>
          </div>
        </section>

      </div>

      {/* Stock Selection Modal */}
      <BaseModal
        isOpen={showStockModal}
        onClose={() => setShowStockModal(false)}
        title={
          <div>
            <h3 className="text-lg font-bold text-slate-800 dark:text-white">ເລືອກສິນຄ້າຈາກສະຕັອກ</h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 font-normal mt-0.5">ຄລິກທີ່ສິນຄ້າເພື່ອເພີ່ມລົງໃນບິນ</p>
          </div>
        }
        icon={<svg viewBox="0 0 24 24" fill="currentColor" className="w-6 h-6"><path d="M21 19V5c0-1.1-.9-2-2-2H5c-1.1 0-2 .9-2 2v14c0 1.1.9 2 2 2h14c1.1 0 2-.9 2-2zM8.5 13.5l2.5 3.01L14.5 12l4.5 6H5l3.5-4.5z"/></svg>}
        maxWidth="max-w-[900px]"
        maxHeight="max-h-[80vh]"
        width="w-[95vw]"
        headerBottom={
          <div className="relative mt-2">
            <svg viewBox="0 0 24 24" fill="none" strokeWidth={2} stroke="currentColor" className="absolute left-3.5 top-1/2 -translate-y-1/2 w-5 h-5 text-slate-400"><path strokeLinecap="round" strokeLinejoin="round" d="M21 21l-5.197-5.197m0 0A7.5 7.5 0 105.196 5.196a7.5 7.5 0 0010.607 10.607z" /></svg>
            <input
              type="text"
              value={stockSearch}
              onChange={e => setStockSearch(e.target.value)}
              placeholder="ຄົ້ນຫາຊື່ສິນຄ້າ..."
              className="w-full h-11 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl pl-11 pr-4 text-[16px] font-semibold text-slate-800 dark:text-slate-200 placeholder-slate-400 outline-none transition-colors focus:border-teal-400"
            />
          </div>
        }
        bodyClassName="p-4 sm:p-5 bg-slate-50/50 dark:bg-slate-900/50"
      >
        {stocks.filter(s => (s.itemName || "").toLowerCase().includes((stockSearch || "").toLowerCase())).length === 0 ? (
          <div className="text-center py-10">
            <div className="w-16 h-16 mx-auto mb-3 rounded-full bg-slate-100 dark:bg-slate-800 flex items-center justify-center text-slate-300 dark:text-slate-600">
              <svg viewBox="0 0 24 24" fill="currentColor" className="w-8 h-8"><path d="M21 19V5c0-1.1-.9-2-2-2H5c-1.1 0-2 .9-2 2v14c0 1.1.9 2 2 2h14c1.1 0 2-.9 2-2zM8.5 13.5l2.5 3.01L14.5 12l4.5 6H5l3.5-4.5z"/></svg>
            </div>
            <p className="text-slate-500 dark:text-slate-400 font-bold">ບໍ່ພົບສິນຄ້າທີ່ຄົ້ນຫາ</p>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3">
            {stocks.filter(s => (s.itemName || "").toLowerCase().includes((stockSearch || "").toLowerCase())).map(stock => (
              <div
                key={stock.id}
                onClick={() => handleSelectFromStock(stock)}
                className="flex items-center gap-3 p-3 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl cursor-pointer hover:border-teal-400 dark:hover:border-teal-500 hover:shadow-md transition-all active:scale-95 group"
              >
                {stock.imageUrl ? (
                  <img src={stock.imageUrl} className="w-14 h-14 rounded-lg object-cover bg-slate-50 dark:bg-slate-700 shrink-0" alt="" />
                ) : (
                  <div className="w-14 h-14 rounded-lg bg-slate-50 dark:bg-slate-700 flex items-center justify-center text-slate-300 dark:text-slate-500 shrink-0 border border-slate-100 dark:border-slate-600 group-hover:text-teal-400 transition-colors">
                    <svg viewBox="0 0 24 24" fill="currentColor" className="w-6 h-6"><path d="M21 19V5c0-1.1-.9-2-2-2H5c-1.1 0-2 .9-2 2v14c0 1.1.9 2 2 2h14c1.1 0 2-.9 2-2zM8.5 13.5l2.5 3.01L14.5 12l4.5 6H5l3.5-4.5z"/></svg>
                  </div>
                )}
                <div className="flex-1 min-w-0">
                  <div className="font-bold text-slate-800 dark:text-slate-200 text-sm truncate">{stock.itemName}</div>
                  <div className="flex flex-wrap items-center gap-1.5 mt-1">
                    <span className="text-[10px] font-bold text-emerald-600 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-500/10 px-1.5 py-0.5 rounded uppercase tracking-wider border border-emerald-100 dark:border-emerald-500/20">
                      ສະຕັອກ: {stock.quantity}
                    </span>
                    <span className="text-[10px] font-bold text-slate-500 dark:text-slate-400 bg-slate-100 dark:bg-slate-700 px-1.5 py-0.5 rounded border border-slate-200 dark:border-slate-600">
                      ₭{new Intl.NumberFormat('lo-LA').format(stock.sellingPrice)}
                    </span>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </BaseModal>

      <ImageGalleryModal
        images={galleryImages}
        initialIndex={galleryIndex}
        isOpen={galleryImages.length > 0}
        onClose={() => setGalleryImages([])}
      />
    </div>
  );
}
