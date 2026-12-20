import type { Order } from '../components/order-list/orderListTypes';
import { CANCELLED_ORDER_STATUS, computeOrderNumbers, parseFlexibleDateToMs } from './companyFinance';

export interface CostLine {
  orderId: string;
  index: number;
  time: number;
  person: string;
  cost: number;
  sales: number;
  profit: number;
}

// A later entry must not move previously recorded costs into a new reset period.
export function orderCostLines(order: Order): CostLine[] {
  if (order.status === CANCELLED_ORDER_STATUS) return [];
  const numbers = computeOrderNumbers(order);
  const fallback = parseFlexibleDateToMs(order.cost_updated_at) ?? numbers.timestampMs;
  const person = order.ordered_by || 'ບໍ່ລະບຸ';
  const items = (order.items || []).map((item, index) => ({ item, index }))
    .filter(({ item }) => item && item.status !== CANCELLED_ORDER_STATUS);
  if (!items.some(({ item }) => Number(item.cost) > 0)) {
    // Older records may only have an order-level cost.
    if (!numbers.productCost || fallback === null || (!items.length && order.items?.length)) return [];
    return [{ orderId: order.id, index: -1, time: fallback, person,
      cost: numbers.totalOrderCost, sales: numbers.sales, profit: numbers.profit }];
  }

  const qty = (value: number) => Math.max(1, Number(value) || 1);
  const subtotal = items.reduce((sum, { item }) => sum + (Number(item.price) || 0) * qty(item.qty), 0);
  let cumulative = 0;
  let previousSales = 0;
  const lines: CostLine[] = [];
  for (const { item, index } of items) {
    const quantity = qty(item.qty);
    // Keep unpriced lines in the discount denominator so earlier shares stay fixed.
    cumulative += (Number(item.price) || 0) * quantity;
    const allocated = subtotal > 0 ? Math.round(numbers.sales * cumulative / subtotal) : numbers.sales;
    const sales = allocated - previousSales;
    previousSales = allocated;
    const time = parseFlexibleDateToMs(item._cost_updated_at) ?? fallback;
    if (!(Number(item.cost) > 0) || time === null) continue;
    const cost = Number(item.cost) * quantity;
    lines.push({ orderId: order.id, index, time, person: item._cost_by || person,
      cost, sales, profit: sales - cost });
  }

  // Shipping and shared expenses belong to the first recorded line only.
  lines.sort((a, b) => a.time - b.time);
  if (lines.length) {
    const fees = numbers.shippingCost + numbers.orderExpenses;
    lines[0].cost += fees;
    lines[0].profit -= fees;
  }
  return lines;
}

export function summarizeCostLines(lines: CostLine[], start: number, end: number) {
  const orders = new Set<string>();
  let cost = 0;
  let profit = 0;
  for (const line of lines) {
    if (line.time < start || line.time > end) continue;
    orders.add(line.orderId);
    cost += line.cost;
    profit += line.profit;
  }
  return { cost, profit, count: orders.size };
}
