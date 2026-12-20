'use client';

import React, { useState } from 'react';
import {
  X,
  Trash2,
  Plus,
  Minus,
  ShoppingCart,
  ArrowRight,
  Maximize2,
  Edit2,
  ChevronDown,
  Check,
  AlertCircle,
} from 'lucide-react';
import { CartItem, StorefrontSettings, StorefrontProduct } from '../types';
import { formatKip, getProductVariantStock } from '../storeData';

interface CartDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  items: CartItem[];
  onUpdateQuantity: (productId: string, quantity: number, size?: string, color?: string) => void;
  onRemoveItem: (productId: string, size?: string, color?: string) => void;
  onClearCart: () => void;
  checkoutLabel?: string;
  onProceedToCheckout: () => void;
  settings: StorefrontSettings;
  products?: StorefrontProduct[];
  onUpdateItemVariants?: (
    oldItem: CartItem,
    newSize?: string,
    newColor?: string,
    newQuantity?: number
  ) => void;
}

export default function CartDrawer({
  isOpen,
  onClose,
  items,
  onUpdateQuantity,
  onRemoveItem,
  onClearCart,
  checkoutLabel,
  onProceedToCheckout,
  settings,
  products = [],
  onUpdateItemVariants,
}: CartDrawerProps) {
  const [enlargedImageUrl, setEnlargedImageUrl] = useState<{
    url: string;
    name: string;
    price: number;
    variant?: string;
  } | null>(null);

  // Variant Editor Bottom Sheet / Modal state (Shopee / Lazada style)
  const [editingItem, setEditingItem] = useState<{
    item: CartItem;
    product?: StorefrontProduct;
    newSize?: string;
    newColor?: string;
    newQuantity: number;
  } | null>(null);

  const [editError, setEditError] = useState<string | null>(null);

  const handleOpenEdit = (item: CartItem) => {
    const prod = products?.find((p) => p.id === item.productId);
    setEditingItem({
      item,
      product: prod,
      newSize: item.selectedSize,
      newColor: item.selectedColor,
      newQuantity: item.quantity,
    });
    setEditError(null);
  };

  const handleSaveEdit = () => {
    if (!editingItem) return;
    const prod = editingItem.product;

    if (prod?.sizes && prod.sizes.length > 0 && !editingItem.newSize) {
      setEditError('ກະລຸນາເລືອກໄຊສ໌ (Size)');
      return;
    }
    if (prod?.colors && prod.colors.length > 0 && !editingItem.newColor) {
      setEditError('ກະລຸນາເລືອກສີ (Color)');
      return;
    }

    if (onUpdateItemVariants) {
      onUpdateItemVariants(
        editingItem.item,
        editingItem.newSize,
        editingItem.newColor,
        editingItem.newQuantity
      );
    }
    setEditingItem(null);
  };

  if (!isOpen) return null;

  const subtotal = items.reduce((acc, item) => acc + item.price * item.quantity, 0);
  const total = subtotal;

  return (
    <div className="fixed inset-0 z-50 overflow-hidden font-lao">
      {/* Backdrop */}
      <div
        className="fixed inset-0 bg-black/60 backdrop-blur-sm transition-opacity animate-in fade-in duration-200"
        onClick={onClose}
      />

      {/* Full-width on mobile, max-w-md on desktop */}
      <div className="fixed inset-y-0 right-0 w-full sm:max-w-md bg-white dark:bg-slate-900 shadow-2xl sm:border-l border-slate-200 dark:border-slate-800 flex flex-col z-50 animate-in slide-in-from-right duration-300">
        {/* Header: Clean, balanced, mobile-optimized */}
        <div className="p-3 sm:p-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2 bg-slate-50/90 dark:bg-slate-800/80 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0 flex-1">
            <div className="w-9 h-9 sm:w-10 sm:h-10 rounded-xl bg-teal-500/15 dark:bg-teal-400/20 text-teal-600 dark:text-teal-400 flex items-center justify-center shrink-0 shadow-xs">
              <ShoppingCart className="w-5 h-5 stroke-[2.3]" />
            </div>
            <div className="min-w-0 flex-1">
              <h2 className="text-base sm:text-lg font-black text-slate-900 dark:text-white leading-tight truncate">
                ກະຕ່າສິນຄ້າຂອງທ່ານ
              </h2>
              <span className="text-[11px] sm:text-xs font-bold text-slate-500 dark:text-slate-400">
                {items.reduce((s, i) => s + i.quantity, 0)} ຊິ້ນ ({items.length} ລາຍການ)
              </span>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            {items.length > 0 && (
              <button
                type="button"
                onClick={onClearCart}
                className="text-[11px] sm:text-xs font-black text-rose-500 hover:text-rose-600 px-2.5 py-1.5 rounded-xl bg-rose-50 dark:bg-rose-950/40 hover:bg-rose-100 dark:hover:bg-rose-900/40 transition-all active:scale-95 cursor-pointer flex items-center gap-1 shadow-2xs"
                title="ລ້າງກະຕ່າທັງໝົດ"
              >
                <Trash2 className="w-3.5 h-3.5 stroke-[2.3]" />
                <span>ລ້າງກະຕ່າ</span>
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

        {/* Items List - Spacious full width on mobile */}
        <div className="flex-1 overflow-y-auto p-3 sm:p-4 space-y-2.5">
          {items.length === 0 ? (
            <div className="h-full flex flex-col items-center justify-center text-center p-6 space-y-3">
              <div className="w-16 h-16 rounded-2xl bg-slate-100 dark:bg-slate-800 flex items-center justify-center text-slate-400 shadow-inner">
                <ShoppingCart className="w-8 h-8 stroke-[2]" />
              </div>
              <h3 className="text-base font-black text-slate-800 dark:text-slate-200">
                ກະຕ່າສິນຄ້າວ່າງເປົ່າ
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 max-w-xs font-medium">
                ທ່ານຍັງບໍ່ໄດ້ເລືອກສິນຄ້າໃສ່ກະຕ່າເທື່ອ ລອງເລືອກສິນຄ້າທີ່ໜ້າຮ້ານໄດ້ເລີຍ!
              </p>
              <button
                type="button"
                onClick={onClose}
                className="mt-2 px-5 py-2.5 rounded-xl bg-teal-600 hover:bg-teal-700 text-white text-xs sm:text-sm font-black shadow-md shadow-teal-600/25 transition-all cursor-pointer active:scale-95"
              >
                ເລືອກຊື້ສິນຄ້າ
              </button>
            </div>
          ) : (
            items.map((item, idx) => {
              const prod = products?.find((p) => p.id === item.productId);
              const maxStock = getProductVariantStock(prod, item.selectedColor, item.selectedSize);
              const variantText = [
                item.selectedSize ? `ໄຊສ໌: ${item.selectedSize}` : '',
                item.selectedColor ? `ສີ: ${item.selectedColor}` : '',
              ]
                .filter(Boolean)
                .join(' • ');

              return (
                <div
                  key={`${item.productId}-${item.selectedSize || ''}-${item.selectedColor || ''}-${idx}`}
                  className="flex gap-3 p-3 bg-slate-50 dark:bg-slate-800/80 rounded-2xl border border-slate-200 dark:border-slate-700 shadow-2xs hover:border-teal-500/50 transition-all"
                >
                  {/* Thumbnail with 1-Tap Full-Screen Zoom (Clean Icon Only, No Text) */}
                  <div
                    onClick={() =>
                      setEnlargedImageUrl({
                        url: item.image,
                        name: item.name,
                        price: item.price,
                        variant: variantText,
                      })
                    }
                    className="relative w-20 h-20 sm:w-22 sm:h-22 rounded-xl overflow-hidden shrink-0 bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 shadow-2xs cursor-pointer group"
                    title="ກົດເພື່ອເບິ່ງຮູບຂະໜາດໃຫຍ່ເຕັມຈໍ"
                  >
                    <img
                      src={item.image}
                      alt={item.name}
                      className="w-full h-full object-cover group-hover:scale-108 transition-transform duration-300"
                    />
                    {/* Zoom Icon Button (Minimal & Modern without text) */}
                    <div className="absolute bottom-1 right-1 w-6 h-6 rounded-lg bg-black/75 hover:bg-black/90 text-white flex items-center justify-center backdrop-blur-md shadow-xs active:scale-90 transition-transform">
                      <Maximize2 className="w-3 h-3 stroke-[2.5]" />
                    </div>
                  </div>

                  {/* Details */}
                  <div className="flex-1 min-w-0 flex flex-col justify-between">
                    <div>
                      <div className="flex items-start justify-between gap-1.5">
                        <h4 className="text-sm font-bold text-slate-900 dark:text-white line-clamp-1 leading-snug">
                          {item.name}
                        </h4>
                        <button
                          type="button"
                          onClick={() =>
                            onRemoveItem(item.productId, item.selectedSize, item.selectedColor)
                          }
                          className="w-7 h-7 rounded-lg text-slate-400 hover:text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-950/50 flex items-center justify-center transition-all active:scale-90 shrink-0 cursor-pointer"
                          title="ລົບລາຍການນີ້ອອກຈາກກະຕ່າ"
                        >
                          <Trash2 className="w-4 h-4 stroke-[2.2]" />
                        </button>
                      </div>

                      {/* Prominent Variants & Edit Button */}
                      <div className="flex items-center gap-1.5 mt-1.5 flex-wrap">
                        {/* Clickable Variant Pill with Dropdown Chevron */}
                        <button
                          type="button"
                          onClick={() => handleOpenEdit(item)}
                          className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl bg-slate-100 hover:bg-teal-50 dark:bg-slate-700/80 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-200 hover:text-teal-700 dark:hover:text-teal-300 border border-slate-200/90 dark:border-slate-600 hover:border-teal-300 dark:hover:border-teal-700 text-[11px] font-bold active:scale-95 transition-all cursor-pointer group shadow-2xs"
                          title="ກົດເພື່ອປ່ຽນໄຊສ໌ ຫຼື ສີ"
                        >
                          {item.selectedSize && <span>ໄຊສ໌: {item.selectedSize}</span>}
                          {item.selectedSize && item.selectedColor && (
                            <span className="text-slate-300 dark:text-slate-500">·</span>
                          )}
                          {item.selectedColor && <span>ສີ: {item.selectedColor}</span>}
                          {!item.selectedSize && !item.selectedColor && (
                            <span>ເລືອກຕົວເລືອກ</span>
                          )}
                          <ChevronDown className="w-3.5 h-3.5 text-slate-400 group-hover:text-teal-600 transition-transform group-hover:translate-y-0.5 ml-0.5" />
                        </button>

                        {/* Dedicated "ແກ້ໄຂ" Button */}
                        <button
                          type="button"
                          onClick={() => handleOpenEdit(item)}
                          className="inline-flex items-center gap-1 text-[11px] font-black text-teal-600 dark:text-teal-400 hover:text-teal-700 dark:hover:text-teal-300 bg-teal-50 dark:bg-teal-950/60 hover:bg-teal-100 dark:hover:bg-teal-900/60 px-2 py-0.5 rounded-lg border border-teal-200/80 dark:border-teal-800/80 transition-all active:scale-90 cursor-pointer shadow-2xs"
                          title="ແກ້ໄຂໄຊສ໌ ຫຼື ສີ"
                        >
                          <Edit2 className="w-3 h-3 stroke-[2.3]" />
                          <span>ແກ້ໄຂ</span>
                        </button>
                      </div>
                    </div>

                    {/* Price and Stepper */}
                    <div className="flex items-center justify-between mt-2 gap-2">
                      <div className="flex flex-col min-w-0">
                        <span className="text-sm sm:text-base font-black text-emerald-600 dark:text-emerald-400 font-mono tracking-tight whitespace-nowrap">
                          {formatKip(item.price)}
                        </span>
                        {item.quantity > 1 && (
                          <span className="text-[10px] sm:text-[11px] text-slate-400 font-bold whitespace-nowrap">
                            (ລວມ {formatKip(item.price * item.quantity)})
                          </span>
                        )}
                      </div>

                      {/* Quantity Stepper: Sleek & Compact */}
                      <div className="flex items-center border border-slate-200 dark:border-slate-700 rounded-xl bg-white dark:bg-slate-900 shadow-2xs h-8 sm:h-9">
                        <button
                          type="button"
                          onClick={() =>
                            onUpdateQuantity(
                              item.productId,
                              Math.max(1, item.quantity - 1),
                              item.selectedSize,
                              item.selectedColor
                            )
                          }
                          className="w-7 sm:w-8 h-full flex items-center justify-center text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white active:scale-90 transition-all cursor-pointer"
                          title="ຫຼຸດຈຳນວນ"
                        >
                          <Minus className="w-3.5 h-3.5 stroke-[2.5]" />
                        </button>
                        <span className="px-2 text-xs sm:text-sm font-bold text-slate-900 dark:text-white min-w-[2rem] text-center font-mono">
                          {item.quantity}
                        </span>
                        <button
                          type="button"
                          disabled={item.quantity >= maxStock}
                          onClick={() =>
                            onUpdateQuantity(
                              item.productId,
                              item.quantity + 1,
                              item.selectedSize,
                              item.selectedColor
                            )
                          }
                          className="w-7 sm:w-8 h-full flex items-center justify-center text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white disabled:opacity-30 active:scale-90 transition-all cursor-pointer"
                          title="ເພີ່ມຈຳນວນ"
                        >
                          <Plus className="w-3.5 h-3.5 stroke-[2.5]" />
                        </button>
                      </div>
                    </div>
                  </div>
                </div>
              );
            })
          )}
        </div>

        {/* Footer Summary & Checkout */}
        {items.length > 0 && (
          <div className="p-3.5 sm:p-5 border-t border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-3 shrink-0 shadow-lg backdrop-blur-md">
            {/* Cost Breakdown Card */}
            <div className="bg-slate-50 dark:bg-slate-800/80 p-3 sm:p-3.5 rounded-2xl border border-slate-200 dark:border-slate-700 shadow-2xs">
              <div className="flex justify-between items-center gap-2">
                <span className="text-xs sm:text-sm font-black text-slate-900 dark:text-white whitespace-nowrap">
                  ຍອດລວມທັງໝົດ:
                </span>
                <span className="text-lg sm:text-xl font-black text-emerald-600 dark:text-emerald-400 font-mono tracking-tight whitespace-nowrap">
                  {formatKip(total)}
                </span>
              </div>
            </div>

            {/* High-Visibility Primary Checkout Button */}
            <button
              type="button"
              onClick={onProceedToCheckout}
              className="w-full h-12 sm:h-13 rounded-xl sm:rounded-2xl bg-gradient-to-r from-emerald-500 via-teal-500 to-emerald-600 hover:from-emerald-600 hover:to-teal-700 text-white font-black text-sm sm:text-base shadow-lg shadow-emerald-500/25 flex items-center justify-center gap-2 active:scale-[0.98] transition-all cursor-pointer"
            >
              <span>{checkoutLabel || 'ຢືນຢັນການສັ່ງຊື້'}</span>
              <ArrowRight className="w-4.5 h-4.5 stroke-[2.5]" />
            </button>
          </div>
        )}

        {/* Full-Screen Image Lightbox Modal */}
        {enlargedImageUrl && (
          <div
            className="fixed inset-0 z-[100] flex flex-col items-center justify-between p-4 bg-black/95 backdrop-blur-lg animate-in fade-in duration-200"
            onClick={() => setEnlargedImageUrl(null)}
          >
            {/* Top Bar with Title and Close Button */}
            <div
              className="w-full flex items-center justify-between pt-2 px-2 z-10"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="text-white min-w-0 pr-4">
                <h4 className="text-base sm:text-lg font-black truncate">
                  {enlargedImageUrl.name}
                </h4>
                {enlargedImageUrl.variant && (
                  <p className="text-xs text-teal-400 font-bold mt-0.5">
                    {enlargedImageUrl.variant}
                  </p>
                )}
              </div>
              <button
                type="button"
                onClick={() => setEnlargedImageUrl(null)}
                className="w-11 h-11 rounded-full bg-white/15 hover:bg-white/25 active:scale-95 text-white flex items-center justify-center transition-all cursor-pointer shrink-0"
                title="ປິດໜ້າຈໍເຕັມ"
              >
                <X className="w-6 h-6 stroke-[2.5]" />
              </button>
            </div>

            {/* Center High-Res Image */}
            <div
              className="flex-1 flex items-center justify-center w-full max-h-[75vh] p-2"
              onClick={(e) => e.stopPropagation()}
            >
              <img
                src={enlargedImageUrl.url}
                alt={enlargedImageUrl.name}
                className="max-h-full max-w-full object-contain rounded-3xl shadow-2xl border border-white/10"
              />
            </div>

            {/* Bottom Bar: Price and Tap hint */}
            <div
              className="w-full max-w-sm pb-4 text-center z-10"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="inline-block px-5 py-2 rounded-2xl bg-white/10 backdrop-blur-md border border-white/15">
                <span className="text-lg font-black text-emerald-400 font-mono">
                  {formatKip(enlargedImageUrl.price)}
                </span>
              </div>
              <p className="text-xs text-white/60 mt-2">ແຕະບ່ອນວ່າງ ຫຼື ກົດ (X) ເພື່ອປິດໜ້າຈໍເຕັມ</p>
            </div>
          </div>
        )}

        {/* ============================================================== */}
        {/* EDIT VARIANT BOTTOM SHEET (Lazada / Shopee Style)              */}
        {/* ============================================================== */}
        {editingItem && (
          <div
            className="fixed inset-0 z-[110] bg-black/70 backdrop-blur-xs flex flex-col justify-end animate-in fade-in duration-200"
            onClick={() => setEditingItem(null)}
          >
            <div
              className="bg-white dark:bg-slate-900 rounded-t-3xl p-4 sm:p-6 space-y-4 shadow-2xl border-t border-slate-200 dark:border-slate-800 max-h-[85vh] overflow-y-auto animate-in slide-in-from-bottom duration-200"
              onClick={(e) => e.stopPropagation()}
            >
              {/* Sheet Header */}
              <div className="flex items-start gap-3 pb-3.5 border-b border-slate-100 dark:border-slate-800">
                <div className="relative w-18 h-18 sm:w-20 sm:h-20 rounded-2xl overflow-hidden bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 shrink-0 shadow-xs">
                  <img
                    src={editingItem.item.image}
                    alt={editingItem.item.name}
                    className="w-full h-full object-cover"
                  />
                </div>
                <div className="flex-1 min-w-0 pr-2">
                  <div className="flex items-center gap-1.5">
                    <span className="text-[10px] font-black uppercase px-2 py-0.5 rounded-full bg-teal-50 dark:bg-teal-950/70 text-teal-700 dark:text-teal-300 border border-teal-200 dark:border-teal-800">
                      ແກ້ໄຂຕົວເລືອກ
                    </span>
                  </div>
                  <h4 className="text-sm sm:text-base font-bold text-slate-900 dark:text-white line-clamp-1 mt-1">
                    {editingItem.item.name}
                  </h4>
                  <p className="text-base sm:text-lg font-black text-emerald-600 dark:text-emerald-400 mt-0.5 font-mono">
                    {formatKip(editingItem.item.price * editingItem.newQuantity)}
                  </p>
                  <p className="text-xs font-bold text-slate-500 dark:text-slate-400 mt-0.5 truncate">
                    {editingItem.newSize ? `ໄຊສ໌: ${editingItem.newSize}` : 'ຍັງບໍ່ເລືອກໄຊສ໌'}
                    {editingItem.newSize && editingItem.newColor ? ' • ' : ''}
                    {editingItem.newColor ? `ສີ: ${editingItem.newColor}` : 'ຍັງບໍ່ເລືອກສີ'}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setEditingItem(null)}
                  className="w-8.5 h-8.5 rounded-full bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-500 hover:text-slate-800 dark:text-slate-300 flex items-center justify-center transition-all cursor-pointer shrink-0 active:scale-90"
                  title="ປິດ"
                >
                  <X className="w-4.5 h-4.5 stroke-[2.5]" />
                </button>
              </div>

              {/* Error Notice */}
              {editError && (
                <div className="p-2.5 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-300 dark:border-rose-800 text-rose-700 dark:text-rose-300 text-xs font-bold flex items-center gap-2 animate-in fade-in duration-200">
                  <AlertCircle className="w-4 h-4 text-rose-500 shrink-0" />
                  <span>{editError}</span>
                </div>
              )}

              {/* Sizes Selection */}
              {editingItem.product?.sizes && editingItem.product.sizes.length > 0 && (
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <label className="text-xs font-black text-slate-900 dark:text-white flex items-center gap-1.5">
                      <span>ເລືອກໄຊສ໌ (Size):</span>
                      <span className="text-[10px] text-rose-500 font-bold">* ຈຳເປັນ</span>
                    </label>
                    {editingItem.newSize ? (
                      <span className="text-[11px] font-bold text-teal-700 dark:text-teal-300 bg-teal-50 dark:bg-teal-950/60 px-2 py-0.5 rounded-full border border-teal-300 dark:border-teal-700 flex items-center gap-1">
                        <Check className="w-3 h-3 stroke-[3]" />
                        <span>{editingItem.newSize}</span>
                      </span>
                    ) : (
                      <span className="text-[11px] font-bold text-amber-600 dark:text-amber-400 bg-amber-50 dark:bg-amber-950/40 px-2 py-0.5 rounded-full border border-amber-300 animate-pulse">
                        * ຍັງບໍ່ໄດ້ເລືອກ
                      </span>
                    )}
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {editingItem.product.sizes.map((sz) => {
                      const isSelected = editingItem.newSize === sz;
                      return (
                        <button
                          type="button"
                          key={sz}
                          onClick={() => {
                            setEditingItem({ ...editingItem, newSize: sz });
                            setEditError(null);
                          }}
                          className={`h-9 px-4 rounded-xl font-black text-xs flex items-center justify-center border transition-all active:scale-95 cursor-pointer shadow-xs ${
                            isSelected
                              ? 'bg-gradient-to-r from-teal-500 to-emerald-600 text-white border-teal-500 shadow-sm shadow-teal-500/30'
                              : 'bg-slate-100 dark:bg-slate-800 text-slate-800 dark:text-slate-200 border-slate-200 dark:border-slate-700 hover:border-teal-400'
                          }`}
                        >
                          {sz}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Colors Selection */}
              {editingItem.product?.colors && editingItem.product.colors.length > 0 && (
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <label className="text-xs font-black text-slate-900 dark:text-white flex items-center gap-1.5">
                      <span>ເລືອກສີ (Color):</span>
                      <span className="text-[10px] text-rose-500 font-bold">* ຈຳເປັນ</span>
                    </label>
                    {editingItem.newColor ? (
                      <span className="text-[11px] font-bold text-teal-700 dark:text-teal-300 bg-teal-50 dark:bg-teal-950/60 px-2 py-0.5 rounded-full border border-teal-300 dark:border-teal-700 flex items-center gap-1">
                        <Check className="w-3 h-3 stroke-[3]" />
                        <span>{editingItem.newColor}</span>
                      </span>
                    ) : (
                      <span className="text-[11px] font-bold text-amber-600 dark:text-amber-400 bg-amber-50 dark:bg-amber-950/40 px-2 py-0.5 rounded-full border border-amber-300 animate-pulse">
                        * ຍັງບໍ່ໄດ້ເລືອກ
                      </span>
                    )}
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {editingItem.product.colors.map((col) => {
                      const isSelected = editingItem.newColor === col;
                      return (
                        <button
                          type="button"
                          key={col}
                          onClick={() => {
                            setEditingItem({ ...editingItem, newColor: col });
                            setEditError(null);
                          }}
                          className={`h-9 px-3.5 rounded-xl text-xs font-bold border transition-all flex items-center justify-center gap-1.5 active:scale-95 cursor-pointer shadow-xs ${
                            isSelected
                              ? 'bg-gradient-to-r from-teal-500 to-emerald-600 text-white border-teal-500 shadow-sm shadow-teal-500/30'
                              : 'bg-slate-100 dark:bg-slate-800 text-slate-800 dark:text-slate-200 border-slate-200 dark:border-slate-700 hover:border-teal-400'
                          }`}
                        >
                          {isSelected && <Check className="w-3.5 h-3.5 stroke-[3] text-white" />}
                          <span>{col}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Quantity Stepper */}
              <div className="flex items-center justify-between pt-2 border-t border-slate-100 dark:border-slate-800">
                <span className="text-xs font-black text-slate-900 dark:text-white">
                  ຈຳນວນ:
                </span>
                <div className="flex items-center border border-slate-200 dark:border-slate-700 rounded-xl bg-white dark:bg-slate-900 shadow-xs h-9">
                  <button
                    type="button"
                    onClick={() =>
                      setEditingItem({
                        ...editingItem,
                        newQuantity: Math.max(1, editingItem.newQuantity - 1),
                      })
                    }
                    disabled={editingItem.newQuantity <= 1}
                    className="w-8 h-full flex items-center justify-center text-slate-600 hover:text-slate-900 dark:text-slate-300 disabled:opacity-30 active:scale-90"
                  >
                    <Minus className="w-3.5 h-3.5 stroke-[2.5]" />
                  </button>
                  <span className="px-3 text-xs font-black text-slate-900 dark:text-white min-w-[2rem] text-center font-mono">
                    {editingItem.newQuantity}
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      setEditingItem({
                        ...editingItem,
                        newQuantity: editingItem.newQuantity + 1,
                      })
                    }
                    disabled={(() => {
                      const p = editingItem.product;
                      const maxStock = getProductVariantStock(p, editingItem.newColor, editingItem.newSize);
                      return editingItem.newQuantity >= maxStock;
                    })()}
                    className="w-8 h-full flex items-center justify-center text-slate-600 hover:text-slate-900 dark:text-slate-300 disabled:opacity-30 active:scale-90"
                  >
                    <Plus className="w-3.5 h-3.5 stroke-[2.5]" />
                  </button>
                </div>
              </div>

              {/* Confirm & Cancel Buttons */}
              <div className="pt-2 flex items-center gap-2.5">
                <button
                  type="button"
                  onClick={() => setEditingItem(null)}
                  className="flex-1 h-12 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 font-bold text-xs active:scale-95 transition-all cursor-pointer"
                >
                  ຍົກເລີກ
                </button>
                <button
                  type="button"
                  onClick={handleSaveEdit}
                  className="flex-[2] h-12 rounded-xl bg-gradient-to-r from-emerald-500 via-teal-500 to-emerald-600 hover:from-emerald-600 hover:to-teal-700 text-white font-black text-xs sm:text-sm active:scale-95 transition-all flex items-center justify-center gap-1.5 shadow-md shadow-emerald-500/25 cursor-pointer"
                >
                  <Check className="w-4 h-4 stroke-[3]" />
                  <span>ຢືນຢັນການແກ້ໄຂ</span>
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
