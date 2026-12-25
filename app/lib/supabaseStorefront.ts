// app/lib/supabaseStorefront.ts
// Dedicated Supabase client for the Customer Storefront database.
// Reuses the primary client when Storefront shares the same Supabase project to avoid duplicate GoTrueClient instances.

import { createClient, SupabaseClient } from '@supabase/supabase-js';
import { supabase as primarySupabase, jwtAwareFetch } from '@/app/lib/supabase';

const primaryUrl = (process.env.NEXT_PUBLIC_SUPABASE_URL || '').trim();
const primaryKey = (process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || '').trim();
const dedicatedUrl = (process.env.NEXT_PUBLIC_STOREFRONT_SUPABASE_URL || '').trim();
const dedicatedKey = (process.env.NEXT_PUBLIC_STOREFRONT_SUPABASE_ANON_KEY || '').trim();

const storefrontUrl = dedicatedUrl || primaryUrl;
const storefrontKey = dedicatedKey || primaryKey;

export const isStorefrontSupabaseConfigured = Boolean(
  storefrontUrl &&
  storefrontKey &&
  storefrontUrl.startsWith('http') &&
  !storefrontUrl.includes('YOUR_NEW_SUPABASE')
);

const usesSameProject =
  Boolean(primaryUrl && primaryKey) &&
  storefrontUrl === primaryUrl &&
  storefrontKey === primaryKey;

export const supabaseStorefront: SupabaseClient | null = isStorefrontSupabaseConfigured
  ? usesSameProject
    ? primarySupabase
    : createClient(storefrontUrl, storefrontKey, {
        global: {
          fetch: jwtAwareFetch,
        },
      })
  : null;
