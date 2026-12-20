-- ============================================================================
-- PreOrder Shop System — Database Security & Integrity Hardening Script
-- Run this script once in Supabase Dashboard -> SQL Editor
-- ============================================================================

-- 1. Prevent accidental or unauthorized deletion of Primary Admin account & settings
CREATE OR REPLACE FUNCTION public.protect_critical_system_notes()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
BEGIN
  IF OLD.title IN (
    '___SHOP_USER_2055796816',
    '___SHOP_USER_02055796816',
    '___SYSTEM_SETTINGS___'
  ) THEN
    RAISE EXCEPTION 'Protected system record (%) cannot be deleted.', OLD.title;
  END IF;
  RETURN OLD;
END;
$$;

DROP TRIGGER IF EXISTS trg_protect_critical_system_notes ON public.notes;
CREATE TRIGGER trg_protect_critical_system_notes
BEFORE DELETE ON public.notes
FOR EACH ROW
EXECUTE FUNCTION public.protect_critical_system_notes();

-- 2. Performance & Security Lookup Indexes (idempotent)
CREATE INDEX IF NOT EXISTS idx_notes_title ON public.notes (title);
CREATE INDEX IF NOT EXISTS idx_orders_created_at ON public.orders (created_at DESC);
CREATE INDEX IF NOT EXISTS idx_stocks_created_at ON public.stocks (created_at DESC);
