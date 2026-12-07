import { z } from "zod";
import { db } from "./db";
import { dateSchema } from "../lib/schemas";
import { dayBounds, localDate } from "../lib/format";
import { dailyWage } from "../lib/business";
import { payrollPeriod } from "../lib/payroll";
import { AppError } from "../lib/errors";
import type { User } from "../lib/types";

async function allowedMechanic(user: User, requested?: string) {
  if (user.role !== "MECHANIC") return requested;
  const account = await db.user.findUnique({
    where: { id: user.id },
    select: { mechanicId: true },
  });
  if (!account?.mechanicId || (requested && requested !== account.mechanicId))
    throw new AppError("Profil montir tidak ditemukan.", 404);
  return account.mechanicId;
}

export async function payrollQuote(
  id: string,
  query: Record<string, string>,
  user: User,
) {
  await allowedMechanic(user, id);
  const date = dateSchema.parse(query.date ?? localDate());
  const bonus = z.coerce
    .number()
    .int()
    .min(0)
    .max(10_000_000)
    .default(0)
    .parse(query.bonus);
  const workPage = z.coerce
    .number()
    .int()
    .min(1)
    .max(100000)
    .default(1)
    .parse(query.workPage);
  return db.$transaction(
    async (tx) => {
      const mechanic = await tx.mechanic.findUnique({ where: { id } });
      if (!mechanic) throw new AppError("Montir tidak ditemukan.", 404);
      const period = payrollPeriod(date, mechanic.payCycle);
      const paidAt = {
        gte: dayBounds(period.from).gte,
        lt: dayBounds(period.to).lt,
      };
      const [aggregate, workCount, overlap, pending, closing] =
        await Promise.all([
          tx.saleLine.aggregate({
            where: { mechanicId: id, sale: { status: "PAID", paidAt } },
            _sum: { wage: true },
          }),
          tx.saleLine.count({
            where: { mechanicId: id, sale: { status: "PAID", paidAt } },
          }),
          tx.wageDay.findFirst({
            where: {
              mechanicId: id,
              date: { gte: period.from, lte: period.to },
            },
            include: { payment: true },
          }),
          tx.saleLine.count({
            where: {
              mechanicId: id,
              sale: { status: { in: ["DRAFT", "COMPLETED"] } },
            },
          }),
          tx.cashClose.findFirst({
            where: { date: { gte: localDate() } },
            select: { date: true },
          }),
        ]);
      const minimum =
        mechanic.payCycle === "DAILY"
          ? mechanic.dailyMinimum
          : mechanic.payCycle === "WEEKLY"
            ? mechanic.weeklyMinimum
            : mechanic.monthlyMinimum;
      const wage = dailyWage(aggregate._sum.wage ?? 0, minimum, bonus);
      const workPages = Math.max(1, Math.ceil(workCount / 20));
      const currentWorkPage = Math.min(workPage, workPages);
      const work = await tx.saleLine.findMany({
        where: { mechanicId: id, sale: { status: "PAID", paidAt } },
        select: {
          id: true,
          name: true,
          wage: true,
          difficulty: true,
          sale: { select: { number: true, paidAt: true } },
        },
        orderBy: [{ sale: { paidAt: "desc" } }, { id: "desc" }],
        take: 20,
        skip: (currentWorkPage - 1) * 20,
      });
      const reason = !mechanic.active
        ? "Profil montir nonaktif."
        : overlap
          ? "Sebagian atau seluruh periode sudah dibayar."
          : period.to > localDate()
            ? "Pembayaran tersedia setelah periode berakhir."
            : closing
              ? "Kas hari ini sudah ditutup."
              : "";
      return {
        period: { from: period.from, to: period.to },
        cycle: mechanic.payCycle,
        ...wage,
        workCount,
        adjustment: Math.max(0, minimum - wage.earned),
        pending,
        payable: !reason,
        reason,
        payment: overlap?.payment ?? null,
        work,
        workPage: currentWorkPage,
        workPages,
      };
    },
    { isolationLevel: "RepeatableRead" },
  );
}

export async function payrollHistory(
  query: Record<string, string>,
  user: User,
) {
  const q = z
    .object({
      page: z.coerce.number().int().min(1).max(100000).default(1),
      mechanicId: z.string().max(100).optional(),
      from: dateSchema.optional(),
      to: dateSchema.optional(),
    })
    .parse(query);
  if (q.from && q.to && q.from > q.to)
    throw new AppError("Periksa rentang tanggal pembayaran.");
  const mechanicId = await allowedMechanic(user, q.mechanicId || undefined);
  const where = {
    ...(mechanicId ? { mechanicId } : {}),
    ...(q.from || q.to
      ? {
          date: {
            ...(q.from ? { gte: q.from } : {}),
            ...(q.to ? { lte: q.to } : {}),
          },
        }
      : {}),
  };
  return db.$transaction(
    async (tx) => {
      const count = await tx.wagePayment.count({ where });
      const pages = Math.max(1, Math.ceil(count / 20));
      const page = Math.min(q.page, pages);
      const items = await tx.wagePayment.findMany({
        where,
        include: { mechanic: { select: { name: true } } },
        orderBy: [{ date: "desc" }, { id: "desc" }],
        take: 20,
        skip: (page - 1) * 20,
      });
      return { items, count, pages, page };
    },
    { isolationLevel: "RepeatableRead" },
  );
}
