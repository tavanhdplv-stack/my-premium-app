'use client';

import React, { useState } from 'react';
import {
  X,
  Trash2,
  Heart,
  ShoppingCart,
  ShoppingBag,
  ExternalLink,
  ChevronRight,
  Sparkles,
  Plus,
  Minus,
  Zap,
  Check,
  AlertCircle,
} from 'lucide-react';
import { StorefrontProduct } from '../types';
import { formatKip, getProductVariantStock } from '../storeData';

interface FavoritesDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  favorites: string[];
  products: StorefrontProduct[];
  onSelectProduct: (product: StorefrontProduct) => void;
  onAddToCart: (
    product: StorefrontProduct,
    quantity: number,
    selectedSize?: string,
    selectedColor?: string
  ) => void;
  onBuyNow?: (
    product: StorefrontProduct,
    quantity: number,
    selectedSize?: string,
    selectedColor?: string
  ) => void;
  onProceedToCheckout?: () => void;
  onRemoveFavorite: (productId: string) => void;
  onClearAllFavorites: () => void;
  onOpenCart?: () => void;
  cartCount?: number;
}

export default function FavoritesDrawer({
  isOpen,
  onClose,
  favorites,
  products,
  onSelectProduct,
  onAddToCart,
  onBuyNow,
  onProceedToCheckout,
  onRemoveFavorite,
  onClearAllFavorites,
  onOpenCart,
  cartCount = 0,
}: FavoritesDrawerProps) {
  // Store user-selected size, color, and quantity for each product
  const [selections, setSelections] = useState<
    Record<string, { size?: string; color?: string; quantity: number }>
  >({});
  const [addedItemIds, setAddedItemIds] = useState<Record<string, boolean>>({});
  const [addAllSuccess, setAddAllSuccess] = useState(false);

  if (!isOpen) return null;

  // Resolve favorited products in reverse-chronological order (latest first)
  const favoritedProducts: StorefrontProduct[] = favorites
    .map((id) => products.find((p) => p.id === id))
    .filter((p): p is StorefrontProduct => Boolean(p));

  // Helper to get current selection with smart fallback to 1st variant
  const getProductSelection = (product: StorefrontProduct) => {
    const current = selections[product.id];
    const defaultSize =
      product.sizes && product.sizes.length > 0 ? product.sizes[0] : undefined;
    const defaultColor =
      product.colors && product.colors.length > 0 ? product.colors[0] : undefined;

    return {
      size: current?.size ?? defaultSize,
      color: current?.color ?? defaultColor,
      quantity: current?.quantity ?? 1,
    };
  };

  const handleSelectSize = (productId: string, size: string) => {
    const prod = products.find((p) => p.id === productId);
    if (!prod) return;
    const current = getProductSelection(prod);
    const szStock = prod.variantStock && Object.keys(prod.variantStock).length > 0
      ? getProductVariantStock(prod, current.color, size)
      : undefined;
    if (szStock !== undefined && szStock <= 0) return;
    const safeQty = szStock !== undefined ? Math.min(current.quantity, szStock) : current.quantity;
    setSelections((prev) => ({
      ...prev,
      [productId]: { ...current, size, quantity: Math.max(1, safeQty) },
    }));
  };

  const handleSelectColor = (productId: string, color: string) => {
    const prod = products.find((p) => p.id === productId);
    if (!prod) return;
    const current = getProductSelection(prod);
    const colStock = prod.variantStock && Object.keys(prod.variantStock).length > 0
      ? getProductVariantStock(prod, color, current.size)
      : undefined;
    if (colStock !== undefined && colStock <= 0) return;
    const safeQty = colStock !== undefined ? Math.min(current.quantity, colStock) : current.quantity;
    setSelections((prev) => ({
      ...prev,
      [productId]: { ...current, color, quantity: Math.max(1, safeQty) },
    }));
  };

  const handleQuantityChange = (productId: string, delta: number) => {
    const prod = products.find((p) => p.id === productId);
    if (!prod) return;
    const current = getProductSelection(prod);
    const maxStock = getProductVariantStock(prod, current.color, current.size);
    const newQty = Math.max(1, Math.min(maxStock, current.quantity + delta));
    setSelections((prev) => ({
      ...prev,
      [productId]: { ...current, quantity: newQty },
    }));
  };

  // Quick Add single item to cart with selected variants
  const handleSingleAddToCart = (product: StorefrontProduct, e?: React.MouseEvent) => {
    if (e) e.stopPropagation();
    if (!product.inStock) return;
    const sel = getProductSelection(product);
    onAddToCart(product, sel.quantity, sel.size, sel.color);
    setAddedItemIds((prev) => ({ ...prev, [product.id]: true }));
    setTimeout(() => {
      setAddedItemIds((prev) => ({ ...prev, [product.id]: false }));
    }, 1800);
  };

  // Buy Now single item directly to checkout
  const handleSingleBuyNow = (product: StorefrontProduct, e?: React.MouseEvent) => {
    if (e) e.stopPropagation();
    if (!product.inStock) return;
    const sel = getProductSelection(product);
    onClose();
    if (onBuyNow) {
      onBuyNow(product, sel.quantity, sel.size, sel.color);
    } else {
      onAddToCart(product, sel.quantity, sel.size, sel.color);
      if (onProceedToCheckout) {
        onProceedToCheckout();
      }
    }
  };

  // Add all favorited items to cart with their selected or default variants
  const handleAddAllToCart = () => {
    let count = 0;
    favoritedProducts.forEach((product) => {
      if (product.inStock) {
        const sel = getProductSelection(product);
        onAddToCart(product, sel.quantity, sel.size, sel.color);
        count++;
      }
    });

    if (count > 0) {
      setAddAllSuccess(true);
      setTimeout(() => {
        setAddAllSuccess(false);
        if (onOpenCart) {
          onClose();
          onOpenCart();
        }
      }, 700);
    }
  };

  // Order all items directly to checkout
  const handleOrderAllNow = () => {
    let count = 0;
    favoritedProducts.forEach((product) => {
      if (product.inStock) {
        const sel = getProductSelection(product);
        onAddToCart(product, sel.quantity, sel.size, sel.color);
        count++;
      }
    });

    if (count > 0) {
      onClose();
      if (onProceedToCheckout) {
        onProceedToCheckout();
      } else if (onOpenCart) {
        onOpenCart();
      }
    }
  };

  // Total estimated price of favorited items
  const totalEstimatedPrice = favoritedProducts.reduce((sum, product) => {
    if (!product.inStock) return sum;
    const sel = getProductSelection(product);
    return sum + product.price * sel.quantity;
  }, 0);

  return (
    <div className="fixed inset-0 z-50 overflow-hidden font-lao">
      {/* Backdrop */}
      <div
        className="fixed inset-0 bg-black/60 backdrop-blur-sm transition-opacity animate-in fade-in duration-200"
        onClick={onClose}
      />

      {/* Slide-in Drawer Container */}
      <div className="fixed inset-y-0 right-0 w-full sm:max-w-md bg-white dark:bg-slate-900 shadow-2xl sm:border-l border-slate-200 dark:border-slate-800 flex flex-col z-50 animate-in slide-in-from-right duration-300">
        {/* Header */}
        <div className="p-3.5 sm:p-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2 bg-slate-50/90 dark:bg-slate-800/80 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0 flex-1">
            <div className="w-10 h-10 rounded-2xl bg-rose-500/15 dark:bg-rose-400/20 text-rose-500 flex items-center justify-center shrink-0 shadow-xs ring-1 ring-rose-400/30">
              <Heart className="w-5 h-5 fill-rose-500 text-rose-500 stroke-[2]" />
            </div>
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-1.5">
                <h2 className="text-base sm:text-lg font-black text-slate-900 dark:text-white leading-tight truncate">
                  ສິນຄ້າທີ່ຖືກໃຈ
                </h2>
                <span className="px-2 py-0.5 rounded-full text-[10px] font-black bg-rose-100 text-rose-700 dark:bg-rose-950/60 dark:text-rose-300 border border-rose-300 dark:border-rose-800/60">
                  Wishlist
                </span>
              </div>
              <span className="text-[11px] sm:text-xs font-bold text-slate-500 dark:text-slate-400">
                ທັງໝົດ {favoritedProducts.length} ລາຍການ
              </span>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            {favoritedProducts.length > 0 && (
              <button
                type="button"
                onClick={onClearAllFavorites}
                className="text-[11px] sm:text-xs font-black text-rose-500 hover:text-rose-600 px-2.5 py-1.5 rounded-xl bg-rose-50 dark:bg-rose-950/40 hover:bg-rose-100 dark:hover:bg-rose-900/40 transition-all active:scale-95 cursor-pointer flex items-center gap-1 shadow-2xs border border-rose-200/60 dark:border-rose-900/40"
                title="ລ້າງລາຍການທີ່ຖືກໃຈທັງໝົດ"
              >
                <Trash2 className="w-3.5 h-3.5 stroke-[2.3]" />
                <span className="hidden sm:inline">ລ້າງທັງໝົດ</span>
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="w-9 h-9 sm:w-10 sm:h-10 rounded-xl text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-white bg-slate-200/60 dark:bg-slate-700/60 hover:bg-slate-200 dark:hover:bg-slate-700 flex items-center justify-center transition-all active:scale-90 cursor-pointer shadow-xs"
              title="ປິດ"
            >
              <X className="w-5 h-5 stroke-[2.5]" />
            </button>
          </div>
        </div>

        {/* Content List */}
        <div className="flex-1 overflow-y-auto p-3 sm:p-4 space-y-3">
          {favoritedProducts.length === 0 ? (
            <div className="h-full flex flex-col items-center justify-center text-center p-6 space-y-3">
              <div className="w-16 h-16 rounded-3xl bg-rose-50 dark:bg-rose-950/30 border border-rose-200/60 dark:border-rose-900/40 flex items-center justify-center text-rose-400 shadow-inner">
                <Heart className="w-8 h-8 fill-rose-200 dark:fill-rose-900 text-rose-400 stroke-[1.8]" />
              </div>
              <h3 className="text-base font-black text-slate-800 dark:text-slate-200">
                ຍັງບໍ່ມີສິນຄ້າທີ່ຖືກໃຈເທື່ອ
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 max-w-xs font-medium leading-relaxed">
                ກົດຮູບຫົວໃຈ <span className="text-rose-500 font-bold">❤️</span> ຢູ່ສິນຄ້າທີ່ທ່ານມັກ ເພື່ອບັນທຶກໄວ້ເບິ່ງ ຫຼື ສັ່ງຊື້ພາຍຫຼັງໄດ້ງ່າຍໆ!
              </p>
              <button
                type="button"
                onClick={onClose}
                className="mt-3 px-5 py-2.5 rounded-xl bg-gradient-to-r from-teal-500 to-emerald-600 hover:from-teal-600 hover:to-emerald-700 text-white text-xs sm:text-sm font-black shadow-md shadow-teal-500/25 transition-all cursor-pointer active:scale-95"
              >
                ເລືອກເບິ່ງສິນຄ້າ
              </button>
            </div>
          ) : (
            favoritedProducts.map((product) => {
              const hasDiscount =
                product.originalPrice && product.originalPrice > product.price;
              const discountPercent = hasDiscount
                ? Math.round(
                    ((product.originalPrice! - product.price) /
                      product.originalPrice!) *
                      100
                  )
                : 0;
              const hasSizes = Boolean(product.sizes && product.sizes.length > 0);
              const hasColors = Boolean(product.colors && product.colors.length > 0);
              const sel = getProductSelection(product);
              const isAdded = addedItemIds[product.id];
              const itemSubtotal = product.price * sel.quantity;

              return (
                <div
                  key={product.id}
                  className="p-3 sm:p-3.5 bg-slate-50 dark:bg-slate-800/80 rounded-2xl border border-slate-200 dark:border-slate-700/80 shadow-2xs hover:border-teal-500/40 transition-all flex flex-col gap-2.5 group"
                >
                  {/* Top Row: Thumbnail + Info */}
                  <div className="flex gap-3">
                    {/* Thumbnail (Click to view full detail) */}
                    <div
                      onClick={() => onSelectProduct(product)}
                      className="relative w-20 h-20 sm:w-22 sm:h-22 rounded-xl overflow-hidden shrink-0 bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 shadow-2xs cursor-pointer"
                      title="ກົດເພື່ອເບິ່ງລາຍລະອຽດສິນຄ້າ"
                    >
                      <img
                        src={(sel.color && product.colorImages?.[sel.color]) || product.image}
                        alt={product.name}
                        className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                      />
                      {hasDiscount && (
                        <span className="absolute top-1 left-1 px-1.5 py-0.5 rounded-md text-[9px] font-black bg-rose-500 text-white shadow-xs">
                          -{discountPercent}%
                        </span>
                      )}
                      {!product.inStock && (
                        <div className="absolute inset-0 bg-black/60 backdrop-blur-[1px] flex items-center justify-center p-1 text-center">
                          <span className="text-[10px] font-black text-rose-300 leading-tight">
                            ໝົດສະຕັອກ
                          </span>
                        </div>
                      )}
                    </div>

                    {/* Details */}
                    <div className="flex-1 min-w-0 flex flex-col justify-between">
                      <div>
                        <div className="flex items-start justify-between gap-1.5">
                          <span className="text-[10px] font-bold text-teal-600 dark:text-teal-400 uppercase truncate">
                            {product.category}
                          </span>
                          {/* Remove / Delete Button */}
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              onRemoveFavorite(product.id);
                            }}
                            className="w-7 h-7 rounded-lg text-rose-500 hover:text-white hover:bg-rose-500 bg-rose-50 dark:bg-rose-950/40 border border-rose-200/50 dark:border-rose-900/40 flex items-center justify-center transition-all active:scale-90 cursor-pointer shrink-0 shadow-2xs"
                            title="ລຶບອອກຈາກລາຍການຖືກໃຈ"
                            aria-label="ລຶບອອກຈາກລາຍການຖືກໃຈ"
                          >
                            <Trash2 className="w-3.5 h-3.5 stroke-[2.2]" />
                          </button>
                        </div>

                        <h4
                          onClick={() => onSelectProduct(product)}
                          className="text-xs sm:text-sm font-bold text-slate-900 dark:text-white line-clamp-2 leading-snug hover:text-teal-600 dark:hover:text-teal-400 transition-colors mt-0.5 cursor-pointer"
                          title="ກົດເພື່ອເບິ່ງລາຍລະອຽດ"
                        >
                          {product.name}
                        </h4>
                      </div>

                      <div className="flex items-baseline gap-2 mt-1">
                        <span className="text-xs sm:text-sm font-black text-emerald-600 dark:text-emerald-400">
                          {formatKip(product.price)}
                        </span>
                        {hasDiscount && (
                          <span className="text-[10px] text-slate-400 line-through">
                            {formatKip(product.originalPrice!)}
                          </span>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Variant Selection Section (Sizes & Colors) directly in drawer */}
                  {(hasSizes || hasColors) && (
                    <div className="pt-2 border-t border-slate-200/70 dark:border-slate-700/70 space-y-2">
                      {/* Sizes Chips */}
                      {hasSizes && (
                        <div className="space-y-1">
                          <div className="flex items-center justify-between text-[11px]">
                            <span className="font-bold text-slate-600 dark:text-slate-400">
                              ໄຊສ໌ (Size):
                            </span>
                            {sel.size && (
                              <span className="font-black text-teal-600 dark:text-teal-400 text-[10px] bg-teal-50 dark:bg-teal-950/50 px-1.5 py-0.5 rounded border border-teal-200 dark:border-teal-800">
                                {sel.size}
                              </span>
                            )}
                          </div>
                          <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar py-0.5">
                            {product.sizes!.map((sz) => {
                              const isSelected = sel.size === sz;
                              const szStock = product.variantStock && Object.keys(product.variantStock).length > 0
                                ? getProductVariantStock(product, sel.color, sz)
                                : undefined;
                              const isOutOfStock = szStock !== undefined && szStock <= 0;
                              return (
                                <button
                                  type="button"
                                  key={sz}
                                  disabled={isOutOfStock}
                                  onClick={() => handleSelectSize(product.id, sz)}
                                  className={`h-7 px-2.5 rounded-lg text-xs font-black shrink-0 transition-all active:scale-95 border flex items-center gap-1 ${
                                    isOutOfStock
                                      ? 'opacity-40 bg-slate-100 dark:bg-slate-800 text-slate-400 border-slate-200 dark:border-slate-700 line-through cursor-not-allowed'
                                      : isSelected
                                      ? 'bg-gradient-to-r from-teal-500 to-emerald-600 text-white border-teal-500 shadow-xs ring-2 ring-teal-500/20 cursor-pointer'
                                      : 'bg-white dark:bg-slate-700/80 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-600 hover:border-teal-400 cursor-pointer'
                                  }`}
                                >
                                  <span>{sz}</span>
                                  {szStock !== undefined && (
                                    <span className="text-[10px] ml-0.5 opacity-80">
                                      ({isOutOfStock ? 'ໝົດ' : szStock})
                                    </span>
                                  )}
                                </button>
                              );
                            })}
                          </div>
                        </div>
                      )}

                      {/* Colors Chips */}
                      {hasColors && (
                        <div className="space-y-1">
                          <div className="flex items-center justify-between text-[11px]">
                            <span className="font-bold text-slate-600 dark:text-slate-400">
                              ສີ (Color):
                            </span>
                            {sel.color && (
                              <span className="font-black text-teal-600 dark:text-teal-400 text-[10px] bg-teal-50 dark:bg-teal-950/50 px-1.5 py-0.5 rounded border border-teal-200 dark:border-teal-800 truncate max-w-[150px]">
                                {sel.color}
                              </span>
                            )}
                          </div>
                          <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar py-0.5">
                            {product.colors!.map((col) => {
                              const isSelected = sel.color === col;
                              const colStock = product.variantStock && Object.keys(product.variantStock).length > 0
                                ? getProductVariantStock(product, col, sel.size)
                                : undefined;
                              const isOutOfStock = colStock !== undefined && colStock <= 0;
                              return (
                                <button
                                  type="button"
                                  key={col}
                                  disabled={isOutOfStock}
                                  onClick={() => handleSelectColor(product.id, col)}
                                  className={`h-7 px-2 rounded-lg text-xs font-bold shrink-0 transition-all active:scale-95 border flex items-center gap-1 ${
                                    isOutOfStock
                                      ? 'opacity-40 bg-slate-100 dark:bg-slate-800 text-slate-400 border-slate-200 dark:border-slate-700 line-through cursor-not-allowed'
                                      : isSelected
                                      ? 'bg-gradient-to-r from-teal-500 to-emerald-600 text-white border-teal-500 shadow-xs ring-2 ring-teal-500/20 cursor-pointer'
                                      : 'bg-white dark:bg-slate-700/80 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-600 hover:border-teal-400 cursor-pointer'
                                  }`}
                                >
                                  {product.colorImages?.[col] && (
                                    <img
                                      src={product.colorImages[col]}
                                      alt={col}
                                      className="w-4 h-4 rounded object-cover border border-black/10 shrink-0"
                                    />
                                  )}
                                  {isSelected && !product.colorImages?.[col] && <Check className="w-3 h-3 stroke-[3]" />}
                                  <span>{col}</span>
                                  {colStock !== undefined && (
                                    <span className="text-[10px] ml-0.5 opacity-80">
                                      ({isOutOfStock ? 'ໝົດ' : colStock})
                                    </span>
                                  )}
                                </button>
                              );
                            })}
                          </div>
                        </div>
                      )}
                    </div>
                  )}

                  {/* Actions Row: Quantity Stepper + Add to Cart + Buy Now */}
                  <div className="pt-2 border-t border-slate-200/70 dark:border-slate-700/70 flex items-center justify-between gap-2">
                    {/* Quantity Stepper */}
                    <div className="flex items-center border border-slate-200 dark:border-slate-700 rounded-xl bg-white dark:bg-slate-900 shadow-2xs h-8 shrink-0">
                      <button
                        type="button"
                        onClick={() => handleQuantityChange(product.id, -1)}
                        disabled={sel.quantity <= 1 || !product.inStock}
                        className="w-7 h-full flex items-center justify-center text-slate-600 hover:text-slate-900 dark:text-slate-300 disabled:opacity-30 active:scale-90 cursor-pointer"
                        title="ຫຼຸດຈຳນວນ"
                      >
                        <Minus className="w-3 h-3 stroke-[2.5]" />
                      </button>
                      <span className="px-2 text-xs font-black text-slate-900 dark:text-white min-w-[1.75rem] text-center font-mono">
                        {sel.quantity}
                      </span>
                      <button
                        type="button"
                        onClick={() => handleQuantityChange(product.id, 1)}
                        disabled={!product.inStock}
                        className="w-7 h-full flex items-center justify-center text-slate-600 hover:text-slate-900 dark:text-slate-300 disabled:opacity-30 active:scale-90 cursor-pointer"
                        title="ເພີ່ມຈຳນວນ"
                      >
                        <Plus className="w-3 h-3 stroke-[2.5]" />
                      </button>
                    </div>

                    {/* Dual Action Buttons: Add to Cart & Buy Now */}
                    <div className="flex items-center gap-1.5 flex-1 justify-end min-w-0">
                      {/* Add to Cart Button */}
                      <button
                        type="button"
                        disabled={!product.inStock}
                        onClick={(e) => handleSingleAddToCart(product, e)}
                        className={`h-8 px-2.5 sm:px-3 rounded-xl text-xs font-black flex items-center justify-center gap-1 transition-all active:scale-95 cursor-pointer shadow-xs disabled:opacity-40 disabled:pointer-events-none ${
                          isAdded
                            ? 'bg-emerald-600 text-white shadow-emerald-500/20'
                            : 'bg-emerald-50 hover:bg-emerald-100 text-emerald-700 dark:bg-emerald-950/50 dark:hover:bg-emerald-900/50 dark:text-emerald-300 border border-emerald-300 dark:border-emerald-700'
                        }`}
                        title="ເພີ່ມສິນຄ້ານີ້ໃສ່ກະຕ່າ"
                      >
                        {isAdded ? (
                          <>
                            <Check className="w-3.5 h-3.5 stroke-[3]" />
                            <span>ເພີ່ມແລ້ວ!</span>
                          </>
                        ) : (
                          <>
                            <ShoppingCart className="w-3.5 h-3.5 stroke-[2.4]" />
                            <span>ໃສ່ກະຕ່າ</span>
                          </>
                        )}
                      </button>

                      {/* Buy Now Button */}
                      <button
                        type="button"
                        disabled={!product.inStock}
                        onClick={(e) => handleSingleBuyNow(product, e)}
                        className="h-8 px-2.5 sm:px-3 rounded-xl text-xs font-black flex items-center justify-center gap-1 bg-gradient-to-r from-amber-500 via-orange-500 to-rose-500 hover:from-amber-600 hover:to-rose-600 text-white shadow-xs shadow-orange-500/25 transition-all active:scale-95 cursor-pointer disabled:opacity-40 disabled:pointer-events-none"
                        title="ສັ່ງຊື້ສິນຄ້ານີ້ທັນທີ"
                      >
                        <Zap className="w-3.5 h-3.5 fill-current stroke-[2.4]" />
                        <span>ສັ່ງຊື້ເລີຍ</span>
                      </button>
                    </div>
                  </div>
                </div>
              );
            })
          )}
        </div>

        {/* Footer (Actions) */}
        {favoritedProducts.length > 0 && (
          <div className="p-3 sm:p-4 border-t border-slate-200 dark:border-slate-800 bg-slate-50/95 dark:bg-slate-800/95 space-y-2.5 shrink-0">
            {/* Total Estimated Row */}
            <div className="flex items-center justify-between text-xs font-bold px-1 text-slate-600 dark:text-slate-300">
              <span>ຍອດລວມປະມານ ({favoritedProducts.length} ລາຍການ):</span>
              <span className="text-sm font-black text-emerald-600 dark:text-emerald-400">
                {formatKip(totalEstimatedPrice)}
              </span>
            </div>

            {/* Main Action Buttons */}
            <div className="grid grid-cols-2 gap-2">
              {/* Add All to Cart */}
              <button
                type="button"
                onClick={handleAddAllToCart}
                className={`h-11 rounded-xl font-black text-xs sm:text-sm shadow-md flex items-center justify-center gap-1.5 transition-all active:scale-98 cursor-pointer ${
                  addAllSuccess
                    ? 'bg-emerald-600 text-white shadow-emerald-500/30'
                    : 'bg-gradient-to-r from-teal-500 via-emerald-500 to-teal-600 hover:from-teal-600 hover:to-emerald-700 text-white shadow-teal-500/25'
                }`}
              >
                {addAllSuccess ? (
                  <>
                    <Check className="w-4 h-4 stroke-[3]" />
                    <span>ເພີ່ມທັງໝົດແລ້ວ!</span>
                  </>
                ) : (
                  <>
                    <ShoppingCart className="w-4 h-4 stroke-[2.4]" />
                    <span>ເພີ່ມທັງໝົດໃສ່ກະຕ່າ</span>
                  </>
                )}
              </button>

              {/* Order All Now */}
              <button
                type="button"
                onClick={handleOrderAllNow}
                className="h-11 rounded-xl bg-gradient-to-r from-amber-500 via-orange-500 to-rose-500 hover:from-amber-600 hover:to-rose-600 text-white font-black text-xs sm:text-sm shadow-md shadow-orange-500/25 flex items-center justify-center gap-1.5 transition-all active:scale-98 cursor-pointer"
              >
                <Zap className="w-4 h-4 fill-current stroke-[2.4]" />
                <span>ສັ່ງຊື້ທັງໝົດເລີຍ</span>
              </button>
            </div>

            {/* Bottom Links: Cart and Continue Shopping */}
            <div className="flex items-center justify-between pt-1 text-xs">
              {onOpenCart && (
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onOpenCart();
                  }}
                  className="px-3 py-1.5 rounded-xl bg-slate-200/80 dark:bg-slate-700/80 hover:bg-slate-300 dark:hover:bg-slate-600 text-slate-800 dark:text-slate-100 font-bold flex items-center gap-1.5 transition-all active:scale-95 cursor-pointer"
                >
                  <ShoppingCart className="w-3.5 h-3.5" />
                  <span>ເບິ່ງກະຕ່າ {cartCount > 0 && `(${cartCount})`}</span>
                  <ChevronRight className="w-3.5 h-3.5" />
                </button>
              )}

              <button
                type="button"
                onClick={onClose}
                className="py-1.5 text-xs font-bold text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200 transition-colors cursor-pointer ml-auto"
              >
                ເລືອກຊື້ສິນຄ້າຕໍ່
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
