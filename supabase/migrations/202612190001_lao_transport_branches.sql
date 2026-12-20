-- ============================================================================
-- Migration: 202612190001_lao_transport_branches.sql
-- Purpose:   Shared learned Laos transport branch directory (human-in-the-loop).
--            Admin approves/saves new branches from OrderBills; both Admin and
--            public /shipping autocomplete immediately benefit.
-- Safety:    Idempotent. Contains ONLY non-PII Laos geographic branch names.
-- ============================================================================

BEGIN;

CREATE TABLE IF NOT EXISTS public.lao_transport_branches (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  shop_id text NOT NULL DEFAULT 'namfon',
  village text NOT NULL,
  district text NOT NULL,
  province text NOT NULL,
  transport text,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- Prevent duplicate branch entries regardless of case or surrounding spaces
CREATE UNIQUE INDEX IF NOT EXISTS idx_lao_transport_branches_unique_addr
  ON public.lao_transport_branches (
    lower(trim(village)),
    lower(trim(district)),
    lower(trim(province))
  );

CREATE INDEX IF NOT EXISTS idx_lao_transport_branches_province_created
  ON public.lao_transport_branches (province, created_at DESC);

ALTER TABLE public.lao_transport_branches ENABLE ROW LEVEL SECURITY;

-- Public read-only access (non-PII Laos branch catalog used by /shipping autocomplete)
DROP POLICY IF EXISTS lao_branches_public_read ON public.lao_transport_branches;
CREATE POLICY lao_branches_public_read ON public.lao_transport_branches
  FOR SELECT TO anon, authenticated
  USING (true);

-- Authenticated shop members can insert/update/delete branches for their shop
DROP POLICY IF EXISTS lao_branches_shop_insert ON public.lao_transport_branches;
CREATE POLICY lao_branches_shop_insert ON public.lao_transport_branches
  FOR INSERT TO authenticated
  WITH CHECK (public.is_shop_member(shop_id));

DROP POLICY IF EXISTS lao_branches_shop_update ON public.lao_transport_branches;
CREATE POLICY lao_branches_shop_update ON public.lao_transport_branches
  FOR UPDATE TO authenticated
  USING (public.is_shop_member(shop_id))
  WITH CHECK (public.is_shop_member(shop_id));

DROP POLICY IF EXISTS lao_branches_shop_delete ON public.lao_transport_branches;
CREATE POLICY lao_branches_shop_delete ON public.lao_transport_branches
  FOR DELETE TO authenticated
  USING (public.is_shop_member(shop_id));

GRANT SELECT ON public.lao_transport_branches TO anon, authenticated;
GRANT INSERT, UPDATE, DELETE ON public.lao_transport_branches TO authenticated;

COMMIT;
