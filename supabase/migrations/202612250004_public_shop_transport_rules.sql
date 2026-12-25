-- Migration: 202612250004_public_shop_transport_rules.sql
-- Purpose:
--   Preserve per-carrier `paymentRules` (cod / deposit + depositAmount / full) inside
--   `transportPhones` returned by `public.get_public_shop_profile(p_shop_id)`.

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
  v_note_alt_content text;
  v_s jsonb := '{}'::jsonb;
  v_s_alt jsonb := '{}'::jsonb;
  v_shop_name text := '';
  v_shop_phone text := '';
  v_acct_phone text := '';
  v_shop_logo text := '';
  v_bcel_qr text := '';
  v_bcel_name text := '';
  v_bcel_num text := '';
  v_bank_accounts jsonb := '[]'::jsonb;
  v_transport_phones jsonb := '{"anousith":"","hal":"","mixay":"","jt":"","unitel":"","enabled":["anousith","hal"]}'::jsonb;
  v_tp jsonb;
  v_tp_enabled jsonb;
  v_default_wa_greeting text := 'ສະບາຍດີ ຕ້ອງການສອບຖາມ / ສັ່ງຊື້ສິນຄ້າ 🛍️';
  v_default_wa_resp text := 'ຕອບໄວ 5 ນາທີ';
  v_default_fb_resp text := 'ຕອບໃນ 15-30 ນາທີ';
  v_contact_links jsonb := jsonb_build_object(
    'bio', '',
    'phone', '',
    'whatsapp', '',
    'whatsappMessage', 'ສະບາຍດີ ຕ້ອງການສອບຖາມ / ສັ່ງຊື້ສິນຄ້າ 🛍️',
    'whatsappResponseTime', 'ຕອບໄວ 5 ນາທີ',
    'facebook', '',
    'facebookResponseTime', 'ຕອບໃນ 15-30 ນາທີ',
    'instagram', '',
    'instagramResponseTime', '',
    'tiktok', '',
    'tiktokResponseTime', '',
    'location', '',
    'responseTime', '',
    'theme', 'cream',
    'showStorefront', true,
    'showStockCatalog', true
  );
  v_allow_sf boolean := false;
  v_allow_stock boolean := false;
  v_note_phone text;
  v_digits text;
  v_cl jsonb;
BEGIN
  v_slug := lower(regexp_replace(coalesce(trim(p_shop_id), 'namfon'), '[^a-zA-Z0-9_-]', '', 'g'));
  IF v_slug = '' OR v_slug IN ('namfon', 'main_settings', '2055796816', '02055796816') THEN
    v_slug := 'namfon';
  END IF;
  v_is_namfon := (v_slug = 'namfon');

  SELECT shop_name, phone, allow_storefront, allow_stock_catalog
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
    v_allow_stock := coalesce(v_acct.allow_stock_catalog, v_is_namfon);
  END IF;

  SELECT shop_name, shop_phone, shop_logo, allow_storefront, allow_stock_catalog, transport_phones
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
    v_allow_stock := coalesce(v_prof.allow_stock_catalog, v_allow_stock, v_is_namfon);
    IF v_prof.transport_phones IS NOT NULL AND jsonb_typeof(v_prof.transport_phones) = 'object' THEN
      v_tp := v_prof.transport_phones;
      v_tp_enabled := CASE
        WHEN v_tp ? 'enabled' AND jsonb_typeof(v_tp -> 'enabled') = 'array' AND jsonb_array_length(v_tp -> 'enabled') > 0
          THEN v_tp -> 'enabled'
        ELSE '["anousith","hal"]'::jsonb
      END;
      v_transport_phones := jsonb_build_object(
        'anousith', coalesce(trim(v_tp ->> 'anousith'), ''),
        'hal', coalesce(trim(v_tp ->> 'hal'), ''),
        'mixay', coalesce(trim(v_tp ->> 'mixay'), ''),
        'jt', coalesce(trim(v_tp ->> 'jt'), ''),
        'unitel', coalesce(trim(v_tp ->> 'unitel'), ''),
        'enabled', v_tp_enabled
      );
      IF v_tp ? 'paymentRules' AND jsonb_typeof(v_tp -> 'paymentRules') = 'object' AND v_tp -> 'paymentRules' <> '{}'::jsonb THEN
        v_transport_phones := v_transport_phones || jsonb_build_object('paymentRules', v_tp -> 'paymentRules');
      END IF;
    END IF;
  END IF;

  SELECT content INTO v_note_content
  FROM public.notes
  WHERE title = CASE WHEN v_is_namfon THEN '___SYSTEM_SETTINGS___' ELSE '___SYSTEM_SETTINGS_' || v_slug || '___' END
  LIMIT 1;

  IF v_is_namfon THEN
    SELECT content INTO v_note_alt_content
    FROM public.notes
    WHERE title = '___SYSTEM_SETTINGS_namfon___'
    LIMIT 1;
  END IF;

  IF (v_note_content IS NOT NULL AND v_note_content ~ '^\s*\{')
     OR (v_note_alt_content IS NOT NULL AND v_note_alt_content ~ '^\s*\{') THEN
    BEGIN
      IF v_note_content IS NOT NULL AND v_note_content ~ '^\s*\{' THEN
        v_s := v_note_content::jsonb;
      END IF;
      IF v_note_alt_content IS NOT NULL AND v_note_alt_content ~ '^\s*\{' THEN
        v_s_alt := v_note_alt_content::jsonb;
        IF v_s = '{}'::jsonb THEN
          v_s := v_s_alt;
        ELSIF coalesce(v_s_alt ->> 'updatedAt', '') > coalesce(v_s ->> 'updatedAt', '') THEN
          v_s := v_s || v_s_alt;
        ELSE
          v_s := v_s_alt || v_s;
        END IF;
        IF NOT (v_s ? 'contactLinks') AND (v_s_alt ? 'contactLinks') THEN
          v_s := v_s || jsonb_build_object('contactLinks', v_s_alt -> 'contactLinks');
        END IF;
        IF NOT (v_s ? 'transportPhones') AND (v_s_alt ? 'transportPhones') THEN
          v_s := v_s || jsonb_build_object('transportPhones', v_s_alt -> 'transportPhones');
        END IF;
        IF NOT (v_s ? 'bankAccounts') AND (v_s_alt ? 'bankAccounts') THEN
          v_s := v_s || jsonb_build_object('bankAccounts', v_s_alt -> 'bankAccounts');
        END IF;
      END IF;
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
      IF v_s ? 'bankAccounts' AND jsonb_typeof(v_s -> 'bankAccounts') = 'array' THEN
        v_bank_accounts := v_s -> 'bankAccounts';
      END IF;
      IF v_s ? 'transportPhones' AND jsonb_typeof(v_s -> 'transportPhones') = 'object' THEN
        v_tp := v_s -> 'transportPhones';
        v_tp_enabled := CASE
          WHEN v_tp ? 'enabled' AND jsonb_typeof(v_tp -> 'enabled') = 'array' AND jsonb_array_length(v_tp -> 'enabled') > 0
            THEN v_tp -> 'enabled'
          ELSE '["anousith","hal"]'::jsonb
        END;
        v_transport_phones := jsonb_build_object(
          'anousith', coalesce(trim(v_tp ->> 'anousith'), ''),
          'hal', coalesce(trim(v_tp ->> 'hal'), ''),
          'mixay', coalesce(trim(v_tp ->> 'mixay'), ''),
          'jt', coalesce(trim(v_tp ->> 'jt'), ''),
          'unitel', coalesce(trim(v_tp ->> 'unitel'), ''),
          'enabled', v_tp_enabled
        );
        IF v_tp ? 'paymentRules' AND jsonb_typeof(v_tp -> 'paymentRules') = 'object' AND v_tp -> 'paymentRules' <> '{}'::jsonb THEN
          v_transport_phones := v_transport_phones || jsonb_build_object('paymentRules', v_tp -> 'paymentRules');
        END IF;
      END IF;
      IF v_s ? 'contactLinks' AND jsonb_typeof(v_s -> 'contactLinks') = 'object' THEN
        v_cl := v_s -> 'contactLinks';
        v_contact_links := jsonb_build_object(
          'bio', left(coalesce(trim(v_cl ->> 'bio'), ''), 180),
          'phone', left(coalesce(trim(v_cl ->> 'phone'), ''), 40),
          'whatsapp', left(coalesce(trim(v_cl ->> 'whatsapp'), ''), 160),
          'whatsappMessage', CASE
            WHEN v_cl ? 'whatsappMessage' AND v_cl ->> 'whatsappMessage' IS NOT NULL
              THEN left(trim(v_cl ->> 'whatsappMessage'), 300)
            ELSE v_default_wa_greeting
          END,
          'whatsappResponseTime', CASE
            WHEN v_cl ? 'whatsappResponseTime' AND v_cl ->> 'whatsappResponseTime' IS NOT NULL
              THEN left(trim(v_cl ->> 'whatsappResponseTime'), 60)
            ELSE v_default_wa_resp
          END,
          'facebook', left(coalesce(trim(v_cl ->> 'facebook'), ''), 240),
          'facebookResponseTime', CASE
            WHEN v_cl ? 'facebookResponseTime' AND v_cl ->> 'facebookResponseTime' IS NOT NULL
              THEN left(trim(v_cl ->> 'facebookResponseTime'), 60)
            ELSE v_default_fb_resp
          END,
          'instagram', left(coalesce(trim(v_cl ->> 'instagram'), ''), 160),
          'instagramResponseTime', left(coalesce(trim(v_cl ->> 'instagramResponseTime'), ''), 60),
          'tiktok', left(coalesce(trim(v_cl ->> 'tiktok'), ''), 160),
          'tiktokResponseTime', left(coalesce(trim(v_cl ->> 'tiktokResponseTime'), ''), 60),
          'location', left(coalesce(trim(v_cl ->> 'location'), ''), 140),
          'responseTime', CASE
            WHEN v_cl ? 'responseTime' AND v_cl ->> 'responseTime' IS NOT NULL
              THEN left(trim(v_cl ->> 'responseTime'), 80)
            ELSE ''
          END,
          'theme', CASE
            WHEN lower(trim(coalesce(v_cl ->> 'theme', ''))) IN ('cream', 'rose', 'minimal', 'dark')
              THEN lower(trim(v_cl ->> 'theme'))
            ELSE 'cream'
          END,
          'showStorefront', CASE WHEN (v_cl ->> 'showStorefront') = 'false' THEN false ELSE true END,
          'showStockCatalog', CASE WHEN (v_cl ->> 'showStockCatalog') = 'false' THEN false ELSE true END
        );
      END IF;
    EXCEPTION WHEN others THEN
      NULL;
    END;
  END IF;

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
    'allowStockCatalog', CASE WHEN v_is_namfon THEN true ELSE v_allow_stock END,
    'bcelQrImage', coalesce(v_bcel_qr, ''),
    'bcelAccountName', coalesce(v_bcel_name, ''),
    'bcelAccountNumber', coalesce(v_bcel_num, ''),
    'bankAccounts', v_bank_accounts,
    'transportPhones', v_transport_phones,
    'contactLinks', v_contact_links
  );
END;
$function$;

REVOKE ALL ON FUNCTION public.get_public_shop_profile(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_public_shop_profile(text) TO anon, authenticated, service_role;
