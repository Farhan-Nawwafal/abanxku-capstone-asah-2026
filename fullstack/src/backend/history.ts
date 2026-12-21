import { Prisma } from "@/generated/prisma/client";
import { z } from "zod";
import { db } from "./db";
import { dateSchema } from "../lib/schemas";
import { dayBounds, localDate } from "../lib/format";
import { AppError } from "../lib/errors";

const pageSchema = z.coerce.number().int().min(1).max(100000).default(1);
export const cashFilterSchema = z
  .object({
    from: dateSchema.default("2000-01-01"),
    to: dateSchema.default(() => localDate()),
    kind: z.enum(["all", "INCOME", "EXPENSE"]).default("all"),
    method: z.enum(["all", "CASH", "TRANSFER", "QRIS"]).default("all"),
    query: z.string().trim().max(120).default(""),
    category: z.string().trim().max(60).default(""),
  })
  .refine((v) => v.from <= v.to, "Tanggal akhir harus setelah tanggal awal.");
export type CashFilter = z.infer<typeof cashFilterSchema>;
export function cashWhere(filter: CashFilter): Prisma.CashEntryWhereInput {
  return {
    date: { gte: filter.from, lte: filter.to },
    ...(filter.kind !== "all" ? { kind: filter.kind } : {}),
    ...(filter.method !== "all" ? { method: filter.method } : {}),
    ...(filter.category ? { category: filter.category } : {}),
    ...(filter.query
      ? {
          OR: ["description", "category"].map((key) => ({
            [key]: { contains: filter.query, mode: "insensitive" },
          })),
        }
      : {}),
  };
}

export async function financeHistory(
  query: Record<string, string>,
  recordedById?: string,
) {
  const filter = cashFilterSchema.parse(query);
  const page = pageSchema.parse(query.page);
  const period = z
    .enum(["daily", "monthly", "yearly"])
    .default("daily")
    .parse(query.period);
  const group = z
    .string()
    .regex(/^(?:auto|\d{4}(?:-\d{2}(?:-\d{2})?)?)?$/)
    .default("")
    .parse(query.group);
  const where = { ...cashWhere(filter), ...(recordedById && { recordedById }) };
  return db.$transaction(
    async (tx) => {
      const buckets = await tx.cashEntry.groupBy({
        by: ["date", "kind", "method"],
        where,
        _sum: { amount: true },
        _count: true,
        orderBy: { date: "desc" },
      });
      const groups: Record<
        string,
        { income: number; expense: number; count: number }
      > = {};
      const methods = {
        CASH: { income: 0, expense: 0, count: 0 },
        TRANSFER: { income: 0, expense: 0, count: 0 },
        QRIS: { income: 0, expense: 0, count: 0 },
      };
      let income = 0,
        expense = 0,
        total = 0;
      for (const b of buckets) {
        const date = b.date.slice(
          0,
          period === "daily" ? 10 : period === "monthly" ? 7 : 4,
        );
        const value = b._sum.amount ?? 0;
        methods[b.method][b.kind === "INCOME" ? "income" : "expense"] += value;
        methods[b.method].count += b._count;
        groups[date] ??= { income: 0, expense: 0, count: 0 };
        groups[date][b.kind === "INCOME" ? "income" : "expense"] += value;
        groups[date].count += b._count;
        if (b.kind === "INCOME") income += value;
        else expense += value;
        total += b._count;
      }
      // Integer-like year keys are enumerated in ascending order by JS.
      const keys = Object.keys(groups).sort().reverse();
      const selected = group === "auto" ? keys[0] : group;
      const itemsWhere: Prisma.CashEntryWhereInput = selected
        ? { AND: [where, { date: { startsWith: selected } }] }
        : where;
      const count = selected
        ? (groups[selected]?.count ??
          (await tx.cashEntry.count({ where: itemsWhere })))
        : total;
      const pages = Math.max(1, Math.ceil(count / 12));
      const current = Math.min(page, pages);
      const items = await tx.cashEntry.findMany({
        where: itemsWhere,
        take: 12,
        skip: (current - 1) * 12,
        orderBy: [{ date: "desc" }, { createdAt: "desc" }, { id: "desc" }],
      });
      return {
        items,
        income,
        expense,
        total,
        count,
        page: current,
        pages,
        methods,
        groups: keys.map(
          (date) => [date, groups[date]] as [string, (typeof groups)[string]],
        ),
      };
    },
    { isolationLevel: "RepeatableRead" },
  );
}

export async function saleHistory(query: Record<string, string>) {
  const q = z
    .object({
      page: pageSchema,
      query: z.string().trim().max(120).default(""),
      status: z
        .enum(["all", "DRAFT", "COMPLETED", "PAID", "VOID"])
        .default("all"),
      from: dateSchema.optional(),
      to: dateSchema.optional(),
      id: z.string().max(100).optional(),
    })
    .parse(query);
  if (q.from && q.to && q.from > q.to)
    throw new AppError("Rentang tanggal nota tidak valid.");
  const date =
    q.from || q.to
      ? {
          ...(q.from ? { gte: dayBounds(q.from).gte } : {}),
          ...(q.to ? { lt: dayBounds(q.to).lt } : {}),
        }
      : undefined;
  const base: Prisma.SaleWhereInput = {
    ...(q.query
      ? {
          OR: ["number", "customer", "plate"].map((key) => ({
            [key]: { contains: q.query, mode: "insensitive" },
          })),
        }
      : {}),
    ...(date
      ? {
          AND: [
            {
              OR: [
                { status: "PAID", paidAt: date },
                { status: { not: "PAID" }, createdAt: date },
              ],
            },
          ],
        }
      : {}),
  };
  const where = {
    ...base,
    ...(q.status === "all" ? {} : { status: q.status }),
  };
  return db.$transaction(
    async (tx) => {
      const counts = await tx.sale.groupBy({
        by: ["status"],
        where: base,
        _count: true,
      });
      const count = counts
        .filter((c) => q.status === "all" || c.status === q.status)
        .reduce((n, c) => n + c._count, 0);
      const pages = Math.max(1, Math.ceil(count / 20));
      const page = Math.min(q.page, pages);
      const items = await tx.sale.findMany({
        where,
        skip: (page - 1) * 20,
        take: 20,
        orderBy: [{ createdAt: "desc" }, { id: "desc" }],
        include: { lines: true },
      });
      const selected = q.id
        ? await tx.sale.findUnique({
            where: { id: q.id },
            include: { lines: true },
          })
        : null;
      return {
        items,
        selected,
        count,
        page,
        pages,
        counts: Object.fromEntries(counts.map((c) => [c.status, c._count])),
      };
    },
    { isolationLevel: "RepeatableRead" },
  );
}

export async function stockHistory(
  productId: string,
  query: Record<string, string>,
  includeReview = false,
) {
  const page = pageSchema.parse(query.page);
  const kind = z
    .enum(["all", "IN", "OUT", "MOVE", "INITIAL"])
    .default("all")
    .parse(query.kind);
  const where = {
    productId,
    ...(includeReview ? {} : { product: { needsReview: false } }),
    ...(kind === "all" ? {} : { kind }),
  };
  const count = await db.stockMovement.count({ where });
  const pages = Math.max(1, Math.ceil(count / 20));
  const current = Math.min(page, pages);
  const items = await db.stockMovement.findMany({
    where,
    take: 20,
    skip: (current - 1) * 20,
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
  });
  return { items, count, page: current, pages };
}
