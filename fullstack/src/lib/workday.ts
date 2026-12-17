import { totals } from "./business";
import { settlementDelta } from "./counter-review";
import { dateLabel, money, number } from "./format";
import { cycleLabels, type PayCycle } from "./payroll";
import { groupRacks } from "./stock-locations";
import type { CartLine, Product } from "./types";

type RackItem = Pick<
  Product,
  "sku" | "name" | "unit" | "stock" | "minStock" | "location"
>;

// The same target as rackRestock. An incomplete estimate would understate cost.
export function restockEstimate(
  items: readonly Pick<Product, "stock" | "minStock" | "buyPrice">[],
) {
  let total = 0;
  let empty = 0;
  for (const item of items) {
    if (
      !Number.isSafeInteger(item.stock) ||
      item.stock < 0 ||
      !Number.isSafeInteger(item.minStock) ||
      item.minStock < 0
    )
      return null;
    if (item.stock > item.minStock) continue;
    if (!Number.isSafeInteger(item.buyPrice) || item.buyPrice <= 0) return null;
    const cost = (item.minStock + 1 - item.stock) * item.buyPrice;
    total += cost;
    if (!Number.isSafeInteger(total)) return null;
    if (item.stock === 0) empty += cost;
  }
  return { total, empty };
}

export function restockBudget(
  estimate: NonNullable<ReturnType<typeof restockEstimate>>,
  budget: string,
) {
  const remaining = settlementDelta(estimate.total, budget);
  if (remaining === null) return null;
  return { remaining, coversEmpty: Number(budget) >= estimate.empty };
}

export function cartQuantity(input: string, stock: number) {
  if (!/^\d+$/.test(input) || !Number.isSafeInteger(stock)) return null;
  const value = Number(input);
  return value >= 1 && value <= Math.min(stock, 1000) ? value : null;
}

// A customer estimate is intentionally limited to public prices and work names.
export function customerEstimate(
  cart: Pick<CartLine, "name" | "price" | "quantity" | "kind">[],
  discount: number,
  workshop: string,
  date: string,
) {
  if (!cart.length) return null;
  const summary = totals(cart, discount);
  const singleLine = (text: string) => text.trim().replace(/\s+/gu, " ");
  return [
    singleLine(workshop),
    `Estimasi biaya · ${dateLabel(date)}`,
    ...cart.map(
      (line) =>
        `• ${line.kind === "service" ? "Jasa" : "Barang"} · ${singleLine(line.name)} · ${number(line.quantity)} × ${money(line.price)} = ${money(line.quantity * line.price)}`,
    ),
    ...(discount
      ? [`Subtotal ${money(summary.subtotal)}`, `Diskon ${money(discount)}`]
      : []),
    `Total estimasi ${money(summary.total)}`,
    "Harga dan ketersediaan perlu dikonfirmasi. Estimasi ini tidak berlaku sebagai bukti pembayaran.",
  ].join("\n");
}

// Use the dates returned for the whole pay period, even for short months.
export function payrollNeighbors(
  period: { from: string; to: string },
  today: string,
) {
  const shift = (date: string, days: number) =>
    new Date(Date.parse(date) + days * 86_400_000).toISOString().slice(0, 10);
  return {
    previous: shift(period.from, -1),
    next: period.to < today ? shift(period.to, 1) : null,
  };
}

export function paymentSlip(payment: {
  mechanic: { name: string };
  cycle: PayCycle;
  periodStart: string;
  date: string;
  createdAt: string;
  earned: number;
  minimum: number;
  bonus: number;
  total: number;
}) {
  return [
    `Slip ongkos · ${payment.mechanic.name}`,
    `${cycleLabels[payment.cycle]} · ${dateLabel(payment.periodStart)} – ${dateLabel(payment.date)}`,
    `Ongkos pekerjaan ${money(payment.earned)}`,
    `Penyesuaian minimum ${money(Math.max(0, payment.minimum - payment.earned))}`,
    `Bonus ${money(payment.bonus)}`,
    `Total dibayar ${money(payment.total)} · ${dateLabel(payment.createdAt)}`,
  ].join("\n");
}

// Group dates are formatted by financeHistory as YYYY, YYYY-MM or YYYY-MM-DD.
// Drill down only inside the original filter, including partial months and years.
export function ledgerRange(group: string, from: string, to: string) {
  const start =
    group.length === 4
      ? group + "-01-01"
      : group.length === 7
        ? group + "-01"
        : group;
  const end = new Date(start);
  if (
    !Number.isFinite(end.getTime()) ||
    end.toISOString().slice(0, 10) !== start
  )
    return null;
  if (group.length === 4) end.setUTCMonth(11, 31);
  if (group.length === 7) end.setUTCMonth(end.getUTCMonth() + 1, 0);
  const last = end.toISOString().slice(0, 10);
  if (from > to || last < from || start > to) return null;
  return { from: start < from ? from : start, to: last > to ? to : last };
}

// Never send customer, service, or pricing data to the shelf picker.
export function partPickList(
  cart: readonly Pick<CartLine, "kind" | "productId" | "quantity">[],
  inventory: ReadonlyMap<string, RackItem>,
) {
  const quantities = new Map<string, number>();
  for (const line of cart) {
    if (line.kind !== "product") continue;
    const id = line.productId;
    if (!id || !Number.isSafeInteger(line.quantity) || line.quantity < 1)
      return null;
    quantities.set(id, (quantities.get(id) ?? 0) + line.quantity);
  }
  if (!quantities.size) return null;
  const products = [];
  for (const [id, quantity] of quantities) {
    const item = inventory.get(id);
    if (!item || quantity > item.stock) return null;
    products.push({ ...item, quantity });
  }
  const racks = groupRacks(products, "", "all");
  const text = racks
    .map(({ location, items }) =>
      [
        location,
        ...items.map(
          (item) =>
            `• ${item.sku} · ${item.name} — ${item.quantity} ${item.unit}`,
        ),
      ].join("\n"),
    )
    .join("\n\n");
  return { text, racks: racks.length, products: products.length };
}

// Compare whole periods from the report, never just the visible ledger page.
export function outflowReview(
  groups: readonly (readonly [string, { income: number; expense: number }])[],
) {
  let count = 0;
  let peak = 0;
  let date = "";
  for (const [period, values] of groups) {
    const excess = values.expense - values.income;
    if (excess <= 0) continue;
    count++;
    if (excess > peak || (excess === peak && period > date)) {
      date = period;
      peak = excess;
    }
  }
  return count ? { count, peak, date } : null;
}

// A repeated task can be intentional. Flag it without merging the work.
export function serviceReview(
  cart: readonly Pick<CartLine, "kind" | "mechanicId" | "name">[],
  service: Pick<CartLine, "mechanicId" | "name">,
  editing: number | null,
) {
  const normalize = (name: string) =>
    name.trim().replace(/\s+/gu, " ").normalize("NFC").toLowerCase();
  const name = normalize(service.name);
  let assigned = 0;
  let repeated = false;
  if (service.mechanicId) {
    cart.forEach((line, index) => {
      if (
        index === editing ||
        line.kind !== "service" ||
        line.mechanicId !== service.mechanicId
      )
        return;
      assigned++;
      if (name && normalize(line.name) === name) repeated = true;
    });
  }
  return { assigned, repeated };
}
