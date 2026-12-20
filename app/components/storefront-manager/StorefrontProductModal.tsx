'use client';

import React from 'react';
import { createPortal } from 'react-dom';
import {
  Check,
  Package,
  Plus,
  Trash2,
  Edit2,
  Upload,
  Eye,
  RefreshCw,
  X,
  Sparkles,
  CheckCircle2,
  Star,
  Flame,
  Tag,
  ChevronRight,
  ChevronLeft,
  Camera,
  Image as ImageIcon,
} from 'lucide-react';
import { ProductCategory } from '@/app/storefront/types';
import { formatKip, formatPriceInput } from '@/app/storefront/storeData';
import { deleteImageByUrl } from '@/app/lib/uploadImage';

import type { StorefrontManagerCtx } from './useStorefrontManagerState';

export function StorefrontProductModal({ ctx }: { ctx: StorefrontManagerCtx }) {
  const {
    isProductModalOpen,
    setIsProductModalOpen,
    editingProduct,
    prodName,
    setProdName,
    prodCategory,
    setProdCategory,
    prodPrice,
    setProdPrice,
    prodOriginalPrice,
    setProdOriginalPrice,
    prodStock,
    setProdStock,
    prodImage,
    setProdImage,
    prodDesc,
    setProdDesc,
    prodSizes,
    setProdSizes,
    prodColors,
    setProdColors,
    prodColorImages,
    setActivePickingColor,
    colorUploadLoading,
    prodVariantStock,
    setProdVariantStock,
    prodVariantMode,
    setProdVariantMode,
    prodRating,
    setProdRating,
    prodSoldCount,
    setProdSoldCount,
    prodIsNew,
    setProdIsNew,
    prodIsFeatured,
    setProdIsFeatured,
    prodGalleryList,
    setProdGalleryList,
    uploadingImage,
    savingProduct,
    showProdUrlInput,
    setShowProdUrlInput,
    previewActiveIndex,
    setPreviewActiveIndex,
    mounted,
    handleUploadFiles,
    handleRemoveColorImage,
    handleSaveProduct,
    allStoreCategories,
  } = ctx;

  return (
    <>
      {isProductModalOpen && (() => {
        const sellingPriceNum = Number(String(prodPrice).replace(/\D/g, '')) || 0;
        const originalPriceNum = Number(String(prodOriginalPrice).replace(/\D/g, '')) || 0;
        const hasDiscount = originalPriceNum > sellingPriceNum && sellingPriceNum > 0;
        const discountPercent = hasDiscount
          ? Math.round(((originalPriceNum - sellingPriceNum) / originalPriceNum) * 100)
          : 0;
        const discountAmount = hasDiscount ? originalPriceNum - sellingPriceNum : 0;

        const handleApplyDiscount = (pct: number) => {
          if (sellingPriceNum > 0) {
            const calculatedOrig = Math.round(sellingPriceNum / (1 - pct / 100));
            setProdOriginalPrice(formatPriceInput(calculatedOrig));
          } else if (originalPriceNum > 0) {
            const calculatedSelling = Math.round(originalPriceNum * (1 - pct / 100));
            setProdPrice(formatPriceInput(calculatedSelling));
          }
        };

        const addSizePill = (size: string) => {
          const current = prodSizes.split(',').map((s) => s.trim()).filter(Boolean);
          if (!current.includes(size)) {
            setProdSizes(current.concat(size).join(', '));
          }
        };

        const addColorPill = (color: string) => {
          const current = prodColors.split(',').map((c) => c.trim()).filter(Boolean);
          if (!current.includes(color)) {
            setProdColors(current.concat(color).join(', '));
          }
        };

        if (!mounted) return null;
        return createPortal(
          <div className="fixed inset-0 z-[90] flex items-center justify-center p-0 sm:p-4 md:p-6 bg-black/75 backdrop-blur-sm">
            <div
              className="w-full h-full sm:h-auto max-w-4xl bg-white dark:bg-slate-900 sm:rounded-[32px] shadow-2xl border-0 sm:border border-slate-200 dark:border-white/10 sm:max-h-[92vh] flex flex-col overflow-hidden animate-in fade-in zoom-in-95 duration-200"
              onClick={(e) => e.stopPropagation()}
            >
              {/* Header: Sticky on Top */}
              <div className="sticky top-0 z-30 flex items-center justify-between border-b border-slate-200/80 dark:border-white/10 px-4 sm:px-7 py-3 sm:py-4 bg-white/95 dark:bg-slate-900/95 backdrop-blur-md shrink-0">
                <div className="min-w-0 pr-2">
                  <h3 className="text-base sm:text-xl font-black text-slate-900 dark:text-white flex items-center gap-2 truncate">
                    <Sparkles className="w-5 h-5 text-teal-600 dark:text-teal-400 shrink-0" />
                    <span className="truncate">{editingProduct ? 'ແກ້ໄຂລາຍລະອຽດສິນຄ້າ' : 'ເພີ່ມສິນຄ້າໃໝ່ລົງໜ້າຮ້ານ'}</span>
                  </h3>
                  <p className="text-[11px] sm:text-xs text-slate-500 dark:text-slate-400 mt-0.5 truncate">
                    ຕັ້ງຄ່າຂໍ້ມູນສິນຄ້າ, ຮູບພາບ, ລາຄາ ແລະ ຕົວຢ່າງບັດໜ້າຮ້ານ
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setIsProductModalOpen(false)}
                  className="w-9 h-9 sm:w-10 sm:h-10 rounded-2xl text-slate-400 hover:text-slate-700 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 transition-all cursor-pointer flex items-center justify-center shrink-0 active:scale-90"
                  title="ປິດ"
                >
                  <X className="w-5 h-5 stroke-[2.5]" />
                </button>
              </div>

              {/* Form with Flex-1 Scrollable Body and Sticky Footer */}
              <form onSubmit={handleSaveProduct} className="flex-1 flex flex-col min-h-0 overflow-hidden">
                <div className="flex-1 overflow-y-auto px-3.5 sm:px-7 py-4 sm:py-6 space-y-6">
                  <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 sm:gap-6">
                    {/* Left Column: Form Fields (7 cols) */}
                    <div className="lg:col-span-7 space-y-4 sm:space-y-5">
                    {/* SECTION 1: BASIC INFO */}
                    <div className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200/70 dark:border-white/5 space-y-3">
                      <div className="text-xs font-bold text-teal-700 dark:text-teal-400 uppercase tracking-wider flex items-center gap-1.5">
                        <Package className="w-3.5 h-3.5" />
                        <span>ຂໍ້ມູນພື້ນຖານສິນຄ້າ</span>
                      </div>

                      <div>
                        <label className="text-xs font-bold text-slate-700 dark:text-slate-300 mb-1 block">
                          ຊື່ສິນຄ້າ <span className="text-rose-500">*</span>
                        </label>
                        <input
                          type="text"
                          required
                          value={prodName}
                          onChange={(e) => setProdName(e.target.value)}
                          placeholder="ເຊັ່ນ: ເສື້ອຍືດ Oversize Cotton 100%"
                          className="w-full h-11 px-4 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-sm font-bold text-slate-900 dark:text-white focus:border-teal-500 outline-none"
                        />
                      </div>

                      <div className="grid grid-cols-2 gap-3">
                        <div>
                          <label className="text-xs font-bold text-slate-700 dark:text-slate-300 mb-1 block">
                            ໝວດໝູ່
                          </label>
                          <select
                            value={prodCategory}
                            onChange={(e) => setProdCategory(e.target.value as ProductCategory)}
                            className="w-full h-11 px-3 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs sm:text-sm font-bold text-slate-900 dark:text-white outline-none cursor-pointer"
                          >
                            {allStoreCategories.map((c) => (
                              <option key={c} value={c}>
                                {c}
                              </option>
                            ))}
                          </select>
                        </div>

                        <div>
                          <label className="text-xs font-bold text-slate-700 dark:text-slate-300 mb-1 block">
                            ຈຳນວນໃນສະຕັອກ (ຊິ້ນ)
                          </label>
                          <input
                            type="number"
                            min="0"
                            value={prodStock}
                            onChange={(e) => setProdStock(e.target.value)}
                            className="w-full h-11 px-4 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-sm font-bold text-slate-900 dark:text-white outline-none font-mono"
                          />
                        </div>
                      </div>
                    </div>

                    {/* SECTION 2: PRICING & DISCOUNT */}
                    <div className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200/70 dark:border-white/5 space-y-3">
                      <div className="flex items-center justify-between">
                        <div className="text-xs font-bold text-teal-700 dark:text-teal-400 uppercase tracking-wider flex items-center gap-1.5">
                          <Tag className="w-3.5 h-3.5" />
                          <span>ລາຄາຂາຍ & ສ່ວນຫຼຸດ</span>
                        </div>
                        {hasDiscount && (
                          <span className="px-2 py-0.5 rounded-full text-[11px] font-black bg-rose-500 text-white shadow-xs">
                            -{discountPercent}%
                          </span>
                        )}
                      </div>

                      <div className="grid grid-cols-2 gap-3">
                        <div>
                          <label className="text-xs font-bold text-slate-700 dark:text-slate-300 mb-1 block">
                            ລາຄາຂາຍຈິງ (₭) <span className="text-rose-500">*</span>
                          </label>
                          <div className="relative">
                            <input
                              type="text"
                              inputMode="numeric"
                              required
                              value={prodPrice}
                              onFocus={(e) => e.target.select()}
                              onChange={(e) => setProdPrice(formatPriceInput(e.target.value))}
                              placeholder="0"
                              className="w-full h-11 px-4 pr-8 rounded-xl bg-white dark:bg-slate-900 border border-emerald-300 dark:border-emerald-800 text-base font-black text-emerald-600 dark:text-emerald-400 font-mono outline-none"
                            />
                            <span className="absolute right-3 top-1/2 -translate-y-1/2 text-xs font-bold text-emerald-500/70 pointer-events-none">
                              ₭
                            </span>
                          </div>
                        </div>

                        <div>
                          <label className="text-xs font-bold text-slate-700 dark:text-slate-300 mb-1 block">
                            ລາຄາປົກກະຕິ (ກ່ອນຫຼຸດ ₭)
                          </label>
                          <div className="relative">
                            <input
                              type="text"
                              inputMode="numeric"
                              value={prodOriginalPrice}
                              onFocus={(e) => e.target.select()}
                              onChange={(e) => setProdOriginalPrice(formatPriceInput(e.target.value))}
                              placeholder="0 (ຖ້າຫຼຸດ)"
                              className="w-full h-11 px-4 pr-8 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-sm font-bold text-slate-400 font-mono outline-none"
                            />
                            <span className="absolute right-3 top-1/2 -translate-y-1/2 text-xs font-bold text-slate-400/70 pointer-events-none">
                              ₭
                            </span>
                          </div>
                        </div>
                      </div>

                      {/* Quick Discount preset chips */}
                      <div>
                        <div className="flex items-center justify-between text-[11px] font-bold text-slate-500 mb-1.5">
                          <span>ເລືອກສ່ວນຫຼຸດສຳເລັດຮູບ:</span>
                          {hasDiscount && (
                            <button
                              type="button"
                              onClick={() => setProdOriginalPrice('')}
                              className="text-rose-500 hover:underline cursor-pointer"
                            >
                              ຍົກເລີກສ່ວນຫຼຸດ
                            </button>
                          )}
                        </div>
                        <div className="flex flex-wrap items-center gap-1.5">
                          {[10, 15, 18, 20, 25, 30, 50].map((pct) => (
                            <button
                              key={pct}
                              type="button"
                              onClick={() => handleApplyDiscount(pct)}
                              className={`px-2.5 py-1 rounded-lg text-xs font-bold border transition-all cursor-pointer ${
                                discountPercent === pct
                                  ? 'bg-rose-500 text-white border-rose-500 shadow-xs'
                                  : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:border-rose-300'
                              }`}
                            >
                              -{pct}%
                            </button>
                          ))}
                        </div>
                      </div>

                      {/* Live discount note */}
                      {hasDiscount ? (
                        <div className="p-2.5 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-300 text-xs font-bold flex items-center justify-between">
                          <span className="flex items-center gap-1.5">
                            <span className="px-2 py-0.5 rounded-md bg-rose-500 text-white font-black text-[11px]">
                              -{discountPercent}%
                            </span>
                            <span>ປະຢັດໄດ້ {formatKip(discountAmount)}</span>
                          </span>
                          <span className="text-[11px] text-rose-600 font-normal">
                            ສະແດງປ້າຍແດງຢູ່ໜ້າຮ້ານ
                          </span>
                        </div>
                      ) : (
                        <p className="text-[11px] text-slate-400">
                          💡 ຖ້າໃສ່ລາຄາປົກກະຕິສູງກວ່າລາຄາຂາຍ ລະບົບຈະຄິດໄລ່ສ່ວນຫຼຸດ ແລະ ສະແດງປ້າຍ -% ສີແດງໃຫ້ອັດຕະໂນມັດ
                        </p>
                      )}
                    </div>

                    {/* SECTION 3: SOCIAL PROOF (RATING & SOLD COUNT) */}
                    <div className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200/70 dark:border-white/5 space-y-3">
                      <div className="text-xs font-bold text-teal-700 dark:text-teal-400 uppercase tracking-wider flex items-center gap-1.5">
                        <Star className="w-3.5 h-3.5 fill-amber-400 text-amber-500" />
                        <span>ຄະແນນດາວ & ຍອດຂາຍ (Social Proof)</span>
                      </div>

                      <div className="grid grid-cols-2 gap-3">
                        {/* Rating */}
                        <div>
                          <label className="text-xs font-bold text-slate-700 dark:text-slate-300 mb-1 flex items-center gap-1">
                            <Star className="w-3.5 h-3.5 fill-amber-400 text-amber-500" />
                            <span>ຄະແນນດາວ (1.0 - 5.0)</span>
                          </label>
                          <input
                            type="number"
                            step="0.1"
                            min="1.0"
                            max="5.0"
                            value={prodRating}
                            onChange={(e) => setProdRating(e.target.value)}
                            className="w-full h-11 px-4 rounded-xl bg-white dark:bg-slate-900 border border-amber-300 dark:border-amber-800 text-sm font-black text-amber-600 dark:text-amber-400 font-mono outline-none"
                          />
                          <div className="flex items-center gap-1 mt-1.5 flex-wrap">
                            {['5.0', '4.9', '4.8', '4.7', '4.5'].map((r) => (
                              <button
                                key={r}
                                type="button"
                                onClick={() => setProdRating(r)}
                                className={`px-2 py-0.5 rounded-md text-[11px] font-bold border transition-all cursor-pointer ${
                                  prodRating === r
                                    ? 'bg-amber-400 text-slate-900 border-amber-500 font-black'
                                    : 'bg-white dark:bg-slate-900 text-slate-500 border-slate-200 dark:border-slate-700'
                                }`}
                              >
                                ★ {r}
                              </button>
                            ))}
                          </div>
                        </div>

                        {/* Sold count */}
                        <div>
                          <label className="text-xs font-bold text-slate-700 dark:text-slate-300 mb-1 block">
                            ຍອດຂາຍແລ້ວ (ຊິ້ນ)
                          </label>
                          <input
                            type="number"
                            min="0"
                            value={prodSoldCount}
                            onChange={(e) => setProdSoldCount(e.target.value)}
                            placeholder="128"
                            className="w-full h-11 px-4 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-sm font-black text-slate-900 dark:text-white font-mono outline-none"
                          />
                          <div className="flex items-center gap-1 mt-1.5 flex-wrap">
                            {['0', '50', '89', '128', '200', '350'].map((s) => (
                              <button
                                key={s}
                                type="button"
                                onClick={() => setProdSoldCount(s)}
                                className={`px-2 py-0.5 rounded-md text-[11px] font-bold border transition-all cursor-pointer ${
                                  prodSoldCount === s
                                    ? 'bg-teal-600 text-white border-teal-600'
                                    : 'bg-white dark:bg-slate-900 text-slate-500 border-slate-200 dark:border-slate-700'
                                }`}
                              >
                                {s}
                              </button>
                            ))}
                          </div>
                        </div>
                      </div>
                    </div>

                    {/* SECTION 4: BADGES (NEW & FEATURED) */}
                    <div className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200/70 dark:border-white/5 space-y-3">
                      <div className="text-xs font-bold text-teal-700 dark:text-teal-400 uppercase tracking-wider flex items-center gap-1.5">
                        <Flame className="w-3.5 h-3.5 text-amber-500" />
                        <span>ປ້າຍພິເສດສະແດງເທິງຮູບ (Badges)</span>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        {/* New Badge Toggle */}
                        <label
                          className={`p-3 rounded-xl border flex items-center justify-between cursor-pointer transition-all ${
                            prodIsNew
                              ? 'bg-emerald-50 dark:bg-emerald-950/40 border-emerald-300 dark:border-emerald-800'
                              : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700'
                          }`}
                        >
                          <div className="flex items-center gap-2">
                            <input
                              type="checkbox"
                              checked={prodIsNew}
                              onChange={(e) => setProdIsNew(e.target.checked)}
                              className="w-4 h-4 rounded text-emerald-600 cursor-pointer"
                            />
                            <span className="text-xs font-bold text-slate-800 dark:text-slate-200">
                              ປ້າຍສິນຄ້າ "ໃໝ່"
                            </span>
                          </div>
                          <span className="px-2.5 py-0.5 rounded-full text-xs font-black bg-emerald-500 text-white shadow-xs">
                            ໃໝ່
                          </span>
                        </label>

                        {/* Featured Badge Toggle */}
                        <label
                          className={`p-3 rounded-xl border flex items-center justify-between cursor-pointer transition-all ${
                            prodIsFeatured
                              ? 'bg-amber-50 dark:bg-amber-950/40 border-amber-300 dark:border-amber-800'
                              : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700'
                          }`}
                        >
                          <div className="flex items-center gap-2">
                            <input
                              type="checkbox"
                              checked={prodIsFeatured}
                              onChange={(e) => setProdIsFeatured(e.target.checked)}
                              className="w-4 h-4 rounded text-amber-600 cursor-pointer"
                            />
                            <span className="text-xs font-bold text-slate-800 dark:text-slate-200">
                              ປ້າຍ "ສິນຄ້າແນະນຳ"
                            </span>
                          </div>
                          <span className="px-2.5 py-0.5 rounded-full text-xs font-black bg-gradient-to-r from-amber-500 to-orange-500 text-white shadow-xs flex items-center gap-1">
                            <Flame className="w-3 h-3 fill-white" /> ແນະນຳ
                          </span>
                        </label>
                      </div>
                    </div>

                    {/* SECTION 5: SIZES & COLORS */}
                    <div className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200/70 dark:border-white/5 space-y-3">
                      <div className="text-xs font-bold text-teal-700 dark:text-teal-400 uppercase tracking-wider flex items-center gap-1.5">
                        <Package className="w-3.5 h-3.5" />
                        <span>ຕົວເລືອກຂະໜາດ (Sizes) & ສີ (Colors)</span>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div>
                          <label className="text-xs font-bold text-slate-700 dark:text-slate-300 mb-1 block">
                            ໄຊສ໌ (ຂັ້ນດ້ວຍຈຸດ ,)
                          </label>
                          <input
                            type="text"
                            value={prodSizes}
                            onChange={(e) => setProdSizes(e.target.value)}
                            placeholder="S, M, L, XL"
                            className="w-full h-10 px-3 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs font-bold outline-none"
                          />
                          <div className="flex flex-wrap items-center gap-1 mt-1.5">
                            {['S', 'M', 'L', 'XL', '2XL', 'Free'].map((sz) => (
                              <button
                                key={sz}
                                type="button"
                                onClick={() => addSizePill(sz)}
                                className="px-2 py-0.5 rounded-md text-[10px] font-bold bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:border-teal-500 cursor-pointer"
                              >
                                + {sz}
                              </button>
                            ))}
                          </div>
                        </div>

                        <div>
                          <label className="text-xs font-bold text-slate-700 dark:text-slate-300 mb-1 block">
                            ສີສິນຄ້າ (ຂັ້ນດ້ວຍຈຸດ ,)
                          </label>
                          <input
                            type="text"
                            value={prodColors}
                            onChange={(e) => setProdColors(e.target.value)}
                            placeholder="ຂາວ, ດຳ, ແດງ"
                            className="w-full h-10 px-3 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs font-bold outline-none"
                          />
                          <div className="flex flex-wrap items-center gap-1 mt-1.5">
                            {['ຂາວ', 'ດຳ', 'ແດງ', 'ຟ້າ', 'ຄຣີມ', 'ຂຽວ'].map((col) => (
                              <button
                                key={col}
                                type="button"
                                onClick={() => addColorPill(col)}
                                className="px-2 py-0.5 rounded-md text-[10px] font-bold bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:border-teal-500 cursor-pointer"
                              >
                                + {col}
                              </button>
                            ))}
                          </div>
                        </div>
                      </div>

                      {/* COLOR-TO-IMAGE MAPPING SECTION (ເລືອກສີແລ້ວຮູບປ່ຽນຕາມ) */}
                      {(() => {
                        const parsedColors = prodColors ? prodColors.split(',').map((c) => c.trim()).filter(Boolean) : [];
                        if (parsedColors.length === 0) return null;
                        const mappedCount = parsedColors.filter((c) => Boolean(prodColorImages[c])).length;

                        return (
                          <div className="mt-3 pt-3 border-t border-slate-200 dark:border-slate-700/80 space-y-2.5">
                            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1.5">
                              <div>
                                <span className="text-xs font-black text-teal-800 dark:text-teal-300 flex items-center gap-1.5">
                                  <ImageIcon className="w-3.5 h-3.5 text-teal-600 dark:text-teal-400" />
                                  <span>ຮູບພາບແຍກຕາມສີ (ເລືອກສີແລ້ວຮູບສິນຄ້າປ່ຽນຕາມ)</span>
                                </span>
                                <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                                  ກົດໃສ່ສີເພື່ອເລືອກຮູບຈາກແກເລີຣີ ຫຼື ອັບໂຫລດຮູບໃໝ່ ເມື່ອລູກຄ້າກົດສີໃດຮູບຈະປ່ຽນຕາມທັນທີ
                                </p>
                              </div>
                              <span className="text-[10px] font-black px-2.5 py-0.5 rounded-full bg-teal-50 dark:bg-teal-950/50 text-teal-700 dark:text-teal-300 border border-teal-200 dark:border-teal-800 shrink-0 self-start sm:self-auto">
                                ໃສ່ຮູບແລ້ວ: {mappedCount} / {parsedColors.length} ສີ
                              </span>
                            </div>

                            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-2.5">
                              {parsedColors.map((col) => {
                                const img = prodColorImages[col];
                                const isUploading = colorUploadLoading === col;

                                return (
                                  <div
                                    key={col}
                                    className={`relative p-2 rounded-2xl border transition-all ${
                                      img
                                        ? 'bg-white dark:bg-slate-900 border-teal-400 dark:border-teal-600 shadow-xs'
                                        : 'bg-slate-50 dark:bg-slate-850/60 border-dashed border-slate-300 dark:border-slate-700 hover:border-teal-400'
                                    }`}
                                  >
                                    <div className="flex items-center justify-between mb-1.5">
                                      <div className="flex items-center gap-1.5 min-w-0">
                                        <div className="w-2.5 h-2.5 rounded-full bg-teal-500 shrink-0" />
                                        <span className="text-xs font-black text-slate-800 dark:text-white truncate">
                                          {col}
                                        </span>
                                      </div>
                                      {img && (
                                        <button
                                          type="button"
                                          onClick={() => handleRemoveColorImage(col)}
                                          className="w-5 h-5 rounded-full bg-rose-50 hover:bg-rose-100 text-rose-500 dark:bg-rose-950/40 flex items-center justify-center text-[10px] transition-colors cursor-pointer"
                                          title="ເອົາຮູບສີນີ້ອອກ"
                                        >
                                          <Trash2 className="w-3 h-3 stroke-[2.2]" />
                                        </button>
                                      )}
                                    </div>

                                    {/* Thumbnail or Add Button */}
                                    {img ? (
                                      <div
                                        onClick={() => setActivePickingColor(col)}
                                        className="group relative aspect-square w-full rounded-xl overflow-hidden border border-slate-200 dark:border-slate-700 cursor-pointer bg-slate-100 dark:bg-slate-850"
                                      >
                                        <img
                                          src={img}
                                          alt={col}
                                          className="w-full h-full object-cover group-hover:scale-105 transition-transform"
                                        />
                                        <div className="absolute inset-0 bg-black/45 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center text-white text-[11px] font-black gap-1">
                                          <Edit2 className="w-3 h-3" />
                                          <span>ປ່ຽນຮູບ</span>
                                        </div>
                                        <span className="absolute bottom-1 right-1 px-1.5 py-0.5 rounded-md bg-teal-600 text-white text-[9px] font-black shadow-xs">
                                          ✓ ມີຮູບ
                                        </span>
                                      </div>
                                    ) : (
                                      <button
                                        type="button"
                                        onClick={() => setActivePickingColor(col)}
                                        disabled={isUploading}
                                        className="w-full aspect-square rounded-xl border border-dashed border-teal-300 dark:border-teal-700/80 bg-teal-50/50 dark:bg-teal-950/30 hover:bg-teal-100/70 dark:hover:bg-teal-900/40 flex flex-col items-center justify-center gap-1 text-teal-700 dark:text-teal-400 cursor-pointer transition-all active:scale-95 group"
                                      >
                                        {isUploading ? (
                                          <RefreshCw className="w-5 h-5 animate-spin" />
                                        ) : (
                                          <>
                                            <div className="w-7 h-7 rounded-lg bg-teal-500/15 flex items-center justify-center group-hover:scale-110 transition-transform">
                                              <Plus className="w-4 h-4 stroke-[2.5]" />
                                            </div>
                                            <span className="text-[10px] font-black">+ ເລືອກຮູບ</span>
                                          </>
                                        )}
                                      </button>
                                    )}
                                  </div>
                                );
                              })}
                            </div>
                          </div>
                        );
                      })()}

                      {/* VARIANT STOCK BREAKDOWN SECTION (Stock per Size / Color / Combination) */}
                      {(() => {
                        const parsedColors = prodColors ? prodColors.split(',').map((c) => c.trim()).filter(Boolean) : [];
                        const parsedSizes = prodSizes ? prodSizes.split(',').map((s) => s.trim()).filter(Boolean) : [];
                        const hasColors = parsedColors.length > 0;
                        const hasSizes = parsedSizes.length > 0;

                        if (!hasColors && !hasSizes) return null;

                        // Calculate total in active mode
                        let currentTotal = 0;
                        const activeMode = (hasColors && hasSizes)
                          ? prodVariantMode
                          : (hasColors ? 'color' : 'size');

                        if (activeMode === 'combo' && hasColors && hasSizes) {
                          parsedColors.forEach((c) => {
                            parsedSizes.forEach((s) => {
                              currentTotal += Number(prodVariantStock[`${c}-${s}`]) || 0;
                            });
                          });
                        } else if (activeMode === 'size' && hasSizes) {
                          parsedSizes.forEach((s) => {
                            currentTotal += Number(prodVariantStock[s]) || 0;
                          });
                        } else if (hasColors) {
                          parsedColors.forEach((c) => {
                            currentTotal += Number(prodVariantStock[c]) || 0;
                          });
                        }

                        // Helper to apply quick stock (e.g. 10 to all)
                        const handleFillAll = (qty: number) => {
                          setProdVariantStock((prev) => {
                            const updated = { ...prev };
                            if (activeMode === 'combo' && hasColors && hasSizes) {
                              parsedColors.forEach((c) => {
                                parsedSizes.forEach((s) => {
                                  updated[`${c}-${s}`] = qty;
                                });
                              });
                            } else if (activeMode === 'size' && hasSizes) {
                              parsedSizes.forEach((s) => {
                                updated[s] = qty;
                              });
                            } else if (hasColors) {
                              parsedColors.forEach((c) => {
                                updated[c] = qty;
                              });
                            }
                            // Calculate new total
                            let newTotal = 0;
                            if (activeMode === 'combo') newTotal = parsedColors.length * parsedSizes.length * qty;
                            else if (activeMode === 'size') newTotal = parsedSizes.length * qty;
                            else newTotal = parsedColors.length * qty;

                            setProdStock(String(newTotal));
                            return updated;
                          });
                        };

                        return (
                          <div className="mt-3 pt-3 border-t border-slate-200 dark:border-slate-700/80 space-y-3">
                            {/* Header & Total */}
                            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                              <div>
                                <span className="text-xs font-black text-teal-800 dark:text-teal-300 flex items-center gap-1.5">
                                  <Sparkles className="w-3.5 h-3.5 text-teal-600 dark:text-teal-400" />
                                  <span>ກຳນົດຈຳນວນສະຕັອກແຍກຕົວເລືອກ (Variant Stock)</span>
                                </span>
                                <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                                  ໃສ່ຈຳນວນສະຕັອກສິນຄ້າ (ລະບົບຈະຄຳນວນສະຕັອກລວມ ແລະ ຕັດສະຕັອກອັດຕະໂນມັດ):
                                </p>
                              </div>
                              <div className="flex items-center gap-1.5 self-start sm:self-auto shrink-0">
                                <span className="text-[11px] font-black px-2.5 py-1 rounded-full bg-teal-100 dark:bg-teal-900/50 text-teal-800 dark:text-teal-300 border border-teal-200 dark:border-teal-800">
                                  ສະຕັອກລວມ: {currentTotal} ຊິ້ນ
                                </span>
                              </div>
                            </div>

                            {/* Mode Switcher (When BOTH colors and sizes exist) */}
                            {hasColors && hasSizes && (
                              <div className="bg-slate-100 dark:bg-slate-900/70 p-1 rounded-2xl flex items-center gap-1 border border-slate-200 dark:border-slate-700">
                                <button
                                  type="button"
                                  onClick={() => {
                                    setProdVariantMode('combo');
                                    let sum = 0;
                                    parsedColors.forEach((c) => {
                                      parsedSizes.forEach((s) => {
                                        sum += Number(prodVariantStock[`${c}-${s}`]) || 0;
                                      });
                                    });
                                    setProdStock(String(sum));
                                  }}
                                  className={`flex-1 py-1.5 px-2 rounded-xl text-xs font-bold transition-all cursor-pointer flex items-center justify-center gap-1 ${
                                    prodVariantMode === 'combo'
                                      ? 'bg-white dark:bg-slate-800 text-teal-700 dark:text-teal-300 shadow-xs font-black'
                                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900'
                                  }`}
                                >
                                  <span>⚡ ແຍກ ສີ × ໄຊສ໌ (ລະອຽດ)</span>
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setProdVariantMode('size');
                                    let sum = 0;
                                    parsedSizes.forEach((s) => {
                                      sum += Number(prodVariantStock[s]) || 0;
                                    });
                                    setProdStock(String(sum));
                                  }}
                                  className={`flex-1 py-1.5 px-2 rounded-xl text-xs font-bold transition-all cursor-pointer flex items-center justify-center gap-1 ${
                                    prodVariantMode === 'size'
                                      ? 'bg-white dark:bg-slate-800 text-teal-700 dark:text-teal-300 shadow-xs font-black'
                                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900'
                                  }`}
                                >
                                  <span>📏 ແຍກຕາມໄຊສ໌</span>
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setProdVariantMode('color');
                                    let sum = 0;
                                    parsedColors.forEach((c) => {
                                      sum += Number(prodVariantStock[c]) || 0;
                                    });
                                    setProdStock(String(sum));
                                  }}
                                  className={`flex-1 py-1.5 px-2 rounded-xl text-xs font-bold transition-all cursor-pointer flex items-center justify-center gap-1 ${
                                    prodVariantMode === 'color'
                                      ? 'bg-white dark:bg-slate-800 text-teal-700 dark:text-teal-300 shadow-xs font-black'
                                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900'
                                  }`}
                                >
                                  <span>🎨 ແຍກຕາມສີ</span>
                                </button>
                              </div>
                            )}

                            {/* Quick fill buttons */}
                            <div className="flex items-center gap-1.5 text-[11px] text-slate-500 overflow-x-auto pb-0.5">
                              <span className="font-bold text-slate-400 shrink-0">ຕື່ມດ່ວນ:</span>
                              {[5, 10, 20, 50].map((q) => (
                                <button
                                  key={q}
                                  type="button"
                                  onClick={() => handleFillAll(q)}
                                  className="px-2 py-0.5 rounded-lg bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:border-teal-500 font-bold shrink-0 cursor-pointer active:scale-95"
                                >
                                  ທັງໝົດ {q} ຊິ້ນ
                                </button>
                              ))}
                              <button
                                type="button"
                                onClick={() => handleFillAll(0)}
                                className="px-2 py-0.5 rounded-lg bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-rose-600 font-bold shrink-0 cursor-pointer active:scale-95"
                              >
                                ລ້າງເປັນ 0
                              </button>
                            </div>

                            {/* MODE 1: COMBO (Color × Size Matrix) */}
                            {activeMode === 'combo' && hasColors && hasSizes && (
                              <div className="space-y-2.5">
                                {parsedColors.map((col) => {
                                  const colorSubtotal = parsedSizes.reduce(
                                    (sum, sz) => sum + (Number(prodVariantStock[`${col}-${sz}`]) || 0),
                                    0
                                  );
                                  return (
                                    <div
                                      key={col}
                                      className="p-3 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 shadow-2xs space-y-2"
                                    >
                                      <div className="flex items-center justify-between pb-1.5 border-b border-slate-100 dark:border-slate-800">
                                        <div className="flex items-center gap-2">
                                          <div className="w-2.5 h-2.5 rounded-full bg-teal-500 shrink-0" />
                                          <span className="text-xs font-black text-slate-900 dark:text-white">
                                            ສີ: {col}
                                          </span>
                                        </div>
                                        <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300">
                                          ລວມສີນີ້: {colorSubtotal} ຊິ້ນ
                                        </span>
                                      </div>
                                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                                        {parsedSizes.map((sz) => {
                                          const key = `${col}-${sz}`;
                                          const val = prodVariantStock[key] ?? '';
                                          return (
                                            <div
                                              key={key}
                                              className="flex items-center justify-between gap-1 p-2 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/80 dark:border-slate-700"
                                            >
                                              <span className="text-xs font-black text-slate-700 dark:text-slate-200">
                                                {sz}:
                                              </span>
                                              <div className="flex items-center gap-1">
                                                <input
                                                  type="number"
                                                  min="0"
                                                  value={val}
                                                  onChange={(e) => {
                                                    const num = e.target.value === '' ? 0 : Math.max(0, parseInt(e.target.value) || 0);
                                                    setProdVariantStock((prev) => {
                                                      const updated = { ...prev, [key]: num };
                                                      let total = 0;
                                                      parsedColors.forEach((c) => {
                                                        parsedSizes.forEach((s) => {
                                                          total += Number(updated[`${c}-${s}`]) || 0;
                                                        });
                                                      });
                                                      setProdStock(String(total));
                                                      return updated;
                                                    });
                                                  }}
                                                  placeholder="0"
                                                  className="w-14 h-7 text-center text-xs font-black rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-teal-700 dark:text-teal-300 outline-none focus:border-teal-500 font-mono"
                                                />
                                                <span className="text-[10px] text-slate-400">ຊິ້ນ</span>
                                              </div>
                                            </div>
                                          );
                                        })}
                                      </div>
                                    </div>
                                  );
                                })}
                              </div>
                            )}

                            {/* MODE 2: SIZE ONLY */}
                            {activeMode === 'size' && hasSizes && (
                              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                                {parsedSizes.map((sz) => {
                                  const val = prodVariantStock[sz] ?? '';
                                  return (
                                    <div
                                      key={sz}
                                      className="flex items-center justify-between gap-2 bg-white dark:bg-slate-900 px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 shadow-2xs hover:border-teal-400 transition-colors"
                                    >
                                      <div className="flex items-center gap-2 min-w-0">
                                        <div className="w-2.5 h-2.5 rounded-full bg-emerald-500 shrink-0" />
                                        <span className="text-xs font-black text-slate-800 dark:text-slate-100 truncate">
                                          ໄຊສ໌: {sz}
                                        </span>
                                      </div>
                                      <div className="flex items-center gap-1 shrink-0">
                                        <input
                                          type="number"
                                          min="0"
                                          value={val}
                                          onChange={(e) => {
                                            const num = e.target.value === '' ? 0 : Math.max(0, parseInt(e.target.value) || 0);
                                            setProdVariantStock((prev) => {
                                              const updated = { ...prev, [sz]: num };
                                              let total = 0;
                                              parsedSizes.forEach((s) => {
                                                total += Number(updated[s]) || 0;
                                              });
                                              setProdStock(String(total));
                                              return updated;
                                            });
                                          }}
                                          placeholder="0"
                                          className="w-16 h-8 text-center text-xs font-black rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-teal-700 dark:text-teal-300 outline-none focus:border-teal-500 font-mono"
                                        />
                                        <span className="text-xs font-bold text-slate-500 dark:text-slate-400">ຊິ້ນ</span>
                                      </div>
                                    </div>
                                  );
                                })}
                              </div>
                            )}

                            {/* MODE 3: COLOR ONLY */}
                            {activeMode === 'color' && hasColors && (
                              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                                {parsedColors.map((col) => {
                                  const val = prodVariantStock[col] ?? '';
                                  return (
                                    <div
                                      key={col}
                                      className="flex items-center justify-between gap-2.5 bg-white dark:bg-slate-900 px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 shadow-2xs hover:border-teal-400 transition-colors"
                                    >
                                      <div className="flex items-center gap-2 min-w-0">
                                        <div className="w-2.5 h-2.5 rounded-full bg-teal-500 shrink-0" />
                                        <span className="text-xs font-bold text-slate-800 dark:text-slate-100 truncate">
                                          ສີ: {col}
                                        </span>
                                      </div>
                                      <div className="flex items-center gap-1.5 shrink-0">
                                        <input
                                          type="number"
                                          min="0"
                                          value={val}
                                          onChange={(e) => {
                                            const num = e.target.value === '' ? 0 : Math.max(0, parseInt(e.target.value) || 0);
                                            setProdVariantStock((prev) => {
                                              const updated = { ...prev, [col]: num };
                                              let total = 0;
                                              parsedColors.forEach((c) => {
                                                total += Number(updated[c]) || 0;
                                              });
                                              setProdStock(String(total));
                                              return updated;
                                            });
                                          }}
                                          placeholder="0"
                                          className="w-20 h-8 px-2 text-center text-xs font-black rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-teal-700 dark:text-teal-300 outline-none focus:border-teal-500 font-mono"
                                        />
                                        <span className="text-xs font-bold text-slate-500 dark:text-slate-400">ຊິ້ນ</span>
                                      </div>
                                    </div>
                                  );
                                })}
                              </div>
                            )}
                          </div>
                        );
                      })()}
                    </div>

                    {/* SECTION 6: IMAGES & DESCRIPTION */}
                    <div className="p-4 sm:p-5 rounded-3xl bg-slate-50 dark:bg-slate-800/50 border-2 border-slate-200/80 dark:border-white/5 space-y-4">
                      <div className="text-xs font-black text-teal-700 dark:text-teal-400 uppercase tracking-wider flex items-center gap-1.5">
                        <Upload className="w-4 h-4 stroke-[2.5]" />
                        <span>ຮູບພາບ & ລາຍລະອຽດສິນຄ້າ</span>
                      </div>

                      {/* Main Product Image */}
                      <div>
                        <div className="flex items-center justify-between mb-1.5">
                          <label className="text-xs sm:text-sm font-black text-slate-800 dark:text-slate-200">
                            ຮູບພາບຫຼັກສິນຄ້າ (Cover Image 1:1) <span className="text-rose-500">*</span>
                          </label>
                          {prodImage && (
                            <span className="text-[11px] font-bold text-emerald-600 dark:text-emerald-400 flex items-center gap-1">
                              <CheckCircle2 className="w-3.5 h-3.5 stroke-[2.5]" />
                              <span>ເລືອກຮູບແລ້ວ</span>
                            </span>
                          )}
                        </div>

                        {prodImage ? (
                          <div className="relative p-3 rounded-2xl bg-white dark:bg-slate-900 border-2 border-teal-500/70 shadow-sm flex items-center gap-3.5">
                            <div className="relative w-20 h-20 sm:w-24 sm:h-24 rounded-xl overflow-hidden border border-slate-200 dark:border-slate-700 bg-slate-100 shrink-0 shadow-2xs">
                              <img
                                src={prodImage}
                                alt="Main Preview"
                                className="w-full h-full object-cover"
                              />
                              <div className="absolute top-1 left-1 px-1.5 py-0.5 rounded-md bg-teal-600 text-white text-[9px] font-black">
                                ຮູບຫຼັກ
                              </div>
                            </div>

                            <div className="flex-1 min-w-0 space-y-2">
                              <div className="min-w-0">
                                <span className="text-xs sm:text-sm font-black text-slate-800 dark:text-slate-200 block truncate">
                                  ຮູບໜ້າປົກສິນຄ້າ
                                </span>
                                <span className="text-[11px] text-slate-400 block truncate mt-0.5">
                                  ອັດຕາສ່ວນ 1:1 ມາດຕະຖານສາກົນ
                                </span>
                              </div>

                              <div className="flex items-center gap-2 flex-wrap">
                                <input
                                  type="file"
                                  accept="image/*"
                                  multiple
                                  id="prod-image-upload-change"
                                  onChange={(e) => {
                                    handleUploadFiles(e.target.files, true);
                                    e.target.value = '';
                                  }}
                                  className="hidden"
                                />
                                <label
                                  htmlFor="prod-image-upload-change"
                                  className="px-3 py-1.5 rounded-xl bg-teal-50 hover:bg-teal-100 text-teal-700 dark:bg-teal-950/60 dark:text-teal-300 border border-teal-300 dark:border-teal-700 text-xs font-bold cursor-pointer flex items-center gap-1 active:scale-95 transition-all shadow-2xs"
                                >
                                  <Upload className="w-3.5 h-3.5 stroke-[2.5]" />
                                  <span>{uploadingImage ? 'ກຳລັງອັບໂຫລດ...' : 'ປ່ຽນຮູບ / ເພີ່ມຮູບ'}</span>
                                </label>
                                <button
                                  type="button"
                                  onClick={() => {
                                    const removedMain = prodImage;
                                    if (removedMain) void deleteImageByUrl(removedMain);
                                    if (prodGalleryList.length > 0) {
                                      setProdImage(prodGalleryList[0]);
                                      setProdGalleryList((prev) => prev.slice(1));
                                    } else {
                                      setProdImage('');
                                    }
                                    setPreviewActiveIndex(0);
                                  }}
                                  className="px-3 py-1.5 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-600 dark:bg-rose-950/40 dark:text-rose-400 border border-rose-200 dark:border-rose-800 text-xs font-bold cursor-pointer flex items-center gap-1 active:scale-95 transition-all shadow-2xs"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                  <span>ລຶບ</span>
                                </button>
                              </div>
                            </div>
                          </div>
                        ) : (
                          <div className="space-y-2">
                            <input
                              type="file"
                              accept="image/*"
                              multiple
                              id="prod-image-upload"
                              onChange={(e) => {
                                handleUploadFiles(e.target.files, true);
                                e.target.value = '';
                              }}
                              className="hidden"
                            />
                            <label
                              htmlFor="prod-image-upload"
                              className="flex flex-col items-center justify-center p-6 sm:p-8 rounded-2xl border-2 border-dashed border-teal-400 dark:border-teal-600 bg-white dark:bg-slate-900/60 hover:bg-teal-50/50 dark:hover:bg-slate-800/60 cursor-pointer transition-all active:scale-[0.99] text-center shadow-xs group"
                            >
                              <div className="w-14 h-14 rounded-2xl bg-teal-500/15 text-teal-600 dark:text-teal-400 flex items-center justify-center mb-2.5 group-hover:scale-110 transition-transform shadow-xs">
                                {uploadingImage ? (
                                  <RefreshCw className="w-7 h-7 animate-spin" />
                                ) : (
                                  <Upload className="w-7 h-7 stroke-[2.3]" />
                                )}
                              </div>
                              <span className="text-sm sm:text-base font-black text-slate-900 dark:text-white">
                                {uploadingImage ? 'ກຳລັງອັບໂຫລດຮູບພາບ...' : 'ກົດເພື່ອເລືອກຮູບສິນຄ້າ (ເລືອກໄດ້ຫຼາຍຮູບພ້ອມກັນ)'}
                              </span>
                              <span className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                                ຮູບທຳອິດຈະເປັນຮູບຫຼັກ + ຮູບອື່ນໆຈະເປັນແກເລີຣີອັດຕະໂນມັດ ✨
                              </span>
                            </label>
                          </div>
                        )}

                        {/* Collapsible URL Input option */}
                        <div className="pt-2">
                          {!showProdUrlInput ? (
                            <button
                              type="button"
                              onClick={() => setShowProdUrlInput(true)}
                              className="text-xs font-bold text-teal-600 dark:text-teal-400 hover:underline flex items-center gap-1 cursor-pointer"
                            >
                              <span>+ ຫຼື ວາງລິ້ງ URL ຮູບພາບ (ຖ້າມີ)</span>
                            </button>
                          ) : (
                            <div className="p-2.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 space-y-1.5 animate-in fade-in">
                              <div className="flex items-center justify-between">
                                <span className="text-xs font-bold text-slate-700 dark:text-slate-300">
                                  ວາງລິ້ງ URL ຮູບພາບ:
                                </span>
                                <button
                                  type="button"
                                  onClick={() => setShowProdUrlInput(false)}
                                  className="text-xs text-slate-400 hover:text-rose-500 cursor-pointer font-bold"
                                >
                                  ເຊື່ອງ
                                </button>
                              </div>
                              <input
                                type="text"
                                value={prodImage}
                                onChange={(e) => setProdImage(e.target.value)}
                                placeholder="https://images.unsplash.com/photo-..."
                                className="w-full h-10 px-3 rounded-lg bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs text-slate-800 dark:text-slate-200 outline-none focus:border-teal-500 font-mono"
                              />
                            </div>
                          )}
                        </div>
                      </div>

                      {/* Multi-Image Gallery */}
                      <div className="pt-2 border-t border-slate-200/60 dark:border-slate-700/60">
                        <div className="flex items-center justify-between mb-2">
                          <div>
                            <label className="text-xs sm:text-sm font-black text-slate-800 dark:text-slate-200 block">
                              ຮູບພາບເພີ່ມເຕີມ / ແກເລີຣີ ({prodGalleryList.length} ຮູບ)
                            </label>
                            <span className="text-[11px] text-slate-400">
                              ກົດເລືອກໄດ້ຫຼາຍຮູບພ້ອມກັນ ຫຼື ກົດຮູບເພື່ອຕັ້ງເປັນຮູບຫຼັກ
                            </span>
                          </div>
                          <span className="text-[10px] font-bold text-teal-600 dark:text-teal-400">
                            ເລື່ອນເບິ່ງໄດ້
                          </span>
                        </div>

                        <div className="space-y-2.5">
                          <input
                            type="file"
                            accept="image/*"
                            multiple
                            id="prod-gallery-upload"
                            onChange={(e) => {
                              handleUploadFiles(e.target.files, false);
                              e.target.value = '';
                            }}
                            className="hidden"
                          />

                          {/* Gallery Thumbnails List + Add Card */}
                          <div className="flex gap-2.5 overflow-x-auto py-1 items-center">
                            <label
                              htmlFor="prod-gallery-upload"
                              className="w-20 h-20 sm:w-22 sm:h-22 rounded-2xl border-2 border-dashed border-teal-400 dark:border-teal-600 bg-teal-50/60 dark:bg-teal-950/30 hover:bg-teal-100 flex flex-col items-center justify-center text-teal-600 dark:text-teal-400 cursor-pointer shrink-0 transition-transform active:scale-95 shadow-2xs"
                              title="ເພີ່ມຮູບພາບແກເລີຣີ"
                            >
                              <Plus className="w-5 h-5 stroke-[2.5]" />
                              <span className="text-[10px] font-black mt-1">+ ເພີ່ມຮູບ</span>
                            </label>

                            {prodGalleryList.map((gUrl, gIdx) => {
                              const isSelectedInPreview = previewActiveIndex === gIdx + 1;
                              return (
                                <div
                                  key={gIdx}
                                  onClick={() => setPreviewActiveIndex(gIdx + 1)}
                                  className={`relative w-20 h-20 sm:w-22 sm:h-22 rounded-2xl overflow-hidden border-2 bg-slate-100 dark:bg-slate-800 shrink-0 shadow-2xs group cursor-pointer transition-all ${
                                    isSelectedInPreview
                                      ? 'border-teal-500 ring-2 ring-teal-500/30'
                                      : 'border-slate-200 dark:border-slate-700 hover:border-teal-300'
                                  }`}
                                >
                                  <img
                                    src={gUrl}
                                    alt=""
                                    className="w-full h-full object-cover"
                                  />
                                  <span className="absolute bottom-1 left-1 px-1.5 py-0.2 rounded bg-black/75 text-white text-[9px] font-mono font-bold">
                                    #{gIdx + 1}
                                  </span>

                                  {/* Action buttons overlay on hover */}
                                  <div className="absolute inset-0 bg-black/40 opacity-0 group-hover:opacity-100 transition-opacity flex flex-col justify-between p-1">
                                    <button
                                      type="button"
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        if (gUrl) void deleteImageByUrl(gUrl);
                                        setProdGalleryList((prev) => prev.filter((_, i) => i !== gIdx));
                                        if (previewActiveIndex === gIdx + 1) setPreviewActiveIndex(0);
                                      }}
                                      className="self-end w-5 h-5 rounded-full bg-rose-500 text-white flex items-center justify-center text-[10px] font-bold shadow-md hover:bg-rose-600 cursor-pointer"
                                      title="ລຶບຮູບນີ້"
                                    >
                                      ✕
                                    </button>
                                    <button
                                      type="button"
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        const oldMain = prodImage.trim();
                                        const chosen = gUrl;
                                        const remaining = prodGalleryList.filter((_, i) => i !== gIdx);
                                        setProdImage(chosen);
                                        setProdGalleryList(oldMain ? [oldMain, ...remaining] : remaining);
                                        setPreviewActiveIndex(0);
                                      }}
                                      className="w-full py-0.5 rounded bg-teal-600/95 hover:bg-teal-600 text-white text-[8px] font-black tracking-tight"
                                      title="ຕັ້ງເປັນຮູບຫຼັກ"
                                    >
                                      ຮູບຫຼັກ
                                    </button>
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                        </div>
                      </div>

                      {/* Product Description */}
                      <div className="pt-2 border-t border-slate-200/60 dark:border-slate-700/60">
                        <label className="text-xs sm:text-sm font-black text-slate-800 dark:text-slate-200 mb-1.5 block">
                          ລາຍລະອຽດສິນຄ້າ
                        </label>
                        <textarea
                          rows={3}
                          value={prodDesc}
                          onChange={(e) => setProdDesc(e.target.value)}
                          placeholder="ຄຸນສົມບັດ, ເນື້ອຜ້າ, ການໃຊ້ງານ, ຂະໜາດ..."
                          className="w-full p-3.5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs sm:text-sm leading-relaxed outline-none focus:border-teal-500 transition-all shadow-xs"
                        />
                      </div>
                    </div>
                  </div>

                  {/* Right Column: Live Storefront Card Preview (5 cols) */}
                  <div className="lg:col-span-5 space-y-4">
                    <div className="sticky top-2 p-4 sm:p-5 rounded-3xl bg-slate-100 dark:bg-slate-800/60 border border-slate-200 dark:border-white/10 space-y-3">
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-black text-slate-800 dark:text-white flex items-center gap-1.5">
                          <Eye className="w-4 h-4 text-teal-600" />
                          <span>ຕົວຢ່າງບັດສິນຄ້າໜ້າຮ້ານ (Live Preview)</span>
                        </span>
                        <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-500/10 text-emerald-600 border border-emerald-500/20">
                          ສົດຕາມການຕັ້ງຄ່າ
                        </span>
                      </div>

                      {/* Storefront Card Replica matching user screenshot with Interactive Multi-Image Slider */}
                      {(() => {
                        const allPreviewImages = [prodImage.trim(), ...prodGalleryList].filter(Boolean);
                        const hasImages = allPreviewImages.length > 0;
                        const activeIdx = Math.min(previewActiveIndex, Math.max(0, allPreviewImages.length - 1));
                        const currentPreviewImg = hasImages
                          ? allPreviewImages[activeIdx]
                          : 'https://images.unsplash.com/photo-1523275335684-37898b6baf30?auto=format&fit=crop&w=800&q=80';

                        return (
                          <div className="relative flex flex-col bg-white dark:bg-slate-850 rounded-3xl border-2 border-slate-200 dark:border-slate-700 overflow-hidden shadow-lg">
                            {/* Image Slider & Badges */}
                            <div className="relative aspect-square w-full bg-slate-200 dark:bg-slate-700 overflow-hidden group select-none">
                              <img
                                src={currentPreviewImg}
                                alt="Preview"
                                className="w-full h-full object-cover transition-all duration-300"
                              />

                              {/* Badges overlay matching storefront */}
                              <div className="absolute top-2.5 left-2.5 z-10 flex flex-col gap-1 items-start pointer-events-none">
                                {prodIsNew && (
                                  <span className="px-2.5 py-0.5 rounded-full text-xs font-black bg-emerald-500 text-white shadow-md">
                                    ໃໝ່
                                  </span>
                                )}
                                {hasDiscount && (
                                  <span className="px-2.5 py-0.5 rounded-full text-xs font-black bg-rose-500 text-white shadow-md">
                                    -{discountPercent}%
                                  </span>
                                )}
                                {prodIsFeatured && (
                                  <span className="px-2.5 py-0.5 rounded-full text-xs font-black bg-gradient-to-r from-amber-500 to-orange-500 text-white shadow-md flex items-center gap-1">
                                    <Flame className="w-3 h-3 fill-white" /> ແນະນຳ
                                  </span>
                                )}
                              </div>

                              {/* Top-Right Multi-Image Counter Badge */}
                              {allPreviewImages.length > 1 && (
                                <div className="absolute top-2.5 right-2.5 z-10 px-2.5 py-1 rounded-full bg-slate-950/75 backdrop-blur-md text-white text-[11px] font-black flex items-center gap-1 shadow-md border border-white/20">
                                  <Camera className="w-3 h-3 text-teal-300" />
                                  <span>{activeIdx + 1} / {allPreviewImages.length}</span>
                                </div>
                              )}

                              {/* Navigation Arrows for Multiple Images */}
                              {allPreviewImages.length > 1 && (
                                <>
                                  <button
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      setPreviewActiveIndex((prev) => (prev > 0 ? prev - 1 : allPreviewImages.length - 1));
                                    }}
                                    className="absolute left-2.5 top-1/2 -translate-y-1/2 z-20 w-8 h-8 rounded-full bg-white/90 hover:bg-white text-slate-800 shadow-md flex items-center justify-center transition-all active:scale-90 cursor-pointer"
                                    title="ຮູບກ່ອນໜ້າ"
                                  >
                                    <ChevronLeft className="w-5 h-5 stroke-[2.5]" />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      setPreviewActiveIndex((prev) => (prev < allPreviewImages.length - 1 ? prev + 1 : 0));
                                    }}
                                    className="absolute right-2.5 top-1/2 -translate-y-1/2 z-20 w-8 h-8 rounded-full bg-white/90 hover:bg-white text-slate-800 shadow-md flex items-center justify-center transition-all active:scale-90 cursor-pointer"
                                    title="ຮູບຖັດໄປ"
                                  >
                                    <ChevronRight className="w-5 h-5 stroke-[2.5]" />
                                  </button>

                                  {/* Dots indicator at bottom center */}
                                  <div className="absolute bottom-2.5 left-1/2 -translate-x-1/2 z-10 px-2.5 py-1 rounded-full bg-black/60 backdrop-blur-md flex items-center gap-1.5 shadow-md">
                                    {allPreviewImages.map((_, i) => (
                                      <button
                                        key={i}
                                        type="button"
                                        onClick={(e) => {
                                          e.stopPropagation();
                                          setPreviewActiveIndex(i);
                                        }}
                                        className={`transition-all rounded-full cursor-pointer ${
                                          i === activeIdx
                                            ? 'w-4 h-1.5 bg-teal-400'
                                            : 'w-1.5 h-1.5 bg-white/60 hover:bg-white'
                                        }`}
                                        title={`ຮູບທີ ${i + 1}`}
                                      />
                                    ))}
                                  </div>
                                </>
                              )}
                            </div>

                            {/* Interactive Thumbnail Gallery Strip if Multiple Images */}
                            {allPreviewImages.length > 1 && (
                              <div className="p-2.5 bg-slate-50 dark:bg-slate-900/70 border-b border-slate-200 dark:border-white/5 space-y-1">
                                <div className="flex items-center justify-between text-[11px] font-bold text-slate-500 dark:text-slate-400">
                                  <span className="flex items-center gap-1 text-teal-600 dark:text-teal-400">
                                    <span>🖼️ ເລື່ອນເບິ່ງໄດ້ {allPreviewImages.length} ຮູບ:</span>
                                  </span>
                                  <span className="text-[10px] text-slate-400">ກົດທີ່ຮູບເພື່ອສະຫຼັບ</span>
                                </div>
                                <div className="flex gap-2 overflow-x-auto py-1 items-center scrollbar-none">
                                  {allPreviewImages.map((thumbUrl, tIdx) => {
                                    const isActive = tIdx === activeIdx;
                                    return (
                                      <button
                                        key={tIdx}
                                        type="button"
                                        onClick={() => setPreviewActiveIndex(tIdx)}
                                        className={`relative w-12 h-12 rounded-xl overflow-hidden shrink-0 border-2 transition-all cursor-pointer ${
                                          isActive
                                            ? 'border-teal-500 ring-2 ring-teal-500/40 scale-105 shadow-md'
                                            : 'border-slate-200 dark:border-slate-700 opacity-60 hover:opacity-100'
                                        }`}
                                        title={tIdx === 0 ? 'ຮູບຫຼັກ' : `ຮູບທີ ${tIdx + 1}`}
                                      >
                                        <img src={thumbUrl} alt="" className="w-full h-full object-cover" />
                                        <span className="absolute bottom-0.5 right-0.5 px-1 py-0.2 rounded bg-black/75 text-white text-[8px] font-mono font-bold">
                                          {tIdx === 0 ? 'ຫຼັກ' : `#${tIdx + 1}`}
                                        </span>
                                      </button>
                                    );
                                  })}
                                </div>
                              </div>
                            )}

                            {/* Product info */}
                            <div className="p-4 flex flex-col gap-2">
                              <span className="text-xs text-teal-600 dark:text-teal-400 font-bold uppercase tracking-wider">
                                {prodCategory}
                              </span>
                              <h4 className="text-sm font-black text-slate-900 dark:text-white line-clamp-2">
                                {prodName || 'ຊື່ສິນຄ້າຕົວຢ່າງ (Product Title)'}
                              </h4>

                              {/* Rating & Sold count */}
                              <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400 font-semibold">
                                <span className="flex items-center gap-1 text-amber-500 font-bold">
                                  <Star className="w-3.5 h-3.5 fill-amber-400 text-amber-400" />
                                  <span>{prodRating || '5.0'}</span>
                                </span>
                                <span>•</span>
                                <span>ຂາຍແລ້ວ {prodSoldCount || 0} ຊິ້ນ</span>
                              </div>

                              {/* Price & Add to Cart button */}
                              <div className="pt-3 border-t border-slate-100 dark:border-white/5 flex items-center justify-between gap-2">
                                <div>
                                  <div className="text-base sm:text-lg font-black text-emerald-600 dark:text-emerald-400">
                                    {formatKip(sellingPriceNum)}
                                  </div>
                                  {hasDiscount && (
                                    <div className="text-xs text-slate-400 line-through">
                                      {formatKip(originalPriceNum)}
                                    </div>
                                  )}
                                </div>
                                <button
                                  type="button"
                                  className="h-10 px-3.5 rounded-xl bg-teal-600 text-white font-bold text-xs flex items-center gap-1 pointer-events-none"
                                >
                                  <Plus className="w-3.5 h-3.5 stroke-[3]" />
                                  <span>ໃສ່ກະຕ່າ</span>
                                </button>
                              </div>

                              {/* Interactive Color Tester in Preview */}
                              {(() => {
                                const pColors = prodColors ? prodColors.split(',').map((c) => c.trim()).filter(Boolean) : [];
                                if (pColors.length === 0) return null;
                                return (
                                  <div className="pt-2.5 border-t border-slate-100 dark:border-white/5 space-y-1">
                                    <span className="text-[10px] font-bold text-slate-400 block">
                                      ທົດລອງກົດສີ (ຮູບຈະປ່ຽນຕາມ):
                                    </span>
                                    <div className="flex flex-wrap gap-1">
                                      {pColors.map((col) => {
                                        const cImg = prodColorImages[col];
                                        const isMapped = Boolean(cImg);
                                        return (
                                          <button
                                            key={col}
                                            type="button"
                                            onClick={() => {
                                              if (cImg) {
                                                const idx = allPreviewImages.indexOf(cImg);
                                                if (idx !== -1) setPreviewActiveIndex(idx);
                                              }
                                            }}
                                            className={`h-6 px-2 rounded-lg text-[10px] font-bold border flex items-center gap-1 transition-all ${
                                              isMapped
                                                ? 'bg-slate-100 dark:bg-slate-800 text-slate-800 dark:text-slate-200 border-slate-200 dark:border-slate-700 hover:border-teal-500 cursor-pointer active:scale-95'
                                                : 'opacity-50 border-dashed border-slate-300 dark:border-slate-700 text-slate-400 cursor-not-allowed'
                                            }`}
                                            title={isMapped ? `ກົດເພື່ອສະແດງຮູບສີ ${col}` : `ສີ ${col} ຍັງບໍ່ໄດ້ໃສ່ຮູບ`}
                                          >
                                            {cImg && (
                                              <img src={cImg} alt="" className="w-3.5 h-3.5 rounded object-cover" />
                                            )}
                                            <span>{col}</span>
                                          </button>
                                        );
                                      })}
                                    </div>
                                  </div>
                                );
                              })()}
                            </div>
                          </div>
                        );
                      })()}

                      <p className="text-[11px] text-slate-500 dark:text-slate-400 text-center">
                        ບັດສິນຄ້ານີ້ຈະສະແດງແບບນີ້ 100% ໃຫ້ລູກຄ້າເຫັນໃນໜ້າຮ້ານ
                      </p>
                    </div>
                  </div>
                </div>
              </div>

              {/* Sticky Form Footer at Bottom */}
              <div className="sticky bottom-0 z-30 flex items-center justify-between gap-3 px-4 sm:px-7 py-3 sm:py-4 bg-white/95 dark:bg-slate-900/95 border-t border-slate-200/90 dark:border-white/10 backdrop-blur-md shadow-lg shrink-0">
                <button
                  type="button"
                  onClick={() => setIsProductModalOpen(false)}
                  className="h-11 sm:h-12 px-4 sm:px-6 rounded-2xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-xs sm:text-sm font-bold text-slate-600 dark:text-slate-300 cursor-pointer transition-all active:scale-95"
                >
                  ຍົກເລີກ
                </button>
                <button
                  type="submit"
                  disabled={savingProduct || uploadingImage}
                  className="flex-1 sm:flex-none h-11 sm:h-12 px-6 sm:px-8 rounded-2xl bg-gradient-to-r from-teal-500 to-emerald-600 hover:from-teal-600 hover:to-emerald-700 text-white text-xs sm:text-sm font-black shadow-lg shadow-teal-500/25 cursor-pointer disabled:opacity-50 transition-all active:scale-95 flex items-center justify-center gap-2"
                >
                  <Check className="w-4 h-4 stroke-[3]" />
                  <span>
                    {savingProduct
                      ? 'ກຳລັງບັນທຶກ...'
                      : editingProduct
                      ? 'ບັນທຶກການແກ້ໄຂ'
                      : 'ເພີ່ມສິນຄ້ານີ້ລົງໜ້າຮ້ານ'}
                  </span>
                </button>
              </div>
            </form>
          </div>
        </div>,
        document.body
      );
      })()}
    </>
  );
}
