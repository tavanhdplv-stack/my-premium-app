'use client';

import React, { Suspense, useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { supabase } from '@/app/lib/supabase';
import { normalizeLaoPhone, getWhatsAppNumber, formatPhoneWithZero } from '@/app/lib/phoneUtils';
import {
  fetchShopBrandingForOrder,
  isShippingEditableByCustomer,
  SHIPPING_TRACKING_STEPS,
  getShippingTrackingStage,
} from '@/app/lib/orderLinkUtils';
import { decodeShortCodeToHexPrefix, extractShortCodeFromPathname } from '@/app/lib/shortLinkUtils';
import { copyToClipboard } from '@/app/lib/clipboard';
import { getItemImageUrl, uploadImageDirect } from '@/app/lib/uploadImage';
import { fetchWithTimeout } from '@/app/lib/fetchWithTimeout';
import { ResilientImage } from '@/app/components/ResilientImage';
import {
  CustomerDepositClaim,
  parseDepositClaim,
  setDepositClaimInNotes,
  hasDepositClaimLockedTag,
  markDepositClaimLockedInNotes,
  computeAutoPreparingStatusUpdate,
  validateCustomerDepositInput,
  computeEffectiveRemainingCod,
} from '@/app/lib/depositClaimUtils';
import {
  TransportPhones,
  EMPTY_TRANSPORT_PHONES,
  resolveSenderPhoneForTransport,
  getEnabledTransportCarriers,
  findTransportCarrier,
  getCarrierPaymentRule,
  formatCarrierRuleBadge,
  computeCarrierRequiredTransfer,
} from '@/app/lib/transportPhones';
import {
  type ShopBankAccount,
  resolveShopBankAccounts,
} from '@/app/lib/bankAccounts';
import {
  OrderDiscount,
  parseOrderDiscount,
  computeDiscountAmount,
  getDiscountLabel,
} from '@/app/lib/discountUtils';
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
import WhatsAppIcon from '@/app/storefront/components/WhatsAppIcon';
import {
  Truck,
  MapPin,
  Phone,
  User,
  Package,
  CheckCircle2,
  AlertCircle,
  Building2,
  Home,
  Check,
  ArrowLeft,
  ArrowRight,
  Copy,
  ExternalLink,
  Lock,
  ShieldCheck,
  X,
  Wallet,
  Upload,
  Clock,
  Loader2,
  ChevronDown,
  ChevronUp,
  Download,
  Sparkles,
  FileCheck2,
} from 'lucide-react';

const PROVINCES = [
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

interface OrderItem {
  id?: string;
  name: string;
  description?: string;
  qty: number;
  price: number;
  imageUrl?: string;
  image_url?: string;
  image?: string;
  status?: string;
}

interface OrderData {
  id: string;
  customer_name: string;
  phone: string;
  customer_phone?: string;
  transport?: string;
  village?: string;
  district?: string;
  province?: string;
  image_url?: string;
  items?: OrderItem[];
  total_sales?: number;
  deposit?: number;
  payment_method?: string;
  discount?: OrderDiscount | null;
  depositClaim?: CustomerDepositClaim | null;
  depositClaimLocked?: boolean;
  order_date?: string;
  status?: string;
  created_at?: string;
}

function ShippingContent() {
  const searchParams = useSearchParams();
  const queryOrderId = searchParams.get('id') || searchParams.get('orderId') || '';
  const queryPublicToken = (searchParams.get('token') || '').trim();
  const queryShortCode = (searchParams.get('c') || '').trim();
  const pathShortCode = useMemo(
    () => (typeof window !== 'undefined' ? extractShortCodeFromPathname(window.location.pathname, 's') : ''),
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
  const [saveError, setSaveError] = useState('');
  const [order, setOrder] = useState<OrderData | null>(null);

  // Shop info (loaded strictly from server-resolved shop branding — never localStorage)
  const [shopSlug, setShopSlug] = useState('');
  const [shopName, setShopName] = useState('');
  const [shopPhone, setShopPhone] = useState('');
  const [shopLogo, setShopLogo] = useState<string>('');
  const [shopQrImage, setShopQrImage] = useState<string>('');
  const [shopAccountName, setShopAccountName] = useState<string>('');
  const [shopAccountNumber, setShopAccountNumber] = useState<string>('');
  const [shopBankAccounts, setShopBankAccounts] = useState<ShopBankAccount[]>([]);
  const [selectedBankIdx, setSelectedBankIdx] = useState(0);
  const [copiedBankAcct, setCopiedBankAcct] = useState(false);
  const [transportPhones, setTransportPhones] = useState<TransportPhones>(EMPTY_TRANSPORT_PHONES);

  // Form fields - NO DEFAULT transport so customer MUST choose!
  const [transport, setTransport] = useState<string>('');
  const [village, setVillage] = useState<string>('');
  const [district, setDistrict] = useState<string>('');
  const [province, setProvince] = useState<string>('');
  const [villageFocused, setVillageFocused] = useState(false);
  const [districtFocused, setDistrictFocused] = useState(false);
  const [addressAutoFillNote, setAddressAutoFillNote] = useState<string | null>(null);
  const [customerPhone, setCustomerPhone] = useState<string>('');
  const [phoneFocused, setPhoneFocused] = useState(false);
  const [customBranches, setCustomBranches] = useState<CustomLaoBranch[]>(() =>
    getCachedCustomLaoBranches()
  );

  useEffect(() => {
    let active = true;
    const refreshBranches = (force = false) => {
      void fetchCustomLaoBranches({ force }).then((rows) => {
        if (active) setCustomBranches(rows);
      });
    };
    refreshBranches(true);
    const onVisible = () => {
      if (document.visibilityState === 'visible') refreshBranches(false);
    };
    const onFocus = () => refreshBranches(false);
    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener('focus', onFocus);
    return () => {
      active = false;
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener('focus', onFocus);
    };
  }, []);

  // Optional customer deposit claim (pending shop verification — never mutates COD directly)
  const [showDepositClaim, setShowDepositClaim] = useState(false);
  const [claimedDepositInput, setClaimedDepositInput] = useState('');
  const [claimedSlipUrl, setClaimedSlipUrl] = useState('');
  const [uploadingSlip, setUploadingSlip] = useState(false);
  const [slipUploadError, setSlipUploadError] = useState('');

  const [attemptedSubmit, setAttemptedSubmit] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [lastGeneratedWaUrl, setLastGeneratedWaUrl] = useState('');
  const [lastGeneratedWaText, setLastGeneratedWaText] = useState('');
  const [copiedMsg, setCopiedMsg] = useState(false);
  const [enlargedImage, setEnlargedImage] = useState<{
    url: string;
    title?: string;
    subtitle?: string;
  } | null>(null);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setEnlargedImage(null);
    };
    if (enlargedImage) {
      document.body.style.overflow = 'hidden';
      window.addEventListener('keydown', handleKeyDown);
    } else {
      document.body.style.overflow = '';
    }
    return () => {
      document.body.style.overflow = '';
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [enlargedImage]);

  useEffect(() => {
    const shortHexPrefix = !queryOrderId && shortCode ? decodeShortCodeToHexPrefix(shortCode) : null;
    if (!queryOrderId && !shortHexPrefix) {
      setLoading(false);
      setErrorMsg('ບໍ່ພົບລະຫັດອໍເດີ ກະລຸນາກວດສອບລິ້ງທີ່ໄດ້ຮັບຈາກທາງຮ້ານ');
      return;
    }

    let cancelled = false;
    let inFlight = false;
    let liveChannel: ReturnType<typeof supabase.channel> | null = null;
    let realtimeSubscribed = false;

    const attachRealtime = (targetId: string) => {
      if (!targetId || liveChannel || cancelled) return;
      liveChannel = supabase
        .channel(`shipping_order_${targetId}`)
        .on(
          'postgres_changes',
          { event: 'UPDATE', schema: 'public', table: 'orders', filter: `id=eq.${targetId}` },
          () => {
            void fetchOrder(true);
          }
        )
        .subscribe((status) => {
          realtimeSubscribed = status === 'SUBSCRIBED';
        });
    };

    const fetchOrder = async (silent = false) => {
      if (silent && inFlight) return;
      inFlight = true;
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

        const sanitizedData: OrderData = {
          id: data.id,
          customer_name: data.customer_name,
          phone: data.phone,
          customer_phone: data.customer_phone,
          transport: data.transport,
          village: data.village,
          district: data.district,
          province: data.province,
          image_url: (data as any).image_url,
          total_sales: data.total_sales,
          deposit: data.deposit,
          payment_method: data.payment_method,
          discount: parseOrderDiscount(data.notes),
          depositClaim: parseDepositClaim(data.notes),
          depositClaimLocked:
            hasDepositClaimLockedTag(data.notes) || Boolean(parseDepositClaim(data.notes)),
          order_date: data.order_date,
          status: data.status,
          created_at: data.created_at,
          items: Array.isArray(data.items)
            ? data.items.map((it: any) => ({
                id: it.id,
                name: it.name,
                description: it.description,
                qty: it.qty,
                price: it.price,
                imageUrl: it.imageUrl,
                image_url: it.image_url,
                image: it.image,
                status: it.status,
              }))
            : [],
        };

        setOrder(sanitizedData);

        if (!silent) {
          const editable = isShippingEditableByCustomer(data.status);
          const hasExistingAddress = Boolean(data.village && data.district && data.province);
          // First-time customer must explicitly choose transport; returning customer editing address sees saved transport
          setTransport(editable && !hasExistingAddress ? '' : (data.transport || ''));

          setVillage(stripVillagePrefix(data.village || ''));
          setDistrict(stripDistrictPrefix(data.district || ''));
          setProvince(stripProvincePrefix(data.province || ''));
          setCustomerPhone(data.customer_phone || '');

          const existingClaim = parseDepositClaim(data.notes);
          if (existingClaim) {
            setClaimedDepositInput(String(existingClaim.amount));
            setClaimedSlipUrl(existingClaim.slipUrl || '');
          }

          const branding = await fetchShopBrandingForOrder(data);
          if (!cancelled) {
            setShopSlug(branding.shopSlug || '');
            setShopName(branding.shopName || '');
            setShopPhone(branding.shopPhone || '');
            if (branding.shopName && typeof document !== 'undefined') {
              document.title = `${branding.shopName} • ຕິດຕາມອໍເດີ & ທີ່ຢູ່ຈັດສົ່ງ`;
            }
            if (branding.shopLogo) setShopLogo(branding.shopLogo);
            if (branding.transportPhones) setTransportPhones(branding.transportPhones);
            if (branding.bcelQrImage) setShopQrImage(branding.bcelQrImage);
            if (branding.bcelAccountName) setShopAccountName(branding.bcelAccountName);
            if (branding.bcelAccountNumber) setShopAccountNumber(branding.bcelAccountNumber);
            const resolvedBanks = resolveShopBankAccounts({
              bankAccounts: branding.bankAccounts,
              bcelQrImage: branding.bcelQrImage,
              bcelAccountName: branding.bcelAccountName,
              bcelAccountNumber: branding.bcelAccountNumber,
            });
            setShopBankAccounts(resolvedBanks);
            setSelectedBankIdx(0);
          }
        }
      } catch (err: any) {
        if (!silent) {
          console.error('Error loading order:', err);
          setErrorMsg('ເກີດຂໍ້ຜິດພາດໃນການດຶງຂໍ້ມູນອໍເດີ ກະລຸນາລອງໃໝ່ອີກຄັ້ງ');
        }
      } finally {
        inFlight = false;
        if (!silent && !cancelled) {
          setLoading(false);
        }
      }
    };

    void fetchOrder(false);
    if (queryOrderId) {
      attachRealtime(queryOrderId);
    }

    // 2) Instant refresh when switching back to this tab/window or reconnecting
    const onFocusOrVisible = () => {
      if (document.visibilityState === 'visible') {
        void fetchOrder(true);
      }
    };
    window.addEventListener('focus', onFocusOrVisible);
    window.addEventListener('online', onFocusOrVisible);
    document.addEventListener('visibilitychange', onFocusOrVisible);

    // 3) Fallback 30s background sync ONLY if Realtime WebSocket isn't subscribed (avoids 12 queries/min per customer)
    const pollTimer = setInterval(() => {
      if (!realtimeSubscribed && document.visibilityState === 'visible') {
        void fetchOrder(true);
      }
    }, 30_000);

    return () => {
      cancelled = true;
      clearInterval(pollTimer);
      window.removeEventListener('focus', onFocusOrVisible);
      window.removeEventListener('online', onFocusOrVisible);
      document.removeEventListener('visibilitychange', onFocusOrVisible);
      if (liveChannel) supabase.removeChannel(liveChannel);
    };
  }, [queryOrderId, queryPublicToken, shortCode]);

  const parsedClaimAmount = (() => {
    const digits = claimedDepositInput.replace(/[^\d]/g, '');
    const n = Number(digits);
    return Number.isFinite(n) && n > 0 ? Math.round(n) : 0;
  })();

  const items = order?.items || [];
  const activeItems = items.filter((it) => it.status !== 'ຍົກເລີກອໍເດີ');
  const itemsSubtotal = activeItems.reduce(
    (sum, it) => sum + (Number(it.price) || 0) * Math.max(1, Number(it.qty) || 1),
    0
  );
  const discountAmount = computeDiscountAmount(itemsSubtotal, order?.discount);
  const totalSales = itemsSubtotal > 0 ? Math.max(0, itemsSubtotal - discountAmount) : Number(order?.total_sales || 0);
  const deposit = Number(order?.deposit || 0);
  const hasPartialDeposit = deposit > 0 && totalSales > 0 && deposit < totalSales;
  const isPaidOrder = Boolean(
    order &&
      (order.status === 'ໄດ້ຮັບເງິນແລ້ວ' ||
        order.status === 'ປິດບິນແລ້ວ' ||
        (order.payment_method === 'ຈ່າຍແລ້ວ' && !hasPartialDeposit))
  );
  const remaining = isPaidOrder ? 0 : Math.max(totalSales - deposit, 0);
  const hasExistingDepositClaim = Boolean(order?.depositClaim && order.depositClaim.amount > 0);
  const remainingAfterClaim = computeEffectiveRemainingCod({
    remainingBeforeClaim: remaining,
    claimedAmount: order?.depositClaim?.amount,
  });
  const selectedCarrierRule = getCarrierPaymentRule(transportPhones, transport);
  const carrierPaymentReq = computeCarrierRequiredTransfer({
    rule: selectedCarrierRule,
    totalSales,
    confirmedDeposit: deposit,
    remaining,
  });
  // Auto-expand transfer card when the chosen carrier requires deposit or full transfer
  const effectiveShowDeposit = showDepositClaim || carrierPaymentReq.mandatory;
  const depositValidation = validateCustomerDepositInput({
    mandatory: carrierPaymentReq.mandatory,
    amount: parsedClaimAmount,
    slipUrl: claimedSlipUrl,
    minAmount: carrierPaymentReq.requiredAmount,
    paymentMode: carrierPaymentReq.mode,
  });

  const baseFieldCount =
    (transport ? 1 : 0) +
    (village.trim() ? 1 : 0) +
    (district.trim() ? 1 : 0) +
    (province.trim() ? 1 : 0) +
    (customerPhone.trim() ? 1 : 0);
  const totalRequiredSteps = carrierPaymentReq.mandatory ? 6 : 5;
  const completedFieldCount =
    baseFieldCount + (carrierPaymentReq.mandatory && depositValidation.valid ? 1 : 0);
  const formProgressPct = Math.round((completedFieldCount / totalRequiredSteps) * 100);
  const isFormComplete = baseFieldCount === 5 && depositValidation.valid;

  const handleDownloadQrImage = async (url: string) => {
    if (!url) return;
    try {
      const res = await fetchWithTimeout(url, { mode: 'cors' }, 15_000);
      if (!res.ok) throw new Error('fetch failed');
      const blob = await res.blob();
      const objUrl = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = objUrl;
      a.download = `qr-${(shopName || 'shop').replace(/\s+/g, '-')}.png`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      setTimeout(() => URL.revokeObjectURL(objUrl), 2500);
    } catch {
      window.open(url, '_blank', 'noopener,noreferrer');
    }
  };

  const handleSlipFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setSlipUploadError('');
    setUploadingSlip(true);
    try {
      const url = await uploadImageDirect(file);
      if (!url || !/^https?:\/\//i.test(url)) {
        throw new Error('ອັບໂຫຼດຮູບສະລິບບໍ່ສຳເລັດ ກະລຸນາລອງໃໝ່');
      }
      setClaimedSlipUrl(url);
    } catch (err: any) {
      setSlipUploadError(err?.message || 'ອັບໂຫຼດຮູບສະລິບບໍ່ສຳເລັດ ກະລຸນາລອງໃໝ່');
    } finally {
      setUploadingSlip(false);
    }
  };

  const buildWhatsAppMessage = (
    orderData: OrderData,
    chosenTransport: string,
    vName: string,
    dName: string,
    pName: string,
    phoneInput: string,
    sName: string,
    sPhone: string,
    claimedDeposit?: CustomerDepositClaim | null
  ) => {
    const divider = '-----------------------------';
    const normPhone = phoneInput ? normalizeLaoPhone(phoneInput) : normalizeLaoPhone(orderData.phone);
    const itemsSub = (orderData.items || [])
      .filter((it) => it.status !== 'ຍົກເລີກອໍເດີ')
      .reduce(
        (s, it) => s + (Number(it.price) || 0) * Math.max(1, Number(it.qty) || 1),
        0
      );
    const discAmt = computeDiscountAmount(itemsSub, orderData.discount);
    const totalSalesVal = itemsSub > 0 ? Math.max(0, itemsSub - discAmt) : Number(orderData.total_sales || 0);
    const depositVal = Number(orderData.deposit || 0);
    const hasPartialDep = depositVal > 0 && totalSalesVal > 0 && depositVal < totalSalesVal;
    const remCod =
      orderData.status === 'ໄດ້ຮັບເງິນແລ້ວ' ||
      orderData.status === 'ປິດບິນແລ້ວ' ||
      (orderData.payment_method === 'ຈ່າຍແລ້ວ' && !hasPartialDep)
        ? 0
        : Math.max(totalSalesVal - depositVal, 0);
    const effectiveRemCod = computeEffectiveRemainingCod({
      remainingBeforeClaim: remCod,
      claimedAmount: claimedDeposit?.amount,
    });

    const lines = [
      sName || (shopSlug === 'namfon' ? 'ຮ້ານ ນໍ້າຝົນ' : 'ຮ້ານຄ້າ'),
      ...(sPhone ? [`ຜູ້ຝາກ: ${sPhone}`] : []),
      divider,
      `ຜູ້ຮັບ: ${(orderData.customer_name || 'ລູກຄ້າ').trim()}`,
      `ເບີໂທ: ${normPhone || '-'}`,
      `ສາຂາ: ${vName.trim() || '-'}`,
      `ບ້ານ: ${vName.trim() || '-'}`,
      `ເມືອງ: ${dName.trim() || '-'}`,
      `ແຂວງ: ${pName.trim() || '-'}`,
      `ຂົນສົ່ງ: ${chosenTransport.trim() || '-'}`,
      ...(claimedDeposit && claimedDeposit.amount > 0
        ? [
            `${hasPartialDep ? '💰 ໂອນຍອດທີ່ເຫຼືອແລ້ວ' : '💰 ໂອນມັດຈຳແລ້ວ'}: ${claimedDeposit.amount.toLocaleString()} ₭`,
            `💵 ຍອດຄ້າງຈ່າຍປາຍທາງ (COD): ${
              effectiveRemCod > 0
                ? `${effectiveRemCod.toLocaleString()} ₭`
                : '0 ₭ (ຊຳລະຄົບແລ້ວ ✅)'
            }`,
          ]
        : [
            `💵 ຍອດຄ້າງຈ່າຍປາຍທາງ (COD): ${
              effectiveRemCod > 0
                ? `${effectiveRemCod.toLocaleString()} ₭`
                : '0 ₭ (ຊຳລະຄົບແລ້ວ ✅)'
            }`,
          ]),
      divider,
      `ແຈ້ງຂໍ້ມູນຈັດສົ່ງສິນຄ້າແລ້ວເຈົ້າ 📦`,
    ];
    return lines.join('\n');
  };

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

  const inferredFromVillage = useMemo(
    () =>
      inferDistrictAndProvinceFromVillage(village, {
        currentProvince: province,
        customBranches,
      }),
    [village, province, customBranches]
  );

  const orderPhoneSuggestion = useMemo(() => {
    const raw = order?.phone || order?.customer_phone || '';
    if (!raw) return null;
    const norm = normalizeLaoPhone(raw);
    if (norm.replace(/\D/g, '').length < 7) return null;
    return {
      normalized: norm,
      display: formatPhoneWithZero(norm) || norm,
    };
  }, [order?.phone, order?.customer_phone]);

  const showQuickPastePhone = useMemo(() => {
    if (!phoneFocused || !orderPhoneSuggestion) return false;
    const typedDigits = customerPhone.replace(/\D/g, '');
    if (!typedDigits) return true;
    const normTyped = normalizeLaoPhone(customerPhone);
    if (normTyped === orderPhoneSuggestion.normalized) return false;
    const optDigits = orderPhoneSuggestion.normalized.replace(/\D/g, '');
    const dispDigits = orderPhoneSuggestion.display.replace(/\D/g, '');
    return optDigits.includes(typedDigits) || dispDigits.includes(typedDigits);
  }, [phoneFocused, customerPhone, orderPhoneSuggestion]);

  const handleVillageBlur = () => {
    setVillageFocused(false);
    const cleaned = stripVillagePrefix(village);
    const notes: string[] = [];
    if (cleaned && cleaned !== village.trim()) {
      setVillage(cleaned);
      notes.push('ຕັດຄຳນຳໜ້າ (ສາຂາ/ບ້ານ) ອອກອັດຕະໂນມັດ');
    } else if (cleaned !== village) {
      setVillage(cleaned);
    }
    if (cleaned) {
      const inferred = inferDistrictAndProvinceFromVillage(cleaned, {
        currentProvince: province,
        customBranches,
      });
      if (inferred) {
        let autoFilled = false;
        if (!district.trim()) {
          setDistrict(inferred.district);
          autoFilled = true;
        }
        if (!province.trim()) {
          setProvince(inferred.province);
          autoFilled = true;
        }
        if (autoFilled) {
          notes.push(`ຕື່ມ ເມືອງ ${inferred.district} • ${inferred.province} ອັດຕະໂນມັດ`);
        }
      }
    }
    if (notes.length > 0) setAddressAutoFillNote(notes.join(' · '));
  };

  const handleDistrictBlur = () => {
    setDistrictFocused(false);
    const cleaned = stripDistrictPrefix(district);
    const notes: string[] = [];
    if (cleaned && cleaned !== district.trim()) {
      setDistrict(cleaned);
      notes.push('ຕັດຄຳວ່າ "ເມືອງ" ອອກອັດຕະໂນມັດ');
    } else if (cleaned !== district) {
      setDistrict(cleaned);
    }
    if (cleaned && !province.trim()) {
      const inferred = inferProvinceFromDistrict(cleaned);
      if (inferred) {
        setDistrict(inferred.district);
        setProvince(inferred.province);
        notes.push(`ເລືອກແຂວງ ${inferred.province} ອັດຕະໂນມັດ`);
      }
    }
    if (notes.length > 0) setAddressAutoFillNote(notes.join(' · '));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setAttemptedSubmit(true);
    setSaveError('');

    if (!orderId || !order) return;
    if (!isShippingEditableByCustomer(order.status)) {
      setSaveError('ອໍເດີນີ້ຖືກຈັດສົ່ງ ຫຼື ປິດແລ້ວ ບໍ່ສາມາດແກ້ໄຂຂໍ້ມູນຈັດສົ່ງໄດ້');
      return;
    }

    // Strict validation: ALL 4 fields are mandatory
    if (!transport) {
      const el = document.getElementById('transport-section');
      if (el) el.scrollIntoView({ behavior: 'smooth', block: 'center' });
      return;
    }
    if (!village.trim()) {
      const el = document.getElementById('village-input');
      if (el) {
        el.scrollIntoView({ behavior: 'smooth', block: 'center' });
        el.focus();
      }
      return;
    }
    if (!district.trim()) {
      const el = document.getElementById('district-input');
      if (el) {
        el.scrollIntoView({ behavior: 'smooth', block: 'center' });
        el.focus();
      }
      return;
    }
    if (!province.trim()) {
      const el = document.getElementById('province-input');
      if (el) {
        el.scrollIntoView({ behavior: 'smooth', block: 'center' });
        el.focus();
      }
      return;
    }
    if (!customerPhone.trim()) {
      const el = document.getElementById('phone-input');
      if (el) {
        el.scrollIntoView({ behavior: 'smooth', block: 'center' });
        el.focus();
      }
      return;
    }

    if (uploadingSlip) {
      setSaveError('ກະລຸນາລໍຖ້າອັບໂຫຼດຮູບສະລິບໃຫ້ສຳເລັດກ່ອນ');
      return;
    }

    if (!depositValidation.valid) {
      setShowDepositClaim(true);
      if (
        depositValidation.reason === 'missing_amount' ||
        depositValidation.reason === 'below_minimum'
      ) {
        const amtEl = document.getElementById('deposit-amount-input');
        if (amtEl) {
          amtEl.scrollIntoView({ behavior: 'smooth', block: 'center' });
          amtEl.focus();
          return;
        }
      }
      const depEl = document.getElementById('deposit-claim-section');
      if (depEl) depEl.scrollIntoView({ behavior: 'smooth', block: 'center' });
      return;
    }

    setSaving(true);
    try {
      const normalizedPhone = customerPhone.trim() ? normalizeLaoPhone(customerPhone) : null;
      const cleanedVillage = stripVillagePrefix(village);
      const cleanedDistrict = stripDistrictPrefix(district);
      const cleanedProvince = stripProvincePrefix(province);
      if (cleanedVillage !== village) setVillage(cleanedVillage);
      if (cleanedDistrict !== district) setDistrict(cleanedDistrict);
      if (cleanedProvince !== province) setProvince(cleanedProvince);
      const shouldSubmitClaim = parsedClaimAmount > 0 && Boolean(claimedSlipUrl);

      const { data: rpcRes, error: updateErr } = await supabase.rpc('update_public_shipping', {
        p_order_id: orderId,
        p_transport: transport.trim(),
        p_village: cleanedVillage,
        p_district: cleanedDistrict,
        p_province: cleanedProvince,
        p_customer_phone: normalizedPhone,
        p_deposit_claim_amount: shouldSubmitClaim ? parsedClaimAmount : null,
        p_deposit_claim_slip_url: shouldSubmitClaim ? claimedSlipUrl : null,
        p_auto_promote_preparing: true,
        ...(publicToken ? { p_token: publicToken } : {}),
      });

      if (updateErr) {
        const msg = String(updateErr.message || '');
        if (msg.includes('ORDER_LOCKED:')) {
          const lockedStatus = msg.split('ORDER_LOCKED:')[1]?.trim() || order.status || '';
          setOrder((prev) => (prev ? { ...prev, status: lockedStatus } : prev));
          setSaveError(
            `ອໍເດີນີ້ຢູ່ໃນສະຖານະ "${lockedStatus}" ແລ້ວ ບໍ່ສາມາດແກ້ໄຂທີ່ຢູ່ຜ່ານລິ້ງນີ້ໄດ້`
          );
          return;
        }
        throw updateErr;
      }

      const resObj = (rpcRes && typeof rpcRes === 'object' ? rpcRes : {}) as Record<string, any>;
      const nextNotesStr = typeof resObj.notes === 'string' ? resObj.notes : undefined;
      const finalClaim: CustomerDepositClaim | null =
        nextNotesStr !== undefined
          ? parseDepositClaim(nextNotesStr)
          : shouldSubmitClaim
          ? {
              amount: parsedClaimAmount,
              slipUrl: claimedSlipUrl,
              claimedAt: new Date().toISOString(),
            }
          : order.depositClaim || null;

      const statusPromo = computeAutoPreparingStatusUpdate({
        status: order.status,
        items: order.items || [],
      });
      const resolvedNextStatus =
        typeof resObj.status === 'string' && resObj.status ? resObj.status : statusPromo.nextStatus;

      // Update local state
      const updatedOrder: OrderData = {
        ...order,
        transport: transport.trim(),
        village: cleanedVillage,
        district: cleanedDistrict,
        province: cleanedProvince,
        customer_phone: normalizedPhone || undefined,
        depositClaim: finalClaim,
        depositClaimLocked: false,
        ...(resolvedNextStatus
          ? {
              status: resolvedNextStatus,
              ...(statusPromo.shouldUpdate && statusPromo.nextItems
                ? { items: statusPromo.nextItems }
                : {}),
            }
          : {}),
      };
      setOrder(updatedOrder);

      // Build WhatsApp message & URL strictly to THIS order's shop (never fall back to primary admin for other shops)
      const effectiveShopPhone = shopPhone || (shopSlug === 'namfon' ? '020 5579 6816' : '');
      const resolvedSenderPhone =
        formatPhoneWithZero(
          resolveSenderPhoneForTransport(
            transport.trim(),
            transportPhones,
            effectiveShopPhone
          )
        ) || effectiveShopPhone;
      const waText = buildWhatsAppMessage(
        updatedOrder,
        transport.trim(),
        cleanedVillage,
        cleanedDistrict,
        cleanedProvince,
        normalizedPhone || order.phone,
        shopName,
        resolvedSenderPhone,
        finalClaim
      );
      const waNum = getWhatsAppNumber(effectiveShopPhone);
      const waUrl = waNum
        ? `https://api.whatsapp.com/send?phone=${waNum}&text=${encodeURIComponent(waText)}`
        : `https://api.whatsapp.com/send?text=${encodeURIComponent(waText)}`;

      setLastGeneratedWaText(waText);
      setLastGeneratedWaUrl(waUrl);
      setSubmitted(true);
      window.scrollTo({ top: 0, behavior: 'smooth' });

      // Automatically jump/open WhatsApp to the seller's number
      try {
        const waWin = window.open(waUrl, '_blank');
        if (!waWin || waWin.closed || typeof waWin.closed === 'undefined') {
          window.location.href = waUrl;
        }
      } catch {
        window.location.href = waUrl;
      }
    } catch (err: any) {
      console.error('Error saving shipping address:', err);
      setSaveError(err?.message || 'ເກີດຂໍ້ຜິດພາດໃນການບັນທຶກ ກະລຸນາລອງໃໝ່');
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-gradient-to-b from-slate-50 to-slate-100 flex flex-col items-center justify-center p-4">
        <div className="w-12 h-12 border-4 border-emerald-500/20 border-t-emerald-600 rounded-full animate-spin mb-4" />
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
            <p className="text-xs sm:text-sm text-slate-500 mt-1 leading-relaxed">{errorMsg}</p>
          </div>
          <p className="text-[11px] text-slate-400 mt-2">
            ກະລຸນາຕິດຕໍ່ທາງຮ້ານເພື່ອຂໍລິ້ງໃໝ່ ຫຼື ກວດສອບຄວາມຖືກຕ້ອງຂອງລິ້ງ
          </p>
        </div>
      </div>
    );
  }

  const isShippingLocked = !isShippingEditableByCustomer(order.status);
  const orderCode = `#${String(order.id).slice(-8).toUpperCase()}`;
  const displayTransport = (order.transport || transport || '').trim();
  const displayVillage = (order.village || village || '').trim();
  const displayDistrict = (order.district || district || '').trim();
  const displayProvince = (order.province || province || '').trim();
  const displayDeliveryPhone = (order.customer_phone || customerPhone || order.phone || '').trim();
  const hasSavedShippingInfo = Boolean(
    displayTransport || displayVillage || displayDistrict || displayProvince
  );
  const shopWhatsAppContactUrl = shopPhone
    ? `https://api.whatsapp.com/send?phone=${getWhatsAppNumber(shopPhone)}&text=${encodeURIComponent(
        `ສະບາຍດີ ຕ້ອງການສອບຖາມກ່ຽວກັບອໍເດີ ${orderCode} (${order.customer_name || 'ລູກຄ້າ'})`
      )}`
    : '';

  // Success Confirmation Screen (one-time submission — locked after submit)
  if (submitted) {
    const effectiveShopPhone = shopPhone || (shopSlug === 'namfon' ? '020 5579 6816' : '');
    const waTextToCopy =
      lastGeneratedWaText ||
      buildWhatsAppMessage(
        order,
        transport,
        village,
        district,
        province,
        customerPhone || order.phone,
        shopName,
        effectiveShopPhone
      );
    const fallbackWaNum = getWhatsAppNumber(effectiveShopPhone);
    const waUrlToUse =
      lastGeneratedWaUrl ||
      (fallbackWaNum
        ? `https://api.whatsapp.com/send?phone=${fallbackWaNum}&text=${encodeURIComponent(waTextToCopy)}`
        : `https://api.whatsapp.com/send?text=${encodeURIComponent(waTextToCopy)}`);

    return (
      <div className="min-h-screen bg-gradient-to-b from-emerald-50/50 via-slate-50 to-slate-100 py-5 px-3 sm:px-6 flex flex-col items-center justify-center">
        <div className="max-w-md w-full bg-white rounded-[26px] p-5 sm:p-6 shadow-xl border border-emerald-100/90 flex flex-col gap-4 relative overflow-hidden">
          <div className="absolute top-0 inset-x-0 h-1.5 bg-gradient-to-r from-emerald-400 to-teal-500" />

          {/* Compact Success Header */}
          <div className="flex flex-col items-center text-center gap-1.5 pt-1">
            <div className="relative mb-0.5">
              <div className="w-14 h-14 rounded-2xl bg-emerald-50 text-emerald-600 flex items-center justify-center shadow-xs overflow-hidden border border-emerald-200">
                {shopLogo ? (
                  <img src={shopLogo} alt={shopName || 'Shop Logo'} className="w-full h-full object-cover" />
                ) : (
                  <CheckCircle2 className="w-8 h-8 stroke-[2.5]" />
                )}
              </div>
              {shopLogo && (
                <div className="absolute -bottom-1 -right-1 w-5 h-5 bg-emerald-500 text-white rounded-full flex items-center justify-center border-2 border-white shadow-xs">
                  <CheckCircle2 className="w-3.5 h-3.5 stroke-[3]" />
                </div>
              )}
            </div>
            <h1 className="text-lg sm:text-xl font-black text-slate-900 tracking-tight">
              ບັນທຶກທີ່ຢູ່ສຳເລັດ!
            </h1>
            <p className="text-xs font-semibold text-slate-400">
              {shopName || 'ທາງຮ້ານ'}
            </p>
          </div>

          {/* Sleek WhatsApp + Copy Action Row */}
          <div className="flex items-center gap-2">
            <a
              href={waUrlToUse}
              target="_blank"
              rel="noopener noreferrer"
              className="flex-1 inline-flex items-center justify-center gap-2 h-11 px-4 rounded-2xl bg-[#25D366] hover:bg-[#20bd5a] active:scale-[0.98] text-white font-extrabold text-[13px] shadow-md shadow-[#25D366]/20 transition-all cursor-pointer"
            >
              <WhatsAppIcon className="w-4 h-4 fill-white shrink-0" />
              <span>ສົ່ງຫາ WhatsApp ຮ້ານ</span>
            </a>

            <button
              type="button"
              onClick={() => {
                void copyToClipboard(waTextToCopy);
                setCopiedMsg(true);
                setTimeout(() => setCopiedMsg(false), 2000);
              }}
              className="inline-flex items-center justify-center gap-1.5 h-11 px-3.5 rounded-2xl bg-slate-100 hover:bg-slate-200/80 active:scale-[0.98] text-slate-700 font-bold text-xs transition-all cursor-pointer shrink-0"
              title="ຄັດລອກຂໍ້ຄວາມ"
            >
              <Copy className="w-3.5 h-3.5 text-slate-600" />
              <span>{copiedMsg ? 'ແລ້ວ ✓' : 'ຄັດລອກ'}</span>
            </button>
          </div>

          {/* Compact Submitted Info Card */}
          <div className="bg-slate-50/90 rounded-2xl px-4 py-1.5 border border-slate-200/70 divide-y divide-slate-200/70 text-xs sm:text-[13px]">
            <div className="flex items-center justify-between gap-3 py-2.5">
              <span className="text-slate-500 font-medium shrink-0">ຜູ້ຮັບ</span>
              <span className="font-bold text-slate-900 text-right truncate">{order.customer_name}</span>
            </div>

            <div className="flex items-center justify-between gap-3 py-2.5">
              <span className="text-slate-500 font-medium shrink-0">ເບີໂທ</span>
              <span className="font-mono font-bold text-slate-900">
                {customerPhone ? normalizeLaoPhone(customerPhone) : normalizeLaoPhone(order.phone)}
              </span>
            </div>

            <div className="flex items-center justify-between gap-3 py-2.5">
              <span className="text-slate-500 font-medium shrink-0">ຂົນສົ່ງ</span>
              {(() => {
                const matchedCarrier = findTransportCarrier(transport);
                return (
                  <span className="font-extrabold text-emerald-800 bg-emerald-50 px-2.5 py-0.5 rounded-xl border border-emerald-200/80 inline-flex items-center gap-1.5">
                    {matchedCarrier && (
                      <img
                        src={matchedCarrier.logo}
                        alt={matchedCarrier.name}
                        className={`w-4 h-4 ${
                          matchedCarrier.logoFit === 'cover'
                            ? 'object-cover rounded-sm'
                            : 'object-contain'
                        }`}
                      />
                    )}
                    <span>{transport}</span>
                  </span>
                );
              })()}
            </div>

            <div className="flex items-start justify-between gap-4 py-2.5">
              <span className="text-slate-500 font-medium shrink-0">ທີ່ຢູ່</span>
              <span className="font-bold text-slate-800 text-right leading-snug">
                {village}, {district}, {province}
              </span>
            </div>
          </div>

          {/* Compact COD Strip */}
          <div
            className={`rounded-2xl px-4 py-3 border ${
              remainingAfterClaim > 0
                ? 'bg-amber-50/90 border-amber-200/70'
                : 'bg-emerald-50/80 border-emerald-200/70'
            }`}
          >
            <div className="flex items-center justify-between gap-2">
              <span
                className={`text-xs font-bold ${
                  remainingAfterClaim > 0 ? 'text-amber-800' : 'text-emerald-800'
                }`}
              >
                {remainingAfterClaim > 0 ? 'ຍອດປາຍທາງ (COD)' : 'ການຊຳລະເງິນ'}
              </span>
              {remainingAfterClaim > 0 ? (
                <span className="text-lg font-black text-amber-700 font-mono tabular-nums">
                  {remainingAfterClaim.toLocaleString()} ₭
                </span>
              ) : (
                <span className="text-sm font-black text-emerald-700">
                  ຊຳລະຄົບແລ້ວ ✓
                </span>
              )}
            </div>

            {order.depositClaim && order.depositClaim.amount > 0 && (
              <div className="mt-2 pt-2 border-t border-amber-200/60 flex items-center justify-between gap-2 text-[11px]">
                <span className="inline-flex items-center gap-1 text-amber-800 font-bold">
                  <Clock className="w-3 h-3 text-amber-600 shrink-0" />
                  <span>
                    {hasPartialDeposit ? 'ໂອນເພີ່ມແລ້ວ' : 'ມັດຈຳແລ້ວ'} {order.depositClaim.amount.toLocaleString()} ₭
                  </span>
                </span>
                {order.depositClaim.slipUrl && (
                  <button
                    type="button"
                    onClick={() =>
                      setEnlargedImage({
                        url: order.depositClaim!.slipUrl!,
                        title: 'ສະລິບໂອນມັດຈຳ',
                        subtitle: `${order.depositClaim!.amount.toLocaleString()} ₭`,
                      })
                    }
                    className="font-bold text-emerald-700 underline underline-offset-2 cursor-pointer shrink-0"
                  >
                    ເບິ່ງສະລິບ
                  </button>
                )}
              </div>
            )}
          </div>

          {/* Minimal Back button to edit shipping address */}
          <button
            type="button"
            onClick={() => {
              setSubmitted(false);
              window.scrollTo({ top: 0, behavior: 'smooth' });
            }}
            className="w-full py-2.5 rounded-xl border border-slate-200/80 bg-white hover:bg-slate-50 active:scale-[0.99] text-slate-600 font-bold text-xs flex items-center justify-center gap-1.5 transition-all cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>ແກ້ໄຂທີ່ຢູ່</span>
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-gradient-to-b from-slate-100 via-slate-50 to-slate-100 py-4 sm:py-8 px-3 sm:px-6 flex flex-col items-center">
      <div className="max-w-xl w-full flex flex-col gap-4">
        {/* Brand Banner */}
        <div className="bg-white rounded-3xl p-4 sm:p-5 shadow-sm border border-slate-200/90 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div
              className="relative w-12 h-12 rounded-2xl bg-gradient-to-tr from-emerald-500 to-teal-500 text-white flex items-center justify-center font-black text-base shadow-sm shrink-0 overflow-hidden border border-slate-100 ring-2 ring-emerald-500/20"
            >
              {shopLogo ? (
                <ResilientImage
                  src={shopLogo}
                  alt={shopName || 'Shop Logo'}
                  iconClassName="w-5 h-5"
                  className="w-full h-full object-cover"
                />
              ) : (
                <span className="text-xl">📦</span>
              )}
            </div>
            <div className="min-w-0">
              <h1 className="text-base sm:text-lg font-black text-slate-900 tracking-tight truncate">
                {shopName || (shopSlug === 'namfon' ? 'ຮ້ານ ນໍ້າຝົນ' : 'ຮ້ານຄ້າ')}
              </h1>
              <p className="text-[11px] font-bold text-slate-400 truncate">
                {isShippingLocked
                  ? 'ຕິດຕາມສະຖານະອໍເດີ & ຂໍ້ມູນຈັດສົ່ງ'
                  : 'ຕື່ມ/ແກ້ໄຂທີ່ຢູ່ຈັດສົ່ງ & ຕິດຕາມສິນຄ້າ'}
              </p>
            </div>
          </div>
          <span className="text-[11px] font-mono font-black bg-emerald-50 text-emerald-700 border border-emerald-200/80 px-2.5 py-1 rounded-xl shrink-0">
            {orderCode}
          </span>
        </div>

        {/* Read-only Lock Notice when order is shipped/billed/closed */}
        {isShippingLocked && (
          <div className="bg-amber-50 border border-amber-200 text-amber-900 rounded-2xl p-3.5 flex items-start gap-2.5 text-xs">
            <Lock className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
            <div className="leading-relaxed">
              <strong>
                {order.status === 'ຍົກເລີກອໍເດີ'
                  ? 'ອໍເດີນີ້ຖືກຍົກເລີກແລ້ວ'
                  : `ອໍເດີນີ້ຢູ່ໃນສະຖານະ "${order.status}" ແລ້ວ`}
              </strong>
              <p className="text-amber-700 mt-0.5">
                ບໍ່ສາມາດແກ້ໄຂທີ່ຢູ່ຜ່ານລິ້ງນີ້ໄດ້ ຫາກຕ້ອງການປ່ຽນແປງກະລຸນາແຈ້ງທາງຮ້ານຜ່ານ WhatsApp
              </p>
            </div>
          </div>
        )}

        {/* Order Items & Total Summary Card (Read-only) */}
        <div className="bg-white rounded-3xl p-4 sm:p-5 shadow-sm border border-slate-200/90 flex flex-col gap-3">
          <div className="flex items-center justify-between gap-2 pb-2 border-b border-slate-100">
            <div className="flex items-center gap-2 min-w-0">
              <User className="w-4 h-4 text-slate-400 shrink-0" />
              <span className="text-xs sm:text-sm font-bold text-slate-800 truncate">
                ລູກຄ້າ: <strong className="text-slate-900">{order.customer_name}</strong>
              </span>
            </div>
            <span className="text-xs font-mono font-bold text-slate-500 shrink-0">
              {normalizeLaoPhone(order.phone)}
            </span>
          </div>

          {/* Professional 3-Step Order Tracking Timeline (shown only once order reaches preparing/shipping stage or is cancelled) */}
          {(() => {
            const trackingStage = getShippingTrackingStage(order.status);
            if (trackingStage === 0) return null;
            const currentStatusText = (order.status || '').trim();
            if (trackingStage === -1) {
              return (
                <div className="rounded-2xl bg-rose-50/90 border border-rose-200/80 px-3.5 py-2.5 flex items-center justify-between gap-2 text-xs">
                  <span className="font-bold text-rose-700 flex items-center gap-1.5">
                    <AlertCircle className="w-4 h-4 shrink-0" />
                    <span>ຕິດຕາມສະຖານະອໍເດີ</span>
                  </span>
                  <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-extrabold bg-white text-rose-700 border border-rose-200">
                    ຍົກເລີກອໍເດີ
                  </span>
                </div>
              );
            }

            const progressWidth =
              trackingStage >= 3 ? '100%' : trackingStage === 2 ? '50%' : '0%';
            const stepIcons = [Package, Truck, FileCheck2];

            return (
              <div className="rounded-2xl bg-gradient-to-b from-slate-50/95 to-emerald-50/35 border border-slate-200/80 p-3.5 sm:p-4">
                <div className="flex items-center justify-between gap-2 mb-3.5">
                  <span className="inline-flex items-center gap-1.5 text-[11.5px] font-extrabold text-slate-700">
                    <span className="relative flex h-2 w-2 shrink-0">
                      <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75" />
                      <span className="relative inline-flex rounded-full h-2 w-2 bg-emerald-500" />
                    </span>
                    <span>ຕິດຕາມອໍເດີ</span>
                  </span>
                  {currentStatusText && (
                    <span
                      className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-[10.5px] font-extrabold border ${
                        trackingStage >= 2
                          ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                          : trackingStage === 1
                          ? 'bg-teal-50 text-teal-700 border-teal-200'
                          : 'bg-sky-50 text-sky-700 border-sky-200'
                      }`}
                    >
                      {currentStatusText}
                    </span>
                  )}
                </div>

                {/* 3-Step Horizontal Timeline with Connecting Line */}
                <div className="relative px-2">
                  {/* Connecting Track Background */}
                  <div className="absolute top-[18px] left-[calc(16.666%+12px)] right-[calc(16.666%+12px)] h-[3px] rounded-full bg-slate-200 overflow-hidden">
                    <div
                      style={{ width: progressWidth }}
                      className="h-full rounded-full bg-gradient-to-r from-emerald-500 via-teal-500 to-emerald-500 transition-all duration-500 ease-out"
                    />
                  </div>

                  <div className="relative grid grid-cols-3 gap-1">
                    {SHIPPING_TRACKING_STEPS.map((st, idx) => {
                      const StepIcon = stepIcons[idx] || Package;
                      const isCompleted =
                        trackingStage >= 3 ? true : trackingStage > st.step;
                      const isCurrent =
                        trackingStage === st.step && trackingStage < 3;

                      return (
                        <div
                          key={st.key}
                          className="flex flex-col items-center text-center"
                        >
                          <div
                            className={`relative z-10 w-9 h-9 rounded-full flex items-center justify-center transition-all duration-300 ${
                              isCompleted
                                ? 'bg-gradient-to-br from-emerald-500 to-teal-600 text-white shadow-sm shadow-emerald-500/35 ring-4 ring-emerald-500/12'
                                : isCurrent
                                ? 'bg-white text-emerald-600 border-2 border-emerald-500 shadow-sm shadow-emerald-500/20 ring-4 ring-emerald-500/15'
                                : 'bg-white text-slate-300 border-2 border-slate-200'
                            }`}
                          >
                            {isCompleted ? (
                              <Check className="w-4 h-4 stroke-[3]" />
                            ) : (
                              <StepIcon className="w-4 h-4 stroke-[2.2]" />
                            )}
                          </div>
                          <span
                            className={`mt-2 text-[11px] sm:text-xs leading-tight whitespace-nowrap ${
                              isCompleted || isCurrent
                                ? 'font-extrabold text-slate-900'
                                : 'font-semibold text-slate-400'
                            }`}
                          >
                            {st.label}
                          </span>
                          <span
                            className={`mt-0.5 text-[9.5px] font-bold ${
                              isCompleted
                                ? 'text-emerald-600'
                                : isCurrent
                                ? 'text-teal-600'
                                : 'text-slate-300'
                            }`}
                          >
                            {isCompleted
                              ? 'ສຳເລັດ'
                              : isCurrent
                              ? 'ກຳລັງດຳເນີນການ'
                              : 'ລໍຖ້າ'}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                </div>
              </div>
            );
          })()}

          {/* Product Items List */}
          <div className="flex flex-col gap-2">
            <span className="text-[11px] font-black text-slate-400 uppercase tracking-wider flex items-center gap-1">
              <Package className="w-3.5 h-3.5" />
              <span>ລາຍການສິນຄ້າ ({items.length})</span>
            </span>

            <div className="flex flex-col divide-y divide-slate-100 bg-slate-50/60 rounded-2xl border border-slate-100 overflow-hidden">
              {items.map((item, idx) => {
                const img = getItemImageUrl(item, order.image_url, items.length === 1);
                const qty = Number(item.qty) || 1;
                const itemPrice = Number(item.price) || 0;
                const isCancelledItem = item.status === 'ຍົກເລີກອໍເດີ';
                const itemStatusText = (item.status || '').trim();
                const showItemStatus =
                  Boolean(itemStatusText) &&
                  itemStatusText !== 'ກຽມສົ່ງເຄື່ອງ' &&
                  itemStatusText !== (order.status || '').trim();
                return (
                  <div
                    key={item.id || idx}
                    className={`flex items-center justify-between p-2.5 gap-2.5 bg-white hover:bg-slate-50/70 transition-colors ${
                      isCancelledItem ? 'opacity-60' : ''
                    }`}
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      {img ? (
                        <button
                          type="button"
                          onClick={() =>
                            setEnlargedImage({
                              url: img,
                              title: item.name || 'ສິນຄ້າ',
                              subtitle: `x${qty} • ${itemPrice.toLocaleString()} ₭ (ລວມ: ${(itemPrice * qty).toLocaleString()} ₭)`,
                            })
                          }
                          className="relative group w-12 h-12 sm:w-14 sm:h-14 rounded-xl border border-slate-200 shrink-0 overflow-hidden cursor-zoom-in active:scale-95 transition-all shadow-xs ring-1 ring-slate-200/60"
                          title="ກົດເພື່ອຂະຫຍາຍຮູບໃຫຍ່"
                        >
                          <ResilientImage
                            key={img}
                            src={img}
                            alt={item.name}
                            iconClassName="w-5 h-5"
                            className="w-full h-full object-cover group-hover:scale-108 transition-transform duration-200"
                          />
                        </button>
                      ) : (
                        <div className="w-12 h-12 sm:w-14 sm:h-14 rounded-xl bg-slate-100 flex items-center justify-center text-xs font-mono text-slate-400 shrink-0 border border-slate-200">
                          🛍️
                        </div>
                      )}
                      <div className="min-w-0">
                        <p
                          onClick={() => {
                            if (img) {
                              setEnlargedImage({
                                url: img,
                                title: item.name || 'ສິນຄ້າ',
                                subtitle: `x${qty} • ${itemPrice.toLocaleString()} ₭ (ລວມ: ${(itemPrice * qty).toLocaleString()} ₭)`,
                              });
                            }
                          }}
                          className={`text-xs sm:text-sm font-bold text-slate-900 truncate ${
                            isCancelledItem ? 'line-through' : ''
                          } ${img ? 'cursor-pointer hover:text-teal-600 transition-colors' : ''}`}
                        >
                          {item.name || 'ສິນຄ້າ'}
                        </p>
                        {item.description && (
                          <p className="text-[11px] text-slate-500 line-clamp-2 break-words">
                            {item.description}
                          </p>
                        )}
                        <div className="flex flex-wrap items-center gap-1.5 mt-0.5">
                          <p className="text-[11px] font-semibold text-slate-400">
                            x{qty} • {itemPrice > 0 ? `${itemPrice.toLocaleString()} ₭` : 'ລໍຖ້າລາຄາ'}
                          </p>
                          {showItemStatus && (
                            <span
                              className={`text-[10px] font-bold px-1.5 py-0.5 rounded-md ${
                                isCancelledItem
                                  ? 'bg-rose-50 text-rose-600'
                                  : item.status === 'ເຄື່ອງມາຮອດແລ້ວ' || item.status === 'ສົ່ງເຄື່ອງແລ້ວ'
                                  ? 'bg-emerald-50 text-emerald-700'
                                  : 'bg-slate-100 text-slate-600'
                              }`}
                            >
                              {item.status}
                            </span>
                          )}
                        </div>
                      </div>
                    </div>
                    <span
                      className={`font-mono font-bold text-xs sm:text-sm shrink-0 ${
                        isCancelledItem ? 'line-through text-slate-400' : 'text-slate-900'
                      }`}
                    >
                      {(itemPrice * qty).toLocaleString()} ₭
                    </span>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Payment Summary */}
          <div className="pt-2 border-t border-slate-100 flex flex-col gap-1.5 text-xs sm:text-sm">
            <div className="flex justify-between text-slate-500 font-medium">
              <span>ລວມມູນຄ່າສິນຄ້າ:</span>
              <span className="font-mono font-bold text-slate-800">{(itemsSubtotal > 0 ? itemsSubtotal : totalSales).toLocaleString()} ₭</span>
            </div>

            {discountAmount > 0 && (
              <div className="flex justify-between text-rose-600 font-bold">
                <span>🎁 {getDiscountLabel(order.discount, discountAmount)}:</span>
                <span className="font-mono font-bold">-{discountAmount.toLocaleString()} ₭</span>
              </div>
            )}

            {deposit > 0 && (
              <div className="flex justify-between text-emerald-600 font-medium">
                <span>ໂອນມັດຈຳແລ້ວ:</span>
                <span className="font-mono font-bold">-{deposit.toLocaleString()} ₭</span>
              </div>
            )}

            {order.depositClaim && order.depositClaim.amount > 0 && (
              <div className="flex justify-between text-amber-700 font-semibold">
                <span>ໂອນມັດຈຳ (ລໍຖ້າກວດສອບ):</span>
                <span className="font-mono font-bold">-{order.depositClaim.amount.toLocaleString()} ₭</span>
              </div>
            )}

            <div className="flex items-center justify-between pt-1.5 border-t border-dashed border-slate-200">
              <span className="font-extrabold text-slate-900">
                {isPaidOrder || remainingAfterClaim === 0 ? 'ສະຖານະການຊຳລະເງິນ:' : 'ຍອດຄ້າງຈ່າຍປາຍທາງ (COD):'}
              </span>
              {isPaidOrder || remainingAfterClaim === 0 ? (
                <span className="text-sm sm:text-base font-black text-emerald-600">
                  ຊຳລະຄົບແລ້ວ ✅
                </span>
              ) : (
                <span className="text-base sm:text-lg font-black text-rose-600 font-mono">
                  {remainingAfterClaim.toLocaleString()} ₭
                </span>
              )}
            </div>

            {order.depositClaim && order.depositClaim.amount > 0 && (
              <div className="mt-1 px-3 py-2 rounded-xl bg-amber-50/90 border border-amber-200/90 flex items-center justify-between gap-2 text-[11.5px]">
                <div className="flex items-center gap-1.5 text-amber-900 font-bold min-w-0">
                  <Clock className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                  <span className="truncate">
                    ແຈ້ງມັດຈຳ {order.depositClaim.amount.toLocaleString()} ₭ (ລໍຖ້າຮ້ານກວດສອບ)
                  </span>
                </div>
                {order.depositClaim.slipUrl && (
                  <button
                    type="button"
                    onClick={() =>
                      setEnlargedImage({
                        url: order.depositClaim!.slipUrl!,
                        title: 'ສະລິບໂອນມັດຈຳ',
                        subtitle: `${order.depositClaim!.amount.toLocaleString()} ₭`,
                      })
                    }
                    className="shrink-0 px-2 py-0.5 rounded-lg bg-white border border-amber-300 text-amber-800 font-extrabold text-[10.5px] cursor-pointer"
                  >
                    ເບິ່ງສະລິບ
                  </button>
                )}
              </div>
            )}
          </div>
        </div>

        {/* Shipping Info (Read-Only when locked, Editable Form when open) */}
        {isShippingLocked ? (
          <div className="bg-white rounded-3xl p-4 sm:p-6 shadow-sm border border-slate-200/90 flex flex-col gap-4">
            <div className="flex items-center justify-between gap-2 pb-3 border-b border-slate-100">
              <div className="flex items-center gap-2">
                <div className="w-8 h-8 rounded-xl bg-slate-100 text-slate-600 flex items-center justify-center shrink-0">
                  <Truck className="w-4.5 h-4.5" />
                </div>
                <div>
                  <h2 className="text-sm sm:text-base font-black text-slate-900 tracking-tight">
                    ຂໍ້ມູນຈັດສົ່ງທີ່ບັນທຶກໄວ້
                  </h2>
                  <p className="text-[11px] text-slate-400 font-medium">
                    ເບິ່ງຂໍ້ມູນຍ້ອນຫຼັງໄດ້ຢ່າງດຽວ
                  </p>
                </div>
              </div>
              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[10.5px] font-bold bg-slate-100 text-slate-600 border border-slate-200">
                <Lock className="w-3 h-3" />
                <span>ລັອກແລ້ວ</span>
              </span>
            </div>

            {hasSavedShippingInfo ? (
              <div className="bg-slate-50 rounded-2xl p-4 border border-slate-200/80 flex flex-col gap-3 text-xs sm:text-sm">
                {displayTransport && (() => {
                  const matchedCarrier = findTransportCarrier(displayTransport);
                  return (
                    <div className="flex items-center justify-between pb-2 border-b border-slate-200">
                      <span className="text-slate-500 font-semibold">ບໍລິສັດຂົນສົ່ງ:</span>
                      <span className="font-extrabold text-emerald-800 bg-emerald-50 px-3 py-1 rounded-xl border border-emerald-200 flex items-center gap-2">
                        {matchedCarrier && (
                          <img
                            src={matchedCarrier.logo}
                            alt={matchedCarrier.name}
                            className={`w-5 h-5 ${matchedCarrier.logoFit === 'cover' ? 'object-cover rounded-md' : 'object-contain'}`}
                          />
                        )}
                        <span>{displayTransport}</span>
                      </span>
                    </div>
                  );
                })()}

                {(displayVillage || displayDistrict || displayProvince) && (
                  <div className="flex flex-col gap-1 pb-2 border-b border-slate-200">
                    <span className="text-slate-500 font-semibold">ທີ່ຢູ່ຈັດສົ່ງ:</span>
                    <span className="font-bold text-slate-800 leading-relaxed">
                      {[
                        displayVillage ? `ບ້ານ/ສາຂາ ${displayVillage}` : '',
                        displayDistrict ? `ເມືອງ ${displayDistrict}` : '',
                        displayProvince ? `ແຂວງ ${displayProvince}` : '',
                      ]
                        .filter(Boolean)
                        .join(', ')}
                    </span>
                  </div>
                )}

                {displayDeliveryPhone && (
                  <div className="flex items-center justify-between">
                    <span className="text-slate-500 font-semibold">ເບີໂທຕິດຕໍ່:</span>
                    <span className="font-mono font-bold text-slate-900">
                      {normalizeLaoPhone(displayDeliveryPhone)}
                    </span>
                  </div>
                )}
              </div>
            ) : (
              <div className="bg-slate-50 rounded-2xl p-4 border border-slate-200/70 text-center text-xs text-slate-500 font-medium">
                ຍັງບໍ່ມີຂໍ້ມູນທີ່ຢູ່ຈັດສົ່ງບັນທຶກໄວ້ໃນອໍເດີນີ້
              </div>
            )}

            {shopWhatsAppContactUrl && (
              <div className="flex justify-center">
                <a
                  href={shopWhatsAppContactUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center justify-center gap-2 h-10 px-4 rounded-xl bg-[#25D366] hover:bg-[#20bd5a] active:scale-95 text-white font-extrabold text-[12.5px] shadow-sm shadow-[#25D366]/25 transition-all"
                >
                  <WhatsAppIcon className="w-4 h-4 fill-white shrink-0" />
                  <span>ຕິດຕໍ່ທາງຮ້ານຜ່ານ WhatsApp</span>
                  <ExternalLink className="w-3.5 h-3.5 text-white/85 shrink-0" />
                </a>
              </div>
            )}
          </div>
        ) : (
        <form
          onSubmit={handleSubmit}
          className={`bg-white rounded-3xl p-4 sm:p-6 shadow-sm border transition-colors flex flex-col gap-4 ${
            isFormComplete
              ? 'border-emerald-300/90 shadow-emerald-500/10'
              : 'border-slate-200/90'
          }`}
        >
          {/* Header + Live Progress Bar (0% -> 100%) */}
          <div className="space-y-3 pb-3 border-b border-slate-100">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2.5 min-w-0">
                <div
                  className={`w-9 h-9 rounded-2xl flex items-center justify-center shrink-0 transition-colors ${
                    isFormComplete
                      ? 'bg-emerald-500 text-white shadow-sm shadow-emerald-500/30'
                      : 'bg-emerald-50 text-emerald-600'
                  }`}
                >
                  {isFormComplete ? (
                    <CheckCircle2 className="w-5 h-5" />
                  ) : (
                    <Truck className="w-4.5 h-4.5" />
                  )}
                </div>
                <div className="min-w-0">
                  <h2 className="text-sm sm:text-base font-black text-slate-900 tracking-tight truncate">
                    ຂໍ້ມູນຈັດສົ່ງສິນຄ້າ
                  </h2>
                  <p className="text-[11px] text-slate-400 font-medium truncate">
                    {isFormComplete
                      ? 'ຕື່ມຂໍ້ມູນຄົບຖ້ວນແລ້ວ ພ້ອມກົດບັນທຶກ'
                      : `ຕື່ມແລ້ວ ${completedFieldCount} ຈາກ ${totalRequiredSteps} ລາຍການ`}
                  </p>
                </div>
              </div>

              <span
                className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-black tabular-nums border transition-all shrink-0 ${
                  isFormComplete
                    ? 'bg-emerald-500 text-white border-emerald-500 shadow-xs shadow-emerald-500/25'
                    : formProgressPct > 0
                    ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                    : 'bg-slate-100 text-slate-500 border-slate-200'
                }`}
              >
                {isFormComplete && <Check className="w-3.5 h-3.5 stroke-[3]" />}
                <span>{formProgressPct}%</span>
              </span>
            </div>

            {/* Smooth Progress Track */}
            <div className="w-full h-2 rounded-full bg-slate-100 overflow-hidden p-0.5">
              <div
                style={{ width: `${formProgressPct}%` }}
                className={`h-full rounded-full transition-all duration-300 ease-out ${
                  isFormComplete
                    ? 'bg-gradient-to-r from-emerald-500 to-teal-500'
                    : 'bg-gradient-to-r from-teal-400 to-emerald-500'
                }`}
              />
            </div>
          </div>

          {/* 1. Choose Shipping Company (Compact Side-by-side Cards) */}
          <div id="transport-section" className="flex flex-col gap-2 scroll-mt-6">
            <div className="flex items-center justify-between gap-2">
              <label className="text-xs sm:text-[13px] font-extrabold text-slate-800 flex items-center gap-2">
                <span
                  className={`w-6 h-6 rounded-lg flex items-center justify-center shrink-0 transition-colors ${
                    transport
                      ? 'bg-emerald-500 text-white shadow-2xs'
                      : 'bg-teal-50 text-teal-600'
                  }`}
                >
                  {transport ? (
                    <Check className="w-3.5 h-3.5 stroke-[3]" />
                  ) : (
                    <Truck className="w-3.5 h-3.5" />
                  )}
                </span>
                <span>1. ເລືອກບໍລິສັດຂົນສົ່ງ</span>
              </label>
              <span
                className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10.5px] font-bold border transition-all shrink-0 ${
                  transport
                    ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                    : attemptedSubmit
                    ? 'bg-rose-50 text-rose-700 border-rose-300 animate-pulse'
                    : 'bg-amber-50 text-amber-700 border-amber-200/80'
                }`}
              >
                {transport ? (
                  <>
                    <Check className="w-3 h-3 stroke-[3]" />
                    <span>ເລືອກແລ້ວ</span>
                  </>
                ) : (
                  <span>ຈຳເປັນຕ້ອງເລືອກ</span>
                )}
              </span>
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              {getEnabledTransportCarriers(transportPhones).map((t) => {
                const isSelected = transport === t.id;
                const isError = attemptedSubmit && !transport;
                const rule = getCarrierPaymentRule(transportPhones, t.key);
                const ruleBadge = !isPaidOrder && remaining > 0 ? formatCarrierRuleBadge(rule) : null;

                return (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setTransport(t.id)}
                    className={`relative px-3 py-2.5 rounded-2xl border-2 transition-all cursor-pointer flex items-center gap-2.5 active:scale-98 ${
                      isSelected
                        ? 'border-emerald-500 bg-emerald-50/75 shadow-sm shadow-emerald-500/15 ring-2 ring-emerald-500/15'
                        : isError
                        ? 'border-rose-300 bg-rose-50/25 hover:border-rose-400 ring-2 ring-rose-400/20'
                        : 'border-slate-200/90 hover:border-slate-300 bg-white shadow-2xs hover:shadow-xs'
                    }`}
                  >
                    {/* Compact Logo Box */}
                    <div className="w-9 h-9 sm:w-10 sm:h-10 rounded-xl flex items-center justify-center overflow-hidden bg-white border border-slate-100 p-0.5 shrink-0 shadow-2xs">
                      <img
                        src={t.logo}
                        alt={t.name}
                        className={`w-full h-full ${
                          t.logoFit === 'cover'
                            ? 'object-cover rounded-lg'
                            : 'object-contain'
                        }`}
                      />
                    </div>

                    {/* Company Name + Compact Payment Rule Note */}
                    <div className="min-w-0 flex-1 text-left">
                      <span
                        className={`text-[13px] sm:text-sm tracking-tight block truncate ${
                          isSelected
                            ? 'text-emerald-950 font-black'
                            : 'text-slate-800 font-bold'
                        }`}
                      >
                        {t.name}
                      </span>
                      {ruleBadge && (
                        <span
                          className={`text-[10px] font-extrabold block truncate leading-tight mt-0.5 ${
                            ruleBadge.tone === 'rose'
                              ? 'text-rose-600'
                              : 'text-amber-600'
                          }`}
                        >
                          {ruleBadge.shortLabel}
                        </span>
                      )}
                    </div>

                    {/* Compact Radio / Checkmark */}
                    <div
                      className={`w-4.5 h-4.5 sm:w-5 sm:h-5 rounded-full flex items-center justify-center border-2 transition-all shrink-0 ${
                        isSelected
                          ? 'border-emerald-600 bg-emerald-600 text-white shadow-2xs'
                          : isError
                          ? 'border-rose-400 bg-white'
                          : 'border-slate-300 bg-white'
                      }`}
                    >
                      {isSelected && <Check className="w-3 h-3 stroke-[3]" />}
                    </div>
                  </button>
                );
              })}
            </div>

            {/* Validation Message for Transport (shown only on submit attempt) */}
            {!transport && attemptedSubmit && (
              <p className="text-xs text-rose-600 font-bold flex items-center gap-1.5 bg-rose-50 border border-rose-200 p-2.5 rounded-xl animate-shake">
                <AlertCircle className="w-4 h-4 shrink-0 text-rose-500" />
                <span>ກະລຸນາກົດເລືອກບໍລິສັດຂົນສົ່ງ</span>
              </p>
            )}
          </div>

          {/* 2. Village / Branch */}
          <div className="flex flex-col gap-1.5 relative">
            <div className="flex items-center justify-between gap-2">
              <label className="text-xs font-extrabold text-slate-700 flex items-center gap-2">
                <span
                  className={`w-6 h-6 rounded-lg flex items-center justify-center shrink-0 transition-colors ${
                    village.trim()
                      ? 'bg-emerald-500 text-white shadow-2xs'
                      : 'bg-sky-50 text-sky-600'
                  }`}
                >
                  {village.trim() ? (
                    <Check className="w-3.5 h-3.5 stroke-[3]" />
                  ) : (
                    <Home className="w-3.5 h-3.5" />
                  )}
                </span>
                <span>2. ບ້ານ ຫຼື ສາຂາຂົນສົ່ງ</span>
              </label>
              {village.trim() && stripVillagePrefix(village) !== village.trim() ? (
                <span className="text-[10px] font-bold text-amber-600">
                  ຈະຕັດຄຳນຳໜ້າອອກອັດຕະໂນມັດ
                </span>
              ) : village.trim() ? (
                <span className="text-[10.5px] font-bold text-emerald-600">ຄົບແລ້ວ</span>
              ) : null}
            </div>
            <input
              id="village-input"
              type="text"
              required
              autoComplete="off"
              value={village}
              onFocus={() => {
                setVillageFocused(true);
                void fetchCustomLaoBranches().then((rows) => setCustomBranches(rows));
              }}
              onBlur={handleVillageBlur}
              onChange={(e) => {
                setVillage(e.target.value);
                setAddressAutoFillNote(null);
              }}
              placeholder="ຕົວຢ່າງ: ດົງໂດກ, ຫ້ວຍຊາຍເໜືອ, ສີໄຄ..."
              className={`w-full px-3.5 py-3 text-xs sm:text-sm rounded-2xl border outline-none transition-all font-semibold ${
                attemptedSubmit && !village.trim()
                  ? 'bg-rose-50/40 border-rose-400 text-slate-900 focus:border-rose-500 focus:ring-2 focus:ring-rose-400/20'
                  : village.trim()
                  ? 'bg-emerald-50/75 border-emerald-300/90 text-emerald-950 focus:bg-emerald-50/90 focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/20'
                  : 'bg-slate-50 border-slate-200 text-slate-900 focus:bg-white focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/20'
              }`}
            />
            {villageFocused && village.trim().length > 0 && villageSuggestions.length > 0 && (
              <div className="absolute left-0 right-0 top-full mt-1.5 z-30 rounded-2xl bg-white/95 backdrop-blur-xl border border-slate-200/90 shadow-[0_14px_34px_-10px_rgba(15,23,42,0.22)] ring-1 ring-slate-900/5 overflow-hidden">
                <div className="px-3.5 py-2 bg-slate-50/90 border-b border-slate-100 flex items-center justify-between gap-2 text-[10.5px] font-bold text-slate-500">
                  <span className="flex items-center gap-1.5 min-w-0 truncate">
                    <Sparkles className="w-3.5 h-3.5 text-teal-600 shrink-0" />
                    <span className="truncate">ເລືອກສາຂາ · ຕື່ມເມືອງ-ແຂວງອັດຕະໂນມັດ</span>
                  </span>
                  <span className="px-2 py-0.5 rounded-full bg-white border border-slate-200/80 text-[10px] font-extrabold text-slate-600 tabular-nums shrink-0">
                    {villageSuggestions.length}
                  </span>
                </div>
                <div className="max-h-56 overflow-y-auto overscroll-contain divide-y divide-slate-100/80">
                  {villageSuggestions.map((s) => (
                    <button
                      key={`${s.village}-${s.district}-${s.province}`}
                      type="button"
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={() => {
                        const cleanCurrent = stripVillagePrefix(village);
                        const nextV =
                          cleanCurrent.includes('(') && cleanCurrent.startsWith(s.village)
                            ? cleanCurrent
                            : s.village;
                        setVillage(nextV);
                        setDistrict(s.district);
                        setProvince(s.province);
                        setVillageFocused(false);
                        setAddressAutoFillNote(`ຕື່ມ ເມືອງ ${s.district} • ${s.province} ອັດຕະໂນມັດແລ້ວ`);
                      }}
                      className="group w-full px-3.5 py-2.5 text-left hover:bg-teal-50/60 active:bg-teal-50 flex items-center justify-between gap-2.5 transition-colors cursor-pointer"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <span className="w-8 h-8 rounded-xl bg-teal-50 text-teal-600 border border-teal-100/80 group-hover:bg-teal-600 group-hover:text-white group-hover:border-teal-600 flex items-center justify-center shrink-0 transition-colors">
                          <MapPin className="w-4 h-4" />
                        </span>
                        <div className="min-w-0">
                          <div className="text-[13px] font-extrabold text-slate-900 truncate leading-snug">
                            {s.village}
                          </div>
                          <div className="text-[11px] font-medium text-slate-500 truncate mt-0.5">
                            ເມືອງ {s.district} · {s.province}
                          </div>
                        </div>
                      </div>
                      <span className="shrink-0 px-2.5 py-1 rounded-xl bg-slate-100 text-slate-600 group-hover:bg-teal-600 group-hover:text-white text-[10.5px] font-extrabold transition-colors">
                        ເລືອກ
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            )}
            {!villageFocused &&
              inferredFromVillage &&
              (district.trim() !== inferredFromVillage.district ||
                province.trim() !== inferredFromVillage.province) && (
                <button
                  type="button"
                  onClick={() => {
                    setVillage(stripVillagePrefix(village));
                    setDistrict(inferredFromVillage.district);
                    setProvince(inferredFromVillage.province);
                    setAddressAutoFillNote(
                      `ຕື່ມທີ່ຢູ່ໃກ້ຄຽງ: ${inferredFromVillage.district} • ${inferredFromVillage.province}`
                    );
                  }}
                  className="self-start inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 text-[11px] font-extrabold text-emerald-700 transition-colors cursor-pointer"
                >
                  <Sparkles className="w-3.5 h-3.5 shrink-0" />
                  <span>
                    ແນະນຳໃກ້ຄຽງ: ເມືອງ {inferredFromVillage.district} • {inferredFromVillage.province}
                  </span>
                </button>
              )}
            {attemptedSubmit && !village.trim() && (
              <p className="text-[11px] text-rose-600 font-bold flex items-center gap-1">
                <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                <span>ກະລຸນາປ້ອນ ຊື່ບ້ານ ຫຼື ສາຂາຂົນສົ່ງ</span>
              </p>
            )}
          </div>

          {/* 3. District & Province Grid */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {/* District */}
            <div className="flex flex-col gap-1.5 relative">
              <div className="flex items-center justify-between gap-2">
                <label className="text-xs font-extrabold text-slate-700 flex items-center gap-2">
                  <span
                    className={`w-6 h-6 rounded-lg flex items-center justify-center shrink-0 transition-colors ${
                      district.trim()
                        ? 'bg-emerald-500 text-white shadow-2xs'
                        : 'bg-indigo-50 text-indigo-600'
                    }`}
                  >
                    {district.trim() ? (
                      <Check className="w-3.5 h-3.5 stroke-[3]" />
                    ) : (
                      <Building2 className="w-3.5 h-3.5" />
                    )}
                  </span>
                  <span>3. ເມືອງ</span>
                </label>
                {district.trim() && stripDistrictPrefix(district) !== district.trim() ? (
                  <span className="text-[10px] font-bold text-amber-600">
                    ຈະຕັດ &quot;ເມືອງ&quot; ອອກ
                  </span>
                ) : district.trim() ? (
                  <span className="text-[10.5px] font-bold text-emerald-600">ຄົບແລ້ວ</span>
                ) : null}
              </div>
              <input
                id="district-input"
                type="text"
                required
                autoComplete="off"
                value={district}
                onFocus={() => setDistrictFocused(true)}
                onBlur={handleDistrictBlur}
                onChange={(e) => {
                  setDistrict(e.target.value);
                  setAddressAutoFillNote(null);
                }}
                placeholder="ຕົວຢ່າງ: ໄຊທານີ, ຫ້ວຍຊາຍ..."
                className={`w-full px-3.5 py-3 text-xs sm:text-sm rounded-2xl border outline-none transition-all font-semibold ${
                  attemptedSubmit && !district.trim()
                    ? 'bg-rose-50/40 border-rose-400 text-slate-900 focus:border-rose-500 focus:ring-2 focus:ring-rose-400/20'
                    : district.trim()
                    ? 'bg-emerald-50/75 border-emerald-300/90 text-emerald-950 focus:bg-emerald-50/90 focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/20'
                    : 'bg-slate-50 border-slate-200 text-slate-900 focus:bg-white focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/20'
                }`}
              />
              {districtFocused && district.trim().length > 0 && districtSuggestions.length > 0 && (
                <div className="absolute left-0 right-0 top-full mt-1.5 z-30 rounded-2xl bg-white/95 backdrop-blur-xl border border-slate-200/90 shadow-[0_14px_34px_-10px_rgba(15,23,42,0.22)] ring-1 ring-slate-900/5 overflow-hidden">
                  <div className="px-3.5 py-2 bg-slate-50/90 border-b border-slate-100 flex items-center justify-between gap-2 text-[10.5px] font-bold text-slate-500">
                    <span className="flex items-center gap-1.5 truncate">
                      <Building2 className="w-3.5 h-3.5 text-indigo-600 shrink-0" />
                      <span>ເມືອງທີ່ກົງກັນ</span>
                    </span>
                    <span className="px-2 py-0.5 rounded-full bg-white border border-slate-200/80 text-[10px] font-extrabold text-slate-600 tabular-nums shrink-0">
                      {districtSuggestions.length}
                    </span>
                  </div>
                  <div className="max-h-48 overflow-y-auto overscroll-contain divide-y divide-slate-100/80">
                    {districtSuggestions.map((d) => (
                      <button
                        key={`${d.district}-${d.province}`}
                        type="button"
                        onMouseDown={(e) => e.preventDefault()}
                        onClick={() => {
                          setDistrict(d.district);
                          setProvince(d.province);
                          setDistrictFocused(false);
                          setAddressAutoFillNote(`ເລືອກ ເມືອງ ${d.district} • ${d.province} ແລ້ວ`);
                        }}
                        className="group w-full px-3.5 py-2.5 text-left hover:bg-indigo-50/60 active:bg-indigo-50 flex items-center justify-between gap-2 transition-colors cursor-pointer"
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <span className="w-7 h-7 rounded-xl bg-indigo-50 text-indigo-600 border border-indigo-100/80 group-hover:bg-indigo-600 group-hover:text-white group-hover:border-indigo-600 flex items-center justify-center shrink-0 transition-colors">
                            <Building2 className="w-3.5 h-3.5" />
                          </span>
                          <span className="text-[13px] font-extrabold text-slate-900 truncate">
                            {d.district}
                          </span>
                        </div>
                        <span className="px-2.5 py-0.5 rounded-lg bg-indigo-50 text-indigo-700 group-hover:bg-indigo-600 group-hover:text-white text-[10.5px] font-bold shrink-0 transition-colors">
                          {d.province}
                        </span>
                      </button>
                    ))}
                  </div>
                </div>
              )}
              {attemptedSubmit && !district.trim() && (
                <p className="text-[11px] text-rose-600 font-bold flex items-center gap-1">
                  <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                  <span>ກະລຸນາປ້ອນ ຊື່ເມືອງ</span>
                </p>
              )}
            </div>

            {/* Province */}
            <div className="flex flex-col gap-1.5">
              <div className="flex items-center justify-between gap-2">
                <label className="text-xs font-extrabold text-slate-700 flex items-center gap-2">
                  <span
                    className={`w-6 h-6 rounded-lg flex items-center justify-center shrink-0 transition-colors ${
                      province.trim()
                        ? 'bg-emerald-500 text-white shadow-2xs'
                        : 'bg-rose-50 text-rose-500'
                    }`}
                  >
                    {province.trim() ? (
                      <Check className="w-3.5 h-3.5 stroke-[3]" />
                    ) : (
                      <MapPin className="w-3.5 h-3.5" />
                    )}
                  </span>
                  <span>4. ແຂວງ</span>
                </label>
                {province.trim() && (
                  <span className="text-[10.5px] font-bold text-emerald-600">ຄົບແລ້ວ</span>
                )}
              </div>
              <div className="relative">
                <select
                  id="province-input"
                  required
                  value={province}
                  onChange={(e) => {
                    setProvince(e.target.value);
                    setAddressAutoFillNote(null);
                  }}
                  className={`w-full px-3.5 py-3 text-xs sm:text-sm rounded-2xl border outline-none transition-all font-semibold appearance-none cursor-pointer ${
                    attemptedSubmit && !province.trim()
                      ? 'bg-rose-50/40 border-rose-400 text-slate-900 focus:border-rose-500 focus:ring-2 focus:ring-rose-400/20'
                      : province.trim()
                      ? 'bg-emerald-50/75 border-emerald-300/90 text-emerald-950 focus:bg-emerald-50/90 focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/20'
                      : 'bg-slate-50 border-slate-200 text-slate-900 focus:bg-white focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/20'
                  }`}
                >
                  <option value="" disabled>
                    -- ກະລຸນາເລືອກແຂວງ --
                  </option>
                  {PROVINCES.map((p) => (
                    <option key={p} value={p}>
                      {p}
                    </option>
                  ))}
                </select>
                <div className="absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none text-emerald-600/70">
                  <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.2" d="M19 9l-7 7-7-7" />
                  </svg>
                </div>
              </div>
              {attemptedSubmit && !province.trim() && (
                <p className="text-[11px] text-rose-600 font-bold flex items-center gap-1">
                  <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                  <span>ກະລຸນາເລືອກແຂວງ</span>
                </p>
              )}
            </div>
          </div>

          {addressAutoFillNote && (
            <div className="flex items-center gap-1.5 px-3 py-2 rounded-2xl bg-emerald-50 border border-emerald-200/80 text-[11px] font-bold text-emerald-700">
              <Sparkles className="w-3.5 h-3.5 shrink-0" />
              <span>{addressAutoFillNote}</span>
            </div>
          )}

          {/* 5. Required Customer Phone */}
          <div className="flex flex-col gap-1.5 relative">
            <div className="flex items-center justify-between gap-2">
              <label className="text-xs font-extrabold text-slate-700 flex items-center gap-2">
                <span
                  className={`w-6 h-6 rounded-lg flex items-center justify-center shrink-0 transition-colors ${
                    customerPhone.trim()
                      ? 'bg-emerald-500 text-white shadow-2xs'
                      : 'bg-amber-50 text-amber-600'
                  }`}
                >
                  {customerPhone.trim() ? (
                    <Check className="w-3.5 h-3.5 stroke-[3]" />
                  ) : (
                    <Phone className="w-3.5 h-3.5" />
                  )}
                </span>
                <span>5. ໃສ່ເບີໂທ</span>
              </label>
              {customerPhone.trim() ? (
                <span className="text-[10.5px] font-bold text-emerald-600">ຄົບແລ້ວ</span>
              ) : orderPhoneSuggestion ? (
                <button
                  type="button"
                  onClick={() => {
                    setCustomerPhone(orderPhoneSuggestion.normalized);
                    setPhoneFocused(false);
                  }}
                  className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-amber-50 hover:bg-amber-100 border border-amber-200 text-[10.5px] font-extrabold text-amber-700 transition-colors cursor-pointer active:scale-95"
                >
                  <Phone className="w-3 h-3 shrink-0" />
                  <span>ວາງເບີເດີມ ({orderPhoneSuggestion.display})</span>
                </button>
              ) : null}
            </div>
            <input
              id="phone-input"
              name="tel"
              type="tel"
              inputMode="numeric"
              autoComplete="tel"
              required
              value={customerPhone}
              onFocus={() => setPhoneFocused(true)}
              onChange={(e) => setCustomerPhone(e.target.value)}
              onBlur={() => {
                setPhoneFocused(false);
                setCustomerPhone((prev) => (prev ? normalizeLaoPhone(prev) : ''));
              }}
              placeholder="020 XXXX XXXX"
              className={`w-full px-3.5 py-3 text-xs sm:text-sm rounded-2xl border outline-none transition-all font-mono font-bold ${
                attemptedSubmit && !customerPhone.trim()
                  ? 'bg-rose-50/40 border-rose-400 text-slate-900 focus:border-rose-500 focus:ring-2 focus:ring-rose-400/20'
                  : customerPhone.trim()
                  ? 'bg-emerald-50/75 border-emerald-300/90 text-emerald-950 focus:bg-emerald-50/90 focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/20'
                  : 'bg-slate-50 border-slate-200 text-slate-900 focus:bg-white focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/20'
              }`}
            />
            {showQuickPastePhone && orderPhoneSuggestion && (
              <button
                type="button"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => {
                  setCustomerPhone(orderPhoneSuggestion.normalized);
                  setPhoneFocused(false);
                }}
                className="w-full px-3.5 py-2.5 rounded-2xl bg-emerald-50/90 hover:bg-emerald-100/80 border border-emerald-200 flex items-center justify-between gap-2 transition-colors cursor-pointer active:scale-[0.99] shadow-2xs"
              >
                <span className="flex items-center gap-2 min-w-0">
                  <span className="w-7 h-7 rounded-xl bg-white border border-emerald-200/80 text-emerald-600 flex items-center justify-center shrink-0">
                    <Phone className="w-3.5 h-3.5" />
                  </span>
                  <span className="text-sm font-mono font-extrabold text-slate-900 truncate">
                    {orderPhoneSuggestion.display}
                  </span>
                </span>
                <span className="shrink-0 px-3 py-1 rounded-full bg-emerald-600 text-white text-[11px] font-extrabold shadow-2xs">
                  ກົດວາງ
                </span>
              </button>
            )}
            {attemptedSubmit && !customerPhone.trim() && (
              <p className="text-[11px] text-rose-600 font-bold flex items-center gap-1">
                <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                <span>ກະລຸນາໃສ່ເບີໂທ</span>
              </p>
            )}
          </div>

          {/* Streamlined Single-Layer Fintech Transfer / Deposit Card */}
          {!isPaidOrder && remaining > 0 && (() => {
            const availableBanks = resolveShopBankAccounts({
              bankAccounts: shopBankAccounts,
              bcelQrImage: shopQrImage,
              bcelAccountName: shopAccountName,
              bcelAccountNumber: shopAccountNumber,
            });
            const activeBank = availableBanks[selectedBankIdx] || availableBanks[0] || null;

            const cornerBadge =
              parsedClaimAmount > 0 && claimedSlipUrl && depositValidation.valid
                ? {
                    text: hasExistingDepositClaim ? 'ແຈ້ງໂອນແລ້ວ' : 'ຄົບຖ້ວນແລ້ວ',
                    cls: 'bg-emerald-600 text-white border-emerald-600 shadow-xs',
                  }
                : carrierPaymentReq.mandatory && carrierPaymentReq.mode === 'full'
                ? {
                    text: 'ໂອນເຕັມເທົ່ານັ້ນ',
                    cls: 'bg-rose-600 text-white border-rose-600 shadow-xs',
                  }
                : carrierPaymentReq.mandatory
                ? {
                    text: 'ບັງຄັບມັດຈຳ',
                    cls: 'bg-amber-500 text-white border-amber-500 shadow-xs',
                  }
                : hasPartialDeposit
                ? {
                    text: `ມັດຈຳແລ້ວ ${deposit.toLocaleString()} ₭`,
                    cls: 'bg-emerald-50 text-emerald-700 border-emerald-300 shadow-2xs',
                  }
                : {
                    text: 'ທາງເລືອກ',
                    cls: 'bg-slate-100 text-slate-600 border-slate-200 shadow-2xs',
                  };

            return (
            <div
              id="deposit-claim-section"
              className={`relative mt-2.5 rounded-2xl border transition-all ${
                attemptedSubmit && !depositValidation.valid
                  ? 'bg-white border-rose-400 ring-2 ring-rose-500/20 shadow-xs'
                  : parsedClaimAmount > 0 && claimedSlipUrl && depositValidation.valid
                  ? 'bg-emerald-50/40 border-emerald-300/90 shadow-2xs'
                  : effectiveShowDeposit
                  ? 'bg-white border-teal-300/90 ring-1 ring-teal-400/15 shadow-sm'
                  : 'bg-white border-slate-200/90 hover:border-teal-300/90 shadow-2xs'
              }`}
            >
              {/* Floating Top-Right Status Badge (no checkmark, full deposit amount visible) */}
              <span
                className={`absolute -top-2.5 right-3.5 z-10 px-2.5 py-0.5 rounded-full text-[10.5px] font-extrabold border whitespace-nowrap tracking-tight ${cornerBadge.cls}`}
              >
                {cornerBadge.text}
              </span>

              <button
                type="button"
                onClick={() => setShowDepositClaim((prev) => !prev)}
                className="w-full px-4 pt-4 pb-3.5 flex items-center justify-between gap-2.5 text-left cursor-pointer"
              >
                <div className="flex items-center gap-3 min-w-0 flex-1">
                  <span
                    className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 transition-colors ${
                      parsedClaimAmount > 0 && claimedSlipUrl && depositValidation.valid
                        ? 'bg-emerald-500 text-white shadow-2xs'
                        : carrierPaymentReq.mandatory && carrierPaymentReq.mode === 'full'
                        ? 'bg-rose-50 text-rose-600 border border-rose-200/80'
                        : 'bg-teal-50 text-teal-700 border border-teal-200/70'
                    }`}
                  >
                    {parsedClaimAmount > 0 && claimedSlipUrl && depositValidation.valid ? (
                      <Check className="w-4.5 h-4.5 stroke-[3]" />
                    ) : (
                      <Wallet className="w-4.5 h-4.5" />
                    )}
                  </span>
                  <div className="min-w-0 flex-1">
                    <span className="text-[14px] font-extrabold text-slate-900 leading-snug block">
                      {carrierPaymentReq.mandatory && carrierPaymentReq.mode === 'full' ? (
                        <>
                          ໂອນເຕັມຍອດ{' '}
                          <span className="font-mono text-rose-600 tabular-nums">
                            {remaining.toLocaleString()} ₭
                          </span>
                        </>
                      ) : carrierPaymentReq.mandatory && carrierPaymentReq.requiredAmount > 0 ? (
                        <>
                          ໂອນມັດຈຳ{' '}
                          <span className="font-mono text-amber-600 tabular-nums">
                            {carrierPaymentReq.requiredAmount.toLocaleString()} ₭
                          </span>
                        </>
                      ) : hasPartialDeposit ? (
                        <>
                          ໂອນຍອດທີ່ເຫຼືອ{' '}
                          <span className="font-mono text-teal-700 tabular-nums">
                            {remaining.toLocaleString()} ₭
                          </span>
                        </>
                      ) : (
                        'ໂອນມັດຈຳ ຫຼື ໂອນເຕັມ'
                      )}
                    </span>
                    <p className="text-[11px] text-slate-500 font-medium leading-snug mt-0.5">
                      {parsedClaimAmount > 0 && claimedSlipUrl && !effectiveShowDeposit
                        ? `ໂອນແລ້ວ ${parsedClaimAmount.toLocaleString()} ₭`
                        : carrierPaymentReq.mandatory && carrierPaymentReq.mode === 'full'
                        ? 'ຂົນສົ່ງນີ້ບໍ່ມີປາຍທາງ ກະລຸນາໂອນເຕັມຍອດແລ້ວແນບສະລິບ'
                        : carrierPaymentReq.mandatory
                        ? 'ກະລຸນາໂອນມັດຈຳຕາມເງື່ອນໄຂຂົນສົ່ງແລ້ວແນບສະລິບ'
                        : 'ສະແກນ QR ຫຼື ໂອນຜ່ານເລກບັນຊີ ແລ້ວແນບສະລິບ'}
                    </p>
                  </div>
                </div>
                <span className="w-7 h-7 rounded-full bg-slate-100 text-slate-500 flex items-center justify-center shrink-0">
                  {effectiveShowDeposit ? (
                    <ChevronUp className="w-4 h-4" />
                  ) : (
                    <ChevronDown className="w-4 h-4" />
                  )}
                </span>
              </button>

              {effectiveShowDeposit && (
                <div className="px-4 pb-4 pt-3 border-t border-slate-100 space-y-3.5">
                  {/* Multi-Bank Selector Tabs (automatically shown when shop has 2+ banks) */}
                  {availableBanks.length > 1 && (
                    <div className="space-y-1.5">
                      <p className="text-[11px] font-bold text-slate-500">
                        ເລືອກທະນາຄານທີ່ສະດວກໂອນ
                      </p>
                      <div className="p-1 rounded-xl bg-slate-100/90 border border-slate-200/70 flex flex-wrap gap-1">
                        {availableBanks.map((bank, idx) => {
                          const isSelected = idx === selectedBankIdx;
                          return (
                            <button
                              key={bank.id}
                              type="button"
                              onClick={() => {
                                setSelectedBankIdx(idx);
                                setCopiedBankAcct(false);
                              }}
                              className={`flex-1 min-w-[92px] py-2 px-3 rounded-lg text-xs font-extrabold transition-all cursor-pointer active:scale-98 ${
                                isSelected
                                  ? 'bg-white text-sky-700 shadow-xs ring-1 ring-slate-200/90'
                                  : 'text-slate-600 hover:text-slate-900'
                              }`}
                            >
                              {bank.bankName}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {/* Single-Layer QR Code + Unified Account & Save QR Row */}
                  {activeBank && (
                    <div className="space-y-2.5">
                      {activeBank.qrImage && (
                        <div className="flex flex-col items-center">
                          <button
                            type="button"
                            onClick={() =>
                              setEnlargedImage({
                                url: activeBank.qrImage,
                                title: `${activeBank.bankName} • ${shopName || 'ຮ້ານຄ້າ'}`,
                                subtitle: activeBank.accountName || activeBank.accountNumber || undefined,
                              })
                            }
                            className="w-full max-w-[238px] mx-auto cursor-pointer active:scale-[0.99] transition-transform block focus:outline-none"
                            title="ແຕະເພື່ອຂະຫຍາຍ QR"
                          >
                            <img
                              src={activeBank.qrImage}
                              alt={`${activeBank.bankName} QR`}
                              className="w-full max-h-[255px] object-contain rounded-2xl mx-auto block"
                            />
                          </button>
                          <span className="text-[10.5px] font-medium text-slate-400 mt-1">
                            ແຕະຮູບ QR ເພື່ອຂະຫຍາຍ
                          </span>
                        </div>
                      )}

                      {(activeBank.accountName || activeBank.accountNumber || activeBank.qrImage) && (
                        <div className="rounded-xl bg-slate-50/90 border border-slate-200/80 px-3 py-2.5 flex items-center justify-between gap-2.5">
                          <div className="min-w-0 flex-1">
                            {activeBank.accountName && (
                              <p className="text-[11px] font-bold text-slate-500 truncate leading-tight">
                                {availableBanks.length > 1 ? `${activeBank.bankName} · ` : ''}
                                {activeBank.accountName}
                              </p>
                            )}
                            {activeBank.accountNumber && (
                              <button
                                type="button"
                                onClick={() => {
                                  void copyToClipboard(activeBank.accountNumber);
                                  setCopiedBankAcct(true);
                                  setTimeout(() => setCopiedBankAcct(false), 1800);
                                }}
                                aria-label="ຄັດລອກເລກບັນຊີ"
                                title="ແຕະເພື່ອຄັດລອກເລກບັນຊີ"
                                className="mt-0.5 inline-flex items-center gap-1.5 max-w-full group cursor-pointer active:scale-98 text-left"
                              >
                                <span className="text-[13px] font-mono font-black text-slate-900 tracking-tight truncate">
                                  {activeBank.accountNumber}
                                </span>
                                <span
                                  className={`shrink-0 inline-flex items-center justify-center w-6 h-6 rounded-md transition-colors ${
                                    copiedBankAcct
                                      ? 'bg-emerald-100 text-emerald-700'
                                      : 'bg-white text-sky-600 border border-slate-200/90 group-hover:bg-sky-50'
                                  }`}
                                >
                                  {copiedBankAcct ? (
                                    <Check className="w-3.5 h-3.5 stroke-[2.8]" />
                                  ) : (
                                    <Copy className="w-3.5 h-3.5" />
                                  )}
                                </span>
                              </button>
                            )}
                          </div>

                          {activeBank.qrImage && (
                            <button
                              type="button"
                              onClick={() => void handleDownloadQrImage(activeBank.qrImage)}
                              className="shrink-0 inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl bg-sky-600 hover:bg-sky-700 text-white text-[11.5px] font-extrabold shadow-2xs cursor-pointer active:scale-95 transition-colors whitespace-nowrap"
                            >
                              <Download className="w-3.5 h-3.5" />
                              <span>ບັນທຶກ QR</span>
                            </button>
                          )}
                        </div>
                      )}
                    </div>
                  )}

                  {/* Simple Amount Input + Dynamic Quick-Fill Chips */}
                  <div className="flex flex-col gap-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <label className="text-[11.5px] font-extrabold text-slate-700">
                        ຍອດໂອນ
                      </label>
                      <div className="flex items-center gap-1.5">
                        {carrierPaymentReq.mandatory && carrierPaymentReq.mode === 'full' ? (
                          <button
                            type="button"
                            onClick={() => setClaimedDepositInput(String(remaining))}
                            className={`px-2.5 py-0.5 rounded-full text-[11px] font-extrabold border transition-all cursor-pointer active:scale-95 ${
                              parsedClaimAmount === remaining
                                ? 'bg-emerald-600 text-white border-emerald-600'
                                : 'bg-white text-rose-700 border-rose-300 hover:bg-rose-50'
                            }`}
                          >
                            ໂອນເຕັມ {remaining.toLocaleString()} ₭
                          </button>
                        ) : (
                          <>
                            {carrierPaymentReq.mandatory &&
                            carrierPaymentReq.mode === 'deposit' &&
                            carrierPaymentReq.requiredAmount > 0 &&
                            carrierPaymentReq.requiredAmount < remaining ? (
                              <button
                                type="button"
                                onClick={() =>
                                  setClaimedDepositInput(String(carrierPaymentReq.requiredAmount))
                                }
                                className={`px-2.5 py-0.5 rounded-full text-[11px] font-extrabold border transition-all cursor-pointer active:scale-95 ${
                                  parsedClaimAmount === carrierPaymentReq.requiredAmount
                                    ? 'bg-emerald-600 text-white border-emerald-600'
                                    : 'bg-white text-amber-700 border-amber-300 hover:bg-amber-50'
                                }`}
                              >
                                {carrierPaymentReq.requiredAmount.toLocaleString()} ₭
                              </button>
                            ) : (
                              !hasPartialDeposit && (
                                <button
                                  type="button"
                                  onClick={() => setClaimedDepositInput('20000')}
                                  className={`px-2.5 py-0.5 rounded-full text-[11px] font-extrabold border transition-all cursor-pointer active:scale-95 ${
                                    parsedClaimAmount === 20000
                                      ? 'bg-emerald-600 text-white border-emerald-600'
                                      : 'bg-white text-slate-700 border-slate-200 hover:border-emerald-400'
                                  }`}
                                >
                                  20,000 ₭
                                </button>
                              )
                            )}
                            {remaining > 0 && (
                              <button
                                type="button"
                                onClick={() => setClaimedDepositInput(String(remaining))}
                                className={`px-2.5 py-0.5 rounded-full text-[11px] font-extrabold border transition-all cursor-pointer active:scale-95 ${
                                  parsedClaimAmount === remaining
                                    ? 'bg-emerald-600 text-white border-emerald-600'
                                    : 'bg-white text-emerald-700 border-emerald-300 hover:bg-emerald-50'
                                }`}
                              >
                                ເຕັມຍອດ
                              </button>
                            )}
                          </>
                        )}
                      </div>
                    </div>
                    <div className="relative">
                      <input
                        id="deposit-amount-input"
                        type="text"
                        inputMode="numeric"
                        value={
                          claimedDepositInput
                            ? Number(claimedDepositInput.replace(/[^\d]/g, '') || 0).toLocaleString()
                            : ''
                        }
                        onChange={(e) => {
                          const raw = e.target.value.replace(/[^\d]/g, '').slice(0, 9);
                          setClaimedDepositInput(raw);
                        }}
                        placeholder={
                          carrierPaymentReq.mandatory && carrierPaymentReq.requiredAmount > 0
                            ? `${carrierPaymentReq.requiredAmount.toLocaleString()}`
                            : 'ໃສ່ຈຳນວນເງິນ...'
                        }
                        className={`w-full pl-3.5 pr-11 py-2.5 text-sm rounded-xl border outline-none transition-all font-mono font-extrabold ${
                          (attemptedSubmit &&
                            (depositValidation.reason === 'missing_amount' ||
                              depositValidation.reason === 'missing_both' ||
                              depositValidation.reason === 'below_minimum')) ||
                          depositValidation.reason === 'below_minimum'
                            ? 'bg-rose-50/70 border-rose-400 text-slate-900 focus:ring-2 focus:ring-rose-500/20'
                            : parsedClaimAmount > 0
                            ? 'bg-white border-emerald-400 text-emerald-950 focus:ring-2 focus:ring-emerald-500/20'
                            : 'bg-white border-slate-200 text-slate-900 focus:border-teal-400 focus:ring-2 focus:ring-teal-400/20'
                        }`}
                      />
                      <span className="absolute right-3.5 top-1/2 -translate-y-1/2 text-xs font-extrabold text-slate-400 pointer-events-none">
                        ₭
                      </span>
                    </div>
                  </div>

                  {/* Slip Photo Upload */}
                  {claimedSlipUrl ? (
                    <div className="flex items-center gap-2.5 p-2 rounded-xl bg-white border border-emerald-200">
                      <button
                        type="button"
                        onClick={() =>
                          setEnlargedImage({
                            url: claimedSlipUrl,
                            title: 'ສະລິບໂອນມັດຈຳ',
                            subtitle:
                              parsedClaimAmount > 0
                                ? `${parsedClaimAmount.toLocaleString()} ₭`
                                : undefined,
                          })
                        }
                        className="w-11 h-11 rounded-lg overflow-hidden border border-slate-200 shrink-0 cursor-pointer"
                      >
                        <img
                          src={claimedSlipUrl}
                          alt="ສະລິບໂອນມັດຈຳ"
                          className="w-full h-full object-cover"
                        />
                      </button>
                      <div className="min-w-0 flex-1">
                        <p className="text-[11.5px] font-extrabold text-emerald-700">
                          ແນບສະລິບແລ້ວ ✓
                        </p>
                        <p className="text-[10px] text-slate-400">ແຕະເພື່ອຂະຫຍາຍ</p>
                      </div>
                      <button
                        type="button"
                        onClick={() => setClaimedSlipUrl('')}
                        className="w-7 h-7 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-600 flex items-center justify-center shrink-0 cursor-pointer"
                        title="ລຶບຮູບສະລິບ"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ) : (
                    <label
                      id="deposit-slip-box"
                      className={`w-full px-3 py-2.5 rounded-xl border border-dashed transition-colors flex items-center justify-center gap-2 text-xs font-bold cursor-pointer ${
                        attemptedSubmit &&
                        (depositValidation.reason === 'missing_slip' ||
                          depositValidation.reason === 'missing_both')
                          ? 'border-rose-400 bg-rose-50/70 text-rose-700'
                          : 'border-slate-300 bg-white hover:border-emerald-400 hover:bg-emerald-50/40 text-slate-600'
                      }`}
                    >
                      {uploadingSlip ? (
                        <>
                          <Loader2 className="w-4 h-4 animate-spin text-emerald-600" />
                          <span>ກຳລັງອັບໂຫຼດ...</span>
                        </>
                      ) : (
                        <>
                          <Upload className="w-4 h-4 text-emerald-600" />
                          <span>ແນບສະລິບ</span>
                        </>
                      )}
                      <input
                        type="file"
                        accept="image/*"
                        disabled={uploadingSlip}
                        onChange={handleSlipFileChange}
                        className="hidden"
                      />
                    </label>
                  )}
                  {slipUploadError && (
                    <p className="text-[11px] font-bold text-rose-600">{slipUploadError}</p>
                  )}
                  {!depositValidation.valid &&
                    (attemptedSubmit ||
                      depositValidation.reason === 'missing_slip' ||
                      depositValidation.reason === 'missing_amount' ||
                      depositValidation.reason === 'below_minimum') &&
                    depositValidation.errorMessage && (
                      <p className="text-[11px] text-rose-600 font-bold flex items-center gap-1 bg-rose-50 border border-rose-200 rounded-xl px-2.5 py-2">
                        <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                        <span>{depositValidation.errorMessage}</span>
                      </p>
                    )}

                  <p className="pt-0.5 text-[10.5px] text-slate-400 font-medium flex items-center justify-center gap-1 text-center">
                    <ShieldCheck className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                    <span>ສະລິບຈະຖືກສົ່ງໃຫ້ທາງຮ້ານກວດສອບໂດຍກົງ</span>
                  </p>
                </div>
              )}
            </div>
            );
          })()}

          {/* Validation Summary Warning (if user clicked save without completing form) */}
          {attemptedSubmit && !isFormComplete && (
            <div className="bg-rose-50 border-2 border-rose-300 text-rose-800 rounded-2xl p-4 flex items-start gap-3 text-xs shadow-sm">
              <AlertCircle className="w-5 h-5 text-rose-600 shrink-0 mt-0.5" />
              <div className="flex flex-col gap-1">
                <strong className="text-sm font-black text-rose-900">
                  ຍັງຕື່ມຂໍ້ມູນບໍ່ຄົບຖ້ວນ ບໍ່ສາມາດບັນທຶກໄດ້:
                </strong>
                <ul className="list-disc list-inside space-y-0.5 text-rose-700 font-semibold pl-1">
                  {!transport && <li>ຍັງບໍ່ໄດ້ເລືອກ ບໍລິສັດຂົນສົ່ງ</li>}
                  {!village.trim() && <li>ຍັງບໍ່ໄດ້ປ້ອນ ຊື່ບ້ານ ຫຼື ສາຂາຂົນສົ່ງ</li>}
                  {!district.trim() && <li>ຍັງບໍ່ໄດ້ປ້ອນ ຊື່ເມືອງ</li>}
                  {!province.trim() && <li>ຍັງບໍ່ໄດ້ເລືອກ ແຂວງ</li>}
                  {!customerPhone.trim() && <li>ຍັງບໍ່ໄດ້ໃສ່ ເບີໂທ</li>}
                  {!depositValidation.valid && depositValidation.errorMessage && (
                    <li>{depositValidation.errorMessage}</li>
                  )}
                </ul>
              </div>
            </div>
          )}

          {saveError && (
            <div className="bg-rose-50 border border-rose-200 rounded-2xl p-3.5 text-xs font-bold text-rose-700 flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0 text-rose-600" />
              <span>{saveError}</span>
            </div>
          )}

          {/* Sleek Compact Submit / WhatsApp Button */}
          <div className="flex justify-center pt-1">
            <button
              type="submit"
              disabled={saving}
              className={`w-full sm:w-auto sm:min-w-[260px] h-11 px-5 rounded-xl font-extrabold text-[13px] text-white shadow-md active:scale-95 transition-all inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed ${
                isFormComplete
                  ? 'bg-gradient-to-r from-[#25D366] to-emerald-600 hover:brightness-105 shadow-emerald-600/25'
                  : 'bg-gradient-to-r from-slate-700 to-slate-800 hover:from-slate-800 hover:to-slate-900 shadow-slate-700/20'
              }`}
            >
              {saving ? (
                <>
                  <div className="w-3.5 h-3.5 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                  <span>ກຳລັງບັນທຶກ...</span>
                </>
              ) : (
                <>
                  <WhatsAppIcon className="w-4 h-4 fill-white shrink-0" />
                  <span>
                    {isFormComplete
                      ? 'ບັນທຶກ & ສົ່ງ WhatsApp'
                      : `ຕື່ມຂໍ້ມູນໃຫ້ຄົບ (${completedFieldCount}/${totalRequiredSteps}) ເພື່ອບັນທຶກ`}
                  </span>
                  <ArrowRight className="w-3.5 h-3.5 shrink-0" />
                </>
              )}
            </button>
          </div>
        </form>
        )}

        {/* Footer info (Clean Shield Icon — No Sparkle Stars) */}
        <p className="flex items-center justify-center gap-1.5 text-center text-[11px] font-semibold text-slate-400 tracking-wide py-2">
          <ShieldCheck className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
          <span>
            {isShippingLocked
              ? 'ຂອບໃຈທີ່ອຸດໜູນທາງຮ້ານ ທ່ານສາມາດເປີດລິ້ງນີ້ເບິ່ງລາຍການຍ້ອນຫຼັງໄດ້ຕະຫຼອດ'
              : 'ຂໍ້ມູນຂອງທ່ານຈະຖືກສົ່ງໃຫ້ທາງຮ້ານໂດຍກົງເພື່ອຈັດກຽມພັດສະດຸ'}
          </span>
        </p>

        {/* ── Full-Screen Image Lightbox Modal ── */}
        {enlargedImage && (
          <div
            className="fixed inset-0 z-[10000] bg-slate-950/92 backdrop-blur-md flex flex-col items-center justify-between p-3.5 sm:p-6 animate-in fade-in duration-200 select-none"
            onClick={() => setEnlargedImage(null)}
          >
            {/* Top Bar with Title, Subtitle, and Prominent Close Button */}
            <div
              className="w-full max-w-xl flex items-center justify-between gap-3 text-white pt-1 sm:pt-3 px-2"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="min-w-0 pr-2">
                <h4 className="text-sm sm:text-base font-black text-white truncate drop-shadow-md">
                  {enlargedImage.title || 'ຮູບສິນຄ້າ'}
                </h4>
                {enlargedImage.subtitle && (
                  <p className="text-xs sm:text-sm font-bold text-teal-400 mt-0.5 drop-shadow-sm truncate">
                    {enlargedImage.subtitle}
                  </p>
                )}
              </div>

              {/* Beautiful, High-Contrast Close Button */}
              <button
                type="button"
                onClick={() => setEnlargedImage(null)}
                className="w-10 h-10 sm:w-11 sm:h-11 rounded-full bg-white/20 hover:bg-white/30 active:scale-90 text-white flex items-center justify-center backdrop-blur-md transition-all cursor-pointer shadow-lg shrink-0 border border-white/25 ring-2 ring-white/10"
                title="ປິດໜ້າຕ່າງ (Close)"
              >
                <X className="w-5 h-5 sm:w-6 sm:h-6 stroke-[2.5]" />
              </button>
            </div>

            {/* Centered High-Res Image with Zoom Effect */}
            <div
              className="relative max-w-xl w-full flex-1 flex items-center justify-center p-2 overflow-hidden my-auto"
              onClick={(e) => e.stopPropagation()}
            >
              <img
                src={enlargedImage.url}
                alt={enlargedImage.title || 'Product Image'}
                className="max-h-[72vh] sm:max-h-[76vh] max-w-full w-auto h-auto object-contain rounded-2xl shadow-2xl border border-white/15 animate-in zoom-in-95 duration-200 ring-4 ring-black/40"
              />
            </div>

            {/* Bottom Bar: Dismiss notice & Close action */}
            <div
              className="w-full max-w-xl flex items-center justify-center pb-2 sm:pb-4"
              onClick={(e) => e.stopPropagation()}
            >
              <button
                type="button"
                onClick={() => setEnlargedImage(null)}
                className="px-6 py-2.5 rounded-full bg-white/15 hover:bg-white/25 active:scale-95 text-white font-extrabold text-xs sm:text-sm backdrop-blur-md border border-white/20 transition-all flex items-center gap-2 cursor-pointer shadow-md"
              >
                <X className="w-4 h-4" />
                <span>ແຕະເພື່ອປິດ</span>
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

export default function ShippingPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-slate-50 flex items-center justify-center p-4">
          <div className="w-10 h-10 border-4 border-emerald-500/20 border-t-emerald-600 rounded-full animate-spin" />
        </div>
      }
    >
      <ShippingContent />
    </Suspense>
  );
}
