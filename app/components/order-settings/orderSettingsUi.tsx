'use client';

import React from 'react';
import { Loader2, Save } from 'lucide-react';

// ── Modern Design Tokens ──────────────────────────────────────────────────
export const card =
  'bg-white dark:bg-slate-900/90 backdrop-blur-xl border border-slate-200/80 dark:border-slate-800 shadow-xs rounded-[24px] p-5 sm:p-6 transition-all';

export const inputCls =
  'w-full h-11 bg-slate-50/90 dark:bg-slate-800/70 border border-slate-200/90 dark:border-slate-700/80 rounded-xl px-3.5 text-[15px] font-medium text-slate-800 dark:text-slate-100 placeholder-slate-400 dark:placeholder-slate-500 outline-none transition-all focus:bg-white dark:focus:bg-slate-800 focus:border-violet-500 dark:focus:border-violet-500 focus:ring-4 focus:ring-violet-500/10';

export const lbl = 'block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1.5';

export const primaryBtn =
  'inline-flex items-center justify-center gap-2 h-11 px-5 rounded-xl bg-gradient-to-r from-violet-600 to-indigo-600 hover:from-violet-700 hover:to-indigo-700 text-white text-sm font-bold shadow-md shadow-violet-500/20 active:scale-[0.98] transition-all disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer';

// ── Setting Section Wrapper ───────────────────────────────────────────────
export function SettingSection({
  icon,
  label,
  subtitle,
  color,
  children,
  onSave,
  saving,
  saveLabel = 'ບັນທຶກການຕັ້ງຄ່າ',
}: {
  icon: React.ReactNode;
  label: string;
  subtitle?: string;
  color: string;
  children: React.ReactNode;
  onSave?: () => void;
  saving?: boolean;
  saveLabel?: string;
}) {
  return (
    <div className={card}>
      <div className="flex items-start sm:items-center justify-between gap-3 mb-5 pb-4 border-b border-slate-100 dark:border-slate-800">
        <div className="flex items-center gap-3">
          <span className={`w-10 h-10 rounded-2xl flex items-center justify-center shrink-0 shadow-xs ${color}`}>
            {icon}
          </span>
          <div>
            <h3 className="text-[15px] sm:text-base font-extrabold text-slate-900 dark:text-white leading-snug">
              {label}
            </h3>
            {subtitle && <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">{subtitle}</p>}
          </div>
        </div>
      </div>

      <div className="space-y-5">{children}</div>

      {onSave && (
        <div className="mt-6 pt-4 border-t border-slate-100 dark:border-slate-800 flex justify-end">
          <button type="button" onClick={onSave} disabled={saving} className={`${primaryBtn} w-full sm:w-auto`}>
            {saving ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                <span>ກຳລັງບັນທຶກ...</span>
              </>
            ) : (
              <>
                <Save className="w-4 h-4" />
                <span>{saveLabel}</span>
              </>
            )}
          </button>
        </div>
      )}
    </div>
  );
}

// ── Toggle Switch ─────────────────────────────────────────────────────────
export function Toggle({
  checked,
  onChange,
  label,
  desc,
}: {
  checked: boolean;
  onChange: () => void;
  label: string;
  desc: string;
}) {
  return (
    <div
      onClick={onChange}
      className="flex items-center justify-between gap-4 p-4 rounded-2xl bg-slate-50/80 dark:bg-slate-800/40 border border-slate-200/70 dark:border-slate-700/60 transition-all hover:border-violet-300 dark:hover:border-violet-500/40 cursor-pointer select-none"
    >
      <div>
        <p className="text-sm font-bold text-slate-800 dark:text-slate-100">{label}</p>
        <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">{desc}</p>
      </div>
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          onChange();
        }}
        className={`relative w-12 h-6 rounded-full transition-colors duration-200 shrink-0 focus:outline-none focus:ring-2 focus:ring-violet-500/30 ${
          checked ? 'bg-violet-600' : 'bg-slate-300 dark:bg-slate-700'
        }`}
      >
        <span
          className={`absolute top-1 left-1 w-4 h-4 bg-white rounded-full shadow-xs transition-transform duration-200 ${
            checked ? 'translate-x-6' : 'translate-x-0'
          }`}
        />
      </button>
    </div>
  );
}

export type CategoryTab =
  | 'hub'
  | 'profile'
  | 'shop'
  | 'contact_link'
  | 'staff'
  | 'shops'
  | 'new_shop'
  | 'notifications'
  | 'general'
  | 'security'
  | 'pin'
  | 'phone'
  | 'transport_phones'
  | 'packages'
  | 'backup';
