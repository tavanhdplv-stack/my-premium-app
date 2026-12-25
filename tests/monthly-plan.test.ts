import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  estimateStorageFromOrderLimit,
  computeMonthCycleProgress,
  computeOrderQuotaProgress,
  buildDailySeries,
  DEFAULT_SHOP_PACKAGES,
  SYSTEM_RENTAL_RULES,
  sanitizeShopPackages,
  computeAvgPricePerOrderLak,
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

  it('sanitizes custom shop packages cleanly and exposes the 3 core rental rules', () => {
    assert.equal(DEFAULT_SHOP_PACKAGES.length, 5);
    assert.equal(DEFAULT_SHOP_PACKAGES[0].orders, 50);
    assert.equal(computeAvgPricePerOrderLak(50000, 50), 1000);
    assert.equal(computeAvgPricePerOrderLak(120000, 200), 600);
    assert.equal(computeAvgPricePerOrderLak(250000, 500), 500);
    assert.equal(computeAvgPricePerOrderLak(0, 100), null);
    assert.equal(computeAvgPricePerOrderLak(100000, 0), null);
    assert.equal(SYSTEM_RENTAL_RULES.length, 3);
    assert.deepEqual(
      SYSTEM_RENTAL_RULES.map((r) => r.key),
      ['quota', 'cycle', 'renewal']
    );

    // Invalid/empty inputs fall back to defaults
    assert.equal(sanitizeShopPackages(null).length, 5);
    assert.equal(sanitizeShopPackages([]).length, 5);

    // Valid custom packages are normalized cleanly
    const custom = sanitizeShopPackages([
      {
        id: 'vip',
        emoji: '👑',
        title: '  VIP 1000  ',
        subtitle: 'ຮ້ານໃຫຍ່ພິເສດ',
        orders: 1000,
        priceLak: 390000,
        badge: 'VIP',
        popular: true,
        features: ['  ບໍ່ຈຳກັດສິນຄ້າໃນບິນ  ', ''],
      },
      { title: '' },
    ]);
    assert.equal(custom.length, 1);
    assert.equal(custom[0].title, 'VIP 1000');
    assert.equal(custom[0].orders, 1000);
    assert.equal(custom[0].priceLak, 390000);
    assert.deepEqual(custom[0].features, ['ບໍ່ຈຳກັດສິນຄ້າໃນບິນ']);
  });
});
