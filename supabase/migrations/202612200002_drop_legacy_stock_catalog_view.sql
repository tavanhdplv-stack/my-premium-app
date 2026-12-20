-- ============================================================================
-- Migration: 202612200002_drop_legacy_stock_catalog_view.sql
-- Purpose:   Drop legacy SECURITY DEFINER view `public.stock_catalog` now that
--            all clients use `public.get_public_stock_catalog(p_shop_id)` RPC.
--            Clears the final Supabase Security Advisor ERROR.
-- ============================================================================

DROP VIEW IF EXISTS public.stock_catalog;
