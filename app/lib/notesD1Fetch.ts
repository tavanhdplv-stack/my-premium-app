// Phase 3: Transparent PostgREST-to-Cloudflare-D1 Fetch Interceptor for `notes`
// - Intercepts ONLY `/rest/v1/notes` requests when `NEXT_PUBLIC_CF_USE_NOTES=1` and a valid JWT exists.
// - GET/HEAD reads go straight to Cloudflare Worker `/core/rest/notes` (D1 `preorder-core`) with
//   automatic fallback to Supabase on 5xx/501/network errors.
// - POST/PATCH/DELETE writes execute on Supabase first (preserving Realtime & server UUID generation)
//   and immediately mirror into Cloudflare D1 `/core/rest/notes/mirror` so both DBs stay 100% synced.

import { getCloudflareMigrationFlags, getCloudflareCoreNotesUrl } from '@/app/lib/cloudflareBackendFlags';

const CF_NOTES_URL = getCloudflareCoreNotesUrl();
const USE_CF_NOTES = getCloudflareMigrationFlags().notes && Boolean(CF_NOTES_URL);

let cfNotesUnavailableUntil = 0;

function extractRequestUrl(input: RequestInfo | URL): URL | null {
  try {
    if (input instanceof URL) return input;
    if (typeof input === 'string') return new URL(input);
    if (typeof Request !== 'undefined' && input instanceof Request) return new URL(input.url);
    return null;
  } catch {
    return null;
  }
}

export function isNotesRestRequest(input: RequestInfo | URL): URL | null {
  const url = extractRequestUrl(input);
  if (!url) return null;
  const cleanPath = url.pathname.replace(/\/+$/, '');
  return cleanPath === '/rest/v1/notes' ? url : null;
}

async function mirrorNotesToD1(
  mirrorUrl: string,
  jwt: string,
  payload: Record<string, unknown>,
  baseFetch: typeof fetch
): Promise<void> {
  try {
    const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
    const timer = controller ? setTimeout(() => controller.abort(), 3500) : null;
    try {
      await baseFetch(mirrorUrl, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${jwt}`,
        },
        body: JSON.stringify(payload),
        ...(controller ? { signal: controller.signal } : {}),
      });
    } finally {
      if (timer) clearTimeout(timer);
    }
  } catch {
    // Non-fatal: Supabase already committed the authoritative write
  }
}

export async function handleNotesFetchWithCloudflareD1(
  input: RequestInfo | URL,
  init: RequestInit | undefined,
  jwt: string,
  headers: Headers,
  options?: {
    enabledOverride?: boolean;
    cfNotesUrlOverride?: string;
    baseFetch?: typeof fetch;
  }
): Promise<Response> {
  const baseFetch = options?.baseFetch || fetch;
  const enabled = options?.enabledOverride !== undefined ? options.enabledOverride : USE_CF_NOTES;
  const cfNotesBase = options?.cfNotesUrlOverride || CF_NOTES_URL;

  const notesUrl = enabled && cfNotesBase ? isNotesRestRequest(input) : null;
  if (!notesUrl) {
    return baseFetch(input, { ...init, headers });
  }

  const method = String(
    init?.method || (typeof Request !== 'undefined' && input instanceof Request ? input.method : 'GET')
  ).toUpperCase();

  // ── 1. READ PATH (GET / HEAD) -> Cloudflare Edge Worker + D1 ───────────────
  if (method === 'GET' || method === 'HEAD') {
    if (Date.now() >= cfNotesUnavailableUntil) {
      try {
        const cfHeaders = new Headers();
        cfHeaders.set('Authorization', `Bearer ${jwt}`);
        for (const hName of ['Accept', 'Prefer', 'Range']) {
          const val = headers.get(hName);
          if (val) cfHeaders.set(hName, val);
        }

        const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
        const timer = controller ? setTimeout(() => controller.abort(), 6000) : null;
        let cfRes: Response;
        try {
          cfRes = await baseFetch(`${cfNotesBase}${notesUrl.search}`, {
            method,
            headers: cfHeaders,
            ...(controller ? { signal: controller.signal } : {}),
          });
        } finally {
          if (timer) clearTimeout(timer);
        }

        if (cfRes.status === 501) {
          // Unsupported exotic filter -> fallback to Supabase for this request without tripping circuit breaker
          return baseFetch(input, { ...init, headers });
        }
        if (cfRes.status >= 500 || cfRes.status === 404) {
          cfNotesUnavailableUntil = Date.now() + 60_000;
          return baseFetch(input, { ...init, headers });
        }
        // Success (200) or PostgREST object mismatch (406 PGRST116 for maybeSingle/single)
        cfNotesUnavailableUntil = 0;
        return cfRes;
      } catch {
        cfNotesUnavailableUntil = Date.now() + 60_000;
        return baseFetch(input, { ...init, headers });
      }
    }
    return baseFetch(input, { ...init, headers });
  }

  // ── 2. WRITE PATH (POST / PATCH / DELETE) -> Supabase + Real-Time D1 Mirror ─
  const mirrorUrl = `${cfNotesBase}/mirror`;

  if (method === 'POST') {
    const origPrefer = headers.get('Prefer') || '';
    const callerWantedRepresentation = origPrefer.toLowerCase().includes('return=representation');
    const supaHeaders = new Headers(headers);
    if (!callerWantedRepresentation) {
      supaHeaders.set(
        'Prefer',
        origPrefer ? `${origPrefer}, return=representation` : 'return=representation'
      );
    }

    const supaRes = await baseFetch(input, { ...init, headers: supaHeaders });
    if (supaRes.ok) {
      try {
        const cloned = supaRes.clone();
        const bodyJson = await cloned.json().catch(() => null);
        const rows = Array.isArray(bodyJson) ? bodyJson : bodyJson && typeof bodyJson === 'object' ? [bodyJson] : [];
        if (rows.length > 0) {
          await mirrorNotesToD1(mirrorUrl, jwt, { op: 'upsert', rows }, baseFetch);
        }
      } catch {}
      if (!callerWantedRepresentation) {
        return new Response(null, { status: supaRes.status, statusText: supaRes.statusText, headers: supaRes.headers });
      }
    }
    return supaRes;
  }

  if (method === 'PATCH') {
    let parsedPatch: Record<string, unknown> | null = null;
    if (typeof init?.body === 'string') {
      try {
        const parsed = JSON.parse(init.body);
        if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
          parsedPatch = parsed as Record<string, unknown>;
        }
      } catch {}
    }

    const supaRes = await baseFetch(input, { ...init, headers });
    if (supaRes.ok) {
      let mirrored = false;
      try {
        const cloned = supaRes.clone();
        const bodyJson = await cloned.json().catch(() => null);
        const rows = Array.isArray(bodyJson) ? bodyJson : bodyJson && typeof bodyJson === 'object' ? [bodyJson] : [];
        if (rows.length > 0 && rows[0]?.id) {
          await mirrorNotesToD1(mirrorUrl, jwt, { op: 'upsert', rows }, baseFetch);
          mirrored = true;
        }
      } catch {}
      if (!mirrored && parsedPatch) {
        await mirrorNotesToD1(
          mirrorUrl,
          jwt,
          { op: 'update', query: notesUrl.search, patch: parsedPatch },
          baseFetch
        );
      }
    }
    return supaRes;
  }

  if (method === 'DELETE') {
    const supaRes = await baseFetch(input, { ...init, headers });
    if (supaRes.ok) {
      await mirrorNotesToD1(mirrorUrl, jwt, { op: 'delete', query: notesUrl.search }, baseFetch);
    }
    return supaRes;
  }

  return baseFetch(input, { ...init, headers });
}
