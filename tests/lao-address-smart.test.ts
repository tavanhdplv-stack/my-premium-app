import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  LAO_STANDARD_PROVINCES,
  LAO_DISTRICTS_BY_PROVINCE,
  stripVillagePrefix,
  stripDistrictPrefix,
  stripProvincePrefix,
  cleanVillageForDirectory,
  isNewLaoAddress,
  cleanLaoAddressFields,
  buildHistoricalAddressEntries,
  suggestFromVillageInput,
  inferDistrictAndProvinceFromVillage,
  suggestDistricts,
  inferProvinceFromDistrict,
} from '../app/lib/laoAddressSmart.ts';

describe('Laos smart address prefix stripping & normalization', () => {
  it('strips Lao and Thai branch/village prefixes without harming valid names', () => {
    assert.equal(
      stripVillagePrefix('ສາຂາຫ້ວຍຊາຍເໜືອ(ຂ້າງໂຮງໝໍແຂວງ)'),
      'ຫ້ວຍຊາຍເໜືອ(ຂ້າງໂຮງໝໍແຂວງ)'
    );
    assert.equal(stripVillagePrefix('ສາຂາ ດົງໂດກ'), 'ດົງໂດກ');
    assert.equal(stripVillagePrefix('ບ້ານ ດົງໂດກ'), 'ດົງໂດກ');
    assert.equal(stripVillagePrefix('ບ. ໂພນຕ້ອງ'), 'ໂພນຕ້ອງ');
    assert.equal(stripVillagePrefix('ສາຂາ ບ້ານ ສີໄຄ'), 'ສີໄຄ');
    assert.equal(stripVillagePrefix('สาขา หนองบอน'), 'หนองบอน');
    assert.equal(stripVillagePrefix('บ้าน โพนไซ'), 'โพนไซ');
    // Does not wipe out bare prefix word
    assert.equal(stripVillagePrefix('ສາຂາ'), 'ສາຂາ');
    assert.equal(stripVillagePrefix('ບ້ານ'), 'ບ້ານ');
  });

  it('strips district prefixes while preserving districts containing ເມືອງ inside the name', () => {
    assert.equal(stripDistrictPrefix('ເມືອງຫ້ວຍຊາຍ'), 'ຫ້ວຍຊາຍ');
    assert.equal(stripDistrictPrefix('ເມືອງ ໄຊທານີ'), 'ໄຊທານີ');
    assert.equal(stripDistrictPrefix('ມ. ຈັນທະບູລີ'), 'ຈັນທະບູລີ');
    assert.equal(stripDistrictPrefix('ເມືອງໄຊ'), 'ໄຊ');
    assert.equal(stripDistrictPrefix('เมือง ไซทานี'), 'ไซทานี');
    // Must preserve "ຫົວເມືອງ" (Houameuang district in Houaphanh)
    assert.equal(stripDistrictPrefix('ຫົວເມືອງ'), 'ຫົວເມືອງ');
  });

  it('normalizes province prefixes and Lao spelling aliases into the 18 standard provinces', () => {
    assert.equal(LAO_STANDARD_PROVINCES.length, 18);
    assert.equal(stripProvincePrefix('ແຂວງບໍ່ແກ້ວ'), 'ບໍ່ແກ້ວ');
    assert.equal(stripProvincePrefix('ວຽງຈັນ (ແຂວງ)'), 'ວຽງຈັນ');
    assert.equal(stripProvincePrefix('ແຂວງ ວຽງຈັນ'), 'ວຽງຈັນ');
    assert.equal(stripProvincePrefix('ຫຼວງນໍ້າທາ'), 'ຫຼວງນ້ຳທາ');
    assert.equal(stripProvincePrefix('ຫລວງພະບາງ'), 'ຫຼວງພະບາງ');
    assert.equal(stripProvincePrefix('ນວ'), 'ນະຄອນຫຼວງວຽງຈັນ');
    assert.equal(stripProvincePrefix('ຈໍາປາສັກ'), 'ຈຳປາສັກ');
  });

  it('cleans all 3 address fields together cleanly', () => {
    const res = cleanLaoAddressFields({
      village: 'ສາຂາຫ້ວຍຊາຍເໜືອ(ຂ້າງໂຮງໝໍແຂວງ)',
      district: 'ເມືອງຫ້ວຍຊາຍ',
      province: 'ແຂວງບໍ່ແກ້ວ',
    });
    assert.deepEqual(res, {
      village: 'ຫ້ວຍຊາຍເໜືອ(ຂ້າງໂຮງໝໍແຂວງ)',
      district: 'ຫ້ວຍຊາຍ',
      province: 'ບໍ່ແກ້ວ',
    });
  });
});

describe('Laos smart branch/district auto-suggestion & inference', () => {
  it('covers all 18 provinces with official districts', () => {
    for (const p of LAO_STANDARD_PROVINCES) {
      assert.ok(
        Array.isArray(LAO_DISTRICTS_BY_PROVINCE[p]) && LAO_DISTRICTS_BY_PROVINCE[p].length >= 4,
        `Missing districts for province ${p}`
      );
    }
  });

  it('infers District & Province automatically from prefixed branch with extra notes', () => {
    const inferred = inferDistrictAndProvinceFromVillage('ສາຂາຫ້ວຍຊາຍເໜືອ(ຂ້າງໂຮງໝໍແຂວງ)');
    assert.ok(inferred, 'Expected inference for Huayxay branch');
    assert.equal(inferred.district, 'ຫ້ວຍຊາຍ');
    assert.equal(inferred.province, 'ບໍ່ແກ້ວ');
  });

  it('infers popular Vientiane and provincial branches accurately (even with missing tone marks)', () => {
    const dongdok = inferDistrictAndProvinceFromVillage('ບ້ານ ດົງໂດກ');
    assert.equal(dongdok?.district, 'ໄຊທານີ');
    assert.equal(dongdok?.province, 'ນະຄອນຫຼວງວຽງຈັນ');

    const sikhai = inferDistrictAndProvinceFromVillage('ສາຂາສີໄຄ');
    assert.equal(sikhai?.district, 'ສີໂຄດຕະບອງ');
    assert.equal(sikhai?.province, 'ນະຄອນຫຼວງວຽງຈັນ');

    const lak20 = inferDistrictAndProvinceFromVillage('ສາຂາຫຼັກຊາວ');
    assert.equal(lak20?.district, 'ຄຳເກີດ');
    assert.equal(lak20?.province, 'ບໍລິຄຳໄຊ');

    // Tone-forgiving match: ຫວຍຊາຍ (missing ້) -> ຫ້ວຍຊາຍ / ບໍ່ແກ້ວ
    const loose = inferDistrictAndProvinceFromVillage('ຫວຍຊາຍ');
    assert.equal(loose?.district, 'ຫ້ວຍຊາຍ');
    assert.equal(loose?.province, 'ບໍ່ແກ້ວ');
  });

  it('suggests matching districts and infers province from prefixed district input', () => {
    const inferred = inferProvinceFromDistrict('ເມືອງຫ້ວຍຊາຍ');
    assert.deepEqual(inferred, { district: 'ຫ້ວຍຊາຍ', province: 'ບໍ່ແກ້ວ' });

    const xth = inferProvinceFromDistrict('ໄຊທານີ');
    assert.deepEqual(xth, { district: 'ໄຊທານີ', province: 'ນະຄອນຫຼວງວຽງຈັນ' });

    const bokeoDistricts = suggestDistricts('', 'ບໍ່ແກ້ວ');
    assert.ok(bokeoDistricts.some((d) => d.district === 'ຫ້ວຍຊາຍ' && d.province === 'ບໍ່ແກ້ວ'));
  });

  it('learns frequently used shop branch addresses from historical orders and prioritizes them', () => {
    const history = buildHistoricalAddressEntries([
      { village: 'ສາຂາຕະຫຼາດໜອງຈັນ', district: 'ເມືອງຈັນທະບູລີ', province: 'ນະຄອນຫຼວງວຽງຈັນ' },
      { village: 'ບ້ານ ຕະຫຼາດໜອງຈັນ', district: 'ຈັນທະບູລີ', province: 'ນະຄອນຫຼວງວຽງຈັນ' },
      { village: 'ຕະຫຼາດໜອງຈັນ', district: 'ຈັນທະບູລີ', province: 'ນະຄອນຫຼວງວຽງຈັນ' },
    ]);
    assert.equal(history.length, 1);
    assert.equal(history[0].village, 'ຕະຫຼາດໜອງຈັນ');
    assert.equal(history[0].count, 3);

    const suggestions = suggestFromVillageInput('ໜອງຈັນ', { history });
    assert.equal(suggestions[0]?.village, 'ຕະຫຼາດໜອງຈັນ');
    assert.equal(suggestions[0]?.source, 'history');
    assert.equal(suggestions[0]?.district, 'ຈັນທະບູລີ');
    assert.equal(suggestions[0]?.province, 'ນະຄອນຫຼວງວຽງຈັນ');
  });

  it('detects NEW branches accurately and clears NEW once saved into customBranches DB', () => {
    // Clean parenthetical landmarks for directory storage
    assert.equal(
      cleanVillageForDirectory('ສາຂາຫ້ວຍຊາຍເໜືອ(ຂ້າງໂຮງໝໍແຂວງ)'),
      'ຫ້ວຍຊາຍເໜືອ'
    );
    assert.equal(cleanVillageForDirectory('ບ.ຫຼັກ36'), 'ຫຼັກ36');

    // Known built-in branch is NOT flagged NEW
    assert.equal(
      isNewLaoAddress({
        village: 'ສາຂາຫ້ວຍຊາຍເໜືອ(ຂ້າງໂຮງໝໍແຂວງ)',
        district: 'ເມືອງຫ້ວຍຊາຍ',
        province: 'ບໍ່ແກ້ວ',
      }),
      false
    );

    // Incomplete address is NOT flagged NEW
    assert.equal(
      isNewLaoAddress({ village: 'ຫຼັກ36', district: '', province: 'ຈຳປາສັກ' }),
      false
    );

    // Unknown branch IS flagged NEW
    assert.equal(
      isNewLaoAddress({
        village: 'ບ.ຫຼັກ36',
        district: 'ມ.ປາກຊ່ອງ',
        province: 'ຈຳປາສັກ',
      }),
      true
    );

    // Once saved into customBranches, NEW clears and autocomplete immediately serves it
    const customBranches = [
      { village: 'ຫຼັກ36', district: 'ປາກຊ່ອງ', province: 'ຈຳປາສັກ', transport: 'ອານຸສິດ' },
    ];
    assert.equal(
      isNewLaoAddress(
        { village: 'ຫຼັກ36', district: 'ປາກຊ່ອງ', province: 'ຈຳປາສັກ' },
        customBranches
      ),
      false
    );

    const suggested = suggestFromVillageInput('ຫຼັກ36', { customBranches });
    assert.equal(suggested[0]?.village, 'ຫຼັກ36');
    assert.equal(suggested[0]?.district, 'ປາກຊ່ອງ');
    assert.equal(suggested[0]?.province, 'ຈຳປາສັກ');
    assert.equal(suggested[0]?.source, 'custom');
  });
});
