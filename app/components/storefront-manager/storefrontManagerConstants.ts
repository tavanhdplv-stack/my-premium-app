import React from 'react';
import {
  Package,
  Truck,
  Clock,
  CheckCircle2,
  XCircle,
} from 'lucide-react';
import { ProductCategory, OrderStatus } from '@/app/storefront/types';

export const CATEGORIES: ProductCategory[] = [
  'ເສື້ອຜ້າ',
  'ເກີບ',
  'ກະເປົາ',
  'ອຸປະກອນໄອທີ',
  'ຄວາມງາມ',
  'ອື່ນໆ',
];

export const STATUS_CONFIG: Record<
  OrderStatus,
  {
    label: string;
    color: string;
    badgeBg: string;
    border: string;
    icon: React.ComponentType<{ className?: string }>;
  }
> = {
  pending: {
    label: 'ລໍຖ້າກວດສອບ',
    color: 'text-amber-700 dark:text-amber-400',
    badgeBg: 'bg-amber-50 dark:bg-amber-950/40',
    border: 'border-amber-200 dark:border-amber-800',
    icon: Clock,
  },
  preparing: {
    label: 'ກຳລັງກຽມເຄື່ອງ',
    color: 'text-blue-700 dark:text-blue-400',
    badgeBg: 'bg-blue-50 dark:bg-blue-950/40',
    border: 'border-blue-200 dark:border-blue-800',
    icon: Package,
  },
  shipping: {
    label: 'ກຳລັງຈັດສົ່ງ',
    color: 'text-purple-700 dark:text-purple-400',
    badgeBg: 'bg-purple-50 dark:bg-purple-950/40',
    border: 'border-purple-200 dark:border-purple-800',
    icon: Truck,
  },
  completed: {
    label: 'ສຳເລັດແລ້ວ',
    color: 'text-emerald-700 dark:text-emerald-400',
    badgeBg: 'bg-emerald-50 dark:bg-emerald-950/40',
    border: 'border-emerald-200 dark:border-emerald-800',
    icon: CheckCircle2,
  },
  cancelled: {
    label: 'ຍົກເລີກແລ້ວ',
    color: 'text-rose-700 dark:text-rose-400',
    badgeBg: 'bg-rose-50 dark:bg-rose-950/40',
    border: 'border-rose-200 dark:border-rose-800',
    icon: XCircle,
  },
};
