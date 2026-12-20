// app/lib/rumMetrics.ts
// Lightweight Real User Monitoring (RUM) for Core Web Vitals (LCP, INP, CLS, FCP, TTFB)
// and live Supabase API latency — zero external libraries, zero DB bloat (rolling local ring-buffer).

export type RumMetricName = 'LCP' | 'INP' | 'CLS' | 'FCP' | 'TTFB';
export type RumRating = 'good' | 'needs-improvement' | 'poor';

export interface RumSample {
  name: RumMetricName;
  value: number;
  rating: RumRating;
  route: string;
  connection?: string;
  ts: number;
}

export interface ApiTimingSample {
  label: string;
  durationMs: number;
  rows: number;
  ts: number;
}

export interface RumMetricSummary {
  name: RumMetricName;
  count: number;
  latest: number | null;
  p75: number | null;
  rating: RumRating | null;
}

export interface RumSummary {
  metrics: Record<RumMetricName, RumMetricSummary>;
  apiTimings: ApiTimingSample[];
  avgApiMs: number | null;
  lastConnection: string;
  overallRating: RumRating | null;
  totalSamples: number;
}

export const RUM_STORAGE_KEY = 'rum_vitals_ring_v1';
export const RUM_API_STORAGE_KEY = 'rum_api_ring_v1';
const MAX_VITAL_SAMPLES = 60;
const MAX_API_SAMPLES = 20;

export const CWV_THRESHOLDS: Record<RumMetricName, [number, number]> = {
  LCP: [2500, 4000],
  INP: [200, 500],
  CLS: [0.1, 0.25],
  FCP: [1800, 3000],
  TTFB: [800, 1800],
};

export function rateRumMetric(name: RumMetricName, value: number): RumRating {
  const [goodMax, poorMin] = CWV_THRESHOLDS[name];
  if (value <= goodMax) return 'good';
  if (value <= poorMin) return 'needs-improvement';
  return 'poor';
}

export function computePercentile(values: number[], percentile: number): number | null {
  if (!Array.isArray(values) || values.length === 0) return null;
  const sorted = [...values].filter((v) => Number.isFinite(v)).sort((a, b) => a - b);
  if (sorted.length === 0) return null;
  const idx = Math.min(
    sorted.length - 1,
    Math.max(0, Math.ceil((percentile / 100) * sorted.length) - 1)
  );
  return sorted[idx];
}

export function readRumSamples(): RumSample[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = localStorage.getItem(RUM_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function readApiTimings(): ApiTimingSample[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = localStorage.getItem(RUM_API_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function detectConnectionType(): string {
  if (typeof navigator === 'undefined') return 'unknown';
  const conn = (navigator as unknown as { connection?: { effectiveType?: string } }).connection;
  return typeof conn?.effectiveType === 'string' && conn.effectiveType ? conn.effectiveType : 'unknown';
}

export function recordRumMetric(name: RumMetricName, rawValue: number, routeOverride?: string): RumSample | null {
  if (!Number.isFinite(rawValue) || rawValue < 0) return null;
  const value = name === 'CLS' ? Math.round(rawValue * 1000) / 1000 : Math.round(rawValue);
  const route =
    routeOverride ||
    (typeof window !== 'undefined' ? window.location?.pathname || '/' : '/');

  const sample: RumSample = {
    name,
    value,
    rating: rateRumMetric(name, value),
    route,
    connection: detectConnectionType(),
    ts: Date.now(),
  };

  if (typeof window !== 'undefined') {
    try {
      const prev = readRumSamples();
      // Replace recent sample of the same metric on the same route within 15s (e.g. LCP/CLS updates)
      const now = sample.ts;
      const filtered = prev.filter(
        (s) => !(s.name === sample.name && s.route === sample.route && now - s.ts < 15_000)
      );
      const next = [...filtered, sample].slice(-MAX_VITAL_SAMPLES);
      localStorage.setItem(RUM_STORAGE_KEY, JSON.stringify(next));
      window.dispatchEvent(new CustomEvent('rum_vitals_updated'));
    } catch {}
  }

  return sample;
}

export function recordApiTiming(label: string, durationMs: number, rows: number): void {
  if (typeof window === 'undefined' || !Number.isFinite(durationMs) || durationMs < 0) return;
  try {
    const prev = readApiTimings();
    const entry: ApiTimingSample = {
      label,
      durationMs: Math.round(durationMs),
      rows: Math.max(0, Math.round(rows)),
      ts: Date.now(),
    };
    const next = [...prev, entry].slice(-MAX_API_SAMPLES);
    localStorage.setItem(RUM_API_STORAGE_KEY, JSON.stringify(next));
    window.dispatchEvent(new CustomEvent('rum_vitals_updated'));
  } catch {}
}

export function clearRumMetrics(): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.removeItem(RUM_STORAGE_KEY);
    localStorage.removeItem(RUM_API_STORAGE_KEY);
    window.dispatchEvent(new CustomEvent('rum_vitals_updated'));
  } catch {}
}

export function summarizeRumSamples(
  samples: RumSample[],
  apiTimings: ApiTimingSample[] = []
): RumSummary {
  const names: RumMetricName[] = ['LCP', 'INP', 'CLS', 'FCP', 'TTFB'];
  const metrics = {} as Record<RumMetricName, RumMetricSummary>;

  for (const name of names) {
    const list = samples.filter((s) => s.name === name);
    const values = list.map((s) => s.value);
    const p75 = computePercentile(values, 75);
    const latest = list.length > 0 ? list[list.length - 1].value : null;
    metrics[name] = {
      name,
      count: list.length,
      latest,
      p75,
      rating: p75 !== null ? rateRumMetric(name, p75) : null,
    };
  }

  const coreRatings = (['LCP', 'INP', 'CLS'] as RumMetricName[])
    .map((k) => metrics[k].rating)
    .filter((r): r is RumRating => r !== null);

  let overallRating: RumRating | null = null;
  if (coreRatings.length > 0) {
    if (coreRatings.includes('poor')) overallRating = 'poor';
    else if (coreRatings.includes('needs-improvement')) overallRating = 'needs-improvement';
    else overallRating = 'good';
  }

  const avgApiMs =
    apiTimings.length > 0
      ? Math.round(apiTimings.reduce((sum, a) => sum + a.durationMs, 0) / apiTimings.length)
      : null;

  const lastConnSample = [...samples].reverse().find((s) => s.connection && s.connection !== 'unknown');

  return {
    metrics,
    apiTimings,
    avgApiMs,
    lastConnection: lastConnSample?.connection || detectConnectionType(),
    overallRating,
    totalSamples: samples.length,
  };
}

export function formatRumValue(name: RumMetricName, value: number | null): string {
  if (value === null || !Number.isFinite(value)) return '—';
  if (name === 'CLS') return value.toFixed(3);
  if (value >= 1000) return `${(value / 1000).toFixed(2)}s`;
  return `${Math.round(value)}ms`;
}
