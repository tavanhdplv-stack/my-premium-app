import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  estimateStorageFromOrderLimit,
  computeMonthCycleProgress,
  computeOrderQuotaProgress,
  buildDailySeries,
} from '../app/lib/monthlyPlanUtils.ts';

describe('Monthly Order Plan & Daily Cycle Progress Utils', () => {
  it('estimates sensible DB and image storage quotas from monthly order limit', () => {
    const small = estimateStorageFromOrderLimit(100);
    assert.ok(small.dbLimitMb >= 20);
    assert.ok(small.imgLimitMb >= 50);

    const medium = estimateStorageFromOrderLimit(300);
    assert.ok(medium.imgLimitMb >= small.imgLimitMb);

    const unlimited = estimateStorageFromOrderLimit(0);
    assert.equal(unlimited.dbLimitMb, 200);
    assert.equal(unlimited.imgLimitMb, 500);
  });

  it('computes month cycle day progress and remaining days accurately in UTC+7', () => {
    // 2026-12-22 14:00:00 UTC = 2026-12-22 21:00:00 UTC+7
    const progress = computeMonthCycleProgress(new Date('2026-12-22T14:00:00Z'));
    assert.equal(progress.year, 2026);
    assert.equal(progress.month, 12);
    assert.equal(progress.todayDay, 22);
    assert.equal(progress.daysInMonth, 31);
    assert.equal(progress.daysRemaining, 9);
    assert.equal(progress.monthElapsedPct, 71);
    assert.equal(progress.todayIso, '2026-12-22');
    assert.equal(progress.monthLabel, '12/2026');
  });

  it('computes order quota progress for limited and unlimited plans', () => {
    const unlimited = computeOrderQuotaProgress(42, 0);
    assert.equal(unlimited.isUnlimited, true);
    assert.equal(unlimited.isOverLimit, false);

    const normal = computeOrderQuotaProgress(90, 200);
    assert.equal(normal.usedPct, 45);
    assert.equal(normal.remaining, 110);
    assert.equal(normal.isNearLimit, false);
    assert.equal(normal.isOverLimit, false);

    const near = computeOrderQuotaProgress(170, 200);
    assert.equal(near.isNearLimit, true);
    assert.equal(near.isOverLimit, false);

    const over = computeOrderQuotaProgress(210, 200);
    assert.equal(over.usedPct, 100);
    assert.equal(over.remaining, 0);
    assert.equal(over.isOverLimit, true);
  });

  it('builds complete daily series across the month with today and future markers', () => {
    const cycle = computeMonthCycleProgress(new Date('2026-12-22T14:00:00Z'));
    const series = buildDailySeries(cycle, { 1: 5, 21: 10, 22: 20 }, 200);
    assert.equal(series.length, 31);
    assert.equal(series[0].day, 1);
    assert.equal(series[0].count, 5);
    assert.equal(series[0].pctOfPeak, 25);
    assert.equal(series[21].day, 22);
    assert.equal(series[21].isToday, true);
    assert.equal(series[21].isFuture, false);
    assert.equal(series[21].pctOfPeak, 100);
    assert.equal(series[21].pctOfLimit, 10);
    assert.equal(series[22].day, 23);
    assert.equal(series[22].isFuture, true);
  });
});
