'use client';

import React, { useState, useEffect, useCallback } from 'react';
import { createPortal } from 'react-dom';
import { Download, X, Share, PlusSquare, Smartphone, ExternalLink, Copy, Check, MoreVertical } from 'lucide-react';

/**
 * Universal PWA Install Hook
 * - Captures beforeinstallprompt (early or via window.__pwaPrompt)
 * - Directly triggers native 1-tap Android install prompt
 * - Separate guides for iOS Safari and In-App Browsers (WhatsApp / LINE / FB)
 * - Standalone detection (completely disappears once installed)
 */
export function usePWAInstall() {
  const [deferredPrompt, setDeferredPrompt] = useState<any>(null);
  const [isInstalled, setIsInstalled] = useState<boolean>(true); // default true to prevent flash
  const [isDismissed, setIsDismissed] = useState<boolean>(false);
  const [showIOSModal, setShowIOSModal] = useState<boolean>(false);
  const [showInAppModal, setShowInAppModal] = useState<boolean>(false);
  const [showAndroidModal, setShowAndroidModal] = useState<boolean>(false);
  const [isIOS, setIsIOS] = useState<boolean>(false);
  const [isAndroid, setIsAndroid] = useState<boolean>(false);
  const [isInAppBrowser, setIsInAppBrowser] = useState<boolean>(false);
  const [mounted, setMounted] = useState<boolean>(false);

  useEffect(() => {
    setMounted(true);

    // 1. Check if running in standalone mode (already installed & opened from home screen)
    const checkIsStandalone = () => {
      if (typeof window === 'undefined') return true;
      const isStandaloneMedia = window.matchMedia('(display-mode: standalone)').matches;
      const isStandaloneNav = (window.navigator as any).standalone === true;
      const isAndroidApp = document.referrer.includes('android-app://');

      return isStandaloneMedia || isStandaloneNav || isAndroidApp;
    };

    const standalone = checkIsStandalone();
    setIsInstalled(standalone);

    // If already installed and running as standalone app, don't show any install prompts
    if (standalone) return;

    // Check if dismissed in this session
    if (sessionStorage.getItem('pwa_banner_dismissed') === 'true') {
      setIsDismissed(true);
    }

    // Platform & Browser detection
    const ua = window.navigator.userAgent.toLowerCase();
    const isIosDevice = /iphone|ipad|ipod/.test(ua) && !(window as any).MSStream;
    const isAndroidDevice = /android/.test(ua);
    const inApp = /fban|fbav|line|instagram|micromessenger|whatsapp/.test(ua);

    setIsIOS(isIosDevice);
    setIsAndroid(isAndroidDevice);
    setIsInAppBrowser(inApp);

    // 2. Check early captured prompt from window.__pwaPrompt
    if ((window as any).__pwaPrompt) {
      setDeferredPrompt((window as any).__pwaPrompt);
      setIsInstalled(false);
    }

    // 3. Listen for early capture event
    const handlePromptReady = () => {
      if ((window as any).__pwaPrompt) {
        setDeferredPrompt((window as any).__pwaPrompt);
        setIsInstalled(false);
      }
    };
    window.addEventListener('pwa-prompt-ready', handlePromptReady);

    // 4. Listen for beforeinstallprompt event (Chromium / Android / Edge)
    const handleBeforeInstallPrompt = (e: any) => {
      e.preventDefault();
      (window as any).__pwaPrompt = e;
      setDeferredPrompt(e);
      setIsInstalled(false);
    };
    window.addEventListener('beforeinstallprompt', handleBeforeInstallPrompt);

    // 5. Listen for appinstalled event
    const handleAppInstalled = () => {
      setIsInstalled(true);
      setDeferredPrompt(null);
      (window as any).__pwaPrompt = null;
      localStorage.setItem('pwa_installed', 'true');
    };
    window.addEventListener('appinstalled', handleAppInstalled);

    return () => {
      window.removeEventListener('pwa-prompt-ready', handlePromptReady);
      window.removeEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
      window.removeEventListener('appinstalled', handleAppInstalled);
    };
  }, []);

  const triggerInstall = useCallback(async () => {
    // Check if we have prompt ready
    const prompt = deferredPrompt || (typeof window !== 'undefined' ? (window as any).__pwaPrompt : null);

    // A. Native 1-Tap direct install (Android Chrome, Edge, desktop Chromium)
    if (prompt) {
      try {
        await prompt.prompt();
        const choiceResult = await prompt.userChoice;
        if (choiceResult?.outcome === 'accepted') {
          setIsInstalled(true);
          localStorage.setItem('pwa_installed', 'true');
        }
      } catch (err) {
        console.error('PWA install prompt error:', err);
      }
      setDeferredPrompt(null);
      if (typeof window !== 'undefined') {
        (window as any).__pwaPrompt = null;
      }
      return;
    }

    // B. In-App Browser detected (Opened inside WhatsApp / LINE / Facebook)
    if (isInAppBrowser) {
      setShowInAppModal(true);
      return;
    }

    // C. iPhone / iPad (iOS Safari)
    if (isIOS) {
      setShowIOSModal(true);
      return;
    }

    // D. Android without captured prompt (e.g. Samsung Internet or early click)
    if (isAndroid) {
      setShowAndroidModal(true);
      return;
    }

    // E. Default fallback
    setShowAndroidModal(true);
  }, [deferredPrompt, isInAppBrowser, isIOS, isAndroid]);

  const dismissBanner = useCallback(() => {
    setIsDismissed(true);
    sessionStorage.setItem('pwa_banner_dismissed', 'true');
  }, []);

  return {
    mounted,
    isInstalled,
    isDismissed,
    showIOSModal,
    setShowIOSModal,
    showInAppModal,
    setShowInAppModal,
    showAndroidModal,
    setShowAndroidModal,
    triggerInstall,
    dismissBanner,
    isIOS,
    isAndroid,
    isInAppBrowser,
  };
}

/**
 * In-App Browser Guidance Modal (WhatsApp, LINE, Facebook)
 */
export function InAppBrowserModal({
  isOpen,
  onClose,
}: {
  isOpen: boolean;
  onClose: () => void;
}) {
  const [copied, setCopied] = useState(false);
  if (!isOpen || typeof document === 'undefined') return null;

  const handleCopy = async () => {
    if (typeof window === 'undefined') return;
    const url = window.location.href;
    let ok = false;
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(url);
        ok = true;
      }
    } catch {}
    if (!ok) {
      try {
        const ta = document.createElement('textarea');
        ta.value = url;
        ta.setAttribute('readonly', '');
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.select();
        ok = document.execCommand('copy');
        document.body.removeChild(ta);
      } catch {}
    }
    if (ok) {
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    }
  };

  return createPortal(
    <div
      className="fixed inset-0 z-[10000] bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-4 animate-fade-in"
      onClick={onClose}
    >
      <div
        className="w-full max-w-sm rounded-[26px] bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden p-5 space-y-4"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between pb-3 border-b border-slate-100 dark:border-slate-800">
          <div className="flex items-center gap-2.5">
            <div className="w-10 h-10 rounded-2xl bg-amber-500/15 text-amber-600 dark:text-amber-400 flex items-center justify-center font-bold">
              <ExternalLink className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-sm font-black text-slate-900 dark:text-white">
                ເປີດໃນ Chrome / Safari
              </h3>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                ເພື່ອກົດຕິດຕັ້ງແອັບລົງມືຖືໄດ້ທັນທີ
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 text-slate-500 flex items-center justify-center cursor-pointer transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed bg-amber-50 dark:bg-amber-950/30 p-3 rounded-xl border border-amber-200/70 dark:border-amber-800/50">
          ທ່ານກຳລັງເປີດຜ່ານແອັບແຊັດ (ເຊັ່ນ WhatsApp ຫຼື LINE) ເຊິ່ງລະບົບຈະປິດກັ້ນການຕິດຕັ້ງແອັບ.
        </div>

        <div className="space-y-2 text-xs">
          <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/70 dark:border-slate-700/60 flex items-start gap-3">
            <span className="w-6 h-6 rounded-lg bg-teal-500/15 text-teal-600 dark:text-teal-400 flex items-center justify-center font-black shrink-0 text-[11px]">
              1
            </span>
            <div className="text-slate-700 dark:text-slate-200 leading-snug">
              ກົດປຸ່ມເມນູ <strong>3 ຈຸດ (⋮)</strong> ຫຼືປຸ່ມແບ່ງປັນ ຢູ່ມຸມຂວາເທິງຂອງໜ້າຈໍນີ້
            </div>
          </div>

          <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/70 dark:border-slate-700/60 flex items-start gap-3">
            <span className="w-6 h-6 rounded-lg bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 flex items-center justify-center font-black shrink-0 text-[11px]">
              2
            </span>
            <div className="text-slate-700 dark:text-slate-200 leading-snug">
              ເລືອກ <strong>&quot;Open in Chrome&quot;</strong> (ຫຼື &quot;Open in Safari&quot;)
            </div>
          </div>
        </div>

        <div className="flex gap-2 pt-1">
          <button
            type="button"
            onClick={handleCopy}
            className="flex-1 py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 text-slate-800 dark:text-slate-200 font-bold text-xs flex items-center justify-center gap-1.5 transition-all cursor-pointer"
          >
            {copied ? <Check className="w-4 h-4 text-emerald-500" /> : <Copy className="w-4 h-4" />}
            <span>{copied ? 'ຄັດລອກລິ້ງແລ້ວ!' : 'ຄັດລອກລິ້ງ'}</span>
          </button>
          <button
            type="button"
            onClick={onClose}
            className="flex-1 py-2.5 rounded-xl bg-gradient-to-r from-teal-600 to-emerald-600 text-white font-extrabold text-xs shadow-md transition-all cursor-pointer"
          >
            ເຂົ້າໃຈແລ້ວ
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
}

/**
 * Android 1-Tap Guidance Modal (Fallback when prompt hasn't arrived)
 */
export function AndroidInstallModal({
  isOpen,
  onClose,
}: {
  isOpen: boolean;
  onClose: () => void;
}) {
  if (!isOpen || typeof document === 'undefined') return null;

  return createPortal(
    <div
      className="fixed inset-0 z-[10000] bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-4 animate-fade-in"
      onClick={onClose}
    >
      <div
        className="w-full max-w-sm rounded-[26px] bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden p-5 space-y-4"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between pb-3 border-b border-slate-100 dark:border-slate-800">
          <div className="flex items-center gap-2.5">
            <div className="w-10 h-10 rounded-2xl bg-teal-500/15 text-teal-600 dark:text-teal-400 flex items-center justify-center font-bold">
              <Smartphone className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-sm font-black text-slate-900 dark:text-white">
                ຕິດຕັ້ງແອັບລົງມືຖື Android
              </h3>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                ກົດຕິດຕັ້ງຜ່ານເມນູ Chrome ງ່າຍໆ
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 text-slate-500 flex items-center justify-center cursor-pointer transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="space-y-2 text-xs">
          <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/70 dark:border-slate-700/60 flex items-start gap-3">
            <span className="w-6 h-6 rounded-lg bg-teal-500/15 text-teal-600 dark:text-teal-400 flex items-center justify-center font-black shrink-0 text-[11px]">
              1
            </span>
            <div className="text-slate-700 dark:text-slate-200 leading-snug">
              ກົດປຸ່ມເມນູ <strong className="text-teal-600 dark:text-teal-400 font-bold inline-flex items-center gap-1">3 ຈຸດ (⋮) <MoreVertical className="w-3.5 h-3.5 inline" /></strong> ຢູ່ມຸມຂວາເທິງຂອງ Chrome
            </div>
          </div>

          <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/70 dark:border-slate-700/60 flex items-start gap-3">
            <span className="w-6 h-6 rounded-lg bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 flex items-center justify-center font-black shrink-0 text-[11px]">
              2
            </span>
            <div className="text-slate-700 dark:text-slate-200 leading-snug">
              ກົດເລືອກ <strong className="text-emerald-600 dark:text-emerald-400 font-bold">&quot;ຕິດຕັ້ງແອັບ&quot; (Install app)</strong> ຫຼື &quot;ເພີ່ມລົງໜ້າຈໍຫຼັກ&quot;
            </div>
          </div>

          <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/70 dark:border-slate-700/60 flex items-start gap-3">
            <span className="w-6 h-6 rounded-lg bg-blue-500/15 text-blue-600 dark:text-blue-400 flex items-center justify-center font-black shrink-0 text-[11px]">
              3
            </span>
            <div className="text-slate-700 dark:text-slate-200 leading-snug">
              ກົດ <strong className="text-blue-600 dark:text-blue-400 font-bold">&quot;ຕິດຕັ້ງ&quot; (Install)</strong> — ໄອຄອນແອັບຈະຖືກຕິດຕັ້ງລົງໜ້າຈໍທັນທີ!
            </div>
          </div>
        </div>

        <button
          type="button"
          onClick={onClose}
          className="w-full py-2.5 rounded-xl bg-gradient-to-r from-teal-600 to-emerald-600 hover:from-teal-700 hover:to-emerald-700 text-white font-extrabold text-xs shadow-md transition-all cursor-pointer"
        >
          ເຂົ້າໃຈແລ້ວ
        </button>
      </div>
    </div>,
    document.body
  );
}

/**
 * iOS Safari Guidance Modal (iPhone / iPad)
 */
export function IOSInstallModal({
  isOpen,
  onClose,
}: {
  isOpen: boolean;
  onClose: () => void;
}) {
  if (!isOpen || typeof document === 'undefined') return null;

  return createPortal(
    <div
      className="fixed inset-0 z-[10000] bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-4 animate-fade-in"
      onClick={onClose}
    >
      <div
        className="w-full max-w-sm rounded-[26px] bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden p-5 space-y-4"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between pb-3 border-b border-slate-100 dark:border-slate-800">
          <div className="flex items-center gap-2.5">
            <div className="w-10 h-10 rounded-2xl bg-teal-500/15 text-teal-600 dark:text-teal-400 flex items-center justify-center font-bold">
              <Smartphone className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-sm font-black text-slate-900 dark:text-white">
                ວິທີຕິດຕັ້ງແອັບເທິງ iPhone (iOS)
              </h3>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                ຕິດຕັ້ງຜ່ານ Safari ງ່າຍໆ 3 ຂັ້ນຕອນ
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 text-slate-500 flex items-center justify-center cursor-pointer transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="space-y-2.5 text-xs">
          <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/70 dark:border-slate-700/60 flex items-start gap-3">
            <span className="w-6 h-6 rounded-lg bg-blue-500/15 text-blue-600 dark:text-blue-400 flex items-center justify-center font-black shrink-0 text-[11px]">
              1
            </span>
            <div className="text-slate-700 dark:text-slate-200 leading-snug">
              ກົດປຸ່ມແບ່ງປັນ <strong className="text-blue-600 dark:text-blue-400 font-bold inline-flex items-center gap-1">Share <Share className="w-3.5 h-3.5 inline" /></strong> ຢູ່ແຖບດ້ານລຸ່ມຂອງ Safari
            </div>
          </div>

          <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/70 dark:border-slate-700/60 flex items-start gap-3">
            <span className="w-6 h-6 rounded-lg bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 flex items-center justify-center font-black shrink-0 text-[11px]">
              2
            </span>
            <div className="text-slate-700 dark:text-slate-200 leading-snug">
              ເລື່ອນລົງມາແລ້ວກົດເລືອກ <strong className="text-emerald-600 dark:text-emerald-400 font-bold inline-flex items-center gap-1">&quot;Add to Home Screen&quot; <PlusSquare className="w-3.5 h-3.5 inline" /></strong> (ເພີ່ມໄປທີ່ໜ້າຈໍຫຼັກ)
            </div>
          </div>

          <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/70 dark:border-slate-700/60 flex items-start gap-3">
            <span className="w-6 h-6 rounded-lg bg-teal-500/15 text-teal-600 dark:text-teal-400 flex items-center justify-center font-black shrink-0 text-[11px]">
              3
            </span>
            <div className="text-slate-700 dark:text-slate-200 leading-snug">
              ກົດ <strong className="text-teal-600 dark:text-teal-400 font-bold">&quot;Add&quot; (ເພີ່ມ)</strong> ຢູ່ມຸມຂວາເທິງ — ໄອຄອນແອັບຈະຕິດຕັ້ງລົງໜ້າຈໍທັນທີ!
            </div>
          </div>
        </div>

        <button
          type="button"
          onClick={onClose}
          className="w-full py-2.5 rounded-xl bg-gradient-to-r from-teal-600 to-emerald-600 hover:from-teal-700 hover:to-emerald-700 text-white font-extrabold text-xs shadow-md transition-all cursor-pointer"
        >
          ເຂົ້າໃຈແລ້ວ
        </button>
      </div>
    </div>,
    document.body
  );
}

/**
 * Top Header Action Button
 * Matches circular or custom header action styles.
 * Automatically disappears once installed!
 */
export function PWAInstallHeaderButton({
  className,
  children,
}: {
  className?: string;
  children?: React.ReactNode;
} = {}) {
  const {
    mounted,
    isInstalled,
    showIOSModal,
    setShowIOSModal,
    showInAppModal,
    setShowInAppModal,
    showAndroidModal,
    setShowAndroidModal,
    triggerInstall,
  } = usePWAInstall();

  if (!mounted || isInstalled) return null;

  return (
    <>
      <button
        type="button"
        onClick={triggerInstall}
        className={
          className ||
          "relative flex items-center justify-center w-11 h-11 sm:w-12 sm:h-12 rounded-full bg-gradient-to-br from-teal-500 to-emerald-600 hover:from-teal-600 hover:to-emerald-700 text-white shadow-md shadow-teal-500/25 border border-teal-400/30 transition-all active:scale-95 cursor-pointer shrink-0 animate-in fade-in"
        }
        title="ດາວໂຫຼດ / ຕິດຕັ້ງແອັບໄວ້ເທິງໜ້າຈໍ"
      >
        {children || (
          <>
            <Download className="w-5 h-5 text-white animate-bounce" />
            <span className="absolute -top-0.5 -right-0.5 w-3 h-3 bg-emerald-400 rounded-full border-2 border-white dark:border-slate-800 animate-ping" />
            <span className="absolute -top-0.5 -right-0.5 w-3 h-3 bg-emerald-500 rounded-full border-2 border-white dark:border-slate-800" />
          </>
        )}
      </button>

      <IOSInstallModal isOpen={showIOSModal} onClose={() => setShowIOSModal(false)} />
      <InAppBrowserModal isOpen={showInAppModal} onClose={() => setShowInAppModal(false)} />
      <AndroidInstallModal isOpen={showAndroidModal} onClose={() => setShowAndroidModal(false)} />
    </>
  );
}

/**
 * Smart Floating / Inline Install Banner
 * Automatically disappears once installed or dismissed!
 */
export function PWAInstallBanner({ className = '' }: { className?: string }) {
  const {
    mounted,
    isInstalled,
    isDismissed,
    showIOSModal,
    setShowIOSModal,
    showInAppModal,
    setShowInAppModal,
    showAndroidModal,
    setShowAndroidModal,
    triggerInstall,
    dismissBanner,
  } = usePWAInstall();

  if (!mounted || isInstalled || isDismissed) return null;

  return (
    <>
      <div className={`p-3 sm:p-3.5 rounded-2xl bg-gradient-to-r from-teal-900/90 via-slate-900/95 to-slate-900/95 text-white border border-teal-500/40 shadow-lg backdrop-blur-md flex items-center justify-between gap-3 animate-in fade-in slide-in-from-top-2 duration-300 ${className}`}>
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-teal-400 to-emerald-500 text-slate-950 flex items-center justify-center font-bold shrink-0 shadow-md shadow-teal-500/30">
            <Download className="w-5 h-5 text-slate-950 stroke-[2.5]" />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-1.5 flex-wrap">
              <span className="text-xs sm:text-sm font-extrabold text-white truncate">
                📲 ຕິດຕັ້ງແອັບໄວ້ເທິງໜ້າຈໍມືຖື
              </span>
              <span className="text-[9px] font-black px-1.5 py-0.2 rounded-full bg-teal-500/30 text-teal-300 border border-teal-400/30">
                PWA
              </span>
            </div>
            <p className="text-[10.5px] text-teal-100/70 truncate mt-0.5">
              ເຂົ້າໃຊ້ງານງ່າຍ, ໄວ, ບໍ່ຕ້ອງຜ່ານລິ້ງທຸກຄັ້ງ
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={triggerInstall}
            className="px-3.5 py-1.5 rounded-xl bg-gradient-to-r from-teal-400 to-emerald-400 hover:from-teal-300 hover:to-emerald-300 text-slate-950 font-black text-xs shadow-md transition-all active:scale-95 cursor-pointer flex items-center gap-1"
          >
            <span>ຕິດຕັ້ງແອັບ</span>
          </button>
          <button
            type="button"
            onClick={dismissBanner}
            className="w-7 h-7 rounded-lg hover:bg-white/10 text-slate-400 hover:text-white flex items-center justify-center transition-colors cursor-pointer"
            title="ປິດການແຈ້ງເຕືອນ"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      <IOSInstallModal isOpen={showIOSModal} onClose={() => setShowIOSModal(false)} />
      <InAppBrowserModal isOpen={showInAppModal} onClose={() => setShowInAppModal(false)} />
      <AndroidInstallModal isOpen={showAndroidModal} onClose={() => setShowAndroidModal(false)} />
    </>
  );
}

/**
 * Default Export
 */
export function InstallPWA() {
  return <PWAInstallBanner />;
}

export default InstallPWA;
