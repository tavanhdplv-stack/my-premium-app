'use client';

import {
  useState,
  useEffect,
  useMemo,
  useRef,
  useCallback,
} from 'react';
import { createPortal } from 'react-dom';
import { supabase } from '@/app/lib/supabase';
import { getItemImageUrl } from '@/app/lib/uploadImage';
import { ResilientImage } from '../ResilientImage';
import { copyToClipboard } from '@/app/lib/clipboard';
import { getCurrentShopSlug, isNamfonAlias } from '@/app/lib/shopFilter';
import { computeOrderNumbers } from '@/app/lib/companyFinance';
import { normalizeLaoPhone, getWhatsAppUrl, formatPhoneWithZero } from '@/app/lib/phoneUtils';
import Swal from 'sweetalert2';
import { BaseModal } from '../BaseModal';
import {
  CLOSED_ORDER_STATUSES,
  getCustomerOrderItemsLink,
  getCustomerShippingLink,
  isItemArrivedStatus,
  isOrderCustomerItemsAllowed,
  isOrderEditableByCustomer,
} from '@/app/lib/orderLinkUtils';
import { parseOrderAgentMeta } from '@/app/lib/agentUtils';
import { parseOrderDiscount, computeDiscountAmount, getDiscountLabel } from '@/app/lib/discountUtils';
import { buildMergeOrderPlan, canMergeSourceOrder, canMergeTargetOrder } from '@/app/lib/mergeOrder';
import { TransportPhones, getLocalTransportPhones, saveLocalTransportPhones, resolveSenderPhoneForTransport } from '@/app/lib/transportPhones';
import {
  EyeIcon,
  EyeSlashIcon,
  DocumentTextIcon,
  TruckIcon,
  UserIcon,
  PhoneIcon,
  CalendarIcon,
  BanknotesIcon,
  XMarkIcon,
  CheckIcon,
  ArrowDownTrayIcon,
  Cog6ToothIcon,
  LinkIcon,
  LockClosedIcon,
  LockOpenIcon,
  ArrowsPointingInIcon,
  MagnifyingGlassIcon,
  ChevronDownIcon,
  ChevronUpIcon,
} from '@heroicons/react/24/outline';
import { OrderItem, Order, tsToDate, formatDate, Toast } from './orderListTypes';

const DEFAULT_BILL_ORDER_HEADER = '✅️ຢືນຢັນຮັບອໍເດີເເລ້ວ';
const DEFAULT_BILL_ORDER_FOOTER = '⚠️ ງົດຍົກເລີກທຸກກໍລະນີນ່າ ທາງຮ້ານຈະສັ່ງຂອງເຂົ້າມາຕາມອໍເດີ້ຈິງ💗';
const DEFAULT_BILL_ARRIVAL_MSG = 'ສະບາຍດີ ສິນຄ້າຂອງລູກຄ້າມາຮອດແລ້ວເດີ້🌷\n✅️ສາມາດໂອນຍອດທີ່ເຫລືອໄດ້ເລີຍ\n📌ສໍາລັບປາຍທາງໂອນມັດຈໍາ20,000';
const DEFAULT_BILL_ARRIVAL_FOOTER = '📦 ລູກຄ້າສາມາດແຈ້ງສະຖານທີ່ຈັດສົ່ງ ຫຼື ຫຼັກຖານການໂອນໄດ້ເລີຍເດີ້ ຂອບໃຈທີ່ອຸດໜູນຮ້ານເຮົາ💗';
const DEFAULT_BILL_FOOTER_NOTE = DEFAULT_BILL_ORDER_FOOTER;

export function BillModal({
  order,
  shopName,
  shopPhone,
  transportPhones,
  hideCosts,
  onClose,
  onUpdateStatus,
  onToggleItemsAllowed,
  mergeCandidates = [],
  onMergeOrders,
}: {
  order: Order;
  shopName: string;
  shopPhone: string;
  transportPhones?: TransportPhones;
  hideCosts?: boolean;
  onClose: () => void;
  onUpdateStatus?: (orderId: string, newStatus: string) => Promise<void> | void;
  onToggleItemsAllowed?: (orderId: string, allowed: boolean) => Promise<void> | void;
  mergeCandidates?: Order[];
  onMergeOrders?: (targetOrderId: string, sourceOrderIds: string[]) => Promise<boolean>;
}) {
  const [copiedCustomer, setCopiedCustomer] = useState(false);
  const [copiedPrint, setCopiedPrint] = useState(false);
  const [copiedShippingLink, setCopiedShippingLink] = useState(false);
  const [copiedOrderItemsLink, setCopiedOrderItemsLink] = useState(false);
  const [togglingLock, setTogglingLock] = useState(false);
  const [showProfit, setShowProfit] = useState(false);
  const [isDownloading, setIsDownloading] = useState(false);
  const [showFooterSettings, setShowFooterSettings] = useState(false);
  const [currentStatus, setCurrentStatus] = useState<string>(order.status || 'ຮັບອໍເດີແລ້ວ');
  const [billToast, setBillToast] = useState<string | null>(null);
  const toastTimeoutRef = useRef<NodeJS.Timeout | null>(null);

  const showBillToast = useCallback((msg: string) => {
    if (toastTimeoutRef.current) clearTimeout(toastTimeoutRef.current);
    setBillToast(msg);
    toastTimeoutRef.current = setTimeout(() => {
      setBillToast(null);
    }, 1500);
  }, []);
  const [orderHeaderMsg, setOrderHeaderMsg] = useState<string>(() => {
    if (typeof window !== 'undefined') {
      const saved = localStorage.getItem('billOrderHeaderMsg');
      if (saved !== null) return saved;
    }
    return DEFAULT_BILL_ORDER_HEADER;
  });
  const [arrivalMsg, setArrivalMsg] = useState<string>(() => {
    if (typeof window !== 'undefined') {
      const saved = localStorage.getItem('billArrivalMsg');
      if (saved !== null) return saved;
    }
    return DEFAULT_BILL_ARRIVAL_MSG;
  });
  const [orderFooterNote, setOrderFooterNote] = useState<string>(() => {
    if (typeof window !== 'undefined') {
      const saved = localStorage.getItem('billOrderFooterNote') || localStorage.getItem('billCustomerFooterNote');
      if (saved !== null) return saved;
    }
    return DEFAULT_BILL_ORDER_FOOTER;
  });
  const [arrivalFooterNote, setArrivalFooterNote] = useState<string>(() => {
    if (typeof window !== 'undefined') {
      const saved = localStorage.getItem('billArrivalFooterNote');
      if (saved !== null) return saved;
    }
    return DEFAULT_BILL_ARRIVAL_FOOTER;
  });
  const [tempOrderHeaderMsg, setTempOrderHeaderMsg] = useState(orderHeaderMsg);
  const [tempOrderFooterNote, setTempOrderFooterNote] = useState(orderFooterNote);
  const [tempArrivalMsg, setTempArrivalMsg] = useState(arrivalMsg);
  const [tempArrivalFooterNote, setTempArrivalFooterNote] = useState(arrivalFooterNote);
  const [settingsTab, setSettingsTab] = useState<'order' | 'arrival'>('order');
  const [cloudTransportPhones, setCloudTransportPhones] = useState<TransportPhones>(() => getLocalTransportPhones());

  // Per-Bill Merge Orders state (inside ⚙️ ຕັ້ງຄ່າບິນ)
  const [showMergePanel, setShowMergePanel] = useState(false);
  const [mergeSearch, setMergeSearch] = useState('');
  const [mergeFilterMode, setMergeFilterMode] = useState<'all' | 'same_phone'>('all');
  const [selectedMergeIds, setSelectedMergeIds] = useState<string[]>([]);
  const [isMerging, setIsMerging] = useState(false);

  const canMergeThisBill = Boolean(onMergeOrders && canMergeTargetOrder(order));
  const currentNormPhone = useMemo(
    () => normalizeLaoPhone(order.phone || order.customer_phone || ''),
    [order.phone, order.customer_phone]
  );

  const eligibleMergeOrders = useMemo(() => {
    if (!canMergeThisBill) return [];
    const list = mergeCandidates.filter((cand) => canMergeSourceOrder(cand, order.id));
    // Sort same-phone orders to the top, preserving original order otherwise
    return [...list].sort((a, b) => {
      const aPhone = normalizeLaoPhone(a.phone || a.customer_phone || '');
      const bPhone = normalizeLaoPhone(b.phone || b.customer_phone || '');
      const aSame = Boolean(currentNormPhone && aPhone && aPhone === currentNormPhone);
      const bSame = Boolean(currentNormPhone && bPhone && bPhone === currentNormPhone);
      if (aSame !== bSame) return aSame ? -1 : 1;
      return 0;
    });
  }, [canMergeThisBill, mergeCandidates, order.id, currentNormPhone]);

  const samePhoneMergeCount = useMemo(() => {
    if (!currentNormPhone) return 0;
    return eligibleMergeOrders.filter(
      (cand) => normalizeLaoPhone(cand.phone || cand.customer_phone || '') === currentNormPhone
    ).length;
  }, [eligibleMergeOrders, currentNormPhone]);

  const filteredMergeOrders = useMemo(() => {
    let list = eligibleMergeOrders;
    if (mergeFilterMode === 'same_phone' && currentNormPhone) {
      list = list.filter(
        (cand) => normalizeLaoPhone(cand.phone || cand.customer_phone || '') === currentNormPhone
      );
    }
    const q = mergeSearch.trim().toLowerCase();
    if (!q) return list.slice(0, 60);
    const qDigits = q.replace(/\D/g, '');
    return list
      .filter((cand) => {
        const name = (cand.customer_name || '').toLowerCase();
        const phone = (cand.phone || '').toLowerCase();
        const custPhone = (cand.customer_phone || '').toLowerCase();
        const idShort = cand.id.toLowerCase();
        const itemsText = (cand.items || [])
          .map((it) => (it?.name || '').toLowerCase())
          .join(' ');
        if (
          name.includes(q) ||
          phone.includes(q) ||
          custPhone.includes(q) ||
          idShort.includes(q) ||
          itemsText.includes(q)
        ) {
          return true;
        }
        if (qDigits.length >= 3) {
          const pDigits = `${cand.phone || ''}${cand.customer_phone || ''}`.replace(/\D/g, '');
          if (pDigits.includes(qDigits)) return true;
        }
        return false;
      })
      .slice(0, 60);
  }, [eligibleMergeOrders, mergeFilterMode, currentNormPhone, mergeSearch]);

  const selectedMergeSources = useMemo(() => {
    if (selectedMergeIds.length === 0) return [];
    const idSet = new Set(selectedMergeIds);
    return eligibleMergeOrders.filter((cand) => idSet.has(cand.id));
  }, [eligibleMergeOrders, selectedMergeIds]);

  const mergePlanPreview = useMemo(() => {
    if (selectedMergeSources.length === 0) return null;
    return buildMergeOrderPlan({
      target: order,
      sources: selectedMergeSources,
    });
  }, [order, selectedMergeSources]);

  const toggleMergeSelect = (id: string) => {
    setSelectedMergeIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  const handleConfirmMerge = async () => {
    if (!onMergeOrders || isMerging || !mergePlanPreview?.valid || selectedMergeSources.length === 0) {
      return;
    }
    setIsMerging(true);
    try {
      const ok = await onMergeOrders(
        order.id,
        selectedMergeSources.map((s) => s.id)
      );
      if (ok) {
        setSelectedMergeIds([]);
        setMergeSearch('');
        setShowMergePanel(false);
        setShowFooterSettings(false);
        showBillToast(`ລວມ ${selectedMergeSources.length} ບິນສຳເລັດແລ້ວ ✓`);
      }
    } finally {
      setIsMerging(false);
    }
  };

  useEffect(() => {
    const loadCloudTemplates = async () => {
      try {
        const currentShop = getCurrentShopSlug();
        const isNamfon = isNamfonAlias(currentShop);
        const settingKey = isNamfon ? '___SYSTEM_SETTINGS___' : `___SYSTEM_SETTINGS_${currentShop}___`;
        const { data: ex } = await supabase.from('notes').select('content').eq('title', settingKey).maybeSingle();
        if (ex && ex.content) {
          const obj = JSON.parse(ex.content);
          if (obj.transportPhones && typeof obj.transportPhones === 'object') {
            const loadedTp: TransportPhones = {
              anousith: typeof obj.transportPhones.anousith === 'string' ? obj.transportPhones.anousith.trim() : '',
              hal: typeof obj.transportPhones.hal === 'string' ? obj.transportPhones.hal.trim() : '',
            };
            setCloudTransportPhones(loadedTp);
            saveLocalTransportPhones(loadedTp, currentShop);
          }
          if (obj.billOrderHeaderMsg) {
            setOrderHeaderMsg(obj.billOrderHeaderMsg);
            if (typeof window !== 'undefined') localStorage.setItem('billOrderHeaderMsg', obj.billOrderHeaderMsg);
          }
          if (obj.billArrivalMsg) {
            setArrivalMsg(obj.billArrivalMsg);
            if (typeof window !== 'undefined') localStorage.setItem('billArrivalMsg', obj.billArrivalMsg);
          }
          const orderFoot = obj.billOrderFooterNote !== undefined ? obj.billOrderFooterNote : obj.billCustomerFooterNote;
          if (orderFoot !== undefined) {
            setOrderFooterNote(orderFoot);
            if (typeof window !== 'undefined') {
              localStorage.setItem('billOrderFooterNote', orderFoot);
              localStorage.setItem('billCustomerFooterNote', orderFoot);
            }
          }
          if (obj.billArrivalFooterNote !== undefined) {
            setArrivalFooterNote(obj.billArrivalFooterNote);
            if (typeof window !== 'undefined') localStorage.setItem('billArrivalFooterNote', obj.billArrivalFooterNote);
          }
        }
      } catch {}
    };
    loadCloudTemplates();
  }, []);
  const receiptRef = useRef<HTMLDivElement>(null);

  const itemsSubtotal = (order.items || []).reduce((s, i) => s + (Number(i.price) || 0) * (Number(i.qty) || 1), 0);
  const orderDiscount = parseOrderDiscount(order.notes);
  const discountAmount = computeDiscountAmount(itemsSubtotal, orderDiscount);
  const total_sales = Math.max(itemsSubtotal - discountAmount, 0);
  const deposit = Number(order.deposit) || 0;
  const remaining = Math.max(total_sales - deposit, 0);

  const formattedOrderDate = formatDate(order.order_date || order.created_at);

  const formatOrderDateDDMMYYYY = (orderDate?: any, createdAt?: any) => {
    const d = tsToDate(orderDate) || tsToDate(createdAt) || new Date();
    const day = String(d.getDate()).padStart(2, '0');
    const month = String(d.getMonth() + 1).padStart(2, '0');
    const year = d.getFullYear();
    return `${day}.${month}.${year}`;
  };

  const autoDateStr = formatOrderDateDDMMYYYY(order.order_date, order.created_at);

  // Address validation: clean and check if real address is provided
  const cleanPart = (val?: string) => {
    if (!val) return '';
    const trimmed = val.trim();
    if (trimmed === '-' || trimmed === '—' || trimmed === '--' || trimmed === 'ບໍ່ມີ') return '';
    return trimmed;
  };

  const v = cleanPart(order.village);
  const d = cleanPart(order.district);
  const p = cleanPart(order.province);
  const extraAddr = cleanPart((order as any).address);

  const addressParts = [
    v ? `ບ.${v}` : '',
    d ? `ມ.${d}` : '',
    p ? `ແຂວງ.${p}` : '',
    extraAddr,
  ].filter(Boolean);

  const fullAddress = addressParts.join(' ');
  const hasAddress = addressParts.length > 0;

  // Transport validation: only consider valid if entered and not dashes
  const rawTransport = (order.transport || '').trim();
  const hasTransport = Boolean(
    rawTransport &&
    rawTransport !== '-' &&
    rawTransport !== '—' &&
    rawTransport !== '--' &&
    rawTransport !== 'ບໍ່ມີ'
  );
  const transportClean = hasTransport ? rawTransport : '';

  // Phone formatting helpers
  const formatPhoneShort = (raw?: string) => {
    if (!raw) return '';
    const norm = normalizeLaoPhone(raw);
    const digits = norm.replace(/\D/g, '');
    if (/^20\d{8}$/.test(digits)) {
      return `${digits.slice(0, 2)} ${digits.slice(2, 6)} ${digits.slice(6)}`;
    }
    if (/^30\d{7}$/.test(digits)) {
      return `${digits.slice(0, 2)} ${digits.slice(2, 5)} ${digits.slice(5)}`;
    }
    return norm;
  };

  const formatPhoneWithZero = (raw?: string) => {
    if (!raw) return '';
    const norm = normalizeLaoPhone(raw);
    const digits = norm.replace(/\D/g, '');
    if (/^20\d{8}$/.test(digits)) {
      return `0${digits.slice(0, 2)} ${digits.slice(2, 6)} ${digits.slice(6)}`;
    }
    if (/^30\d{7}$/.test(digits)) {
      return `0${digits.slice(0, 2)} ${digits.slice(2, 5)} ${digits.slice(5)}`;
    }
    return raw.trim();
  };

  const getShippingLink = () => getCustomerShippingLink(order?.id, order?.public_token);
  const getOrderItemsLink = () => getCustomerOrderItemsLink(order?.id, order?.public_token);

  const handleCopyShippingLink = () => {
    const link = getShippingLink();
    if (!link) return;
    const textToCopy = `🔗 ລິ້ງຕື່ມຂໍ້ມູນທີ່ຢູ່ຈັດສົ່ງ:\n${link}`;
    copyToClipboard(textToCopy).then((ok) => {
      if (!ok) return;
      setCopiedShippingLink(true);
      setTimeout(() => setCopiedShippingLink(false), 2000);
      showBillToast('ຄັດລອກລິ້ງໃຫ້ລູກຄ້າແລ້ວ! ✅');
    });
  };

  const handleCopyOrderItemsLink = () => {
    const link = getOrderItemsLink();
    if (!link) return;
    const textToCopy = `🛍️ ລິ້ງເພີ່ມສິນຄ້າດ້ວຍຕົນເອງ (ຮູບ + ຊື່ສິນຄ້າ):\n${link}`;
    copyToClipboard(textToCopy).then((ok) => {
      if (!ok) return;
      setCopiedOrderItemsLink(true);
      setTimeout(() => setCopiedOrderItemsLink(false), 2000);
      showBillToast('ຄັດລອກລິ້ງເພີ່ມສິນຄ້າແລ້ວ! ✅');
    });
  };

  const isAllowedByAdmin = isOrderCustomerItemsAllowed(order.notes);
  const isOrderLinkEditable = isOrderEditableByCustomer({ status: currentStatus, notes: order.notes });
  const canTogglePermission = !CLOSED_ORDER_STATUSES.has((currentStatus || '').trim());

  const handleTogglePermissionClick = async () => {
    if (!onToggleItemsAllowed || !canTogglePermission || togglingLock) return;
    const nextAllowed = !isAllowedByAdmin;
    setTogglingLock(true);
    try {
      await onToggleItemsAllowed(order.id, nextAllowed);
      showBillToast(nextAllowed ? 'ເປີດສິດໃຫ້ລູກຄ້າເພີ່ມສິນຄ້າເອງແລ້ວ 🔓' : 'ປິດສິດລູກຄ້າເພີ່ມສິນຄ້າແລ້ວ 🔒');
    } catch {
      // Error toast is already shown by parent handler
    } finally {
      setTogglingLock(false);
    }
  };

  // 1) Copy text for customer (ຄັດລອກລາຍລະອຽດສິນຄ້າສົ່ງໃຫ້ລູກຄ້າ)
  const shippingLink = getShippingLink();
  const customerPhoneShort = formatPhoneShort(order.phone || order.customer_phone);
  const divider = '-----------------------------';
  const isArrivalStatus = currentStatus === 'ເຄື່ອງມາຮອດແລ້ວ' || currentStatus === 'ຂອງມາຮອດແລ້ວ' || currentStatus === 'ของมาถึงแล้ว';
  const isOrderReceivedStatus = !currentStatus || currentStatus === 'ຮັບອໍເດີແລ້ວ' || currentStatus === 'รับออเดอร์แล้ว' || currentStatus === 'รับออเดอร์';
  const formatCustomerCopyItem = (item: OrderItem, idx: number) => {
    const qty = Number(item.qty) || 1;
    const unitPrice = Number(item.price) || 0;
    const lineTotal = unitPrice * qty;
    const descText = item.description?.trim() ? ` (${item.description.trim()})` : '';
    const qtyText = qty > 1 ? ` (x${qty})` : '';
    const priceText = unitPrice > 0 ? `${lineTotal.toLocaleString()}` : 'ລໍຖ້າລາຄາ';
    return `${idx + 1}.${item.name || 'ສິນຄ້າ'}${descText}${qtyText}:${priceText}`;
  };
  const customerCopyText = isArrivalStatus ? [
    (arrivalMsg.trim() || DEFAULT_BILL_ARRIVAL_MSG),
    divider,
    `📦ລາຍການສິນຄ້າ`,
    ...(order.items || []).map(formatCustomerCopyItem),
    divider,
    discountAmount > 0 ? `🎁${getDiscountLabel(orderDiscount, discountAmount)}:-${discountAmount.toLocaleString()}` : '',
    deposit > 0 ? `💌ໂອນມັດຈໍາເເລ້ວ:${deposit.toLocaleString()}` : '',
    `⛔️ຄ້າງຈ່າຍ:${remaining.toLocaleString()}`,
    ...(shippingLink ? [
      divider,
      `🔗 ລິ້ງຕື່ມຂໍ້ມູນທີ່ຢູ່ຈັດສົ່ງ:`,
      shippingLink,
    ] : []),
    ...(arrivalFooterNote.trim() ? [
      divider,
      arrivalFooterNote.trim(),
    ] : []),
  ].filter(Boolean).join('\n') : [
    `${(orderHeaderMsg.trim() || DEFAULT_BILL_ORDER_HEADER)} ${autoDateStr}`,
    `ເບີໂທ:${customerPhoneShort}`,
    divider,
    `📦ລາຍການສິນຄ້າ`,
    ...(order.items || []).map(formatCustomerCopyItem),
    divider,
    discountAmount > 0 ? `🎁${getDiscountLabel(orderDiscount, discountAmount)}:-${discountAmount.toLocaleString()}` : '',
    deposit > 0 ? `💌ໂອນມັດຈໍາເເລ້ວ:${deposit.toLocaleString()}` : '',
    `⛔️ຄ້າງຈ່າຍ:${remaining.toLocaleString()}`,
    ...(orderFooterNote.trim() ? [
      divider,
      orderFooterNote.trim(),
    ] : []),
  ].filter(Boolean).join('\n');

  // 2) Copy text for printing shipping bill (ຄັດລອກປຣິ້ນບິນ)
  const orderAgentMeta = parseOrderAgentMeta(order.notes);
  const isShipAsAgent = Boolean(orderAgentMeta?.shipAsAgent);
  const isNamfon = typeof window !== 'undefined' ? (localStorage.getItem('shopSlug') === 'namfon' || !localStorage.getItem('shopSlug')) : true;
  const displayShopName = (!shopName || shopName === 'PreOrder' || (isNamfon && shopName === 'ຮ້ານນ້ຳຝົນ'))
    ? (isNamfon ? 'ຮ້ານ ນໍ້າຝົນ' : (shopName || 'ຮ້ານຄ້າ'))
    : shopName;
  const printSenderName = isShipAsAgent
    ? (orderAgentMeta?.senderName || orderAgentMeta?.agentName || displayShopName)
    : displayShopName;
  const effectiveTransportPhones: TransportPhones = {
    anousith: transportPhones?.anousith || cloudTransportPhones.anousith || '',
    hal: transportPhones?.hal || cloudTransportPhones.hal || '',
  };
  const fallbackShopSenderPhone = shopPhone || (isNamfon ? '020 5579 6816' : '');
  const resolvedShopSenderPhone = resolveSenderPhoneForTransport(
    transportClean,
    effectiveTransportPhones,
    fallbackShopSenderPhone
  );
  const isUsingTransportPhone = Boolean(
    !isShipAsAgent &&
    transportClean &&
    resolvedShopSenderPhone &&
    resolvedShopSenderPhone.trim() !== fallbackShopSenderPhone.trim()
  );
  const senderPhone = formatPhoneWithZero(
    isShipAsAgent && orderAgentMeta?.senderPhone
      ? orderAgentMeta.senderPhone
      : resolvedShopSenderPhone
  );
  const recipientName = (order.customer_name || 'ລູກຄ້າ').trim();
  const recipientPhone = formatPhoneWithZero(order.customer_phone || order.phone);
  const branchName = cleanPart((order as any).branch) || v;
  const transportPrint = (() => {
    if (!transportClean) return '';
    const upper = transportClean.toUpperCase();
    if (upper.includes('ANOUSITH') || transportClean.includes('ອານຸສິດ')) return 'ອານຸສິດ';
    if (upper.includes('HAL') || transportClean.includes('ຮຸ່ງອາລຸນ')) return 'ຮຸ່ງອາລຸນ';
    return transportClean;
  })();
  const provincePrint = p === 'ນະຄອນຫຼວງວຽງຈັນ' ? 'ນະຄອນຫຼວງ' : p;

  const printBillCopyText = [
    printSenderName,
    `ຜູ້ຝາກ: ${senderPhone}`,
    divider,
    `ຜູ້ຮັບ: ${recipientName}`,
    `ຜູ້ຮັບ: ${recipientPhone}`,
    `ສາຂາ: ${branchName}`,
    `ບ້ານ: ${v}`,
    `ເມື່ອງ: ${d}`,
    `ເເຂວງ: ${provincePrint}`,
    `ຂົນສົ່ງ: ${transportPrint}`,
    `COD: ${remaining.toLocaleString()}`,
    divider,
  ].join('\n');

  const handleCopyCustomer = () => {
    copyToClipboard(customerCopyText).then((ok) => {
      if (!ok) return;
      setCopiedCustomer(true);
      setTimeout(() => setCopiedCustomer(false), 2000);
    });
  };

  const handleCopyPrintBill = () => {
    copyToClipboard(printBillCopyText).then((ok) => {
      if (!ok) return;
      setCopiedPrint(true);
      setTimeout(() => setCopiedPrint(false), 2000);
    });
  };

  const handleSaveBillSettings = async () => {
    const cleanOrderHeader = tempOrderHeaderMsg.trim() || DEFAULT_BILL_ORDER_HEADER;
    const cleanOrderFooter = tempOrderFooterNote.trim();
    const cleanArrival = tempArrivalMsg.trim() || DEFAULT_BILL_ARRIVAL_MSG;
    const cleanArrivalFooter = tempArrivalFooterNote.trim();

    setOrderHeaderMsg(cleanOrderHeader);
    setOrderFooterNote(cleanOrderFooter);
    setArrivalMsg(cleanArrival);
    setArrivalFooterNote(cleanArrivalFooter);

    if (typeof window !== 'undefined') {
      localStorage.setItem('billOrderHeaderMsg', cleanOrderHeader);
      localStorage.setItem('billOrderFooterNote', cleanOrderFooter);
      localStorage.setItem('billCustomerFooterNote', cleanOrderFooter);
      localStorage.setItem('billArrivalMsg', cleanArrival);
      localStorage.setItem('billArrivalFooterNote', cleanArrivalFooter);
    }

    setShowFooterSettings(false);

    showBillToast('ບັນທຶກການຕັ້ງຄ່າຂໍ້ຄວາມແລ້ວ ✅');

    // Background sync to cloud
    try {
      const currentShop = getCurrentShopSlug();
      const isNamfon = isNamfonAlias(currentShop);
      const settingKey = isNamfon ? '___SYSTEM_SETTINGS___' : `___SYSTEM_SETTINGS_${currentShop}___`;
      const { data: ex } = await supabase.from('notes').select('*').eq('title', settingKey).maybeSingle();
      let obj: Record<string, any> = {};
      if (ex && ex.content) {
        try { obj = JSON.parse(ex.content); } catch {}
      }
      obj.billOrderHeaderMsg = cleanOrderHeader;
      obj.billOrderFooterNote = cleanOrderFooter;
      obj.billCustomerFooterNote = cleanOrderFooter;
      obj.billArrivalMsg = cleanArrival;
      obj.billArrivalFooterNote = cleanArrivalFooter;

      if (ex) {
        await supabase.from('notes').update({ content: JSON.stringify(obj) }).eq('id', ex.id);
      } else {
        await supabase.from('notes').insert([{ title: settingKey, content: JSON.stringify(obj) }]);
      }
    } catch (e) {
      console.warn('Could not sync bill settings to cloud:', e);
    }
  };

  const handleSendWhatsApp = () => {
    const targetPhone = order.phone || order.customer_phone;
    if (!targetPhone) {
      handleCopyCustomer();
      return;
    }
    const url = getWhatsAppUrl(targetPhone, customerCopyText);
    window.open(url, '_blank');
  };

  const handleDownloadImage = async () => {
    if (!receiptRef.current || isDownloading) return;
    setIsDownloading(true);
    try {
      const { exportReceiptElementToBlob, triggerBlobDownload } = await import('@/app/lib/receiptExport');
      const blob = await exportReceiptElementToBlob(receiptRef.current);
      triggerBlobDownload(blob, `bill-${order.id.slice(-8).toUpperCase()}.png`);
      showBillToast('ດາວໂຫຼດຮູບໃບບິນສຳເລັດ ✅');
    } catch (err) {
      console.error('Failed to download bill image:', err);
      Swal.fire({
        icon: 'error',
        title: 'ບໍ່ສາມາດບັນທຶກຮູບໄດ້',
        text: 'ກະລຸນາລອງໃໝ່ອີກຄັ້ງ ຫຼື ແຄບໜ້າຈໍແທນ',
        confirmButtonText: 'ຕົກລົງ',
      });
    } finally {
      setIsDownloading(false);
    }
  };

  const totalItemCount = (order.items || []).reduce((acc, it) => acc + (Number(it.qty) || 1), 0);

  const arrivedSummary = useMemo(() => {
    const list = order.items || [];
    let count = 0;
    let pieces = 0;
    let total = 0;
    for (const it of list) {
      if (isItemArrivedStatus(it.status, currentStatus)) {
        const q = Math.max(1, Number(it.qty) || 1);
        const p = Number(it.price) || 0;
        count += 1;
        pieces += q;
        total += p * q;
      }
    }
    return { count, pieces, total };
  }, [order.items, currentStatus]);

  const handleInstantStatusChange = (newStatus: string) => {
    const isSame =
      newStatus === currentStatus ||
      (newStatus === 'ຮັບອໍເດີແລ້ວ' && isOrderReceivedStatus) ||
      (newStatus === 'ເຄື່ອງມາຮອດແລ້ວ' && isArrivalStatus);
    if (isSame) return;

    // Instant local UI response (0ms latency)
    setCurrentStatus(newStatus);

    showBillToast(`ປ່ຽນເປັນ "${newStatus}" ສຳເລັດ ✅`);

    // Background sync to database without blocking UI
    if (onUpdateStatus) {
      Promise.resolve(onUpdateStatus(order.id, newStatus)).catch((err) => {
        console.error('Status update failed in background:', err);
        Swal.fire({
          toast: true,
          position: 'top',
          icon: 'error',
          title: 'ອັບເດດສະຖານະບໍ່ສຳເລັດ ກະລຸນາກວດສອບເນັດ',
          showConfirmButton: false,
          timer: 2000,
        });
      });
    }
  };

  return (
    <BaseModal
      isOpen={true}
      onClose={onClose}
      maxWidth="max-w-[28rem]"
      maxHeight="max-h-[92vh]"
      width="w-full"
      bodyClassName="p-3.5 sm:p-5 flex flex-col gap-3 overflow-y-auto scrollbar-thin scrollbar-thumb-slate-200 dark:scrollbar-thumb-slate-700 pb-8 bg-slate-100/90 dark:bg-slate-950"
    >
      {/* ── Sleek Floating Toast (Portaled above nested modals) ── */}
      {billToast && typeof document !== 'undefined' && createPortal(
        <div className="fixed top-5 left-1/2 -translate-x-1/2 z-[999999] pointer-events-none">
          <div className="px-5 py-2.5 rounded-full bg-slate-900/95 dark:bg-slate-900/95 text-white text-xs sm:text-sm font-bold shadow-2xl border border-white/20 backdrop-blur-xl flex items-center justify-center gap-2 whitespace-nowrap animate-subtle-fade">
            <span>{billToast}</span>
          </div>
        </div>,
        document.body
      )}

      {/* ── Modal Top Header ── */}
      <div className="flex items-center justify-between pb-2 border-b border-slate-200/80 dark:border-slate-800 shrink-0">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-8 h-8 rounded-xl bg-gradient-to-tr from-indigo-500 to-sky-500 text-white flex items-center justify-center shrink-0 shadow-sm shadow-indigo-500/20">
            <DocumentTextIcon className="w-4 h-4 stroke-[2.2]" />
          </div>
          <h3 className="text-sm sm:text-base font-black text-slate-900 dark:text-white tracking-tight truncate">
            ໃບບິນ / ລາຍລະອຽດ
          </h3>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          
          <button
            onClick={() => {
              setTempOrderHeaderMsg(orderHeaderMsg);
              setTempOrderFooterNote(orderFooterNote);
              setTempArrivalMsg(arrivalMsg);
              setTempArrivalFooterNote(arrivalFooterNote);
              setSettingsTab(isArrivalStatus ? 'arrival' : 'order');
              setShowFooterSettings(true);
            }}
            type="button"
            className={`relative w-8.5 h-8.5 rounded-full flex items-center justify-center transition-all cursor-pointer active:scale-90 ${
              isOrderLinkEditable
                ? 'bg-emerald-50 hover:bg-emerald-100 dark:bg-emerald-500/15 dark:hover:bg-emerald-500/25 text-emerald-700 dark:text-emerald-300 ring-1 ring-emerald-300/80 dark:ring-emerald-600/50'
                : 'bg-slate-200/70 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-600 hover:text-indigo-600 dark:text-slate-400 dark:hover:text-indigo-400'
            }`}
            title={
              isOrderLinkEditable
                ? 'ຕັ້ງຄ່າບິນ (ບິນນີ້ເປີດສິດໃຫ້ລູກຄ້າເພີ່ມສິນຄ້າເອງຢູ່)'
                : 'ຕັ້ງຄ່າບິນ ແລະ ສິດລູກຄ້າເພີ່ມສິນຄ້າ'
            }
          >
            <Cog6ToothIcon className="w-4.5 h-4.5" />
            {isOrderLinkEditable && (
              <span className="absolute -top-0.5 -right-0.5 w-2.5 h-2.5 rounded-full bg-emerald-500 ring-2 ring-white dark:ring-slate-900" />
            )}
          </button>
          <button
            onClick={onClose}
            type="button"
            className="w-8.5 h-8.5 rounded-full bg-slate-200/70 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-500 hover:text-slate-900 dark:hover:text-white flex items-center justify-center transition-all cursor-pointer active:scale-90"
            title="ປິດໜ້າຕ່າງ"
          >
            <XMarkIcon className="w-4.5 h-4.5 stroke-[2.5]" />
          </button>
        </div>
      </div>

      {/* ── Clean 2-Mode Status Switcher (ຮັບອໍເດີແລ້ວ & ເຄື່ອງມາຮອດແລ້ວ) ── */}
      <div className="bg-white/95 dark:bg-slate-900 p-1.5 rounded-2xl border border-slate-200/80 dark:border-slate-800 shadow-xs grid grid-cols-2 gap-1.5 shrink-0">
        <button
          type="button"
          onClick={() => handleInstantStatusChange('ຮັບອໍເດີແລ້ວ')}
          className={`py-2.5 px-3 rounded-xl text-xs sm:text-[13px] font-extrabold flex items-center justify-center gap-1.5 transition-all active:scale-[0.98] cursor-pointer whitespace-nowrap ${
            isOrderReceivedStatus
              ? 'bg-gradient-to-r from-blue-600 to-indigo-600 text-white shadow-md shadow-blue-500/25 ring-1 ring-blue-500/20'
              : 'bg-slate-50/70 hover:bg-slate-100 dark:bg-slate-800/50 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300'
          }`}
        >
          <span className="text-sm leading-none">📦</span>
          <span>ຮັບອໍເດີແລ້ວ</span>
        </button>

        <button
          type="button"
          onClick={() => handleInstantStatusChange('ເຄື່ອງມາຮອດແລ້ວ')}
          className={`py-2.5 px-3 rounded-xl text-xs sm:text-[13px] font-extrabold flex items-center justify-center gap-1.5 transition-all active:scale-[0.98] cursor-pointer whitespace-nowrap ${
            isArrivalStatus
              ? 'bg-gradient-to-r from-indigo-600 to-violet-600 text-white shadow-md shadow-indigo-500/25 ring-1 ring-indigo-500/20'
              : 'bg-slate-50/70 hover:bg-slate-100 dark:bg-slate-800/50 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300'
          }`}
        >
          <span className="text-sm leading-none">🌷</span>
          <span>ເຄື່ອງມາຮອດແລ້ວ</span>
        </button>
      </div>

      {/* ── Action Buttons Bar (At Top - WhatsApp on the right) ── */}
      <div className="flex flex-col gap-2 shrink-0">
        <div className="grid grid-cols-2 gap-2">
          {/* Download Bill Image Button (Left) */}
          <button
            onClick={handleDownloadImage}
            disabled={isDownloading}
            className="flex items-center justify-center gap-1.5 py-2.5 px-3 rounded-xl font-bold text-xs bg-indigo-50 hover:bg-indigo-100 dark:bg-indigo-950/40 dark:hover:bg-indigo-900/50 text-indigo-700 dark:text-indigo-300 border border-indigo-200/80 dark:border-indigo-800/60 shadow-2xs transition-all active:scale-98 cursor-pointer disabled:opacity-50"
          >
            {isDownloading ? (
              <div className="w-3.5 h-3.5 border-2 border-indigo-600/30 border-t-indigo-600 rounded-full animate-spin shrink-0" />
            ) : (
              <ArrowDownTrayIcon className="w-4 h-4 text-indigo-600 dark:text-indigo-400 shrink-0" />
            )}
            <span className="truncate">{isDownloading ? 'ກຳລັງບັນທຶກ...' : 'ດາວໂຫຼດຮູບ'}</span>
          </button>

          {/* Send WhatsApp Button (Right: "ไห้ปุมwhatappอยู่ด้านขวา") */}
          <button
            onClick={handleSendWhatsApp}
            className="flex items-center justify-center gap-1.5 py-2.5 px-3 rounded-xl font-bold text-xs bg-[#25D366] hover:bg-[#20bd5a] active:scale-98 text-white shadow-sm shadow-emerald-500/25 transition-all cursor-pointer"
          >
            <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 448 512" fill="currentColor" className="w-4 h-4 shrink-0">
              <path d="M380.9 97.1C339 55.1 283.2 32 223.9 32c-122.4 0-222 99.6-222 222 0 39.1 10.2 77.3 29.6 111L0 480l117.7-30.9c32.4 17.7 68.9 27 106.1 27h.1c122.3 0 224.1-99.6 224.1-222 0-59.3-25.2-115-67.1-157zm-157 341.6c-33.2 0-65.7-8.9-94-25.7l-6.7-4-69.8 18.3L72 359.2l-4.4-7c-18.5-29.4-28.2-63.3-28.2-98.2 0-101.7 82.8-184.5 184.6-184.5 49.3 0 95.6 19.2 130.4 54.1 34.8 34.9 56.2 81.2 56.1 130.5 0 101.8-84.9 184.6-186.6 184.6zm101.2-138.2c-5.5-2.8-32.8-16.2-37.9-18-5.1-1.9-8.8-2.8-12.5 2.8-3.7 5.6-14.3 18-17.6 21.8-3.2 3.7-6.5 4.2-12 1.4-32.6-16.3-54-29.1-75.5-66-5.7-9.8 5.7-9.1 16.3-30.3 1.8-3.7.9-6.9-.5-9.7-1.4-2.8-12.5-30.1-17.1-41.2-4.5-10.8-9.1-9.3-12.5-9.5-3.2-.2-6.9-.2-10.6-.2-3.7 0-9.7 1.4-14.8 6.9-5.1 5.6-19.4 19-19.4 46.3 0 27.3 19.9 53.7 22.6 57.4 2.8 3.7 39.1 59.7 94.8 83.8 35.2 15.2 49 16.5 66.6 13.9 10.7-1.6 32.8-13.4 37.4-26.4 4.6-13 4.6-24.1 3.2-26.4-1.3-2.5-5-3.9-10.5-6.6z" />
            </svg>
            <span className="truncate">ສົ່ງ WhatsApp</span>
          </button>
        </div>

        <div className="grid grid-cols-2 gap-2">
          {/* Copy Button 1: Customer Product Details (Left) */}
          <button
            onClick={handleCopyCustomer}
            className={`flex items-center justify-center gap-1.5 py-2.5 px-3 rounded-xl font-bold text-xs transition-all border cursor-pointer active:scale-98 ${
              copiedCustomer
                ? 'bg-emerald-50 dark:bg-emerald-500/20 text-emerald-700 dark:text-emerald-300 border-emerald-300 dark:border-emerald-700 shadow-2xs'
                : 'bg-teal-50/80 hover:bg-teal-100/80 dark:bg-teal-950/40 dark:hover:bg-teal-900/50 text-teal-700 dark:text-teal-300 border-teal-200/80 dark:border-teal-800/60 shadow-2xs'
            }`}
          >
            {copiedCustomer ? (
              <CheckIcon className="w-4 h-4 text-emerald-600 shrink-0" />
            ) : (
              <DocumentTextIcon className="w-4 h-4 text-teal-600 dark:text-teal-400 shrink-0" />
            )}
            <span className="truncate">{copiedCustomer ? 'ຄັດລອກແລ້ວ ✅' : 'ຄັດລອກສົ່ງລູກຄ້າ'}</span>
          </button>

          {/* Copy Button 2: Print Shipping Bill (Right) */}
          <button
            onClick={handleCopyPrintBill}
            className={`flex items-center justify-center gap-1.5 py-2.5 px-3 rounded-xl font-bold text-xs transition-all border cursor-pointer active:scale-98 ${
              copiedPrint
                ? 'bg-emerald-50 dark:bg-emerald-500/20 text-emerald-700 dark:text-emerald-300 border-emerald-300 dark:border-emerald-700 shadow-2xs'
                : 'bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-700 shadow-xs'
            }`}
          >
            {copiedPrint ? (
              <CheckIcon className="w-4 h-4 text-emerald-600 shrink-0" />
            ) : (
              <TruckIcon className="w-4 h-4 text-slate-500 dark:text-slate-400 shrink-0" />
            )}
            <span className="truncate">{copiedPrint ? 'ຄັດລອກແລ້ວ ✅' : 'ຄັດລອກປຣິ້ນບິນ'}</span>
          </button>
        </div>

        {/* Active Sender Phone Preview Pill for Print Bill */}
        {senderPhone && (
          <div
            className={`flex items-center justify-between gap-2 px-3 py-1.5 rounded-xl text-[11px] font-bold border ${
              isUsingTransportPhone
                ? 'bg-emerald-50/90 dark:bg-emerald-950/35 text-emerald-700 dark:text-emerald-300 border-emerald-200/80 dark:border-emerald-700/50'
                : 'bg-slate-50/90 dark:bg-slate-800/60 text-slate-600 dark:text-slate-300 border-slate-200/70 dark:border-slate-700/60'
            }`}
          >
            <span className="flex items-center gap-1.5 truncate">
              <TruckIcon className="w-3.5 h-3.5 shrink-0" />
              <span className="truncate">
                ເບີຜູ້ຝາກ{transportPrint ? ` (${transportPrint})` : ''}:
              </span>
            </span>
            <span className="font-mono font-extrabold shrink-0">
              {senderPhone}
            </span>
          </div>
        )}

        {/* Row 3: Copy Customer Shipping Address Link */}
        <button
          type="button"
          onClick={handleCopyShippingLink}
          className={`w-full flex items-center justify-center gap-1.5 py-2.5 px-3 rounded-xl font-bold text-xs transition-all border cursor-pointer active:scale-98 ${
            copiedShippingLink
              ? 'bg-emerald-50 dark:bg-emerald-500/20 text-emerald-700 dark:text-emerald-300 border-emerald-300 dark:border-emerald-700 shadow-2xs'
              : 'bg-violet-50 hover:bg-violet-100 dark:bg-violet-950/40 dark:hover:bg-violet-900/50 text-violet-700 dark:text-violet-300 border-violet-200/80 dark:border-violet-800/60 shadow-2xs'
          }`}
        >
          {copiedShippingLink ? (
            <CheckIcon className="w-4 h-4 text-emerald-600 shrink-0" />
          ) : (
            <LinkIcon className="w-4 h-4 text-violet-600 dark:text-violet-400 shrink-0" />
          )}
          <span className="truncate">
            {copiedShippingLink ? 'ຄັດລອກລິ້ງແລ້ວ ✅' : 'ຄັດລອກລິ້ງຕື່ມທີ່ຢູ່'}
          </span>
        </button>
      </div>

      {/* ── Agent / Dropship Partner Banner (Admin-only, outside receipt export) ── */}
      {orderAgentMeta && (
        <div className="rounded-xl px-3 py-2 bg-violet-50/90 dark:bg-violet-950/35 border border-violet-200/80 dark:border-violet-800/60 flex items-center justify-between gap-2 text-[11px] shrink-0">
          <div className="flex items-center gap-1.5 min-w-0">
            <span className="shrink-0">🤝</span>
            <span className="font-extrabold text-violet-800 dark:text-violet-300 truncate">
              ຕົວແທນ: {orderAgentMeta.agentName || 'Partner'}
              {orderAgentMeta.agentCode ? ` (${orderAgentMeta.agentCode})` : ''}
            </span>
            {isShipAsAgent && (
              <span className="px-1.5 py-0.5 rounded-md bg-violet-600 text-white text-[9.5px] font-black shrink-0">
                ສົ່ງໃນນາມ
              </span>
            )}
          </div>
          {Number(orderAgentMeta.commission || 0) > 0 && (
            <span className="font-mono font-black text-emerald-700 dark:text-emerald-400 shrink-0">
              +{Number(orderAgentMeta.commission).toLocaleString()} ₭
            </span>
          )}
        </div>
      )}

      {/* ── Printable / Screenshot Receipt Canvas (Ultra Clean, Balanced & Modern) ── */}
      <div
        ref={receiptRef}
        className="bg-white text-slate-900 rounded-[24px] p-4.5 sm:p-5 shadow-sm border border-slate-200/90 flex flex-col gap-3.5 relative overflow-hidden shrink-0"
      >
        {/* Top Accent Gradient Bar */}
        <div className="absolute top-0 left-0 right-0 h-1.5 bg-gradient-to-r from-indigo-500 via-sky-500 to-emerald-500" />

        {/* Brand & Receipt Meta Header */}
        <div className="flex items-start justify-between gap-3 pt-1 pb-3 border-b border-slate-100">
          <div className="min-w-0">
            <div className="flex items-center gap-1.5">
              <span className="w-2 h-2 rounded-full bg-emerald-500 shrink-0" />
              <span className="text-base sm:text-lg font-black text-slate-900 tracking-tight truncate">
                {isShipAsAgent ? printSenderName : (shopName || 'ຮ້ານ ນໍ້າຝົນ')}
              </span>
            </div>
            <p className="text-[10.5px] font-bold text-slate-400 tracking-wider uppercase mt-0.5">
              ໃບບິນສັ່ງຊື້ສິນຄ້າ • RECEIPT
            </p>
          </div>

          <div className="text-right shrink-0 flex flex-col items-end gap-1">
            <span className="text-[11px] font-mono font-black bg-indigo-50 text-indigo-700 border border-indigo-200/70 px-2 py-0.5 rounded-lg shadow-2xs">
              #{order.id.slice(-8).toUpperCase()}
            </span>
            <span className="text-[11px] font-mono font-semibold text-slate-400 flex items-center gap-1">
              <CalendarIcon className="w-3.5 h-3.5 text-slate-400" />
              {formattedOrderDate}
            </span>
          </div>
        </div>

        {/* Customer & Shipping Card */}
        <div className="bg-slate-50/90 rounded-2xl p-3.5 border border-slate-100 flex flex-col gap-2.5">
          <div className="flex items-center gap-2 min-w-0">
            <div className="w-7 h-7 rounded-xl bg-indigo-100 text-indigo-600 flex items-center justify-center shrink-0">
              <UserIcon className="w-4 h-4" />
            </div>
            <div className="min-w-0 flex-1">
              <span className="text-[9.5px] font-bold text-slate-400 uppercase tracking-wider block">
                ລູກຄ້າ / ຜູ້ຮັບ
              </span>
              <span className="text-sm font-extrabold text-slate-900 truncate block">
                {order.customer_name || 'ລູກຄ້າທົ່ວໄປ'}
              </span>
            </div>
          </div>

          {/* Contact Chips */}
          {(order.phone || (order.customer_phone && order.customer_phone !== order.phone)) && (
            <div className="flex items-center gap-2 flex-wrap pt-0.5">
              {order.phone && (
                <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-50 text-emerald-700 border border-emerald-200/80 text-xs font-bold font-mono">
                  <PhoneIcon className="w-3 h-3 text-emerald-600" />
                  <span>{formatPhoneShort(order.phone)}</span>
                </span>
              )}
              {order.customer_phone && order.customer_phone !== order.phone && (
                <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-sky-50 text-sky-700 border border-sky-200/80 text-xs font-bold font-mono">
                  <TruckIcon className="w-3 h-3 text-sky-600" />
                  <span>{formatPhoneShort(order.customer_phone)}</span>
                </span>
              )}
            </div>
          )}

          {/* Shipping & Destination (Only if entered) */}
          {(hasTransport || hasAddress) && (
            <div className="pt-2 border-t border-slate-200/60 flex flex-col gap-1.5 text-xs">
              {hasTransport && (
                <div className="flex items-center gap-2 text-slate-600">
                  <span className="font-semibold text-slate-400 shrink-0">ຂົນສົ່ງ:</span>
                  <span className="font-bold text-slate-900 bg-white px-2 py-0.5 rounded-md border border-slate-200/60">
                    {transportPrint || transportClean}
                  </span>
                </div>
              )}
              {hasAddress && (
                <div className="flex items-start gap-1.5 text-slate-600">
                  <span className="font-semibold text-slate-400 shrink-0">ທີ່ຢູ່:</span>
                  <span className="font-medium text-slate-800 leading-relaxed">
                    {fullAddress}
                  </span>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Product Items List */}
        <div className="flex flex-col gap-2">
          <div className="flex items-center justify-between gap-2 px-0.5 flex-wrap">
            <span className="text-xs font-black text-slate-700 uppercase tracking-wider flex items-center gap-1.5">
              <span>📦</span>
              <span>ລາຍການສິນຄ້າ ({order.items?.length || 0})</span>
            </span>
            <div className="flex items-center gap-1.5">
              {arrivedSummary.count > 0 && (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-700 border border-emerald-200/80 text-[10px] font-black">
                  <span>✅ ມາຮອດ {arrivedSummary.count}/{order.items?.length || 0}</span>
                </span>
              )}
              <span className="text-[11px] font-semibold text-slate-400">
                ລວມ {totalItemCount} ຊິ້ນ
              </span>
            </div>
          </div>

          <div className="flex flex-col divide-y divide-slate-100 border border-slate-100 rounded-2xl overflow-hidden bg-slate-50/40">
            {(order.items || []).map((item, i) => {
              const imgUrl = getItemImageUrl(item, order.image_url, (order.items || []).length === 1);
              const itemPrice = Number(item.price) || 0;
              const itemQty = Number(item.qty) || 1;
              const itemTotal = itemPrice * itemQty;
              const isArrived = isItemArrivedStatus(item.status, currentStatus);
              return (
                <div
                  key={i}
                  className={`flex items-center justify-between p-3 gap-3 transition-colors ${
                    isArrived
                      ? 'bg-emerald-50/90 border-l-4 border-l-emerald-500'
                      : 'bg-white'
                  }`}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="relative shrink-0">
                      {imgUrl ? (
                        <ResilientImage
                          src={imgUrl}
                          alt={item.name}
                          iconClassName="w-5 h-5"
                          className={`w-13 h-13 sm:w-14 sm:h-14 rounded-xl object-cover border shadow-2xs ${
                            isArrived ? 'border-emerald-400' : 'border-slate-200/80'
                          }`}
                          loading="eager"
                        />
                      ) : (
                        <div
                          className={`w-13 h-13 sm:w-14 sm:h-14 rounded-xl border flex flex-col items-center justify-center font-mono text-[10px] font-bold ${
                            isArrived
                              ? 'bg-emerald-100/80 border-emerald-300 text-emerald-700'
                              : 'bg-slate-100 border-slate-200/70 text-slate-400'
                          }`}
                        >
                          <span>🛍️</span>
                          <span>#{i + 1}</span>
                        </div>
                      )}
                      {isArrived && (
                        <>
                          <div className="absolute inset-0 rounded-xl bg-emerald-500/20 pointer-events-none" />
                          <span className="absolute -top-1 -right-1 w-5 h-5 rounded-full bg-emerald-500 text-white flex items-center justify-center shadow-sm ring-2 ring-white">
                            <CheckIcon className="w-3 h-3 stroke-[3]" />
                          </span>
                        </>
                      )}
                    </div>
                    <div className="min-w-0 flex flex-col gap-0.5">
                      <p className={`text-xs sm:text-sm font-bold leading-snug break-words ${isArrived ? 'text-emerald-950' : 'text-slate-900'}`}>
                        {item.name || `ສິນຄ້າ #${i + 1}`}
                      </p>
                      {item.description && (
                        <p className="text-[11px] text-slate-500 leading-snug break-words">
                          {item.description}
                        </p>
                      )}
                      <div className="flex items-center gap-1.5 flex-wrap text-xs text-slate-400 font-medium">
                        <span className={`px-1.5 py-0.5 rounded text-[10px] font-black font-mono ${isArrived ? 'bg-emerald-100 text-emerald-800' : 'bg-slate-100 text-slate-700'}`}>
                          x{itemQty}
                        </span>
                        {itemPrice > 0 ? (
                          <span className={isArrived ? 'text-emerald-700/80' : ''}>× {itemPrice.toLocaleString()} ₭</span>
                        ) : (
                          <span className="text-[10px] font-bold text-amber-700 bg-amber-50 border border-amber-200 px-1.5 py-0.5 rounded">
                            ລໍຖ້າລາຄາ
                          </span>
                        )}
                        {isArrived && (
                          <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-md bg-emerald-100 text-emerald-700 border border-emerald-200/80 text-[9.5px] font-black">
                            ✓ ມາຮອດແລ້ວ
                          </span>
                        )}
                      </div>
                    </div>
                  </div>

                  <div className={`text-right shrink-0 pl-1 font-black text-sm font-mono ${isArrived ? 'text-emerald-700' : 'text-slate-900'}`}>
                    {itemPrice > 0 ? (
                      <>
                        {itemTotal.toLocaleString()} <span className={`text-[11px] font-bold font-sans ${isArrived ? 'text-emerald-600/75' : 'text-slate-400'}`}>₭</span>
                      </>
                    ) : (
                      <span className="text-[11px] font-bold text-slate-400 font-sans">—</span>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Financials & COD Total */}
        <div className="pt-1 flex flex-col gap-2">
          {/* Arrived Items Total Banner */}
          {arrivedSummary.count > 0 && (
            <div className="p-3 rounded-2xl bg-emerald-50 border border-emerald-200/90 flex items-center justify-between gap-2">
              <div className="min-w-0">
                <span className="text-[10px] font-black text-emerald-600 uppercase tracking-wider block">
                  ✅ ຍອດສິນຄ້າທີ່ມາຮອດແລ້ວ
                </span>
                <span className="text-[11px] font-bold text-emerald-800 block">
                  ມາຮອດ {arrivedSummary.count}/{order.items?.length || 0} ລາຍການ ({arrivedSummary.pieces} ຊິ້ນ)
                </span>
              </div>
              <span className="text-sm sm:text-base font-black font-mono text-emerald-700 shrink-0">
                {arrivedSummary.total.toLocaleString()} <span className="text-xs font-sans font-bold">₭</span>
              </span>
            </div>
          )}

          {arrivedSummary.count > 0 && arrivedSummary.count < (order.items?.length || 0) && (
            <div className="flex items-center justify-between text-[11px] text-amber-700 px-1">
              <span className="font-semibold">
                ⏳ ຍັງບໍ່ທັນມາຮອດ ({(order.items?.length || 0) - arrivedSummary.count} ລາຍການ)
              </span>
              <span className="font-bold font-mono">
                {Math.max(0, total_sales - arrivedSummary.total).toLocaleString()} ₭
              </span>
            </div>
          )}

          <div className="flex items-center justify-between text-xs text-slate-500 px-1">
            <span className="font-medium">ຍອດລວມສິນຄ້າທັງໝົດ</span>
            <span className="font-extrabold text-slate-900 font-mono text-sm">
              {itemsSubtotal.toLocaleString()} ₭
            </span>
          </div>

          {discountAmount > 0 && (
            <div className="flex items-center justify-between text-xs text-rose-600 px-1">
              <span className="font-bold">🎁 {getDiscountLabel(orderDiscount, discountAmount)}</span>
              <span className="font-extrabold font-mono text-sm">
                -{discountAmount.toLocaleString()} ₭
              </span>
            </div>
          )}

          {discountAmount > 0 && (
            <div className="flex items-center justify-between text-xs text-slate-700 px-1 pt-0.5 border-t border-dashed border-slate-200">
              <span className="font-bold">ຍອດສຸດທິຫຼັງຫັກສ່ວນຫຼຸດ</span>
              <span className="font-black text-slate-900 font-mono text-sm">
                {total_sales.toLocaleString()} ₭
              </span>
            </div>
          )}

          {deposit > 0 && (
            <div className="flex items-center justify-between text-xs text-emerald-600 px-1">
              <span className="font-medium">ໂອນມັດຈຳແລ້ວ</span>
              <span className="font-extrabold font-mono text-sm">
                -{deposit.toLocaleString()} ₭
              </span>
            </div>
          )}

          {/* Prominent COD Banner */}
          <div className={`p-3.5 rounded-2xl flex items-center justify-between border ${
            remaining > 0
              ? 'bg-rose-50 border-rose-200 text-rose-700'
              : 'bg-emerald-50 border-emerald-200 text-emerald-700'
          }`}>
            <div className="flex items-center gap-2">
              <div className={`w-8 h-8 rounded-xl flex items-center justify-center shrink-0 ${
                remaining > 0 ? 'bg-rose-100 text-rose-600' : 'bg-emerald-100 text-emerald-600'
              }`}>
                <BanknotesIcon className="w-4.5 h-4.5" />
              </div>
              <div>
                <span className="text-[9.5px] font-bold uppercase tracking-wider block opacity-75">
                  {remaining > 0 ? 'ຍອດທີ່ຕ້ອງຊຳລະ' : 'ສະຖານະການຈ່າຍ'}
                </span>
                <span className="text-xs sm:text-sm font-black">
                  {remaining > 0 ? 'COD ຍອດຄ້າງຈ່າຍ' : 'ຈ່າຍຄົບແລ້ວ ✅'}
                </span>
              </div>
            </div>
            <span className="text-base sm:text-lg font-black font-mono tracking-tight">
              {remaining > 0 ? `${remaining.toLocaleString()} ₭` : '0 ₭'}
            </span>
          </div>
        </div>

        {/* Elegant Footer Disclaimer (NO edit buttons inside receipt!) */}
        {((isArrivalStatus ? arrivalFooterNote : orderFooterNote).trim()) && (
          <div className="pt-3 border-t border-dashed border-slate-200 text-center flex flex-col items-center gap-1">
            <p className="text-xs font-medium text-slate-600 leading-relaxed px-2 whitespace-pre-wrap break-words">
              {(isArrivalStatus ? arrivalFooterNote : orderFooterNote).trim()}
            </p>
            <p className="text-[10px] font-bold text-slate-400 tracking-wide mt-0.5">
              ✨ ຂອບໃຈລູກຄ້າທີ່ເລືອກໃຊ້ບໍລິການ ✨
            </p>
          </div>
        )}

        {/* Optional Discreet Admin Cost (Hidden from export image) */}
        {!hideCosts && showProfit && (() => {
          const billNums = computeOrderNumbers(order);
          return (
            <div data-export-hide="true" className="flex items-center justify-between text-xs pt-2 border-t border-dashed border-amber-300 text-amber-700 bg-amber-50 px-2.5 py-1.5 rounded-xl">
              <span className="font-semibold">ຕົ້ນທຶນລວມ / ກຳໄລ:</span>
              <span className="tabular-nums font-bold font-mono">
                <span className="text-orange-600">{billNums.totalOrderCost.toLocaleString()} ₭</span>
                <span className="text-slate-400 mx-1">/</span>
                <span className={billNums.profit >= 0 ? 'text-emerald-600' : 'text-rose-600'}>
                  {billNums.profit.toLocaleString()} ₭
                </span>
              </span>
            </div>
          );
        })()}

        {/* Discreet Admin Cost Toggle Link - Eye Icon Only (Hidden from export image) */}
        {!hideCosts && (
          <div data-export-hide="true" className="flex justify-end pt-0.5">
            <button
              type="button"
              onClick={() => setShowProfit(!showProfit)}
              className="p-1 rounded-lg text-slate-300 hover:text-slate-600 transition-colors cursor-pointer select-none"
              title={showProfit ? 'ເຊື່ອງຕົ້ນທຶນ' : 'ເບິ່ງຕົ້ນທຶນ'}
            >
              {showProfit ? (
                <EyeSlashIcon className="w-3.5 h-3.5 text-amber-500" />
              ) : (
                <EyeIcon className="w-3.5 h-3.5" />
              )}
            </button>
          </div>
        )}
      </div>

      {/* ── Bill Permission & Message Settings Modal ── */}
      {showFooterSettings && (
        <BaseModal
          isOpen={showFooterSettings}
          onClose={() => setShowFooterSettings(false)}
          title={
            <div className="flex items-center gap-2">
              <span className="text-base sm:text-lg font-black text-slate-900 dark:text-white">
                ⚙️ ຕັ້ງຄ່າບິນ
              </span>
            </div>
          }
          maxWidth="max-w-[32rem]"
          width="w-[94vw] sm:w-full"
          maxHeight="max-h-[90vh]"
          bodyClassName="p-4 sm:p-5 flex flex-col gap-4 bg-white dark:bg-slate-900"
          footer={
            <div className="flex items-center justify-between gap-2 w-full pt-1">
              <button
                type="button"
                onClick={() => {
                  if (settingsTab === 'order') {
                    setTempOrderHeaderMsg(DEFAULT_BILL_ORDER_HEADER);
                    setTempOrderFooterNote(DEFAULT_BILL_ORDER_FOOTER);
                  } else {
                    setTempArrivalMsg(DEFAULT_BILL_ARRIVAL_MSG);
                    setTempArrivalFooterNote(DEFAULT_BILL_ARRIVAL_FOOTER);
                  }
                }}
                className="text-xs font-bold text-indigo-600 dark:text-indigo-400 hover:underline cursor-pointer"
              >
                ຣີເຊັດເລີ່ມຕົ້ນ
              </button>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setShowFooterSettings(false)}
                  className="px-3.5 py-2 rounded-xl text-xs font-bold text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer transition-colors"
                >
                  ປິດ
                </button>
                <button
                  type="button"
                  onClick={handleSaveBillSettings}
                  className="px-5 py-2 rounded-xl text-xs font-bold text-white bg-indigo-600 hover:bg-indigo-700 active:scale-95 shadow-md shadow-indigo-500/25 cursor-pointer transition-all flex items-center gap-1.5"
                >
                  <span>💾 ບັນທຶກຂໍ້ຄວາມ</span>
                </button>
              </div>
            </div>
          }
        >
          {/* ── Per-Bill Permission Card: Customer Self-Add Items ── */}
          <div
            className={`rounded-2xl p-3.5 sm:p-4 border transition-colors flex flex-col gap-3 shrink-0 ${
              isOrderLinkEditable
                ? 'bg-emerald-50/75 dark:bg-emerald-950/25 border-emerald-200/90 dark:border-emerald-800/60'
                : 'bg-slate-50/90 dark:bg-slate-800/60 border-slate-200/90 dark:border-slate-700/80'
            }`}
          >
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-1.5 flex-wrap mb-1">
                  <span
                    className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-extrabold ${
                      isOrderLinkEditable
                        ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-500/20 dark:text-emerald-300'
                        : 'bg-slate-200/80 text-slate-600 dark:bg-slate-700 dark:text-slate-300'
                    }`}
                  >
                    {isOrderLinkEditable ? (
                      <LockOpenIcon className="w-3 h-3 shrink-0" />
                    ) : (
                      <LockClosedIcon className="w-3 h-3 shrink-0" />
                    )}
                    <span>ສິດສະເພາະບິນນີ້</span>
                  </span>
                  <span className="text-[10px] font-mono font-bold text-indigo-600 dark:text-indigo-400 bg-indigo-50 dark:bg-indigo-950/60 px-1.5 py-0.5 rounded-md border border-indigo-200/60 dark:border-indigo-800/50">
                    #{order.id.slice(-8).toUpperCase()}
                  </span>
                </div>
                <p className="text-xs sm:text-sm font-black text-slate-900 dark:text-white leading-snug">
                  ເປີດສິດໃຫ້ລູກຄ້າເພີ່ມສິນຄ້າເອງ
                </p>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 leading-relaxed">
                  {!canTogglePermission
                    ? `ປິດອັດຕະໂນມັດ ເນື່ອງຈາກສະຖານະບິນແມ່ນ "${currentStatus}"`
                    : isOrderLinkEditable
                    ? 'ເປີດສິດແລ້ວ — ລູກຄ້າສາມາດເຂົ້າລິ້ງເພີ່ມຮູບ ແລະ ຊື່ສິນຄ້າໃນບິນນີ້ໄດ້'
                    : 'ປິດຢູ່ (ຄ່າເລີ່ມຕົ້ນ) — ລູກຄ້າບໍ່ສາມາດເພີ່ມສິນຄ້າໃນບິນນີ້ໄດ້'}
                </p>
              </div>

              {onToggleItemsAllowed && (
                <button
                  type="button"
                  role="switch"
                  aria-checked={isOrderLinkEditable}
                  aria-label="ເປີດສິດໃຫ້ລູກຄ້າເພີ່ມສິນຄ້າເອງ"
                  disabled={!canTogglePermission || togglingLock}
                  onClick={handleTogglePermissionClick}
                  className={`relative inline-flex h-6.5 w-11.5 shrink-0 items-center rounded-full transition-colors duration-200 focus:outline-none focus:ring-2 focus:ring-emerald-500/40 ${
                    !canTogglePermission || togglingLock
                      ? 'opacity-50 cursor-not-allowed'
                      : 'cursor-pointer'
                  } ${
                    isOrderLinkEditable
                      ? 'bg-emerald-500'
                      : 'bg-slate-300 dark:bg-slate-600'
                  }`}
                >
                  <span
                    className={`inline-block h-5 w-5 transform rounded-full bg-white shadow-sm transition-transform duration-200 ${
                      isOrderLinkEditable ? 'translate-x-5.5' : 'translate-x-0.5'
                    }`}
                  />
                </button>
              )}
            </div>

            {isOrderLinkEditable ? (
              <button
                type="button"
                onClick={handleCopyOrderItemsLink}
                className={`w-full flex items-center justify-center gap-1.5 py-2.5 px-3 rounded-xl font-bold text-xs transition-all border cursor-pointer active:scale-98 ${
                  copiedOrderItemsLink
                    ? 'bg-emerald-600 text-white border-emerald-600 shadow-sm'
                    : 'bg-white hover:bg-indigo-50 dark:bg-slate-900 dark:hover:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 border-indigo-200/90 dark:border-indigo-700/70 shadow-2xs'
                }`}
              >
                {copiedOrderItemsLink ? (
                  <CheckIcon className="w-4 h-4 shrink-0" />
                ) : (
                  <LinkIcon className="w-4 h-4 text-indigo-600 dark:text-indigo-400 shrink-0" />
                )}
                <span>
                  {copiedOrderItemsLink ? 'ຄັດລອກລິ້ງເພີ່ມສິນຄ້າແລ້ວ ✅' : 'ຄັດລອກລິ້ງເພີ່ມສິນຄ້າສົ່ງລູກຄ້າ'}
                </span>
              </button>
            ) : (
              canTogglePermission && (
                <div className="text-[10.5px] font-semibold text-slate-500 dark:text-slate-400 bg-white/70 dark:bg-slate-900/50 border border-dashed border-slate-200 dark:border-slate-700 rounded-xl px-3 py-2 text-center">
                  ເປີດສິດດ້ານເທິງກ່ອນ ເພື່ອຮັບປຸ່ມຄັດລອກລິ້ງສົ່ງໃຫ້ລູກຄ້າ
                </div>
              )
            )}
          </div>

          {/* ── Per-Bill Merge Orders Feature (ລວມອໍເດີເຂົ້າບິນນີ້) ── */}
          {canMergeThisBill && (
            <div
              className={`rounded-2xl p-3.5 border transition-colors shrink-0 space-y-2.5 ${
                showMergePanel
                  ? 'bg-gradient-to-br from-indigo-50/90 to-sky-50/60 dark:from-indigo-950/35 dark:to-sky-950/20 border-indigo-200/90 dark:border-indigo-700/60'
                  : 'bg-slate-50/90 dark:bg-slate-800/60 border-slate-200/90 dark:border-slate-700/80'
              }`}
            >
              <button
                type="button"
                onClick={() => setShowMergePanel((prev) => !prev)}
                className="w-full flex items-start justify-between gap-3 text-left cursor-pointer"
              >
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1.5 flex-wrap mb-1">
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-extrabold bg-indigo-100 text-indigo-700 dark:bg-indigo-500/20 dark:text-indigo-300">
                      <ArrowsPointingInIcon className="w-3 h-3 shrink-0" />
                      <span>ລະບົບພິເສດ · ລວມບິນ</span>
                    </span>
                    {samePhoneMergeCount > 0 && (
                      <span className="text-[10px] font-extrabold text-emerald-700 dark:text-emerald-300 bg-emerald-100/90 dark:bg-emerald-500/20 px-1.5 py-0.5 rounded-md">
                        ພົບ {samePhoneMergeCount} ບິນເບີດຽວກັນ
                      </span>
                    )}
                  </div>
                  <p className="text-xs sm:text-sm font-black text-slate-900 dark:text-white leading-snug">
                    ລວມອໍເດີອື່ນເຂົ້າບິນນີ້
                  </p>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 leading-relaxed">
                    ເອົາສິນຄ້າຈາກບິນອື່ນ (ລູກຄ້າດຽວກັນ ຫຼື ຄົນອື່ນ) ມາລວມເປັນບິນດຽວໂດຍບໍ່ຕ້ອງສ້າງໃໝ່
                  </p>
                </div>
                <span className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200/90 dark:border-slate-700 text-[11px] font-extrabold text-indigo-600 dark:text-indigo-400 shrink-0 shadow-2xs">
                  <span>{showMergePanel ? 'ປິດ' : 'ເລືອກບິນ'}</span>
                  {showMergePanel ? (
                    <ChevronUpIcon className="w-3.5 h-3.5" />
                  ) : (
                    <ChevronDownIcon className="w-3.5 h-3.5" />
                  )}
                </span>
              </button>

              {showMergePanel && (
                <div className="space-y-2.5 pt-1 border-t border-indigo-200/60 dark:border-indigo-800/50">
                  {/* Search + Quick Same-Phone Filter */}
                  <div className="flex items-center gap-1.5">
                    <div className="relative flex-1 min-w-0">
                      <MagnifyingGlassIcon className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                      <input
                        type="text"
                        value={mergeSearch}
                        onChange={(e) => setMergeSearch(e.target.value)}
                        placeholder="ຄົ້ນຫາຊື່, ເບີໂທ, ສິນຄ້າ ຫຼື ເລກບິນ..."
                        className="w-full h-9 pl-8 pr-7 text-xs rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-100 placeholder-slate-400 outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20"
                      />
                      {mergeSearch && (
                        <button
                          type="button"
                          onClick={() => setMergeSearch('')}
                          className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 cursor-pointer"
                        >
                          <XMarkIcon className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                    {samePhoneMergeCount > 0 && (
                      <button
                        type="button"
                        onClick={() =>
                          setMergeFilterMode((m) => (m === 'same_phone' ? 'all' : 'same_phone'))
                        }
                        className={`h-9 px-2.5 rounded-xl text-[11px] font-extrabold border shrink-0 transition-all cursor-pointer ${
                          mergeFilterMode === 'same_phone'
                            ? 'bg-emerald-600 text-white border-emerald-600 shadow-2xs'
                            : 'bg-white dark:bg-slate-900 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-700/60'
                        }`}
                      >
                        ເບີດຽວກັນ ({samePhoneMergeCount})
                      </button>
                    )}
                  </div>

                  {/* Candidate Order List */}
                  {filteredMergeOrders.length === 0 ? (
                    <div className="py-5 px-3 text-center rounded-xl bg-white/75 dark:bg-slate-900/60 border border-dashed border-slate-200 dark:border-slate-700 text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                      {mergeSearch ? 'ບໍ່ພົບບິນທີ່ຄົ້ນຫາ' : 'ບໍ່ມີບິນອື່ນທີ່ສາມາດນຳມາລວມໄດ້'}
                    </div>
                  ) : (
                    <div className="space-y-1.5 max-h-56 overflow-y-auto pr-0.5 scrollbar-thin">
                      {filteredMergeOrders.map((cand) => {
                        const isPicked = selectedMergeIds.includes(cand.id);
                        const candPhone = normalizeLaoPhone(cand.phone || cand.customer_phone || '');
                        const isSamePhone = Boolean(
                          currentNormPhone && candPhone && candPhone === currentNormPhone
                        );
                        const candNums = computeOrderNumbers(cand);
                        const candName = (cand.customer_name || 'ລູກຄ້າທົ່ວໄປ').replace(
                          /^[^:]*:\s*/,
                          ''
                        );
                        const activeItems = (cand.items || []).filter(
                          (it) => it && it.status !== 'ຍົກເລີກອໍເດີ'
                        );
                        const firstThumb =
                          activeItems.map((it) => getItemImageUrl(it, cand)).find(Boolean) ||
                          cand.image_url ||
                          '';

                        return (
                          <button
                            key={cand.id}
                            type="button"
                            onClick={() => toggleMergeSelect(cand.id)}
                            className={`w-full flex items-center gap-2.5 p-2 rounded-xl border text-left transition-all cursor-pointer active:scale-[0.99] ${
                              isPicked
                                ? 'bg-indigo-600/10 dark:bg-indigo-500/20 border-indigo-500 shadow-2xs'
                                : 'bg-white dark:bg-slate-900/90 border-slate-200/80 dark:border-slate-700/80 hover:border-indigo-300 dark:hover:border-indigo-600/60'
                            }`}
                          >
                            {/* Checkbox */}
                            <div
                              className={`w-4.5 h-4.5 rounded-md flex items-center justify-center shrink-0 transition-colors ${
                                isPicked
                                  ? 'bg-indigo-600 text-white'
                                  : 'bg-slate-100 dark:bg-slate-800 border border-slate-300 dark:border-slate-600'
                              }`}
                            >
                              {isPicked && <CheckIcon className="w-3 h-3 stroke-[3]" />}
                            </div>

                            {/* Thumbnail */}
                            <div className="w-9 h-9 rounded-lg overflow-hidden bg-slate-100 dark:bg-slate-800 border border-slate-200/70 dark:border-slate-700 shrink-0 flex items-center justify-center">
                              {firstThumb ? (
                                <ResilientImage
                                  src={firstThumb}
                                  alt={candName}
                                  className="w-full h-full object-cover"
                                  loading="lazy"
                                />
                              ) : (
                                <span className="text-[9px] font-bold text-slate-400">
                                  #{cand.id.slice(-4).toUpperCase()}
                                </span>
                              )}
                            </div>

                            {/* Order Info */}
                            <div className="min-w-0 flex-1">
                              <div className="flex items-center gap-1.5 min-w-0">
                                <span className="text-xs font-extrabold text-slate-900 dark:text-white truncate">
                                  {candName}
                                </span>
                                {isSamePhone && (
                                  <span className="px-1.5 py-0.2 rounded bg-emerald-100 dark:bg-emerald-500/20 text-emerald-700 dark:text-emerald-300 text-[9px] font-extrabold shrink-0">
                                    ເບີດຽວກັນ
                                  </span>
                                )}
                              </div>
                              <div className="flex items-center gap-1.5 text-[10px] text-slate-500 dark:text-slate-400 mt-0.5 truncate tabular-nums">
                                {candPhone && (
                                  <span className="font-bold text-emerald-700 dark:text-emerald-300">
                                    {candPhone}
                                  </span>
                                )}
                                <span>·</span>
                                <span className="font-mono">#{cand.id.slice(-6).toUpperCase()}</span>
                                <span>·</span>
                                <span>{activeItems.length || 1} ລາຍການ</span>
                              </div>
                            </div>

                            {/* Amount & Status */}
                            <div className="text-right shrink-0 tabular-nums">
                              <div className="text-xs font-black text-slate-900 dark:text-white">
                                {Math.round(candNums.sales).toLocaleString()} ₭
                              </div>
                              <div className="text-[9.5px] font-bold text-slate-400 truncate max-w-[82px]">
                                {cand.status || 'ຮັບອໍເດີແລ້ວ'}
                              </div>
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  )}

                  {/* Live Merged Preview + Confirm Button */}
                  {mergePlanPreview?.valid && (
                    <div className="rounded-xl bg-white dark:bg-slate-900 border border-indigo-200 dark:border-indigo-700/60 p-3 space-y-2 shadow-2xs">
                      <div className="flex items-center justify-between text-[11px] font-extrabold text-indigo-700 dark:text-indigo-300">
                        <span>ຜົນລັບຫຼັງລວມ ({selectedMergeSources.length + 1} ບິນ → 1 ບິນ)</span>
                        <span className="px-1.5 py-0.5 rounded-full bg-indigo-50 dark:bg-indigo-500/20 text-[10px]">
                          {mergePlanPreview.merged.activeItemsCount} ລາຍການ ({mergePlanPreview.merged.totalQty} ຊິ້ນ)
                        </span>
                      </div>
                      <div className="grid grid-cols-3 gap-1.5 text-center bg-slate-50 dark:bg-slate-800/80 rounded-lg p-2 tabular-nums">
                        <div>
                          <span className="block text-[9.5px] font-bold text-slate-400">ຍອດຂາຍລວມ</span>
                          <span className="text-xs font-black text-slate-900 dark:text-white">
                            {Math.round(mergePlanPreview.merged.totalSales).toLocaleString()} ₭
                          </span>
                        </div>
                        <div>
                          <span className="block text-[9.5px] font-bold text-slate-400">ມັດຈຳລວມ</span>
                          <span className="text-xs font-black text-amber-600 dark:text-amber-400">
                            {Math.round(mergePlanPreview.merged.deposit).toLocaleString()} ₭
                          </span>
                        </div>
                        <div>
                          <span className="block text-[9.5px] font-bold text-slate-400">ຄ້າງຈ່າຍ</span>
                          <span
                            className={`text-xs font-black ${
                              mergePlanPreview.merged.remainingBalance > 0
                                ? 'text-rose-600 dark:text-rose-400'
                                : 'text-emerald-600 dark:text-emerald-400'
                            }`}
                          >
                            {mergePlanPreview.merged.remainingBalance > 0
                              ? `${Math.round(mergePlanPreview.merged.remainingBalance).toLocaleString()} ₭`
                              : 'ຄົບແລ້ວ'}
                          </span>
                        </div>
                      </div>
                      <p className="text-[10px] font-semibold text-amber-700 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/30 border border-amber-200/80 dark:border-amber-700/40 rounded-lg px-2.5 py-1.5 leading-snug">
                        ⚠️ ບິນຕົ້ນທາງ {selectedMergeSources.length} ບິນທີ່ເລືອກຈະຖືກຍ້າຍມາລວມໃສ່ #{order.id.slice(-8).toUpperCase()} ແລະ ລຶບບິນເດີມອອກອັດຕະໂນມັດ
                      </p>
                      <button
                        type="button"
                        disabled={isMerging}
                        onClick={handleConfirmMerge}
                        className="w-full py-2.5 px-3 rounded-xl bg-gradient-to-r from-indigo-600 to-teal-600 hover:from-indigo-700 hover:to-teal-700 text-white text-xs font-extrabold shadow-md shadow-indigo-500/20 flex items-center justify-center gap-1.5 active:scale-[0.98] transition-all cursor-pointer disabled:opacity-50"
                      >
                        {isMerging ? (
                          <>
                            <span className="w-3.5 h-3.5 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                            <span>ກຳລັງລວມບິນ...</span>
                          </>
                        ) : (
                          <>
                            <ArrowsPointingInIcon className="w-4 h-4 stroke-[2.2]" />
                            <span>ຢືນຢັນລວມ {selectedMergeSources.length} ບິນເຂົ້າບິນນີ້</span>
                          </>
                        )}
                      </button>
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {/* ── Divider between Per-Bill Permission & Shop-Wide Bill Message Settings ── */}
          <div className="flex items-center gap-2 shrink-0">
            <div className="h-px flex-1 bg-slate-200/80 dark:bg-slate-800" />
            <span className="text-[10.5px] font-extrabold text-slate-400 dark:text-slate-500 uppercase tracking-wider">
              ຕັ້ງຄ່າຂໍ້ຄວາມບິນ (ທົ່ວທັງຮ້ານ)
            </span>
            <div className="h-px flex-1 bg-slate-200/80 dark:bg-slate-800" />
          </div>

          {/* Segmented Tab Controls */}
          <div className="grid grid-cols-2 p-1 bg-slate-100 dark:bg-slate-800 rounded-2xl gap-1 shrink-0">
            <button
              type="button"
              onClick={() => setSettingsTab('order')}
              className={`py-2 px-3 rounded-xl text-xs font-bold transition-all flex items-center justify-center gap-1.5 cursor-pointer ${
                settingsTab === 'order'
                  ? 'bg-white dark:bg-slate-900 text-indigo-600 dark:text-indigo-400 shadow-sm'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <span>📦 ຂໍ້ຄວາມຮັບອໍເດີ</span>
            </button>
            <button
              type="button"
              onClick={() => setSettingsTab('arrival')}
              className={`py-2 px-3 rounded-xl text-xs font-bold transition-all flex items-center justify-center gap-1.5 cursor-pointer ${
                settingsTab === 'arrival'
                  ? 'bg-white dark:bg-slate-900 text-indigo-600 dark:text-indigo-400 shadow-sm'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <span>🌷 ຂໍ້ຄວາມເຄື່ອງມາຮອດ</span>
            </button>
          </div>

          {/* Section 1: 🟢 ສ່ວນທີ່ທ່ານສາມາດປັບແຕ່ງໄດ້ (Editable) */}
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-black text-emerald-700 dark:text-emerald-400 flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
                🟢 ສ່ວນທີ່ສາມາດປັບແຕ່ງຂໍ້ຄວາມໄດ້ຕາມໃຈ
              </span>
              <span className="text-[10px] text-slate-400 font-medium">ແກ້ໄຂໄດ້ທັນທີ</span>
            </div>

            {settingsTab === 'order' ? (
              <div className="space-y-3">
                <div>
                  <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                    ✏️ ຂໍ້ຄວາມຫົວບິນ (ຄຳຢືນຢັນຮັບອໍເດີ):
                  </label>
                  <input
                    type="text"
                    value={tempOrderHeaderMsg}
                    onChange={(e) => setTempOrderHeaderMsg(e.target.value)}
                    placeholder="ຕົວຢ່າງ: ✅️ຢືນຢັນຮັບອໍເດີເເລ້ວ"
                    className="w-full px-3 py-2.5 text-xs sm:text-sm rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-200 outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20 font-sans"
                  />
                  <p className="text-[10px] text-slate-400 mt-1">
                    * ວັນທີ ແລະ ເບີໂທລູກຄ້າ ຈະຕໍ່ທ້າຍອັດຕະໂນມັດ ເຊັ່ນ: &quot;{tempOrderHeaderMsg || DEFAULT_BILL_ORDER_HEADER} {autoDateStr}&quot;
                  </p>
                </div>

                <div>
                  <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                    ✏️ ຂໍ້ຄວາມທ້າຍບິນຮັບອໍເດີ (ໝາຍເຫດ / ເງື່ອນໄຂຮ້ານ):
                  </label>
                  <textarea
                    value={tempOrderFooterNote}
                    onChange={(e) => setTempOrderFooterNote(e.target.value)}
                    rows={2}
                    placeholder="ຕົວຢ່າງ: ⚠️ ງົດຍົກເລີກທຸກກໍລະນີນ່າ ທາງຮ້ານຈະສັ່ງຂອງເຂົ້າມາຕາມອໍເດີ້ຈິງ💗"
                    className="w-full p-2.5 text-xs sm:text-sm rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-200 outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20 resize-y font-sans"
                  />
                  <p className="text-[10px] text-slate-400 mt-1">
                    * ຂໍ້ຄວາມທ້າຍບິນນີ້ ຈະສະແດງສະເພາະບິນ &quot;ຮັບອໍເດີ&quot; ເທົ່ານັ້ນ
                  </p>
                </div>
              </div>
            ) : (
              <div className="space-y-3">
                <div>
                  <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                    ✏️ ຂໍ້ຄວາມແຈ້ງເຄື່ອງມາຮອດ & ການໂອນເງິນ:
                  </label>
                  <textarea
                    value={tempArrivalMsg}
                    onChange={(e) => setTempArrivalMsg(e.target.value)}
                    rows={4}
                    placeholder="ຕົວຢ່າງ: ສະບາຍດີ ສິນຄ້າຂອງລູກຄ້າມາຮອດແລ້ວເດີ້🌷&#10;✅️ສາມາດໂອນຍອດທີ່ເຫລືອໄດ້ເລີຍ&#10;📌ສໍາລັບປາຍທາງໂອນມັດຈໍາ20,000"
                    className="w-full p-2.5 text-xs sm:text-sm rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-200 outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20 resize-y font-sans"
                  />
                  <p className="text-[10px] text-slate-400 mt-1">
                    * ສາມາດພິມເລກບັນຊີ ຫຼື ຄຳແນະນຳການໂອນເງິນຂອງຮ້ານໃສ່ໄດ້ຕາມຕ້ອງການ
                  </p>
                </div>

                <div>
                  <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                    ✏️ ຂໍ້ຄວາມທ້າຍບິນເຄື່ອງມາຮອດ (ໝາຍເຫດ / ຄຳແນະນຳຈັດສົ່ງ):
                  </label>
                  <textarea
                    value={tempArrivalFooterNote}
                    onChange={(e) => setTempArrivalFooterNote(e.target.value)}
                    rows={2}
                    placeholder="ຕົວຢ່າງ: 📦 ລູກຄ້າສາມາດແຈ້ງສະຖານທີ່ຈັດສົ່ງ ຫຼື ຫຼັກຖານການໂອນໄດ້ເລີຍເດີ້ ຂອບໃຈທີ່ອຸດໜູນຮ້ານເຮົາ💗"
                    className="w-full p-2.5 text-xs sm:text-sm rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-200 outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20 resize-y font-sans"
                  />
                  <p className="text-[10px] text-slate-400 mt-1">
                    * ຂໍ້ຄວາມທ້າຍບິນນີ້ ຈະສະແດງສະເພາະບິນ &quot;ເຄື່ອງມາຮອດແລ້ວ&quot; ເທົ່ານັ້ນ
                  </p>
                </div>
              </div>
            )}
          </div>

          {/* Section 2: 🔒 ສ່ວນຂອງລະບົບອັດຕະໂນມັດ (Locked / Auto-generated) */}
          <div className="bg-slate-50 dark:bg-slate-800/60 rounded-2xl p-3 border border-slate-200/80 dark:border-slate-700/80 space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-black text-amber-700 dark:text-amber-400 flex items-center gap-1.5">
                <span>🔒</span>
                <span>ສ່ວນລະບົບອັດຕະໂນມັດ (ບໍ່ສາມາດແກ້ໄຂແບບຄົງທີ່)</span>
              </span>
              <span className="text-[10px] bg-amber-100 dark:bg-amber-900/40 text-amber-800 dark:text-amber-300 px-1.5 py-0.5 rounded-md font-bold">
                Auto Generated
              </span>
            </div>
            <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed">
              ລາຍການຕໍ່ໄປນີ້ ລະບົບຈະດຶງຂໍ້ມູນມາສ້າງໃຫ້ອັດຕະໂນມັດຕາມແຕ່ລະອໍເດີ:
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 text-[11px] text-slate-600 dark:text-slate-300">
              <div className="flex items-center gap-1.5 bg-white dark:bg-slate-900/80 p-2 rounded-xl border border-slate-200/60 dark:border-slate-700/50">
                <span>📦</span>
                <span className="truncate"><b>ລາຍການສິນຄ້າ & ລາຄາ</b> (ຕາມອໍເດີ)</span>
              </div>
              <div className="flex items-center gap-1.5 bg-white dark:bg-slate-900/80 p-2 rounded-xl border border-slate-200/60 dark:border-slate-700/50">
                <span>💰</span>
                <span className="truncate"><b>ມັດຈຳ & ຄ້າງຈ່າຍ</b> (ຄິດໄລ່ເອງ)</span>
              </div>
              <div className="flex items-center gap-1.5 bg-white dark:bg-slate-900/80 p-2 rounded-xl border border-slate-200/60 dark:border-slate-700/50">
                <span>🔗</span>
                <span className="truncate"><b>ລິ້ງຕື່ມທີ່ຢູ່ຈັດສົ່ງ</b> (ສະເພາະເຄື່ອງມາຮອດ)</span>
              </div>
              <div className="flex items-center gap-1.5 bg-white dark:bg-slate-900/80 p-2 rounded-xl border border-slate-200/60 dark:border-slate-700/50">
                <span>📞</span>
                <span className="truncate"><b>ເບີໂທ & ວັນທີ</b> (ຂອງລູກຄ້າ)</span>
              </div>
            </div>
          </div>

          {/* Section 3: 👁️ ຕົວຢ່າງຂໍ້ຄວາມທີ່ລູກຄ້າຈະໄດ້ຮັບ (Live Real-time Preview) */}
          <div className="space-y-1.5">
            <span className="text-[11px] font-bold text-slate-600 dark:text-slate-300 flex items-center gap-1.5">
              <span>👁️</span>
              <span>ຕົວຢ່າງຂໍ້ຄວາມທີ່ຈະສົ່ງໃຫ້ລູກຄ້າຕົວຈິງ:</span>
            </span>

            <div className="bg-slate-900 text-slate-100 p-3 sm:p-3.5 rounded-2xl text-[11px] sm:text-xs font-mono leading-relaxed space-y-2 border border-slate-800 max-h-48 overflow-y-auto scrollbar-thin">
              {/* Top Custom Header */}
              <div className="bg-emerald-950/60 border border-emerald-500/30 p-2 rounded-xl text-emerald-300 whitespace-pre-wrap">
                <span className="text-[9px] font-sans font-bold bg-emerald-500/20 text-emerald-300 px-1.5 py-0.5 rounded-md inline-block mb-1">
                  ✏️ ສ່ວນຫົວ (ແກ້ໄຂໄດ້)
                </span>
                <div>
                  {settingsTab === 'order'
                    ? `${(tempOrderHeaderMsg.trim() || DEFAULT_BILL_ORDER_HEADER)} ${autoDateStr}\nເບີໂທ:${customerPhoneShort}`
                    : (tempArrivalMsg.trim() || DEFAULT_BILL_ARRIVAL_MSG)
                  }
                </div>
              </div>

              {/* Middle Auto System */}
              <div className="bg-slate-800/80 border border-slate-700/80 p-2 rounded-xl text-slate-300 space-y-1">
                <span className="text-[9px] font-sans font-bold bg-slate-700 text-slate-300 px-1.5 py-0.5 rounded-md inline-block mb-1">
                  🔒 ສ່ວນລະບົບດຶງອັດຕະໂນມັດ
                </span>
                <div className="opacity-80">-----------------------------</div>
                <div>📦ລາຍການສິນຄ້າ</div>
                <div>1.{order.items?.[0]?.name || 'ສິນຄ້າຕົວຢ່າງ'}: {(order.items?.[0]?.price || 10000).toLocaleString()}</div>
                <div className="opacity-80">-----------------------------</div>
                {deposit > 0 && <div>💌ໂອນມັດຈໍາເເລ້ວ: {deposit.toLocaleString()}</div>}
                <div>⛔️ຄ້າງຈ່າຍ: {remaining.toLocaleString()}</div>
                {settingsTab === 'arrival' && shippingLink && (
                  <>
                    <div className="opacity-80">-----------------------------</div>
                    <div className="truncate text-sky-400">🔗 ລິ້ງຕື່ມຂໍ້ມູນທີ່ຢູ່ຈັດສົ່ງ: {shippingLink}</div>
                  </>
                )}
              </div>

              {/* Bottom Custom Footer */}
              {((settingsTab === 'order' ? tempOrderFooterNote : tempArrivalFooterNote).trim()) && (
                <div className="bg-amber-950/60 border border-amber-500/30 p-2 rounded-xl text-amber-300 whitespace-pre-wrap">
                  <span className="text-[9px] font-sans font-bold bg-amber-500/20 text-amber-300 px-1.5 py-0.5 rounded-md inline-block mb-1">
                    ✏️ ສ່ວນທ້າຍບິນ ({settingsTab === 'order' ? 'ຮັບອໍເດີ' : 'ເຄື່ອງມາຮອດ'})
                  </span>
                  <div>-----------------------------</div>
                  <div>{(settingsTab === 'order' ? tempOrderFooterNote : tempArrivalFooterNote).trim()}</div>
                </div>
              )}
            </div>
          </div>
        </BaseModal>
      )}
    </BaseModal>
  );
}

// SHIPPING MODAL (ปรับดีไซน์)
// ═══════════════════════════════════════════════════════════════════════
