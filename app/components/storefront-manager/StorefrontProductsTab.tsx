'use client';

import React from 'react';
import {
  Check,
  Plus,
  Trash2,
  Edit2,
  X,
  Filter,
  Star,
  Search,
} from 'lucide-react';
import { formatKip } from '@/app/storefront/storeData';

import type { StorefrontManagerCtx } from './useStorefrontManagerState';

export function StorefrontProductsTab({ ctx }: { ctx: StorefrontManagerCtx }) {
  const {
    activeTab,
    loading,
    productSearch,
    setProductSearch,
    selectedProductCategory,
    setSelectedProductCategory,
    stockFilter,
    setStockFilter,
    products,
    openAddProductModal,
    openEditProductModal,
    handleDeleteProduct,
    handleToggleStock,
    allStoreCategories,
    inStockCount,
    outOfStockCount,
    filteredProducts,
  } = ctx;

  return (
    <>
        {activeTab === 'products' && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3 bg-white dark:bg-slate-900 p-4 sm:p-5 rounded-3xl border border-slate-200 dark:border-white/10 shadow-xs">
              <div>
                <h3 className="text-base sm:text-lg font-black text-slate-900 dark:text-white flex items-center gap-2">
                  <span>ລາຍການສິນຄ້າໃນຮ້ານຄ້າອອນລາຍ</span>
                  <span className="text-xs font-bold px-2 py-0.5 rounded-full bg-teal-50 dark:bg-teal-950/60 text-teal-700 dark:text-teal-300 border border-teal-200 dark:border-teal-800">
                    {products.length} ລາຍການ
                  </span>
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  ສິນຄ້າເຫຼົ່ານີ້ຈະສະແດງໃຫ້ລູກຄ້າເຫັນໃນໜ້າເວັບສັ່ງຊື້
                </p>
              </div>

              <button
                onClick={openAddProductModal}
                className="h-10 sm:h-11 px-4 sm:px-5 rounded-2xl bg-gradient-to-r from-teal-500 to-emerald-600 hover:from-teal-600 hover:to-emerald-700 text-white font-black text-xs sm:text-sm flex items-center gap-2 shadow-lg shadow-teal-500/30 active:scale-95 transition-all cursor-pointer"
              >
                <Plus className="w-5 h-5 stroke-[2.5]" />
                <span>+ ເພີ່ມສິນຄ້າໃໝ່</span>
              </button>
            </div>

            {/* Search & Category Filter Toolbar */}
            <div className="space-y-2.5">
              {/* Search input */}
              <div className="relative">
                <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={productSearch}
                  onChange={(e) => setProductSearch(e.target.value)}
                  placeholder="ຄົ້ນຫາຊື່ສິນຄ້າ ຫຼື ລາຍລະອຽດ..."
                  className="w-full h-10 pl-10 pr-4 text-xs rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-white/10 text-slate-800 dark:text-slate-100 placeholder-slate-400 outline-none focus:border-teal-500 shadow-2xs"
                />
                {productSearch && (
                  <button
                    onClick={() => setProductSearch('')}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                  >
                    <X className="w-4 h-4" />
                  </button>
                )}
              </div>

              {/* Category Pills + Stock Filter */}
              <div className="flex items-center justify-between gap-2 overflow-x-auto pb-1 scrollbar-none">
                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => setSelectedProductCategory('all')}
                    className={`h-8 px-3 rounded-xl text-xs font-bold transition-all cursor-pointer shrink-0 ${
                      selectedProductCategory === 'all'
                        ? 'bg-teal-600 text-white shadow-xs'
                        : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-400 border border-slate-200 dark:border-white/10 hover:border-slate-300'
                    }`}
                  >
                    ທັງໝົດ ({products.length})
                  </button>
                  {allStoreCategories.map((cat) => {
                    const count = products.filter((p) => p.category === cat).length;
                    return (
                      <button
                        key={cat}
                        type="button"
                        onClick={() => setSelectedProductCategory(cat)}
                        className={`h-8 px-3 rounded-xl text-xs font-bold transition-all cursor-pointer shrink-0 ${
                          selectedProductCategory === cat
                            ? 'bg-teal-600 text-white shadow-xs'
                            : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-400 border border-slate-200 dark:border-white/10 hover:border-slate-300'
                        }`}
                      >
                        {cat} {count > 0 ? `(${count})` : ''}
                      </button>
                    );
                  })}
                </div>

                {/* Stock Status Selector */}
                <div className="flex items-center gap-1 shrink-0 ml-auto">
                  <button
                    type="button"
                    onClick={() => setStockFilter(stockFilter === 'instock' ? 'all' : 'instock')}
                    className={`h-8 px-2.5 rounded-xl text-[11px] font-bold transition-all cursor-pointer ${
                      stockFilter === 'instock'
                        ? 'bg-emerald-600 text-white'
                        : 'bg-white dark:bg-slate-900 text-emerald-600 border border-emerald-200 dark:border-emerald-800'
                    }`}
                  >
                    ✓ ພ້ອມສົ່ງ ({inStockCount})
                  </button>
                  <button
                    type="button"
                    onClick={() => setStockFilter(stockFilter === 'outofstock' ? 'all' : 'outofstock')}
                    className={`h-8 px-2.5 rounded-xl text-[11px] font-bold transition-all cursor-pointer ${
                      stockFilter === 'outofstock'
                        ? 'bg-rose-600 text-white'
                        : 'bg-white dark:bg-slate-900 text-rose-600 border border-rose-200 dark:border-rose-800'
                    }`}
                  >
                    ✕ ໝົດ ({outOfStockCount})
                  </button>
                </div>
              </div>
            </div>

            {loading ? (
              <div className="py-20 text-center text-slate-400">ກຳລັງໂຫລດສິນຄ້າ...</div>
            ) : filteredProducts.length === 0 ? (
              <div className="p-12 text-center rounded-[32px] bg-slate-100 dark:bg-slate-800/40 border border-dashed border-slate-300 dark:border-slate-700 space-y-3">
                <div className="w-16 h-16 mx-auto rounded-3xl bg-teal-500/10 text-teal-600 flex items-center justify-center text-3xl">
                  🛍️
                </div>
                <h4 className="text-base font-bold text-slate-800 dark:text-slate-200">
                  {productSearch || selectedProductCategory !== 'all' || stockFilter !== 'all'
                    ? 'ບໍ່ພົບສິນຄ້າທີ່ກົງກັບເງື່ອນໄຂ'
                    : 'ຍັງບໍ່ທັນມີສິນຄ້າໃນຮ້ານອອນລາຍ'}
                </h4>
                <p className="text-xs text-slate-500 max-w-sm mx-auto">
                  {productSearch || selectedProductCategory !== 'all' || stockFilter !== 'all'
                    ? 'ລອງປ່ຽນຄຳຄົ້ນຫາ ຫຼື ເລືອກໝວດໝູ່ອື່ນ'
                    : 'ກົດປຸ່ມ "+ ເພີ່ມສິນຄ້າໃໝ່" ດ້ານເທິງ ເພື່ອເລີ່ມຕົ້ນຂາຍສິນຄ້າໄດ້ເລີຍ!'}
                </p>
                <button
                  onClick={openAddProductModal}
                  className="mt-2 px-5 py-2.5 rounded-xl bg-teal-600 text-white font-bold text-xs cursor-pointer"
                >
                  + ເພີ່ມສິນຄ້າຕອນນີ້
                </button>
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                {filteredProducts.map((p) => {
                const hasDiscount = p.originalPrice && p.originalPrice > p.price;
                const discountPercent = hasDiscount
                  ? Math.round(((p.originalPrice! - p.price) / p.originalPrice!) * 100)
                  : 0;

                return (
                  <div
                    key={p.id}
                    className="p-4 rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-white/10 shadow-xs hover:shadow-md transition-all flex flex-col justify-between space-y-3"
                  >
                    <div className="flex gap-3">
                      <div className="relative w-20 h-20 rounded-2xl overflow-hidden shrink-0 bg-slate-100 dark:bg-slate-800 border border-slate-100 dark:border-white/5">
                        <img
                          src={p.image}
                          alt={p.name}
                          className="w-full h-full object-cover"
                        />
                        {/* Overlay badges */}
                        <div className="absolute top-1 left-1 flex flex-col gap-0.5 items-start">
                          {p.isNew && (
                            <span className="px-1.5 py-0.2 rounded-full text-[9px] font-black bg-emerald-500 text-white shadow-xs">
                              ໃໝ່
                            </span>
                          )}
                          {hasDiscount && (
                            <span className="px-1.5 py-0.2 rounded-full text-[9px] font-black bg-rose-500 text-white shadow-xs">
                              -{discountPercent}%
                            </span>
                          )}
                          {p.isFeatured && (
                            <span className="px-1.5 py-0.2 rounded-full text-[9px] font-black bg-gradient-to-r from-amber-500 to-orange-500 text-white shadow-xs">
                              ແນະນຳ
                            </span>
                          )}
                        </div>
                      </div>

                      <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span className="text-[10px] font-bold px-2 py-0.5 rounded-md bg-teal-50 dark:bg-teal-900/30 text-teal-600 dark:text-teal-400">
                            {p.category}
                          </span>
                          <span className="flex items-center gap-0.5 text-[11px] font-bold text-amber-500">
                            <Star className="w-3 h-3 fill-amber-400 text-amber-400" />
                            <span>{p.rating !== undefined ? p.rating : 5}</span>
                          </span>
                          {p.soldCount !== undefined && p.soldCount > 0 && (
                            <span className="text-[10px] text-slate-400 font-medium">
                              (ຂາຍ {p.soldCount})
                            </span>
                          )}
                        </div>

                        <h4 className="text-sm font-black text-slate-900 dark:text-white truncate mt-1">
                          {p.name}
                        </h4>

                        <div className="flex items-baseline gap-2 mt-0.5">
                          <span className="text-sm font-black text-emerald-600 dark:text-emerald-400">
                            {formatKip(p.price)}
                          </span>
                          {hasDiscount && (
                            <span className="text-xs text-slate-400 line-through">
                              {formatKip(p.originalPrice!)}
                            </span>
                          )}
                        </div>

                        <p className="text-[11px] text-slate-400 font-medium">
                          ສະຕັອກ: <span className="font-bold text-slate-700 dark:text-slate-200">{p.stockQty} ຊິ້ນ</span>
                          {p.variantStock && Object.keys(p.variantStock).length > 0 && (
                            <span className="block text-[10px] text-teal-600 dark:text-teal-400 font-bold mt-0.5">
                              ({Object.entries(p.variantStock).map(([k, v]) => `${k}: ${v}`).join(', ')})
                            </span>
                          )}
                        </p>
                      </div>
                    </div>

                  <div className="pt-2 border-t border-slate-100 dark:border-white/5 flex items-center justify-between gap-2">
                    <button
                      onClick={() => handleToggleStock(p)}
                      className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer flex items-center gap-1.5 ${
                        p.inStock
                          ? 'bg-emerald-50 dark:bg-emerald-900/30 text-emerald-600 border border-emerald-200 dark:border-emerald-800'
                          : 'bg-rose-50 dark:bg-rose-900/30 text-rose-600 border border-rose-200 dark:border-rose-800'
                      }`}
                    >
                      {p.inStock ? (
                        <>
                          <Check className="w-3.5 h-3.5" />
                          <span>ມີເຄື່ອງ</span>
                        </>
                      ) : (
                        <>
                          <X className="w-3.5 h-3.5" />
                          <span>ເຄື່ອງໝົດ</span>
                        </>
                      )}
                    </button>

                    <div className="flex items-center gap-1.5">
                      <button
                        onClick={() => openEditProductModal(p)}
                        className="p-2 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:text-teal-600 cursor-pointer"
                        title="ແກ້ໄຂ"
                      >
                        <Edit2 className="w-4 h-4" />
                      </button>
                      <button
                        onClick={() => handleDeleteProduct(p.id)}
                        className="p-2 rounded-xl bg-rose-50 dark:bg-rose-950/40 text-rose-600 hover:bg-rose-100 cursor-pointer"
                        title="ລຶບ"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
          )}
        </div>
      )}
    </>
  );
}
