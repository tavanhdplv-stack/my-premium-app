// app/lib/notifyUtils.ts
// Multi-round customer pickup notification helper

export const DEFAULT_NOTIFY_TEMPLATES = [
  'ສະບາຍດີ {customer_name}, ສິນຄ້າທີ່ສັ່ງມາມາຮອດແລ້ວເດີ້! ກະລຸນາເຂົ້າມາຮັບສິນຄ້າດ້ວຍເດີ້ 📦',
  'ສະບາຍດີ {customer_name}, (ແຈ້ງເຕືອນຄັ້ງທີ 2) ສິນຄ້າຂອງທ່ານຍັງລໍຖ້າການມາຮັບຢູ່ນະເດີ້ ຍອດຄ້າງຊຳລະ: {remaining_balance}. ຢ່າລືມເຂົ້າມາຮັບເຄື່ອງເດີ້ ຂອບໃຈຫຼາຍໆ 🙏',
  'ສະບາຍດີ {customer_name}, (ແຈ້ງເຕືອນຄັ້ງສຸດທ້າຍ ⚠️) ສິນຄ້າຂອງທ່ານມາຮອດຮ້ານຫຼາຍມື້ແລ້ວເດີ້ ລາຍການ: {order_items} | ຍອດຄ້າງ: {remaining_balance}. ກະລຸນາຕິດຕໍ່ຮັບເຄື່ອງດ່ວນເດີ້ 📦',
  'ສະບາຍດີ {customer_name}, (ແຈ້ງເຕືອນດ່ວນ ⚠️) ສິນຄ້າຂອງທ່ານຄ້າງຢູ່ຮ້ານ {shop_name} ເປັນເວລາດົນແລ້ວ ຍອດຄ້າງ: {remaining_balance}. ກະລຸນາຕິດຕໍ່ຮ້ານດ່ວນເດີ້ 🙏',
  'ສະບາຍດີ {customer_name}, (ແຈ້ງເຕືອນຄັ້ງທີ 5 ⚠️) ກະລຸນາຕິດຕໍ່ຮັບສິນຄ້າ ຫຼື ຕິດຕໍ່ຮ້ານ {shop_name} ໂດຍດ່ວນເດີ້ ຂອບໃຈເດີ້ 📦',
];

export function getOrderNotifyCount(notes?: string | null, status?: string | null): number {
  // Only an order currently in 'ແຈ້ງລູກຄ້າແລ້ວ' holds active notify rounds;
  // changing back to 'ສົ່ງບິນແລ້ວ' (or any other status) restarts from round 1.
  if (status && status !== 'ແຈ້ງລູກຄ້າແລ້ວ') {
    return 0;
  }
  if (notes && typeof notes === 'string') {
    const match = notes.match(/\[NOTIFY:(\d+)\]/);
    if (match) return parseInt(match[1], 10) || 0;
  }
  if (status === 'ແຈ້ງລູກຄ້າແລ້ວ') {
    return 1;
  }
  return 0;
}

export function setOrderNotifyCountInNotes(currentNotes: string = '', count: number): string {
  let cleaned = (currentNotes || '').replace(/\[NOTIFY:\d+\]/g, '').trim();
  if (count > 0) {
    cleaned = cleaned ? `${cleaned} [NOTIFY:${count}]` : `[NOTIFY:${count}]`;
  }
  return cleaned;
}

/**
 * Clears `[NOTIFY:N]` when moving away from `'ແຈ້ງລູກຄ້າແລ້ວ'`
 * AND clears `[ARRIVED_NOTIFY:N]` when moving away from arrived status (`'ເຄື່ອງມາຮອດແລ້ວ'`),
 * so switching status away and back cleanly restarts notification rounds from 1.
 */
export function resetNotifyTagForStatus(
  notes: string | null | undefined,
  newStatus: string
): string | null | undefined {
  if (!notes || typeof notes !== 'string') return notes;
  let next = notes;
  const trimmedStatus = (newStatus || '').trim();
  const isArrivedStatus =
    trimmedStatus === 'ເຄື່ອງມາຮອດແລ້ວ' ||
    trimmedStatus === 'ຂອງມາຮອດແລ້ວ' ||
    trimmedStatus === 'ของมาถึงแล้ว';

  if (trimmedStatus !== 'ແຈ້ງລູກຄ້າແລ້ວ' && /\[NOTIFY:\d+\]/.test(next)) {
    next = setOrderNotifyCountInNotes(next, 0);
  }
  if (!isArrivedStatus && /\[ARRIVED_NOTIFY:\d+\]/.test(next)) {
    next = setArrivedNotifyCountInNotes(next, 0);
  }
  return next;
}

export function formatNotifyMessage(
  template: string,
  order: any,
  options?: { shopName?: string; remaining?: number; shopPhone?: string }
): string {
  const shop = options?.shopName || (typeof window !== 'undefined' ? localStorage.getItem('shopName') : '') || 'ຮ້ານ ນໍ້າຝົນ';
  const shopPhone = options?.shopPhone || (typeof window !== 'undefined' ? localStorage.getItem('shopPhone') : '') || '';
  const customerName = (order.customer_name || 'ລູກຄ້າ').replace(/^[^:]*:\s*/, '');
  
  let balance = options?.remaining;
  if (balance === undefined) {
    const total = (order.items || []).reduce((s: number, i: any) => s + (Number(i.price || 0) * Number(i.qty || 1)), 0);
    balance = Math.max(0, total - (order.deposit || 0));
  }
  const formattedBalance = balance > 0 ? balance.toLocaleString() + ' ₭' : '0 ₭';
  
  const itemsSummary = (order.items || [])
    .map((it: any) => (it.name ? `${it.name}${it.qty > 1 ? ' (x' + it.qty + ')' : ''}` : ''))
    .filter(Boolean)
    .join(', ') || 'ສິນຄ້າ';
    
  const orderIdStr = order.id ? '#' + String(order.id).slice(-4) : '';

  return (template || DEFAULT_NOTIFY_TEMPLATES[0])
    .replace(/{customer_name}/g, customerName)
    .replace(/{shop_name}/g, shop)
    .replace(/{shop_phone}/g, shopPhone)
    .replace(/{remaining_balance}/g, formattedBalance)
    .replace(/{order_items}/g, itemsSummary)
    .replace(/{order_id}/g, orderIdStr);
}

// ── Arrived Order Quick Notify (Multi-Step Editable Templates) ──────────────

export const DEFAULT_ARRIVED_NOTIFY_TEMPLATES: string[] = [
  [
    'ສິນຄ້າມາຮອດແລ້ວເຈົ້າ 💗📦',
    '-----------------------------',
    '📦ລາຍການສິນຄ້າ',
    '{items_list}',
    '-----------------------------',
    '{payment_summary}',
    '-----------------------------',
    '🔗 ລິ້ງຕື່ມ/ແກ້ໄຂທີ່ຢູ່ຈັດສົ່ງ & ຕິດຕາມສິນຄ້າ:',
    '{shipping_link}',
  ].join('\n'),
  [
    'ສະບາຍດີ {customer_name}, (ແຈ້ງເຕືອນຄັ້ງທີ 2) 📦',
    'ສິນຄ້າຂອງທ່ານມາຮອດແລ້ວເດີ້ ຍອດຄ້າງຈ່າຍ: {remaining_balance}',
    'ກະລຸນາກົດຕື່ມ/ແກ້ໄຂທີ່ຢູ່ຈັດສົ່ງ ແລະ ຕິດຕາມສິນຄ້າທີ່ລິ້ງນີ້ເດີ້:',
    '{shipping_link}',
  ].join('\n'),
  [
    'ສະບາຍດີ {customer_name}, (ແຈ້ງເຕືອນຄັ້ງທີ 3 ⚠️)',
    'ສິນຄ້າ ({order_items}) ມາຮອດຮ້ານຫຼາຍມື້ແລ້ວເດີ້ ຍອດຄ້າງຈ່າຍ: {remaining_balance}',
    'ກະລຸນາຕື່ມທີ່ຢູ່ຈັດສົ່ງ ຫຼື ຕິດຕໍ່ຮ້ານ {shop_name} ດ່ວນເດີ້ 🙏',
    '{shipping_link}',
  ].join('\n'),
];

export const ARRIVED_NOTIFY_STORAGE_PREFIX = 'arrivedNotifyTemplates';

function getArrivedStorageKey(shopSlug?: string): string {
  const clean = String(shopSlug || 'namfon').trim().toLowerCase() || 'namfon';
  return `${ARRIVED_NOTIFY_STORAGE_PREFIX}_${clean}`;
}

export function normalizeArrivedNotifyTemplates(input?: unknown): string[] {
  if (!Array.isArray(input) || input.length === 0) {
    return [...DEFAULT_ARRIVED_NOTIFY_TEMPLATES];
  }
  const cleaned = input
    .map((item) => (typeof item === 'string' ? item : ''))
    .slice(0, 10);
  if (cleaned.length === 0 || cleaned.every((s) => !s.trim())) {
    return [...DEFAULT_ARRIVED_NOTIFY_TEMPLATES];
  }
  return cleaned;
}

export function getStoredArrivedNotifyTemplates(shopSlug?: string): string[] {
  if (typeof window === 'undefined') return [...DEFAULT_ARRIVED_NOTIFY_TEMPLATES];
  try {
    const raw =
      localStorage.getItem(getArrivedStorageKey(shopSlug)) ||
      localStorage.getItem(ARRIVED_NOTIFY_STORAGE_PREFIX);
    if (!raw) return [...DEFAULT_ARRIVED_NOTIFY_TEMPLATES];
    return normalizeArrivedNotifyTemplates(JSON.parse(raw));
  } catch {
    return [...DEFAULT_ARRIVED_NOTIFY_TEMPLATES];
  }
}

export function saveStoredArrivedNotifyTemplates(templates: string[], shopSlug?: string): void {
  if (typeof window === 'undefined') return;
  try {
    const normalized = normalizeArrivedNotifyTemplates(templates);
    const json = JSON.stringify(normalized);
    localStorage.setItem(getArrivedStorageKey(shopSlug), json);
    localStorage.setItem(ARRIVED_NOTIFY_STORAGE_PREFIX, json);
  } catch {
    // ignore storage errors
  }
}

export function getArrivedNotifyCount(notes?: string | null): number {
  if (!notes || typeof notes !== 'string') return 0;
  const match = notes.match(/\[ARRIVED_NOTIFY:(\d+)\]/);
  return match ? Math.max(0, parseInt(match[1], 10) || 0) : 0;
}

export function setArrivedNotifyCountInNotes(
  currentNotes: string | null | undefined,
  count: number
): string {
  const cleaned = String(currentNotes || '')
    .replace(/\s*\[ARRIVED_NOTIFY:\d+\]/g, '')
    .trim();
  const safeCount = Math.max(0, Math.round(Number(count) || 0));
  if (safeCount <= 0) return cleaned;
  return cleaned ? `${cleaned} [ARRIVED_NOTIFY:${safeCount}]` : `[ARRIVED_NOTIFY:${safeCount}]`;
}

export function formatArrivedNotifyMessage(
  template: string,
  order: any,
  options?: {
    shopName?: string;
    shopPhone?: string;
    remaining?: number;
    discountLabel?: string;
    discountAmount?: number;
    shippingLink?: string;
  }
): string {
  const shop =
    options?.shopName ||
    (typeof window !== 'undefined' ? localStorage.getItem('shopName') : '') ||
    'ຮ້ານ ນໍ້າຝົນ';
  const shopPhone =
    options?.shopPhone ||
    (typeof window !== 'undefined' ? localStorage.getItem('shopPhone') : '') ||
    '';
  const customerName = (order?.customer_name || 'ລູກຄ້າ').replace(/^[^:]*:\s*/, '');
  const activeItems = (Array.isArray(order?.items) ? order.items : []).filter(
    (it: any) => it && it.status !== 'ຍົກເລີກອໍເດີ'
  );

  const itemsList =
    activeItems
      .map((item: any, idx: number) => {
        const qty = Math.max(1, Number(item.qty) || 1);
        const unitPrice = Math.max(0, Number(item.price) || 0);
        const lineTotal = unitPrice * qty;
        const descText = item.description?.trim() ? ` (${item.description.trim()})` : '';
        const qtyText = qty > 1 ? ` (x${qty})` : '';
        const priceText = unitPrice > 0 ? lineTotal.toLocaleString() : 'ລໍຖ້າລາຄາ';
        return `${idx + 1}.${item.name || 'ສິນຄ້າ'}${descText}${qtyText}:${priceText}`;
      })
      .join('\n') || '1.ສິນຄ້າ';

  const itemsSummary =
    activeItems
      .map((it: any) => (it.name ? `${it.name}${Number(it.qty) > 1 ? ` (x${it.qty})` : ''}` : ''))
      .filter(Boolean)
      .join(', ') || 'ສິນຄ້າ';

  const subtotal = activeItems.reduce(
    (s: number, i: any) => s + Math.max(0, Number(i.price || 0)) * Math.max(1, Number(i.qty || 1)),
    0
  );
  const discountAmount = Math.max(0, Number(options?.discountAmount || 0));
  const deposit = Math.max(0, Number(order?.deposit || 0));
  const computedRemaining =
    options?.remaining !== undefined
      ? Math.max(0, Number(options.remaining) || 0)
      : Math.max(0, Math.max(0, subtotal - discountAmount) - deposit);

  const formattedBalance =
    computedRemaining > 0 ? `${computedRemaining.toLocaleString()} ₭` : '0 ₭';

  const paymentSummaryLines: string[] = [];
  if (discountAmount > 0) {
    paymentSummaryLines.push(
      `🎁${options?.discountLabel || 'ສ່ວນຫຼຸດ'}:-${discountAmount.toLocaleString()}`
    );
  }
  if (deposit > 0) {
    paymentSummaryLines.push(`💌ໂອນມັດຈຳແລ້ວ:${deposit.toLocaleString()}`);
  }
  paymentSummaryLines.push(
    computedRemaining > 0
      ? `⛔️ຄ້າງຈ່າຍ:${computedRemaining.toLocaleString()}`
      : '✅ຊຳລະຄົບແລ້ວ'
  );
  const paymentSummary = paymentSummaryLines.join('\n');

  const shippingLink = (options?.shippingLink || '').trim();
  const orderIdStr = order?.id ? `#${String(order.id).slice(-6).toUpperCase()}` : '';

  return (template || DEFAULT_ARRIVED_NOTIFY_TEMPLATES[0])
    .replace(/{customer_name}/g, customerName)
    .replace(/{shop_name}/g, shop)
    .replace(/{shop_phone}/g, shopPhone)
    .replace(/{remaining_balance}/g, formattedBalance)
    .replace(/{order_items}/g, itemsSummary)
    .replace(/{items_list}/g, itemsList)
    .replace(/{payment_summary}/g, paymentSummary)
    .replace(/{shipping_link}/g, shippingLink)
    .replace(/{order_id}/g, orderIdStr)
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}
