/**
 * Smart Laos Address & Transport Branch Engine
 * - Automatically strips redundant Lao/Thai prefixes (ສາຂາ, ບ້ານ, ບ., ເມືອງ, ມ., ແຂວງ, สาขา, เมือง, ...)
 * - Built-in directory of all 18 provinces, 148 official districts, and 140+ popular Laos transport branches
 * - Fuzzy Lao normalization (ນໍ້າ ↔ ນ້ຳ, ຫລ ↔ ຫຼ, optional tone-insensitive fallback)
 * - Supports dynamic address learning from shop order history
 */

export const LAO_STANDARD_PROVINCES: readonly string[] = [
  'ນະຄອນຫຼວງວຽງຈັນ',
  'ຜົ້ງສາລີ',
  'ຫຼວງນ້ຳທາ',
  'ອຸດົມໄຊ',
  'ບໍ່ແກ້ວ',
  'ຫຼວງພະບາງ',
  'ຫົວພັນ',
  'ໄຊຍະບູລີ',
  'ຊຽງຂວາງ',
  'ວຽງຈັນ',
  'ບໍລິຄຳໄຊ',
  'ຄຳມ່ວນ',
  'ສະຫວັນນະເຂດ',
  'ສາລະວັນ',
  'ເຊກອງ',
  'ຈຳປາສັກ',
  'ອັດຕະປື',
  'ໄຊສົມບູນ',
] as const;

export const LAO_DISTRICTS_BY_PROVINCE: Record<string, readonly string[]> = {
  'ນະຄອນຫຼວງວຽງຈັນ': [
    'ຈັນທະບູລີ',
    'ສີໂຄດຕະບອງ',
    'ໄຊເສດຖາ',
    'ສີສັດຕະນາກ',
    'ນາຊາຍທອງ',
    'ໄຊທານີ',
    'ຫາດຊາຍຟອງ',
    'ສັງທອງ',
    'ປາກງື່ມ',
  ],
  'ວຽງຈັນ': [
    'ໂພນໂຮງ',
    'ທຸລະຄົມ',
    'ແກ້ວອຸດົມ',
    'ກາສີ',
    'ວັງວຽງ',
    'ເຟືອງ',
    'ຊະນະຄາມ',
    'ແມດ',
    'ວຽງຄຳ',
    'ຫີນເຫີບ',
    'ໝື່ນ',
  ],
  'ຫຼວງພະບາງ': [
    'ນະຄອນຫຼວງພະບາງ',
    'ຊຽງເງິນ',
    'ນານ',
    'ປາກອູ',
    'ນ້ຳບາກ',
    'ງອຍ',
    'ປາກແຊງ',
    'ໂພນໄຊ',
    'ຈອມເພັດ',
    'ວຽງຄຳ',
    'ພູຄູນ',
    'ໂພນທອງ',
  ],
  'ຈຳປາສັກ': [
    'ນະຄອນປາກເຊ',
    'ຊະນະສົມບູນ',
    'ບາຈຽງຈະເລີນສຸກ',
    'ປາກຊ່ອງ',
    'ປະທຸມພອນ',
    'ໂພນທອງ',
    'ຈຳປາສັກ',
    'ສຸຂຸມາ',
    'ມູນລະປະໂມກ',
    'ໂຂງ',
  ],
  'ສະຫວັນນະເຂດ': [
    'ນະຄອນໄກສອນ ພົມວິຫານ',
    'ອຸທຸມພອນ',
    'ອາດສະພັງທອງ',
    'ພິນ',
    'ເຊໂປນ',
    'ນອງ',
    'ທ່າປາງທອງ',
    'ສອງຄອນ',
    'ຈຳພອນ',
    'ຊົນນະບູລີ',
    'ໄຊບູລີ',
    'ວີລະບູລີ',
    'ອາດສະພອນ',
    'ໄຊພູທອງ',
    'ພະລານໄຊ',
  ],
  'ຄຳມ່ວນ': [
    'ທ່າແຂກ',
    'ມະຫາໄຊ',
    'ໜອງບົກ',
    'ຫີນບູນ',
    'ຍົມມະລາດ',
    'ບົວລະພາ',
    'ນາກາຍ',
    'ເຊບັ້ງໄຟ',
    'ໄຊບົວທອງ',
    'ຄູນຄຳ',
  ],
  'ບໍລິຄຳໄຊ': [
    'ປາກຊັນ',
    'ທ່າພະບາດ',
    'ປາກກະດິງ',
    'ບໍລິຄັນ',
    'ຄຳເກີດ',
    'ວຽງທອງ',
    'ໄຊຈຳພອນ',
  ],
  'ຊຽງຂວາງ': [
    'ແປກ (ໂພນສະຫວັນ)',
    'ຄຳ',
    'ໜອງແຮດ',
    'ກູນ',
    'ໝອກໃໝ່',
    'ພູກູດ',
    'ຜາໄຊ',
  ],
  'ຫົວພັນ': [
    'ຊຳເໜືອ',
    'ຊຽງຄໍ້',
    'ຮ້ຽມ',
    'ວຽງໄຊ',
    'ຫົວເມືອງ',
    'ຊຳໃຕ້',
    'ສົບເບົາ',
    'ແອດ',
    'ກວັນ',
    'ຊອນ',
  ],
  'ອຸດົມໄຊ': [
    'ໄຊ',
    'ຫຼາ',
    'ນາໝໍ້',
    'ງາ',
    'ແບ່ງ',
    'ຮຸນ',
    'ປາກແບ່ງ',
  ],
  'ຫຼວງນ້ຳທາ': [
    'ຫຼວງນ້ຳທາ',
    'ສິງ',
    'ລອງ',
    'ວຽງພູຄາ',
    'ນາແລ',
  ],
  'ບໍ່ແກ້ວ': [
    'ຫ້ວຍຊາຍ',
    'ຕົ້ນເຜິ້ງ',
    'ເມິງ',
    'ຜາອຸດົມ',
    'ປາກທາ',
  ],
  'ຜົ້ງສາລີ': [
    'ຜົ້ງສາລີ',
    'ໃໝ່',
    'ຂວາ',
    'ສຳພັນ',
    'ບຸນເໜືອ',
    'ຍອດອູ',
    'ບຸນໃຕ້',
  ],
  'ໄຊຍະບູລີ': [
    'ໄຊຍະບູລີ',
    'ຄອບ',
    'ຮົງສາ',
    'ເງິນ',
    'ຊຽງຮ່ອນ',
    'ພຽງ',
    'ປາກລາຍ',
    'ແກ່ນທ້າວ',
    'ບໍ່ແຕນ',
    'ທົ່ງມີໄຊ',
    'ໄຊສະຖານ',
  ],
  'ສາລະວັນ': [
    'ສາລະວັນ',
    'ຕະໂອ້ຍ',
    'ຕຸ້ມລານ',
    'ລະຄອນເພັງ',
    'ວາປີ',
    'ຄົງເຊໂດນ',
    'ເລົ່າງາມ',
    'ສະໝ້ວຍ',
  ],
  'ເຊກອງ': [
    'ລະມາມ',
    'ກະລຶມ',
    'ດາກຈຶງ',
    'ທ່າແຕງ',
  ],
  'ອັດຕະປື': [
    'ສາມັກຄີໄຊ',
    'ໄຊເສດຖາ',
    'ສະໜາມໄຊ',
    'ສານໄຊ',
    'ພູວົງ',
  ],
  'ໄຊສົມບູນ': [
    'ອະນຸວົງ',
    'ລ້ອງແຈ້ງ',
    'ລ້ອງຊານ',
    'ຮົ່ມ',
    'ທ່າໂທມ',
  ],
};

export interface LaoBranchEntry {
  village: string;
  district: string;
  province: string;
  aliases?: readonly string[];
}

/**
 * Curated directory of popular Anousith / HAL Express branches, villages, and towns across all 18 provinces of Laos.
 */
export const LAO_TRANSPORT_BRANCHES: readonly LaoBranchEntry[] = [
  // === ນະຄອນຫຼວງວຽງຈັນ: ໄຊທານີ ===
  { village: 'ດົງໂດກ', district: 'ໄຊທານີ', province: 'ນະຄອນຫຼວງວຽງຈັນ', aliases: ['ມຊ', 'ດົງໂດກເໜືອ', 'ດົງໂດກໃຕ້'] },
  { village: 'ດອນໜູນ', district: 'ໄຊທານີ', province: 'ນະຄອນຫຼວງວຽງຈັນ' },
  { village: 'ທ່າງ່ອນ', district: 'ໄຊທານີ', province: 'ນະຄອນຫຼວງວຽງຈັນ' },
  { village: 'ຕານມີໄຊ', district: 'ໄຊທານີ', province: 'ນະຄອນຫຼວງວຽງຈັນ' },
  { village: 'ໂນນສະອາດ', district: 'ໄຊທານີ', province: 'ນະຄອນຫຼວງວຽງຈັນ' },
  { village: 'ຊ້າງຄູ້', district: 'ໄຊທານີ', province: 'ນະຄອນຫຼວງວຽງຈັນ' },
  { village: 'ໜອງວຽງຄຳ', district: 'ໄຊທານີ', province: 'ນະຄອນຫຼວງວຽງຈັນ' },
  { village: 'ດົງໝາກຄາຍ', district: 'ໄຊທານີ', province: 'ນະຄອນຫຼວງວຽງຈັນ' },
  { village: 'ໂຄກສີວິໄລ', district: 'ໄຊທານີ', province: 'ນະຄອນຫຼວງວຽງຈັນ' },
  { village: 'ສະພັງເມິກ', district: 'ໄຊທານີ', province: 'ນະຄອນຫຼວງວຽງຈັນ' },
  { village: 'ດອນຕິ້ວ', district: 'ໄຊທານີ', province: 'ນະຄອນຫຼວງວຽງຈັນ' },
  { village: 'ນາແຄ', district: 'ໄຊທານີ', province: 'ນະຄອນຫຼວງວຽງຈັນ' },
  { village: 'ສະຖານີລົດໄຟວຽງຈັນ', district: 'ໄຊທານີ', province: 'ນະຄອນຫຼວງວຽງຈັນ', aliases: ['ຂົວໄຄ', 'ລົດໄຟວຽງຈັນ'] },
  { village: 'ຫ້ວຍເຕີຍ', district: 'ໄຊທານີ', province: 'ນະຄອນຫຼວງວຽງຈັນ' },
  { village: 'ຫຼັກ 21', district: 'ໄຊທານີ', province: 'ນະຄອນຫຼວງວຽງຈັນ', aliases: ['ຫຼັກ21'] },

  // === ນະຄອນຫຼວງວຽງຈັນ: ຈັນທະບູລີ ===
  { village: 'ໂພນຕ້ອງ', district: 'ຈັນທະບູລີ', province: 'ນະຄອນຫຼວງວຽງຈັນ', aliases: ['ໂພນຕ້ອງສະຫວາດ', 'ໂພນຕ້ອງຈອມມະນີ'] },
  { village: 'ສີຫອມ', district: 'ຈັນທະບູລີ', province: 'ນະຄອນຫຼວງວຽງຈັນ' },
  { village: 'ໜອງທາ', district: 'ຈັນທະບູລີ', province: 'ນະຄອນຫຼວງວຽງຈັນ', aliases: ['ໜອງທາເໜືອ', 'ໜອງທາໃຕ້'] },
  { village: 'ດົງໝ້ຽງ', district: 'ຈັນທະບູລີ', province: 'ນະຄອນຫຼວງວຽງຈັນ' },
  { village: 'ຮ່ອງໄກ່ແກ້ວ', district: 'ຈັນທະບູລີ', province: 'ນະຄອນຫຼວງວຽງຈັນ' },
  { village: 'ທົ່ງຕູມ', district: 'ຈັນທະບູລີ', province: 'ນະຄອນຫຼວງວຽງຈັນ' },
  { village: 'ອານຸ', district: 'ຈັນທະບູລີ', province: 'ນະຄອນຫຼວງວຽງຈັນ' },
  { village: 'ສີບຸນເຮືອງ', district: 'ຈັນທະບູລີ', province: 'ນະຄອນຫຼວງວຽງຈັນ' },
  { village: 'ທົ່ງສ້າງນາງ', district: 'ຈັນທະບູລີ', province: 'ນະຄອນຫຼວງວຽງຈັນ' },
  { village: 'ຫ້ວຍຫົງ', district: 'ຈັນທະບູລີ', province: 'ນະຄອນຫຼວງວຽງຈັນ' },
  { village: 'ຂົວຫຼວງ', district: 'ຈັນທະບູລີ', province: 'ນະຄອນຫຼວງວຽງຈັນ' },
  { village: 'ຕະຫຼາດເຊົ້າ', district: 'ຈັນທະບູລີ', province: 'ນະຄອນຫຼວງວຽງຈັນ', aliases: ['ຫັດສະດີ'] },

  // === ນະຄອນຫຼວງວຽງຈັນ: ສີໂຄດຕະບອງ ===
  { village: 'ສີໄຄ', district: 'ສີໂຄດຕະບອງ', province: 'ນະຄອນຫຼວງວຽງຈັນ', aliases: ['ສີໄຄທົ່ງ', 'ສີໄຄທ່າ'] },
  { village: 'ວັດໄຕ', district: 'ສີໂຄດຕະບອງ', province: 'ນະຄອນຫຼວງວຽງຈັນ', aliases: ['ວັດໄຕໃຫຍ່', 'ສະໜາມບິນວັດໄຕ'] },
  { village: 'ໜອງດ້ວງ', district: 'ສີໂຄດຕະບອງ', province: 'ນະຄອນຫຼວງວຽງຈັນ', aliases: ['ໜອງດ້ວງເໜືອ', 'ໜອງດ້ວງໃຕ້'] },
  { village: 'ໜອງບຶກ', district: 'ສີໂຄດຕະບອງ', province: 'ນະຄອນຫຼວງວຽງຈັນ' },
  { village: 'ສີຖານເໜືອ', district: 'ສີໂຄດຕະບອງ', province: 'ນະຄອນຫຼວງວຽງຈັນ' },
  { village: 'ທົ່ງປົ່ງ', district: 'ສີໂຄດຕະບອງ', province: 'ນະຄອນຫຼວງວຽງຈັນ' },
  { village: 'ດອນແດງ', district: 'ສີໂຄດຕະບອງ', province: 'ນະຄອນຫຼວງວຽງຈັນ' },
  { village: 'ໂນນຂີ້ເຫຼັກ', district: 'ສີໂຄດຕະບອງ', province: 'ນະຄອນຫຼວງວຽງຈັນ' },
  { village: 'ໜອງແຕ່ງ', district: 'ສີໂຄດຕະບອງ', province: 'ນະຄອນຫຼວງວຽງຈັນ' },
  { village: 'ອາກາດ', district: 'ສີໂຄດຕະບອງ', province: 'ນະຄອນຫຼວງວຽງຈັນ' },
  { village: 'ຈັນສະຫວ່າງ', district: 'ສີໂຄດຕະບອງ', province: 'ນະຄອນຫຼວງວຽງຈັນ' },
  { village: 'ດົງນາໂຊກ', district: 'ສີໂຄດຕະບອງ', province: 'ນະຄອນຫຼວງວຽງຈັນ' },
  { village: 'ໜອງສະໂນຄຳ', district: 'ສີໂຄດຕະບອງ', province: 'ນະຄອນຫຼວງວຽງຈັນ' },

  // === ນະຄອນຫຼວງວຽງຈັນ: ໄຊເສດຖາ ===
  { village: 'ໂພນໄຊ', district: 'ໄຊເສດຖາ', province: 'ນະຄອນຫຼວງວຽງຈັນ' },
  { village: 'ໜອງບອນ', district: 'ໄຊເສດຖາ', province: 'ນະຄອນຫຼວງວຽງຈັນ' },
  { village: 'ທາດຫຼວງ', district: 'ໄຊເສດຖາ', province: 'ນະຄອນຫຼວງວຽງຈັນ', aliases: ['ທາດຫຼວງເໜືອ', 'ທາດຫຼວງໃຕ້', 'ທາດຫຼວງກາງ'] },
  { village: 'ໂພນທັນ', district: 'ໄຊເສດຖາ', province: 'ນະຄອນຫຼວງວຽງຈັນ' },
  { village: 'ໂພນສະອາດ', district: 'ໄຊເສດຖາ', province: 'ນະຄອນຫຼວງວຽງຈັນ' },
  { village: 'ໜອງໜ່ຽງ', district: 'ໄຊເສດຖາ', province: 'ນະຄອນຫຼວງວຽງຈັນ' },
  { village: 'ວັງຊາຍ', district: 'ໄຊເສດຖາ', province: 'ນະຄອນຫຼວງວຽງຈັນ' },
  { village: 'ນາໄຊ', district: 'ໄຊເສດຖາ', province: 'ນະຄອນຫຼວງວຽງຈັນ' },
  { village: 'ໂນນສະຫວັນ', district: 'ໄຊເສດຖາ', province: 'ນະຄອນຫຼວງວຽງຈັນ' },
  { village: 'ຊຳເຄ້', district: 'ໄຊເສດຖາ', province: 'ນະຄອນຫຼວງວຽງຈັນ' },
  { village: 'ຫົວຂົວ', district: 'ໄຊເສດຖາ', province: 'ນະຄອນຫຼວງວຽງຈັນ' },
  { village: 'ດອນກອຍ', district: 'ໄຊເສດຖາ', province: 'ນະຄອນຫຼວງວຽງຈັນ' },
  { village: 'ໂນນຄໍ້', district: 'ໄຊເສດຖາ', province: 'ນະຄອນຫຼວງວຽງຈັນ' },
  { village: 'ຈອມມະນີ', district: 'ໄຊເສດຖາ', province: 'ນະຄອນຫຼວງວຽງຈັນ' },
  { village: 'ຮ່ອງແກ', district: 'ໄຊເສດຖາ', province: 'ນະຄອນຫຼວງວຽງຈັນ' },

  // === ນະຄອນຫຼວງວຽງຈັນ: ສີສັດຕະນາກ ===
  { village: 'ດົງປ່າລານ', district: 'ສີສັດຕະນາກ', province: 'ນະຄອນຫຼວງວຽງຈັນ', aliases: ['ດົງປ່າລານທົ່ງ', 'ດົງປ່າລານທ່າ'] },
  { village: 'ໂສກປ່າຫຼວງ', district: 'ສີສັດຕະນາກ', province: 'ນະຄອນຫຼວງວຽງຈັນ' },
  { village: 'ວັດນາກ', district: 'ສີສັດຕະນາກ', province: 'ນະຄອນຫຼວງວຽງຈັນ' },
  { village: 'ທ່າພະລານໄຊ', district: 'ສີສັດຕະນາກ', province: 'ນະຄອນຫຼວງວຽງຈັນ' },
  { village: 'ໂພນສະຫວ່າງ', district: 'ສີສັດຕະນາກ', province: 'ນະຄອນຫຼວງວຽງຈັນ' },
  { village: 'ບຶງຂະຫຍອງ', district: 'ສີສັດຕະນາກ', province: 'ນະຄອນຫຼວງວຽງຈັນ' },
  { village: 'ທົ່ງກາງ', district: 'ສີສັດຕະນາກ', province: 'ນະຄອນຫຼວງວຽງຈັນ' },
  { village: 'ດອນປ່າໃໝ່', district: 'ສີສັດຕະນາກ', province: 'ນະຄອນຫຼວງວຽງຈັນ' },
  { village: 'ພະຂາວ', district: 'ສີສັດຕະນາກ', province: 'ນະຄອນຫຼວງວຽງຈັນ' },
  { village: 'ໂພນປ່າເປົ້າ', district: 'ສີສັດຕະນາກ', province: 'ນະຄອນຫຼວງວຽງຈັນ' },

  // === ນະຄອນຫຼວງວຽງຈັນ: ຫາດຊາຍຟອງ ===
  { village: 'ທ່າເດື່ອ', district: 'ຫາດຊາຍຟອງ', province: 'ນະຄອນຫຼວງວຽງຈັນ' },
  { village: 'ສົມຫວັງ', district: 'ຫາດຊາຍຟອງ', province: 'ນະຄອນຫຼວງວຽງຈັນ', aliases: ['ສົມຫວັງເໜືອ', 'ສົມຫວັງໃຕ້'] },
  { village: 'ຈີ່ນາຍໂມ້', district: 'ຫາດຊາຍຟອງ', province: 'ນະຄອນຫຼວງວຽງຈັນ' },
  { village: 'ດົງໂພສີ', district: 'ຫາດຊາຍຟອງ', province: 'ນະຄອນຫຼວງວຽງຈັນ' },
  { village: 'ສາລາຄຳ', district: 'ຫາດຊາຍຟອງ', province: 'ນະຄອນຫຼວງວຽງຈັນ' },
  { village: 'ຊຽງຄວນ', district: 'ຫາດຊາຍຟອງ', province: 'ນະຄອນຫຼວງວຽງຈັນ' },
  { village: 'ທ່ານາແລ້ງ', district: 'ຫາດຊາຍຟອງ', province: 'ນະຄອນຫຼວງວຽງຈັນ' },
  { village: 'ດົງຄຳຊ້າງ', district: 'ຫາດຊາຍຟອງ', province: 'ນະຄອນຫຼວງວຽງຈັນ' },
  { village: 'ຫາດດອກແກ້ວ', district: 'ຫາດຊາຍຟອງ', province: 'ນະຄອນຫຼວງວຽງຈັນ' },

  // === ນະຄອນຫຼວງວຽງຈັນ: ນາຊາຍທອງ / ປາກງື່ມ / ສັງທອງ ===
  { village: 'ນາຊາຍທອງ', district: 'ນາຊາຍທອງ', province: 'ນະຄອນຫຼວງວຽງຈັນ', aliases: ['ນາຊາຍທອງເໜືອ', 'ນາຊາຍທອງໃຕ້'] },
  { village: 'ອີ່ໄລ', district: 'ນາຊາຍທອງ', province: 'ນະຄອນຫຼວງວຽງຈັນ' },
  { village: 'ສີເກີດ', district: 'ນາຊາຍທອງ', province: 'ນະຄອນຫຼວງວຽງຈັນ' },
  { village: 'ຫົວຊ້າງ', district: 'ນາຊາຍທອງ', province: 'ນະຄອນຫຼວງວຽງຈັນ' },
  { village: 'ນາສ້ຽວ', district: 'ນາຊາຍທອງ', province: 'ນະຄອນຫຼວງວຽງຈັນ' },
  { village: 'ແຈ້ງສະຫວ່າງ', district: 'ນາຊາຍທອງ', province: 'ນະຄອນຫຼວງວຽງຈັນ' },
  { village: 'ທ່າກົກໄຮ', district: 'ປາກງື່ມ', province: 'ນະຄອນຫຼວງວຽງຈັນ' },
  { village: 'ປາກງື່ມ', district: 'ປາກງື່ມ', province: 'ນະຄອນຫຼວງວຽງຈັນ' },
  { village: 'ທ່າຊ້າງ', district: 'ປາກງື່ມ', province: 'ນະຄອນຫຼວງວຽງຈັນ' },
  { village: 'ສັງທອງ', district: 'ສັງທອງ', province: 'ນະຄອນຫຼວງວຽງຈັນ' },

  // === ບໍ່ແກ້ວ ===
  { village: 'ຫ້ວຍຊາຍເໜືອ', district: 'ຫ້ວຍຊາຍ', province: 'ບໍ່ແກ້ວ' },
  { village: 'ຫ້ວຍຊາຍໃຕ້', district: 'ຫ້ວຍຊາຍ', province: 'ບໍ່ແກ້ວ' },
  { village: 'ຫ້ວຍຊາຍ', district: 'ຫ້ວຍຊາຍ', province: 'ບໍ່ແກ້ວ', aliases: ['ໃຫຍ່ຫ້ວຍຊາຍ'] },
  { village: 'ຕົ້ນເຜິ້ງ', district: 'ຕົ້ນເຜິ້ງ', province: 'ບໍ່ແກ້ວ' },
  { village: 'ສາມຫຼ່ຽມຄຳ', district: 'ຕົ້ນເຜິ້ງ', province: 'ບໍ່ແກ້ວ', aliases: ['ຄິງໂຣມັນ', 'ດອນຊາວ', 'ເຂດເສດຖະກິດພິເສດສາມຫຼ່ຽມຄຳ'] },
  { village: 'ປາກທາ', district: 'ປາກທາ', province: 'ບໍ່ແກ້ວ' },
  { village: 'ຜາອຸດົມ', district: 'ຜາອຸດົມ', province: 'ບໍ່ແກ້ວ' },

  // === ວຽງຈັນ (ແຂວງ) ===
  { village: 'ໂພນໂຮງ', district: 'ໂພນໂຮງ', province: 'ວຽງຈັນ', aliases: ['ໂພນໝີ'] },
  { village: 'ຫຼັກ 52', district: 'ໂພນໂຮງ', province: 'ວຽງຈັນ', aliases: ['ຫຼັກ52', 'ໂພນສະຫວັນ ຫຼັກ52'] },
  { village: 'ວັງວຽງ', district: 'ວັງວຽງ', province: 'ວຽງຈັນ', aliases: ['ວັງວຽງເໜືອ', 'ວັງວຽງໃຕ້'] },
  { village: 'ທຸລະຄົມ', district: 'ທຸລະຄົມ', province: 'ວຽງຈັນ', aliases: ['ບ້ານເກິນ', 'ເກິນ'] },
  { village: 'ທ່າລາດ', district: 'ແກ້ວອຸດົມ', province: 'ວຽງຈັນ' },
  { village: 'ກາສີ', district: 'ກາສີ', province: 'ວຽງຈັນ' },
  { village: 'ຫີນເຫີບ', district: 'ຫີນເຫີບ', province: 'ວຽງຈັນ' },
  { village: 'ຊະນະຄາມ', district: 'ຊະນະຄາມ', province: 'ວຽງຈັນ' },
  { village: 'ເຟືອງ', district: 'ເຟືອງ', province: 'ວຽງຈັນ' },

  // === ຫຼວງພະບາງ ===
  { village: 'ຫຼວງພະບາງ', district: 'ນະຄອນຫຼວງພະບາງ', province: 'ຫຼວງພະບາງ', aliases: ['ນາຫຼວງ', 'ໂພນແພງ', 'ວຽງໃໝ່', 'ປ່າຂາມ', 'ມະໂນ'] },
  { village: 'ນ້ຳບາກ', district: 'ນ້ຳບາກ', province: 'ຫຼວງພະບາງ' },
  { village: 'ຊຽງເງິນ', district: 'ຊຽງເງິນ', province: 'ຫຼວງພະບາງ' },
  { village: 'ປາກອູ', district: 'ປາກອູ', province: 'ຫຼວງພະບາງ' },
  { village: 'ພູຄູນ', district: 'ພູຄູນ', province: 'ຫຼວງພະບາງ' },

  // === ຈຳປາສັກ ===
  { village: 'ປາກເຊ', district: 'ນະຄອນປາກເຊ', province: 'ຈຳປາສັກ', aliases: ['ຫຼັກ 2', 'ຫຼັກ 7', 'ຫຼັກ 8', 'ຫ້ວຍຫຍ້າງ'] },
  { village: 'ປາກຊ່ອງ', district: 'ປາກຊ່ອງ', province: 'ຈຳປາສັກ', aliases: ['ຫຼັກ 35'] },
  { village: 'ວັງເຕົ່າ', district: 'ໂພນທອງ', province: 'ຈຳປາສັກ' },
  { village: 'ດອນໂຂງ', district: 'ໂຂງ', province: 'ຈຳປາສັກ', aliases: ['ສີ່ພັນດອນ'] },
  { village: 'ຊະນະສົມບູນ', district: 'ຊະນະສົມບູນ', province: 'ຈຳປາສັກ' },

  // === ສະຫວັນນະເຂດ ===
  { village: 'ໄກສອນ', district: 'ນະຄອນໄກສອນ ພົມວິຫານ', province: 'ສະຫວັນນະເຂດ', aliases: ['ສະຫວັນນະເຂດ', 'ທ່າແຮ່', 'ນາເລົ່າ', 'ອຸດົມວິໄລ', 'ໜອງຜື'] },
  { village: 'ເຊໂນ', district: 'ອຸທຸມພອນ', province: 'ສະຫວັນນະເຂດ', aliases: ['ອຸທຸມພອນ'] },
  { village: 'ສອງຄອນ', district: 'ສອງຄອນ', province: 'ສະຫວັນນະເຂດ', aliases: ['ລະຫານ້ຳ'] },
  { village: 'ເຊໂປນ', district: 'ເຊໂປນ', province: 'ສະຫວັນນະເຂດ', aliases: ['ແດນສະຫວັນ'] },
  { village: 'ພິນ', district: 'ພິນ', province: 'ສະຫວັນນະເຂດ' },
  { village: 'ວີລະບູລີ', district: 'ວີລະບູລີ', province: 'ສະຫວັນນະເຂດ' },
  { village: 'ຈຳພອນ', district: 'ຈຳພອນ', province: 'ສະຫວັນນະເຂດ' },

  // === ຄຳມ່ວນ ===
  { village: 'ທ່າແຂກ', district: 'ທ່າແຂກ', province: 'ຄຳມ່ວນ', aliases: ['ທ່າແຂກໃຕ້', 'ທ່າແຂກເໜືອ', 'ນາໂບ'] },
  { village: 'ຫີນບູນ', district: 'ຫີນບູນ', province: 'ຄຳມ່ວນ' },
  { village: 'ນາຫີນ', district: 'ຄູນຄຳ', province: 'ຄຳມ່ວນ', aliases: ['ຄູນຄຳ'] },
  { village: 'ໜອງບົກ', district: 'ໜອງບົກ', province: 'ຄຳມ່ວນ' },
  { village: 'ຍົມມະລາດ', district: 'ຍົມມະລາດ', province: 'ຄຳມ່ວນ' },

  // === ບໍລິຄຳໄຊ ===
  { village: 'ປາກຊັນ', district: 'ປາກຊັນ', province: 'ບໍລິຄຳໄຊ', aliases: ['ປາກຊັນເໜືອ', 'ປາກຊັນໃຕ້', 'ອານຸສອນໄຊ'] },
  { village: 'ຫຼັກຊາວ', district: 'ຄຳເກີດ', province: 'ບໍລິຄຳໄຊ', aliases: ['ຫຼັກ 20', 'ຫຼັກ20', 'ຄຳເກີດ'] },
  { village: 'ປາກກະດິງ', district: 'ປາກກະດິງ', province: 'ບໍລິຄຳໄຊ', aliases: ['ທົ່ງນາມີ'] },
  { village: 'ທ່າພະບາດ', district: 'ທ່າພະບາດ', province: 'ບໍລິຄຳໄຊ', aliases: ['ພະບາດໂພນສັນ'] },
  { village: 'ບໍລິຄັນ', district: 'ບໍລິຄັນ', province: 'ບໍລິຄຳໄຊ' },

  // === ຊຽງຂວາງ ===
  { village: 'ໂພນສະຫວັນ', district: 'ແປກ (ໂພນສະຫວັນ)', province: 'ຊຽງຂວາງ', aliases: ['ໂພນສະຫວັນເໜືອ', 'ໂພນສະຫວັນໃຕ້', 'ທົ່ງໄຫຫີນ', 'ແປກ'] },
  { village: 'ໜອງເປັດ', district: 'ຄຳ', province: 'ຊຽງຂວາງ' },
  { village: 'ໜອງແຮດ', district: 'ໜອງແຮດ', province: 'ຊຽງຂວາງ' },
  { village: 'ພູກູດ', district: 'ພູກູດ', province: 'ຊຽງຂວາງ' },

  // === ອຸດົມໄຊ ===
  { village: 'ອຸດົມໄຊ', district: 'ໄຊ', province: 'ອຸດົມໄຊ', aliases: ['ເມືອງໄຊ', 'ນາວາງ', 'ໜອງແມງດາ'] },
  { village: 'ປາກແບ່ງ', district: 'ປາກແບ່ງ', province: 'ອຸດົມໄຊ' },
  { village: 'ນາໝໍ້', district: 'ນາໝໍ້', province: 'ອຸດົມໄຊ' },
  { village: 'ເມືອງຮຸນ', district: 'ຮຸນ', province: 'ອຸດົມໄຊ' },

  // === ຫຼວງນ້ຳທາ ===
  { village: 'ຫຼວງນ້ຳທາ', district: 'ຫຼວງນ້ຳທາ', province: 'ຫຼວງນ້ຳທາ' },
  { village: 'ບໍ່ເຕັນ', district: 'ຫຼວງນ້ຳທາ', province: 'ຫຼວງນ້ຳທາ', aliases: ['ດ່ານບໍ່ເຕັນ', 'ນາເຕີຍ'] },
  { village: 'ວຽງພູຄາ', district: 'ວຽງພູຄາ', province: 'ຫຼວງນ້ຳທາ' },
  { village: 'ເມືອງສິງ', district: 'ສິງ', province: 'ຫຼວງນ້ຳທາ' },

  // === ໄຊຍະບູລີ ===
  { village: 'ໄຊຍະບູລີ', district: 'ໄຊຍະບູລີ', province: 'ໄຊຍະບູລີ', aliases: ['ນາຕໍໃຫຍ່', 'ສີເມືອງ'] },
  { village: 'ປາກລາຍ', district: 'ປາກລາຍ', province: 'ໄຊຍະບູລີ' },
  { village: 'ຫົງສາ', district: 'ຮົງສາ', province: 'ໄຊຍະບູລີ', aliases: ['ຮົງສາ'] },
  { village: 'ແກ່ນທ້າວ', district: 'ແກ່ນທ້າວ', province: 'ໄຊຍະບູລີ' },
  { village: 'ບໍ່ແຕນ', district: 'ບໍ່ແຕນ', province: 'ໄຊຍະບູລີ' },
  { village: 'ຊຽງຮ່ອນ', district: 'ຊຽງຮ່ອນ', province: 'ໄຊຍະບູລີ' },

  // === ຫົວພັນ ===
  { village: 'ຊຳເໜືອ', district: 'ຊຳເໜືອ', province: 'ຫົວພັນ', aliases: ['ນາທົ່ງ', 'ພັນໄຊ'] },
  { village: 'ວຽງໄຊ', district: 'ວຽງໄຊ', province: 'ຫົວພັນ' },
  { village: 'ຊຳໃຕ້', district: 'ຊຳໃຕ້', province: 'ຫົວພັນ' },
  { village: 'ຫົວເມືອງ', district: 'ຫົວເມືອງ', province: 'ຫົວພັນ' },

  // === ຜົ້ງສາລີ ===
  { village: 'ຜົ້ງສາລີ', district: 'ຜົ້ງສາລີ', province: 'ຜົ້ງສາລີ' },
  { village: 'ບຸນເໜືອ', district: 'ບຸນເໜືອ', province: 'ຜົ້ງສາລີ' },
  { village: 'ບຸນໃຕ້', district: 'ບຸນໃຕ້', province: 'ຜົ້ງສາລີ' },
  { village: 'ຍອດອູ', district: 'ຍອດອູ', province: 'ຜົ້ງສາລີ' },

  // === ສາລະວັນ ===
  { village: 'ສາລະວັນ', district: 'ສາລະວັນ', province: 'ສາລະວັນ', aliases: ['ນາເຫຼັກ'] },
  { village: 'ຄົງເຊໂດນ', district: 'ຄົງເຊໂດນ', province: 'ສາລະວັນ' },
  { village: 'ເລົ່າງາມ', district: 'ເລົ່າງາມ', province: 'ສາລະວັນ' },
  { village: 'ລະຄອນເພັງ', district: 'ລະຄອນເພັງ', province: 'ສາລະວັນ' },

  // === ເຊກອງ ===
  { village: 'ເຊກອງ', district: 'ລະມາມ', province: 'ເຊກອງ', aliases: ['ລະມາມ', 'ໂນນມີໄຊ'] },
  { village: 'ທ່າແຕງ', district: 'ທ່າແຕງ', province: 'ເຊກອງ' },

  // === ອັດຕະປື ===
  { village: 'ອັດຕະປື', district: 'ສາມັກຄີໄຊ', province: 'ອັດຕະປື', aliases: ['ສາມັກຄີໄຊ', 'ໄຊສະອາດ'] },
  { village: 'ສະໜາມໄຊ', district: 'ສະໜາມໄຊ', province: 'ອັດຕະປື' },

  // === ໄຊສົມບູນ ===
  { village: 'ອະນຸວົງ', district: 'ອະນຸວົງ', province: 'ໄຊສົມບູນ', aliases: ['ໄຊສົມບູນ', 'ພູຫົວຊ້າງ'] },
  { village: 'ລ້ອງແຈ້ງ', district: 'ລ້ອງແຈ້ງ', province: 'ໄຊສົມບູນ' },
  { village: 'ທ່າໂທມ', district: 'ທ່າໂທມ', province: 'ໄຊສົມບູນ' },
];

export interface HistoricalAddressEntry {
  village: string;
  district: string;
  province: string;
  count: number;
}

export interface CustomLaoBranch {
  id?: string;
  village: string;
  district: string;
  province: string;
  transport?: string | null;
  shop_id?: string | null;
  created_at?: string | null;
}

export interface LaoAddressSuggestion {
  village: string;
  district: string;
  province: string;
  source: 'custom' | 'history' | 'branch' | 'district';
  score: number;
  count?: number;
}

export interface LaoDistrictSuggestion {
  district: string;
  province: string;
  score: number;
}

/**
 * Normalize Lao spelling variations (ນໍ້າ ↔ ນ້ຳ, ຫລ ↔ ຫຼ, whitespace/punctuation removed) for matching.
 */
export function normalizeLaoKey(raw: string): string {
  return String(raw || '')
    .trim()
    .toLowerCase()
    // Normalize ໍ + optional tone + າ  -> optional tone + ຳ  (e.g. ນໍ້າ -> ນ້ຳ, ຄໍາ -> ຄຳ)
    .replace(/ໍ([່້໊໋]?)າ/g, '$1ຳ')
    // Normalize ຫລ -> ຫຼ (e.g. ຫລວງ -> ຫຼວງ)
    .replace(/ຫລ/g, 'ຫຼ')
    // Normalize ຫນ -> ໜ, ຫມ -> ໝ
    .replace(/ຫນ/g, 'ໜ')
    .replace(/ຫມ/g, 'ໝ')
    // Remove whitespace and common punctuation
    .replace(/[\s()\[\]{}\-_.,:/\\|]+/g, '');
}

/**
 * Tone-stripped Lao key for forgiving fallback matching when users omit tone marks (e.g. ຫວຍຊາຍ -> ຫ້ວຍຊາຍ).
 */
export function normalizeLaoLooseKey(raw: string): string {
  return normalizeLaoKey(raw).replace(/[່້໊໋]/g, '');
}

const VILLAGE_PREFIX_RE =
  /^(?:ສາຂາຂົນສົ່ງ|ສາຂາ|ສຂ\.|ບ້ານ|ບ\.|สาขาขนส่ง|สาขา|บ้าน|บ\.)[\s:.\-]*/iu;

const DISTRICT_PREFIX_RE =
  /^(?:ເມືອງ|ມ\.|เมือง|อำเภอ|อ\.)[\s:.\-]*/iu;

const PROVINCE_PREFIX_RE =
  /^(?:ແຂວງ|ຂ\.|แขวง|จังหวัด|จ\.)[\s:.\-]*/iu;

/**
 * Strip leading village/branch prefixes like "ສາຂາ", "ບ້ານ", "ບ.", "สาขา", "บ้าน".
 * Example: "ສາຂາຫ້ວຍຊາຍເໜືອ(ຂ້າງໂຮງໝໍແຂວງ)" -> "ຫ້ວຍຊາຍເໜືອ(ຂ້າງໂຮງໝໍແຂວງ)"
 */
export function stripVillagePrefix(raw: string): string {
  const original = String(raw || '').replace(/\s+/g, ' ').trim();
  if (!original) return '';

  let current = original;
  for (let i = 0; i < 3; i++) {
    const next = current.replace(VILLAGE_PREFIX_RE, '').trim();
    if (next === current || next.length < 2) break;
    current = next;
  }
  return current.length >= 2 ? current : original;
}

/**
 * Clean a village/branch string for storing or matching against the reusable branch directory:
 * - Strips leading prefixes (ສາຂາ, ບ້ານ, ບ., ...)
 * - Strips trailing parenthetical landmarks (e.g. "ຫ້ວຍຊາຍເໜືອ(ຂ້າງໂຮງໝໍແຂວງ)" -> "ຫ້ວຍຊາຍເໜືອ")
 *   when the base name before "(" is at least 2 characters.
 */
export function cleanVillageForDirectory(raw: string): string {
  const stripped = stripVillagePrefix(raw);
  if (!stripped) return '';
  const withoutParens = stripped.replace(/\s*\([^)]*\)\s*/g, ' ').replace(/\s+/g, ' ').trim();
  return withoutParens.length >= 2 ? withoutParens : stripped;
}

/**
 * Strip leading district prefixes like "ເມືອງ", "ມ.", "เมือง", "อ.".
 * Example: "ເມືອງຫ້ວຍຊາຍ" -> "ຫ້ວຍຊາຍ", while keeping "ຫົວເມືອງ" intact!
 */
export function stripDistrictPrefix(raw: string): string {
  const original = String(raw || '').replace(/\s+/g, ' ').trim();
  if (!original) return '';

  let current = original;
  for (let i = 0; i < 2; i++) {
    const next = current.replace(DISTRICT_PREFIX_RE, '').trim();
    if (next === current || next.length < 2) break;
    current = next;
  }
  return current.length >= 2 ? current : original;
}

const PROVINCE_ALIASES: Record<string, string> = {
  [normalizeLaoKey('ນະຄອນຫຼວງວຽງຈັນ')]: 'ນະຄອນຫຼວງວຽງຈັນ',
  [normalizeLaoKey('ນະຄອນຫຼວງ')]: 'ນະຄອນຫຼວງວຽງຈັນ',
  [normalizeLaoKey('ນວ')]: 'ນະຄອນຫຼວງວຽງຈັນ',
  [normalizeLaoKey('ນະຄອນຫຼວງວຽງຈັນ (ນວ)')]: 'ນະຄອນຫຼວງວຽງຈັນ',
  [normalizeLaoKey('ວຽງຈັນ (ແຂວງ)')]: 'ວຽງຈັນ',
  [normalizeLaoKey('ແຂວງວຽງຈັນ')]: 'ວຽງຈັນ',
  [normalizeLaoKey('ວຽງຈັນ')]: 'ວຽງຈັນ',
  [normalizeLaoKey('ຫຼວງນ້ຳທາ')]: 'ຫຼວງນ້ຳທາ',
  [normalizeLaoKey('ຫຼວງພະບາງ')]: 'ຫຼວງພະບາງ',
  [normalizeLaoKey('ຫຼວງພຣະບາງ')]: 'ຫຼວງພະບາງ',
  [normalizeLaoKey('ຈຳປາສັກ')]: 'ຈຳປາສັກ',
  [normalizeLaoKey('ຄຳມ່ວນ')]: 'ຄຳມ່ວນ',
  [normalizeLaoKey('ບໍລິຄຳໄຊ')]: 'ບໍລິຄຳໄຊ',
  [normalizeLaoKey('ສະຫວັນນະເຂດ')]: 'ສະຫວັນນະເຂດ',
  [normalizeLaoKey('ສະຫວັນ')]: 'ສະຫວັນນະເຂດ',
  [normalizeLaoKey('ຜົ້ງສາລີ')]: 'ຜົ້ງສາລີ',
  [normalizeLaoKey('ພົງສາລີ')]: 'ຜົ້ງສາລີ',
  [normalizeLaoKey('ອຸດົມໄຊ')]: 'ອຸດົມໄຊ',
  [normalizeLaoKey('ບໍ່ແກ້ວ')]: 'ບໍ່ແກ້ວ',
  [normalizeLaoKey('ຫົວພັນ')]: 'ຫົວພັນ',
  [normalizeLaoKey('ໄຊຍະບູລີ')]: 'ໄຊຍະບູລີ',
  [normalizeLaoKey('ຊຽງຂວາງ')]: 'ຊຽງຂວາງ',
  [normalizeLaoKey('ສາລະວັນ')]: 'ສາລະວັນ',
  [normalizeLaoKey('ເຊກອງ')]: 'ເຊກອງ',
  [normalizeLaoKey('ອັດຕະປື')]: 'ອັດຕະປື',
  [normalizeLaoKey('ໄຊສົມບູນ')]: 'ໄຊສົມບູນ',
};

/**
 * Strip leading province prefixes like "ແຂວງ", "ຂ.", and normalize to one of the 18 standard Laos province names.
 */
export function stripProvincePrefix(raw: string): string {
  const original = String(raw || '').replace(/\s+/g, ' ').trim();
  if (!original) return '';

  const exactAlias = PROVINCE_ALIASES[normalizeLaoKey(original)];
  if (exactAlias) return exactAlias;

  const stripped = original.replace(PROVINCE_PREFIX_RE, '').trim();
  const strippedAlias = PROVINCE_ALIASES[normalizeLaoKey(stripped)];
  if (strippedAlias) return strippedAlias;

  const looseStripped = normalizeLaoLooseKey(stripped);
  for (const prov of LAO_STANDARD_PROVINCES) {
    if (normalizeLaoLooseKey(prov) === looseStripped) return prov;
  }

  return stripped.length >= 2 ? stripped : original;
}

/**
 * Clean all 3 address fields at once (village, district, province).
 */
export function cleanLaoAddressFields(input: {
  village?: string | null;
  district?: string | null;
  province?: string | null;
}): { village: string; district: string; province: string } {
  return {
    village: stripVillagePrefix(input.village || ''),
    district: stripDistrictPrefix(input.district || ''),
    province: stripProvincePrefix(input.province || ''),
  };
}

/**
 * Build frequency-ranked unique address entries learned from a shop's own historical orders.
 */
export function buildHistoricalAddressEntries(
  orders: ReadonlyArray<{
    village?: string | null;
    district?: string | null;
    province?: string | null;
  }>
): HistoricalAddressEntry[] {
  const map = new Map<string, HistoricalAddressEntry>();

  for (const order of orders) {
    const village = stripVillagePrefix(order.village || '');
    const district = stripDistrictPrefix(order.district || '');
    const province = stripProvincePrefix(order.province || '');
    if (!village || village.length < 2 || !district || !province) continue;
    // Only index known Laos provinces so noisy/corrupt rows don't pollute suggestions
    if (!LAO_STANDARD_PROVINCES.includes(province)) continue;

    const key = `${normalizeLaoKey(village)}|${normalizeLaoKey(district)}|${province}`;
    const existing = map.get(key);
    if (existing) {
      existing.count += 1;
    } else {
      map.set(key, { village, district, province, count: 1 });
    }
  }

  return Array.from(map.values()).sort((a, b) => b.count - a.count);
}

interface FlatDistrict {
  district: string;
  province: string;
  key: string;
  looseKey: string;
  coreKey: string; // e.g., without leading ນະຄອນ or parenthetical
  coreLooseKey: string;
}

const ALL_DISTRICTS: readonly FlatDistrict[] = (() => {
  const list: FlatDistrict[] = [];
  for (const province of LAO_STANDARD_PROVINCES) {
    const districts = LAO_DISTRICTS_BY_PROVINCE[province] || [];
    for (const district of districts) {
      const core = district
        .replace(/^ນະຄອນ/u, '')
        .replace(/\(.*?\)/g, '')
        .trim();
      list.push({
        district,
        province,
        key: normalizeLaoKey(district),
        looseKey: normalizeLaoLooseKey(district),
        coreKey: normalizeLaoKey(core || district),
        coreLooseKey: normalizeLaoLooseKey(core || district),
      });
    }
  }
  return list;
})();

/**
 * Suggest closest matching Laos districts for the district input.
 * If `currentProvince` is provided, districts inside that province are boosted first (and shown even when input is empty!).
 */
export function suggestDistricts(
  input: string,
  currentProvince?: string,
  limit = 6
): LaoDistrictSuggestion[] {
  const cleaned = stripDistrictPrefix(input);
  const normProvince = currentProvince ? stripProvincePrefix(currentProvince) : '';
  const qKey = normalizeLaoKey(cleaned);
  const qLoose = normalizeLaoLooseKey(cleaned);

  if (!qKey) {
    if (!normProvince) return [];
    const provDistricts = LAO_DISTRICTS_BY_PROVINCE[normProvince] || [];
    return provDistricts.slice(0, limit).map((district, idx) => ({
      district,
      province: normProvince,
      score: 100 - idx,
    }));
  }

  const scored: LaoDistrictSuggestion[] = [];

  for (const item of ALL_DISTRICTS) {
    let score = 0;
    if (item.key === qKey || item.coreKey === qKey) {
      score = 120;
    } else if (item.key.startsWith(qKey) || item.coreKey.startsWith(qKey)) {
      score = 95;
    } else if (item.key.includes(qKey) || (qKey.length >= 3 && qKey.includes(item.coreKey) && item.coreKey.length >= 3)) {
      score = 72;
    } else if (item.looseKey === qLoose || item.coreLooseKey === qLoose) {
      score = 105;
    } else if (item.looseKey.startsWith(qLoose) || item.coreLooseKey.startsWith(qLoose)) {
      score = 80;
    } else if (qLoose.length >= 2 && item.looseKey.includes(qLoose)) {
      score = 55;
    }

    if (score > 0) {
      if (normProvince && item.province === normProvince) {
        score += 25;
      }
      scored.push({ district: item.district, province: item.province, score });
    }
  }

  scored.sort((a, b) => b.score - a.score || a.district.length - b.district.length);
  return scored.slice(0, limit);
}

/**
 * Infer the closest canonical district + province from a district input string.
 * Example: "ເມືອງຫ້ວຍຊາຍ" -> { district: "ຫ້ວຍຊາຍ", province: "ບໍ່ແກ້ວ" }
 */
export function inferProvinceFromDistrict(
  districtInput: string,
  currentProvince?: string
): { district: string; province: string } | null {
  const cleaned = stripDistrictPrefix(districtInput);
  if (cleaned.length < 2) return null;

  const matches = suggestDistricts(cleaned, currentProvince, 4);
  if (matches.length === 0) return null;

  const top = matches[0];
  // Require a strong match (exact, loose-exact, or unambiguous prefix)
  if (top.score >= 105) {
    return { district: top.district, province: top.province };
  }
  if (top.score >= 95 && (matches.length === 1 || matches[1].score < top.score)) {
    return { district: top.district, province: top.province };
  }
  return null;
}

/**
 * Check whether an address's village/branch is already known in either:
 *  - Built-in LAO_TRANSPORT_BRANCHES (or its aliases)
 *  - Official LAO_DISTRICTS_BY_PROVINCE
 *  - Verified custom branches saved in Supabase (`lao_transport_branches`)
 */
export function isKnownLaoBranch(
  input: {
    village?: string | null;
    district?: string | null;
    province?: string | null;
  },
  customBranches?: readonly CustomLaoBranch[]
): boolean {
  const baseVillage = cleanVillageForDirectory(input.village || '');
  const district = stripDistrictPrefix(input.district || '');
  const province = stripProvincePrefix(input.province || '');
  if (!baseVillage || !district || !province) return true;

  const vKey = normalizeLaoKey(baseVillage);
  const vLoose = normalizeLaoLooseKey(baseVillage);
  const pKey = normalizeLaoKey(province);

  // 1. Check verified custom branches saved in DB
  if (customBranches && customBranches.length > 0) {
    for (const cb of customBranches) {
      const cbProv = normalizeLaoKey(stripProvincePrefix(cb.province));
      if (cbProv !== pKey) continue;
      const cbKey = normalizeLaoKey(cleanVillageForDirectory(cb.village));
      const cbLoose = normalizeLaoLooseKey(cleanVillageForDirectory(cb.village));
      if (cbKey === vKey || cbLoose === vLoose) return true;
    }
  }

  // 2. Check built-in curated Laos transport branches + aliases
  for (const b of LAO_TRANSPORT_BRANCHES) {
    if (normalizeLaoKey(b.province) !== pKey) continue;
    if (normalizeLaoKey(b.village) === vKey || normalizeLaoLooseKey(b.village) === vLoose) {
      return true;
    }
    if (b.aliases) {
      for (const alias of b.aliases) {
        if (normalizeLaoKey(alias) === vKey || normalizeLaoLooseKey(alias) === vLoose) {
          return true;
        }
      }
    }
  }

  // 3. Check official district names of that province (if customer entered district name as branch)
  const provDistricts = LAO_DISTRICTS_BY_PROVINCE[province] || [];
  for (const d of provDistricts) {
    const core = d.replace(/^ນະຄອນ/u, '').replace(/\(.*?\)/g, '').trim();
    if (
      normalizeLaoKey(d) === vKey ||
      normalizeLaoLooseKey(d) === vLoose ||
      normalizeLaoKey(core) === vKey ||
      normalizeLaoLooseKey(core) === vLoose
    ) {
      return true;
    }
  }

  return false;
}

/**
 * Returns true ONLY when an order has a complete address (village + district + province)
 * AND that village/branch is NOT yet in the built-in or saved custom branch directory.
 */
export function isNewLaoAddress(
  input: {
    village?: string | null;
    district?: string | null;
    province?: string | null;
  },
  customBranches?: readonly CustomLaoBranch[]
): boolean {
  const baseVillage = cleanVillageForDirectory(input.village || '');
  const district = stripDistrictPrefix(input.district || '');
  const province = stripProvincePrefix(input.province || '');
  if (baseVillage.length < 2 || district.length < 2 || province.length < 2) {
    return false;
  }
  return !isKnownLaoBranch({ village: baseVillage, district, province }, customBranches);
}

/**
 * Suggest closest matching Laos transport branches / villages / districts as the user types in the Village/Branch field.
 * Combines:
 *   1. Verified custom branches saved in DB (`customBranches`)
 *   2. Shop historical addresses (if provided)
 *   3. Curated Laos transport branches (140+ branches nationwide)
 *   4. Official Laos districts (148 districts across 18 provinces)
 */
export function suggestFromVillageInput(
  input: string,
  options?: {
    currentProvince?: string;
    customBranches?: readonly CustomLaoBranch[];
    history?: readonly HistoricalAddressEntry[];
    limit?: number;
  }
): LaoAddressSuggestion[] {
  const limit = options?.limit ?? 5;
  const cleaned = stripVillagePrefix(input);
  const qKey = normalizeLaoKey(cleaned);
  const qLoose = normalizeLaoLooseKey(cleaned);
  const normProvince = options?.currentProvince ? stripProvincePrefix(options.currentProvince) : '';

  if (qKey.length < 2) {
    // When empty (or 1 char) and verified custom branches exist, show top recently learned branches
    if (!qKey && options?.customBranches && options.customBranches.length > 0) {
      const results: LaoAddressSuggestion[] = [];
      const seen = new Set<string>();
      for (const cb of options.customBranches) {
        const cbVillage = cleanVillageForDirectory(cb.village);
        const cbDistrict = stripDistrictPrefix(cb.district);
        const cbProvince = stripProvincePrefix(cb.province);
        if (!cbVillage || !cbDistrict || !cbProvince) continue;
        if (normProvince && cbProvince !== normProvince) continue;
        const k = `${normalizeLaoKey(cbVillage)}|${normalizeLaoKey(cbDistrict)}|${cbProvince}`;
        if (seen.has(k)) continue;
        seen.add(k);
        results.push({
          village: cbVillage,
          district: cbDistrict,
          province: cbProvince,
          source: 'custom',
          score: 100 - results.length,
        });
        if (results.length >= limit) break;
      }
      return results;
    }
    return [];
  }

  const dedup = new Map<string, LaoAddressSuggestion>();

  const pushCandidate = (cand: LaoAddressSuggestion) => {
    const key = `${normalizeLaoKey(cand.village)}|${normalizeLaoKey(cand.district)}|${cand.province}`;
    const existing = dedup.get(key);
    if (!existing || cand.score > existing.score) {
      dedup.set(key, cand);
    }
  };

  const scoreMatch = (target: string): number => {
    const tKey = normalizeLaoKey(target);
    const tLoose = normalizeLaoLooseKey(target);
    if (!tKey) return 0;
    if (tKey === qKey) return 130;
    if (tKey.startsWith(qKey)) return 105;
    if (qKey.startsWith(tKey) && tKey.length >= 3) return 96;
    if (tKey.includes(qKey)) return 82;
    if (qKey.includes(tKey) && tKey.length >= 4) return 76;
    if (tLoose === qLoose) return 115;
    if (tLoose.startsWith(qLoose)) return 90;
    if (qLoose.startsWith(tLoose) && tLoose.length >= 3) return 84;
    if (tLoose.includes(qLoose)) return 68;
    if (qLoose.includes(tLoose) && tLoose.length >= 4) return 64;
    return 0;
  };

  // 1. Verified custom branches saved in DB (highest priority!)
  if (options?.customBranches && options.customBranches.length > 0) {
    for (const cb of options.customBranches) {
      const cbVillage = cleanVillageForDirectory(cb.village);
      const cbDistrict = stripDistrictPrefix(cb.district);
      const cbProvince = stripProvincePrefix(cb.province);
      if (!cbVillage || !cbDistrict || !cbProvince) continue;
      let s = scoreMatch(cbVillage);
      if (s === 0) continue;
      s += 12; // Verified DB branch boost
      if (normProvince && cbProvince === normProvince) s += 15;
      pushCandidate({
        village: cbVillage,
        district: cbDistrict,
        province: cbProvince,
        source: 'custom',
        score: s,
      });
    }
  }

  // 2. Shop historical orders (learned branches!)
  if (options?.history && options.history.length > 0) {
    for (const h of options.history) {
      let s = scoreMatch(h.village);
      if (s === 0) continue;
      // Modest frequency boost for real shop history
      s += Math.min(18, Math.log2(h.count + 1) * 5);
      if (normProvince && h.province === normProvince) s += 15;
      pushCandidate({
        village: h.village,
        district: h.district,
        province: h.province,
        source: 'history',
        score: s,
        count: h.count,
      });
    }
  }

  // 3. Curated nationwide Laos transport branches
  for (const b of LAO_TRANSPORT_BRANCHES) {
    let best = scoreMatch(b.village);
    if (b.aliases) {
      for (const alias of b.aliases) {
        const aScore = scoreMatch(alias);
        if (aScore > best) best = aScore - 4;
      }
    }
    if (best <= 0) continue;
    if (normProvince && b.province === normProvince) best += 15;
    pushCandidate({
      village: b.village,
      district: b.district,
      province: b.province,
      source: 'branch',
      score: best,
    });
  }

  // 4. Official Laos districts (helps when customer types district-based branch like "ຫ້ວຍຊາຍເໜືອ(ຂ້າງໂຮງໝໍແຂວງ)")
  for (const d of ALL_DISTRICTS) {
    const core = d.district.replace(/^ນະຄອນ/u, '').replace(/\(.*?\)/g, '').trim();
    const s1 = scoreMatch(d.district);
    const s2 = core && core !== d.district ? scoreMatch(core) : 0;
    let best = Math.max(s1, s2);
    if (best <= 0) continue;
    // Slight preference to branch/history entries over generic district entries
    best -= 10;
    if (normProvince && d.province === normProvince) best += 15;
    pushCandidate({
      village: core || d.district,
      district: d.district,
      province: d.province,
      source: 'district',
      score: best,
    });
  }

  return Array.from(dedup.values())
    .sort((a, b) => b.score - a.score || (b.count || 0) - (a.count || 0))
    .slice(0, limit);
}

/**
 * Automatically infer the closest matching District + Province from a Village/Branch input string.
 * Example:
 *  - "ສາຂາຫ້ວຍຊາຍເໜືອ(ຂ້າງໂຮງໝໍແຂວງ)" -> { district: "ຫ້ວຍຊາຍ", province: "ບໍ່ແກ້ວ" }
 *  - "ບ້ານ ດົງໂດກ" -> { district: "ໄຊທານີ", province: "ນະຄອນຫຼວງວຽງຈັນ" }
 */
export function inferDistrictAndProvinceFromVillage(
  villageInput: string,
  options?: {
    currentProvince?: string;
    customBranches?: readonly CustomLaoBranch[];
    history?: readonly HistoricalAddressEntry[];
  }
): { district: string; province: string; matchedVillage: string; source: 'custom' | 'history' | 'branch' | 'district' } | null {
  const cleaned = stripVillagePrefix(villageInput);
  if (cleaned.length < 2) return null;

  const suggestions = suggestFromVillageInput(cleaned, {
    currentProvince: options?.currentProvince,
    customBranches: options?.customBranches,
    history: options?.history,
    limit: 3,
  });

  if (suggestions.length === 0) return null;

  const top = suggestions[0];
  // Require high confidence (>= 74) so we don't accidentally auto-fill wrong district for unrelated short strings
  if (top.score >= 74) {
    return {
      district: top.district,
      province: top.province,
      matchedVillage: top.village,
      source: top.source,
    };
  }
  return null;
}
