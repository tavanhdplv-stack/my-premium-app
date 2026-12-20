'use client';

import React, { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import { motion } from 'framer-motion';
import {
  Plus,
  RefreshCw,
  CheckCircle2,
  Trash2,
  UploadCloud,
  X,
  MessageSquareReply,
  Loader2,
  ArrowLeft,
  Send,
  Phone,
  Flame,
} from 'lucide-react';
import { supabase } from '@/app/lib/supabase';
import { getCurrentShopSlug, isNamfonAlias } from '@/app/lib/shopFilter';
import { uploadImageDirect, deleteImageByUrl } from '@/app/lib/uploadImage';
import { ImageGalleryModal, GalleryImage } from '@/app/components/ImageGalleryModal';
import { ResilientImage } from '@/app/components/ResilientImage';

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

function extractSlugFromTicketTitle(title: string): string {
  const m = String(title || '').match(/^___ISSUE_TICKET_(.+)_\d+$/);
  return m && m[1] ? m[1] : 'unknown';
}

function fmtShortDate(iso?: string): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const dd = String(d.getDate()).padStart(2, '0');
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const yy = d.getFullYear();
  return `${dd}/${mm}/${yy}`;
}

export default function OrderIssues({ isActive = true }: { isActive?: boolean }) {
  const [tickets, setTickets] = useState<IssueTicket[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const [view, setView] = useState<'list' | 'create'>('list');
  const [filter, setFilter] = useState<'open' | 'resolved' | 'all'>('open');

  // Create form state
  const [category, setCategory] = useState(ISSUE_CATEGORIES[0]);
  const [priority, setPriority] = useState<'normal' | 'urgent'>('normal');
  const [orderRef, setOrderRef] = useState('');
  const [phone, setPhone] = useState('');
  const [description, setDescription] = useState('');
  const [imageUrl, setImageUrl] = useState('');
  const [uploadingImg, setUploadingImg] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Admin reply & actions
  const [replyDrafts, setReplyDrafts] = useState<Record<string, string>>({});
  const [updatingId, setUpdatingId] = useState<string | null>(null);
  const [galleryImages, setGalleryImages] = useState<GalleryImage[]>([]);

  const shopSlug = useMemo(() => {
    if (typeof window === 'undefined') return 'namfon';
    const raw = (getCurrentShopSlug() || 'namfon').toLowerCase();
    return isNamfonAlias(raw) ? 'namfon' : raw;
  }, [isActive]);

  const currentShopName = useMemo(() => {
    if (typeof window === 'undefined') return 'PreOrder';
    return (
      localStorage.getItem('shopName') ||
      (shopSlug === 'namfon' ? 'ຮ້ານ ນໍ້າຝົນ' : `@${shopSlug}`)
    );
  }, [isActive, shopSlug]);

  // Strict role check: ONLY when logged into the Primary Admin account (namfon)
  const isPrimaryAdminView = isNamfonAlias(shopSlug);
  const ticketPrefix = `___ISSUE_TICKET_${shopSlug}_`;

  const loadTickets = useCallback(
    async (silent = false) => {
      if (!silent) setLoading(true);
      else setRefreshing(true);
      try {
        const pattern = isPrimaryAdminView ? '___ISSUE_TICKET_%' : `${ticketPrefix}%`;
        const { data } = await supabase
          .from('notes')
          .select('id, title, content, created_at')
          .like('title', pattern)
          .order('created_at', { ascending: false });

        const parsed: IssueTicket[] = [];
        for (const row of data || []) {
          if (!row?.content) continue;
          try {
            const obj = JSON.parse(row.content);
            const inferredSlug =
              obj.shopSlug || extractSlugFromTicketTitle(String(row.title));
            parsed.push({
              noteId: String(row.id),
              titleKey: String(row.title),
              shopSlug: inferredSlug,
              shopName:
                obj.shopName ||
                (inferredSlug === 'namfon' ? 'ຮ້ານ ນໍ້າຝົນ' : `@${inferredSlug}`),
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
        setTickets(parsed);
      } catch {
        // silent
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [isPrimaryAdminView, ticketPrefix]
  );

  useEffect(() => {
    loadTickets(false);
  }, [loadTickets]);

  useEffect(() => {
    if (isActive) {
      loadTickets(true);
    }
  }, [isActive, loadTickets]);

  const openCount = useMemo(
    () => tickets.filter((t) => t.status === 'open').length,
    [tickets]
  );
  const resolvedCount = tickets.length - openCount;

  const filteredTickets = useMemo(() => {
    if (filter === 'all') return tickets;
    return tickets.filter((t) => t.status === filter);
  }, [tickets, filter]);

  const handleImageUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingImg(true);
    const prevUrl = imageUrl;
    try {
      const url = await uploadImageDirect(file);
      if (url) {
        setImageUrl(url);
        if (prevUrl && prevUrl !== url) void deleteImageByUrl(prevUrl);
      }
    } catch (err) {
      console.error('Issue image upload failed:', err);
    } finally {
      setUploadingImg(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleCreateTicket = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!description.trim()) return;
    setSubmitting(true);
    try {
      const createdAt = new Date().toISOString();
      const titleKey = `${ticketPrefix}${Date.now()}`;
      const payload = {
        shopSlug,
        shopName: currentShopName,
        category,
        priority,
        orderRef: orderRef.trim(),
        customerPhone: phone.trim(),
        description: description.trim(),
        imageUrl: imageUrl || '',
        status: 'open' as const,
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
          },
          ...prev,
        ]);
        setOrderRef('');
        setPhone('');
        setDescription('');
        setImageUrl('');
        setPriority('normal');
        setView('list');
        setFilter('open');
      }
    } finally {
      setSubmitting(false);
    }
  };

  // STRICTLY Super Admin ONLY
  const handleAdminUpdate = async (
    ticket: IssueTicket,
    nextStatus: 'open' | 'resolved'
  ) => {
    if (!isPrimaryAdminView) return;
    setUpdatingId(ticket.noteId);
    const finalReply = (replyDrafts[ticket.noteId] ?? ticket.adminReply ?? '').trim();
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
    if (
      !isPrimaryAdminView &&
      (ticket.shopSlug !== shopSlug || ticket.status === 'resolved')
    ) {
      return;
    }
    setUpdatingId(ticket.noteId);
    try {
      const { error } = await supabase.from('notes').delete().eq('id', ticket.noteId);
      if (error) {
        console.error('Failed to delete issue ticket:', error);
        return;
      }
      if (ticket.imageUrl) void deleteImageByUrl(ticket.imageUrl);
      setTickets((prev) => prev.filter((t) => t.noteId !== ticket.noteId));
    } finally {
      setUpdatingId(null);
    }
  };

  return (
    <div className="w-full pb-10">
      {/* ── Sleek Sticky Toolbar ── */}
      <div className="sticky top-0 z-30 bg-[var(--background)]/95 dark:bg-slate-900/95 backdrop-blur-xl mx-0 sm:-mx-6 lg:-mx-8 mb-3 border-b border-slate-200/80 dark:border-slate-800 shadow-2xs">
        <div className="bg-white/95 dark:bg-slate-900/95 px-2.5 sm:px-4 py-2 flex items-center justify-between gap-2">
          {view === 'create' ? (
            <button
              type="button"
              onClick={() => setView('list')}
              className="inline-flex items-center gap-1.5 h-8 sm:h-9 px-3 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200/80 text-slate-700 dark:text-slate-200 text-xs font-bold cursor-pointer active:scale-95"
            >
              <ArrowLeft className="w-4 h-4" />
              <span>ກັບຄືນ ({tickets.length})</span>
            </button>
          ) : (
            <div className="flex bg-slate-100/90 dark:bg-slate-800/90 p-0.5 rounded-xl gap-0.5 flex-1 sm:flex-initial">
              {(
                [
                  { id: 'open', label: 'ລໍຖ້າ', count: openCount },
                  { id: 'resolved', label: 'ແກ້ໄຂແລ້ວ', count: resolvedCount },
                  { id: 'all', label: 'ທັງໝົດ', count: tickets.length },
                ] as const
              ).map((tab) => {
                const active = filter === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setFilter(tab.id)}
                    className={`flex-1 sm:flex-initial px-2.5 sm:px-3 h-7 sm:h-8 rounded-[10px] text-[11px] sm:text-xs font-bold flex items-center justify-center gap-1 transition-all cursor-pointer ${
                      active
                        ? 'bg-white dark:bg-rose-600 text-rose-600 dark:text-white shadow-2xs'
                        : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-white'
                    }`}
                  >
                    <span>{tab.label}</span>
                    <span
                      className={`text-[10px] px-1.5 rounded-md tabular-nums font-extrabold ${
                        active
                          ? 'bg-rose-50 dark:bg-white/20 text-rose-600 dark:text-white'
                          : 'bg-slate-200/70 dark:bg-slate-700 text-slate-600 dark:text-slate-300'
                      }`}
                    >
                      {tab.count}
                    </span>
                  </button>
                );
              })}
            </div>
          )}

          <div className="flex items-center gap-1.5 shrink-0">
            {view === 'list' && (
              <button
                type="button"
                onClick={() => loadTickets(true)}
                disabled={refreshing}
                title="ຣີເຟຣຊ"
                className="w-8 h-8 sm:w-9 sm:h-9 rounded-xl bg-slate-100/90 dark:bg-slate-800 hover:bg-slate-200/80 dark:hover:bg-slate-700 border border-slate-200/80 dark:border-slate-700 text-slate-600 dark:text-slate-300 flex items-center justify-center shrink-0 cursor-pointer active:scale-95"
              >
                <RefreshCw
                  className={`w-3.5 h-3.5 text-emerald-500 ${refreshing ? 'animate-spin' : ''}`}
                />
              </button>
            )}

            {view === 'list' && (
              <button
                type="button"
                onClick={() => setView('create')}
                className="inline-flex items-center gap-1 h-8 sm:h-9 px-3 sm:px-3.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-extrabold shadow-xs cursor-pointer active:scale-95"
              >
                <Plus className="w-3.5 h-3.5 stroke-[2.5]" />
                <span>ແຈ້ງບັນຫາ</span>
              </button>
            )}
          </div>
        </div>
      </div>

      {/* ── Body ── */}
      <div className="px-2 sm:px-0">
        {view === 'create' ? (
          <form
            onSubmit={handleCreateTicket}
            className="max-w-2xl mx-auto bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 p-4 sm:p-5 shadow-2xs space-y-4"
          >
            {/* Category Pills */}
            <div>
              <label className="text-xs font-extrabold text-slate-600 dark:text-slate-300 mb-2 block">
                ໝວດໝູ່
              </label>
              <div className="flex flex-wrap gap-1.5">
                {ISSUE_CATEGORIES.map((cat) => (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => setCategory(cat)}
                    className={`px-3 py-1.5 rounded-xl text-xs font-bold border transition-all cursor-pointer ${
                      category === cat
                        ? 'bg-rose-600 text-white border-rose-600 shadow-2xs'
                        : 'bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-slate-200/80 dark:border-slate-700 hover:border-rose-300'
                    }`}
                  >
                    {cat}
                  </button>
                ))}
              </div>
            </div>

            {/* Priority + Ref + Phone */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="text-xs font-extrabold text-slate-600 dark:text-slate-300 mb-1.5 block">
                  ຄວາມດ່ວນ
                </label>
                <div className="grid grid-cols-2 gap-1 bg-slate-100 dark:bg-slate-800 p-1 rounded-xl">
                  <button
                    type="button"
                    onClick={() => setPriority('normal')}
                    className={`h-8 rounded-lg text-xs font-bold cursor-pointer transition-all ${
                      priority === 'normal'
                        ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-2xs'
                        : 'text-slate-500'
                    }`}
                  >
                    ປົກກະຕິ
                  </button>
                  <button
                    type="button"
                    onClick={() => setPriority('urgent')}
                    className={`h-8 rounded-lg text-xs font-bold cursor-pointer inline-flex items-center justify-center gap-1 transition-all ${
                      priority === 'urgent'
                        ? 'bg-rose-600 text-white shadow-2xs'
                        : 'text-slate-500'
                    }`}
                  >
                    <Flame className="w-3.5 h-3.5" />
                    <span>ດ່ວນ</span>
                  </button>
                </div>
              </div>

              <div>
                <label className="text-xs font-extrabold text-slate-600 dark:text-slate-300 mb-1.5 block">
                  ລະຫັດບິນ / ຊື່
                </label>
                <input
                  type="text"
                  value={orderRef}
                  onChange={(e) => setOrderRef(e.target.value)}
                  placeholder="ເຊັ່ນ: A12B"
                  className="w-full h-10 px-3 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-sm text-slate-800 dark:text-white outline-none focus:border-rose-500 focus:bg-white dark:focus:bg-slate-800"
                />
              </div>

              <div>
                <label className="text-xs font-extrabold text-slate-600 dark:text-slate-300 mb-1.5 block">
                  ເບີໂທ
                </label>
                <input
                  type="tel"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="020 xxxx xxxx"
                  className="w-full h-10 px-3 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-sm font-mono text-slate-800 dark:text-white outline-none focus:border-rose-500 focus:bg-white dark:focus:bg-slate-800"
                />
              </div>
            </div>

            {/* Description */}
            <div>
              <label className="text-xs font-extrabold text-slate-600 dark:text-slate-300 mb-1.5 block">
                ລາຍລະອຽດ *
              </label>
              <textarea
                rows={4}
                required
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="ພິມລາຍລະອຽດບັນຫາ..."
                className="w-full p-3 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-sm text-slate-800 dark:text-white outline-none focus:border-rose-500 focus:bg-white dark:focus:bg-slate-800 resize-none"
              />
            </div>

            {/* Attachment */}
            <div>
              <input
                ref={fileInputRef}
                type="file"
                accept="image/*"
                onChange={handleImageUpload}
                className="hidden"
              />
              {imageUrl ? (
                <div className="relative inline-block">
                  <ResilientImage
                    src={imageUrl}
                    alt="Attachment"
                    iconClassName="w-6 h-6"
                    className="w-24 h-24 rounded-2xl object-cover border border-slate-200 dark:border-slate-700"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      void deleteImageByUrl(imageUrl);
                      setImageUrl('');
                    }}
                    className="absolute -top-2 -right-2 w-6 h-6 rounded-full bg-rose-600 text-white flex items-center justify-center shadow-md cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  disabled={uploadingImg}
                  onClick={() => fileInputRef.current?.click()}
                  className="inline-flex items-center gap-2 px-4 h-10 rounded-xl bg-slate-50 dark:bg-slate-800 border border-dashed border-slate-300 dark:border-slate-600 text-xs font-bold text-slate-600 dark:text-slate-300 hover:border-rose-400 cursor-pointer"
                >
                  {uploadingImg ? (
                    <Loader2 className="w-4 h-4 animate-spin text-rose-500" />
                  ) : (
                    <UploadCloud className="w-4 h-4 text-rose-500" />
                  )}
                  <span>ແນບຮູບພາບ</span>
                </button>
              )}
            </div>

            {/* Footer Submit */}
            <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
              <button
                type="button"
                onClick={() => setView('list')}
                className="h-10 px-4 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 text-xs font-bold cursor-pointer"
              >
                ຍົກເລີກ
              </button>
              <button
                type="submit"
                disabled={submitting || !description.trim()}
                className="inline-flex items-center gap-1.5 h-10 px-5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-extrabold shadow-xs cursor-pointer active:scale-95 disabled:opacity-50"
              >
                {submitting ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Send className="w-3.5 h-3.5" />
                )}
                <span>ສົ່ງແຈ້ງບັນຫາ</span>
              </button>
            </div>
          </form>
        ) : loading ? (
          <div className="py-16 flex flex-col items-center justify-center gap-2 text-slate-400">
            <Loader2 className="w-6 h-6 animate-spin text-rose-500" />
            <span className="text-xs font-bold">ກຳລັງໂຫຼດ...</span>
          </div>
        ) : filteredTickets.length === 0 ? (
          <div className="py-14 text-center bg-white/85 dark:bg-slate-900/70 rounded-2xl border border-slate-200/70 dark:border-slate-800 space-y-3">
            <p className="text-sm font-bold text-slate-500 dark:text-slate-400">
              ຍັງບໍ່ມີລາຍການແຈ້ງບັນຫາ
            </p>
            <button
              type="button"
              onClick={() => setView('create')}
              className="inline-flex items-center gap-1.5 h-9 px-4 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-extrabold shadow-xs cursor-pointer active:scale-95"
            >
              <Plus className="w-4 h-4" />
              <span>ແຈ້ງບັນຫາ</span>
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
            {filteredTickets.map((tk) => (
              <motion.div
                key={tk.noteId}
                initial={{ opacity: 0, y: 4 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.16 }}
                className="p-3 sm:p-3.5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 shadow-2xs flex flex-col gap-2.5"
              >
                {/* Top Badges + Date */}
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-1.5 flex-wrap">
                    {isPrimaryAdminView && (
                      <span className="text-[11px] font-black px-2 py-0.5 rounded-md bg-indigo-50 dark:bg-indigo-500/20 text-indigo-700 dark:text-indigo-300 border border-indigo-200/70 dark:border-indigo-500/30">
                        {tk.shopName}
                      </span>
                    )}
                    <span className="text-[11px] font-extrabold px-2 py-0.5 rounded-md bg-rose-50 dark:bg-rose-500/15 text-rose-600 dark:text-rose-300 border border-rose-200/70 dark:border-rose-500/30">
                      {tk.category}
                    </span>
                    {tk.priority === 'urgent' && (
                      <span className="text-[10.5px] font-black px-2 py-0.5 rounded-md bg-amber-500 text-white inline-flex items-center gap-0.5">
                        <Flame className="w-3 h-3" /> ດ່ວນ
                      </span>
                    )}
                    <span
                      className={`text-[10.5px] font-extrabold px-2 py-0.5 rounded-md ${
                        tk.status === 'resolved'
                          ? 'bg-emerald-50 dark:bg-emerald-500/20 text-emerald-600 dark:text-emerald-300'
                          : 'bg-sky-50 dark:bg-sky-500/20 text-sky-600 dark:text-sky-300'
                      }`}
                    >
                      {tk.status === 'resolved' ? 'ແກ້ໄຂແລ້ວ' : 'ລໍຖ້າ'}
                    </span>
                  </div>
                  <span className="text-[11px] font-mono text-slate-400 shrink-0">
                    {fmtShortDate(tk.createdAt)}
                  </span>
                </div>

                {/* Content + Evidence Image */}
                <div className="flex items-start gap-3">
                  {tk.imageUrl && (
                    <ResilientImage
                      src={tk.imageUrl}
                      alt="Evidence"
                      iconClassName="w-5 h-5"
                      onClick={() =>
                        setGalleryImages([{ url: tk.imageUrl!, title: tk.category }])
                      }
                      className="w-16 h-16 rounded-xl object-cover shrink-0 border border-slate-200 dark:border-slate-700 cursor-pointer hover:opacity-90"
                    />
                  )}
                  <div className="flex-1 min-w-0 space-y-1">
                    {(tk.orderRef || tk.customerPhone) && (
                      <div className="flex items-center gap-2 flex-wrap text-xs font-extrabold text-slate-800 dark:text-slate-100">
                        {tk.orderRef && <span>{tk.orderRef}</span>}
                        {tk.customerPhone && (
                          <span className="inline-flex items-center gap-1 font-mono text-emerald-700 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-500/15 px-1.5 py-0.5 rounded-md text-[11px]">
                            <Phone className="w-3 h-3" />
                            {tk.customerPhone}
                          </span>
                        )}
                      </div>
                    )}
                    <p className="text-[13px] text-slate-700 dark:text-slate-200 whitespace-pre-wrap leading-relaxed">
                      {tk.description}
                    </p>
                  </div>
                </div>

                {/* Admin Reply Display */}
                {tk.adminReply && (
                  <div className="px-3 py-2 rounded-xl bg-emerald-50/80 dark:bg-emerald-500/15 border border-emerald-200/70 dark:border-emerald-500/25 text-xs text-emerald-800 dark:text-emerald-200 flex items-start gap-2">
                    <MessageSquareReply className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
                    <p className="whitespace-pre-wrap leading-relaxed font-medium">
                      {tk.adminReply}
                    </p>
                  </div>
                )}

                {/* Role-Gated Action Footer */}
                {isPrimaryAdminView ? (
                  <div className="space-y-2 pt-2 border-t border-slate-100 dark:border-slate-800">
                    <div className="flex items-center gap-1.5">
                      <input
                        type="text"
                        value={replyDrafts[tk.noteId] ?? tk.adminReply ?? ''}
                        onChange={(e) =>
                          setReplyDrafts((prev) => ({
                            ...prev,
                            [tk.noteId]: e.target.value,
                          }))
                        }
                        placeholder="ຕອບກັບ..."
                        className="flex-1 h-8 px-2.5 rounded-lg bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs text-slate-800 dark:text-white outline-none focus:border-emerald-500"
                      />
                      <button
                        type="button"
                        disabled={updatingId === tk.noteId}
                        onClick={() =>
                          handleAdminUpdate(
                            tk,
                            tk.status === 'open' ? 'resolved' : 'open'
                          )
                        }
                        className={`inline-flex items-center gap-1 h-8 px-2.5 rounded-lg text-[11px] font-bold cursor-pointer shrink-0 ${
                          tk.status === 'open'
                            ? 'bg-emerald-600 hover:bg-emerald-700 text-white'
                            : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                        }`}
                      >
                        {updatingId === tk.noteId ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <CheckCircle2 className="w-3.5 h-3.5" />
                        )}
                        <span>{tk.status === 'open' ? 'ປິດເຄສ' : 'ເປີດຄືນ'}</span>
                      </button>
                      <button
                        type="button"
                        disabled={updatingId === tk.noteId}
                        onClick={() => handleDeleteTicket(tk)}
                        className="w-8 h-8 rounded-lg bg-rose-50 dark:bg-rose-500/15 hover:bg-rose-100 text-rose-600 dark:text-rose-400 flex items-center justify-center cursor-pointer shrink-0"
                        title="ລຶບ"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ) : (
                  tk.status === 'open' && (
                    <div className="flex justify-end pt-1.5 border-t border-slate-100 dark:border-slate-800">
                      <button
                        type="button"
                        disabled={updatingId === tk.noteId}
                        onClick={() => handleDeleteTicket(tk)}
                        className="inline-flex items-center gap-1 h-7 px-2.5 rounded-lg bg-rose-50 dark:bg-rose-500/15 hover:bg-rose-100 text-rose-600 dark:text-rose-400 text-[11px] font-bold cursor-pointer"
                      >
                        <Trash2 className="w-3 h-3" />
                        <span>ຍົກເລີກ</span>
                      </button>
                    </div>
                  )
                )}
              </motion.div>
            ))}
          </div>
        )}
      </div>

      <ImageGalleryModal
        images={galleryImages}
        initialIndex={0}
        isOpen={galleryImages.length > 0}
        onClose={() => setGalleryImages([])}
      />
    </div>
  );
}
