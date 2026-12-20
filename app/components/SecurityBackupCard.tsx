'use client';

import React, { useState, useEffect } from 'react';
import {
  ShieldCheck,
  Database,
  Download,
  CheckCircle2,
  Loader2,
  Clock,
} from 'lucide-react';
import {
  exportShopDatabaseBackup,
  getLastBackupTimestamp,
  BackupSummary,
} from '@/app/lib/backupUtils';

interface SecurityBackupCardProps {
  shopSlug: string;
  isPrimaryAdmin?: boolean;
}

const SECURITY_LAYERS = [
  {
    title: 'API & Secret Proxy Shield',
    desc: 'ຊ່ອນຄີລັບທັງໝົດໄວ້ຫຼັງ Edge Functions & Cloudflare Worker ດ້ວຍ JWT Auth',
  },
  {
    title: 'Magic-Byte & Rate Limit',
    desc: 'ກວດລາຍເຊັນໄຟລ໌ຮູບແທ້ (JPEG/PNG/WebP/GIF) + ກັນຍິງສະແປມຕໍ່ IP',
  },
  {
    title: 'PBKDF2 PIN & Server Rate Lock',
    desc: 'ເຂົ້າລະຫັດ PIN ດ້ວຍ PBKDF2-SHA256 + ລັອກຝັ່ງເຊີບເວີເມື່ອໃສ່ຜິດ 5 ຄັ້ງ',
  },
  {
    title: 'HSTS & Content-Security-Policy',
    desc: 'ບັງຄັບ HTTPS 100% + ບລັອກສະຄຣິບ/ໂດເມນແປກປອມ',
  },
  {
    title: 'R2 Tenant-Scoped Cleanup',
    desc: 'ກວດສິດເຈົ້າຂອງຮ້ານກ່ອນລຶບຮູບໃນ Cloudflare R2 ທຸກຄັ້ງ',
  },
  {
    title: 'RLS Multi-Shop Data Isolation',
    desc: 'ແຍກສິດ ແລະ ຂໍ້ມູນຂອງແຕ່ລະຮ້ານຄ້າດ້ວຍ PostgreSQL RLS ຕາມ JWT',
  },
];

export default function SecurityBackupCard({
  shopSlug,
  isPrimaryAdmin = false,
}: SecurityBackupCardProps) {
  const [exporting, setExporting] = useState(false);
  const [lastBackup, setLastBackup] = useState<string | null>(null);
  const [summary, setSummary] = useState<BackupSummary | null>(null);
  const [errMsg, setErrMsg] = useState('');

  useEffect(() => {
    setLastBackup(getLastBackupTimestamp(shopSlug));
  }, [shopSlug]);

  const handleBackup = async () => {
    setExporting(true);
    setErrMsg('');
    try {
      const res = await exportShopDatabaseBackup(shopSlug);
      setSummary(res);
      setLastBackup(res.exportedAt);
    } catch (err: any) {
      setErrMsg(err?.message || 'ບໍ່ສາມາດສຳຮອງຂໍ້ມູນໄດ້ ກະລຸນາລອງໃໝ່');
    } finally {
      setExporting(false);
    }
  };

  return (
    <div className="bg-white/95 dark:bg-slate-900/90 backdrop-blur-xl rounded-2xl border border-slate-200/80 dark:border-slate-800/90 p-5 sm:p-6 shadow-sm space-y-5">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-slate-100 dark:border-slate-800">
        <div className="flex items-center gap-3.5">
          <div className="w-11 h-11 rounded-2xl bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 flex items-center justify-center shrink-0">
            <ShieldCheck className="w-6 h-6" />
          </div>
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <h3 className="text-base font-extrabold text-slate-900 dark:text-white">
                {isPrimaryAdmin
                  ? 'ສູນຄວາມປອດໄພ & ສຳຮອງຂໍ້ມູນ (Security & Cloud Backup)'
                  : 'ສຳຮອງຂໍ້ມູນຮ້ານຄ້າ (Shop Backup)'}
              </h3>
              {isPrimaryAdmin && (
                <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-black bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20">
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  ປອດໄພສູງສຸດ (6/6)
                </span>
              )}
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              {isPrimaryAdmin
                ? 'ກວດສອບສະຖານະການປ້ອງກັນລະບົບ ແລະ ດາວໂຫລດໄຟລ໌ສຳຮອງຂໍ້ມູນຮ້ານຄ້າເກັບໄວ້'
                : 'ດາວໂຫລດໄຟລ໌ສຳຮອງຂໍ້ມູນອໍເດີ, ສະຕ໋ອກ ແລະ ໂນ້ດຂອງຮ້ານທ່ານເກັບໄວ້'}
            </p>
          </div>
        </div>
      </div>

      {/* 6-Layer System Infrastructure Security Shield (Primary Admin ONLY) */}
      {isPrimaryAdmin && (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          {SECURITY_LAYERS.map((item, idx) => (
            <div
              key={idx}
              className="flex items-start gap-3 p-3.5 rounded-xl bg-slate-50/90 dark:bg-slate-800/50 border border-slate-200/70 dark:border-slate-700/60"
            >
              <div className="w-7 h-7 rounded-lg bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 flex items-center justify-center shrink-0 mt-0.5">
                <CheckCircle2 className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <p className="text-xs font-extrabold text-slate-900 dark:text-white leading-snug">
                  {item.title}
                </p>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 leading-relaxed">
                  {item.desc}
                </p>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* One-Click Database Backup Box (Isolated to current shopSlug) */}
      <div className="p-4 sm:p-5 rounded-2xl bg-gradient-to-br from-teal-500/10 via-emerald-500/5 to-cyan-500/10 dark:from-teal-500/15 dark:via-slate-800/70 dark:to-cyan-500/10 border border-teal-500/25 dark:border-teal-500/30 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2 text-sm font-extrabold text-slate-900 dark:text-white">
            <Database className="w-4 h-4 text-teal-600 dark:text-teal-400" />
            <span>ສຳຮອງຂໍ້ມູນຮ້ານຄ້າທັງໝົດ (1-Click Full Backup)</span>
          </div>
          <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
            ດາວໂຫລດຂໍ້ມູນອໍເດີ, ສະຕ໋ອກ, ໂນ້ດ, ສິນຄ້າໜ້າຮ້ານ ແລະ ການຕັ້ງຄ່າຂອງຮ້ານ{' '}
            <span className="font-mono font-bold text-teal-600 dark:text-teal-400">
              @{shopSlug || 'namfon'}
            </span>{' '}
            ເປັນໄຟລ໌ <code className="font-mono font-bold">.json</code> (ຕັດຂໍ້ມູນລະຫັດລັບອອກອັດຕະໂນມັດ)
          </p>
          <div className="flex items-center gap-1.5 text-[11px] text-slate-500 dark:text-slate-400 pt-1">
            <Clock className="w-3.5 h-3.5" />
            <span>
              ສຳຮອງຂໍ້ມູນລ່າສຸດ:{' '}
              <strong className="text-slate-700 dark:text-slate-200">
                {lastBackup
                  ? new Date(lastBackup).toLocaleString('lo-LA')
                  : 'ຍັງບໍ່ເຄີຍສຳຮອງຂໍ້ມູນໃນອຸປະກອນນີ້'}
              </strong>
            </span>
          </div>
        </div>

        <button
          type="button"
          onClick={handleBackup}
          disabled={exporting}
          className="inline-flex items-center justify-center gap-2 h-11 px-5 rounded-xl bg-gradient-to-r from-teal-600 to-emerald-600 hover:from-teal-500 hover:to-emerald-500 text-white text-xs sm:text-sm font-extrabold shadow-md shadow-teal-500/20 transition-all disabled:opacity-50 cursor-pointer shrink-0"
        >
          {exporting ? (
            <>
              <Loader2 className="w-4 h-4 animate-spin" />
              <span>ກຳລັງສຳຮອງຂໍ້ມູນ...</span>
            </>
          ) : (
            <>
              <Download className="w-4 h-4" />
              <span>ດາວໂຫລດໄຟລ໌ Backup (.JSON)</span>
            </>
          )}
        </button>
      </div>

      {summary && (
        <div className="p-3.5 rounded-xl bg-emerald-500/10 border border-emerald-500/25 text-emerald-700 dark:text-emerald-300 text-xs font-bold flex items-center justify-between flex-wrap gap-2">
          <span>
            ✅ ດາວໂຫລດໄຟລ໌ສຳຮອງຂໍ້ມູນສຳເລັດ! (ອໍເດີ {summary.counts.orders} • ສະຕ໋ອກ{' '}
            {summary.counts.stocks} • ໂນ້ດ {summary.counts.notes} • ສິນຄ້າໜ້າຮ້ານ{' '}
            {summary.counts.storefrontProducts})
          </span>
        </div>
      )}

      {errMsg && (
        <div className="p-3.5 rounded-xl bg-rose-500/10 border border-rose-500/25 text-rose-600 dark:text-rose-400 text-xs font-bold">
          ⚠️ {errMsg}
        </div>
      )}
    </div>
  );
}
