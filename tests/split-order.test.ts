import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import {
  buildSplitOrderPlan,
  canSplitOrder,
  getArrivedSplitSelections,
  getOrderSplitSnapshotSignature,
  type OrderLikeForSplit,
} from '../app/lib/splitOrder.ts';
import { computeOrderNumbers } from '../app/lib/companyFinance.ts';

function makeMultiItemOrder(overrides: Partial<OrderLikeForSplit> = {}): OrderLikeForSplit {
  return {
    id: 'orig-order-1',
    customer_name: 'ລູກຄ້າທົ່ວໄປ',
    phone: '2054630347',
    transport: 'ANS',
    village: 'ຄູວຽງ',
    district: 'ສີສັດຕະນາກ',
    province: 'ນະຄອນຫຼວງ',
    order_date: '2026-11-20',
    created_at: '2026-11-20T08:00:00.000Z',
    status: 'ຮັບອໍເດີແລ້ວ',
    payment_method: 'COD',
    deposit: 0,
    shipping_fee: 15000,
    total_expenses: 5000,
    expenses: [{ id: 'e1', name: 'ຄ່າຫຸ້ມຫໍ່', amount: 5000 }],
    ordered_by: 'ຕາວັນ',
    notes: '[SHOP:namfon] [STAFF:st1] [NOTIFY:1] #STARRED#',
    items: [
      {
        id: 'it-1',
        name: 'ເຄສໄອໂຟນ 11',
        qty: 1,
        cost: 19802,
        price: 100000,
        status: 'ເຄື່ອງມາຮອດແລ້ວ',
        imageUrl: 'https://r2.example.com/1.jpg',
      },
      {
        id: 'it-2',
        name: 'ສີແດງ 2',
        qty: 2,
        cost: 16621,
        price: 80000,
        status: 'ເຄື່ອງມາຮອດແລ້ວ',
        imageUrl: 'https://r2.example.com/2.jpg',
      },
      {
        id: 'it-3',
        name: 'ເຄສຊິລິໂຄນ',
        qty: 1,
        cost: 19768,
        price: 120000,
        status: 'ສັ່ງເຄື່ອງແລ້ວ',
        imageUrl: 'https://r2.example.com/3.jpg',
      },
    ],
    total_sales: 380000,
    price: 380000,
    total_cost: 72812,
    total_profit: 287188,
    ...overrides,
  };
}

describe('Split Order (ແຍກອໍເດີ) engine & accounting invariants', () => {
  it('checks splittability accurately across single, multi-item, qty>1, and cancelled orders', () => {
    assert.equal(canSplitOrder(makeMultiItemOrder()), true);
    assert.equal(
      canSplitOrder(
        makeMultiItemOrder({
          status: 'ຍົກເລີກອໍເດີ',
        })
      ),
      false
    );
    assert.equal(
      canSplitOrder(
        makeMultiItemOrder({
          items: [{ id: 'a', name: 'A', qty: 1, cost: 10000, price: 20000, status: 'ຮັບອໍເດີແລ້ວ' }],
        })
      ),
      false
    );
    assert.equal(
      canSplitOrder(
        makeMultiItemOrder({
          items: [{ id: 'a', name: 'A', qty: 3, cost: 10000, price: 20000, status: 'ຮັບອໍເດີແລ້ວ' }],
        })
      ),
      true
    );
  });

  it('splits arrived items into a new bill while conserving total sales, cost, profit, and balance', () => {
    const orig = makeMultiItemOrder();
    const before = computeOrderNumbers(orig);
    const arrivedSel = getArrivedSplitSelections(orig);
    assert.deepEqual(arrivedSel, { 0: 1, 1: 2 });

    const plan = buildSplitOrderPlan({
      order: orig,
      selections: arrivedSel,
      newOrderId: 'split-uuid-001',
      nowIso: '2026-12-12T10:00:00.000Z',
    });

    assert.equal(plan.valid, true);
    assert.equal(plan.split.activeItemsCount, 2);
    assert.equal(plan.split.totalSales, 260000);
    assert.equal(plan.split.productCost, 19802 + 16621 * 2);
    assert.equal(plan.split.status, 'ເຄື່ອງມາຮອດແລ້ວ');

    assert.equal(plan.remaining.activeItemsCount, 1);
    assert.equal(plan.remaining.totalSales, 120000);
    assert.equal(plan.remaining.productCost, 19768);
    assert.equal(plan.remaining.status, 'ສັ່ງເຄື່ອງແລ້ວ');

    // Cross-check through computeOrderNumbers (used by Dashboard, Wallet, Home, List)
    const updatedOrigRow = { ...orig, ...plan.remainingUpdatePayload };
    const createdSplitRow = plan.newOrderInsertPayload;
    const afterOrig = computeOrderNumbers(updatedOrigRow);
    const afterSplit = computeOrderNumbers(createdSplitRow);

    assert.equal(afterOrig.sales + afterSplit.sales, before.sales);
    assert.equal(afterOrig.productCost + afterSplit.productCost, before.productCost);
    assert.equal(afterOrig.shippingCost + afterSplit.shippingCost, before.shippingCost);
    assert.equal(afterOrig.orderExpenses + afterSplit.orderExpenses, before.orderExpenses);
    assert.equal(afterOrig.totalOrderCost + afterSplit.totalOrderCost, before.totalOrderCost);
    assert.equal(afterOrig.profit + afterSplit.profit, before.profit);

    // Created_at stays in original month (+1s) so monthly reports do not drift across months
    assert.equal(createdSplitRow.created_at, '2026-11-20T08:00:01.000Z');
    // Transient tags stripped from split bill while shop & staff tags are preserved
    assert.ok(String(createdSplitRow.notes).includes('[SHOP:namfon]'));
    assert.ok(String(createdSplitRow.notes).includes('[STAFF:st1]'));
    assert.ok(!String(createdSplitRow.notes).includes('[NOTIFY:'));
    assert.ok(!String(createdSplitRow.notes).includes('#STARRED#'));
  });

  it('supports partial quantity splitting on a single line item without duplicating quantities', () => {
    const orig = makeMultiItemOrder({
      shipping_fee: 0,
      total_expenses: 0,
      expenses: [],
      items: [
        { id: 'line-1', name: 'ເສື້ອ', qty: 5, cost: 30000, price: 60000, status: 'ເຄື່ອງມາຮອດແລ້ວ' },
      ],
      total_sales: 300000,
      price: 300000,
      total_cost: 150000,
      total_profit: 150000,
    });

    const plan = buildSplitOrderPlan({
      order: orig,
      selections: { 0: 2 },
      newOrderId: 'split-qty-1',
    });

    assert.equal(plan.valid, true);
    assert.equal(plan.remaining.items[0].qty, 3);
    assert.equal(plan.split.items[0].qty, 2);
    assert.notEqual(plan.split.items[0].id, plan.remaining.items[0].id);
    assert.equal(plan.remaining.totalSales, 180000);
    assert.equal(plan.split.totalSales, 120000);
    assert.equal(plan.remaining.profit + plan.split.profit, 150000);
  });

  it('allocates fixed-amount discounts proportionally without double-counting', () => {
    const orig = makeMultiItemOrder({
      shipping_fee: 0,
      total_expenses: 0,
      expenses: [],
      notes: '[SHOP:namfon] [DISCOUNT:amount:50000]',
      items: [
        { id: 'a', name: 'A', qty: 1, cost: 40000, price: 100000, status: 'ເຄື່ອງມາຮອດແລ້ວ' },
        { id: 'b', name: 'B', qty: 1, cost: 120000, price: 300000, status: 'ສັ່ງເຄື່ອງແລ້ວ' },
      ],
    });
    const before = computeOrderNumbers(orig);
    assert.equal(before.sales, 350000);

    const plan = buildSplitOrderPlan({
      order: orig,
      selections: { 0: 1 },
      newOrderId: 'split-disc-amt',
    });

    assert.equal(plan.valid, true);
    // 100k / 400k = 25% of 50,000 = 12,500 discount on split; 37,500 on remaining
    assert.equal(plan.split.discountAmount, 12500);
    assert.equal(plan.remaining.discountAmount, 37500);
    assert.equal(plan.split.totalSales, 87500);
    assert.equal(plan.remaining.totalSales, 262500);

    const afterOrig = computeOrderNumbers({ ...orig, ...plan.remainingUpdatePayload });
    const afterSplit = computeOrderNumbers(plan.newOrderInsertPayload);
    assert.equal(afterOrig.sales + afterSplit.sales, before.sales);
    assert.equal(afterOrig.profit + afterSplit.profit, before.profit);
  });

  it('preserves percent discount on both bills accurately', () => {
    const orig = makeMultiItemOrder({
      shipping_fee: 0,
      total_expenses: 0,
      expenses: [],
      notes: '[SHOP:namfon] [DISCOUNT:percent:10]',
      items: [
        { id: 'a', name: 'A', qty: 1, cost: 40000, price: 100000, status: 'ເຄື່ອງມາຮອດແລ້ວ' },
        { id: 'b', name: 'B', qty: 1, cost: 80000, price: 200000, status: 'ສັ່ງເຄື່ອງແລ້ວ' },
      ],
    });

    const plan = buildSplitOrderPlan({
      order: orig,
      selections: { 0: 1 },
      newOrderId: 'split-disc-pct',
    });

    assert.equal(plan.valid, true);
    assert.equal(plan.split.totalSales, 90000);
    assert.equal(plan.remaining.totalSales, 180000);
    assert.ok(plan.remaining.notes.includes('[DISCOUNT:percent:10]'));
    assert.ok(plan.split.notes.includes('[DISCOUNT:percent:10]'));
  });

  it('conserves partial deposits across keep_original (with overflow), move_to_split, and custom modes', () => {
    const orig = makeMultiItemOrder({
      shipping_fee: 0,
      total_expenses: 0,
      expenses: [],
      deposit: 150000,
      payment_method: 'COD',
      items: [
        { id: 'a', name: 'A', qty: 1, cost: 40000, price: 100000, status: 'ເຄື່ອງມາຮອດແລ້ວ' },
        { id: 'b', name: 'B', qty: 1, cost: 50000, price: 120000, status: 'ສັ່ງເຄື່ອງແລ້ວ' },
      ],
    });

    // Mode 1: keep_original — original remaining sales is 120k, so 150k deposit keeps 120k (paid full) and spills 30k to split
    const keepPlan = buildSplitOrderPlan({
      order: orig,
      selections: { 0: 1 },
      depositMode: 'keep_original',
      newOrderId: 'split-dep-1',
    });
    assert.equal(keepPlan.valid, true);
    assert.equal(keepPlan.remaining.deposit, 120000);
    assert.equal(keepPlan.remaining.paymentMethod, 'ຈ່າຍແລ້ວ');
    assert.equal(keepPlan.remaining.remainingBalance, 0);
    assert.equal(keepPlan.split.deposit, 30000);
    assert.equal(keepPlan.split.paymentMethod, 'COD');
    assert.equal(keepPlan.split.remainingBalance, 70000);
    assert.equal(keepPlan.remaining.deposit + keepPlan.split.deposit, 150000);

    // Mode 2: move_to_split — split sales is 100k, so 100k moves to split (paid full) and 50k stays on original
    const movePlan = buildSplitOrderPlan({
      order: orig,
      selections: { 0: 1 },
      depositMode: 'move_to_split',
      newOrderId: 'split-dep-2',
    });
    assert.equal(movePlan.split.deposit, 100000);
    assert.equal(movePlan.split.paymentMethod, 'ຈ່າຍແລ້ວ');
    assert.equal(movePlan.split.remainingBalance, 0);
    assert.equal(movePlan.remaining.deposit, 50000);
    assert.equal(movePlan.remaining.paymentMethod, 'COD');
    assert.equal(movePlan.remaining.remainingBalance, 70000);
    assert.equal(movePlan.remaining.deposit + movePlan.split.deposit, 150000);

    // Mode 3: custom — split gets 60k, remaining gets 90k
    const customPlan = buildSplitOrderPlan({
      order: orig,
      selections: { 0: 1 },
      depositMode: 'custom',
      customSplitDeposit: 60000,
      newOrderId: 'split-dep-3',
    });
    assert.equal(customPlan.split.deposit, 60000);
    assert.equal(customPlan.remaining.deposit, 90000);
    assert.equal(customPlan.split.remainingBalance, 40000);
    assert.equal(customPlan.remaining.remainingBalance, 30000);
    assert.equal(
      customPlan.split.remainingBalance + customPlan.remaining.remainingBalance,
      220000 - 150000
    );
  });

  it('rejects empty selection or 100% full selection to prevent empty source bills', () => {
    const orig = makeMultiItemOrder();

    const emptyPlan = buildSplitOrderPlan({
      order: orig,
      selections: {},
      newOrderId: 'split-invalid-1',
    });
    assert.equal(emptyPlan.valid, false);

    const allPlan = buildSplitOrderPlan({
      order: orig,
      selections: { 0: 1, 1: 2, 2: 1 },
      newOrderId: 'split-invalid-2',
    });
    assert.equal(allPlan.valid, false);
  });

  it('detects concurrent changes to deposit, discount notes, item cost/status, and fees via snapshot signature', () => {
    const base = makeMultiItemOrder({ deposit: 50000 });
    const baseSig = getOrderSplitSnapshotSignature(base);

    assert.equal(
      getOrderSplitSnapshotSignature({ ...base, updated_at: '2026-12-14T12:00:00.000Z' }),
      baseSig
    );
    assert.notEqual(
      getOrderSplitSnapshotSignature({ ...base, deposit: 80000 }),
      baseSig
    );
    assert.notEqual(
      getOrderSplitSnapshotSignature({ ...base, notes: `${base.notes} [DISCOUNT:amount:10000]` }),
      baseSig
    );
    assert.notEqual(
      getOrderSplitSnapshotSignature({
        ...base,
        items: (base.items || []).map((it, i) => (i === 0 ? { ...it, cost: it.cost + 5000 } : it)),
      }),
      baseSig
    );
    assert.notEqual(
      getOrderSplitSnapshotSignature({
        ...base,
        items: (base.items || []).map((it, i) => (i === 2 ? { ...it, status: 'ເຄື່ອງມາຮອດແລ້ວ' } : it)),
      }),
      baseSig
    );
    assert.notEqual(
      getOrderSplitSnapshotSignature({ ...base, shipping_fee: 25000 }),
      baseSig
    );
    assert.notEqual(
      getOrderSplitSnapshotSignature({ ...base, payment_method: 'ຈ່າຍແລ້ວ' }),
      baseSig
    );
  });
});
