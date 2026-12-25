import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  parseDepositClaim,
  setDepositClaimInNotes,
  stripDepositClaimTag,
  computeApprovedDepositPatch,
  hasDepositClaimLockedTag,
  markDepositClaimLockedInNotes,
  computeAutoPreparingStatusUpdate,
  validateCustomerDepositInput,
  computeEffectiveRemainingCod,
  PREPARING_TO_SHIP_STATUS,
} from '../app/lib/depositClaimUtils';

describe('Customer deposit claim notes tag & approval math', () => {
  it('round-trips deposit claim amount, slip URL, and timestamp while preserving other note tags', () => {
    const base = '[SHOP:namfon] [DISCOUNT:amount:5000]';
    const slipUrl = 'https://pub-1888cf4e11cb486781c3f90e3a3f38a3.r2.dev/2026/12/slip-1.webp';
    const next = setDepositClaimInNotes(base, {
      amount: 30000,
      slipUrl,
      claimedAt: '2026-12-10T13:20:00.000Z',
    });

    assert.ok(next.includes('[SHOP:namfon]'));
    assert.ok(next.includes('[DISCOUNT:amount:5000]'));

    const parsed = parseDepositClaim(next);
    assert.deepEqual(parsed, {
      amount: 30000,
      slipUrl,
      claimedAt: '2026-12-10T13:20:00.000Z',
    });

    assert.equal(stripDepositClaimTag(next), base);
  });

  it('rejects dangerous non-http(s) slip URLs when parsing or serializing', () => {
    const injected = '[DEPOSIT_CLAIM:amount=50000|slip=javascript%3Aalert(1)]';
    const parsed = parseDepositClaim(injected);
    assert.ok(parsed);
    assert.equal(parsed?.amount, 50000);
    assert.equal(parsed?.slipUrl, undefined);

    const serialized = setDepositClaimInNotes('', {
      amount: 25000,
      slipUrl: 'data:text/html,<script>alert(1)</script>',
    });
    const reparsed = parseDepositClaim(serialized);
    assert.equal(reparsed?.amount, 25000);
    assert.equal(reparsed?.slipUrl, undefined);
  });

  it('keeps partial deposits as COD and marks full deposits as paid when approved', () => {
    const notesWithClaim = setDepositClaimInNotes('[SHOP:namfon]', {
      amount: 30000,
      slipUrl: 'https://pub-1888cf4e11cb486781c3f90e3a3f38a3.r2.dev/slip.jpg',
    });

    const partial = computeApprovedDepositPatch({
      notes: notesWithClaim,
      claimedAmount: 30000,
      orderTotal: 99000,
      currentPaymentMethod: 'ຈ່າຍແລ້ວ',
    });
    assert.equal(partial.deposit, 30000);
    assert.equal(partial.payment_method, 'COD');
    assert.equal(partial.notes, '[SHOP:namfon]');

    const full = computeApprovedDepositPatch({
      notes: notesWithClaim,
      claimedAmount: 99000,
      orderTotal: 99000,
      currentPaymentMethod: 'COD',
    });
    assert.equal(full.deposit, 99000);
    assert.equal(full.payment_method, 'ຈ່າຍແລ້ວ');
    assert.equal(full.notes, '[SHOP:namfon]');
  });

  it('locks deposit claim idempotently without disturbing other tags', () => {
    const base = '[SHOP:namfon]';
    assert.equal(hasDepositClaimLockedTag(base), false);

    const once = markDepositClaimLockedInNotes(base);
    assert.equal(hasDepositClaimLockedTag(once), true);
    assert.ok(once.includes('[SHOP:namfon]'));

    const twice = markDepositClaimLockedInNotes(once);
    assert.equal(twice, once);
  });

  it('auto-promotes open orders/items to preparing-to-ship while leaving shipped/cancelled items untouched', () => {
    // 1) Open order (e.g., ຮັບອໍເດີແລ້ວ) -> promotes straight to ກຽມສົ່ງເຄື່ອງ
    const openOrder = computeAutoPreparingStatusUpdate({
      status: 'ຮັບອໍເດີແລ້ວ',
      items: [
        { name: 'Blanket', status: 'ຮັບອໍເດີແລ້ວ' },
        { name: 'Cancelled', status: 'ຍົກເລີກອໍເດີ' },
      ],
    });
    assert.equal(openOrder.shouldUpdate, true);
    assert.equal(openOrder.nextStatus, PREPARING_TO_SHIP_STATUS);
    assert.equal(openOrder.nextItems?.[0].status, PREPARING_TO_SHIP_STATUS);
    assert.equal(openOrder.nextItems?.[1].status, 'ຍົກເລີກອໍເດີ');

    // 2) Already shipped/closed order -> must NOT overwrite
    const shipped = computeAutoPreparingStatusUpdate({
      status: 'ສົ່ງເຄື່ອງແລ້ວ',
      items: [{ name: 'Done', status: 'ສົ່ງເຄື່ອງແລ້ວ' }],
    });
    assert.equal(shipped.shouldUpdate, false);
  });

  it('requires both deposit amount and slip URL when mandatory COD deposit applies, and always rejects partial amount-only or slip-only submissions', () => {
    const missingBothMandatory = validateCustomerDepositInput({
      mandatory: true,
      amount: 0,
      slipUrl: '',
    });
    assert.equal(missingBothMandatory.valid, false);
    assert.equal(missingBothMandatory.reason, 'missing_both');

    const missingSlip = validateCustomerDepositInput({
      mandatory: true,
      amount: 20000,
      slipUrl: '',
    });
    assert.equal(missingSlip.valid, false);
    assert.equal(missingSlip.reason, 'missing_slip');

    const missingAmount = validateCustomerDepositInput({
      mandatory: true,
      amount: 0,
      slipUrl: 'https://pub-1888cf4e11cb486781c3f90e3a3f38a3.r2.dev/slip.jpg',
    });
    assert.equal(missingAmount.valid, false);
    assert.equal(missingAmount.reason, 'missing_amount');

    const completeMandatory = validateCustomerDepositInput({
      mandatory: true,
      amount: 20000,
      slipUrl: 'https://pub-1888cf4e11cb486781c3f90e3a3f38a3.r2.dev/slip.jpg',
    });
    assert.equal(completeMandatory.valid, true);
    assert.equal(completeMandatory.reason, 'ok');

    // Even when optional (e.g. deposit already confirmed), partial amount-only or slip-only is blocked
    const optionalMissingSlip = validateCustomerDepositInput({
      mandatory: false,
      amount: 20000,
      slipUrl: '',
    });
    assert.equal(optionalMissingSlip.valid, false);
    assert.equal(optionalMissingSlip.reason, 'missing_slip');

    const optionalEmpty = validateCustomerDepositInput({
      mandatory: false,
      amount: 0,
      slipUrl: '',
    });
    assert.equal(optionalEmpty.valid, true);

    // Enforces minimum deposit and full-transfer amounts when carrier rule requires it
    const belowDeposit = validateCustomerDepositInput({
      mandatory: true,
      amount: 10000,
      slipUrl: 'https://pub-1888cf4e11cb486781c3f90e3a3f38a3.r2.dev/slip.jpg',
      minAmount: 20000,
      paymentMode: 'deposit',
    });
    assert.equal(belowDeposit.valid, false);
    assert.equal(belowDeposit.reason, 'below_minimum');

    const meetsFull = validateCustomerDepositInput({
      mandatory: true,
      amount: 100000,
      slipUrl: 'https://pub-1888cf4e11cb486781c3f90e3a3f38a3.r2.dev/slip.jpg',
      minAmount: 100000,
      paymentMode: 'full',
    });
    assert.equal(meetsFull.valid, true);
  });

  it('deducts locked deposit claim cleanly from remaining COD without going negative', () => {
    assert.equal(
      computeEffectiveRemainingCod({ remainingBeforeClaim: 99000, claimedAmount: 20000 }),
      79000
    );
    assert.equal(
      computeEffectiveRemainingCod({ remainingBeforeClaim: 20000, claimedAmount: 30000 }),
      0
    );
    assert.equal(
      computeEffectiveRemainingCod({ remainingBeforeClaim: 79000, claimedAmount: null }),
      79000
    );
  });

  it('parses both legacy JSON [DEPOSIT_CLAIM:{...}] and canonical pipe format cleanly', () => {
    const legacyJsonNotes =
      '[SHOP:namfon] [DEPOSIT_CLAIM:{"amount":20000,"slipUrl":"https://pub-1888cf4e11cb486781c3f90e3a3f38a3.r2.dev/slip-1.jpg","claimedAt":"2026-12-19T14:00:00.000Z"}] [DEPOSIT_CLAIM_LOCKED]';
    const parsed = parseDepositClaim(legacyJsonNotes);
    assert.deepEqual(parsed, {
      amount: 20000,
      slipUrl: 'https://pub-1888cf4e11cb486781c3f90e3a3f38a3.r2.dev/slip-1.jpg',
      claimedAt: '2026-12-19T14:00:00.000Z',
    });
  });
});
