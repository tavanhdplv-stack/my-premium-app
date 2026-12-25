import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  sanitizeBankAccounts,
  resolveShopBankAccounts,
} from '../app/lib/bankAccounts.ts';

describe('Multi-bank shop payment accounts & legacy BCEL fallback', () => {
  it('resolves legacy single BCEL fields when bankAccounts array is absent', () => {
    const banks = resolveShopBankAccounts({
      bcelQrImage: 'https://r2.example/qr1.webp',
      bcelAccountName: 'NAMFON XAIYPHA MS',
      bcelAccountNumber: '1611233132876',
    });
    assert.equal(banks.length, 1);
    assert.equal(banks[0].bankName, 'BCEL One');
    assert.equal(banks[0].accountName, 'NAMFON XAIYPHA MS');
    assert.equal(banks[0].accountNumber, '1611233132876');
    assert.equal(banks[0].qrImage, 'https://r2.example/qr1.webp');
  });

  it('sanitizes multiple bank accounts, strips placeholder QR URLs, and skips empty entries', () => {
    const banks = sanitizeBankAccounts([
      {
        id: 'b1',
        bankName: 'BCEL One',
        accountName: 'Shop A',
        accountNumber: '111-222',
        qrImage: 'https://r2.example/bcel.webp',
      },
      {
        id: 'b2',
        bankName: 'JDB',
        accountName: 'Shop A',
        accountNumber: '333-444',
        qrImage: 'https://r2.example/jdb.webp',
      },
      {
        id: 'empty',
        bankName: 'LDB',
        accountName: '',
        accountNumber: '',
        qrImage: 'https://images.unsplash.com/photo-1595079672139-bf120d939a31',
      },
    ]);
    assert.equal(banks.length, 2);
    assert.equal(banks[0].bankName, 'BCEL One');
    assert.equal(banks[1].bankName, 'JDB');
    assert.equal(banks[1].accountNumber, '333-444');
  });
});
