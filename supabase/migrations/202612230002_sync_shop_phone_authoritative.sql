-- Migration: 202612230002_sync_shop_phone_authoritative.sql
-- Purpose:
--   1. Make public.shop_accounts.phone the authoritative phone number in
--      public.get_public_shop_profile so stale ___SYSTEM_SETTINGS* notes or
--      stale public_shop_profiles rows never overwrite a shop's newly changed phone.
--   2. Backfill/sync any mismatched phone numbers in public.public_shop_profiles,
--      public.notes (___SYSTEM_SETTINGS_*), and public.storefront_settings from
--      public.shop_accounts.

CREATE OR REPLACE FUNCTION public.get_public_shop_profile(p_shop_id text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_slug text;
  v_is_namfon boolean;
  v_prof record;
  v_acct record;
  v_note_content text;
  v_s jsonb := '{}'::jsonb;
  v_shop_name text := '';
  v_shop_phone text := '';
  v_acct_phone text := '';
  v_shop_logo text := '';
  v_bcel_qr text := '';
  v_bcel_name text := '';
  v_bcel_num text := '';
  v_transport_phones jsonb := '{"anousith":"","hal":""}'::jsonb;
  v_allow_sf boolean := false;
  v_note_phone text;
  v_digits text;
BEGIN
  v_slug := lower(regexp_replace(coalesce(trim(p_shop_id), 'namfon'), '[^a-zA-Z0-9_-]', '', 'g'));
  IF v_slug = '' OR v_slug IN ('namfon', 'main_settings', '2055796816', '02055796816') THEN
    v_slug := 'namfon';
  END IF;
  v_is_namfon := (v_slug = 'namfon');

  -- 1) Load registered shop account (authoritative account phone + base metadata)
  SELECT shop_name, phone, allow_storefront
  INTO v_acct
  FROM public.shop_accounts
  WHERE shop_slug = v_slug
  LIMIT 1;

  IF FOUND THEN
    v_shop_name := coalesce(nullif(trim(v_acct.shop_name), ''), v_shop_name);
    v_acct_phone := coalesce(nullif(trim(v_acct.phone), ''), '');
    IF v_acct_phone <> '' THEN
      v_shop_phone := v_acct_phone;
    END IF;
    v_allow_sf := coalesce(v_acct.allow_storefront, v_is_namfon);
  END IF;

  -- 2) Overlay public_shop_profiles if present (phone only if shop_accounts has none)
  SELECT shop_name, shop_phone, shop_logo, allow_storefront, transport_phones
  INTO v_prof
  FROM public.public_shop_profiles
  WHERE shop_id = v_slug
  LIMIT 1;

  IF FOUND THEN
    IF nullif(trim(coalesce(v_prof.shop_name, '')), '') IS NOT NULL THEN
      v_shop_name := trim(v_prof.shop_name);
    END IF;
    IF v_acct_phone = '' AND nullif(trim(coalesce(v_prof.shop_phone, '')), '') IS NOT NULL THEN
      v_digits := regexp_replace(v_prof.shop_phone, '\D', '', 'g');
      IF v_is_namfon OR v_digits NOT IN ('2055796816', '02055796816', '8562055796816') THEN
        v_shop_phone := trim(v_prof.shop_phone);
      END IF;
    END IF;
    v_shop_logo := coalesce(nullif(trim(v_prof.shop_logo), ''), v_shop_logo);
    v_allow_sf := coalesce(v_prof.allow_storefront, v_allow_sf, v_is_namfon);
    IF v_prof.transport_phones IS NOT NULL AND jsonb_typeof(v_prof.transport_phones) = 'object' THEN
      v_transport_phones := v_prof.transport_phones;
    END IF;
  END IF;

  -- 3) Merge safe branding fields from ___SYSTEM_SETTINGS* note (strictly whitelisted keys only)
  --    Note: phone only fills in when shop_accounts.phone is absent so stale notes never override changed phone.
  SELECT content INTO v_note_content
  FROM public.notes
  WHERE title = CASE WHEN v_is_namfon THEN '___SYSTEM_SETTINGS___' ELSE '___SYSTEM_SETTINGS_' || v_slug || '___' END
  LIMIT 1;

  IF v_note_content IS NULL AND v_is_namfon THEN
    SELECT content INTO v_note_content
    FROM public.notes
    WHERE title = '___SYSTEM_SETTINGS_namfon___'
    LIMIT 1;
  END IF;

  IF v_note_content IS NOT NULL AND v_note_content ~ '^\s*\{' THEN
    BEGIN
      v_s := v_note_content::jsonb;
      IF nullif(trim(coalesce(v_s ->> 'shopName', '')), '') IS NOT NULL THEN
        v_shop_name := trim(v_s ->> 'shopName');
      END IF;
      IF v_acct_phone = '' THEN
        v_note_phone := nullif(trim(coalesce(v_s ->> 'shopPhone', '')), '');
        IF v_note_phone IS NOT NULL THEN
          v_digits := regexp_replace(v_note_phone, '\D', '', 'g');
          IF v_is_namfon OR v_digits NOT IN ('2055796816', '02055796816', '8562055796816') THEN
            v_shop_phone := v_note_phone;
          END IF;
        END IF;
      END IF;
      IF nullif(trim(coalesce(v_s ->> 'shopLogo', '')), '') IS NOT NULL THEN
        v_shop_logo := trim(v_s ->> 'shopLogo');
      END IF;
      IF nullif(trim(coalesce(v_s ->> 'bcelQrImage', '')), '') IS NOT NULL THEN
        v_bcel_qr := trim(v_s ->> 'bcelQrImage');
      END IF;
      IF nullif(trim(coalesce(v_s ->> 'bcelAccountName', '')), '') IS NOT NULL THEN
        v_bcel_name := trim(v_s ->> 'bcelAccountName');
      END IF;
      IF nullif(trim(coalesce(v_s ->> 'bcelAccountNumber', '')), '') IS NOT NULL THEN
        v_bcel_num := trim(v_s ->> 'bcelAccountNumber');
      END IF;
      IF v_s ? 'transportPhones' AND jsonb_typeof(v_s -> 'transportPhones') = 'object' THEN
        v_transport_phones := jsonb_build_object(
          'anousith', coalesce(trim(v_s -> 'transportPhones' ->> 'anousith'), ''),
          'hal', coalesce(trim(v_s -> 'transportPhones' ->> 'hal'), '')
        );
      END IF;
    EXCEPTION WHEN others THEN
      NULL;
    END;
  END IF;

  -- 4) Final safety check: never leak primary admin phone to non-namfon shops
  IF NOT v_is_namfon THEN
    v_digits := regexp_replace(coalesce(v_shop_phone, ''), '\D', '', 'g');
    IF v_digits = '' OR v_digits IN ('2055796816', '02055796816', '8562055796816') THEN
      v_shop_phone := coalesce(nullif(v_acct_phone, ''), '');
    END IF;
  END IF;

  RETURN jsonb_build_object(
    'shopSlug', v_slug,
    'shopName', coalesce(nullif(v_shop_name, ''), CASE WHEN v_is_namfon THEN 'ຮ້ານ ນໍ້າຝົນ' ELSE 'PreOrder' END),
    'shopPhone', coalesce(v_shop_phone, ''),
    'shopLogo', coalesce(v_shop_logo, ''),
    'allowStorefront', CASE WHEN v_is_namfon THEN true ELSE v_allow_sf END,
    'bcelQrImage', coalesce(v_bcel_qr, ''),
    'bcelAccountName', coalesce(v_bcel_name, ''),
    'bcelAccountNumber', coalesce(v_bcel_num, ''),
    'transportPhones', v_transport_phones
  );
END;
$function$;

REVOKE ALL ON FUNCTION public.get_public_shop_profile(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_public_shop_profile(text) TO anon, authenticated, service_role;

-- 2) One-time sync of stale phone numbers from authoritative shop_accounts into
--    public_shop_profiles, notes (___SYSTEM_SETTINGS_*), and storefront_settings.
DO $$
DECLARE
  r record;
  v_digits text;
  v_formatted text;
  v_note record;
  v_obj jsonb;
BEGIN
  FOR r IN SELECT shop_slug, shop_name, phone, allow_storefront, allow_stock_catalog FROM public.shop_accounts LOOP
    v_digits := regexp_replace(coalesce(r.phone, ''), '\D', '', 'g');
    IF v_digits ~ '^20\d{8}$' THEN
      v_formatted := '0' || substr(v_digits, 1, 2) || ' ' || substr(v_digits, 3, 4) || ' ' || substr(v_digits, 7, 4);
    ELSIF v_digits ~ '^30\d{7,8}$' THEN
      v_formatted := '0' || substr(v_digits, 1, 2) || ' ' || substr(v_digits, 3, 3) || ' ' || substr(v_digits, 6);
    ELSE
      v_formatted := coalesce(r.phone, '');
    END IF;

    IF v_digits <> '' THEN
      -- Sync public_shop_profiles
      UPDATE public.public_shop_profiles
      SET shop_phone = r.phone, updated_at = now()
      WHERE shop_id = r.shop_slug
        AND coalesce(regexp_replace(shop_phone, '\D', '', 'g'), '') <> v_digits;

      -- Sync storefront_settings
      UPDATE public.storefront_settings
      SET shop_phone = v_formatted, updated_at = now()
      WHERE id = r.shop_slug
        AND coalesce(regexp_replace(shop_phone, '\D', '', 'g'), '') NOT IN (v_digits, '0' || v_digits);

      -- Sync ___SYSTEM_SETTINGS_<slug>___ (and ___SYSTEM_SETTINGS___ for namfon)
      FOR v_note IN
        SELECT id, content
        FROM public.notes
        WHERE content ~ '^\s*\{'
          AND (
            title = '___SYSTEM_SETTINGS_' || r.shop_slug || '___'
            OR (r.shop_slug = 'namfon' AND title IN ('___SYSTEM_SETTINGS___', '___SYSTEM_SETTINGS_2055796816___'))
          )
      LOOP
        BEGIN
          v_obj := v_note.content::jsonb;
          IF coalesce(regexp_replace(coalesce(v_obj ->> 'shopPhone', ''), '\D', '', 'g'), '') NOT IN (v_digits, '0' || v_digits) THEN
            v_obj := (v_obj - 'phone') || jsonb_build_object('shopPhone', v_formatted);
            UPDATE public.notes SET content = v_obj::text WHERE id = v_note.id;
          END IF;
        EXCEPTION WHEN others THEN
          NULL;
        END;
      END LOOP;
    END IF;
  END LOOP;
END;
$$;
