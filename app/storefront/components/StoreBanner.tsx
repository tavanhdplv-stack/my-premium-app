'use client';

import React from 'react';
import {
  Tag,
  ShoppingBag,
  Shirt,
  Footprints,
  Briefcase,
  Smartphone,
  Sparkles,
  Package,
} from 'lucide-react';
import { ProductCategory } from '../types';

interface StoreBannerProps {
  categories: ProductCategory[];
  selectedCategory: ProductCategory;
  onSelectCategory: (cat: ProductCategory) => void;
  productCount: number;
  showCategories?: boolean;
}

const CATEGORY_ICONS: Record<string, React.ComponentType<{ className?: string }>> = {
  'ທັງໝົດ': ShoppingBag,
  'ເສື້ອຜ້າ': Shirt,
  'ເກີບ': Footprints,
  'ກະເປົາ': Briefcase,
  'ອຸປະກອນໄອທີ': Smartphone,
  'ຄວາມງາມ': Sparkles,
  'ອື່ນໆ': Package,
};

export default function StoreBanner({
  categories,
  selectedCategory,
  onSelectCategory,
  productCount,
  showCategories = true,
}: StoreBannerProps) {
  if (!showCategories || categories.length <= 1) {
    return null;
  }

  return (
    <div id="store-categories" className="space-y-2 pt-0.5 pb-1 scroll-mt-20 font-lao">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-1.5">
          <span className="text-sm sm:text-base font-black text-slate-900 flex items-center gap-1.5">
            <Tag className="w-4 h-4 text-teal-600 stroke-[2.4]" />
            <span>ໝວດໝູ່ສິນຄ້າ</span>
          </span>
          <span className="text-[10px] sm:text-xs font-black px-2 py-0.5 rounded-full bg-teal-100 text-teal-700">
            ເລືອກເບິ່ງງ່າຍ
          </span>
        </div>
        <span className="text-[11px] sm:text-xs font-bold text-slate-500">
          {productCount} ລາຍການ
        </span>
      </div>

      {/* Sleek Category Buttons */}
      <div className="flex items-center gap-2 overflow-x-auto pb-2 pt-0.5 -mx-4 px-4 sm:mx-0 sm:px-0 scrollbar-none">
        {categories.map((cat) => {
          const isSelected = selectedCategory === cat;
          const IconComponent = CATEGORY_ICONS[cat] || Tag;
          return (
            <button
              key={cat}
              type="button"
              onClick={() => onSelectCategory(cat)}
              className={`whitespace-nowrap flex items-center gap-1.5 h-9 sm:h-10 px-3.5 sm:px-4.5 rounded-xl text-xs sm:text-sm font-black transition-all active:scale-95 cursor-pointer shrink-0 shadow-xs ${
                isSelected
                  ? 'bg-gradient-to-r from-teal-500 via-emerald-500 to-teal-600 text-white shadow-md shadow-teal-500/25 ring-2 ring-teal-400 scale-[1.02]'
                  : 'bg-white text-slate-800 hover:bg-slate-100 border border-slate-200 hover:border-teal-400'
              }`}
            >
              <IconComponent
                className={`w-4 h-4 stroke-[2.2] ${
                  isSelected ? 'text-white' : 'text-teal-600'
                }`}
              />
              <span>{cat}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
