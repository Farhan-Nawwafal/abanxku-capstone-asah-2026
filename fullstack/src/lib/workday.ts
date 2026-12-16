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
