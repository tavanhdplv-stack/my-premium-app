'use client';

import React, { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import { supabase } from '@/app/lib/supabase';
import {
  getCurrentShopSlug,
  filterNotesForCurrentShop,
  isSystemInternalNote,
  safeInsertWithShop,
  stripShopMarker,
} from '@/app/lib/shopFilter';
import { copyToClipboard } from '@/app/lib/clipboard';
import Swal from 'sweetalert2';
import { BaseModal } from './BaseModal';
import { Reorder, motion, AnimatePresence } from 'framer-motion';
import {
  Plus,
  ArrowUpDown,
  Search,
  X,
  Copy,
  Check,
  Pencil,
  Trash2,
  MessageSquareText,
  ChevronLeft,
  ChevronRight,
  GripVertical,
  ArrowUp,
  ArrowDown,
  ArrowUpToLine,
} from 'lucide-react';

interface Note {
  id: string;
  title: string;
  content: string;
  created_at: string;
}

export default function OrderNotes({ isActive = true }: { isActive?: boolean } = {}) {
  const [notes, setNotes] = useState<Note[]>([]);
  const [loading, setLoading] = useState(true);

  // Modal & form state
  const [showModal, setShowModal] = useState(false);
  const [viewNote, setViewNote] = useState<Note | null>(null);
  const [editId, setEditId] = useState<string | null>(null);
  const [title, setTitle] = useState('');
  const [content, setContent] = useState('');
  const [saving, setSaving] = useState(false);
  const [showReorderModal, setShowReorderModal] = useState(false);
  const reorderTimeoutRef = useRef<NodeJS.Timeout | null>(null);
  const touchStartRef = useRef<number | null>(null);

  // Search & copy state
  const [searchQuery, setSearchQuery] = useState('');
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const filteredNotes = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return notes;
    return notes.filter((n) => {
      const hay = `${n.title || ''} ${stripShopMarker(n.content)}`.toLowerCase();
      return hay.includes(q);
    });
  }, [notes, searchQuery]);

  const currentViewIndex = viewNote ? notes.findIndex((n) => n.id === viewNote.id) : -1;
  const totalViewNotes = notes.length;
  const hasPrevNote = currentViewIndex > 0;
  const hasNextNote = currentViewIndex !== -1 && currentViewIndex < totalViewNotes - 1;

  const goToPrevNote = () => {
    if (hasPrevNote && currentViewIndex > 0) {
      setViewNote(notes[currentViewIndex - 1]);
    }
  };

  const goToNextNote = () => {
    if (hasNextNote && currentViewIndex < totalViewNotes - 1) {
      setViewNote(notes[currentViewIndex + 1]);
    }
  };

  useEffect(() => {
    if (!viewNote) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'ArrowLeft') goToPrevNote();
      else if (e.key === 'ArrowRight') goToNextNote();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [viewNote, currentViewIndex, hasPrevNote, hasNextNote]);

  const handleTouchStart = (e: React.TouchEvent) => {
    touchStartRef.current = e.touches[0].clientX;
  };

  const handleTouchEnd = (e: React.TouchEvent) => {
    if (touchStartRef.current === null) return;
    const deltaX = e.changedTouches[0].clientX - touchStartRef.current;
    if (deltaX < -45 && hasNextNote) goToNextNote();
    else if (deltaX > 45 && hasPrevNote) goToPrevNote();
    touchStartRef.current = null;
  };

  const refreshNotes = useCallback(async () => {
    const { data, error } = await supabase
      .from('notes')
      .select('*')
      .order('created_at', { ascending: false });

    if (!error && data) {
      setNotes(filterNotesForCurrentShop(data) as Note[]);
    }
    setLoading(false);
  }, []);

  useEffect(() => {
    if (!isActive) return;
    refreshNotes();

    const channel = supabase
      .channel('notes_changes')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'notes' }, () => {
        refreshNotes();
      })
      .subscribe();

    return () => {
      if (reorderTimeoutRef.current) {
        clearTimeout(reorderTimeoutRef.current);
        reorderTimeoutRef.current = null;
      }
      supabase.removeChannel(channel);
    };
  }, [isActive, refreshNotes]);

  const openAddModal = () => {
    setEditId(null);
    setTitle('');
    setContent('');
    setShowModal(true);
  };

  const openEditModal = (note: Note) => {
    setEditId(note.id);
    setTitle(note.title);
    setContent(stripShopMarker(note.content));
    setShowModal(true);
  };

  const handleSave = async () => {
    const cleanContentText = stripShopMarker(content).trim();
    const cleanTitle = title.trim();
    if (!cleanTitle || !cleanContentText || isSystemInternalNote({ title: cleanTitle })) return;
    setSaving(true);
    try {
      const currentShop = getCurrentShopSlug();
      const contentToSave =
        currentShop === 'namfon'
          ? cleanContentText
          : `${cleanContentText} [SHOP:${currentShop}]`;

      if (editId) {
        const { error } = await supabase
          .from('notes')
          .update({ title: cleanTitle, content: contentToSave })
          .eq('id', editId);
        if (error) throw error;
      } else {
        const { error } = await safeInsertWithShop(supabase, 'notes', [
          {
            title: cleanTitle,
            content: contentToSave,
            shop_id: currentShop,
          },
        ]);
        if (error) throw error;
      }
      setShowModal(false);
      await refreshNotes();
    } catch (e) {
      console.error('Error saving note:', e);
      Swal.fire({
        title: 'ບໍ່ສາມາດບັນທຶກໄດ້',
        text: 'ກະລຸນາລອງໃໝ່',
        icon: 'error',
        confirmButtonColor: '#ef4444',
        background: '#1e293b',
        color: '#f1f5f9',
      });
    } finally {
      setSaving(false);
    }
  };

  const handleMoveToTop = async (noteId: string) => {
    const idx = notes.findIndex((n) => n.id === noteId);
    if (idx <= 0) return;

    const targetNote = notes[idx];
    const maxTime =
      notes.length > 0
        ? Math.max(...notes.map((n) => new Date(n.created_at || Date.now()).getTime()))
        : Date.now();
    const newTimestamp = new Date(Math.max(Date.now(), maxTime + 1000)).toISOString();

    const remaining = notes.filter((n) => n.id !== noteId);
    const updated = [{ ...targetNote, created_at: newTimestamp }, ...remaining];
    setNotes(updated);

    try {
      const { error } = await supabase.from('notes').update({ created_at: newTimestamp }).eq('id', noteId);
      if (error) throw error;
    } catch (err) {
      console.error('Failed to move note to top:', err);
      await refreshNotes();
    }
  };

  const handleMoveUp = async (index: number) => {
    if (index <= 0) return;
    const noteA = notes[index];
    const noteB = notes[index - 1];

    const timeA = new Date(noteA.created_at || Date.now()).getTime();
    const timeB = new Date(noteB.created_at || Date.now()).getTime();

    const newTimeA = timeB > timeA ? new Date(timeB).toISOString() : new Date(timeB + 1000).toISOString();
    const newTimeB = timeB > timeA ? new Date(timeA).toISOString() : new Date(timeB).toISOString();

    const updated = [...notes];
    updated[index - 1] = { ...noteA, created_at: newTimeA };
    updated[index] = { ...noteB, created_at: newTimeB };
    setNotes(updated);

    try {
      const [resA, resB] = await Promise.all([
        supabase.from('notes').update({ created_at: newTimeA }).eq('id', noteA.id),
        supabase.from('notes').update({ created_at: newTimeB }).eq('id', noteB.id),
      ]);
      if (resA.error || resB.error) throw resA.error || resB.error;
    } catch (err) {
      console.error('Failed to move note up:', err);
      await refreshNotes();
    }
  };

  const handleMoveDown = async (index: number) => {
    if (index >= notes.length - 1) return;
    const noteA = notes[index];
    const noteC = notes[index + 1];

    const timeA = new Date(noteA.created_at || Date.now()).getTime();
    const timeC = new Date(noteC.created_at || Date.now()).getTime();

    const newTimeC = timeA > timeC ? new Date(timeA).toISOString() : new Date(timeC + 1000).toISOString();
    const newTimeA = new Date(timeC).toISOString();

    const updated = [...notes];
    updated[index] = { ...noteC, created_at: newTimeC };
    updated[index + 1] = { ...noteA, created_at: newTimeA };
    setNotes(updated);

    try {
      const [resC, resA] = await Promise.all([
        supabase.from('notes').update({ created_at: newTimeC }).eq('id', noteC.id),
        supabase.from('notes').update({ created_at: newTimeA }).eq('id', noteA.id),
      ]);
      if (resC.error || resA.error) throw resC.error || resA.error;
    } catch (err) {
      console.error('Failed to move note down:', err);
      await refreshNotes();
    }
  };

  const handleReorderList = (newOrder: Note[]) => {
    setNotes(newOrder);
    if (reorderTimeoutRef.current) clearTimeout(reorderTimeoutRef.current);
    reorderTimeoutRef.current = setTimeout(async () => {
      const baseTime = Date.now();
      const updated = newOrder.map((note, idx) => ({
        ...note,
        created_at: new Date(baseTime - idx * 1000).toISOString(),
      }));
      try {
        const results = await Promise.all(
          updated.map((n) =>
            supabase.from('notes').update({ created_at: n.created_at }).eq('id', n.id)
          )
        );
        const firstErr = results.find((r) => r.error)?.error;
        if (firstErr) throw firstErr;
      } catch (err) {
        console.error('Failed to update reordered notes:', err);
        await refreshNotes();
      }
    }, 300);
  };

  const handleDelete = async (id: string) => {
    const targetNote = notes.find((n) => n.id === id);
    if (isSystemInternalNote(targetNote)) return;

    const isDark = typeof document !== 'undefined' && document.documentElement.classList.contains('dark');
    const result = await Swal.fire({
      title: 'ລຶບຂໍ້ຄວາມ?',
      text: 'ແນ່ໃຈບໍ່ວ່າຕ້ອງການລຶບຂໍ້ຄວາມນີ້?',
      icon: 'warning',
      showCancelButton: true,
      confirmButtonText: 'ລຶບເລີຍ',
      cancelButtonText: 'ຍົກເລີກ',
      confirmButtonColor: '#ef4444',
      cancelButtonColor: '#64748b',
      background: isDark ? '#0f172a' : '#ffffff',
      color: isDark ? '#f1f5f9' : '#0f172a',
      customClass: { popup: 'rounded-2xl' },
    });
    if (!result.isConfirmed) return;
    try {
      const { error } = await supabase.from('notes').delete().eq('id', id);
      if (error) throw error;
      await refreshNotes();
    } catch (e) {
      console.error(e);
      Swal.fire({
        title: 'ລຶບຂໍ້ຄວາມບໍ່ສຳເລັດ',
        text: 'ກະລຸນາລອງໃໝ່',
        icon: 'error',
        confirmButtonColor: '#ef4444',
        background: isDark ? '#0f172a' : '#ffffff',
        color: isDark ? '#f1f5f9' : '#0f172a',
      });
    }
  };

  const handleCopy = async (note: Note) => {
    const text = stripShopMarker(note.content);
    if (await copyToClipboard(text)) {
      setCopiedId(note.id);
      setTimeout(() => setCopiedId((prev) => (prev === note.id ? null : prev)), 1800);
    }
  };

  const field =
    'w-full bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl px-3.5 py-2.5 text-[15px] text-slate-800 dark:text-slate-100 placeholder-slate-400 dark:placeholder-slate-500 outline-none transition-all focus:bg-white dark:focus:bg-slate-800 focus:border-teal-500 focus:ring-2 focus:ring-teal-500/15';
  const label = 'block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1.5';

  if (loading) {
    return (
      <div className="flex flex-col items-center justify-center min-h-[320px] gap-3">
        <div className="w-8 h-8 border-[3px] border-slate-200 dark:border-slate-700 border-t-teal-600 rounded-full animate-spin" />
        <p className="text-xs font-semibold text-slate-400">ກຳລັງໂຫຼດຂໍ້ຄວາມ...</p>
      </div>
    );
  }

  return (
    <div className="max-w-6xl mx-auto px-3 sm:px-6 pt-3 sm:pt-5 pb-28 space-y-3 animate-[fadeIn_0.25s_ease-out]">
      {/* ── Compact Mobile-First Toolbar (Title + Count + Search + Actions) ── */}
      <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 shadow-[0_1px_3px_rgba(15,23,42,0.04)] p-3 sm:p-4 space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <div className="w-8 h-8 rounded-xl bg-teal-50 dark:bg-teal-500/15 text-teal-600 dark:text-teal-400 flex items-center justify-center shrink-0">
              <MessageSquareText className="w-4 h-4 stroke-[2.2]" />
            </div>
            <h1 className="text-[15px] sm:text-base font-extrabold text-slate-900 dark:text-white truncate">
              ຂໍ້ຄວາມຕອບກັບ
            </h1>
            <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-extrabold bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 tabular-nums shrink-0">
              {notes.length}
            </span>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            {notes.length > 1 && (
              <button
                type="button"
                onClick={() => setShowReorderModal(true)}
                className="h-8 sm:h-9 px-2.5 sm:px-3 rounded-xl bg-slate-100 hover:bg-slate-200/80 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-xs font-bold inline-flex items-center gap-1 transition-all active:scale-95 cursor-pointer"
                title="ຈັດລຽງລຳດັບ"
              >
                <ArrowUpDown className="w-3.5 h-3.5 text-teal-600 dark:text-teal-400 shrink-0" />
                <span>ຈັດລຽງ</span>
              </button>
            )}

            <button
              type="button"
              onClick={openAddModal}
              className="h-8 sm:h-9 px-3 sm:px-3.5 rounded-xl bg-teal-600 hover:bg-teal-700 dark:bg-teal-500 dark:hover:bg-teal-400 text-white text-xs font-bold inline-flex items-center gap-1 shadow-xs transition-all active:scale-95 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5 stroke-[2.5] shrink-0" />
              <span>ເພີ່ມໃໝ່</span>
            </button>
          </div>
        </div>

        {/* Search Input */}
        {notes.length > 0 && (
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-slate-400" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="ຄົ້ນຫາຫົວຂໍ້ ຫຼື ຂໍ້ຄວາມ..."
              className="w-full h-9 rounded-xl pl-8.5 pr-8 text-xs sm:text-[13px] font-medium bg-slate-50 dark:bg-slate-800/80 border border-slate-200/80 dark:border-slate-700/80 text-slate-800 dark:text-white placeholder:text-slate-400 outline-none focus:bg-white dark:focus:bg-slate-800 focus:border-teal-500 transition-colors"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        )}
      </div>

      {/* ── Notes List / Grid (Compact, Clean, 1-Tap Copy) ── */}
      {notes.length === 0 ? (
        <div className="rounded-2xl bg-white dark:bg-slate-900 border border-dashed border-slate-300 dark:border-slate-700 py-14 px-4 text-center space-y-2.5">
          <div className="w-12 h-12 mx-auto rounded-2xl bg-teal-50 dark:bg-teal-500/15 text-teal-600 dark:text-teal-400 flex items-center justify-center">
            <MessageSquareText className="w-6 h-6" />
          </div>
          <h3 className="text-sm font-extrabold text-slate-700 dark:text-slate-200">
            ຍັງບໍ່ມີຂໍ້ຄວາມຕອບກັບ
          </h3>
          <button
            type="button"
            onClick={openAddModal}
            className="inline-flex items-center gap-1.5 h-9 px-4 rounded-xl bg-teal-600 hover:bg-teal-700 text-white text-xs font-bold transition-all active:scale-95 cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5 stroke-[2.5]" />
            <span>ເພີ່ມຂໍ້ຄວາມໃໝ່</span>
          </button>
        </div>
      ) : filteredNotes.length === 0 ? (
        <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 py-10 px-4 text-center space-y-1.5">
          <p className="text-sm font-bold text-slate-600 dark:text-slate-300">
            ບໍ່ພົບຂໍ້ຄວາມທີ່ຄົ້ນຫາ
          </p>
          <button
            type="button"
            onClick={() => setSearchQuery('')}
            className="text-xs font-bold text-teal-600 dark:text-teal-400 hover:underline cursor-pointer"
          >
            ລ້າງຄຳຄົ້ນຫາ
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-2.5 sm:gap-3">
          {filteredNotes.map((note) => {
            const realIndex = notes.findIndex((n) => n.id === note.id);
            const cleanText = stripShopMarker(note.content);
            const isCopied = copiedId === note.id;

            return (
              <div
                key={note.id}
                className={`rounded-2xl bg-white dark:bg-slate-900 border transition-all duration-200 p-3 sm:p-3.5 flex flex-col justify-between gap-2 shadow-[0_1px_2px_rgba(15,23,42,0.03)] ${
                  isCopied
                    ? 'border-emerald-400 dark:border-emerald-500/60 ring-2 ring-emerald-500/15'
                    : 'border-slate-200/80 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700'
                }`}
              >
                {/* Row 1: #Rank + Title + Quick Copy & Edit/Delete */}
                <div className="flex items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => setViewNote(note)}
                    className="flex items-center gap-1.5 min-w-0 flex-1 text-left cursor-pointer group"
                  >
                    <span className="text-[10.5px] font-extrabold text-teal-700 dark:text-teal-300 bg-teal-50 dark:bg-teal-500/15 px-1.5 py-0.5 rounded-md tabular-nums shrink-0">
                      #{realIndex + 1}
                    </span>
                    <h3 className="text-[13.5px] sm:text-sm font-extrabold text-slate-900 dark:text-white truncate group-hover:text-teal-600 dark:group-hover:text-teal-400 transition-colors">
                      {note.title}
                    </h3>
                  </button>

                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() => handleCopy(note)}
                      className={`h-7 sm:h-8 px-2.5 rounded-lg text-[11.5px] font-bold inline-flex items-center gap-1 transition-all active:scale-95 cursor-pointer ${
                        isCopied
                          ? 'bg-emerald-500 text-white shadow-xs'
                          : 'bg-teal-50 hover:bg-teal-100 dark:bg-teal-500/15 dark:hover:bg-teal-500/25 text-teal-700 dark:text-teal-300'
                      }`}
                    >
                      {isCopied ? (
                        <>
                          <Check className="w-3.5 h-3.5 stroke-[2.6]" />
                          <span>ຄັດລອກແລ້ວ</span>
                        </>
                      ) : (
                        <>
                          <Copy className="w-3.5 h-3.5" />
                          <span>ຄັດລອກ</span>
                        </>
                      )}
                    </button>

                    <button
                      type="button"
                      onClick={() => openEditModal(note)}
                      className="w-7 h-7 sm:w-8 sm:h-8 rounded-lg flex items-center justify-center text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
                      title="ແກ້ໄຂ"
                    >
                      <Pencil className="w-3.5 h-3.5" />
                    </button>

                    <button
                      type="button"
                      onClick={() => handleDelete(note.id)}
                      className="w-7 h-7 sm:w-8 sm:h-8 rounded-lg flex items-center justify-center text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-500/15 transition-colors cursor-pointer"
                      title="ລຶບ"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

                {/* Row 2: Clean Tap-to-Expand Message Preview */}
                <button
                  type="button"
                  onClick={() => setViewNote(note)}
                  className="w-full text-left rounded-xl bg-slate-50/90 dark:bg-slate-800/55 hover:bg-slate-100/80 dark:hover:bg-slate-800 border border-slate-100 dark:border-slate-700/60 px-3 py-2.5 transition-colors cursor-pointer"
                >
                  <p className="text-[12.5px] sm:text-[13px] text-slate-700 dark:text-slate-200 whitespace-pre-wrap line-clamp-3 leading-relaxed font-medium">
                    {cleanText}
                  </p>
                </button>
              </div>
            );
          })}
        </div>
      )}

      {/* ══ Reorder Modal ══ */}
      {showReorderModal && (
        <BaseModal
          isOpen={true}
          onClose={() => setShowReorderModal(false)}
          title="ຈັດລຽງລຳດັບຂໍ້ຄວາມ"
          icon={
            <div className="w-9 h-9 rounded-xl bg-teal-50 dark:bg-teal-500/15 text-teal-600 dark:text-teal-400 flex items-center justify-center">
              <ArrowUpDown className="w-4 h-4 stroke-[2.2]" />
            </div>
          }
          maxWidth="max-w-lg"
          width="w-[94vw] sm:w-full"
          maxHeight="max-h-[85vh]"
          bodyClassName="p-3.5 sm:p-4 space-y-2.5 bg-white dark:bg-slate-900"
          footer={
            <div className="flex justify-end">
              <button
                type="button"
                onClick={() => setShowReorderModal(false)}
                className="h-10 px-6 rounded-xl bg-teal-600 hover:bg-teal-700 text-white font-bold text-xs sm:text-sm active:scale-[0.97] transition-all cursor-pointer"
              >
                ສຳເລັດ
              </button>
            </div>
          }
        >
          <Reorder.Group
            axis="y"
            values={notes}
            onReorder={handleReorderList}
            className="space-y-1.5 max-h-[58vh] overflow-y-auto pr-0.5"
          >
            {notes.map((note, idx) => (
              <Reorder.Item
                key={note.id}
                value={note}
                className="bg-slate-50 dark:bg-slate-800/80 hover:bg-slate-100 dark:hover:bg-slate-800 p-2.5 rounded-xl border border-slate-200/80 dark:border-white/10 flex items-center justify-between gap-2 transition-colors select-none"
              >
                <div className="flex items-center gap-2 min-w-0 flex-1">
                  <div className="cursor-grab active:cursor-grabbing text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 p-0.5 shrink-0">
                    <GripVertical className="w-4 h-4" />
                  </div>

                  <span className="text-[11px] font-extrabold text-teal-700 dark:text-teal-300 bg-teal-50 dark:bg-teal-500/15 w-6 h-6 rounded-lg flex items-center justify-center shrink-0 tabular-nums">
                    {idx + 1}
                  </span>

                  <div className="min-w-0 flex-1">
                    <h4 className="text-xs sm:text-[13px] font-bold text-slate-800 dark:text-slate-100 truncate">
                      {note.title}
                    </h4>
                    <p className="text-[11px] text-slate-400 truncate">
                      {stripShopMarker(note.content).replace(/\n/g, ' ')}
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    onClick={() => handleMoveToTop(note.id)}
                    disabled={idx === 0}
                    className="w-7 h-7 rounded-lg flex items-center justify-center text-amber-600 dark:text-amber-400 bg-amber-50 dark:bg-amber-500/15 hover:bg-amber-100 disabled:opacity-25 disabled:pointer-events-none cursor-pointer"
                    title="ຍ້າຍໄປເທິງສຸດ"
                  >
                    <ArrowUpToLine className="w-3.5 h-3.5" />
                  </button>

                  <button
                    type="button"
                    onClick={() => handleMoveUp(idx)}
                    disabled={idx === 0}
                    className="w-7 h-7 rounded-lg flex items-center justify-center text-slate-500 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700 disabled:opacity-25 disabled:pointer-events-none cursor-pointer"
                    title="ຍ້າຍຂຶ້ນ"
                  >
                    <ArrowUp className="w-3.5 h-3.5" />
                  </button>

                  <button
                    type="button"
                    onClick={() => handleMoveDown(idx)}
                    disabled={idx === notes.length - 1}
                    className="w-7 h-7 rounded-lg flex items-center justify-center text-slate-500 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700 disabled:opacity-25 disabled:pointer-events-none cursor-pointer"
                    title="ຍ້າຍລົງ"
                  >
                    <ArrowDown className="w-3.5 h-3.5" />
                  </button>
                </div>
              </Reorder.Item>
            ))}
          </Reorder.Group>
        </BaseModal>
      )}

      {/* ══ Edit / Add Modal ══ */}
      {showModal && (
        <BaseModal
          isOpen={true}
          onClose={() => !saving && setShowModal(false)}
          title={editId ? 'ແກ້ໄຂຂໍ້ຄວາມ' : 'ເພີ່ມຂໍ້ຄວາມໃໝ່'}
          icon={
            <div className="w-9 h-9 rounded-xl bg-teal-50 dark:bg-teal-500/15 text-teal-600 dark:text-teal-400 flex items-center justify-center">
              <Pencil className="w-4 h-4" />
            </div>
          }
          maxWidth="max-w-md"
          width="w-[92vw] sm:w-full"
          maxHeight="max-h-[85vh]"
          bodyClassName="p-4 sm:p-5 space-y-3.5 bg-white dark:bg-slate-900"
          footer={
            <div className="flex justify-end gap-2">
              <button
                onClick={() => setShowModal(false)}
                disabled={saving}
                className="h-10 px-4 rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 font-bold hover:bg-slate-50 dark:hover:bg-slate-700 active:scale-[0.97] transition-all disabled:opacity-50 cursor-pointer text-xs sm:text-sm"
              >
                ຍົກເລີກ
              </button>
              <button
                onClick={handleSave}
                disabled={!title.trim() || !content.trim() || saving}
                className="h-10 px-5 rounded-xl bg-teal-600 hover:bg-teal-700 text-white font-bold text-xs sm:text-sm active:scale-[0.97] transition-all disabled:opacity-50 flex items-center justify-center gap-1.5 cursor-pointer"
              >
                {saving ? (
                  <div className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                ) : (
                  <>
                    <Check className="w-4 h-4 stroke-[2.5]" />
                    <span>ບັນທຶກ</span>
                  </>
                )}
              </button>
            </div>
          }
        >
          <div className="space-y-3">
            <div>
              <label className={label}>ຫົວຂໍ້</label>
              <input
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="ເຊັ່ນ: ຕອບລູກຄ້າ, ແຈ້ງເລກບັນຊີ..."
                className={field}
              />
            </div>

            <div>
              <label className={label}>ເນື້ອຫາຂໍ້ຄວາມ</label>
              <textarea
                value={content}
                onChange={(e) => setContent(e.target.value)}
                placeholder="ພິມຂໍ້ຄວາມທີ່ຕ້ອງການບັນທຶກ..."
                className={`${field} h-40 resize-none`}
              />
            </div>
          </div>
        </BaseModal>
      )}

      {/* ══ View Message Modal (Swipeable + 1-Tap Copy) ══ */}
      {viewNote && (
        <BaseModal
          isOpen={true}
          onClose={() => setViewNote(null)}
          title={
            <div className="min-w-0 pr-2 flex items-center gap-2">
              <h3 className="text-[15px] sm:text-base font-extrabold text-slate-900 dark:text-white leading-tight truncate">
                {viewNote.title}
              </h3>
              {totalViewNotes > 1 && (
                <span className="shrink-0 text-[10.5px] font-extrabold tabular-nums px-2 py-0.5 rounded-full bg-teal-50 dark:bg-teal-500/15 text-teal-700 dark:text-teal-300">
                  {currentViewIndex + 1}/{totalViewNotes}
                </span>
              )}
            </div>
          }
          icon={
            <div className="w-9 h-9 rounded-xl bg-teal-50 dark:bg-teal-500/15 text-teal-600 dark:text-teal-400 flex items-center justify-center shrink-0">
              <MessageSquareText className="w-4 h-4" />
            </div>
          }
          maxWidth="max-w-md"
          width="w-[92vw] sm:w-full"
          maxHeight="max-h-[85vh]"
          bodyClassName="p-3.5 sm:p-4 bg-slate-50/70 dark:bg-slate-950/60"
          footer={
            <div className="flex flex-col gap-2">
              <button
                onClick={() => handleCopy(viewNote)}
                className={`w-full h-11 rounded-xl font-extrabold text-xs sm:text-sm flex items-center justify-center gap-2 transition-all active:scale-[0.98] cursor-pointer ${
                  copiedId === viewNote.id
                    ? 'bg-emerald-500 text-white'
                    : 'bg-teal-600 hover:bg-teal-700 text-white'
                }`}
              >
                {copiedId === viewNote.id ? (
                  <>
                    <Check className="w-4 h-4 stroke-[2.8]" />
                    <span>ຄັດລອກແລ້ວ!</span>
                  </>
                ) : (
                  <>
                    <Copy className="w-4 h-4" />
                    <span>ຄັດລອກຂໍ້ຄວາມ</span>
                  </>
                )}
              </button>

              <div className="grid grid-cols-3 gap-1.5">
                <button
                  type="button"
                  onClick={goToPrevNote}
                  disabled={!hasPrevNote}
                  className="h-9 rounded-xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 font-bold text-xs flex items-center justify-center gap-1 transition-all active:scale-95 disabled:opacity-30 disabled:pointer-events-none cursor-pointer"
                >
                  <ChevronLeft className="w-3.5 h-3.5" />
                  <span>ກ່ອນໜ້າ</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    const target = viewNote;
                    setViewNote(null);
                    openEditModal(target);
                  }}
                  className="h-9 rounded-xl bg-slate-100 hover:bg-slate-200/80 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 font-bold text-xs flex items-center justify-center gap-1 transition-all active:scale-95 cursor-pointer"
                >
                  <Pencil className="w-3.5 h-3.5 text-teal-600 dark:text-teal-400" />
                  <span>ແກ້ໄຂ</span>
                </button>

                <button
                  type="button"
                  onClick={goToNextNote}
                  disabled={!hasNextNote}
                  className="h-9 rounded-xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 font-bold text-xs flex items-center justify-center gap-1 transition-all active:scale-95 disabled:opacity-30 disabled:pointer-events-none cursor-pointer"
                >
                  <span>ຕໍ່ໄປ</span>
                  <ChevronRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          }
        >
          <div
            onTouchStart={handleTouchStart}
            onTouchEnd={handleTouchEnd}
            className="bg-white dark:bg-slate-900 rounded-2xl p-4 border border-slate-200/70 dark:border-slate-800 select-text min-h-[140px] flex flex-col justify-center cursor-grab active:cursor-grabbing"
          >
            <AnimatePresence mode="wait">
              <motion.div
                key={viewNote.id}
                initial={{ opacity: 0, x: 16 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: -16 }}
                transition={{ duration: 0.14 }}
              >
                <p className="text-sm sm:text-[15px] text-slate-800 dark:text-slate-100 whitespace-pre-wrap leading-relaxed select-all">
                  {stripShopMarker(viewNote.content)}
                </p>
              </motion.div>
            </AnimatePresence>
          </div>
        </BaseModal>
      )}

      <style jsx>{`
        @keyframes fadeIn {
          from { opacity: 0; }
          to { opacity: 1; }
        }
      `}</style>
    </div>
  );
}
