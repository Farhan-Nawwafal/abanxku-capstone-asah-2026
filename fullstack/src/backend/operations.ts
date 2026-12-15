import { AppError } from "../lib/errors";
import { dayBounds, localDate } from "../lib/format";
import {
  movementWindow,
  stockSignal,
  type StockLedger,
} from "../lib/operations";
import type { User } from "../lib/types";
import { db } from "./db";

type Actor = Pick<User, "id" | "role">;
type Note = { id: string; number: string };
export type DailyReview = {
  unpaid: number;
  drafts: number;
  overdue: number;
  income: number;
  expense: number;
  queue: (Note & { status: "DRAFT" | "COMPLETED"; date: string })[];
  discrepancies: number;
  flagged: Note[];
};

// One statement gives a consistent view of sales and cash even during checkout.
// Both desk roles work on the shared queue. Cashiers see only their own entries.
async function dailyReview(user: Actor, date: string) {
  const { gte, lt } = dayBounds(date);
  const owner = user.role === "OWNER";
  const [review] = await db.$queryRaw<DailyReview[]>`
    WITH pending AS (
      SELECT id, number, status, "createdAt",
             "createdAt" < (${gte.toISOString()}::timestamptz AT TIME ZONE 'UTC') AS old
      FROM "Sale" WHERE status IN ('DRAFT', 'COMPLETED')
    ), amounts AS (
      SELECT COALESCE(SUM(amount) FILTER (WHERE kind = 'INCOME'), 0)::float8 AS income,
             COALESCE(SUM(amount) FILTER (WHERE kind = 'EXPENSE'), 0)::float8 AS expense
      FROM "CashEntry" WHERE date = ${date}
        AND (${owner} OR "recordedById" = ${user.id})
    ), exceptions AS (
      SELECT s.id, s.number FROM "Sale" s
      LEFT JOIN "CashEntry" c ON c."saleId" = s.id
      WHERE ${owner} AND s.status = 'PAID'
        AND s."paidAt" >= (${gte.toISOString()}::timestamptz AT TIME ZONE 'UTC')
        AND s."paidAt" < (${lt.toISOString()}::timestamptz AT TIME ZONE 'UTC')
        AND (c.id IS NULL OR c.kind <> 'INCOME' OR c.amount <> s.total
             OR c.method <> s.method OR c.date <> ${date})
    )
    SELECT income, expense,
      (SELECT COUNT(*)::int FROM pending WHERE status = 'COMPLETED') AS unpaid,
      (SELECT COUNT(*)::int FROM pending WHERE status = 'DRAFT') AS drafts,
      (SELECT COUNT(*)::int FROM pending WHERE status = 'DRAFT' AND old) AS overdue,
      (SELECT COUNT(*)::int FROM exceptions) AS discrepancies,
      ARRAY(SELECT jsonb_build_object('id', id, 'number', number) FROM exceptions
            ORDER BY number LIMIT 5) AS flagged,
      ARRAY(SELECT jsonb_build_object('id', id, 'number', number, 'status', status,
              'date', to_char(("createdAt" AT TIME ZONE 'UTC') AT TIME ZONE 'Asia/Jakarta', 'YYYY-MM-DD'))
            FROM pending ORDER BY old DESC, status DESC, "createdAt", id LIMIT 5) AS queue
    FROM amounts
  `;
  return review;
}

// The full, signed ledger is read only when an owner expands the stock review.
// Rack moves have no impact on demand or days without physical movement.
async function stockReview() {
  const now = new Date();
  const rows = await db.$queryRaw<StockLedger[]>`
    WITH ledger AS (
      SELECT "productId", SUM(quantity)::float8 AS balance,
        COUNT(*) FILTER (WHERE kind = 'INITIAL')::int AS opening,
        MAX("createdAt") FILTER (WHERE kind IN ('IN', 'OUT')) AS last_move
      FROM "StockMovement" GROUP BY "productId"
    ), demand AS (
      SELECT l."productId", SUM(l.quantity)::float8 AS sold
      FROM "SaleLine" l JOIN "Sale" s ON s.id = l."saleId"
      WHERE l.kind = 'product' AND s.status = 'PAID'
        AND s."paidAt" >= (${movementWindow(now).toISOString()}::timestamptz AT TIME ZONE 'UTC')
        AND s."paidAt" <= (${now.toISOString()}::timestamptz AT TIME ZONE 'UTC')
      GROUP BY l."productId"
    )
    SELECT p.id, p."createdAt", p.stock, p."needsReview",
      COALESCE(m.opening, 0) AS opening, COALESCE(m.balance, 0) AS balance,
      m.last_move AS "lastMove", COALESCE(d.sold, 0) AS sold
    FROM "Product" p LEFT JOIN ledger m ON m."productId" = p.id
    LEFT JOIN demand d ON d."productId" = p.id
    WHERE p.active ORDER BY p.sku
  `;
  return rows.map((row) => stockSignal(row, now));
}

export async function operationsReview(
  user: Actor,
  date: string | null = null,
  view: string | null = null,
) {
  if (!user.id || (user.role !== "OWNER" && user.role !== "CASHIER"))
    throw new AppError("Akses ringkasan terbatas.", 403);
  const today = localDate();
  if (date !== null && date !== today)
    throw new AppError("Tanggal operasional berubah. Muat ulang halaman.");
  if (view === "stock") {
    if (user.role !== "OWNER")
      throw new AppError("Hanya pemilik yang dapat memeriksa persediaan.", 403);
    return stockReview();
  }
  if (view !== null) throw new AppError("Pilihan ringkasan tidak valid.");
  return dailyReview(user, today);
}
