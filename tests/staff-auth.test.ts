import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { cleanPhoneNumber, getStaffLoginNoteTitles, type UserAccount } from '../app/lib/authUtils.ts';
import { buildStaffLoginShareMessage, canUserEditOrder, getDefaultPermissionsForRole } from '../app/lib/staffUtils.ts';

describe('Staff login lookup keys and shareable login card', () => {
  it('resolves both canonical (___STAFF_LOGIN_<phone>___) and legacy staff login note titles', () => {
    assert.equal(cleanPhoneNumber('020 9999 999'), '209999999');
    assert.equal(cleanPhoneNumber('209999999'), '209999999');
    assert.equal(cleanPhoneNumber('+856209999999'), '209999999');

    assert.deepEqual(getStaffLoginNoteTitles('0209999999'), [
      '___STAFF_LOGIN_209999999___',
      '___STAFF_LOGIN_209999999',
    ]);
    assert.deepEqual(getStaffLoginNoteTitles('209999999'), [
      '___STAFF_LOGIN_209999999___',
      '___STAFF_LOGIN_209999999',
    ]);
  });

  it('includes login link, phone number, and PIN in the copied staff login card when PIN is provided', () => {
    const withPin = buildStaffLoginShareMessage({
      shopName: 'ຮ້ານ ນໍ້າຝົນ',
      staffName: 'ຕາວັນ',
      roleLabel: 'ແອັດມິນຂາຍ',
      phone: '020 9999 999',
      loginUrl: 'https://myshop-preorder.web.app',
      pin: '1234',
    });
    assert.ok(withPin.includes('https://myshop-preorder.web.app'));
    assert.ok(withPin.includes('020 9999 999'));
    assert.ok(withPin.includes('ລະຫັດ PIN: 1234'));

    const withoutPin = buildStaffLoginShareMessage({
      shopName: 'ຮ້ານ ນໍ້າຝົນ',
      staffName: 'ຕາວັນ',
      roleLabel: 'ແອັດມິນຂາຍ',
      phone: '020 9999 999',
      loginUrl: 'https://myshop-preorder.web.app',
    });
    assert.ok(!withoutPin.includes('ລະຫັດ PIN: '));
    assert.ok(withoutPin.includes('020 9999 999'));
  });

  it('restricts regular staff from editing old/other orders while allowing own orders, managers, and owners', () => {
    const owner: UserAccount = {
      phone: '2055796816',
      shopName: 'ຮ້ານ ນໍ້າຝົນ',
      shopSlug: 'namfon',
      pinHash: '',
      createdAt: '2026-01-01',
    };
    const salesStaff: UserAccount = {
      phone: '209999999',
      shopName: 'ຮ້ານ ນໍ້າຝົນ',
      shopSlug: 'namfon',
      pinHash: '',
      createdAt: '2026-01-01',
      isStaff: true,
      staffId: 'STF-MWZ9XA3G',
      staffName: 'ຕາວັນ',
      staffRole: 'sales',
      staffPermissions: getDefaultPermissionsForRole('sales'),
    };
    const managerStaff: UserAccount = {
      ...salesStaff,
      staffId: 'STF-MGR1',
      staffName: 'ຜູ້ຈັດການ',
      staffRole: 'manager',
      staffPermissions: getDefaultPermissionsForRole('manager'),
    };
    const salesWithOverride: UserAccount = {
      ...salesStaff,
      staffPermissions: { ...getDefaultPermissionsForRole('sales'), canEditOtherOrders: true },
    };

    const oldOwnerOrder = { id: 'o1', ordered_by: '', notes: '' };
    const otherStaffOrder = { id: 'o2', ordered_by: 'ສົມຊາຍ', notes: '[STAFF:STF-OTHER]' };
    const ownOrderByTag = { id: 'o3', ordered_by: '', notes: '[STAFF:STF-MWZ9XA3G]' };
    const ownOrderByName = { id: 'o4', ordered_by: 'ຕາວັນ', notes: '' };

    assert.equal(canUserEditOrder(oldOwnerOrder, owner), true);
    assert.equal(canUserEditOrder(oldOwnerOrder, managerStaff), true);
    assert.equal(canUserEditOrder(oldOwnerOrder, salesWithOverride), true);

    assert.equal(canUserEditOrder(oldOwnerOrder, salesStaff), false);
    assert.equal(canUserEditOrder(otherStaffOrder, salesStaff), false);
    assert.equal(canUserEditOrder(ownOrderByTag, salesStaff), true);
    assert.equal(canUserEditOrder(ownOrderByName, salesStaff), true);
  });
});
