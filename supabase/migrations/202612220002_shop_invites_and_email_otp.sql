-- ============================================================================
-- Migration: 202612220002_shop_invites_and_email_otp.sql
-- Purpose:   Support single-use shop registration invite links, Gmail/email
--            OTP verification, and email-based forgot-password reset.
-- Safety:    Idempotent. All invite/OTP tables are locked down with RLS
--            enabled and no anon/authenticated policies (Edge Function /
--            service_role only).
-- ============================================================================

BEGIN;

-- 1. Extend shop_accounts with optional owner email and owner display name
ALTER TABLE IF EXISTS public.shop_accounts
  ADD COLUMN IF NOT EXISTS email text DEFAULT '',
  ADD COLUMN IF NOT EXISTS owner_name text DEFAULT '';

CREATE UNIQUE INDEX IF NOT EXISTS idx_shop_accounts_email_unique
  ON public.shop_accounts (lower(trim(email)))
  WHERE email IS NOT NULL AND trim(email) <> '';

-- 2. Single-use shop registration invite links
CREATE TABLE IF NOT EXISTS public.shop_invites (
  token text PRIMARY KEY,
  note text NOT NULL DEFAULT '',
  allow_storefront boolean NOT NULL DEFAULT false,
  allow_chat_room boolean NOT NULL DEFAULT false,
  db_limit_mb integer NOT NULL DEFAULT 50 CHECK (db_limit_mb >= 1),
  img_limit_mb integer NOT NULL DEFAULT 100 CHECK (img_limit_mb >= 1),
  excess_fee_lak numeric NOT NULL DEFAULT 50000 CHECK (excess_fee_lak >= 0),
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'used', 'revoked')),
  expires_at timestamptz NOT NULL,
  created_by text NOT NULL DEFAULT '',
  used_by_email text NOT NULL DEFAULT '',
  used_by_phone text NOT NULL DEFAULT '',
  used_shop_slug text NOT NULL DEFAULT '',
  used_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_shop_invites_status_created
  ON public.shop_invites (status, created_at DESC);

-- 3. Short-lived hashed Email OTP records (for invite registration & password reset)
CREATE TABLE IF NOT EXISTS public.email_otps (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  purpose text NOT NULL CHECK (purpose IN ('register_invite', 'forgot_password')),
  email text NOT NULL,
  invite_token text NOT NULL DEFAULT '',
  code_hash text NOT NULL,
  attempts integer NOT NULL DEFAULT 0 CHECK (attempts >= 0),
  expires_at timestamptz NOT NULL,
  consumed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_email_otps_lookup
  ON public.email_otps (purpose, lower(email), invite_token, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_email_otps_expires
  ON public.email_otps (expires_at);

-- 4. Lock down private auth tables (Edge Function service_role access only)
ALTER TABLE public.shop_invites ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.email_otps ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.shop_invites FROM anon, authenticated;
REVOKE ALL ON TABLE public.email_otps FROM anon, authenticated;

COMMIT;
