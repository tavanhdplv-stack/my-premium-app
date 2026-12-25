'use client';

import React, { useState, useEffect, useRef } from 'react';
import { supabase } from '@/app/lib/supabase';
import { supabaseStorefront } from '@/app/lib/supabaseStorefront';
import {
  Store,
  Bell,
  Loader2,
  Save,
  Check,
  ShieldCheck,
  Sliders,
  PlusCircle,
  Users,
} from 'lucide-react';
import {
  TransportPhones,
  getLocalTransportPhones,
  saveLocalTransportPhones,
  sanitizeTransportPhones,
} from '@/app/lib/transportPhones';
import {
  type ShopBankAccount,
  resolveShopBankAccounts,
  sanitizeBankAccounts,
} from '@/app/lib/bankAccounts';
import { uploadImageDirect, deleteImageByUrl } from '@/app/lib/uploadImage';
import { useTheme } from '@/app/components/ThemeProvider';
import { fetchStaffRoster } from '@/app/lib/staffUtils';
import { wasPopHandledByBackStack, useBackButton } from '@/app/lib/backStack';
import {
  SESSION_KEY,
  UserAccount,
  cleanPhoneNumber,
  changeUserPin,
  changeUserPhone,
  isShopSlugTaken,
  listAllShopAccounts,
  createNewShopAccount,
  adminResetShopPin,
  adminToggleShopStorefront,
  adminToggleShopChat,
  adminToggleShopStockCatalog,
  adminUpdateShopQuota,
  deleteShopAccount,
  isStorefrontAllowedForShop,
  impersonateShopSession,
} from '@/app/lib/authUtils';
import { getCurrentShopSlug } from '@/app/lib/shopFilter';
import {
  DEFAULT_NOTIFY_TEMPLATES,
  normalizeArrivedNotifyTemplates,
  getStoredArrivedNotifyTemplates,
  saveStoredArrivedNotifyTemplates,
} from '@/app/lib/notifyUtils';
import { formatPhoneWithZero } from '@/app/lib/phoneUtils';
import { getShopStorefrontUrl } from '@/app/lib/orderLinkUtils';
import { getAdminBaseUrl, getShopContactUrl } from '@/app/lib/siteUrls';
import {
  DEFAULT_SHOP_CONTACT_LINKS,
  type ShopContactLinks,
  sanitizeShopContactLinks,
} from '@/app/lib/contactLinks';
import { estimateStorageFromOrderLimit } from '@/app/lib/monthlyPlanUtils';
import { CategoryTab } from './orderSettingsUi';

export interface OrderSettingsProps {
  currentUser?: UserAccount | null;
  isActive?: boolean;
  onBackHome?: () => void;
  onEditOrder?: (orderId: string) => void;
  onAccountUpdated?: (patch: Partial<UserAccount>) => void;
}

export function useOrderSettingsState({
  currentUser,
  isActive = true,
  onBackHome,
  onEditOrder,
  onAccountUpdated,
}: OrderSettingsProps = {}) {
  const { appZoom, setAppZoom, setTheme } = useTheme();
  const isStaffSession = Boolean(currentUser?.isStaff);
  // ── State ─────────────────────────────────────────────────────────────
  const [activeTab, setActiveTab] = useState<CategoryTab>('hub');
  const [staffCount, setStaffCount] = useState<number>(0);
  const avatarInputRef = useRef<HTMLInputElement>(null);
  const [uploadingAvatar, setUploadingAvatar] = useState(false);
  const [copiedIdPhone, setCopiedIdPhone] = useState(false);
  const [shopName, setShopName] = useState('PreOrder');
  const [shopLogo, setShopLogo] = useState('');
  const [shopPhone, setShopPhone] = useState('');
  const [transportPhones, setTransportPhones] = useState<TransportPhones>(() => getLocalTransportPhones());
  const [shopSlug, setShopSlug] = useState(() => {
    if (typeof window !== 'undefined') {
      return (getCurrentShopSlug() || 'namfon').toLowerCase();
    }
    return 'namfon';
  });
  const [bcelAccountName, setBcelAccountName] = useState('');
  const [bcelAccountNumber, setBcelAccountNumber] = useState('');
  const [bcelQrImage, setBcelQrImage] = useState('');
  const [bankAccounts, setBankAccounts] = useState<ShopBankAccount[]>([]);
  const [shopNotice, setShopNotice] = useState('');
  const [contactLinks, setContactLinks] = useState<ShopContactLinks>({ ...DEFAULT_SHOP_CONTACT_LINKS });
  const [copiedContactLink, setCopiedContactLink] = useState(false);
  const [copiedSlugLink, setCopiedSlugLink] = useState(false);
  const [copiedAppLink, setCopiedAppLink] = useState(false);
  const [exchangeRate, setExchangeRate] = useState('750');
  const [shippingTime, setShippingTime] = useState('1-2 ອາທິດ');
  const [defaultDeposit, setDefaultDeposit] = useState('0');
  const [availableSizes, setAvailableSizes] = useState('S, M, L, XL, XXL');
  const [showProfit, setShowProfit] = useState(true);
  const [darkDefault, setDarkDefault] = useState(false);
  const [showOtherServices, setShowOtherServices] = useState(() => {
    if (typeof window !== 'undefined') {
      const slug = (getCurrentShopSlug() || 'namfon').toLowerCase();
      return localStorage.getItem(`showOtherServices_${slug}`) !== 'false';
    }
    return true;
  });
  const [togglingOtherServices, setTogglingOtherServices] = useState(false);
  const [notifyDelay, setNotifyDelay] = useState('0');
  const [maxNotifyRounds, setMaxNotifyRounds] = useState<number>(3);
  const [notifyTemplates, setNotifyTemplates] = useState<string[]>([...DEFAULT_NOTIFY_TEMPLATES]);
  const [activeRoundTab, setActiveRoundTab] = useState<number>(1);
  const [arrivedNotifyTemplates, setArrivedNotifyTemplates] = useState<string[]>(() =>
    getStoredArrivedNotifyTemplates(
      typeof window !== 'undefined' ? (getCurrentShopSlug() || 'namfon').toLowerCase() : 'namfon'
    )
  );
  const [activeArrivedRoundTab, setActiveArrivedRoundTab] = useState<number>(1);
  const [notifyMessageTemplate, setNotifyMessageTemplate] = useState(
    'ສະບາຍດີ {customer_name}, ສິນຄ້າທີ່ສັ່ງມາມາຮອດແລ້ວເດີ້! ກະລຸນາເຂົ້າມາຮັບສິນຄ້າດ້ວຍເດີ້ 📦'
  );
  const [banners, setBanners] = useState<string[]>([]);
  const [showBanners, setShowBanners] = useState(false);
  const [uploadingBanner, setUploadingBanner] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [fetching, setFetching] = useState(true);
  const [savingSection, setSavingSection] = useState<string | null>(null);
  const [message, setMessage] = useState<{
    type: 'success' | 'error' | '';
    text: string;
  }>({ type: '', text: '' });

  // ── Security & Account State ──
  const [currentPhone, setCurrentPhone] = useState('');
  const [oldPin, setOldPin] = useState('');
  const [newPin, setNewPin] = useState('');
  const [confirmNewPin, setConfirmNewPin] = useState('');
  const [newPhoneInput, setNewPhoneInput] = useState('');
  const [phonePinVerify, setPhonePinVerify] = useState('');
  const [securityLoading, setSecurityLoading] = useState(false);
  const [securityMessage, setSecurityMessage] = useState<{
    type: 'success' | 'error' | '';
    text: string;
  }>({ type: '', text: '' });

  // ── Multi-Shop Management State ('shops' tab - Admin Only) ──
  const [allowStorefront, setAllowStorefront] = useState(() => {
    if (typeof window !== 'undefined') {
      const slug = (getCurrentShopSlug() || 'namfon').toLowerCase();
      if (slug === 'namfon' || slug === '2055796816') return true;
      return localStorage.getItem('allowStorefront') === 'true';
    }
    return false;
  });
  const [allShops, setAllShops] = useState<UserAccount[]>([]);
  const [loadingShops, setLoadingShops] = useState(false);
  const [newShopName, setNewShopName] = useState('');
  const [newShopSlug, setNewShopSlug] = useState('');
  const [newShopPhone, setNewShopPhone] = useState('');
  const [newShopPin, setNewShopPin] = useState('');
  const [newShopAllowStorefront, setNewShopAllowStorefront] = useState(false);
  const [newShopDbLimitMb, setNewShopDbLimitMb] = useState('50');
  const [newShopImgLimitMb, setNewShopImgLimitMb] = useState('100');
  const [newShopExcessFeeLak, setNewShopExcessFeeLak] = useState('50000');
  const [newShopOrderLimit, setNewShopOrderLimit] = useState('200');
  const [newShopMonthlyPrice, setNewShopMonthlyPrice] = useState('120000');
  const [showNewShopPin, setShowNewShopPin] = useState(true);
  const [creatingShop, setCreatingShop] = useState(false);
  const [createdShopResult, setCreatedShopResult] = useState<{
    shopName: string;
    shopSlug: string;
    phone: string;
    pin: string;
    allowStorefront: boolean;
    dbLimitMb: number;
    imgLimitMb: number;
    excessFeeLak: number;
    monthlyOrderLimit: number;
    monthlyPriceLak: number;
  } | null>(null);
  const [copiedNewCredentials, setCopiedNewCredentials] = useState(false);
  const [resetPinTarget, setResetPinTarget] = useState<UserAccount | null>(null);
  const [resetPinValue, setResetPinValue] = useState('');
  const [resettingPin, setResettingPin] = useState(false);
  const [togglingStorefrontPhone, setTogglingStorefrontPhone] = useState<string | null>(null);
  const [togglingChatPhone, setTogglingChatPhone] = useState<string | null>(null);
  const [togglingStockCatalogPhone, setTogglingStockCatalogPhone] = useState<string | null>(null);
  const [newShopAllowChat, setNewShopAllowChat] = useState(false);
  const [quotaEditTarget, setQuotaEditTarget] = useState<UserAccount | null>(null);
  const [editDbLimitMb, setEditDbLimitMb] = useState('50');
  const [editImgLimitMb, setEditImgLimitMb] = useState('100');
  const [editExcessFeeLak, setEditExcessFeeLak] = useState('50000');
  const [editMonthlyOrderLimit, setEditMonthlyOrderLimit] = useState('0');
  const [editMonthlyPriceLak, setEditMonthlyPriceLak] = useState('0');
  const [savingQuota, setSavingQuota] = useState(false);
  const [selectedShopPhone, setSelectedShopPhone] = useState<string | null>(null);

  const selectedShop = selectedShopPhone
    ? allShops.find(
        (s) =>
          s.phone === selectedShopPhone ||
          cleanPhoneNumber(s.phone) === cleanPhoneNumber(selectedShopPhone)
      ) || null
    : null;

  const openShopDetail = (acc: UserAccount) => {
    setSelectedShopPhone(acc.phone);
    setQuotaEditTarget(acc);
    setEditDbLimitMb(String(acc.dbLimitMb || 50));
    setEditImgLimitMb(String(acc.imgLimitMb || 100));
    setEditExcessFeeLak(String(acc.excessFeeLak ?? 50000));
    setEditMonthlyOrderLimit(String(acc.monthlyOrderLimit ?? 0));
    setEditMonthlyPriceLak(String(acc.monthlyPriceLak ?? 0));
    setResetPinTarget(acc);
    setResetPinValue('');
    if (typeof window !== 'undefined') {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  };

  const closeShopDetail = () => {
    setSelectedShopPhone(null);
    setQuotaEditTarget(null);
    setResetPinTarget(null);
    setResetPinValue('');
  };

  useBackButton(activeTab === 'shops' && Boolean(selectedShopPhone), () => {
    closeShopDetail();
  });

  // ── Server Storage Remaining & Impact Calculator ──
  const [serverRemaining, setServerRemaining] = useState({
    dbPct: 99.7,
    imgPct: 88.8,
    dbMb: 498.5,
    imgMb: 888.0,
  });

  const fetchServerUsage = async () => {
    try {
      const { count } = await supabase.from('orders').select('*', { count: 'exact', head: true });
      const c = count || 0;
      const dbUsed = (c * 2) / 1000;
      const imgUsed = (c * 150) / 1000;
      const dbRemMb = Math.max(0, Number((500 - dbUsed).toFixed(2)));
      const imgRemMb = Math.max(0, Number((1000 - imgUsed).toFixed(2)));
      const dbRemPct = Number(((dbRemMb / 500) * 100).toFixed(1));
      const imgRemPct = Number(((imgRemMb / 1000) * 100).toFixed(1));
      setServerRemaining({
        dbPct: dbRemPct,
        imgPct: imgRemPct,
        dbMb: dbRemMb,
        imgMb: imgRemMb,
      });
    } catch (err) {
      console.error('Failed to fetch server remaining storage:', err);
    }
  };

  const calcStorageImpact = (dbMbStr: string, imgMbStr: string) => {
    const dbInput = Number(dbMbStr) || 0;
    const imgInput = Number(imgMbStr) || 0;

    const dbDropPct = Number(((dbInput / 500) * 100).toFixed(1));
    const imgDropPct = Number(((imgInput / 1000) * 100).toFixed(1));

    const projectedDbPct = Number((serverRemaining.dbPct - dbDropPct).toFixed(1));
    const projectedImgPct = Number((serverRemaining.imgPct - imgDropPct).toFixed(1));

    const projectedDbMb = Math.max(0, Number((serverRemaining.dbMb - dbInput).toFixed(1)));
    const projectedImgMb = Math.max(0, Number((serverRemaining.imgMb - imgInput).toFixed(1)));

    return {
      dbInput,
      imgInput,
      dbDropPct,
      imgDropPct,
      projectedDbPct,
      projectedImgPct,
      projectedDbMb,
      projectedImgMb,
    };
  };

  const isSuperAdminOrigin = Boolean(
    !isStaffSession &&
      currentUser &&
      (currentUser.shopSlug === 'namfon' ||
        currentUser.phone === '2055796816' ||
        currentUser.superAdminOriginPhone === '2055796816')
  );

  const cleanActivePhone = (currentUser?.phone || currentPhone || shopPhone || '').replace(/\D/g, '');
  // Strictly evaluate against the authenticated session shopSlug (NEVER the editable draft input!)
  const authenticatedShopSlug = (
    currentUser?.shopSlug ||
    (typeof window !== 'undefined' ? getCurrentShopSlug() : '') ||
    ''
  )
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_-]/g, '');
  const isPrimaryAdmin =
    !isStaffSession &&
    (authenticatedShopSlug === 'namfon' ||
      ((!authenticatedShopSlug || authenticatedShopSlug === '2055796816') &&
        (cleanActivePhone === '2055796816' || cleanActivePhone === '02055796816')));

  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const showToast = (type: 'success' | 'error' | '', text: string) => {
    setMessage({ type, text });
    if (toastTimer.current) clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setMessage({ type: '', text: '' }), 4000);
  };

  const fetchAllShops = async () => {
    setLoadingShops(true);
    try {
      const list = await listAllShopAccounts();
      setAllShops(list);
    } catch (err: any) {
      showToast('error', err?.message || 'ໂຫຼດລາຍຊື່ຮ້ານຄ້າບໍ່ສຳເລັດ');
    } finally {
      setLoadingShops(false);
    }
  };

  useEffect(() => {
    if (activeTab !== 'shops' && selectedShopPhone) {
      closeShopDetail();
    }
    if (isStaffSession && activeTab !== 'hub' && activeTab !== 'general') {
      setActiveTab('hub');
      return;
    }
    if (!isPrimaryAdmin && (activeTab === 'shops' || activeTab === 'new_shop')) {
      setActiveTab('hub');
      return;
    }
    if (isPrimaryAdmin && (activeTab === 'hub' || activeTab === 'shops' || activeTab === 'new_shop')) {
      fetchAllShops();
      if (activeTab !== 'hub') fetchServerUsage();
    }
  }, [activeTab, isPrimaryAdmin, isStaffSession]);

  const handleCreateNewShop = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isPrimaryAdmin) {
      showToast('error', 'ສະຫງວນສິດສະເພາະບັນຊີຜູ້ດູແລລະບົບຫຼັກ (Admin) ເທົ່ານັ້ນ');
      return;
    }
    setCreatingShop(true);
    setCreatedShopResult(null);
    try {
      const orderLimit = Math.max(0, Math.round(Number(newShopOrderLimit) || 0));
      const monthlyPrice = Math.max(0, Number(newShopMonthlyPrice) || 0);
      const autoStorage = estimateStorageFromOrderLimit(orderLimit);
      const res = await createNewShopAccount({
        phone: newShopPhone,
        pin: newShopPin,
        shopName: newShopName,
        shopSlug: newShopSlug,
        allowStorefront: newShopAllowStorefront,
        dbLimitMb: autoStorage.dbLimitMb,
        imgLimitMb: autoStorage.imgLimitMb,
        excessFeeLak: monthlyPrice,
        monthlyOrderLimit: orderLimit,
        monthlyPriceLak: monthlyPrice,
      });

      if (!res.success || !res.account) {
        showToast('error', res.message);
        return;
      }

      setCreatedShopResult({
        shopName: res.account.shopName,
        shopSlug: res.account.shopSlug,
        phone: res.account.phone,
        pin: newShopPin.replace(/\D/g, ''),
        allowStorefront: Boolean(res.account.allowStorefront),
        dbLimitMb: res.account.dbLimitMb || autoStorage.dbLimitMb,
        imgLimitMb: res.account.imgLimitMb || autoStorage.imgLimitMb,
        excessFeeLak: res.account.excessFeeLak ?? monthlyPrice,
        monthlyOrderLimit: res.account.monthlyOrderLimit ?? orderLimit,
        monthlyPriceLak: res.account.monthlyPriceLak ?? monthlyPrice,
      });
      setNewShopName('');
      setNewShopSlug('');
      setNewShopPhone('');
      setNewShopPin('');
      setNewShopAllowStorefront(false);
      setNewShopDbLimitMb('50');
      setNewShopImgLimitMb('100');
      setNewShopExcessFeeLak('50000');
      setNewShopOrderLimit('200');
      setNewShopMonthlyPrice('120000');
      showToast('success', res.message);
      await fetchAllShops();
    } catch (err: any) {
      showToast('error', err?.message || 'ເກີດຂໍ້ຜິດພາດໃນການສ້າງຮ້ານຄ້າໃໝ່');
    } finally {
      setCreatingShop(false);
    }
  };

  const handleSaveShopQuotaSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const target = selectedShop || quotaEditTarget;
    if (!target) return;
    setSavingQuota(true);
    try {
      const orderLimit = Math.max(0, Math.round(Number(editMonthlyOrderLimit) || 0));
      const monthlyPrice = Math.max(0, Number(editMonthlyPriceLak) || 0);
      const autoStorage = estimateStorageFromOrderLimit(orderLimit);
      const res = await adminUpdateShopQuota({
        targetPhoneRaw: target.phone,
        dbLimitMb: autoStorage.dbLimitMb,
        imgLimitMb: autoStorage.imgLimitMb,
        excessFeeLak: monthlyPrice,
        monthlyOrderLimit: orderLimit,
        monthlyPriceLak: monthlyPrice,
      });
      if (res.success) {
        showToast('success', res.message);
        if (!selectedShop) setQuotaEditTarget(null);
        await fetchAllShops();
      } else {
        showToast('error', res.message);
      }
    } finally {
      setSavingQuota(false);
    }
  };

  const handleResetShopPinSubmit = async (e: React.FormEvent): Promise<boolean> => {
    e.preventDefault();
    const target = selectedShop || resetPinTarget;
    if (!target) return false;
    setResettingPin(true);
    try {
      const res = await adminResetShopPin(target.phone, resetPinValue);
      if (res.success) {
        showToast('success', res.message);
        if (!selectedShop) setResetPinTarget(null);
        setResetPinValue('');
        return true;
      } else {
        showToast('error', res.message);
        return false;
      }
    } finally {
      setResettingPin(false);
    }
  };

  const handleDeleteShop = async (acc: UserAccount) => {
    if (acc.shopSlug === 'namfon' || acc.phone === '2055796816') {
      showToast('error', 'ບໍ່ສາມາດລຶບຮ້ານຄ້າຫຼັກໄດ້');
      return;
    }
    if (!confirm(`ທ່ານຕ້ອງການລຶບສິດການເຂົ້າລະບົບຂອງຮ້ານ "${acc.shopName}" (${acc.phone}) ແທ້ບໍ່?`)) {
      return;
    }
    const res = await deleteShopAccount(acc.phone);
    if (res.success) {
      showToast('success', res.message);
      if (selectedShopPhone === acc.phone) {
        closeShopDetail();
      }
      fetchAllShops();
    } else {
      showToast('error', res.message);
    }
  };

  const handleToggleShopChat = async (acc: UserAccount) => {
    if (acc.shopSlug === 'namfon' || acc.phone === '2055796816') {
      showToast('error', 'ຮ້ານຄ້າຫຼັກມີສິດເຂົ້າເຖິງຫ້ອງແຊັດຢູ່ສະເໝີ');
      return;
    }
    const nextAllow = !acc.allowChatRoom;
    setTogglingChatPhone(acc.phone);
    try {
      const res = await adminToggleShopChat(acc.phone, nextAllow);
      if (res.success) {
        showToast('success', res.message);
        if (acc.shopSlug === shopSlug) {
          if (typeof window !== 'undefined') {
            localStorage.setItem('allowChatRoom', String(nextAllow));
          }
        }
        await fetchAllShops();
      } else {
        showToast('error', res.message);
      }
    } finally {
      setTogglingChatPhone(null);
    }
  };

  const handleToggleShopStockCatalog = async (acc: UserAccount) => {
    if (acc.shopSlug === 'namfon' || acc.phone === '2055796816') {
      showToast('error', 'ຮ້ານຄ້າຫຼັກເປີດໃຊ້ລິ້ງສິນຄ້າໃນສາງຢູ່ສະເໝີ');
      return;
    }
    const nextAllow = !acc.allowStockCatalog;
    setTogglingStockCatalogPhone(acc.phone);
    try {
      const res = await adminToggleShopStockCatalog(acc.phone, nextAllow);
      if (res.success) {
        showToast('success', res.message);
        if (acc.shopSlug === shopSlug && typeof window !== 'undefined') {
          localStorage.setItem('allowStockCatalog', String(nextAllow));
        }
        await fetchAllShops();
      } else {
        showToast('error', res.message);
      }
    } finally {
      setTogglingStockCatalogPhone(null);
    }
  };

  const handleToggleShopStorefront = async (acc: UserAccount) => {
    if (acc.shopSlug === 'namfon' || acc.phone === '2055796816') {
      showToast('error', 'ຮ້ານຄ້າຫຼັກເປີດໃຊ້ໜ້າຮ້ານອອນລາຍຢູ່ສະເໝີ');
      return;
    }
    const nextAllow = !acc.allowStorefront;
    setTogglingStorefrontPhone(acc.phone);
    try {
      const res = await adminToggleShopStorefront(acc.phone, nextAllow);
      if (res.success) {
        showToast('success', res.message);
        if (acc.shopSlug === shopSlug) {
          setAllowStorefront(nextAllow);
          if (typeof window !== 'undefined') {
            localStorage.setItem('allowStorefront', String(nextAllow));
          }
        }
        await fetchAllShops();
      } else {
        showToast('error', res.message);
      }
    } finally {
      setTogglingStorefrontPhone(null);
    }
  };

  const handleSwitchIntoShop = async (acc: UserAccount) => {
    if (typeof window === 'undefined') return;
    if (!confirm(`ທ່ານຕ້ອງການສະຫຼັບເຂົ້າໄປດູແລລະບົບຂອງຮ້ານ "${acc.shopName}" (@${acc.shopSlug}) ບໍ່?`)) {
      return;
    }
    const res = await impersonateShopSession(acc.shopSlug);
    if (!res.success || !res.account) {
      showToast('error', res.error || 'ບໍ່ສາມາດສະຫຼັບເຂົ້າຮ້ານຄ້າໄດ້ (ຕ້ອງເຂົ້າສູ່ລະບົບດ້ວຍສິດ Admin)');
      return;
    }
    const targetAcc = res.account;
    const isAllowedSf = targetAcc.shopSlug === 'namfon' ? true : targetAcc.allowStorefront === true;
    const isAllowedChat =
      targetAcc.shopSlug === 'namfon' || targetAcc.phone === '2055796816'
        ? true
        : targetAcc.allowChatRoom === true;
    const isAllowedStockCatalog =
      targetAcc.shopSlug === 'namfon' || targetAcc.phone === '2055796816'
        ? true
        : targetAcc.allowStockCatalog === true;
    const isOriginAdmin =
      shopSlug === 'namfon' ||
      cleanActivePhone === '2055796816' ||
      isSuperAdminOrigin ||
      targetAcc.superAdminOriginPhone === '2055796816';
    const sessionData = {
      phone: targetAcc.phone,
      shopName: targetAcc.shopName,
      shopSlug: targetAcc.shopSlug,
      allowStorefront: isAllowedSf,
      allowChatRoom: isAllowedChat,
      allowStockCatalog: isAllowedStockCatalog,
      ...(isOriginAdmin ? { superAdminOriginPhone: '2055796816' } : {}),
      ts: Date.now(),
    };
    if (isOriginAdmin) {
      localStorage.setItem('superAdminOriginPhone', '2055796816');
    } else {
      localStorage.removeItem('superAdminOriginPhone');
    }
    if (targetAcc.shopSlug === 'namfon') {
      localStorage.setItem('isSuperAdminSession', 'true');
    } else {
      localStorage.removeItem('isSuperAdminSession');
    }
    localStorage.setItem(SESSION_KEY, JSON.stringify(sessionData));
    localStorage.setItem('shopPhone', formatPhoneWithZero(targetAcc.phone));
    localStorage.setItem('shopName', targetAcc.shopName);
    localStorage.setItem('shopSlug', targetAcc.shopSlug);
    localStorage.setItem('allowStorefront', String(isAllowedSf));
    localStorage.setItem('allowChatRoom', String(isAllowedChat));
    localStorage.setItem('allowStockCatalog', String(isAllowedStockCatalog));
    localStorage.removeItem('shopLogo');
    window.location.reload();
  };

  const handleChangePin = async (e: React.FormEvent) => {
    e.preventDefault();
    setSecurityMessage({ type: '', text: '' });
    if (!oldPin) {
      setSecurityMessage({ type: 'error', text: 'ກະລຸນາໃສ່ລະຫັດ PIN ປັດຈຸບັນ' });
      return;
    }
    if (newPin.length < 4) {
      setSecurityMessage({ type: 'error', text: 'ລະຫັດ PIN ໃໝ່ຕ້ອງມີຢ່າງໜ້ອຍ 4 ຕົວເລກ' });
      return;
    }
    if (newPin !== confirmNewPin) {
      setSecurityMessage({ type: 'error', text: 'ລະຫັດ PIN ໃໝ່ຢືນຢັນບໍ່ຕົງກັນ' });
      return;
    }

    setSecurityLoading(true);
    try {
      const res = await changeUserPin(currentPhone, oldPin, newPin);
      if (res.success) {
        setSecurityMessage({ type: 'success', text: res.message });
        showToast('success', res.message);
        setOldPin('');
        setNewPin('');
        setConfirmNewPin('');
      } else {
        setSecurityMessage({ type: 'error', text: res.message });
      }
    } catch (err: any) {
      setSecurityMessage({ type: 'error', text: err.message || 'ເກີດຂໍ້ຜິດພາດ' });
    } finally {
      setSecurityLoading(false);
    }
  };

  const handleChangePhone = async (e: React.FormEvent) => {
    e.preventDefault();
    setSecurityMessage({ type: '', text: '' });
    if (!newPhoneInput || newPhoneInput.length < 8) {
      setSecurityMessage({ type: 'error', text: 'ກະລຸນາໃສ່ເບີໂທໃໝ່ໃຫ້ຖືກຕ້ອງ' });
      return;
    }
    if (!phonePinVerify) {
      setSecurityMessage({ type: 'error', text: 'ກະລຸນາໃສ່ລະຫັດ PIN ປັດຈຸບັນເພື່ອຢືນຢັນຕົວຕົນ' });
      return;
    }

    setSecurityLoading(true);
    try {
      const res = await changeUserPhone(currentPhone, newPhoneInput, phonePinVerify);
      if (res.success) {
        const nextPhoneRaw = cleanPhoneNumber(res.updatedAccount?.phone || newPhoneInput);
        const nextPhoneFormatted = formatPhoneWithZero(nextPhoneRaw);
        const targetSlug = authenticatedShopSlug || shopSlug || 'namfon';
        setCurrentPhone(nextPhoneFormatted || nextPhoneRaw);
        if (nextPhoneFormatted) {
          setShopPhone(nextPhoneFormatted);
          if (typeof window !== 'undefined') {
            localStorage.setItem('shopPhone', nextPhoneFormatted);
            window.dispatchEvent(
              new CustomEvent('shop_profile_updated', {
                detail: {
                  shopSlug: targetSlug,
                  phone: nextPhoneRaw,
                  shopPhone: nextPhoneFormatted,
                },
              })
            );
          }
        }
        onAccountUpdated?.({ phone: nextPhoneRaw });

        // Belt-and-suspenders sync to per-shop settings note & storefront_settings
        try {
          await saveShopSystemSettingsPatch({ shopPhone: nextPhoneFormatted || nextPhoneRaw });
          if (supabaseStorefront && nextPhoneFormatted) {
            const isNamfon = targetSlug === 'namfon' || targetSlug === '2055796816';
            const syncIds = isNamfon ? ['namfon', '2055796816', 'main_settings'] : [targetSlug];
            await supabaseStorefront
              .from('storefront_settings')
              .update({ shop_phone: nextPhoneFormatted, updated_at: new Date().toISOString() })
              .in('id', syncIds);
          }
        } catch {}

        setSecurityMessage({ type: 'success', text: res.message });
        showToast('success', res.message);
        setNewPhoneInput('');
        setPhonePinVerify('');
      } else {
        setSecurityMessage({ type: 'error', text: res.message });
      }
    } catch (err: any) {
      setSecurityMessage({ type: 'error', text: err.message || 'ເກີດຂໍ້ຜິດພາດ' });
    } finally {
      setSecurityLoading(false);
    }
  };

  // ── Load from Supabase & LocalStorage ──────────────────────────────────
  useEffect(() => {
    (async () => {
      try {
        let loadedSlug = (typeof window !== 'undefined' ? getCurrentShopSlug() || 'namfon' : 'namfon').toLowerCase();
        const isNamfonShop =
          loadedSlug === 'namfon' || loadedSlug === '2055796816';

        // Read initial session info so new shops always see their own name/phone
        let sessPhone = (typeof window !== 'undefined' ? localStorage.getItem('shopPhone') : '') || '';
        if (currentUser?.phone) {
          sessPhone = isNamfonShop ? '020 5579 6816' : formatPhoneWithZero(currentUser.phone);
        } else if (!isNamfonShop && (sessPhone.includes('5579 6816') || sessPhone.includes('55796816'))) {
          sessPhone = '';
        }
        if (typeof window !== 'undefined') {
          const sessName = currentUser?.shopName || localStorage.getItem('shopName');
          const sessLogo = localStorage.getItem('shopLogo');
          if (sessName) setShopName(sessName);
          if (sessPhone) {
            setShopPhone(sessPhone);
            setCurrentPhone(sessPhone);
          }
          if (sessLogo) setShopLogo(sessLogo);
        }

        // Load Shop Settings from Notes (Isolated per shopSlug)
        const settingKey = isNamfonShop ? '___SYSTEM_SETTINGS___' : `___SYSTEM_SETTINGS_${loadedSlug}___`;
        let { data: noteData } = await supabase.from('notes').select('*').eq('title', settingKey).maybeSingle();
        if (!noteData && isNamfonShop) {
          const fallback = await supabase.from('notes').select('*').eq('title', '___SYSTEM_SETTINGS___').maybeSingle();
          noteData = fallback.data;
        }

        let settings: any = {};
        if (noteData && noteData.content) {
          try {
            settings = JSON.parse(noteData.content) || {};
          } catch {}
        }

        const resolvedQr =
          typeof settings.bcelQrImage === 'string' && !settings.bcelQrImage.includes('images.unsplash.com/photo-1595079672139')
            ? settings.bcelQrImage
            : '';
        if (settings.bcelAccountName !== undefined) {
          setBcelAccountName(String(settings.bcelAccountName || ''));
        }
        if (settings.bcelAccountNumber !== undefined) {
          setBcelAccountNumber(String(settings.bcelAccountNumber || ''));
        }
        if (resolvedQr) {
          setBcelQrImage(resolvedQr);
        }
        const resolvedBanks = resolveShopBankAccounts({
          bankAccounts: settings.bankAccounts,
          bcelQrImage: resolvedQr,
          bcelAccountName: settings.bcelAccountName,
          bcelAccountNumber: settings.bcelAccountNumber,
        });
        setBankAccounts(resolvedBanks);

        // Order Conditions & Display Preferences (stored inside per-shop settings JSON)
        if (settings.exchangeRate !== undefined) {
          setExchangeRate(String(settings.exchangeRate || 750));
        }
        if (settings.shippingTime !== undefined) {
          setShippingTime(String(settings.shippingTime || '1-2 ອາທິດ'));
        } else if (typeof window !== 'undefined' && localStorage.getItem('shippingTime')) {
          setShippingTime(localStorage.getItem('shippingTime') || '1-2 ອາທິດ');
        }
        if (settings.defaultDeposit !== undefined) {
          setDefaultDeposit(String(settings.defaultDeposit ?? 0));
        } else if (typeof window !== 'undefined' && localStorage.getItem('defaultDeposit')) {
          setDefaultDeposit(localStorage.getItem('defaultDeposit') || '0');
        }
        if (settings.availableSizes !== undefined) {
          setAvailableSizes(String(settings.availableSizes || 'S, M, L, XL, XXL'));
        } else if (typeof window !== 'undefined' && localStorage.getItem('availableSizes')) {
          setAvailableSizes(localStorage.getItem('availableSizes') || 'S, M, L, XL, XXL');
        }
        if (settings.showProfit !== undefined) {
          setShowProfit(settings.showProfit !== false);
        } else if (typeof window !== 'undefined' && localStorage.getItem('showProfit') !== null) {
          setShowProfit(localStorage.getItem('showProfit') !== 'false');
        }
        if (settings.darkDefault !== undefined) {
          setDarkDefault(Boolean(settings.darkDefault));
        } else if (typeof window !== 'undefined' && localStorage.getItem('darkDefault') !== null) {
          setDarkDefault(localStorage.getItem('darkDefault') === 'true');
        }
        const resolvedSlugForDisplay = (getCurrentShopSlug() || 'namfon').toLowerCase();
        if (settings.showOtherServices !== undefined) {
          const val = settings.showOtherServices !== false;
          setShowOtherServices(val);
          if (typeof window !== 'undefined') {
            localStorage.setItem(`showOtherServices_${resolvedSlugForDisplay}`, String(val));
          }
        } else if (typeof window !== 'undefined' && localStorage.getItem(`showOtherServices_${resolvedSlugForDisplay}`) !== null) {
          setShowOtherServices(localStorage.getItem(`showOtherServices_${resolvedSlugForDisplay}`) !== 'false');
        } else {
          setShowOtherServices(true);
        }

        if (settings.shopName) {
          setShopName(settings.shopName);
          if (typeof window !== 'undefined') localStorage.setItem('shopName', settings.shopName);
        }
        // Authoritative account phone (from currentUser.phone) must NEVER be overwritten by stale notes
        const authoritativeOwnerPhone = !isStaffSession && currentUser?.phone
          ? (isNamfonShop ? '020 5579 6816' : formatPhoneWithZero(currentUser.phone))
          : '';
        if (authoritativeOwnerPhone) {
          setShopPhone(authoritativeOwnerPhone);
          setCurrentPhone(authoritativeOwnerPhone);
          if (typeof window !== 'undefined') localStorage.setItem('shopPhone', authoritativeOwnerPhone);
          // Auto-heal stale notes.shopPhone in background if it differs from authoritative account phone
          const noteDigits = cleanPhoneNumber(String(settings.shopPhone || ''));
          const authDigits = cleanPhoneNumber(authoritativeOwnerPhone);
          if (noteData && authDigits && noteDigits !== authDigits) {
            const healedObj = { ...settings, shopPhone: authoritativeOwnerPhone };
            delete healedObj.phone;
            void supabase
              .from('notes')
              .update({ content: JSON.stringify(healedObj) })
              .eq('id', noteData.id);
          }
        } else if (settings.shopPhone) {
          const digits = settings.shopPhone.replace(/\D/g, '');
          let cleanPhone = settings.shopPhone;
          if (isNamfonShop && (digits === '2059234594' || digits === '02059234594')) {
            cleanPhone = '020 5579 6816';
          } else if (!isNamfonShop && (digits === '2055796816' || digits === '02055796816' || digits === '8562055796816')) {
            cleanPhone = formatPhoneWithZero(currentUser?.ownerPhone || sessPhone || '');
          }
          if (cleanPhone) {
            const formattedClean = formatPhoneWithZero(cleanPhone);
            setShopPhone(formattedClean);
            setCurrentPhone(formattedClean);
            if (typeof window !== 'undefined') localStorage.setItem('shopPhone', formattedClean);
          }
        } else if (!isNamfonShop) {
          const regPhone = formatPhoneWithZero(currentUser?.ownerPhone || currentUser?.phone || sessPhone || '');
          if (regPhone) {
            setShopPhone(regPhone);
            setCurrentPhone(regPhone);
            if (typeof window !== 'undefined') localStorage.setItem('shopPhone', regPhone);
          }
        }
        if (settings.shopLogo !== undefined) {
          setShopLogo(settings.shopLogo || '');
          if (typeof window !== 'undefined') localStorage.setItem('shopLogo', settings.shopLogo || '');
        }
        const loadedTransportPhones: TransportPhones = sanitizeTransportPhones(settings.transportPhones);
        setTransportPhones(loadedTransportPhones);
        saveLocalTransportPhones(loadedTransportPhones, loadedSlug);
        setContactLinks(sanitizeShopContactLinks(settings.contactLinks));
        if (settings.shopSlug) {
          loadedSlug = settings.shopSlug;
          setShopSlug(settings.shopSlug);
          if (typeof window !== 'undefined') localStorage.setItem('shopSlug', settings.shopSlug);
        } else {
          setShopSlug(loadedSlug);
        }

        // Check Online Storefront permission for this shop
        if (isNamfonShop) {
          setAllowStorefront(true);
          if (typeof window !== 'undefined') localStorage.setItem('allowStorefront', 'true');
        } else if (settings.allowStorefront !== undefined) {
          const allowed = settings.allowStorefront === true;
          setAllowStorefront(allowed);
          if (typeof window !== 'undefined') localStorage.setItem('allowStorefront', String(allowed));
        } else {
          const allowed = await isStorefrontAllowedForShop(loadedSlug);
          setAllowStorefront(allowed);
          if (typeof window !== 'undefined') localStorage.setItem('allowStorefront', String(allowed));
        }

        // Notify Delay
        if (settings.notifyDelay !== undefined) {
          setNotifyDelay(String(settings.notifyDelay));
          if (typeof window !== 'undefined') localStorage.setItem('notifyDelay', String(settings.notifyDelay));
        } else if (typeof window !== 'undefined') {
          const storedDelay = localStorage.getItem('notifyDelay');
          if (storedDelay) setNotifyDelay(storedDelay);
        }

        // Max Notify Rounds
        if (settings.maxNotifyRounds !== undefined) {
          const mr = Number(settings.maxNotifyRounds) || 3;
          setMaxNotifyRounds(mr);
          if (typeof window !== 'undefined') localStorage.setItem('maxNotifyRounds', String(mr));
        } else if (typeof window !== 'undefined') {
          const storedMax = localStorage.getItem('maxNotifyRounds');
          if (storedMax) setMaxNotifyRounds(Number(storedMax) || 3);
        }

        // Notify Message Templates
        let loadedTemplates: string[] = [...DEFAULT_NOTIFY_TEMPLATES];
        if (settings.notifyTemplates && Array.isArray(settings.notifyTemplates) && settings.notifyTemplates.length > 0) {
          loadedTemplates = settings.notifyTemplates.map((t: string, i: number) =>
            typeof t === 'string' ? t : DEFAULT_NOTIFY_TEMPLATES[i] || ''
          );
        } else if (typeof window !== 'undefined' && localStorage.getItem('notifyTemplates')) {
          try {
            const parsed = JSON.parse(localStorage.getItem('notifyTemplates') || '[]');
            if (Array.isArray(parsed) && parsed.length > 0) {
              loadedTemplates = parsed.map((t: string, i: number) =>
                typeof t === 'string' ? t : DEFAULT_NOTIFY_TEMPLATES[i] || ''
              );
            }
          } catch {}
        }

        if (settings.notifyMessageTemplate !== undefined && settings.notifyMessageTemplate !== null) {
          loadedTemplates[0] = settings.notifyMessageTemplate;
        }

        while (loadedTemplates.length < 5) {
          loadedTemplates.push(DEFAULT_NOTIFY_TEMPLATES[loadedTemplates.length] || '');
        }

        setNotifyTemplates(loadedTemplates);
        setNotifyMessageTemplate(loadedTemplates[0]);
        if (typeof window !== 'undefined') {
          localStorage.setItem('notifyTemplates', JSON.stringify(loadedTemplates));
          localStorage.setItem('notifyMessageTemplate', loadedTemplates[0]);
        }

        // Arrived Quick-Notify Templates (multi-step editable)
        const loadedArrivedTemplates =
          Array.isArray(settings.arrivedNotifyTemplates) && settings.arrivedNotifyTemplates.length > 0
            ? normalizeArrivedNotifyTemplates(settings.arrivedNotifyTemplates)
            : getStoredArrivedNotifyTemplates(resolvedSlugForDisplay);
        setArrivedNotifyTemplates(loadedArrivedTemplates);
        saveStoredArrivedNotifyTemplates(loadedArrivedTemplates, resolvedSlugForDisplay);

        if (typeof window !== 'undefined') {
          if (isNamfonShop) {
            let p = localStorage.getItem('shopPhone');
            if (!p || p === '2059234594' || p === '02059234594') {
              p = '020 5579 6816';
              localStorage.setItem('shopPhone', p);
            }
            setCurrentPhone(p);
            if (!shopPhone || shopPhone === '2059234594' || shopPhone === '02059234594') {
              setShopPhone(p);
            }
          } else {
            // Non-Namfon sub-shop: ensure shop phone is strictly their registered phone
            const regPhone = formatPhoneWithZero(currentUser?.phone || sessPhone || '');
            let p = localStorage.getItem('shopPhone');
            const digits = (p || '').replace(/\D/g, '');
            if (!p || digits === '2055796816' || digits === '02055796816') {
              p = regPhone || p || '';
              if (p) localStorage.setItem('shopPhone', p);
            }
            if (regPhone && (!shopPhone || shopPhone.includes('5579 6816') || shopPhone.includes('55796816'))) {
              setShopPhone(regPhone);
              setCurrentPhone(regPhone);
              localStorage.setItem('shopPhone', regPhone);
            }
          }
        }

        // Load Storefront settings
        if (supabaseStorefront) {
          try {
            const { data: stData } = await supabaseStorefront
              .from('storefront_settings')
              .select('*')
              .eq('id', loadedSlug)
              .maybeSingle();
            if (stData) {
              if (!settings.bcelAccountName && stData.bcel_account_name) {
                setBcelAccountName(stData.bcel_account_name);
              }
              if (!settings.bcelAccountNumber && stData.bcel_account_number) {
                setBcelAccountNumber(stData.bcel_account_number);
              }
              if (
                !settings.bcelQrImage &&
                typeof stData.bcel_qr_image === 'string' &&
                !stData.bcel_qr_image.includes('images.unsplash.com/photo-1595079672139')
              ) {
                setBcelQrImage(stData.bcel_qr_image);
              }
              if (stData.shop_notice) setShopNotice(stData.shop_notice);
            }
          } catch {}
        }

        // Load Global Banners
        const { data: bannerData } = await supabase
          .from('notes')
          .select('*')
          .eq('title', '___BANNERS___')
          .maybeSingle();
        if (bannerData && bannerData.content) {
          try {
            const loadedBanners = JSON.parse(bannerData.content);
            if (Array.isArray(loadedBanners)) {
              setBanners(loadedBanners);
              setShowBanners(true);
              if (typeof window !== 'undefined') {
                localStorage.setItem('showBanners', 'true');
                localStorage.setItem('globalBanners', JSON.stringify(loadedBanners));
              }
            } else if (loadedBanners && loadedBanners.urls) {
              const shouldShow = loadedBanners.show !== false;
              setBanners(loadedBanners.urls);
              setShowBanners(shouldShow);
              if (typeof window !== 'undefined') {
                localStorage.setItem('showBanners', String(shouldShow));
                localStorage.setItem('globalBanners', JSON.stringify(loadedBanners.urls));
              }
            }
          } catch {}
        }
      } catch (e) {
        if (process.env.NODE_ENV !== 'production') console.error('[OrderSettings] load error:', e);
        showToast('error', '⚠️ ໂຫລດການຕັ້ງຄ່າບໍ່ສຳເລັດ ກະລຸນາລອງໃໝ່ອີກຄັ້ງ');
      } finally {
        setFetching(false);
      }
    })();
    return () => {
      if (toastTimer.current) clearTimeout(toastTimer.current);
    };
  }, []);

  // ── Save Handlers ──────────────────────────────────────────────────────
  const handleSaveTransportPhones = async () => {
    setSavingSection('transport_phones');
    setMessage({ type: '', text: '' });
    try {
      const cleanSlug = authenticatedShopSlug || 'namfon';
      const cleanPhones = sanitizeTransportPhones(transportPhones);
      saveLocalTransportPhones(cleanPhones, cleanSlug);
      await saveShopSystemSettingsPatch({ transportPhones: cleanPhones });
      setTransportPhones(cleanPhones);
      showToast('success', 'ບັນທຶກບໍລິສັດຂົນສົ່ງ ແລະ ເບີຜູ້ຝາກສຳເລັດແລ້ວ! ✅');
    } catch (err: any) {
      showToast('error', `ເກີດຂໍ້ຜິດພາດ: ${err?.message || 'ກະລຸນາລອງໃໝ່'}`);
    } finally {
      setSavingSection(null);
    }
  };

  const handleSaveShopInfo = async () => {
    setSavingSection('shop');
    setMessage({ type: '', text: '' });
    try {
      const cleanSlug = shopSlug.trim().toLowerCase().replace(/[^a-z0-9_-]/g, '') || authenticatedShopSlug || 'namfon';
      if (!isPrimaryAdmin && (cleanSlug === 'namfon' || cleanSlug === '2055796816')) {
        showToast('error', 'ລະຫັດຮ້ານນີ້ສະຫງວນໄວ້ສຳລັບແອັດມິນຫຼັກເທົ່ານັ້ນ');
        setSavingSection(null);
        return;
      }
      const taken = await isShopSlugTaken(cleanSlug, currentPhone || shopPhone);
      if (taken) {
        showToast('error', 'ລະຫັດຮ້ານ (Shop Slug) ນີ້ມີຜູ້ໃຊ້ແລ້ວ ກະລຸນາໃຊ້ຊື່ອື່ນ');
        setSavingSection(null);
        return;
      }
      setShopSlug(cleanSlug);
      const isNamfon = cleanSlug === 'namfon' || cleanSlug === '2055796816';

      if (typeof window !== 'undefined') {
        localStorage.setItem('shopName', shopName);
        localStorage.setItem('shopPhone', shopPhone);
        localStorage.setItem('shopLogo', shopLogo);
        localStorage.setItem('shopSlug', cleanSlug);
        try {
          const sessionStr = localStorage.getItem(SESSION_KEY);
          if (sessionStr) {
            const sess = JSON.parse(sessionStr);
            if (sess && typeof sess === 'object') {
              sess.shopName = shopName;
              localStorage.setItem(SESSION_KEY, JSON.stringify(sess));
            }
          }
        } catch {}
        window.dispatchEvent(
          new CustomEvent('shop_profile_updated', {
            detail: {
              shopSlug: cleanSlug,
              shopName,
              shopPhone,
              shopLogo,
            },
          })
        );
      }
      onAccountUpdated?.({ shopName });
      const cleanTransportPhones = sanitizeTransportPhones(transportPhones);
      const cleanBankAccounts = sanitizeBankAccounts(bankAccounts);
      const primaryBank = cleanBankAccounts[0];
      const finalBcelName = primaryBank ? primaryBank.accountName : bcelAccountName.trim();
      const finalBcelNumber = primaryBank ? primaryBank.accountNumber : bcelAccountNumber.trim();
      const finalBcelQr = primaryBank ? primaryBank.qrImage : bcelQrImage.trim();

      setBcelAccountName(finalBcelName);
      setBcelAccountNumber(finalBcelNumber);
      setBcelQrImage(finalBcelQr);
      setBankAccounts(cleanBankAccounts);
      saveLocalTransportPhones(cleanTransportPhones, cleanSlug);

      const shopPatch = {
        shopName,
        shopPhone,
        shopLogo,
        shopSlug: cleanSlug,
        transportPhones: cleanTransportPhones,
        bcelAccountName: finalBcelName,
        bcelAccountNumber: finalBcelNumber,
        bcelQrImage: finalBcelQr,
        bankAccounts: cleanBankAccounts,
        updatedAt: new Date().toISOString(),
      };

      await saveShopSystemSettingsPatch(shopPatch);

      if (supabaseStorefront) {
        try {
          const stPayload = {
            shop_name: shopName,
            shop_phone: shopPhone,
            shop_notice: shopNotice || `🎉 ຍິນດີຕ້ອນຮັບສູ່ ${shopName}! ຈັດສົ່ງໄວທົ່ວປະເທດ`,
            bcel_account_name: finalBcelName,
            bcel_account_number: finalBcelNumber,
            bcel_qr_image:
              finalBcelQr ||
              'https://images.unsplash.com/photo-1595079672139-bf120d939a31?auto=format&fit=crop&w=600&q=80',
            updated_at: new Date().toISOString(),
          };

          await supabaseStorefront.from('storefront_settings').upsert({
            id: cleanSlug,
            ...stPayload,
          });

          if (isNamfon) {
            const syncIds = ['namfon', '2055796816', 'main_settings'];
            for (const sId of syncIds) {
              if (sId !== cleanSlug) {
                await supabaseStorefront.from('storefront_settings').upsert({
                  id: sId,
                  ...stPayload,
                });
              }
            }
          }

          const noteTitles = isNamfon
            ? [
                '___SYSTEM_SETTINGS___',
                '___SYSTEM_SETTINGS_namfon___',
                `___SYSTEM_SETTINGS_${cleanSlug}___`,
                '___SYSTEM_SETTINGS_2055796816___',
              ]
            : [`___SYSTEM_SETTINGS_${cleanSlug}___`];
          const uniqueNoteTitles = Array.from(new Set(noteTitles));
          for (const t of uniqueNoteTitles) {
            const { data: ex } = await supabase.from('notes').select('*').eq('title', t).maybeSingle();
            let existingObj: Record<string, any> = {};
            if (ex && ex.content) {
              try {
                existingObj = JSON.parse(ex.content);
              } catch {}
            }
            const mergedObj = {
              ...existingObj,
              ...shopPatch,
              notifyDelay:
                existingObj.notifyDelay !== undefined ? existingObj.notifyDelay : parseInt(notifyDelay || '0', 10),
              maxNotifyRounds:
                existingObj.maxNotifyRounds !== undefined ? existingObj.maxNotifyRounds : maxNotifyRounds,
              notifyTemplates: existingObj.notifyTemplates || notifyTemplates,
              notifyMessageTemplate: existingObj.notifyMessageTemplate || notifyTemplates[0],
            };
            if (ex) {
              await supabase.from('notes').update({ content: JSON.stringify(mergedObj) }).eq('id', ex.id);
            } else {
              await supabase.from('notes').insert([{ title: t, content: JSON.stringify(mergedObj) }]);
            }
          }
        } catch (stErr) {
          console.warn('Sync storefront_settings error:', stErr);
        }
      }

      showToast('success', 'ບັນທຶກຂໍ້ມູນຮ້ານຄ້າ ແລະ ອັບເດດໜ້າຮ້ານອອນລາຍສຳເລັດແລ້ວ!');
    } catch (err: any) {
      if (process.env.NODE_ENV !== 'production') console.error('Settings save error:', err);
      showToast('error', 'ເກີດຂໍ້ຜິດພາດໃນການບັນທຶກ');
    } finally {
      setSavingSection(null);
    }
  };

  const saveShopSystemSettingsPatch = async (patch: Record<string, any>) => {
    const cleanSlug = authenticatedShopSlug || 'namfon';
    const isNamfon = cleanSlug === 'namfon' || cleanSlug === '2055796816';
    const noteTitles = isNamfon
      ? [
          '___SYSTEM_SETTINGS___',
          '___SYSTEM_SETTINGS_namfon___',
          `___SYSTEM_SETTINGS_${cleanSlug}___`,
          '___SYSTEM_SETTINGS_2055796816___',
        ]
      : [`___SYSTEM_SETTINGS_${cleanSlug}___`];
    const uniqueNoteTitles = Array.from(new Set(noteTitles));

    let savedCount = 0;
    let lastError: any = null;
    for (const t of uniqueNoteTitles) {
      try {
        const { data: ex, error: fetchErr } = await supabase
          .from('notes')
          .select('*')
          .eq('title', t)
          .maybeSingle();
        if (fetchErr) {
          lastError = fetchErr;
          continue;
        }

        let existingObj: Record<string, any> = {};
        if (ex && ex.content) {
          try {
            existingObj = JSON.parse(ex.content) || {};
          } catch {}
        }

        const mergedObj = {
          ...existingObj,
          shopName: existingObj.shopName || shopName,
          shopPhone: existingObj.shopPhone || shopPhone,
          shopLogo: existingObj.shopLogo || shopLogo,
          shopSlug: existingObj.shopSlug || cleanSlug,
          ...patch,
          updatedAt: new Date().toISOString(),
        };

        if (ex) {
          const { error: updErr } = await supabase
            .from('notes')
            .update({ content: JSON.stringify(mergedObj) })
            .eq('id', ex.id);
          if (updErr) {
            lastError = updErr;
            continue;
          }
        } else {
          const { error: insErr } = await supabase
            .from('notes')
            .insert([{ title: t, shop_id: cleanSlug, content: JSON.stringify(mergedObj) }]);
          if (insErr) {
            lastError = insErr;
            continue;
          }
        }
        savedCount++;
      } catch (err) {
        lastError = err;
      }
    }
    if (savedCount === 0 && lastError) {
      throw lastError;
    }
  };

  const handleSaveContactLinks = async (): Promise<boolean> => {
    setSavingSection('contact_link');
    setMessage({ type: '', text: '' });
    try {
      const cleanLinks = sanitizeShopContactLinks(contactLinks);
      setContactLinks(cleanLinks);
      await saveShopSystemSettingsPatch({ contactLinks: cleanLinks });
      showToast('success', 'ບັນທຶກຂໍ້ມູນ Contact Link ສຳເລັດແລ້ວ!');
      return true;
    } catch (err: any) {
      showToast('error', `ບັນທຶກບໍ່ສຳເລັດ: ${err?.message || 'ລອງໃໝ່ອີກຄັ້ງ'}`);
      return false;
    } finally {
      setSavingSection(null);
    }
  };

  const handleSaveConditions = async () => {
    setSavingSection('conditions');
    setMessage({ type: '', text: '' });
    try {
      const depositNum = parseFloat(defaultDeposit) || 0;
      await saveShopSystemSettingsPatch({
        shippingTime,
        defaultDeposit: depositNum,
        availableSizes,
      });
      if (typeof window !== 'undefined') {
        localStorage.setItem('shippingTime', shippingTime);
        localStorage.setItem('defaultDeposit', String(depositNum));
        localStorage.setItem('availableSizes', availableSizes);
      }
      showToast('success', 'ບັນທຶກເງື່ອນໄຂການສັ່ງຊື້ສຳເລັດແລ້ວ!');
    } catch (err: any) {
      showToast('error', `ເກີດຂໍ້ຜິດພາດ: ${err?.message || 'ກະລຸນາລອງໃໝ່'}`);
    } finally {
      setSavingSection(null);
    }
  };

  const handleSaveNotifications = async () => {
    setSavingSection('notifications');
    setMessage({ type: '', text: '' });
    try {
      const cleanSlug = authenticatedShopSlug || 'namfon';
      const delayVal = parseInt(notifyDelay || '0', 10);

      const cleanTemplates = [...notifyTemplates];
      while (cleanTemplates.length < 5) {
        cleanTemplates.push(DEFAULT_NOTIFY_TEMPLATES[cleanTemplates.length] || '');
      }
      const cleanArrivedTemplates = normalizeArrivedNotifyTemplates(arrivedNotifyTemplates);

      if (typeof window !== 'undefined') {
        localStorage.setItem('notifyDelay', String(delayVal));
        localStorage.setItem('maxNotifyRounds', String(maxNotifyRounds));
        localStorage.setItem('notifyTemplates', JSON.stringify(cleanTemplates));
        localStorage.setItem('notifyMessageTemplate', cleanTemplates[0]);
        saveStoredArrivedNotifyTemplates(cleanArrivedTemplates, cleanSlug);
        window.dispatchEvent(
          new CustomEvent('arrived_notify_templates_updated', {
            detail: { shopSlug: cleanSlug, templates: cleanArrivedTemplates },
          })
        );
      }

      const isNamfon = cleanSlug === 'namfon' || cleanSlug === '2055796816';
      const noteTitles = isNamfon
        ? [
            '___SYSTEM_SETTINGS___',
            '___SYSTEM_SETTINGS_namfon___',
            `___SYSTEM_SETTINGS_${cleanSlug}___`,
            '___SYSTEM_SETTINGS_2055796816___',
          ]
        : [`___SYSTEM_SETTINGS_${cleanSlug}___`];
      const uniqueNoteTitles = Array.from(new Set(noteTitles));

      for (const t of uniqueNoteTitles) {
        const { data: ex } = await supabase.from('notes').select('*').eq('title', t).maybeSingle();
        let existingObj: Record<string, any> = {};
        if (ex && ex.content) {
          try {
            existingObj = JSON.parse(ex.content);
          } catch {}
        }
        const mergedObj = {
          ...existingObj,
          shopName: existingObj.shopName || shopName,
          shopPhone: existingObj.shopPhone || shopPhone,
          shopLogo: existingObj.shopLogo || shopLogo,
          shopSlug: existingObj.shopSlug || cleanSlug,
          notifyDelay: delayVal,
          maxNotifyRounds: maxNotifyRounds,
          notifyTemplates: cleanTemplates,
          notifyMessageTemplate: cleanTemplates[0],
          arrivedNotifyTemplates: cleanArrivedTemplates,
        };
        if (ex) {
          await supabase.from('notes').update({ content: JSON.stringify(mergedObj) }).eq('id', ex.id);
        } else {
          await supabase.from('notes').insert([{ title: t, content: JSON.stringify(mergedObj) }]);
        }
      }
      showToast('success', 'ບັນທຶກການຕັ້ງຄ່າແຈ້ງເຕືອນລູກຄ້າຮຽບຮ້ອຍແລ້ວ!');
    } catch (err: any) {
      showToast('error', `ເກີດຂໍ້ຜິດພາດ: ${err?.message || 'ກະລຸນາລອງໃໝ່'}`);
    } finally {
      setSavingSection(null);
    }
  };

  const handleSaveBanners = async () => {
    if (!isPrimaryAdmin) {
      showToast('error', 'ສະຫງວນສິດການແກ້ໄຂປ້າຍໂຄສະນາຫຼັກສະເພາະແອັດມິນລະບົບເທົ່ານັ້ນ');
      return;
    }
    setSavingSection('banners');
    setMessage({ type: '', text: '' });
    try {
      const { data: existingBannerNote } = await supabase
        .from('notes')
        .select('id')
        .eq('title', '___BANNERS___')
        .maybeSingle();
      if (existingBannerNote) {
        await supabase
          .from('notes')
          .update({ content: JSON.stringify({ urls: banners, show: showBanners }) })
          .eq('id', existingBannerNote.id);
      } else {
        await supabase
          .from('notes')
          .insert([{ title: '___BANNERS___', content: JSON.stringify({ urls: banners, show: showBanners }) }]);
      }
      if (typeof window !== 'undefined') {
        localStorage.setItem('showBanners', String(showBanners));
        localStorage.setItem('globalBanners', JSON.stringify(banners));
      }
      showToast('success', 'ບັນທຶກປ້າຍໂຄສະນາສຳເລັດແລ້ວ!');
    } catch (err: any) {
      showToast('error', `ເກີດຂໍ້ຜິດພາດ: ${err?.message || 'ກະລຸນາລອງໃໝ່'}`);
    } finally {
      setSavingSection(null);
    }
  };

  const handleToggleOtherServices = async () => {
    if (togglingOtherServices) return;
    const prev = showOtherServices;
    const next = !prev;
    const curShop = (getCurrentShopSlug() || shopSlug || 'namfon').toLowerCase();
    setShowOtherServices(next);
    setTogglingOtherServices(true);
    if (typeof window !== 'undefined') {
      localStorage.setItem(`showOtherServices_${curShop}`, String(next));
      window.dispatchEvent(
        new CustomEvent('shop_display_settings_updated', {
          detail: { shopSlug: curShop, showOtherServices: next },
        })
      );
    }
    try {
      await saveShopSystemSettingsPatch({ showOtherServices: next });
      showToast(
        'success',
        next
          ? 'ເປີດສະແດງແຖບ "ບໍລິການອື່ນໆ" ໃນໜ້າຫຼັກແລ້ວ'
          : 'ປິດແຖບ "ບໍລິການອື່ນໆ" ສະເພາະບັນຊີຮ້ານນີ້ແລ້ວ'
      );
    } catch (err: any) {
      setShowOtherServices(prev);
      if (typeof window !== 'undefined') {
        localStorage.setItem(`showOtherServices_${curShop}`, String(prev));
        window.dispatchEvent(
          new CustomEvent('shop_display_settings_updated', {
            detail: { shopSlug: curShop, showOtherServices: prev },
          })
        );
      }
      showToast('error', `ບັນທຶກບໍ່ສຳເລັດ: ${err?.message || 'ກະລຸນາລອງໃໝ່'}`);
    } finally {
      setTogglingOtherServices(false);
    }
  };

  const handleSaveDisplay = async () => {
    setSavingSection('display');
    setMessage({ type: '', text: '' });
    try {
      const curShop = (getCurrentShopSlug() || shopSlug || 'namfon').toLowerCase();
      await saveShopSystemSettingsPatch({
        showProfit,
        darkDefault,
        appZoom,
        showOtherServices,
      });
      if (typeof window !== 'undefined') {
        localStorage.setItem('showProfit', String(showProfit));
        localStorage.setItem('darkDefault', String(darkDefault));
        localStorage.setItem(`showOtherServices_${curShop}`, String(showOtherServices));
        window.dispatchEvent(
          new CustomEvent('shop_display_settings_updated', {
            detail: { shopSlug: curShop, showOtherServices },
          })
        );
      }
      setAppZoom(appZoom);
      setTheme(darkDefault ? 'dark' : 'light');
      showToast('success', 'ບັນທຶກການສະແດງຜົນສຳເລັດແລ້ວ!');
    } catch (err: any) {
      showToast('error', `ເກີດຂໍ້ຜິດພາດ: ${err?.message || 'ກະລຸນາລອງໃໝ່'}`);
    } finally {
      setSavingSection(null);
    }
  };

  const handleBannerUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setUploadingBanner(true);
    setMessage({ type: '', text: '' });
    try {
      const url = await uploadImageDirect(file);
      setBanners((prev) => [...prev, url]);
      showToast('success', 'ອັບໂຫຼດຮູບພາບສຳເລັດແລ້ວ! ຢ່າລືມກົດບັນທຶກ');
    } catch (err: any) {
      console.error('[OrderSettings] upload error:', err);
      showToast('error', `ອັບໂຫຼດບໍ່ສຳເລັດ: ${err.message || 'ລອງໃໝ່ອີກຄັ້ງ'}`);
    } finally {
      setUploadingBanner(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  // Push browser history state when entering any Settings sub-menu so Android/iOS Back button returns cleanly to Hub
  const navigateSettingsTab = (nextTab: CategoryTab) => {
    if (typeof window !== 'undefined' && nextTab !== activeTab) {
      if (nextTab === 'hub') {
        if (window.history.state?.settingsTab) {
          window.history.back();
          return;
        }
      } else if (activeTab === 'hub') {
        window.history.pushState({ tab: 'settings', settingsTab: nextTab }, '');
      } else {
        window.history.replaceState({ tab: 'settings', settingsTab: nextTab }, '');
      }
    }
    setActiveTab(nextTab);
  };

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const handleSettingsPopState = (e: PopStateEvent) => {
      if (wasPopHandledByBackStack()) return;
      if (e.state?.tab === 'settings') {
        setActiveTab((e.state.settingsTab as CategoryTab) || 'hub');
      } else {
        setActiveTab('hub');
      }
    };
    window.addEventListener('popstate', handleSettingsPopState);
    return () => window.removeEventListener('popstate', handleSettingsPopState);
  }, []);

  useEffect(() => {
    if (isStaffSession || !isActive) return;
    fetchStaffRoster(shopSlug).then((list) => setStaffCount(list.length)).catch(() => {});
  }, [isStaffSession, isActive, shopSlug, activeTab]);

  useEffect(() => {
    if (isActive && typeof window !== 'undefined' && !window.history.state?.settingsTab) {
      setActiveTab('hub');
    }
  }, [isActive]);

  const handleCopyDisplayId = () => {
    const val = (currentPhone || shopPhone || '').replace(/\D/g, '') || shopSlug || 'namfon';
    if (!val) return;
    const done = () => {
      setCopiedIdPhone(true);
      showToast('success', `ຄັດລອກເບີໂທ ${val} ແລ້ວ!`);
      setTimeout(() => setCopiedIdPhone(false), 1800);
    };
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(val).then(done).catch(() => {
        try {
          const ta = document.createElement('textarea');
          ta.value = val;
          ta.style.position = 'fixed';
          ta.style.opacity = '0';
          document.body.appendChild(ta);
          ta.select();
          document.execCommand('copy');
          document.body.removeChild(ta);
          done();
        } catch {}
      });
    } else {
      try {
        const ta = document.createElement('textarea');
        ta.value = val;
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.select();
        document.execCommand('copy');
        document.body.removeChild(ta);
        done();
      } catch {}
    }
  };

  const handleQuickAvatarUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingAvatar(true);
    try {
      const prevLogo = shopLogo;
      const url = await uploadImageDirect(file);
      if (prevLogo && prevLogo !== url) {
        void deleteImageByUrl(prevLogo);
      }
      setShopLogo(url);
      if (typeof window !== 'undefined') {
        localStorage.setItem('shopLogo', url);
        window.dispatchEvent(
          new CustomEvent('shop_profile_updated', {
            detail: {
              shopSlug: authenticatedShopSlug || 'namfon',
              shopLogo: url,
            },
          })
        );
      }
      const cleanSlug = authenticatedShopSlug || 'namfon';
      const isNamfon = cleanSlug === 'namfon' || cleanSlug === '2055796816';
      const settingKey = isNamfon ? '___SYSTEM_SETTINGS___' : `___SYSTEM_SETTINGS_${cleanSlug}___`;
      const { data: ex } = await supabase.from('notes').select('*').eq('title', settingKey).maybeSingle();
      let settingsObj: Record<string, any> = {};
      if (ex?.content) {
        try { settingsObj = JSON.parse(ex.content) || {}; } catch {}
      }
      settingsObj.shopLogo = url;
      settingsObj.shopName = settingsObj.shopName || shopName;
      settingsObj.shopPhone = settingsObj.shopPhone || shopPhone;
      settingsObj.shopSlug = cleanSlug;
      if (ex) {
        await supabase.from('notes').update({ content: JSON.stringify(settingsObj) }).eq('id', ex.id);
      } else {
        await supabase.from('notes').insert([{ title: settingKey, content: JSON.stringify(settingsObj) }]);
      }
      showToast('success', 'ອັບເດດຮູບໂປຣໄຟລ໌ສຳເລັດແລ້ວ!');
    } catch (err: any) {
      showToast('error', `ອັບໂຫຼດຮູບບໍ່ສຳເລັດ: ${err?.message || 'ລອງໃໝ່'}`);
    } finally {
      setUploadingAvatar(false);
      if (avatarInputRef.current) avatarInputRef.current.value = '';
    }
  };

  const categories: {
    id: CategoryTab;
    label: string;
    sub: string;
    icon: React.ReactNode;
    activeGradient: string;
    iconBg: string;
    badge?: string;
    fullWidthMobile?: boolean;
  }[] = [
    {
      id: 'shop',
      label: 'ຮ້ານຄ້າ & ການຊຳລະ',
      sub: 'ຂໍ້ມູນຮ້ານ, ລິ້ງ & QR',
      icon: <Store className="w-5 h-5" />,
      activeGradient: 'from-violet-600 to-indigo-600 shadow-violet-500/25',
      iconBg: 'bg-violet-500/10 text-violet-600 dark:text-violet-400',
    },
    {
      id: 'notifications',
      label: 'ແຈ້ງເຕືອນລູກຄ້າ',
      sub: 'WhatsApp & ຮອບແຈ້ງ',
      icon: <Bell className="w-5 h-5" />,
      activeGradient: 'from-amber-500 to-orange-500 shadow-amber-500/25',
      iconBg: 'bg-amber-500/10 text-amber-600 dark:text-amber-400',
    },
    {
      id: 'general',
      label: 'ອໍເດີ & ການສະແດງຜົນ',
      sub: isPrimaryAdmin ? 'ເງື່ອນໄຂ, ໜ້າຈໍ & ໂຄສະນາ' : 'ເງື່ອນໄຂ & ຂະໜາດໜ້າຈໍ',
      icon: <Sliders className="w-5 h-5" />,
      activeGradient: 'from-emerald-500 to-teal-600 shadow-emerald-500/25',
      iconBg: 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400',
    },
    {
      id: 'security',
      label: 'ບັນຊີ & ຄວາມປອດໄພ',
      sub: 'ລະຫັດ PIN & ເບີໂທ',
      icon: <ShieldCheck className="w-5 h-5" />,
      activeGradient: 'from-rose-500 to-pink-600 shadow-rose-500/25',
      iconBg: 'bg-rose-500/10 text-rose-600 dark:text-rose-400',
    },
    ...(isPrimaryAdmin
      ? [
          {
            id: 'shops' as CategoryTab,
            label: 'ບັນຊີຮ້ານຄ້າ',
            sub: `ລາຍຊື່ (${allShops.length}), ໂຄຕ້າ & ສິດ`,
            icon: <Users className="w-5 h-5" />,
            activeGradient: 'from-cyan-600 via-teal-600 to-emerald-600 shadow-teal-500/25',
            iconBg: 'bg-teal-500/15 text-teal-600 dark:text-teal-400',
            badge: `${allShops.length} ຮ້ານ`,
          },
          {
            id: 'new_shop' as CategoryTab,
            label: 'ເພີ່ມຮ້ານຄ້າໃໝ່',
            sub: 'ສ້າງບັນຊີ & ກຳນົດໂຄຕ້າ',
            icon: <PlusCircle className="w-5 h-5" />,
            activeGradient: 'from-emerald-600 via-teal-600 to-cyan-600 shadow-emerald-500/25',
            iconBg: 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400',
            badge: 'ADMIN',
          },
        ]
      : []),
  ];

  const storefrontUrl = getShopStorefrontUrl(shopSlug || 'namfon');
  const contactLinkUrl = getShopContactUrl(shopSlug || 'namfon');
  const adminAppUrl = getAdminBaseUrl();

  const subPageTitles: Record<CategoryTab, string> = {
    hub: 'ຂໍ້ມູນຜູ້ນຳໃຊ້',
    profile: 'ຂໍ້ມູນບັນຊີ & ໂປຣໄຟລ໌',
    shop: 'ບັນຊີຮັບເງິນ QR & ໜ້າຮ້ານ',
    contact_link: 'Contact Link (ລິ້ງຕິດຕໍ່ຮ້ານ)',
    staff: 'ຈັດການພະນັກງານ & ສິດ',
    notifications: 'ຕັ້ງຄ່າແຈ້ງເຕືອນລູກຄ້າ',
    pin: 'ປ່ຽນລະຫັດຜ່ານ',
    phone: 'ປ່ຽນເບີໂທ',
    transport_phones: 'ເບີໂທບໍລິສັດຂົນສົ່ງ',
    packages: 'ແພັກເກດ & ກົດລະບຽບ',
    general: 'ເງື່ອນໄຂຂົນສົ່ງ & ໜ້າຈໍ',
    backup: 'ສຳຮອງຂໍ້ມູນ & ຄູ່ມື',
    security: 'ບັນຊີ & ຄວາມປອດໄພ',
    shops: 'ບັນຊີຮ້ານຄ້າທັງໝົດ',
    new_shop: 'ເພີ່ມຮ້ານຄ້າໃໝ່',
  };

  const displayId = (currentPhone || shopPhone || '').replace(/\D/g, '') || shopSlug || 'namfon';

  const ChevronRightIcon = () => (
    <svg viewBox="0 0 24 24" fill="none" strokeWidth={2.3} stroke="currentColor" className="w-4 h-4 text-slate-400 dark:text-slate-500 shrink-0">
      <path strokeLinecap="round" strokeLinejoin="round" d="M8.25 4.5l7.5 7.5-7.5 7.5" />
    </svg>
  );


  return {
    fetching,
    ChevronRightIcon,
    activeRoundTab,
    activeTab,
    adminAppUrl,
    allShops,
    allowStorefront,
    appZoom,
    availableSizes,
    avatarInputRef,
    banners,
    bankAccounts,
    setBankAccounts,
    bcelAccountName,
    bcelAccountNumber,
    bcelQrImage,
    calcStorageImpact,
    confirmNewPin,
    contactLinks,
    contactLinkUrl,
    copiedAppLink,
    copiedContactLink,
    copiedIdPhone,
    copiedNewCredentials,
    copiedSlugLink,
    createdShopResult,
    creatingShop,
    currentPhone,
    currentUser,
    darkDefault,
    defaultDeposit,
    displayId,
    editDbLimitMb,
    editExcessFeeLak,
    editImgLimitMb,
    editMonthlyOrderLimit,
    editMonthlyPriceLak,
    fetchAllShops,
    fileInputRef,
    handleBannerUpload,
    handleChangePhone,
    handleChangePin,
    handleCopyDisplayId,
    handleCreateNewShop,
    handleDeleteShop,
    handleQuickAvatarUpload,
    handleResetShopPinSubmit,
    handleSaveBanners,
    handleSaveConditions,
    handleSaveContactLinks,
    handleSaveDisplay,
    handleSaveNotifications,
    handleSaveShopInfo,
    handleSaveShopQuotaSubmit,
    handleSaveTransportPhones,
    handleSwitchIntoShop,
    handleToggleOtherServices,
    handleToggleShopChat,
    handleToggleShopStockCatalog,
    handleToggleShopStorefront,
    isPrimaryAdmin,
    isStaffSession,
    isSuperAdminOrigin,
    loadingShops,
    maxNotifyRounds,
    message,
    navigateSettingsTab,
    newPhoneInput,
    newPin,
    newShopAllowStorefront,
    newShopDbLimitMb,
    newShopExcessFeeLak,
    newShopImgLimitMb,
    newShopOrderLimit,
    newShopMonthlyPrice,
    newShopName,
    newShopPhone,
    newShopPin,
    newShopSlug,
    notifyDelay,
    notifyTemplates,
    arrivedNotifyTemplates,
    activeArrivedRoundTab,
    oldPin,
    onBackHome,
    onEditOrder,
    phonePinVerify,
    quotaEditTarget,
    resetPinTarget,
    resetPinValue,
    resettingPin,
    savingQuota,
    savingSection,
    securityLoading,
    securityMessage,
    selectedShop,
    openShopDetail,
    closeShopDetail,
    serverRemaining,
    setActiveRoundTab,
    setAppZoom,
    setAvailableSizes,
    setBanners,
    setBcelAccountName,
    setBcelAccountNumber,
    setBcelQrImage,
    setConfirmNewPin,
    setContactLinks,
    setCopiedAppLink,
    setCopiedContactLink,
    setCopiedNewCredentials,
    setCopiedSlugLink,
    setDarkDefault,
    setDefaultDeposit,
    setEditDbLimitMb,
    setEditExcessFeeLak,
    setEditImgLimitMb,
    setEditMonthlyOrderLimit,
    setEditMonthlyPriceLak,
    setMaxNotifyRounds,
    setNewPhoneInput,
    setNewPin,
    setNewShopAllowStorefront,
    setNewShopDbLimitMb,
    setNewShopExcessFeeLak,
    setNewShopImgLimitMb,
    setNewShopOrderLimit,
    setNewShopMonthlyPrice,
    setNewShopName,
    setNewShopPhone,
    setNewShopPin,
    setNewShopSlug,
    setNotifyDelay,
    setNotifyTemplates,
    setArrivedNotifyTemplates,
    setActiveArrivedRoundTab,
    setOldPin,
    setPhonePinVerify,
    setQuotaEditTarget,
    setResetPinTarget,
    setResetPinValue,
    setSavingSection,
    setShippingTime,
    setShopLogo,
    setShopName,
    setShopNotice,
    setShopPhone,
    setShopSlug,
    setShowBanners,
    setShowNewShopPin,
    setShowOtherServices,
    setShowProfit,
    setTransportPhones,
    shippingTime,
    shopLogo,
    shopName,
    shopNotice,
    shopPhone,
    shopSlug,
    showBanners,
    showNewShopPin,
    showOtherServices,
    showProfit,
    showToast,
    staffCount,
    storefrontUrl,
    subPageTitles,
    togglingChatPhone,
    togglingOtherServices,
    togglingStockCatalogPhone,
    togglingStorefrontPhone,
    transportPhones,
    uploadingAvatar,
    uploadingBanner,
  };
}

export type OrderSettingsCtx = ReturnType<typeof useOrderSettingsState>;
