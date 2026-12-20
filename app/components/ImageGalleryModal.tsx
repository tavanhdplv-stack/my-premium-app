'use client';

import React, { useState, useEffect, useCallback, useRef } from 'react';
import { fetchWithTimeout } from '@/app/lib/fetchWithTimeout';
import { motion, AnimatePresence } from 'framer-motion';
import {
  X,
  ImageOff,
  RefreshCw,
  ChevronLeft,
  ChevronRight,
  LayoutGrid,
  Image as ImageIcon,
  Download,
  Loader2,
  Check,
} from 'lucide-react';
import { createPortal } from 'react-dom';
import { ResilientImage } from './ResilientImage';
import {
  isLegacyQuotaLockedImageUrl,
  withImageRetryParam,
} from '@/app/lib/uploadImage';

export interface GalleryImage {
  url: string;
  title?: string;
  subtitle?: string;
}

interface ImageGalleryModalProps {
  images: GalleryImage[];
  initialIndex?: number;
  isOpen: boolean;
  onClose: () => void;
}

type ViewMode = 'single' | 'grid';

/** Load an image with CORS enabled for Canvas collage export. */
function loadImageForCanvas(url: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = url;
  });
}

export function ImageGalleryModal({
  images,
  initialIndex = 0,
  isOpen,
  onClose,
}: ImageGalleryModalProps) {
  const [currentIndex, setCurrentIndex] = useState(initialIndex);
  const [viewMode, setViewMode] = useState<ViewMode>('single');
  const [mobileCols, setMobileCols] = useState<2 | 3>(2);
  const [scale, setScale] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [isDragging, setIsDragging] = useState(false);

  const [isLoading, setIsLoading] = useState(true);
  const [hasError, setHasError] = useState(false);
  const [retryKey, setRetryKey] = useState(0);

  const [savingCollage, setSavingCollage] = useState(false);
  const [savedNotice, setSavedNotice] = useState(false);

  const [prevIsOpen, setPrevIsOpen] = useState(isOpen);
  const [prevInitialIndex, setPrevInitialIndex] = useState(initialIndex);

  // Sync state immediately during render to avoid flashes and out-of-bounds crashes
  if (isOpen && !prevIsOpen) {
    setPrevIsOpen(true);
    setPrevInitialIndex(initialIndex);
    setCurrentIndex(initialIndex);
    setViewMode('single');
    setScale(1);
    setPan({ x: 0, y: 0 });
    setIsLoading(true);
    setHasError(false);
    setSavedNotice(false);
  } else if (!isOpen && prevIsOpen) {
    setPrevIsOpen(false);
  } else if (isOpen && initialIndex !== prevInitialIndex) {
    setPrevInitialIndex(initialIndex);
    setCurrentIndex(initialIndex);
    setScale(1);
    setPan({ x: 0, y: 0 });
    setIsLoading(true);
    setHasError(false);
  }

  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (isOpen) {
      document.body.style.overflow = 'hidden';
    } else {
      document.body.style.overflow = '';
    }
    return () => {
      document.body.style.overflow = '';
    };
  }, [isOpen]);

  const handleChangeImage = useCallback((newIndex: number) => {
    setCurrentIndex(newIndex);
    setScale(1);
    setPan({ x: 0, y: 0 });
    setIsLoading(true);
    setHasError(false);
  }, []);

  const handleNext = useCallback(
    (e?: React.MouseEvent) => {
      e?.stopPropagation();
      if (currentIndex < images.length - 1) handleChangeImage(currentIndex + 1);
    },
    [currentIndex, images.length, handleChangeImage]
  );

  const handlePrev = useCallback(
    (e?: React.MouseEvent) => {
      e?.stopPropagation();
      if (currentIndex > 0) handleChangeImage(currentIndex - 1);
    },
    [currentIndex, handleChangeImage]
  );

  const handleClose = useCallback(
    (e?: React.MouseEvent) => {
      e?.stopPropagation();
      onClose();
    },
    [onClose]
  );

  const handleRetry = useCallback((e?: React.MouseEvent) => {
    e?.stopPropagation();
    setIsLoading(true);
    setHasError(false);
    setRetryKey((prev) => prev + 1);
  }, []);

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') handleClose();
      if (viewMode === 'single') {
        if (e.key === 'ArrowRight') handleNext();
        if (e.key === 'ArrowLeft') handlePrev();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, viewMode, handleClose, handleNext, handlePrev]);

  const handleWheel = (e: React.WheelEvent) => {
    e.stopPropagation();
    const zoomDelta = e.deltaY > 0 ? -0.1 : 0.1;
    const newScale = Math.min(Math.max(1, scale + zoomDelta), 3);
    setScale(newScale);
    if (newScale <= 1) setPan({ x: 0, y: 0 });
  };

  const toggleZoom = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (scale > 1) {
      setScale(1);
      setPan({ x: 0, y: 0 });
    } else {
      setScale(2);
    }
  };

  /** Download either the currently active single photo or a crisp combined grid collage of all photos. */
  const handleDownload = async (e: React.MouseEvent) => {
    e.stopPropagation();
    if (savingCollage || images.length === 0) return;

    const triggerDownload = (href: string, filename: string) => {
      const a = document.createElement('a');
      a.href = href;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
    };

    // Single photo download
    if (viewMode === 'single' || images.length === 1) {
      const safeIdx = Math.max(0, Math.min(currentIndex, images.length - 1));
      const target = images[safeIdx];
      if (!target) return;
      setSavingCollage(true);
      try {
        const res = await fetchWithTimeout(target.url, { mode: 'cors' }, 15_000);
        const blob = await res.blob();
        const blobUrl = URL.createObjectURL(blob);
        triggerDownload(blobUrl, `photo-${safeIdx + 1}.webp`);
        setTimeout(() => URL.revokeObjectURL(blobUrl), 2000);
        setSavedNotice(true);
        setTimeout(() => setSavedNotice(false), 2000);
      } catch {
        window.open(target.url, '_blank', 'noopener,noreferrer');
      } finally {
        setSavingCollage(false);
      }
      return;
    }

    // Combined collage PNG download (all images in one neat grid)
    setSavingCollage(true);
    try {
      const loaded = await Promise.all(images.map((im) => loadImageForCanvas(im.url)));
      const validEntries = loaded
        .map((el, idx) => ({ el, idx }))
        .filter((x): x is { el: HTMLImageElement; idx: number } => Boolean(x.el));

      if (validEntries.length === 0) {
        setSavingCollage(false);
        return;
      }

      const count = validEntries.length;
      const cols = count <= 2 ? count : count <= 4 ? 2 : count <= 9 ? 3 : 4;
      const rows = Math.ceil(count / cols);
      const cellSize = 600;
      const gap = 20;
      const pad = 24;

      const canvas = document.createElement('canvas');
      canvas.width = pad * 2 + cols * cellSize + (cols - 1) * gap;
      canvas.height = pad * 2 + rows * cellSize + (rows - 1) * gap;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      // Clean neutral background
      ctx.fillStyle = '#0f172a';
      ctx.fillRect(0, 0, canvas.width, canvas.height);

      validEntries.forEach(({ el, idx }, pos) => {
        const col = pos % cols;
        const row = Math.floor(pos / cols);
        const x = pad + col * (cellSize + gap);
        const y = pad + row * (cellSize + gap);

        // Card container
        ctx.fillStyle = '#1e293b';
        ctx.beginPath();
        ctx.roundRect(x, y, cellSize, cellSize, 24);
        ctx.fill();

        // Contain image cleanly inside cell so nothing is cropped
        const innerPad = 10;
        const maxW = cellSize - innerPad * 2;
        const maxH = cellSize - innerPad * 2;
        const ratio = Math.min(maxW / el.naturalWidth, maxH / el.naturalHeight);
        const drawW = el.naturalWidth * ratio;
        const drawH = el.naturalHeight * ratio;
        const drawX = x + (cellSize - drawW) / 2;
        const drawY = y + (cellSize - drawH) / 2;

        ctx.save();
        ctx.beginPath();
        ctx.roundRect(x + innerPad, y + innerPad, maxW, maxH, 16);
        ctx.clip();
        ctx.drawImage(el, drawX, drawY, drawW, drawH);
        ctx.restore();

        // Clean sequence number badge (1, 2, 3...)
        const badgeR = 26;
        const bx = x + 38;
        const by = y + 38;
        ctx.fillStyle = 'rgba(15, 23, 42, 0.82)';
        ctx.beginPath();
        ctx.arc(bx, by, badgeR, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.35)';
        ctx.lineWidth = 2.5;
        ctx.stroke();

        ctx.fillStyle = '#ffffff';
        ctx.font = 'bold 26px system-ui, -apple-system, sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(String(idx + 1), bx, by + 1);
      });

      const dataUrl = canvas.toDataURL('image/png');
      triggerDownload(dataUrl, `order-photos-all-${count}.png`);
      setSavedNotice(true);
      setTimeout(() => setSavedNotice(false), 2500);
    } catch (err) {
      console.error('Collage export failed:', err);
    } finally {
      setSavingCollage(false);
    }
  };

  if (!isOpen || images.length === 0) return null;

  const safeIndex = Math.max(0, Math.min(currentIndex, images.length - 1));
  const currentImage = images[safeIndex];

  if (!currentImage) return null;

  const modalContent = (
    <AnimatePresence>
      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        transition={{ duration: 0.22 }}
        className="fixed inset-0 z-[9999] flex flex-col bg-[rgba(4,8,18,0.92)] backdrop-blur-xl"
        onClick={handleClose}
      >
        {/* ── Top Floating Header Bar (Left: Overview Toggle + Count | Right: Save + Close) ── */}
        <div
          className="relative z-50 flex items-center justify-between gap-2 px-3.5 sm:px-6 pt-3.5 sm:pt-5 pb-2.5 shrink-0"
          onClick={(e) => e.stopPropagation()}
        >
          {/* Left Controls */}
          <div className="flex items-center gap-2 flex-wrap">
            {images.length > 1 ? (
              <>
                <button
                  type="button"
                  onClick={() => setViewMode((prev) => (prev === 'single' ? 'grid' : 'single'))}
                  className={`inline-flex items-center gap-1.5 sm:gap-2 h-10 px-3.5 sm:px-4 rounded-full text-xs sm:text-sm font-extrabold transition-all backdrop-blur-md border cursor-pointer active:scale-95 ${
                    viewMode === 'grid'
                      ? 'bg-gradient-to-r from-teal-500 to-emerald-500 text-white border-teal-300/40 shadow-lg shadow-teal-500/30'
                      : 'bg-white/12 hover:bg-white/22 text-white border-white/20 shadow-md'
                  }`}
                  title={viewMode === 'grid' ? 'ກັບໄປເບິ່ງຮູບດ່ຽວ' : 'ເບິ່ງຮູບພາບລວມທັງໝົດ'}
                >
                  {viewMode === 'grid' ? (
                    <>
                      <ImageIcon className="w-4 h-4 shrink-0" />
                      <span>ເບິ່ງຮູບດ່ຽວ</span>
                    </>
                  ) : (
                    <>
                      <LayoutGrid className="w-4 h-4 shrink-0" />
                      <span>ພາບລວມ ({images.length})</span>
                    </>
                  )}
                </button>

                {/* Mobile grid density toggle (2 cols vs 3 cols) when in Overview mode */}
                {viewMode === 'grid' && images.length > 2 && (
                  <div className="inline-flex sm:hidden items-center p-0.5 rounded-full bg-white/10 border border-white/15 backdrop-blur-md">
                    <button
                      type="button"
                      onClick={() => setMobileCols(2)}
                      className={`px-2.5 h-8 rounded-full text-[11px] font-black transition-all cursor-pointer ${
                        mobileCols === 2
                          ? 'bg-white text-slate-900 shadow-sm'
                          : 'text-white/75 hover:text-white'
                      }`}
                    >
                      2 ຊ່ອງ
                    </button>
                    <button
                      type="button"
                      onClick={() => setMobileCols(3)}
                      className={`px-2.5 h-8 rounded-full text-[11px] font-black transition-all cursor-pointer ${
                        mobileCols === 3
                          ? 'bg-white text-slate-900 shadow-sm'
                          : 'text-white/75 hover:text-white'
                      }`}
                    >
                      3 ຊ່ອງ
                    </button>
                  </div>
                )}

                {viewMode === 'single' && (
                  <span className="inline-flex items-center h-9 px-3 rounded-full bg-black/45 border border-white/15 text-white/90 text-xs font-black tabular-nums backdrop-blur-md">
                    {safeIndex + 1} / {images.length}
                  </span>
                )}
              </>
            ) : (
              <span className="inline-flex items-center h-9 px-3.5 rounded-full bg-black/45 border border-white/15 text-white/85 text-xs font-bold backdrop-blur-md">
                1 / 1
              </span>
            )}
          </div>

          {/* Right Controls */}
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handleDownload}
              disabled={savingCollage}
              className="inline-flex items-center gap-1.5 h-10 px-3.5 rounded-full bg-white/12 hover:bg-white/22 text-white border border-white/20 text-xs sm:text-sm font-bold transition-all backdrop-blur-md cursor-pointer active:scale-95 disabled:opacity-60"
              title={viewMode === 'grid' ? 'ບັນທຶກຮູບພາບລວມທັງໝົດເປັນ 1 ຮູບ' : 'ບັນທຶກຮູບພາບນີ້'}
            >
              {savingCollage ? (
                <Loader2 className="w-4 h-4 animate-spin shrink-0" />
              ) : savedNotice ? (
                <Check className="w-4 h-4 text-emerald-400 shrink-0" />
              ) : (
                <Download className="w-4 h-4 shrink-0" />
              )}
              <span className="hidden sm:inline">
                {savedNotice
                  ? 'ບັນທຶກແລ້ວ'
                  : viewMode === 'grid' && images.length > 1
                  ? 'ບັນທຶກຮູບລວມ'
                  : 'ບັນທຶກຮູບ'}
              </span>
            </button>

            <button
              type="button"
              onClick={handleClose}
              className="w-10 h-10 sm:w-11 sm:h-11 flex items-center justify-center rounded-full bg-black/50 text-white/85 hover:text-white hover:bg-white/20 border border-white/15 transition-all backdrop-blur-md cursor-pointer active:scale-95"
              title="ປິດ (Esc)"
            >
              <X className="w-5 h-5 sm:w-6 sm:h-6" />
            </button>
          </div>
        </div>

        {/* ── Main Content Area: Either Overview Grid OR Single Photo Viewer ── */}
        <AnimatePresence mode="wait">
          {viewMode === 'grid' ? (
            <motion.div
              key="grid-view"
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -12 }}
              transition={{ duration: 0.2 }}
              className="flex-1 w-full overflow-y-auto px-3 sm:px-6 pt-2 pb-10"
              onClick={handleClose}
            >
              <div
                className="max-w-5xl mx-auto"
                onClick={(e) => e.stopPropagation()}
              >
                {/* Grid subtitle hint */}
                <div className="flex items-center justify-between mb-3 px-1">
                  <p className="text-xs sm:text-sm font-bold text-white/80">
                    ພາບລວມສິນຄ້າທັງໝົດ <span className="text-teal-400 font-black">{images.length}</span> ຮູບ
                  </p>
                  <p className="text-[11px] text-white/50 hidden sm:block">
                    ຄລິກທີ່ຮູບໃດກໍໄດ້ເພື່ອຂະຫຍາຍເຕັມຈໍ
                  </p>
                </div>

                {/* Responsive Photo Grid */}
                <div
                  className={`grid gap-2.5 sm:gap-4 ${
                    mobileCols === 3
                      ? 'grid-cols-3 sm:grid-cols-3 md:grid-cols-4'
                      : 'grid-cols-2 sm:grid-cols-3 md:grid-cols-4'
                  }`}
                >
                  {images.map((img, idx) => {
                    const isSelected = idx === safeIndex;
                    return (
                      <motion.button
                        key={idx}
                        type="button"
                        initial={{ opacity: 0, scale: 0.94 }}
                        animate={{ opacity: 1, scale: 1 }}
                        transition={{ duration: 0.18, delay: Math.min(idx * 0.025, 0.25) }}
                        onClick={() => {
                          handleChangeImage(idx);
                          setViewMode('single');
                        }}
                        className={`group relative flex flex-col rounded-2xl overflow-hidden bg-slate-900/85 border text-left transition-all cursor-pointer shadow-lg hover:-translate-y-0.5 ${
                          isSelected
                            ? 'border-teal-400/80 ring-2 ring-teal-400/40'
                            : 'border-white/12 hover:border-white/35'
                        }`}
                      >
                        {/* Sequence Number Badge (1, 2, 3...) */}
                        <span className="absolute top-2 left-2 z-10 min-w-[24px] h-6 px-1.5 rounded-full bg-slate-950/75 backdrop-blur-md text-white text-[11px] font-black tabular-nums flex items-center justify-center border border-white/20 shadow-sm">
                          {idx + 1}
                        </span>

                        {/* Full Uncropped Image Box (object-contain so nothing is cut off for scanning) */}
                        <div className="w-full aspect-square bg-slate-950/60 p-1.5 flex items-center justify-center overflow-hidden">
                          <ResilientImage
                            src={img.url}
                            alt={img.title || `Photo ${idx + 1}`}
                            loading="lazy"
                            iconClassName="w-7 h-7"
                            fallbackClassName="!bg-slate-900/90"
                            className="w-full h-full object-contain rounded-xl group-hover:scale-[1.03] transition-transform duration-200"
                          />
                        </div>

                        {/* Optional Title / Qty Footer below image */}
                        {(img.title || img.subtitle) && (
                          <div className="px-2.5 py-2 bg-slate-900/95 border-t border-white/10 min-w-0">
                            {img.title && (
                              <p className="text-[11px] sm:text-xs font-bold text-white/90 truncate leading-tight">
                                {img.title}
                              </p>
                            )}
                            {img.subtitle && (
                              <p className="text-[10px] sm:text-[11px] font-semibold text-teal-400 truncate mt-0.5">
                                {img.subtitle}
                              </p>
                            )}
                          </div>
                        )}
                      </motion.button>
                    );
                  })}
                </div>
              </div>
            </motion.div>
          ) : (
            <motion.div
              key="single-view"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.18 }}
              className="relative flex-1 w-full flex flex-col items-center justify-center overflow-hidden"
            >
              {/* Image Viewer Area */}
              <div
                ref={containerRef}
                className="relative flex-1 w-full flex items-center justify-center px-4 sm:px-10 pt-1 pb-24 sm:pb-28 overflow-hidden touch-none select-none"
                onWheel={handleWheel}
              >
                <AnimatePresence mode="wait">
                  <motion.div
                    key={currentIndex + '-' + retryKey}
                    className="relative flex items-center justify-center w-full h-full"
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                    exit={{ opacity: 0 }}
                    transition={{ duration: 0.2 }}
                  >
                    {/* Error State */}
                    {hasError && (
                      <div
                        className="flex flex-col items-center justify-center text-center max-w-sm px-5 py-6 rounded-2xl bg-white/5 border border-white/10 backdrop-blur-md text-white/75"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <ImageOff className="w-12 h-12 mb-3 text-amber-400/80" />
                        <p className="text-sm font-bold text-white mb-1.5">
                          {isLegacyQuotaLockedImageUrl(currentImage.url)
                            ? 'ຮູບເກົ່າຖືກລັອກໂຄຕ້າຊົ່ວຄາວ (Supabase ເກົ່າ)'
                            : 'ບໍ່ສາມາດໂຫຼດຮູບພາບໄດ້'}
                        </p>
                        {isLegacyQuotaLockedImageUrl(currentImage.url) && (
                          <p className="text-xs text-white/65 leading-relaxed mb-4">
                            ຮູບນີ້ຝາກຢູ່ລະບົບເກົ່າເຊິ່ງຖືກຈຳກັດ Egress (HTTP 402) ຊົ່ວຄາວ • ຮູບໃໝ່ໃນ Cloudflare R2 ສາມາດເບິ່ງໄດ້ປົກກະຕິ 100%
                          </p>
                        )}
                        <button
                          onClick={handleRetry}
                          className="flex items-center gap-2 px-5 py-2.5 bg-white/10 hover:bg-white/20 text-white rounded-xl text-sm font-semibold transition-all backdrop-blur-md cursor-pointer"
                        >
                          <RefreshCw className="w-4 h-4" />
                          ລອງໃໝ່
                        </button>
                      </div>
                    )}

                    {/* Loading State */}
                    {!hasError && isLoading && (
                      <div className="absolute inset-0 flex items-center justify-center z-10">
                        <div className="w-10 h-10 border-3 border-white/20 border-t-white rounded-full animate-spin" />
                      </div>
                    )}

                    {/* Image */}
                    {!hasError && (
                      <motion.img
                        src={withImageRetryParam(currentImage.url, retryKey)}
                        alt={currentImage.title || 'Preview'}
                        onLoad={() => setIsLoading(false)}
                        onError={() => {
                          setIsLoading(false);
                          setHasError(true);
                        }}
                        animate={{ scale: scale, x: pan.x, y: pan.y }}
                        transition={{ type: 'spring', damping: 25, stiffness: 200 }}
                        onDoubleClick={toggleZoom}
                        drag={scale > 1 ? true : 'y'}
                        dragConstraints={scale > 1 ? containerRef : { top: 0, bottom: 0 }}
                        dragElastic={0.5}
                        onDragStart={() => setIsDragging(true)}
                        onDragEnd={(e, info) => {
                          setTimeout(() => setIsDragging(false), 50);
                          if (scale === 1 && Math.abs(info.offset.y) > 100) {
                            handleClose();
                          }
                        }}
                        onClick={(e) => e.stopPropagation()}
                        className={`w-auto h-auto max-w-[92vw] sm:max-w-[84vw] max-h-[72vh] sm:max-h-[76vh] object-contain rounded-[18px] shadow-[0_12px_48px_rgba(0,0,0,0.55)] will-change-transform ${
                          scale > 1 ? 'cursor-grab active:cursor-grabbing' : 'cursor-zoom-in'
                        } ${isLoading ? 'opacity-0' : 'opacity-100 transition-opacity duration-300'}`}
                      />
                    )}
                  </motion.div>
                </AnimatePresence>

                {/* Navigation Arrows (Left & Right) */}
                {images.length > 1 && (
                  <>
                    <button
                      type="button"
                      onClick={handlePrev}
                      disabled={safeIndex === 0}
                      className="absolute left-3 sm:left-6 top-1/2 -translate-y-1/2 w-11 h-11 sm:w-12 sm:h-12 bg-black/45 hover:bg-white/20 text-white border border-white/15 rounded-full flex items-center justify-center transition-all backdrop-blur-md shadow-lg disabled:opacity-0 disabled:pointer-events-none z-20 cursor-pointer active:scale-95"
                      title="ຮູບກ່ອນໜ້າ"
                    >
                      <ChevronLeft className="w-6 h-6" />
                    </button>
                    <button
                      type="button"
                      onClick={handleNext}
                      disabled={safeIndex === images.length - 1}
                      className="absolute right-3 sm:right-6 top-1/2 -translate-y-1/2 w-11 h-11 sm:w-12 sm:h-12 bg-black/45 hover:bg-white/20 text-white border border-white/15 rounded-full flex items-center justify-center transition-all backdrop-blur-md shadow-lg disabled:opacity-0 disabled:pointer-events-none z-20 cursor-pointer active:scale-95"
                      title="ຮູບຖັດໄປ"
                    >
                      <ChevronRight className="w-6 h-6" />
                    </button>
                  </>
                )}
              </div>

              {/* Caption + Thumbnails Footer */}
              <div
                className="absolute bottom-0 left-0 right-0 px-4 pb-4 pt-6 bg-gradient-to-t from-black/85 via-black/45 to-transparent flex flex-col items-center gap-2.5 pointer-events-none z-20"
                onClick={(e) => e.stopPropagation()}
              >
                {(currentImage.title || currentImage.subtitle) && (
                  <div className="pointer-events-auto inline-flex items-center gap-2 max-w-[90vw] px-3.5 py-1.5 rounded-full bg-black/55 border border-white/15 backdrop-blur-md text-xs text-white/90 shadow-md">
                    {currentImage.title && (
                      <span className="font-bold truncate">{currentImage.title}</span>
                    )}
                    {currentImage.subtitle && (
                      <span className="font-extrabold text-teal-400 shrink-0">
                        {currentImage.subtitle}
                      </span>
                    )}
                  </div>
                )}

                {images.length > 1 && (
                  <div className="flex items-center justify-center gap-2 overflow-x-auto scrollbar-hide pointer-events-auto pb-1 px-2 max-w-full">
                    {images.map((img, idx) => (
                      <button
                        key={idx}
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          handleChangeImage(idx);
                        }}
                        className={`relative w-13 h-13 sm:w-14 sm:h-14 rounded-xl overflow-hidden shrink-0 transition-all border-2 cursor-pointer ${
                          idx === safeIndex
                            ? 'border-teal-400 shadow-[0_0_12px_rgba(45,212,191,0.55)] opacity-100 scale-110 mx-1'
                            : 'border-white/15 opacity-55 hover:opacity-100 hover:scale-105'
                        }`}
                      >
                        <ResilientImage
                          src={img.url}
                          alt={`Thumbnail ${idx + 1}`}
                          iconClassName="w-4 h-4"
                          fallbackClassName="!bg-slate-900/90"
                          className="w-full h-full object-cover bg-black/20"
                        />
                        <span className="absolute top-0.5 left-0.5 min-w-[16px] h-4 px-1 rounded-full bg-black/70 text-white text-[9px] font-black flex items-center justify-center">
                          {idx + 1}
                        </span>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </motion.div>
    </AnimatePresence>
  );

  if (typeof document === 'undefined') return null;
  return createPortal(modalContent, document.body);
}
