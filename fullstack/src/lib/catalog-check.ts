import { catalogPriceReview } from "./catalog-price-review";
import { groupRacks } from "./stock-locations";
import { rackRestock } from "./workshop-handoff";
import type { Product } from "./types";

export const catalogChecks = {
  restock: "Belanja per rak · stok menipis atau habis",
  below: "Harga jual di bawah harga beli",
  equal: "Harga jual sama dengan harga beli",
  multiple: "Harga jual minimal 8 kali harga beli",
};

type Item = Pick<
  Product,
  | "sku"
  | "name"
  | "location"
  | "unit"
  | "stock"
  | "minStock"
  | "buyPrice"
  | "sellPrice"
  | "category"
>;

export function matchesCatalogCheck(item: Item, check: string) {
  switch (check) {
    case "restock":
      return item.stock <= item.minStock;
    case "below":
      return item.sellPrice < item.buyPrice;
    case "equal":
      return item.sellPrice === item.buyPrice;
    case "multiple":
      // Reuse the pair check from the entry form, without a category comparison.
      return item.sellPrice > item.buyPrice && !!catalogPriceReview(item);
    default:
      return true;
  }
}

export function shoppingList(items: Item[]) {
  const racks = groupRacks(items, "", "attention");
  const lines = racks.map(({ location, items }) => {
    const priority = [...items].sort(
      (a, b) => Number(b.stock === 0) - Number(a.stock === 0),
    );
    return location + "\n" + rackRestock(priority);
  });
  return {
    racks: racks.length,
    empty: items.filter((item) => item.stock === 0).length,
    text: lines.join("\n\n"),
  };
}
