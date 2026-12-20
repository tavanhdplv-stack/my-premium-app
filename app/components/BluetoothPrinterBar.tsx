'use client';

import React, { useState, useSyncExternalStore } from 'react';
import { Bluetooth, BluetoothConnected, BluetoothOff, ChevronDown, Loader2, Printer, Scissors, SlidersHorizontal } from 'lucide-react';
import {
  connectBluetoothPrinter,
  disconnectBluetoothPrinter,
  feedPaperViaBluetooth,
  getBluetoothPrinterState,
  printTestViaBluetooth,
  subscribeBluetoothPrinter,
  updatePrinterPreferences,
  type BluetoothPrinterState,
} from '@/app/lib/bluetoothPrinter';

const SERVER_SNAPSHOT: BluetoothPrinterState = {
  supported: false,
  isIOS: false,
  connected: false,
  connecting: false,
  printing: false,
  deviceName: null,
  progressText: null,
  lastError: null,
  prefs: { paperWidthMm: 58, protocol: 'escpos', leftOffsetMm: 0, continuousNoFeed: true },
};

export function useBluetoothPrinter(): BluetoothPrinterState {
  return useSyncExternalStore(
    subscribeBluetoothPrinter,
    getBluetoothPrinterState,
    () => SERVER_SNAPSHOT
  );
}

interface BluetoothPrinterBarProps {
  compact?: boolean;
}

export default function BluetoothPrinterBar({ compact = false }: BluetoothPrinterBarProps) {
  const bt = useBluetoothPrinter();
  const [showSettings, setShowSettings] = useState(false);

  return (
    <div
      className={`w-full max-w-full overflow-hidden rounded-xl border transition-colors ${
        bt.connected
          ? 'bg-emerald-50/80 dark:bg-emerald-950/30 border-emerald-200 dark:border-emerald-800/60'
          : 'bg-slate-50/90 dark:bg-slate-800/60 border-slate-200/80 dark:border-slate-700/80'
      } ${compact ? 'px-2.5 py-2' : 'px-3 py-2'}`}
    >
      {/* Single Clean Primary Row */}
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 min-w-0 flex-1">
          {bt.connected ? (
            <>
              <button
                type="button"
                onClick={disconnectBluetoothPrinter}
                disabled={bt.printing}
                className="inline-flex items-center gap-1.5 h-8 px-2.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[11.5px] font-extrabold shadow-2xs cursor-pointer active:scale-95 disabled:opacity-60 min-w-0"
                title="ກົດເພື່ອຕັດການເຊື່ອມຕໍ່ Bluetooth"
              >
                <BluetoothConnected className="w-3.5 h-3.5 shrink-0" />
                <span className="truncate max-w-[130px] sm:max-w-[180px]">
                  {bt.progressText || bt.deviceName || 'ເຊື່ອມຕໍ່ແລ້ວ'}
                </span>
                <BluetoothOff className="w-3 h-3 opacity-80 shrink-0" />
              </button>

              <button
                type="button"
                onClick={() => void feedPaperViaBluetooth(6)}
                disabled={bt.printing}
                className="inline-flex items-center gap-1 h-8 px-2.5 rounded-lg bg-amber-500 hover:bg-amber-600 text-white text-[11px] font-extrabold shadow-2xs cursor-pointer active:scale-95 disabled:opacity-60 shrink-0"
                title="ເລື່ອນເຈ້ຍອອກເພື່ອຈີກ"
              >
                <Scissors className="w-3.5 h-3.5 shrink-0" />
                <span>ເລື່ອນເຈ້ຍ</span>
              </button>
            </>
          ) : (
            <button
              type="button"
              onClick={() => void connectBluetoothPrinter()}
              disabled={bt.connecting || bt.printing}
              className="inline-flex items-center gap-1.5 h-8 px-3 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-[11.5px] font-extrabold shadow-2xs cursor-pointer active:scale-95 disabled:opacity-60"
            >
              {bt.connecting ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
              ) : (
                <Bluetooth className="w-3.5 h-3.5 shrink-0" />
              )}
              <span>{bt.connecting ? 'ກຳລັງເຊື່ອມຕໍ່...' : 'ເຊື່ອມຕໍ່ເຄື່ອງປຣິ້ນ'}</span>
            </button>
          )}
        </div>

        {/* Compact Settings Toggle Button */}
        <button
          type="button"
          onClick={() => setShowSettings((v) => !v)}
          className={`inline-flex items-center gap-1 h-8 px-2.5 rounded-lg border text-[11px] font-bold transition-colors cursor-pointer active:scale-95 shrink-0 ${
            showSettings
              ? 'bg-slate-900 dark:bg-indigo-600 text-white border-slate-900 dark:border-indigo-500'
              : 'bg-white dark:bg-slate-900/70 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800'
          }`}
          aria-expanded={showSettings}
        >
          <SlidersHorizontal className="w-3.5 h-3.5 shrink-0" />
          <span>ຕັ້ງຄ່າ</span>
          <ChevronDown className={`w-3 h-3 transition-transform duration-200 ${showSettings ? 'rotate-180' : ''}`} />
        </button>
      </div>

      {/* Collapsible Advanced Printer Settings Drawer */}
      {showSettings && (
        <div className="mt-2.5 pt-2.5 border-t border-slate-200/80 dark:border-slate-700/70 space-y-2">
          <div className="grid grid-cols-2 gap-2">
            {/* Paper Width */}
            <div className="flex items-center justify-between gap-1.5 rounded-lg bg-white/80 dark:bg-slate-900/50 border border-slate-200/70 dark:border-slate-700/60 px-2 py-1.5">
              <span className="text-[10.5px] font-bold text-slate-500 dark:text-slate-400">ເຈ້ຍ</span>
              <div className="inline-flex rounded-md bg-slate-100 dark:bg-slate-800 p-0.5 text-[10px] font-extrabold">
                {([58, 80] as const).map((mm) => (
                  <button
                    key={mm}
                    type="button"
                    onClick={() => updatePrinterPreferences({ paperWidthMm: mm })}
                    className={`px-2 py-0.5 rounded transition-colors cursor-pointer ${
                      bt.prefs.paperWidthMm === mm
                        ? 'bg-slate-900 dark:bg-indigo-600 text-white'
                        : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-white'
                    }`}
                  >
                    {mm}mm
                  </button>
                ))}
              </div>
            </div>

            {/* Paper Feed Mode */}
            <div className="flex items-center justify-between gap-1.5 rounded-lg bg-white/80 dark:bg-slate-900/50 border border-slate-200/70 dark:border-slate-700/60 px-2 py-1.5">
              <span className="text-[10.5px] font-bold text-slate-500 dark:text-slate-400">ທ້າຍບິນ</span>
              <div className="inline-flex rounded-md bg-slate-100 dark:bg-slate-800 p-0.5 text-[10px] font-extrabold">
                {(
                  [
                    { continuous: true, label: 'ຕິດກັນ' },
                    { continuous: false, label: 'ດັນອອກ' },
                  ] as const
                ).map((opt) => (
                  <button
                    key={opt.label}
                    type="button"
                    onClick={() => updatePrinterPreferences({ continuousNoFeed: opt.continuous })}
                    className={`px-1.5 py-0.5 rounded transition-colors cursor-pointer ${
                      bt.prefs.continuousNoFeed === opt.continuous
                        ? 'bg-emerald-600 text-white'
                        : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-white'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Protocol */}
            <div className="flex items-center justify-between gap-1.5 rounded-lg bg-white/80 dark:bg-slate-900/50 border border-slate-200/70 dark:border-slate-700/60 px-2 py-1.5">
              <span className="text-[10.5px] font-bold text-slate-500 dark:text-slate-400">ລະບົບ</span>
              <div className="inline-flex rounded-md bg-slate-100 dark:bg-slate-800 p-0.5 text-[10px] font-extrabold">
                {(
                  [
                    { id: 'escpos', label: 'ESC/POS' },
                    { id: 'tspl', label: 'TSPL' },
                    { id: 'cpcl', label: 'CPCL' },
                  ] as const
                ).map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => updatePrinterPreferences({ protocol: p.id })}
                    className={`px-1.5 py-0.5 rounded transition-colors cursor-pointer ${
                      bt.prefs.protocol === p.id
                        ? 'bg-slate-900 dark:bg-indigo-600 text-white'
                        : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-white'
                    }`}
                  >
                    {p.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Alignment Offset */}
            <div className="flex items-center justify-between gap-1.5 rounded-lg bg-white/80 dark:bg-slate-900/50 border border-slate-200/70 dark:border-slate-700/60 px-2 py-1.5">
              <span className="text-[10.5px] font-bold text-slate-500 dark:text-slate-400">ຂອບ</span>
              <div className="inline-flex items-center rounded-md bg-slate-100 dark:bg-slate-800 p-0.5 text-[10px] font-extrabold">
                <button
                  type="button"
                  onClick={() =>
                    updatePrinterPreferences({
                      leftOffsetMm: Math.max(0, bt.prefs.leftOffsetMm - 2),
                    })
                  }
                  disabled={bt.prefs.leftOffsetMm <= 0}
                  className="px-1.5 py-0.5 rounded text-slate-600 dark:text-slate-300 hover:bg-white dark:hover:bg-slate-700 disabled:opacity-35 cursor-pointer"
                  aria-label="ลดขอบซ้าย"
                >
                  −
                </button>
                <button
                  type="button"
                  onClick={() => updatePrinterPreferences({ leftOffsetMm: 0 })}
                  className="px-1.5 py-0.5 text-slate-700 dark:text-slate-200 tabular-nums cursor-pointer"
                  title="ກົດເພື່ອກັບຄ່າກາງອັດຕະໂນມັດ"
                >
                  {bt.prefs.leftOffsetMm === 0 ? 'ກາງ' : `+${bt.prefs.leftOffsetMm}mm`}
                </button>
                <button
                  type="button"
                  onClick={() =>
                    updatePrinterPreferences({
                      leftOffsetMm: Math.min(30, bt.prefs.leftOffsetMm + 2),
                    })
                  }
                  disabled={bt.prefs.leftOffsetMm >= 30}
                  className="px-1.5 py-0.5 rounded text-slate-600 dark:text-slate-300 hover:bg-white dark:hover:bg-slate-700 disabled:opacity-35 cursor-pointer"
                  aria-label="เพิ่มขอบซ้าย"
                >
                  +
                </button>
              </div>
            </div>
          </div>

          {bt.connected && (
            <button
              type="button"
              onClick={() => void printTestViaBluetooth()}
              disabled={bt.printing}
              className="w-full inline-flex items-center justify-center gap-1.5 h-8 px-3 rounded-lg bg-white dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 text-[11px] font-bold cursor-pointer active:scale-[0.99] disabled:opacity-60"
            >
              {bt.printing ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin text-indigo-500" />
              ) : (
                <Printer className="w-3.5 h-3.5 text-emerald-600" />
              )}
              <span>{bt.progressText || 'ທົດສອບປຣິ້ນໃບຕົວຢ່າງ'}</span>
            </button>
          )}
        </div>
      )}

      {bt.lastError && (
        <p className="mt-1.5 text-[11px] font-semibold text-rose-600 dark:text-rose-400">
          {bt.lastError}
        </p>
      )}
      {!bt.supported && bt.isIOS && !bt.lastError && (
        <p className="mt-1 text-[10px] text-slate-500 dark:text-slate-400">
          iPhone: ເປີດເວັບຜ່ານແອັບ <strong>Bluefy</strong> ເພື່ອປຣິ້ນ Bluetooth ໂດຍກົງ
        </p>
      )}
    </div>
  );
}
