'use client';

import { useEffect } from 'react';
import { recordRumMetric } from '@/app/lib/rumMetrics';

/**
 * Silent Real User Monitoring (RUM) observer using native browser PerformanceObserver APIs.
 * Captures TTFB, FCP, LCP, CLS, and INP with zero DOM footprint and zero external dependencies.
 */
export default function RumMonitor() {
  useEffect(() => {
    if (typeof window === 'undefined' || typeof PerformanceObserver === 'undefined') return;

    const observers: PerformanceObserver[] = [];

    // 1. TTFB from Navigation Timing
    try {
      const navEntries = performance.getEntriesByType('navigation') as PerformanceNavigationTiming[];
      if (navEntries && navEntries.length > 0) {
        const nav = navEntries[0];
        if (typeof nav.responseStart === 'number' && nav.responseStart >= 0) {
          recordRumMetric('TTFB', nav.responseStart);
        }
      }
    } catch {}

    // 2. FCP from Paint Timing
    try {
      const paintObs = new PerformanceObserver((list) => {
        for (const entry of list.getEntries()) {
          if (entry.name === 'first-contentful-paint') {
            recordRumMetric('FCP', entry.startTime);
            paintObs.disconnect();
            break;
          }
        }
      });
      paintObs.observe({ type: 'paint', buffered: true });
      observers.push(paintObs);
    } catch {}

    // 3. LCP (Largest Contentful Paint)
    let latestLcp = 0;
    try {
      const lcpObs = new PerformanceObserver((list) => {
        const entries = list.getEntries();
        const last = entries[entries.length - 1];
        if (last && last.startTime > 0) {
          latestLcp = last.startTime;
          recordRumMetric('LCP', latestLcp);
        }
      });
      lcpObs.observe({ type: 'largest-contentful-paint', buffered: true });
      observers.push(lcpObs);
    } catch {}

    // 4. CLS (Cumulative Layout Shift — session window approximation)
    let clsValue = 0;
    try {
      const clsObs = new PerformanceObserver((list) => {
        let changed = false;
        for (const entry of list.getEntries() as Array<
          PerformanceEntry & { value?: number; hadRecentInput?: boolean }
        >) {
          if (!entry.hadRecentInput && typeof entry.value === 'number') {
            clsValue += entry.value;
            changed = true;
          }
        }
        if (changed) {
          recordRumMetric('CLS', clsValue);
        }
      });
      clsObs.observe({ type: 'layout-shift', buffered: true });
      observers.push(clsObs);
    } catch {}

    // 5. INP (Interaction to Next Paint — tracks worst interaction duration)
    let worstInp = 0;
    try {
      const inpObs = new PerformanceObserver((list) => {
        let changed = false;
        for (const entry of list.getEntries() as Array<
          PerformanceEntry & { duration?: number; interactionId?: number }
        >) {
          if (entry.interactionId && typeof entry.duration === 'number' && entry.duration > worstInp) {
            worstInp = entry.duration;
            changed = true;
          }
        }
        if (changed) {
          recordRumMetric('INP', worstInp);
        }
      });
      inpObs.observe({ type: 'event', buffered: true, durationThreshold: 40 } as PerformanceObserverInit);
      observers.push(inpObs);
    } catch {}

    // Flush final CLS/LCP on page hide
    const onHidden = () => {
      if (document.visibilityState === 'hidden') {
        if (latestLcp > 0) recordRumMetric('LCP', latestLcp);
        if (clsValue > 0) recordRumMetric('CLS', clsValue);
        if (worstInp > 0) recordRumMetric('INP', worstInp);
      }
    };
    document.addEventListener('visibilitychange', onHidden);

    return () => {
      document.removeEventListener('visibilitychange', onHidden);
      for (const obs of observers) {
        try {
          obs.disconnect();
        } catch {}
      }
    };
  }, []);

  return null;
}
