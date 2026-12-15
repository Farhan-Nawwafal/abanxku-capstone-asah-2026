export const movementDays = 30;
export const reorderDays = 7;
const day = 86_400_000;

export type StockLedger = {
  id: string;
  createdAt: Date;
  stock: number;
  needsReview: boolean;
  opening: number;
  balance: number;
  lastMove: Date | null;
  sold: number;
};

export function movementWindow(now: Date) {
  return new Date(now.getTime() - movementDays * day);
}

/** Use a full observation window before declaring a product idle. */
export function stockSignal(row: StockLedger, now: Date) {
  const cutoff = movementWindow(now);
  const { id, stock, balance, opening, needsReview, sold } = row;
  const mismatch = opening !== 1 || stock !== balance;
  const valid = !mismatch && !needsReview;
  const idle =
    valid &&
    stock > 0 &&
    sold === 0 &&
    row.createdAt <= cutoff &&
    (!row.lastMove || row.lastMove < cutoff);
  // A new item has fewer observed days than a long-standing item.
  const observed = Math.min(
    movementDays,
    Math.max(1, Math.ceil((now.getTime() - row.createdAt.getTime()) / day)),
  );
  const daysLeft =
    valid && sold > 0 ? Math.ceil((stock * observed) / sold) : null;
  return {
    id,
    stock,
    balance,
    opening,
    needsReview,
    mismatch,
    idle,
    daysLeft,
    sold,
    observed,
    lastMove: row.lastMove?.toISOString() ?? null,
  };
}

export type StockSignal = ReturnType<typeof stockSignal>;
