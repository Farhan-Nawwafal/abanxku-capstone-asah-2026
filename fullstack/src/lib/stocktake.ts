import { number } from "./format";
import type { Product } from "./types";

type Item = Pick<
  Product,
  "id" | "sku" | "name" | "location" | "stock" | "unit" | "updatedAt"
>;
export type Count = Pick<
  Item,
  "stock" | "location" | "unit" | "updatedAt" | "sku"
> & {
  quantity: string;
};

export type Counts = ReadonlyMap<string, Count>;

export function enterCount(
  counts: Counts,
  item: Item,
  quantity: string,
): Counts {
  const next = new Map(counts);
  if (!quantity) next.delete(item.id);
  else {
    const { stock, location, unit, updatedAt, sku } = item;
    next.set(item.id, { stock, location, unit, updatedAt, sku, quantity });
  }
  return next;
}

// Bind a count to the version at the rack. A movement can restore the same
// balance, so a matching number alone is not proof that the count is current.
export function countResult(item: Item | undefined, count: Count) {
  if (
    !item ||
    item.updatedAt !== count.updatedAt ||
    item.stock !== count.stock ||
    item.location !== count.location ||
    item.unit !== count.unit ||
    item.sku !== count.sku
  )
    return { kind: "changed", label: "Data berubah. Hitung ulang." } as const;
  if (
    !/^\d{1,10}$/.test(count.quantity) ||
    Number(count.quantity) > 2_147_483_647
  )
    return {
      kind: "invalid",
      label: "Isi bilangan bulat dari 0 hingga 2.147.483.647 tanpa pemisah.",
    } as const;
  const diff = Number(count.quantity) - item.stock;
  return {
    kind: "valid",
    diff,
    label:
      diff === 0
        ? "Sesuai"
        : `${diff > 0 ? "Lebih" : "Kurang"} ${number(Math.abs(diff))} ${item.unit}`,
  } as const;
}

// Always compare the whole session. Changing a filter cannot hide a moved
// item, an invalid count, or a discrepancy in a different location.
export function stocktakeSummary(items: Item[], counts: Counts) {
  const catalog = new Map(items.map((item) => [item.id, item]));
  const differences: string[] = [];
  const changed: string[] = [];
  const invalid: string[] = [];
  const valid = new Map<string, Count>();
  for (const [id, count] of counts) {
    const item = catalog.get(id);
    const result = countResult(item, count);
    if (!item || result.kind === "changed") changed.push(count.sku);
    else if (result.kind === "invalid") invalid.push(count.sku);
    else {
      valid.set(id, count);
      if (result.diff !== 0)
        differences.push(
          `• ${item.location} · ${item.sku} · ${item.name} | Tercatat ${number(item.stock)} ${item.unit} | Fisik ${number(Number(count.quantity))} ${item.unit} | ${result.label}`,
        );
    }
  }
  const counted = valid.size;
  return {
    counted,
    changed,
    invalid,
    valid,
    differenceCount: differences.length,
    report:
      changed.length || invalid.length || !differences.length
        ? ""
        : [
            `Selisih stok fisik · ${number(differences.length)} dari ${number(counted)} jenis yang dihitung`,
            ...differences.sort(
              new Intl.Collator("id", { numeric: true }).compare,
            ),
          ].join("\n"),
  };
}
