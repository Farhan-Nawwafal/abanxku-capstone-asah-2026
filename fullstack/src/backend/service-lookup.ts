import { Prisma } from "@/generated/prisma/client";
import type { User } from "@/lib/types";
import type { WorkStage } from "@/lib/service-work";
import { boundedPage, vehicleFilters, workFilters } from "@/lib/service-search";
import { db } from "./db";

// Registration separators vary between older invoices and the current form.
const plateKey = Prisma.sql`regexp_replace(upper(s.plate), '[[:space:].-]+', '', 'g')`;

export async function vehicleHistory(input: unknown) {
  const { plate, page } = vehicleFilters.parse(input);
  const matching = Prisma.sql`
    FROM "Sale" s WHERE s.status <> 'VOID' AND ${plateKey} = ${plate}
  `;
  return db.$transaction(
    async (tx) => {
      const [summary] = await tx.$queryRaw<{ count: number; unpaid: number }[]>`
      SELECT count(*)::integer AS count,
             (count(*) FILTER (WHERE s.status IN ('DRAFT', 'COMPLETED')))::integer AS unpaid
      ${matching}`;
      const cursor = boundedPage(summary.count, page, 5);
      const ids = await tx.$queryRaw<{ id: string }[]>`
      SELECT s.id ${matching}
      ORDER BY (s.status = 'PAID'), s."createdAt" DESC, s.id DESC
      LIMIT 5 OFFSET ${cursor.skip}`;
      const sales = await tx.sale.findMany({
        where: { id: { in: ids.map((row) => row.id) } },
        include: { lines: true },
      });
      const byId = new Map(sales.map((sale) => [sale.id, sale]));
      return {
        ...summary,
        page: cursor.page,
        pages: cursor.pages,
        items: ids.map((row) => byId.get(row.id)!),
      };
    },
    { isolationLevel: "RepeatableRead" },
  );
}

type WorkRow = {
  id: string;
  progress: WorkStage | null;
  name: string;
  saleId: string;
  number: string;
  plate: string;
  createdAt: Date;
};

export async function openServiceWork(
  mechanicId: string,
  pageInput: unknown,
  user: User,
  filters: Record<string, string> = {},
) {
  const { page, query, stage, order, invoice } = workFilters.parse({
    ...filters,
    page: pageInput ?? 1,
  });
  // Scope the count and the displayed jobs identically. strpos treats % and _
  // literally. Search terms may refer to different fields of the same job.
  const terms = [...new Set(query.toLowerCase().split(/\s+/).filter(Boolean))];
  const conditions = [
    Prisma.sql`l."mechanicId" = ${mechanicId}`,
    Prisma.sql`l.kind = 'service'`,
    Prisma.sql`s.status = 'DRAFT'`,
  ];
  if (user.role === "MECHANIC")
    conditions.push(Prisma.sql`EXISTS (
      SELECT 1 FROM "User" u WHERE u.id = ${user.id} AND u.status = 'ACTIVE'
        AND u.role = 'MECHANIC' AND u."mechanicId" = l."mechanicId"
    )`);
  if (invoice) conditions.push(Prisma.sql`s.id = ${invoice}`);
  if (stage === "unfinished")
    conditions.push(Prisma.sql`l.progress IS DISTINCT FROM 'DONE'`);
  else if (stage !== "all")
    conditions.push(
      Prisma.sql`coalesce(l.progress::text, 'PENDING') = ${stage}`,
    );
  if (terms.length)
    conditions.push(Prisma.sql`NOT EXISTS (
      SELECT 1 FROM unnest(ARRAY[${Prisma.join(terms)}]::text[]) AS words(term)
      WHERE strpos(lower(concat_ws(' ', l.name, s.number, s.plate)), words.term) = 0
        AND coalesce(strpos(${plateKey}, nullif(upper(translate(words.term, '.-', '')), '')), 0) = 0
    )`);
  const matching = Prisma.sql`
    FROM "SaleLine" l JOIN "Sale" s ON s.id = l."saleId"
    WHERE ${Prisma.join(conditions, " AND ")}`;
  const direction = order === "oldest" ? Prisma.sql`ASC` : Prisma.sql`DESC`;
  return db.$transaction(
    async (tx) => {
      const [{ count }] = await tx.$queryRaw<{ count: number }[]>`
      SELECT count(*)::integer AS count ${matching}`;
      const cursor = boundedPage(count, page, 10);
      const matches = await tx.$queryRaw<WorkRow[]>`
      SELECT l.id, l.name, l.progress::text, l."saleId", s.number, s.plate, s."createdAt"
      ${matching} ORDER BY s."createdAt" ${direction}, s.id, l.id
      LIMIT 10 OFFSET ${cursor.skip}`;
      const rows = matches.map(
        ({ saleId, number, plate, createdAt, ...job }) => ({
          ...job,
          sale: { id: saleId, number, plate, createdAt },
        }),
      );
      return { rows, count, page: cursor.page, pages: cursor.pages };
    },
    { isolationLevel: "RepeatableRead" },
  );
}
