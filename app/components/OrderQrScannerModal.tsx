'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import jsQR from 'jsqr';
import {
  AlertCircle,
  ArrowUpRight,
  Camera,
  Flashlight,
  ImagePlus,
  Loader2,
  MapPin,
  Package,
  Phone,
  QrCode,
  RotateCcw,
  ZoomIn,
} from 'lucide-react';
import { BaseModal } from '@/app/components/BaseModal';
import { ResilientImage } from '@/app/components/ResilientImage';
import { ImageGalleryModal, type GalleryImage } from '@/app/components/ImageGalleryModal';
import { fetchAllOrders } from '@/app/lib/orderFetch';
import { supabase } from '@/app/lib/supabase';
import { filterOrdersForCurrentShop } from '@/app/lib/shopFilter';
import { getItemImageUrl } from '@/app/lib/uploadImage';
import { parseOrderCodeFromQr } from '@/app/lib/bluetoothPrinter';
import { parseOrderDiscount, computeDiscountAmount } from '@/app/lib/discountUtils';
import { cleanField, fmtKip, normalizeTransport } from '@/app/lib/orderFormatters';
import { formatPhoneWithZero } from '@/app/lib/phoneUtils';

interface ScannedOrderItem {
  name?: string;
  qty?: number;
  price?: number;
  status?: string;
  image_url?: string;
  imageUrl?: string;
  image?: string;
}

interface ScannedOrder {
  id: string;
  customer_name?: string;
  customer_phone?: string;
  phone?: string;
  total_sales?: number;
  price?: number;
  deposit?: number;
  transfer_amount?: number;
  payment_method?: string;
  status?: string;
  transport?: string;
  shipping_company?: string;
  village?: string;
  district?: string;
  province?: string;
  image_url?: string;
  notes?: string;
  items?: ScannedOrderItem[];
}

interface BarcodeDetectorLike {
  detect(source: HTMLVideoElement | HTMLCanvasElement | ImageBitmap): Promise<Array<{ rawValue?: string }>>;
}

function computeOrderCod(order: ScannedOrder): number {
  const activeItems = Array.isArray(order.items)
    ? order.items.filter((it) => it && (it.status || '').trim() !== 'ຍົກເລີກອໍເດີ')
    : [];
  const fromItems = activeItems.reduce(
    (sum, it) => sum + Math.max(0, Number(it?.price) || 0) * Math.max(1, Number(it?.qty) || 1),
    0
  );
  const discAmt = computeDiscountAmount(fromItems, parseOrderDiscount(order.notes));
  const total =
    activeItems.length > 0
      ? Math.max(0, fromItems - discAmt)
      : Number(order.total_sales) > 0
      ? Number(order.total_sales)
      : Number(order.price) || 0;
  const deposit = Number(order.deposit) || Number(order.transfer_amount) || 0;
  const hasPartialDeposit = deposit > 0 && total > 0 && deposit < total;
  if (
    order.status === 'ໄດ້ຮັບເງິນແລ້ວ' ||
    order.status === 'ປິດບິນແລ້ວ' ||
    (order.payment_method === 'ຈ່າຍແລ້ວ' && !hasPartialDeposit)
  ) {
    return 0;
  }
  return Math.max(0, total - deposit);
}

export function OrderQrScannerModal({
  isOpen,
  onClose,
  onOpenInList,
}: {
  isOpen: boolean;
  onClose: () => void;
  onOpenInList: (searchQuery: string) => void;
}) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const scanTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const detectorRef = useRef<BarcodeDetectorLike | null>(null);
  const handlingScanRef = useRef(false);

  const [cameraError, setCameraError] = useState<string | null>(null);
  const [cameraReady, setCameraReady] = useState(false);
  const [torchSupported, setTorchSupported] = useState(false);
  const [torchOn, setTorchOn] = useState(false);

  const [lookingUp, setLookingUp] = useState(false);
  const [scannedCode, setScannedCode] = useState<string | null>(null);
  const [matchedOrder, setMatchedOrder] = useState<ScannedOrder | null>(null);
  const [notFoundMsg, setNotFoundMsg] = useState<string | null>(null);
  const [galleryState, setGalleryState] = useState<{
    images: GalleryImage[];
    index: number;
  } | null>(null);

  const stopCamera = useCallback(() => {
    if (scanTimerRef.current) {
      clearInterval(scanTimerRef.current);
      scanTimerRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => {
        try {
          t.stop();
        } catch {
          // ignore
        }
      });
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    setCameraReady(false);
    setTorchOn(false);
    setTorchSupported(false);
  }, []);

  const lookupOrderByCode = useCallback(async (rawText: string) => {
    const code = parseOrderCodeFromQr(rawText) || rawText.trim();
    if (!code) return;

    stopCamera();
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      try {
        navigator.vibrate(60);
      } catch {
        // ignore
      }
    }

    setScannedCode(code);
    setMatchedOrder(null);
    setNotFoundMsg(null);
    setLookingUp(true);

    try {
      const upperCode = code.toUpperCase();
      let found: ScannedOrder | null = null;

      // Fast path: full UUID QR scans hit Postgres primary key directly (1 row instead of full table scan)
      if (/^[0-9A-F]{8}-[0-9A-F]{4}-[0-9A-F]{4}-[0-9A-F]{4}-[0-9A-F]{12}$/.test(upperCode)) {
        const { data: singleRow } = await supabase
          .from('orders')
          .select('*')
          .eq('id', code.toLowerCase())
          .maybeSingle();
        if (singleRow) {
          const scoped = filterOrdersForCurrentShop([singleRow]) as ScannedOrder[];
          found = scoped[0] || null;
        }
      }

      if (!found) {
        const res = await fetchAllOrders({ cacheTtlMs: 45_000 });
        const shopOrders = filterOrdersForCurrentShop(res.data || []) as ScannedOrder[];
        found =
          shopOrders.find((o) => String(o.id || '').toUpperCase() === upperCode) ||
          shopOrders.find((o) => String(o.id || '').toUpperCase().endsWith(upperCode)) ||
          shopOrders.find((o) => String(o.id || '').toUpperCase().includes(upperCode)) ||
          null;
      }

      if (found) {
        setMatchedOrder(found);
      } else {
        setNotFoundMsg(`ບໍ່ພົບອໍເດີລະຫັດ "${code}" ໃນຮ້ານນີ້`);
      }
    } catch {
      setNotFoundMsg('ໂຫຼດຂໍ້ມູນອໍເດີບໍ່ສຳເລັດ ກະລຸນາລອງໃໝ່');
    } finally {
      setLookingUp(false);
      handlingScanRef.current = false;
    }
  }, [stopCamera]);

  const startCamera = useCallback(async () => {
    stopCamera();
    handlingScanRef.current = false;
    setCameraError(null);
    setScannedCode(null);
    setMatchedOrder(null);
    setNotFoundMsg(null);

    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
      setCameraError('ອຸປະກອນນີ້ບໍ່ຮອງຮັບການເປີດກ້ອງໂດຍກົງ (ສາມາດກົດເລືອກຮູບ QR ແທນໄດ້)');
      return;
    }

    try {
      // Initialize native BarcodeDetector if available (Android Chrome)
      if (!detectorRef.current && typeof window !== 'undefined' && 'BarcodeDetector' in window) {
        try {
          const BD = (window as unknown as {
            BarcodeDetector?: new (opts: { formats: string[] }) => BarcodeDetectorLike;
          }).BarcodeDetector;
          if (BD) {
            detectorRef.current = new BD({ formats: ['qr_code'] });
          }
        } catch {
          detectorRef.current = null;
        }
      }

      const stream = await navigator.mediaDevices.getUserMedia({
        video: {
          facingMode: { ideal: 'environment' },
          width: { ideal: 1280 },
          height: { ideal: 720 },
        },
        audio: false,
      });
      streamRef.current = stream;

      const track = stream.getVideoTracks()[0];
      if (track && typeof track.getCapabilities === 'function') {
        try {
          const caps = track.getCapabilities() as { torch?: boolean };
          setTorchSupported(Boolean(caps?.torch));
        } catch {
          setTorchSupported(false);
        }
      }

      const video = videoRef.current;
      if (!video) return;
      video.srcObject = stream;
      await video.play();
      setCameraReady(true);

      scanTimerRef.current = setInterval(async () => {
        if (handlingScanRef.current) return;
        const vid = videoRef.current;
        if (!vid || vid.readyState < 2 || !vid.videoWidth || !vid.videoHeight) return;

        // 1) Fast hardware-accelerated BarcodeDetector path
        if (detectorRef.current) {
          try {
            const barcodes = await detectorRef.current.detect(vid);
            const raw = barcodes?.[0]?.rawValue;
            if (raw) {
              handlingScanRef.current = true;
              void lookupOrderByCode(raw);
              return;
            }
          } catch {
            // Fall through to jsQR
          }
        }

        // 2) Universal jsQR fallback (works on iPhone Safari & all browsers)
        const canvas = canvasRef.current;
        if (!canvas) return;
        const maxDim = 640;
        const scale = Math.min(1, maxDim / Math.max(vid.videoWidth, vid.videoHeight));
        const w = Math.max(160, Math.round(vid.videoWidth * scale));
        const h = Math.max(160, Math.round(vid.videoHeight * scale));
        if (canvas.width !== w) canvas.width = w;
        if (canvas.height !== h) canvas.height = h;
        const ctx = canvas.getContext('2d', { willReadFrequently: true });
        if (!ctx) return;
        ctx.drawImage(vid, 0, 0, w, h);
        const imgData = ctx.getImageData(0, 0, w, h);
        const decoded = jsQR(imgData.data, w, h, { inversionAttempts: 'dontInvert' });
        if (decoded?.data) {
          handlingScanRef.current = true;
          void lookupOrderByCode(decoded.data);
        }
      }, 150);
    } catch (err) {
      const msg = err instanceof Error ? err.message : '';
      if (msg.toLowerCase().includes('denied') || msg.toLowerCase().includes('notallowed')) {
        setCameraError('ບໍ່ໄດ້ຮັບສິດເປີດກ້ອງ ກະລຸນາອະນຸຍາດກ້ອງ ຫຼື ກົດເລືອກຮູບ QR');
      } else {
        setCameraError('ບໍ່ສາມາດເປີດກ້ອງໄດ້ ກະລຸນາກົດເລືອກຮູບ QR ຈາກເຄື່ອງແທນ');
      }
    }
  }, [lookupOrderByCode, stopCamera]);

  useEffect(() => {
    if (!isOpen) {
      stopCamera();
      setMatchedOrder(null);
      setScannedCode(null);
      setNotFoundMsg(null);
      setCameraError(null);
      return;
    }
    const t = setTimeout(() => {
      void startCamera();
    }, 120);
    return () => {
      clearTimeout(t);
      stopCamera();
    };
  }, [isOpen, startCamera, stopCamera]);

  const handleToggleTorch = async () => {
    const track = streamRef.current?.getVideoTracks()?.[0];
    if (!track) return;
    const next = !torchOn;
    try {
      await track.applyConstraints({
        advanced: [{ torch: next } as MediaTrackConstraintSet],
      });
      setTorchOn(next);
    } catch {
      // ignore unsupported torch
    }
  };

  const handleScanImageFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setCameraError(null);
    const objectUrl = URL.createObjectURL(file);
    try {
      const img = await new Promise<HTMLImageElement>((resolve, reject) => {
        const el = new Image();
        el.onload = () => resolve(el);
        el.onerror = () => reject(new Error('load failed'));
        el.src = objectUrl;
      });
      const canvas = document.createElement('canvas');
      const maxDim = 1024;
      const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
      canvas.width = Math.max(100, Math.round(img.width * scale));
      canvas.height = Math.max(100, Math.round(img.height * scale));
      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      const data = ctx.getImageData(0, 0, canvas.width, canvas.height);
      const decoded = jsQR(data.data, canvas.width, canvas.height, {
        inversionAttempts: 'attemptBoth',
      });
      if (decoded?.data) {
        void lookupOrderByCode(decoded.data);
      } else {
        setCameraError('ບໍ່ພົບ QR Code ໃນຮູບທີ່ເລືອກ ກະລຸນາຖ່າຍໃຫ້ຊັດຂຶ້ນແລ້ວລອງໃໝ່');
      }
    } catch {
      setCameraError('ອ່ານໄຟລ໌ຮູບບໍ່ສຳເລັດ ກະລຸນາລອງໃໝ່');
    } finally {
      URL.revokeObjectURL(objectUrl);
    }
  };

  const activeItems = matchedOrder
    ? (Array.isArray(matchedOrder.items) ? matchedOrder.items : []).filter(
        (it) => it && (it.status || '').trim() !== 'ຍົກເລີກອໍເດີ'
      )
    : [];

  const displayProducts = matchedOrder
    ? activeItems.length > 0
      ? activeItems.map((it, idx) => ({
          name: cleanField(it.name) || `ສິນຄ້າ #${idx + 1}`,
          qty: Math.max(1, Number(it.qty) || 1),
          imageUrl: getItemImageUrl(
            it,
            idx === 0 && activeItems.length === 1 ? matchedOrder.image_url : undefined
          ),
        }))
      : matchedOrder.image_url
      ? [{ name: 'ສິນຄ້າ', qty: 1, imageUrl: matchedOrder.image_url }]
      : []
    : [];

  const orderGallery: GalleryImage[] = displayProducts
    .filter((p) => Boolean(p.imageUrl))
    .map((p) => ({
      url: p.imageUrl as string,
      title: p.name,
      subtitle: `ຈຳນວນ x${p.qty}`,
    }));

  const codAmount = matchedOrder ? computeOrderCod(matchedOrder) : 0;
  const transportLabel = matchedOrder
    ? normalizeTransport(matchedOrder.transport || matchedOrder.shipping_company)
    : '';
  const phoneDisplay = matchedOrder
    ? formatPhoneWithZero(cleanField(matchedOrder.customer_phone) || cleanField(matchedOrder.phone))
    : '';
  const addressDisplay = matchedOrder
    ? [
        cleanField(matchedOrder.village) ? `ບ.${cleanField(matchedOrder.village)}` : '',
        cleanField(matchedOrder.district) ? `ມ.${cleanField(matchedOrder.district)}` : '',
        cleanField(matchedOrder.province) || '',
      ]
        .filter(Boolean)
        .join(' • ')
    : '';

  return (
    <>
      <BaseModal
        isOpen={isOpen}
        onClose={onClose}
        title={matchedOrder ? `ສິນຄ້າໃນບິນ #${matchedOrder.id.slice(-8).toUpperCase()}` : 'ສະແກນ QR ຄົ້ນຫາສິນຄ້າ'}
        icon={<QrCode className="w-5 h-5 text-teal-600 dark:text-teal-400" />}
        maxWidth="max-w-md"
      >
        <div className="space-y-3.5">
          <input
            ref={fileInputRef}
            type="file"
            accept="image/*"
            capture="environment"
            onChange={handleScanImageFile}
            className="hidden"
          />

          {/* Mode 1: Looking up order */}
          {lookingUp ? (
            <div className="py-12 flex flex-col items-center justify-center gap-3 text-slate-500">
              <Loader2 className="w-8 h-8 animate-spin text-teal-600" />
              <p className="text-sm font-bold">ກຳລັງຄົ້ນຫາຮູບສິນຄ້າ ({scannedCode})...</p>
            </div>
          ) : matchedOrder ? (
            /* Mode 2: Matched Order Product Preview Card */
            <div className="space-y-3">
              {/* Customer + Status + COD Summary Strip */}
              <div className="rounded-2xl bg-emerald-50/80 dark:bg-emerald-950/30 border border-emerald-200/90 dark:border-emerald-500/35 p-3 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <p className="text-sm font-black text-slate-900 dark:text-white truncate">
                      {cleanField(matchedOrder.customer_name) || 'ລູກຄ້າທົ່ວໄປ'}
                    </p>
                    {phoneDisplay && (
                      <p className="text-xs font-mono font-bold text-emerald-700 dark:text-emerald-300 inline-flex items-center gap-1 mt-0.5">
                        <Phone className="w-3 h-3 shrink-0" />
                        <span>{phoneDisplay}</span>
                      </p>
                    )}
                  </div>
                  <div className="flex flex-col items-end shrink-0">
                    <span className="text-[10px] font-extrabold uppercase text-slate-400">COD</span>
                    <span
                      className={`px-2 py-0.5 rounded-lg border text-sm font-black font-mono tabular-nums ${
                        codAmount > 0
                          ? 'bg-orange-50 dark:bg-orange-500/20 text-orange-600 dark:text-orange-300 border-orange-200 dark:border-orange-500/40'
                          : 'bg-emerald-100 dark:bg-emerald-500/20 text-emerald-700 dark:text-emerald-300 border-emerald-300 dark:border-emerald-500/40'
                      }`}
                    >
                      {fmtKip(codAmount)}₭
                    </span>
                  </div>
                </div>

                {(addressDisplay || transportLabel) && (
                  <div className="flex items-center justify-between gap-2 pt-1.5 border-t border-emerald-200/70 dark:border-emerald-800/50 text-xs">
                    <span className="inline-flex items-start gap-1 text-slate-700 dark:text-slate-200 font-semibold min-w-0">
                      <MapPin className="w-3.5 h-3.5 text-emerald-600 shrink-0 mt-0.5" />
                      <span className="truncate">{addressDisplay || 'ຍັງບໍ່ມີທີ່ຢູ່'}</span>
                    </span>
                    {transportLabel && (
                      <span className="px-2 py-0.5 rounded-md bg-white/90 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-[11px] font-black text-slate-700 dark:text-slate-200 shrink-0">
                        {transportLabel}
                      </span>
                    )}
                  </div>
                )}
              </div>

              {/* Large Clear Product Photos List */}
              <div className="space-y-2 max-h-[45vh] overflow-y-auto pr-0.5">
                <div className="flex items-center justify-between px-0.5">
                  <span className="text-xs font-extrabold text-slate-600 dark:text-slate-300">
                    ລາຍການສິນຄ້າ ({displayProducts.length} ລາຍການ)
                  </span>
                  {orderGallery.length > 0 && (
                    <span className="text-[10.5px] font-semibold text-slate-400">
                      ແຕະຮູບເພື່ອຂະຫຍາຍ
                    </span>
                  )}
                </div>

                {displayProducts.length > 0 ? (
                  displayProducts.map((p, idx) => {
                    const gIdx = p.imageUrl
                      ? orderGallery.findIndex((g) => g.url === p.imageUrl)
                      : -1;
                    return (
                      <div
                        key={idx}
                        className="flex items-center gap-3 p-2.5 rounded-2xl bg-white dark:bg-slate-800/80 border border-slate-200/80 dark:border-slate-700/80 shadow-2xs"
                      >
                        {p.imageUrl ? (
                          <button
                            type="button"
                            onClick={() =>
                              setGalleryState({
                                images: orderGallery,
                                index: Math.max(0, gIdx),
                              })
                            }
                            className="group relative w-20 h-20 rounded-xl overflow-hidden bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 shrink-0 cursor-pointer active:scale-95 transition-transform"
                          >
                            <ResilientImage
                              src={p.imageUrl}
                              alt={p.name}
                              className="w-full h-full object-cover"
                            />
                            <span className="absolute top-1 right-1 w-5 h-5 rounded-full bg-slate-900/60 text-white flex items-center justify-center backdrop-blur-xs">
                              <ZoomIn className="w-3 h-3" />
                            </span>
                          </button>
                        ) : (
                          <div className="w-20 h-20 rounded-xl bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 flex items-center justify-center text-slate-300 dark:text-slate-600 shrink-0">
                            <Package className="w-7 h-7" />
                          </div>
                        )}
                        <div className="min-w-0 flex-1">
                          <p className="text-sm font-extrabold text-slate-900 dark:text-white leading-snug line-clamp-2 break-words">
                            {p.name}
                          </p>
                          <span className="inline-flex items-center mt-1.5 px-2.5 py-0.5 rounded-lg bg-teal-50 dark:bg-teal-500/15 text-teal-700 dark:text-teal-300 border border-teal-200/80 dark:border-teal-500/30 text-xs font-black">
                            ຈຳນວນ x{p.qty}
                          </span>
                        </div>
                      </div>
                    );
                  })
                ) : (
                  <div className="py-6 text-center text-xs text-slate-400">
                    ບໍ່ມີຮູບສິນຄ້າໃນອໍເດີນີ້
                  </div>
                )}
              </div>

              {/* Action Buttons */}
              <div className="flex items-center gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => void startCamera()}
                  className="flex-1 h-10 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-100 text-xs font-extrabold inline-flex items-center justify-center gap-1.5 cursor-pointer active:scale-95"
                >
                  <Camera className="w-4 h-4 text-teal-600 dark:text-teal-400" />
                  <span>ສະແກນໃບຖັດໄປ</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const q = matchedOrder.id.slice(-8);
                    onClose();
                    onOpenInList(q);
                  }}
                  className="flex-1 h-10 rounded-xl bg-teal-600 hover:bg-teal-700 text-white text-xs font-extrabold inline-flex items-center justify-center gap-1.5 shadow-sm cursor-pointer active:scale-95"
                >
                  <span>ເປີດໃນລາຍການ</span>
                  <ArrowUpRight className="w-4 h-4" />
                </button>
              </div>
            </div>
          ) : notFoundMsg ? (
            /* Mode 3: Not Found */
            <div className="py-6 flex flex-col items-center text-center gap-3">
              <div className="w-12 h-12 rounded-2xl bg-amber-50 dark:bg-amber-500/15 text-amber-600 flex items-center justify-center">
                <AlertCircle className="w-6 h-6" />
              </div>
              <p className="text-sm font-bold text-slate-800 dark:text-slate-100">{notFoundMsg}</p>
              <div className="flex items-center gap-2 w-full pt-1">
                <button
                  type="button"
                  onClick={() => void startCamera()}
                  className="flex-1 h-10 rounded-xl bg-teal-600 hover:bg-teal-700 text-white text-xs font-extrabold inline-flex items-center justify-center gap-1.5 cursor-pointer active:scale-95"
                >
                  <RotateCcw className="w-4 h-4" />
                  <span>ສະແກນໃໝ່</span>
                </button>
                {scannedCode && (
                  <button
                    type="button"
                    onClick={() => {
                      const q = scannedCode;
                      onClose();
                      onOpenInList(q);
                    }}
                    className="flex-1 h-10 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 text-xs font-extrabold inline-flex items-center justify-center gap-1.5 cursor-pointer active:scale-95"
                  >
                    <span>ຄົ້ນຫາ &ldquo;{scannedCode}&rdquo;</span>
                  </button>
                )}
              </div>
            </div>
          ) : (
            /* Mode 4: Live Camera Viewfinder */
            <div className="space-y-3">
              <div className="relative w-full aspect-square max-h-[320px] rounded-2xl overflow-hidden bg-slate-950 border border-slate-800 flex items-center justify-center">
                <video
                  ref={videoRef}
                  playsInline
                  muted
                  autoPlay
                  className="w-full h-full object-cover"
                />
                <canvas ref={canvasRef} className="hidden" />

                {!cameraReady && !cameraError && (
                  <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 text-white/80 bg-slate-950/70">
                    <Loader2 className="w-7 h-7 animate-spin text-teal-400" />
                    <span className="text-xs font-bold">ກຳລັງເປີດກ້ອງ...</span>
                  </div>
                )}

                {cameraReady && (
                  <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
                    <div className="relative w-52 h-52 rounded-2xl shadow-[0_0_0_9999px_rgba(2,6,23,0.48)]">
                      <span className="absolute top-0 left-0 w-7 h-7 border-t-4 border-l-4 border-teal-400 rounded-tl-xl" />
                      <span className="absolute top-0 right-0 w-7 h-7 border-t-4 border-r-4 border-teal-400 rounded-tr-xl" />
                      <span className="absolute bottom-0 left-0 w-7 h-7 border-b-4 border-l-4 border-teal-400 rounded-bl-xl" />
                      <span className="absolute bottom-0 right-0 w-7 h-7 border-b-4 border-r-4 border-teal-400 rounded-br-xl" />
                      <span className="absolute inset-x-3 top-1/2 h-0.5 bg-teal-400/90 shadow-[0_0_10px_#2dd4bf] animate-pulse" />
                    </div>
                  </div>
                )}

                {torchSupported && cameraReady && (
                  <button
                    type="button"
                    onClick={() => void handleToggleTorch()}
                    className={`absolute bottom-3 right-3 w-10 h-10 rounded-full flex items-center justify-center backdrop-blur-md border transition-colors cursor-pointer ${
                      torchOn
                        ? 'bg-amber-400 text-slate-950 border-amber-300'
                        : 'bg-slate-900/65 text-white border-white/25'
                    }`}
                    title="ເປີດ/ປິດໄຟສາຍ"
                  >
                    <Flashlight className="w-4.5 h-4.5" />
                  </button>
                )}
              </div>

              {cameraError ? (
                <div className="px-3 py-2.5 rounded-xl bg-amber-50 dark:bg-amber-500/15 border border-amber-200 dark:border-amber-500/35 text-xs font-bold text-amber-800 dark:text-amber-200 flex items-start gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-amber-600" />
                  <span>{cameraError}</span>
                </div>
              ) : (
                <p className="text-center text-xs font-semibold text-slate-500 dark:text-slate-400">
                  ສ່ອງກ້ອງໃສ່ QR Code ຂ້າງກອບ COD ເທິງໃບບິນ ເພື່ອເບິ່ງຮູບສິນຄ້າທັນທີ
                </p>
              )}

              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="w-full h-10 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-xs font-extrabold inline-flex items-center justify-center gap-1.5 cursor-pointer active:scale-95"
              >
                <ImagePlus className="w-4 h-4 text-teal-600 dark:text-teal-400" />
                <span>ເລືອກຮູບ QR ຈາກເຄື່ອງ</span>
              </button>
            </div>
          )}
        </div>
      </BaseModal>

      <ImageGalleryModal
        isOpen={Boolean(galleryState)}
        images={galleryState?.images || []}
        initialIndex={galleryState?.index || 0}
        onClose={() => setGalleryState(null)}
      />
    </>
  );
}
