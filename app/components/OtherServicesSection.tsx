'use client';

import React, { useState, useEffect, useMemo, useRef } from 'react';
import { motion } from 'framer-motion';
import { ServiceCard, ServiceGrid, type ServiceTone } from './ServiceCard';
import type { ServiceIconName } from './ServiceIcon';
import {
  Banknote,
  ReceiptText,
  Headset,
  Search,
  CheckCircle2,
  Copy,
  Check,
  Loader2,
  Plus,
  Trash2,
  UploadCloud,
  AlertTriangle,
  ArrowUpRight,
  X,
  Lock,
  MessageSquareReply,
  Store,
  Printer,
  Truck,
  MapPin,
  Phone,
} from 'lucide-react';
import { supabase } from '@/app/lib/supabase';
import { fetchAllOrders } from '@/app/lib/orderFetch';
import { filterOrdersForCurrentShop, getCurrentShopSlug, isNamfonAlias } from '@/app/lib/shopFilter';
import { uploadImageDirect, deleteImageByUrl } from '@/app/lib/uploadImage';
import { formatPhoneWithZero } from '@/app/lib/phoneUtils';
import { parseOrderAgentMeta } from '@/app/lib/agentUtils';
import { parseOrderDiscount, computeDiscountAmount } from '@/app/lib/discountUtils';
import {
  TransportPhones,
  getLocalTransportPhones,
  saveLocalTransportPhones,
  resolveSenderPhoneForTransport,
} from '@/app/lib/transportPhones';
import { BaseModal } from '@/app/components/BaseModal';
import { ImageGalleryModal, GalleryImage } from '@/app/components/ImageGalleryModal';
import type { StaffPermissions } from '@/app/lib/authUtils';
import { OWNER_FULL_PERMISSIONS } from '@/app/lib/staffUtils';
import BluetoothPrinterBar, { useBluetoothPrinter } from '@/app/components/BluetoothPrinterBar';
import { printBillsViaBluetooth, printBillsViaBrowser } from '@/app/lib/bluetoothPrinter';

interface OtherServicesSectionProps {
  onNavigate: (tab: string, search?: string) => void;
  onDataUpdated?: () => void;
  refreshKey?: number;
  agentPendingTasks?: number;
  permissions?: StaffPermissions;
  showChatCard?: boolean;
  chatComingSoon?: boolean;
  unreadChatCount?: number;
  fbChatError?: boolean;
}

type ActiveModalType = null | 'cod' | 'bills' | 'issues';

interface SimpleOrder {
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
  items?: Array<{ name?: string; price?: number; qty?: number }>;
  notes?: string;
  created_at?: string;
  status_updated_at?: string;
}

interface IssueTicket {
  noteId: string;
  titleKey: string;
  shopSlug: string;
  shopName: string;
  category: string;
  priority: 'normal' | 'urgent';
  orderRef: string;
  customerPhone: string;
  description: string;
  imageUrl?: string;
  status: 'open' | 'resolved';
  adminReply?: string;
  createdAt: string;
  resolvedAt?: string;
}

const ISSUE_CATEGORIES = [
  'ສິນຄ້າຜິດ / ເສຍຫາຍ',
  'ພັດສະດຸຊ້າ / ຕົກຄ້າງ',
  'ບັນຫາ COD / ຍອດເງິນ',
  'ບັນຫາການຂົນສົ່ງ',
  'ບັນຫາລະບົບແອັບ',
  'ອື່ນໆ',
];

function fmtKip(val: number) {
  return Math.round(val || 0).toLocaleString('en-US');
}

function getOrderTotal(o: SimpleOrder): number {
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

function getOrderDeposit(o: SimpleOrder): number {
  return Number(o.deposit) || Number(o.transfer_amount) || 0;
}

function getOrderRemaining(o: SimpleOrder): number {
  const total = getOrderTotal(o);
  const deposit = getOrderDeposit(o);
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

function getOrderPhone(o: SimpleOrder): string {
  return (o.customer_phone || o.phone || '').trim();
}

function cleanShippingField(val?: string | null): string {
  if (!val) return '';
  const trimmed = String(val).trim();
  if (!trimmed || trimmed === '-' || trimmed === '—' || trimmed === '--' || trimmed === 'ບໍ່ມີ') {
    return '';
  }
  return trimmed;
}

function normalizeTransportName(raw?: string | null): string {
  const cleaned = cleanShippingField(raw);
  if (!cleaned) return '';
  const upper = cleaned.toUpperCase();
  if (upper.includes('ANOUSITH') || cleaned.includes('ອານຸສິດ')) return 'ອານຸສິດ';
  if (upper.includes('HAL') || cleaned.includes('ຮຸ່ງອາລຸນ')) return 'ຮຸ່ງອາລຸນ';
  return cleaned;
}

function isOrderShippingComplete(o: SimpleOrder): boolean {
  if (!o || o.status === 'ຍົກເລີກອໍເດີ') return false;
  const transport = cleanShippingField(o.transport || o.shipping_company);
  const village = cleanShippingField(o.village);
  const district = cleanShippingField(o.district);
  const province = cleanShippingField(o.province);
  const phone = cleanShippingField(o.customer_phone) || cleanShippingField(o.phone);
  return Boolean(transport && village && district && province && phone);
}

const PRINTED_BILL_STATUSES = new Set([
  'ສົ່ງບິນແລ້ວ',
  'ສົ່ງເຄື່ອງແລ້ວ',
  'ສົ່ງເຄື່ອງໃຫ້ລູກຄ້າແລ້ວ',
  'ໄດ້ຮັບເງິນແລ້ວ',
  'ປິດບິນແລ້ວ',
]);

function extractSlugFromTicketTitle(title: string): string {
  const m = String(title || '').match(/^___ISSUE_TICKET_(.+)_\d+$/);
  return m && m[1] ? m[1] : 'unknown';
}

export default function OtherServicesSection({
  onNavigate,
  onDataUpdated,
  refreshKey = 0,
  agentPendingTasks = 0,
  permissions,
  showChatCard = false,
  chatComingSoon = false,
  unreadChatCount = 0,
  fbChatError = false,
}: OtherServicesSectionProps) {
  const perms = permissions || OWNER_FULL_PERMISSIONS;
  const [activeModal, setActiveModal] = useState<ActiveModalType>(null);
  const [orders, setOrders] = useState<SimpleOrder[]>([]);
  const [tickets, setTickets] = useState<IssueTicket[]>([]);
  const [loadingData, setLoadingData] = useState(false);

  // Shared modal UI states
  const [searchTerm, setSearchTerm] = useState('');
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [updatingId, setUpdatingId] = useState<string | null>(null);

  // COD & Bills filters
  const [codFilter, setCodFilter] = useState<'pending' | 'collected' | 'all'>('pending');
  const [billFilter, setBillFilter] = useState<'pending' | 'sent' | 'all'>('pending');
  const [billTransportFilter, setBillTransportFilter] = useState<'all' | 'ອານຸສິດ' | 'ຮຸ່ງອາລຸນ'>('all');
  const [shopPhone, setShopPhone] = useState<string>('');
  const [transportPhones, setTransportPhones] = useState<TransportPhones>(() => getLocalTransportPhones());
  const btPrinter = useBluetoothPrinter();

  // Issue ticket form states
  const [issueTab, setIssueTab] = useState<'list' | 'create'>('list');
  const [issueFilter, setIssueFilter] = useState<'open' | 'resolved' | 'all'>('open');
  const [issueCategory, setIssueCategory] = useState(ISSUE_CATEGORIES[0]);
  const [issuePriority, setIssuePriority] = useState<'normal' | 'urgent'>('normal');
  const [issueOrderRef, setIssueOrderRef] = useState('');
  const [issuePhone, setIssuePhone] = useState('');
  const [issueDesc, setIssueDesc] = useState('');
  const [issueImageUrl, setIssueImageUrl] = useState('');
  const [uploadingIssueImg, setUploadingIssueImg] = useState(false);
  const [submittingIssue, setSubmittingIssue] = useState(false);
  const [adminReplyDrafts, setAdminReplyDrafts] = useState<Record<string, string>>({});
  const [galleryImages, setGalleryImages] = useState<GalleryImage[]>([]);
  const issueFileRef = useRef<HTMLInputElement>(null);

  const shopSlug = useMemo(() => {
    if (typeof window === 'undefined') return 'namfon';
    const raw = (getCurrentShopSlug() || 'namfon').toLowerCase();
    return isNamfonAlias(raw) ? 'namfon' : raw;
  }, [activeModal, refreshKey]);

  const currentShopName = useMemo(() => {
    if (typeof window === 'undefined') return 'PreOrder';
    return localStorage.getItem('shopName') || (shopSlug === 'namfon' ? 'ຮ້ານ ນໍ້າຝົນ' : `@${shopSlug}`);
  }, [activeModal, refreshKey, shopSlug]);

  // Strict role check: ONLY when logged into the Primary Admin account (namfon)
  const isPrimaryAdminView = isNamfonAlias(shopSlug);
  const ticketPrefix = `___ISSUE_TICKET_${shopSlug}_`;

  const loadAllServiceData = async () => {
    setLoadingData(true);
    try {
      // Super Admin sees ALL shops' issue tickets; Sub-Shops see ONLY their own shop's tickets
      const ticketLikePattern = isPrimaryAdminView ? '___ISSUE_TICKET_%' : `${ticketPrefix}%`;

      const settingKey = isPrimaryAdminView ? '___SYSTEM_SETTINGS___' : `___SYSTEM_SETTINGS_${shopSlug}___`;

      const [allOrdersRes, issueNotesRes, settingsNoteRes] = await Promise.all([
        fetchAllOrders({ cacheTtlMs: 45_000 }),
        supabase
          .from('notes')
          .select('id, title, content, created_at')
          .like('title', ticketLikePattern)
          .order('created_at', { ascending: false }),
        supabase
          .from('notes')
          .select('content')
          .eq('title', settingKey)
          .maybeSingle(),
      ]);

      const shopOrders = filterOrdersForCurrentShop(allOrdersRes.data || []) as SimpleOrder[];
      setOrders(shopOrders);

      // Hydrate shopPhone & per-transport sender phones (prefer authoritative session phone over stale notes)
      const isPrimaryAdminDigits = (p?: string | null) => {
        const d = String(p || '').replace(/\D/g, '');
        return d === '2055796816' || d === '02055796816' || d === '8562055796816';
      };
      let sessionPhone = '';
      if (typeof window !== 'undefined') {
        try {
          const sess = JSON.parse(localStorage.getItem('admin_phone_session') || 'null');
          const rawSessPhone = sess?.isStaff ? (sess?.ownerPhone || '') : (sess?.phone || '');
          if (rawSessPhone && (isPrimaryAdminView || !isPrimaryAdminDigits(rawSessPhone))) {
            sessionPhone = formatPhoneWithZero(String(rawSessPhone));
          }
        } catch {}
      }
      let resolvedPhone = sessionPhone;
      if (!resolvedPhone && typeof window !== 'undefined') {
        const lp = localStorage.getItem('shopPhone') || '';
        if (lp && (isPrimaryAdminView || !isPrimaryAdminDigits(lp))) {
          resolvedPhone = formatPhoneWithZero(lp);
        } else if (isPrimaryAdminView) {
          resolvedPhone = '020 5579 6816';
        }
      }
      let resolvedTp = getLocalTransportPhones(shopSlug);
      if (settingsNoteRes.data?.content) {
        try {
          const sObj = JSON.parse(settingsNoteRes.data.content);
          if (!sessionPhone && sObj?.shopPhone && (isPrimaryAdminView || !isPrimaryAdminDigits(sObj.shopPhone))) {
            resolvedPhone = formatPhoneWithZero(sObj.shopPhone);
          }
          if (sObj?.transportPhones && typeof sObj.transportPhones === 'object') {
            resolvedTp = {
              anousith: typeof sObj.transportPhones.anousith === 'string' ? sObj.transportPhones.anousith.trim() : '',
              hal: typeof sObj.transportPhones.hal === 'string' ? sObj.transportPhones.hal.trim() : '',
            };
            saveLocalTransportPhones(resolvedTp, shopSlug);
          }
        } catch {}
      }
      setShopPhone(resolvedPhone || (isPrimaryAdminView ? '020 5579 6816' : ''));
      setTransportPhones(resolvedTp);

      const parsedTickets: IssueTicket[] = [];
      for (const row of issueNotesRes.data || []) {
        if (!row?.content) continue;
        try {
          const obj = JSON.parse(row.content);
          const inferredSlug = obj.shopSlug || extractSlugFromTicketTitle(String(row.title));
          parsedTickets.push({
            noteId: String(row.id),
            titleKey: String(row.title),
            shopSlug: inferredSlug,
            shopName: obj.shopName || (inferredSlug === 'namfon' ? 'ຮ້ານ ນໍ້າຝົນ' : `@${inferredSlug}`),
            category: obj.category || ISSUE_CATEGORIES[0],
            priority: obj.priority === 'urgent' ? 'urgent' : 'normal',
            orderRef: obj.orderRef || '',
            customerPhone: obj.customerPhone || '',
            description: obj.description || '',
            imageUrl: obj.imageUrl || '',
            status: obj.status === 'resolved' ? 'resolved' : 'open',
            adminReply: obj.adminReply || '',
            createdAt: obj.createdAt || row.created_at || new Date().toISOString(),
            resolvedAt: obj.resolvedAt,
          });
        } catch {}
      }
      setTickets(parsedTickets);
    } catch {
      // silent fail
    } finally {
      setLoadingData(false);
    }
  };

  useEffect(() => {
    loadAllServiceData();
  }, [refreshKey, shopSlug]);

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
    let localTimer: ReturnType<typeof setTimeout> | null = null;
    const onLocalOrderUpdated = () => {
      if (localTimer) clearTimeout(localTimer);
      localTimer = setTimeout(() => {
        localTimer = null;
        loadAllServiceData();
      }, 220);
    };
    const onShopProfileUpdated = (ev: Event) => {
      const detail = (ev as CustomEvent<{ shopSlug?: string; phone?: string; shopPhone?: string }>).detail;
      if (!detail) return;
      if (detail.shopSlug && detail.shopSlug.toLowerCase() !== shopSlug) return;
      const nextPhoneRaw = detail.shopPhone || detail.phone || '';
      if (nextPhoneRaw) {
        const d = nextPhoneRaw.replace(/\D/g, '');
        if (isPrimaryAdminView || (d !== '2055796816' && d !== '02055796816' && d !== '8562055796816')) {
          setShopPhone(formatPhoneWithZero(nextPhoneRaw));
        }
      }
    };
    window.addEventListener('transportPhonesUpdated', onTpUpdated);
    window.addEventListener('shop_profile_updated', onShopProfileUpdated);
    window.addEventListener('local_order_updated', onLocalOrderUpdated);
    return () => {
      if (localTimer) clearTimeout(localTimer);
      window.removeEventListener('transportPhonesUpdated', onTpUpdated);
      window.removeEventListener('shop_profile_updated', onShopProfileUpdated);
      window.removeEventListener('local_order_updated', onLocalOrderUpdated);
    };
  }, [shopSlug]);

  const pendingCodOrders = useMemo(() => {
    return orders.filter((o) => {
      if ((o.status || '').trim() !== 'ສົ່ງບິນແລ້ວ') return false;
      if (o.payment_method === 'ຈ່າຍແລ້ວ') return false;
      return getOrderRemaining(o) > 0;
    });
  }, [orders]);
  const collectedCodOrders = useMemo(() => {
    return orders.filter((o) => {
      const st = (o.status || '').trim();
      if (st === 'ໄດ້ຮັບເງິນແລ້ວ') return true;
      return st === 'ສົ່ງບິນແລ້ວ' && (o.payment_method === 'ຈ່າຍແລ້ວ' || getOrderRemaining(o) === 0);
    });
  }, [orders]);
  const codOrders = useMemo(
    () => [...pendingCodOrders, ...collectedCodOrders],
    [pendingCodOrders, collectedCodOrders]
  );
  const pendingCodTotal = useMemo(
    () => pendingCodOrders.reduce((sum, o) => sum + getOrderRemaining(o), 0),
    [pendingCodOrders]
  );
  const collectedCodTotal = useMemo(
    () => collectedCodOrders.reduce((sum, o) => sum + getOrderTotal(o), 0),
    [collectedCodOrders]
  );

  const pendingBillOrders = useMemo(() => {
    return orders
      .filter((o) => (o.status || '').trim() === 'ກຽມສົ່ງເຄື່ອງ')
      .sort((a, b) => {
        const ta = new Date(a.status_updated_at || a.created_at || 0).getTime();
        const tb = new Date(b.status_updated_at || b.created_at || 0).getTime();
        return tb - ta;
      });
  }, [orders]);

  const sentBillOrders = useMemo(() => {
    return orders
      .filter((o) => PRINTED_BILL_STATUSES.has((o.status || '').trim()) && isOrderShippingComplete(o))
      .sort((a, b) => {
        const ta = new Date(a.status_updated_at || a.created_at || 0).getTime();
        const tb = new Date(b.status_updated_at || b.created_at || 0).getTime();
        return tb - ta;
      });
  }, [orders]);

  const completeBillOrders = useMemo(() => {
    return [...pendingBillOrders, ...sentBillOrders].sort((a, b) => {
      const ta = new Date(a.status_updated_at || a.created_at || 0).getTime();
      const tb = new Date(b.status_updated_at || b.created_at || 0).getTime();
      return tb - ta;
    });
  }, [pendingBillOrders, sentBillOrders]);

  const buildShippingBillData = (order: SimpleOrder) => {
    const divider = '-----------------------------';
    const orderAgentMeta = parseOrderAgentMeta(order.notes);
    const isShipAsAgent = Boolean(orderAgentMeta?.shipAsAgent);
    const displayShopName =
      !currentShopName || currentShopName === 'PreOrder' || (isPrimaryAdminView && currentShopName === 'ຮ້ານນ້ຳຝົນ')
        ? isPrimaryAdminView
          ? 'ຮ້ານ ນໍ້າຝົນ'
          : currentShopName || 'ຮ້ານຄ້າ'
        : currentShopName;

    const senderName = isShipAsAgent
      ? orderAgentMeta?.senderName || orderAgentMeta?.agentName || displayShopName
      : displayShopName;

    const transportPrint = normalizeTransportName(order.transport || order.shipping_company);
    const fallbackPhone = shopPhone || (isPrimaryAdminView ? '020 5579 6816' : '');
    const resolvedShopPhone = resolveSenderPhoneForTransport(transportPrint, transportPhones, fallbackPhone);
    const senderPhone = formatPhoneWithZero(
      isShipAsAgent && orderAgentMeta?.senderPhone ? orderAgentMeta.senderPhone : resolvedShopPhone
    );

    const recipientName = (order.customer_name || 'ລູກຄ້າ').trim();
    const recipientPhone = formatPhoneWithZero(getOrderPhone(order));
    const village = cleanShippingField(order.village);
    const district = cleanShippingField(order.district);
    const provinceRaw = cleanShippingField(order.province);
    const provincePrint = provinceRaw === 'ນະຄອນຫຼວງວຽງຈັນ' ? 'ນະຄອນຫຼວງ' : provinceRaw;
    const branchName = cleanShippingField(order.branch) || village;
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
  };

  const handlePrintShippingBills = async (targetOrders: SimpleOrder[]) => {
    if (!targetOrders.length || typeof window === 'undefined') return;
    const bills = targetOrders.map((order) => buildShippingBillData(order));
    if (btPrinter.connected) {
      await printBillsViaBluetooth(bills);
      return;
    }
    printBillsViaBrowser(bills, btPrinter.prefs.paperWidthMm);
  };
  const openTicketsCount = useMemo(
    () => tickets.filter((t) => t.status === 'open').length,
    [tickets]
  );

  const handleCopyText = (text: string, id: string) => {
    if (!text) return;
    navigator.clipboard.writeText(text).catch(() => {});
    setCopiedId(id);
    setTimeout(() => setCopiedId(null), 1800);
  };

  const handleConfirmCodPaid = async (order: SimpleOrder) => {
    setUpdatingId(order.id);
    try {
      const { error } = await supabase
        .from('orders')
        .update({ status: 'ໄດ້ຮັບເງິນແລ້ວ', payment_method: 'ຈ່າຍແລ້ວ' })
        .eq('id', order.id);
      if (!error) {
        setOrders((prev) =>
          prev.map((o) =>
            o.id === order.id ? { ...o, status: 'ໄດ້ຮັບເງິນແລ້ວ', payment_method: 'ຈ່າຍແລ້ວ' } : o
          )
        );
        onDataUpdated?.();
      }
    } finally {
      setUpdatingId(null);
    }
  };

  const handleMarkBillSent = async (order: SimpleOrder) => {
    setUpdatingId(order.id);
    try {
      const { error } = await supabase
        .from('orders')
        .update({ status: 'ສົ່ງເຄື່ອງແລ້ວ' })
        .eq('id', order.id);
      if (!error) {
        setOrders((prev) =>
          prev.map((o) => (o.id === order.id ? { ...o, status: 'ສົ່ງເຄື່ອງແລ້ວ' } : o))
        );
        onDataUpdated?.();
      }
    } finally {
      setUpdatingId(null);
    }
  };

  const handleIssueImageUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingIssueImg(true);
    const prevUrl = issueImageUrl;
    try {
      const url = await uploadImageDirect(file);
      if (url) {
        setIssueImageUrl(url);
        if (prevUrl && prevUrl !== url) {
          void deleteImageByUrl(prevUrl);
        }
      }
    } catch (err) {
      console.error('Service issue image upload failed:', err);
    } finally {
      setUploadingIssueImg(false);
      if (issueFileRef.current) issueFileRef.current.value = '';
    }
  };

  const handleCreateIssueTicket = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!issueDesc.trim()) return;
    setSubmittingIssue(true);
    try {
      const createdAt = new Date().toISOString();
      const titleKey = `${ticketPrefix}${Date.now()}`;
      const payload = {
        shopSlug,
        shopName: currentShopName,
        category: issueCategory,
        priority: issuePriority,
        orderRef: issueOrderRef.trim(),
        customerPhone: issuePhone.trim(),
        description: issueDesc.trim(),
        imageUrl: issueImageUrl || '',
        status: 'open',
        adminReply: '',
        createdAt,
      };
      const { data, error } = await supabase
        .from('notes')
        .insert([{ title: titleKey, content: JSON.stringify(payload) }])
        .select('id, title, content, created_at')
        .single();

      if (!error && data) {
        setTickets((prev) => [
          {
            noteId: String(data.id),
            titleKey,
            ...payload,
            priority: issuePriority,
            status: 'open',
          },
          ...prev,
        ]);
        setIssueOrderRef('');
        setIssuePhone('');
        setIssueDesc('');
        setIssueImageUrl('');
        setIssuePriority('normal');
        setIssueTab('list');
        setIssueFilter('open');
      }
    } finally {
      setSubmittingIssue(false);
    }
  };

  // STRICTLY Super Admin ONLY: Resolve / Re-open / Reply to tickets
  const handleAdminUpdateTicket = async (
    ticket: IssueTicket,
    nextStatus: 'open' | 'resolved',
    replyOverride?: string
  ) => {
    if (!isPrimaryAdminView) return;
    setUpdatingId(ticket.noteId);
    const finalReply =
      replyOverride !== undefined
        ? replyOverride.trim()
        : (adminReplyDrafts[ticket.noteId] ?? ticket.adminReply ?? '').trim();

    const nextPayload = {
      shopSlug: ticket.shopSlug,
      shopName: ticket.shopName,
      category: ticket.category,
      priority: ticket.priority,
      orderRef: ticket.orderRef,
      customerPhone: ticket.customerPhone,
      description: ticket.description,
      imageUrl: ticket.imageUrl || '',
      status: nextStatus,
      adminReply: finalReply,
      createdAt: ticket.createdAt,
      resolvedAt: nextStatus === 'resolved' ? new Date().toISOString() : undefined,
    };
    try {
      const { error } = await supabase
        .from('notes')
        .update({ content: JSON.stringify(nextPayload) })
        .eq('id', ticket.noteId);
      if (!error) {
        setTickets((prev) =>
          prev.map((t) =>
            t.noteId === ticket.noteId
              ? {
                  ...t,
                  status: nextStatus,
                  adminReply: finalReply,
                  resolvedAt: nextPayload.resolvedAt,
                }
              : t
          )
        );
      }
    } finally {
      setUpdatingId(null);
    }
  };

  const handleDeleteTicket = async (ticket: IssueTicket) => {
    // Sub-shops can only retract their own ticket while it is still open; Super Admin can delete any
    if (!isPrimaryAdminView && (ticket.shopSlug !== shopSlug || ticket.status === 'resolved')) {
      return;
    }
    setUpdatingId(ticket.noteId);
    try {
      if (ticket.imageUrl) {
        void deleteImageByUrl(ticket.imageUrl);
      }
      await supabase.from('notes').delete().eq('id', ticket.noteId);
      setTickets((prev) => prev.filter((t) => t.noteId !== ticket.noteId));
    } finally {
      setUpdatingId(null);
    }
  };

  const openModal = (type: ActiveModalType) => {
    setSearchTerm('');
    setBillTransportFilter('all');
    if (type === 'bills') setBillFilter('pending');
    setIssueTab('list');
    setActiveModal(type);
    loadAllServiceData();
  };

  const filteredCodList = useMemo(() => {
    const base =
      codFilter === 'pending'
        ? pendingCodOrders
        : codFilter === 'collected'
        ? collectedCodOrders
        : codOrders;
    const q = searchTerm.trim().toLowerCase();
    if (!q) return base.slice(0, 60);
    return base
      .filter((o) => {
        const hay = `${o.customer_name || ''} ${getOrderPhone(o)} ${o.id} ${o.transport || o.shipping_company || ''}`.toLowerCase();
        return hay.includes(q);
      })
      .slice(0, 60);
  }, [codFilter, pendingCodOrders, collectedCodOrders, codOrders, searchTerm]);

  const baseBillsByTab = useMemo(() => {
    return billFilter === 'pending'
      ? pendingBillOrders
      : billFilter === 'sent'
      ? sentBillOrders
      : completeBillOrders;
  }, [billFilter, pendingBillOrders, sentBillOrders, completeBillOrders]);

  const billTransportCounts = useMemo(() => {
    let anousith = 0;
    let hal = 0;
    for (const o of baseBillsByTab) {
      const t = normalizeTransportName(o.transport || o.shipping_company);
      if (t === 'ອານຸສິດ') anousith++;
      else if (t === 'ຮຸ່ງອາລຸນ') hal++;
    }
    return { anousith, hal };
  }, [baseBillsByTab]);

  const filteredBillsList = useMemo(() => {
    let list = baseBillsByTab;
    if (billTransportFilter !== 'all') {
      list = list.filter((o) => normalizeTransportName(o.transport || o.shipping_company) === billTransportFilter);
    }
    const q = searchTerm.trim().toLowerCase();
    if (!q) return list.slice(0, 100);
    return list
      .filter((o) => {
        const hay = `${o.customer_name || ''} ${getOrderPhone(o)} ${o.id} ${o.village || ''} ${o.district || ''} ${o.province || ''} ${o.transport || ''}`.toLowerCase();
        return hay.includes(q);
      })
      .slice(0, 100);
  }, [baseBillsByTab, billTransportFilter, searchTerm]);

  const filteredTickets = useMemo(() => {
    return tickets.filter((t) => (issueFilter === 'all' ? true : t.status === issueFilter));
  }, [tickets, issueFilter]);

  const OTHER_SERVICES: Array<{
    id: ServiceIconName;
    label: string;
    badge: number;
    tone: ServiceTone;
    comingSoon?: boolean;
    warningBadge?: boolean;
    warningTitle?: string;
    onClick: () => void;
  }> = [
    {
      id: 'cod' as const,
      label: 'ຈັດການ COD',
      badge: pendingCodOrders.length,
      tone: 'amber' as const,
      onClick: () => onNavigate('cod'),
    },
    ...(showChatCard
      ? [
          {
            id: 'chat' as const,
            label: 'ຫ້ອງແຊັດ',
            badge: chatComingSoon ? 0 : unreadChatCount,
            tone: 'emerald' as const,
            comingSoon: chatComingSoon,
            warningBadge: !chatComingSoon && unreadChatCount === 0 && fbChatError,
            warningTitle: 'Facebook Token ໝົດອາຍຸ',
            onClick: () => onNavigate('chat'),
          },
        ]
      : []),
    {
      id: 'issues' as const,
      label: 'ແຈ້ງບັນຫາ',
      badge: openTicketsCount,
      tone: 'red' as const,
      onClick: () => onNavigate('issues'),
    },
    ...(perms.canManageAgents
      ? [
          {
            id: 'agent' as const,
            label: 'ຕົວແທນຈຳໜ່າຍ',
            badge: agentPendingTasks,
            tone: 'indigo' as const,
            onClick: () => onNavigate('agent'),
          },
        ]
      : []),
    ...(perms.canViewWallet
      ? [
          {
            id: 'wallet' as const,
            label: 'ກະເປົາເງິນ',
            badge: 0,
            tone: 'violet' as const,
            onClick: () => onNavigate('wallet'),
          },
        ]
      : []),
    {
      id: 'add' as const,
      label: 'ສ້າງອໍເດີ',
      badge: 0,
      tone: 'cyan' as const,
      onClick: () => onNavigate('add'),
    },
  ];

  return (
    <>
      {/* ── Section: ບໍລິການອື່ນໆ (Clean Native 3-col Mobile / 6-col Desktop Grid) ── */}
      <motion.div
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ delay: 0.16 }}
      >
        <ServiceGrid title="ບໍລິການອື່ນໆ">
          {OTHER_SERVICES.map(({ id, ...service }) => (
            <ServiceCard key={id} icon={id} {...service} />
          ))}
        </ServiceGrid>
      </motion.div>

      {/* ═══════════════════════════════════════════════════════════════════════
          MODAL 1: ຈັດການ COD (Cash-on-Delivery Management Hub)
         ═══════════════════════════════════════════════════════════════════════ */}
      <BaseModal
        isOpen={activeModal === 'cod'}
        onClose={() => setActiveModal(null)}
        title="ບໍລິການຈັດການ COD"
        icon={<Banknote className="w-5 h-5 text-emerald-500" />}
        maxWidth="max-w-2xl"
      >
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <div className="p-3.5 rounded-2xl bg-emerald-50/80 dark:bg-emerald-500/15 border border-emerald-200/70 dark:border-emerald-500/25">
              <span className="text-[11px] font-bold text-emerald-700 dark:text-emerald-300 block">
                ຍອດ COD ລໍຖ້າເກັບ ({pendingCodOrders.length} ບິນ)
              </span>
              <span className="text-lg sm:text-xl font-black text-emerald-600 dark:text-emerald-400 tabular-nums mt-1 block">
                ₭ {fmtKip(pendingCodTotal)}
              </span>
            </div>
            <div className="p-3.5 rounded-2xl bg-white dark:bg-slate-800/80 border border-slate-200/80 dark:border-slate-700/80">
              <span className="text-[11px] font-bold text-slate-500 dark:text-slate-400 block">
                ເກັບເງິນແລ້ວ ({collectedCodOrders.length} ບິນ)
              </span>
              <span className="text-lg sm:text-xl font-black text-slate-900 dark:text-white tabular-nums mt-1 block">
                ₭ {fmtKip(collectedCodTotal)}
              </span>
            </div>
          </div>

          <div className="flex flex-col sm:flex-row gap-2">
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                placeholder="ຄົ້ນຫາຊື່ລູກຄ້າ, ເບີໂທ, ຂົນສົ່ງ..."
                className="w-full h-10 pl-10 pr-3 rounded-xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-sm font-medium text-slate-800 dark:text-white outline-none focus:border-emerald-500"
              />
            </div>
            <div className="flex bg-slate-200/70 dark:bg-slate-800 p-1 rounded-xl gap-1 shrink-0">
              {(
                [
                  { id: 'pending', label: `ລໍຖ້າເກັບ (${pendingCodOrders.length})` },
                  { id: 'collected', label: 'ຮັບແລ້ວ' },
                  { id: 'all', label: 'ທັງໝົດ' },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setCodFilter(tab.id)}
                  className={`px-3 h-8 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                    codFilter === tab.id
                      ? 'bg-white dark:bg-emerald-500 text-emerald-700 dark:text-white shadow-xs'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>

          {loadingData ? (
            <div className="py-10 flex items-center justify-center text-slate-400 gap-2 text-sm font-bold">
              <Loader2 className="w-5 h-5 animate-spin text-emerald-500" />
              <span>ກຳລັງໂຫຼດລາຍການ COD...</span>
            </div>
          ) : filteredCodList.length === 0 ? (
            <div className="py-10 text-center text-slate-400 text-sm font-bold">
              ບໍ່ພົບລາຍການ COD ໃນໝວດນີ້
            </div>
          ) : (
            <div className="space-y-2.5 max-h-[48vh] overflow-y-auto pr-0.5">
              {filteredCodList.map((order) => {
                const remaining = getOrderRemaining(order);
                const phone = getOrderPhone(order);
                const transport = order.transport || order.shipping_company || '';
                const isPaid = remaining === 0;
                return (
                  <div
                    key={order.id}
                    className="p-3.5 rounded-2xl bg-white dark:bg-slate-800/80 border border-slate-200/80 dark:border-slate-700/80 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                  >
                    <div className="min-w-0 space-y-1">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="text-sm font-extrabold text-slate-900 dark:text-white truncate">
                          {order.customer_name || 'ລູກຄ້າທົ່ວໄປ'}
                        </span>
                        {phone && (
                          <span className="text-xs font-mono font-bold text-slate-500 dark:text-slate-400">
                            {phone}
                          </span>
                        )}
                        {transport && (
                          <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-sky-50 dark:bg-sky-500/15 text-sky-600 dark:text-sky-300 border border-sky-200/60 dark:border-sky-500/25">
                            🚚 {transport}
                          </span>
                        )}
                      </div>
                      <div className="flex items-center gap-2 flex-wrap text-xs">
                        <span
                          className={`font-black tabular-nums ${
                            isPaid
                              ? 'text-emerald-600 dark:text-emerald-400'
                              : 'text-orange-600 dark:text-orange-400'
                          }`}
                        >
                          {isPaid
                            ? `ຮັບແລ້ວ ₭ ${fmtKip(getOrderTotal(order))}`
                            : `COD ຄ້າງເກັບ ₭ ${fmtKip(remaining)}`}
                        </span>
                        <span className="text-slate-400">•</span>
                        <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                          {order.status || 'ຮັບອໍເດີແລ້ວ'}
                        </span>
                      </div>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      {!isPaid ? (
                        <button
                          type="button"
                          disabled={updatingId === order.id}
                          onClick={() => handleConfirmCodPaid(order)}
                          className="inline-flex items-center gap-1.5 h-9 px-3.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-extrabold shadow-xs cursor-pointer active:scale-95 disabled:opacity-50"
                        >
                          {updatingId === order.id ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          ) : (
                            <CheckCircle2 className="w-3.5 h-3.5" />
                          )}
                          <span>ຢືນຢັນຮັບເງິນແລ້ວ</span>
                        </button>
                      ) : (
                        <span className="inline-flex items-center gap-1 h-8 px-2.5 rounded-lg bg-emerald-50 dark:bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 text-xs font-extrabold border border-emerald-200/70 dark:border-emerald-500/30">
                          <Check className="w-3.5 h-3.5" />
                          ເກັບແລ້ວ
                        </span>
                      )}
                      <button
                        type="button"
                        onClick={() => {
                          setActiveModal(null);
                          onNavigate('list', phone || order.customer_name || order.id.slice(-6));
                        }}
                        className="w-9 h-9 rounded-xl bg-slate-100 dark:bg-slate-700 hover:bg-slate-200 dark:hover:bg-slate-600 text-slate-600 dark:text-slate-200 flex items-center justify-center cursor-pointer"
                        title="ເປີດເບິ່ງໃນລາຍການອໍເດີ"
                      >
                        <ArrowUpRight className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </BaseModal>

      {/* ═══════════════════════════════════════════════════════════════════════
          MODAL 2: ຈັດການໃບບິນ (Ready-to-Print Complete Shipping Bills Hub)
         ═══════════════════════════════════════════════════════════════════════ */}
      <BaseModal
        isOpen={activeModal === 'bills'}
        onClose={() => setActiveModal(null)}
        title="ປຣິ້ນບິນ"
        icon={<ReceiptText className="w-5 h-5 text-blue-600" />}
        maxWidth="max-w-2xl"
      >
        <div className="space-y-3.5">
          {/* Info Banner: Strictly Complete Shipping Info Only */}
          <div className="px-3.5 py-2.5 rounded-xl bg-blue-50/80 dark:bg-blue-500/15 border border-blue-200/70 dark:border-blue-500/25 text-xs font-bold text-blue-800 dark:text-blue-200 flex items-center justify-between gap-2 flex-wrap">
            <span className="flex items-center gap-1.5">
              <CheckCircle2 className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0" />
              <span>ສະແດງສະເພາະອໍເດີສະຖານະ &ldquo;ກຽມສົ່ງເຄື່ອງ&rdquo;</span>
            </span>
            <span className="px-2 py-0.5 rounded-full bg-white/90 dark:bg-blue-900/60 text-blue-700 dark:text-blue-200 text-[11px] font-black tabular-nums">
              ກຽມສົ່ງ {pendingBillOrders.length} ບິນ
            </span>
          </div>

          <BluetoothPrinterBar compact />

          {/* Search & Status Tabs */}
          <div className="flex flex-col sm:flex-row gap-2">
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                placeholder="ຄົ້ນຫາຊື່, ເບີໂທ, ບ້ານ, ແຂວງ ຫຼື ຂົນສົ່ງ..."
                className="w-full h-10 pl-10 pr-3 rounded-xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-sm font-medium text-slate-800 dark:text-white outline-none focus:border-blue-500"
              />
            </div>
            <div className="flex bg-slate-200/70 dark:bg-slate-800 p-1 rounded-xl gap-1 shrink-0">
              {(
                [
                  { id: 'pending', label: `ລໍຖ້າປຣິ້ນ (${pendingBillOrders.length})` },
                  { id: 'sent', label: `ປຣິ້ນແລ້ວ (${sentBillOrders.length})` },
                  { id: 'all', label: `ທັງໝົດ (${completeBillOrders.length})` },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setBillFilter(tab.id)}
                  className={`px-2.5 sm:px-3 h-8 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                    billFilter === tab.id
                      ? 'bg-white dark:bg-blue-600 text-blue-700 dark:text-white shadow-xs'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>

          {/* Transport Filter Pills + Batch Print/Copy Actions */}
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <div className="flex items-center gap-1.5 flex-wrap">
              {(
                [
                  { id: 'all', label: `ທຸກຂົນສົ່ງ (${baseBillsByTab.length})` },
                  { id: 'ອານຸສິດ', label: `ອານຸສິດ (${billTransportCounts.anousith})` },
                  { id: 'ຮຸ່ງອາລຸນ', label: `ຮຸ່ງອາລຸນ (${billTransportCounts.hal})` },
                ] as const
              ).map((tf) => (
                <button
                  key={tf.id}
                  type="button"
                  onClick={() => setBillTransportFilter(tf.id)}
                  className={`h-8 px-3 rounded-full text-[11.5px] font-bold border transition-all cursor-pointer ${
                    billTransportFilter === tf.id
                      ? tf.id === 'ອານຸສິດ'
                        ? 'bg-rose-600 text-white border-rose-600 shadow-xs'
                        : tf.id === 'ຮຸ່ງອາລຸນ'
                        ? 'bg-sky-600 text-white border-sky-600 shadow-xs'
                        : 'bg-slate-800 dark:bg-white text-white dark:text-slate-900 border-slate-800 dark:border-white shadow-xs'
                      : 'bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:border-slate-300'
                  }`}
                >
                  {tf.label}
                </button>
              ))}
            </div>

            {filteredBillsList.length > 0 && (
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    const allText = filteredBillsList
                      .map((o) => buildShippingBillData(o).copyText)
                      .join('\n\n');
                    handleCopyText(allText, 'batch_bills');
                  }}
                  className="inline-flex items-center gap-1.5 h-8 px-3 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-xs font-bold border border-slate-200/80 dark:border-slate-700 cursor-pointer active:scale-95"
                >
                  {copiedId === 'batch_bills' ? (
                    <>
                      <Check className="w-3.5 h-3.5 text-emerald-500" />
                      <span>ຄັດລອກທັງໝົດແລ້ວ</span>
                    </>
                  ) : (
                    <>
                      <Copy className="w-3.5 h-3.5" />
                      <span>ຄັດລອກທັງໝົດ ({filteredBillsList.length})</span>
                    </>
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => handlePrintShippingBills(filteredBillsList)}
                  className="inline-flex items-center gap-1.5 h-8 px-3.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-extrabold shadow-xs cursor-pointer active:scale-95"
                >
                  <Printer className="w-3.5 h-3.5" />
                  <span>ປຣິ້ນທັງໝົດ ({filteredBillsList.length})</span>
                </button>
              </div>
            )}
          </div>

          {loadingData ? (
            <div className="py-10 flex items-center justify-center text-slate-400 gap-2 text-sm font-bold">
              <Loader2 className="w-5 h-5 animate-spin text-blue-500" />
              <span>ກຳລັງໂຫຼດລາຍການໃບບິນ...</span>
            </div>
          ) : filteredBillsList.length === 0 ? (
            <div className="py-10 text-center space-y-1.5">
              <p className="text-slate-500 dark:text-slate-400 text-sm font-bold">
                ບໍ່ພົບອໍເດີທີ່ກອກຂໍ້ມູນຄົບໃນໝວດນີ້
              </p>
              <p className="text-xs text-slate-400 dark:text-slate-500">
                ເມື່ອລູກຄ້າກອກຂົນສົ່ງ, ບ້ານ, ເມືອງ ແລະ ແຂວງຄົບແລ້ວ ລາຍການຈະມາສະແດງທີ່ນີ້ອັດຕະໂນມັດ
              </p>
            </div>
          ) : (
            <div className="space-y-2.5 max-h-[52vh] overflow-y-auto pr-0.5">
              {filteredBillsList.map((order) => {
                const bill = buildShippingBillData(order);
                const isPrinted = PRINTED_BILL_STATUSES.has((order.status || '').trim());
                const isAnousith = bill.transportPrint === 'ອານຸສິດ';
                const isHal = bill.transportPrint === 'ຮຸ່ງອາລຸນ';

                return (
                  <div
                    key={order.id}
                    className="p-3.5 rounded-2xl bg-white dark:bg-slate-800/80 border border-slate-200/80 dark:border-slate-700/80 space-y-2.5 shadow-2xs"
                  >
                    {/* Header: ID + Name + Transport Badge + COD */}
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0 space-y-1">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span className="text-[11px] font-mono font-black px-2 py-0.5 rounded-md bg-blue-50 dark:bg-blue-500/20 text-blue-600 dark:text-blue-300">
                            {order.id.slice(-6).toUpperCase()}
                          </span>
                          <span className="text-sm font-extrabold text-slate-900 dark:text-white truncate">
                            {bill.recipientName}
                          </span>
                          <span
                            className={`inline-flex items-center gap-1 text-[10.5px] font-extrabold px-2 py-0.5 rounded-full border ${
                              isAnousith
                                ? 'bg-rose-50 dark:bg-rose-500/15 text-rose-700 dark:text-rose-300 border-rose-200/80 dark:border-rose-500/30'
                                : isHal
                                ? 'bg-sky-50 dark:bg-sky-500/15 text-sky-700 dark:text-sky-300 border-sky-200/80 dark:border-sky-500/30'
                                : 'bg-slate-100 dark:bg-slate-700 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-600'
                            }`}
                          >
                            <Truck className="w-3 h-3" />
                            <span>{bill.transportPrint}</span>
                          </span>
                          {isPrinted && (
                            <span className="text-[10px] font-extrabold px-2 py-0.5 rounded-full bg-emerald-50 dark:bg-emerald-500/20 text-emerald-600 dark:text-emerald-300 border border-emerald-200/70 dark:border-emerald-500/30">
                              ✅ {order.status}
                            </span>
                          )}
                        </div>

                        {/* Recipient Phone + Address */}
                        <div className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300 flex-wrap">
                          <span className="inline-flex items-center gap-1 font-mono font-bold text-slate-800 dark:text-slate-100">
                            <Phone className="w-3 h-3 text-emerald-500" />
                            {bill.recipientPhone}
                          </span>
                          <span className="text-slate-300 dark:text-slate-600">•</span>
                          <span className="inline-flex items-center gap-1">
                            <MapPin className="w-3 h-3 text-rose-500 shrink-0" />
                            <span>
                              ບ.{bill.village} ມ.{bill.district} ແຂວງ.{bill.provincePrint}
                            </span>
                          </span>
                        </div>

                        {/* Auto Sender Phone + COD */}
                        <div className="flex items-center gap-2 text-[11.5px] flex-wrap pt-0.5">
                          <span className="px-2 py-0.5 rounded-lg bg-slate-100 dark:bg-slate-900/70 text-slate-600 dark:text-slate-300 font-semibold">
                            ຜູ້ຝາກ: <span className="font-mono font-bold text-slate-800 dark:text-white">{bill.senderPhone}</span>
                          </span>
                          <span
                            className={`font-extrabold tabular-nums ${
                              bill.remaining > 0
                                ? 'text-orange-600 dark:text-orange-400'
                                : 'text-emerald-600 dark:text-emerald-400'
                            }`}
                          >
                            COD: {fmtKip(bill.remaining)} ₭
                          </span>
                        </div>
                      </div>
                    </div>

                    {/* Action Buttons: Print Directly / Copy Print Bill / Mark Printed / Open */}
                    <div className="flex items-center gap-1.5 flex-wrap pt-2 border-t border-slate-100 dark:border-slate-700/60">
                      <button
                        type="button"
                        onClick={() => handlePrintShippingBills([order])}
                        className="inline-flex items-center gap-1.5 h-9 px-3.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-extrabold shadow-xs cursor-pointer active:scale-95 transition-all"
                      >
                        <Printer className="w-3.5 h-3.5" />
                        <span>ປຣິ້ນບິນ</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => handleCopyText(bill.copyText, `bill_${order.id}`)}
                        className="inline-flex items-center gap-1.5 h-9 px-3 rounded-xl bg-slate-100 dark:bg-slate-700 hover:bg-blue-50 dark:hover:bg-blue-500/20 text-slate-700 dark:text-slate-200 hover:text-blue-600 dark:hover:text-blue-300 text-xs font-bold cursor-pointer transition-colors"
                      >
                        {copiedId === `bill_${order.id}` ? (
                          <>
                            <Check className="w-3.5 h-3.5 text-emerald-500" />
                            <span>ຄັດລອກແລ້ວ ✅</span>
                          </>
                        ) : (
                          <>
                            <Copy className="w-3.5 h-3.5" />
                            <span>ຄັດລອກປຣິ້ນບິນ</span>
                          </>
                        )}
                      </button>

                      {!isPrinted && (
                        <button
                          type="button"
                          disabled={updatingId === order.id}
                          onClick={() => handleMarkBillSent(order)}
                          className="inline-flex items-center gap-1 h-9 px-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold cursor-pointer active:scale-95 disabled:opacity-50"
                        >
                          {updatingId === order.id ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          ) : (
                            <CheckCircle2 className="w-3.5 h-3.5" />
                          )}
                          <span>ປຣິ້ນ/ສົ່ງແລ້ວ</span>
                        </button>
                      )}

                      <button
                        type="button"
                        onClick={() => {
                          setActiveModal(null);
                          onNavigate('list', getOrderPhone(order) || order.customer_name || order.id.slice(-6));
                        }}
                        className="ml-auto w-9 h-9 rounded-xl bg-slate-100 dark:bg-slate-700 hover:bg-slate-200 dark:hover:bg-slate-600 text-slate-600 dark:text-slate-200 flex items-center justify-center cursor-pointer"
                        title="ເປີດເບິ່ງໃນລາຍການອໍເດີ"
                      >
                        <ArrowUpRight className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </BaseModal>

      {/* ═══════════════════════════════════════════════════════════════════════
          MODAL 3: ຮ້ອງຮຽນບັນຫາ (Role-Separated: Admin Resolves All | Sub-Shop Submits Only)
         ═══════════════════════════════════════════════════════════════════════ */}
      <BaseModal
        isOpen={activeModal === 'issues'}
        onClose={() => setActiveModal(null)}
        title={isPrimaryAdminView ? 'ສູນຮັບແຈ້ງບັນຫາທຸກຮ້ານ (Admin)' : 'ຮ້ອງຮຽນ & ແຈ້ງບັນຫາຫາແອັດມິນ'}
        icon={<Headset className="w-5 h-5 text-rose-500" />}
        maxWidth="max-w-2xl"
        headerRight={
          <button
            type="button"
            onClick={() => setIssueTab((t) => (t === 'list' ? 'create' : 'list'))}
            className="inline-flex items-center gap-1.5 h-9 px-3.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-extrabold shadow-xs cursor-pointer active:scale-95"
          >
            {issueTab === 'list' ? (
              <>
                <Plus className="w-4 h-4" />
                <span>ແຈ້ງບັນຫາໃໝ່</span>
              </>
            ) : (
              <span>ກັບຄືນລາຍການ ({tickets.length})</span>
            )}
          </button>
        }
      >
        {issueTab === 'create' ? (
          <form onSubmit={handleCreateIssueTicket} className="space-y-4">
            <div>
              <label className="text-xs font-extrabold text-slate-600 dark:text-slate-300 mb-2 block">
                ໝວດໝູ່ບັນຫາ
              </label>
              <div className="flex flex-wrap gap-2">
                {ISSUE_CATEGORIES.map((cat) => (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => setIssueCategory(cat)}
                    className={`px-3 py-1.5 rounded-xl text-xs font-bold border transition-all cursor-pointer ${
                      issueCategory === cat
                        ? 'bg-rose-600 text-white border-rose-600 shadow-xs'
                        : 'bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:border-rose-300'
                    }`}
                  >
                    {cat}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="text-xs font-extrabold text-slate-600 dark:text-slate-300 mb-1.5 block">
                  ລະດັບຄວາມດ່ວນ
                </label>
                <div className="grid grid-cols-2 gap-1.5 bg-slate-200/70 dark:bg-slate-800 p-1 rounded-xl">
                  <button
                    type="button"
                    onClick={() => setIssuePriority('normal')}
                    className={`h-8 rounded-lg text-xs font-bold cursor-pointer ${
                      issuePriority === 'normal'
                        ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-xs'
                        : 'text-slate-500'
                    }`}
                  >
                    ປົກກະຕິ
                  </button>
                  <button
                    type="button"
                    onClick={() => setIssuePriority('urgent')}
                    className={`h-8 rounded-lg text-xs font-bold cursor-pointer ${
                      issuePriority === 'urgent'
                        ? 'bg-rose-600 text-white shadow-xs'
                        : 'text-slate-500'
                    }`}
                  >
                    🔥 ດ່ວນ
                  </button>
                </div>
              </div>
              <div>
                <label className="text-xs font-extrabold text-slate-600 dark:text-slate-300 mb-1.5 block">
                  ລະຫັດບິນ / ຊື່ຜູ້ແຈ້ງ
                </label>
                <input
                  type="text"
                  value={issueOrderRef}
                  onChange={(e) => setIssueOrderRef(e.target.value)}
                  placeholder="ເຊັ່ນ: ຕາວັນ / A12B"
                  className="w-full h-10 px-3 rounded-xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-sm text-slate-800 dark:text-white outline-none focus:border-rose-500"
                />
              </div>
              <div>
                <label className="text-xs font-extrabold text-slate-600 dark:text-slate-300 mb-1.5 block">
                  ເບີໂທຕິດຕໍ່
                </label>
                <input
                  type="tel"
                  value={issuePhone}
                  onChange={(e) => setIssuePhone(e.target.value)}
                  placeholder="020 xxxx xxxx"
                  className="w-full h-10 px-3 rounded-xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-sm font-mono text-slate-800 dark:text-white outline-none focus:border-rose-500"
                />
              </div>
            </div>

            <div>
              <label className="text-xs font-extrabold text-slate-600 dark:text-slate-300 mb-1.5 block">
                ລາຍລະອຽດບັນຫາ *
              </label>
              <textarea
                rows={3}
                required
                value={issueDesc}
                onChange={(e) => setIssueDesc(e.target.value)}
                placeholder="ອະທິບາຍບັນຫາທີ່ພົບ ເພື່ອສົ່ງໃຫ້ແອັດມິນລະບົບກວດສອບ ແລະ ແກ້ໄຂ..."
                className="w-full p-3 rounded-xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-sm text-slate-800 dark:text-white outline-none focus:border-rose-500 resize-none"
              />
            </div>

            <div>
              <input
                ref={issueFileRef}
                type="file"
                accept="image/*"
                onChange={handleIssueImageUpload}
                className="hidden"
              />
              {issueImageUrl ? (
                <div className="relative inline-block">
                  <img
                    src={issueImageUrl}
                    alt="Issue attachment"
                    className="w-24 h-24 rounded-2xl object-cover border border-slate-200 dark:border-slate-700"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      void deleteImageByUrl(issueImageUrl);
                      setIssueImageUrl('');
                    }}
                    className="absolute -top-2 -right-2 w-6 h-6 rounded-full bg-rose-500 text-white flex items-center justify-center shadow-md cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  disabled={uploadingIssueImg}
                  onClick={() => issueFileRef.current?.click()}
                  className="inline-flex items-center gap-2 px-4 h-10 rounded-xl bg-white dark:bg-slate-800 border border-dashed border-slate-300 dark:border-slate-600 text-xs font-bold text-slate-600 dark:text-slate-300 hover:border-rose-400 cursor-pointer"
                >
                  {uploadingIssueImg ? (
                    <Loader2 className="w-4 h-4 animate-spin text-rose-500" />
                  ) : (
                    <UploadCloud className="w-4 h-4 text-rose-500" />
                  )}
                  <span>ແນບຮູບພາບຫຼັກຖານ (ຖ້າມີ)</span>
                </button>
              )}
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setIssueTab('list')}
                className="h-10 px-4 rounded-xl bg-slate-200/70 dark:bg-slate-800 text-slate-700 dark:text-slate-300 text-xs font-bold cursor-pointer"
              >
                ຍົກເລີກ
              </button>
              <button
                type="submit"
                disabled={submittingIssue || !issueDesc.trim()}
                className="inline-flex items-center gap-2 h-10 px-5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-extrabold shadow-xs cursor-pointer disabled:opacity-50"
              >
                {submittingIssue ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <AlertTriangle className="w-4 h-4" />
                )}
                <span>ສົ່ງແຈ້ງບັນຫາຫາແອັດມິນ</span>
              </button>
            </div>
          </form>
        ) : (
          <div className="space-y-3.5">
            {/* Role Info Banner */}
            <div
              className={`px-3.5 py-2.5 rounded-xl text-xs font-bold flex items-center gap-2 border ${
                isPrimaryAdminView
                  ? 'bg-indigo-50/80 dark:bg-indigo-500/15 text-indigo-700 dark:text-indigo-300 border-indigo-200/70 dark:border-indigo-500/25'
                  : 'bg-slate-100/90 dark:bg-slate-800/80 text-slate-600 dark:text-slate-300 border-slate-200/70 dark:border-slate-700/70'
              }`}
            >
              {isPrimaryAdminView ? (
                <>
                  <Store className="w-4 h-4 shrink-0" />
                  <span>ສະແດງຄຳຮ້ອງຮຽນຈາກທຸກຮ້ານຄ້າໃນລະບົບ (ສະເພາະແອັດມິນຫຼັກທີ່ປິດເຄສໄດ້)</span>
                </>
              ) : (
                <>
                  <Lock className="w-4 h-4 shrink-0 text-rose-500" />
                  <span>ຄຳຮ້ອງຂອງທ່ານຈະຖືກສົ່ງໄປຫາແອັດມິນລະບົບໂດຍກົງ ເພື່ອກວດສອບ ແລະ ປິດເຄສໃຫ້</span>
                </>
              )}
            </div>

            <div className="flex bg-slate-200/70 dark:bg-slate-800 p-1 rounded-xl gap-1 w-fit">
              {(
                [
                  { id: 'open', label: `ລໍຖ້າແກ້ໄຂ (${openTicketsCount})` },
                  { id: 'resolved', label: `ແກ້ໄຂແລ້ວ (${tickets.length - openTicketsCount})` },
                  { id: 'all', label: `ທັງໝົດ (${tickets.length})` },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setIssueFilter(tab.id)}
                  className={`px-3 h-8 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                    issueFilter === tab.id
                      ? 'bg-white dark:bg-rose-600 text-rose-600 dark:text-white shadow-xs'
                      : 'text-slate-600 dark:text-slate-400'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            {filteredTickets.length === 0 ? (
              <div className="py-10 text-center space-y-2">
                <p className="text-sm font-bold text-slate-400">ຍັງບໍ່ມີລາຍການແຈ້ງບັນຫາໃນໝວດນີ້</p>
                <button
                  type="button"
                  onClick={() => setIssueTab('create')}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-rose-50 dark:bg-rose-500/15 text-rose-600 dark:text-rose-400 text-xs font-extrabold cursor-pointer"
                >
                  <Plus className="w-4 h-4" />
                  <span>ສ້າງລາຍການແຈ້ງບັນຫາໃໝ່</span>
                </button>
              </div>
            ) : (
              <div className="space-y-3 max-h-[50vh] overflow-y-auto pr-0.5">
                {filteredTickets.map((tk) => (
                  <div
                    key={tk.noteId}
                    className="p-3.5 rounded-2xl bg-white dark:bg-slate-800/80 border border-slate-200/80 dark:border-slate-700/80 space-y-2.5"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        {/* Show originating shop badge for Super Admin */}
                        {isPrimaryAdminView && (
                          <span className="text-[10.5px] font-black px-2 py-0.5 rounded-full bg-indigo-50 dark:bg-indigo-500/20 text-indigo-700 dark:text-indigo-300 border border-indigo-200/70 dark:border-indigo-500/30">
                            🏪 {tk.shopName} (@{tk.shopSlug})
                          </span>
                        )}
                        <span className="text-[11px] font-extrabold px-2.5 py-0.5 rounded-full bg-rose-50 dark:bg-rose-500/20 text-rose-600 dark:text-rose-300 border border-rose-200/70 dark:border-rose-500/30">
                          {tk.category}
                        </span>
                        {tk.priority === 'urgent' && (
                          <span className="text-[10px] font-black px-2 py-0.5 rounded-full bg-amber-500 text-white">
                            🔥 ດ່ວນ
                          </span>
                        )}
                        <span
                          className={`text-[10px] font-extrabold px-2 py-0.5 rounded-full ${
                            tk.status === 'resolved'
                              ? 'bg-emerald-50 dark:bg-emerald-500/20 text-emerald-600 dark:text-emerald-300'
                              : 'bg-sky-50 dark:bg-sky-500/20 text-sky-600 dark:text-sky-300'
                          }`}
                        >
                          {tk.status === 'resolved' ? '✅ ແອັດມິນແກ້ໄຂແລ້ວ' : '⏳ ລໍຖ້າແອັດມິນກວດສອບ'}
                        </span>
                      </div>
                      <span className="text-[10px] text-slate-400 shrink-0">
                        {new Date(tk.createdAt).toLocaleDateString('lo-LA')}
                      </span>
                    </div>

                    <div className="flex items-start gap-3">
                      {tk.imageUrl && (
                        <img
                          src={tk.imageUrl}
                          alt="Evidence"
                          onClick={() =>
                            setGalleryImages([{ url: tk.imageUrl!, title: tk.category }])
                          }
                          className="w-16 h-16 rounded-xl object-cover shrink-0 border border-slate-200 dark:border-slate-700 cursor-pointer hover:opacity-90"
                        />
                      )}
                      <div className="flex-1 min-w-0 space-y-1">
                        {(tk.orderRef || tk.customerPhone) && (
                          <p className="text-xs font-extrabold text-slate-700 dark:text-slate-200">
                            {tk.orderRef} {tk.customerPhone ? `• 📱 ${tk.customerPhone}` : ''}
                          </p>
                        )}
                        <p className="text-xs text-slate-600 dark:text-slate-300 whitespace-pre-wrap leading-relaxed">
                          {tk.description}
                        </p>
                      </div>
                    </div>

                    {/* Display Admin Reply (visible to both Admin and Sub-Shop) */}
                    {tk.adminReply && (
                      <div className="p-2.5 rounded-xl bg-emerald-50/80 dark:bg-emerald-500/15 border border-emerald-200/70 dark:border-emerald-500/25 text-xs text-emerald-800 dark:text-emerald-200 flex items-start gap-2">
                        <MessageSquareReply className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
                        <div className="min-w-0">
                          <span className="font-extrabold block text-[11px] text-emerald-700 dark:text-emerald-300">
                            ຕອບກັບຈາກແອັດມິນ:
                          </span>
                          <p className="whitespace-pre-wrap leading-relaxed mt-0.5">{tk.adminReply}</p>
                        </div>
                      </div>
                    )}

                    {/* Action Footer: STRICTLY Role-Gated */}
                    {isPrimaryAdminView ? (
                      <div className="space-y-2 pt-2 border-t border-slate-100 dark:border-slate-700/60">
                        <input
                          type="text"
                          value={adminReplyDrafts[tk.noteId] ?? tk.adminReply ?? ''}
                          onChange={(e) =>
                            setAdminReplyDrafts((prev) => ({ ...prev, [tk.noteId]: e.target.value }))
                          }
                          placeholder="ພິມຂໍ້ຄວາມຕອບກັບ ຫຼື ໝາຍເຫດການແກ້ໄຂໃຫ້ຮ້ານຄ້າ..."
                          className="w-full h-9 px-3 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs text-slate-800 dark:text-white outline-none focus:border-emerald-500"
                        />
                        <div className="flex items-center justify-end gap-2">
                          <button
                            type="button"
                            disabled={updatingId === tk.noteId}
                            onClick={() =>
                              handleAdminUpdateTicket(
                                tk,
                                tk.status === 'open' ? 'resolved' : 'open'
                              )
                            }
                            className={`inline-flex items-center gap-1 h-8 px-3 rounded-lg text-xs font-bold cursor-pointer ${
                              tk.status === 'open'
                                ? 'bg-emerald-600 hover:bg-emerald-700 text-white'
                                : 'bg-slate-100 dark:bg-slate-700 text-slate-600 dark:text-slate-300'
                            }`}
                          >
                            {updatingId === tk.noteId ? (
                              <Loader2 className="w-3.5 h-3.5 animate-spin" />
                            ) : (
                              <CheckCircle2 className="w-3.5 h-3.5" />
                            )}
                            <span>
                              {tk.status === 'open' ? 'ປິດເຄສ (ແກ້ໄຂແລ້ວ)' : 'ເປີດເຄສຄືນ'}
                            </span>
                          </button>
                          <button
                            type="button"
                            disabled={updatingId === tk.noteId}
                            onClick={() => handleDeleteTicket(tk)}
                            className="w-8 h-8 rounded-lg bg-rose-50 dark:bg-rose-500/15 hover:bg-rose-100 text-rose-600 dark:text-rose-400 flex items-center justify-center cursor-pointer"
                            title="ລຶບລາຍການ"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    ) : (
                      <div className="flex items-center justify-between gap-2 pt-1.5 border-t border-slate-100 dark:border-slate-700/60">
                        <span className="text-[11px] font-semibold text-slate-400 flex items-center gap-1">
                          <Lock className="w-3 h-3" />
                          {tk.status === 'open'
                            ? 'ລໍຖ້າແອັດມິນກວດສອບ ແລະ ປິດເຄສ'
                            : 'ປິດເຄສໂດຍແອັດມິນແລ້ວ'}
                        </span>
                        {tk.status === 'open' && (
                          <button
                            type="button"
                            disabled={updatingId === tk.noteId}
                            onClick={() => handleDeleteTicket(tk)}
                            className="inline-flex items-center gap-1 h-7 px-2.5 rounded-lg bg-rose-50 dark:bg-rose-500/15 hover:bg-rose-100 text-rose-600 dark:text-rose-400 text-[11px] font-bold cursor-pointer"
                          >
                            <Trash2 className="w-3 h-3" />
                            <span>ຍົກເລີກຄຳຮ້ອງ</span>
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </BaseModal>

      <ImageGalleryModal
        images={galleryImages}
        initialIndex={0}
        isOpen={galleryImages.length > 0}
        onClose={() => setGalleryImages([])}
      />
    </>
  );
}
