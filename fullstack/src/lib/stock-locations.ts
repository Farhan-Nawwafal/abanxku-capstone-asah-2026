import type { Product } from "./types";

type Item = Pick<
  Product,
  "sku" | "location" | "name" | "minStock" | "stock" | "unit"
>;

const compare = new Intl.Collator("id", { numeric: true, sensitivity: "base" });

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
