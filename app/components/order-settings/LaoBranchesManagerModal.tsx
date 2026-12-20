'use client';

import React, { useEffect, useMemo, useState } from 'react';
import {
  Database,
  Search,
  Plus,
  Pencil,
  Trash2,
  Check,
  X,
  RefreshCw,
  Loader2,
  MapPin,
} from 'lucide-react';
import { BaseModal } from '@/app/components/BaseModal';
import {
  type CustomLaoBranch,
  LAO_STANDARD_PROVINCES,
  cleanVillageForDirectory,
  stripDistrictPrefix,
  stripProvincePrefix,
  inferProvinceFromDistrict,
} from '@/app/lib/laoAddressSmart';
import {
  fetchCustomLaoBranches,
  saveCustomLaoBranch,
  updateCustomLaoBranch,
  deleteCustomLaoBranch,
} from '@/app/lib/laoBranchesStore';

export function LaoBranchesManagerModal({
  isOpen,
  onClose,
}: {
  isOpen: boolean;
  onClose: () => void;
}) {
  const [branches, setBranches] = useState<CustomLaoBranch[]>([]);
  const [loading, setLoading] = useState(false);
  const [search, setSearch] = useState('');
  const [provinceFilter, setProvinceFilter] = useState('all');
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; msg: string } | null>(null);

  // Add new branch form
  const [showAddForm, setShowAddForm] = useState(false);
  const [newVillage, setNewVillage] = useState('');
  const [newDistrict, setNewDistrict] = useState('');
  const [newProvince, setNewProvince] = useState('');
  const [newTransport, setNewTransport] = useState('ອານຸສິດ');
  const [savingNew, setSavingNew] = useState(false);

  // Inline edit state
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editVillage, setEditVillage] = useState('');
  const [editDistrict, setEditDistrict] = useState('');
  const [editProvince, setEditProvince] = useState('');
  const [editTransport, setEditTransport] = useState('');
  const [savingEdit, setSavingEdit] = useState(false);

  // Inline delete confirm state
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const showNotice = (type: 'success' | 'error', msg: string) => {
    setFeedback({ type, msg });
    setTimeout(() => setFeedback(null), 2800);
  };

  const loadBranches = async () => {
    setLoading(true);
    try {
      const rows = await fetchCustomLaoBranches({ force: true });
      setBranches(rows);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (isOpen) {
      void loadBranches();
    }
  }, [isOpen]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return branches.filter((b) => {
      if (provinceFilter !== 'all' && stripProvincePrefix(b.province) !== provinceFilter) {
        return false;
      }
      if (!q) return true;
      const hay = `${b.village} ${b.district} ${b.province} ${b.transport || ''} ${b.shop_id || ''}`.toLowerCase();
      return hay.includes(q);
    });
  }, [branches, search, provinceFilter]);

  const handleAddBranch = async () => {
    const v = cleanVillageForDirectory(newVillage);
    const d = stripDistrictPrefix(newDistrict);
    const p = stripProvincePrefix(newProvince);
    if (v.length < 2 || d.length < 2 || p.length < 2) {
      showNotice('error', 'ກະລຸນາປ້ອນ ບ້ານ/ສາຂາ, ເມືອງ ແລະ ແຂວງ ໃຫ້ຄົບ');
      return;
    }
    setSavingNew(true);
    try {
      const res = await saveCustomLaoBranch({
        village: v,
        district: d,
        province: p,
        transport: newTransport || null,
        shopId: 'namfon',
      });
      if (!res.ok) {
        showNotice('error', res.error || 'ເພີ່ມສາຂາບໍ່ສຳເລັດ');
        return;
      }
      setNewVillage('');
      setNewDistrict('');
      setNewProvince('');
      setShowAddForm(false);
      await loadBranches();
      showNotice(
        'success',
        res.alreadyExists
          ? `ສາຂາ "${v}" ມີໃນຖານຂໍ້ມູນແລ້ວ`
          : `ເພີ່ມສາຂາ "${v}" ເຂົ້າຖານຂໍ້ມູນສຳເລັດ`
      );
    } finally {
      setSavingNew(false);
    }
  };

  const startEdit = (b: CustomLaoBranch) => {
    if (!b.id) return;
    setEditingId(b.id);
    setEditVillage(b.village);
    setEditDistrict(b.district);
    setEditProvince(stripProvincePrefix(b.province));
    setEditTransport(b.transport || '');
    setConfirmDeleteId(null);
  };

  const handleSaveEdit = async () => {
    if (!editingId) return;
    setSavingEdit(true);
    try {
      const res = await updateCustomLaoBranch(editingId, {
        village: editVillage,
        district: editDistrict,
        province: editProvince,
        transport: editTransport || null,
      });
      if (!res.ok) {
        showNotice('error', res.error || 'ແກ້ໄຂບໍ່ສຳເລັດ');
        return;
      }
      setEditingId(null);
      await loadBranches();
      showNotice('success', 'ແກ້ໄຂຂໍ້ມູນສາຂາສຳເລັດ');
    } finally {
      setSavingEdit(false);
    }
  };

  const handleConfirmDelete = async (id: string) => {
    setDeletingId(id);
    try {
      const res = await deleteCustomLaoBranch(id);
      if (!res.ok) {
        showNotice('error', res.error || 'ລຶບບໍ່ສຳເລັດ');
        return;
      }
      setBranches((prev) => prev.filter((b) => b.id !== id));
      setConfirmDeleteId(null);
      showNotice('success', 'ລຶບສາຂາອອກຈາກຖານຂໍ້ມູນແລ້ວ');
    } finally {
      setDeletingId(null);
    }
  };

  return (
    <BaseModal
      isOpen={isOpen}
      onClose={onClose}
      title={`ຖານຂໍ້ມູນສາຂາຂົນສົ່ງລາວ (${branches.length})`}
      icon={<Database className="w-5 h-5 text-violet-600" />}
      maxWidth="max-w-xl"
    >
      <div className="space-y-3">
        {feedback && (
          <div
            className={`px-3 py-2 rounded-xl text-xs font-extrabold border ${
              feedback.type === 'success'
                ? 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/50 dark:text-emerald-300 dark:border-emerald-800'
                : 'bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-950/50 dark:text-rose-300 dark:border-rose-800'
            }`}
          >
            {feedback.msg}
          </div>
        )}

        {/* Search + Filter + Add/Refresh Toolbar */}
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative flex-1 min-w-[160px]">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="ຄົ້ນຫາ ບ້ານ/ສາຂາ, ເມືອງ, ຮ້ານ..."
              className="w-full h-9 pl-8 pr-3 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-800 dark:text-white outline-none focus:border-violet-500"
            />
          </div>
          <select
            value={provinceFilter}
            onChange={(e) => setProvinceFilter(e.target.value)}
            className="h-9 px-2.5 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs font-bold text-slate-700 dark:text-slate-200 outline-none focus:border-violet-500"
          >
            <option value="all">ທຸກແຂວງ ({branches.length})</option>
            {LAO_STANDARD_PROVINCES.map((p) => (
              <option key={p} value={p}>
                {p}
              </option>
            ))}
          </select>
          <button
            type="button"
            onClick={() => setShowAddForm((prev) => !prev)}
            className="h-9 px-3 rounded-xl bg-violet-600 hover:bg-violet-700 text-white text-xs font-extrabold inline-flex items-center gap-1 cursor-pointer active:scale-95"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>ເພີ່ມ</span>
          </button>
          <button
            type="button"
            disabled={loading}
            onClick={() => void loadBranches()}
            className="h-9 w-9 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-600 dark:text-slate-300 inline-flex items-center justify-center cursor-pointer active:scale-95 disabled:opacity-50"
            title="ໂຫຼດໃໝ່"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          </button>
        </div>

        {/* Add New Branch Form */}
        {showAddForm && (
          <div className="p-3 rounded-2xl bg-violet-50/70 dark:bg-violet-950/30 border border-violet-200 dark:border-violet-800/70 space-y-2.5">
            <div className="text-xs font-extrabold text-violet-900 dark:text-violet-200 flex items-center gap-1.5">
              <Plus className="w-3.5 h-3.5" />
              <span>ເພີ່ມສາຂາ / ບ້ານໃໝ່ເຂົ້າຖານຂໍ້ມູນກາງ</span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <input
                type="text"
                value={newVillage}
                onChange={(e) => setNewVillage(e.target.value)}
                onBlur={() => setNewVillage((prev) => cleanVillageForDirectory(prev))}
                placeholder="ບ້ານ / ສາຂາ (ເຊັ່ນ: ຫຼັກ36)"
                className="h-9 px-3 rounded-xl bg-white dark:bg-slate-900 border border-violet-200 dark:border-slate-700 text-xs font-semibold outline-none focus:border-violet-500"
              />
              <input
                type="text"
                value={newDistrict}
                onChange={(e) => setNewDistrict(e.target.value)}
                onBlur={() => {
                  const cleaned = stripDistrictPrefix(newDistrict);
                  setNewDistrict(cleaned);
                  if (cleaned && !newProvince) {
                    const inferred = inferProvinceFromDistrict(cleaned);
                    if (inferred) {
                      setNewDistrict(inferred.district);
                      setNewProvince(inferred.province);
                    }
                  }
                }}
                placeholder="ເມືອງ (ເຊັ່ນ: ປາກຊ່ອງ)"
                className="h-9 px-3 rounded-xl bg-white dark:bg-slate-900 border border-violet-200 dark:border-slate-700 text-xs font-semibold outline-none focus:border-violet-500"
              />
              <select
                value={newProvince}
                onChange={(e) => setNewProvince(e.target.value)}
                className="h-9 px-3 rounded-xl bg-white dark:bg-slate-900 border border-violet-200 dark:border-slate-700 text-xs font-semibold outline-none focus:border-violet-500"
              >
                <option value="">-- ເລືອກແຂວງ --</option>
                {LAO_STANDARD_PROVINCES.map((p) => (
                  <option key={p} value={p}>
                    {p}
                  </option>
                ))}
              </select>
              <select
                value={newTransport}
                onChange={(e) => setNewTransport(e.target.value)}
                className="h-9 px-3 rounded-xl bg-white dark:bg-slate-900 border border-violet-200 dark:border-slate-700 text-xs font-semibold outline-none focus:border-violet-500"
              >
                <option value="ອານຸສິດ">ອານຸສິດ</option>
                <option value="ຮຸ່ງອາລຸນ">ຮຸ່ງອາລຸນ</option>
                <option value="">ທົ່ວໄປ (ທຸກຂົນສົ່ງ)</option>
              </select>
            </div>
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowAddForm(false)}
                className="h-8 px-3 rounded-lg bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs font-bold text-slate-600 dark:text-slate-300 cursor-pointer"
              >
                ຍົກເລີກ
              </button>
              <button
                type="button"
                disabled={savingNew}
                onClick={() => void handleAddBranch()}
                className="h-8 px-4 rounded-lg bg-violet-600 hover:bg-violet-700 text-white text-xs font-extrabold inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
              >
                {savingNew ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Check className="w-3.5 h-3.5" />}
                <span>ບັນທຶກສາຂາ</span>
              </button>
            </div>
          </div>
        )}

        {/* Learned Branches List */}
        <div className="max-h-[52vh] overflow-y-auto rounded-2xl border border-slate-200/80 dark:border-slate-700/80 divide-y divide-slate-100 dark:divide-slate-800 bg-white dark:bg-slate-900/60">
          {loading && branches.length === 0 ? (
            <div className="py-12 flex flex-col items-center gap-2 text-slate-400 text-xs font-bold">
              <Loader2 className="w-5 h-5 animate-spin text-violet-500" />
              <span>ກຳລັງໂຫຼດຂໍ້ມູນສາຂາ...</span>
            </div>
          ) : filtered.length === 0 ? (
            <div className="py-10 text-center text-xs font-semibold text-slate-400">
              ບໍ່ພົບສາຂາທີ່ຄົ້ນຫາ
            </div>
          ) : (
            filtered.map((b, idx) => {
              const rowId = b.id || `${b.village}-${b.district}-${idx}`;
              const isEditing = Boolean(b.id && editingId === b.id);
              const isConfirmingDel = Boolean(b.id && confirmDeleteId === b.id);

              if (isEditing) {
                return (
                  <div key={rowId} className="p-2.5 bg-blue-50/50 dark:bg-blue-950/20 space-y-2">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                      <input
                        type="text"
                        value={editVillage}
                        onChange={(e) => setEditVillage(e.target.value)}
                        className="h-8 px-2.5 rounded-lg bg-white dark:bg-slate-900 border border-blue-300 dark:border-slate-700 text-xs font-bold outline-none"
                        placeholder="ບ້ານ / ສາຂາ"
                      />
                      <input
                        type="text"
                        value={editDistrict}
                        onChange={(e) => setEditDistrict(e.target.value)}
                        className="h-8 px-2.5 rounded-lg bg-white dark:bg-slate-900 border border-blue-300 dark:border-slate-700 text-xs font-bold outline-none"
                        placeholder="ເມືອງ"
                      />
                      <select
                        value={editProvince}
                        onChange={(e) => setEditProvince(e.target.value)}
                        className="h-8 px-2.5 rounded-lg bg-white dark:bg-slate-900 border border-blue-300 dark:border-slate-700 text-xs font-bold outline-none"
                      >
                        {LAO_STANDARD_PROVINCES.map((p) => (
                          <option key={p} value={p}>
                            {p}
                          </option>
                        ))}
                      </select>
                      <select
                        value={editTransport}
                        onChange={(e) => setEditTransport(e.target.value)}
                        className="h-8 px-2.5 rounded-lg bg-white dark:bg-slate-900 border border-blue-300 dark:border-slate-700 text-xs font-bold outline-none"
                      >
                        <option value="ອານຸສິດ">ອານຸສິດ</option>
                        <option value="ຮຸ່ງອາລຸນ">ຮຸ່ງອາລຸນ</option>
                        <option value="">ທົ່ວໄປ</option>
                      </select>
                    </div>
                    <div className="flex items-center justify-end gap-1.5">
                      <button
                        type="button"
                        onClick={() => setEditingId(null)}
                        className="h-7 px-2.5 rounded-lg bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-[11px] font-bold text-slate-600 dark:text-slate-300 cursor-pointer"
                      >
                        ຍົກເລີກ
                      </button>
                      <button
                        type="button"
                        disabled={savingEdit}
                        onClick={() => void handleSaveEdit()}
                        className="h-7 px-3 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-[11px] font-extrabold inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
                      >
                        {savingEdit ? <Loader2 className="w-3 h-3 animate-spin" /> : <Check className="w-3 h-3" />}
                        <span>ບັນທຶກ</span>
                      </button>
                    </div>
                  </div>
                );
              }

              return (
                <div
                  key={rowId}
                  className="px-3 py-2.5 flex items-center justify-between gap-2 hover:bg-slate-50/70 dark:hover:bg-slate-800/40 transition-colors"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <MapPin className="w-3.5 h-3.5 text-violet-500 shrink-0" />
                      <span className="text-xs font-extrabold text-slate-900 dark:text-white truncate">
                        {b.village}
                      </span>
                      {b.transport && (
                        <span className="px-1.5 py-0.5 rounded-md bg-rose-50 dark:bg-rose-500/15 text-rose-700 dark:text-rose-300 text-[9.5px] font-extrabold">
                          {b.transport}
                        </span>
                      )}
                      {b.shop_id && (
                        <span className="text-[9.5px] font-mono font-bold text-slate-400">
                          @{b.shop_id}
                        </span>
                      )}
                    </div>
                    <p className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 pl-5 truncate">
                      ເມືອງ {b.district} • {b.province}
                    </p>
                  </div>

                  {b.id && (
                    <div className="flex items-center gap-1 shrink-0">
                      {isConfirmingDel ? (
                        <>
                          <button
                            type="button"
                            disabled={deletingId === b.id}
                            onClick={() => void handleConfirmDelete(b.id!)}
                            className="h-7 px-2 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-[10.5px] font-extrabold inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
                          >
                            {deletingId === b.id ? (
                              <Loader2 className="w-3 h-3 animate-spin" />
                            ) : (
                              <span>ຢືນຢັນລຶບ</span>
                            )}
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(null)}
                            className="h-7 w-7 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-500 inline-flex items-center justify-center cursor-pointer"
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        </>
                      ) : (
                        <>
                          <button
                            type="button"
                            onClick={() => startEdit(b)}
                            className="h-7 w-7 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-blue-50 dark:hover:bg-blue-950/50 text-slate-600 dark:text-slate-300 hover:text-blue-600 inline-flex items-center justify-center cursor-pointer"
                            title="ແກ້ໄຂ"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(b.id!)}
                            className="h-7 w-7 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-rose-50 dark:hover:bg-rose-950/50 text-slate-600 dark:text-slate-300 hover:text-rose-600 inline-flex items-center justify-center cursor-pointer"
                            title="ລຶບ"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </>
                      )}
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>
      </div>
    </BaseModal>
  );
}
