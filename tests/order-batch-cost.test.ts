import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  buildDefaultBatchName,
  calculateBatchCnyAllocation,
  getBatchNoteTitle,
  getBatchOrderersNoteTitle,
  makeBatchItemKey,
  normalizeBatches,
  normalizeOrdererNames,
} from '../app/lib/orderBatchCost.ts';

describe('Order batch CNY-to-Kip cost allocation & shop scoping', () => {
  it('allocates exact total Kip across qty=1 items proportionally to CNY with 0 Kip rounding drift', () => {
    const k1 = makeBatchItemKey('ord-1', 0);
    const k2 = makeBatchItemKey('ord-2', 0);
    const k3 = makeBatchItemKey('ord-3', 0);

    const res = calculateBatchCnyAllocation({
      mode: 'total_kip',
      totalKipInput: 420000,
      rateInput: 0,
      entries: [
        { key: k1, orderId: 'ord-1', itemIndex: 0, qty: 1, cnyUnit: 35 },
        { key: k2, orderId: 'ord-2', itemIndex: 0, qty: 1, cnyUnit: 28 },
        { key: k3, orderId: 'ord-3', itemIndex: 0, qty: 1, cnyUnit: 69 },
      ],
    });

    assert.equal(res.totalCny, 132);
    assert.equal(res.effectiveTotalKip, 420000);
    assert.equal(res.allocatedTotalKip, 420000);
    assert.equal(
      res.byKey[k1].lineKip + res.byKey[k2].lineKip + res.byKey[k3].lineKip,
      420000
    );
    assert.ok(Math.abs(res.effectiveRate - 420000 / 132) < 1e-6);
    assert.ok(res.byKey[k3].kipUnit > res.byKey[k1].kipUnit);
    assert.ok(res.byKey[k1].kipUnit > res.byKey[k2].kipUnit);
  });

  it('handles mixed qty > 1 and qty = 1 items while preserving exact total Kip', () => {
    const k1 = makeBatchItemKey('ord-1', 0);
    const k2 = makeBatchItemKey('ord-2', 0);

    const res = calculateBatchCnyAllocation({
      mode: 'total_kip',
      totalKipInput: 475000,
      rateInput: 0,
      entries: [
        { key: k1, orderId: 'ord-1', itemIndex: 0, qty: 2, cnyUnit: 50 }, // 100 CNY line
        { key: k2, orderId: 'ord-2', itemIndex: 0, qty: 1, cnyUnit: 50 }, // 50 CNY line
      ],
    });

    assert.equal(res.totalCny, 150);
    assert.equal(res.allocatedTotalKip, 475000);
    assert.equal(res.byKey[k1].lineKip, res.byKey[k1].kipUnit * 2);
    assert.equal(res.byKey[k1].lineKip + res.byKey[k2].lineKip, 475000);
  });

  it('supports manual CNY rate mode and skips items with 0 CNY', () => {
    const k1 = makeBatchItemKey('ord-1', 0);
    const k2 = makeBatchItemKey('ord-2', 0);

    const res = calculateBatchCnyAllocation({
      mode: 'rate',
      totalKipInput: 0,
      rateInput: 3150,
      entries: [
        { key: k1, orderId: 'ord-1', itemIndex: 0, qty: 1, cnyUnit: 40 },
        { key: k2, orderId: 'ord-2', itemIndex: 0, qty: 1, cnyUnit: 0 },
      ],
    });

    assert.equal(res.totalCny, 40);
    assert.equal(res.effectiveTotalKip, 126000);
    assert.equal(res.allocatedTotalKip, 126000);
    assert.equal(res.byKey[k1].kipUnit, 126000);
    assert.equal(res.byKey[k2].kipUnit, 0);
  });

  it('scopes batch storage note keys per shop and increments daily default batch names', () => {
    assert.equal(getBatchNoteTitle('namfon'), '___ORDER_COST_BATCHES___');
    assert.equal(getBatchNoteTitle('2055796816'), '___ORDER_COST_BATCHES___');
    assert.equal(getBatchNoteTitle('shop_b'), '___ORDER_COST_BATCHES_shop_b___');

    const date = new Date(2026, 11, 1, 13, 0, 0); // 01/12
    const first = buildDefaultBatchName([], date);
    assert.equal(first, 'ຮອບສັ່ງ 01/12 #1');
    const second = buildDefaultBatchName(
      [
        {
          id: 'b1',
          name: first,
          createdAt: date.toISOString(),
          updatedAt: date.toISOString(),
          orderIds: ['o1'],
          totalKip: 0,
          cnyRate: 0,
          mode: 'total_kip',
          itemCnyMap: {},
        },
      ],
      date
    );
    assert.equal(second, 'ຮອບສັ່ງ 01/12 #2');
  });

  it('preserves orderedBy on batches and normalizes shop-scoped orderer preset lists', () => {
    assert.equal(getBatchOrderersNoteTitle('namfon'), '___ORDER_BATCH_ORDERERS___');
    assert.equal(getBatchOrderersNoteTitle('2055796816'), '___ORDER_BATCH_ORDERERS___');
    assert.equal(getBatchOrderersNoteTitle('shop_b'), '___ORDER_BATCH_ORDERERS_shop_b___');

    assert.deepEqual(
      normalizeOrdererNames(['  ນໍ້າຝົນ ', 'ຕາວັນ', 'ນໍ້າຝົນ', '', 'Admin A', 'admin a']),
      ['ນໍ້າຝົນ', 'ຕາວັນ', 'Admin A']
    );

    const normalized = normalizeBatches([
      {
        id: 'lot_1',
        name: 'ຮອບສັ່ງ 05/12 #1',
        createdAt: '2026-12-05T10:00:00.000Z',
        updatedAt: '2026-12-05T10:00:00.000Z',
        orderIds: ['o1'],
        totalKip: 500000,
        cnyRate: 3150,
        mode: 'total_kip',
        itemCnyMap: { 'o1::0': 100 },
        orderedBy: '  ນໍ້າຝົນ  ',
      },
      {
        id: 'lot_2',
        name: 'ຮອບສັ່ງ 05/12 #2',
        createdAt: '2026-12-05T11:00:00.000Z',
        updatedAt: '2026-12-05T11:00:00.000Z',
        orderIds: ['o2'],
        totalKip: 0,
        cnyRate: 0,
        mode: 'total_kip',
        itemCnyMap: {},
        orderedBy: '   ',
      },
    ]);

    assert.equal(normalized.length, 2);
    assert.equal(normalized[0].id, 'lot_2');
    assert.equal(normalized[0].orderedBy, undefined);
    assert.equal(normalized[1].id, 'lot_1');
    assert.equal(normalized[1].orderedBy, 'ນໍ້າຝົນ');
  });
});
