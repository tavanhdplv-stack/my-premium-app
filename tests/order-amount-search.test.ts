import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  computeOrderAmountMatch,
  getOrderAmountBreakdown,
  parseAmountSearchQuery,
} from '../app/lib/orderAmountSearch.ts';

describe('Order COD / Total / Deposit amount search', () => {
  it('parses plain numbers, comma-formatted Kip, k shorthand, and ranges', () => {
    assert.deepEqual(parseAmountSearchQuery('79000'), { kind: 'single', value: 79000, digits: '79000' });
    assert.deepEqual(parseAmountSearchQuery('79,000 ₭'), { kind: 'single', value: 79000, digits: '79000' });
    assert.deepEqual(parseAmountSearchQuery('79k'), { kind: 'single', value: 79000, digits: '79000' });
    assert.deepEqual(parseAmountSearchQuery('129.5K'), { kind: 'single', value: 129500, digits: '129500' });
    assert.deepEqual(parseAmountSearchQuery('70000-80000'), { kind: 'range', min: 70000, max: 80000 });
    assert.deepEqual(parseAmountSearchQuery('90k - 70k'), { kind: 'range', min: 70000, max: 90000 });
    assert.equal(parseAmountSearchQuery('   '), null);
  });

  it('computes net totalSales, deposit, and remaining COD excluding cancelled items and paid orders', () => {
    const partialDeposit = getOrderAmountBreakdown({
      items: [
        { price: 89000, qty: 1, status: 'ຮັບອໍເດີແລ້ວ' },
        { price: 50000, qty: 1, status: 'ຍົກເລີກອໍເດີ' },
      ],
      deposit: 10000,
    });
    assert.deepEqual(partialDeposit, { totalSales: 89000, deposit: 10000, cod: 79000 });

    const discounted = getOrderAmountBreakdown({
      items: [{ price: 100000, qty: 1 }],
      notes: '[DISCOUNT:percent:10]',
      deposit: 20000,
    });
    assert.deepEqual(discounted, { totalSales: 90000, deposit: 20000, cod: 70000 });

    const paid = getOrderAmountBreakdown({
      items: [{ price: 129000, qty: 1 }],
      payment_method: 'ຈ່າຍແລ້ວ',
      deposit: 0,
    });
    assert.deepEqual(paid, { totalSales: 129000, deposit: 0, cod: 0 });
  });

  it('prioritizes exact COD > exact Total > exact Deposit > prefix matches', () => {
    const q = parseAmountSearchQuery('79000')!;
    const codHit = computeOrderAmountMatch({ cod: 79000, totalSales: 89000, deposit: 10000 }, q);
    const totalHit = computeOrderAmountMatch({ cod: 0, totalSales: 79000, deposit: 79000 }, q);
    const depositHit = computeOrderAmountMatch({ cod: 100000, totalSales: 179000, deposit: 79000 }, q);

    assert.equal(codHit?.matchType, 'cod');
    assert.equal(totalHit?.matchType, 'total');
    assert.equal(depositHit?.matchType, 'deposit');
    assert.ok(codHit!.score > totalHit!.score && totalHit!.score > depositHit!.score);

    const prefixQ = parseAmountSearchQuery('79')!;
    const prefixHit = computeOrderAmountMatch({ cod: 79000, totalSales: 89000, deposit: 10000 }, prefixQ);
    assert.equal(prefixHit?.matchType, 'cod');
    assert.equal(prefixHit?.exact, false);
  });

  it('matches range queries across COD, total, and deposit', () => {
    const q = parseAmountSearchQuery('75k-85k')!;
    assert.equal(
      computeOrderAmountMatch({ cod: 79000, totalSales: 89000, deposit: 10000 }, q)?.matchType,
      'cod'
    );
    assert.equal(
      computeOrderAmountMatch({ cod: 0, totalSales: 80000, deposit: 0 }, q)?.matchType,
      'total'
    );
    assert.equal(
      computeOrderAmountMatch({ cod: 20000, totalSales: 100000, deposit: 80000 }, q)?.matchType,
      'deposit'
    );
    assert.equal(
      computeOrderAmountMatch({ cod: 120000, totalSales: 120000, deposit: 0 }, q),
      null
    );
  });
});
