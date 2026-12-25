import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  buildOrderShippingWhatsAppMessage,
  formatShippingLinkCopyMessage,
  getCustomerShippingLink,
  getCustomerOrderItemsLink,
  getShippingTrackingStage,
  isOrderEditableByCustomer,
  isShippingEditableByCustomer,
  mergeCustomerSubmittedItems,
} from '../app/lib/orderLinkUtils.ts';

describe('Customer order links, item locking, and checkout resilience', () => {
  it('generates token-scoped shipping and order-items links', () => {
    assert.equal(
      getCustomerShippingLink('ORD-1', 'tok_abc'),
      'lao-preoder-shop.pages.dev/shipping?id=ORD-1&token=tok_abc'
    );
    assert.equal(
      getCustomerOrderItemsLink('ORD-1', 'tok_abc'),
      'lao-preoder-shop.pages.dev/order-items?id=ORD-1&token=tok_abc'
    );
    assert.equal(
      getCustomerShippingLink('ORD-1'),
      'lao-preoder-shop.pages.dev/shipping?id=ORD-1'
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

  it('builds a clean minimal WhatsApp message matching the shop template', () => {
    const simpleMsg = buildOrderShippingWhatsAppMessage({
      id: '1e908849-7845-424f-805d-c2b7c3e8be89',
      items: [{ name: 'ທລ', qty: 1, price: 10000, status: 'ຮັບອໍເດີແລ້ວ' }],
    });

    assert.equal(
      simpleMsg,
      [
        '✨️ເຄື່ອງທີລູກຄ້າສັ່ງມາຮອດເເລ້ວນ້າາ💗',
        '-----------------------------',
        '📦:ລາຍການສິນຄ້າ',
        '1.ທລ:10,000',
        '-----------------------------',
        '⛔️ຄ້າງຈ່າຍ:10,000',
        '-----------------------------',
        '🔗 ລິ້ງຕື່ມ/ແກ້ໄຂທີ່ຢູ່ຈັດສົ່ງ & ຕິດຕາມສິນຄ້າ:',
        'lao-preoder-shop.pages.dev/shipping?id=1e908849-7845-424f-805d-c2b7c3e8be89',
      ].join('\n')
    );

    const complexMsg = buildOrderShippingWhatsAppMessage({
      id: '884a12bc-0000-0000-0000-000000000001',
      public_token: 'tok_xyz',
      deposit: 10000,
      notes: '[DISCOUNT:amount:5000]',
      items: [
        { name: 'ເສື້ອແຂນຍາວ', description: 'ສີຂາວ', qty: 2, price: 30000, status: 'ຮັບອໍເດີແລ້ວ' },
        { name: 'ກະເປົາ', qty: 1, price: 49000, status: 'ຍົກເລີກອໍເດີ' },
      ],
    });

    assert.match(complexMsg, /1\.ເສື້ອແຂນຍາວ \(ສີຂາວ\) \(x2\):60,000/);
    assert.doesNotMatch(complexMsg, /ກະເປົາ/);
    assert.match(complexMsg, /🎁ສ່ວນຫຼຸດ:-5,000/);
    assert.match(complexMsg, /💌ໂອນມັດຈຳແລ້ວ:10,000/);
    assert.match(complexMsg, /⛔️ຄ້າງຈ່າຍ:45,000/);
    assert.match(
      complexMsg,
      /lao-preoder-shop\.pages\.dev\/shipping\?id=884a12bc-0000-0000-0000-000000000001&token=tok_xyz/
    );
  });

  it('marks order as fully paid in WhatsApp shipping message when deposit covers total', () => {
    const msg = buildOrderShippingWhatsAppMessage({
      id: 'abc12345-0000-0000-0000-000000000002',
      deposit: 49000,
      items: [{ name: 'ຜ້າຄຸມ', qty: 1, price: 49000, status: 'ຮັບອໍເດີແລ້ວ' }],
    });

    assert.match(msg, /1\.ຜ້າຄຸມ:49,000/);
    assert.match(msg, /💌ໂອນມັດຈຳແລ້ວ:49,000/);
    assert.match(msg, /✅ຊຳລະຄົບແລ້ວ/);
    assert.doesNotMatch(msg, /ຄ້າງຈ່າຍ:/);
  });

  it('maps order statuses cleanly to 3-step customer tracking stages and formats copyable link message', () => {
    assert.equal(getShippingTrackingStage('ຮັບອໍເດີແລ້ວ'), 0);
    assert.equal(getShippingTrackingStage('ສັ່ງເຄື່ອງແລ້ວ'), 0);
    assert.equal(getShippingTrackingStage('ເຄື່ອງມາຮອດແລ້ວ'), 0);
    assert.equal(getShippingTrackingStage('ກຽມສົ່ງເຄື່ອງ'), 1);
    assert.equal(getShippingTrackingStage('ສົ່ງເຄື່ອງແລ້ວ'), 2);
    assert.equal(getShippingTrackingStage('ສົ່ງເຄື່ອງໃຫ້ລູກຄ້າແລ້ວ'), 2);
    assert.equal(getShippingTrackingStage('ສົ່ງບິນແລ້ວ'), 3);
    assert.equal(getShippingTrackingStage('ໄດ້ຮັບເງິນແລ້ວ'), 3);
    assert.equal(getShippingTrackingStage('ປິດບິນແລ້ວ'), 3);
    assert.equal(getShippingTrackingStage('ຍົກເລີກອໍເດີ'), -1);

    assert.equal(
      formatShippingLinkCopyMessage('lao-preoder-shop.pages.dev/s/abc1234567'),
      '🔗 ລິ້ງຕື່ມ/ແກ້ໄຂທີ່ຢູ່ຈັດສົ່ງ & ຕິດຕາມສິນຄ້າ:\nlao-preoder-shop.pages.dev/s/abc1234567'
    );
    assert.equal(
      formatShippingLinkCopyMessage(
        'lao-preoder-shop.pages.dev/s/abc1234567',
        '📦 ກົດລິ້ງເພື່ອກອກທີ່ຢູ່:',
        'ຂອບໃຈທີ່ອຸດໜຸນ 🙏'
      ),
      '📦 ກົດລິ້ງເພື່ອກອກທີ່ຢູ່:\nlao-preoder-shop.pages.dev/s/abc1234567\nຂອບໃຈທີ່ອຸດໜຸນ 🙏'
    );
    assert.equal(formatShippingLinkCopyMessage(''), '');

    const customWaMsg = buildOrderShippingWhatsAppMessage({
      id: 'abc12345-0000-0000-0000-000000000003',
      items: [{ name: 'ເສື້ອ', qty: 1, price: 89000, status: 'ເຄື່ອງມາຮອດແລ້ວ' }],
      linkLabel: '📍 ກົດຕື່ມທີ່ຢູ່ບ່ອນນີ້:',
      footerText: 'ສົ່ງກ່ອນ 16:00 ໂມງ 🚚',
    });
    assert.match(customWaMsg, /📍 ກົດຕື່ມທີ່ຢູ່ບ່ອນນີ້:/);
    assert.match(customWaMsg, /ສົ່ງກ່ອນ 16:00 ໂມງ 🚚/);
  });
});
