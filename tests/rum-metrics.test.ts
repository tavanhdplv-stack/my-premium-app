import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  computePercentile,
  formatRumValue,
  rateRumMetric,
  summarizeRumSamples,
  type RumSample,
  type ApiTimingSample,
} from '../app/lib/rumMetrics.ts';

describe('RUM Core Web Vitals thresholds, percentile aggregation & formatting', () => {
  it('classifies LCP, INP, CLS, FCP, and TTFB according to Core Web Vitals thresholds', () => {
    assert.equal(rateRumMetric('LCP', 1800), 'good');
    assert.equal(rateRumMetric('LCP', 3200), 'needs-improvement');
    assert.equal(rateRumMetric('LCP', 4500), 'poor');

    assert.equal(rateRumMetric('INP', 120), 'good');
    assert.equal(rateRumMetric('INP', 350), 'needs-improvement');
    assert.equal(rateRumMetric('INP', 650), 'poor');

    assert.equal(rateRumMetric('CLS', 0.05), 'good');
    assert.equal(rateRumMetric('CLS', 0.18), 'needs-improvement');
    assert.equal(rateRumMetric('CLS', 0.35), 'poor');
  });

  it('computes P75 percentiles and overall health summary accurately', () => {
    assert.equal(computePercentile([100, 200, 300, 400], 75), 300);
    assert.equal(computePercentile([], 75), null);

    const samples: RumSample[] = [
      { name: 'LCP', value: 1400, rating: 'good', route: '/', connection: '4g', ts: 1 },
      { name: 'LCP', value: 1800, rating: 'good', route: '/', connection: '4g', ts: 2 },
      { name: 'LCP', value: 2100, rating: 'good', route: '/', connection: '4g', ts: 3 },
      { name: 'LCP', value: 3900, rating: 'needs-improvement', route: '/', connection: '3g', ts: 4 },
      { name: 'INP', value: 90, rating: 'good', route: '/', connection: '4g', ts: 5 },
      { name: 'CLS', value: 0.02, rating: 'good', route: '/', connection: '4g', ts: 6 },
    ];
    const api: ApiTimingSample[] = [
      { label: 'orders_page', durationMs: 140, rows: 150, ts: 10 },
      { label: 'orders_page', durationMs: 260, rows: 150, ts: 20 },
    ];

    const summary = summarizeRumSamples(samples, api);
    assert.equal(summary.metrics.LCP.p75, 2100);
    assert.equal(summary.metrics.LCP.rating, 'good');
    assert.equal(summary.metrics.INP.p75, 90);
    assert.equal(summary.metrics.CLS.p75, 0.02);
    assert.equal(summary.overallRating, 'good');
    assert.equal(summary.avgApiMs, 200);
    assert.equal(summary.lastConnection, '4g');
    assert.equal(summary.totalSamples, 6);
  });

  it('formats milliseconds, seconds, and CLS decimals cleanly', () => {
    assert.equal(formatRumValue('LCP', 2450), '2.45s');
    assert.equal(formatRumValue('INP', 120), '120ms');
    assert.equal(formatRumValue('CLS', 0.045), '0.045');
    assert.equal(formatRumValue('TTFB', null), '—');
  });
});
