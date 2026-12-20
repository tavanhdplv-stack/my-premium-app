'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  ChevronLeft,
  ChevronRight,
  FolderPlus,
  LayoutGrid,
  Loader2,
  Package,
  Pencil,
  Plus,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import { BaseModal } from '../BaseModal';
import {
  MAX_CATEGORY_NAME_LENGTH,
  SUGGESTED_STOCK_CATEGORIES,
  categoryExists,
  getCategoryTone,
  sanitizeCategoryName,
} from '@/app/lib/stockCategories';

export interface CategoryManagerItem {
  id: string;
  itemName: string;
  imageUrl: string;
  category: string;
  quantity: number;
}

interface StockCategoryManagerProps {
  isOpen: boolean;
  onClose: () => void;
  categories: string[];
  items: CategoryManagerItem[];
  /** Open directly into the product picker of this category */
  initialAssignCategory?: string | null;
  autoFocusCreate?: boolean;
  onCreate: (name: string) => Promise<boolean>;
  onRename: (oldName: string, newName: string) => Promise<boolean>;
  onDelete: (name: string) => Promise<boolean>;
  onAssign: (name: string, selectedIds: string[]) => Promise<boolean>;
}

type PickerFilter = 'all' | 'uncategorized' | 'selected';

export function StockCategoryManager({
  isOpen,
  onClose,
  categories,
  items,
  initialAssignCategory = null,
  autoFocusCreate = false,
  onCreate,
  onRename,
  onDelete,
  onAssign,
}: StockCategoryManagerProps) {
  const [assignTarget, setAssignTarget] = useState<string | null>(initialAssignCategory);
  const [newName, setNewName] = useState('');
  const [createError, setCreateError] = useState('');
  const [busy, setBusy] = useState(false);
  const [editingName, setEditingName] = useState<string | null>(null);
  const [editValue, setEditValue] = useState('');
  const [editError, setEditError] = useState('');
  const [confirmDelete, setConfirmDelete] = useState<string | null>(null);
  const createInputRef = useRef<HTMLInputElement>(null);

  // Product picker state
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [pickerSearch, setPickerSearch] = useState('');
  const [pickerFilter, setPickerFilter] = useState<PickerFilter>('all');

  const counts = useMemo(() => {
    const map = new Map<string, number>();
    for (const it of items) {
      if (!it.category) continue;
      map.set(it.category, (map.get(it.category) || 0) + 1);
    }
    return map;
  }, [items]);
  const uncategorizedCount = items.filter((it) => !it.category).length;

  useEffect(() => {
    if (isOpen && autoFocusCreate && !assignTarget) {
      const t = setTimeout(() => createInputRef.current?.focus(), 250);
      return () => clearTimeout(t);
    }
  }, [isOpen, autoFocusCreate, assignTarget]);

  const openPicker = (name: string) => {
    setAssignTarget(name);
    setSelectedIds(new Set(items.filter((it) => it.category === name).map((it) => it.id)));
    setPickerSearch('');
    setPickerFilter('all');
  };

  // Pre-select products when opened straight into a category picker
  const initialisedRef = useRef(false);
  useEffect(() => {
    if (!initialisedRef.current && initialAssignCategory) {
      initialisedRef.current = true;
      setSelectedIds(
        new Set(items.filter((it) => it.category === initialAssignCategory).map((it) => it.id))
      );
    }
  }, [initialAssignCategory, items]);

  const handleCreate = async (raw?: string) => {
    const name = sanitizeCategoryName(raw ?? newName);
    if (!name) {
      setCreateError('ກະລຸນາໃສ່ຊື່ໝວດໝູ່');
      return;
    }
    if (categoryExists(categories, name)) {
      setCreateError('ມີໝວດນີ້ແລ້ວ');
      return;
    }
    setBusy(true);
    setCreateError('');
    const ok = await onCreate(name);
    setBusy(false);
    if (ok) {
      setNewName('');
      openPicker(name);
    } else {
      setCreateError('ບັນທຶກບໍ່ສຳເລັດ ກະລຸນາລອງໃໝ່');
    }
  };

  const handleRename = async (oldName: string) => {
    const next = sanitizeCategoryName(editValue);
    if (!next) {
      setEditError('ກະລຸນາໃສ່ຊື່ໝວດໝູ່');
      return;
    }
    if (next === oldName) {
      setEditingName(null);
      return;
    }
    if (categoryExists(categories.filter((c) => c !== oldName), next)) {
      setEditError('ມີໝວດນີ້ແລ້ວ');
      return;
    }
    setBusy(true);
    const ok = await onRename(oldName, next);
    setBusy(false);
    if (ok) {
      setEditingName(null);
      setEditError('');
    } else {
      setEditError('ບັນທຶກບໍ່ສຳເລັດ');
    }
  };

  const handleDelete = async (name: string) => {
    setBusy(true);
    await onDelete(name);
    setBusy(false);
    setConfirmDelete(null);
  };

  const handleSaveAssign = async () => {
    if (!assignTarget) return;
    setBusy(true);
    const ok = await onAssign(assignTarget, Array.from(selectedIds));
    setBusy(false);
    if (ok) setAssignTarget(null);
  };

  const pickerItems = useMemo(() => {
    const q = pickerSearch.trim().toLowerCase();
    return items.filter((it) => {
      if (q && !(it.itemName || '').toLowerCase().includes(q)) return false;
      if (pickerFilter === 'uncategorized') return !it.category || selectedIds.has(it.id);
      if (pickerFilter === 'selected') return selectedIds.has(it.id);
      return true;
    });
  }, [items, pickerSearch, pickerFilter, selectedIds]);

  const toggleSelect = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const unusedSuggestions = SUGGESTED_STOCK_CATEGORIES.filter((s) => !categoryExists(categories, s));

  // ─────────────────────────── Product picker view ───────────────────────────
  if (assignTarget) {
    const tone = getCategoryTone(assignTarget);
    const originalIds = new Set(items.filter((it) => it.category === assignTarget).map((it) => it.id));
    const changed =
      selectedIds.size !== originalIds.size || Array.from(selectedIds).some((id) => !originalIds.has(id));
    const allVisibleSelected = pickerItems.length > 0 && pickerItems.every((it) => selectedIds.has(it.id));

    return (
      <BaseModal
        isOpen={isOpen}
        onClose={() => (busy ? undefined : setAssignTarget(null))}
        title={
          <div className="flex items-center gap-2 min-w-0">
            <button
              type="button"
              onClick={() => setAssignTarget(null)}
              className="w-8 h-8 -ml-1 rounded-full flex items-center justify-center text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 shrink-0 cursor-pointer"
              aria-label="ກັບຄືນ"
            >
              <ChevronLeft size={18} />
            </button>
            <div className="min-w-0">
              <p className="text-[15px] font-black text-slate-900 dark:text-white leading-tight truncate">
                ເລືອກສິນຄ້າເຂົ້າໝວດ
              </p>
              <p className={`text-[11.5px] font-bold truncate ${tone.text}`}>{assignTarget}</p>
            </div>
          </div>
        }
        maxWidth="max-w-lg"
        maxHeight="max-h-[92vh]"
        width="w-[96vw] sm:w-full"
        bodyClassName="p-0 bg-slate-50/80 dark:bg-slate-950/60"
        headerBottom={
          <div className="px-4 pb-3 space-y-2.5">
            <div className="relative">
              <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={pickerSearch}
                onChange={(e) => setPickerSearch(e.target.value)}
                placeholder="ຄົ້ນຫາສິນຄ້າ..."
                className="w-full h-10 pl-10 pr-9 rounded-2xl bg-slate-100 dark:bg-slate-800 text-sm font-semibold text-slate-800 dark:text-white placeholder-slate-400 outline-none focus:ring-2 focus:ring-teal-500/40"
              />
              {pickerSearch && (
                <button
                  type="button"
                  onClick={() => setPickerSearch('')}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 w-6 h-6 rounded-full bg-slate-200 dark:bg-slate-700 text-slate-500 flex items-center justify-center"
                  aria-label="ລ້າງ"
                >
                  <X size={12} />
                </button>
              )}
            </div>
            <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
              {(
                [
                  { id: 'all', label: `ທັງໝົດ ${items.length}` },
                  { id: 'uncategorized', label: `ຍັງບໍ່ມີໝວດ ${uncategorizedCount}` },
                  { id: 'selected', label: `ເລືອກແລ້ວ ${selectedIds.size}` },
                ] as const
              ).map((f) => (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => setPickerFilter(f.id)}
                  className={`shrink-0 px-3.5 h-8 rounded-full text-xs font-extrabold transition-all cursor-pointer ${
                    pickerFilter === f.id
                      ? 'bg-slate-900 text-white dark:bg-white dark:text-slate-900 shadow-sm'
                      : 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300'
                  }`}
                >
                  {f.label}
                </button>
              ))}
              <button
                type="button"
                onClick={() =>
                  setSelectedIds((prev) => {
                    const next = new Set(prev);
                    if (allVisibleSelected) pickerItems.forEach((it) => next.delete(it.id));
                    else pickerItems.forEach((it) => next.add(it.id));
                    return next;
                  })
                }
                className="ml-auto shrink-0 px-3 h-8 rounded-full text-xs font-extrabold text-teal-700 dark:text-teal-300 hover:bg-teal-50 dark:hover:bg-teal-500/10 cursor-pointer"
              >
                {allVisibleSelected ? 'ຍົກເລີກທັງໝົດ' : 'ເລືອກທັງໝົດ'}
              </button>
            </div>
          </div>
        }
        footer={
          <div className="flex items-center gap-2 w-full">
            <div className="min-w-0 flex-1">
              <p className="text-[11px] font-bold text-slate-400">ເລືອກແລ້ວ</p>
              <p className="text-sm font-black text-slate-900 dark:text-white tabular-nums">
                {selectedIds.size} ລາຍການ
              </p>
            </div>
            <button
              type="button"
              disabled={busy || !changed}
              onClick={handleSaveAssign}
              className="h-11 px-6 rounded-2xl bg-gradient-to-r from-teal-600 to-emerald-600 text-white text-sm font-extrabold shadow-lg shadow-teal-600/25 flex items-center gap-2 active:scale-[0.97] transition-all disabled:opacity-40 disabled:shadow-none cursor-pointer"
            >
              {busy ? <Loader2 size={16} className="animate-spin" /> : <Check size={16} strokeWidth={3} />}
              ບັນທຶກ
            </button>
          </div>
        }
      >
        {pickerItems.length === 0 ? (
          <div className="flex flex-col items-center justify-center gap-2 py-16 text-slate-400">
            <Package size={36} strokeWidth={1.5} />
            <p className="text-sm font-semibold">ບໍ່ພົບສິນຄ້າ</p>
          </div>
        ) : (
          <div className="grid grid-cols-3 sm:grid-cols-4 gap-2.5 p-3.5">
            {pickerItems.map((it) => {
              const picked = selectedIds.has(it.id);
              const otherCategory = it.category && it.category !== assignTarget ? it.category : '';
              return (
                <button
                  key={it.id}
                  type="button"
                  onClick={() => toggleSelect(it.id)}
                  className={`relative text-left rounded-2xl overflow-hidden bg-white dark:bg-slate-900 transition-all active:scale-[0.96] cursor-pointer ${
                    picked
                      ? 'ring-[2.5px] ring-teal-500 shadow-md shadow-teal-500/20'
                      : 'ring-1 ring-slate-200/80 dark:ring-white/10'
                  }`}
                >
                  <div className="aspect-square bg-slate-100 dark:bg-slate-800 flex items-center justify-center">
                    {it.imageUrl ? (
                      <img src={it.imageUrl} alt="" loading="lazy" className="w-full h-full object-cover" />
                    ) : (
                      <Package size={22} className="text-slate-300" />
                    )}
                  </div>
                  <span
                    className={`absolute top-1.5 right-1.5 w-6 h-6 rounded-full flex items-center justify-center transition-all ${
                      picked
                        ? 'bg-teal-500 text-white scale-100 shadow'
                        : 'bg-white/90 dark:bg-slate-900/90 ring-1 ring-slate-300 dark:ring-slate-600 text-transparent'
                    }`}
                  >
                    <Check size={13} strokeWidth={3.5} />
                  </span>
                  <div className="px-2 py-1.5">
                    <p className="text-[11px] font-bold text-slate-800 dark:text-slate-100 leading-tight line-clamp-2 min-h-[26px]">
                      {it.itemName || 'ສິນຄ້າ'}
                    </p>
                    {otherCategory && (
                      <p className="text-[9.5px] font-semibold text-slate-400 truncate mt-0.5">↪ {otherCategory}</p>
                    )}
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </BaseModal>
    );
  }

  // ─────────────────────────── Category list view ───────────────────────────
  return (
    <BaseModal
      isOpen={isOpen}
      onClose={() => (busy ? undefined : onClose())}
      title={
        <div className="min-w-0">
          <p className="text-[15px] font-black text-slate-900 dark:text-white leading-tight">ໝວດໝູ່ສິນຄ້າ</p>
          <p className="text-[11.5px] font-semibold text-slate-400">
            {categories.length} ໝວດ · {items.length} ສິນຄ້າ
          </p>
        </div>
      }
      icon={
        <span className="w-9 h-9 rounded-2xl bg-gradient-to-br from-teal-500 to-emerald-600 text-white flex items-center justify-center shadow-md shadow-teal-500/25">
          <LayoutGrid size={18} />
        </span>
      }
      maxWidth="max-w-lg"
      maxHeight="max-h-[92vh]"
      width="w-[96vw] sm:w-full"
      bodyClassName="p-4 space-y-4 bg-slate-50/80 dark:bg-slate-950/60"
    >
      {/* Create */}
      <div className="rounded-3xl bg-white dark:bg-slate-900 p-3.5 ring-1 ring-slate-200/80 dark:ring-white/10 shadow-sm space-y-3">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void handleCreate();
          }}
          className="flex items-center gap-2"
        >
          <div className="relative flex-1 min-w-0">
            <FolderPlus className="w-4 h-4 text-teal-600 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              ref={createInputRef}
              type="text"
              value={newName}
              maxLength={MAX_CATEGORY_NAME_LENGTH}
              onChange={(e) => {
                setNewName(e.target.value.replace(/[[\]]/g, ''));
                setCreateError('');
              }}
              placeholder="ຊື່ໝວດໝູ່ໃໝ່..."
              enterKeyHint="done"
              style={{ fontSize: '16px' }}
              className="w-full h-12 pl-10 pr-3 rounded-2xl bg-slate-100 dark:bg-slate-800 font-bold text-slate-900 dark:text-white placeholder-slate-400 placeholder:font-semibold outline-none focus:ring-2 focus:ring-teal-500/40 focus:bg-white dark:focus:bg-slate-800 transition-all"
            />
          </div>
          <button
            type="submit"
            disabled={busy || !sanitizeCategoryName(newName)}
            className="h-12 px-5 rounded-2xl bg-gradient-to-r from-teal-600 to-emerald-600 text-white text-sm font-extrabold shadow-lg shadow-teal-600/25 flex items-center gap-1.5 active:scale-[0.96] transition-all disabled:opacity-40 disabled:shadow-none shrink-0 cursor-pointer"
          >
            {busy ? <Loader2 size={16} className="animate-spin" /> : <Plus size={17} strokeWidth={3} />}
            ເພີ່ມ
          </button>
        </form>
        {createError && <p className="text-xs font-bold text-rose-500 px-1">{createError}</p>}
        {unusedSuggestions.length > 0 && (
          <div className="flex flex-wrap gap-1.5">
            {unusedSuggestions.map((s) => (
              <button
                key={s}
                type="button"
                disabled={busy}
                onClick={() => void handleCreate(s)}
                className="px-3 h-8 rounded-full bg-slate-100 dark:bg-slate-800 text-xs font-bold text-slate-600 dark:text-slate-300 hover:bg-teal-50 hover:text-teal-700 dark:hover:bg-teal-500/15 dark:hover:text-teal-300 transition-colors cursor-pointer"
              >
                + {s}
              </button>
            ))}
          </div>
        )}
      </div>

      {/* List */}
      {categories.length === 0 ? (
        <div className="flex flex-col items-center text-center gap-2 py-8 px-6">
          <span className="w-14 h-14 rounded-3xl bg-teal-50 dark:bg-teal-500/10 text-teal-600 flex items-center justify-center">
            <LayoutGrid size={26} />
          </span>
          <p className="text-sm font-black text-slate-800 dark:text-white">ຍັງບໍ່ມີໝວດໝູ່</p>
          <p className="text-xs font-medium text-slate-400 leading-relaxed">
            ສ້າງໝວດໝູ່ ແລ້ວເລືອກສິນຄ້າທີ່ມີຢູ່ແລ້ວເຂົ້າໝວດໄດ້ທັນທີ
            <br />
            ລູກຄ້າຈະເຫັນໝວດໝູ່ໃນໜ້າຮ້ານອັດຕະໂນມັດ
          </p>
        </div>
      ) : (
        <div className="rounded-3xl bg-white dark:bg-slate-900 ring-1 ring-slate-200/80 dark:ring-white/10 shadow-sm overflow-hidden divide-y divide-slate-100 dark:divide-white/5">
          {categories.map((name) => {
            const tone = getCategoryTone(name);
            const count = counts.get(name) || 0;
            const isEditing = editingName === name;
            const isConfirming = confirmDelete === name;

            if (isEditing) {
              return (
                <div key={name} className="p-3 space-y-1.5">
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      void handleRename(name);
                    }}
                    className="flex items-center gap-2"
                  >
                    <input
                      autoFocus
                      type="text"
                      value={editValue}
                      maxLength={MAX_CATEGORY_NAME_LENGTH}
                      onChange={(e) => {
                        setEditValue(e.target.value.replace(/[[\]]/g, ''));
                        setEditError('');
                      }}
                      style={{ fontSize: '16px' }}
                      className="flex-1 min-w-0 h-11 px-3.5 rounded-2xl bg-slate-100 dark:bg-slate-800 font-bold text-slate-900 dark:text-white outline-none focus:ring-2 focus:ring-teal-500/40"
                    />
                    <button
                      type="submit"
                      disabled={busy}
                      className="w-11 h-11 rounded-2xl bg-teal-600 text-white flex items-center justify-center shrink-0 active:scale-95 disabled:opacity-50 cursor-pointer"
                      aria-label="ບັນທຶກ"
                    >
                      {busy ? <Loader2 size={16} className="animate-spin" /> : <Check size={18} strokeWidth={3} />}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setEditingName(null);
                        setEditError('');
                      }}
                      className="w-11 h-11 rounded-2xl bg-slate-100 dark:bg-slate-800 text-slate-500 flex items-center justify-center shrink-0 cursor-pointer"
                      aria-label="ຍົກເລີກ"
                    >
                      <X size={18} />
                    </button>
                  </form>
                  {editError && <p className="text-xs font-bold text-rose-500 px-1">{editError}</p>}
                </div>
              );
            }

            if (isConfirming) {
              return (
                <div key={name} className="p-3 flex items-center gap-2 bg-rose-50/70 dark:bg-rose-500/10">
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-black text-rose-700 dark:text-rose-300 truncate">ລຶບໝວດ “{name}”?</p>
                    <p className="text-[11px] font-semibold text-rose-600/80 dark:text-rose-300/80">
                      {count > 0 ? `ສິນຄ້າ ${count} ລາຍການຈະບໍ່ຖືກລຶບ (ພຽງແຕ່ອອກຈາກໝວດ)` : 'ໝວດນີ້ບໍ່ມີສິນຄ້າ'}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setConfirmDelete(null)}
                    className="h-9 px-3 rounded-xl bg-white dark:bg-slate-800 text-xs font-bold text-slate-600 dark:text-slate-300 ring-1 ring-slate-200 dark:ring-white/10 cursor-pointer"
                  >
                    ຍົກເລີກ
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void handleDelete(name)}
                    className="h-9 px-3.5 rounded-xl bg-rose-600 text-white text-xs font-extrabold flex items-center gap-1 active:scale-95 disabled:opacity-50 cursor-pointer"
                  >
                    {busy ? <Loader2 size={13} className="animate-spin" /> : <Trash2 size={13} />}
                    ລຶບ
                  </button>
                </div>
              );
            }

            return (
              <div key={name} className="flex items-center gap-1 pr-2 hover:bg-slate-50/80 dark:hover:bg-white/[0.03] transition-colors">
                <button
                  type="button"
                  onClick={() => openPicker(name)}
                  className="flex-1 min-w-0 flex items-center gap-3 p-3 text-left cursor-pointer"
                >
                  <span className={`w-10 h-10 rounded-2xl ${tone.bg} ${tone.text} flex items-center justify-center text-base font-black shrink-0`}>
                    {Array.from(name)[0]}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-sm font-extrabold text-slate-900 dark:text-white truncate">{name}</span>
                    <span className="block text-[11.5px] font-semibold text-slate-400">
                      {count > 0 ? `${count} ສິນຄ້າ` : 'ແຕະເພື່ອເລືອກສິນຄ້າ'}
                    </span>
                  </span>
                  <ChevronRight size={17} className="text-slate-300 shrink-0" />
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setEditingName(name);
                    setEditValue(name);
                    setEditError('');
                    setConfirmDelete(null);
                  }}
                  className="w-9 h-9 rounded-xl text-slate-400 hover:text-teal-600 hover:bg-teal-50 dark:hover:bg-teal-500/10 flex items-center justify-center shrink-0 cursor-pointer"
                  aria-label="ປ່ຽນຊື່"
                >
                  <Pencil size={15} />
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setConfirmDelete(name);
                    setEditingName(null);
                  }}
                  className="w-9 h-9 rounded-xl text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-500/10 flex items-center justify-center shrink-0 cursor-pointer"
                  aria-label="ລຶບ"
                >
                  <Trash2 size={15} />
                </button>
              </div>
            );
          })}
        </div>
      )}
    </BaseModal>
  );
}
