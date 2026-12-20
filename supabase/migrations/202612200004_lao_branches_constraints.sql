-- ============================================================================
-- Migration: 202612200004_lao_branches_constraints.sql
-- Purpose:   Enforce clean length/non-empty data quality constraints on
--            shared `public.lao_transport_branches` catalog.
-- ============================================================================

BEGIN;

ALTER TABLE public.lao_transport_branches
  DROP CONSTRAINT IF EXISTS chk_lao_branches_village_len,
  DROP CONSTRAINT IF EXISTS chk_lao_branches_district_len,
  DROP CONSTRAINT IF EXISTS chk_lao_branches_province_len;

ALTER TABLE public.lao_transport_branches
  ADD CONSTRAINT chk_lao_branches_village_len CHECK (char_length(trim(village)) BETWEEN 2 AND 120),
  ADD CONSTRAINT chk_lao_branches_district_len CHECK (char_length(trim(district)) BETWEEN 2 AND 80),
  ADD CONSTRAINT chk_lao_branches_province_len CHECK (char_length(trim(province)) BETWEEN 2 AND 80);

COMMIT;
