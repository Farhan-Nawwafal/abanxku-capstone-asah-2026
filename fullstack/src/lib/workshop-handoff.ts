import type { Workload, WorkStage } from "./service-work";
import type { Product, Sale } from "./types";

export function matchesWorkload(load: Workload, filter: string) {
  switch (filter) {
    case "available":
      return load.waiting + load.working + load.finishing === 0;
    case "waiting":
    case "working":
    case "finishing":
      return load[filter] > 0;
    default:
      return true;
  }
}

// Match only a complete registration from the recent, authorized snapshot.
// Empty registrations must never link unrelated customers.
function plateKey(plate: string) {
  return plate.toUpperCase().replace(/[\s.-]+/g, "");
}

export function recentUnpaidInvoices<T extends Pick<Sale, "status" | "plate">>(
  sales: readonly T[],
  plate: string,
) {
  const key = plateKey(plate);
  if (!key) return [];
  return sales.filter(
    (sale) =>
      (sale.status === "DRAFT" || sale.status === "COMPLETED") &&
      plateKey(sale.plate) === key,
  );
}

export function hasUnfinishedService(
  lines: readonly Pick<Sale["lines"][number], "kind" | "progress">[],
) {
  return lines.some(
    (line) => line.kind === "service" && line.progress !== "DONE",
  );
}

export function recentPaidInvoice<T extends Pick<Sale, "status" | "plate">>(
  sales: readonly T[],
  plate: string,
) {
  const key = plateKey(plate);
  return key
    ? sales.find(
        (sale) => sale.status === "PAID" && plateKey(sale.plate) === key,
      )
    : undefined;
}

export function serviceMatch(query: string, stage: string) {
  const terms = query.toLowerCase().trim().split(/\s+/);
  return (job: {
    name: string;
    progress: WorkStage | null;
    sale: { number: string; plate: string };
  }) => {
    if (stage === "unfinished") {
      if (job.progress === "DONE") return false;
    } else if (stage !== "all" && (job.progress ?? "PENDING") !== stage) {
      return false;
    }
    const { number, plate } = job.sale;
    const keys = [job.name, number, plate, plateKey(plate)]
      .join(" ")
      .toLowerCase();
    return terms.every((term) => keys.includes(term));
  };
}

// "Menipis" includes equality. One unit above the minimum clears that flag.
// Keep quantities per SKU and unit. This is a checklist, not a purchase order.
export function rackRestock(
  items: readonly Pick<
    Product,
    "name" | "sku" | "location" | "unit" | "minStock" | "stock"
  >[],
) {
  return items
    .filter((item) => item.stock <= item.minStock)
    .map(
      (item) =>
        `• ${item.sku} · ${item.name} · ${item.location} | Sisa ${item.stock} · Minimum ${item.minStock} | Tambah ${item.minStock - item.stock + 1} ${item.unit}`,
    )
    .join("\n");
}

// A close compares two cumulative balances. Summing discrepancies across
// days could count the same missing cash more than once.
export function reviewCloses<T extends { difference: number }>(
  closes: readonly T[],
  filter: string,
) {
  if (filter === "short") return closes.filter((c) => c.difference < 0);
  if (filter === "over") return closes.filter((c) => c.difference > 0);
  if (filter === "unbalanced") return closes.filter((c) => c.difference !== 0);
  return closes;
}

export function largestDifference<T extends { difference: number }>(
  closes: readonly T[],
) {
  return closes.reduce<T | undefined>(
    (largest, close) =>
      Math.abs(close.difference) > Math.abs(largest?.difference ?? 0)
        ? close
        : largest,
    undefined,
  );
}
