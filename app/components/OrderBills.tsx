'use client';

import React, { useState, useEffect, useMemo, useCallback, useRef, useDeferredValue } from 'react';
import { motion } from 'framer-motion';
import {
  Search,
  Printer,
  Check,
  CheckCircle2,
  ArrowUpRight,
  RefreshCw,
  X,
  Phone,
  MapPin,
  Loader2,
  Pencil,
  AlertTriangle,
  Save,
  ZoomIn,
  Link2,
  Scissors,
  RotateCcw,
  Package,
  Plus,
  Sparkles,
  Database,
} from 'lucide-react';
import { supabase } from '@/app/lib/supabase';
import { fetchBillsOrders } from '@/app/lib/orderFetch';
import { copyToClipboard } from '@/app/lib/clipboard';
import {
  filterOrdersForCurrentShop,
  getCurrentShopSlug,
  isNamfonAlias,
} from '@/app/lib/shopFilter';
import { formatPhoneWithZero, getWhatsAppUrl, normalizeLaoPhone } from '@/app/lib/phoneUtils';
import WhatsAppIcon from '@/app/storefront/components/WhatsAppIcon';
import { parseOrderAgentMeta } from '@/app/lib/agentUtils';
import { parseOrderDiscount, computeDiscountAmount } from '@/app/lib/discountUtils';
import {
  CustomerDepositClaim,
  parseDepositClaim,
  stripDepositClaimTag,
  computeApprovedDepositPatch,
} from '@/app/lib/depositClaimUtils';
import {
  TransportPhones,
  getLocalTransportPhones,
  saveLocalTransportPhones,
  resolveSenderPhoneForTransport,
} from '@/app/lib/transportPhones';
import { useOrderHighlights, getOrderCardHighlightClasses } from '@/app/lib/useOrderHighlights';
import { resetNotifyTagForStatus } from '@/app/lib/notifyUtils';
import { cleanField, normalizeTransport, fmtKip } from '@/app/lib/orderFormatters';
import {
  type CustomLaoBranch,
  stripVillagePrefix,
  stripDistrictPrefix,
  stripProvincePrefix,
  cleanVillageForDirectory,
  isNewLaoAddress,
  buildHistoricalAddressEntries,
  suggestFromVillageInput,
  inferDistrictAndProvinceFromVillage,
  suggestDistricts,
  inferProvinceFromDistrict,
} from '@/app/lib/laoAddressSmart';
import {
  fetchCustomLaoBranches,
  getCachedCustomLaoBranches,
  saveCustomLaoBranch,
} from '@/app/lib/laoBranchesStore';
import { getCustomerShippingLink } from '@/app/lib/orderLinkUtils';
import { getItemImageUrl } from '@/app/lib/uploadImage';
import { BaseModal } from '@/app/components/BaseModal';
import { ResilientImage } from '@/app/components/ResilientImage';
import { ImageGalleryModal, type GalleryImage } from '@/app/components/ImageGalleryModal';
import BluetoothPrinterBar, { useBluetoothPrinter } from '@/app/components/BluetoothPrinterBar';
import {
  feedPaperViaBluetooth,
  printBillsViaBluetooth,
  printBillsViaBrowser,
} from '@/app/lib/bluetoothPrinter';

interface BillOrderItem {
  name?: string;
  price?: number;
  qty?: number;
  status?: string;
  image_url?: string;
  imageUrl?: string;
  image?: string;
}

interface BillOrder {
  id: string;
  customer_name?: string;
  customer_phone?: string;
  phone?: string;
  total_sales?: number;
  price?: number;
  deposit?: number;
  transfer_amount?: number;
  payment_method?: string;
  status?: string;
  shipping_company?: string;
  transport?: string;
  branch?: string;
  village?: string;
  district?: string;
  province?: string;
  image_url?: string;
  public_token?: string;
  items?: BillOrderItem[];
  notes?: string;
  created_at?: string;
  status_updated_at?: string;
}

const PREPARING_BILL_STATUS = 'ກຽມສົ່ງເຄື່ອງ';
const STANDARD_TRANSPORTS = ['ອານຸສິດ', 'ຮຸ່ງອາລຸນ'] as const;

function parseCustomSenderPhone(notes?: string): string {
  const m = String(notes || '').match(/\[CUSTOM_SENDER_PHONE:([^\]]+)\]/);
  return m && m[1] ? m[1].trim() : '';
}

function upsertCustomSenderPhoneInNotes(notes: string | undefined, phone: string): string {
  const cleaned = String(notes || '')
    .replace(/\s*\[CUSTOM_SENDER_PHONE:[^\]]*\]/g, '')
    .trim();
  const trimmedPhone = phone.trim();
  if (!trimmedPhone) return cleaned;
  return cleaned
    ? `${cleaned} [CUSTOM_SENDER_PHONE:${trimmedPhone}]`
    : `[CUSTOM_SENDER_PHONE:${trimmedPhone}]`;
}

function getRememberedCustomTransportPhone(shopSlug: string, transportName: string): string {
  if (typeof window === 'undefined' || !transportName.trim()) return '';
  try {
    const raw = localStorage.getItem(`custom_transport_phones_${shopSlug}`);
    if (!raw) return '';
    const map = JSON.parse(raw) as Record<string, string>;
    return (map[transportName.trim().toLowerCase()] || '').trim();
  } catch {
    return '';
  }
}

function saveRememberedCustomTransportPhone(
  shopSlug: string,
  transportName: string,
  phone: string
): void {
  if (typeof window === 'undefined' || !transportName.trim() || !phone.trim()) return;
  try {
    const key = `custom_transport_phones_${shopSlug}`;
    const raw = localStorage.getItem(key);
    const map: Record<string, string> = raw ? JSON.parse(raw) : {};
    map[transportName.trim().toLowerCase()] = phone.trim();
    localStorage.setItem(key, JSON.stringify(map));
  } catch {
    // ignore storage quota errors
  }
}

const PRINTED_BILL_STATUSES = new Set([
  'ສົ່ງບິນແລ້ວ',
  'ສົ່ງເຄື່ອງແລ້ວ',
  'ສົ່ງເຄື່ອງໃຫ້ລູກຄ້າແລ້ວ',
  'ໄດ້ຮັບເງິນແລ້ວ',
  'ປິດບິນແລ້ວ',
]);

const LAO_PROVINCES = [
  'ນະຄອນຫຼວງວຽງຈັນ',
  'ຜົ້ງສາລີ',
  'ຫຼວງນ້ຳທາ',
  'ອຸດົມໄຊ',
  'ບໍ່ແກ້ວ',
  'ຫຼວງພະບາງ',
  'ຫົວພັນ',
  'ໄຊຍະບູລີ',
  'ຊຽງຂວາງ',
  'ວຽງຈັນ',
  'ບໍລິຄຳໄຊ',
  'ຄຳມ່ວນ',
  'ສະຫວັນນະເຂດ',
  'ສາລະວັນ',
  'ເຊກອງ',
  'ຈຳປາສັກ',
  'ອັດຕະປື',
  'ໄຊສົມບູນ',
];

function getMissingShippingFields(o: BillOrder): string[] {
  const missing: string[] = [];
  if (!(cleanField(o.customer_phone) || cleanField(o.phone))) missing.push('ເບີໂທ');
  if (!cleanField(o.transport || o.shipping_company)) missing.push('ຂົນສົ່ງ');
  if (!cleanField(o.village)) missing.push('ບ້ານ/ສາຂາ');
  if (!cleanField(o.district)) missing.push('ເມືອງ');
  if (!cleanField(o.province)) missing.push('ແຂວງ');
  return missing;
}

function isOrderShippingComplete(o: BillOrder): boolean {
  if (!o || o.status === 'ຍົກເລີກອໍເດີ') return false;
  return getMissingShippingFields(o).length === 0;
}

function getOrderTotal(o: BillOrder): number {
  const activeItems = Array.isArray(o.items)
    ? o.items.filter((it: any) => it && it.status !== 'ຍົກເລີກອໍເດີ')
    : [];
  const fromItems = activeItems.reduce(
    (sum, it) => sum + Math.max(0, Number(it?.price) || 0) * Math.max(1, Number(it?.qty) || 1),
    0
  );
  const discAmt = computeDiscountAmount(fromItems, parseOrderDiscount(o.notes));
  const netFromItems = Math.max(0, fromItems - discAmt);
  if (Array.isArray(o.items) && o.items.length > 0) return netFromItems;
  if (Number(o.total_sales) > 0) return Number(o.total_sales);
  return Number(o.price) || 0;
}

function getOrderRemaining(o: BillOrder): number {
  const total = getOrderTotal(o);
  const deposit = Number(o.deposit) || Number(o.transfer_amount) || 0;
  const hasPartialDeposit = deposit > 0 && total > 0 && deposit < total;
  if (
    o.status === 'ໄດ້ຮັບເງິນແລ້ວ' ||
    o.status === 'ປິດບິນແລ້ວ' ||
    (o.payment_method === 'ຈ່າຍແລ້ວ' && !hasPartialDeposit)
  ) {
    return 0;
  }
  return Math.max(0, total - deposit);
}

export default function OrderBills({
  isActive = true,
  onOpenInList,
}: {
  isActive?: boolean;
  onOpenInList?: (search: string) => void;
}) {
  const [orders, setOrders] = useState<BillOrder[]>([]);
  const [hasMorePrintedHistory, setHasMorePrintedHistory] = useState(false);
  const [loadingFullHistory, setLoadingFullHistory] = useState(false);
  const [includeAllHistory, setIncludeAllHistory] = useState(false);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const [searchTerm, setSearchTerm] = useState('');
  const deferredSearchTerm = useDeferredValue(searchTerm);
  const [statusTab, setStatusTab] = useState<'pending' | 'sent' | 'all'>('pending');
  const [transportFilter, setTransportFilter] = useState<'all' | 'ອານຸສິດ' | 'ຮຸ່ງອາລຸນ' | 'missing'>('all');
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [visibleCount, setVisibleCount] = useState(40);
  const [printedInSessionIds, setPrintedInSessionIds] = useState<string[]>(() => {
    if (typeof window === 'undefined') return [];
    try {
      const raw = sessionStorage.getItem('order_bills_printed_ids');
      const parsed = raw ? JSON.parse(raw) : [];
      return Array.isArray(parsed) ? parsed.filter((x): x is string => typeof x === 'string') : [];
    } catch {
      return [];
    }
  });
  const printedInSessionSet = useMemo(
    () => new Set(printedInSessionIds),
    [printedInSessionIds]
  );

  const markIdsPrintedInSession = useCallback((ids: string[]) => {
    if (!ids.length) return;
    setPrintedInSessionIds((prev) => {
      const next = Array.from(new Set([...prev, ...ids]));
      try {
        sessionStorage.setItem('order_bills_printed_ids', JSON.stringify(next));
      } catch {}
      return next;
    });
  }, []);

  // Inline / Modal quick address editor state
  const [editingOrder, setEditingOrder] = useState<BillOrder | null>(null);
  const [editCustomerName, setEditCustomerName] = useState('');
  const [editPhone, setEditPhone] = useState('');
  const [editTransport, setEditTransport] = useState('');
  const [isCustomTransportMode, setIsCustomTransportMode] = useState(false);
  const [editCustomSenderPhone, setEditCustomSenderPhone] = useState('');
  const [editVillage, setEditVillage] = useState('');
  const [editDistrict, setEditDistrict] = useState('');
  const [editProvince, setEditProvince] = useState('');
  const [editVillageFocused, setEditVillageFocused] = useState(false);
  const [editDistrictFocused, setEditDistrictFocused] = useState(false);
  const [editAutoFillNote, setEditAutoFillNote] = useState<string | null>(null);
  const [customBranches, setCustomBranches] = useState<CustomLaoBranch[]>(() =>
    getCachedCustomLaoBranches()
  );
  const [saveBranchToDb, setSaveBranchToDb] = useState(false);
  const [savingAddress, setSavingAddress] = useState(false);
  const [editError, setEditError] = useState<string | null>(null);
  const [galleryState, setGalleryState] = useState<{
    images: GalleryImage[];
    index: number;
  } | null>(null);

  // Dedicated Print Progress & One-Tap Completion Overlay state
  const [printJob, setPrintJob] = useState<{
    orders: BillOrder[];
    phase: 'printing' | 'done' | 'error';
    errorMsg?: string | null;
    viaBluetooth: boolean;
  } | null>(null);
  const [confirmingPrintDone, setConfirmingPrintDone] = useState(false);
  const [verifyingClaimId, setVerifyingClaimId] = useState<string | null>(null);
  const [pendingPrintWithClaims, setPendingPrintWithClaims] = useState<BillOrder[] | null>(null);

  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [updatingId, setUpdatingId] = useState<string | null>(null);
  const { highlightedMap, toggleHighlight } = useOrderHighlights('highlightedBillOrders');
  const [batchUpdating, setBatchUpdating] = useState(false);
  const [statusFeedback, setStatusFeedback] = useState<{ msg: string; type: 'success' | 'error' } | null>(null);
  const printingRef = useRef(false);
  const ordersRef = useRef<BillOrder[]>([]);
  useEffect(() => {
    ordersRef.current = orders;
  }, [orders]);

  const [shopName, setShopName] = useState('ຮ້ານ ນໍ້າຝົນ');
  const [shopPhone, setShopPhone] = useState('');
  const [transportPhones, setTransportPhones] = useState<TransportPhones>(() =>
    getLocalTransportPhones()
  );
  const btPrinter = useBluetoothPrinter();

  const shopSlug = useMemo(() => {
    if (typeof window === 'undefined') return 'namfon';
    const raw = (getCurrentShopSlug() || 'namfon').toLowerCase();
    return isNamfonAlias(raw) ? 'namfon' : raw;
  }, [isActive]);

  const isNamfon = isNamfonAlias(shopSlug);

  const loadData = useCallback(
    async (silent = false, forceFullHistory?: boolean) => {
      if (!silent) setLoading(true);
      else setRefreshing(true);
      const wantFullHistory = forceFullHistory ?? includeAllHistory;
      try {
        const settingKey = isNamfon
          ? '___SYSTEM_SETTINGS___'
          : `___SYSTEM_SETTINGS_${shopSlug}___`;

        const [ordersRes, settingsRes, loadedBranches] = await Promise.all([
          fetchBillsOrders<BillOrder>({
            includeAllPrintedHistory: wantFullHistory,
            cacheTtlMs: silent ? 0 : 30_000,
          }),
          supabase.from('notes').select('content').eq('title', settingKey).maybeSingle(),
          fetchCustomLaoBranches({ force: silent }),
        ]);

        setCustomBranches(loadedBranches);
        setHasMorePrintedHistory(Boolean(ordersRes.hasMorePrinted));
        const shopOrders = filterOrdersForCurrentShop(ordersRes.data || []) as BillOrder[];
        setOrders(shopOrders);
        const validSet = new Set(shopOrders.map((o) => o.id));
        setSelectedIds((prev) => prev.filter((id) => validSet.has(id)));

        const isPrimaryAdminDigits = (p?: string | null) => {
          const d = String(p || '').replace(/\D/g, '');
          return d === '2055796816' || d === '02055796816' || d === '8562055796816';
        };
        let resolvedName =
          typeof window !== 'undefined'
            ? localStorage.getItem('shopName') || (isNamfon ? 'ຮ້ານ ນໍ້າຝົນ' : `@${shopSlug}`)
            : 'ຮ້ານ ນໍ້າຝົນ';
        let sessionPhone = '';
        if (typeof window !== 'undefined') {
          try {
            const sess = JSON.parse(localStorage.getItem('admin_phone_session') || 'null');
            const rawSessPhone = sess?.isStaff ? (sess?.ownerPhone || '') : (sess?.phone || '');
            if (rawSessPhone && (isNamfon || !isPrimaryAdminDigits(rawSessPhone))) {
              sessionPhone = formatPhoneWithZero(String(rawSessPhone));
            }
          } catch {}
        }
        let resolvedPhone =
          sessionPhone ||
          (typeof window !== 'undefined'
            ? (() => {
                const lp = localStorage.getItem('shopPhone') || '';
                if (lp && (isNamfon || !isPrimaryAdminDigits(lp))) return formatPhoneWithZero(lp);
                return isNamfon ? '020 5579 6816' : '';
              })()
            : '');
        let resolvedTp = getLocalTransportPhones(shopSlug);

        if (settingsRes.data?.content) {
          try {
            const obj = JSON.parse(settingsRes.data.content);
            if (obj?.shopName) resolvedName = obj.shopName;
            if (!sessionPhone && obj?.shopPhone && (isNamfon || !isPrimaryAdminDigits(obj.shopPhone))) {
              resolvedPhone = formatPhoneWithZero(obj.shopPhone);
            }
            if (obj?.transportPhones && typeof obj.transportPhones === 'object') {
              resolvedTp = {
                anousith:
                  typeof obj.transportPhones.anousith === 'string'
                    ? obj.transportPhones.anousith.trim()
                    : '',
                hal:
                  typeof obj.transportPhones.hal === 'string'
                    ? obj.transportPhones.hal.trim()
                    : '',
              };
              saveLocalTransportPhones(resolvedTp, shopSlug);
            }
          } catch {}
        }

        setShopName(resolvedName);
        setShopPhone(resolvedPhone || (isNamfon ? '020 5579 6816' : ''));
        setTransportPhones(resolvedTp);
      } catch {
        // silent
      } finally {
        setLoading(false);
        setRefreshing(false);
        setLoadingFullHistory(false);
      }
    },
    [isNamfon, shopSlug, includeAllHistory]
  );

  const hasLoadedRef = useRef(false);
  const dirtyRef = useRef(false);
  const isActiveRef = useRef(isActive);
  useEffect(() => {
    isActiveRef.current = isActive;
  }, [isActive]);

  useEffect(() => {
    if (!hasLoadedRef.current) {
      hasLoadedRef.current = true;
      loadData(false);
      return;
    }
    if (isActive) {
      dirtyRef.current = false;
      loadData(true);
    }
  }, [isActive, loadData]);

  // Keep open edit modal synced with latest order images/data after background refresh
  useEffect(() => {
    if (!editingOrder) return;
    const fresh = orders.find((o) => o.id === editingOrder.id);
    if (fresh && fresh !== editingOrder) {
      setEditingOrder(fresh);
    }
  }, [orders, editingOrder]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const onTpUpdated = (ev: Event) => {
      const detail = (ev as CustomEvent<TransportPhones>).detail;
      if (detail) {
        setTransportPhones({
          anousith: (detail.anousith || '').trim(),
          hal: (detail.hal || '').trim(),
        });
      } else {
        setTransportPhones(getLocalTransportPhones(shopSlug));
      }
    };
    const onShopProfileUpdated = (ev: Event) => {
      const detail = (
        ev as CustomEvent<{ shopSlug?: string; phone?: string; shopPhone?: string; shopName?: string }>
      ).detail;
      if (!detail) return;
      if (detail.shopSlug && detail.shopSlug.toLowerCase() !== shopSlug) return;
      const nextPhoneRaw = detail.shopPhone || detail.phone || '';
      if (nextPhoneRaw) {
        const d = nextPhoneRaw.replace(/\D/g, '');
        if (isNamfon || (d !== '2055796816' && d !== '02055796816' && d !== '8562055796816')) {
          setShopPhone(formatPhoneWithZero(nextPhoneRaw));
        }
      }
      if (typeof detail.shopName === 'string' && detail.shopName.trim()) {
        setShopName(detail.shopName.trim());
      }
    };
    window.addEventListener('transportPhonesUpdated', onTpUpdated);
    window.addEventListener('shop_profile_updated', onShopProfileUpdated);

    let rtTimer: ReturnType<typeof setTimeout> | null = null;
    const scheduleSilentReload = (delayMs = 200) => {
      if (!isActiveRef.current) {
        dirtyRef.current = true;
        return;
      }
      if (rtTimer) clearTimeout(rtTimer);
      rtTimer = setTimeout(() => {
        rtTimer = null;
        loadData(true);
      }, delayMs);
    };

    const onLocalOrderUpdated = () => scheduleSilentReload(180);
    window.addEventListener('local_order_updated', onLocalOrderUpdated);

    const channel = isActive
      ? supabase
          .channel('order_bills_realtime')
          .on('postgres_changes', { event: '*', schema: 'public', table: 'orders' }, () => {
            scheduleSilentReload(450);
          })
          .subscribe()
      : null;

    return () => {
      if (rtTimer) clearTimeout(rtTimer);
      window.removeEventListener('transportPhonesUpdated', onTpUpdated);
      window.removeEventListener('shop_profile_updated', onShopProfileUpdated);
      window.removeEventListener('local_order_updated', onLocalOrderUpdated);
      if (channel) supabase.removeChannel(channel);
    };
  }, [shopSlug, isActive, loadData]);

  useEffect(() => {
    setVisibleCount(40);
    setSelectedIds([]);
  }, [statusTab, transportFilter, searchTerm]);

  // Pending tab: strictly orders with status "ກຽມສົ່ງເຄື່ອງ" (including those missing shipping info so none are missed)
  const pendingOrders = useMemo(() => {
    return orders
      .filter((o) => (o.status || '').trim() === PREPARING_BILL_STATUS)
      .sort((a, b) => {
        const ta = new Date(a.status_updated_at || a.created_at || 0).getTime();
        const tb = new Date(b.status_updated_at || b.created_at || 0).getTime();
        return tb - ta;
      });
  }, [orders]);

  // Sent tab: already printed/shipped orders with complete shipping info (for history/reprinting)
  const sentOrders = useMemo(() => {
    return orders
      .filter(
        (o) =>
          PRINTED_BILL_STATUSES.has((o.status || '').trim()) && isOrderShippingComplete(o)
      )
      .sort((a, b) => {
        const ta = new Date(a.status_updated_at || a.created_at || 0).getTime();
        const tb = new Date(b.status_updated_at || b.created_at || 0).getTime();
        return tb - ta;
      });
  }, [orders]);

  const allTabOrders = useMemo(() => {
    return [...pendingOrders, ...sentOrders].sort((a, b) => {
      const ta = new Date(a.status_updated_at || a.created_at || 0).getTime();
      const tb = new Date(b.status_updated_at || b.created_at || 0).getTime();
      return tb - ta;
    });
  }, [pendingOrders, sentOrders]);

  const baseByTab = useMemo(() => {
    return statusTab === 'pending'
      ? pendingOrders
      : statusTab === 'sent'
      ? sentOrders
      : allTabOrders;
  }, [statusTab, pendingOrders, sentOrders, allTabOrders]);

  const transportCounts = useMemo(() => {
    let anousith = 0;
    let hal = 0;
    let missing = 0;
    for (const o of baseByTab) {
      if (!isOrderShippingComplete(o)) missing++;
      const t = normalizeTransport(o.transport || o.shipping_company);
      if (t === 'ອານຸສິດ') anousith++;
      else if (t === 'ຮຸ່ງອາລຸນ') hal++;
    }
    return { anousith, hal, missing };
  }, [baseByTab]);

  const filteredOrders = useMemo(() => {
    let list = baseByTab;
    if (transportFilter === 'missing') {
      list = list.filter((o) => !isOrderShippingComplete(o));
    } else if (transportFilter !== 'all') {
      list = list.filter(
        (o) => normalizeTransport(o.transport || o.shipping_company) === transportFilter
      );
    }
    const q = deferredSearchTerm.trim().toLowerCase();
    if (!q) return list;
    return list.filter((o) => {
      const hay = `${o.customer_name || ''} ${o.customer_phone || ''} ${o.phone || ''} ${o.id} ${
        o.village || ''
      } ${o.district || ''} ${o.province || ''} ${o.transport || ''}`.toLowerCase();
      return hay.includes(q);
    });
  }, [baseByTab, transportFilter, deferredSearchTerm]);

  const buildBill = useCallback(
    (order: BillOrder) => {
      const divider = '-----------------------------';
      const orderAgentMeta = parseOrderAgentMeta(order.notes);
      const isShipAsAgent = Boolean(orderAgentMeta?.shipAsAgent);
      const displayShopName =
        !shopName || shopName === 'PreOrder' || (isNamfon && shopName === 'ຮ້ານນ້ຳຝົນ')
          ? isNamfon
            ? 'ຮ້ານ ນໍ້າຝົນ'
            : shopName || 'ຮ້ານຄ້າ'
          : shopName;

      const senderName = isShipAsAgent
        ? orderAgentMeta?.senderName || orderAgentMeta?.agentName || displayShopName
        : displayShopName;

      const transportPrint = normalizeTransport(order.transport || order.shipping_company);
      const customOrderSenderPhone = parseCustomSenderPhone(order.notes);
      const isStandardCourier =
        transportPrint === 'ອານຸສິດ' || transportPrint === 'ຮຸ່ງອາລຸນ';
      const fallbackPhone = shopPhone || (isNamfon ? '020 5579 6816' : '');
      const resolvedShopPhone =
        !isStandardCourier && customOrderSenderPhone
          ? customOrderSenderPhone
          : resolveSenderPhoneForTransport(transportPrint, transportPhones, fallbackPhone);
      const senderPhone = formatPhoneWithZero(
        isShipAsAgent && orderAgentMeta?.senderPhone
          ? orderAgentMeta.senderPhone
          : resolvedShopPhone
      );

      const recipientName = (order.customer_name || 'ລູກຄ້າ')
        .replace(/^[^:]*:\s*/, '')
        .trim() || 'ລູກຄ້າ';
      const rawPhone = cleanField(order.customer_phone) || cleanField(order.phone);
      const recipientPhone = formatPhoneWithZero(rawPhone);
      const village = cleanField(order.village);
      const district = cleanField(order.district);
      const provinceRaw = cleanField(order.province);
      const provincePrint =
        provinceRaw === 'ນະຄອນຫຼວງວຽງຈັນ' ? 'ນະຄອນຫຼວງ' : provinceRaw;
      const branchName = cleanField(order.branch) || village;
      const remaining = getOrderRemaining(order);

      const copyText = [
        senderName,
        `ຜູ້ຝາກ: ${senderPhone}`,
        divider,
        `ຜູ້ຮັບ: ${recipientName}`,
        `ຜູ້ຮັບ: ${recipientPhone}`,
        `ສາຂາ: ${branchName}`,
        `ບ້ານ: ${village}`,
        `ເມື່ອງ: ${district}`,
        `ເເຂວງ: ${provincePrint}`,
        `ຂົນສົ່ງ: ${transportPrint}`,
        `COD: ${remaining.toLocaleString()}`,
        divider,
      ].join('\n');

      return {
        orderId: order.id,
        senderName,
        senderPhone,
        recipientName,
        recipientPhone,
        branchName,
        village,
        district,
        provincePrint,
        transportPrint,
        remaining,
        copyText,
      };
    },
    [shopName, shopPhone, transportPhones, isNamfon]
  );

  const handleCopyText = (text: string, id: string) => {
    if (!text) return;
    void copyToClipboard(text);
    setCopiedId(id);
    setTimeout(() => setCopiedId((prev) => (prev === id ? null : prev)), 1600);
  };

  const handleCopyShippingLink = (order: BillOrder) => {
    const link = getCustomerShippingLink(order.id, order.public_token, shopSlug);
    if (!link) return;
    const textToCopy = `🔗 ລິ້ງຕື່ມຂໍ້ມູນທີ່ຢູ່ຈັດສົ່ງ:\n${link}`;
    void copyToClipboard(textToCopy);
    setCopiedId(`ship_link_${order.id}`);
    setTimeout(() => setCopiedId((prev) => (prev === `ship_link_${order.id}` ? null : prev)), 1800);
    setStatusFeedback({ msg: 'ຄັດລອກລິ້ງໃຫ້ລູກຄ້າຕື່ມທີ່ຢູ່ແລ້ວ! ✅', type: 'success' });
    setTimeout(() => setStatusFeedback(null), 2200);
  };

  const handleConfirmDepositClaim = async (order: BillOrder, claim: CustomerDepositClaim) => {
    if (verifyingClaimId) return;
    setVerifyingClaimId(order.id);
    setStatusFeedback(null);
    const orderTotal = getOrderTotal(order);
    const patch = computeApprovedDepositPatch({
      notes: order.notes,
      claimedAmount: claim.amount,
      orderTotal,
      currentPaymentMethod: order.payment_method,
    });
    const nowIso = new Date().toISOString();
    try {
      const { error } = await supabase
        .from('orders')
        .update({
          deposit: patch.deposit,
          payment_method: patch.payment_method,
          notes: patch.notes || null,
          status_updated_at: nowIso,
        })
        .eq('id', order.id);
      if (error) throw error;

      setOrders((prev) =>
        prev.map((o) =>
          o.id === order.id
            ? {
                ...o,
                deposit: patch.deposit,
                payment_method: patch.payment_method,
                notes: patch.notes || undefined,
                status_updated_at: nowIso,
              }
            : o
        )
      );
      window.dispatchEvent(
        new CustomEvent('local_order_updated', {
          detail: { type: 'deposit_verified', orderId: order.id },
        })
      );
      const nextCod = Math.max(0, orderTotal - patch.deposit);
      setStatusFeedback({
        msg: `✓ ຢືນຢັນມັດຈຳ ${fmtKip(patch.deposit)} ₭ • COD ໃໝ່: ${fmtKip(nextCod)} ₭`,
        type: 'success',
      });
      setTimeout(() => setStatusFeedback(null), 3000);
    } catch (err: any) {
      setStatusFeedback({
        msg: `ຢືນຢັນມັດຈຳບໍ່ສຳເລັດ: ${err?.message || 'ກະລຸນາລອງໃໝ່'}`,
        type: 'error',
      });
    } finally {
      setVerifyingClaimId(null);
    }
  };

  const handleRejectDepositClaim = async (order: BillOrder) => {
    if (verifyingClaimId) return;
    setVerifyingClaimId(order.id);
    setStatusFeedback(null);
    const nextNotes = stripDepositClaimTag(order.notes);
    const nowIso = new Date().toISOString();
    try {
      const { error } = await supabase
        .from('orders')
        .update({
          notes: nextNotes || null,
          status_updated_at: nowIso,
        })
        .eq('id', order.id);
      if (error) throw error;

      setOrders((prev) =>
        prev.map((o) =>
          o.id === order.id
            ? { ...o, notes: nextNotes || undefined, status_updated_at: nowIso }
            : o
        )
      );
      window.dispatchEvent(
        new CustomEvent('local_order_updated', {
          detail: { type: 'deposit_claim_rejected', orderId: order.id },
        })
      );
      setStatusFeedback({
        msg: 'ປະຕິເສດຍອດແຈ້ງມັດຈຳແລ້ວ (ຄົງຍອດ COD ເດີມ)',
        type: 'success',
      });
      setTimeout(() => setStatusFeedback(null), 2500);
    } catch (err: any) {
      setStatusFeedback({
        msg: `ລ້າງແຈ້ງມັດຈຳບໍ່ສຳເລັດ: ${err?.message || 'ກະລຸນາລອງໃໝ່'}`,
        type: 'error',
      });
    } finally {
      setVerifyingClaimId(null);
    }
  };

  const handlePrintBills = async (targets: BillOrder[], skipClaimWarning = false) => {
    const printable = targets.filter(isOrderShippingComplete);
    if (!printable.length || typeof window === 'undefined' || printingRef.current) return;
    if (!skipClaimWarning) {
      const unverified = printable.filter((o) => Boolean(parseDepositClaim(o.notes)));
      if (unverified.length > 0) {
        setPendingPrintWithClaims(printable);
        return;
      }
    }
    printingRef.current = true;
    const viaBluetooth = btPrinter.connected;
    setPrintJob({
      orders: printable,
      phase: 'printing',
      errorMsg: null,
      viaBluetooth,
    });
    try {
      const bills = printable.map((order) => buildBill(order));
      if (viaBluetooth) {
        const ok = await printBillsViaBluetooth(bills);
        if (ok) {
          markIdsPrintedInSession(printable.map((o) => o.id));
          setPrintJob({
            orders: printable,
            phase: 'done',
            errorMsg: null,
            viaBluetooth: true,
          });
        } else {
          setPrintJob({
            orders: printable,
            phase: 'error',
            errorMsg: 'ປຣິ້ນ Bluetooth ບໍ່ສຳເລັດ ກະລຸນາກວດສອບເຄື່ອງປຣິ້ນແລ້ວລອງໃໝ່',
            viaBluetooth: true,
          });
        }
        return;
      }
      printBillsViaBrowser(bills, btPrinter.prefs.paperWidthMm);
      markIdsPrintedInSession(printable.map((o) => o.id));
      await new Promise((r) => setTimeout(r, 450));
      setPrintJob({
        orders: printable,
        phase: 'done',
        errorMsg: null,
        viaBluetooth: false,
      });
    } catch (err: any) {
      setPrintJob({
        orders: printable,
        phase: 'error',
        errorMsg: err?.message || 'ເກີດຂໍ້ຜິດພາດໃນການປຣິ້ນ',
        viaBluetooth,
      });
    } finally {
      setTimeout(() => {
        printingRef.current = false;
      }, 400);
    }
  };

  const handleConfirmPrintJobDone = async () => {
    if (!printJob || confirmingPrintDone) return;
    const pendingInJob = printJob.orders.filter(
      (o) => !PRINTED_BILL_STATUSES.has((o.status || '').trim())
    );
    if (!pendingInJob.length) {
      setPrintJob(null);
      return;
    }
    setConfirmingPrintDone(true);
    try {
      await handleBatchMarkPrinted(pendingInJob);
      setPrintJob(null);
    } finally {
      setConfirmingPrintDone(false);
    }
  };

  const handleMarkPrinted = async (order: BillOrder) => {
    setUpdatingId(order.id);
    setStatusFeedback(null);
    const nowIso = new Date().toISOString();
    const updatedItems = (order.items || []).map((it: any) =>
      it?.status === 'ຍົກເລີກອໍເດີ' ? it : { ...it, status: 'ສົ່ງເຄື່ອງແລ້ວ' }
    );
    const nextNotes = resetNotifyTagForStatus(order.notes, 'ສົ່ງເຄື່ອງແລ້ວ');
    try {
      const payload: any = {
        status: 'ສົ່ງເຄື່ອງແລ້ວ',
        status_updated_at: nowIso,
        items: updatedItems,
      };
      if (nextNotes !== order.notes) payload.notes = nextNotes;
      const { error } = await supabase.from('orders').update(payload).eq('id', order.id);
      if (error) throw error;

      setOrders((prev) =>
        prev.map((o) =>
          o.id === order.id
            ? {
                ...o,
                status: 'ສົ່ງເຄື່ອງແລ້ວ',
                status_updated_at: nowIso,
                items: updatedItems,
                ...(nextNotes !== undefined ? { notes: nextNotes ?? undefined } : {}),
              }
            : o
        )
      );
      setSelectedIds((prev) => prev.filter((id) => id !== order.id));
      window.dispatchEvent(new CustomEvent('local_order_updated', {
        detail: { type: 'status_update', oldStatus: order.status, newStatus: 'ສົ່ງເຄື່ອງແລ້ວ' }
      }));
    } catch (err: any) {
      setStatusFeedback({ msg: `ບໍ່ສາມາດອັບເດດບິນໄດ້: ${err?.message || 'ກະລຸນາລອງໃໝ່'}`, type: 'error' });
    } finally {
      setUpdatingId(null);
    }
  };

  const handleBatchMarkPrinted = async (targets: BillOrder[]) => {
    const pendingTargets = targets.filter(
      (o) => !PRINTED_BILL_STATUSES.has((o.status || '').trim())
    );
    if (!pendingTargets.length) return;
    setBatchUpdating(true);
    setStatusFeedback(null);
    const nowIso = new Date().toISOString();
    const succeededIds: string[] = [];
    const failedIds: string[] = [];

    try {
      const results = await Promise.allSettled(
        pendingTargets.map(async (order) => {
          const updatedItems = (order.items || []).map((it: any) =>
            it?.status === 'ຍົກເລີກອໍເດີ' ? it : { ...it, status: 'ສົ່ງເຄື່ອງແລ້ວ' }
          );
          const nextNotes = resetNotifyTagForStatus(order.notes, 'ສົ່ງເຄື່ອງແລ້ວ');
          const payload: any = {
            status: 'ສົ່ງເຄື່ອງແລ້ວ',
            status_updated_at: nowIso,
            items: updatedItems,
          };
          if (nextNotes !== order.notes) payload.notes = nextNotes;
          const { error } = await supabase.from('orders').update(payload).eq('id', order.id);
          if (error) throw error;
          return { order, updatedItems, nextNotes };
        })
      );

      const updatedMap = new Map<string, { order: BillOrder; updatedItems: any[]; nextNotes: string | null | undefined }>();
      results.forEach((res, idx) => {
        const oid = pendingTargets[idx].id;
        if (res.status === 'fulfilled') {
          succeededIds.push(oid);
          updatedMap.set(oid, res.value);
        } else {
          failedIds.push(oid);
        }
      });

      if (updatedMap.size > 0) {
        setOrders((prev) =>
          prev.map((o) => {
            const hit = updatedMap.get(o.id);
            if (!hit) return o;
            return {
              ...o,
              status: 'ສົ່ງເຄື່ອງແລ້ວ',
              status_updated_at: nowIso,
              items: hit.updatedItems,
              ...(hit.nextNotes !== undefined ? { notes: hit.nextNotes ?? undefined } : {}),
            };
          })
        );
        updatedMap.forEach(({ order }) => {
          window.dispatchEvent(new CustomEvent('local_order_updated', {
            detail: { type: 'status_update', oldStatus: order.status, newStatus: 'ສົ່ງເຄື່ອງແລ້ວ' }
          }));
        });
      }

      setSelectedIds(failedIds);
      if (failedIds.length > 0) {
        setStatusFeedback({
          msg: `ສຳເລັດ ${succeededIds.length} ບິນ, ລົ້ມເຫຼວ ${failedIds.length} ບິນ (ຍັງເລືອກລາຍການທີ່ລົ້ມເຫຼວໄວ້ໃຫ້ລອງໃໝ່)`,
          type: 'error',
        });
      } else {
        setStatusFeedback({ msg: `ປ່ຽນສະຖານະ ${succeededIds.length} ບິນເປັນ "ສົ່ງເຄື່ອງແລ້ວ" ສຳເລັດ`, type: 'success' });
        setTimeout(() => setStatusFeedback(null), 2500);
      }
    } finally {
      setBatchUpdating(false);
    }
  };

  const openAddressModal = (order: BillOrder) => {
    setEditingOrder(order);
    setEditCustomerName(cleanField(order.customer_name) || '');
    setEditPhone(
      normalizeLaoPhone(cleanField(order.customer_phone) || cleanField(order.phone) || '')
    );
    const normalizedT = normalizeTransport(order.transport || order.shipping_company) || '';
    const isCustomT = Boolean(
      normalizedT && !STANDARD_TRANSPORTS.includes(normalizedT as (typeof STANDARD_TRANSPORTS)[number])
    );
    setEditTransport(normalizedT);
    setIsCustomTransportMode(isCustomT);
    const savedCustomSender = parseCustomSenderPhone(order.notes);
    const rememberedCustomSender = isCustomT
      ? getRememberedCustomTransportPhone(shopSlug, normalizedT)
      : '';
    const fallbackSender = shopPhone || (isNamfon ? '020 5579 6816' : '');
    setEditCustomSenderPhone(
      savedCustomSender || rememberedCustomSender || normalizeLaoPhone(fallbackSender)
    );
    const rawVillage = cleanField(order.village) || '';
    const rawDistrict = cleanField(order.district) || '';
    const rawProvince = cleanField(order.province) || '';
    const nextVillage = stripVillagePrefix(rawVillage);
    const nextDistrict = stripDistrictPrefix(rawDistrict);
    const nextProvince = stripProvincePrefix(rawProvince);
    setEditVillage(nextVillage);
    setEditDistrict(nextDistrict);
    setEditProvince(nextProvince);
    setEditVillageFocused(false);
    setEditDistrictFocused(false);
    const isNewBranch = isNewLaoAddress(
      { village: nextVillage, district: nextDistrict, province: nextProvince },
      customBranches
    );
    setSaveBranchToDb(isNewBranch);
    const strippedAny =
      (rawVillage && nextVillage !== rawVillage) ||
      (rawDistrict && nextDistrict !== rawDistrict) ||
      (rawProvince && nextProvince !== rawProvince);
    setEditAutoFillNote(
      strippedAny ? 'ຕັດຄຳນຳໜ້າ (ສາຂາ / ບ້ານ / ເມືອງ) ອອກໃຫ້ອັດຕະໂນມັດແລ້ວ' : null
    );
    setEditError(null);
  };

  const historicalAddresses = useMemo(
    () => buildHistoricalAddressEntries(orders),
    [orders]
  );

  const editVillageSuggestions = useMemo(() => {
    if (!editingOrder) return [];
    return suggestFromVillageInput(editVillage, {
      currentProvince: editProvince,
      customBranches,
      history: historicalAddresses,
      limit: 5,
    });
  }, [editingOrder, editVillage, editProvince, customBranches, historicalAddresses]);

  const editDistrictSuggestions = useMemo(() => {
    if (!editingOrder) return [];
    return suggestDistricts(editDistrict, editProvince, 6);
  }, [editingOrder, editDistrict, editProvince]);

  const editInferredFromVillage = useMemo(() => {
    if (!editingOrder) return null;
    return inferDistrictAndProvinceFromVillage(editVillage, {
      currentProvince: editProvince,
      customBranches,
      history: historicalAddresses,
    });
  }, [editingOrder, editVillage, editProvince, customBranches, historicalAddresses]);

  const editAddressIsNew = useMemo(() => {
    if (!editingOrder) return false;
    return isNewLaoAddress(
      { village: editVillage, district: editDistrict, province: editProvince },
      customBranches
    );
  }, [editingOrder, editVillage, editDistrict, editProvince, customBranches]);

  const editDirVillagePreview = useMemo(
    () => cleanVillageForDirectory(editVillage),
    [editVillage]
  );

  const handleEditVillageBlur = () => {
    setEditVillageFocused(false);
    const cleaned = stripVillagePrefix(editVillage);
    const notes: string[] = [];
    if (cleaned !== editVillage.trim() && cleaned) {
      setEditVillage(cleaned);
      notes.push('ຕັດຄຳນຳໜ້າອອກແລ້ວ');
    } else if (cleaned !== editVillage) {
      setEditVillage(cleaned);
    }
    if (cleaned) {
      const inferred = inferDistrictAndProvinceFromVillage(cleaned, {
        currentProvince: editProvince,
        customBranches,
        history: historicalAddresses,
      });
      if (inferred) {
        let filled = false;
        if (!editDistrict.trim()) {
          setEditDistrict(inferred.district);
          filled = true;
        }
        if (!editProvince.trim()) {
          setEditProvince(inferred.province);
          filled = true;
        }
        if (filled) {
          notes.push(`ຕື່ມ ${inferred.district} • ${inferred.province} ອັດຕະໂນມັດ`);
        }
      }
    }
    if (notes.length > 0) setEditAutoFillNote(notes.join(' · '));
  };

  const handleEditDistrictBlur = () => {
    setEditDistrictFocused(false);
    const cleaned = stripDistrictPrefix(editDistrict);
    const notes: string[] = [];
    if (cleaned !== editDistrict.trim() && cleaned) {
      setEditDistrict(cleaned);
      notes.push('ຕັດຄຳວ່າ "ເມືອງ" ອອກແລ້ວ');
    } else if (cleaned !== editDistrict) {
      setEditDistrict(cleaned);
    }
    if (cleaned && !editProvince.trim()) {
      const inferred = inferProvinceFromDistrict(cleaned);
      if (inferred) {
        setEditDistrict(inferred.district);
        setEditProvince(inferred.province);
        notes.push(`ເລືອກແຂວງ ${inferred.province} ອັດຕະໂນມັດ`);
      }
    }
    if (notes.length > 0) setEditAutoFillNote(notes.join(' · '));
  };

  const handleSaveAddress = async (andPrint = false) => {
    if (!editingOrder) return;
    const cleanedName = editCustomerName.trim() || editingOrder.customer_name || 'ລູກຄ້າ';
    const normalizedPhone = editPhone.trim() ? normalizeLaoPhone(editPhone.trim()) : '';
    const cleanedTransport = editTransport.trim();
    const isCustomT = Boolean(
      cleanedTransport &&
        !STANDARD_TRANSPORTS.includes(cleanedTransport as (typeof STANDARD_TRANSPORTS)[number])
    );
    const normalizedCustomSender =
      isCustomT && editCustomSenderPhone.trim()
        ? normalizeLaoPhone(editCustomSenderPhone.trim())
        : '';
    const nextNotes = upsertCustomSenderPhoneInNotes(editingOrder.notes, normalizedCustomSender);
    const cleanedVillage = stripVillagePrefix(editVillage);
    const cleanedDistrict = stripDistrictPrefix(editDistrict);
    const cleanedProvince = stripProvincePrefix(editProvince);

    if (andPrint && (!normalizedPhone || !cleanedTransport || !cleanedVillage || !cleanedDistrict || !cleanedProvince)) {
      setEditError('ກະລຸນາປ້ອນ ເບີໂທລູກຄ້າ, ຂົນສົ່ງ, ບ້ານ, ເມືອງ ແລະ ແຂວງ ໃຫ້ຄົບກ່ອນປຣິ້ນ');
      return;
    }

    setSavingAddress(true);
    setEditError(null);
    const nowIso = new Date().toISOString();
    try {
      const updatePayload: Record<string, string | null> = {
        customer_name: cleanedName,
        customer_phone: normalizedPhone || null,
        transport: cleanedTransport || null,
        village: cleanedVillage || null,
        district: cleanedDistrict || null,
        province: cleanedProvince || null,
        notes: nextNotes || null,
        status_updated_at: nowIso,
      };
      const { error } = await supabase
        .from('orders')
        .update(updatePayload)
        .eq('id', editingOrder.id);
      if (error) throw error;

      if (isCustomT && normalizedCustomSender) {
        saveRememberedCustomTransportPhone(shopSlug, cleanedTransport, normalizedCustomSender);
      }

      let learnedBranchName: string | null = null;
      if (
        saveBranchToDb &&
        isNewLaoAddress(
          { village: cleanedVillage, district: cleanedDistrict, province: cleanedProvince },
          customBranches
        )
      ) {
        const branchSaveRes = await saveCustomLaoBranch({
          village: cleanedVillage,
          district: cleanedDistrict,
          province: cleanedProvince,
          transport: cleanedTransport || null,
          shopId: shopSlug,
        });
        if (branchSaveRes.ok) {
          setCustomBranches(getCachedCustomLaoBranches());
          learnedBranchName = branchSaveRes.branch?.village || cleanVillageForDirectory(cleanedVillage);
        }
      }

      const updatedOrder: BillOrder = {
        ...editingOrder,
        customer_name: cleanedName,
        customer_phone: normalizedPhone || undefined,
        transport: cleanedTransport || undefined,
        village: cleanedVillage || undefined,
        district: cleanedDistrict || undefined,
        province: cleanedProvince || undefined,
        notes: nextNotes || undefined,
        status_updated_at: nowIso,
      };

      setOrders((prev) => prev.map((o) => (o.id === editingOrder.id ? updatedOrder : o)));
      window.dispatchEvent(
        new CustomEvent('local_order_updated', { detail: { type: 'address_update', orderId: editingOrder.id } })
      );
      setEditingOrder(null);
      setStatusFeedback({
        msg: learnedBranchName
          ? `ບັນທຶກທີ່ຢູ່ & ເພີ່ມສາຂາ "${learnedBranchName}" ເຂົ້າຖານຂໍ້ມູນແລ້ວ`
          : 'ບັນທຶກທີ່ຢູ່ຈັດສົ່ງສຳເລັດ',
        type: 'success',
      });
      setTimeout(() => setStatusFeedback(null), 2800);

      if (andPrint && isOrderShippingComplete(updatedOrder)) {
        void handlePrintBills([updatedOrder]);
      }
    } catch (err: any) {
      setEditError(`ບັນທຶກບໍ່ສຳເລັດ: ${err?.message || 'ກະລຸນາລອງໃໝ່'}`);
    } finally {
      setSavingAddress(false);
    }
  };

  const editingOrderProducts = useMemo(() => {
    if (!editingOrder) return [];
    const activeItems = Array.isArray(editingOrder.items)
      ? editingOrder.items.filter((it) => it && it.status !== 'ຍົກເລີກອໍເດີ')
      : [];
    const list: Array<{ url: string; name: string; qty: number; price: number }> = [];
    for (const it of activeItems) {
      const url = getItemImageUrl(it, editingOrder.image_url, activeItems.length === 1);
      if (url) {
        list.push({
          url,
          name: cleanField(it.name) || 'ສິນຄ້າ',
          qty: Math.max(1, Number(it.qty) || 1),
          price: Math.max(0, Number(it.price) || 0),
        });
      }
    }
    if (list.length === 0 && editingOrder.image_url) {
      const fallbackUrl = getItemImageUrl(undefined, editingOrder.image_url, true);
      if (fallbackUrl) {
        list.push({
          url: fallbackUrl,
          name: cleanField(editingOrder.customer_name) || 'ສິນຄ້າ',
          qty: 1,
          price: getOrderTotal(editingOrder),
        });
      }
    }
    return list;
  }, [editingOrder]);

  const readyFilteredOrders = useMemo(
    () => filteredOrders.filter(isOrderShippingComplete),
    [filteredOrders]
  );

  const activeTargets = useMemo(() => {
    if (selectedIds.length > 0) {
      const set = new Set(selectedIds);
      return filteredOrders.filter((o) => set.has(o.id));
    }
    return filteredOrders;
  }, [selectedIds, filteredOrders]);

  const readyTargets = useMemo(
    () => activeTargets.filter(isOrderShippingComplete),
    [activeTargets]
  );

  const printedReadyTargets = useMemo(
    () =>
      readyTargets.filter(
        (o) =>
          !PRINTED_BILL_STATUSES.has((o.status || '').trim()) &&
          printedInSessionSet.has(o.id)
      ),
    [readyTargets, printedInSessionSet]
  );

  const allChecked =
    readyFilteredOrders.length > 0 &&
    readyFilteredOrders.every((o) => selectedIds.includes(o.id));

  return (
    <div className="w-full pb-10">
      {/* ── Sleek Sticky Toolbar (OrderList-inspired compact design) ── */}
      {statusFeedback && (
        <div
          className={`mx-2 mb-2 px-3 py-2 rounded-xl text-xs font-bold flex items-center justify-between gap-2 ${
            statusFeedback.type === 'error'
              ? 'bg-rose-50 dark:bg-rose-500/15 text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-500/30'
              : 'bg-emerald-50 dark:bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-500/30'
          }`}
        >
          <span>{statusFeedback.msg}</span>
          <button type="button" onClick={() => setStatusFeedback(null)} className="opacity-70 hover:opacity-100 cursor-pointer">
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}
      <div className="sticky top-0 z-30 bg-[var(--background)]/95 dark:bg-slate-900/95 backdrop-blur-xl mx-0 sm:-mx-6 lg:-mx-8 mb-2.5 sm:mb-3 border-b border-slate-200/80 dark:border-slate-800 shadow-2xs">
        <div className="bg-white/95 dark:bg-slate-900/95 px-3 sm:px-4 py-2 space-y-2">
          {/* Row 1: Checkbox (printable only) + Search + Refresh + Batch Print */}
          <div className="flex items-center gap-1.5 sm:gap-2">
            <label
              className={`flex items-center justify-center shrink-0 w-8 h-8 sm:w-9 sm:h-9 bg-slate-100/90 dark:bg-slate-800 border border-slate-200/90 dark:border-slate-700 rounded-xl ${
                readyFilteredOrders.length === 0 ? 'opacity-45 cursor-not-allowed' : 'cursor-pointer'
              }`}
              title="ເລືອກທັງໝົດທີ່ພ້ອມປຣິ້ນ"
            >
              <input
                type="checkbox"
                disabled={readyFilteredOrders.length === 0}
                checked={allChecked}
                onChange={(e) => {
                  if (e.target.checked) setSelectedIds(readyFilteredOrders.map((o) => o.id));
                  else setSelectedIds([]);
                }}
                className="w-3.5 h-3.5 rounded border-slate-300 text-blue-600 focus:ring-blue-500 cursor-pointer disabled:cursor-not-allowed"
              />
            </label>

            <div className="relative flex-1 min-w-0">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                placeholder="ຄົ້ນຫາຊື່, ເບີ, ບ້ານ, ແຂວງ..."
                className="w-full h-8 sm:h-9 pl-8 pr-7 rounded-xl bg-slate-50 dark:bg-slate-800/90 border border-slate-200/90 dark:border-slate-700 text-xs font-medium text-slate-800 dark:text-white placeholder-slate-400 outline-none focus:border-blue-500 focus:bg-white dark:focus:bg-slate-800"
              />
              {searchTerm && (
                <button
                  type="button"
                  onClick={() => setSearchTerm('')}
                  className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            <button
              type="button"
              onClick={() => loadData(true)}
              disabled={refreshing}
              title="ຣີເຟຣຊ"
              className="w-8 h-8 sm:w-9 sm:h-9 rounded-xl bg-slate-100/90 dark:bg-slate-800 hover:bg-slate-200/80 dark:hover:bg-slate-700 border border-slate-200/80 dark:border-slate-700 text-slate-600 dark:text-slate-300 flex items-center justify-center shrink-0 cursor-pointer active:scale-95"
            >
              <RefreshCw
                className={`w-3.5 h-3.5 text-emerald-500 ${refreshing ? 'animate-spin' : ''}`}
              />
            </button>

            {readyTargets.length > 0 && (
              <button
                type="button"
                onClick={() => void handlePrintBills(readyTargets)}
                className="inline-flex items-center gap-1.5 h-8 sm:h-9 px-3 sm:px-3.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-[11.5px] sm:text-xs font-extrabold shadow-xs shrink-0 cursor-pointer active:scale-95 whitespace-nowrap"
              >
                <Printer className="w-3.5 h-3.5 shrink-0" />
                <span>ປຣິ້ນ ({readyTargets.length})</span>
              </button>
            )}
          </div>

          <BluetoothPrinterBar compact />

          {/* Row 2: Compact Status Tabs + Transport Filter Pills */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1.5 sm:gap-2">
            {/* Status Segmented Control */}
            <div className="flex bg-slate-100/90 dark:bg-slate-800/90 p-0.5 rounded-xl gap-0.5">
              {(
                [
                  { id: 'pending', label: `ກຽມສົ່ງ`, count: pendingOrders.length },
                  { id: 'sent', label: `ປຣິ້ນແລ້ວ`, count: sentOrders.length },
                  { id: 'all', label: `ທັງໝົດ`, count: allTabOrders.length },
                ] as const
              ).map((tab) => {
                const active = statusTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setStatusTab(tab.id)}
                    className={`flex-1 sm:flex-initial px-2.5 sm:px-3 h-7.5 rounded-[10px] text-[11px] sm:text-xs font-bold flex items-center justify-center gap-1 transition-all cursor-pointer whitespace-nowrap ${
                      active
                        ? 'bg-white dark:bg-blue-600 text-blue-600 dark:text-white shadow-2xs'
                        : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-white'
                    }`}
                  >
                    <span>{tab.label}</span>
                    <span
                      className={`text-[10px] px-1.5 py-0.2 rounded-md tabular-nums font-extrabold ${
                        active
                          ? 'bg-blue-50 dark:bg-white/20 text-blue-600 dark:text-white'
                          : 'bg-slate-200/70 dark:bg-slate-700 text-slate-600 dark:text-slate-300'
                      }`}
                    >
                      {tab.count}
                    </span>
                  </button>
                );
              })}
            </div>

            {/* Transport Pills + Batch Mark Printed (when selected) */}
            <div className="flex items-center justify-between sm:justify-end gap-1.5 flex-wrap">
              <div className="flex items-center gap-1 flex-wrap">
                {(
                  [
                    { id: 'all', label: 'ທຸກຂົນສົ່ງ', count: baseByTab.length, dot: '' },
                    {
                      id: 'ອານຸສິດ',
                      label: 'ອານຸສິດ',
                      count: transportCounts.anousith,
                      dot: 'bg-rose-500',
                    },
                    {
                      id: 'ຮຸ່ງອາລຸນ',
                      label: 'ຮຸ່ງອາລຸນ',
                      count: transportCounts.hal,
                      dot: 'bg-sky-500',
                    },
                    ...(transportCounts.missing > 0
                      ? [
                          {
                            id: 'missing' as const,
                            label: 'ຂາດທີ່ຢູ່',
                            count: transportCounts.missing,
                            dot: 'bg-amber-500',
                          },
                        ]
                      : []),
                  ] as const
                ).map((tf) => {
                  const active = transportFilter === tf.id;
                  return (
                    <button
                      key={tf.id}
                      type="button"
                      onClick={() => setTransportFilter(tf.id)}
                      className={`h-7 px-2.5 rounded-full text-[11px] font-bold border inline-flex items-center gap-1 transition-all cursor-pointer ${
                        active
                          ? tf.id === 'ອານຸສິດ'
                            ? 'bg-rose-600 text-white border-rose-600 shadow-2xs'
                            : tf.id === 'ຮຸ່ງອາລຸນ'
                            ? 'bg-sky-600 text-white border-sky-600 shadow-2xs'
                            : tf.id === 'missing'
                            ? 'bg-amber-500 text-white border-amber-500 shadow-2xs'
                            : 'bg-slate-800 dark:bg-white text-white dark:text-slate-900 border-slate-800 dark:border-white shadow-2xs'
                          : tf.id === 'missing'
                          ? 'bg-amber-50 dark:bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-300/80 dark:border-amber-500/40'
                          : 'bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-200/90 dark:border-slate-700'
                      }`}
                    >
                      {tf.dot && !active && (
                        <span className={`w-1.5 h-1.5 rounded-full ${tf.dot}`} />
                      )}
                      <span>{tf.label}</span>
                      <span className="tabular-nums opacity-80">({tf.count})</span>
                    </button>
                  );
                })}
              </div>

              {printedReadyTargets.length > 0 && statusTab !== 'sent' && (
                <button
                  type="button"
                  disabled={batchUpdating}
                  onClick={() => handleBatchMarkPrinted(printedReadyTargets)}
                  className="inline-flex items-center gap-1 h-7 px-2.5 rounded-full bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-bold shadow-2xs cursor-pointer active:scale-95 disabled:opacity-50"
                >
                  {batchUpdating ? (
                    <Loader2 className="w-3 h-3 animate-spin" />
                  ) : (
                    <CheckCircle2 className="w-3 h-3" />
                  )}
                  <span>ຢືນຢັນປຣິ້ນແລ້ວ ({printedReadyTargets.length})</span>
                </button>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* ── Bills List ── */}
      <div className="px-3 sm:px-0">
        {loading ? (
          <div className="py-16 flex flex-col items-center justify-center gap-2 text-slate-400">
            <Loader2 className="w-6 h-6 animate-spin text-blue-500" />
            <span className="text-xs font-bold">ກຳລັງໂຫຼດລາຍການໃບບິນ...</span>
          </div>
        ) : filteredOrders.length === 0 ? (
          <div className="py-16 text-center bg-white/80 dark:bg-slate-900/70 rounded-2xl border border-slate-200/70 dark:border-slate-800 px-4">
            <p className="text-sm font-bold text-slate-500 dark:text-slate-400">
              {statusTab === 'pending'
                ? 'ຍັງບໍ່ມີອໍເດີສະຖານະ "ກຽມສົ່ງເຄື່ອງ" ໃນຄິວປຣິ້ນ'
                : 'ບໍ່ພົບໃບບິນໃນໝວດນີ້'}
            </p>
            {statusTab === 'pending' && (
              <p className="text-xs text-slate-400 dark:text-slate-500 mt-1">
                ປ່ຽນສະຖານະອໍເດີເປັນ &ldquo;ກຽມສົ່ງເຄື່ອງ&rdquo; ເພື່ອໃຫ້ມາສະແດງໃນໜ້ານີ້
              </p>
            )}
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-2 sm:gap-2.5">
            {filteredOrders.slice(0, visibleCount).map((order, idx) => {
              const bill = buildBill(order);
              const depositClaim = parseDepositClaim(order.notes);
              const missingFields = getMissingShippingFields(order);
              const isMissingAddress = missingFields.length > 0;
              const isNewAddress =
                !isMissingAddress &&
                isNewLaoAddress(
                  {
                    village: bill.village,
                    district: bill.district,
                    province: bill.provincePrint,
                  },
                  customBranches
                );
              const isPrinted = PRINTED_BILL_STATUSES.has((order.status || '').trim());
              const isAnousith = bill.transportPrint === 'ອານຸສິດ';
              const isHal = bill.transportPrint === 'ຮຸ່ງອາລຸນ';
              const isChecked = selectedIds.includes(order.id);
              const isHighlighted = Boolean(highlightedMap[order.id]);
              const hlCls = getOrderCardHighlightClasses(isHighlighted, isChecked, 'blue');

              const rawOrderItems = Array.isArray(order.items) ? order.items : [];
              const activeOrderItems = rawOrderItems.filter(
                (it) => it && (it.status || '').trim() !== 'ຍົກເລີກອໍເດີ'
              );
              const displayItems =
                activeOrderItems.length > 0
                  ? activeOrderItems.map((it, itemIdx) => ({
                      name: (it.name || '').trim() || `ສິນຄ້າ #${itemIdx + 1}`,
                      qty: Math.max(1, Number(it.qty) || 1),
                      imageUrl: getItemImageUrl(
                        it,
                        itemIdx === 0 && activeOrderItems.length === 1
                          ? order.image_url
                          : undefined
                      ),
                    }))
                  : order.image_url
                  ? [{ name: 'ສິນຄ້າ', qty: 1, imageUrl: order.image_url }]
                  : [];
              const orderGallery: GalleryImage[] = displayItems
                .filter((it) => Boolean(it.imageUrl))
                .map((it) => ({
                  url: it.imageUrl as string,
                  caption: `${it.name} (x${it.qty})`,
                }));

              return (
                <motion.div
                  key={order.id}
                  initial={{ opacity: 0, y: 4 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.16 }}
                  onClick={(e) => toggleHighlight(order.id, e)}
                  className={`relative overflow-hidden p-2.5 sm:p-3 rounded-2xl border border-l-4 transition-all flex flex-col gap-2 cursor-pointer ${
                    isHighlighted
                      ? `${hlCls.card} ${isMissingAddress ? 'border-l-amber-500' : 'border-l-emerald-500'}`
                      : isChecked
                      ? 'bg-emerald-50/85 dark:bg-emerald-950/35 border-blue-400 dark:border-blue-500 border-l-emerald-500 ring-2 ring-blue-500/35 shadow-sm'
                      : isMissingAddress
                      ? 'bg-amber-50/95 dark:bg-amber-950/30 border-amber-300 dark:border-amber-500/50 border-l-amber-500 shadow-xs shadow-amber-500/10'
                      : 'bg-emerald-50/75 dark:bg-emerald-950/25 border-emerald-300/90 dark:border-emerald-500/45 border-l-emerald-500 shadow-xs shadow-emerald-500/10'
                  }`}
                >
                  {isHighlighted && (
                    <div
                      aria-hidden="true"
                      className="pointer-events-none absolute inset-0 z-20 bg-slate-900/[0.06] dark:bg-slate-200/[0.06]"
                    />
                  )}
                  {/* Line 1: Checkbox + Seq + Code + Name + Transport Badge + Open Arrow */}
                  <div className="flex items-center justify-between gap-2 min-w-0">
                    <div className="flex items-center gap-1.5 min-w-0 flex-1">
                      <input
                        type="checkbox"
                        disabled={isMissingAddress}
                        checked={!isMissingAddress && isChecked}
                        onClick={(e) => e.stopPropagation()}
                        onChange={(e) => {
                          if (isMissingAddress) return;
                          if (e.target.checked)
                            setSelectedIds((prev) => [...prev, order.id]);
                          else setSelectedIds((prev) => prev.filter((id) => id !== order.id));
                        }}
                        title={isMissingAddress ? 'ກະລຸນາໃສ່ທີ່ຢູ່ໃຫ້ຄົບກ່ອນເລືອກປຣິ້ນ' : 'ເລືອກປຣິ້ນ'}
                        className="w-4 h-4 rounded border-slate-300 text-blue-600 focus:ring-blue-500 cursor-pointer disabled:opacity-35 disabled:cursor-not-allowed shrink-0"
                      />
                      <span className="text-[11px] font-mono font-bold text-slate-400 shrink-0">
                        {idx + 1}.
                      </span>
                      <span className="text-[10.5px] font-mono font-black px-1.5 py-0.5 rounded-md bg-blue-50 dark:bg-blue-500/15 text-blue-600 dark:text-blue-300 shrink-0">
                        {order.id.slice(-6).toUpperCase()}
                      </span>
                      <span className="text-[13.5px] font-extrabold text-slate-900 dark:text-white truncate">
                        {bill.recipientName}
                      </span>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      {isNewAddress && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            openAddressModal(order);
                          }}
                          title="ທີ່ຢູ່/ສາຂາໃໝ່ ຍັງບໍ່ມີໃນຖານຂໍ້ມູນ — ແຕະເພື່ອກວດສອບ & ບັນທຶກ"
                          className="inline-flex items-center gap-1 px-1.5 py-1 rounded-lg bg-gradient-to-r from-violet-600 to-fuchsia-600 text-white text-[10px] font-black uppercase tracking-wider leading-none shadow-2xs cursor-pointer active:scale-95 transition-transform"
                        >
                          <span className="w-1.5 h-1.5 rounded-full bg-amber-300 animate-pulse shrink-0" />
                          <span>NEW</span>
                        </button>
                      )}
                      {bill.transportPrint ? (
                        <span
                          className={`text-[11.5px] sm:text-xs font-black px-2 py-1 rounded-lg border leading-none ${
                            isAnousith
                              ? 'bg-rose-100/90 dark:bg-rose-500/20 text-rose-700 dark:text-rose-200 border-rose-300/80 dark:border-rose-500/40'
                              : isHal
                              ? 'bg-sky-100/90 dark:bg-sky-500/20 text-sky-700 dark:text-sky-200 border-sky-300/80 dark:border-sky-500/40'
                              : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 border-slate-300 dark:border-slate-700'
                          }`}
                        >
                          {bill.transportPrint}
                        </span>
                      ) : (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            openAddressModal(order);
                          }}
                          className="text-[11px] font-black px-2 py-1 rounded-lg border leading-none bg-amber-100 dark:bg-amber-500/20 text-amber-800 dark:text-amber-200 border-amber-300 dark:border-amber-500/40 cursor-pointer"
                        >
                          ຍັງບໍ່ມີຂົນສົ່ງ
                        </button>
                      )}
                      {onOpenInList && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onOpenInList(
                              cleanField(order.customer_phone) ||
                                cleanField(order.phone) ||
                                bill.recipientName ||
                                order.id.slice(-6)
                            );
                          }}
                          className="w-8 h-8 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-600 dark:text-slate-300 flex items-center justify-center cursor-pointer active:scale-95 transition-colors"
                          title="ເປີດໃນລາຍການອໍເດີ"
                          aria-label="ເປີດໃນລາຍການອໍເດີ"
                        >
                          <ArrowUpRight className="w-4 h-4" />
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Line 2: Recipient Phone (WhatsApp + Copy Split Pill) + Quick Edit */}
                  <div className="flex flex-col gap-2">
                    <div className="flex items-center justify-between gap-2 flex-wrap">
                      {bill.recipientPhone ? (() => {
                        const waRaw = cleanField(order.phone) || cleanField(order.customer_phone);
                        const waHref = waRaw ? getWhatsAppUrl(waRaw) : '';
                        return (
                          <div className="inline-flex items-center h-7 rounded-lg bg-emerald-50/90 dark:bg-emerald-500/15 border border-emerald-200/80 dark:border-emerald-500/30 overflow-hidden shrink-0">
                            {waHref && (
                              <a
                                href={waHref}
                                target="_blank"
                                rel="noopener noreferrer"
                                onClick={(e) => e.stopPropagation()}
                                className="h-full px-2 inline-flex items-center justify-center bg-[#25D366]/15 hover:bg-[#25D366]/25 text-[#128C7E] dark:text-[#25D366] border-r border-emerald-200/80 dark:border-emerald-500/30 transition-colors"
                                title="ເປີດແຊັດ WhatsApp"
                                aria-label="ເປີດແຊັດ WhatsApp"
                              >
                                <WhatsAppIcon className="w-3.5 h-3.5 shrink-0" />
                              </a>
                            )}
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                handleCopyText(bill.recipientPhone, `phone_${order.id}`);
                              }}
                              className="h-full px-2 inline-flex items-center gap-1 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-100/70 dark:hover:bg-emerald-500/20 font-mono font-extrabold text-[12px] tracking-tight cursor-pointer active:scale-95 transition-colors"
                              title="ແຕະເພື່ອຄັດລອກເບີໂທ"
                            >
                              <span>{bill.recipientPhone}</span>
                              {copiedId === `phone_${order.id}` && (
                                <Check className="w-3 h-3 text-emerald-600 shrink-0" />
                              )}
                            </button>
                          </div>
                        );
                      })() : (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            openAddressModal(order);
                          }}
                          className="inline-flex items-center gap-1 h-7 px-2 rounded-lg bg-amber-50 dark:bg-amber-500/15 text-amber-700 dark:text-amber-300 border border-amber-300/80 dark:border-amber-500/40 font-bold text-[11.5px] cursor-pointer active:scale-95 shrink-0"
                        >
                          <Phone className="w-3 h-3" />
                          <span>+ ໃສ່ເບີໂທ</span>
                        </button>
                      )}

                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          openAddressModal(order);
                        }}
                        className={`inline-flex items-center gap-1 h-7 px-2 rounded-lg text-[11px] font-bold border cursor-pointer active:scale-95 transition-colors ${
                          isMissingAddress
                            ? 'bg-amber-500 hover:bg-amber-600 text-white border-amber-500 shadow-2xs'
                            : 'bg-white dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700'
                        }`}
                        title="ແກ້ໄຂທີ່ຢູ່ຈັດສົ່ງ"
                      >
                        <Pencil className="w-3 h-3" />
                        <span>{isMissingAddress ? 'ໃສ່ທີ່ຢູ່' : 'ແກ້ໄຂ'}</span>
                      </button>
                    </div>

                    {/* Product Items + COD Column (Clean Order-List Style, COD Only — No Cost/Profit) */}
                    <div
                      className={`flex items-start justify-between gap-2.5 pt-1.5 border-t ${
                        isMissingAddress
                          ? 'border-amber-200/80 dark:border-amber-800/50'
                          : 'border-emerald-200/80 dark:border-emerald-800/50'
                      }`}
                    >
                      <div className="flex-1 min-w-0 space-y-2">
                        {displayItems.length > 0 ? (
                          displayItems.map((it, itemIdx) => {
                            const galleryIdx = it.imageUrl
                              ? orderGallery.findIndex((g) => g.url === it.imageUrl)
                              : -1;
                            return (
                              <div key={itemIdx} className="flex items-start gap-2.5 min-w-0">
                                {it.imageUrl ? (
                                  <button
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      if (orderGallery.length > 0) {
                                        setGalleryState({
                                          images: orderGallery,
                                          index: Math.max(0, galleryIdx),
                                        });
                                      }
                                    }}
                                    className="group relative w-14 h-14 rounded-xl overflow-hidden bg-slate-100 dark:bg-slate-800 border border-slate-200/80 dark:border-slate-700/80 shrink-0 shadow-2xs cursor-pointer active:scale-95 transition-transform"
                                    title="ແຕະເພື່ອຂະຫຍາຍຮູບ"
                                  >
                                    <ResilientImage
                                      src={it.imageUrl}
                                      alt={it.name}
                                      className="w-full h-full object-cover"
                                    />
                                    <span className="pointer-events-none absolute inset-0 bg-black/0 group-hover:bg-black/20 flex items-center justify-center transition-colors">
                                      <ZoomIn className="w-4 h-4 text-white opacity-0 group-hover:opacity-100 drop-shadow-xs transition-opacity" />
                                    </span>
                                  </button>
                                ) : (
                                  <div className="w-14 h-14 rounded-xl bg-slate-100/90 dark:bg-slate-800/80 border border-slate-200/70 dark:border-slate-700/70 flex items-center justify-center text-slate-300 dark:text-slate-600 shrink-0">
                                    <Package className="w-5 h-5" />
                                  </div>
                                )}

                                <div className="min-w-0 flex-1 pt-0.5">
                                  <p className="text-[13px] font-bold text-slate-900 dark:text-white leading-snug line-clamp-2 break-words">
                                    {it.name}
                                  </p>
                                  <span className="inline-block mt-0.5 text-[12.5px] font-black text-teal-600 dark:text-teal-400 tabular-nums">
                                    x{it.qty}
                                  </span>
                                </div>
                              </div>
                            );
                          })
                        ) : (
                          <div className="flex items-center gap-2 text-xs text-slate-400 dark:text-slate-500 py-1">
                            <Package className="w-4 h-4 shrink-0" />
                            <span>ບໍ່ມີລາຍການສິນຄ້າ</span>
                          </div>
                        )}
                      </div>

                      {/* Right Column: COD Amount Only (No Cost/Profit) */}
                      <div className="flex flex-col items-end shrink-0 pt-0.5">
                        <span className="text-[10px] font-extrabold uppercase tracking-wider text-slate-400 dark:text-slate-500">
                          COD
                        </span>
                        <span
                          className={`mt-0.5 inline-flex items-center px-2 py-0.5 rounded-lg border text-[14px] sm:text-[15px] font-black font-mono tabular-nums tracking-tight ${
                            bill.remaining > 0
                              ? 'bg-orange-50 dark:bg-orange-500/15 text-orange-600 dark:text-orange-400 border-orange-200/80 dark:border-orange-500/30'
                              : 'bg-emerald-50 dark:bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border-emerald-200/80 dark:border-emerald-500/30'
                          }`}
                        >
                          {fmtKip(bill.remaining)}₭
                        </span>
                        {bill.remaining === 0 && (
                          <span className="mt-0.5 text-[10px] font-bold text-emerald-600 dark:text-emerald-400">
                            ຈ່າຍແລ້ວ
                          </span>
                        )}
                      </div>
                    </div>

                    {/* Compact Shipping Address Bar */}
                    <div
                      className={`px-2.5 py-2 rounded-xl border transition-colors ${
                        isMissingAddress
                          ? 'bg-amber-100/90 dark:bg-amber-900/45 border-amber-400/90 dark:border-amber-500/55'
                          : 'bg-emerald-100/80 dark:bg-emerald-900/40 border-emerald-300/90 dark:border-emerald-500/45'
                      }`}
                    >
                      {isMissingAddress ? (
                        <div className="flex flex-col gap-1">
                          <div className="flex items-start gap-1.5 text-amber-900 dark:text-amber-200">
                            <AlertTriangle className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
                            <span className="text-[12.5px] font-extrabold leading-snug">
                              ຍັງຂາດ: {missingFields.join(' • ')}
                            </span>
                          </div>
                          {(bill.village || bill.district || bill.provincePrint) && (
                            <span className="text-[12px] font-semibold text-amber-900/80 dark:text-amber-200/80 pl-5">
                              {[
                                bill.village ? `ບ.${bill.village}` : '',
                                bill.district ? `ມ.${bill.district}` : '',
                                bill.provincePrint || '',
                              ]
                                .filter(Boolean)
                                .join(' • ')}
                            </span>
                          )}
                        </div>
                      ) : (
                        <div className="flex items-start gap-1.5 min-w-0">
                          <MapPin className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
                          <span className="text-[13px] sm:text-[13.5px] font-bold text-emerald-950 dark:text-emerald-100 leading-snug break-words [overflow-wrap:anywhere] min-w-0 flex-1">
                            ບ.{bill.village} • ມ.{bill.district} • {bill.provincePrint}
                          </span>
                        </div>
                      )}
                    </div>

                    {/* Pending Customer Deposit Claim — 1-Tap Shop Verification */}
                    {depositClaim && (() => {
                      const orderTotal = getOrderTotal(order);
                      const nextCodIfApproved = Math.max(0, orderTotal - depositClaim.amount);
                      const isBusy = verifyingClaimId === order.id;
                      return (
                        <div
                          onClick={(e) => e.stopPropagation()}
                          className="p-2.5 rounded-xl bg-orange-50/95 dark:bg-orange-950/40 border border-orange-300 dark:border-orange-500/50 flex flex-col gap-2"
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0 flex-1">
                              <div className="flex items-center gap-1.5 text-orange-800 dark:text-orange-200 text-[12px] font-black leading-snug">
                                <AlertTriangle className="w-3.5 h-3.5 text-orange-600 dark:text-orange-400 shrink-0" />
                                <span>
                                  ລູກຄ້າແຈ້ງມັດຈຳ {fmtKip(depositClaim.amount)} ₭
                                </span>
                              </div>
                              <p className="text-[11px] font-bold text-orange-700/90 dark:text-orange-300/90 mt-0.5 pl-5">
                                ຫາກຢືນຢັນ → COD ຈະເຫຼືອ{' '}
                                <span className="font-mono font-black">
                                  {fmtKip(nextCodIfApproved)} ₭
                                </span>
                              </p>
                            </div>
                            {depositClaim.slipUrl && (
                              <button
                                type="button"
                                onClick={() =>
                                  setGalleryState({
                                    images: [
                                      {
                                        url: depositClaim.slipUrl!,
                                        title: `ສະລິບມັດຈຳ • ${bill.recipientName}`,
                                        subtitle: `${fmtKip(depositClaim.amount)} ₭`,
                                      },
                                    ],
                                    index: 0,
                                  })
                                }
                                className="group relative w-11 h-11 rounded-lg overflow-hidden border border-orange-300 dark:border-orange-500/50 bg-white shrink-0 cursor-pointer active:scale-95"
                                title="ກົດເບິ່ງຮູບສະລິບ"
                              >
                                <ResilientImage
                                  src={depositClaim.slipUrl}
                                  alt="ສະລິບມັດຈຳ"
                                  className="w-full h-full object-cover"
                                />
                                <span className="pointer-events-none absolute inset-0 bg-black/15 flex items-center justify-center">
                                  <ZoomIn className="w-3.5 h-3.5 text-white drop-shadow-xs" />
                                </span>
                              </button>
                            )}
                          </div>

                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => void handleConfirmDepositClaim(order, depositClaim)}
                              className="flex-1 h-8 px-2.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[11.5px] font-extrabold inline-flex items-center justify-center gap-1 shadow-2xs cursor-pointer active:scale-95 disabled:opacity-50"
                            >
                              {isBusy ? (
                                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                              ) : (
                                <Check className="w-3.5 h-3.5 stroke-[2.8]" />
                              )}
                              <span>ຢືນຢັນຫັກມັດຈຳ</span>
                            </button>
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => void handleRejectDepositClaim(order)}
                              className="h-8 px-2.5 rounded-lg bg-white dark:bg-slate-800 hover:bg-rose-50 dark:hover:bg-rose-500/15 text-rose-600 dark:text-rose-400 border border-rose-200 dark:border-rose-500/30 text-[11.5px] font-bold inline-flex items-center justify-center gap-1 cursor-pointer active:scale-95 disabled:opacity-50"
                            >
                              <X className="w-3.5 h-3.5" />
                              <span>ປະຕິເສດ</span>
                            </button>
                          </div>
                        </div>
                      );
                    })()}
                  </div>

                  {/* Line 3: Sender Phone + Clean Action Buttons (Print first -> then unlock Done) */}
                  <div
                    className={`flex items-center justify-between gap-2 pt-2 border-t ${
                      isMissingAddress
                        ? 'border-amber-200/80 dark:border-amber-800/50'
                        : 'border-emerald-200/80 dark:border-emerald-800/50'
                    }`}
                  >
                    <span className="text-[11.5px] sm:text-[12px] text-slate-500 dark:text-slate-400 truncate font-semibold min-w-0">
                      ຝາກ:{' '}
                      <span className="font-mono font-extrabold text-slate-800 dark:text-slate-100">
                        {bill.senderPhone}
                      </span>
                    </span>

                    <div className="flex items-center gap-1.5 shrink-0">
                      {isMissingAddress ? (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            handleCopyShippingLink(order);
                          }}
                          className={`inline-flex items-center gap-1 h-8 px-3 rounded-lg text-[11.5px] font-extrabold shadow-2xs cursor-pointer active:scale-95 transition-colors ${
                            copiedId === `ship_link_${order.id}`
                              ? 'bg-emerald-600 text-white'
                              : 'bg-violet-600 hover:bg-violet-700 text-white'
                          }`}
                          title="ຄັດລອກລິ້ງສົ່ງໃຫ້ລູກຄ້າກອກຂໍ້ມູນຂົນສົ່ງ/ທີ່ຢູ່ເອງ"
                        >
                          {copiedId === `ship_link_${order.id}` ? (
                            <>
                              <Check className="w-3.5 h-3.5" />
                              <span>ຄັດລອກແລ້ວ</span>
                            </>
                          ) : (
                            <>
                              <Link2 className="w-3.5 h-3.5" />
                              <span>ຄັດລອກລິ້ງ</span>
                            </>
                          )}
                        </button>
                      ) : isPrinted ? (
                        <>
                          <span className="inline-flex items-center h-8 px-2.5 rounded-lg bg-emerald-50 dark:bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 text-[11px] font-extrabold border border-emerald-200/70 dark:border-emerald-500/30">
                            ✓ ປຣິ້ນແລ້ວ
                          </span>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              void handlePrintBills([order]);
                            }}
                            className="inline-flex items-center gap-1 h-8 px-3 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-[11.5px] font-extrabold shadow-2xs cursor-pointer active:scale-95 transition-colors"
                          >
                            <Printer className="w-3.5 h-3.5" />
                            <span>ປຣິ້ນຊ້ຳ</span>
                          </button>
                        </>
                      ) : printedInSessionSet.has(order.id) ? (
                        <>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              void handlePrintBills([order]);
                            }}
                            className="inline-flex items-center gap-1 h-8 px-2.5 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-blue-50 dark:hover:bg-blue-500/15 text-slate-700 dark:text-slate-200 hover:text-blue-600 text-[11.5px] font-bold cursor-pointer active:scale-95 transition-colors"
                          >
                            <Printer className="w-3.5 h-3.5" />
                            <span>ປຣິ້ນອີກ</span>
                          </button>
                          <button
                            type="button"
                            disabled={updatingId === order.id}
                            onClick={(e) => {
                              e.stopPropagation();
                              handleMarkPrinted(order);
                            }}
                            className="inline-flex items-center gap-1 h-8 px-3 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[11.5px] font-extrabold shadow-2xs cursor-pointer active:scale-95 disabled:opacity-50 transition-colors"
                            title="ຢືນຢັນວ່າປຣິ້ນບິນແລ້ວ"
                          >
                            {updatingId === order.id ? (
                              <Loader2 className="w-3.5 h-3.5 animate-spin" />
                            ) : (
                              <CheckCircle2 className="w-3.5 h-3.5" />
                            )}
                            <span>ປຣິ້ນແລ້ວ</span>
                          </button>
                        </>
                      ) : (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            void handlePrintBills([order]);
                          }}
                          className="inline-flex items-center gap-1.5 h-8 px-3.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-[11.5px] font-extrabold shadow-2xs cursor-pointer active:scale-95 transition-colors"
                        >
                          <Printer className="w-3.5 h-3.5" />
                          <span>ປຣິ້ນ</span>
                        </button>
                      )}
                    </div>
                  </div>
                </motion.div>
              );
            })}
          </div>
        )}

        {visibleCount < filteredOrders.length && (
          <div className="flex justify-center pt-4">
            <button
              type="button"
              onClick={() => setVisibleCount((prev) => prev + 50)}
              className="px-6 py-2 rounded-full bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs font-bold text-slate-700 dark:text-slate-200 shadow-xs hover:bg-slate-50 cursor-pointer active:scale-95"
            >
              ໂຫຼດເພີ່ມເຕີມ ({visibleCount} / {filteredOrders.length})
            </button>
          </div>
        )}

        {hasMorePrintedHistory && statusTab !== 'pending' && (
          <div className="flex justify-center pt-3">
            <button
              type="button"
              disabled={loadingFullHistory}
              onClick={() => {
                setLoadingFullHistory(true);
                setIncludeAllHistory(true);
                void loadData(true, true);
              }}
              className="px-5 py-2 rounded-full bg-blue-50 dark:bg-blue-950/40 border border-blue-200 dark:border-blue-800 text-xs font-extrabold text-blue-700 dark:text-blue-300 shadow-2xs hover:bg-blue-100 cursor-pointer active:scale-95 disabled:opacity-50 inline-flex items-center gap-1.5"
            >
              {loadingFullHistory && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
              <span>ໂຫຼດປະຫວັດບິນເກົ່າເພີ່ມ</span>
            </button>
          </div>
        )}
      </div>

      {/* ── Quick Edit Shipping Address Modal ── */}
      <BaseModal
        isOpen={Boolean(editingOrder)}
        onClose={() => !savingAddress && setEditingOrder(null)}
        title={
          editingOrder
            ? `ໃສ່/ແກ້ໄຂທີ່ຢູ່ • #${editingOrder.id.slice(-6).toUpperCase()}`
            : 'ແກ້ໄຂທີ່ຢູ່'
        }
        icon={<MapPin className="w-5 h-5 text-blue-600" />}
        maxWidth="max-w-md"
      >
        <div className="space-y-3">
          {editError && (
            <div className="px-3 py-2 rounded-xl bg-rose-50 dark:bg-rose-500/15 border border-rose-200 dark:border-rose-500/30 text-xs font-bold text-rose-700 dark:text-rose-300">
              {editError}
            </div>
          )}

          {/* Product Images Preview Strip (compact single row, tap to zoom) */}
          {editingOrderProducts.length > 0 && (
            <div className="rounded-2xl bg-slate-50/90 dark:bg-slate-800/60 border border-slate-200/80 dark:border-slate-700/70 p-2.5 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-extrabold text-slate-600 dark:text-slate-300">
                  ຮູບສິນຄ້າ ({editingOrderProducts.length})
                </span>
                <span className="text-[10px] font-semibold text-slate-400">
                  ແຕະຮູບເພື່ອຂະຫຍາຍ
                </span>
              </div>

              {editingOrderProducts.length === 1 ? (
                <div className="flex items-center gap-2.5">
                  <button
                    type="button"
                    onClick={() =>
                      setGalleryState({
                        images: editingOrderProducts.map((p) => ({
                          url: p.url,
                          title: p.name,
                          subtitle: `x${p.qty}${p.price > 0 ? ` • ${fmtKip(p.price)}₭` : ''}`,
                        })),
                        index: 0,
                      })
                    }
                    className="relative w-16 h-16 rounded-xl overflow-hidden border-2 border-white dark:border-slate-700 shadow-xs shrink-0 bg-white dark:bg-slate-900 cursor-pointer active:scale-95 transition-transform group"
                    title="ແຕະເພື່ອຂະຫຍາຍຮູບ"
                  >
                    <ResilientImage
                      src={editingOrderProducts[0].url}
                      alt={editingOrderProducts[0].name}
                      className="w-full h-full object-cover"
                    />
                    <span className="absolute top-1 right-1 w-5 h-5 rounded-full bg-slate-900/60 text-white flex items-center justify-center backdrop-blur-xs">
                      <ZoomIn className="w-3 h-3" />
                    </span>
                    {editingOrderProducts[0].qty > 1 && (
                      <span className="absolute bottom-1 right-1 px-1.5 py-0.2 rounded-md bg-slate-900/80 text-white text-[10px] font-black leading-tight">
                        ×{editingOrderProducts[0].qty}
                      </span>
                    )}
                  </button>
                  <div className="min-w-0 flex-1 space-y-0.5">
                    <p className="text-xs font-extrabold text-slate-800 dark:text-slate-100 truncate">
                      {editingOrderProducts[0].name}
                    </p>
                    <p className="text-[11px] font-bold text-slate-500 dark:text-slate-400">
                      ຈຳນວນ {editingOrderProducts[0].qty}
                      {editingOrderProducts[0].price > 0
                        ? ` • ${fmtKip(editingOrderProducts[0].price)}₭`
                        : ''}
                    </p>
                  </div>
                </div>
              ) : (
                <div className="flex items-center gap-2 overflow-x-auto pb-0.5">
                  {editingOrderProducts.map((p, pIdx) => (
                    <button
                      key={`${p.url}_${pIdx}`}
                      type="button"
                      onClick={() =>
                        setGalleryState({
                          images: editingOrderProducts.map((item) => ({
                            url: item.url,
                            title: item.name,
                            subtitle: `x${item.qty}${item.price > 0 ? ` • ${fmtKip(item.price)}₭` : ''}`,
                          })),
                          index: pIdx,
                        })
                      }
                      className="relative w-16 h-16 rounded-xl overflow-hidden border-2 border-white dark:border-slate-700 shadow-xs shrink-0 bg-white dark:bg-slate-900 cursor-pointer active:scale-95 transition-transform group"
                      title={`${p.name} (ແຕະເພື່ອຂະຫຍາຍ)`}
                    >
                      <ResilientImage
                        src={p.url}
                        alt={p.name}
                        className="w-full h-full object-cover"
                      />
                      <span className="absolute top-1 right-1 w-4.5 h-4.5 rounded-full bg-slate-900/60 text-white flex items-center justify-center backdrop-blur-xs">
                        <ZoomIn className="w-2.5 h-2.5" />
                      </span>
                      {p.qty > 1 && (
                        <span className="absolute bottom-1 right-1 px-1.5 py-0.2 rounded-md bg-slate-900/80 text-white text-[10px] font-black leading-tight">
                          ×{p.qty}
                        </span>
                      )}
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* Transport quick buttons + expandable "+ ຂົນສົ່ງອື່ນ" with custom sender phone */}
          <div className="space-y-2">
            <label className="block text-xs font-extrabold text-slate-700 dark:text-slate-200">
              ຂົນສົ່ງ
            </label>
            <div className="grid grid-cols-3 gap-1.5">
              {STANDARD_TRANSPORTS.map((t) => {
                const active = !isCustomTransportMode && editTransport === t;
                return (
                  <button
                    key={t}
                    type="button"
                    onClick={() => {
                      setIsCustomTransportMode(false);
                      setEditTransport(t);
                    }}
                    className={`h-9 rounded-xl text-xs font-extrabold border transition-all cursor-pointer active:scale-95 ${
                      active
                        ? t === 'ອານຸສິດ'
                          ? 'bg-rose-600 text-white border-rose-600 shadow-xs'
                          : 'bg-sky-600 text-white border-sky-600 shadow-xs'
                        : 'bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700 hover:bg-slate-100'
                    }`}
                  >
                    {t}
                  </button>
                );
              })}
              <button
                type="button"
                onClick={() => {
                  setIsCustomTransportMode(true);
                  if (STANDARD_TRANSPORTS.includes(editTransport as (typeof STANDARD_TRANSPORTS)[number])) {
                    setEditTransport('');
                  }
                  if (!editCustomSenderPhone.trim()) {
                    const fallbackSender = shopPhone || (isNamfon ? '020 5579 6816' : '');
                    setEditCustomSenderPhone(normalizeLaoPhone(fallbackSender));
                  }
                }}
                className={`h-9 rounded-xl text-xs font-extrabold border transition-all inline-flex items-center justify-center gap-1 cursor-pointer active:scale-95 ${
                  isCustomTransportMode
                    ? 'bg-violet-600 text-white border-violet-600 shadow-xs'
                    : 'bg-violet-50/70 dark:bg-violet-500/10 text-violet-700 dark:text-violet-300 border-violet-200/90 dark:border-violet-500/35 hover:bg-violet-100/80'
                }`}
              >
                <Plus className="w-3.5 h-3.5 shrink-0" />
                <span>ຂົນສົ່ງອື່ນ</span>
              </button>
            </div>

            {isCustomTransportMode && (
              <div className="p-2.5 rounded-2xl bg-violet-50/80 dark:bg-violet-950/25 border border-violet-200/90 dark:border-violet-500/35 space-y-2">
                <div className="space-y-1">
                  <label className="block text-[11px] font-extrabold text-violet-900 dark:text-violet-200">
                    ຊື່ຂົນສົ່ງອື່ນ
                  </label>
                  <input
                    type="text"
                    value={editTransport}
                    onChange={(e) => {
                      const val = e.target.value;
                      setEditTransport(val);
                      const remembered = getRememberedCustomTransportPhone(shopSlug, val);
                      if (remembered) setEditCustomSenderPhone(remembered);
                    }}
                    placeholder="ເຊັ່ນ: ມີໄຊ, ແຟລັດ, J&T..."
                    className="w-full h-9 px-3 rounded-xl bg-white dark:bg-slate-900 border border-violet-200 dark:border-violet-500/40 text-sm font-semibold text-slate-800 dark:text-white outline-none focus:border-violet-500"
                  />
                </div>
                <div className="space-y-1">
                  <label className="block text-[11px] font-extrabold text-violet-900 dark:text-violet-200">
                    ເບີຜູ້ຝາກ (ເບີຮ້ານເຮົາສຳລັບຂົນສົ່ງນີ້)
                  </label>
                  <input
                    type="tel"
                    inputMode="numeric"
                    value={editCustomSenderPhone}
                    onChange={(e) => setEditCustomSenderPhone(e.target.value)}
                    onBlur={() =>
                      setEditCustomSenderPhone((prev) =>
                        prev.trim() ? normalizeLaoPhone(prev) : ''
                      )
                    }
                    placeholder="020 XXXX XXXX"
                    className="w-full h-9 px-3 rounded-xl bg-white dark:bg-slate-900 border border-violet-200 dark:border-violet-500/40 text-sm font-mono font-bold text-slate-800 dark:text-white outline-none focus:border-violet-500"
                  />
                </div>
              </div>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <div className="space-y-1">
              <label className="block text-xs font-extrabold text-slate-700 dark:text-slate-200">
                ຊື່ຜູ້ຮັບ
              </label>
              <input
                type="text"
                value={editCustomerName}
                onChange={(e) => setEditCustomerName(e.target.value)}
                placeholder="ຊື່ລູກຄ້າ"
                className="w-full h-9 px-3 rounded-xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-sm font-semibold text-slate-800 dark:text-white outline-none focus:border-blue-500"
              />
            </div>
            <div className="space-y-1">
              <label className="block text-xs font-extrabold text-slate-700 dark:text-slate-200">
                ເບີໂທລູກຄ້າ
              </label>
              <input
                type="tel"
                inputMode="numeric"
                value={editPhone}
                onChange={(e) => setEditPhone(e.target.value)}
                onBlur={() => setEditPhone((prev) => (prev.trim() ? normalizeLaoPhone(prev) : ''))}
                placeholder="020 XXXX XXXX"
                className="w-full h-9 px-3 rounded-xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-sm font-mono font-bold text-slate-800 dark:text-white outline-none focus:border-blue-500"
              />
            </div>
          </div>

          <div className="space-y-1 relative">
            <div className="flex items-center justify-between gap-2">
              <label className="block text-xs font-extrabold text-slate-700 dark:text-slate-200">
                ບ້ານ / ສາຂາຂົນສົ່ງ
              </label>
              {editVillage.trim() && stripVillagePrefix(editVillage) !== editVillage.trim() && (
                <span className="text-[10px] font-bold text-amber-600 dark:text-amber-400">
                  ຈະຕັດຄຳນຳໜ້າອອກອັດຕະໂນມັດ
                </span>
              )}
            </div>
            <input
              type="text"
              value={editVillage}
              onFocus={() => setEditVillageFocused(true)}
              onBlur={handleEditVillageBlur}
              onChange={(e) => {
                setEditVillage(e.target.value);
                setEditAutoFillNote(null);
              }}
              placeholder="ເຊັ່ນ: ດົງໂດກ, ຫ້ວຍຊາຍເໜືອ, ສີໄຄ..."
              autoComplete="off"
              className="w-full h-9 px-3 rounded-xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-sm font-semibold text-slate-800 dark:text-white outline-none focus:border-blue-500"
            />
            {editVillageFocused && editVillageSuggestions.length > 0 && (
              <div className="absolute left-0 right-0 top-full mt-1 z-30 rounded-xl bg-white dark:bg-slate-900 border border-blue-200 dark:border-slate-700 shadow-lg overflow-hidden">
                <div className="px-2.5 py-1 bg-blue-50/70 dark:bg-slate-800/90 border-b border-blue-100 dark:border-slate-700 flex items-center gap-1 text-[10px] font-extrabold text-blue-700 dark:text-blue-300">
                  <Sparkles className="w-3 h-3 shrink-0" />
                  <span>ທີ່ຢູ່/ສາຂາໃກ້ຄຽງ (ແຕະເພື່ອຕື່ມ ເມືອງ &amp; ແຂວງ ອັດຕະໂນມັດ)</span>
                </div>
                <div className="max-h-44 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800">
                  {editVillageSuggestions.map((s) => (
                    <button
                      key={`${s.village}-${s.district}-${s.province}`}
                      type="button"
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={() => {
                        const cleanCurrent = stripVillagePrefix(editVillage);
                        // Keep detailed note in parentheses if user typed extra detail around same branch
                        const nextV =
                          cleanCurrent.includes('(') &&
                          cleanCurrent.startsWith(s.village)
                            ? cleanCurrent
                            : s.village;
                        setEditVillage(nextV);
                        setEditDistrict(s.district);
                        setEditProvince(s.province);
                        setEditVillageFocused(false);
                        setEditAutoFillNote(`ເລືອກ ${s.district} • ${s.province} ແລ້ວ`);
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
                            : s.source === 'history'
                            ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300'
                            : 'bg-blue-50 text-blue-700 dark:bg-blue-950/60 dark:text-blue-300'
                        }`}
                      >
                        {s.source === 'custom'
                          ? 'ຖານຂໍ້ມູນຮ້ານ'
                          : s.source === 'history'
                          ? `ເຄີຍສົ່ງ ${s.count || 1}`
                          : 'ສາຂາລາວ'}
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            )}
            {!editVillageFocused &&
              editInferredFromVillage &&
              (editDistrict.trim() !== editInferredFromVillage.district ||
                editProvince.trim() !== editInferredFromVillage.province) && (
                <button
                  type="button"
                  onClick={() => {
                    setEditVillage(stripVillagePrefix(editVillage));
                    setEditDistrict(editInferredFromVillage.district);
                    setEditProvince(editInferredFromVillage.province);
                    setEditAutoFillNote(
                      `ໃຊ້ທີ່ຢູ່ໃກ້ຄຽງ: ${editInferredFromVillage.district} • ${editInferredFromVillage.province}`
                    );
                  }}
                  className="mt-1 inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-blue-50 hover:bg-blue-100 dark:bg-blue-950/40 dark:hover:bg-blue-950/70 border border-blue-200/80 dark:border-blue-800 text-[11px] font-bold text-blue-700 dark:text-blue-300 transition-colors cursor-pointer"
                >
                  <Sparkles className="w-3 h-3 shrink-0" />
                  <span>
                    ໃກ້ຄຽງ: ເມືອງ {editInferredFromVillage.district} • {editInferredFromVillage.province}
                  </span>
                </button>
              )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <div className="space-y-1 relative">
              <div className="flex items-center justify-between gap-2">
                <label className="block text-xs font-extrabold text-slate-700 dark:text-slate-200">
                  ເມືອງ
                </label>
                {editDistrict.trim() && stripDistrictPrefix(editDistrict) !== editDistrict.trim() && (
                  <span className="text-[10px] font-bold text-amber-600 dark:text-amber-400">
                    ຈະຕັດ &quot;ເມືອງ&quot; ອອກ
                  </span>
                )}
              </div>
              <input
                type="text"
                value={editDistrict}
                onFocus={() => setEditDistrictFocused(true)}
                onBlur={handleEditDistrictBlur}
                onChange={(e) => {
                  setEditDistrict(e.target.value);
                  setEditAutoFillNote(null);
                }}
                placeholder="ເຊັ່ນ: ໄຊເສດຖາ, ຫ້ວຍຊາຍ..."
                autoComplete="off"
                className="w-full h-9 px-3 rounded-xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-sm font-semibold text-slate-800 dark:text-white outline-none focus:border-blue-500"
              />
              {editDistrictFocused && editDistrictSuggestions.length > 0 && (
                <div className="absolute left-0 right-0 top-full mt-1 z-30 rounded-xl bg-white dark:bg-slate-900 border border-indigo-200 dark:border-slate-700 shadow-lg overflow-hidden">
                  <div className="max-h-40 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800">
                    {editDistrictSuggestions.map((d) => (
                      <button
                        key={`${d.district}-${d.province}`}
                        type="button"
                        onMouseDown={(e) => e.preventDefault()}
                        onClick={() => {
                          setEditDistrict(d.district);
                          setEditProvince(d.province);
                          setEditDistrictFocused(false);
                          setEditAutoFillNote(`ເລືອກ ${d.district} • ${d.province} ແລ້ວ`);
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
            <div className="space-y-1">
              <label className="block text-xs font-extrabold text-slate-700 dark:text-slate-200">
                ແຂວງ
              </label>
              <select
                value={editProvince}
                onChange={(e) => {
                  setEditProvince(e.target.value);
                  setEditAutoFillNote(null);
                }}
                className="w-full h-9 px-3 rounded-xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-sm font-semibold text-slate-800 dark:text-white outline-none focus:border-blue-500"
              >
                <option value="">-- ເລືອກແຂວງ --</option>
                {editProvince && !LAO_PROVINCES.includes(editProvince) && (
                  <option value={editProvince}>{editProvince}</option>
                )}
                {LAO_PROVINCES.map((p) => (
                  <option key={p} value={p}>
                    {p}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {editAutoFillNote && (
            <div className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200/80 dark:border-emerald-800 text-[11px] font-bold text-emerald-700 dark:text-emerald-300">
              <Sparkles className="w-3.5 h-3.5 shrink-0" />
              <span>{editAutoFillNote}</span>
            </div>
          )}

          {/* Learn / Save New Laos Transport Branch into Shared Database */}
          {editDirVillagePreview.length >= 2 &&
            stripDistrictPrefix(editDistrict).length >= 2 &&
            stripProvincePrefix(editProvince).length >= 2 &&
            (editAddressIsNew ? (
              <label
                className={`flex items-start gap-2.5 p-2.5 rounded-xl border cursor-pointer transition-colors ${
                  saveBranchToDb
                    ? 'bg-violet-50/90 dark:bg-violet-950/40 border-violet-300 dark:border-violet-600/60'
                    : 'bg-slate-50 dark:bg-slate-800/60 border-slate-200 dark:border-slate-700'
                }`}
              >
                <input
                  type="checkbox"
                  checked={saveBranchToDb}
                  onChange={(e) => setSaveBranchToDb(e.target.checked)}
                  className="mt-0.5 w-4 h-4 rounded border-violet-400 text-violet-600 focus:ring-violet-500 cursor-pointer shrink-0"
                />
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <Database className="w-3.5 h-3.5 text-violet-600 dark:text-violet-400 shrink-0" />
                    <span className="text-xs font-extrabold text-violet-950 dark:text-violet-100">
                      ບັນທຶກທີ່ຢູ່ຂົນສົ່ງນີ້ເຂົ້າຖານຂໍ້ມູນ
                    </span>
                    <span className="px-1.5 py-0.5 rounded-md bg-gradient-to-r from-violet-600 to-fuchsia-600 text-white text-[9px] font-black uppercase tracking-wider leading-none">
                      NEW
                    </span>
                  </div>
                  <p className="mt-1 text-[11px] font-bold text-violet-800 dark:text-violet-200 truncate">
                    {editDirVillagePreview} • {stripDistrictPrefix(editDistrict)} •{' '}
                    {stripProvincePrefix(editProvince)}
                  </p>
                  <p className="mt-0.5 text-[10px] font-semibold text-slate-500 dark:text-slate-400 leading-snug">
                    ໃຫ້ລະບົບຮຽນຮູ້ສາຂາໃໝ່ນີ້ ເພື່ອເດັ້ງແນະນຳອັດຕະໂນມັດໃຫ້ລູກຄ້າຄົນຕໍ່ໄປ
                  </p>
                </div>
              </label>
            ) : (
              <div className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200/80 dark:border-slate-700 text-[11px] font-bold text-slate-600 dark:text-slate-300">
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                <span className="truncate">
                  ທີ່ຢູ່ &quot;{editDirVillagePreview}&quot; ມີໃນຖານຂໍ້ມູນຂົນສົ່ງແລ້ວ
                </span>
              </div>
            ))}

          <div className="flex items-center gap-2 pt-2">
            <button
              type="button"
              disabled={savingAddress}
              onClick={() => void handleSaveAddress(true)}
              className="flex-1 h-10 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-extrabold inline-flex items-center justify-center gap-1.5 shadow-xs cursor-pointer active:scale-95 disabled:opacity-50"
            >
              {savingAddress ? <Loader2 className="w-4 h-4 animate-spin" /> : <Printer className="w-4 h-4" />}
              <span>ບັນທຶກ &amp; ປຣິ້ນ</span>
            </button>
            <button
              type="button"
              disabled={savingAddress}
              onClick={() => void handleSaveAddress(false)}
              className="flex-1 h-10 rounded-xl bg-slate-800 dark:bg-slate-700 hover:bg-slate-900 text-white text-xs font-extrabold inline-flex items-center justify-center gap-1.5 cursor-pointer active:scale-95 disabled:opacity-50"
            >
              {savingAddress ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
              <span>ບັນທຶກທີ່ຢູ່</span>
            </button>
          </div>
        </div>
      </BaseModal>

      <ImageGalleryModal
        isOpen={Boolean(galleryState)}
        images={galleryState?.images || []}
        initialIndex={galleryState?.index || 0}
        onClose={() => setGalleryState(null)}
      />

      {/* ── Live Print Progress & One-Tap Complete Overlay ── */}
      {printJob && (() => {
        const total = printJob.orders.length;
        const pendingCount = printJob.orders.filter(
          (o) => !PRINTED_BILL_STATUSES.has((o.status || '').trim())
        ).length;
        let progressPct = printJob.phase === 'done' ? 100 : 12;
        if (printJob.phase === 'printing' && btPrinter.progressText) {
          const m = btPrinter.progressText.match(/(\d+)\s*\/\s*(\d+).*?\((\d+)%\)/);
          if (m) {
            const cur = Math.max(1, Number(m[1]) || 1);
            const tot = Math.max(1, Number(m[2]) || total);
            const pct = Math.min(100, Math.max(0, Number(m[3]) || 0));
            progressPct = Math.min(99, Math.max(8, Math.round(((cur - 1 + pct / 100) / tot) * 100)));
          }
        }
        const liveError = printJob.errorMsg || btPrinter.lastError;
        return (
          <div className="fixed inset-0 z-[220] bg-slate-950/75 backdrop-blur-md flex items-center justify-center p-4 animate-fade-in">
            <motion.div
              initial={{ opacity: 0, scale: 0.94, y: 12 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
              className="w-full max-w-sm rounded-[28px] bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 shadow-2xl overflow-hidden"
            >
              {/* Top Gradient Hero */}
              <div
                className={`relative px-6 pt-7 pb-6 text-center ${
                  printJob.phase === 'done'
                    ? 'bg-gradient-to-b from-emerald-50 via-emerald-50/40 to-white dark:from-emerald-950/50 dark:via-emerald-950/20 dark:to-slate-900'
                    : printJob.phase === 'error'
                    ? 'bg-gradient-to-b from-rose-50 via-rose-50/40 to-white dark:from-rose-950/50 dark:via-rose-950/20 dark:to-slate-900'
                    : 'bg-gradient-to-b from-blue-50 via-indigo-50/40 to-white dark:from-blue-950/50 dark:via-indigo-950/20 dark:to-slate-900'
                }`}
              >
                {printJob.phase !== 'printing' && (
                  <button
                    type="button"
                    disabled={confirmingPrintDone}
                    onClick={() => setPrintJob(null)}
                    aria-label="ປິດ"
                    className="absolute top-3.5 right-3.5 w-8 h-8 rounded-xl bg-slate-200/70 dark:bg-slate-800 hover:bg-slate-300/80 dark:hover:bg-slate-700 text-slate-600 dark:text-slate-300 flex items-center justify-center cursor-pointer transition-colors"
                  >
                    <X className="w-4 h-4" />
                  </button>
                )}

                <div className="relative mx-auto w-18 h-18 flex items-center justify-center mb-4">
                  {printJob.phase === 'printing' ? (
                    <>
                      <span className="absolute inset-0 rounded-3xl bg-blue-500/20 animate-ping" />
                      <div className="relative w-18 h-18 rounded-3xl bg-gradient-to-br from-blue-600 to-indigo-600 text-white shadow-lg shadow-blue-500/30 flex items-center justify-center">
                        <Printer className="w-8 h-8 animate-pulse" />
                      </div>
                    </>
                  ) : printJob.phase === 'done' ? (
                    <div className="relative w-18 h-18 rounded-3xl bg-gradient-to-br from-emerald-500 to-teal-600 text-white shadow-lg shadow-emerald-500/30 flex items-center justify-center">
                      <CheckCircle2 className="w-9 h-9" />
                    </div>
                  ) : (
                    <div className="relative w-18 h-18 rounded-3xl bg-gradient-to-br from-rose-500 to-red-600 text-white shadow-lg shadow-rose-500/30 flex items-center justify-center">
                      <AlertTriangle className="w-8 h-8" />
                    </div>
                  )}
                </div>

                <h3 className="text-lg font-black text-slate-900 dark:text-white tracking-tight">
                  {printJob.phase === 'printing'
                    ? 'ກຳລັງປຣິ້ນໃບບິນ...'
                    : printJob.phase === 'done'
                    ? 'ປຣິ້ນບິນສຳເລັດແລ້ວ!'
                    : 'ປຣິ້ນບິນບໍ່ສຳເລັດ'}
                </h3>
                <p className="text-xs font-semibold text-slate-500 dark:text-slate-400 mt-1">
                  {printJob.phase === 'printing'
                    ? btPrinter.progressText || `ກຳລັງສົ່ງຂໍ້ມູນ ${total} ບິນໄປເຄື່ອງປຣິ້ນ...`
                    : printJob.phase === 'done'
                    ? `ສົ່ງປຣິ້ນຄົບທັງໝົດ ${total} ບິນແລ້ວ • ກົດປຸ່ມສີຂຽວດ້ານລຸ່ມເພື່ອຢືນຢັນ`
                    : liveError || 'ກະລຸນາກວດສອບການເຊື່ອມຕໍ່ເຄື່ອງປຣິ້ນແລ້ວລອງໃໝ່'}
                </p>
              </div>

              {/* Body: Progress Bar + Bill List + Action Buttons */}
              <div className="px-5 pb-5 space-y-4">
                {/* Animated Progress Bar */}
                {printJob.phase !== 'error' && (
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between text-[11px] font-extrabold">
                      <span
                        className={
                          printJob.phase === 'done'
                            ? 'text-emerald-600 dark:text-emerald-400'
                            : 'text-blue-600 dark:text-blue-400'
                        }
                      >
                        {printJob.phase === 'done' ? 'ສຳເລັດ 100%' : 'ກຳລັງດຳເນີນການ'}
                      </span>
                      <span className="font-mono tabular-nums text-slate-500 dark:text-slate-400">
                        {progressPct}%
                      </span>
                    </div>
                    <div className="w-full h-2.5 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                      <div
                        className={`h-full rounded-full transition-all duration-300 ${
                          printJob.phase === 'done'
                            ? 'bg-gradient-to-r from-emerald-500 to-teal-500'
                            : 'bg-gradient-to-r from-blue-600 to-indigo-500'
                        }`}
                        style={{ width: `${progressPct}%` }}
                      />
                    </div>
                  </div>
                )}

                {/* Compact Summary of Bills in this Job */}
                <div className="max-h-36 overflow-y-auto rounded-2xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/70 dark:border-slate-700/60 divide-y divide-slate-200/60 dark:divide-slate-700/50">
                  {printJob.orders.map((o, idx) => {
                    const b = buildBill(o);
                    return (
                      <div
                        key={o.id}
                        className="px-3 py-2 flex items-center justify-between gap-2 text-xs"
                      >
                        <div className="flex items-center gap-1.5 min-w-0">
                          <span className="text-[10.5px] font-mono font-bold text-slate-400 shrink-0">
                            {idx + 1}.
                          </span>
                          <span className="text-[10px] font-mono font-black px-1.5 py-0.5 rounded bg-blue-50 dark:bg-blue-500/15 text-blue-600 dark:text-blue-300 shrink-0">
                            {o.id.slice(-6).toUpperCase()}
                          </span>
                          <span className="font-bold text-slate-800 dark:text-slate-100 truncate">
                            {b.recipientName}
                          </span>
                        </div>
                        <span className="font-mono font-extrabold text-[11px] text-slate-600 dark:text-slate-300 shrink-0">
                          {fmtKip(b.remaining)}₭
                        </span>
                      </div>
                    );
                  })}
                </div>

                {/* Actions */}
                {printJob.phase === 'printing' ? (
                  <div className="flex items-center justify-center gap-2 py-2 text-xs font-bold text-slate-400">
                    <Loader2 className="w-4 h-4 animate-spin text-blue-500" />
                    <span>ກະລຸນາລໍຖ້າຈົນປຣິ້ນຄົບທຸກໃບ...</span>
                  </div>
                ) : printJob.phase === 'done' ? (
                  <div className="space-y-2">
                    <button
                      type="button"
                      disabled={confirmingPrintDone}
                      onClick={() => void handleConfirmPrintJobDone()}
                      className="w-full h-12 rounded-2xl bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-700 hover:to-teal-700 text-white text-sm font-black shadow-lg shadow-emerald-500/25 inline-flex items-center justify-center gap-2 cursor-pointer active:scale-[0.98] disabled:opacity-60 transition-all"
                    >
                      {confirmingPrintDone ? (
                        <Loader2 className="w-5 h-5 animate-spin" />
                      ) : (
                        <CheckCircle2 className="w-5 h-5" />
                      )}
                      <span>
                        {pendingCount > 0
                          ? `ປຣິ້ນບິນສຳເລັດແລ້ວ (${pendingCount} ບິນ)`
                          : 'ສຳເລັດ • ປິດໜ້າຕ່າງ'}
                      </span>
                    </button>

                    <div className="flex items-center gap-2">
                      {printJob.viaBluetooth && btPrinter.connected && btPrinter.prefs.continuousNoFeed && (
                        <button
                          type="button"
                          disabled={btPrinter.printing || confirmingPrintDone}
                          onClick={() => void feedPaperViaBluetooth(6)}
                          className="flex-1 h-9 rounded-xl bg-amber-500 hover:bg-amber-600 text-white text-xs font-extrabold inline-flex items-center justify-center gap-1.5 cursor-pointer active:scale-95 disabled:opacity-50"
                        >
                          <Scissors className="w-3.5 h-3.5" />
                          <span>ເລື່ອນເຈ້ຍຈີກ</span>
                        </button>
                      )}
                      <button
                        type="button"
                        disabled={confirmingPrintDone}
                        onClick={() => void handlePrintBills(printJob.orders)}
                        className="flex-1 h-9 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer active:scale-95 disabled:opacity-50"
                      >
                        <RotateCcw className="w-3.5 h-3.5" />
                        <span>ປຣິ້ນອີກຄັ້ງ</span>
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setPrintJob(null)}
                      className="flex-1 h-10 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-xs font-bold cursor-pointer active:scale-95"
                    >
                      ປິດ
                    </button>
                    <button
                      type="button"
                      onClick={() => void handlePrintBills(printJob.orders)}
                      className="flex-1 h-10 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-extrabold inline-flex items-center justify-center gap-1.5 shadow-xs cursor-pointer active:scale-95"
                    >
                      <RotateCcw className="w-4 h-4" />
                      <span>ລອງປຣິ້ນໃໝ່</span>
                    </button>
                  </div>
                )}
              </div>
            </motion.div>
          </div>
        );
      })()}

      {/* ── Pre-Print Warning Modal when bills have unverified customer deposit claims ── */}
      {pendingPrintWithClaims && (() => {
        const unverifiedList = pendingPrintWithClaims.filter((o) =>
          Boolean(parseDepositClaim(o.notes))
        );
        return (
          <BaseModal
            isOpen
            onClose={() => setPendingPrintWithClaims(null)}
            title={
              <div className="flex items-center gap-2 text-orange-700 dark:text-orange-300">
                <AlertTriangle className="w-5 h-5 text-orange-500 shrink-0" />
                <span className="font-black text-base">ມີຍອດແຈ້ງມັດຈຳຍັງບໍ່ໄດ້ກວດ!</span>
              </div>
            }
            maxWidth="max-w-sm"
            width="w-full"
            bodyClassName="p-4 sm:p-5 bg-white dark:bg-slate-900 space-y-3"
          >
            <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 leading-relaxed font-semibold">
              ພົບ <strong className="text-orange-600 dark:text-orange-400">{unverifiedList.length} ບິນ</strong> ທີ່ລູກຄ້າແຈ້ງໂອນມັດຈຳເຂົ້າມາ ແຕ່ທາງຮ້ານຍັງບໍ່ໄດ້ກົດຢືນຢັນຫັກຍອດ COD:
            </p>
            <div className="space-y-1.5 max-h-40 overflow-y-auto">
              {unverifiedList.map((o) => {
                const claim = parseDepositClaim(o.notes);
                return (
                  <div
                    key={o.id}
                    className="px-3 py-2 rounded-xl bg-orange-50 dark:bg-orange-950/35 border border-orange-200 dark:border-orange-500/35 flex items-center justify-between gap-2 text-xs"
                  >
                    <span className="font-bold text-slate-800 dark:text-white truncate">
                      {cleanField(o.customer_name) || 'ລູກຄ້າ'}
                    </span>
                    <span className="font-mono font-black text-orange-700 dark:text-orange-300 shrink-0">
                      ແຈ້ງ {fmtKip(claim?.amount || 0)} ₭
                    </span>
                  </div>
                );
              })}
            </div>
            <div className="flex items-center gap-2 pt-1">
              <button
                type="button"
                onClick={() => setPendingPrintWithClaims(null)}
                className="flex-1 h-10 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-extrabold cursor-pointer active:scale-95"
              >
                ກັບໄປກວດກ່ອນ
              </button>
              <button
                type="button"
                onClick={() => {
                  const targets = pendingPrintWithClaims;
                  setPendingPrintWithClaims(null);
                  void handlePrintBills(targets, true);
                }}
                className="flex-1 h-10 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-xs font-bold cursor-pointer active:scale-95"
              >
                ປຣິ້ນຕາມຍອດເດີມ
              </button>
            </div>
          </BaseModal>
        );
      })()}
    </div>
  );
}
