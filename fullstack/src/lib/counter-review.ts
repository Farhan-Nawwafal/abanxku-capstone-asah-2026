import type { Workload } from "./service-work";
import type { Product } from "./types";

// The cashier and the team directory use the same tiebreakers. A count of
// ongoing jobs is observable, an estimated completion time is not.
export function compareAssignments(
  a: { name: string; workload: Workload },
  b: { name: string; workload: Workload },
) {
  const load = (w: Workload) => w.waiting + w.working + w.finishing;
  return (
    load(a.workload) - load(b.workload) ||
    b.workload.finishing - a.workload.finishing ||
    a.name.localeCompare(b.name, "id")
  );
}

export function repeatItems<T extends Pick<Product, "stock" | "sellPrice">>(
  lines: readonly { kind: string; productId: string | null; name: string }[],
  inventory: ReadonlyMap<string, T>,
) {
  const rows = new Map<string, { name: string; item?: T }>();
  for (const { kind, productId, name } of lines) {
    if (kind !== "product" || !productId || rows.has(productId)) continue;
    rows.set(productId, { name, item: inventory.get(productId) });
  }
  return [...rows.entries()];
}

// Compare one bank statement with gross receipts in the same period. Never
// turn this local difference into a cash entry or assume it represents fees.
export function settlementDelta(receipts: number, statement: string) {
  if (!/^\d+$/.test(statement)) return null;
  const value = Number(statement);
  if (
    !Number.isSafeInteger(value) ||
    !Number.isSafeInteger(receipts) ||
    receipts < 0
  )
    return null;
  return value - receipts;
}
