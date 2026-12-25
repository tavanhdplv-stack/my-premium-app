import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  TRANSPORT_CARRIERS,
  sanitizeTransportPhones,
  getEnabledTransportCarriers,
  isCarrierEnabled,
  toggleCarrierEnabled,
  findTransportCarrier,
  normalizeTransportName,
  resolveSenderPhoneForTransport,
  getCarrierPaymentRule,
  setCarrierPaymentRule,
  formatCarrierRuleBadge,
  computeCarrierRequiredTransfer,
} from '../app/lib/transportPhones.ts';

describe('Multi-carrier shipping settings & per-shop sender phone resolution', () => {
  it('defaults to Anousith + HAL enabled for backwards compatibility and sanitizes all 5 carriers', () => {
    assert.equal(TRANSPORT_CARRIERS.length, 5);
    const def = sanitizeTransportPhones(null);
    assert.deepEqual(def.enabled, ['anousith', 'hal']);
    assert.deepEqual(
      getEnabledTransportCarriers(def).map((c) => c.key),
      ['anousith', 'hal']
    );

    const custom = sanitizeTransportPhones({
      anousith: ' 2055551111 ',
      hal: '',
      mixay: '2055552222',
      jt: '2055553333',
      unitel: '2055554444',
      enabled: ['anousith', 'mixay', 'jt', 'unitel', 'invalid_key'],
    });
    assert.equal(custom.anousith, '2055551111');
    assert.equal(custom.mixay, '2055552222');
    assert.equal(custom.jt, '2055553333');
    assert.equal(custom.unitel, '2055554444');
    assert.deepEqual(custom.enabled, ['anousith', 'mixay', 'jt', 'unitel']);
    assert.equal(isCarrierEnabled(custom, 'hal'), false);
    assert.equal(isCarrierEnabled(custom, 'mixay'), true);
    assert.equal(isCarrierEnabled(custom, 'jt'), true);
    assert.equal(isCarrierEnabled(custom, 'unitel'), true);
  });

  it('toggles carriers on/off cleanly while preventing disabling the very last enabled carrier', () => {
    let tp = sanitizeTransportPhones({ enabled: ['anousith', 'hal'] });
    const added = toggleCarrierEnabled(tp, 'mixay');
    assert.equal(added.blockedLast, false);
    assert.deepEqual(added.next.enabled, ['anousith', 'hal', 'mixay']);

    tp = toggleCarrierEnabled(added.next, 'hal').next;
    assert.deepEqual(tp.enabled, ['anousith', 'mixay']);

    tp = toggleCarrierEnabled(tp, 'anousith').next;
    assert.deepEqual(tp.enabled, ['mixay']);

    const blocked = toggleCarrierEnabled(tp, 'mixay');
    assert.equal(blocked.blockedLast, true);
    assert.deepEqual(blocked.next.enabled, ['mixay']);
  });

  it('matches carrier names/aliases and resolves per-carrier sender phone with shop fallback', () => {
    assert.equal(findTransportCarrier('MX')?.key, 'mixay');
    assert.equal(findTransportCarrier('Mixay Express')?.key, 'mixay');
    assert.equal(findTransportCarrier('J&T Express')?.key, 'jt');
    assert.equal(findTransportCarrier('Unitel Logistics')?.key, 'unitel');
    assert.equal(normalizeTransportName('Mixay Express'), 'ມີໄຊ');
    assert.equal(normalizeTransportName('J&T Express'), 'J&T');
    assert.equal(normalizeTransportName('Unitel Logistics'), 'Unitel');

    const phones = sanitizeTransportPhones({
      anousith: '93732311',
      hal: '55840823',
      mixay: '2091112222',
      jt: '2093334444',
      unitel: '',
    });
    assert.equal(resolveSenderPhoneForTransport('ອານຸສິດ', phones, '2055796816'), '93732311');
    assert.equal(resolveSenderPhoneForTransport('HAL Express', phones, '2055796816'), '55840823');
    assert.equal(resolveSenderPhoneForTransport('ມີໄຊ', phones, '2055796816'), '2091112222');
    assert.equal(resolveSenderPhoneForTransport('J&T', phones, '2055796816'), '2093334444');
    // Unset carrier phone falls back cleanly to shop phone
    assert.equal(resolveSenderPhoneForTransport('Unitel', phones, '2055796816'), '2055796816');
  });

  it('stores, sanitizes, and evaluates per-carrier payment rules (COD / deposit / full transfer)', () => {
    let tp = sanitizeTransportPhones({ enabled: ['anousith', 'hal', 'mixay'] });
    assert.equal(getCarrierPaymentRule(tp, 'anousith').mode, 'cod');
    assert.equal(formatCarrierRuleBadge(getCarrierPaymentRule(tp, 'anousith')), null);

    tp = setCarrierPaymentRule(tp, 'anousith', { mode: 'deposit', depositAmount: 20000 });
    tp = setCarrierPaymentRule(tp, 'mixay', { mode: 'full' });

    assert.deepEqual(getCarrierPaymentRule(tp, 'ອານຸສິດ'), { mode: 'deposit', depositAmount: 20000 });
    assert.deepEqual(getCarrierPaymentRule(tp, 'Mixay Express'), { mode: 'full' });
    assert.equal(formatCarrierRuleBadge(getCarrierPaymentRule(tp, 'anousith'))?.shortLabel, 'ມັດຈຳ 20,000 ₭');
    assert.equal(formatCarrierRuleBadge(getCarrierPaymentRule(tp, 'mixay'))?.shortLabel, 'ໂອນເຕັມເທົ່ານັ້ນ');

    // Unpaid 100k order on deposit(20k) carrier -> mandatory 20k
    assert.deepEqual(
      computeCarrierRequiredTransfer({
        rule: getCarrierPaymentRule(tp, 'anousith'),
        totalSales: 100000,
        confirmedDeposit: 0,
        remaining: 100000,
      }),
      { mandatory: true, requiredAmount: 20000, mode: 'deposit' }
    );

    // Order cheaper than deposit floor (15k < 20k) -> capped at 15k
    assert.deepEqual(
      computeCarrierRequiredTransfer({
        rule: getCarrierPaymentRule(tp, 'anousith'),
        totalSales: 15000,
        confirmedDeposit: 0,
        remaining: 15000,
      }),
      { mandatory: true, requiredAmount: 15000, mode: 'deposit' }
    );

    // Order already deposited >= 20k -> optional
    assert.deepEqual(
      computeCarrierRequiredTransfer({
        rule: getCarrierPaymentRule(tp, 'anousith'),
        totalSales: 120000,
        confirmedDeposit: 25000,
        remaining: 95000,
      }),
      { mandatory: false, requiredAmount: 0, mode: 'deposit' }
    );

    // Full-transfer-only carrier -> must pay full remaining even if partially deposited
    assert.deepEqual(
      computeCarrierRequiredTransfer({
        rule: getCarrierPaymentRule(tp, 'mixay'),
        totalSales: 120000,
        confirmedDeposit: 20000,
        remaining: 100000,
      }),
      { mandatory: true, requiredAmount: 100000, mode: 'full' }
    );

    // Resetting carrier back to COD strips it cleanly from paymentRules
    tp = setCarrierPaymentRule(tp, 'anousith', { mode: 'cod' });
    tp = setCarrierPaymentRule(tp, 'mixay', { mode: 'cod' });
    assert.equal(tp.paymentRules, undefined);
  });
});
