-- ==============================================================================
-- MULTI-SHOP DATABASE UPGRADE (SUPABASE)
-- ອັບເກຣດຖານຂໍ້ມູນໃຫ້ຮອງຮັບລະບົບຫຼາຍຮ້ານຄ້າ (Multi-Shop / Multi-Tenant)
-- ==============================================================================

-- 1. Add shop_id to storefront_products (ເພີ່ມ shop_id ໃນຕາຕະລາງສິນຄ້າ)
ALTER TABLE public.storefront_products 
  ADD COLUMN IF NOT EXISTS shop_id TEXT NOT NULL DEFAULT 'namfon';

-- 2. Add shop_id to storefront_orders (ເພີ່ມ shop_id ໃນຕາຕະລາງອໍເດີ)
ALTER TABLE public.storefront_orders 
  ADD COLUMN IF NOT EXISTS shop_id TEXT NOT NULL DEFAULT 'namfon';

-- 3. Create indexes for fast lookup by shop_id (ສ້າງ Index ເພື່ອໃຫ້ດຶງຂໍ້ມູນໄວຂຶ້ນ)
CREATE INDEX IF NOT EXISTS idx_storefront_products_shop_id 
  ON public.storefront_products(shop_id);

CREATE INDEX IF NOT EXISTS idx_storefront_orders_shop_id 
  ON public.storefront_orders(shop_id);

-- 4. Update existing products and orders to belong to default shop 'namfon'
UPDATE public.storefront_products 
  SET shop_id = 'namfon' 
  WHERE shop_id IS NULL OR shop_id = 'main_settings';

UPDATE public.storefront_orders 
  SET shop_id = 'namfon' 
  WHERE shop_id IS NULL OR shop_id = 'main_settings';

-- 5. Seed default shop settings for 'namfon'
INSERT INTO public.storefront_settings (
  id, shop_name, shop_phone, shop_notice, bcel_account_name, bcel_account_number, bcel_qr_image, flat_shipping_fee, free_shipping_threshold
) VALUES (
  'namfon',
  'Namfon Shop (ຮ້ານນ້ຳຝົນ)',
  '+856 20 5555 8899',
  '🎉 ສັ່ງຊື້ຄົບ 300,000 ₭ ສົ່ງຟຣີທົ່ວປະເທດ! ຈັດສົ່ງໄວພາຍໃນ 1-2 ວັນ',
  'NAMFON SHOP',
  '010-12-00-01234567-001',
  'https://images.unsplash.com/photo-1595079672139-bf120d939a31?auto=format&fit=crop&w=600&q=80',
  20000,
  300000
) ON CONFLICT (id) DO NOTHING;
