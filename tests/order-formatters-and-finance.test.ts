import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { cleanField, normalizeTransport, fmtKip } from '../app/lib/orderFormatters.ts';
import {
  applyCancelAccountingTags,
  computeOrderNumbers,
  computePeriodCompanyFinancials,
  computeAllCompanyWalletsBalance,
  stripCancelAccountingTags,
} from '../app/lib/companyFinance.ts';
import { getCopyablePhoneNumber, resolvePrimaryAndBackupPhones } from '../app/lib/phoneUtils.ts';

describe('Order formatters & legacy record resilience', () => {
  it('cleans placeholder strings and trims whitespace', () => {
    assert.equal(cleanField(''), '');
    assert.equal(cleanField(null), '');
    assert.equal(cleanField('  -  '), '');
    assert.equal(cleanField('—'), '');
    assert.equal(cleanField('--'), '');
    assert.equal(cleanField('ບໍ່ມີ'), '');
    assert.equal(cleanField('N/A'), '');
    assert.equal(cleanField('  ບ້ານນາໄຊ  '), 'ບ້ານນາໄຊ');
  });

  it('normalizes known Lao couriers while keeping custom names', () => {
    assert.equal(normalizeTransport('ANOUSITH Express'), 'ອານຸສິດ');
    assert.equal(normalizeTransport('ອານຸສິດ ສາຂາ1'), 'ອານຸສິດ');
    assert.equal(normalizeTransport('HAL Logistics'), 'ຮຸ່ງອາລຸນ');
    assert.equal(normalizeTransport('ຮຸ່ງອາລຸນ'), 'ຮຸ່ງອາລຸນ');
    assert.equal(normalizeTransport('ມີໄຊ'), 'ມີໄຊ');
    assert.equal(normalizeTransport('--'), '');
  });

  it('formats Kip values cleanly for 0K and large numbers', () => {
    assert.equal(fmtKip(0), '0');
    assert.equal(fmtKip(82112015), '82,112,015');
    assert.equal(fmtKip(1500.6), '1,501');
  });

  it('handles legacy 0K order, missing phone, and long Lao address without NaN', () => {
    const legacyOrder = {
      id: 'ORD-LEGACY-01',
      customer_name: 'ລູກຄ້າທົ່ວໄປ',
      customer_phone: '',
      village: 'ບ.ບ້ານນ້ຳເກາະ (ໂຮງຮຽນ ປກສ ຊັ້ນຕົ້ນເລກ3) ຕໍ່ໜ້າຕະຫຼາດໃຫຍ່',
      district: 'ມ.ແປກ',
      province: 'ຊຽງຂວາງ',
      total_sales: 0,
      price: 0,
      items: [],
      status: 'ຮັບອໍເດີແລ້ວ',
      created_at: '2026-11-28T10:00:00Z',
    };

    const nums = computeOrderNumbers(legacyOrder);
    assert.equal(nums.isCancelled, false);
    assert.equal(nums.sales, 0);
    assert.equal(nums.productCost, 0);
    assert.equal(nums.totalOrderCost, 0);
    assert.equal(nums.profit, 0);
    assert.equal(Number.isNaN(nums.cashReceived), false);
  });

  it('computes period financials consistently including shipping & expenses and excluding cancelled orders', () => {
    const summary = computePeriodCompanyFinancials({
      orders: [
        {
          id: 'O1',
          status: 'ໄດ້ຮັບເງິນແລ້ວ',
          items: [{ name: 'ສິນຄ້າ A', qty: 2, price: 100000, cost: 60000 }],
          shipping_fee: 10000,
          total_expenses: 5000,
          payment_method: 'ຈ່າຍແລ້ວ',
          created_at: '2026-11-25T08:00:00Z',
        },
        {
          id: 'O2-CANCELLED',
          status: 'ຍົກເລີກອໍເດີ',
          items: [{ name: 'ສິນຄ້າ B', qty: 1, price: 500000, cost: 300000 }],
          created_at: '2026-11-25T09:00:00Z',
        },
      ],
      stocks: [
        { id: 'S1', item_name: 'Stock A', quantity: 3, cost_price: 20000, created_at: '2026-11-20T00:00:00Z' },
      ],
      transactions: [
        { id: 'T1', type: 'expense', amount: 15000, notes: 'ຄ່າຖົງ', date: '2026-11-26T00:00:00Z' },
        { id: 'T2', type: 'expense', amount: 99999, notes: 'ຖອນເງິນປັນຜົນຮຸ້ນສ່ວນ', date: '2026-11-26T00:00:00Z' },
      ],
    });

    assert.equal(summary.orderCount, 2);
    assert.equal(summary.activeOrderCount, 1);
    assert.equal(summary.revenue, 200000);
    assert.equal(summary.orderProductCost, 120000);
    assert.equal(summary.orderShippingCost, 10000);
    assert.equal(summary.orderExtraExpenses, 5000);
    assert.equal(summary.unsoldStockCost, 60000);
    assert.equal(summary.generalExpenses, 15000);
    assert.equal(summary.totalCompanyCost, 210000);
  });

  it('preserves forfeited deposit income in both period financials and company wallet balance after deleting an order', () => {
    const forfeitedTx = {
      id: 'TX-DEP-1',
      wallet_id: 'W-COMP',
      type: 'income',
      amount: 20000,
      notes: 'ມັດຈຳອໍເດີ #ORD-OLD - ລູກຄ້າເກົ່າ (ລູກຄ້າຍົກເລີກ/ລິບມັດຈຳ) [SHOP:namfon]',
      date: '2026-12-10',
      created_at: '2026-12-10T10:00:00Z',
    };
    const reassignedOrder = {
      id: 'ORD-NEW',
      status: 'ໄດ້ຮັບເງິນແລ້ວ',
      wallet: 'W-COMP',
      items: [{ name: 'ເສື້ອ', qty: 1, price: 99000, cost: 35000 }],
      payment_method: 'ຈ່າຍແລ້ວ',
      created_at: '2026-12-10T11:00:00Z',
    };

    const fin = computePeriodCompanyFinancials({
      orders: [reassignedOrder],
      stocks: [],
      transactions: [forfeitedTx],
    });
    assert.equal(fin.revenue, 119000); // 99,000 from new customer + 20,000 forfeited deposit
    assert.equal(fin.actualCashIn, 119000);
    assert.equal(fin.deposit, 20000);
    assert.equal(fin.orderProductCost, 35000);
    assert.equal(fin.netProfit, 84000);

    const walletBal = computeAllCompanyWalletsBalance({
      wallets: [{ id: 'W-COMP', name: 'BCEL', type: 'W-COMP' }],
      orders: [reassignedOrder],
      stocks: [],
      transactions: [forfeitedTx],
    });
    assert.equal(walletBal, 84000);
  });

  it('retains cost and/or deposit on cancelled orders with CANCEL_KEEP tags while zeroing sales', () => {
    const taggedNotes = applyCancelAccountingTags('[SHOP:namfon]', {
      keepCost: true,
      keepDeposit: true,
    });
    const cancelledKeep = {
      id: 'ORD-C-KEEP',
      status: 'ຍົກເລີກອໍເດີ',
      wallet: 'W-COMP',
      items: [{ name: 'ກະເປົາ', qty: 1, price: 99000, cost: 35000, status: 'ຍົກເລີກອໍເດີ' }],
      deposit: 20000,
      notes: taggedNotes,
      created_at: '2026-12-10T12:00:00Z',
    };

    const nums = computeOrderNumbers(cancelledKeep);
    assert.equal(nums.isCancelled, true);
    assert.equal(nums.sales, 0);
    assert.equal(nums.productCost, 35000);
    assert.equal(nums.deposit, 20000);
    assert.equal(nums.cashReceived, 20000);
    assert.equal(nums.profit, -15000);

    const fin = computePeriodCompanyFinancials({
      orders: [cancelledKeep],
      stocks: [],
      transactions: [],
    });
    assert.equal(fin.activeOrderCount, 0);
    assert.equal(fin.revenue, 0);
    assert.equal(fin.actualCashIn, 20000);
    assert.equal(fin.deposit, 20000);
    assert.equal(fin.orderProductCost, 35000);
    assert.equal(fin.netProfit, -15000);

    const walletBal = computeAllCompanyWalletsBalance({
      wallets: [{ id: 'W-COMP', name: 'BCEL', type: 'W-COMP' }],
      orders: [cancelledKeep],
      stocks: [],
      transactions: [],
    });
    assert.equal(walletBal, -15000);

    assert.equal(stripCancelAccountingTags(taggedNotes), '[SHOP:namfon]');
  });

  it('formats >16 digit integers accurately via regex without BigInt loss', () => {
    const formatDigits = (raw: string) => {
      const digits = raw.replace(/\D/g, '');
      return digits ? digits.replace(/\B(?=(\d{3})+(?!\d))/g, ',') : '';
    };
    assert.equal(formatDigits('99999999999999999999'), '99,999,999,999,999,999,999');
  });

  it('strips leading 20 prefix when copying customer phone numbers while keeping landlines intact', () => {
    assert.equal(getCopyablePhoneNumber('2056879897'), '56879897');
    assert.equal(getCopyablePhoneNumber('020 5687 9897'), '56879897');
    assert.equal(getCopyablePhoneNumber('8562056879897'), '56879897');
    assert.equal(getCopyablePhoneNumber('56879897'), '56879897');
    assert.equal(getCopyablePhoneNumber('0301234567'), '301234567');
    assert.equal(getCopyablePhoneNumber('3012345678'), '3012345678');
    assert.equal(getCopyablePhoneNumber(''), '');
  });

  it('promotes backup phone to primary when primary is empty and deduplicates identical numbers', () => {
    assert.deepEqual(resolvePrimaryAndBackupPhones('', '59234594'), {
      phone: '2059234594',
      customerPhone: '',
    });
    assert.deepEqual(resolvePrimaryAndBackupPhones('020 5555 1111', '55551111'), {
      phone: '2055551111',
      customerPhone: '',
    });
    assert.deepEqual(resolvePrimaryAndBackupPhones('55551111', '99992222'), {
      phone: '2055551111',
      customerPhone: '2099992222',
    });
    assert.deepEqual(resolvePrimaryAndBackupPhones('', ''), {
      phone: '',
      customerPhone: '',
    });
  });
});
