'use client';

import React, { useState, useEffect, useRef, useMemo } from 'react';
import {
  X,
  Minus,
  Plus,
  ShoppingCart,
  Zap,
  Star,
  Check,
  Flame,
  ChevronLeft,
  ChevronRight,
  Share2,
  Heart,
  Sparkles,
  ArrowLeft,
  ChevronDown,
  Store,
  ZoomIn,
  AlertCircle,
  ShoppingBag,
} from 'lucide-react';
import { StorefrontProduct, StorefrontSettings } from '../types';
import { formatKip, getWhatsAppNumber, StoreStorage, getProductVariantStock } from '../storeData';
import { copyToClipboard } from '@/app/lib/clipboard';
import WhatsAppIcon from './WhatsAppIcon';

interface ProductDetailModalProps {
  product: StorefrontProduct | null;
  onClose: () => void;
  onAddToCart: (product: StorefrontProduct, quantity: number, size?: string, color?: string) => void;
  onBuyNow: (product: StorefrontProduct, quantity: number, size?: string, color?: string) => void;
  allProducts?: StorefrontProduct[];
  onSelectProduct?: (product: StorefrontProduct) => void;
  cartCount?: number;
  onOpenCart?: () => void;
  onOpenContact?: () => void;
  settings?: StorefrontSettings;
  productLink?: (id: string) => string;
  shopId?: string;
}

export default function ProductDetailModal({
  product,
  onClose,
  onAddToCart,
  onBuyNow,
  allProducts = [],
  onSelectProduct,
  cartCount = 0,
  onOpenCart,
  onOpenContact,
  settings,
  productLink,
  shopId = 'namfon',
}: ProductDetailModalProps) {
  const [quantity, setQuantity] = useState(1);
  const [selectedSize, setSelectedSize] = useState<string | undefined>(undefined);
  const [selectedColor, setSelectedColor] = useState<string | undefined>(undefined);
  const [validationError, setValidationError] = useState<'size' | 'color' | 'both' | null>(null);

  // Gallery & Image Slider State (Fixed 1:1 Square, with dedicated zoom button)
  const [currentImageIndex, setCurrentImageIndex] = useState(0);
  const [isFullscreenImage, setIsFullscreenImage] = useState(false);
  const [isLiked, setIsLiked] = useState(() => (product ? StoreStorage.isFavorite(product.id, shopId) : false));
  const [copiedLink, setCopiedLink] = useState(false);

  // Variant Picker Bottom Sheet state (Lazada/Shopee style)
  const [isVariantSheetOpen, setIsVariantSheetOpen] = useState(false);

  // Touch Swipe Gesture Tracking
  const [touchStartX, setTouchStartX] = useState<number | null>(null);
  const [touchEndX, setTouchEndX] = useState<number | null>(null);

  // Scroll Container Ref
  const scrollContainerRef = useRef<HTMLDivElement>(null);
  const variantsRef = useRef<HTMLDivElement>(null);

  const currentAvailableStock = useMemo(() => {
    return product ? getProductVariantStock(product, selectedColor, selectedSize) : 0;
  }, [product, selectedColor, selectedSize]);

  // Multi-image list (includes product images + any color-specific images)
  const images = useMemo(() => {
    if (!product) return [];
    const list: string[] = [];
    if (product.images && product.images.length > 0) {
      list.push(...product.images);
    } else if (product.image) {
      list.push(product.image);
    }
    if (product.colorImages) {
      Object.values(product.colorImages).forEach((img) => {
        if (img && !list.includes(img)) {
          list.push(img);
        }
      });
    }
    return list.length > 0 ? list : [product.image];
  }, [product]);

  // Related Products calculation
  const relatedProducts = useMemo(() => {
    if (!product || !allProducts || allProducts.length === 0) return [];
    const sameCat = allProducts.filter(
      (p) => p.id !== product.id && p.category === product.category
    );
    const others = allProducts.filter(
      (p) => p.id !== product.id && p.category !== product.category
    );
    return [...sameCat, ...others].slice(0, 6);
  }, [allProducts, product]);

  // Sync favorites state from localStorage & events
  useEffect(() => {
    if (!product) return;
    setIsLiked(StoreStorage.isFavorite(product.id, shopId));

    const handleFavUpdated = (e: any) => {
      const { favorites } = e.detail || {};
      if (Array.isArray(favorites)) {
        setIsLiked(favorites.includes(product.id));
      }
    };

    window.addEventListener('storefront_favorites_updated', handleFavUpdated);
    return () => {
      window.removeEventListener('storefront_favorites_updated', handleFavUpdated);
    };
  }, [product, shopId]);

  // Reset states when current product changes
  useEffect(() => {
    if (!product) return;
    setQuantity(1);
    setSelectedSize(undefined);
    setSelectedColor(undefined);
    setValidationError(null);
    setCurrentImageIndex(0);
    setIsVariantSheetOpen(false);
    setIsLiked(StoreStorage.isFavorite(product.id, shopId));
    if (scrollContainerRef.current) {
      scrollContainerRef.current.scrollTo({ top: 0, behavior: 'smooth' });
    }
  }, [product, shopId]);

  if (!product) return null;

  // Variant requirement checks
  const hasSizes = Boolean(product.sizes && product.sizes.length > 0);
  const hasColors = Boolean(product.colors && product.colors.length > 0);
  const isSelectionComplete = (!hasSizes || Boolean(selectedSize)) && (!hasColors || Boolean(selectedColor));

  const validateSelection = (): boolean => {
    if (hasSizes && !selectedSize && hasColors && !selectedColor) {
      setValidationError('both');
      return false;
    }
    if (hasSizes && !selectedSize) {
      setValidationError('size');
      return false;
    }
    if (hasColors && !selectedColor) {
      setValidationError('color');
      return false;
    }
    setValidationError(null);
    return true;
  };

  const handleSelectSize = (sz: string) => {
    const szStock = product.variantStock && Object.keys(product.variantStock).length > 0
      ? getProductVariantStock(product, selectedColor, sz)
      : undefined;
    if (szStock !== undefined && szStock <= 0) {
      return; // Out of stock size
    }
    setSelectedSize(sz);
    if (szStock !== undefined && quantity > szStock) {
      setQuantity(Math.max(1, szStock));
    }
    if (validationError === 'size') {
      setValidationError(null);
    } else if (validationError === 'both') {
      setValidationError(hasColors && !selectedColor ? 'color' : null);
    }
  };

  const handleSelectColor = (col: string) => {
    const colStock = product.variantStock && Object.keys(product.variantStock).length > 0
      ? getProductVariantStock(product, col, selectedSize)
      : undefined;
    if (colStock !== undefined && colStock <= 0) {
      return; // Out of stock color
    }
    setSelectedColor(col);
    if (colStock !== undefined && quantity > colStock) {
      setQuantity(Math.max(1, colStock));
    }
    if (validationError === 'color') {
      setValidationError(null);
    } else if (validationError === 'both') {
      setValidationError(hasSizes && !selectedSize ? 'size' : null);
    }

    // Auto switch active image in carousel when selecting a color
    if (product.colorImages && product.colorImages[col]) {
      const colorImg = product.colorImages[col];
      const targetIdx = images.indexOf(colorImg);
      if (targetIdx !== -1) {
        setCurrentImageIndex(targetIdx);
      }
    }
  };

  const handleToggleLike = () => {
    const nextState = StoreStorage.toggleFavorite(product.id, shopId);
    setIsLiked(nextState);
  };

  // Touch handlers for smooth image swipe
  const handleTouchStart = (e: React.TouchEvent) => {
    setTouchStartX(e.targetTouches[0].clientX);
    setTouchEndX(null);
  };

  const handleTouchMove = (e: React.TouchEvent) => {
    setTouchEndX(e.targetTouches[0].clientX);
  };

  const handleTouchEnd = () => {
    if (touchStartX === null || touchEndX === null) return;
    const distance = touchStartX - touchEndX;
    const isLeftSwipe = distance > 40;
    const isRightSwipe = distance < -40;

    if (isLeftSwipe && currentImageIndex < images.length - 1) {
      setCurrentImageIndex((prev) => prev + 1);
    } else if (isRightSwipe && currentImageIndex > 0) {
      setCurrentImageIndex((prev) => prev - 1);
    }
    setTouchStartX(null);
    setTouchEndX(null);
  };

  const handlePrevImage = (e: React.MouseEvent) => {
    e.stopPropagation();
    setCurrentImageIndex((prev) => (prev > 0 ? prev - 1 : images.length - 1));
  };

  const handleNextImage = (e: React.MouseEvent) => {
    e.stopPropagation();
    setCurrentImageIndex((prev) => (prev < images.length - 1 ? prev + 1 : 0));
  };

  const handleDecrement = () => {
    if (quantity > 1) setQuantity(quantity - 1);
  };

  const handleIncrement = () => {
    if (quantity < currentAvailableStock) {
      setQuantity(quantity + 1);
    }
  };

  const handleAdd = () => {
    if (currentAvailableStock <= 0 || !product.inStock) return;
    if (!validateSelection()) {
      if (!isVariantSheetOpen) {
        if (typeof window !== 'undefined' && window.innerWidth < 640) {
          setIsVariantSheetOpen(true);
        } else if (variantsRef.current) {
          variantsRef.current.scrollIntoView({ behavior: 'smooth', block: 'center' });
        }
      }
      return;
    }
    onAddToCart(product, quantity, selectedSize, selectedColor);
    setIsVariantSheetOpen(false);
    onClose();
  };

  const handleBuy = () => {
    if (currentAvailableStock <= 0 || !product.inStock) return;
    if (!validateSelection()) {
      if (!isVariantSheetOpen) {
        if (typeof window !== 'undefined' && window.innerWidth < 640) {
          setIsVariantSheetOpen(true);
        } else if (variantsRef.current) {
          variantsRef.current.scrollIntoView({ behavior: 'smooth', block: 'center' });
        }
      }
      return;
    }
    onBuyNow(product, quantity, selectedSize, selectedColor);
    setIsVariantSheetOpen(false);
    onClose();
  };

  const handleShare = async () => {
    const safeShop = encodeURIComponent((shopId || 'namfon').trim().toLowerCase());
    const safeProd = encodeURIComponent(product.id);
    const shareOrigin = typeof window !== 'undefined'
      ? window.location.origin
      : 'https://lao-preoder-shop.pages.dev';
    try {
      const cleanUrl = typeof window !== 'undefined'
        ? productLink?.(product.id) ?? `${shareOrigin}${window.location.pathname}?shop=${safeShop}&prod=${safeProd}`
        : '';
      const shareData = {
        title: product.name,
        text: `${product.name} - ${formatKip(product.price)}`,
        url: cleanUrl,
      };
      if (navigator.share && navigator.canShare && navigator.canShare(shareData)) {
        await navigator.share(shareData);
      } else {
        if (await copyToClipboard(cleanUrl)) {
          setCopiedLink(true);
          setTimeout(() => setCopiedLink(false), 2000);
        }
      }
    } catch {
      if (typeof window !== 'undefined') {
        const cleanUrl = productLink?.(product.id) ?? `${shareOrigin}${window.location.pathname}?shop=${safeShop}&prod=${safeProd}`;
        if (await copyToClipboard(cleanUrl)) {
          setCopiedLink(true);
          setTimeout(() => setCopiedLink(false), 2000);
        }
      }
    }
  };

  // WhatsApp click handler (never fall back to primary admin phone for other shops)
  const waNumber = getWhatsAppNumber(settings?.shopPhone);
  const waText = `ສະບາຍດີ, ສົນໃຈສັ່ງຊື້ສິນຄ້າ:\n- ${product.name}\n- ລາຄາ: ${formatKip(product.price)}${
    selectedSize ? `\n- ໄຊສ໌: ${selectedSize}` : ''
  }${selectedColor ? `\n- ສີ: ${selectedColor}` : ''}`;
  const waUrl = waNumber
    ? `https://wa.me/${waNumber}?text=${encodeURIComponent(waText)}`
    : `https://wa.me/?text=${encodeURIComponent(waText)}`;

  const handleSelectRelated = (rel: StorefrontProduct) => {
    if (onSelectProduct) {
      onSelectProduct(rel);
    }
  };

  const discountPercentage =
    product.originalPrice && product.originalPrice > product.price
      ? Math.round(((product.originalPrice - product.price) / product.originalPrice) * 100)
      : null;

  const shopDisplayName = settings?.shopName || 'ຮ້ານຄ້າ';

  return (
    <div
      onClick={onClose}
      className="fixed inset-0 z-50 flex flex-col bg-black/70 sm:p-4 sm:flex sm:items-center sm:justify-center backdrop-blur-sm animate-in fade-in duration-200"
    >
      <div
        className="relative w-full h-full sm:h-auto sm:max-h-[92vh] sm:max-w-4xl bg-white dark:bg-slate-900 sm:rounded-3xl shadow-2xl flex flex-col overflow-hidden sm:border sm:border-slate-200 sm:dark:border-slate-800"
        onClick={(e) => e.stopPropagation()}
      >
        {/* ============================================================== */}
        {/* 1. TOP HEADER BAR (ໂລໂກ້ຮ້ານ ນໍ້າຝົນ + ທຸງລາວ + ໄອຄອນກະຕ່າ)         */}
        {/* ============================================================== */}
        <header className="sticky top-0 left-0 right-0 z-40 bg-white/95 dark:bg-slate-900/95 backdrop-blur-md border-b border-slate-200/80 dark:border-slate-800 px-3 sm:px-6 py-2.5 sm:py-3 flex items-center justify-between shrink-0 shadow-xs">
          {/* Left: Brand Logo & Name (Teal/Emerald theme) */}
          <div className="flex items-center gap-2 min-w-0">
            <button
              type="button"
              onClick={onClose}
              className="sm:hidden p-1 -ml-1 text-slate-700 dark:text-slate-200 hover:text-teal-600 transition-colors"
              title="ກັບຄືນ"
            >
              <ArrowLeft className="w-5 h-5 stroke-[2.4]" />
            </button>
            <div className="flex items-center gap-2 truncate">
              <div className="w-8 h-8 rounded-xl bg-gradient-to-tr from-teal-500 to-emerald-600 flex items-center justify-center text-white shadow-xs shrink-0">
                <Store className="w-4 h-4 stroke-[2.2]" />
              </div>
              <span className="font-black text-sm sm:text-base tracking-tight text-slate-900 dark:text-white uppercase truncate">
                {shopDisplayName}
              </span>
            </div>
          </div>

          {/* Right: Cart Icon with Badge + Close Button */}
          <div className="flex items-center gap-1.5 sm:gap-2.5 shrink-0">
            {/* Cart Shortcut with Badge */}
            <button
              type="button"
              onClick={() => {
                onClose();
                if (onOpenCart) onOpenCart();
              }}
              className="relative p-2 rounded-full text-slate-700 dark:text-slate-200 hover:text-teal-600 hover:bg-teal-50 dark:hover:bg-slate-800 transition-all active:scale-90 cursor-pointer"
              title="ກະຕ່າສິນຄ້າ"
            >
              <ShoppingCart className="w-5 h-5 stroke-[2.2]" />
              {cartCount > 0 && (
                <span className="absolute -top-0.5 -right-0.5 min-w-[18px] h-[18px] px-1 bg-rose-500 text-white text-[10px] font-black rounded-full flex items-center justify-center shadow-md animate-pulse">
                  {cartCount > 99 ? '99+' : cartCount}
                </span>
              )}
            </button>

            {/* Close button */}
            <button
              type="button"
              onClick={onClose}
              className="p-2 rounded-full text-slate-400 hover:text-slate-700 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 transition-all active:scale-90 cursor-pointer"
              title="ປິດ"
            >
              <X className="w-5 h-5 stroke-[2.5]" />
            </button>
          </div>
        </header>

        {/* ============================================================== */}
        {/* 2. SUB-HEADER / BREADCRUMB (← ກັບໄປໜ້າຮ້ານ)                      */}
        {/* ============================================================== */}
        <div className="bg-slate-50/80 dark:bg-slate-900/60 border-b border-slate-100 dark:border-slate-800 px-4 py-2 flex items-center justify-between text-xs font-bold text-slate-500 dark:text-slate-400">
          <button
            type="button"
            onClick={onClose}
            className="flex items-center gap-1.5 hover:text-teal-600 dark:hover:text-teal-400 transition-colors group cursor-pointer"
          >
            <ChevronLeft className="w-4 h-4 stroke-[2.5] group-hover:-translate-x-0.5 transition-transform" />
            <span>ກັບໄປໜ້າຮ້ານ</span>
          </button>
          <span className="text-[11px] font-bold text-teal-700 dark:text-teal-300 bg-teal-50 dark:bg-teal-950/60 px-2 py-0.5 rounded-full border border-teal-200/60 dark:border-teal-800/60">
            {product.category}
          </span>
        </div>

        {/* ============================================================== */}
        {/* 3. MAIN SCROLLABLE BODY                                        */}
        {/* ============================================================== */}
        <div
          ref={scrollContainerRef}
          className="flex-1 overflow-y-auto overscroll-contain no-scrollbar pb-28 sm:pb-8 p-3 sm:p-6 space-y-6"
        >
          {/* Desktop 2-column or Mobile stack */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-5 sm:gap-8">
            {/* Gallery Column: FIXED 1:1 SQUARE (ຂະໜາດດຽວ ມາດຕະຖານສາກົນ) */}
            <div className="space-y-3">
              {/* Product Cover Card Container */}
              <div className="relative w-full rounded-3xl bg-slate-50/60 dark:bg-slate-800/40 p-2 sm:p-3 border border-slate-200/80 dark:border-slate-800 shadow-xs overflow-hidden">
                {/* Top-left Zoom Button on Image (ປຸ່ມແວ່ນຂະຫຍາຍເບິ່ງຮູບເຕັມຈໍ) */}
                <button
                  type="button"
                  onClick={() => setIsFullscreenImage(true)}
                  className="absolute top-4 left-4 z-20 w-9 h-9 rounded-full bg-black/45 hover:bg-black/70 text-white backdrop-blur-md flex items-center justify-center transition-all shadow-md active:scale-90 cursor-pointer border border-white/20"
                  title="ກົດເພື່ອເບິ່ງຮູບເຕັມຈໍ"
                >
                  <ZoomIn className="w-5 h-5 stroke-[2.2]" />
                </button>

                {/* Top-right Category Pill */}
                <div className="absolute top-4 right-4 z-20 px-3 py-1 rounded-full bg-teal-600/90 text-white text-[11px] font-black shadow-md backdrop-blur-md">
                  <span>{product.category}</span>
                </div>

                {/* Main Image Slider View: FIXED 1:1 ASPECT-SQUARE (ບໍ່ມີການກົດແລ້ວຂະຫຍາຍອອກ) */}
                <div
                  onTouchStart={handleTouchStart}
                  onTouchMove={handleTouchMove}
                  onTouchEnd={handleTouchEnd}
                  className="relative w-full aspect-square rounded-2xl overflow-hidden bg-slate-100 dark:bg-slate-900 select-none flex items-center justify-center transition-all duration-300"
                >
                  <img
                    src={images[currentImageIndex] || product.image}
                    alt={`${product.name} - ${currentImageIndex + 1}`}
                    className="w-full h-full object-cover transition-transform duration-300"
                  />

                  {/* Desktop Prev / Next Navigation Arrows */}
                  {images.length > 1 && (
                    <>
                      <button
                        type="button"
                        onClick={handlePrevImage}
                        className="absolute left-2.5 top-1/2 -translate-y-1/2 w-8 h-8 rounded-full bg-white/85 dark:bg-black/60 text-slate-800 dark:text-white backdrop-blur-md flex items-center justify-center transition-all z-20 active:scale-90 shadow-md hover:bg-white"
                        aria-label="Previous"
                      >
                        <ChevronLeft className="w-5 h-5 stroke-[2.5]" />
                      </button>
                      <button
                        type="button"
                        onClick={handleNextImage}
                        className="absolute right-2.5 top-1/2 -translate-y-1/2 w-8 h-8 rounded-full bg-white/85 dark:bg-black/60 text-slate-800 dark:text-white backdrop-blur-md flex items-center justify-center transition-all z-20 active:scale-90 shadow-md hover:bg-white"
                        aria-label="Next"
                      >
                        <ChevronRight className="w-5 h-5 stroke-[2.5]" />
                      </button>
                    </>
                  )}

                  {/* Dots Indicator: Emerald/Teal App Theme */}
                  {images.length > 1 && (
                    <div
                      className="absolute bottom-3 left-1/2 -translate-x-1/2 z-20 flex items-center gap-1.5 bg-black/40 backdrop-blur-md px-2.5 py-1 rounded-full shadow-xs"
                      onClick={(e) => e.stopPropagation()}
                    >
                      {images.map((_, idx) => (
                        <button
                          type="button"
                          key={idx}
                          onClick={() => setCurrentImageIndex(idx)}
                          className={`rounded-full transition-all duration-300 cursor-pointer ${
                            currentImageIndex === idx
                              ? 'w-4 h-2 bg-emerald-400 shadow-xs'
                              : 'w-2 h-2 bg-white/60 hover:bg-white'
                          }`}
                          aria-label={`Slide ${idx + 1}`}
                        />
                      ))}
                    </div>
                  )}

                  {/* Numeric Badge (ເຊັ່ນ: 1/4 ຫຼື 2/8) */}
                  <div className="absolute bottom-3 right-3 z-20 px-2.5 py-0.5 rounded-full bg-black/60 backdrop-blur-md text-white text-[11px] font-mono font-bold border border-white/20 shadow-md">
                    {currentImageIndex + 1}/{images.length}
                  </div>
                </div>
              </div>

              {/* Thumbnails row with Teal active ring */}
              {images.length > 1 && (
                <div className="flex gap-2 overflow-x-auto no-scrollbar py-1">
                  {images.map((img, idx) => (
                    <button
                      key={idx}
                      type="button"
                      onClick={() => setCurrentImageIndex(idx)}
                      className={`w-14 h-14 sm:w-16 sm:h-16 rounded-xl overflow-hidden border-2 transition-all shrink-0 cursor-pointer ${
                        currentImageIndex === idx
                          ? 'border-teal-500 scale-95 shadow-md shadow-teal-500/20 ring-2 ring-teal-400/40'
                          : 'border-slate-200 dark:border-slate-700 opacity-60 hover:opacity-100'
                      }`}
                    >
                      <img src={img} alt="" className="w-full h-full object-cover" />
                    </button>
                  ))}
                </div>
              )}

              {/* Social Action Bar Under Image (Like & Share - Shopee / TikTok Shop modern style) */}
              <div className="flex items-center justify-between pt-1 px-1">
                <span className="text-[11px] font-bold text-slate-400 dark:text-slate-500">
                  {images.length > 1 ? `ຮູບພາບ ${currentImageIndex + 1}/${images.length}` : 'ຮູບສິນຄ້າຈິງ'}
                </span>

                <div className="flex items-center gap-2">
                  {/* Like Button */}
                  <button
                    type="button"
                    onClick={handleToggleLike}
                    className={`h-9 px-3.5 rounded-full flex items-center gap-1.5 text-xs font-bold border transition-all active:scale-95 cursor-pointer shadow-2xs ${
                      isLiked
                        ? 'bg-rose-50 dark:bg-rose-950/40 border-rose-300 dark:border-rose-800 text-rose-500 shadow-rose-500/10'
                        : 'bg-slate-100 dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:text-rose-500 hover:border-rose-200'
                    }`}
                    title="ຖືກໃຈ"
                  >
                    <Heart
                      className={`w-4 h-4 transition-transform active:scale-125 ${
                        isLiked ? 'fill-rose-500 text-rose-500' : 'text-slate-500 dark:text-slate-400'
                      }`}
                    />
                    <span>{isLiked ? 'ຖືກໃຈແລ້ວ' : 'ຖືກໃຈ'}</span>
                  </button>

                  {/* Share Button */}
                  <button
                    type="button"
                    onClick={handleShare}
                    className="h-9 px-3.5 rounded-full bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:text-teal-600 hover:border-teal-300 dark:hover:border-teal-700 flex items-center gap-1.5 text-xs font-bold transition-all active:scale-95 cursor-pointer shadow-2xs relative"
                    title="ແບ່ງປັນ"
                  >
                    <Share2 className="w-4 h-4 text-slate-500 dark:text-slate-400" />
                    <span>ແບ່ງປັນ</span>
                    {copiedLink && (
                      <span className="absolute -top-7 right-0 bg-slate-900 text-white text-[10px] font-black px-2 py-0.5 rounded-md shadow-lg whitespace-nowrap animate-in fade-in">
                        ຄັດລອກລິ້ງແລ້ວ!
                      </span>
                    )}
                  </button>
                </div>
              </div>
            </div>

            {/* Product Info Column (Teal & Emerald App Theme) */}
            <div className="flex flex-col justify-between space-y-4">
              <div className="space-y-3">
                {/* Badges: ໃໝ່ (Emerald) & ແນະນຳ (Amber) & ຫຼຸດລາຄາ (Rose) */}
                <div className="flex items-center gap-2 flex-wrap">
                  {product.isNew && (
                    <span className="px-2.5 py-1 rounded-lg text-xs font-black bg-emerald-500 text-white shadow-xs flex items-center gap-1">
                      <Sparkles className="w-3.5 h-3.5 fill-white" /> ໃໝ່
                    </span>
                  )}
                  {product.isFeatured && (
                    <span className="px-2.5 py-1 rounded-lg text-xs font-black bg-gradient-to-r from-amber-500 to-orange-500 text-white shadow-xs flex items-center gap-1">
                      <Flame className="w-3.5 h-3.5 fill-white" /> ແນະນຳ
                    </span>
                  )}
                  {discountPercentage && (
                    <span className="px-2.5 py-1 rounded-lg text-xs font-black bg-rose-500 text-white shadow-xs">
                      -{discountPercentage}%
                    </span>
                  )}
                </div>

                {/* Product Title */}
                <h1 className="text-base sm:text-xl font-black text-slate-900 dark:text-white leading-snug">
                  {product.name}
                </h1>

                {/* Rating & Sold Count */}
                <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400 font-bold flex-wrap">
                  {product.rating && (
                    <span className="flex items-center gap-1 text-amber-500 bg-amber-50 dark:bg-amber-950/40 px-2 py-0.5 rounded-md border border-amber-200/50">
                      <Star className="w-3 h-3 fill-amber-400" />
                      <span>{product.rating}</span>
                    </span>
                  )}
                  <span>·</span>
                  <span>ຂາຍແລ້ວ {product.soldCount || 12} ຊິ້ນ</span>
                  <span>·</span>
                  <span className="text-emerald-600 dark:text-emerald-400 font-bold">
                    {product.inStock ? `ມີໃນສາງ (${product.stockQty} ຊິ້ນ)` : 'ເຄື່ອງໝົດ'}
                  </span>
                </div>

                {/* Price Display (ສີຂຽວມໍລະກົດ Emerald ຂອງແອັບ) */}
                <div className="pt-1 flex items-baseline gap-2.5 flex-wrap">
                  <span className="text-2xl sm:text-3xl font-black text-emerald-600 dark:text-emerald-400 tracking-tight">
                    {formatKip(product.price)}
                  </span>
                  {product.originalPrice && product.originalPrice > product.price && (
                    <span className="text-sm text-slate-400 line-through">
                      {formatKip(product.originalPrice)}
                    </span>
                  )}
                </div>


                {/* Description */}
                <div className="pt-2 border-t border-slate-100 dark:border-slate-800">
                  <h4 className="text-xs font-black uppercase text-slate-400 tracking-wider mb-1">
                    ລາຍລະອຽດສິນຄ້າ
                  </h4>
                  <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 leading-relaxed whitespace-pre-line">
                    {product.description}
                  </p>
                </div>

                {/* Inline Variants (Size, Color, Qty) */}
                <div ref={variantsRef} className="space-y-3 pt-2 border-t border-slate-100 dark:border-slate-800">
                  {/* Validation Warning Alert */}
                  {validationError && (
                    <div className="p-2.5 sm:p-3 rounded-2xl bg-rose-50 dark:bg-rose-950/40 border border-rose-300 dark:border-rose-800 text-rose-700 dark:text-rose-300 text-xs font-bold flex items-center gap-2 animate-in fade-in slide-in-from-top-1 duration-200 shadow-xs">
                      <AlertCircle className="w-4 h-4 text-rose-500 shrink-0" />
                      <span>
                        {validationError === 'both' && '⚠️ ກະລຸນາເລືອກ ໄຊສ໌ ແລະ ສີ ກ່ອນດຳເນີນການສັ່ງຊື້'}
                        {validationError === 'size' && '⚠️ ກະລຸນາເລືອກ ໄຊສ໌ (Size) ກ່ອນດຳເນີນການສັ່ງຊື້'}
                        {validationError === 'color' && '⚠️ ກະລຸນາເລືອກ ສີ (Color) ກ່ອນດຳເນີນການສັ່ງຊື້'}
                      </span>
                    </div>
                  )}

                  {/* Sizes */}
                  {product.sizes && product.sizes.length > 0 && (
                    <div className={`space-y-1.5 p-2 rounded-2xl transition-all ${
                      validationError === 'size' || validationError === 'both'
                        ? 'ring-2 ring-rose-500/70 bg-rose-50/40 dark:bg-rose-950/20'
                        : ''
                    }`}>
                      <div className="flex items-center justify-between">
                        <label className="text-xs font-black text-slate-900 dark:text-white flex items-center gap-1.5">
                          <span>ເລືອກໄຊສ໌ (Size):</span>
                          <span className="text-[10px] text-rose-500 font-bold">* ຈຳເປັນ</span>
                        </label>
                        {selectedSize ? (
                          <span className="text-[11px] font-bold text-teal-700 dark:text-teal-300 bg-teal-50 dark:bg-teal-950/60 px-2 py-0.5 rounded-full border border-teal-300 dark:border-teal-700 flex items-center gap-1 shadow-2xs">
                            <Check className="w-3 h-3 stroke-[3]" />
                            <span>{selectedSize}</span>
                          </span>
                        ) : (
                          <span className="text-[11px] font-bold text-amber-600 dark:text-amber-400 bg-amber-50 dark:bg-amber-950/40 px-2 py-0.5 rounded-full border border-amber-300 dark:border-amber-700/60 animate-pulse">
                            * ຍັງບໍ່ໄດ້ເລືອກ
                          </span>
                        )}
                      </div>
                      <div className="flex flex-wrap gap-2">
                        {product.sizes.map((sz) => {
                          const isSelected = selectedSize === sz;
                          const szStock = product.variantStock && Object.keys(product.variantStock).length > 0
                            ? getProductVariantStock(product, selectedColor, sz)
                            : undefined;
                          const isOutOfStock = szStock !== undefined && szStock <= 0;
                          return (
                            <button
                              type="button"
                              key={sz}
                              disabled={isOutOfStock}
                              onClick={() => handleSelectSize(sz)}
                              className={`h-9 px-3.5 rounded-xl font-bold text-xs flex items-center justify-center gap-1.5 border transition-all active:scale-95 shadow-xs ${
                                isOutOfStock
                                  ? 'opacity-40 bg-slate-100 dark:bg-slate-800/50 text-slate-400 border-slate-200 dark:border-slate-800 line-through cursor-not-allowed'
                                  : isSelected
                                  ? 'bg-gradient-to-r from-teal-500 to-emerald-600 text-white border-teal-500 shadow-sm shadow-teal-500/30 cursor-pointer'
                                  : 'bg-slate-100 dark:bg-slate-800 text-slate-800 dark:text-slate-200 border-slate-200 dark:border-slate-700 hover:border-teal-400 cursor-pointer'
                              }`}
                            >
                              {isSelected && <Check className="w-3.5 h-3.5 stroke-[3] text-white" />}
                              <span>{sz}</span>
                              {szStock !== undefined && (
                                <span
                                  className={`text-[10px] ml-0.5 px-1.5 py-0.2 rounded-md font-mono ${
                                    isOutOfStock
                                      ? 'bg-rose-100 dark:bg-rose-950/60 text-rose-600 font-bold'
                                      : isSelected
                                      ? 'bg-white/25 text-white font-bold'
                                      : 'bg-slate-200 dark:bg-slate-700 text-slate-600 dark:text-slate-300 font-bold'
                                  }`}
                                >
                                  {isOutOfStock ? 'ໝົດ' : szStock}
                                </span>
                              )}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {/* Colors */}
                  {product.colors && product.colors.length > 0 && (
                    <div className={`space-y-1.5 p-2 rounded-2xl transition-all ${
                      validationError === 'color' || validationError === 'both'
                        ? 'ring-2 ring-rose-500/70 bg-rose-50/40 dark:bg-rose-950/20'
                        : ''
                    }`}>
                      <div className="flex items-center justify-between">
                        <label className="text-xs font-black text-slate-900 dark:text-white flex items-center gap-1.5">
                          <span>ເລືອກສີ (Color):</span>
                          <span className="text-[10px] text-rose-500 font-bold">* ຈຳເປັນ</span>
                        </label>
                        {selectedColor ? (
                          <span className="text-[11px] font-bold text-teal-700 dark:text-teal-300 bg-teal-50 dark:bg-teal-950/60 px-2 py-0.5 rounded-full border border-teal-300 dark:border-teal-700 flex items-center gap-1 shadow-2xs">
                            <Check className="w-3 h-3 stroke-[3]" />
                            <span>{selectedColor}</span>
                          </span>
                        ) : (
                          <span className="text-[11px] font-bold text-amber-600 dark:text-amber-400 bg-amber-50 dark:bg-amber-950/40 px-2 py-0.5 rounded-full border border-amber-300 dark:border-amber-700/60 animate-pulse">
                            * ຍັງບໍ່ໄດ້ເລືອກ
                          </span>
                        )}
                      </div>
                      <div className="flex flex-wrap gap-2">
                        {product.colors.map((col) => {
                          const isSelected = selectedColor === col;
                          const colStock = product.variantStock && Object.keys(product.variantStock).length > 0
                            ? getProductVariantStock(product, col, selectedSize)
                            : undefined;
                          const isOutOfStock = colStock !== undefined && colStock <= 0;
                          return (
                            <button
                              type="button"
                              key={col}
                              disabled={isOutOfStock}
                              onClick={() => handleSelectColor(col)}
                              className={`h-9 px-2.5 sm:px-3 rounded-xl text-xs font-bold border transition-all flex items-center justify-center gap-1.5 active:scale-95 shadow-xs ${
                                isOutOfStock
                                  ? 'opacity-40 bg-slate-100 dark:bg-slate-800/50 text-slate-400 border-slate-200 dark:border-slate-800 line-through cursor-not-allowed'
                                  : isSelected
                                  ? 'bg-gradient-to-r from-teal-500 to-emerald-600 text-white border-teal-500 shadow-sm shadow-teal-500/30 cursor-pointer'
                                  : 'bg-slate-100 dark:bg-slate-800 text-slate-800 dark:text-slate-200 border-slate-200 dark:border-slate-700 hover:border-teal-400 cursor-pointer'
                              }`}
                            >
                              {product.colorImages?.[col] && (
                                <img
                                  src={product.colorImages[col]}
                                  alt={col}
                                  className="w-5 h-5 rounded-md object-cover border border-black/10 shrink-0"
                                />
                              )}
                              {isSelected && !product.colorImages?.[col] && <Check className="w-3.5 h-3.5 stroke-[3] text-white" />}
                              <span>{col}</span>
                              {colStock !== undefined && (
                                <span
                                  className={`text-[10px] ml-0.5 px-1.5 py-0.2 rounded-md font-mono ${
                                    isOutOfStock
                                      ? 'bg-rose-100 dark:bg-rose-950/60 text-rose-600 font-bold'
                                      : isSelected
                                      ? 'bg-white/25 text-white font-bold'
                                      : 'bg-slate-200 dark:bg-slate-700 text-slate-600 dark:text-slate-300 font-bold'
                                  }`}
                                >
                                  {isOutOfStock ? 'ໝົດ' : colStock}
                                </span>
                              )}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {/* Quantity Stepper & Available Stock */}
                  <div className="flex items-center justify-between pt-1">
                    <div>
                      <span className="text-xs font-black text-slate-900 dark:text-white block">
                        ຈຳນວນທີ່ຕ້ອງການ:
                      </span>
                      <span className="text-[11px] text-slate-500 dark:text-slate-400 block mt-0.5">
                        {currentAvailableStock <= 0 ? (
                          <span className="text-rose-500 font-bold">ສິນຄ້າໝົດຊົ່ວຄາວ</span>
                        ) : (
                          <span>
                            ມີໃນສະຕັອກ:{' '}
                            <b className="text-teal-600 dark:text-teal-400 font-mono">
                              {currentAvailableStock}
                            </b>{' '}
                            ຊິ້ນ
                            {product.variantStock && Object.keys(product.variantStock).length > 0 && (selectedColor || selectedSize) && (
                              <span className="text-slate-400 font-normal">
                                {' '}(
                                {[
                                  selectedColor ? `ສີ: ${selectedColor}` : null,
                                  selectedSize ? `ໄຊສ໌: ${selectedSize}` : null,
                                ]
                                  .filter(Boolean)
                                  .join(' • ')}
                                )
                              </span>
                            )}
                          </span>
                        )}
                      </span>
                    </div>
                    <div className="flex items-center border border-slate-200 dark:border-slate-700 rounded-xl bg-white dark:bg-slate-900 shadow-xs h-9">
                      <button
                        type="button"
                        onClick={handleDecrement}
                        disabled={quantity <= 1 || currentAvailableStock <= 0}
                        className="w-8 h-full flex items-center justify-center text-slate-600 hover:text-slate-900 dark:text-slate-300 disabled:opacity-30 active:scale-90 cursor-pointer"
                      >
                        <Minus className="w-3.5 h-3.5 stroke-[2.5]" />
                      </button>
                      <span className="px-3 text-xs font-black text-slate-900 dark:text-white min-w-[2rem] text-center font-mono">
                        {currentAvailableStock <= 0 ? 0 : quantity}
                      </span>
                      <button
                        type="button"
                        onClick={handleIncrement}
                        disabled={quantity >= currentAvailableStock || currentAvailableStock <= 0}
                        className="w-8 h-full flex items-center justify-center text-slate-600 hover:text-slate-900 dark:text-slate-300 disabled:opacity-30 active:scale-90 cursor-pointer"
                      >
                        <Plus className="w-3.5 h-3.5 stroke-[2.5]" />
                      </button>
                    </div>
                  </div>

                  {/* Inline Dual Action Buttons (Add to Cart + Buy Now) */}
                  <div className="pt-3 border-t border-slate-100 dark:border-slate-800 grid grid-cols-2 gap-2.5">
                    <button
                      type="button"
                      onClick={handleAdd}
                      className="h-11 sm:h-12 rounded-xl bg-teal-50 dark:bg-teal-950/70 hover:bg-teal-100 dark:hover:bg-teal-900/60 text-teal-700 dark:text-teal-300 border-2 border-teal-500/60 font-black text-xs sm:text-sm active:scale-95 transition-all flex items-center justify-center gap-1.5 shadow-xs cursor-pointer"
                      title="ເພີ່ມໃສ່ກະຕ່າ"
                    >
                      <ShoppingCart className="w-4 h-4 stroke-[2.4]" />
                      <span>ເພີ່ມໃສ່ກະຕ່າ</span>
                    </button>
                    <button
                      type="button"
                      onClick={handleBuy}
                      className="h-11 sm:h-12 rounded-xl bg-gradient-to-r from-emerald-500 via-teal-500 to-emerald-600 hover:from-emerald-600 hover:to-teal-700 text-white font-black text-xs sm:text-sm active:scale-95 transition-all flex items-center justify-center gap-1.5 shadow-md shadow-emerald-500/25 cursor-pointer"
                      title="ສັ່ງຊື້"
                    >
                      <ShoppingBag className="w-4 h-4 stroke-[2.3]" />
                      <span>ສັ່ງຊື້</span>
                    </button>
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* ============================================================== */}
          {/* 4. RELATED PRODUCTS SECTION (ສິນຄ້າທີ່ກ່ຽວຂ້ອງ)                */}
          {/* ============================================================== */}
          {relatedProducts.length > 0 && (
            <div className="mt-8 pt-6 border-t-2 border-slate-100 dark:border-slate-800">
              <div className="flex items-center justify-between mb-3 px-1">
                <div className="flex items-center gap-2">
                  <span className="w-2 h-5 bg-gradient-to-b from-teal-500 to-emerald-600 rounded-full" />
                  <h3 className="text-sm sm:text-base font-black text-slate-900 dark:text-white flex items-center gap-1.5">
                    <span>ສິນຄ້າທີ່ກ່ຽວຂ້ອງ</span>
                    <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-teal-50 dark:bg-teal-900/40 text-teal-600 dark:text-teal-300 border border-teal-200/50">
                      {product.category}
                    </span>
                  </h3>
                </div>
                <span className="text-[11px] text-slate-400 font-bold">ສິນຄ້າຍອດນິຍົມ</span>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                {relatedProducts.map((rel) => {
                  const relDiscount =
                    rel.originalPrice && rel.originalPrice > rel.price
                      ? Math.round(((rel.originalPrice - rel.price) / rel.originalPrice) * 100)
                      : null;
                  return (
                    <div
                      key={rel.id}
                      onClick={() => handleSelectRelated(rel)}
                      className="group bg-white dark:bg-slate-800/80 rounded-2xl p-2 border border-slate-200/80 dark:border-slate-700/80 hover:border-teal-400 transition-all cursor-pointer flex flex-col justify-between active:scale-[0.98] shadow-2xs hover:shadow-md"
                    >
                      <div>
                        {/* 1:1 Aspect Square for related items as well */}
                        <div className="aspect-square w-full rounded-xl overflow-hidden bg-slate-100 dark:bg-slate-700 relative">
                          <img
                            src={rel.image}
                            alt={rel.name}
                            className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-105"
                            loading="lazy"
                          />
                          {relDiscount && (
                            <span className="absolute top-1 left-1 px-1.5 py-0.5 rounded-md bg-rose-500 text-white text-[10px] font-black">
                              -{relDiscount}%
                            </span>
                          )}
                        </div>
                        <h4 className="text-xs font-bold text-slate-900 dark:text-white line-clamp-2 mt-2 group-hover:text-teal-600 transition-colors leading-tight">
                          {rel.name}
                        </h4>
                      </div>

                      <div className="mt-2 pt-1 border-t border-slate-100 dark:border-slate-700/60">
                        <span className="text-xs sm:text-sm font-black text-emerald-600 dark:text-emerald-400 block">
                          {formatKip(rel.price)}
                        </span>
                        <div className="flex items-center justify-between text-[10px] text-slate-400 font-bold mt-0.5">
                          <span className="flex items-center gap-0.5 text-amber-500">
                            <Star className="w-3 h-3 fill-amber-400" />
                            <span>{rel.rating || 4.8}</span>
                          </span>
                          <span>ຂາຍແລ້ວ {rel.soldCount || 0}</span>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>

        {/* ============================================================== */}
        {/* 5. STICKY BOTTOM BAR (Teal & Emerald App Theme):               */}
        {/* [ຮູບສິນຄ້ານ້ອຍ + ຊື່ + ລາຄາ] + [ປຸ່ມ WhatsApp] + [ຊື້ເລີຍ/ເລືອກຕົວເລືອກ] */}
        {/* ============================================================== */}
        <div className="fixed sm:sticky bottom-0 left-0 right-0 z-40 bg-white/98 dark:bg-slate-900/98 backdrop-blur-md border-t border-slate-200 dark:border-slate-800 px-3 py-2.5 pb-[max(0.75rem,env(safe-area-inset-bottom))] shadow-[0_-4px_25px_rgba(0,0,0,0.08)] flex items-center justify-between gap-2.5 shrink-0">
          {/* Part A: Small Product Thumbnail + Title + Price */}
          <div className="flex items-center gap-2.5 min-w-0 flex-1 sm:flex-initial">
            {/* Small Product Thumbnail */}
            <div className="w-11 h-11 sm:w-12 sm:h-12 rounded-xl overflow-hidden bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 shrink-0 shadow-2xs">
              <img
                src={images[currentImageIndex] || product.image}
                alt={product.name}
                className="w-full h-full object-cover"
              />
            </div>

            {/* Product Title (1 line) & Price in Emerald */}
            <div className="min-w-0 pr-1">
              <h4 className="text-xs font-bold text-slate-800 dark:text-slate-200 truncate max-w-[110px] xs:max-w-[150px] sm:max-w-[180px] leading-tight">
                {product.name}
              </h4>
              <p className="text-xs sm:text-sm font-black text-emerald-600 dark:text-emerald-400 tracking-tight mt-0.5">
                {formatKip(product.price * quantity)}
              </p>
            </div>
          </div>

          {/* Part B: WhatsApp Green Icon Button */}
          <a
            href={waUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="w-11 h-11 sm:w-12 sm:h-12 rounded-xl border border-emerald-400/80 bg-white dark:bg-slate-800 text-[#25D366] hover:bg-emerald-50 dark:hover:bg-emerald-950/40 flex items-center justify-center shrink-0 active:scale-95 transition-all shadow-2xs cursor-pointer"
            title="ແຊັດ WhatsApp"
          >
            <WhatsAppIcon className="w-6 h-6 fill-[#25D366]" />
          </a>

          {/* Part C: Action Button: [ ສັ່ງຊື້ ] */}
          <button
            type="button"
            onClick={handleBuy}
            className="h-11 sm:h-12 px-4 sm:px-6 rounded-xl bg-gradient-to-r from-emerald-500 via-teal-500 to-emerald-600 hover:from-emerald-600 hover:to-teal-700 text-white font-black text-xs sm:text-sm active:scale-95 transition-all flex items-center justify-center gap-1.5 shadow-md shadow-emerald-500/25 cursor-pointer shrink-0 min-w-[120px] xs:min-w-[140px]"
            title="ສັ່ງຊື້"
          >
            <ShoppingBag className="w-4 h-4 stroke-[2.3] shrink-0" />
            <span className="truncate">ສັ່ງຊື້</span>
          </button>
        </div>

        {/* ============================================================== */}
        {/* 6. VARIANT SELECTION BOTTOM SHEET (Teal & Emerald App Theme)   */}
        {/* ============================================================== */}
        {isVariantSheetOpen && (
          <div
            className="absolute inset-0 z-50 bg-black/60 backdrop-blur-xs flex flex-col justify-end animate-in fade-in duration-200"
            onClick={() => setIsVariantSheetOpen(false)}
          >
            <div
              className="bg-white dark:bg-slate-900 rounded-t-3xl p-4 sm:p-6 space-y-4 shadow-2xl border-t border-slate-200 dark:border-slate-800 max-h-[80vh] overflow-y-auto animate-in slide-in-from-bottom duration-200"
              onClick={(e) => e.stopPropagation()}
            >
              {/* Sheet Header */}
              <div className="flex items-start gap-3 pb-3 border-b border-slate-100 dark:border-slate-800">
                <div className="w-16 h-16 rounded-xl overflow-hidden bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 shrink-0">
                  <img
                    src={(selectedColor && product.colorImages?.[selectedColor]) || images[currentImageIndex] || product.image}
                    alt=""
                    className="w-full h-full object-cover"
                  />
                </div>
                <div className="flex-1 min-w-0">
                  <p className="text-base sm:text-lg font-black text-emerald-600 dark:text-emerald-400">
                    {formatKip(product.price * quantity)}
                  </p>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                    ມີໃນສາງ: {currentAvailableStock} ຊິ້ນ
                    {selectedColor && product.variantStock && product.variantStock[selectedColor] !== undefined && (
                      <span className="text-teal-600 dark:text-teal-400 font-bold ml-1">
                        (ສີ{selectedColor}: {product.variantStock[selectedColor]})
                      </span>
                    )}
                  </p>
                  <div className="text-xs font-bold mt-0.5 truncate flex items-center gap-1.5 flex-wrap">
                    {hasSizes && (
                      <span className={selectedSize ? 'text-teal-700 dark:text-teal-300' : 'text-amber-600 dark:text-amber-400 font-bold'}>
                        {selectedSize ? `ໄຊສ໌: ${selectedSize}` : '⚠️ ຍັງບໍ່ໄດ້ເລືອກໄຊສ໌'}
                      </span>
                    )}
                    {hasSizes && hasColors && <span className="text-slate-300">·</span>}
                    {hasColors && (
                      <span className={selectedColor ? 'text-teal-700 dark:text-teal-300' : 'text-amber-600 dark:text-amber-400 font-bold'}>
                        {selectedColor ? `ສີ: ${selectedColor}` : '⚠️ ຍັງບໍ່ໄດ້ເລືອກສີ'}
                      </span>
                    )}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setIsVariantSheetOpen(false)}
                  className="p-2 rounded-full hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-400 hover:text-slate-700 dark:hover:text-white"
                >
                  <X className="w-5 h-5 stroke-[2.5]" />
                </button>
              </div>

              {/* Validation Warning Alert in Sheet */}
              {validationError && (
                <div className="p-2.5 rounded-2xl bg-rose-50 dark:bg-rose-950/40 border border-rose-300 dark:border-rose-800 text-rose-700 dark:text-rose-300 text-xs font-bold flex items-center gap-2 animate-in fade-in slide-in-from-top-1 duration-200">
                  <AlertCircle className="w-4 h-4 text-rose-500 shrink-0" />
                  <span>
                    {validationError === 'both' && '⚠️ ກະລຸນາເລືອກ ໄຊສ໌ ແລະ ສີ ກ່ອນ'}
                    {validationError === 'size' && '⚠️ ກະລຸນາເລືອກ ໄຊສ໌ (Size) ກ່ອນ'}
                    {validationError === 'color' && '⚠️ ກະລຸນາເລືອກ ສີ (Color) ກ່ອນ'}
                  </span>
                </div>
              )}

              {/* Sizes inside sheet */}
              {product.sizes && product.sizes.length > 0 && (
                <div className={`space-y-1.5 p-2 rounded-2xl transition-all ${
                  validationError === 'size' || validationError === 'both'
                    ? 'ring-2 ring-rose-500/70 bg-rose-50/40 dark:bg-rose-950/20'
                    : ''
                }`}>
                  <div className="flex items-center justify-between">
                    <label className="text-xs font-black text-slate-900 dark:text-white flex items-center gap-1.5">
                      <span>ໄຊສ໌ (Size):</span>
                      <span className="text-[10px] text-rose-500 font-bold">* ຈຳເປັນ</span>
                    </label>
                    {selectedSize ? (
                      <span className="text-[11px] font-bold text-teal-700 dark:text-teal-300 bg-teal-50 dark:bg-teal-950/60 px-2 py-0.5 rounded-full border border-teal-300 dark:border-teal-700 flex items-center gap-1 shadow-2xs">
                        <Check className="w-3 h-3 stroke-[3]" />
                        <span>{selectedSize}</span>
                      </span>
                    ) : (
                      <span className="text-[11px] font-bold text-amber-600 dark:text-amber-400 bg-amber-50 dark:bg-amber-950/40 px-2 py-0.5 rounded-full border border-amber-300 dark:border-amber-700/60 animate-pulse">
                        * ຍັງບໍ່ໄດ້ເລືອກ
                      </span>
                    )}
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {product.sizes.map((sz) => {
                      const isSelected = selectedSize === sz;
                      const szStock = product.variantStock && Object.keys(product.variantStock).length > 0
                        ? getProductVariantStock(product, selectedColor, sz)
                        : undefined;
                      const isOutOfStock = szStock !== undefined && szStock <= 0;
                      return (
                        <button
                          type="button"
                          key={sz}
                          disabled={isOutOfStock}
                          onClick={() => handleSelectSize(sz)}
                          className={`h-9 px-3.5 rounded-xl font-bold text-xs flex items-center justify-center gap-1.5 border transition-all active:scale-95 shadow-xs ${
                            isOutOfStock
                              ? 'opacity-40 bg-slate-100 dark:bg-slate-800/50 text-slate-400 border-slate-200 dark:border-slate-800 line-through cursor-not-allowed'
                              : isSelected
                              ? 'bg-gradient-to-r from-teal-500 to-emerald-600 text-white border-teal-500 shadow-sm shadow-teal-500/30 cursor-pointer'
                              : 'bg-slate-100 dark:bg-slate-800 text-slate-800 dark:text-slate-200 border-slate-200 dark:border-slate-700 hover:border-teal-400 cursor-pointer'
                          }`}
                        >
                          {isSelected && <Check className="w-3.5 h-3.5 stroke-[3] text-white" />}
                          <span>{sz}</span>
                          {szStock !== undefined && (
                            <span
                              className={`text-[10px] ml-0.5 px-1.5 py-0.2 rounded-md font-mono ${
                                isOutOfStock
                                  ? 'bg-rose-100 dark:bg-rose-950/60 text-rose-600 font-bold'
                                  : isSelected
                                  ? 'bg-white/25 text-white font-bold'
                                  : 'bg-slate-200 dark:bg-slate-700 text-slate-600 dark:text-slate-300 font-bold'
                              }`}
                            >
                              {isOutOfStock ? 'ໝົດ' : szStock}
                            </span>
                          )}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Colors inside sheet */}
              {product.colors && product.colors.length > 0 && (
                <div className={`space-y-1.5 p-2 rounded-2xl transition-all ${
                  validationError === 'color' || validationError === 'both'
                    ? 'ring-2 ring-rose-500/70 bg-rose-50/40 dark:bg-rose-950/20'
                    : ''
                }`}>
                  <div className="flex items-center justify-between">
                    <label className="text-xs font-black text-slate-900 dark:text-white flex items-center gap-1.5">
                      <span>ສີ (Color):</span>
                      <span className="text-[10px] text-rose-500 font-bold">* ຈຳເປັນ</span>
                    </label>
                    {selectedColor ? (
                      <span className="text-[11px] font-bold text-teal-700 dark:text-teal-300 bg-teal-50 dark:bg-teal-950/60 px-2 py-0.5 rounded-full border border-teal-300 dark:border-teal-700 flex items-center gap-1 shadow-2xs">
                        <Check className="w-3 h-3 stroke-[3]" />
                        <span>{selectedColor}</span>
                      </span>
                    ) : (
                      <span className="text-[11px] font-bold text-amber-600 dark:text-amber-400 bg-amber-50 dark:bg-amber-950/40 px-2 py-0.5 rounded-full border border-amber-300 dark:border-amber-700/60 animate-pulse">
                        * ຍັງບໍ່ໄດ້ເລືອກ
                      </span>
                    )}
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {product.colors.map((col) => {
                      const isSelected = selectedColor === col;
                      const colStock = product.variantStock && Object.keys(product.variantStock).length > 0
                        ? getProductVariantStock(product, col, selectedSize)
                        : undefined;
                      const isOutOfStock = colStock !== undefined && colStock <= 0;
                      return (
                        <button
                          type="button"
                          key={col}
                          disabled={isOutOfStock}
                          onClick={() => handleSelectColor(col)}
                          className={`h-9 px-2.5 sm:px-3 rounded-xl text-xs font-bold border transition-all flex items-center justify-center gap-1.5 active:scale-95 shadow-xs ${
                            isOutOfStock
                              ? 'opacity-40 bg-slate-100 dark:bg-slate-800/50 text-slate-400 border-slate-200 dark:border-slate-800 line-through cursor-not-allowed'
                              : isSelected
                              ? 'bg-gradient-to-r from-teal-500 to-emerald-600 text-white border-teal-500 shadow-sm shadow-teal-500/30 cursor-pointer'
                              : 'bg-slate-100 dark:bg-slate-800 text-slate-800 dark:text-slate-200 border-slate-200 dark:border-slate-700 hover:border-teal-400 cursor-pointer'
                          }`}
                        >
                          {product.colorImages?.[col] && (
                            <img
                              src={product.colorImages[col]}
                              alt={col}
                              className="w-5 h-5 rounded-md object-cover border border-black/10 shrink-0"
                            />
                          )}
                          {isSelected && !product.colorImages?.[col] && <Check className="w-3.5 h-3.5 stroke-[3] text-white" />}
                          <span>{col}</span>
                          {colStock !== undefined && (
                            <span
                              className={`text-[10px] ml-0.5 px-1.5 py-0.2 rounded-md font-mono ${
                                isOutOfStock
                                  ? 'bg-rose-100 dark:bg-rose-950/60 text-rose-600 font-bold'
                                  : isSelected
                                  ? 'bg-white/25 text-white font-bold'
                                  : 'bg-slate-200 dark:bg-slate-700 text-slate-600 dark:text-slate-300 font-bold'
                              }`}
                            >
                              {isOutOfStock ? 'ໝົດ' : colStock}
                            </span>
                          )}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Quantity inside sheet */}
              <div className="flex items-center justify-between pt-2 border-t border-slate-100 dark:border-slate-800">
                <div>
                  <span className="text-xs font-black text-slate-900 dark:text-white block">
                    ຈຳນວນ:
                  </span>
                  <span className="text-[11px] text-slate-500 dark:text-slate-400 block">
                    {currentAvailableStock <= 0 ? (
                      <span className="text-rose-500 font-bold">ໝົດ</span>
                    ) : (
                      <span>
                        ເຫຼືອ {currentAvailableStock} ຊິ້ນ
                        {product.variantStock && Object.keys(product.variantStock).length > 0 && (selectedColor || selectedSize) && (
                          <span className="text-slate-400 font-normal">
                            {' '}(
                            {[
                              selectedColor ? `ສີ: ${selectedColor}` : null,
                              selectedSize ? `ໄຊສ໌: ${selectedSize}` : null,
                            ]
                              .filter(Boolean)
                              .join(' • ')}
                            )
                          </span>
                        )}
                      </span>
                    )}
                  </span>
                </div>
                <div className="flex items-center border border-slate-200 dark:border-slate-700 rounded-xl bg-white dark:bg-slate-900 shadow-xs h-9">
                  <button
                    type="button"
                    onClick={handleDecrement}
                    disabled={quantity <= 1 || currentAvailableStock <= 0}
                    className="w-8 h-full flex items-center justify-center text-slate-600 hover:text-slate-900 dark:text-slate-300 disabled:opacity-30 active:scale-90"
                  >
                    <Minus className="w-3.5 h-3.5 stroke-[2.5]" />
                  </button>
                  <span className="px-3 text-xs font-black text-slate-900 dark:text-white min-w-[2rem] text-center font-mono">
                    {currentAvailableStock <= 0 ? 0 : quantity}
                  </span>
                  <button
                    type="button"
                    onClick={handleIncrement}
                    disabled={quantity >= currentAvailableStock || currentAvailableStock <= 0}
                    className="w-8 h-full flex items-center justify-center text-slate-600 hover:text-slate-900 dark:text-slate-300 disabled:opacity-30 active:scale-90"
                  >
                    <Plus className="w-3.5 h-3.5 stroke-[2.5]" />
                  </button>
                </div>
              </div>

              {/* Action Buttons inside Sheet (Teal & Emerald Theme) */}
              <div className="pt-2 flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleAdd}
                  className="flex-1 h-11 rounded-xl bg-teal-50 dark:bg-teal-950/60 hover:bg-teal-100 text-teal-700 dark:text-teal-300 border border-teal-500/50 font-black text-xs active:scale-95 transition-all flex items-center justify-center gap-1.5 shadow-xs cursor-pointer"
                >
                  <ShoppingCart className="w-4 h-4 stroke-[2.2]" />
                  <span>ເພີ່ມໃສ່ກະຕ່າ</span>
                </button>
                <button
                  type="button"
                  onClick={handleBuy}
                  className={`flex-1 h-11 rounded-xl text-white font-black text-xs active:scale-95 transition-all flex items-center justify-center gap-1.5 shadow-md cursor-pointer ${
                    isSelectionComplete
                      ? 'bg-gradient-to-r from-emerald-500 via-teal-500 to-emerald-600 hover:from-emerald-600 hover:to-teal-700 shadow-emerald-500/25'
                      : 'bg-gradient-to-r from-teal-600 via-emerald-600 to-teal-700 hover:from-teal-700 shadow-teal-500/20'
                  }`}
                  title="ສັ່ງຊື້"
                >
                  <ShoppingBag className="w-4 h-4 stroke-[2.3]" />
                  <span>ສັ່ງຊື້</span>
                </button>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* ============================================================== */}
      {/* 7. FULLSCREEN IMAGE LIGHTBOX (ເບິ່ງຮູບໃຫຍ່ເຕັມຈໍເມື່ອກົດແວ່ນຂະຫຍາຍ) */}
      {/* ============================================================== */}
      {isFullscreenImage && (
        <div
          className="fixed inset-0 z-[120] bg-black/95 backdrop-blur-xl flex flex-col items-center justify-between p-4 sm:p-6 animate-in fade-in duration-200 select-none"
          onClick={() => setIsFullscreenImage(false)}
        >
          {/* Header */}
          <div className="w-full max-w-4xl flex items-center justify-between text-white pt-2 pb-2">
            <div className="min-w-0 pr-4">
              <h4 className="text-base sm:text-lg font-black truncate text-white drop-shadow">
                {product.name}
              </h4>
              <p className="text-xs sm:text-sm font-bold text-teal-400">
                {formatKip(product.price)} · ຮູບທີ {currentImageIndex + 1}/{images.length}
              </p>
            </div>
            <button
              type="button"
              onClick={() => setIsFullscreenImage(false)}
              className="p-3 rounded-full bg-white/20 hover:bg-white/30 text-white backdrop-blur-md active:scale-90 transition-all cursor-pointer shadow-lg shrink-0"
              title="ປິດ"
            >
              <X className="w-6 h-6 stroke-[2.5]" />
            </button>
          </div>

          {/* Centered Image with Left/Right Arrows */}
          <div
            className="flex-1 w-full max-w-4xl flex items-center justify-center p-2 relative"
            onClick={(e) => e.stopPropagation()}
          >
            <img
              src={images[currentImageIndex] || product.image}
              alt={product.name}
              className="max-h-[75vh] max-w-full w-auto h-auto object-contain rounded-2xl shadow-2xl border border-white/10"
            />

            {images.length > 1 && (
              <>
                <button
                  type="button"
                  onClick={handlePrevImage}
                  className="absolute left-2 sm:left-4 top-1/2 -translate-y-1/2 w-11 h-11 rounded-full bg-black/60 hover:bg-black/90 text-white backdrop-blur-md flex items-center justify-center transition-all z-20 active:scale-90 shadow-xl"
                  title="ຮູບກ່ອນໜ້າ"
                >
                  <ChevronLeft className="w-6 h-6 stroke-[2.5]" />
                </button>
                <button
                  type="button"
                  onClick={handleNextImage}
                  className="absolute right-2 sm:right-4 top-1/2 -translate-y-1/2 w-11 h-11 rounded-full bg-black/60 hover:bg-black/90 text-white backdrop-blur-md flex items-center justify-center transition-all z-20 active:scale-90 shadow-xl"
                  title="ຮູບຖັດໄປ"
                >
                  <ChevronRight className="w-6 h-6 stroke-[2.5]" />
                </button>
              </>
            )}
          </div>

          {/* Thumbnail Strip inside Lightbox */}
          {images.length > 1 && (
            <div
              className="flex gap-2 overflow-x-auto p-2 bg-black/50 rounded-2xl backdrop-blur-md max-w-full no-scrollbar"
              onClick={(e) => e.stopPropagation()}
            >
              {images.map((img, idx) => (
                <button
                  key={idx}
                  type="button"
                  onClick={() => setCurrentImageIndex(idx)}
                  className={`w-14 h-14 rounded-xl overflow-hidden border-2 transition-all shrink-0 cursor-pointer ${
                    currentImageIndex === idx
                      ? 'border-teal-400 scale-105 shadow-md shadow-teal-500/30'
                      : 'border-transparent opacity-60 hover:opacity-100'
                  }`}
                >
                  <img src={img} alt="" className="w-full h-full object-cover" />
                </button>
              ))}
            </div>
          )}

          {/* Bottom Hint */}
          <div className="text-xs text-white/60 pb-2 text-center">
            ແຕະບ່ອນຫວ່າງ ຫຼື ກົດປຸ່ມ ✕ ເພື່ອປິດ
          </div>
        </div>
      )}
    </div>
  );
}
