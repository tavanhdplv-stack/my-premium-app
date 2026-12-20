-- ==============================================================================
-- STOREFRONT E-COMMERCE DATABASE SCHEMA (SUPABASE)
-- ລະບົບຖານຂໍ້ມູນຮ້ານຄ້າອອນລາຍສຳລັບລູກຄ້າ (ແຍກອິດສະຫຼະ 100%)
-- ==============================================================================

-- 1. Create table: storefront_products (ຕາຕະລາງສິນຄ້າ)
CREATE TABLE IF NOT EXISTS public.storefront_products (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  category TEXT NOT NULL DEFAULT 'ອື່ນໆ',
  price NUMERIC NOT NULL DEFAULT 0,
  original_price NUMERIC,
  image TEXT NOT NULL,
  images JSONB DEFAULT '[]'::jsonb,
  description TEXT DEFAULT '',
  in_stock BOOLEAN DEFAULT true,
  stock_qty INTEGER DEFAULT 0,
  sizes JSONB DEFAULT '[]'::jsonb,
  colors JSONB DEFAULT '[]'::jsonb,
  is_featured BOOLEAN DEFAULT false,
  is_new BOOLEAN DEFAULT false,
  rating NUMERIC DEFAULT 5.0,
  sold_count INTEGER DEFAULT 0,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- 2. Create table: storefront_orders (ຕາຕະລາງອໍເດີລູກຄ້າ)
CREATE TABLE IF NOT EXISTS public.storefront_orders (
  id TEXT PRIMARY KEY,
  customer_name TEXT NOT NULL,
  customer_phone TEXT NOT NULL,
  province TEXT NOT NULL,
  district TEXT NOT NULL,
  village_and_details TEXT NOT NULL,
  shipping_carrier TEXT NOT NULL,
  payment_method TEXT NOT NULL CHECK (payment_method IN ('bcel_qr', 'cod')),
  payment_slip_url TEXT,
  items JSONB NOT NULL DEFAULT '[]'::jsonb,
  subtotal NUMERIC NOT NULL DEFAULT 0,
  shipping_fee NUMERIC NOT NULL DEFAULT 0,
  total_amount NUMERIC NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'preparing', 'shipping', 'completed', 'cancelled')),
  status_note TEXT DEFAULT '',
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- 3. Create table: storefront_settings (ຕາຕະລາງຕັ້ງຄ່າຮ້ານຄ້າ)
CREATE TABLE IF NOT EXISTS public.storefront_settings (
  id TEXT PRIMARY KEY DEFAULT 'main_settings',
  shop_name TEXT NOT NULL DEFAULT 'Tavan Online Shop (ຕາວັນ ຊັອບ)',
  shop_phone TEXT NOT NULL DEFAULT '+856 20 5555 8899',
  shop_notice TEXT DEFAULT '🎉 ສັ່ງຊື້ຄົບ 300,000 ₭ ສົ່ງຟຣີທົ່ວປະເທດ! ຈັດສົ່ງໄວພາຍໃນ 1-2 ວັນ',
  bcel_account_name TEXT DEFAULT 'TAVAN SHOP SOLE CO., LTD',
  bcel_account_number TEXT DEFAULT '010-12-00-01234567-001',
  bcel_qr_image TEXT DEFAULT 'https://images.unsplash.com/photo-1595079672139-bf120d939a31?auto=format&fit=crop&w=600&q=80',
  flat_shipping_fee NUMERIC DEFAULT 20000,
  free_shipping_threshold NUMERIC DEFAULT 300000,
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- ==============================================================================
-- ROW LEVEL SECURITY (RLS) POLICIES
-- ເປີດສິດໃຫ້ລູກຄ້າໜ້າຮ້ານສາມາດເບິ່ງສິນຄ້າ ແລະ ສົ່ງອໍເດີໄດ້ຢ່າງປອດໄພ
-- ==============================================================================

ALTER TABLE public.storefront_products ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.storefront_orders ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.storefront_settings ENABLE ROW LEVEL SECURITY;

-- Products: Everyone can read products, and authenticated/anon users can manage products
CREATE POLICY "Allow public read storefront_products"
  ON public.storefront_products FOR SELECT USING (true);

CREATE POLICY "Allow public all storefront_products"
  ON public.storefront_products FOR ALL USING (true) WITH CHECK (true);

-- Orders: Everyone can create orders, read their orders, and update status
CREATE POLICY "Allow public insert storefront_orders"
  ON public.storefront_orders FOR INSERT WITH CHECK (true);

CREATE POLICY "Allow public select storefront_orders"
  ON public.storefront_orders FOR SELECT USING (true);

CREATE POLICY "Allow public update storefront_orders"
  ON public.storefront_orders FOR UPDATE USING (true) WITH CHECK (true);

-- Settings: Everyone can read settings, and update settings
CREATE POLICY "Allow public read storefront_settings"
  ON public.storefront_settings FOR SELECT USING (true);

CREATE POLICY "Allow public update storefront_settings"
  ON public.storefront_settings FOR ALL USING (true) WITH CHECK (true);

-- ==============================================================================
-- INITIAL SEED DATA (ຂໍ້ມູນສິນຄ້າເລີ່ມຕົ້ນ)
-- ==============================================================================

-- Seed Settings
INSERT INTO public.storefront_settings (
  id, shop_name, shop_phone, shop_notice, bcel_account_name, bcel_account_number, bcel_qr_image, flat_shipping_fee, free_shipping_threshold
) VALUES (
  'main_settings',
  'Tavan Online Shop (ຕາວັນ ຊັອບ)',
  '+856 20 5555 8899',
  '🎉 ສັ່ງຊື້ຄົບ 300,000 ₭ ສົ່ງຟຣີທົ່ວປະເທດ! ຈັດສົ່ງໄວພາຍໃນ 1-2 ວັນ',
  'TAVAN SHOP SOLE CO., LTD',
  '010-12-00-01234567-001',
  'https://images.unsplash.com/photo-1595079672139-bf120d939a31?auto=format&fit=crop&w=600&q=80',
  20000,
  300000
) ON CONFLICT (id) DO NOTHING;

-- Seed Products
INSERT INTO public.storefront_products (
  id, name, category, price, original_price, image, images, description, in_stock, stock_qty, sizes, colors, is_featured, is_new, rating, sold_count
) VALUES
(
  'prod-001',
  'ເສື້ອຍືດ Premium Oversize Cotton 100%',
  'ເສື້ອຜ້າ',
  135000,
  165000,
  'https://images.unsplash.com/photo-1521572267360-ee0c2909d518?auto=format&fit=crop&w=800&q=80',
  '["https://images.unsplash.com/photo-1521572267360-ee0c2909d518?auto=format&fit=crop&w=800&q=80", "https://images.unsplash.com/photo-1583743814966-8936f5b7be1a?auto=format&fit=crop&w=800&q=80"]'::jsonb,
  'ເສື້ອຍືດໂອເວີໄຊສ໌ຊົງຍີ່ປຸ່ນ ຜ້າຄັອດຕອນແທ້ 100% ຜ້ານຸ້ມໃສ່ສະບາຍ ບໍ່ຮ້ອນ ລະບາຍອາກາດໄດ້ດີຫຼາຍ ເໝາະສຳລັບໃສ່ທ່ຽວ ຫຼື ໃສ່ປະຈຳວັນ.',
  true,
  45,
  '["S", "M", "L", "XL", "2XL"]'::jsonb,
  '["ຂາວ (White)", "ດຳ (Black)", "ເທົາ (Grey)"]'::jsonb,
  true,
  true,
  4.9,
  128
),
(
  'prod-002',
  'ເກີບຜ້າໃບ Retro Minimalist Sneaker',
  'ເກີບ',
  290000,
  350000,
  'https://images.unsplash.com/photo-1549298916-b41d501d3772?auto=format&fit=crop&w=800&q=80',
  '["https://images.unsplash.com/photo-1549298916-b41d501d3772?auto=format&fit=crop&w=800&q=80"]'::jsonb,
  'ເກີບສະນີກເກີຊົງມິນິມໍລ ພື້ນນຸ້ມຮອງຮັບແຮງກະແທກໄດ້ດີ ໃສ່ຍ່າງສະບາຍຕະຫຼອດມື້ ດີໄຊន៍ທັນສະໄໝ ເຂົ້າໄດ້ກັບທຸກຊຸດ.',
  true,
  28,
  '["38", "39", "40", "41", "42", "43", "44"]'::jsonb,
  '["ຂາວຄຣີມ (Off White)", "ດຳ-ຂາວ (Black/White)"]'::jsonb,
  true,
  false,
  4.8,
  89
),
(
  'prod-003',
  'ກະເປົາສະພາຍຂ້າງ Canvas Crossbody Bag',
  'ກະເປົາ',
  175000,
  220000,
  'https://images.unsplash.com/photo-1553062407-98eeb64c6a62?auto=format&fit=crop&w=800&q=80',
  '["https://images.unsplash.com/photo-1553062407-98eeb64c6a62?auto=format&fit=crop&w=800&q=80"]'::jsonb,
  'ກະເປົາຜ້າແຄນວາດຢ່າງດີ ກັນລະອອງນ້ຳ ມີຊ່ອງໃສ່ເຄື່ອງຫຼາຍຊ່ອງ ໃສ່ iPad ແລະ ຂອງໃຊ້ສ່ວນຕົວໄດ້ຄົບຄັນ ສາຍປັບລະດັບໄດ້.',
  true,
  34,
  '[]'::jsonb,
  '["ສີຄາກີ (Khaki)", "ສີດຳ (Black)", "ສີຂຽວຂີ້ມ້າ (Olive)"]'::jsonb,
  true,
  false,
  4.7,
  65
),
(
  'prod-004',
  'ຫູຟັງບລູທູດໄຮ້ສາຍ Wireless Earbuds ANC',
  'ອຸປະກອນໄອທີ',
  380000,
  480000,
  'https://images.unsplash.com/photo-1590658268037-6bf12165a8df?auto=format&fit=crop&w=800&q=80',
  '["https://images.unsplash.com/photo-1590658268037-6bf12165a8df?auto=format&fit=crop&w=800&q=80"]'::jsonb,
  'ຫູຟັງບລູທູດລຸ້ນໃໝ່ ມີລະບົບຕັດສຽງລົບກວນ ANC ສຽງເບສແໜ້ນ ຄົມຊັດ ແບັດເຕີຣີໃຊ້ງານໄດ້ຍາວນານເຖິງ 28 ຊົ່ວໂມງ ພ້ອມກ່ອງສາກ.',
  true,
  19,
  '[]'::jsonb,
  '["ສີຂາວ (White)", "ສີດຳ (Black)"]'::jsonb,
  true,
  true,
  4.9,
  142
),
(
  'prod-005',
  'ໂມງອັດສະລິຍະ Smart Watch Sport Fitness',
  'ອຸປະກອນໄອທີ',
  450000,
  590000,
  'https://images.unsplash.com/photo-1523275335684-37898b6baf30?auto=format&fit=crop&w=800&q=80',
  '["https://images.unsplash.com/photo-1523275335684-37898b6baf30?auto=format&fit=crop&w=800&q=80"]'::jsonb,
  'ໂມງ Smartwatch ວັດກຳມະຈອນ, ຕິດຕາມການນອນ, ນັບກ້າວຍ່າງ ແລະ ໂໝດອອກກຳລັງກາຍຫຼາຍກວ່າ 50 ໂໝດ ກັນນ້ຳລະດັບ IP68 ແຈ້ງເຕືອນສາຍໂທເຂົ້າ.',
  true,
  15,
  '[]'::jsonb,
  '["ດຳ (Midnight Black)", "ເງິນ (Silver)"]'::jsonb,
  false,
  false,
  4.8,
  76
),
(
  'prod-006',
  'ແວ່ນຕາກັນແດດ Polarized Classic UV400',
  'ຄວາມງາມ',
  145000,
  195000,
  'https://images.unsplash.com/photo-1511499767150-a48a237f0083?auto=format&fit=crop&w=800&q=80',
  '["https://images.unsplash.com/photo-1511499767150-a48a237f0083?auto=format&fit=crop&w=800&q=80"]'::jsonb,
  'ແວ່ນຕາກັນແດດເລນ Polarized ຕັດແສງສະທ້ອນ ປ້ອງກັນລັງສີ UV400 ແທ້ 100% ນ້ຳໜັກເບົາ ໃສ່ຂັບລົດ ຫຼື ທ່ຽວທະເລ ຖ່າຍຮູບງາມ.',
  true,
  50,
  '[]'::jsonb,
  '["ກອບດຳ (Black)", "ກອບລາຍກະ (Tortoise)"]'::jsonb,
  false,
  false,
  4.6,
  94
),
(
  'prod-007',
  'ເສື້ອກັນໜາວ Hoodie Fleece Premium Warmth',
  'ເສື້ອຜ້າ',
  240000,
  290000,
  'https://images.unsplash.com/photo-1556905055-8f358a7a47b2?auto=format&fit=crop&w=800&q=80',
  '["https://images.unsplash.com/photo-1556905055-8f358a7a47b2?auto=format&fit=crop&w=800&q=80"]'::jsonb,
  'ເສື້ອຮູດດີ້ຜ້າຟຣີດດ້ານໃນ ນຸ້ມອຸ່ນສະບາຍ ບໍ່ຄັນ ຊົງຫຼວມພໍດີຕົວ ໃສ່ໃນຫ້ອງແອ ຫຼື ທ່ຽວຕ່າງແຂວງ/ຕ່າງປະເທດໄດ້ດີຫຼາຍ.',
  true,
  22,
  '["M", "L", "XL", "2XL"]'::jsonb,
  '["ຂຽວມິນທ໌ (Mint)", "ເທົາເຂັ້ມ (Dark Grey)", "ຄຣີມ (Cream)"]'::jsonb,
  false,
  false,
  4.9,
  53
),
(
  'prod-008',
  'ກະຕິກນ້ຳເກັບອຸນຫະພູມ Vacuum Flask 1000ml',
  'ອື່ນໆ',
  110000,
  150000,
  'https://images.unsplash.com/photo-1602143407151-7111542de6e8?auto=format&fit=crop&w=800&q=80',
  '["https://images.unsplash.com/photo-1602143407151-7111542de6e8?auto=format&fit=crop&w=800&q=80"]'::jsonb,
  'ກະຕິກນ້ຳສະແຕນເລດ 316 Food Grade ເກັບຄວາມເຢັນໄດ້ 24 ຊົ່ວໂມງ ເກັບຄວາມຮ້ອນໄດ້ 12 ຊົ່ວໂມງ ພ້ອມຫູຫິ້ວແຂງແຮງ ບໍ່ຮົ່ວຊຶມ.',
  true,
  40,
  '[]'::jsonb,
  '["ດຳ (Matte Black)", "ຂາວ (White)", "ຟ້າ (Ocean Blue)"]'::jsonb,
  false,
  false,
  4.7,
  112
)
ON CONFLICT (id) DO UPDATE SET
  name = EXCLUDED.name,
  price = EXCLUDED.price,
  image = EXCLUDED.image,
  stock_qty = EXCLUDED.stock_qty;
