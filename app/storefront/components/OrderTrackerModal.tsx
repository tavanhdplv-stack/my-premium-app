'use client';

import React, { useState, useEffect, useMemo } from 'react';
import {
  X,
  Search,
  Package,
  PackageCheck,
  Clock,
  Truck,
  CheckCircle,
  CheckCircle2,
  XCircle,
  FileText,
  ChevronDown,
  ChevronUp,
  RotateCcw,
  PhoneCall,
  MessageCircle,
  Maximize2,
  MapPin,
  QrCode,
  CreditCard,
  ShoppingCart,
  ShieldCheck,
} from 'lucide-react';
import { StorefrontOrder, OrderStatus, StorefrontSettings } from '../types';
import {
  formatKip,
  StoreStorage,
  subscribeToStorefrontRealtime,
  formatLaoPhone,
  getCleanPhoneDial,
  getWhatsAppNumber,
} from '../storeData';

interface OrderTrackerModalProps {
  isOpen: boolean;
  onClose: () => void;
  initialOrderId?: string;
  shopId?: string;
  settings?: StorefrontSettings;
}

const STATUS_STEPS = [
  { key: 'pending' as OrderStatus, stepNum: 1, label: 'ໄດ້ຮັບອໍເດີ', desc: 'ລໍຖ້າກວດສອບ', icon: ShoppingCart },
  { key: 'preparing' as OrderStatus, stepNum: 2, label: 'ກຳລັງກຽມເຄື່ອງ', desc: 'ແພັກສິນຄ້າ', icon: PackageCheck },
  { key: 'shipping' as OrderStatus, stepNum: 3, label: 'ກຳລັງຈັດສົ່ງ', desc: 'ມອບໃຫ້ຂົນສົ່ງແລ້ວ', icon: Truck },
  { key: 'completed' as OrderStatus, stepNum: 4, label: 'ຈັດສົ່ງສຳເລັດ', desc: 'ລູກຄ້າໄດ້ຮັບແລ້ວ', icon: CheckCircle2 },
];

export const getStatusBannerInfo = (order: StorefrontOrder) => {
  const rawNote = (order.statusNote || '')
    .replace(/\[SHOP:[^\]]+\]/g, '')
    .replace(/ກວດສອບສະລິບ(ໂອນເງິນ)?ຮຽບຮ້ອຍແລ້ວ\s*✅?/g, '')
    .replace(/\(ກຳລັງກຽມເຄື່ອງຈັດສົ່ງ\)/g, '')
    .replace(/\(ກຳລັງກຽມເຄື່ອງ\)/g, '')
    .trim();

  if (order.status === 'pending') {
    return {
      icon: Clock,
      theme: 'bg-amber-500/10 dark:bg-amber-950/40 border-amber-300/60 dark:border-amber-800/60 text-amber-900 dark:text-amber-200',
      iconBg: 'bg-amber-500/20 text-amber-600 dark:text-amber-400',
      title: order.paymentMethod === 'cod' ? 'ລໍຖ້າຮ້ານກວດສອບ' : 'ລໍຖ້າກວດສອບບິນ',
      badge: 'ລໍຖ້າ',
      badgeColor: 'bg-amber-500/20 text-amber-700 dark:text-amber-300',
      subtitle: rawNote || 'ຮ້ານກຳລັງກວດສອບອໍເດີ',
    };
  }

  if (order.status === 'preparing') {
    return {
      icon: ShieldCheck,
      theme: 'bg-emerald-500/10 dark:bg-emerald-950/40 border-emerald-300/60 dark:border-emerald-800/60 text-emerald-900 dark:text-emerald-200',
      iconBg: 'bg-emerald-500/20 text-emerald-600 dark:text-emerald-400',
      title: 'ກວດສອບບິນແລ້ວ',
      badge: 'ຖືກຕ້ອງ',
      badgeColor: 'bg-emerald-500/20 text-emerald-700 dark:text-emerald-300',
      subtitle: rawNote || 'ກຳລັງກຽມເຄື່ອງຈັດສົ່ງ',
    };
  }

  if (order.status === 'shipping') {
    return {
      icon: Truck,
      theme: 'bg-blue-500/10 dark:bg-blue-950/40 border-blue-300/60 dark:border-blue-800/60 text-blue-900 dark:text-blue-200',
      iconBg: 'bg-blue-500/20 text-blue-600 dark:text-blue-400',
      title: 'ກຳລັງຈັດສົ່ງ',
      badge: 'ກຳລັງສົ່ງ',
      badgeColor: 'bg-blue-500/20 text-blue-700 dark:text-blue-300',
      subtitle: rawNote || (order.shippingCarrier ? `ຂົນສົ່ງ: ${getShortCarrierName(order.shippingCarrier)}` : 'ສິນຄ້າກຳລັງເດີນທາງ'),
    };
  }

  if (order.status === 'completed') {
    return {
      icon: CheckCircle2,
      theme: 'bg-emerald-500/10 dark:bg-emerald-950/40 border-emerald-300/60 dark:border-emerald-800/60 text-emerald-900 dark:text-emerald-200',
      iconBg: 'bg-emerald-500/20 text-emerald-600 dark:text-emerald-400',
      title: 'ຈັດສົ່ງສຳເລັດ',
      badge: 'ສຳເລັດ',
      badgeColor: 'bg-emerald-500/20 text-emerald-700 dark:text-emerald-300',
      subtitle: rawNote || 'ຂອບໃຈທີ່ອຸດໜູນຮ້ານເຮົາ',
    };
  }

  // cancelled
  return {
    icon: XCircle,
    theme: 'bg-rose-500/10 dark:bg-rose-950/40 border-rose-300/60 dark:border-rose-800/60 text-rose-900 dark:text-rose-200',
    iconBg: 'bg-rose-500/20 text-rose-600 dark:text-rose-400',
    title: 'ອໍເດີຖືກຍົກເລີກ',
    badge: 'ຍົກເລີກ',
    badgeColor: 'bg-rose-500/20 text-rose-700 dark:text-rose-300',
    subtitle: rawNote || 'ຕິດຕໍ່ຮ້ານຄ້າຫາກມີຂໍ້ສົງໄສ',
  };
};

export const getReassuringStatusNote = (order: StorefrontOrder) => {
  const banner = getStatusBannerInfo(order);
  return `${banner.title} • ${banner.subtitle}`;
};

export const getShortCarrierName = (carrier?: string) => {
  if (!carrier) return '';
  return carrier
    .replace(/^ຈັດສົ່ງ\s*/, '')
    .replace(/\s*\([^)]*\)/, '')
    .trim();
};

export default function OrderTrackerModal({
  isOpen,
  onClose,
  initialOrderId,
  shopId = 'namfon',
  settings,
}: OrderTrackerModalProps) {
  const [query, setQuery] = useState('');
  const [trackPhone, setTrackPhone] = useState('');
  const [trackError, setTrackError] = useState('');
  const [expandedOrderId, setExpandedOrderId] = useState<string | null>(initialOrderId || null);
  const [orders, setOrders] = useState<StorefrontOrder[]>(() => StoreStorage.getOrders(shopId));
  const [isLoading, setIsLoading] = useState(false);
  const [, setIsRealtime] = useState(false);
  const [enlargedImage, setEnlargedImage] = useState<{
    url: string;
    title: string;
    subtitle?: string;
  } | null>(null);

  const currentSettings = settings || StoreStorage.getSettingsLocal(shopId);
  const storePhone = currentSettings.shopPhone || (shopId === 'namfon' ? '020 5579 6816' : '');
  const dialPhone = getCleanPhoneDial(storePhone);
  const waNumber = getWhatsAppNumber(storePhone);
  const displayPhone = formatLaoPhone(storePhone);

  // Sync device-local orders + scoped refresh for this customer's own order IDs (never loads full table)
  useEffect(() => {
    if (!isOpen) return;
    let isMounted = true;
    setIsLoading(true);
    setTrackError('');
    setQuery('');
    const savedPhone =
      typeof window !== 'undefined' ? (localStorage.getItem('store_customer_phone') || '') : '';
    if (savedPhone) setTrackPhone(savedPhone);

    if (initialOrderId) {
      setExpandedOrderId(initialOrderId);
    }

    const localOrders = StoreStorage.getOrders(shopId);
    setOrders(localOrders);

    const refreshOwnOrders = async () => {
      const targetIds = Array.from(
        new Set([initialOrderId, ...StoreStorage.getMyOrderIds()].filter(Boolean) as string[])
      ).slice(0, 5);
      if (savedPhone.replace(/\D/g, '').length >= 7 && targetIds.length > 0) {
        const refreshed = await Promise.all(
          targetIds.map((id) => StoreStorage.trackOrder(shopId, id, savedPhone))
        );
        if (isMounted) {
          const valid = refreshed.filter(Boolean) as StorefrontOrder[];
          if (valid.length > 0) {
            setOrders((prev) => {
              const map = new Map(prev.map((o) => [o.id, o]));
              valid.forEach((v) => map.set(v.id, { ...map.get(v.id), ...v }));
              return Array.from(map.values()).sort(
                (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
              );
            });
          }
        }
      }
      if (isMounted) setIsLoading(false);
    };
    refreshOwnOrders();

    // Set up Realtime listener on Supabase singleton broadcast
    const unsubscribe = subscribeToStorefrontRealtime(
      (payload) => {
        if (!isMounted) return;
        const { orderId, status, note, updatedAt } = payload || {};
        if (orderId) {
          setOrders((prev) =>
            prev.map((o) =>
              o.id === orderId
                ? {
                    ...o,
                    status: status !== undefined ? status : o.status,
                    statusNote: note !== undefined ? note : o.statusNote,
                    updatedAt: updatedAt || new Date().toISOString(),
                  }
                : o
            )
          );
        }
      },
      undefined,
      undefined,
      shopId
    );

    // Window event listener for in-app updates
    const handleLocalUpdate = (e: any) => {
      if (!isMounted) return;
      const { orderId, status, note } = e.detail || {};
      if (orderId) {
        setOrders((prev) =>
          prev.map((o) =>
            o.id === orderId
              ? {
                  ...o,
                  status: status !== undefined ? status : o.status,
                  statusNote: note !== undefined ? note : o.statusNote,
                  updatedAt: new Date().toISOString(),
                }
              : o
          )
        );
      }
    };
    window.addEventListener('storefront_order_updated', handleLocalUpdate);

    return () => {
      isMounted = false;
      unsubscribe();
      window.removeEventListener('storefront_order_updated', handleLocalUpdate);
    };
  }, [isOpen, shopId, initialOrderId]);

  // Scoped server lookup: requires BOTH order ID and matching customer phone
  const handleScopedTrackSearch = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    setTrackError('');
    const qId = query.trim();
    const qPhone = (trackPhone || savedCustomerPhone || '').replace(/\D/g, '');
    if (qId.length < 4 || qPhone.length < 7) {
      setTrackError('ກະລຸນາປ້ອນລະຫັດອໍເດີ ແລະ ເບີໂທທີ່ໃຊ້ສັ່ງຊື້ (ຢ່າງໜ້ອຍ 7 ຕົວເລກ)');
      return;
    }
    setIsLoading(true);
    try {
      const found = await StoreStorage.trackOrder(shopId, qId, qPhone);
      if (!found) {
        setTrackError('ບໍ່ພົບອໍເດີ ຫຼື ເບີໂທບໍ່ຕົງກັບລະຫັດອໍເດີນີ້');
        return;
      }
      setOrders((prev) => [found, ...prev.filter((o) => o.id !== found.id)]);
      setExpandedOrderId(found.id);
    } finally {
      setIsLoading(false);
    }
  };

  const handleManualRefresh = async () => {
    const phoneToUse = trackPhone || savedCustomerPhone;
    const targetIds = Array.from(
      new Set([expandedOrderId, ...StoreStorage.getMyOrderIds()].filter(Boolean) as string[])
    ).slice(0, 5);
    if (!phoneToUse || targetIds.length === 0) {
      setOrders(StoreStorage.getOrders(shopId));
      return;
    }
    setIsLoading(true);
    try {
      const refreshed = await Promise.all(
        targetIds.map((id) => StoreStorage.trackOrder(shopId, id, phoneToUse))
      );
      const valid = refreshed.filter(Boolean) as StorefrontOrder[];
      if (valid.length > 0) {
        setOrders((prev) => {
          const map = new Map(prev.map((o) => [o.id, o]));
          valid.forEach((v) => map.set(v.id, { ...map.get(v.id), ...v }));
          return Array.from(map.values());
        });
      }
    } finally {
      setIsLoading(false);
    }
  };

  // Retrieve order IDs placed on THIS specific device
  const myOrderIds = useMemo(() => StoreStorage.getMyOrderIds(), [orders, isOpen]);

  // Retrieve remembered customer phone and name on THIS specific device
  const savedCustomerPhone = useMemo(() => {
    if (typeof window === 'undefined') return '';
    return (localStorage.getItem('store_customer_phone') || '').replace(/\D/g, '');
  }, [isOpen]);

  const savedCustomerName = useMemo(() => {
    if (typeof window === 'undefined') return '';
    return (localStorage.getItem('store_customer_name') || '').trim();
  }, [isOpen]);

  // Filter orders:
  // 1. If customer typed a search query: match query against order ID, phone, or name
  // 2. If no query: strictly show orders belonging to this device/account (by order ID or customer phone)
  const filteredOrders = useMemo(() => {
    if (query.trim()) {
      const q = query.trim().toLowerCase();
      return orders.filter(
        (order) =>
          (order.id || '').toLowerCase().includes(q) ||
          (order.customerPhone || '').includes(q) ||
          (order.customerName || '').toLowerCase().includes(q)
      );
    }
    return orders.filter((order) => {
      if (initialOrderId && order.id === initialOrderId) return true;
      if (myOrderIds.includes(order.id)) return true;
      if (savedCustomerPhone && savedCustomerPhone.length >= 7) {
        const orderPhoneClean = (order.customerPhone || '').replace(/\D/g, '');
        if (orderPhoneClean && (orderPhoneClean.includes(savedCustomerPhone) || savedCustomerPhone.includes(orderPhoneClean))) {
          return true;
        }
      }
      return false;
    });
  }, [orders, query, myOrderIds, initialOrderId, savedCustomerPhone]);

  if (!isOpen) return null;

  const getStepIndex = (status: OrderStatus) => {
    switch (status) {
      case 'pending':
        return 0;
      case 'preparing':
        return 1;
      case 'shipping':
        return 2;
      case 'completed':
        return 3;
      case 'cancelled':
        return -1;
      default:
        return 0;
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-2.5 sm:p-4 md:p-6 bg-black/60 backdrop-blur-sm">
      <div
        className="relative w-full max-w-2xl bg-white dark:bg-slate-900 rounded-2xl sm:rounded-3xl shadow-2xl border border-slate-200 dark:border-slate-800 flex flex-col max-h-[92vh] sm:max-h-[90vh] overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header: Clean, balanced, mobile-proportional */}
        <div className="p-3 sm:p-4 border-b border-slate-200 dark:border-slate-800 bg-slate-50/90 dark:bg-slate-800/80">
          <div className="flex items-center justify-between gap-2.5">
            <div className="flex items-center gap-2.5 min-w-0 flex-1">
              <div className="w-9 h-9 sm:w-10 sm:h-10 rounded-xl bg-gradient-to-tr from-teal-500 via-emerald-500 to-teal-600 text-white flex items-center justify-center shrink-0 shadow-sm shadow-teal-500/25">
                <Package className="w-5 h-5 stroke-[2.3]" />
              </div>

              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2">
                  <h2 className="text-sm sm:text-base font-black text-slate-900 dark:text-white truncate">
                    ຕິດຕາມສະຖານະອໍເດີ
                  </h2>
                  <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full text-[10px] font-bold bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20 shrink-0 whitespace-nowrap">
                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse"></span>
                    <span>Realtime</span>
                  </span>
                </div>
                <p className="text-[11px] sm:text-xs text-slate-500 dark:text-slate-400 font-medium truncate mt-0.5">
                  {query.trim()
                    ? `ຜົນການຄົ້ນຫາ (${filteredOrders.length} ລາຍການ)`
                    : savedCustomerName
                    ? `ອໍເດີຂອງ: ${savedCustomerName} (${filteredOrders.length} ລາຍການ)`
                    : `ອໍເດີຂອງທ່ານໃນເຄື່ອງນີ້ (${filteredOrders.length} ລາຍການ)`}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-1 shrink-0">
              <button
                type="button"
                onClick={handleManualRefresh}
                disabled={isLoading}
                title="ໂຫຼດຂໍ້ມູນໃໝ່"
                className="w-8.5 h-8.5 rounded-xl text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200 hover:bg-slate-200/60 dark:hover:bg-slate-700/60 flex items-center justify-center transition-colors cursor-pointer active:scale-95"
              >
                <RotateCcw className={`w-4 h-4 ${isLoading ? 'animate-spin text-teal-600' : ''}`} />
              </button>
              <button
                type="button"
                onClick={onClose}
                className="w-8.5 h-8.5 rounded-xl text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200 hover:bg-slate-200/60 dark:hover:bg-slate-700/60 flex items-center justify-center transition-colors cursor-pointer active:scale-95"
                title="ປິດ"
              >
                <X className="w-4.5 h-4.5 stroke-[2.5]" />
              </button>
            </div>
          </div>
        </div>

        {/* Customer Account Profile Pill (Reassures customer that their profile & bills are safely preserved) */}
        {!query && (savedCustomerName || savedCustomerPhone) && (
          <div className="px-3 sm:px-4 py-2 bg-gradient-to-r from-teal-50/90 via-emerald-50/80 to-teal-50/90 dark:from-slate-800/90 dark:via-teal-950/40 dark:to-slate-800/90 border-b border-teal-200/60 dark:border-teal-800/40 flex items-center justify-between text-[11px] sm:text-xs">
            <div className="flex items-center gap-1.5 min-w-0">
              <div className="w-5 h-5 rounded-full bg-emerald-500 text-white flex items-center justify-center text-[10px] font-black shrink-0 shadow-2xs">
                ✓
              </div>
              <span className="font-bold text-slate-800 dark:text-slate-200 truncate">
                ບັນຊີ: <strong className="text-teal-700 dark:text-teal-300 font-black">{savedCustomerName || 'ລູກຄ້າ'}</strong>
                {savedCustomerPhone && (
                  <span className="text-slate-500 dark:text-slate-400 ml-1 font-mono">
                    ({savedCustomerPhone})
                  </span>
                )}
              </span>
            </div>
            <span className="text-[10px] sm:text-[11px] font-black text-emerald-600 dark:text-emerald-400 bg-emerald-500/10 px-2 py-0.5 rounded-full shrink-0">
              ບິນບັນທຶກອັດຕະໂນມັດ
            </span>
          </div>
        )}

        {/* Scoped Tracking Bar: Order ID + Phone verification */}
        <form
          onSubmit={handleScopedTrackSearch}
          className="px-3 sm:px-4 py-2 sm:py-2.5 border-b border-slate-100 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-2"
        >
          <div className="flex flex-col sm:flex-row gap-2">
            <div className="relative flex-1">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400 pointer-events-none" />
              <input
                type="text"
                value={query}
                onChange={(e) => {
                  setQuery(e.target.value);
                  setTrackError('');
                }}
                placeholder="ລະຫັດອໍເດີ (ເຊັ່ນ SF-...)"
                className="w-full h-9 sm:h-10 pl-9 pr-8 rounded-xl bg-slate-100/80 dark:bg-slate-800/80 border border-slate-200/80 dark:border-slate-700/80 text-slate-900 dark:text-white text-xs sm:text-sm font-medium outline-none focus:border-teal-500 focus:bg-white dark:focus:bg-slate-800 transition-all shadow-2xs"
              />
              {query && (
                <button
                  type="button"
                  onClick={() => {
                    setQuery('');
                    setTrackError('');
                  }}
                  className="absolute right-2 top-1/2 -translate-y-1/2 w-5.5 h-5.5 rounded-md bg-slate-200 dark:bg-slate-700 text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-white flex items-center justify-center transition-colors cursor-pointer"
                  title="ລ້າງການຄົ້ນຫາ"
                >
                  <X className="w-3.5 h-3.5 stroke-[2.5]" />
                </button>
              )}
            </div>
            <div className="flex gap-2">
              <input
                type="tel"
                value={trackPhone}
                onChange={(e) => {
                  setTrackPhone(e.target.value);
                  setTrackError('');
                }}
                placeholder="ເບີໂທຜູ້ສັ່ງຊື້"
                className="w-full sm:w-36 h-9 sm:h-10 px-3 rounded-xl bg-slate-100/80 dark:bg-slate-800/80 border border-slate-200/80 dark:border-slate-700/80 text-slate-900 dark:text-white text-xs sm:text-sm font-mono outline-none focus:border-teal-500 focus:bg-white dark:focus:bg-slate-800 transition-all shadow-2xs"
              />
              <button
                type="submit"
                disabled={isLoading}
                className="h-9 sm:h-10 px-3.5 rounded-xl bg-teal-600 hover:bg-teal-700 text-white text-xs font-black shrink-0 cursor-pointer disabled:opacity-50"
              >
                ກວດສອບ
              </button>
            </div>
          </div>
          {trackError && (
            <p className="text-[11px] font-bold text-rose-600 dark:text-rose-400">{trackError}</p>
          )}
        </form>

        {/* Orders List */}
        <div className="flex-1 overflow-y-auto p-3 sm:p-5 space-y-3 sm:space-y-4">
          {filteredOrders.length === 0 ? (
            <div className="text-center py-12 space-y-3">
              <div className="w-16 h-16 rounded-full bg-slate-100 dark:bg-slate-800 mx-auto flex items-center justify-center text-slate-400">
                <FileText className="w-8 h-8" />
              </div>
              <h3 className="text-base font-bold text-slate-700 dark:text-slate-300">
                {query ? 'ບໍ່ພົບອໍເດີທີ່ຕົງກັບການຄົ້ນຫາ' : 'ຍັງບໍ່ມີປະຫວັດການສັ່ງຊື້ໃນເຄື່ອງນີ້'}
              </h3>
              <p className="text-xs sm:text-sm text-slate-400 max-w-xs mx-auto">
                {query
                  ? 'ກວດສອບຄວາມຖືກຕ້ອງຂອງລະຫັດອໍເດີ ຫຼື ເບີໂທລະສັບຂອງທ່ານອີກຄັ້ງ'
                  : 'ຫາກທ່ານເຄີຍສັ່ງຊື້ແລ້ວ ສາມາດປ້ອນລະຫັດອໍເດີ ຫຼື ເບີໂທລະສັບດ້ານເທິງເພື່ອກວດສອບສະຖານະໄດ້'}
              </p>
            </div>
          ) : (
            filteredOrders.map((order) => {
              const currentStep = getStepIndex(order.status);
              const isCancelled = order.status === 'cancelled';
              const isExpanded = expandedOrderId === order.id;

              return (
                <div
                  key={order.id}
                  className="rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800/80 shadow-xs overflow-hidden transition-all"
                >
                  {/* Order Card Summary Header */}
                  <div
                    onClick={() => setExpandedOrderId(isExpanded ? null : order.id)}
                    className="p-3 sm:p-4 flex items-center justify-between gap-2.5 cursor-pointer hover:bg-slate-50/90 dark:hover:bg-slate-800 transition-colors"
                  >
                    <div className="space-y-1 min-w-0 flex-1">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-mono font-black text-xs sm:text-sm text-teal-600 dark:text-teal-400 truncate">
                          {order.id}
                        </span>
                        {/* Status Badge */}
                        <span
                          className={`text-[10px] sm:text-xs font-black px-2 sm:px-2.5 py-0.5 rounded-full shrink-0 shadow-2xs whitespace-nowrap ${
                            isCancelled
                              ? 'bg-rose-100 text-rose-700 dark:bg-rose-950/70 dark:text-rose-300'
                              : order.status === 'completed'
                              ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950/70 dark:text-emerald-300'
                              : 'bg-amber-100 text-amber-800 dark:bg-amber-950/70 dark:text-amber-300'
                          }`}
                        >
                          {order.status === 'pending' && 'ລໍຖ້າກວດສອບ'}
                          {order.status === 'preparing' && 'ກຳລັງກຽມເຄື່ອງ'}
                          {order.status === 'shipping' && 'ກຳລັງຈັດສົ່ງ'}
                          {order.status === 'completed' && 'ສຳເລັດແລ້ວ'}
                          {order.status === 'cancelled' && 'ຍົກເລີກແລ້ວ'}
                        </span>
                      </div>

                      <div className="text-[11px] sm:text-xs text-slate-500 dark:text-slate-400 font-medium flex items-center gap-1.5 truncate">
                        <span className="font-semibold text-slate-700 dark:text-slate-300 shrink-0">{order.customerName}</span>
                        <span>·</span>
                        <span className="truncate">{getShortCarrierName(order.shippingCarrier) || order.shippingCarrier}</span>
                        <span>·</span>
                        <span className="shrink-0">{new Date(order.createdAt).toLocaleDateString('lo-LA')}</span>
                      </div>
                    </div>

                    <div className="flex items-center gap-2 sm:gap-2.5 shrink-0">
                      <span className="text-sm sm:text-base font-black text-emerald-600 dark:text-emerald-400 font-mono whitespace-nowrap">
                        {formatKip(order.totalAmount)}
                      </span>
                      <div className="w-7 h-7 sm:w-8 sm:h-8 rounded-full bg-slate-100 dark:bg-slate-700/60 flex items-center justify-center text-slate-500 shrink-0">
                        {isExpanded ? (
                          <ChevronUp className="w-4 h-4 stroke-[2.5]" />
                        ) : (
                          <ChevronDown className="w-4 h-4 stroke-[2.5]" />
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Progress Stepper Timeline with Connecting Line (1)──────(2)──────(3)──────(4) */}
                  {!isCancelled && (
                    <div className="px-3 sm:px-5 pb-3.5 pt-3 border-t border-slate-100 dark:border-slate-700/60 bg-slate-50/50 dark:bg-slate-900/30">
                      <div className="relative text-center">
                        {/* Background Connector Lines Layer - 100% on the exact same horizontal plane, equal length, perfectly centered */}
                        <div className="absolute top-0 left-0 w-full h-10 pointer-events-none z-0">
                          {[0, 1, 2].map((idx) => {
                            const isSegDone = currentStep > idx;
                            const leftPercent = 25 + idx * 25; // 25%, 50%, 75%

                            return (
                              <div
                                key={idx}
                                className="absolute top-5 -translate-y-1/2 -translate-x-1/2 flex items-center justify-between w-9 sm:w-12 pointer-events-none"
                                style={{
                                  left: `${leftPercent}%`,
                                }}
                              >
                                {[0, 1, 2, 3].map((d) => (
                                  <span
                                    key={d}
                                    className={`h-[2.5px] w-[5.5px] sm:w-[7px] rounded-full transition-colors duration-500 ${
                                      isSegDone
                                        ? 'bg-teal-500 dark:bg-emerald-400 shadow-[0_0_6px_rgba(20,184,166,0.8)]'
                                        : 'bg-slate-300 dark:bg-slate-700'
                                    }`}
                                  />
                                ))}
                              </div>
                            );
                          })}
                        </div>

                        {/* Step Circles and Labels */}
                        <div className="grid grid-cols-4 gap-0 relative z-10">
                          {STATUS_STEPS.map((step, idx) => {
                            const isDone = currentStep >= idx;
                            const isCurrent = currentStep === idx;
                            const StepIcon = step.icon;

                            return (
                              <div key={step.key} className="relative flex flex-col items-center text-center group">
                                {/* Circle Container with fixed h-10 matching lines layer */}
                                <div className="relative w-full h-10 flex items-center justify-center">
                                  {/* Step Circle with Step Number Badge (1), (2), (3), (4) and Icon */}
                                  <div className="relative z-10">
                                    {/* Step Number Badge */}
                                    <span
                                      className={`absolute -top-1 -left-1 w-3.5 h-3.5 sm:w-4 sm:h-4 rounded-full text-[8px] sm:text-[9px] font-black flex items-center justify-center border-2 shadow-xs transition-colors z-20 ${
                                        isDone
                                          ? 'bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 border-white dark:border-slate-800'
                                          : 'bg-slate-300 dark:bg-slate-700 text-slate-600 dark:text-slate-300 border-white dark:border-slate-800'
                                      }`}
                                    >
                                      {step.stepNum}
                                    </span>

                                    {/* Step Circle with Icon */}
                                    <div
                                      className={`w-9 h-9 rounded-full flex items-center justify-center transition-all ${
                                        isDone
                                          ? 'bg-gradient-to-tr from-teal-600 to-emerald-500 text-white shadow-md shadow-teal-600/30 ring-2 ring-white dark:ring-slate-900'
                                          : 'bg-white dark:bg-slate-800 text-slate-400 dark:text-slate-500 border-2 border-slate-200 dark:border-slate-700 shadow-2xs'
                                      } ${isCurrent ? 'ring-3 ring-teal-500/35 scale-105 shadow-md shadow-teal-500/25' : ''}`}
                                    >
                                      <StepIcon className="w-3.5 h-3.5 sm:w-4 sm:h-4 stroke-[2.2]" />
                                    </div>
                                  </div>
                                </div>

                                {/* Step Label */}
                                <span
                                  className={`text-[9.5px] sm:text-[11px] font-bold mt-1.5 leading-tight transition-colors whitespace-nowrap ${
                                    isDone
                                      ? 'text-teal-700 dark:text-teal-300'
                                      : 'text-slate-400 dark:text-slate-500'
                                  }`}
                                >
                                  {step.label}
                                </span>
                              </div>
                            );
                          })}
                        </div>
                      </div>

                      {/* Compact Modern Status Banner with Clean Vector Icon */}
                      {(() => {
                        const banner = getStatusBannerInfo(order);
                        const BannerIcon = banner.icon;
                        return (
                          <div
                            className={`mt-3 px-3 py-2.5 rounded-2xl border shadow-2xs flex items-center gap-2.5 transition-all ${banner.theme}`}
                          >
                            <div className={`w-8 h-8 rounded-xl flex items-center justify-center shrink-0 shadow-2xs ${banner.iconBg}`}>
                              <BannerIcon className="w-4 h-4 stroke-[2.2]" />
                            </div>
                            <div className="min-w-0 flex-1">
                              <div className="flex items-center gap-1.5 leading-tight">
                                <span className="font-extrabold text-xs sm:text-[13px] tracking-tight">
                                  {banner.title}
                                </span>
                                <span className={`text-[9.5px] font-black px-1.5 py-0.2 rounded-md ${banner.badgeColor}`}>
                                  {banner.badge}
                                </span>
                              </div>
                              <p className="text-[11px] opacity-85 truncate mt-0.5 font-medium">
                                {banner.subtitle}
                              </p>
                            </div>
                          </div>
                        );
                      })()}
                    </div>
                  )}

                  {/* Expanded Order Details: Rich, Comprehensive & Touch-Friendly */}
                  {isExpanded && (
                    <div className="p-3 sm:p-4 bg-slate-50/80 dark:bg-slate-800/50 border-t-2 border-slate-100 dark:border-slate-700/80 space-y-3">
                      {/* Products List Section */}
                      <div>
                        <h4 className="text-xs sm:text-sm font-black text-slate-900 dark:text-white flex items-center gap-1.5 mb-2">
                          <ShoppingCart className="w-3.5 h-3.5 text-teal-500" />
                          <span>ລາຍການສິນຄ້າ ({order.items.length})</span>
                        </h4>
                        <div className="space-y-1.5">
                          {order.items.map((item, itemIdx) => (
                            <div
                              key={itemIdx}
                              className="flex items-center justify-between p-2.5 rounded-xl bg-white dark:bg-slate-900/90 border border-slate-200 dark:border-slate-700 shadow-2xs gap-2.5"
                            >
                              <div className="flex items-center gap-2.5 min-w-0 flex-1">
                                {/* Thumbnail with Tap-to-Zoom */}
                                <div
                                  onClick={() =>
                                    setEnlargedImage({
                                      url: item.image,
                                      title: item.name,
                                      subtitle: [
                                        item.selectedSize ? `ໄຊສ໌: ${item.selectedSize}` : '',
                                        item.selectedColor ? `ສີ: ${item.selectedColor}` : '',
                                        `ລາຄາ: ${formatKip(item.price)}`,
                                      ]
                                        .filter(Boolean)
                                        .join(' • '),
                                    })
                                  }
                                  className="relative w-12 h-12 sm:w-14 sm:h-14 rounded-lg overflow-hidden shrink-0 bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 cursor-pointer group shadow-2xs"
                                  title="ກົດເພື່ອເບິ່ງຮູບເຕັມຈໍ"
                                >
                                  <img
                                    src={item.image}
                                    alt={item.name}
                                    className="w-full h-full object-cover group-hover:scale-110 transition-transform duration-300"
                                  />
                                  <div className="absolute bottom-0.5 right-0.5 w-4 h-4 rounded bg-black/70 text-white flex items-center justify-center backdrop-blur-xs">
                                    <Maximize2 className="w-2.5 h-2.5 stroke-[2.5]" />
                                  </div>
                                </div>

                                {/* Item Info */}
                                <div className="min-w-0 flex-1">
                                  <h5 className="font-bold text-xs sm:text-sm text-slate-900 dark:text-white line-clamp-1 leading-snug">
                                    {item.name}
                                  </h5>
                                  <div className="flex flex-wrap items-center gap-1 mt-0.5">
                                    {item.selectedSize && (
                                      <span className="px-1.5 py-0.5 rounded-md bg-teal-50 dark:bg-teal-950/60 text-teal-700 dark:text-teal-300 border border-teal-200 dark:border-teal-800 text-[10px] font-bold">
                                        ໄຊສ໌: {item.selectedSize}
                                      </span>
                                    )}
                                    {item.selectedColor && (
                                      <span className="px-1.5 py-0.5 rounded-md bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-slate-700 text-[10px] font-bold">
                                        ສີ: {item.selectedColor}
                                      </span>
                                    )}
                                    <span className="text-[10px] sm:text-xs font-semibold text-slate-400">
                                      x {item.quantity} ({formatKip(item.price)}/ຊິ້ນ)
                                    </span>
                                  </div>
                                </div>
                              </div>

                              <div className="text-right shrink-0">
                                <span className="text-xs sm:text-sm font-black text-emerald-600 dark:text-emerald-400 font-mono whitespace-nowrap">
                                  {formatKip(item.price * item.quantity)}
                                </span>
                              </div>
                            </div>
                          ))}
                        </div>
                      </div>

                      {/* Financial Breakdown Card */}
                      <div className="bg-white dark:bg-slate-900/90 p-3 rounded-xl border border-slate-200 dark:border-slate-700 shadow-2xs space-y-1.5 text-xs sm:text-sm">
                        <div className="flex justify-between items-baseline font-black text-xs sm:text-sm text-slate-900 dark:text-white">
                          <span>ຍອດລວມທັງໝົດ:</span>
                          <span className="font-mono text-base sm:text-lg text-emerald-600 dark:text-emerald-400 whitespace-nowrap">
                            {formatKip(order.totalAmount)}
                          </span>
                        </div>
                      </div>

                      {/* Delivery Info Card */}
                      <div className="p-3 rounded-xl bg-white dark:bg-slate-900/90 border border-slate-200 dark:border-slate-700 shadow-2xs space-y-1">
                        <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider flex items-center gap-1">
                          <MapPin className="w-3 h-3 text-teal-500" />
                          <span>ຂໍ້ມູນຈັດສົ່ງ</span>
                        </span>
                        <div className="flex items-center justify-between gap-2 flex-wrap pt-0.5">
                          <span className="text-xs sm:text-sm font-black text-slate-900 dark:text-white">
                            {order.customerName}
                          </span>
                          <a
                            href={`tel:${getCleanPhoneDial(order.customerPhone)}`}
                            className="text-xs font-bold text-teal-600 dark:text-teal-400 hover:underline flex items-center gap-1"
                          >
                            📞 {order.customerPhone}
                          </a>
                        </div>
                        <div className="text-[11px] sm:text-xs font-medium text-slate-600 dark:text-slate-300 leading-normal">
                          {order.villageAndDetails}, {order.district}, {order.province}
                        </div>
                        <div className="text-[11px] sm:text-xs font-bold text-slate-500 dark:text-slate-400 pt-0.5 flex items-center gap-1.5 flex-wrap">
                          <Truck className="w-3 h-3 text-slate-400" />
                          <span className="flex items-center gap-1">
                            ຂົນສົ່ງ:
                            {(order.shippingCarrier?.includes('HAL') || order.shippingCarrier?.includes('ຮຸ່ງອາລຸນ')) && (
                              <img src="/hal_logo_official.jpg?v=6" alt="HAL" className="w-3.5 h-3.5 object-contain bg-[#E51A22] rounded-xs inline-block" />
                            )}
                            {(order.shippingCarrier?.toLowerCase().includes('anousith') || order.shippingCarrier?.includes('ອານຸສິດ')) && (
                              <img src="/anousith_logo.png?v=1" alt="Anousith" className="w-3.5 h-3.5 object-contain bg-white rounded-xs inline-block" />
                            )}
                            <strong className="text-slate-700 dark:text-slate-200">{order.shippingCarrier}</strong>
                          </span>
                        </div>
                      </div>

                      {/* Combined Payment Method & Payment Slip in ONE Single Box */}
                      <div className="p-3 rounded-xl bg-white dark:bg-slate-900/90 border border-slate-200 dark:border-slate-700 shadow-2xs space-y-2">
                        <div className="flex items-center justify-between gap-1.5 flex-wrap">
                          <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider flex items-center gap-1">
                            <CreditCard className="w-3 h-3 text-teal-500" />
                            <span>ການຊຳລະເງິນ & ສະລິບ</span>
                          </span>
                          <span
                            className={`text-[10px] font-bold px-2 py-0.5 rounded-full flex items-center gap-1 ${
                              order.status === 'pending'
                                ? 'bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300'
                                : 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300'
                            }`}
                          >
                            {order.status === 'pending' ? (
                              <>
                                <span>⏳</span>
                                <span>ລໍຖ້າກວດສອບສະລິບ</span>
                              </>
                            ) : (
                              <>
                                <CheckCircle2 className="w-3 h-3 stroke-[2.5]" />
                                <span>ກວດສອບສະລິບແລ້ວ</span>
                              </>
                            )}
                          </span>
                        </div>

                        {/* Combined Inner Row: Details on Left, Compact Slip Thumbnail on Right */}
                        <div className="flex items-center justify-between gap-2.5">
                          <div className="space-y-1 flex-1 min-w-0">
                            <div className="text-xs sm:text-sm font-black text-slate-900 dark:text-white">
                              {order.paymentMethod === 'bcel_qr' ? 'ໂອນຜ່ານ BCEL One' : 'ເກັບເງິນປາຍທາງ (COD)'}
                            </div>
                            <div className="text-xs text-slate-500 dark:text-slate-400 font-medium">
                              ຍອດຊຳລະ: <strong className="text-emerald-600 dark:text-emerald-400 font-mono font-black whitespace-nowrap">{formatKip(order.totalAmount)}</strong>
                            </div>
                            {order.paymentSlipUrl ? (
                              <div className="space-y-0.5 pt-0.5">
                                {order.status !== 'pending' && (
                                  <div className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800/60 text-[10px] font-bold">
                                    <CheckCircle2 className="w-2.5 h-2.5 text-emerald-600 dark:text-emerald-400 stroke-[3]" />
                                    <span>ສະລິບຖືກຕ້ອງ</span>
                                  </div>
                                )}
                                <div className="text-[10px] sm:text-[11px] text-teal-600 dark:text-teal-400 font-bold flex items-center gap-1">
                                  <Maximize2 className="w-2.5 h-2.5 stroke-[2.5]" />
                                  <span>ແຕະຮູບສະລິບເພື່ອເບິ່ງເຕັມຈໍ</span>
                                </div>
                              </div>
                            ) : (
                              <div className="text-[10px] text-slate-400 italic">
                                (ບໍ່ມີສະລິບ / ເກັບເງິນປາຍທາງ)
                              </div>
                            )}
                          </div>

                          {/* Compact Slip Thumbnail with 1-Tap Full-Screen Lightbox */}
                          {order.paymentSlipUrl && (
                            <div
                              onClick={() =>
                                setEnlargedImage({
                                  url: order.paymentSlipUrl!,
                                  title: `ສະລິບໂອນເງິນ: ${order.id}`,
                                  subtitle: `ຍອດເງິນ: ${formatKip(order.totalAmount)} · ${order.customerName}`,
                                })
                              }
                              className="relative w-16 h-22 sm:w-20 sm:h-28 rounded-lg overflow-hidden border-2 border-teal-500/50 dark:border-teal-500/70 shrink-0 shadow-sm cursor-pointer group"
                              title="ກົດເພື່ອເບິ່ງສະລິບເຕັມຈໍ"
                            >
                              <img
                                src={order.paymentSlipUrl}
                                alt="Payment Slip"
                                className="w-full h-full object-cover group-hover:scale-108 transition-transform duration-300"
                              />
                              <div className="absolute inset-0 bg-black/20 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center">
                                <div className="w-6 h-6 rounded-full bg-black/70 text-white flex items-center justify-center shadow">
                                  <Maximize2 className="w-3.5 h-3.5" />
                                </div>
                              </div>
                              <div className="absolute bottom-0.5 right-0.5 px-1 py-0.5 rounded bg-black/75 text-white text-[8px] font-black flex items-center gap-0.5 backdrop-blur-xs">
                                <Maximize2 className="w-2 h-2" />
                                <span>ເຕັມຈໍ</span>
                              </div>
                            </div>
                          )}
                        </div>
                      </div>

                      {/* Store Contact Boxes: Side-by-Side Box (1) & Box (2) */}
                      <div className="pt-1.5 border-t border-slate-200 dark:border-slate-700/80">
                        <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block mb-2">
                          ຕິດຕໍ່ຮ້ານຄ້າໂດຍກົງ (Contact Store)
                        </span>
                        {(dialPhone || waNumber) && (
                        <div className="grid grid-cols-2 gap-2">
                          {/* Box (1): Call Store */}
                          {dialPhone && (
                          <a
                            href={`tel:${dialPhone}`}
                            className="p-2.5 sm:p-3 rounded-xl bg-gradient-to-br from-emerald-500/15 via-emerald-500/5 to-transparent hover:from-emerald-500/25 text-slate-800 dark:text-white border border-emerald-500/30 flex flex-col items-center justify-center text-center gap-1 active:scale-95 transition-all shadow-2xs group cursor-pointer"
                          >
                            <div className="w-8 h-8 rounded-full bg-emerald-500 text-white flex items-center justify-center shadow-sm shadow-emerald-500/30 group-hover:scale-110 transition-transform">
                              <PhoneCall className="w-4 h-4 stroke-[2.3]" />
                            </div>
                            <span className="text-xs font-black text-emerald-700 dark:text-emerald-300">
                              ໂທຫາຮ້ານ
                            </span>
                            <span className="text-[10px] font-mono font-bold text-slate-500 dark:text-slate-400 truncate max-w-full">
                              {displayPhone}
                            </span>
                          </a>
                          )}

                          {/* Box (2): Chat WhatsApp */}
                          {waNumber && (
                          <a
                            href={`https://wa.me/${waNumber}?text=${encodeURIComponent(
                              `ສະບາຍດີ, ຕ້ອງການສອບຖາມສະຖານະອໍເດີ: ${order.id}\nຊື່ລູກຄ້າ: ${order.customerName}\nຍອດເງິນ: ${formatKip(order.totalAmount)}`
                            )}`}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="p-2.5 sm:p-3 rounded-xl bg-gradient-to-br from-teal-500/15 via-teal-500/5 to-transparent hover:from-teal-500/25 text-slate-800 dark:text-white border border-teal-500/30 flex flex-col items-center justify-center text-center gap-1 active:scale-95 transition-all shadow-2xs group cursor-pointer"
                          >
                            <div className="w-8 h-8 rounded-full bg-gradient-to-tr from-teal-500 to-emerald-500 text-white flex items-center justify-center shadow-sm shadow-teal-500/30 group-hover:scale-110 transition-transform">
                              <MessageCircle className="w-4 h-4 stroke-[2.3]" />
                            </div>
                            <span className="text-xs font-black text-teal-700 dark:text-teal-300">
                              ແຊັດ WhatsApp
                            </span>
                            <span className="text-[10px] font-bold text-teal-600 dark:text-teal-400">
                              ສອບຖາມດ່ວນ 24/7
                            </span>
                          </a>
                          )}
                        </div>
                        )}
                      </div>
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>
      </div>

      {/* Full-Screen Image Lightbox Modal */}
      {enlargedImage && (
        <div
          className="fixed inset-0 z-[120] bg-black/95 backdrop-blur-xl flex flex-col items-center justify-between p-4 sm:p-6 animate-in fade-in duration-200 select-none"
          onClick={() => setEnlargedImage(null)}
        >
          {/* Header */}
          <div className="w-full max-w-4xl flex items-center justify-between text-white pt-2 pb-2">
            <div className="min-w-0 pr-4">
              <h4 className="text-base sm:text-lg font-black truncate text-white drop-shadow">
                {enlargedImage.title}
              </h4>
              {enlargedImage.subtitle && (
                <p className="text-xs sm:text-sm font-bold text-teal-400 mt-0.5">
                  {enlargedImage.subtitle}
                </p>
              )}
            </div>
            <button
              type="button"
              onClick={() => setEnlargedImage(null)}
              className="p-3 rounded-full bg-white/20 hover:bg-white/30 text-white backdrop-blur-md active:scale-90 transition-all cursor-pointer shadow-lg shrink-0"
              title="ປິດ"
            >
              <X className="w-6 h-6 stroke-[2.5]" />
            </button>
          </div>

          {/* Centered Image */}
          <div
            className="flex-1 w-full max-w-4xl flex items-center justify-center p-2 relative"
            onClick={(e) => e.stopPropagation()}
          >
            <img
              src={enlargedImage.url}
              alt={enlargedImage.title}
              className="max-h-[75vh] max-w-full w-auto h-auto object-contain rounded-2xl shadow-2xl border border-white/10"
            />
          </div>

          {/* Footer hint */}
          <div className="text-xs text-white/60 pb-2 text-center">
            ແຕະບ່ອນຫວ່າງ ຫຼື ກົດປຸ່ມ ✕ ເພື່ອປິດ
          </div>
        </div>
      )}
    </div>
  );
}
