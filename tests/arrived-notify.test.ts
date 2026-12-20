import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_ARRIVED_NOTIFY_TEMPLATES,
  getArrivedNotifyCount,
  setArrivedNotifyCountInNotes,
  resetNotifyTagForStatus,
  formatArrivedNotifyMessage,
  normalizeArrivedNotifyTemplates,
} from '../app/lib/notifyUtils';

describe('Arrived order multi-step quick notify helpers', () => {
  it('tracks [ARRIVED_NOTIFY:N] count cleanly without touching other note tags', () => {
    const base = '[SHOP:namfon] [DISCOUNT:amount:5000]';
    assert.equal(getArrivedNotifyCount(base), 0);

    const r1 = setArrivedNotifyCountInNotes(base, 1);
    assert.equal(getArrivedNotifyCount(r1), 1);
    assert.ok(r1.includes('[SHOP:namfon]'));
    assert.ok(r1.includes('[DISCOUNT:amount:5000]'));

    const r2 = setArrivedNotifyCountInNotes(r1, 2);
    assert.equal(getArrivedNotifyCount(r2), 2);
    assert.equal((r2.match(/\[ARRIVED_NOTIFY:/g) || []).length, 1);

    const cleared = setArrivedNotifyCountInNotes(r2, 0);
    assert.equal(getArrivedNotifyCount(cleared), 0);
    assert.equal(cleared, base);
  });

  it('formats round 1 arrived message with items, deposit, remaining COD, and shipping link', () => {
    const order = {
      id: 'order-123456',
      customer_name: 'FB: ນາງ ວັນ',
      deposit: 20000,
      items: [
        { name: 'ຜ້າຫົ່ມ', qty: 1, price: 99000, status: 'ເຄື່ອງມາຮອດແລ້ວ' },
        { name: 'ຍົກເລີກ', qty: 1, price: 50000, status: 'ຍົກເລີກອໍເດີ' },
      ],
    };

    const msg = formatArrivedNotifyMessage(DEFAULT_ARRIVED_NOTIFY_TEMPLATES[0], order, {
      shopName: 'ຮ້ານ ນໍ້າຝົນ',
      remaining: 79000,
      shippingLink: 'namfon-shop.firebaseapp.com/shipping?id=order-123456',
    });

    assert.ok(msg.includes('1.ຜ້າຫົ່ມ:99,000'));
    assert.ok(!msg.includes('ຍົກເລີກ'));
    assert.ok(msg.includes('💌ໂອນມັດຈຳແລ້ວ:20,000'));
    assert.ok(msg.includes('⛔️ຄ້າງຈ່າຍ:79,000'));
    assert.ok(msg.includes('namfon-shop.firebaseapp.com/shipping?id=order-123456'));
  });

  it('normalizes customizable multi-step template arrays safely', () => {
    assert.deepEqual(normalizeArrivedNotifyTemplates(null), DEFAULT_ARRIVED_NOTIFY_TEMPLATES);
    assert.deepEqual(normalizeArrivedNotifyTemplates(['ข้อความ 1', 'ข้อความ 2', 'ข้อความ 3', 'ข้อความ 4']), [
      'ข้อความ 1',
      'ข้อความ 2',
      'ข้อความ 3',
      'ข้อความ 4',
    ]);
  });

  it('resets [ARRIVED_NOTIFY:N] when status leaves arrived so returning restarts at round 1', () => {
    const notifiedNotes = setArrivedNotifyCountInNotes('[SHOP:namfon]', 2);
    assert.equal(getArrivedNotifyCount(notifiedNotes), 2);

    // Staying in arrived status keeps the counter
    const stillArrived = resetNotifyTagForStatus(notifiedNotes, 'ເຄື່ອງມາຮອດແລ້ວ');
    assert.equal(getArrivedNotifyCount(stillArrived), 2);

    // Changing status away (e.g., to ສັ່ງເຄື່ອງແລ້ວ or ກຽມສົ່ງເຄື່ອງ) resets to 0
    const changedAway = resetNotifyTagForStatus(notifiedNotes, 'ສັ່ງເຄື່ອງແລ້ວ');
    assert.equal(getArrivedNotifyCount(changedAway), 0);
    assert.equal(changedAway, '[SHOP:namfon]');
  });
});
