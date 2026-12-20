// app/storefront/types.ts
// Independent types for the Customer Storefront E-Commerce system

export type ProductCategory = 'ທັງໝົດ' | 'ເສື້ອຜ້າ' | 'ເກີບ' | 'ກະເປົາ' | 'ອຸປະກອນໄອທີ' | 'ຄວາມງາມ' | 'ອື່ນໆ' | (string & {});

export interface StorefrontProduct {
  id: string;
  name: string;
  category: ProductCategory;
  price: number; // in LAK (Kip)
  originalPrice?: number; // for discount display
  image: string;
  images?: string[];
  description: string;
  inStock: boolean;
  stockQty: number;
  sizes?: string[];
  colors?: string[];
  variantStock?: Record<string, number>; // key is variant name (e.g. color: "ຂາວ": 10, "ດຳ": 5)
  colorImages?: Record<string, string>; // mapping from color name to image URL (e.g. "ຟ້າ": "https://...")
  isFeatured?: boolean;
  isNew?: boolean;
  rating?: number;
  soldCount?: number;
}

export interface CartItem {
  productId: string;
  name: string;
  price: number;
  image: string;
  quantity: number;
  selectedSize?: string;
  selectedColor?: string;
}

export type OrderStatus = 'pending' | 'preparing' | 'shipping' | 'completed' | 'cancelled';

export interface StorefrontOrder {
  id: string; // e.g. ORD-20261012-001
  customerName: string;
  customerPhone: string;
  province: string;
  district: string;
  villageAndDetails: string;
  shippingCarrier: string; // e.g. ອານຸສິດ (Anousith), ຮຸ່ງອາລຸນ (HAL), ມີໄຊ (Mixay), Flash, J&T
  paymentMethod: 'bcel_qr' | 'cod';
  paymentSlipUrl?: string; // base64 or URL
  items: CartItem[];
  subtotal: number;
  shippingFee: number;
  totalAmount: number;
  status: OrderStatus;
  statusNote?: string;
  createdAt: string; // ISO string
  updatedAt: string;
}

export interface StorefrontSettings {
  shopName: string;
  shopPhone: string;
  shopNotice: string;
  shopLogo?: string;
  bcelAccountName: string;
  bcelAccountNumber: string;
  bcelQrImage: string; // URL or base64
  flatShippingFee: number;
  freeShippingThreshold: number;
  showCategories?: boolean; // Can hide category filter buttons completely
  enabledCategories?: string[]; // Categories to show at storefront
  customCategories?: string[]; // Merchant's custom added categories
  tiktokShopUrl?: string;
  facebookUrl?: string;
  tiktokMainUrl?: string;
  instagramUrl?: string;
}
