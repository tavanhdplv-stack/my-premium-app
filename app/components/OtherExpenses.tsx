'use client';

import type { Wallet } from '../types';
import React, { useState, useEffect, useMemo } from 'react';
import { supabase } from '@/app/lib/supabase';
import { fetchAllTransactions, fetchAllWallets, invalidateOrderFetchCache } from '@/app/lib/orderFetch';
import { getCurrentShopSlug, filterWalletsForCurrentShop, filterTransactionsForCurrentShop, safeInsertWithShop, stripShopMarker } from '@/app/lib/shopFilter';
import { BaseModal } from './BaseModal';
import {
  BanknotesIcon,
  CreditCardIcon,
  PlusCircleIcon,
  ArrowTrendingDownIcon,
  CalendarDaysIcon,
  ClockIcon,
  TrashIcon,
  PencilSquareIcon,
  MagnifyingGlassIcon,
  XMarkIcon,
  TagIcon,
  SparklesIcon,
  CheckCircleIcon,
  Cog6ToothIcon,
  PlusIcon,
  ArrowUpIcon,
  ArrowDownIcon,
  ArrowPathIcon,
} from '@heroicons/react/24/outline';

interface ExpenseTransaction {
  id: string;
  note: string;
  amount: number;
  wallet_id: string;
  date: string;
  type: string;
}

export interface ExpensePreset {
  id: string;
  label: string;
  icon: string;
  name: string;
  defaultAmount?: number;
}

const DEFAULT_PRESETS: ExpensePreset[] = [
  { id: 'preset_1', label: 'ຄ່າກ່ອງ / ຖົງ', icon: '📦', name: 'ຄ່າກ່ອງ / ຖົງພັດສະດຸ' },
  { id: 'preset_2', label: 'ຍິງແອດ ໂຄສະນາ', icon: '📢', name: 'ຄ່າຍິງແອດ ໂຄສະນາ' },
  { id: 'preset_3', label: 'ຄ່າສົ່ງເຄື່ອງ', icon: '🚚', name: 'ຄ່າສົ່ງເຄື່ອງ / ຂົນສົ່ງ' },
  { id: 'preset_4', label: 'ຄ່ານ້ຳ / ອາຫານ', icon: '☕', name: 'ຄ່ານ້ຳ / ອາຫານ' },
  { id: 'preset_5', label: 'ຄ່າໄຟ / ນ້ຳປະປາ', icon: '⚡', name: 'ຄ່າໄຟ / ນ້ຳປະປາ' },
  { id: 'preset_6', label: 'ຄ່າເຊົ່າຮ້ານ', icon: '🏢', name: 'ຄ່າເຊົ່າສະຖານທີ່' },
];

const SUGGESTED_EMOJIS = [
  '📦', '📢', '🚚', '☕', '⚡', '🏢', '⛽', '🛠️', 
  '📱', '🍔', '🎁', '🧾', '💸', '🏷️', '🚗', '🛒', 
  '🛵', '💊', '💡', '📄', '🖨️', '🧹', '🎨', '✈️'
];

const QUICK_AMOUNTS = [
  { label: '+10,000', value: 10000 },
  { label: '+50,000', value: 50000 },
  { label: '+100,000', value: 100000 },
  { label: '+500,000', value: 500000 },
];

function fmtNum(n: number) {
  return (n || 0).toLocaleString('en-US');
}

export default function OtherExpenses({ onSaved, isActive = true }: { onSaved?: () => void; isActive?: boolean }) {
  const [wallets, setWallets] = useState<Wallet[]>([]);
  
  // Main form states
  const [name, setName] = useState('');
  const [amount, setAmount] = useState('');
  const [wallet_id, setWalletId] = useState('');
  const [loading, setLoading] = useState(false);
  
  // History Modal & Search
  const [showHistory, setShowHistory] = useState(false);
  const [history, setHistory] = useState<ExpenseTransaction[]>([]);
  const [historyLoading, setHistoryLoading] = useState(true);
  const [historyError, setHistoryError] = useState<string | null>(null);
  const [historySearch, setHistorySearch] = useState('');

  // Edit Expense Dialog
  const [editingExpense, setEditingExpense] = useState<ExpenseTransaction | null>(null);
  const [editName, setEditName] = useState('');
  const [editAmount, setEditAmount] = useState('');
  const [editWallet, setEditWallet] = useState('');
  const [editDate, setEditDate] = useState('');
  const [editLoading, setEditLoading] = useState(false);

  // Delete Confirm Modal
  const [deleteConfirmId, setDeleteConfirmId] = useState<string | null>(null);
  const [deleteLoading, setDeleteLoading] = useState(false);

  // Quick Presets State
  const [presets, setPresets] = useState<ExpensePreset[]>(DEFAULT_PRESETS);
  const [showPresetsModal, setShowPresetsModal] = useState(false);
  const [showPresetForm, setShowPresetForm] = useState(false);
  const [editingPreset, setEditingPreset] = useState<ExpensePreset | null>(null);
  const [presetForm, setPresetForm] = useState({
    icon: '📦',
    label: '',
    name: '',
    defaultAmount: '',
  });
  const [presetDeleteConfirmId, setPresetDeleteConfirmId] = useState<string | null>(null);
  
  // Toast notification
  const [toast, setToast] = useState<{ msg: string; type: 'success' | 'error' } | null>(null);

  const fetchWallets = async (cacheTtlMs = 0) => {
    const { data } = await fetchAllWallets(cacheTtlMs > 0 ? { cacheTtlMs } : {});
    if (data) {
      const filtered = filterWalletsForCurrentShop(data);
      const w: Wallet[] = filtered.map((d: any) => ({
        id: d.id,
        name: d.name,
        type: d.type
      }));
      setWallets(w);
      if (w.length > 0) {
        const comp = w.find((x: any) => x.type === 'W-COMP');
        const defaultId = comp ? comp.id : w[0].id;
        setWalletId((prev) => (prev && w.some((x) => x.id === prev) ? prev : defaultId));
      }
      return w;
    }
    return [];
  };

  const fetchHistory = async (shopWallets?: Wallet[], cacheTtlMs = 0) => {
    setHistoryError(null);
    try {
      const opts = cacheTtlMs > 0 ? { cacheTtlMs } : {};
      const { data, error } = await fetchAllTransactions(opts);
      if (error) throw error;
      if (data) {
        let validWalletIds: Set<string>;
        if (shopWallets) {
          validWalletIds = new Set(shopWallets.map(w => w.id));
        } else {
          const { data: wData } = await fetchAllWallets(opts);
          const fw = filterWalletsForCurrentShop(wData || []);
          validWalletIds = new Set(fw.map(w => w.id));
        }
        const filteredTx = filterTransactionsForCurrentShop(data, validWalletIds);
        const h: ExpenseTransaction[] = [];
        filteredTx.forEach((d: any) => {
          const noteText = d.notes || d.note || '';
          const noteLower = noteText.toLowerCase();
          const isWithdrawal = noteLower.includes('ປັນຜົນ') || noteLower.includes('ปันผล') || noteLower.includes('ຖອນ') || noteLower.includes('ถอน') || noteLower.includes('เบิก') || noteLower.includes('หุ้นส่วน') || noteLower.includes('ຮຸ້ນສ່ວນ');
          const isStockPurchase = noteText.includes('#STOCK#') || noteText.startsWith('ຊື້ສິນຄ້າເຂົ້າສາງ');
          
          if (d.type === 'expense' && !noteText.startsWith('Order #') && !isWithdrawal && !isStockPurchase) {
            h.push({
              id: d.id,
              note: noteText,
              amount: Number(d.amount) || 0,
              wallet_id: d.wallet_id,
              date: d.date,
              type: d.type
            });
          }
        });
        setHistory(h);
      }
    } catch (err: any) {
      setHistoryError('ບໍ່ສາມາດໂຫຼດຂໍ້ມູນໄດ້: ' + err.message);
    } finally {
      setHistoryLoading(false);
    }
  };

  const loadPresets = async () => {
    const shopSlug = (getCurrentShopSlug() || 'namfon').toLowerCase();
    const localKey = `expense_presets_${shopSlug}`;
    
    // 1. Try local storage
    try {
      const cached = localStorage.getItem(localKey);
      if (cached) {
        const parsed = JSON.parse(cached);
        if (Array.isArray(parsed) && parsed.length > 0) {
          setPresets(parsed);
        }
      }
    } catch (e) {}

    // 2. Fetch from Supabase notes for cloud sync
    try {
      const noteKey = shopSlug === 'namfon' ? '___EXPENSE_PRESETS___' : `___EXPENSE_PRESETS_${shopSlug}___`;
      const { data } = await supabase.from('notes').select('content').eq('title', noteKey).maybeSingle();
      if (data?.content) {
        const parsed = JSON.parse(data.content);
        if (Array.isArray(parsed) && parsed.length > 0) {
          setPresets(parsed);
          try { localStorage.setItem(localKey, JSON.stringify(parsed)); } catch (e) {}
        }
      }
    } catch (e) {
      console.error('Error loading expense presets:', e);
    }
  };

  const savePresets = async (newPresets: ExpensePreset[]) => {
    setPresets(newPresets);
    const shopSlug = (getCurrentShopSlug() || 'namfon').toLowerCase();
    const localKey = `expense_presets_${shopSlug}`;
    try {
      localStorage.setItem(localKey, JSON.stringify(newPresets));
    } catch (e) {}

    try {
      const noteKey = shopSlug === 'namfon' ? '___EXPENSE_PRESETS___' : `___EXPENSE_PRESETS_${shopSlug}___`;
      const { data: ex } = await supabase.from('notes').select('id').eq('title', noteKey).maybeSingle();
      if (ex) {
        await supabase.from('notes').update({ content: JSON.stringify(newPresets) }).eq('id', ex.id);
      } else {
        await supabase.from('notes').insert([{ title: noteKey, content: JSON.stringify(newPresets) }]);
      }
    } catch (e) {
      console.error('Error saving presets to Supabase:', e);
    }
  };

  const handleOpenAddPreset = () => {
    setEditingPreset(null);
    setPresetForm({ icon: '📦', label: '', name: '', defaultAmount: '' });
    setShowPresetForm(true);
  };

  const handleOpenEditPreset = (p: ExpensePreset) => {
    setEditingPreset(p);
    setPresetForm({
      icon: p.icon || '📦',
      label: p.label || '',
      name: p.name || '',
      defaultAmount: p.defaultAmount ? String(p.defaultAmount) : '',
    });
    setShowPresetForm(true);
  };

  const handleSavePreset = (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!presetForm.label.trim()) {
      showToast('ກະລຸນາໃສ່ຊື່ລາຍການດ່ວນ', 'error');
      return;
    }
    const cleanLabel = presetForm.label.trim();
    const cleanName = presetForm.name.trim() || cleanLabel;
    const cleanIcon = presetForm.icon.trim() || '🏷️';
    const cleanAmt = presetForm.defaultAmount ? Number(presetForm.defaultAmount.replace(/,/g, '')) : undefined;

    let updated: ExpensePreset[];
    if (editingPreset) {
      updated = presets.map(p =>
        p.id === editingPreset.id
          ? {
              ...p,
              icon: cleanIcon,
              label: cleanLabel,
              name: cleanName,
              defaultAmount: cleanAmt && cleanAmt > 0 ? cleanAmt : undefined,
            }
          : p
      );
      showToast('ແກ້ໄຂລາຍການດ່ວນສຳເລັດ! ✅', 'success');
    } else {
      const newPreset: ExpensePreset = {
        id: 'p_' + Date.now(),
        icon: cleanIcon,
        label: cleanLabel,
        name: cleanName,
        defaultAmount: cleanAmt && cleanAmt > 0 ? cleanAmt : undefined,
      };
      updated = [...presets, newPreset];
      showToast('ເພີ່ມລາຍການດ່ວນໃໝ່ສຳເລັດ! ✅', 'success');
    }

    savePresets(updated);
    setShowPresetForm(false);
    setEditingPreset(null);
    setPresetForm({ icon: '📦', label: '', name: '', defaultAmount: '' });
  };

  const handleDeletePreset = (id: string) => {
    const updated = presets.filter(p => p.id !== id);
    savePresets(updated);
    setPresetDeleteConfirmId(null);
    showToast('ລຶບລາຍການດ່ວນສຳເລັດ! 🗑️', 'success');
  };

  const handleMovePreset = (index: number, direction: 'up' | 'down') => {
    const targetIndex = direction === 'up' ? index - 1 : index + 1;
    if (targetIndex < 0 || targetIndex >= presets.length) return;
    const newArr = [...presets];
    const [moved] = newArr.splice(index, 1);
    newArr.splice(targetIndex, 0, moved);
    savePresets(newArr);
  };

  const handleResetPresets = () => {
    if (confirm('ທ່ານຕ້ອງການຄືນຄ່າລາຍການດ່ວນທັງໝົດເປັນຄ່າເລີ່ມຕົ້ນແທ້ຫຼືບໍ່?')) {
      savePresets(DEFAULT_PRESETS);
      setShowPresetForm(false);
      setEditingPreset(null);
      showToast('ຄືນຄ່າເລີ່ມຕົ້ນສຳເລັດແລ້ວ! 🔄', 'success');
    }
  };

  useEffect(() => {
    if (!isActive) return;
    fetchWallets(12_000).then(w => fetchHistory(w, 12_000));
    loadPresets();

    const channel = supabase.channel('other_expenses_channel')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'wallets' }, () => { invalidateOrderFetchCache('wallets'); fetchWallets(0); })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'transactions' }, () => { invalidateOrderFetchCache('transactions'); fetchHistory(undefined, 0); })
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isActive]);

  const showToast = (msg: string, type: 'success' | 'error') => {
    setToast({ msg, type });
    setTimeout(() => setToast(null), 3000);
  };

  const handleSave = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!name.trim()) {
      showToast('ກະລຸນາປ້ອນຊື່ລາຍຈ່າຍ', 'error');
      return;
    }
    const cleanAmount = Number(amount.replace(/,/g, ''));
    if (!cleanAmount || cleanAmount <= 0) {
      showToast('ກະລຸນາປ້ອນຈຳນວນເງິນໃຫ້ຖືກຕ້ອງ', 'error');
      return;
    }
    if (!wallet_id) {
      showToast('ກະລຸນາເລືອກກະເປົາເງິນ', 'error');
      return;
    }

    setLoading(true);
    try {
      const currentShop = getCurrentShopSlug();
      const { error } = await safeInsertWithShop(supabase, 'transactions', {
        type: 'expense',
        notes: `${name.trim()} [SHOP:${currentShop}]`,
        amount: cleanAmount,
        wallet_id: wallet_id,
        date: new Date().toISOString(),
        shop_id: currentShop,
      });
      if (error) throw error;
      setName('');
      setAmount('');
      fetchHistory();
      if (onSaved) onSaved();
      showToast('ບັນທຶກລາຍຈ່າຍສຳເລັດແລ້ວ! ✅', 'success');
    } catch (error: any) {
      console.error(error);
      showToast('ບັນທຶກບໍ່ສຳເລັດ: ' + error.message, 'error');
    } finally {
      setLoading(false);
    }
  };

  const addQuickAmount = (val: number) => {
    const cur = Number(amount.replace(/,/g, '')) || 0;
    setAmount(String(cur + val));
  };

  const handleEditOpen = (item: ExpenseTransaction) => {
    setEditingExpense(item);
    setEditName(stripShopMarker(item.note));
    setEditAmount(String(item.amount));
    setEditWallet(item.wallet_id);
    try {
      const d = new Date(item.date);
      const pad = (n: number) => String(n).padStart(2, '0');
      const formatted = `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
      setEditDate(formatted);
    } catch {
      setEditDate('');
    }
  };

  const handleEditSave = async () => {
    if (!editingExpense) return;
    const cleanNoteText = stripShopMarker(editName).trim();
    if (!cleanNoteText || !editAmount || !editWallet || !editDate) {
      showToast('ກະລຸນາປ້ອນຂໍ້ມູນໃຫ້ຄົບຖ້ວນ', 'error');
      return;
    }
    setEditLoading(true);
    try {
      const currentShop = getCurrentShopSlug();
      const notesWithShop =
        currentShop === 'namfon' ? cleanNoteText : `${cleanNoteText} [SHOP:${currentShop}]`;
      const { error } = await supabase.from('transactions').update({
        notes: notesWithShop,
        amount: Number(editAmount.replace(/,/g, '')),
        wallet_id: editWallet,
        date: new Date(editDate).toISOString()
      }).eq('id', editingExpense.id);
      
      if (error) throw error;
      
      setEditingExpense(null);
      fetchHistory();
      showToast('ແກ້ໄຂລາຍການສຳເລັດແລ້ວ ✅', 'success');
      if (onSaved) onSaved();
    } catch (e: any) {
      console.error(e);
      showToast('ເກີດຂໍ້ຜິດພາດ: ' + e.message, 'error');
    } finally {
      setEditLoading(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteConfirmId) return;
    setDeleteLoading(true);
    try {
      const { error } = await supabase.from('transactions').delete().eq('id', deleteConfirmId);
      if (error) throw error;
      setDeleteConfirmId(null);
      fetchHistory();
      showToast('ລຶບລາຍການສຳເລັດແລ້ວ 🗑️', 'success');
      if (onSaved) onSaved();
    } catch (e: any) {
      console.error(e);
      showToast('ບໍ່ສາມາດລຶບໄດ້: ' + e.message, 'error');
    } finally {
      setDeleteLoading(false);
    }
  };

  // Stats calculation
  const stats = useMemo(() => {
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const firstDayOfMonth = new Date(today.getFullYear(), today.getMonth(), 1);

    let todayTotal = 0;
    let todayCount = 0;
    let monthTotal = 0;
    let monthCount = 0;
    let allTotal = 0;

    history.forEach(item => {
      const d = new Date(item.date);
      if (d >= today) {
        todayTotal += item.amount;
        todayCount++;
      }
      if (d >= firstDayOfMonth) {
        monthTotal += item.amount;
        monthCount++;
      }
      allTotal += item.amount;
    });

    return { todayTotal, todayCount, monthTotal, monthCount, allTotal, totalCount: history.length };
  }, [history]);

  // Filtered history in modal
  const filteredHistory = useMemo(() => {
    if (!historySearch.trim()) return history;
    const q = historySearch.toLowerCase();
    return history.filter(h => h.note.toLowerCase().includes(q) || String(h.amount).includes(q));
  }, [history, historySearch]);

  // Clean styles
  const inputContainerClass = "w-full rounded-2xl bg-slate-50 dark:bg-slate-800/80 border border-slate-200/90 dark:border-slate-700/80 focus-within:border-rose-500 focus-within:ring-2 focus-within:ring-rose-500/20 transition-all shadow-sm";
  const labelClass = "block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1.5 flex items-center gap-1.5";

  return (
    <div className="space-y-5 pb-8 max-w-5xl mx-auto px-1 sm:px-0">
      
      {/* Toast Notification */}
      {toast && (
        <div className="fixed top-5 right-5 z-50 animate-bounce">
          <div className={`px-4 py-2.5 rounded-2xl text-sm font-bold text-white shadow-xl flex items-center gap-2 ${
            toast.type === 'error' ? 'bg-rose-500 shadow-rose-500/30' : 'bg-emerald-500 shadow-emerald-500/30'
          }`}>
            <span>{toast.msg}</span>
          </div>
        </div>
      )}

      {/* ── MAIN ENTRY CARD ── */}
      <div className="bg-white dark:bg-slate-900 rounded-[28px] p-4 sm:p-7 border border-slate-200/80 dark:border-slate-800 shadow-sm relative overflow-hidden">
        
        {/* Decorative subtle ambient glow */}
        <div className="absolute top-0 right-0 w-64 h-64 bg-gradient-to-br from-rose-500/10 to-orange-500/5 blur-3xl pointer-events-none rounded-full -mr-20 -mt-20" />

        {/* Header Bar */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-5 border-b border-slate-100 dark:border-slate-800/80">
          <div className="flex items-center gap-3.5">
            <div className="w-12 h-12 rounded-2xl bg-gradient-to-br from-rose-500 via-rose-600 to-orange-500 flex items-center justify-center shadow-lg shadow-rose-500/25 text-white shrink-0">
              <ArrowTrendingDownIcon className="w-6 h-6 stroke-[2.5]" />
            </div>
            <div>
              <h2 className="text-lg sm:text-xl font-black text-slate-900 dark:text-white tracking-tight">
                ບັນທຶກລາຍຈ່າຍອື່ນໆ
              </h2>
              <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 mt-0.5">
                ຈັດການຄ່າໃຊ້ຈ່າຍທົ່ວໄປ: ຄ່າກ່ອງ, ຍິງແອດ, ຄ່າຂົນສົ່ງ...
              </p>
            </div>
          </div>

          <button 
            type="button"
            onClick={() => setShowHistory(true)}
            className="self-start sm:self-auto h-10 px-4 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-xs sm:text-sm font-bold flex items-center gap-2 border border-slate-200/60 dark:border-slate-700/60 transition-all active:scale-95 cursor-pointer shadow-sm"
          >
            <ClockIcon className="w-4 h-4 text-rose-500" />
            <span>ປະຫວັດບິນທັງໝົດ</span>
            <span className="px-2 py-0.5 rounded-full bg-rose-500/10 text-rose-600 dark:text-rose-400 font-extrabold text-[11px]">
              {history.length}
            </span>
          </button>
        </div>

        {/* Quick Presets (Tags) */}
        <div className="pt-4 pb-2">
          <div className="flex items-center justify-between mb-2.5">
            <div className="flex items-center gap-2">
              <span className="text-[11px] font-bold text-slate-400 dark:text-slate-500 uppercase tracking-wider flex items-center gap-1.5">
                <SparklesIcon className="w-3.5 h-3.5 text-amber-500" />
                ລາຍການດ່ວນ (ກົດເລືອກໄດ້ເລີຍ)
              </span>
              <button
                type="button"
                onClick={() => setShowPresetsModal(true)}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-bold text-rose-600 dark:text-rose-400 bg-rose-50 dark:bg-rose-500/10 hover:bg-rose-100 dark:hover:bg-rose-500/20 border border-rose-200/70 dark:border-rose-500/20 shadow-2xs transition-all active:scale-95 cursor-pointer"
                title="ຕັ້ງຄ່າລາຍການດ່ວນ (ເພີ່ມ, ແກ້ໄຂ, ລຶບ)"
              >
                <Cog6ToothIcon className="w-3.5 h-3.5 text-rose-500" />
                <span>ຕັ້ງຄ່າ</span>
              </button>
            </div>
            {name && (
              <button 
                type="button"
                onClick={() => setName('')} 
                className="text-[11px] text-rose-500 hover:text-rose-600 font-bold cursor-pointer"
              >
                ລ້າງຊື່
              </button>
            )}
          </div>
          <div className="flex flex-wrap gap-2 items-center">
            {presets.map((p) => {
              const isSelected = name === p.name || name === p.label;
              return (
                <button
                  key={p.id || p.label}
                  type="button"
                  onClick={() => {
                    setName(p.name || p.label);
                    if (p.defaultAmount && p.defaultAmount > 0) {
                      setAmount(String(p.defaultAmount));
                    }
                  }}
                  className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all flex items-center gap-1.5 active:scale-95 cursor-pointer border shadow-2xs ${
                    isSelected
                      ? 'bg-rose-500 text-white border-rose-500 shadow-md shadow-rose-500/25'
                      : 'bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700/80 hover:border-rose-300 dark:hover:border-rose-500/50'
                  }`}
                >
                  <span className="text-sm">{p.icon}</span>
                  <span>{p.label}</span>
                  {p.defaultAmount ? (
                    <span className={`text-[10px] px-1.5 py-0.2 rounded-md font-semibold tabular-nums ${
                      isSelected ? 'bg-white/20 text-white' : 'bg-slate-200/60 dark:bg-slate-700/60 text-slate-500 dark:text-slate-400'
                    }`}>
                      ₭{fmtNum(p.defaultAmount)}
                    </span>
                  ) : null}
                </button>
              );
            })}

            {/* Direct "+ ເພີ່ມ" shortcut button */}
            <button
              type="button"
              onClick={() => {
                handleOpenAddPreset();
                setShowPresetsModal(true);
              }}
              className="px-2.5 py-1.5 rounded-xl text-xs font-bold border border-dashed border-rose-300 dark:border-rose-500/40 text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-500/10 transition-all flex items-center gap-1 active:scale-95 cursor-pointer"
              title="ເພີ່ມລາຍການດ່ວນໃໝ່"
            >
              <PlusIcon className="w-3.5 h-3.5 stroke-[2.5]" />
              <span>ເພີ່ມ</span>
            </button>
          </div>
        </div>

        {/* Input Form */}
        <form onSubmit={handleSave} className="space-y-4 pt-3">
          <div className="grid grid-cols-1 md:grid-cols-12 gap-3.5">
            
            {/* Field 1: Name */}
            <div className="md:col-span-5">
              <label className={labelClass}>
                <TagIcon className="w-3.5 h-3.5 text-rose-500" />
                ຊື່ລາຍຈ່າຍ / ເຫດຜົນ
              </label>
              <div className={inputContainerClass}>
                <input 
                  type="text" 
                  placeholder="ເຊັ່ນ: ຄ່າກ່ອງພັດສະດຸ, ຄ່າຍິງແອດ..."
                  value={name} 
                  onChange={e => setName(e.target.value)} 
                  className="w-full h-12 px-4 bg-transparent outline-none text-slate-900 dark:text-white font-medium text-sm sm:text-base placeholder:text-slate-400 dark:placeholder:text-slate-500"
                />
              </div>
            </div>

            {/* Field 2: Amount */}
            <div className="md:col-span-4">
              <label className={labelClass}>
                <BanknotesIcon className="w-3.5 h-3.5 text-rose-500" />
                ຈຳນວນເງິນ (₭)
              </label>
              <div className={`${inputContainerClass} flex items-center`}>
                <span className="pl-4 pr-1 text-base font-extrabold text-rose-500 select-none">₭</span>
                <input 
                  type="text" 
                  inputMode="decimal"
                  placeholder="0" 
                  value={
                    (() => {
                      if (amount === null || amount === undefined || amount === '') return '';
                      const str = String(amount);
                      const parts = str.split('.');
                      const intPart = parts[0].replace(/[^0-9-]/g, '');
                      const decPart = parts.length > 1 ? '.' + parts[1].replace(/[^0-9]/g, '') : '';
                      let formattedInt = intPart;
                      if (intPart !== '' && intPart !== '-') {
                        formattedInt = BigInt(intPart).toLocaleString('en-US');
                      }
                      return formattedInt + decPart;
                    })()
                  } 
                  onChange={e => {
                    const raw = e.target.value.replace(/,/g, '');
                    if (raw === '' || raw === '-') {
                      setAmount(raw);
                    } else if (/^-?\d*\.?\d*$/.test(raw)) {
                      setAmount(raw);
                    }
                  }} 
                  className="w-full h-12 px-2 bg-transparent outline-none text-slate-900 dark:text-white font-black text-base sm:text-lg tabular-nums placeholder:text-slate-400 dark:placeholder:text-slate-500"
                />
                {amount && (
                  <button 
                    type="button" 
                    onClick={() => setAmount('')}
                    className="pr-3 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
                    title="ລ້າງຈຳນວນເງິນ"
                  >
                    <XMarkIcon className="w-4 h-4" />
                  </button>
                )}
              </div>
            </div>

            {/* Field 3: Wallet Selector */}
            <div className="md:col-span-3">
              <label className={labelClass}>
                <CreditCardIcon className="w-3.5 h-3.5 text-rose-500" />
                ຫັກຈາກກະເປົາ
              </label>
              <div className={`${inputContainerClass} relative`}>
                <select 
                  value={wallet_id} 
                  onChange={e => setWalletId(e.target.value)} 
                  className="w-full h-12 px-4 bg-transparent outline-none text-slate-900 dark:text-white font-bold text-sm sm:text-base appearance-none cursor-pointer pr-10"
                >
                  {wallets.map(w => (
                    <option key={w.id} value={w.id} className="dark:bg-slate-900 text-slate-900 dark:text-white">
                      💳 {w.name}
                    </option>
                  ))}
                </select>
                <div className="pointer-events-none absolute right-3.5 top-1/2 -translate-y-1/2 text-slate-400">
                  <svg className="w-4 h-4" viewBox="0 0 24 24" fill="none" strokeWidth={2.5} stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" d="M19.5 8.25l-7.5 7.5-7.5-7.5" />
                  </svg>
                </div>
              </div>
            </div>

          </div>

          {/* Quick Amount Adders */}
          <div className="flex flex-wrap items-center gap-1.5 pt-1">
            <span className="text-[11px] font-bold text-slate-400 mr-1 hidden sm:inline">ເພີ່ມໄວ:</span>
            {QUICK_AMOUNTS.map((qa) => (
              <button
                key={qa.label}
                type="button"
                onClick={() => addQuickAmount(qa.value)}
                className="px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-rose-50 dark:hover:bg-rose-500/10 text-slate-600 dark:text-slate-300 hover:text-rose-600 dark:hover:text-rose-400 text-xs font-bold border border-slate-200/80 dark:border-slate-700/60 transition-all active:scale-95 cursor-pointer"
              >
                {qa.label}
              </button>
            ))}
            {amount && (
              <button
                type="button"
                onClick={() => setAmount('')}
                className="px-2.5 py-1 rounded-lg bg-rose-50 dark:bg-rose-500/10 text-rose-600 dark:text-rose-400 text-xs font-bold transition-all active:scale-95 cursor-pointer ml-auto"
              >
                ລ້າງເງິນ
              </button>
            )}
          </div>

          {/* Action Button */}
          <div className="pt-2">
            <button 
              type="submit" 
              disabled={!name.trim() || !amount || loading}
              className="w-full h-13 sm:h-14 rounded-2xl bg-gradient-to-r from-rose-500 via-rose-600 to-red-600 hover:from-rose-600 hover:to-red-700 active:scale-[0.99] transition-all text-white font-extrabold text-base shadow-lg shadow-rose-500/25 disabled:opacity-50 disabled:cursor-not-allowed disabled:shadow-none flex items-center justify-center gap-2.5 cursor-pointer"
            >
              {loading ? (
                <div className="w-5 h-5 border-3 border-white/30 border-t-white rounded-full animate-spin" />
              ) : (
                <>
                  <PlusCircleIcon className="w-6 h-6 stroke-[2.5]" />
                  <span>ບັນທຶກລາຍຈ່າຍ</span>
                </>
              )}
            </button>
          </div>
        </form>

      </div>

      {/* ── EXPENSES OVERVIEW (BENTO CARDS) ── */}
      <div className="space-y-3">
        <div className="flex items-center justify-between px-1">
          <h3 className="text-base sm:text-lg font-black text-slate-900 dark:text-white flex items-center gap-2">
            <span>📊</span> ພາບລວມລາຍຈ່າຍ
          </h3>
          <span className="text-xs text-slate-400 font-medium">
            ອັບເດດແບບ Realtime
          </span>
        </div>

        {/* 3 Modern Cards */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          
          {/* Card 1: Today */}
          <div className="bg-white dark:bg-slate-900 rounded-[24px] p-4 sm:p-5 border border-slate-200/80 dark:border-slate-800 shadow-sm relative overflow-hidden group hover:border-rose-400/50 transition-all">
            <div className="flex items-center justify-between mb-3">
              <div className="flex items-center gap-2">
                <div className="w-9 h-9 rounded-xl bg-rose-500/10 dark:bg-rose-500/20 text-rose-500 flex items-center justify-center font-bold">
                  <ClockIcon className="w-5 h-5 stroke-[2.5]" />
                </div>
                <span className="text-xs font-bold text-slate-500 dark:text-slate-400">ມື້ນີ້ (Today)</span>
              </div>
              <span className="px-2 py-0.5 rounded-full bg-rose-50 dark:bg-rose-500/10 text-rose-600 dark:text-rose-400 font-extrabold text-[11px]">
                {stats.todayCount} ລາຍການ
              </span>
            </div>
            <div>
              <span className="text-2xl sm:text-3xl font-black text-rose-600 dark:text-rose-400 tabular-nums tracking-tight block">
                ₭ {fmtNum(stats.todayTotal)}
              </span>
              <p className="text-[11px] text-slate-400 mt-1">ລວມຍອດທີ່ຈ່າຍອອກມື້ນີ້</p>
            </div>
          </div>

          {/* Card 2: This Month */}
          <div className="bg-white dark:bg-slate-900 rounded-[24px] p-4 sm:p-5 border border-slate-200/80 dark:border-slate-800 shadow-sm relative overflow-hidden group hover:border-amber-400/50 transition-all">
            <div className="flex items-center justify-between mb-3">
              <div className="flex items-center gap-2">
                <div className="w-9 h-9 rounded-xl bg-amber-500/10 dark:bg-amber-500/20 text-amber-500 flex items-center justify-center font-bold">
                  <CalendarDaysIcon className="w-5 h-5 stroke-[2.5]" />
                </div>
                <span className="text-xs font-bold text-slate-500 dark:text-slate-400">ເດືອນນີ້ (This Month)</span>
              </div>
              <span className="px-2 py-0.5 rounded-full bg-amber-50 dark:bg-amber-500/10 text-amber-600 dark:text-amber-400 font-extrabold text-[11px]">
                {stats.monthCount} ລາຍການ
              </span>
            </div>
            <div>
              <span className="text-2xl sm:text-3xl font-black text-slate-800 dark:text-white tabular-nums tracking-tight block">
                ₭ {fmtNum(stats.monthTotal)}
              </span>
              <p className="text-[11px] text-slate-400 mt-1">ລວມຍອດປະຈຳເດືອນນີ້</p>
            </div>
          </div>

          {/* Card 3: All Time */}
          <div className="bg-white dark:bg-slate-900 rounded-[24px] p-4 sm:p-5 border border-slate-200/80 dark:border-slate-800 shadow-sm relative overflow-hidden group hover:border-indigo-400/50 transition-all">
            <div className="flex items-center justify-between mb-3">
              <div className="flex items-center gap-2">
                <div className="w-9 h-9 rounded-xl bg-indigo-500/10 dark:bg-indigo-500/20 text-indigo-500 flex items-center justify-center font-bold">
                  <BanknotesIcon className="w-5 h-5 stroke-[2.5]" />
                </div>
                <span className="text-xs font-bold text-slate-500 dark:text-slate-400">ລວມທັງໝົດ (All Time)</span>
              </div>
              <span className="px-2 py-0.5 rounded-full bg-indigo-50 dark:bg-indigo-500/10 text-indigo-600 dark:text-indigo-400 font-extrabold text-[11px]">
                {stats.totalCount} ລາຍການ
              </span>
            </div>
            <div>
              <span className="text-2xl sm:text-3xl font-black text-indigo-600 dark:text-indigo-400 tabular-nums tracking-tight block">
                ₭ {fmtNum(stats.allTotal)}
              </span>
              <p className="text-[11px] text-slate-400 mt-1">ລວມລາຍຈ່າຍທັງໝົດໃນລະບົບ</p>
            </div>
          </div>

        </div>
      </div>

      {/* ── RECENT EXPENSES INLINE LIST (Top 5) ── */}
      <div className="bg-white dark:bg-slate-900 rounded-[28px] p-4 sm:p-6 border border-slate-200/80 dark:border-slate-800 shadow-sm">
        <div className="flex items-center justify-between mb-4 pb-3 border-b border-slate-100 dark:border-slate-800">
          <div className="flex items-center gap-2">
            <span className="w-2.5 h-2.5 rounded-full bg-rose-500 animate-pulse" />
            <h3 className="text-base sm:text-lg font-black text-slate-900 dark:text-white">
              ລາຍການຫຼ້າສຸດ (5 ລາຍການ)
            </h3>
          </div>
          <button 
            type="button"
            onClick={() => setShowHistory(true)}
            className="text-xs sm:text-sm font-bold text-rose-500 hover:text-rose-600 dark:text-rose-400 transition-colors flex items-center gap-1 cursor-pointer"
          >
            <span>ເບິ່ງທັງໝົດ</span>
            <span>&rarr;</span>
          </button>
        </div>

        {historyLoading ? (
          <div className="flex flex-col items-center justify-center py-8 gap-2 text-slate-400">
            <div className="w-6 h-6 border-2 border-rose-500/20 border-t-rose-500 rounded-full animate-spin" />
            <p className="text-xs">ກຳລັງໂຫຼດຂໍ້ມູນ...</p>
          </div>
        ) : history.length === 0 ? (
          <div className="text-center py-8 text-slate-400 text-sm">
            ຍັງບໍ່ມີລາຍການລາຍຈ່າຍ
          </div>
        ) : (
          <div className="divide-y divide-slate-100 dark:divide-slate-800/80">
            {history.slice(0, 5).map(item => {
              const w = wallets.find(x => x.id === item.wallet_id);
              return (
                <div 
                  key={item.id} 
                  className="py-3 sm:py-3.5 flex items-center justify-between gap-3 hover:bg-slate-50 dark:hover:bg-slate-800/50 px-2 rounded-2xl transition-colors group"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-10 h-10 rounded-2xl bg-rose-50 dark:bg-rose-500/10 text-rose-500 flex items-center justify-center shrink-0">
                      <ArrowTrendingDownIcon className="w-5 h-5 stroke-[2.5]" />
                    </div>
                    <div className="min-w-0">
                      <p className="font-extrabold text-sm sm:text-base text-slate-900 dark:text-white truncate">
                        {item.note}
                      </p>
                      <div className="flex items-center gap-2 mt-0.5 text-xs text-slate-400">
                        <span>{new Date(item.date).toLocaleDateString('en-GB', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' })}</span>
                        <span>•</span>
                        <span className="font-bold text-violet-600 dark:text-violet-400">
                          {w?.name || 'ກະເປົາ'}
                        </span>
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-3 shrink-0">
                    <span className="text-sm sm:text-base font-black text-rose-600 dark:text-rose-400 tabular-nums">
                      -{fmtNum(item.amount)} ₭
                    </span>
                    <div className="flex items-center gap-1 opacity-80 sm:opacity-0 group-hover:opacity-100 transition-opacity">
                      <button 
                        type="button"
                        onClick={() => handleEditOpen(item)}
                        className="p-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-amber-100 dark:hover:bg-amber-500/20 text-slate-500 hover:text-amber-600 dark:hover:text-amber-400 transition-colors"
                        title="ແກ້ໄຂ"
                      >
                        <PencilSquareIcon className="w-4 h-4" />
                      </button>
                      <button 
                        type="button"
                        onClick={() => setDeleteConfirmId(item.id)}
                        className="p-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-rose-100 dark:hover:bg-rose-500/20 text-slate-500 hover:text-rose-600 dark:hover:text-rose-400 transition-colors"
                        title="ລຶບ"
                      >
                        <TrashIcon className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* ══ HISTORY MODAL ══ */}
      {showHistory && (
        <BaseModal
          isOpen
          onClose={() => setShowHistory(false)}
          maxWidth="max-w-3xl"
          width="w-[96%] md:w-full"
          bodyClassName="p-0 bg-slate-50 dark:bg-slate-900"
          title={
            <div className="flex items-center gap-2.5 text-slate-900 dark:text-white">
              <div className="w-8 h-8 rounded-xl bg-rose-500/10 text-rose-500 flex items-center justify-center">
                <ClockIcon className="w-5 h-5 stroke-[2.5]" />
              </div>
              <span className="text-lg font-black">ປະຫວັດລາຍຈ່າຍອື່ນໆທັງໝົດ</span>
            </div>
          }
        >
          {/* Search inside History Modal */}
          <div className="p-4 sm:p-5 border-b border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900">
            <div className="relative">
              <MagnifyingGlassIcon className="w-5 h-5 absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                placeholder="ຄົ້ນຫາຊື່ລາຍຈ່າຍ ຫຼື ຈຳນວນເງິນ..."
                value={historySearch}
                onChange={e => setHistorySearch(e.target.value)}
                className="w-full h-11 pl-11 pr-4 rounded-xl bg-slate-100 dark:bg-slate-800 border-none outline-none text-sm text-slate-900 dark:text-white placeholder:text-slate-400 font-medium"
              />
              {historySearch && (
                <button
                  type="button"
                  onClick={() => setHistorySearch('')}
                  className="absolute right-3.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
                >
                  <XMarkIcon className="w-4 h-4" />
                </button>
              )}
            </div>
          </div>

          <div className="max-h-[65vh] overflow-y-auto p-4 sm:p-5 custom-scrollbar space-y-2.5">
            {historyLoading ? (
              <div className="flex flex-col items-center justify-center py-12 gap-3">
                <div className="w-8 h-8 border-3 border-rose-500/20 border-t-rose-500 rounded-full animate-spin" />
                <p className="text-slate-400 text-sm">ກຳລັງໂຫຼດຂໍ້ມູນ...</p>
              </div>
            ) : historyError ? (
              <div className="py-12 text-center text-rose-500 text-sm">{historyError}</div>
            ) : filteredHistory.length === 0 ? (
              <div className="py-14 text-center text-slate-400 text-sm">
                ບໍ່ພົບລາຍການທີ່ຄົ້ນຫາ
              </div>
            ) : (
              filteredHistory.map(item => {
                const w = wallets.find(x => x.id === item.wallet_id);
                return (
                  <div 
                    key={item.id} 
                    className="bg-white dark:bg-slate-800 p-4 rounded-2xl border border-slate-200/80 dark:border-slate-700/60 shadow-sm flex items-center justify-between gap-3 hover:border-rose-400/50 transition-all"
                  >
                    <div className="min-w-0">
                      <div className="font-black text-sm sm:text-base text-slate-900 dark:text-white truncate">
                        {item.note}
                      </div>
                      <div className="flex items-center gap-2 mt-1 text-xs text-slate-400 flex-wrap">
                        <span className="bg-slate-100 dark:bg-slate-700 px-2 py-0.5 rounded-md font-medium">
                          {new Date(item.date).toLocaleString('en-GB', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' })}
                        </span>
                        <span>•</span>
                        <span className="font-bold text-violet-600 dark:text-violet-400 bg-violet-50 dark:bg-violet-500/10 px-2 py-0.5 rounded-md">
                          {w?.name || 'ບໍ່ລະບຸ'}
                        </span>
                      </div>
                    </div>

                    <div className="flex items-center gap-3 shrink-0">
                      <span className="font-black text-base sm:text-lg text-rose-600 dark:text-rose-400 tabular-nums">
                        -{fmtNum(item.amount)} ₭
                      </span>
                      <div className="flex items-center gap-1">
                        <button 
                          type="button"
                          onClick={() => handleEditOpen(item)}
                          className="p-2 rounded-xl bg-slate-100 dark:bg-slate-700 hover:bg-amber-100 dark:hover:bg-amber-500/20 text-slate-600 dark:text-slate-300 hover:text-amber-600 dark:hover:text-amber-400 transition-colors"
                          title="ແກ້ໄຂ"
                        >
                          <PencilSquareIcon className="w-4 h-4" />
                        </button>
                        <button 
                          type="button"
                          onClick={() => setDeleteConfirmId(item.id)}
                          className="p-2 rounded-xl bg-slate-100 dark:bg-slate-700 hover:bg-rose-100 dark:hover:bg-rose-500/20 text-slate-600 dark:text-slate-300 hover:text-rose-600 dark:hover:text-rose-400 transition-colors"
                          title="ລຶບ"
                        >
                          <TrashIcon className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </BaseModal>
      )}

      {/* ══ EDIT EXPENSE MODAL ══ */}
      {editingExpense && (
        <BaseModal
          isOpen
          onClose={() => setEditingExpense(null)}
          maxWidth="max-w-md"
          width="w-[96%] md:w-full"
          title={<h3 className="text-lg font-black text-slate-900 dark:text-white">✏️ ແກ້ໄຂລາຍການລາຍຈ່າຍ</h3>}
          bodyClassName="p-5 sm:p-6 bg-white dark:bg-slate-900"
        >
          <div className="space-y-4">
            <div>
              <label className={labelClass}>ຊື່ລາຍການ / ໝາຍເຫດ</label>
              <input 
                type="text" 
                value={editName} 
                onChange={e => setEditName(e.target.value)} 
                className="w-full h-11 px-4 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white text-sm outline-none focus:border-rose-500 focus:ring-2 focus:ring-rose-500/20"
              />
            </div>
            
            <div>
              <label className={labelClass}>ຈຳນວນເງິນ (₭)</label>
              <input 
                type="text" 
                inputMode="decimal"
                value={editAmount} 
                onChange={e => {
                  const raw = e.target.value.replace(/,/g, '');
                  if (raw === '' || raw === '-') setEditAmount(raw);
                  else if (/^-?\d*\.?\d*$/.test(raw)) setEditAmount(raw);
                }} 
                className="w-full h-11 px-4 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white text-sm font-bold tabular-nums outline-none focus:border-rose-500 focus:ring-2 focus:ring-rose-500/20"
              />
            </div>

            <div>
              <label className={labelClass}>ວັນທີ ແລະ ເວລາ</label>
              <input 
                type="datetime-local" 
                value={editDate} 
                onChange={e => setEditDate(e.target.value)} 
                className="w-full h-11 px-4 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white text-sm outline-none focus:border-rose-500 focus:ring-2 focus:ring-rose-500/20"
              />
            </div>

            <div>
              <label className={labelClass}>ຫັກຈາກກະເປົາ</label>
              <select 
                value={editWallet} 
                onChange={e => setEditWallet(e.target.value)} 
                className="w-full h-11 px-4 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white text-sm font-bold outline-none focus:border-rose-500 focus:ring-2 focus:ring-rose-500/20 cursor-pointer"
              >
                {wallets.map(w => (
                  <option key={w.id} value={w.id}>{w.name}</option>
                ))}
              </select>
            </div>
            
            <div className="flex gap-2.5 pt-3 border-t border-slate-100 dark:border-slate-800">
              <button
                type="button"
                onClick={() => setEditingExpense(null)}
                className="flex-1 py-3 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 font-bold hover:bg-slate-200 dark:hover:bg-slate-700 transition-colors text-sm cursor-pointer"
              >
                ຍົກເລີກ
              </button>
              <button
                type="button"
                onClick={handleEditSave}
                disabled={editLoading}
                className="flex-1 py-3 rounded-xl bg-gradient-to-r from-rose-500 to-red-600 hover:from-rose-600 hover:to-red-700 text-white font-bold shadow-md shadow-rose-500/30 transition-all flex items-center justify-center gap-2 text-sm disabled:opacity-50 cursor-pointer"
              >
                {editLoading ? <div className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" /> : 'ບັນທຶກການແກ້ໄຂ'}
              </button>
            </div>
          </div>
        </BaseModal>
      )}

      {/* ══ DELETE CONFIRM MODAL ══ */}
      {deleteConfirmId && (
        <BaseModal
          isOpen
          onClose={() => setDeleteConfirmId(null)}
          title={<h3 className="text-lg font-black text-slate-900 dark:text-white">🗑️ ຢືນຢັນການລຶບ</h3>}
          maxWidth="max-w-sm"
          width="w-[92%] md:w-full"
          bodyClassName="p-5 sm:p-6 bg-white dark:bg-slate-900"
        >
          <div className="text-center mb-5">
            <div className="w-14 h-14 bg-rose-100 dark:bg-rose-500/20 text-rose-500 rounded-full flex items-center justify-center mx-auto mb-3">
              <TrashIcon className="w-7 h-7 stroke-[2]" />
            </div>
            <p className="text-slate-700 dark:text-slate-200 text-sm font-bold">
              ທ່ານຕ້ອງການລຶບລາຍການນີ້ແທ້ຫຼືບໍ່?
            </p>
            <p className="text-xs text-slate-400 mt-1">
              (ເງິນຈະຖືກສົ່ງຄືນເຂົ້າກະເປົາ ແລະ ບໍ່ສາມາດກູ້ຄືນໄດ້)
            </p>
          </div>
          <div className="flex gap-2.5">
            <button
              type="button"
              onClick={() => setDeleteConfirmId(null)}
              className="flex-1 py-2.5 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 font-bold hover:bg-slate-200 dark:hover:bg-slate-700 transition-colors text-sm cursor-pointer"
            >
              ຍົກເລີກ
            </button>
            <button
              type="button"
              onClick={handleConfirmDelete}
              disabled={deleteLoading}
              className="flex-1 py-2.5 rounded-xl bg-rose-500 hover:bg-rose-600 text-white font-bold shadow-md shadow-rose-500/30 transition-all flex items-center justify-center text-sm disabled:opacity-50 cursor-pointer"
            >
              {deleteLoading ? <div className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" /> : 'ລຶບເລີຍ'}
            </button>
          </div>
        </BaseModal>
      )}

      {/* ══ PRESETS SETTINGS MODAL ══ */}
      {showPresetsModal && (
        <BaseModal
          isOpen
          onClose={() => {
            setShowPresetsModal(false);
            setShowPresetForm(false);
            setEditingPreset(null);
          }}
          maxWidth="max-w-xl"
          width="w-[96%] md:w-full"
          bodyClassName="p-0 bg-slate-50 dark:bg-slate-900"
          title={
            <div className="flex items-center gap-2.5 text-slate-900 dark:text-white">
              <div className="w-8 h-8 rounded-xl bg-rose-500/10 text-rose-500 flex items-center justify-center">
                <Cog6ToothIcon className="w-5 h-5 stroke-[2.2]" />
              </div>
              <div>
                <span className="text-base sm:text-lg font-black block leading-tight">
                  ຕັ້ງຄ່າລາຍການດ່ວນ
                </span>
                <span className="text-xs text-slate-400 font-medium">
                  ເພີ່ມ, ແກ້ໄຂ, ຈັດລຳດັບ ຫຼື ລຶບປຸ່ມລາຍການລາຍຈ່າຍດ່ວນ
                </span>
              </div>
            </div>
          }
        >
          <div className="p-4 sm:p-5 space-y-4 max-h-[75vh] overflow-y-auto custom-scrollbar">
            {/* Top Toolbar */}
            <div className="flex items-center justify-between gap-2 flex-wrap">
              {!showPresetForm && (
                <button
                  type="button"
                  onClick={handleOpenAddPreset}
                  className="px-3.5 py-2 rounded-xl bg-rose-500 hover:bg-rose-600 text-white text-xs sm:text-sm font-bold flex items-center gap-1.5 shadow-md shadow-rose-500/20 active:scale-95 transition-all cursor-pointer"
                >
                  <PlusIcon className="w-4 h-4 stroke-[2.5]" />
                  <span>ເພີ່ມລາຍການໃໝ່</span>
                </button>
              )}
              
              <button
                type="button"
                onClick={handleResetPresets}
                className="ml-auto px-3 py-1.5 rounded-xl bg-slate-200/70 hover:bg-slate-300/70 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-600 dark:text-slate-300 text-xs font-bold flex items-center gap-1.5 transition-all active:scale-95 cursor-pointer"
                title="ຄືນຄ່າລາຍການເລີ່ມຕົ້ນ"
              >
                <ArrowPathIcon className="w-3.5 h-3.5" />
                <span>ຄືນຄ່າເລີ່ມຕົ້ນ</span>
              </button>
            </div>

            {/* Add / Edit Form */}
            {showPresetForm && (
              <div className="p-4 rounded-2xl bg-white dark:bg-slate-800/90 border-2 border-rose-500/30 dark:border-rose-500/40 shadow-sm space-y-3.5">
                <div className="flex items-center justify-between pb-2 border-b border-slate-100 dark:border-slate-700/60">
                  <h4 className="text-sm font-black text-slate-900 dark:text-white flex items-center gap-1.5">
                    <span>{editingPreset ? '✏️ ແກ້ໄຂລາຍການດ່ວນ' : '➕ ເພີ່ມລາຍການດ່ວນໃໝ່'}</span>
                  </h4>
                  <button
                    type="button"
                    onClick={() => {
                      setShowPresetForm(false);
                      setEditingPreset(null);
                    }}
                    className="p-1 rounded-lg text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
                  >
                    <XMarkIcon className="w-4 h-4" />
                  </button>
                </div>

                {/* Emoji / Icon Selector */}
                <div>
                  <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">
                    ເລືອກໄອຄອນ / ອິໂມຈິ (Icon)
                  </label>
                  <div className="flex items-center gap-2 mb-2">
                    <div className="w-11 h-11 rounded-xl bg-rose-50 dark:bg-rose-500/10 border border-rose-200 dark:border-rose-500/30 flex items-center justify-center text-2xl shrink-0 shadow-2xs">
                      {presetForm.icon || '📦'}
                    </div>
                    <input
                      type="text"
                      value={presetForm.icon}
                      onChange={e => setPresetForm(prev => ({ ...prev, icon: e.target.value }))}
                      placeholder="ພິມອິໂມຈິ..."
                      className="w-24 h-10 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-center text-lg outline-none focus:border-rose-500"
                    />
                    <span className="text-[11px] text-slate-400">ກົດເລືອກຈາກລຸ່ມນີ້ ຫຼື ພິມເອງໄດ້</span>
                  </div>
                  {/* Suggested Emojis */}
                  <div className="flex flex-wrap gap-1.5 p-2 rounded-xl bg-slate-100/70 dark:bg-slate-900/60 max-h-24 overflow-y-auto custom-scrollbar">
                    {SUGGESTED_EMOJIS.map(em => (
                      <button
                        key={em}
                        type="button"
                        onClick={() => setPresetForm(prev => ({ ...prev, icon: em }))}
                        className={`w-7 h-7 rounded-lg text-base flex items-center justify-center hover:scale-125 transition-transform ${
                          presetForm.icon === em ? 'bg-rose-500/20 ring-2 ring-rose-500' : 'hover:bg-white dark:hover:bg-slate-800'
                        }`}
                      >
                        {em}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Field: Short Label */}
                <div>
                  <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">
                    ຊື່ເທິງປຸ່ມ (Label) <span className="text-rose-500">*</span>
                  </label>
                  <input
                    type="text"
                    value={presetForm.label}
                    onChange={e => setPresetForm(prev => ({ ...prev, label: e.target.value }))}
                    placeholder="ເຊັ່ນ: ຄ່ານ້ຳມັນ, ຄ່າກິນ, ຄ່າໂຄສະນາ..."
                    className="w-full h-10 px-3.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-slate-900 dark:text-white text-sm outline-none focus:border-rose-500 focus:ring-2 focus:ring-rose-500/20 font-bold"
                  />
                </div>

                {/* Field: Full Expense Name / Reason */}
                <div>
                  <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">
                    ຊື່ລາຍຈ່າຍເຕັມ / ເຫດຜົນ (Full Name)
                    <span className="text-[11px] font-normal text-slate-400 ml-1.5">(ຫາກບໍ່ໃສ່ ຈະໃຊ້ຊື່ດຽວກັບຊື່ເທິງປຸ່ມ)</span>
                  </label>
                  <input
                    type="text"
                    value={presetForm.name}
                    onChange={e => setPresetForm(prev => ({ ...prev, name: e.target.value }))}
                    placeholder={`ເຊັ່ນ: ${presetForm.label || 'ຄ່ານ້ຳມັນລົດຂົນສົ່ງ'}`}
                    className="w-full h-10 px-3.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-slate-900 dark:text-white text-sm outline-none focus:border-rose-500 focus:ring-2 focus:ring-rose-500/20"
                  />
                </div>

                {/* Field: Default Amount (Optional) */}
                <div>
                  <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">
                    ຈຳນວນເງິນເລີ່ມຕົ້ນ (Default Amount)
                    <span className="text-[11px] font-normal text-slate-400 ml-1.5">(ບໍ່ບັງຄັບ - ຫາກໃສ່ ຈະປ້ອນເງິນໃຫ້ນຳອັດຕະໂນມັດ)</span>
                  </label>
                  <div className="flex items-center rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 overflow-hidden">
                    <span className="pl-3 pr-1 text-sm font-extrabold text-rose-500">₭</span>
                    <input
                      type="text"
                      inputMode="decimal"
                      value={
                        (() => {
                          if (!presetForm.defaultAmount) return '';
                          const raw = String(presetForm.defaultAmount).replace(/[^0-9]/g, '');
                          return raw ? BigInt(raw).toLocaleString('en-US') : '';
                        })()
                      }
                      onChange={e => {
                        const raw = e.target.value.replace(/,/g, '');
                        if (/^\d*$/.test(raw)) {
                          setPresetForm(prev => ({ ...prev, defaultAmount: raw }));
                        }
                      }}
                      placeholder="0"
                      className="w-full h-10 px-2 bg-transparent text-slate-900 dark:text-white text-sm font-bold tabular-nums outline-none"
                    />
                    {presetForm.defaultAmount && (
                      <button
                        type="button"
                        onClick={() => setPresetForm(prev => ({ ...prev, defaultAmount: '' }))}
                        className="pr-3 text-slate-400 hover:text-slate-600"
                      >
                        <XMarkIcon className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                  {/* Quick amount shortcuts */}
                  <div className="flex gap-1.5 mt-1.5">
                    {[10000, 50000, 100000, 500000].map(v => (
                      <button
                        key={v}
                        type="button"
                        onClick={() => setPresetForm(prev => ({ ...prev, defaultAmount: String(v) }))}
                        className="px-2 py-0.5 rounded-lg text-[10px] font-bold bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-rose-50 hover:text-rose-600 transition-colors"
                      >
                        +{fmtNum(v)}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Form Buttons */}
                <div className="flex gap-2 pt-2">
                  <button
                    type="button"
                    onClick={() => {
                      setShowPresetForm(false);
                      setEditingPreset(null);
                    }}
                    className="flex-1 py-2.5 rounded-xl bg-slate-100 dark:bg-slate-700 text-slate-700 dark:text-slate-200 text-xs font-bold hover:bg-slate-200 transition-colors cursor-pointer"
                  >
                    ຍົກເລີກ
                  </button>
                  <button
                    type="button"
                    onClick={handleSavePreset}
                    className="flex-1 py-2.5 rounded-xl bg-gradient-to-r from-rose-500 to-red-600 hover:from-rose-600 hover:to-red-700 text-white text-xs font-bold shadow-md shadow-rose-500/25 transition-all cursor-pointer flex items-center justify-center gap-1.5"
                  >
                    <CheckCircleIcon className="w-4 h-4" />
                    <span>{editingPreset ? 'ບັນທຶກການແກ້ໄຂ' : 'ເພີ່ມລາຍການ'}</span>
                  </button>
                </div>
              </div>
            )}

            {/* Presets List */}
            <div className="space-y-2">
              <span className="text-xs font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider block">
                ລາຍການທັງໝົດ ({presets.length})
              </span>

              {presets.length === 0 ? (
                <div className="text-center py-8 text-slate-400 text-sm bg-white dark:bg-slate-800/50 rounded-2xl border border-dashed border-slate-200 dark:border-slate-800">
                  ຍັງບໍ່ມີລາຍການດ່ວນ, ກົດ "ເພີ່ມລາຍການໃໝ່" ເພື່ອສ້າງ
                </div>
              ) : (
                presets.map((p, idx) => (
                  <div
                    key={p.id || p.label}
                    className="p-3 sm:p-3.5 rounded-2xl bg-white dark:bg-slate-800 border border-slate-200/80 dark:border-slate-700/70 shadow-2xs flex items-center justify-between gap-3 hover:border-rose-300 dark:hover:border-rose-500/40 transition-all"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="w-10 h-10 rounded-xl bg-slate-100 dark:bg-slate-700/60 flex items-center justify-center text-xl shrink-0 shadow-2xs">
                        {p.icon || '🏷️'}
                      </div>
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="font-black text-sm text-slate-900 dark:text-white truncate">
                            {p.label}
                          </span>
                          {p.defaultAmount ? (
                            <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-50 dark:bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border border-emerald-200/60 dark:border-emerald-500/30 tabular-nums">
                              ₭{fmtNum(p.defaultAmount)}
                            </span>
                          ) : null}
                        </div>
                        {p.name && p.name !== p.label && (
                          <p className="text-xs text-slate-400 truncate mt-0.5">
                            {p.name}
                          </p>
                        )}
                      </div>
                    </div>

                    <div className="flex items-center gap-1 shrink-0">
                      {/* Move Up */}
                      <button
                        type="button"
                        disabled={idx === 0}
                        onClick={() => handleMovePreset(idx, 'up')}
                        className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700 disabled:opacity-20 disabled:cursor-not-allowed transition-all cursor-pointer"
                        title="ຍ້າຍຂຶ້ນ"
                      >
                        <ArrowUpIcon className="w-4 h-4 stroke-[2.2]" />
                      </button>

                      {/* Move Down */}
                      <button
                        type="button"
                        disabled={idx === presets.length - 1}
                        onClick={() => handleMovePreset(idx, 'down')}
                        className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700 disabled:opacity-20 disabled:cursor-not-allowed transition-all cursor-pointer"
                        title="ຍ້າຍລົງ"
                      >
                        <ArrowDownIcon className="w-4 h-4 stroke-[2.2]" />
                      </button>

                      {/* Edit */}
                      <button
                        type="button"
                        onClick={() => handleOpenEditPreset(p)}
                        className="p-1.5 rounded-lg text-amber-600 dark:text-amber-400 hover:bg-amber-50 dark:hover:bg-amber-500/20 transition-all cursor-pointer"
                        title="ແກ້ໄຂ"
                      >
                        <PencilSquareIcon className="w-4 h-4 stroke-[2.2]" />
                      </button>

                      {/* Delete */}
                      <button
                        type="button"
                        onClick={() => setPresetDeleteConfirmId(p.id)}
                        className="p-1.5 rounded-lg text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-500/20 transition-all cursor-pointer"
                        title="ລຶບ"
                      >
                        <TrashIcon className="w-4 h-4 stroke-[2.2]" />
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>

            {/* Bottom Done Button */}
            <div className="pt-2">
              <button
                type="button"
                onClick={() => {
                  setShowPresetsModal(false);
                  setShowPresetForm(false);
                  setEditingPreset(null);
                }}
                className="w-full py-2.5 rounded-xl bg-slate-900 dark:bg-white text-white dark:text-slate-900 text-xs sm:text-sm font-bold shadow-md hover:opacity-90 active:scale-98 transition-all cursor-pointer"
              >
                ສຳເລັດ
              </button>
            </div>
          </div>
        </BaseModal>
      )}

      {/* ══ DELETE PRESET CONFIRM MODAL ══ */}
      {presetDeleteConfirmId && (
        <BaseModal
          isOpen
          onClose={() => setPresetDeleteConfirmId(null)}
          title={<h3 className="text-lg font-black text-slate-900 dark:text-white">🗑️ ຢືນຢັນການລຶບລາຍການດ່ວນ</h3>}
          maxWidth="max-w-sm"
          width="w-[92%] md:w-full"
          bodyClassName="p-5 sm:p-6 bg-white dark:bg-slate-900"
        >
          <div className="text-center mb-5">
            <div className="w-14 h-14 bg-rose-100 dark:bg-rose-500/20 text-rose-500 rounded-full flex items-center justify-center mx-auto mb-3">
              <TrashIcon className="w-7 h-7 stroke-[2]" />
            </div>
            <p className="text-slate-700 dark:text-slate-200 text-sm font-bold">
              ທ່ານຕ້ອງການລຶບລາຍການດ່ວນນີ້ແທ້ຫຼືບໍ່?
            </p>
            <p className="text-xs text-slate-400 mt-1">
              (ລາຍການນີ້ຈະຖືກລຶບອອກຈາກປຸ່ມລັດເທິງໜ້າຈໍ)
            </p>
          </div>
          <div className="flex gap-2.5">
            <button
              type="button"
              onClick={() => setPresetDeleteConfirmId(null)}
              className="flex-1 py-2.5 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 font-bold hover:bg-slate-200 dark:hover:bg-slate-700 transition-colors text-sm cursor-pointer"
            >
              ຍົກເລີກ
            </button>
            <button
              type="button"
              onClick={() => handleDeletePreset(presetDeleteConfirmId)}
              className="flex-1 py-2.5 rounded-xl bg-rose-500 hover:bg-rose-600 text-white font-bold shadow-md shadow-rose-500/30 transition-all flex items-center justify-center text-sm cursor-pointer"
            >
              ລຶບເລີຍ
            </button>
          </div>
        </BaseModal>
      )}

    </div>
  );
}
