'use client';

import React, { useState, useEffect, useMemo, useCallback } from 'react';
import { fetchAllOrders } from '@/app/lib/orderFetch';
import { filterOrdersForCurrentShop, getCurrentShopSlug } from '@/app/lib/shopFilter';
import { computeOrderNumbers, ymFromAnyDate } from '@/app/lib/companyFinance';
import { formatPhoneWithZero, getWhatsAppUrl } from '@/app/lib/phoneUtils';
import { UserAccount } from '@/app/lib/authUtils';
import { copyToClipboard as copyTextSafe } from '@/app/lib/clipboard';
import {
  StaffMember,
  StaffRole,
  StaffPermissions,
  StaffPayrollRecord,
  PayrollRecordType,
  STAFF_ROLE_META,
  getDefaultPermissionsForRole,
  fetchStaffRoster,
  saveStaffMember,
  toggleStaffStatus,
  resetStaffPin,
  deleteStaffMember,
  fetchStaffPayroll,
  recordStaffPayroll,
  deleteStaffPayrollRecord,
  orderMatchesStaff,
  buildStaffLoginShareMessage,
} from '@/app/lib/staffUtils';
import { BaseModal } from './BaseModal';
import Swal from 'sweetalert2';
import {
  Users,
  UserPlus,
  Search,
  X,
  Shield,
  ShieldCheck,
  Lock,
  Key,
  Phone,
  Copy,
  Check,
  Pencil,
  Trash2,
  PauseCircle,
  PlayCircle,
  Wallet,
  Banknote,
  Award,
  TrendingUp,
  ShoppingBag,
  Calendar,
  ChevronDown,
  ChevronRight,
  CreditCard,
  Loader2,
  RefreshCw,
  MessageCircle,
  History,
  CheckCircle2,
  Sparkles,
} from 'lucide-react';

type StaffSubTab = 'roster' | 'performance' | 'payroll';

const LAO_MONTHS = [
  'ມັງກອນ', 'ກຸມພາ', 'ມີນາ', 'ເມສາ', 'ພຶດສະພາ', 'ມິຖຸນາ',
  'ກໍລະກົດ', 'ສິງຫາ', 'ກັນຍາ', 'ຕຸລາ', 'ພະຈິກ', 'ທັນວາ',
];

function fmtKip(n: number): string {
  return Math.round(n || 0).toLocaleString('en-US');
}

function fmtMonthLao(ym: string): string {
  if (!ym || ym === 'all') return 'ທຸກເດືອນ';
  const parts = ym.split('-');
  if (parts.length === 2) {
    const idx = parseInt(parts[1], 10) - 1;
    if (idx >= 0 && idx < 12) return `${LAO_MONTHS[idx]} ${parts[0]}`;
  }
  return ym;
}

function fmtShortDate(iso?: string): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}/${d.getFullYear()}`;
}

function getStaffPinCacheKey(shopSlug: string): string {
  return `staff_owner_pin_cache_${shopSlug.trim().toLowerCase()}`;
}

function getSavedStaffPin(shopSlug: string, staffId: string): string {
  if (typeof window === 'undefined' || !staffId) return '';
  try {
    const raw = localStorage.getItem(getStaffPinCacheKey(shopSlug));
    if (!raw) return '';
    const map = JSON.parse(raw);
    return typeof map?.[staffId] === 'string' ? map[staffId] : '';
  } catch {
    return '';
  }
}

function setSavedStaffPin(shopSlug: string, staffId: string, pin: string): void {
  if (typeof window === 'undefined' || !staffId || !pin.trim()) return;
  try {
    const key = getStaffPinCacheKey(shopSlug);
    const raw = localStorage.getItem(key);
    const map = raw ? JSON.parse(raw) : {};
    map[staffId] = pin.trim();
    localStorage.setItem(key, JSON.stringify(map));
  } catch {}
}

function removeSavedStaffPin(shopSlug: string, staffId: string): void {
  if (typeof window === 'undefined' || !staffId) return;
  try {
    const key = getStaffPinCacheKey(shopSlug);
    const raw = localStorage.getItem(key);
    if (!raw) return;
    const map = JSON.parse(raw);
    if (map && staffId in map) {
      delete map[staffId];
      localStorage.setItem(key, JSON.stringify(map));
    }
  } catch {}
}

const PERMISSION_ITEMS: { key: keyof StaffPermissions; label: string; desc: string }[] = [
  { key: 'canEditOtherOrders', label: 'ແກ້ໄຂອໍເດີເກົ່າ / ອໍເດີຄົນອື່ນ', desc: 'ອະນຸຍາດໃຫ້ແກ້ໄຂບິນ, ລາຄາ ແລະ ເບີໂທໃນອໍເດີທີ່ຕົນເອງບໍ່ໄດ້ເພີ່ມ (ຖ້າປິດ ຍັງສາມາດເພີ່ມມັດຈຳ & ປ່ຽນສະຖານະໄດ້)' },
  { key: 'canViewCostProfit', label: 'ເບິ່ງຕົ້ນທຶນ & ກຳໄລ', desc: 'ເຫັນລາຄາທຶນສິນຄ້າ ແລະ ກຳໄລໃນອໍເດີ/ໜ້າຫຼັກ' },
  { key: 'canViewWallet', label: 'ເຂົ້າເບິ່ງກະເປົາເງິນ', desc: 'ເຫັນຍອດເງິນລວມບໍລິສັດ ແລະ ປະຫວັດກະເປົາ' },
  { key: 'canViewDashboard', label: 'ເຂົ້າເບິ່ງລາຍງານ/ແດຊບອດ', desc: 'ເຫັນກຣາຟຍອດຂາຍ, ຕົ້ນທຶນ ແລະ ກຳໄລລວມ' },
  { key: 'canDeleteOrder', label: 'ສິດລຶບອໍເດີ', desc: 'ອະນຸຍາດໃຫ້ລຶບບິນອໍເດີອອກຈາກລະບົບໄດ້' },
  { key: 'canManageStock', label: 'ຈັດການສາງສິນຄ້າ', desc: 'ເພີ່ມ/ແກ້ໄຂ/ປັບຈຳນວນສິນຄ້າສະຕັອກ' },
  { key: 'canManageExpenses', label: 'ບັນທຶກລາຍຈ່າຍອື່ນໆ', desc: 'ເພີ່ມ ແລະ ເບິ່ງປະຫວັດລາຍຈ່າຍຮ້ານ' },
  { key: 'canManageAgents', label: 'ຈັດການຕົວແທນຈຳໜ່າຍ', desc: 'ເຂົ້າເບິ່ງ ແລະ ຈັດການລະບົບຕົວແທນ' },
];

interface OrderStaffProps {
  currentUser?: UserAccount | null;
  embedded?: boolean;
  onEditOrder?: (orderId: string) => void;
}

export default function OrderStaff({
  currentUser,
  embedded = false,
  onEditOrder,
}: OrderStaffProps) {
  const shopSlug = useMemo(
    () => (currentUser?.shopSlug || getCurrentShopSlug() || 'namfon').toLowerCase(),
    [currentUser?.shopSlug]
  );
  const shopName = useMemo(
    () =>
      currentUser?.shopName ||
      (typeof window !== 'undefined' ? localStorage.getItem('shopName') : '') ||
      'PreOrder',
    [currentUser?.shopName]
  );

  const [staffList, setStaffList] = useState<StaffMember[]>([]);
  const [payrollList, setPayrollList] = useState<StaffPayrollRecord[]>([]);
  const [orders, setOrders] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const [subTab, setSubTab] = useState<StaffSubTab>('roster');
  const [search, setSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState<'all' | StaffRole>('all');
  const [selectedMonth, setSelectedMonth] = useState<string>(() => new Date().toISOString().slice(0, 7));
  const [payrollTypeFilter, setPayrollTypeFilter] = useState<'all' | PayrollRecordType>('all');

  // Toast feedback
  const [toastMsg, setToastMsg] = useState<string | null>(null);
  const showToast = (msg: string) => {
    setToastMsg(msg);
    setTimeout(() => setToastMsg((cur) => (cur === msg ? null : cur)), 2400);
  };

  // Add / Edit Staff Modal State
  const [staffModalOpen, setStaffModalOpen] = useState(false);
  const [editingStaff, setEditingStaff] = useState<StaffMember | null>(null);
  const [fName, setFName] = useState('');
  const [fPhone, setFPhone] = useState('');
  const [fPin, setFPin] = useState('');
  const [fRole, setFRole] = useState<StaffRole>('sales');
  const [fStatus, setFStatus] = useState<'active' | 'paused'>('active');
  const [fBaseSalary, setFBaseSalary] = useState('');
  const [fCommPerOrder, setFCommPerOrder] = useState('');
  const [fCommPercent, setFCommPercent] = useState('');
  const [fBankInfo, setFBankInfo] = useState('');
  const [fNotes, setFNotes] = useState('');
  const [fPermissions, setFPermissions] = useState<StaffPermissions>(() =>
    getDefaultPermissionsForRole('sales')
  );
  const [formSaving, setFormSaving] = useState(false);
  const [formError, setFormError] = useState('');

  // Quick Reset PIN Modal
  const [pinModalStaff, setPinModalStaff] = useState<StaffMember | null>(null);
  const [newPinValue, setNewPinValue] = useState('');
  const [pinSaving, setPinSaving] = useState(false);

  // Pay / Advance / Bonus / Deduction Modal
  const [payModal, setPayModal] = useState<{
    staff: StaffMember;
    type: PayrollRecordType;
    suggestedAmount?: number;
  } | null>(null);
  const [payAmount, setPayAmount] = useState('');
  const [payNote, setPayNote] = useState('');
  const [payMonth, setPayMonth] = useState(() => new Date().toISOString().slice(0, 7));
  const [payRecordExpense, setPayRecordExpense] = useState(true);
  const [paySaving, setPaySaving] = useState(false);

  // Staff Orders Performance Drill-Down Modal
  const [perfModalStaff, setPerfModalStaff] = useState<StaffMember | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const loadAll = useCallback(
    async (silent = false) => {
      if (!silent) setLoading(true);
      else setRefreshing(true);
      try {
        const [roster, payroll, ordersRes] = await Promise.all([
          fetchStaffRoster(shopSlug),
          fetchStaffPayroll(shopSlug),
          fetchAllOrders({ cacheTtlMs: 45_000 }),
        ]);
        setStaffList(roster);
        setPayrollList(payroll);
        setOrders(filterOrdersForCurrentShop(ordersRes.data || [], shopSlug));
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [shopSlug]
  );

  useEffect(() => {
    loadAll(false);
  }, [loadAll]);

  // Available months (from current month + orders + payroll)
  const availableMonths = useMemo(() => {
    const set = new Set<string>();
    set.add(new Date().toISOString().slice(0, 7));
    payrollList.forEach((p) => {
      if (p.month) set.add(p.month);
    });
    orders.forEach((o) => {
      const ym = ymFromAnyDate(o.created_at || o.order_date);
      if (ym) set.add(ym);
    });
    return Array.from(set).sort((a, b) => b.localeCompare(a));
  }, [payrollList, orders]);

  // Period active orders
  const periodActiveOrders = useMemo(() => {
    return orders.filter((o) => {
      if (o.status === 'ຍົກເລີກອໍເດີ') return false;
      if (selectedMonth === 'all') return true;
      return ymFromAnyDate(o.created_at || o.order_date) === selectedMonth;
    });
  }, [orders, selectedMonth]);

  // Compute performance & payroll metrics per staff member
  const staffMetrics = useMemo(() => {
    const payrollMonth = selectedMonth === 'all' ? new Date().toISOString().slice(0, 7) : selectedMonth;
    const map = new Map<
      string,
      {
        orderCount: number;
        totalSales: number;
        commissionEarned: number;
        orders: any[];
        salaryPaid: number;
        advances: number;
        bonuses: number;
        deductions: number;
        totalPaidOut: number;
        netRemaining: number;
      }
    >();

    staffList.forEach((st) => {
      const matchedOrders = periodActiveOrders.filter((o) => orderMatchesStaff(o, st));
      let totalSales = 0;
      matchedOrders.forEach((o) => {
        totalSales += computeOrderNumbers(o).sales;
      });

      const commissionEarned = Math.round(
        matchedOrders.length * (st.commissionPerOrder || 0) +
          (totalSales * (st.commissionPercent || 0)) / 100
      );

      const stPayroll = payrollList.filter(
        (p) =>
          p.staffId === st.id &&
          (selectedMonth === 'all' ? true : p.month === payrollMonth)
      );

      let salaryPaid = 0;
      let advances = 0;
      let bonuses = 0;
      let deductions = 0;
      stPayroll.forEach((p) => {
        if (p.type === 'salary') salaryPaid += p.amount;
        else if (p.type === 'advance') advances += p.amount;
        else if (p.type === 'bonus') bonuses += p.amount;
        else if (p.type === 'deduction') deductions += p.amount;
      });

      const baseObligation =
        selectedMonth === 'all' ? st.baseSalary : st.status === 'active' ? st.baseSalary : 0;
      const totalDue = baseObligation + commissionEarned + bonuses - deductions;
      const totalPaidOut = salaryPaid + advances + bonuses;
      const netRemaining = Math.max(0, totalDue - salaryPaid - advances - bonuses);

      map.set(st.id, {
        orderCount: matchedOrders.length,
        totalSales,
        commissionEarned,
        orders: matchedOrders,
        salaryPaid,
        advances,
        bonuses,
        deductions,
        totalPaidOut,
        netRemaining,
      });
    });

    return map;
  }, [staffList, periodActiveOrders, payrollList, selectedMonth]);

  // Global KPI Totals
  const kpi = useMemo(() => {
    const activeCount = staffList.filter((s) => s.status === 'active').length;
    let teamOrders = 0;
    let teamSales = 0;
    let totalMonthlyPayroll = 0;
    let totalPaidThisPeriod = 0;
    let totalRemainingDue = 0;

    staffList.forEach((st) => {
      const m = staffMetrics.get(st.id);
      if (!m) return;
      teamOrders += m.orderCount;
      teamSales += m.totalSales;
      if (st.status === 'active') {
        totalMonthlyPayroll += st.baseSalary + m.commissionEarned;
      }
      totalPaidThisPeriod += m.totalPaidOut;
      totalRemainingDue += m.netRemaining;
    });

    return {
      totalCount: staffList.length,
      activeCount,
      teamOrders,
      teamSales,
      totalMonthlyPayroll,
      totalPaidThisPeriod,
      totalRemainingDue,
    };
  }, [staffList, staffMetrics]);

  // Filtered roster
  const filteredRoster = useMemo(() => {
    const q = search.trim().toLowerCase();
    return staffList.filter((st) => {
      if (roleFilter !== 'all' && st.role !== roleFilter) return false;
      if (q) {
        const hay = `${st.name} ${st.phone} ${st.bankInfo || ''} ${st.notes || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [staffList, roleFilter, search]);

  // Ranked performance list
  const rankedPerformance = useMemo(() => {
    return [...staffList].sort((a, b) => {
      const ma = staffMetrics.get(a.id);
      const mb = staffMetrics.get(b.id);
      return (mb?.totalSales || 0) - (ma?.totalSales || 0) || (mb?.orderCount || 0) - (ma?.orderCount || 0);
    });
  }, [staffList, staffMetrics]);

  // Filtered payroll history
  const filteredPayrollHistory = useMemo(() => {
    return payrollList.filter((p) => {
      if (selectedMonth !== 'all' && p.month !== selectedMonth) return false;
      if (payrollTypeFilter !== 'all' && p.type !== payrollTypeFilter) return false;
      return true;
    });
  }, [payrollList, selectedMonth, payrollTypeFilter]);

  // ── Handlers ───────────────────────────────────────────────────────────────
  const openAddStaff = () => {
    setEditingStaff(null);
    setFName('');
    setFPhone('');
    setFPin('');
    setFRole('sales');
    setFStatus('active');
    setFBaseSalary('');
    setFCommPerOrder('');
    setFCommPercent('');
    setFBankInfo('');
    setFNotes('');
    setFPermissions(getDefaultPermissionsForRole('sales'));
    setFormError('');
    setStaffModalOpen(true);
  };

  const openEditStaff = (st: StaffMember) => {
    setEditingStaff(st);
    setFName(st.name);
    setFPhone(formatPhoneWithZero(st.phone));
    setFPin('');
    setFRole(st.role);
    setFStatus(st.status);
    setFBaseSalary(st.baseSalary ? String(st.baseSalary) : '');
    setFCommPerOrder(st.commissionPerOrder ? String(st.commissionPerOrder) : '');
    setFCommPercent(st.commissionPercent ? String(st.commissionPercent) : '');
    setFBankInfo(st.bankInfo || '');
    setFNotes(st.notes || '');
    setFPermissions({ ...st.permissions });
    setFormError('');
    setStaffModalOpen(true);
  };

  const handleRoleChange = (nextRole: StaffRole) => {
    setFRole(nextRole);
    setFPermissions(getDefaultPermissionsForRole(nextRole));
  };

  const handleSubmitStaff = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError('');
    setFormSaving(true);
    try {
      const res = await saveStaffMember({
        existingId: editingStaff?.id,
        name: fName,
        phone: fPhone,
        pin: fPin.trim() || undefined,
        role: fRole,
        status: fStatus,
        baseSalary: Number(fBaseSalary.replace(/,/g, '')) || 0,
        commissionPerOrder: Number(fCommPerOrder.replace(/,/g, '')) || 0,
        commissionPercent: Number(fCommPercent) || 0,
        bankInfo: fBankInfo,
        notes: fNotes,
        permissions: fPermissions,
        shopSlug,
        shopName,
        ownerPhone: currentUser?.phone,
      });

      if (!res.ok) {
        setFormError(res.error || 'ເກີດຂໍ້ຜິດພາດ');
        return;
      }

      if (res.member?.id && fPin.trim()) {
        setSavedStaffPin(shopSlug, res.member.id, fPin.trim());
      }
      if (res.roster) setStaffList(res.roster);
      setStaffModalOpen(false);
      showToast(editingStaff ? 'ອັບເດດຂໍ້ມູນພະນັກງານແລ້ວ! ✅' : 'ເພີ່ມພະນັກງານໃໝ່ສຳເລັດ! 🎉');
    } finally {
      setFormSaving(false);
    }
  };

  const handleToggleStatus = async (st: StaffMember) => {
    const res = await toggleStaffStatus(st.id, shopSlug);
    if (res.ok && res.roster) {
      setStaffList(res.roster);
      showToast(
        st.status === 'active'
          ? `ລະງັບບັນຊີ "${st.name}" ຊົ່ວຄາວແລ້ວ`
          : `ເປີດໃຊ້ງານ "${st.name}" ແລ້ວ ✅`
      );
    }
  };

  const handleResetPinSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pinModalStaff) return;
    setPinSaving(true);
    try {
      const res = await resetStaffPin(pinModalStaff.id, newPinValue, shopSlug);
      if (!res.ok) {
        showToast(res.error || 'ບໍ່ສາມາດປ່ຽນ PIN ໄດ້');
        return;
      }
      setSavedStaffPin(shopSlug, pinModalStaff.id, newPinValue.trim());
      if (res.roster) setStaffList(res.roster);
      setPinModalStaff(null);
      setNewPinValue('');
      showToast(`ປ່ຽນລະຫັດ PIN ໃຫ້ ${pinModalStaff.name} ແລ້ວ! 🔐`);
    } finally {
      setPinSaving(false);
    }
  };

  const handleDeleteStaff = async (st: StaffMember) => {
    const isDark = typeof document !== 'undefined' && document.documentElement.classList.contains('dark');
    const result = await Swal.fire({
      icon: 'warning',
      title: `ລຶບພະນັກງານ "${st.name}"?`,
      text: 'ພະນັກງານນີ້ຈະບໍ່ສາມາດເຂົ້າລະບົບໄດ້ອີກ (ປະຫວັດອໍເດີເກົ່າຍັງຄົງຢູ່)',
      showCancelButton: true,
      confirmButtonText: 'ລຶບເລີຍ',
      cancelButtonText: 'ຍົກເລີກ',
      confirmButtonColor: '#e11d48',
      background: isDark ? '#0f172a' : '#ffffff',
      color: isDark ? '#f8fafc' : '#0f172a',
      customClass: { popup: 'rounded-2xl' },
    });
    if (!result.isConfirmed) return;
    const res = await deleteStaffMember(st.id, shopSlug);
    if (res.ok && res.roster) {
      removeSavedStaffPin(shopSlug, st.id);
      setStaffList(res.roster);
      showToast(`ລຶບ "${st.name}" ອອກຈາກລະບົບແລ້ວ`);
    }
  };

  const openPayModal = (staff: StaffMember, type: PayrollRecordType, suggestedAmount?: number) => {
    setPayModal({ staff, type, suggestedAmount });
    setPayAmount(suggestedAmount && suggestedAmount > 0 ? String(Math.round(suggestedAmount)) : '');
    setPayNote('');
    setPayMonth(selectedMonth === 'all' ? new Date().toISOString().slice(0, 7) : selectedMonth);
    setPayRecordExpense(type !== 'deduction');
  };

  const handleSubmitPayroll = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!payModal) return;
    const numAmt = Number(payAmount.replace(/,/g, ''));
    if (!numAmt || numAmt <= 0) return;

    setPaySaving(true);
    try {
      const res = await recordStaffPayroll({
        staff: payModal.staff,
        type: payModal.type,
        month: payMonth,
        amount: numAmt,
        note: payNote,
        recordToCompanyCost: payModal.type !== 'deduction' && payRecordExpense,
        paidBy: currentUser?.staffName || 'ເຈົ້າຂອງຮ້ານ',
      });
      if (!res.ok) {
        showToast(res.error || 'ບັນທຶກບໍ່ສຳເລັດ');
        return;
      }
      if (res.records) setPayrollList(res.records);
      setPayModal(null);
      showToast(
        payModal.type === 'salary'
          ? `ຈ່າຍເງິນເດືອນ ${fmtKip(numAmt)} ₭ ແລ້ວ! ✅`
          : payModal.type === 'advance'
          ? `ບັນທຶກເບີກລ່ວງໜ້າ ${fmtKip(numAmt)} ₭ ແລ້ວ! ✅`
          : `ບັນທຶກລາຍການ ${fmtKip(numAmt)} ₭ ແລ້ວ! ✅`
      );
    } finally {
      setPaySaving(false);
    }
  };

  const handleDeletePayroll = async (rec: StaffPayrollRecord) => {
    const isDark = typeof document !== 'undefined' && document.documentElement.classList.contains('dark');
    const result = await Swal.fire({
      icon: 'warning',
      title: 'ລຶບປະຫວັດການຈ່າຍນີ້?',
      text: `${rec.staffName} · ${fmtKip(rec.amount)} ₭${
        rec.recordedToCompanyCost ? ' (ຈະລຶບລາຍຈ່າຍອອກຈາກກະເປົາບໍລິສັດນຳ)' : ''
      }`,
      showCancelButton: true,
      confirmButtonText: 'ລຶບເລີຍ',
      cancelButtonText: 'ຍົກເລີກ',
      confirmButtonColor: '#e11d48',
      background: isDark ? '#0f172a' : '#ffffff',
      color: isDark ? '#f8fafc' : '#0f172a',
      customClass: { popup: 'rounded-2xl' },
    });
    if (!result.isConfirmed) return;
    const res = await deleteStaffPayrollRecord(rec.id, shopSlug);
    if (res.ok && res.records) {
      setPayrollList(res.records);
      showToast('ລຶບລາຍການຈ່າຍເງິນແລ້ວ');
    }
  };

  const handleCopyLoginCard = async (st: StaffMember) => {
    const loginUrl =
      typeof window !== 'undefined' ? window.location.origin : 'https://myshop-preorder.web.app';
    const roleLabel = STAFF_ROLE_META[st.role]?.label || st.role;
    let pinToShare = getSavedStaffPin(shopSlug, st.id);

    if (!pinToShare) {
      const isDark = typeof document !== 'undefined' && document.documentElement.classList.contains('dark');
      const promptRes = await Swal.fire({
        title: `🔐 ໃສ່ລະຫັດ PIN ເພື່ອສົ່ງໃຫ້ "${st.name}"`,
        text: 'ໃສ່ລະຫັດ PIN 4-6 ຕົວເລກ (ລະບົບຈະອັບເດດ PIN ໃຫ້ຕົງກັນ ແລະ ຄັດລອກລິ້ງ + ເບີໂທ + PIN ພ້ອມສົ່ງ)',
        input: 'text',
        inputPlaceholder: 'ເຊັ່ນ 1234',
        inputAttributes: {
          inputmode: 'numeric',
          maxlength: '6',
          autocomplete: 'off',
        },
        showCancelButton: true,
        showDenyButton: true,
        confirmButtonText: 'ຕັ້ງ PIN & ຄັດລອກລິ້ງ',
        denyButtonText: 'ຄັດລອກແບບບໍ່ໃສ່ PIN',
        cancelButtonText: 'ຍົກເລີກ',
        confirmButtonColor: '#0d9488',
        denyButtonColor: '#64748b',
        background: isDark ? '#0f172a' : '#ffffff',
        color: isDark ? '#f8fafc' : '#0f172a',
        customClass: { popup: 'rounded-2xl' },
        inputValidator: (value) => {
          const digits = (value || '').replace(/\D/g, '');
          if (digits.length < 4 || digits.length > 6) {
            return 'ກະລຸນາໃສ່ລະຫັດ PIN ເປັນຕົວເລກ 4-6 ຕົວ';
          }
          return null;
        },
      });

      if (promptRes.isDismissed) return;
      if (promptRes.isConfirmed) {
        const cleanPin = String(promptRes.value || '').replace(/\D/g, '');
        const resetRes = await resetStaffPin(st.id, cleanPin, shopSlug);
        if (!resetRes.ok) {
          showToast(resetRes.error || 'ບໍ່ສາມາດບັນທຶກລະຫັດ PIN ໄດ້');
          return;
        }
        if (resetRes.roster) setStaffList(resetRes.roster);
        setSavedStaffPin(shopSlug, st.id, cleanPin);
        pinToShare = cleanPin;
      }
    }

    const msg = buildStaffLoginShareMessage({
      shopName,
      staffName: st.name,
      roleLabel,
      phone: formatPhoneWithZero(st.phone),
      loginUrl,
      pin: pinToShare || undefined,
    });
    await copyTextSafe(msg);
    setCopiedId(`login-${st.id}`);
    showToast(
      pinToShare
        ? `ຄັດລອກລິ້ງ + ເບີໂທ + PIN ຂອງ ${st.name} ແລ້ວ! ✅`
        : `ຄັດລອກຂໍ້ມູນເຂົ້າລະບົບຂອງ ${st.name} ແລ້ວ!`
    );
    setTimeout(() => setCopiedId(null), 1800);
  };

  const handleCopyBank = async (st: StaffMember) => {
    if (!st.bankInfo) return;
    await copyTextSafe(st.bankInfo);
    setCopiedId(`bank-${st.id}`);
    showToast('ຄັດລອກເລກບັນຊີແລ້ວ!');
    setTimeout(() => setCopiedId(null), 1800);
  };

  const fieldCls =
    'w-full h-10 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl px-3 text-sm font-semibold text-slate-900 dark:text-white placeholder:text-slate-400 outline-none focus:bg-white dark:focus:bg-slate-800 focus:border-teal-500 transition-colors';

  if (loading) {
    return (
      <div className="flex flex-col items-center justify-center py-20 gap-3 text-slate-400">
        <Loader2 className="w-7 h-7 animate-spin text-teal-600" />
        <p className="text-xs font-bold">ກຳລັງໂຫຼດຂໍ້ມູນພະນັກງານ...</p>
      </div>
    );
  }

  return (
    <div
      className={`${
        embedded ? 'max-w-3xl mx-auto px-3 sm:px-5 pt-4 pb-16' : 'max-w-6xl mx-auto px-3 sm:px-6 pt-3 sm:pt-5 pb-28'
      } space-y-3.5 animate-fadeIn`}
    >
      {/* Floating Toast */}
      {toastMsg && (
        <div className="fixed bottom-24 sm:bottom-6 left-4 right-4 sm:left-auto sm:right-6 sm:w-auto z-[200] flex justify-center sm:justify-end pointer-events-none">
          <div className="px-4 py-2.5 rounded-2xl bg-slate-900/95 dark:bg-teal-600 text-white text-xs font-bold shadow-xl flex items-center gap-2 backdrop-blur-md">
            <CheckCircle2 className="w-4 h-4 text-emerald-400 dark:text-white shrink-0" />
            <span>{toastMsg}</span>
          </div>
        </div>
      )}

      {/* ══ 1. Compact 4-Card KPI Strip ══ */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5">
        <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 p-3 shadow-2xs">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold text-slate-500 dark:text-slate-400">ພະນັກງານ</span>
            <span className="w-7 h-7 rounded-lg bg-teal-50 dark:bg-teal-500/15 text-teal-600 dark:text-teal-400 flex items-center justify-center">
              <Users className="w-3.5 h-3.5" />
            </span>
          </div>
          <div className="flex items-baseline gap-1.5 mt-1">
            <span className="text-xl sm:text-2xl font-black text-slate-900 dark:text-white tabular-nums">
              {kpi.totalCount}
            </span>
            <span className="text-[11px] font-bold text-emerald-600 dark:text-emerald-400">
              ເຮັດວຽກ {kpi.activeCount}
            </span>
          </div>
        </div>

        <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 p-3 shadow-2xs">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold text-slate-500 dark:text-slate-400">ອໍເດີທີມງານ</span>
            <span className="w-7 h-7 rounded-lg bg-blue-50 dark:bg-blue-500/15 text-blue-600 dark:text-blue-400 flex items-center justify-center">
              <ShoppingBag className="w-3.5 h-3.5" />
            </span>
          </div>
          <div className="flex items-baseline gap-1.5 mt-1">
            <span className="text-xl sm:text-2xl font-black text-blue-600 dark:text-blue-400 tabular-nums">
              {kpi.teamOrders}
            </span>
            <span className="text-[11px] font-bold text-slate-400 truncate">
              {fmtKip(kpi.teamSales)} ₭
            </span>
          </div>
        </div>

        <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 p-3 shadow-2xs">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold text-slate-500 dark:text-slate-400">ເງິນເດືອນ + ຄອມ</span>
            <span className="w-7 h-7 rounded-lg bg-violet-50 dark:bg-violet-500/15 text-violet-600 dark:text-violet-400 flex items-center justify-center">
              <Wallet className="w-3.5 h-3.5" />
            </span>
          </div>
          <div className="text-[15px] sm:text-lg font-black text-slate-900 dark:text-white tabular-nums mt-1.5 truncate">
            {fmtKip(kpi.totalMonthlyPayroll)} <span className="text-xs font-bold text-slate-400">₭</span>
          </div>
        </div>

        <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 p-3 shadow-2xs">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold text-slate-500 dark:text-slate-400">ຈ່າຍ/ເບີກແລ້ວ</span>
            <span className="w-7 h-7 rounded-lg bg-amber-50 dark:bg-amber-500/15 text-amber-600 dark:text-amber-400 flex items-center justify-center">
              <Banknote className="w-3.5 h-3.5" />
            </span>
          </div>
          <div className="text-[15px] sm:text-lg font-black text-emerald-600 dark:text-emerald-400 tabular-nums mt-1.5 truncate">
            {fmtKip(kpi.totalPaidThisPeriod)} <span className="text-xs font-bold text-slate-400">₭</span>
          </div>
        </div>
      </div>

      {/* ══ 2. Sleek Control Toolbar (3 Tabs + Month Picker + Add CTA) ══ */}
      <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 p-2.5 sm:p-3 shadow-2xs space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          {/* 3-Tab Pill Switcher */}
          <div className="grid grid-cols-3 bg-slate-100 dark:bg-slate-800 p-1 rounded-xl gap-0.5 flex-1 sm:flex-initial">
            {[
              { id: 'roster' as StaffSubTab, label: 'ພະນັກງານ', icon: Users },
              { id: 'performance' as StaffSubTab, label: 'ຜົນງານ', icon: TrendingUp },
              { id: 'payroll' as StaffSubTab, label: 'ເງິນເດືອນ', icon: Banknote },
            ].map((t) => {
              const IconComp = t.icon;
              const active = subTab === t.id;
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setSubTab(t.id)}
                  className={`h-8 px-2.5 sm:px-3.5 rounded-lg text-[11.5px] sm:text-xs font-extrabold inline-flex items-center justify-center gap-1 transition-all cursor-pointer whitespace-nowrap ${
                    active
                      ? 'bg-white dark:bg-slate-700 text-teal-600 dark:text-teal-300 shadow-xs'
                      : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
                  }`}
                >
                  <IconComp className="w-3.5 h-3.5 shrink-0" />
                  <span>{t.label}</span>
                </button>
              );
            })}
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => loadAll(true)}
              disabled={refreshing}
              className="w-8 h-8 sm:w-9 sm:h-9 rounded-xl bg-slate-100 hover:bg-slate-200/80 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-600 dark:text-slate-300 flex items-center justify-center transition-all active:scale-95 cursor-pointer"
              title="ຣີເຟຣຊ"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin text-teal-600' : ''}`} />
            </button>

            <button
              type="button"
              onClick={openAddStaff}
              className="h-8 sm:h-9 px-3 rounded-xl bg-teal-600 hover:bg-teal-700 dark:bg-teal-500 dark:hover:bg-teal-400 text-white text-xs font-extrabold inline-flex items-center gap-1 shadow-xs active:scale-95 transition-all cursor-pointer"
            >
              <UserPlus className="w-3.5 h-3.5 shrink-0" />
              <span className="hidden sm:inline">ເພີ່ມພະນັກງານ</span>
              <span className="sm:hidden">ເພີ່ມ</span>
            </button>
          </div>
        </div>

        {/* Sub-Row: Search (on Roster) OR Month Picker (on Performance / Payroll) */}
        <div className="flex items-center gap-2">
          {subTab === 'roster' ? (
            <div className="relative flex-1 min-w-0">
              <Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-slate-400" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="ຄົ້ນຫາຊື່ ຫຼື ເບີໂທພະນັກງານ..."
                className="w-full h-9 rounded-xl pl-8.5 pr-8 text-xs font-semibold bg-slate-50 dark:bg-slate-800/80 border border-slate-200/80 dark:border-slate-700 text-slate-800 dark:text-white outline-none focus:border-teal-500"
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
          ) : (
            <div className="relative flex-1 sm:max-w-[220px]">
              <Calendar className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-teal-600 dark:text-teal-400" />
              <select
                value={selectedMonth}
                onChange={(e) => setSelectedMonth(e.target.value)}
                className="w-full h-9 appearance-none rounded-xl pl-8.5 pr-7 text-xs font-bold bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-800 dark:text-white outline-none cursor-pointer"
              >
                <option value="all">ທຸກເດືອນ (ທັງໝົດ)</option>
                {availableMonths.map((ym) => (
                  <option key={ym} value={ym}>
                    {fmtMonthLao(ym)}
                  </option>
                ))}
              </select>
              <ChevronDown className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-slate-400" />
            </div>
          )}

          {subTab === 'roster' && (
            <div className="flex items-center gap-1 overflow-x-auto no-scrollbar shrink-0">
              {(
                [
                  { id: 'all', label: 'ທັງໝົດ' },
                  { id: 'sales', label: 'ຂາຍ' },
                  { id: 'warehouse', label: 'ສາງ' },
                  { id: 'manager', label: 'ຜູ້ຈັດການ' },
                ] as const
              ).map((rf) => (
                <button
                  key={rf.id}
                  type="button"
                  onClick={() => setRoleFilter(rf.id)}
                  className={`h-8 px-2.5 rounded-lg text-[11px] font-bold transition-all cursor-pointer whitespace-nowrap ${
                    roleFilter === rf.id
                      ? 'bg-slate-900 dark:bg-teal-500 text-white'
                      : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200/70'
                  }`}
                >
                  {rf.label}
                </button>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* ══════════════════════════════════════════════════════════════════════
          TAB 1: STAFF ROSTER & PERMISSIONS
         ══════════════════════════════════════════════════════════════════════ */}
      {subTab === 'roster' && (
        <>
          {staffList.length === 0 ? (
            <div className="rounded-2xl bg-white dark:bg-slate-900 border border-dashed border-slate-300 dark:border-slate-700 py-14 px-4 text-center space-y-3">
              <div className="w-14 h-14 mx-auto rounded-2xl bg-teal-50 dark:bg-teal-500/15 text-teal-600 dark:text-teal-400 flex items-center justify-center">
                <Users className="w-7 h-7" />
              </div>
              <div>
                <h3 className="text-sm font-extrabold text-slate-800 dark:text-white">
                  ຍັງບໍ່ມີລາຍຊື່ພະນັກງານ
                </h3>
                <p className="text-xs text-slate-400 mt-1 max-w-xs mx-auto">
                  ເພີ່ມບັນຊີພະນັກງານເພື່ອກຳນົດສິດ (ເຊື່ອງຕົ້ນທຶນ-ກຳໄລ), ຕິດຕາມຜົນງານ ແລະ ຈ່າຍເງິນເດືອນ
                </p>
              </div>
              <button
                type="button"
                onClick={openAddStaff}
                className="inline-flex items-center gap-1.5 h-10 px-5 rounded-xl bg-teal-600 hover:bg-teal-700 text-white text-xs font-extrabold shadow-sm active:scale-95 transition-all cursor-pointer"
              >
                <UserPlus className="w-4 h-4" />
                <span>ເພີ່ມພະນັກງານຄົນທຳອິດ</span>
              </button>
            </div>
          ) : filteredRoster.length === 0 ? (
            <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 py-10 text-center text-xs font-bold text-slate-400">
              ບໍ່ພົບພະນັກງານທີ່ຄົ້ນຫາ
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {filteredRoster.map((st) => {
                const meta = STAFF_ROLE_META[st.role];
                const m = staffMetrics.get(st.id);
                const isPaused = st.status === 'paused';
                const avatarGrad =
                  st.role === 'manager'
                    ? 'from-violet-500 to-indigo-600'
                    : st.role === 'warehouse'
                    ? 'from-amber-500 to-orange-600'
                    : 'from-teal-500 to-sky-600';

                return (
                  <div
                    key={st.id}
                    className={`rounded-2xl bg-white dark:bg-slate-900 border p-3.5 space-y-3 shadow-2xs transition-all ${
                      isPaused
                        ? 'border-slate-200/60 dark:border-slate-800 opacity-75'
                        : 'border-slate-200/80 dark:border-slate-800 hover:border-teal-300/80 dark:hover:border-teal-500/30'
                    }`}
                  >
                    {/* Header Row */}
                    <div className="flex items-start justify-between gap-2.5">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <div
                          className={`relative w-10 h-10 rounded-xl bg-gradient-to-br ${avatarGrad} text-white font-black text-base flex items-center justify-center shrink-0 shadow-xs`}
                        >
                          {st.name.charAt(0).toUpperCase()}
                          <span
                            className={`absolute -bottom-0.5 -right-0.5 w-3 h-3 rounded-full border-2 border-white dark:border-slate-900 ${
                              isPaused ? 'bg-slate-400' : 'bg-emerald-500'
                            }`}
                          />
                        </div>

                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <h3 className="text-[14.5px] font-extrabold text-slate-900 dark:text-white truncate">
                              {st.name}
                            </h3>
                            <span
                              className={`text-[10px] font-extrabold px-2 py-0.5 rounded-full border ${meta.badgeCls}`}
                            >
                              {meta.shortLabel}
                            </span>
                            {isPaused && (
                              <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-rose-50 dark:bg-rose-500/15 text-rose-600 dark:text-rose-300">
                                ພັກວຽກ
                              </span>
                            )}
                          </div>

                          <div className="flex items-center gap-2 mt-0.5 text-xs font-mono font-bold text-slate-500 dark:text-slate-400">
                            <span className="inline-flex items-center gap-1">
                              <Phone className="w-3 h-3 text-teal-600 dark:text-teal-400" />
                              {formatPhoneWithZero(st.phone)}
                            </span>
                            <a
                              href={getWhatsAppUrl(st.phone)}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-0.5 text-[10.5px] font-sans font-bold text-emerald-600 dark:text-emerald-400 hover:underline"
                            >
                              <MessageCircle className="w-3 h-3" />
                              WA
                            </a>
                          </div>
                        </div>
                      </div>

                      <button
                        type="button"
                        onClick={() => handleCopyLoginCard(st)}
                        className={`h-7 px-2 rounded-lg text-[10.5px] font-bold inline-flex items-center gap-1 shrink-0 transition-all active:scale-95 cursor-pointer ${
                          copiedId === `login-${st.id}`
                            ? 'bg-emerald-500 text-white'
                            : 'bg-slate-100 hover:bg-slate-200/80 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-600 dark:text-slate-300'
                        }`}
                        title="ຄັດລອກຂໍ້ມູນເຂົ້າລະບົບສົ່ງໃຫ້ພະນັກງານ"
                      >
                        {copiedId === `login-${st.id}` ? (
                          <Check className="w-3 h-3" />
                        ) : (
                          <Copy className="w-3 h-3" />
                        )}
                        <span>ສົ່ງລິ້ງ</span>
                      </button>
                    </div>

                    {/* Salary + Orders Quick Info */}
                    <div className="grid grid-cols-3 gap-1.5 rounded-xl bg-slate-50/90 dark:bg-slate-800/55 border border-slate-100 dark:border-slate-700/60 p-2 text-center">
                      <div className="min-w-0">
                        <span className="block text-[10px] font-semibold text-slate-400">ເງິນເດືອນ</span>
                        <span className="block text-xs font-extrabold text-slate-900 dark:text-white tabular-nums truncate mt-0.5">
                          {fmtKip(st.baseSalary)} ₭
                        </span>
                      </div>
                      <div className="min-w-0 border-x border-slate-200/70 dark:border-slate-700/70 px-1">
                        <span className="block text-[10px] font-semibold text-slate-400">ຄ່າຄອມ</span>
                        <span className="block text-xs font-extrabold text-teal-600 dark:text-teal-400 tabular-nums truncate mt-0.5">
                          {st.commissionPercent > 0
                            ? `${st.commissionPercent}%`
                            : st.commissionPerOrder > 0
                            ? `${fmtKip(st.commissionPerOrder)}/ບິນ`
                            : '—'}
                        </span>
                      </div>
                      <div className="min-w-0">
                        <span className="block text-[10px] font-semibold text-slate-400">ອໍເດີເດືອນນີ້</span>
                        <span className="block text-xs font-extrabold text-blue-600 dark:text-blue-400 tabular-nums truncate mt-0.5">
                          {m?.orderCount || 0} ບິນ
                        </span>
                      </div>
                    </div>

                    {/* Permission Badges */}
                    <div className="flex flex-wrap gap-1">
                      <span
                        className={`inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-md ${
                          st.permissions.canViewCostProfit
                            ? 'bg-emerald-50 dark:bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                            : 'bg-rose-50 dark:bg-rose-500/15 text-rose-600 dark:text-rose-300'
                        }`}
                      >
                        {st.permissions.canViewCostProfit ? (
                          <ShieldCheck className="w-3 h-3" />
                        ) : (
                          <Lock className="w-3 h-3" />
                        )}
                        {st.permissions.canViewCostProfit ? 'ເຫັນຕົ້ນທຶນ-ກຳໄລ' : 'ເຊື່ອງຕົ້ນທຶນ-ກຳໄລ'}
                      </span>

                      <span
                        className={`inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-md ${
                          st.permissions.canViewWallet
                            ? 'bg-emerald-50 dark:bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                            : 'bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400'
                        }`}
                      >
                        {st.permissions.canViewWallet ? '✓ ກະເປົາເງິນ' : '🔒 ເຊື່ອງກະເປົາ'}
                      </span>

                      {st.permissions.canManageStock && (
                        <span className="text-[10px] font-bold px-2 py-0.5 rounded-md bg-teal-50 dark:bg-teal-500/15 text-teal-700 dark:text-teal-300">
                          ✓ ຈັດການສາງ
                        </span>
                      )}

                      {st.permissions.canDeleteOrder && (
                        <span className="text-[10px] font-bold px-2 py-0.5 rounded-md bg-amber-50 dark:bg-amber-500/15 text-amber-700 dark:text-amber-300">
                          ✓ ລຶບອໍເດີ
                        </span>
                      )}
                    </div>

                    {/* Action Bar */}
                    <div className="flex items-center gap-1.5 pt-2 border-t border-slate-100 dark:border-slate-800">
                      <button
                        type="button"
                        onClick={() => openPayModal(st, 'salary', m?.netRemaining || st.baseSalary)}
                        className="flex-1 h-8 rounded-xl bg-teal-600 hover:bg-teal-700 text-white text-[11.5px] font-bold inline-flex items-center justify-center gap-1 transition-all active:scale-95 cursor-pointer"
                      >
                        <Banknote className="w-3.5 h-3.5" />
                        <span>ຈ່າຍເງິນ</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => openEditStaff(st)}
                        className="flex-1 h-8 rounded-xl bg-slate-100 hover:bg-slate-200/80 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-[11.5px] font-bold inline-flex items-center justify-center gap-1 transition-all active:scale-95 cursor-pointer"
                      >
                        <Pencil className="w-3.5 h-3.5 text-teal-600 dark:text-teal-400" />
                        <span>ແກ້ໄຂ & ສິດ</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          setPinModalStaff(st);
                          setNewPinValue('');
                        }}
                        className="w-8 h-8 rounded-xl bg-slate-100 hover:bg-amber-50 dark:bg-slate-800 dark:hover:bg-amber-500/15 text-slate-500 hover:text-amber-600 flex items-center justify-center transition-colors cursor-pointer shrink-0"
                        title="ປ່ຽນລະຫັດ PIN"
                      >
                        <Key className="w-3.5 h-3.5" />
                      </button>

                      <button
                        type="button"
                        onClick={() => handleToggleStatus(st)}
                        className="w-8 h-8 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 text-slate-500 hover:text-slate-800 dark:hover:text-white flex items-center justify-center transition-colors cursor-pointer shrink-0"
                        title={isPaused ? 'ເປີດໃຊ້ງານຄືນ' : 'ພັກວຽກຊົ່ວຄາວ'}
                      >
                        {isPaused ? (
                          <PlayCircle className="w-4 h-4 text-emerald-500" />
                        ) : (
                          <PauseCircle className="w-4 h-4 text-amber-500" />
                        )}
                      </button>

                      <button
                        type="button"
                        onClick={() => handleDeleteStaff(st)}
                        className="w-8 h-8 rounded-xl bg-slate-100 hover:bg-rose-50 dark:bg-slate-800 dark:hover:bg-rose-500/15 text-slate-400 hover:text-rose-600 flex items-center justify-center transition-colors cursor-pointer shrink-0"
                        title="ລຶບພະນັກງານ"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </>
      )}

      {/* ══════════════════════════════════════════════════════════════════════
          TAB 2: STAFF PERFORMANCE LEADERBOARD
         ══════════════════════════════════════════════════════════════════════ */}
      {subTab === 'performance' && (
        <div className="space-y-3">
          {rankedPerformance.length === 0 ? (
            <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 py-12 text-center text-xs font-bold text-slate-400">
              ຍັງບໍ່ມີພະນັກງານໃນລະບົບ
            </div>
          ) : (
            <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 overflow-hidden divide-y divide-slate-100 dark:divide-slate-800">
              {rankedPerformance.map((st, idx) => {
                const m = staffMetrics.get(st.id);
                const sales = m?.totalSales || 0;
                const count = m?.orderCount || 0;
                const comm = m?.commissionEarned || 0;
                const sharePct = kpi.teamSales > 0 ? (sales / kpi.teamSales) * 100 : 0;
                const rankBadge =
                  idx === 0 && sales > 0
                    ? 'bg-amber-100 text-amber-700 dark:bg-amber-500/20 dark:text-amber-300'
                    : idx === 1 && sales > 0
                    ? 'bg-slate-200 text-slate-700 dark:bg-slate-700 dark:text-slate-200'
                    : idx === 2 && sales > 0
                    ? 'bg-orange-100 text-orange-700 dark:bg-orange-500/20 dark:text-orange-300'
                    : 'bg-slate-100 text-slate-500 dark:bg-slate-800 dark:text-slate-400';

                return (
                  <button
                    key={st.id}
                    type="button"
                    onClick={() => setPerfModalStaff(st)}
                    className="w-full text-left p-3.5 hover:bg-slate-50/90 dark:hover:bg-slate-800/50 transition-colors cursor-pointer space-y-2"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <span
                          className={`w-7 h-7 rounded-lg text-xs font-black flex items-center justify-center shrink-0 ${rankBadge}`}
                        >
                          #{idx + 1}
                        </span>
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5">
                            <span className="text-sm font-extrabold text-slate-900 dark:text-white truncate">
                              {st.name}
                            </span>
                            <span className="text-[10px] font-bold px-1.5 py-0.5 rounded-md bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400">
                              {STAFF_ROLE_META[st.role].shortLabel}
                            </span>
                          </div>
                          <span className="text-[11px] font-semibold text-slate-400">
                            {count} ອໍເດີ{comm > 0 ? ` · ຄອມ +${fmtKip(comm)} ₭` : ''}
                          </span>
                        </div>
                      </div>

                      <div className="text-right shrink-0 flex items-center gap-1.5">
                        <div>
                          <div className="text-sm font-black text-emerald-600 dark:text-emerald-400 tabular-nums">
                            {fmtKip(sales)} ₭
                          </div>
                          <div className="text-[10.5px] font-extrabold text-teal-600 dark:text-teal-400 tabular-nums">
                            {sharePct.toFixed(1)}%
                          </div>
                        </div>
                        <ChevronRight className="w-4 h-4 text-slate-300 dark:text-slate-600" />
                      </div>
                    </div>

                    <div className="w-full h-1.5 bg-slate-100 dark:bg-slate-800 rounded-full overflow-hidden">
                      <div
                        className="h-full bg-gradient-to-r from-teal-500 to-emerald-500 rounded-full transition-all duration-500"
                        style={{ width: `${Math.min(100, sharePct)}%` }}
                      />
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* ══════════════════════════════════════════════════════════════════════
          TAB 3: MONTHLY PAYROLL, ADVANCES & PAYMENT HISTORY
         ══════════════════════════════════════════════════════════════════════ */}
      {subTab === 'payroll' && (
        <div className="space-y-4">
          {/* Per-Staff Monthly Payroll Sheet */}
          {staffList.length === 0 ? (
            <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 py-10 text-center text-xs font-bold text-slate-400">
              ເພີ່ມພະນັກງານກ່ອນເພື່ອຈັດການເງິນເດືອນ
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {staffList.map((st) => {
                const m = staffMetrics.get(st.id);
                const remain = m?.netRemaining || 0;
                const isCleared = remain <= 0 && (m?.totalPaidOut || 0) > 0;

                return (
                  <div
                    key={st.id}
                    className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 p-3.5 space-y-3 shadow-2xs"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          <h4 className="text-sm font-extrabold text-slate-900 dark:text-white truncate">
                            {st.name}
                          </h4>
                          {isCleared && (
                            <span className="text-[10px] font-extrabold px-2 py-0.5 rounded-full bg-emerald-50 dark:bg-emerald-500/15 text-emerald-600 dark:text-emerald-300">
                              ✓ ຈ່າຍຄົບແລ້ວ
                            </span>
                          )}
                        </div>
                        {st.bankInfo && (
                          <button
                            type="button"
                            onClick={() => handleCopyBank(st)}
                            className="mt-0.5 inline-flex items-center gap-1 text-[11px] font-mono font-bold text-teal-600 dark:text-teal-400 hover:underline cursor-pointer"
                          >
                            <CreditCard className="w-3 h-3" />
                            <span className="truncate max-w-[180px]">{st.bankInfo}</span>
                            {copiedId === `bank-${st.id}` ? (
                              <Check className="w-3 h-3 text-emerald-500" />
                            ) : (
                              <Copy className="w-3 h-3 opacity-70" />
                            )}
                          </button>
                        )}
                      </div>

                      <div className="text-right shrink-0">
                        <span className="block text-[10px] font-bold text-slate-400">ຄ້າງຈ່າຍສຸດທິ</span>
                        <span
                          className={`text-base font-black tabular-nums ${
                            remain > 0
                              ? 'text-rose-600 dark:text-rose-400'
                              : 'text-emerald-600 dark:text-emerald-400'
                          }`}
                        >
                          {fmtKip(remain)} ₭
                        </span>
                      </div>
                    </div>

                    {/* Mini Breakdown Grid */}
                    <div className="grid grid-cols-4 gap-1 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-100 dark:border-slate-700/60 p-2 text-center text-[10.5px]">
                      <div>
                        <span className="block text-slate-400 font-medium">ເງິນເດືອນ</span>
                        <span className="block font-extrabold text-slate-800 dark:text-slate-100 tabular-nums mt-0.5">
                          {fmtKip(st.baseSalary)}
                        </span>
                      </div>
                      <div>
                        <span className="block text-slate-400 font-medium">ຄອມ/ໂບນັດ</span>
                        <span className="block font-extrabold text-emerald-600 dark:text-emerald-400 tabular-nums mt-0.5">
                          +{fmtKip((m?.commissionEarned || 0) + (m?.bonuses || 0))}
                        </span>
                      </div>
                      <div>
                        <span className="block text-slate-400 font-medium">ເບີກລ່ວງໜ້າ</span>
                        <span className="block font-extrabold text-amber-600 dark:text-amber-400 tabular-nums mt-0.5">
                          -{fmtKip(m?.advances || 0)}
                        </span>
                      </div>
                      <div>
                        <span className="block text-slate-400 font-medium">ຈ່າຍແລ້ວ</span>
                        <span className="block font-extrabold text-blue-600 dark:text-blue-400 tabular-nums mt-0.5">
                          {fmtKip(m?.salaryPaid || 0)}
                        </span>
                      </div>
                    </div>

                    {/* Quick Pay Actions */}
                    <div className="grid grid-cols-3 gap-1.5">
                      <button
                        type="button"
                        onClick={() => openPayModal(st, 'advance')}
                        className="h-8.5 rounded-xl bg-amber-50 hover:bg-amber-100 dark:bg-amber-500/15 dark:hover:bg-amber-500/25 text-amber-700 dark:text-amber-300 text-[11px] font-extrabold transition-all active:scale-95 cursor-pointer"
                      >
                        ເບີກລ່ວງໜ້າ
                      </button>
                      <button
                        type="button"
                        onClick={() => openPayModal(st, 'bonus')}
                        className="h-8.5 rounded-xl bg-slate-100 hover:bg-slate-200/80 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-[11px] font-extrabold transition-all active:scale-95 cursor-pointer"
                      >
                        ໂບນັດ / ຫັກ
                      </button>
                      <button
                        type="button"
                        onClick={() => openPayModal(st, 'salary', remain > 0 ? remain : st.baseSalary)}
                        className="h-8.5 rounded-xl bg-teal-600 hover:bg-teal-700 text-white text-[11px] font-extrabold transition-all active:scale-95 cursor-pointer"
                      >
                        ຈ່າຍເງິນເດືອນ
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {/* Payroll History Section */}
          <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 overflow-hidden">
            <div className="px-3.5 py-2.5 border-b border-slate-100 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 text-xs font-extrabold text-slate-800 dark:text-white">
                <History className="w-3.5 h-3.5 text-teal-600 dark:text-teal-400" />
                <span>ປະຫວັດຈ່າຍເງິນເດືອນ & ເບີກລ່ວງໜ້າ ({filteredPayrollHistory.length})</span>
              </span>

              <div className="flex items-center gap-1 overflow-x-auto no-scrollbar">
                {(
                  [
                    { id: 'all', label: 'ທັງໝົດ' },
                    { id: 'salary', label: 'ເງິນເດືອນ' },
                    { id: 'advance', label: 'ເບີກລ່ວງໜ້າ' },
                    { id: 'bonus', label: 'ໂບນັດ' },
                    { id: 'deduction', label: 'ຫັກເງິນ' },
                  ] as const
                ).map((tf) => (
                  <button
                    key={tf.id}
                    type="button"
                    onClick={() => setPayrollTypeFilter(tf.id)}
                    className={`h-6.5 px-2 rounded-lg text-[10.5px] font-bold transition-all cursor-pointer whitespace-nowrap ${
                      payrollTypeFilter === tf.id
                        ? 'bg-slate-900 dark:bg-teal-500 text-white'
                        : 'bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400'
                    }`}
                  >
                    {tf.label}
                  </button>
                ))}
              </div>
            </div>

            {filteredPayrollHistory.length === 0 ? (
              <div className="py-8 text-center text-xs font-semibold text-slate-400">
                ຍັງບໍ່ມີປະຫວັດການຈ່າຍເງິນໃນເດືອນນີ້
              </div>
            ) : (
              <div className="divide-y divide-slate-100 dark:divide-slate-800">
                {filteredPayrollHistory.map((rec) => {
                  const typeMeta: Record<PayrollRecordType, { label: string; cls: string }> = {
                    salary: {
                      label: 'ເງິນເດືອນ',
                      cls: 'bg-emerald-50 dark:bg-emerald-500/15 text-emerald-700 dark:text-emerald-300',
                    },
                    advance: {
                      label: 'ເບີກລ່ວງໜ້າ',
                      cls: 'bg-amber-50 dark:bg-amber-500/15 text-amber-700 dark:text-amber-300',
                    },
                    bonus: {
                      label: 'ໂບນັດ',
                      cls: 'bg-violet-50 dark:bg-violet-500/15 text-violet-700 dark:text-violet-300',
                    },
                    deduction: {
                      label: 'ຫັກເງິນ',
                      cls: 'bg-rose-50 dark:bg-rose-500/15 text-rose-700 dark:text-rose-300',
                    },
                  };
                  const tm = typeMeta[rec.type];
                  return (
                    <div key={rec.id} className="flex items-center justify-between gap-2.5 px-3.5 py-2.5">
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span className="text-xs font-extrabold text-slate-900 dark:text-white truncate">
                            {rec.staffName}
                          </span>
                          <span className={`text-[10px] font-bold px-1.5 py-0.5 rounded-md ${tm.cls}`}>
                            {tm.label}
                          </span>
                          {rec.recordedToCompanyCost && (
                            <span className="text-[9.5px] font-bold px-1.5 py-0.5 rounded-md bg-teal-50 dark:bg-teal-500/15 text-teal-700 dark:text-teal-300">
                              ✓ ຕົ້ນທຶນບໍລິສັດ
                            </span>
                          )}
                        </div>
                        <p className="text-[11px] text-slate-400 truncate mt-0.5">
                          {fmtShortDate(rec.createdAt)} · ເດືອນ {fmtMonthLao(rec.month)}
                          {rec.note ? ` · ${rec.note}` : ''}
                        </p>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        <span
                          className={`text-xs sm:text-sm font-black tabular-nums ${
                            rec.type === 'deduction'
                              ? 'text-slate-500 dark:text-slate-400'
                              : 'text-rose-600 dark:text-rose-400'
                          }`}
                        >
                          {rec.type === 'deduction' ? '' : '-'}{fmtKip(rec.amount)} ₭
                        </span>
                        <button
                          type="button"
                          onClick={() => handleDeletePayroll(rec)}
                          className="w-7 h-7 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-500/15 flex items-center justify-center transition-colors cursor-pointer"
                          title="ລຶບ"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {/* ══════════════════════════════════════════════════════════════════════
          MODAL 1: ADD / EDIT STAFF + GRANULAR PERMISSIONS
         ══════════════════════════════════════════════════════════════════════ */}
      {staffModalOpen && (
        <BaseModal
          isOpen
          onClose={() => !formSaving && setStaffModalOpen(false)}
          title={editingStaff ? `ແກ້ໄຂພະນັກງານ: ${editingStaff.name}` : 'ເພີ່ມພະນັກງານໃໝ່'}
          icon={
            <div className="w-9 h-9 rounded-xl bg-teal-50 dark:bg-teal-500/15 text-teal-600 dark:text-teal-400 flex items-center justify-center">
              <UserPlus className="w-4 h-4" />
            </div>
          }
          maxWidth="max-w-lg"
          maxHeight="max-h-[92dvh]"
          width="w-[95vw] sm:w-full"
          bodyClassName="p-4 sm:p-5 bg-white dark:bg-slate-900 space-y-4"
        >
          <form onSubmit={handleSubmitStaff} className="space-y-4">
            {formError && (
              <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-500/15 border border-rose-200 dark:border-rose-500/30 text-xs font-bold text-rose-600 dark:text-rose-300">
                {formError}
              </div>
            )}

            {/* Basic Identity & Login */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">
                  ຊື່ພະນັກງານ *
                </label>
                <input
                  type="text"
                  required
                  value={fName}
                  onChange={(e) => setFName(e.target.value)}
                  placeholder="ເຊັ່ນ: ນາງ ມະນີ"
                  className={fieldCls}
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">
                  ເບີໂທເຂົ້າລະບົບ *
                </label>
                <input
                  type="tel"
                  inputMode="tel"
                  required
                  value={fPhone}
                  onChange={(e) => setFPhone(e.target.value)}
                  placeholder="020 xxxx xxxx"
                  className={`${fieldCls} font-mono`}
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">
                  {editingStaff ? 'ຕັ້ງ PIN ໃໝ່ (ວ່າງໄວ້ຖ້າບໍ່ປ່ຽນ)' : 'ລະຫັດ PIN (4-6 ຕົວເລກ) *'}
                </label>
                <input
                  type="password"
                  inputMode="numeric"
                  maxLength={6}
                  required={!editingStaff}
                  value={fPin}
                  onChange={(e) => setFPin(e.target.value.replace(/\D/g, ''))}
                  placeholder="● ● ● ●"
                  className={`${fieldCls} font-mono tracking-widest`}
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">
                  ເລກບັນຊີທະນາຄານ (BCEL)
                </label>
                <input
                  type="text"
                  value={fBankInfo}
                  onChange={(e) => setFBankInfo(e.target.value)}
                  placeholder="ເລກບັນຊີສຳລັບໂອນເງິນເດືອນ"
                  className={fieldCls}
                />
              </div>
            </div>

            {/* Role Preset Selector */}
            <div>
              <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1.5">
                ຕຳແໜ່ງງານ (ກຳນົດສິດອັດຕະໂນມັດ)
              </label>
              <div className="grid grid-cols-3 gap-2">
                {(['sales', 'warehouse', 'manager'] as StaffRole[]).map((rk) => {
                  const active = fRole === rk;
                  return (
                    <button
                      key={rk}
                      type="button"
                      onClick={() => handleRoleChange(rk)}
                      className={`p-2.5 rounded-xl border text-center transition-all cursor-pointer ${
                        active
                          ? 'bg-teal-50 dark:bg-teal-500/20 border-teal-500 text-teal-700 dark:text-teal-300 font-extrabold shadow-2xs'
                          : 'bg-slate-50 dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 font-bold'
                      }`}
                    >
                      <span className="block text-xs">{STAFF_ROLE_META[rk].shortLabel}</span>
                    </button>
                  );
                })}
              </div>
              <p className="text-[11px] text-slate-400 mt-1">{STAFF_ROLE_META[fRole].desc}</p>
            </div>

            {/* Salary & Commission */}
            <div className="grid grid-cols-3 gap-2">
              <div>
                <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                  ເງິນເດືອນ (₭)
                </label>
                <input
                  type="text"
                  inputMode="numeric"
                  value={fBaseSalary ? Number(fBaseSalary.replace(/,/g, '')).toLocaleString('en-US') : ''}
                  onChange={(e) => setFBaseSalary(e.target.value.replace(/\D/g, ''))}
                  placeholder="0"
                  className={`${fieldCls} text-right tabular-nums px-2.5`}
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                  ຄອມ/ບິນ (₭)
                </label>
                <input
                  type="text"
                  inputMode="numeric"
                  value={fCommPerOrder ? Number(fCommPerOrder.replace(/,/g, '')).toLocaleString('en-US') : ''}
                  onChange={(e) => setFCommPerOrder(e.target.value.replace(/\D/g, ''))}
                  placeholder="0"
                  className={`${fieldCls} text-right tabular-nums px-2.5`}
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                  ຄອມ (%)
                </label>
                <input
                  type="number"
                  min={0}
                  max={100}
                  step="0.5"
                  value={fCommPercent}
                  onChange={(e) => setFCommPercent(e.target.value)}
                  placeholder="0"
                  className={`${fieldCls} text-right tabular-nums px-2.5`}
                />
              </div>
            </div>

            {/* Granular Permission Switches */}
            <div className="rounded-2xl bg-slate-50/90 dark:bg-slate-800/50 border border-slate-200/80 dark:border-slate-700/70 p-3 space-y-2">
              <div className="flex items-center gap-1.5 text-xs font-extrabold text-slate-700 dark:text-slate-200 pb-1 border-b border-slate-200/70 dark:border-slate-700">
                <Shield className="w-3.5 h-3.5 text-teal-600 dark:text-teal-400" />
                <span>ກຳນົດສິດການເຂົ້າເຖິງລະບົບ</span>
              </div>

              {PERMISSION_ITEMS.map((perm) => {
                const checked = Boolean(fPermissions[perm.key]);
                return (
                  <div
                    key={perm.key}
                    onClick={() =>
                      setFPermissions((prev) => ({ ...prev, [perm.key]: !prev[perm.key] }))
                    }
                    className="flex items-center justify-between gap-3 py-1.5 cursor-pointer select-none"
                  >
                    <div className="min-w-0">
                      <p className="text-xs font-bold text-slate-800 dark:text-slate-100">
                        {perm.label}
                      </p>
                      <p className="text-[10.5px] text-slate-400 truncate">{perm.desc}</p>
                    </div>
                    <button
                      type="button"
                      className={`relative w-10 h-5.5 rounded-full transition-colors shrink-0 ${
                        checked ? 'bg-teal-600' : 'bg-slate-300 dark:bg-slate-700'
                      }`}
                    >
                      <span
                        className={`absolute top-0.5 left-0.5 w-4.5 h-4.5 bg-white rounded-full shadow-xs transition-transform ${
                          checked ? 'translate-x-4.5' : 'translate-x-0'
                        }`}
                      />
                    </button>
                  </div>
                );
              })}
            </div>

            {/* Submit Buttons */}
            <div className="flex gap-2 pt-1">
              <button
                type="button"
                onClick={() => setStaffModalOpen(false)}
                disabled={formSaving}
                className="flex-1 h-11 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 text-xs font-extrabold cursor-pointer"
              >
                ຍົກເລີກ
              </button>
              <button
                type="submit"
                disabled={formSaving}
                className="flex-[1.5] h-11 rounded-xl bg-teal-600 hover:bg-teal-700 text-white text-xs font-extrabold inline-flex items-center justify-center gap-1.5 shadow-sm cursor-pointer disabled:opacity-50"
              >
                {formSaving ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Check className="w-4 h-4 stroke-[2.6]" />
                )}
                <span>{editingStaff ? 'ບັນທຶກການແກ້ໄຂ' : 'ສ້າງບັນຊີພະນັກງານ'}</span>
              </button>
            </div>
          </form>
        </BaseModal>
      )}

      {/* ══════════════════════════════════════════════════════════════════════
          MODAL 2: RESET STAFF PIN
         ══════════════════════════════════════════════════════════════════════ */}
      {pinModalStaff && (
        <BaseModal
          isOpen
          onClose={() => !pinSaving && setPinModalStaff(null)}
          title={`ປ່ຽນ PIN: ${pinModalStaff.name}`}
          icon={
            <div className="w-9 h-9 rounded-xl bg-amber-50 dark:bg-amber-500/15 text-amber-600 dark:text-amber-400 flex items-center justify-center">
              <Key className="w-4 h-4" />
            </div>
          }
          maxWidth="max-w-sm"
          width="w-[92vw] sm:w-full"
          bodyClassName="p-5 bg-white dark:bg-slate-900"
        >
          <form onSubmit={handleResetPinSubmit} className="space-y-4">
            <div>
              <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1.5">
                ລະຫັດ PIN ໃໝ່ (4-6 ຕົວເລກ)
              </label>
              <input
                type="password"
                inputMode="numeric"
                maxLength={6}
                autoFocus
                required
                value={newPinValue}
                onChange={(e) => setNewPinValue(e.target.value.replace(/\D/g, ''))}
                placeholder="● ● ● ●"
                className="w-full h-12 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-center text-2xl font-mono font-bold tracking-[0.4em] text-slate-900 dark:text-white outline-none focus:border-teal-500"
              />
            </div>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setPinModalStaff(null)}
                className="flex-1 h-10 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 text-xs font-bold cursor-pointer"
              >
                ຍົກເລີກ
              </button>
              <button
                type="submit"
                disabled={pinSaving || newPinValue.length < 4}
                className="flex-1 h-10 rounded-xl bg-teal-600 hover:bg-teal-700 text-white text-xs font-extrabold cursor-pointer disabled:opacity-40"
              >
                {pinSaving ? 'ກຳລັງບັນທຶກ...' : 'ຢືນຢັນປ່ຽນ PIN'}
              </button>
            </div>
          </form>
        </BaseModal>
      )}

      {/* ══════════════════════════════════════════════════════════════════════
          MODAL 3: PAY SALARY / ADVANCE / BONUS / DEDUCTION
         ══════════════════════════════════════════════════════════════════════ */}
      {payModal && (
        <BaseModal
          isOpen
          onClose={() => !paySaving && setPayModal(null)}
          title={
            <div className="min-w-0">
              <h3 className="text-[15px] font-extrabold text-slate-900 dark:text-white truncate">
                ບັນທຶກການເງິນ: {payModal.staff.name}
              </h3>
              <p className="text-[11px] text-slate-400 font-semibold">
                ເດືອນ {fmtMonthLao(payMonth)}
              </p>
            </div>
          }
          icon={
            <div className="w-9 h-9 rounded-xl bg-teal-50 dark:bg-teal-500/15 text-teal-600 dark:text-teal-400 flex items-center justify-center">
              <Banknote className="w-4 h-4" />
            </div>
          }
          maxWidth="max-w-sm"
          width="w-[94vw] sm:w-full"
          bodyClassName="p-4 sm:p-5 bg-white dark:bg-slate-900"
        >
          <form onSubmit={handleSubmitPayroll} className="space-y-3.5">
            {/* Type Switcher */}
            <div className="grid grid-cols-4 gap-1 bg-slate-100 dark:bg-slate-800 p-1 rounded-xl">
              {(
                [
                  { id: 'salary', label: 'ເງິນເດືອນ' },
                  { id: 'advance', label: 'ລ່ວງໜ້າ' },
                  { id: 'bonus', label: 'ໂບນັດ' },
                  { id: 'deduction', label: 'ຫັກເງິນ' },
                ] as const
              ).map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => {
                    setPayModal({ ...payModal, type: t.id });
                    setPayRecordExpense(t.id !== 'deduction');
                  }}
                  className={`h-8 rounded-lg text-[11px] font-extrabold transition-all cursor-pointer ${
                    payModal.type === t.id
                      ? 'bg-white dark:bg-slate-700 text-teal-600 dark:text-teal-300 shadow-xs'
                      : 'text-slate-500 dark:text-slate-400'
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>

            {/* Amount */}
            <div>
              <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">
                ຈຳນວນເງິນ (₭)
              </label>
              <input
                type="text"
                inputMode="numeric"
                autoFocus
                required
                value={payAmount ? Number(payAmount.replace(/,/g, '')).toLocaleString('en-US') : ''}
                onChange={(e) => setPayAmount(e.target.value.replace(/\D/g, ''))}
                placeholder="0"
                className="w-full h-12 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 px-4 text-center text-2xl font-black tabular-nums text-slate-900 dark:text-white outline-none focus:border-teal-500"
              />
              {/* Quick Chips */}
              <div className="grid grid-cols-4 gap-1.5 mt-2">
                {[100000, 300000, 500000, 1000000].map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => setPayAmount(String(preset))}
                    className="h-7 rounded-lg bg-slate-100 hover:bg-teal-50 dark:bg-slate-800 dark:hover:bg-teal-500/20 text-[10.5px] font-bold text-slate-600 dark:text-slate-300 hover:text-teal-700 cursor-pointer tabular-nums"
                  >
                    {preset >= 1000000 ? '1M' : `${preset / 1000}K`}
                  </button>
                ))}
              </div>
            </div>

            {/* Month + Note */}
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-[11px] font-bold text-slate-500 mb-1">ປະຈຳເດືອນ</label>
                <input
                  type="month"
                  value={payMonth}
                  onChange={(e) => setPayMonth(e.target.value)}
                  className={fieldCls}
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-slate-500 mb-1">ໝາຍເຫດ</label>
                <input
                  type="text"
                  value={payNote}
                  onChange={(e) => setPayNote(e.target.value)}
                  placeholder="ເຊັ່ນ: ໂອນ BCEL..."
                  className={fieldCls}
                />
              </div>
            </div>

            {/* Auto-record into Company Cost checkbox */}
            {payModal.type !== 'deduction' && (
              <label className="flex items-center gap-2.5 p-3 rounded-xl bg-teal-50/80 dark:bg-teal-500/10 border border-teal-200/70 dark:border-teal-500/25 cursor-pointer">
                <input
                  type="checkbox"
                  checked={payRecordExpense}
                  onChange={(e) => setPayRecordExpense(e.target.checked)}
                  className="w-4 h-4 accent-teal-600 rounded"
                />
                <span className="text-xs font-bold text-teal-800 dark:text-teal-200 leading-snug">
                  ຕັດເຂົ້າຕົ້ນທຶນບໍລິສັດ & ກະເປົາຫຼັກອັດຕະໂນມັດ
                </span>
              </label>
            )}

            <div className="flex gap-2 pt-1">
              <button
                type="button"
                onClick={() => setPayModal(null)}
                className="flex-1 h-10 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 text-xs font-bold cursor-pointer"
              >
                ຍົກເລີກ
              </button>
              <button
                type="submit"
                disabled={paySaving || !payAmount}
                className="flex-[1.4] h-10 rounded-xl bg-teal-600 hover:bg-teal-700 text-white text-xs font-extrabold cursor-pointer disabled:opacity-40"
              >
                {paySaving ? 'ກຳລັງບັນທຶກ...' : 'ຢືນຢັນບັນທຶກ'}
              </button>
            </div>
          </form>
        </BaseModal>
      )}

      {/* ══════════════════════════════════════════════════════════════════════
          MODAL 4: STAFF PERFORMANCE ORDERS DRILL-DOWN
         ══════════════════════════════════════════════════════════════════════ */}
      {perfModalStaff && (() => {
        const m = staffMetrics.get(perfModalStaff.id);
        const stOrders = m?.orders || [];
        return (
          <BaseModal
            isOpen
            onClose={() => setPerfModalStaff(null)}
            title={
              <div className="min-w-0">
                <h3 className="text-[15px] font-extrabold text-slate-900 dark:text-white truncate">
                  ຜົນງານ: {perfModalStaff.name}
                </h3>
                <p className="text-[11px] text-slate-400 font-semibold">
                  {fmtMonthLao(selectedMonth)} · {stOrders.length} ອໍເດີ · {fmtKip(m?.totalSales || 0)} ₭
                </p>
              </div>
            }
            icon={
              <div className="w-9 h-9 rounded-xl bg-teal-50 dark:bg-teal-500/15 text-teal-600 dark:text-teal-400 flex items-center justify-center">
                <Award className="w-4 h-4" />
              </div>
            }
            maxWidth="max-w-lg"
            maxHeight="max-h-[88dvh]"
            width="w-[94vw] sm:w-full"
            bodyClassName="p-3.5 sm:p-4 bg-slate-50 dark:bg-slate-950"
          >
            {stOrders.length === 0 ? (
              <div className="py-10 text-center text-xs font-bold text-slate-400">
                ຍັງບໍ່ມີອໍເດີທີ່ພະນັກງານນີ້ບັນທຶກໃນຊ່ວງເວລານີ້
              </div>
            ) : (
              <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 divide-y divide-slate-100 dark:divide-slate-800 overflow-hidden">
                {stOrders.map((o: any) => {
                  const nums = computeOrderNumbers(o);
                  const itemsText = Array.isArray(o.items)
                    ? o.items.map((it: any) => `${it.name} x${it.qty || 1}`).join(', ')
                    : '';
                  return (
                    <div
                      key={o.id}
                      onClick={() => {
                        if (onEditOrder) {
                          setPerfModalStaff(null);
                          onEditOrder(o.id);
                        }
                      }}
                      className={`flex items-center justify-between gap-2.5 px-3.5 py-2.5 ${
                        onEditOrder ? 'hover:bg-slate-50 dark:hover:bg-slate-800/60 cursor-pointer' : ''
                      }`}
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5">
                          <span className="text-xs font-extrabold text-slate-900 dark:text-white truncate">
                            {o.customer_name || 'ລູກຄ້າທົ່ວໄປ'}
                          </span>
                          {o.status && (
                            <span className="text-[10px] font-bold px-1.5 py-0.5 rounded-md bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-300 shrink-0">
                              {o.status}
                            </span>
                          )}
                        </div>
                        <p className="text-[11px] text-slate-400 truncate mt-0.5">
                          {fmtShortDate(o.created_at || o.order_date)} · {itemsText || `#${String(o.id).slice(-6)}`}
                        </p>
                      </div>
                      <span className="text-xs font-black text-emerald-600 dark:text-emerald-400 tabular-nums shrink-0">
                        {fmtKip(nums.sales)} ₭
                      </span>
                    </div>
                  );
                })}
              </div>
            )}
          </BaseModal>
        );
      })()}
    </div>
  );
}
