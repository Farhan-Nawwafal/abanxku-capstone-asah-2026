import { catalogTextKey } from "./catalog-text";
import type { Product } from "./types";

type Item = Pick<
  Product,
  "sku" | "location" | "name" | "minStock" | "stock" | "unit"
>;

const compare = new Intl.Collator("id", { numeric: true, sensitivity: "base" });

type RackIdentity = Pick<Product, "name" | "unit" | "category" | "location">;

// Compare the complete catalog, even when the user is filtering a single rack.
// A different SKU still requires its own stock movement and receipt.
export function otherRackItems<
  T extends RackIdentity & Pick<Product, "id" | "stock">,
>(products: T[], selection: RackIdentity, currentId?: string) {
  const name = catalogTextKey(selection.name);
  const unit = catalogTextKey(selection.unit);
  const category = catalogTextKey(selection.category);
  const location = catalogTextKey(selection.location);
  return products
    .filter(
      (item) =>
        item.id !== currentId &&
        catalogTextKey(item.name) === name &&
        catalogTextKey(item.unit) === unit &&
        catalogTextKey(item.category) === category &&
        catalogTextKey(item.location) !== location,
    )
    .sort(
      (a, b) => b.stock - a.stock || compare.compare(a.location, b.location),
    );
}

// The map and inventory share one search, including combined queries like "busi rak 2".
export function catalogMatch(query: string) {
  const terms = query.toLowerCase().trim().split(/\s+/u);
  return (item: Pick<Item, "sku" | "location" | "name">) => {
    if (!terms[0]) return true;
    const text = [item.name, item.sku, item.location].join(" ").toLowerCase();
    return terms.every((term) => text.includes(term));
  };
}

export function groupRacks<T extends Item>(
  products: T[],
  query: string,
  condition: string,
) {
  const matches = catalogMatch(query);
  const groups = new Map<string, T[]>();
  for (const item of products) {
    if (
      (condition === "attention" && item.stock > item.minStock) ||
      (condition === "empty" && item.stock !== 0) ||
      !matches(item)
    )
      continue;
    const group = groups.get(item.location);
    if (group) group.push(item);
    else groups.set(item.location, [item]);
  }
  return Array.from(groups, ([location, items]) => ({
    location,
    items,
    attention: items.filter((item) => item.stock <= item.minStock).length,
  })).sort((a, b) => compare.compare(a.location, b.location));
}

export function countSheet(items: Item[]) {
  return items
    .map(
      (item) =>
        `• ${item.sku} · ${item.name} · ${item.location} | Tercatat ${item.stock} ${item.unit} | Minimum ${item.minStock} | Fisik ____`,
    )
    .join("\n");
}

// Resolve an exact SKU before suggestions. Never send partial input to the model.
export function productSuggestions<T extends Pick<Item, "name" | "sku">>(
  products: T[],
  prompt: string,
) {
  const key = prompt.trim().toLowerCase();
  const matches: T[] = [];
  if (key.length < 2 || key.length > 120) return matches;
  for (const item of products) {
    const sku = item.sku.toLowerCase();
    if (sku === key) return [item];
    if (
      matches.length < 4 &&
      (sku.includes(key) || item.name.toLowerCase().includes(key))
    ) {
      matches.push(item);
    }
  }
  return matches;
}
