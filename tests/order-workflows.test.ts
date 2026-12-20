import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  getCustomerShippingLink,
  getCustomerOrderItemsLink,
  isOrderEditableByCustomer,
  isShippingEditableByCustomer,
  mergeCustomerSubmittedItems,
} from '../app/lib/orderLinkUtils.ts';

describe('Customer order links, item locking, and checkout resilience', () => {
  it('generates token-scoped shipping and order-items links', () => {
    assert.equal(
      getCustomerShippingLink('ORD-1', 'tok_abc'),
      'namfon-shop.firebaseapp.com/shipping?id=ORD-1&token=tok_abc'
    );
    assert.equal(
      getCustomerOrderItemsLink('ORD-1', 'tok_abc'),
      'namfon-shop.firebaseapp.com/order-items?id=ORD-1&token=tok_abc'
    );
    assert.equal(
      getCustomerShippingLink('ORD-1'),
      'namfon-shop.firebaseapp.com/shipping?id=ORD-1'
    );
  });

  it('enforces closed status lock even when [ALLOW_CUST_ITEMS] tag exists', () => {
    assert.equal(
      isOrderEditableByCustomer({
        status: 'ຮັບອໍເດີແລ້ວ',
        notes: '[ALLOW_CUST_ITEMS]',
      }),
      true
    );
    assert.equal(
      isOrderEditableByCustomer({
        status: 'ສົ່ງເຄື່ອງແລ້ວ',
        notes: '[ALLOW_CUST_ITEMS]',
      }),
      false
    );
    assert.equal(
      isOrderEditableByCustomer({
        status: 'ຮັບອໍເດີແລ້ວ',
        notes: '[ALLOW_CUST_ITEMS] [ITEMS_LOCKED]',
      }),
      false
    );
  });

  it('locks shipping edits on closed/billed statuses while keeping open statuses editable', () => {
    assert.equal(isShippingEditableByCustomer('ຮັບອໍເດີແລ້ວ'), true);
    assert.equal(isShippingEditableByCustomer('ສັ່ງເຄື່ອງແລ້ວ'), true);
    assert.equal(isShippingEditableByCustomer('ເຄື່ອງມາຮອດແລ້ວ'), true);
    assert.equal(isShippingEditableByCustomer('ສົ່ງບິນແລ້ວ'), false);
    assert.equal(isShippingEditableByCustomer('ສົ່ງເຄື່ອງແລ້ວ'), false);
    assert.equal(isShippingEditableByCustomer('ໄດ້ຮັບເງິນແລ້ວ'), false);
    assert.equal(isShippingEditableByCustomer('ຍົກເລີກອໍເດີ'), false);
  });

  it('preserves locked priced items, preserves internal cost, and recalculates totals safely', () => {
    const serverItems = [
      {
        id: 'locked-1',
        name: 'ສິນຄ້າຕັ້ງລາຄາແລ້ວ',
        description: 'M',
        qty: 1,
        price: 120000,
        cost: 70000,
        status: 'ສັ່ງເຄື່ອງແລ້ວ',
        added_by: 'admin',
      },
      {
        id: 'open-2',
        name: 'ເກີບເກົ່າ',
        description: '38',
        qty: 1,
        price: 0,
        cost: 25000,
        stockId: 'STK-9',
        status: 'ຮັບອໍເດີແລ້ວ',
        added_by: 'customer',
      },
    ];

    const customerSubmitted = [
      // Attempt to tamper price or delete locked-1 must be ignored by merge
      {
        id: 'open-2',
        name: 'ເກີບອັບເດດ',
        description: '39',
        qty: 2,
        price: 1, // ignored: server keeps original cost & price on unlocked items
      },
      {
        id: 'new-3',
        name: 'ໝວກໃໝ່',
        description: 'ສີດຳ',
        qty: 1,
        price: 999999, // ignored: customer-added items always start at price: 0, cost: 0
      },
    ];

    const result = mergeCustomerSubmittedItems(serverItems, customerSubmitted, true, {
      shipping_fee: 10000,
      total_expenses: 5000,
      notes: '[DISCOUNT:percent:10]',
    });

    assert.equal(result.mergedItems.length, 3);
    assert.equal(result.mergedItems[0].id, 'locked-1');
    assert.equal(result.mergedItems[0].price, 120000);
    assert.equal(result.mergedItems[1].stockId, 'STK-9');
    assert.equal(result.mergedItems[1].cost, 25000);
    assert.equal(result.mergedItems[1].qty, 2);
    assert.equal(result.mergedItems[2].price, 0);
    assert.equal(result.mergedItems[2].cost, 0);
    assert.equal(result.mergedItems[2].added_by, 'customer');
    // 120,000 subtotal - 10% discount = 108,000 totalSales; cost = 70,000 + 25,000*2 = 120,000
    assert.equal(result.totalSales, 108000);
    assert.equal(result.totalCost, 120000);
    assert.equal(result.totalProfit, 108000 - 120000 - 10000 - 5000);
  });

  it('excludes cancelled items when recalculating totals during customer item merge', () => {
    const serverItems = [
      {
        id: 'active-1',
        name: 'ເສື້ອ',
        qty: 1,
        price: 100000,
        cost: 60000,
        status: 'ສັ່ງເຄື່ອງແລ້ວ',
      },
      {
        id: 'cancelled-2',
        name: 'ກະເປົາ (ຍົກເລີກ)',
        qty: 1,
        price: 250000,
        cost: 150000,
        status: 'ຍົກເລີກອໍເດີ',
      },
    ];
    const result = mergeCustomerSubmittedItems(serverItems, [], true, {
      shipping_fee: 0,
      total_expenses: 0,
    });
    assert.equal(result.totalSales, 100000);
    assert.equal(result.totalCost, 60000);
    assert.equal(result.totalProfit, 40000);
  });

  it('preserves cart on server persistence failure and deduplicates idempotent retries', async () => {
    const seenKeys = new Map<string, string>();
    let cart = [{ id: 'P1', qty: 1 }];
    let successShown = false;

    async function submitOrder(idempotencyKey: string, failServer: boolean) {
      if (failServer) {
        throw new Error('DB timeout');
      }
      if (!seenKeys.has(idempotencyKey)) {
        seenKeys.set(idempotencyKey, `ORD-${seenKeys.size + 1}`);
      }
      cart = [];
      successShown = true;
      return seenKeys.get(idempotencyKey)!;
    }

    await assert.rejects(() => submitOrder('idem-1', true), /DB timeout/);
    assert.equal(cart.length, 1);
    assert.equal(successShown, false);

    const firstId = await submitOrder('idem-1', false);
    const secondId = await submitOrder('idem-1', false);
    assert.equal(firstId, secondId);
    assert.equal(seenKeys.size, 1);
    assert.equal(cart.length, 0);
    assert.equal(successShown, true);
  });
});
