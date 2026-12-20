import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import {
  buildMergeOrderPlan,
  canMergeSourceOrder,
  canMergeTargetOrder,
} from '../app/lib/mergeOrder.ts';
import { type OrderLikeForSplit } from '../app/lib/splitOrder.ts';
import { computeOrderNumbers } from '../app/lib/companyFinance.ts';

function makeOrder(overrides: Partial<OrderLikeForSplit> = {}): OrderLikeForSplit {
  return {
    id: 'ord-a',
    customer_name: 'ລູກຄ້າ A',
    phone: '2055551111',
    transport: 'ANS',
    village: 'ຄູວຽງ',
    district: 'ສີສັດຕະນາກ',
    province: 'ນະຄອນຫຼວງ',
    order_date: '2026-12-15',
    created_at: '2026-12-15T08:00:00.000Z',
    status: 'ຮັບອໍເດີແລ້ວ',
    payment_method: 'COD',
    deposit: 20000,
    shipping_fee: 10000,
    total_expenses: 5000,
    expenses: [{ id: 'e1', name: 'ຄ່າຖົງ', amount: 5000 }],
    notes: '[SHOP:namfon]',
    items: [
      {
        id: 'it-1',
        name: 'ເສື້ອ',
        qty: 1,
        cost: 40000,
        price: 100000,
        status: 'ສັ່ງເຄື່ອງແລ້ວ',
        imageUrl: 'https://r2.example.com/a.jpg',
      },
    ],
    total_sales: 100000,
    price: 100000,
    total_cost: 40000,
    total_profit: 45000,
    ...overrides,
  };
}

describe('Merge Order (ລວມອໍເດີ) engine & accounting invariants', () => {
  it('merges two COD orders (same or different customers) while conserving sales, costs, deposits, and profit', () => {
    const billA = makeOrder({ id: 'ord-a', deposit: 20000, shipping_fee: 10000, total_expenses: 5000 });
    const billB = makeOrder({
      id: 'ord-b',
      customer_name: 'ລູກຄ້າ B',
      phone: '2099992222',
      deposit: 30000,
      shipping_fee: 15000,
      total_expenses: 2000,
      expenses: [{ id: 'e1', name: 'ຄ່າຫໍ່', amount: 2000 }],
      items: [
        {
          id: 'it-1', // intentionally colliding item id
          name: 'ກະເປົາ',
          qty: 2,
          cost: 30000,
          price: 80000,
          status: 'ສັ່ງເຄື່ອງແລ້ວ',
          imageUrl: 'https://r2.example.com/b.jpg',
        },
      ],
      total_sales: 160000,
      price: 160000,
      total_cost: 60000,
    });

    const beforeA = computeOrderNumbers(billA);
    const beforeB = computeOrderNumbers(billB);

    const plan = buildMergeOrderPlan({
      target: billA,
      sources: [billB],
      nowIso: '2026-12-17T07:00:00.000Z',
    });

    assert.equal(plan.valid, true);
    assert.deepEqual(plan.sourceIds, ['ord-b']);
    assert.equal(plan.merged.activeItemsCount, 2);
    assert.equal(plan.merged.totalQty, 3);
    // Colliding item ID must be deduplicated
    assert.notEqual(plan.merged.items[0].id, plan.merged.items[1].id);
    assert.equal(plan.merged.totalSales, 260000);
    assert.equal(plan.merged.deposit, 50000);
    assert.equal(plan.merged.remainingBalance, 210000);
    assert.equal(plan.merged.paymentMethod, 'COD');
    assert.equal(plan.merged.status, 'ສັ່ງເຄື່ອງແລ້ວ');

    const afterMerged = computeOrderNumbers({ ...billA, ...plan.targetUpdatePayload });
    assert.equal(afterMerged.sales, beforeA.sales + beforeB.sales);
    assert.equal(afterMerged.productCost, beforeA.productCost + beforeB.productCost);
    assert.equal(afterMerged.shippingCost, beforeA.shippingCost + beforeB.shippingCost);
    assert.equal(afterMerged.orderExpenses, beforeA.orderExpenses + beforeB.orderExpenses);
    assert.equal(afterMerged.totalOrderCost, beforeA.totalOrderCost + beforeB.totalOrderCost);
    assert.equal(afterMerged.profit, beforeA.profit + beforeB.profit);
  });

  it('preserves full-paid credit when merging a paid-in-full bill (deposit=0) with an unpaid COD bill', () => {
    const paidBill = makeOrder({
      id: 'ord-paid',
      payment_method: 'ຈ່າຍແລ້ວ',
      deposit: 0,
      shipping_fee: 0,
      total_expenses: 0,
      expenses: [],
      items: [{ id: 'p1', name: 'A', qty: 1, cost: 40000, price: 100000, status: 'ເຄື່ອງມາຮອດແລ້ວ' }],
    });
    const codBill = makeOrder({
      id: 'ord-cod',
      payment_method: 'COD',
      deposit: 20000,
      shipping_fee: 0,
      total_expenses: 0,
      expenses: [],
      items: [{ id: 'p2', name: 'B', qty: 1, cost: 30000, price: 80000, status: 'ເຄື່ອງມາຮອດແລ້ວ' }],
    });

    const plan = buildMergeOrderPlan({ target: paidBill, sources: [codBill] });
    assert.equal(plan.valid, true);
    assert.equal(plan.merged.totalSales, 180000);
    assert.equal(plan.merged.deposit, 120000);
    assert.equal(plan.merged.remainingBalance, 60000);
    assert.equal(plan.merged.paymentMethod, 'COD');
  });

  it('combines mixed discounts accurately without losing or doubling discount kip', () => {
    const billA = makeOrder({
      id: 'ord-d1',
      shipping_fee: 0,
      total_expenses: 0,
      expenses: [],
      notes: '[SHOP:namfon] [DISCOUNT:percent:10]',
      items: [{ id: 'd1', name: 'A', qty: 1, cost: 40000, price: 100000, status: 'ຮັບອໍເດີແລ້ວ' }],
    });
    const billB = makeOrder({
      id: 'ord-d2',
      shipping_fee: 0,
      total_expenses: 0,
      expenses: [],
      notes: '[SHOP:namfon] [DISCOUNT:amount:15000]',
      items: [{ id: 'd2', name: 'B', qty: 1, cost: 50000, price: 200000, status: 'ຮັບອໍເດີແລ້ວ' }],
    });

    const beforeTotal = computeOrderNumbers(billA).sales + computeOrderNumbers(billB).sales;
    assert.equal(beforeTotal, 90000 + 185000);

    const plan = buildMergeOrderPlan({ target: billA, sources: [billB] });
    assert.equal(plan.valid, true);
    assert.equal(plan.merged.discountAmount, 25000);
    assert.equal(plan.merged.totalSales, 275000);
    assert.equal(
      computeOrderNumbers({ ...billA, ...plan.targetUpdatePayload }).sales,
      beforeTotal
    );
  });

  it('backfills missing shipping address fields on target from source while preserving target values', () => {
    const target = makeOrder({
      id: 'ord-t',
      transport: '',
      village: '',
      district: '',
      province: 'ນະຄອນຫຼວງ',
    });
    const source = makeOrder({
      id: 'ord-s',
      transport: 'HAL',
      village: 'ໂພນຕ້ອງ',
      district: 'ຈັນທະບູລີ',
      province: 'ຫຼວງພະບາງ',
    });

    const plan = buildMergeOrderPlan({ target, sources: [source] });
    assert.equal(plan.valid, true);
    assert.equal(plan.targetUpdatePayload.transport, 'HAL');
    assert.equal(plan.targetUpdatePayload.village, 'ໂພນຕ້ອງ');
    assert.equal(plan.targetUpdatePayload.district, 'ຈັນທະບູລີ');
    // Existing target province must be preserved
    assert.equal(plan.targetUpdatePayload.province, 'ນະຄອນຫຼວງ');
  });

  it('rejects cancelled target, cancelled source, self-merge, and empty sources', () => {
    const active = makeOrder({ id: 'ord-1' });
    const cancelled = makeOrder({ id: 'ord-2', status: 'ຍົກເລີກອໍເດີ' });

    assert.equal(canMergeTargetOrder(cancelled), false);
    assert.equal(canMergeSourceOrder(active, 'ord-1'), false);
    assert.equal(canMergeSourceOrder(cancelled, 'ord-1'), false);

    assert.equal(buildMergeOrderPlan({ target: cancelled, sources: [active] }).valid, false);
    assert.equal(buildMergeOrderPlan({ target: active, sources: [cancelled] }).valid, false);
    assert.equal(buildMergeOrderPlan({ target: active, sources: [active] }).valid, false);
    assert.equal(buildMergeOrderPlan({ target: active, sources: [] }).valid, false);
  });
});
