export const cashLimit = 1_000_000_000;

export function validCash(value: number) {
  return Number.isInteger(value) && value >= 0 && value <= cashLimit;
}

// Always round up to a larger amount. The cashier already has "Uang pas".
export function tenderChoices(total: number) {
  if (!validCash(total) || total === 0) return [];
  const choices = new Set<number>();
  for (const unit of [5000, 10000, 20000, 50000, 100000]) {
    const amount = (Math.floor(total / unit) + 1) * unit;
    if (validCash(amount)) choices.add(amount);
  }
  return [...choices].sort((a, b) => a - b).slice(0, 3);
}

export const denominations = [
  100000, 50000, 20000, 10000, 5000, 2000, 1000, 500, 200, 100,
] as const;

// An untouched counter must never silently report an empty drawer.
export function drawerTotal(counts: Record<number, string>) {
  let sum: number | undefined;
  for (const denomination of denominations) {
    const raw = counts[denomination];
    if (raw === undefined || raw === "") continue;
    if (!/^\d+$/.test(raw)) return null;
    sum = (sum ?? 0) + Number(raw) * denomination;
    if (!validCash(sum)) return null;
  }
  return sum;
}
