import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import {
  buildCategoryTag,
  categoryExists,
  getStockCategoriesNoteTitle,
  mergeStockCategories,
  normalizeCategoryList,
  sanitizeCategoryName,
} from '../app/lib/stockCategories.ts';

describe('Stock Categories helpers', () => {
  it('sanitizes brackets, extra spaces, and max length', () => {
    assert.equal(sanitizeCategoryName('  [ເຄສ]  ໂທລະສັບ  '), 'ເຄສ ໂທລະສັບ');
    assert.equal(sanitizeCategoryName('x'.repeat(80)).length, 48);
  });

  it('normalizes and merges saved categories with item tags without duplicates', () => {
    const saved = normalizeCategoryList([' ເສື້ອຜ້າ ', 'ເສື້ອຜ້າ', 'ກະເປົາ', '']);
    assert.deepEqual(saved, ['ເສື້ອຜ້າ', 'ກະເປົາ']);

    const merged = mergeStockCategories(saved, ['ກະເປົາ', 'ເຄສ', 'ເກີບ']);
    assert.deepEqual(merged, ['ເສື້ອຜ້າ', 'ກະເປົາ', 'ເກີບ', 'ເຄສ']);
    assert.equal(categoryExists(merged, 'ເສື້ອຜ້າ'), true);
    assert.equal(categoryExists(merged, 'ບໍ່ມີ'), false);
  });

  it('builds compatible [CAT:name] tags and shop-scoped note titles', () => {
    assert.equal(buildCategoryTag('ເສື້ອຜ້າ'), '[CAT:ເສື້ອຜ້າ] ');
    assert.equal(buildCategoryTag('  '), '');
    assert.equal(getStockCategoriesNoteTitle('namfon'), '___STOCK_CATEGORIES___');
    assert.equal(getStockCategoriesNoteTitle('2055796816'), '___STOCK_CATEGORIES___');
    assert.equal(getStockCategoriesNoteTitle('shop_abc'), '___STOCK_CATEGORIES_shop_abc___');
  });
});
