import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_OVERDUE_THRESHOLDS,
  evaluateOrderOverdue,
  formatOverdueLabel,
  getOverdueThresholds,
  getOverdueThresholdsStorageKey,
  matchesOverdueFilter,
  normalizeOverdueThresholds,
  parseOverdueTimestamp,
  saveOverdueThresholds,
  summarizeOverdueOrders,
  type OverdueOrderLike,
} from '../app/lib/overdueUtils.ts';

const DAY_MS = 86_400_000;
const NOW = Date.UTC(2026, 11, 20, 12, 0, 0); // 2026-12-20T12:00:00Z

function daysBefore(days: number): string {
  return new Date(NOW - days * DAY_MS).toISOString();
}

describe('Overdue orders detection, severity, storage, and filtering', () => {
  it('detects ordered overdue at threshold and via active item status', () => {
    const notYet = evaluateOrderOverdue(
      {
        id: 'o-1',
        status: 'ສັ່ງເຄື່ອງແລ້ວ',
        status_updated_at: daysBefore(11),
      },
      DEFAULT_OVERDUE_THRESHOLDS,
      NOW
    );
    assert.equal(notYet.isOverdue, false);
    assert.equal(notYet.kind, null);
    assert.equal(notYet.daysElapsed, 11);
    assert.equal(notYet.severity, null);

    const exact = evaluateOrderOverdue(
      {
        id: 'o-2',
        status: 'ສັ່ງເຄື່ອງແລ້ວ',
        status_updated_at: daysBefore(12),
      },
      DEFAULT_OVERDUE_THRESHOLDS,
      NOW
    );
    assert.equal(exact.isOverdue, true);
    assert.equal(exact.kind, 'ordered');
    assert.equal(exact.daysElapsed, 12);
    assert.equal(exact.thresholdDays, 12);
    assert.equal(exact.severity, 'warning');
    assert.equal(formatOverdueLabel(exact), 'ສັ່ງຄ້າງ 12 ມື້');

    // Order status is received, but an active item is already ordered
    const itemOrdered = evaluateOrderOverdue(
      {
        id: 'o-3',
        status: 'ຮັບອໍເດີແລ້ວ',
        created_at: daysBefore(14),
        items: [
          { status: 'ຮັບອໍເດີແລ້ວ' },
          { status: 'ສັ່ງເຄື່ອງແລ້ວ' },
        ],
      },
      DEFAULT_OVERDUE_THRESHOLDS,
      NOW
    );
    assert.equal(itemOrdered.isOverdue, true);
    assert.equal(itemOrdered.kind, 'ordered');
    assert.equal(itemOrdered.daysElapsed, 14);
    assert.equal(formatOverdueLabel(itemOrdered), 'ສັ່ງຄ້າງ 14 ມື້');
  });

  it('detects pickup overdue for all arrival/notified/billed statuses and all-active-items arrival', () => {
    const pickupStatuses = [
      'ເຄື່ອງມາຮອດແລ້ວ',
      'ຂອງມາຮອດແລ້ວ',
      'ของมาถึงแล้ว',
      'ແຈ້ງລູກຄ້າແລ້ວ',
      'ສົ່ງບິນແລ້ວ',
    ];

    for (const status of pickupStatuses) {
      const res = evaluateOrderOverdue(
        {
          id: `p-${status}`,
          status,
          status_updated_at: daysBefore(3),
        },
        DEFAULT_OVERDUE_THRESHOLDS,
        NOW
      );
      assert.equal(res.isOverdue, true, `expected pickup overdue for ${status}`);
      assert.equal(res.kind, 'pickup');
      assert.equal(res.daysElapsed, 3);
      assert.equal(res.thresholdDays, 3);
      assert.equal(res.severity, 'warning');
    }

    // All active items arrived (one cancelled item ignored), even if parent status lags behind
    const allActiveArrived = evaluateOrderOverdue(
      {
        id: 'p-items',
        status: 'ສັ່ງເຄື່ອງແລ້ວ',
        status_updated_at: daysBefore(5),
        items: [
          { status: 'ເຄື່ອງມາຮອດແລ້ວ' },
          { status: 'ແຈ້ງລູກຄ້າແລ້ວ' },
          { status: 'ຍົກເລີກອໍເດີ' },
        ],
      },
      DEFAULT_OVERDUE_THRESHOLDS,
      NOW
    );
    assert.equal(allActiveArrived.isOverdue, true);
    assert.equal(allActiveArrived.kind, 'pickup');
    assert.equal(allActiveArrived.daysElapsed, 5);
    assert.equal(allActiveArrived.severity, 'warning');
    assert.equal(formatOverdueLabel(allActiveArrived), 'ຄ້າງຮັບ 5 ມື້');

    // Below pickup threshold should NOT fall through into ordered overdue
    const arrivedRecent = evaluateOrderOverdue(
      {
        id: 'p-recent',
        status: 'ສັ່ງເຄື່ອງແລ້ວ',
        status_updated_at: daysBefore(2),
        items: [{ status: 'ເຄື່ອງມາຮອດແລ້ວ' }],
      },
      { orderedDays: 1, pickupDays: 3 },
      NOW
    );
    assert.equal(arrivedRecent.isOverdue, false);
    assert.equal(arrivedRecent.kind, null);
  });

  it('escalates severity from warning to critical at max(threshold + 3, ceil(threshold * 1.5))', () => {
    // Ordered default = 12 -> critical at max(15, 18) = 18
    const ordWarn = evaluateOrderOverdue(
      { id: 's-1', status: 'ສັ່ງເຄື່ອງແລ້ວ', status_updated_at: daysBefore(17) },
      { orderedDays: 12, pickupDays: 3 },
      NOW
    );
    assert.equal(ordWarn.severity, 'warning');

    const ordCrit = evaluateOrderOverdue(
      { id: 's-2', status: 'ສັ່ງເຄື່ອງແລ້ວ', status_updated_at: daysBefore(18) },
      { orderedDays: 12, pickupDays: 3 },
      NOW
    );
    assert.equal(ordCrit.severity, 'critical');

    // Pickup default = 3 -> critical at max(6, 5) = 6
    const pickWarn = evaluateOrderOverdue(
      { id: 's-3', status: 'ແຈ້ງລູກຄ້າແລ້ວ', status_updated_at: daysBefore(5) },
      { orderedDays: 12, pickupDays: 3 },
      NOW
    );
    assert.equal(pickWarn.severity, 'warning');

    const pickCrit = evaluateOrderOverdue(
      { id: 's-4', status: 'ແຈ້ງລູກຄ້າແລ້ວ', status_updated_at: daysBefore(6) },
      { orderedDays: 12, pickupDays: 3 },
      NOW
    );
    assert.equal(pickCrit.severity, 'critical');
  });

  it('excludes cancelled and closed/delivered/paid orders regardless of age', () => {
    const excludedStatuses = [
      'ຍົກເລີກອໍເດີ',
      'ສຳເລັດ',
      'ສົ່ງເຄື່ອງແລ້ວ',
      'ສົ່ງເຄື່ອງໃຫ້ລູກຄ້າແລ້ວ',
      'ໄດ້ຮັບເງິນແລ້ວ',
      'ປິດບິນແລ້ວ',
    ];

    for (const status of excludedStatuses) {
      for (const childStatus of ['ສັ່ງເຄື່ອງແລ້ວ', 'ເຄື່ອງມາຮອດແລ້ວ']) {
        const res = evaluateOrderOverdue(
          {
            id: `ex-${status}-${childStatus}`,
            status,
            status_updated_at: daysBefore(40),
            items: [{ status: childStatus }],
          },
          DEFAULT_OVERDUE_THRESHOLDS,
          NOW
        );
        assert.equal(res.isOverdue, false, `expected excluded status ${status} (child ${childStatus})`);
        assert.equal(res.kind, null);
        assert.equal(res.severity, null);
        assert.equal(formatOverdueLabel(res), '');
      }
    }

    // All items cancelled -> excluded
    const allItemsCancelled = evaluateOrderOverdue(
      {
        id: 'ex-items',
        status: 'ສັ່ງເຄື່ອງແລ້ວ',
        status_updated_at: daysBefore(30),
        items: [{ status: 'ຍົກເລີກອໍເດີ' }],
      },
      DEFAULT_OVERDUE_THRESHOLDS,
      NOW
    );
    assert.equal(allItemsCancelled.isOverdue, false);
  });

  it('handles diverse date formats safely and never produces NaN on invalid/missing dates', () => {
    // Prefer status_updated_at over created_at and order_date
    const prefersUpdated = evaluateOrderOverdue(
      {
        id: 'd-pref',
        status: 'ສັ່ງເຄື່ອງແລ້ວ',
        status_updated_at: daysBefore(2),
        created_at: daysBefore(25),
        order_date: '01/11/2026',
      },
      DEFAULT_OVERDUE_THRESHOLDS,
      NOW
    );
    assert.equal(prefersUpdated.isOverdue, false);
    assert.equal(prefersUpdated.daysElapsed, 2);

    // Invalid status_updated_at falls back cleanly to created_at (Firestore { seconds })
    const firestoreFallback = evaluateOrderOverdue(
      {
        id: 'd-fs',
        status: 'ສັ່ງເຄື່ອງແລ້ວ',
        status_updated_at: 'invalid-date-value',
        created_at: { seconds: Math.floor((NOW - 15 * DAY_MS) / 1000) },
      },
      DEFAULT_OVERDUE_THRESHOLDS,
      NOW
    );
    assert.equal(firestoreFallback.isOverdue, true);
    assert.equal(firestoreFallback.daysElapsed, 15);

    // DD/MM/YYYY in order_date
    const dmy = evaluateOrderOverdue(
      {
        id: 'd-dmy',
        status: 'ເຄື່ອງມາຮອດແລ້ວ',
        order_date: '10/12/2026',
      },
      DEFAULT_OVERDUE_THRESHOLDS,
      new Date(2026, 11, 15, 12, 0, 0).getTime()
    );
    assert.equal(dmy.isOverdue, true);
    assert.equal(dmy.kind, 'pickup');
    assert.equal(dmy.daysElapsed, 5);

    // Date object & ms number
    const fromDateObj = evaluateOrderOverdue(
      {
        id: 'd-obj',
        status: 'ສົ່ງບິນແລ້ວ',
        status_updated_at: new Date(NOW - 4 * DAY_MS),
      },
      DEFAULT_OVERDUE_THRESHOLDS,
      NOW
    );
    assert.equal(fromDateObj.isOverdue, true);
    assert.equal(fromDateObj.daysElapsed, 4);

    const fromMs = evaluateOrderOverdue(
      {
        id: 'd-ms',
        status: 'ສົ່ງບິນແລ້ວ',
        created_at: NOW - 7 * DAY_MS,
      },
      DEFAULT_OVERDUE_THRESHOLDS,
      NOW
    );
    assert.equal(fromMs.isOverdue, true);
    assert.equal(fromMs.daysElapsed, 7);
    assert.equal(fromMs.severity, 'critical');

    // Missing / corrupt / invalid calendar dates -> safe non-overdue, no NaN
    assert.equal(parseOverdueTimestamp('31/02/2026'), null);
    assert.equal(parseOverdueTimestamp(NaN), null);
    assert.equal(parseOverdueTimestamp(new Date('bad')), null);

    const missingDate = evaluateOrderOverdue(
      {
        id: 'd-bad',
        status: 'ສັ່ງເຄື່ອງແລ້ວ',
        status_updated_at: 'not-a-date',
        created_at: null,
        order_date: '99/99/2026',
      },
      DEFAULT_OVERDUE_THRESHOLDS,
      NOW
    );
    assert.equal(missingDate.isOverdue, false);
    assert.equal(Number.isNaN(missingDate.daysElapsed), false);
    assert.equal(missingDate.daysElapsed, 0);

    // Future date clamps to 0 days
    const futureOrder = evaluateOrderOverdue(
      {
        id: 'd-future',
        status: 'ສັ່ງເຄື່ອງແລ້ວ',
        status_updated_at: daysBefore(-5),
      },
      DEFAULT_OVERDUE_THRESHOLDS,
      NOW
    );
    assert.equal(futureOrder.isOverdue, false);
    assert.equal(futureOrder.daysElapsed, 0);
  });

  it('summarizes overdue orders accurately and matches overdue filters', () => {
    const orders: OverdueOrderLike[] = [
      { id: '1', status: 'ສັ່ງເຄື່ອງແລ້ວ', status_updated_at: daysBefore(14) }, // ordered warning
      { id: '2', status: 'ສັ່ງເຄື່ອງແລ້ວ', status_updated_at: daysBefore(20) }, // ordered critical
      { id: '3', status: 'ເຄື່ອງມາຮອດແລ້ວ', status_updated_at: daysBefore(4) }, // pickup warning
      { id: '4', status: 'ແຈ້ງລູກຄ້າແລ້ວ', status_updated_at: daysBefore(8) }, // pickup critical
      { id: '5', status: 'ສັ່ງເຄື່ອງແລ້ວ', status_updated_at: daysBefore(3) }, // not overdue
      { id: '6', status: 'ຍົກເລີກອໍເດີ', status_updated_at: daysBefore(40) }, // excluded
      { id: '7', status: 'ສົ່ງເຄື່ອງແລ້ວ', status_updated_at: daysBefore(40) }, // excluded
    ];

    const summary = summarizeOverdueOrders(orders, DEFAULT_OVERDUE_THRESHOLDS, NOW);
    assert.equal(summary.total, 4);
    assert.equal(summary.orderedCount, 2);
    assert.equal(summary.pickupCount, 2);
    assert.equal(summary.criticalCount, 2);
    assert.equal(Object.keys(summary.byOrderId).length, 7);

    // Filter matching
    assert.equal(matchesOverdueFilter(summary.byOrderId['5'], null), true);
    assert.equal(matchesOverdueFilter(summary.byOrderId['5'], 'overdue_all'), false);
    assert.equal(matchesOverdueFilter(summary.byOrderId['1'], 'overdue_all'), true);
    assert.equal(matchesOverdueFilter(summary.byOrderId['1'], 'overdue_ordered'), true);
    assert.equal(matchesOverdueFilter(summary.byOrderId['1'], 'overdue_pickup'), false);
    assert.equal(matchesOverdueFilter(summary.byOrderId['3'], 'overdue_pickup'), true);
    assert.equal(matchesOverdueFilter(summary.byOrderId['3'], 'overdue_ordered'), false);
    assert.equal(matchesOverdueFilter(summary.byOrderId['6'], 'overdue_all'), false);
  });

  it('clamps thresholds to 1..90 and isolates localStorage per shop via isNamfonAlias', () => {
    assert.deepEqual(normalizeOverdueThresholds({ orderedDays: 0, pickupDays: 120 }), {
      orderedDays: 1,
      pickupDays: 90,
    });
    assert.deepEqual(normalizeOverdueThresholds({ orderedDays: NaN, pickupDays: -5 }), {
      orderedDays: DEFAULT_OVERDUE_THRESHOLDS.orderedDays,
      pickupDays: 1,
    });

    assert.equal(getOverdueThresholdsStorageKey('namfon'), 'overdue_thresholds_namfon');
    assert.equal(getOverdueThresholdsStorageKey('2055796816'), 'overdue_thresholds_namfon');
    assert.equal(getOverdueThresholdsStorageKey('02055796816'), 'overdue_thresholds_namfon');
    assert.equal(getOverdueThresholdsStorageKey('shop_b'), 'overdue_thresholds_shop_b');

    // Mock global localStorage for Node test environment
    const store = new Map<string, string>();
    const prevStorage = (globalThis as { localStorage?: Storage }).localStorage;
    (globalThis as { localStorage?: Storage }).localStorage = {
      get length() {
        return store.size;
      },
      clear: () => store.clear(),
      getItem: (k: string) => (store.has(k) ? store.get(k)! : null),
      key: (i: number) => Array.from(store.keys())[i] ?? null,
      removeItem: (k: string) => {
        store.delete(k);
      },
      setItem: (k: string, v: string) => {
        store.set(k, String(v));
      },
    };

    try {
      assert.deepEqual(getOverdueThresholds('namfon'), DEFAULT_OVERDUE_THRESHOLDS);
      const savedNamfon = saveOverdueThresholds('2055796816', { orderedDays: 15, pickupDays: 4 });
      assert.deepEqual(savedNamfon, { orderedDays: 15, pickupDays: 4 });
      assert.deepEqual(getOverdueThresholds('namfon'), { orderedDays: 15, pickupDays: 4 });

      // Other shop remains untouched and independent
      assert.deepEqual(getOverdueThresholds('shop_b'), DEFAULT_OVERDUE_THRESHOLDS);
      saveOverdueThresholds('shop_b', { orderedDays: 200, pickupDays: 0 });
      assert.deepEqual(getOverdueThresholds('shop_b'), { orderedDays: 90, pickupDays: 1 });
      assert.deepEqual(getOverdueThresholds('namfon'), { orderedDays: 15, pickupDays: 4 });
    } finally {
      if (prevStorage === undefined) {
        delete (globalThis as { localStorage?: Storage }).localStorage;
      } else {
        (globalThis as { localStorage?: Storage }).localStorage = prevStorage;
      }
    }
  });
});
