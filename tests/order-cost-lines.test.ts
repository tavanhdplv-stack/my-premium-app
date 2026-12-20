import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import type { Order } from '../app/components/order-list/orderListTypes';
import { orderCostLines, summarizeCostLines } from '../app/lib/orderCostLines.ts';
import { batchItemTotals, belongsToCostBatch, normalizeBatches, pendingCostSelection } from '../app/lib/orderBatchCost.ts';

const first = '2026-12-10T06:00:00Z';
const later = '2026-12-13T06:00:00Z';
const reset = Date.parse('2026-12-12T06:00:00Z');
const order = {
  id: 'A', created_at: first, shipping_fee: 5000, total_expenses: 1000,
  notes: '[DISCOUNT:percent:10]',
  items: [
    { id: 'A1', name: 'one', qty: 2, cost: 20000, price: 40000, _cost_updated_at: first, _cost_by: 'Alice' },
    { id: 'A2', name: 'two', qty: 1, cost: 30000, price: 60000, _cost_updated_at: later, _cost_by: 'Bob' },
    { id: 'A3', name: 'cancelled', qty: 1, cost: 50000, price: 60000, status: 'ຍົກເລີກອໍເດີ' },
  ],
} as Order;

describe('separate item cost entries in one order', () => {
  it('selects only pending lines across mixed, complete, empty and cancelled orders', () => {
    const mixed = { id: 'B', items: [
      { cost: 5000 }, { cost: 0, qty: 3 }, { status: 'ຍົກເລີກອໍເດີ' },
    ] };
    const orders = [order, mixed, { id: 'C', items: [{}] }, { id: 'D', items: [] },
      { id: 'E', status: 'ຍົກເລີກອໍເດີ', items: [{ cost: 0 }] }, { id: 'unselected', items: [{}] }];
    const ids = ['C', 'A', 'B', 'B', 'D', 'E', 'missing'];
    const selection = pendingCostSelection(ids, orders);
    assert.deepEqual(selection, { orderIds: ['C', 'B'], count: 2 });
    const [draft] = normalizeBatches([{ id: 'new', orderIds: selection.orderIds,
      itemCnyMap: { 'B::0': 99, 'B::1': 12, 'B::2': 55 } }]);
    assert.deepEqual(batchItemTotals(draft, [mixed]), { orderIds: new Set(['B']), count: 1, cny: 36 });
    const completed = { ...mixed, items: [{ cost: 5000 }, { cost: 8000 }, mixed.items[2]] };
    assert.deepEqual(pendingCostSelection(ids, [order, completed]), { orderIds: [], count: 0 });
    assert.equal(batchItemTotals(draft, [completed]).count, 0);
  });

  it('keeps the first contribution stable and excludes pending or cancelled rows', () => {
    const pending = { ...order, items: order.items.map(i => i.id === 'A2' ? { ...i, cost: 0 } : i) };
    const lines = orderCostLines(order);
    assert.deepEqual(orderCostLines(pending), [lines[0]]);
    assert.deepEqual(lines.map(l => l.person), ['Alice', 'Bob']);
    assert.deepEqual(summarizeCostLines(lines, reset, Infinity), {cost: 30000, profit: 24000, count: 1});
    assert.deepEqual(summarizeCostLines(lines, 0, reset), {cost: 46000, profit: 26000, count: 1});
    assert.deepEqual(summarizeCostLines(lines, 0, Infinity), {cost: 76000, profit: 50000, count: 1});
  });

  it('uses the creation date for legacy lines and retains aggregate-only orders', () => {
    const legacy = { ...order, items: [{ ...order.items[0], _cost_updated_at: undefined }, order.items[1]] };
    assert.equal(orderCostLines(legacy)[0].time, Date.parse(first));
    assert.equal(orderCostLines({ ...order, items: [], total_cost: 42000 })[0].cost, 48000);
    assert.deepEqual(orderCostLines({ ...order, status: 'ຍົກເລີກອໍເດີ' }), []);
  });

  it('separates a new purchase batch from a previously applied CNY allocation', () => {
    const [batch] = normalizeBatches([{ id: 'old', orderIds: ['A'], appliedAt: first, itemCnyMap: {'A::0': 12} }]);
    const next = { ...batch, id: 'next', appliedAt: undefined, itemCnyMap: {} };
    const totals = batchItemTotals(batch, [order]);
    assert.equal(totals.count, 1);
    assert.equal(totals.cny, 24);
    assert.equal(belongsToCostBatch(next, 'A::0', {cost: 20000}), false);
    assert.equal(belongsToCostBatch(next, 'A::1', {cost: 0}), true);
    assert.equal(belongsToCostBatch(batch, 'A::0', {cost: 20000}), true);
    assert.equal(belongsToCostBatch(batch, 'A::1', {cost: 0}), false);
    assert.equal(belongsToCostBatch(batch, 'A::0', {cost: 30000, _cost_batch_id: 'next'}), false);
  });
});
