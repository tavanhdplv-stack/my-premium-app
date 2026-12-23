// app/storefront/storeData.ts
// Data persistence and Supabase integration for the Customer Storefront

import { StorefrontProduct, StorefrontOrder, StorefrontSettings, CartItem } from './types';
import { supabaseStorefront, isStorefrontSupabaseConfigured } from '@/app/lib/supabaseStorefront';

/** Sanitizes an external/navigation URL to allow only safe http(s) or relative paths. */
export function toSafeHttpUrl(raw?: string | null): string {
  const trimmed = String(raw || '').trim();
  if (!trimmed || trimmed.startsWith('//')) return '';
  if (trimmed.startsWith('/')) return trimmed;
  try {
    const parsed = new URL(trimmed.startsWith('http') ? trimmed : `https://${trimmed}`);
    if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
      return parsed.href;
    }
  } catch {}
  return '';
}

export interface VisitorLog {
  id: string;
  name: string;
  phone?: string;
  timestamp: string;
  isVip: boolean;
}

export const LAO_PROVINCES = [
  'ນະຄອນຫຼວງວຽງຈັນ',
  'ວຽງຈັນ (ແຂວງ)',
  'ຫຼວງພະບາງ',
  'ຈຳປາສັກ',
  'ສະຫວັນນະເຂດ',
  'ຄຳມ່ວນ',
  'ບໍລິຄຳໄຊ',
  'ຊຽງຂວາງ',
  'ຫົວພັນ',
  'ອຸດົມໄຊ',
  'ຫຼວງນ້ຳທາ',
  'ບໍ່ແກ້ວ',
  'ຜົ້ງສາລີ',
  'ໄຊຍະບູລີ',
  'ສາລະວັນ',
  'ເຊກອງ',
  'ອັດຕະປື',
  'ໄຊສົມບູນ',
];

export const LAO_DISTRICTS: Record<string, string[]> = {
  'ນະຄອນຫຼວງວຽງຈັນ': [
    'ຈັນທະບູລີ',
    'ສີໂຄດຕະບອງ',
    'ໄຊເສດຖາ',
    'ສີສັດຕະນາກ',
    'ນາຊາຍທອງ',
    'ໄຊທານີ',
    'ຫາດຊາຍຟອງ',
    'ສັງທອງ',
    'ປາກງື່ມ',
  ],
  'ວຽງຈັນ (ແຂວງ)': [
    'ໂພນໂຮງ',
    'ທຸລະຄົມ',
    'ແກ້ວອຸດົມ',
    'ກາສີ',
    'ວັງວຽງ',
    'ເຟືອງ',
    'ຊະນະຄາມ',
    'ແມດ',
    'ວຽງຄຳ',
    'ຫີນເຫີບ',
    'ໝື່ນ',
  ],
  'ຫຼວງພະບາງ': [
    'ນະຄອນຫຼວງພະບາງ',
    'ຊຽງເງິນ',
    'ນານ',
    'ປາກອູ',
    'ນ້ຳບາກ',
    'ງອຍ',
    'ປາກແຊງ',
    'ໂພນໄຊ',
    'ຈອມເພັດ',
    'ວຽງຄຳ',
    'ພູຄູນ',
    'ໂພນທອງ',
  ],
  'ຈຳປາສັກ': [
    'ນະຄອນປາກເຊ',
    'ຊະນະສົມບູນ',
    'ບາຈຽງຈະເລີນສຸກ',
    'ປາກຊ່ອງ',
    'ປະທຸມພອນ',
    'ໂພນທອງ',
    'ຈຳປາສັກ',
    'ສຸຂຸມາ',
    'ມູນລະປະໂມກ',
    'ໂຂງ',
  ],
  'ສະຫວັນນະເຂດ': [
    'ນະຄອນໄກສອນ ພົມວິຫານ',
    'ອຸທຸມພອນ',
    'ອາດສະພັງທອງ',
    'ພິນ',
    'ເຊໂປນ',
    'ນອງ',
    'ທ່າປາງທອງ',
    'ສອງຄອນ',
    'ຈຳພອນ',
    'ຊົນນະບູລີ',
    'ໄຊບູລີ',
    'ວີລະບູລີ',
    'ອາດສະພອນ',
    'ໄຊພູທອງ',
    'ພະລານໄຊ',
  ],
  'ຄຳມ່ວນ': [
    'ທ່າແຂກ',
    'ມະຫາໄຊ',
    'ໜອງບົກ',
    'ຫີນບູນ',
    'ຍົມມະລາດ',
    'ບົວລະພາ',
    'ນາກາຍ',
    'ເຊບັ້ງໄຟ',
    'ໄຊບົວທອງ',
    'ຄູນຄຳ',
  ],
  'ບໍລິຄຳໄຊ': [
    'ປາກຊັນ',
    'ທ່າພະບາດ',
    'ປາກກະດິງ',
    'ບໍລິຄັນ',
    'ຄຳເກີດ',
    'ວຽງທອງ',
    'ໄຊຈຳພອນ',
  ],
  'ຊຽງຂວາງ': [
    'ແປກ (ໂພນສະຫວັນ)',
    'ຄຳ',
    'ໜອງແຮດ',
    'ກູນ',
    'ໝອກໃໝ່',
    'ພູກູດ',
    'ຜາໄຊ',
  ],
  'ຫົວພັນ': [
    'ຊຳເໜືອ',
    'ຊຽງຄໍ້',
    'ຮ້ຽມ',
    'ວຽງໄຊ',
    'ຫົວເມືອງ',
    'ຊຳໃຕ້',
    'ສົບເບົາ',
    'ແອດ',
    'ກວັນ',
    'ຊອນ',
  ],
  'ອຸດົມໄຊ': [
    'ໄຊ',
    'ຫຼາ',
    'ນາໝໍ້',
    'ງາ',
    'ແບ່ງ',
    'ຮຸນ',
    'ປາກແບ່ງ',
  ],
  'ຫຼວງນ້ຳທາ': [
    'ຫຼວງນ້ຳທາ',
    'ສິງ',
    'ລອງ',
    'ວຽງພູຄາ',
    'ນາແລ',
  ],
  'ບໍ່ແກ້ວ': [
    'ຫ້ວຍຊາຍ',
    'ຕົ້ນເຜິ້ງ',
    'ເມິງ',
    'ຜາອຸດົມ',
    'ປາກທາ',
  ],
  'ຜົ້ງສາລີ': [
    'ຜົ້ງສາລີ',
    'ໃໝ່',
    'ຂວາ',
    'ສຳພັນ',
    'ບຸນເໜືອ',
    'ຍອດອູ',
    'ບຸນໃຕ້',
  ],
  'ໄຊຍະບູລີ': [
    'ໄຊຍະບູລີ',
    'ຄອບ',
    'ຮົງສາ',
    'ເງິນ',
    'ຊຽງຮ່ອນ',
    'ພຽງ',
    'ປາກລາຍ',
    'ແກ່ນທ້າວ',
    'ບໍ່ແຕນ',
    'ທົ່ງມີໄຊ',
    'ໄຊສະຖານ',
  ],
  'ສາລະວັນ': [
    'ສາລະວັນ',
    'ຕະໂອ້ຍ',
    'ຕຸ້ມລານ',
    'ລະຄອນເພັງ',
    'ວາປີ',
    'ຄົງເຊໂດນ',
    'ເລົ່າງາມ',
    'ສະໝ້ວຍ',
  ],
  'ເຊກອງ': [
    'ລະມາມ',
    'ກະລຶມ',
    'ດາກຈຶງ',
    'ທ່າແຕງ',
  ],
  'ອັດຕະປື': [
    'ສາມັກຄີໄຊ',
    'ໄຊເສດຖາ',
    'ສະໜາມໄຊ',
    'ສານໄຊ',
    'ພູວົງ',
  ],
  'ໄຊສົມບູນ': [
    'ອະນຸວົງ',
    'ລ້ອງແຈ້ງ',
    'ລ້ອງຊານ',
    'ຮົ່ມ',
    'ທ່າໂທມ',
  ],
};

export const SHIPPING_CARRIERS = [
  { id: 'anousith', name: 'ອານຸສິດ', estimate: '1-2 ວັນ' },
  { id: 'hal', name: 'ຮຸ່ງອາລຸນ', estimate: '1-2 ວັນ' },
];

export function isNamfonShop(shopId?: string): boolean {
  if (!shopId) return true;
  const s = shopId.trim().toLowerCase();
  return s === 'namfon' || s === '2055796816' || s === '02055796816';
}

export function isPrimaryAdminPhone(phone?: string | null): boolean {
  const digits = String(phone || '').replace(/\D/g, '');
  return digits === '2055796816' || digits === '02055796816' || digits === '8562055796816';
}

export function formatLaoPhone(phone?: string): string {
  if (!phone || !phone.trim()) return '';
  const clean = phone.replace(/[^\d+]/g, '');
  const digits = clean.replace(/\D/g, '');
  if (!digits) return '';
  let local = digits;
  if (digits.startsWith('85620')) local = digits.slice(3);
  else if (digits.startsWith('856')) local = digits.slice(3);
  if (local.startsWith('20') && local.length === 10) return '020 ' + local.slice(2, 6) + ' ' + local.slice(6);
  if (local.startsWith('020') && local.length === 11) return '020 ' + local.slice(3, 7) + ' ' + local.slice(7);
  if (local.length === 8) return '020 ' + local.slice(0, 4) + ' ' + local.slice(4);
  return phone.trim();
}

export function getCleanPhoneDial(phone?: string): string {
  if (!phone || !phone.trim()) return '';
  const digits = phone.replace(/\D/g, '');
  if (!digits) return '';
  if (digits.startsWith('85620')) return '0' + digits.slice(3);
  if (digits.startsWith('856')) return '0' + digits.slice(3);
  if (digits.startsWith('20')) return '0' + digits;
  if (digits.startsWith('020')) return digits;
  if (digits.length === 8) return '020' + digits;
  return digits;
}

export function getWhatsAppNumber(phone?: string): string {
  if (!phone || !phone.trim()) return '';
  const digits = phone.replace(/\D/g, '');
  if (!digits) return '';
  if (digits.startsWith('85620')) return digits;
  if (digits.startsWith('856')) return digits;
  if (digits.startsWith('020')) return '85620' + digits.slice(3);
  if (digits.startsWith('20')) return '856' + digits;
  if (digits.length === 8) return '85620' + digits;
  return digits;
}

export const DEFAULT_CATEGORIES: string[] = [
  'ເສື້ອຜ້າ',
  'ເກີບ',
  'ກະເປົາ',
  'ອຸປະກອນໄອທີ',
  'ຄວາມງາມ',
  'ອື່ນໆ',
];

export const EMPTY_SHOP_SETTINGS: StorefrontSettings = {
  shopName: '',
  shopPhone: '',
  shopNotice: '',
  shopLogo: '',
  bcelAccountName: '',
  bcelAccountNumber: '',
  bcelQrImage: '',
  flatShippingFee: 0,
  freeShippingThreshold: 300000,
  showCategories: true,
  enabledCategories: DEFAULT_CATEGORIES,
  customCategories: [],
  tiktokShopUrl: '',
  facebookUrl: '',
  tiktokMainUrl: '',
  instagramUrl: '',
};

export function createEmptyShopSettings(shopId?: string): StorefrontSettings {
  const clean = (shopId || '').trim();
  return {
    ...EMPTY_SHOP_SETTINGS,
    shopName: clean ? clean : 'ຮ້ານຄ້າ',
  };
}

export const DEFAULT_SETTINGS: StorefrontSettings = {
  shopName: 'ຮ້ານ ນໍ້າຝົນ',
  shopPhone: '020 5579 6816',
  shopNotice: '🎉 ຍິນດີຕ້ອນຮັບສູ່ ຮ້ານ ນໍ້າຝົນ! ສິນຄ້າພ້ອມສົ່ງ ແລະ ພຣີອໍເດີຄຸນນະພາບ',
  shopLogo: '/shop-icon.png',
  bcelAccountName: 'ຮ້ານ ນໍ້າຝົນ',
  bcelAccountNumber: '',
  bcelQrImage: '',
  flatShippingFee: 0,
  freeShippingThreshold: 300000,
  showCategories: true,
  enabledCategories: DEFAULT_CATEGORIES,
  customCategories: [],
  tiktokShopUrl: '',
  facebookUrl: '',
  tiktokMainUrl: '',
  instagramUrl: '',
};

export const INITIAL_PRODUCTS: StorefrontProduct[] = [
  {
    id: 'prod-001',
    name: 'ເສື້ອຍືດ Premium Oversize Cotton 100%',
    category: 'ເສື້ອຜ້າ',
    price: 135000,
    originalPrice: 165000,
    image: 'https://images.unsplash.com/photo-1521572267360-ee0c2909d518?auto=format&fit=crop&w=800&q=80',
    images: [
      'https://images.unsplash.com/photo-1521572267360-ee0c2909d518?auto=format&fit=crop&w=800&q=80',
      'https://images.unsplash.com/photo-1583743814966-8936f5b7be1a?auto=format&fit=crop&w=800&q=80',
      'https://images.unsplash.com/photo-1503342217505-b0a15ec3261c?auto=format&fit=crop&w=800&q=80',
      'https://images.unsplash.com/photo-1562157873-818bc0726f68?auto=format&fit=crop&w=800&q=80',
    ],
    description: 'ເສື້ອຍືດໂອເວີໄຊສ໌ຊົງຍີ່ປຸ່ນ ຜ້າຄັອດຕອນແທ້ 100% ຜ້ານຸ້ມໃສ່ສະບາຍ ບໍ່ຮ້ອນ ລະບາຍອາກາດໄດ້ດີຫຼາຍ ເໝາະສຳລັບໃສ່ທ່ຽວ ຫຼື ໃສ່ປະຈຳວັນ.',
    inStock: true,
    stockQty: 45,
    sizes: ['S', 'M', 'L', 'XL', '2XL'],
    colors: ['ຂາວ (White)', 'ດຳ (Black)', 'ເທົາ (Grey)'],
    isFeatured: true,
    isNew: true,
    rating: 4.9,
    soldCount: 128,
  },
  {
    id: 'prod-002',
    name: 'ເກີບຜ້າໃບ Retro Minimalist Sneaker',
    category: 'ເກີບ',
    price: 290000,
    originalPrice: 350000,
    image: 'https://images.unsplash.com/photo-1549298916-b41d501d3772?auto=format&fit=crop&w=800&q=80',
    images: [
      'https://images.unsplash.com/photo-1549298916-b41d501d3772?auto=format&fit=crop&w=800&q=80',
      'https://images.unsplash.com/photo-1525966222134-fcfa99b8ae77?auto=format&fit=crop&w=800&q=80',
      'https://images.unsplash.com/photo-1600185365926-3a2ce3cdb9eb?auto=format&fit=crop&w=800&q=80',
    ],
    description: 'ເກີບສະນີກເກີຊົງມິນິມໍລ ພື້ນນຸ້ມຮອງຮັບແຮງກະແທກໄດ້ດີ ໃສ່ຍ່າງສະບາຍຕະຫຼອດມື້ ດີໄຊន៍ທັນສະໄໝ ເຂົ້າໄດ້ກັບທຸກຊຸດ.',
    inStock: true,
    stockQty: 28,
    sizes: ['38', '39', '40', '41', '42', '43', '44'],
    colors: ['ຂາວຄຣີມ (Off White)', 'ດຳ-ຂາວ (Black/White)'],
    isFeatured: true,
    rating: 4.8,
    soldCount: 89,
  },
  {
    id: 'prod-003',
    name: 'ກະເປົາສະພາຍຂ້າງ Canvas Crossbody Bag',
    category: 'ກະເປົາ',
    price: 175000,
    originalPrice: 220000,
    image: 'https://images.unsplash.com/photo-1553062407-98eeb64c6a62?auto=format&fit=crop&w=800&q=80',
    images: [
      'https://images.unsplash.com/photo-1553062407-98eeb64c6a62?auto=format&fit=crop&w=800&q=80',
      'https://images.unsplash.com/photo-1548036328-c9fa89d128fa?auto=format&fit=crop&w=800&q=80',
      'https://images.unsplash.com/photo-1590874103328-eac38a683ce7?auto=format&fit=crop&w=800&q=80',
    ],
    description: 'ກະເປົາຜ້າແຄນວາດຢ່າງດີ ກັນລະອອງນ້ຳ ມີຊ່ອງໃສ່ເຄື່ອງຫຼາຍຊ່ອງ ໃສ່ iPad ແລະ ຂອງໃຊ້ສ່ວນຕົວໄດ້ຄົບຄັນ ສາຍປັບລະດັບໄດ້.',
    inStock: true,
    stockQty: 34,
    colors: ['ສີຄາກີ (Khaki)', 'ສີດຳ (Black)', 'ສີຂຽວຂີ້ມ້າ (Olive)'],
    isFeatured: true,
    rating: 4.7,
    soldCount: 65,
  },
  {
    id: 'prod-004',
    name: 'ຫູຟັງບລູທູດໄຮ້ສາຍ Wireless Earbuds ANC',
    category: 'ອຸປະກອນໄອທີ',
    price: 380000,
    originalPrice: 480000,
    image: 'https://images.unsplash.com/photo-1590658268037-6bf12165a8df?auto=format&fit=crop&w=800&q=80',
    images: [
      'https://images.unsplash.com/photo-1590658268037-6bf12165a8df?auto=format&fit=crop&w=800&q=80',
      'https://images.unsplash.com/photo-1572536147248-ac59a8abfa4b?auto=format&fit=crop&w=800&q=80',
      'https://images.unsplash.com/photo-1505740420928-5e560c06d30e?auto=format&fit=crop&w=800&q=80',
    ],
    description: 'ຫູຟັງບລູທູດລຸ້ນໃໝ່ ມີລະບົບຕັດສຽງລົບກວນ ANC ສຽງເບສແໜ້ນ ຄົມຊັດ ແບັດເຕີຣີໃຊ້ງານໄດ້ຍາວນານເຖິງ 28 ຊົ່ວໂມງ ພ້ອມກ່ອງສາກ.',
    inStock: true,
    stockQty: 19,
    colors: ['ສີຂາວ (White)', 'ສີດຳ (Black)'],
    isFeatured: true,
    isNew: true,
    rating: 4.9,
    soldCount: 142,
  },
  {
    id: 'prod-005',
    name: 'ໂມງອັດສະລິຍະ Smart Watch Sport Fitness',
    category: 'ອຸປະກອນໄອທີ',
    price: 450000,
    originalPrice: 590000,
    image: 'https://images.unsplash.com/photo-1523275335684-37898b6baf30?auto=format&fit=crop&w=800&q=80',
    images: [
      'https://images.unsplash.com/photo-1523275335684-37898b6baf30?auto=format&fit=crop&w=800&q=80',
      'https://images.unsplash.com/photo-1508685096489-7aacd43bd3b1?auto=format&fit=crop&w=800&q=80',
      'https://images.unsplash.com/photo-1579586337278-3befd40fd17a?auto=format&fit=crop&w=800&q=80',
    ],
    description: 'ໂມງ Smartwatch ວັດກຳມະຈອນ, ຕິດຕາມການນອນ, ນັບກ້າວຍ່າງ ແລະ ໂໝດອອກກຳລັງກາຍຫຼາຍກວ່າ 50 ໂໝດ ກັນນ້ຳລະດັບ IP68 ແຈ້ງເຕືອນສາຍໂທເຂົ້າ.',
    inStock: true,
    stockQty: 15,
    colors: ['ດຳ (Midnight Black)', 'ເງິນ (Silver)'],
    rating: 4.8,
    soldCount: 76,
  },
  {
    id: 'prod-006',
    name: 'ແວ່ນຕາກັນແດດ Polarized Classic UV400',
    category: 'ຄວາມງາມ',
    price: 145000,
    originalPrice: 195000,
    image: 'https://images.unsplash.com/photo-1511499767150-a48a237f0083?auto=format&fit=crop&w=800&q=80',
    images: [
      'https://images.unsplash.com/photo-1511499767150-a48a237f0083?auto=format&fit=crop&w=800&q=80',
      'https://images.unsplash.com/photo-1508296695146-257a814070b4?auto=format&fit=crop&w=800&q=80',
      'https://images.unsplash.com/photo-1473496169904-658ba7c44d8a?auto=format&fit=crop&w=800&q=80',
    ],
    description: 'ແວ່ນຕາກັນແດດເລນ Polarized ຕັດແສງສະທ້ອນ ປ້ອງກັນລັງສີ UV400 ແທ້ 100% ນ້ຳໜັກເບົາ ໃສ່ຂັບລົດ ຫຼື ທ່ຽວທະເລ ຖ່າຍຮູບງາມ.',
    inStock: true,
    stockQty: 50,
    colors: ['ກອບດຳ (Black)', 'ກອບລາຍກະ (Tortoise)'],
    rating: 4.6,
    soldCount: 94,
  },
  {
    id: 'prod-007',
    name: 'ເສື້ອກັນໜາວ Hoodie Fleece Premium Warmth',
    category: 'ເສື້ອຜ້າ',
    price: 240000,
    originalPrice: 290000,
    image: 'https://images.unsplash.com/photo-1556905055-8f358a7a47b2?auto=format&fit=crop&w=800&q=80',
    images: [
      'https://images.unsplash.com/photo-1556905055-8f358a7a47b2?auto=format&fit=crop&w=800&q=80',
      'https://images.unsplash.com/photo-1578587018452-892bacefd3f2?auto=format&fit=crop&w=800&q=80',
      'https://images.unsplash.com/photo-1509967419530-da38b4704bc6?auto=format&fit=crop&w=800&q=80',
      'https://images.unsplash.com/photo-1543163521-1bf539c55dd2?auto=format&fit=crop&w=800&q=80',
    ],
    description: 'ເສື້ອຮູດດີ້ຜ້າຟຣີດດ້ານໃນ ນຸ້ມອຸ່ນສະບາຍ ບໍ່ຄັນ ຊົງຫຼວມພໍດີຕົວ ໃສ່ໃນຫ້ອງແອ ຫຼື ທ່ຽວຕ່າງແຂວງ/ຕ່າງປະເທດໄດ້ດີຫຼາຍ.',
    inStock: true,
    stockQty: 22,
    sizes: ['M', 'L', 'XL', '2XL'],
    colors: ['ຂຽວມິນທ໌ (Mint)', 'ເທົາເຂັ້ມ (Dark Grey)', 'ຄຣີມ (Cream)'],
    rating: 4.9,
    soldCount: 53,
  },
  {
    id: 'prod-008',
    name: 'ກະຕິກນ້ຳເກັບອຸນຫະພູມ Vacuum Flask 1000ml',
    category: 'ອື່ນໆ',
    price: 110000,
    originalPrice: 150000,
    image: 'https://images.unsplash.com/photo-1602143407151-7111542de6e8?auto=format&fit=crop&w=800&q=80',
    images: [
      'https://images.unsplash.com/photo-1602143407151-7111542de6e8?auto=format&fit=crop&w=800&q=80',
      'https://images.unsplash.com/photo-1544816155-12df9643f363?auto=format&fit=crop&w=800&q=80',
      'https://images.unsplash.com/photo-1517256064527-09c73fc73e38?auto=format&fit=crop&w=800&q=80',
    ],
    description: 'ກະຕິກນ້ຳສະແຕນເລດ 316 Food Grade ເກັບຄວາມເຢັນໄດ້ 24 ຊົ່ວໂມງ ເກັບຄວາມຮ້ອນໄດ້ 12 ຊົ່ວໂມງ ພ້ອມຫູຫິ້ວແຂງແຮງ ບໍ່ຮົ່ວຊຶມ.',
    inStock: true,
    stockQty: 40,
    colors: ['ດຳ (Matte Black)', 'ຂາວ (White)', 'ຟ້າ (Ocean Blue)'],
    rating: 4.7,
    soldCount: 112,
  },
];

export function formatKip(amount: number): string {
  return (amount || 0).toLocaleString('en-US') + ' ₭';
}

export function formatPriceInput(val: string | number | undefined | null): string {
  if (val === '' || val === undefined || val === null) return '';
  const digits = String(val).replace(/\D/g, '');
  if (!digits) return '';
  return Number(digits).toLocaleString('en-US');
}


const STORAGE_KEYS = {
  PRODUCTS: 'storefront_products_',
  ORDERS: 'storefront_orders_',
  CART: 'storefront_cart_',
  SETTINGS: 'storefront_settings_',
  FAVORITES: 'storefront_favorites_',
};

export function mapDbToOrder(d: any): StorefrontOrder {
  return {
    id: d.id,
    customerName: d.customer_name || 'ລູກຄ້າ',
    customerPhone: d.customer_phone || '',
    province: d.province || 'ນະຄອນຫຼວງວຽງຈັນ',
    district: d.district || '',
    villageAndDetails: d.village_and_details || '',
    shippingCarrier: d.shipping_carrier || 'ຂົນສົ່ງ ອານຸສິດ (ANS Express)',
    paymentMethod: d.payment_method || 'cod',
    paymentSlipUrl: d.payment_slip_url || undefined,
    items: d.items || [],
    subtotal: Number(d.subtotal || 0),
    shippingFee: Number(d.shipping_fee || 0),
    totalAmount: Number(d.total_amount || 0),
    status: d.status || 'pending',
    statusNote: d.status_note || undefined,
    createdAt: d.created_at || new Date().toISOString(),
    updatedAt: d.updated_at || new Date().toISOString(),
  };
}

export const STOREFRONT_REALTIME_CHANNEL_NAME = 'storefront_live_sync_v1';

function normalizeBroadcastShop(shopId?: string): string {
  const clean = String(shopId || 'namfon').trim().toLowerCase();
  return isNamfonShop(clean) ? 'namfon' : clean;
}

let liveBroadcastChannel: any = null;
const statusCallbacks = new Set<(payload: any) => void>();
const newOrderCallbacks = new Set<(payload: any) => void>();
const settingsCallbacks = new Set<(payload: any) => void>();

export function getStorefrontRealtimeChannel() {
  if (typeof window === 'undefined' || !supabaseStorefront) return null;
  if (!liveBroadcastChannel) {
    liveBroadcastChannel = supabaseStorefront
      .channel(STOREFRONT_REALTIME_CHANNEL_NAME, {
        config: { broadcast: { ack: true } },
      })
      .on('broadcast', { event: 'order_status_update' }, (msg) => {
        statusCallbacks.forEach((cb) => {
          try {
            cb(msg.payload);
          } catch (e) {
            console.error('Status callback error:', e);
          }
        });
      })
      .on('broadcast', { event: 'new_order_placed' }, (msg) => {
        newOrderCallbacks.forEach((cb) => {
          try {
            cb(msg.payload);
          } catch (e) {
            console.error('New order callback error:', e);
          }
        });
      })
      .on('broadcast', { event: 'settings_updated' }, (msg) => {
        settingsCallbacks.forEach((cb) => {
          try {
            cb(msg.payload);
          } catch (e) {
            console.error('Settings update callback error:', e);
          }
        });
      })
      .subscribe((status) => {
        console.log('[Realtime Global Channel]:', status);
      });
  }
  return liveBroadcastChannel;
}

export function subscribeToStorefrontRealtime(
  onStatusUpdate?: (payload: any) => void,
  onNewOrder?: (payload: any) => void,
  onSettingsUpdate?: (payload: StorefrontSettings) => void,
  shopId?: string
): () => void {
  if (typeof window === 'undefined' || !supabaseStorefront) {
    return () => {};
  }

  // Ensure singleton channel is connected
  getStorefrontRealtimeChannel();

  const expectedShop = shopId ? normalizeBroadcastShop(shopId) : null;
  const matchesShop = (incomingShop?: string) =>
    !expectedShop || !incomingShop || normalizeBroadcastShop(incomingShop) === expectedShop;

  const wrappedStatus = onStatusUpdate
    ? (payload: any) => {
        if (!matchesShop(payload?.shopId)) return;
        onStatusUpdate(payload);
      }
    : undefined;

  const wrappedNewOrder = onNewOrder
    ? (payload: any) => {
        if (!matchesShop(payload?.shopId || payload?.order?.shopId)) return;
        onNewOrder(payload);
      }
    : undefined;

  const wrappedSettings = onSettingsUpdate
    ? (payload: any) => {
        if (!payload) return;
        const incomingShop = payload?.shopId;
        const actualSettings: StorefrontSettings = payload?.settings ? payload.settings : payload;
        if (!matchesShop(incomingShop)) return;
        onSettingsUpdate(actualSettings);
      }
    : undefined;

  if (wrappedStatus) statusCallbacks.add(wrappedStatus);
  if (wrappedNewOrder) newOrderCallbacks.add(wrappedNewOrder);
  if (wrappedSettings) settingsCallbacks.add(wrappedSettings);

  return () => {
    if (wrappedStatus) statusCallbacks.delete(wrappedStatus);
    if (wrappedNewOrder) newOrderCallbacks.delete(wrappedNewOrder);
    if (wrappedSettings) settingsCallbacks.delete(wrappedSettings);
  };
}

export async function broadcastSettingsUpdated(settings: StorefrontSettings, shopId: string = 'namfon') {
  try {
    const ch = getStorefrontRealtimeChannel();
    if (ch) {
      await ch.send({
        type: 'broadcast',
        event: 'settings_updated',
        payload: {
          shopId: normalizeBroadcastShop(shopId),
          settings,
        },
      });
    }
  } catch (e) {
    console.warn('Broadcast settings update error:', e);
  }
}

export async function broadcastOrderStatusUpdate(
  orderId: string,
  status?: StorefrontOrder['status'],
  note?: string,
  shopId?: string
) {
  try {
    const ch = getStorefrontRealtimeChannel();
    if (ch) {
      await ch.send({
        type: 'broadcast',
        event: 'order_status_update',
        payload: {
          ...(shopId ? { shopId: normalizeBroadcastShop(shopId) } : {}),
          orderId,
          status,
          note,
          updatedAt: new Date().toISOString(),
        },
      });
    }
  } catch (e) {
    console.warn('Broadcast order status error:', e);
  }
}

export async function broadcastNewOrderPlaced(order: StorefrontOrder, shopId: string = 'namfon') {
  try {
    const ch = getStorefrontRealtimeChannel();
    if (ch) {
      const normalizedShop = normalizeBroadcastShop(shopId);
      // Never broadcast customer PII (phone/address/slip) on public realtime channels
      const broadcastOrder = {
        id: order.id,
        shopId: normalizedShop,
        status: order.status,
        totalAmount: order.totalAmount,
        createdAt: order.createdAt,
        updatedAt: order.updatedAt,
      };
      await ch.send({
        type: 'broadcast',
        event: 'new_order_placed',
        payload: { shopId: normalizedShop, order: broadcastOrder },
      });
    }
  } catch (e) {
    console.warn('Broadcast new order error:', e);
  }
}

export const StoreStorage = {
  isSupabaseActive(): boolean {
    return isStorefrontSupabaseConfigured;
  },

  // ── Products ─────────────────────────────────────────────────────────────
  async fetchProducts(shopId: string = 'namfon'): Promise<StorefrontProduct[]> {
    if (typeof window === 'undefined') return [];

    const cleanShop = (shopId || 'namfon').trim().toLowerCase();
    const effectiveShopId = isNamfonShop(cleanShop) ? 'namfon' : cleanShop;

    if (supabaseStorefront) {
      try {
        let query = supabaseStorefront
          .from('storefront_products')
          .select('*')
          .order('created_at', { ascending: false });

        if (isNamfonShop(cleanShop)) {
          query = query.or('shop_id.eq.namfon,shop_id.eq.2055796816,shop_id.eq.02055796816');
        } else {
          query = query.eq('shop_id', cleanShop);
        }

        let { data, error } = await query;

        // Fallback: If shop_id column does not exist yet in DB, fetch all products
        if (error && error.message && error.message.includes('shop_id')) {
          const fallback = await supabaseStorefront
            .from('storefront_products')
            .select('*')
            .order('created_at', { ascending: false });
          data = fallback.data;
          error = fallback.error;
        }

        if (!error && data) {
          // Filter out any legacy dummy seed items starting with prod-00
          const validData = data.filter((d: any) => !String(d.id).startsWith('prod-00'));
          const mapped: StorefrontProduct[] = validData.map((d: any) => {
            let parsedVariantStock: Record<string, number> | undefined = undefined;
            let parsedColorImages: Record<string, string> | undefined = undefined;
            let cleanDescription = d.description || '';
            const match = cleanDescription.match(/<!--\s*VAR_STOCK:(.*?)\s*-->/);
            if (match && match[1]) {
              try {
                parsedVariantStock = JSON.parse(match[1]);
                cleanDescription = cleanDescription.replace(/<!--\s*VAR_STOCK:.*?\s*-->/g, '').trim();
              } catch (e) {
                console.warn('Failed to parse variant stock from description:', e);
              }
            }
            const colorImgMatch = cleanDescription.match(/<!--\s*COLOR_IMAGES:(.*?)\s*-->/);
            if (colorImgMatch && colorImgMatch[1]) {
              try {
                parsedColorImages = JSON.parse(colorImgMatch[1]);
                cleanDescription = cleanDescription.replace(/<!--\s*COLOR_IMAGES:.*?\s*-->/g, '').trim();
              } catch (e) {
                console.warn('Failed to parse color images from description:', e);
              }
            }

            return {
              id: d.id,
              name: d.name,
              category: d.category,
              price: Number(d.price),
              originalPrice: d.original_price ? Number(d.original_price) : undefined,
              image: d.image,
              images: d.images || [],
              description: cleanDescription,
              inStock: d.in_stock,
              stockQty: Number(d.stock_qty || 0),
              sizes: d.sizes || [],
              colors: d.colors || [],
              variantStock: d.variant_stock || d.variantStock || parsedVariantStock,
              colorImages: d.color_images || d.colorImages || parsedColorImages,
              isFeatured: d.is_featured,
              isNew: d.is_new,
              rating: d.rating ? Number(d.rating) : 5,
              soldCount: Number(d.sold_count || 0),
            };
          });
          this.saveProductsLocal(mapped, effectiveShopId);
          return mapped;
        }
      } catch (err) {
        console.warn('Supabase fetch products error, fallback to local:', err);
      }
    }

    return this.getProductsLocal(shopId);
  },

  getProductsLocal(shopId: string = 'namfon'): StorefrontProduct[] {
    if (typeof window === 'undefined') return [];
    try {
      const cleanShop = (shopId || 'namfon').trim().toLowerCase();
      const effectiveShopId = isNamfonShop(cleanShop) ? 'namfon' : cleanShop;
      let rawData = localStorage.getItem(STORAGE_KEYS.PRODUCTS + effectiveShopId);
      if (!rawData && isNamfonShop(cleanShop)) {
        rawData = localStorage.getItem(STORAGE_KEYS.PRODUCTS + 'namfon') ||
                  localStorage.getItem(STORAGE_KEYS.PRODUCTS + '2055796816') ||
                  localStorage.getItem(STORAGE_KEYS.PRODUCTS + '2059234594');
      }
      if (!rawData) return [];

      const parsed = JSON.parse(rawData);
      // Purge any legacy dummy products starting with prod-00
      const filtered: StorefrontProduct[] = Array.isArray(parsed)
        ? parsed.filter((p: StorefrontProduct) => !String(p.id).startsWith('prod-00'))
        : [];
      if (filtered.length !== parsed.length) {
        try {
          localStorage.setItem(STORAGE_KEYS.PRODUCTS + effectiveShopId, JSON.stringify(filtered));
        } catch {}
      }
      return filtered;
    } catch {
      return [];
    }
  },

  getProducts(shopId: string = 'namfon'): StorefrontProduct[] {
    return this.getProductsLocal(shopId);
  },

  saveProductsLocal(products: StorefrontProduct[], shopId: string = 'namfon'): void {
    if (typeof window === 'undefined') return;
    try {
      const cleanShop = (shopId || 'namfon').trim().toLowerCase();
      const effectiveShopId = isNamfonShop(cleanShop) ? 'namfon' : cleanShop;
      const targetKey = STORAGE_KEYS.PRODUCTS + effectiveShopId;

      // Clean up legacy redundant duplicate keys to immediately reclaim storage quota
      if (effectiveShopId === 'namfon') {
        try {
          localStorage.removeItem(STORAGE_KEYS.PRODUCTS + '2055796816');
          localStorage.removeItem(STORAGE_KEYS.PRODUCTS + '2059234594');
        } catch {}
      }

      try {
        localStorage.setItem(targetKey, JSON.stringify(products));
      } catch (quotaErr) {
        console.warn('localStorage quota hit on products! Applying compact sanitization:', quotaErr);
        // Quota exceeded: strip large Base64 DataURLs from the local cache copy
        // Real cloud URLs in Supabase are preserved, avoiding browser crash
        const sanitized = products.map((p) => {
          const isBase64Cover = p.image && p.image.startsWith('data:');
          const safeGallery = (p.images || []).map((img) =>
            img.startsWith('data:') ? '' : img
          ).filter(Boolean);
          const fallbackCover =
            safeGallery[0] ||
            'https://images.unsplash.com/photo-1523275335684-37898b6baf30?auto=format&fit=crop&w=800&q=80';

          return {
            ...p,
            image: isBase64Cover ? fallbackCover : p.image,
            images: safeGallery.length > 0 ? safeGallery : [isBase64Cover ? fallbackCover : p.image],
          };
        });

        try {
          localStorage.setItem(targetKey, JSON.stringify(sanitized));
        } catch {
          // If still exceeding quota, fallback to in-memory or sessionStorage
          try {
            sessionStorage.setItem(targetKey, JSON.stringify(products));
          } catch {}
        }
      }
    } catch (e) {
      console.warn('Safe saveProductsLocal error:', e);
    }
  },

  async saveProduct(product: StorefrontProduct, shopId: string = 'namfon'): Promise<void> {
    const cleanShop = (shopId || 'namfon').trim().toLowerCase();
    const effectiveShopId = isNamfonShop(cleanShop) ? 'namfon' : cleanShop;

    // Calculate total stock if variantStock exists
    let effectiveStockQty = product.stockQty;
    if (product.variantStock && Object.keys(product.variantStock).length > 0) {
      effectiveStockQty = Object.values(product.variantStock).reduce(
        (sum, n) => sum + (Number(n) || 0),
        0
      );
    }
    const normalizedProduct: StorefrontProduct = {
      ...product,
      stockQty: effectiveStockQty,
      inStock: effectiveStockQty > 0,
    };

    // 1. Save in local storage safely (never throws QuotaExceededError)
    try {
      const current = this.getProductsLocal(effectiveShopId);
      const exists = current.some((p) => p.id === normalizedProduct.id);
      const updated = exists
        ? current.map((p) => (p.id === normalizedProduct.id ? normalizedProduct : p))
        : [normalizedProduct, ...current];
      this.saveProductsLocal(updated, effectiveShopId);
    } catch (localErr) {
      console.warn('Local storage saveProduct error (suppressed):', localErr);
    }

    // 2. Sync to Supabase if configured
    if (supabaseStorefront) {
      try {
        let descWithMeta = normalizedProduct.description || '';
        if (normalizedProduct.variantStock && Object.keys(normalizedProduct.variantStock).length > 0) {
          descWithMeta = descWithMeta.replace(/<!--\s*VAR_STOCK:.*?\s*-->/g, '').trim();
          descWithMeta = `${descWithMeta}\n\n<!-- VAR_STOCK:${JSON.stringify(normalizedProduct.variantStock)} -->`.trim();
        }
        if (normalizedProduct.colorImages && Object.keys(normalizedProduct.colorImages).length > 0) {
          descWithMeta = descWithMeta.replace(/<!--\s*COLOR_IMAGES:.*?\s*-->/g, '').trim();
          descWithMeta = `${descWithMeta}\n\n<!-- COLOR_IMAGES:${JSON.stringify(normalizedProduct.colorImages)} -->`.trim();
        }

        const payload: any = {
          id: normalizedProduct.id,
          name: normalizedProduct.name,
          category: normalizedProduct.category,
          price: normalizedProduct.price,
          original_price: normalizedProduct.originalPrice || null,
          image: normalizedProduct.image,
          images: normalizedProduct.images || [],
          description: descWithMeta,
          in_stock: normalizedProduct.inStock,
          stock_qty: normalizedProduct.stockQty,
          sizes: normalizedProduct.sizes || [],
          colors: normalizedProduct.colors || [],
          is_featured: normalizedProduct.isFeatured || false,
          is_new: normalizedProduct.isNew || false,
          rating: normalizedProduct.rating || 5,
          sold_count: normalizedProduct.soldCount || 0,
          shop_id: effectiveShopId,
          updated_at: new Date().toISOString(),
        };

        const res = await supabaseStorefront.from('storefront_products').upsert(payload);
        if (res.error) {
          throw res.error;
        }
      } catch (err) {
        console.error('Failed to sync product to Supabase:', err);
        throw err;
      }
    }
  },

  async deleteProduct(id: string, shopId: string = 'namfon'): Promise<void> {
    const cleanShop = (shopId || 'namfon').trim().toLowerCase();
    const effectiveShopId = isNamfonShop(cleanShop) ? 'namfon' : cleanShop;

    if (supabaseStorefront) {
      const { error } = await supabaseStorefront
        .from('storefront_products')
        .delete()
        .eq('id', id)
        .eq('shop_id', effectiveShopId);
      if (error) {
        console.error('Failed to delete product from Supabase:', error);
        throw error;
      }
    }

    try {
      const current = this.getProductsLocal(effectiveShopId).filter((p) => p.id !== id);
      this.saveProductsLocal(current, effectiveShopId);
    } catch (e) {
      console.warn('Local deleteProduct error (suppressed):', e);
    }
  },

  // ── Orders ───────────────────────────────────────────────────────────────
  async fetchOrders(shopId: string = 'namfon'): Promise<StorefrontOrder[]> {
    if (typeof window === 'undefined') return [];

    if (supabaseStorefront) {
      try {
        let query = supabaseStorefront
          .from('storefront_orders')
          .select('*')
          .order('created_at', { ascending: false });

        const cleanShop = (shopId || 'namfon').trim().toLowerCase();
        if (isNamfonShop(cleanShop)) {
          query = query.or('shop_id.eq.namfon,shop_id.eq.2055796816,shop_id.eq.02055796816,shop_id.is.null');
        } else {
          query = query.eq('shop_id', cleanShop);
        }

        const { data, error } = await query;

        if (!error && data) {
          const mapped: StorefrontOrder[] = data.map((d: any) => mapDbToOrder(d));
          const localOrders = this.getOrdersLocal(shopId);
          const combined = [...mapped];
          for (const loc of localOrders) {
            if (!combined.some((c) => c.id === loc.id)) {
              combined.push(loc);
            }
          }
          combined.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());

          this.saveOrdersLocal(combined, shopId);
          if (isNamfonShop(cleanShop)) {
            this.saveOrdersLocal(combined, 'namfon');
            this.saveOrdersLocal(combined, '2055796816');
          }
          return combined;
        }
      } catch (err) {
        console.warn('Supabase fetch orders error, fallback to local:', err);
      }
    }

    return this.getOrdersLocal(shopId);
  },

  // Returns ONLY orders previously created & saved on THIS device
  getOrders(shopId: string = 'namfon'): StorefrontOrder[] {
    return this.getOrdersLocal(shopId);
  },

  getOrdersLocal(shopId: string = 'namfon'): StorefrontOrder[] {
    if (typeof window === 'undefined') return [];
    try {
      const data = localStorage.getItem(STORAGE_KEYS.ORDERS + shopId);
      return data ? JSON.parse(data) : [];
    } catch {
      return [];
    }
  },

  saveOrdersLocal(orders: StorefrontOrder[], shopId: string = 'namfon'): void {
    if (typeof window === 'undefined') return;
    try {
      localStorage.setItem(STORAGE_KEYS.ORDERS + shopId, JSON.stringify(orders));
    } catch (e) {
      console.warn('LocalStorage quota exceeded or error while saving order:', e);
    }
  },

  // ── Device-Specific Orders Isolation ─────────────────────────────────────
  getMyOrderIds(): string[] {
    if (typeof window === 'undefined') return [];
    try {
      const data = localStorage.getItem('storefront_my_orders');
      if (data) {
        const parsed = JSON.parse(data);
        if (Array.isArray(parsed)) return parsed;
      }
      const last = localStorage.getItem('storefront_last_order_id');
      return last ? [last] : [];
    } catch {
      return [];
    }
  },

  recordMyOrder(orderId: string, customerPhone?: string): void {
    if (typeof window === 'undefined' || !orderId) return;
    try {
      const current = this.getMyOrderIds();
      if (!current.includes(orderId)) {
        current.unshift(orderId);
        localStorage.setItem('storefront_my_orders', JSON.stringify(current));
      }
      localStorage.setItem('storefront_last_order_id', orderId);
      localStorage.setItem('storefront_last_order_time', Date.now().toString());
      if (customerPhone && customerPhone.trim()) {
        localStorage.setItem('store_customer_phone', customerPhone.trim());
      }
    } catch (e) {
      console.warn('Failed to record my order in localStorage:', e);
    }
  },

  isMyOrder(orderId?: string | null, phone?: string | null): boolean {
    if (!orderId) return false;
    if (this.getMyOrderIds().includes(orderId)) return true;
    if (typeof window !== 'undefined' && phone) {
      const savedPhone = (localStorage.getItem('store_customer_phone') || '').replace(/\D/g, '');
      const cleanPhone = phone.replace(/\D/g, '');
      if (savedPhone && cleanPhone && savedPhone.length >= 7 && (cleanPhone.includes(savedPhone) || savedPhone.includes(cleanPhone))) {
        return true;
      }
    }
    return false;
  },

  async addOrder(
    order: StorefrontOrder,
    shopId: string = 'namfon',
    _idempotencyKey?: string
  ): Promise<StorefrontOrder> {
    if (!supabaseStorefront) {
      throw new Error('ບໍ່ສາມາດເຊື່ອມຕໍ່ເຊີບເວີສັ່ງຊື້ໄດ້');
    }

    const effectiveShopId = isNamfonShop(shopId) ? 'namfon' : (shopId || 'namfon').trim().toLowerCase();

    const { data: rpcRes, error: rpcErr } = await supabaseStorefront.rpc('create_storefront_order_atomic', {
      p_shop_id: effectiveShopId,
      p_customer: {
        customerName: order.customerName,
        customerPhone: order.customerPhone,
        province: order.province,
        district: order.district,
        villageAndDetails: order.villageAndDetails,
        shippingCarrier: order.shippingCarrier,
      },
      p_items: order.items,
      p_payment: {
        orderId: order.id,
        paymentMethod: order.paymentMethod,
        paymentSlipUrl: order.paymentSlipUrl || null,
        shippingFee: order.shippingFee,
        status: order.status,
        statusNote: order.statusNote || '',
      },
      p_idempotency_key: _idempotencyKey || null,
    });

    if (rpcErr || !rpcRes?.ok) {
      throw new Error(rpcErr?.message || 'ບັນທຶກອໍເດີບໍ່ສຳເລັດ ກະລຸນາລອງໃໝ່ອີກຄັ້ງ');
    }

    const savedOrder = rpcRes?.order ? mapDbToOrder(rpcRes.order) : order;

    // Save locally ONLY after confirmed server persistence (stock is already deducted atomically on server)
    const existing = this.getOrdersLocal(shopId).filter((o) => o.id !== savedOrder.id);
    this.saveOrdersLocal([savedOrder, ...existing].slice(0, 30), shopId);
    this.recordMyOrder(savedOrder.id, savedOrder.customerPhone);

    // Update local stock cache mirror without writing storefront_products from anon
    try {
      const allProds = this.getProductsLocal(shopId);
      let changed = false;
      for (const item of savedOrder.items) {
        const prod = allProds.find((p) => p.id === item.productId);
        if (prod) {
          const deductQty = item.quantity || 1;
          prod.stockQty = Math.max(0, (prod.stockQty || 0) - deductQty);
          prod.inStock = prod.stockQty > 0;
          changed = true;
        }
      }
      if (changed) {
        this.saveProductsLocal(allProds, shopId);
      }
    } catch {}

    broadcastNewOrderPlaced(savedOrder, shopId);

    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('storefront_order_updated', {
        detail: { orderId: savedOrder.id, status: savedOrder.status }
      }));
    }

    return savedOrder;
  },

  async updateOrderStatus(
    orderId: string,
    status?: StorefrontOrder['status'],
    note?: string,
    shopId: string = 'namfon'
  ): Promise<StorefrontOrder[]> {
    const orders = this.getOrdersLocal(shopId);
    const updated = orders.map((o) => {
      if (o.id === orderId) {
        return {
          ...o,
          status: status !== undefined ? status : o.status,
          statusNote: note !== undefined ? note : o.statusNote,
          updatedAt: new Date().toISOString(),
        };
      }
      return o;
    });
    this.saveOrdersLocal(updated, shopId);

    if (supabaseStorefront) {
      try {
        const updatePayload: any = { updated_at: new Date().toISOString() };
        if (status !== undefined) updatePayload.status = status;
        if (note !== undefined) updatePayload.status_note = note;

        const res = await supabaseStorefront
          .from('storefront_orders')
          .update(updatePayload)
          .eq('id', orderId);

        if (res.error) {
          console.error('Supabase update status error:', res.error);
        }
      } catch (err) {
        console.error('Failed to update order status in Supabase:', err);
      }
    }

    // Broadcast to all clients in real-time
    broadcastOrderStatusUpdate(orderId, status, note);

    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('storefront_order_updated', {
        detail: { orderId, status, note, updatedAt: new Date().toISOString() }
      }));
    }

    return updated;
  },

  async trackOrder(
    shopId: string = 'namfon',
    orderId: string,
    phone: string
  ): Promise<StorefrontOrder | null> {
    if (typeof window === 'undefined' || !supabaseStorefront) return null;
    const cleanId = (orderId || '').trim();
    const cleanPhone = (phone || '').replace(/\D/g, '');
    if (cleanId.length < 4 || cleanPhone.length < 7) return null;

    try {
      const effectiveShopId = isNamfonShop(shopId) ? 'namfon' : (shopId || 'namfon').trim().toLowerCase();
      const { data, error } = await supabaseStorefront.rpc('track_storefront_order', {
        p_shop_id: effectiveShopId,
        p_order_id: cleanId,
        p_phone: cleanPhone,
      });
      if (error || !data) return null;
      return mapDbToOrder(data);
    } catch {
      return null;
    }
  },

  async searchOrderDirect(queryText: string, shopId?: string): Promise<StorefrontOrder[]> {
    if (typeof window === 'undefined' || !supabaseStorefront || !queryText.trim()) return [];
    try {
      const q = queryText.trim().replace(/[,()*%\\]/g, '').slice(0, 64);
      if (!q) return [];
      let query = supabaseStorefront
        .from('storefront_orders')
        .select('*')
        .or(`id.ilike.%${q}%,customer_phone.ilike.%${q}%,customer_name.ilike.%${q}%`)
        .order('created_at', { ascending: false })
        .limit(20);

      if (shopId) {
        const safeShop = shopId.trim().toLowerCase().replace(/[^a-z0-9_-]/g, '');
        if (safeShop) query = query.eq('shop_id', safeShop);
      }

      const { data, error } = await query;

      if (!error && data) {
        return data.map((d: any) => mapDbToOrder(d));
      }
    } catch (err) {
      console.warn('Supabase searchOrderDirect error:', err);
    }
    return [];
  },

  // ── Settings ─────────────────────────────────────────────────────────────
  async fetchSettings(shopId: string = 'namfon'): Promise<StorefrontSettings> {
    if (typeof window === 'undefined') return DEFAULT_SETTINGS;

    if (supabaseStorefront) {
      try {
        const cleanShop = (shopId || 'namfon').trim().toLowerCase();
        // Try fetching settings for the specific shop ID
        let { data } = await supabaseStorefront
          .from('storefront_settings')
          .select('*')
          .eq('id', cleanShop)
          .maybeSingle();

        // If not found, and it's namfon or phone aliases, try namfon or 2055796816
        if (!data && isNamfonShop(cleanShop)) {
          const { data: altRes } = await supabaseStorefront
            .from('storefront_settings')
            .select('*')
            .or('id.eq.namfon,id.eq.2055796816,id.eq.main_settings')
            .maybeSingle();
          data = altRes;
        }

        // If not found, try 'main_settings' (ONLY for Namfon shop)
        if (!data && isNamfonShop(cleanShop)) {
          const mainRes = await supabaseStorefront
            .from('storefront_settings')
            .select('*')
            .eq('id', 'main_settings')
            .maybeSingle();
          data = mainRes.data;
        }

        // Fetch dedicated social settings row
        let { data: socialRow } = await supabaseStorefront
          .from('storefront_settings')
          .select('*')
          .eq('id', `social_${cleanShop}`)
          .maybeSingle();

        if (!socialRow && isNamfonShop(cleanShop)) {
          const { data: altSocial } = await supabaseStorefront
            .from('storefront_settings')
            .select('*')
            .or('id.eq.social_namfon,id.eq.social_2055796816,id.eq.social_main_settings')
            .maybeSingle();
          socialRow = altSocial;
        }

        // Always resolve public shop profile (covers shops that have no storefront_settings row yet)
        let shopLogo = '';
        let profileName = '';
        let profilePhone = '';
        let profileBcelQr = '';
        let profileBcelAccountName = '';
        let profileBcelAccountNumber = '';
        let hasPublicProfile = false;
        try {
          const { data: pubProf } = await supabaseStorefront.rpc('get_public_shop_profile', {
            p_shop_id: cleanShop,
          });
          if (pubProf && typeof pubProf === 'object') {
            const p = pubProf as Record<string, any>;
            if (p.shopLogo) shopLogo = toSafeHttpUrl(p.shopLogo);
            if (p.shopName && typeof p.shopName === 'string' && p.shopName.trim()) {
              profileName = p.shopName.trim();
              hasPublicProfile = true;
            }
            if (p.shopPhone && typeof p.shopPhone === 'string' && p.shopPhone.trim()) {
              if (isNamfonShop(cleanShop) || !isPrimaryAdminPhone(p.shopPhone)) {
                profilePhone = p.shopPhone.trim();
                hasPublicProfile = true;
              }
            }
            if (typeof p.bcelQrImage === 'string' && p.bcelQrImage.trim()) {
              profileBcelQr = toSafeHttpUrl(p.bcelQrImage.trim());
            }
            if (typeof p.bcelAccountName === 'string' && p.bcelAccountName.trim()) {
              profileBcelAccountName = p.bcelAccountName.trim();
            }
            if (typeof p.bcelAccountNumber === 'string' && p.bcelAccountNumber.trim()) {
              profileBcelAccountNumber = p.bcelAccountNumber.trim();
            }
          }
        } catch {}

        let facebookUrl = '';
        let tiktokShopUrl = '';
        let tiktokMainUrl = '';
        let instagramUrl = '';
        let showCategories = true;
        let enabledCategories: string[] = DEFAULT_CATEGORIES;
        let customCategories: string[] = [];

        if (socialRow) {
          try {
            if (socialRow.shop_notice && socialRow.shop_notice.startsWith('{')) {
              const parsed = JSON.parse(socialRow.shop_notice);
              facebookUrl = parsed.facebookUrl || '';
              tiktokShopUrl = parsed.tiktokShopUrl || '';
              tiktokMainUrl = parsed.tiktokMainUrl || '';
              instagramUrl = parsed.instagramUrl || '';
              if (parsed.showCategories !== undefined) {
                showCategories = Boolean(parsed.showCategories);
              }
              if (Array.isArray(parsed.enabledCategories)) {
                enabledCategories = parsed.enabledCategories;
              }
              if (Array.isArray(parsed.customCategories)) {
                customCategories = parsed.customCategories;
              }
            }
          } catch {}
          if (!facebookUrl && socialRow.shop_name) facebookUrl = socialRow.shop_name;
          if (!tiktokShopUrl && socialRow.shop_phone) {
            tiktokShopUrl = socialRow.shop_phone;
            tiktokMainUrl = socialRow.shop_phone;
          }
        }

        if (data || hasPublicProfile) {
          let loadedPhone = ((data?.shop_phone as string) || '').trim();
          const cleanP = loadedPhone.replace(/\D/g, '');
          if (isNamfonShop(cleanShop)) {
            if (!cleanP || cleanP === '2059234594' || cleanP === '02059234594') {
              loadedPhone = profilePhone || '020 5579 6816';
            }
          } else {
            if (profilePhone) {
              loadedPhone = profilePhone;
            } else if (isPrimaryAdminPhone(loadedPhone)) {
              loadedPhone = '';
            }
          }

          if (!shopLogo && typeof window !== 'undefined') {
            const localSlug = (localStorage.getItem('shopSlug') || '').trim().toLowerCase();
            if (isNamfonShop(cleanShop) || localSlug === cleanShop) {
              shopLogo = toSafeHttpUrl(localStorage.getItem('shopLogo')) || '';
            }
          }
          if (!shopLogo && isNamfonShop(cleanShop)) {
            shopLogo = DEFAULT_SETTINGS.shopLogo || '';
          }

          const mapped: StorefrontSettings = {
            shopName:
              (data?.shop_name as string) ||
              profileName ||
              (isNamfonShop(cleanShop) ? DEFAULT_SETTINGS.shopName : shopId),
            shopPhone: loadedPhone,
            shopNotice: (data?.shop_notice as string) || '',
            shopLogo,
            bcelAccountName: (data?.bcel_account_name as string) || profileBcelAccountName || '',
            bcelAccountNumber: (data?.bcel_account_number as string) || profileBcelAccountNumber || '',
            bcelQrImage: toSafeHttpUrl(data?.bcel_qr_image) || profileBcelQr || '',
            flatShippingFee: Number(data?.flat_shipping_fee ?? 0),
            freeShippingThreshold: Number(data?.free_shipping_threshold ?? 300000),
            showCategories,
            enabledCategories,
            customCategories,
            tiktokShopUrl: toSafeHttpUrl(tiktokShopUrl),
            facebookUrl: toSafeHttpUrl(facebookUrl),
            tiktokMainUrl: toSafeHttpUrl(tiktokMainUrl),
            instagramUrl: toSafeHttpUrl(instagramUrl),
          };
          this.saveSettingsLocal(mapped, shopId);
          return mapped;
        }
      } catch (err) {
        console.warn('Supabase fetch settings error:', err);
      }
    }

    return this.getSettingsLocal(shopId);
  },

  getSettingsLocal(shopId: string = 'namfon'): StorefrontSettings {
    const cleanShop = (shopId || 'namfon').trim().toLowerCase();
    const isNamfon = isNamfonShop(cleanShop);
    if (typeof window === 'undefined') {
      return isNamfon ? DEFAULT_SETTINGS : createEmptyShopSettings(cleanShop);
    }
    try {
      let data = localStorage.getItem(STORAGE_KEYS.SETTINGS + cleanShop);
      if (!data && isNamfon) {
        data = localStorage.getItem(STORAGE_KEYS.SETTINGS + 'namfon') ||
               localStorage.getItem(STORAGE_KEYS.SETTINGS + '2055796816') ||
               localStorage.getItem(STORAGE_KEYS.SETTINGS + '2059234594');
      }
      const baseDefaults = isNamfon ? DEFAULT_SETTINGS : createEmptyShopSettings(cleanShop);
      const settings: StorefrontSettings = data
        ? { ...baseDefaults, ...JSON.parse(data) }
        : { ...baseDefaults };

      // Auto-migrate old phone in local cache to 020 5579 6816 for Namfon ONLY
      const digits = (settings.shopPhone || '').replace(/\D/g, '');
      if (isNamfon && (digits === '2059234594' || digits === '02059234594' || !settings.shopPhone)) {
        settings.shopPhone = '020 5579 6816';
        this.saveSettingsLocal(settings, shopId);
      } else if (!isNamfon && (isPrimaryAdminPhone(settings.shopPhone) || !settings.shopPhone)) {
        const localSlug = (localStorage.getItem('shopSlug') || '').trim().toLowerCase();
        const localPhone = localSlug === cleanShop ? (localStorage.getItem('shopPhone') || '') : '';
        if (localPhone && !isPrimaryAdminPhone(localPhone)) {
          settings.shopPhone = localPhone;
        } else {
          settings.shopPhone = '';
        }
      }
      return settings;
    } catch {
      return isNamfon ? DEFAULT_SETTINGS : createEmptyShopSettings(cleanShop);
    }
  },

  saveSettingsLocal(settings: StorefrontSettings, shopId: string = 'namfon'): void {
    if (typeof window === 'undefined') return;
    try {
      const cleanShop = (shopId || 'namfon').trim().toLowerCase();
      const effectiveShopId = isNamfonShop(cleanShop) ? 'namfon' : cleanShop;
      if (effectiveShopId === 'namfon') {
        try {
          localStorage.removeItem(STORAGE_KEYS.SETTINGS + '2055796816');
          localStorage.removeItem(STORAGE_KEYS.SETTINGS + '2059234594');
        } catch {}
      }
      localStorage.setItem(STORAGE_KEYS.SETTINGS + effectiveShopId, JSON.stringify(settings));
    } catch (e) {
      console.warn('Safe saveSettingsLocal error:', e);
    }
  },

  async saveSettings(settings: StorefrontSettings, shopId: string = 'namfon'): Promise<void> {
    this.saveSettingsLocal(settings, shopId);

    if (supabaseStorefront) {
      try {
        const cleanShop = (shopId || 'namfon').trim().toLowerCase();

        // 1. Valid columns for main row in public.storefront_settings
        const mainPayload = {
          shop_name: settings.shopName,
          shop_phone: settings.shopPhone,
          shop_notice: settings.shopNotice,
          bcel_account_name: settings.bcelAccountName,
          bcel_account_number: settings.bcelAccountNumber,
          bcel_qr_image: settings.bcelQrImage,
          flat_shipping_fee: settings.flatShippingFee,
          free_shipping_threshold: settings.freeShippingThreshold,
          updated_at: new Date().toISOString(),
        };

        // Helper to strip dangerous URI schemes (javascript:, vbscript:, data:text/html)
        const sanitizeUrl = (u?: string): string => {
          const trimmed = (u || '').trim();
          if (!trimmed) return '';
          if (/^(javascript|vbscript|data):/i.test(trimmed)) return '';
          return trimmed;
        };

        // 2. Save social media links & metadata to social row
        const socialData = {
          facebookUrl: sanitizeUrl(settings.facebookUrl),
          tiktokShopUrl: sanitizeUrl(settings.tiktokShopUrl),
          tiktokMainUrl: sanitizeUrl(settings.tiktokMainUrl),
          instagramUrl: sanitizeUrl(settings.instagramUrl),
          showCategories: settings.showCategories ?? true,
          enabledCategories: settings.enabledCategories || DEFAULT_CATEGORIES,
          customCategories: settings.customCategories || [],
        };

        const socialPayload = {
          shop_name: sanitizeUrl(settings.facebookUrl),
          shop_phone: sanitizeUrl(settings.tiktokShopUrl || settings.tiktokMainUrl),
          shop_notice: JSON.stringify(socialData),
          updated_at: new Date().toISOString(),
        };

        // Save for cleanShop
        await Promise.all([
          supabaseStorefront.from('storefront_settings').upsert({
            id: cleanShop,
            ...mainPayload,
          }),
          supabaseStorefront.from('storefront_settings').upsert({
            id: `social_${cleanShop}`,
            ...socialPayload,
          }),
        ]);

        // Sync to aliases if namfon
        if (isNamfonShop(cleanShop)) {
          const syncIds = ['namfon', '2055796816', 'main_settings'];
          for (const sId of syncIds) {
            if (sId !== cleanShop) {
              await supabaseStorefront.from('storefront_settings').upsert({
                id: sId,
                ...mainPayload,
              });
              await supabaseStorefront.from('storefront_settings').upsert({
                id: `social_${sId}`,
                ...socialPayload,
              });
            }
          }
        }

        // Broadcast to all open tabs and devices for this shop in real-time
        broadcastSettingsUpdated(settings, cleanShop);
      } catch (err) {
        console.error('Failed to sync settings to Supabase:', err);
      }
    }
  },

  // ── Cart (Client Only) ───────────────────────────────────────────────────
  getCart(shopId: string = 'namfon'): CartItem[] {
    if (typeof window === 'undefined') return [];
    try {
      const data = localStorage.getItem(STORAGE_KEYS.CART + shopId);
      return data ? JSON.parse(data) : [];
    } catch {
      return [];
    }
  },

  saveCart(cart: CartItem[], shopId: string = 'namfon'): void {
    if (typeof window === 'undefined') return;
    try {
      localStorage.setItem(STORAGE_KEYS.CART + shopId, JSON.stringify(cart));
    } catch (e) {
      console.warn('saveCart localStorage error:', e);
    }
  },

  clearCart(shopId: string = 'namfon'): void {
    if (typeof window === 'undefined') return;
    try {
      localStorage.removeItem(STORAGE_KEYS.CART + shopId);
    } catch {}
  },

  // ── Favorites / Wishlist (Client Only) ───────────────────────────────────
  getFavorites(shopId: string = 'namfon'): string[] {
    if (typeof window === 'undefined') return [];
    try {
      const cleanShop = (shopId || 'namfon').trim().toLowerCase();
      const effectiveShopId = isNamfonShop(cleanShop) ? 'namfon' : cleanShop;
      let data = localStorage.getItem(STORAGE_KEYS.FAVORITES + effectiveShopId);
      if (!data && isNamfonShop(cleanShop)) {
        data = localStorage.getItem(STORAGE_KEYS.FAVORITES + 'namfon') ||
               localStorage.getItem(STORAGE_KEYS.FAVORITES + '2055796816');
      }
      return data ? JSON.parse(data) : [];
    } catch {
      return [];
    }
  },

  saveFavorites(favorites: string[], shopId: string = 'namfon'): void {
    if (typeof window === 'undefined') return;
    try {
      const cleanShop = (shopId || 'namfon').trim().toLowerCase();
      const effectiveShopId = isNamfonShop(cleanShop) ? 'namfon' : cleanShop;
      localStorage.setItem(STORAGE_KEYS.FAVORITES + effectiveShopId, JSON.stringify(favorites));
      window.dispatchEvent(
        new CustomEvent('storefront_favorites_updated', {
          detail: { favorites, shopId: effectiveShopId },
        })
      );
    } catch (e) {
      console.warn('Failed to save favorites to localStorage:', e);
    }
  },

  toggleFavorite(productId: string, shopId: string = 'namfon'): boolean {
    const list = this.getFavorites(shopId);
    const index = list.indexOf(productId);
    let isFavNow = false;
    let updated: string[];
    if (index > -1) {
      updated = list.filter((id) => id !== productId);
      isFavNow = false;
    } else {
      updated = [productId, ...list];
      isFavNow = true;
    }
    this.saveFavorites(updated, shopId);
    return isFavNow;
  },

  isFavorite(productId: string, shopId: string = 'namfon'): boolean {
    const list = this.getFavorites(shopId);
    return list.includes(productId);
  },

  // ── Visitor Log ──────────────────────────────────────────────────────────
  async recordVisitor(shopId: string = 'namfon', name: string = 'ລູກຄ້າທົ່ວໄປ', phone: string = ''): Promise<void> {
    if (typeof window === 'undefined') return;
    try {
      const isVip = name !== 'ລູກຄ້າທົ່ວໄປ' && name.trim().length > 0;
      const newEntry: VisitorLog = {
        id: `vis-${Date.now()}`,
        name: name.trim() || 'ລູກຄ້າທົ່ວໄປ',
        phone: phone.trim() || undefined,
        timestamp: new Date().toISOString(),
        isVip,
      };
      const key = `store_visitors_${shopId}`;
      const existing: VisitorLog[] = JSON.parse(localStorage.getItem(key) || '[]');
      const updated = [newEntry, ...existing.filter((v) => v.name !== newEntry.name || Date.now() - new Date(v.timestamp).getTime() > 180000)].slice(0, 30);
      localStorage.setItem(key, JSON.stringify(updated));

      if (supabaseStorefront) {
        const visitorId = `${newEntry.name}:${newEntry.phone || ''}`.slice(0, 80);
        await supabaseStorefront.rpc('record_storefront_visitor', {
          p_shop_id: isNamfonShop(shopId) ? 'namfon' : shopId,
          p_visitor_id: visitorId,
        });
      }
    } catch {}
  },

  async fetchVisitors(shopId: string = 'namfon'): Promise<VisitorLog[]> {
    if (typeof window === 'undefined') return [];
    try {
      if (supabaseStorefront) {
        const { data: note } = await supabaseStorefront
          .from('notes')
          .select('content')
          .eq('title', `___STORE_VISITORS___:${shopId}`)
          .maybeSingle();
        if (note && note.content) {
          const list = JSON.parse(note.content);
          localStorage.setItem(`store_visitors_${shopId}`, note.content);
          return list;
        }
      }
      return JSON.parse(localStorage.getItem(`store_visitors_${shopId}`) || '[]');
    } catch {
      return JSON.parse(localStorage.getItem(`store_visitors_${shopId}`) || '[]');
    }
  },
};

/**
 * Helper to compute the available stock for a product given a selected color and/or size.
 * Handles:
 * 1. Exact combination match: `${color}-${size}`
 * 2. If both color and size provided:
 *    - checks `${color}-${size}`
 *    - if not found, checks Math.min(stock(color), stock(size)) or either one
 * 3. Only color provided:
 *    - returns stock(color) if defined
 *    - OR sums all combination keys starting with `${color}-`
 * 4. Only size provided:
 *    - returns stock(size) if defined
 *    - OR sums all combination keys ending with `-${size}`
 * 5. Neither provided:
 *    - returns product.stockQty ?? 0
 */
export function getProductVariantStock(
  product?: StorefrontProduct | null,
  color?: string | null,
  size?: string | null
): number {
  if (!product) return 0;
  const vs = product.variantStock;
  const col = color?.trim();
  const sz = size?.trim();

  // If no variantStock defined, fallback to product.stockQty
  if (!vs || Object.keys(vs).length === 0) {
    return product.stockQty ?? 0;
  }

  // 1. Both color and size provided
  if (col && sz) {
    const comboKey = `${col}-${sz}`;
    if (vs[comboKey] !== undefined) {
      return vs[comboKey];
    }
    const colStock = vs[col];
    const szStock = vs[sz];
    if (colStock !== undefined && szStock !== undefined) {
      return Math.min(colStock, szStock);
    }
    if (colStock !== undefined) return colStock;
    if (szStock !== undefined) return szStock;
    return product.stockQty ?? 0;
  }

  // 2. Only color provided
  if (col) {
    if (vs[col] !== undefined) return vs[col];
    const comboKeys = Object.keys(vs).filter((k) => k.startsWith(`${col}-`));
    if (comboKeys.length > 0) {
      return comboKeys.reduce((acc, k) => acc + (vs[k] || 0), 0);
    }
    return product.stockQty ?? 0;
  }

  // 3. Only size provided
  if (sz) {
    if (vs[sz] !== undefined) return vs[sz];
    const comboKeys = Object.keys(vs).filter((k) => k.endsWith(`-${sz}`));
    if (comboKeys.length > 0) {
      return comboKeys.reduce((acc, k) => acc + (vs[k] || 0), 0);
    }
    return product.stockQty ?? 0;
  }

  // 4. Neither provided
  return product.stockQty ?? 0;
}
