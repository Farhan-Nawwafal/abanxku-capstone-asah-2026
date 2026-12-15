import historical from "../../data/historical-analytics.json";
import { db } from "./db";
import { dayBounds, localDate } from "../lib/format";
const jakartaHour = new Intl.DateTimeFormat("en-GB", {
  hour: "2-digit",
  timeZone: "Asia/Jakarta",
});
type Item = { id: string; name: string; category: string; kind: string };
type RecordLine = {
  transaction: string;
  date: string;
  hour: number;
  item: Item;
  quantity: number;
  revenue: number;
  cogs: number;
};
export type AnalyticsFilters = {
  source: string;
  from: string;
  to: string;
  category?: string;
  status?: string;
};
export async function analytics(filters: AnalyticsFilters) {
  let lines: RecordLine[] = [];
  let stock: Array<{ balance: number; minimum: number; category: string }> = [];
  let expenses: Array<{ date: string; amount: number }> = [];
  let categories: string[] = [];
  const transactionMeta = new Map<string, { date: string; hour: number }>();
  if (filters.source === "historical") {
    categories = [...new Set(historical.items.map((i) => i.category))].sort();
    for (const [
      transactionIndex,
      itemIndex,
      quantity,
      revenue,
      cogs,
    ] of historical.lines) {
      const tx = historical.transactions[transactionIndex];
      const date = String(tx[0]);
      const item = historical.items[itemIndex];
      if (
        date < filters.from ||
        date > filters.to ||
        (filters.category && item.category !== filters.category) ||
        (filters.status && filters.status !== "all" && tx[2] !== filters.status)
      )
        continue;
      const transaction = String(transactionIndex);
      transactionMeta.set(transaction, { date, hour: Number(tx[1]) });
      lines.push({
        transaction,
        date,
        hour: Number(tx[1]),
        item,
        quantity,
        revenue,
        cogs,
      });
    }
    // Snapshot at 31 Dec 2025, deliberately independent from transaction date filter.
    stock = historical.historicalStock.filter(
      (s) => !filters.category || s.category === filters.category,
    );
    expenses = historical.expenseDays
      .filter((r) => String(r[0]) >= filters.from && String(r[0]) <= filters.to)
      .map((r) => ({
        date: String(r[0]),
        amount: Number(r[1]) + Number(r[2]) + Number(r[3]),
      }));
  } else {
    const [sales, products, out] = await db.$transaction(
      [
        db.sale.findMany({
          where: {
            status: "PAID",
            paidAt: {
              gte: dayBounds(filters.from).gte,
              lt: dayBounds(filters.to).lt,
            },
          },
          select: {
            id: true,
            paidAt: true,
            subtotal: true,
            discount: true,
            lines: {
              select: {
                productId: true,
                name: true,
                category: true,
                kind: true,
                quantity: true,
                cost: true,
                subtotal: true,
              },
            },
          },
        }),
        db.product.findMany({
          where: { active: true, needsReview: false },
          select: { stock: true, minStock: true, category: true },
        }),
        db.cashEntry.findMany({
          where: {
            kind: "EXPENSE",
            date: { gte: filters.from, lte: filters.to },
          },
          select: { date: true, amount: true },
        }),
      ],
      { isolationLevel: "RepeatableRead" },
    );
    categories = [
      ...new Set([
        ...products.map((p) => p.category),
        ...sales.flatMap((sale) => sale.lines.map((line) => line.category)),
        "Jasa Servis",
      ]),
    ].sort();
    stock = products
      .filter((p) => !filters.category || p.category === filters.category)
      .map((p) => ({
        balance: p.stock,
        minimum: p.minStock,
        category: p.category,
      }));
    expenses = out;
    lines = sales.flatMap((s) => {
      const selected = filters.category
        ? s.lines.filter((l) => l.category === filters.category)
        : s.lines;
      if (!selected.length || !s.paidAt) return [];
      const date = localDate(s.paidAt);
      const hour = Number(jakartaHour.format(s.paidAt));
      transactionMeta.set(s.id, { date, hour });
      return selected.map((l) => ({
        transaction: s.id,
        date,
        hour,
        item: {
          id: l.productId ?? l.name,
          name: l.name,
          category: l.category,
          kind: l.kind,
        },
        quantity: l.quantity,
        revenue:
          l.subtotal -
          (s.subtotal ? (s.discount * l.subtotal) / s.subtotal : 0),
        cogs: l.quantity * l.cost,
      }));
    });
  }
  const categoryTotals = new Map<string, number>();
  const itemTotals = new Map<
    string,
    { id: string; name: string; units: number; revenue: number }
  >();
  const months = new Map<
    string,
    { name: string; income: number; expense: number }
  >();
  const baskets = new Map<string, Set<string>>();
  let revenue = 0,
    cogs = 0,
    units = 0;
  for (let month = filters.from.slice(0, 7); month <= filters.to.slice(0, 7);) {
    months.set(month, { name: month, income: 0, expense: 0 });
    const [year, m] = month.split("-").map(Number);
    month =
      m === 12 ? `${year + 1}-01` : `${year}-${String(m + 1).padStart(2, "0")}`;
    if (months.size > 120) break;
  }
  for (const l of lines) {
    revenue += l.revenue;
    cogs += l.cogs;
    units += l.quantity;
    categoryTotals.set(
      l.item.category,
      (categoryTotals.get(l.item.category) ?? 0) + l.revenue,
    );
    const item = itemTotals.get(l.item.id) ?? {
      id: l.item.id,
      name: l.item.name,
      units: 0,
      revenue: 0,
    };
    item.units += l.quantity;
    item.revenue += l.revenue;
    itemTotals.set(l.item.id, item);
    const month = months.get(l.date.slice(0, 7));
    if (month) month.income += l.revenue;
    const basket = baskets.get(l.transaction) ?? new Set<string>();
    basket.add(l.item.id);
    baskets.set(l.transaction, basket);
  }
  for (const e of expenses) {
    const month = months.get(e.date.slice(0, 7));
    if (month) month.expense += e.amount;
  }
  const weekdays = [
    "Senin",
    "Selasa",
    "Rabu",
    "Kamis",
    "Jumat",
    "Sabtu",
    "Minggu",
  ].map((name) => ({ name, value: 0 }));
  const hours = Array.from({ length: 24 }, (_, h) => ({
    name: `${String(h).padStart(2, "0")}.00`,
    value: 0,
  }));
  for (const tx of transactionMeta.values()) {
    weekdays[(new Date(tx.date + "T12:00:00Z").getUTCDay() + 6) % 7].value++;
    hours[tx.hour].value++;
  }
  const topItems = [...itemTotals.values()].sort((a, b) => b.units - a.units);
  const frequency = new Map<string, number>();
  const pairs = new Map<string, number>();
  for (const basket of baskets.values()) {
    for (const id of basket) frequency.set(id, (frequency.get(id) ?? 0) + 1);
    const ids = [...basket].sort();
    for (let a = 0; a < ids.length; a++)
      for (let b = a + 1; b < ids.length; b++) {
        const key = ids[a] + "|" + ids[b];
        pairs.set(key, (pairs.get(key) ?? 0) + 1);
      }
  }
  const pairCount = (a: string, b: string) =>
    a === b
      ? (frequency.get(a) ?? 0)
      : (pairs.get([a, b].sort().join("|")) ?? 0);
  const topPairs = [...pairs.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 12)
    .map(([key, count]) => {
      const [a, b] = key.split("|");
      return {
        a: itemTotals.get(a)!,
        b: itemTotals.get(b)!,
        count,
        confidence: (count / (frequency.get(a) || 1)) * 100,
        support: (count / (baskets.size || 1)) * 100,
      };
    });
  // The source notebook builds the matrix from the strongest bundles, not the
  // best-selling items. Keep at most 12 unique items; fill sparse data with singles.
  const topIds = [
    ...new Set([
      ...topPairs.flatMap((pair) => [pair.a.id, pair.b.id]),
      ...topItems.map((item) => item.id),
    ]),
  ]
    .slice(0, 12)
    .sort((a, b) =>
      itemTotals.get(a)!.name.localeCompare(itemTotals.get(b)!.name, "id"),
    );
  const transactions = transactionMeta.size;
  return {
    source: filters.source,
    from: filters.from,
    to: filters.to,
    categories,
    revenue,
    cogs,
    grossProfit: revenue - cogs,
    units,
    transactions,
    margin: revenue ? ((revenue - cogs) / revenue) * 100 : 0,
    aov: transactions ? revenue / transactions : 0,
    categoryRevenue: [...categoryTotals]
      .map(([name, value]) => ({ name, value }))
      .sort((a, b) => b.value - a.value),
    topItems: topItems.slice(0, 10),
    months: [...months.values()],
    weekdays,
    hours: hours.filter((h, index) => h.value || (index >= 8 && index <= 18)),
    stock: [
      {
        name: "Kritis",
        value: stock.filter((s) => s.balance <= s.minimum).length,
      },
      {
        name: "Aman",
        value: stock.filter((s) => s.balance > s.minimum).length,
      },
    ],
    negativeStock: stock.filter((s) => s.balance < 0).length,
    stockAsOf: filters.source === "historical" ? "2025-12-31" : localDate(),
    matrix: topIds.map((a) => ({
      name: itemTotals.get(a)!.name,
      cells: topIds.map((b) => (a === b ? 0 : pairCount(a, b))),
    })),
    topPairs,
    expenseScope:
      "Seluruh kategori usaha; pengeluaran tidak dialokasikan per kategori barang.",
    warnings:
      filters.source === "historical"
        ? historical.meta.warnings
        : [
            "Data operasional aplikasi. Profit kotor = penjualan setelah diskon − HPP; belum dikurangi ongkos dan beban operasional.",
          ],
  };
}
export type Analytics = Awaited<ReturnType<typeof analytics>>;
