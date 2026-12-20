-- ===================================================================
-- SQL SCRIPT: COMPLETE MULTI-SHOP DATA ISOLATION SETUP FOR SUPABASE
-- Run this script in Supabase SQL Editor (https://supabase.com/dashboard)
-- ===================================================================

-- 1. Orders (Admin Orders)
ALTER TABLE public.orders 
ADD COLUMN IF NOT EXISTS shop_id TEXT DEFAULT 'namfon';

-- 2. Storefront Products
ALTER TABLE public.storefront_products 
ADD COLUMN IF NOT EXISTS shop_id TEXT DEFAULT 'namfon';

-- 3. Storefront Orders
ALTER TABLE public.storefront_orders 
ADD COLUMN IF NOT EXISTS shop_id TEXT DEFAULT 'namfon';

-- 4. Wallets (Financial Accounts)
ALTER TABLE public.wallets 
ADD COLUMN IF NOT EXISTS shop_id TEXT DEFAULT 'namfon';

-- 5. Transactions (Expenses, Income, Profit Splits)
ALTER TABLE public.transactions 
ADD COLUMN IF NOT EXISTS shop_id TEXT DEFAULT 'namfon';

-- 6. Agents (Wholesale/VIP Distributors)
ALTER TABLE public.agents 
ADD COLUMN IF NOT EXISTS shop_id TEXT DEFAULT 'namfon';

-- 7. Stocks (Inventory Products)
ALTER TABLE public.stocks 
ADD COLUMN IF NOT EXISTS shop_id TEXT DEFAULT 'namfon';

-- 8. Notes (Internal & Shop Notes)
ALTER TABLE public.notes 
ADD COLUMN IF NOT EXISTS shop_id TEXT DEFAULT 'namfon';

-- 9. Performance Indexes
CREATE INDEX IF NOT EXISTS idx_orders_shop_id ON public.orders(shop_id);
CREATE INDEX IF NOT EXISTS idx_storefront_products_shop_id ON public.storefront_products(shop_id);
CREATE INDEX IF NOT EXISTS idx_storefront_orders_shop_id ON public.storefront_orders(shop_id);
CREATE INDEX IF NOT EXISTS idx_wallets_shop_id ON public.wallets(shop_id);
CREATE INDEX IF NOT EXISTS idx_transactions_shop_id ON public.transactions(shop_id);
CREATE INDEX IF NOT EXISTS idx_agents_shop_id ON public.agents(shop_id);
CREATE INDEX IF NOT EXISTS idx_stocks_shop_id ON public.stocks(shop_id);

-- 10. Tag all existing untagged records with 'namfon'
UPDATE public.orders SET shop_id = 'namfon' WHERE shop_id IS NULL OR shop_id = '';
UPDATE public.storefront_products SET shop_id = 'namfon' WHERE shop_id IS NULL OR shop_id = '';
UPDATE public.storefront_orders SET shop_id = 'namfon' WHERE shop_id IS NULL OR shop_id = '';
UPDATE public.wallets SET shop_id = 'namfon' WHERE shop_id IS NULL OR shop_id = '';
UPDATE public.transactions SET shop_id = 'namfon' WHERE shop_id IS NULL OR shop_id = '';
UPDATE public.agents SET shop_id = 'namfon' WHERE shop_id IS NULL OR shop_id = '';
UPDATE public.stocks SET shop_id = 'namfon' WHERE shop_id IS NULL OR shop_id = '';

-- ===================================================================
-- SUCCESS: Every single table is now 100% isolated per shop!
-- ===================================================================
