// Shared order formatting helpers across OrderBills, OrderCod, and OrderList

export function cleanField(val?: string | null): string {
  if (!val) return '';
  const t = String(val).trim();
  if (!t || t === '-' || t === '—' || t === '--' || t === 'ບໍ່ມີ' || t === 'N/A' || t === 'null' || t === 'undefined') {
    return '';
  }
  return t;
}

export function normalizeTransport(raw?: string | null): string {
  const c = cleanField(raw);
  if (!c) return '';
  const u = c.toUpperCase();
  if (u.includes('ANOUSITH') || u.includes('ANS') || c.includes('ອານຸສິດ')) return 'ອານຸສິດ';
  if (u.includes('HAL') || u.includes('HOUNG') || c.includes('ຮຸ່ງອາລຸນ')) return 'ຮຸ່ງອາລຸນ';
  return c;
}

export function fmtKip(val: number): string {
  return Math.round(val || 0).toLocaleString('en-US');
}
