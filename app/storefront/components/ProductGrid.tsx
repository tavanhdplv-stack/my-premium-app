'use client';

import React from 'react';
import { Plus, Star, ShoppingBag, Eye, Flame, Camera, Heart } from 'lucide-react';
import { StorefrontProduct } from '../types';
import { formatKip } from '../storeData';

interface ProductGridProps {
  stockLabels?: Map<string, string>;
  products: StorefrontProduct[];
  onSelectProduct: (product: StorefrontProduct) => void;
  onQuickAddToCart: (product: StorefrontProduct, e: React.MouseEvent) => void;
  favorites?: string[];
  onToggleFavorite?: (product: StorefrontProduct, e: React.MouseEvent) => void;
  emptyMessage?: string;
  onResetCategory?: () => void;
}

export default function ProductGrid({
  products,
  stockLabels,
  onSelectProduct,
  onQuickAddToCart,
  favorites = [],
  onToggleFavorite,
  emptyMessage,
  onResetCategory,
}: ProductGridProps) {
  if (products.length === 0) {
    return (
      <div className="text-center py-16 px-4 bg-white dark:bg-slate-800/50 rounded-3xl border border-dashed border-slate-300 dark:border-slate-700">
        <div className="w-16 h-16 mx-auto mb-4 rounded-full bg-slate-100 dark:bg-slate-700 flex items-center justify-center text-slate-400">
          <ShoppingBag className="w-8 h-8" />
        </div>
        <h3 className="text-lg font-bold text-slate-800 dark:text-slate-200">
          {emptyMessage || 'ບໍ່ພົບລາຍການສິນຄ້າ'}
        </h3>
        <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
          ລອງຄົ້ນຫາດ້ວຍຄຳສັບອື່ນ ຫຼື ເລືອກໝວດໝູ່ "ທັງໝົດ"
        </p>
        {onResetCategory && (
          <button
            type="button"
            onClick={onResetCategory}
            className="mt-4 px-4 py-2 rounded-xl bg-teal-600 hover:bg-teal-700 text-white text-xs sm:text-sm font-bold shadow-md transition-all active:scale-95 cursor-pointer"
          >
            ເບິ່ງສິນຄ້າທັງໝົດ
          </button>
        )}
      </div>
    );
  }

  return (
    <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3 sm:gap-6">
      {products.map((product, productIdx) => {
        const hasDiscount = product.originalPrice && product.originalPrice > product.price;
        const discountPercent = hasDiscount
          ? Math.round(((product.originalPrice! - product.price) / product.originalPrice!) * 100)
          : 0;
        const isFav = favorites.includes(product.id);

        return (
          <div
            key={product.id}
            onClick={() => onSelectProduct(product)}
            className="cv-grid-card group relative flex flex-col bg-white dark:bg-slate-800/95 rounded-2xl sm:rounded-3xl border border-slate-200/80 dark:border-slate-800 overflow-hidden shadow-xs hover:shadow-lg hover:-translate-y-0.5 transition-all duration-300 cursor-pointer"
          >
            {/* Image Container */}
            <div className="relative aspect-square w-full bg-slate-100 dark:bg-slate-700/50 overflow-hidden">
              <img
                src={product.image}
                alt={product.name}
                className="w-full h-full object-cover object-center group-hover:scale-105 transition-transform duration-500"
                loading={productIdx < 4 ? 'eager' : 'lazy'}
                fetchPriority={productIdx < 4 ? 'high' : undefined}
                decoding="async"
                onError={(e) => {
                  (e.target as HTMLImageElement).src =
                    'https://images.unsplash.com/photo-1560393464-5c69a73c5770?auto=format&fit=crop&w=600&q=80';
                }}
              />

              {/* Badges Overlay */}
              <div className="absolute top-2 left-2 flex flex-col gap-1 items-start z-10 pointer-events-none">
                {stockLabels?.has(product.id) && (
                  <span className="rounded-full bg-slate-900/85 px-2.5 py-1 text-xs font-bold text-white">
                    {stockLabels.get(product.id)}
                  </span>
                )}
                {product.isNew && (
                  <span className="px-2 py-0.5 rounded-full text-[10px] sm:text-xs font-black bg-emerald-500 text-white shadow-xs">
                    ໃໝ່
                  </span>
                )}
                {hasDiscount && (
                  <span className="px-2 py-0.5 rounded-full text-[10px] sm:text-xs font-black bg-rose-500 text-white shadow-xs">
                    -{discountPercent}%
                  </span>
                )}
                {product.isFeatured && (
                  <span className="px-2 py-0.5 rounded-full text-[10px] sm:text-xs font-black bg-gradient-to-r from-amber-500 to-orange-500 text-white shadow-xs flex items-center gap-0.5">
                    <Flame className="w-2.5 h-2.5 fill-white" /> ແນະນຳ
                  </span>
                )}
              </div>

              {/* Favorite Heart Button (Top Right) */}
              {onToggleFavorite && (
                <button
                  type="button"
                  onClick={(e) => onToggleFavorite(product, e)}
                  className={`absolute top-2 right-2 z-20 w-8 h-8 rounded-full flex items-center justify-center transition-all active:scale-75 shadow-md cursor-pointer ${
                    isFav
                      ? 'bg-rose-500 text-white shadow-rose-500/30'
                      : 'bg-white/90 dark:bg-slate-900/80 hover:bg-white text-slate-600 dark:text-slate-300 hover:text-rose-500 backdrop-blur-md'
                  }`}
                  title={isFav ? 'ຍົກເລີກການຖືກໃຈ' : 'ຖືກໃຈສິນຄ້ານີ້'}
                >
                  <Heart
                    className={`w-4 h-4 stroke-[2.2] transition-transform ${
                      isFav ? 'fill-current scale-110' : ''
                    }`}
                  />
                </button>
              )}

              {/* Multi-Image Indicator Badge (Bottom Left/Right) */}
              {product.images && product.images.length > 1 && (
                <div className="absolute bottom-2 left-2 z-10 px-1.5 py-0.5 rounded-full bg-black/60 backdrop-blur-xs text-white text-[9px] font-bold flex items-center gap-1 shadow-xs border border-white/20 pointer-events-none">
                  <Camera className="w-2.5 h-2.5 text-teal-300" />
                  <span>{product.images.length}</span>
                </div>
              )}

              {/* Quick View Hover Icon (Desktop) */}
              <div className="absolute inset-0 bg-black/30 opacity-0 group-hover:opacity-100 transition-opacity hidden sm:flex items-center justify-center pointer-events-none">
                <span className="px-3 py-1.5 rounded-full bg-white/95 text-slate-900 text-xs font-black flex items-center gap-1 shadow-md">
                  <Eye className="w-3.5 h-3.5" /> ເບິ່ງລາຍລະອຽດ
                </span>
              </div>
            </div>

            {/* Product Info */}
            <div className="p-2.5 sm:p-3.5 flex flex-col flex-1 justify-between gap-1.5">
              <div>
                <span className="text-[10px] sm:text-xs text-teal-600 dark:text-teal-400 font-bold tracking-wide uppercase">
                  {product.category}
                </span>

                <h3 className="text-xs sm:text-sm font-bold text-slate-900 dark:text-white line-clamp-2 mt-0.5 leading-snug group-hover:text-teal-600 dark:group-hover:text-teal-400 transition-colors min-h-[2rem]">
                  {product.name}
                </h3>

                {/* Rating & Sold count */}
                <div className="flex items-center gap-1.5 mt-0.5 text-[10px] sm:text-[11px] text-slate-500 dark:text-slate-400 font-medium">
                  {product.rating && (
                    <span className="flex items-center gap-0.5 text-amber-500 font-bold">
                      <Star className="w-3 h-3 fill-amber-400 text-amber-400" />
                      {product.rating}
                    </span>
                  )}
                  {product.soldCount ? (
                    <span>ຂາຍແລ້ວ {product.soldCount} ຊິ້ນ</span>
                  ) : null}
                </div>
              </div>

              {/* Price & Add to Cart button */}
              <div className="pt-2 border-t border-slate-100 dark:border-slate-700/60 flex items-center justify-between gap-1.5">
                <div className="min-w-0 flex-1">
                  <div className="text-xs sm:text-sm md:text-base font-black text-emerald-600 dark:text-emerald-400 tracking-tight leading-tight whitespace-nowrap">
                    {formatKip(product.price)}
                  </div>
                  {hasDiscount && (
                    <div className="text-[10px] sm:text-xs text-slate-400 line-through leading-tight mt-0.5 whitespace-nowrap">
                      {formatKip(product.originalPrice!)}
                    </div>
                  )}
                </div>

                {/* Sleek round quick-add button that fits perfectly without crowding the price */}
                <button
                  type="button"
                  disabled={stockLabels?.has(product.id)}
                  onClick={(e) => onQuickAddToCart(product, e)}
                  title="ເພີ່ມໃສ່ກະຕ່າ"
                  className="disabled:opacity-30 w-7 h-7 sm:w-8 sm:h-8 rounded-full bg-gradient-to-tr from-teal-500 via-emerald-500 to-teal-600 hover:from-teal-600 hover:to-emerald-700 text-white flex items-center justify-center shadow-xs active:scale-90 transition-all shrink-0 cursor-pointer ring-1 ring-teal-400/20"
                >
                  <Plus className="w-3.5 h-3.5 sm:w-4 sm:h-4 stroke-[2.8]" />
                </button>
              </div>
            </div>
          </div>
        );
      })}
    </div>
  );
}
