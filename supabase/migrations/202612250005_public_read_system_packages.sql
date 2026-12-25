-- Migration: 202612250005_public_read_system_packages.sql
-- Purpose:
--   Allow all tenant shops (authenticated & anon) to read the primary admin's
--   `___SYSTEM_PACKAGES___` configuration note so every shop sees the live vertical package catalog.
--   Writes remain strictly restricted to the primary admin shop (`namfon`) via `notes_shop_scoped`.

DROP POLICY IF EXISTS notes_read_system_packages ON public.notes;
CREATE POLICY notes_read_system_packages ON public.notes
  FOR SELECT TO anon, authenticated
  USING (title = '___SYSTEM_PACKAGES___');
