import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  isWalletForCurrentShop,
  isOrderForCurrentShop,
  filterOrdersForCurrentShop,
} from '../app/lib/shopFilter.ts';
import { orderMatchesStaff } from '../app/lib/staffUtils.ts';
import { toSafeHttpUrl } from '../app/storefront/storeData.ts';
import { sanitizeAgentProductForPortal } from '../app/lib/agentUtils.ts';

describe('Multi-shop isolation, staff attribution, and XSS/cost sanitization', () => {
  it('prevents wallet substring collisions between shop slugs', () => {
    assert.equal(isWalletForCurrentShop({ id: 'w-myshop-1' }, 'shop'), false);
    assert.equal(isWalletForCurrentShop({ id: 'w-comp-myshop' }, 'shop'), false);
    assert.equal(isWalletForCurrentShop({ id: 'w-shop-1' }, 'shop'), true);
    assert.equal(isWalletForCurrentShop({ id: 'w-comp-shop' }, 'shop'), true);
    assert.equal(isWalletForCurrentShop({ id: 'W-COMP', shop_id: 'other' }, 'namfon'), false);
    assert.equal(isWalletForCurrentShop({ id: 'W-COMP' }, 'namfon'), true);
    assert.equal(isWalletForCurrentShop({ id: 'W-COMP' }, 'other'), false);
  });

  it('isolates orders across shops and restricts untagged legacy rows to namfon only', () => {
    const orders = [
      { id: '1', shop_id: 'shop_a', notes: '' },
      { id: '2', notes: 'test [SHOP:shop_b]' },
      { id: '3', ordered_by: 'shop:shop_a', notes: '' },
      { id: '4', notes: 'legacy untagged order' },
    ];

    assert.equal(isOrderForCurrentShop(orders[0], 'shop_a'), true);
    assert.equal(isOrderForCurrentShop(orders[0], 'shop_b'), false);
    assert.deepEqual(
      filterOrdersForCurrentShop(orders, 'shop_a').map((o) => o.id),
      ['1', '3']
    );
    assert.deepEqual(
      filterOrdersForCurrentShop(orders, 'shop_b').map((o) => o.id),
      ['2']
    );
    assert.deepEqual(
      filterOrdersForCurrentShop(orders, 'namfon').map((o) => o.id),
      ['4']
    );
  });

  it('attributes staff orders by exact tag/name/phone rather than substring match', () => {
    const staff = {
      id: 'STF-10',
      shopSlug: 'namfon',
      shopName: 'Namfon',
      name: 'ນ້ຳ',
      phone: '02055551111',
      pinHash: '',
      role: 'staff' as const,
      status: 'active' as const,
      baseSalary: 0,
      commissionPerOrder: 0,
      commissionPercent: 0,
      permissions: {
        canViewCostProfit: false,
        canViewWallet: false,
        canViewDashboard: false,
        canDeleteOrder: false,
        canManageStock: false,
        canManageExpenses: false,
        canManageAgents: false,
      },
      createdAt: '2026-01-01T00:00:00Z',
    };

    assert.equal(orderMatchesStaff({ ordered_by: 'ນ້ຳຝົນ', notes: '' }, staff), false);
    assert.equal(orderMatchesStaff({ ordered_by: 'ນ້ຳ', notes: '' }, staff), true);
    assert.equal(orderMatchesStaff({ ordered_by: '02055551111', notes: '' }, staff), true);
    assert.equal(orderMatchesStaff({ ordered_by: 'other', notes: 'note [STAFF:STF-10]' }, staff), true);
  });

  it('blocks dangerous URL schemes in toSafeHttpUrl', () => {
    assert.equal(toSafeHttpUrl('javascript:alert(1)'), '');
    assert.equal(toSafeHttpUrl('data:text/html,<script>1</script>'), '');
    assert.equal(toSafeHttpUrl('//evil.example/path'), '');
    assert.equal(toSafeHttpUrl('/storefront?shop=namfon'), '/storefront?shop=namfon');
    assert.equal(toSafeHttpUrl('https://wa.me/8562055796816'), 'https://wa.me/8562055796816');
  });

  it('strips internal shopCost from agent portal products', () => {
    const rawProduct = {
      id: 'P-1',
      name: 'ກະເປົາ',
      category: 'ກະເປົາ',
      description: 'ລາຍລະອຽດ',
      shopCost: 45000,
      wholesalePrice: 70000,
      retailPrice: 95000,
      images: [],
      status: 'in_stock' as const,
      isActive: true,
      createdAt: '2026-01-01',
      updatedAt: '2026-01-01',
    };
    const sanitized = sanitizeAgentProductForPortal(rawProduct);
    assert.equal('shopCost' in sanitized, false);
    assert.equal(sanitized.wholesalePrice, 70000);
    assert.equal(sanitized.retailPrice, 95000);
  });
});
