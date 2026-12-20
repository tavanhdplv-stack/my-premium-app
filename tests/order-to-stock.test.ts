import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import {
  planMoveOrdersToStock,
  buildStockInsertPayload,
  computeRemainingOrderAfterMove,
  buildForfeitedDepositTxPayload,
  buildQuickSellOrderPayload,
  buildStockWriteoffCostTxPayload,
} from '../app/lib/orderToStock.ts';
import {
  computeAllCompanyWalletsBalance,
  computePeriodCompanyFinancials,
  isCompanyOperatingExpenseTx,
  isLegacyStockPurchaseTx,
} from '../app/lib/companyFinance.ts';

describe('Order-to-Stock transfer workflow & wallet balance invariance', () => {
  it('plans single-item order move with full details and marks order for deletion', () => {
    const orders = [
      {
        id: '50',
        customer_name: 'ລູກຄ້າທົ່ວໄປ',
        status: 'ເຄື່ອງມາຮອດແລ້ວ',
        deposit: 0,
        items: [
          {
            id: 'i1',
            name: 'ຜ້າຫົ່ມ 100*150cm',
            description: 'ລາຍກາຕູນສີຟ້າ',
            qty: 1,
            cost: 40000,
            price: 89000,
            status: 'ເຄື່ອງມາຮອດແລ້ວ',
            imageUrl: 'https://pub-example.r2.dev/blanket.jpg',
          },
        ],
      },
    ];

    const plans = planMoveOrdersToStock(orders, [{ orderId: '50', itemIndex: 0 }]);
    assert.equal(plans.length, 1);
    assert.equal(plans[0].willDeleteOrder, true);
    assert.equal(plans[0].deposit, 0);
    assert.equal(plans[0].items.length, 1);
    assert.equal(plans[0].items[0].name, 'ຜ້າຫົ່ມ 100*150cm');
    assert.equal(plans[0].items[0].cost, 40000);
    assert.equal(plans[0].items[0].price, 89000);
    assert.equal(plans[0].items[0].imageUrl, 'https://pub-example.r2.dev/blanket.jpg');

    const payload = buildStockInsertPayload(plans[0].items[0], plans[0], 'namfon', '2026-12-07T04:00:00.000Z');
    assert.equal(payload.item_name, 'ຜ້າຫົ່ມ 100*150cm');
    assert.equal(payload.quantity, 1);
    assert.equal(payload.cost_price, 40000);
    assert.equal(payload.selling_price, 89000);
    assert.equal(payload.image_url, 'https://pub-example.r2.dev/blanket.jpg');
    assert.ok(payload.notes.startsWith('#INSTOCK#'));
    assert.ok(payload.notes.includes('ລາຍກາຕູນສີຟ້າ'));
    assert.ok(payload.notes.includes('[SHOP:namfon]'));

    const remaining = computeRemainingOrderAfterMove(orders[0], plans[0].itemIndices);
    assert.equal(remaining.shouldDelete, true);
  });

  it('moves only targeted item from a multi-item order and recalculates remaining totals accurately', () => {
    const order = {
      id: '88',
      customer_name: 'ນາງ ແກ້ວ',
      status: 'ເຄື່ອງມາຮອດແລ້ວ',
      deposit: 20000,
      shipping_fee: 10000,
      total_expenses: 0,
      notes: '[DISCOUNT:amount:5000]',
      items: [
        { id: 'a', name: 'ເສື້ອ', qty: 1, cost: 30000, price: 65000, status: 'ເຄື່ອງມາຮອດແລ້ວ' },
        { id: 'b', name: 'ກະເປົາ', qty: 2, cost: 25000, price: 50000, status: 'ສັ່ງເຄື່ອງແລ້ວ' },
      ],
    };

    const plans = planMoveOrdersToStock([order], [{ orderId: '88', itemIndex: 0 }]);
    assert.equal(plans.length, 1);
    assert.equal(plans[0].willDeleteOrder, false);
    assert.equal(plans[0].deposit, 0); // Deposit stays with the remaining order

    const remaining = computeRemainingOrderAfterMove(order, [0], '2026-12-07T04:00:00.000Z');
    assert.equal(remaining.shouldDelete, false);
    if (!remaining.shouldDelete) {
      assert.equal(remaining.items.length, 1);
      assert.equal(remaining.items[0].name, 'ກະເປົາ');
      // 2 * 50,000 - 5,000 discount = 95,000
      assert.equal(remaining.total_sales, 95000);
      // 2 * 25,000 = 50,000
      assert.equal(remaining.total_cost, 50000);
      // 95,000 - 50,000 - 10,000 shipping = 35,000
      assert.equal(remaining.total_profit, 35000);
      assert.equal(remaining.status, 'ສັ່ງເຄື່ອງແລ້ວ');
    }
  });

  it('skips already-cancelled items in full-order and batch transfer plans', () => {
    const orders = [
      {
        id: '101',
        customer_name: 'A',
        status: 'ເຄື່ອງມາຮອດແລ້ວ',
        items: [
          { name: 'Active Item', qty: 2, cost: 15000, price: 40000, status: 'ເຄື່ອງມາຮອດແລ້ວ' },
          { name: 'Cancelled Item', qty: 1, cost: 10000, price: 30000, status: 'ຍົກເລີກອໍເດີ' },
        ],
      },
    ];

    const plans = planMoveOrdersToStock(orders, [{ orderId: '101' }]);
    assert.equal(plans.length, 1);
    assert.equal(plans[0].items.length, 1);
    assert.equal(plans[0].items[0].name, 'Active Item');
    assert.equal(plans[0].willDeleteOrder, true);
  });

  it('keeps company wallet balance 100% invariant after moving a 0-deposit order to stock', () => {
    const wallets = [{ id: 'W-COMP', name: 'ກະເປົາບໍລິສັດ', type: 'W-COMP' }];
    const order = {
      id: '50',
      customer_name: 'ລູກຄ້າທົ່ວໄປ',
      status: 'ເຄື່ອງມາຮອດແລ້ວ',
      deposit: 0,
      wallet: 'W-COMP',
      items: [{ name: 'ຜ້າຫົ່ມ', qty: 1, cost: 40000, price: 89000, status: 'ເຄື່ອງມາຮອດແລ້ວ' }],
    };

    const balanceBefore = computeAllCompanyWalletsBalance({
      wallets,
      orders: [order],
      stocks: [],
      transactions: [],
    });
    assert.equal(balanceBefore, -40000);

    const [plan] = planMoveOrdersToStock([order], [{ orderId: '50' }]);
    const newStock = buildStockInsertPayload(plan.items[0], plan, 'namfon');

    // After move: order deleted, stock inserted
    const balanceAfter = computeAllCompanyWalletsBalance({
      wallets,
      orders: [],
      stocks: [newStock],
      transactions: [],
    });
    assert.equal(balanceAfter, balanceBefore);
  });

  it('keeps company wallet balance 100% invariant when moving an order with forfeited deposit', () => {
    const wallets = [{ id: 'W-COMP', name: 'ກະເປົາບໍລິສັດ', type: 'W-COMP' }];
    const order = {
      id: '51',
      customer_name: 'ນາງ ດາ',
      status: 'ເຄື່ອງມາຮອດແລ້ວ',
      deposit: 20000,
      wallet: 'W-COMP',
      items: [{ name: 'ເກີບ', qty: 1, cost: 50000, price: 120000, status: 'ເຄື່ອງມາຮອດແລ້ວ' }],
    };

    const balanceBefore = computeAllCompanyWalletsBalance({
      wallets,
      orders: [order],
      stocks: [],
      transactions: [],
    });
    // +20,000 deposit - 50,000 cost = -30,000
    assert.equal(balanceBefore, -30000);

    const [plan] = planMoveOrdersToStock([order], [{ orderId: '51' }]);
    assert.equal(plan.deposit, 20000);

    const newStock = buildStockInsertPayload(plan.items[0], plan, 'namfon');
    const depositTx = buildForfeitedDepositTxPayload(plan, 'W-COMP', 'namfon');

    const balanceAfter = computeAllCompanyWalletsBalance({
      wallets,
      orders: [],
      stocks: [newStock],
      transactions: [depositTx],
    });
    assert.equal(balanceAfter, balanceBefore);
  });

  it('quick-sells stock item with zero double-counting for both COD and Paid Full', () => {
    const wallets = [{ id: 'W-COMP', name: 'ກະເປົາບໍລິສັດ', type: 'W-COMP' }];
    const stockRow = {
      id: 'stk-1',
      item_name: 'ເສື້ອກັນໜາວ',
      itemName: 'ເສື້ອກັນໜາວ',
      quantity: 2,
      cost_price: 40000,
      costPrice: 40000,
      selling_price: 99000,
      sellingPrice: 99000,
      imageUrl: 'https://pub-example.r2.dev/hoodie.jpg',
    };

    // Before selling: 2 units in stock = -80,000 cost out
    const beforeBal = computeAllCompanyWalletsBalance({
      wallets,
      orders: [],
      stocks: [stockRow],
      transactions: [],
    });
    assert.equal(beforeBal, -80000);

    // 1. Sell 1 unit as COD (0 deposit): stock becomes 1, order has cost 40k, cash 0 -> balance still -80,000
    const codOrder = buildQuickSellOrderPayload({
      orderId: 'ord-cod',
      stock: stockRow,
      quantity: 1,
      unitPrice: 99000,
      customerName: 'ນາງ ບົວ',
      phone: '020 5555 1234',
      transport: 'ອານຸສິດ',
      paymentMethod: 'COD',
      deposit: 0,
      status: 'ກຽມສົ່ງເຄື່ອງ',
      shopSlug: 'namfon',
      nowIso: '2026-12-13T04:30:00.000Z',
    });
    assert.equal(codOrder.order_date, '2026-12-13');
    assert.equal(codOrder.total_sales, 99000);
    assert.equal(codOrder.total_cost, 40000);
    assert.equal(codOrder.total_profit, 59000);
    assert.equal(codOrder.items[0].stockId, 'stk-1');

    const afterCodBal = computeAllCompanyWalletsBalance({
      wallets,
      orders: [codOrder],
      stocks: [{ ...stockRow, quantity: 1 }],
      transactions: [],
    });
    assert.equal(afterCodBal, -80000);

    // 2. Sell remaining 1 unit as Paid Full: stock becomes 0, cash +99,000 -> balance becomes +19,000 (-80k + 99k)
    const paidOrder = buildQuickSellOrderPayload({
      orderId: 'ord-paid',
      stock: stockRow,
      quantity: 1,
      unitPrice: 99000,
      phone: '2055559999',
      paymentMethod: 'ຈ່າຍແລ້ວ',
      status: 'ກຽມສົ່ງເຄື່ອງ',
      shopSlug: 'namfon',
      nowIso: '2026-12-07T04:35:00.000Z',
    });
    assert.equal(paidOrder.customer_name, 'ລູກຄ້າທົ່ວໄປ');
    assert.equal(paidOrder.deposit, 99000);

    const afterPaidBal = computeAllCompanyWalletsBalance({
      wallets,
      orders: [codOrder, paidOrder],
      stocks: [{ ...stockRow, quantity: 0 }],
      transactions: [],
    });
    assert.equal(afterPaidBal, 19000);
  });

  it('conserves total company cost & wallet balance when deleting stock with KEEP COST, and refunds when DELETE COST', () => {
    const wallets = [{ id: 'W-COMP', name: 'ກະເປົາບໍລິສັດ', type: 'W-COMP' }];
    const stockRow = {
      id: 'st-blue-shirt',
      item_name: 'ເສື້ອລາຍສີຟ້າ',
      quantity: 2,
      cost_price: 67598,
      selling_price: 139000,
      created_at: '2026-12-19T04:00:00.000Z',
    };

    const beforeFin = computePeriodCompanyFinancials({
      orders: [],
      stocks: [stockRow],
      transactions: [],
    });
    const beforeBal = computeAllCompanyWalletsBalance({
      wallets,
      orders: [],
      stocks: [stockRow],
      transactions: [],
    });
    assert.equal(beforeFin.unsoldStockCost, 135196);
    assert.equal(beforeFin.totalCompanyCost, 135196);
    assert.equal(beforeBal, -135196);

    // Mode 1: Delete stock + KEEP COST in accounting
    const writeoffTx = buildStockWriteoffCostTxPayload(
      { itemName: stockRow.item_name, quantity: stockRow.quantity, costPrice: stockRow.cost_price },
      'W-COMP',
      'namfon',
      '2026-12-19T05:00:00.000Z'
    );
    assert.ok(writeoffTx);
    assert.equal(writeoffTx.amount, 135196);
    assert.equal(isLegacyStockPurchaseTx(writeoffTx), false);
    assert.equal(isCompanyOperatingExpenseTx(writeoffTx), true);

    const afterKeepFin = computePeriodCompanyFinancials({
      orders: [],
      stocks: [],
      transactions: [writeoffTx],
    });
    const afterKeepBal = computeAllCompanyWalletsBalance({
      wallets,
      orders: [],
      stocks: [],
      transactions: [writeoffTx],
    });
    assert.equal(afterKeepFin.unsoldStockCost, 0);
    assert.equal(afterKeepFin.generalExpenses, 135196);
    assert.equal(afterKeepFin.totalCompanyCost, beforeFin.totalCompanyCost);
    assert.equal(afterKeepBal, beforeBal);

    // Mode 2: Delete stock + DELETE COST (refund / entry mistake)
    const afterDeleteFin = computePeriodCompanyFinancials({
      orders: [],
      stocks: [],
      transactions: [],
    });
    const afterDeleteBal = computeAllCompanyWalletsBalance({
      wallets,
      orders: [],
      stocks: [],
      transactions: [],
    });
    assert.equal(afterDeleteFin.totalCompanyCost, 0);
    assert.equal(afterDeleteBal, 0);

    // Zero-cost stock returns null (never inserts 0 Kip junk transaction)
    const zeroTx = buildStockWriteoffCostTxPayload(
      { itemName: 'Free item', quantity: 0, costPrice: 67598 },
      'W-COMP',
      'namfon'
    );
    assert.equal(zeroTx, null);
  });
});
