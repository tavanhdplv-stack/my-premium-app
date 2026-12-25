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
  computePlanExpiryStatus,
  computeRenewedExpiryIso,
  dateInputToVientianeExpiryIso,
  isPrimaryShopAccount,
  computeAdminSaasOverview,
  filterAndSortAdminShops,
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

  it('evaluates plan expiry status, 3-day warning window, and +30d Vientiane renewals accurately', () => {
    const now = new Date('2026-12-25T10:00:00Z'); // 17:00 UTC+7

    const none = computePlanExpiryStatus(null, now);
    assert.equal(none.hasExpiry, false);
    assert.equal(none.isExpired, false);

    const active = computePlanExpiryStatus('2027-01-20T16:59:59Z', now);
    assert.equal(active.hasExpiry, true);
    assert.equal(active.isExpired, false);
    assert.equal(active.isExpiringSoon, false);
    assert.equal(active.expiresDateInput, '2027-01-20');
    assert.equal(active.expiresLabel, '20/01/2027');

    const soon = computePlanExpiryStatus('2026-12-27T16:59:59Z', now);
    assert.equal(soon.hasExpiry, true);
    assert.equal(soon.isExpired, false);
    assert.equal(soon.isExpiringSoon, true);
    assert.ok(soon.daysRemaining >= 1 && soon.daysRemaining <= 3);

    const expired = computePlanExpiryStatus('2026-12-24T16:59:59Z', now);
    assert.equal(expired.hasExpiry, true);
    assert.equal(expired.isExpired, true);
    assert.equal(expired.isExpiringSoon, false);
    assert.equal(expired.daysRemaining, 0);

    // Renewing an expired plan adds 30 days from `now`
    const renewedFromExpired = computeRenewedExpiryIso('2026-12-10T16:59:59Z', 30, now);
    assert.equal(computePlanExpiryStatus(renewedFromExpired, now).expiresDateInput, '2027-01-24');

    // Renewing an active plan extends from existing expiry date (+30d)
    const renewedFromActive = computeRenewedExpiryIso('2026-12-31T16:59:59Z', 30, now);
    assert.equal(computePlanExpiryStatus(renewedFromActive, now).expiresDateInput, '2027-01-30');

    // Date input converts to 23:59:59+07:00
    assert.equal(dateInputToVientianeExpiryIso('2027-02-01'), new Date('2027-02-01T23:59:59+07:00').toISOString());
    assert.equal(dateInputToVientianeExpiryIso('bad-date'), null);
  });

  it('computes Admin SaaS overview stats and filters/sorts shops cleanly for SettingsShopsListTab', () => {
    const now = new Date('2026-12-25T10:00:00Z');
    assert.equal(isPrimaryShopAccount({ shopSlug: 'Namfon', phone: '2055796816' }), true);
    assert.equal(isPrimaryShopAccount({ shopSlug: 'other', phone: '020 5579 6816' }), true);
    assert.equal(isPrimaryShopAccount({ shopSlug: 'thip_shop', phone: '2059441564' }), false);

    const shops = [
      {
        shopName: 'Active Shop',
        shopSlug: 'active_shop',
        phone: '2051111111',
        ownerName: 'Somchai',
        email: 'somchai@gmail.com',
        monthlyPriceLak: 120000,
        planExpiresAt: '2027-01-20T16:59:59Z',
      },
      {
        shopName: 'Expiring Soon Shop',
        shopSlug: 'soon_shop',
        phone: '2052222222',
        ownerName: 'Noy',
        email: 'noy@gmail.com',
        monthlyPriceLak: 80000,
        planExpiresAt: '2026-12-27T16:59:59Z',
      },
      {
        shopName: 'Expired Shop',
        shopSlug: 'expired_shop',
        phone: '2053333333',
        ownerName: 'Kham',
        email: 'kham@gmail.com',
        monthlyPriceLak: 50000,
        planExpiresAt: '2026-12-20T16:59:59Z',
      },
      {
        shopName: 'Namfon Admin',
        shopSlug: 'namfon',
        phone: '2055796816',
        monthlyPriceLak: 999999,
        planExpiresAt: null,
      },
    ];

    const overview = computeAdminSaasOverview(shops, now);
    assert.equal(overview.subShopCount, 3);
    assert.equal(overview.activeSubShopCount, 2);
    assert.equal(overview.monthlyRevenueLak, 250000);
    assert.equal(overview.activeMonthlyRevenueLak, 200000);
    assert.equal(overview.expiredCount, 1);
    assert.equal(overview.expiringSoonCount, 1);
    assert.equal(overview.expiringOrExpiredCount, 2);

    // Default sort: Primary Admin -> Expired -> Expiring Soon -> Active
    const sorted = filterAndSortAdminShops(shops, { now });
    assert.deepEqual(
      sorted.map((s) => s.shopSlug),
      ['namfon', 'expired_shop', 'soon_shop', 'active_shop']
    );

    // Expiring-only filter excludes primary admin & active shops
    const expiringOnly = filterAndSortAdminShops(shops, { filterExpiringOnly: true, now });
    assert.deepEqual(
      expiringOnly.map((s) => s.shopSlug),
      ['expired_shop', 'soon_shop']
    );

    // Search matches ownerName, email, and formatted phone with leading 0/spaces
    assert.equal(filterAndSortAdminShops(shops, { searchQuery: 'Somchai', now }).length, 1);
    assert.equal(filterAndSortAdminShops(shops, { searchQuery: 'noy@gmail.com', now }).length, 1);
    assert.equal(filterAndSortAdminShops(shops, { searchQuery: '020 5333 3333', now })[0]?.shopSlug, 'expired_shop');
  });
});
