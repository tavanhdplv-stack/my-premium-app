// app/lib/periodRange.ts
// Shared period range helper (Today / Week / Month / All / Custom) with offset navigation

export type PeriodType = 'today' | 'week' | 'month' | 'all' | 'custom';

const LAO_DAYS_SHORT = ['ອາທິດ', 'ຈັນ', 'ອັງຄານ', 'ພຸດ', 'ພະຫັດ', 'ສຸກ', 'ເສົາ'];
const LAO_MONTHS = [
  'ມັງກອນ', 'ກຸມພາ', 'ມີນາ', 'ເມສາ', 'ພຶດສະພາ', 'ມິຖຸນາ',
  'ກໍລະກົດ', 'ສິງຫາ', 'ກັນຍາ', 'ຕຸລາ', 'ພະຈິກ', 'ທັນວາ',
];

export function getLocalDateString(d: Date = new Date()): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export interface PeriodRange {
  start: Date;
  end: Date;
  label: string;
  isAll: boolean;
}

export function computePeriodRange(
  periodType: PeriodType,
  offset: number,
  customStart?: string,
  customEnd?: string
): PeriodRange {
  const now = new Date();

  if (periodType === 'today') {
    const target = new Date(now.getFullYear(), now.getMonth(), now.getDate() + offset);
    const start = new Date(target.getFullYear(), target.getMonth(), target.getDate(), 0, 0, 0, 0);
    const end = new Date(target.getFullYear(), target.getMonth(), target.getDate(), 23, 59, 59, 999);
    const d = String(target.getDate()).padStart(2, '0');
    const m = String(target.getMonth() + 1).padStart(2, '0');
    const dateFormatted = `${d}/${m}/${target.getFullYear()}`;

    let label: string;
    if (offset === 0) label = `ມື້ນີ້ (${dateFormatted})`;
    else if (offset === -1) label = `ມື້ວານ (${dateFormatted})`;
    else if (offset === 1) label = `ມື້ອື່ນ (${dateFormatted})`;
    else label = `${LAO_DAYS_SHORT[target.getDay()] || ''} (${dateFormatted})`;

    return { start, end, label, isAll: false };
  }

  if (periodType === 'week') {
    const distanceToMonday = (now.getDay() + 6) % 7; // Monday = 0
    const monday = new Date(now.getFullYear(), now.getMonth(), now.getDate() - distanceToMonday + offset * 7);
    const sunday = new Date(monday.getFullYear(), monday.getMonth(), monday.getDate() + 6);
    const start = new Date(monday.getFullYear(), monday.getMonth(), monday.getDate(), 0, 0, 0, 0);
    const end = new Date(sunday.getFullYear(), sunday.getMonth(), sunday.getDate(), 23, 59, 59, 999);
    const d1 = String(monday.getDate()).padStart(2, '0');
    const m1 = String(monday.getMonth() + 1).padStart(2, '0');
    const d2 = String(sunday.getDate()).padStart(2, '0');
    const m2 = String(sunday.getMonth() + 1).padStart(2, '0');
    const y = sunday.getFullYear();

    let label: string;
    if (offset === 0) label = `ອາທິດນີ້ (${d1}/${m1} - ${d2}/${m2}/${y})`;
    else if (offset === -1) label = `ອາທິດແລ້ວ (${d1}/${m1} - ${d2}/${m2}/${y})`;
    else label = `ອາທິດ (${d1}/${m1} - ${d2}/${m2}/${y})`;

    return { start, end, label, isAll: false };
  }

  if (periodType === 'month') {
    const targetMonth = new Date(now.getFullYear(), now.getMonth() + offset, 1);
    const start = new Date(targetMonth.getFullYear(), targetMonth.getMonth(), 1, 0, 0, 0, 0);
    const end = new Date(targetMonth.getFullYear(), targetMonth.getMonth() + 1, 0, 23, 59, 59, 999);
    const m = String(targetMonth.getMonth() + 1).padStart(2, '0');
    const y = targetMonth.getFullYear();

    let label: string;
    if (offset === 0) label = `ເດືອນນີ້ (${m}/${y})`;
    else if (offset === -1) label = `ເດືອນແລ້ວ (${m}/${y})`;
    else label = `${LAO_MONTHS[targetMonth.getMonth()] || ''} (${m}/${y})`;

    return { start, end, label, isAll: false };
  }

  if (periodType === 'all') {
    return {
      start: new Date(2000, 0, 1, 0, 0, 0, 0),
      end: new Date(2099, 11, 31, 23, 59, 59, 999),
      label: 'ທັງໝົດ (ທຸກຊ່ວງເວລາ)',
      isAll: true,
    };
  }

  // Custom range
  const sParts = (customStart || getLocalDateString()).split('-').map(Number);
  const eParts = (customEnd || getLocalDateString()).split('-').map(Number);
  let start = new Date(sParts[0], sParts[1] - 1, sParts[2], 0, 0, 0, 0);
  let end = new Date(eParts[0], eParts[1] - 1, eParts[2], 23, 59, 59, 999);
  if (start > end) {
    const tmpStart = new Date(end.getFullYear(), end.getMonth(), end.getDate(), 0, 0, 0, 0);
    const tmpEnd = new Date(start.getFullYear(), start.getMonth(), start.getDate(), 23, 59, 59, 999);
    start = tmpStart;
    end = tmpEnd;
  }
  const fmt = (d: Date) => `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}`;

  return {
    start,
    end,
    label: `ກຳນົດເອງ (${fmt(start)} - ${fmt(end)}/${end.getFullYear()})`,
    isAll: false,
  };
}
