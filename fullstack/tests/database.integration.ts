import { before, after, test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { Client } from "pg";
import { db } from "../src/backend/db";
import { activeSessions, endOtherSessions } from "../src/backend/account-sessions";
import { hashPassword, hashToken, randomToken } from "../src/backend/password";
import * as service from "../src/backend/services";
import { analytics } from "../src/backend/analytics";
import { ownerInsight } from "../src/backend/key-insights";
import { operationsReview } from "../src/backend/operations";
import { getSettings, saveSettings } from "../src/backend/settings";
import { settingsDefaults } from "../src/lib/settings-contract";
import {
  saleHistory,
  financeHistory,
  stockHistory,
} from "../src/backend/history";
import { inbox, markNotificationsRead } from "../src/backend/notifications";
import { processModelJob, processStockEvents } from "../src/backend/model-worker";
import { stockWorkerHealth } from "../src/backend/system-health";
import { runStockModel, targetWeek } from "../src/backend/stock-model";
import { assistantRequest, assistantResult } from "../src/backend/model-jobs";
import { assistantHistory, saveModelAnswer } from "../src/backend/assistant-history";
import { modelOutputSchema } from "../src/lib/model-contract";
import { withRowActor } from "../src/backend/row-access";
import { resolve } from "node:path";
import { localDate } from "../src/lib/format";
import {
  catalogPriceReview,
  PriceReviewRequired,
  receiptPriceReview,
} from "../src/lib/catalog-price-review";

if (
  process.env.INTEGRATION_TEST_DATABASE !== "true" ||
  !new URL(process.env.DATABASE_URL!).pathname.endsWith("_test")
) {
  throw new Error("Refusing to mutate a non-test database.");
}
let owner: string, product: string, mechanic: string, draft: string;
const today = localDate();
function sale(quantity = 1, status: "DRAFT" | "PAID" = "PAID") {
  return {
    requestKey: randomUUID(),
    customer: "Pelanggan uji",
    discount: 0,
    status,
    method: "CASH",
    tendered: 1000000,
    lines: [
      {
        kind: "product",
        productId: product,
        name: "untrusted client name",
        quantity,
        price: 1,
      },
    ],
  };
}
before(async () => {
  // The database name guard above is mandatory before test-only cleanup.
  await db.$executeRawUnsafe(
    'TRUNCATE "AuditLog", "CashClose", "CashEntry", "WagePayment", "SaleLine", "Sale", "StockMovement", "Product", "Mechanic", "Session", "PasswordReset", "LoginAttempt", "User" CASCADE',
  );
  owner = (
    await db.user.create({
      data: {
        name: "Pemilik uji",
        email: "owner@example.test",
        passwordHash: "not-a-login-hash",
        role: "OWNER",
        status: "ACTIVE",
      },
    })
  ).id;
  product = (
    await service.createProduct(
      {
        sku: "TEST-001",
        name: "Oli uji",
        category: "Oli",
        location: "A-1",
        buyPrice: 20000,
        sellPrice: 30000,
        stock: 10,
        minStock: 2,
        unit: "botol",
      },
      owner,
    )
  ).id;
  mechanic = (
    await service.createMechanic(
      {
        name: "Montir uji",
        specialty: "Servis",
        phone: "",
        dailyMinimum: 35000,
      },
      owner,
    )
  ).id;
});
after(async () => {
  await db.$disconnect();
});

test("uji prediksi tanpa tugas memeriksa layanan tanpa mengubah data bengkel", async (t) => {
  const counts = () =>
    Promise.all([
      db.product.count(),
      db.stockMovement.count(),
      db.sale.count(),
      db.modelJob.count(),
      db.notification.count(),
    ]);
  const initial = await counts();
  const previous = process.env.MODEL_SERVICE_URL;
  t.after(() => {
    if (previous === undefined) delete process.env.MODEL_SERVICE_URL;
    else process.env.MODEL_SERVICE_URL = previous;
  });
  delete process.env.MODEL_SERVICE_URL;
  assert.equal((await stockWorkerHealth()).status, "unknown");
  process.env.MODEL_SERVICE_URL = "http://localhost:8000";
  let valid = false;
  const fetch = t.mock.method(
    globalThis,
    "fetch",
    async (request: Request) => {
      const input = await request.json();
      assert.equal(input.kode_barang, "UJI-KONEKSI");
      if (!valid) return Response.json({ status: "ok" });
      return Response.json({
        kode_barang: input.kode_barang,
        minggu_target: input.tanggal_target,
        jumlah_rekomendasi_beli: 13,
        prediksi_permintaan_mingguan: 2.47,
        model: "uji",
      });
    },
  );
  assert.equal((await stockWorkerHealth()).status, "failed");
  valid = true;
  assert.equal((await stockWorkerHealth()).status, "tested");
  assert.equal(fetch.mock.callCount(), 2);
  assert.deepEqual(await counts(), initial);
});

test("pemilik dapat mewarisi, mengganti, dan mengosongkan alamat dasbor", async () => {
  const where = { id: "workshop" };
  const settings = await getSettings();
  const row = await db.workshopSettings.findUnique({ where });
  try {
    await db.workshopSettings.upsert({
      where,
      create: { ...where, streamlitUrl: null },
      update: { streamlitUrl: null },
    });
    assert.equal(
      (await getSettings()).streamlitUrl,
      settingsDefaults.streamlitUrl,
    );
    await saveSettings(
      { ...settings, streamlitUrl: settingsDefaults.streamlitUrl },
      owner,
    );
    assert.equal(
      (await db.workshopSettings.findUniqueOrThrow({ where })).streamlitUrl,
      null,
    );
    const custom = "https://dasbor-tim.example.test/";
    await saveSettings({ ...settings, streamlitUrl: custom }, owner);
    assert.equal((await getSettings()).streamlitUrl, custom);
    await saveSettings({ ...settings, streamlitUrl: "" }, owner);
    assert.equal((await getSettings()).streamlitUrl, "");
    assert.equal(
      (await db.workshopSettings.findUniqueOrThrow({ where })).streamlitUrl,
      "",
    );
  } finally {
    if (row) {
      await db.workshopSettings.update({
        where,
        data: { streamlitUrl: row.streamlitUrl },
      });
    } else {
      await db.workshopSettings.delete({ where });
    }
  }
});

test("draf dan pekerjaan selesai tidak mencatat kas; harga berasal dari server", async () => {
  const result = await service.createSale(sale(2, "DRAFT"), owner);
  draft = result.id;
  assert.equal(result.total, 60000);
  assert.equal(result.lines[0].name, "Oli uji");
  assert.equal(
    (await db.product.findUniqueOrThrow({ where: { id: product } })).stock,
    10,
  );
  assert.equal(await db.cashEntry.count(), 0);
  assert.equal((await service.completeSale(draft, owner)).status, "COMPLETED");
  assert.equal(await db.cashEntry.count(), 0);
});
test("peringatan nota selesai muncul sebelum kas diterima", async () => {
  const actor = { id: owner, role: "OWNER" } as const;
  const review = await operationsReview(actor, today);
  assert.ok(!Array.isArray(review));
  assert.equal(review.income, 0);
  assert.equal(review.unpaid, 1);
  assert.equal(review.queue[0].id, draft);
  assert.equal(review.queue[0].status, "COMPLETED");
  assert.equal(review.queue[0].date, today);
  const items = await operationsReview(actor, today, "stock");
  assert.ok(Array.isArray(items));
  assert.equal(items.find((row) => row.id === product)?.sold, 0);
});
test("pembayaran bersamaan idempotent: stok dan kas berubah tepat sekali", async () => {
  await assert.rejects(service.paySale(draft, {
    method: "CASH", tendered: 60000, expectedUpdatedAt: new Date(0).toISOString(),
  }, owner), /Nota sudah berubah/);
  const results = await Promise.all([
    service.paySale(draft, { method: "CASH", tendered: 60000 }, owner),
    service.paySale(draft, { method: "CASH", tendered: 70000 }, owner),
  ]);
  assert.ok(results.every((s) => s.status === "PAID"));
  assert.equal(
    (await db.product.findUniqueOrThrow({ where: { id: product } })).stock,
    8,
  );
  assert.equal(await db.cashEntry.count({ where: { saleId: draft } }), 1);
  assert.equal(
    await db.stockMovement.count({
      where: { productId: product, kind: "OUT" },
    }),
    1,
  );
});
test("pelunasan menghapus peringatan dan memasukkan unit terjual sekali", async () => {
  const actor = { id: owner, role: "OWNER" } as const;
  const review = await operationsReview(actor, today);
  assert.ok(!Array.isArray(review));
  assert.equal(review.income, 60000);
  assert.equal(review.unpaid, 0);
  assert.equal(review.discrepancies, 0);
  const items = await operationsReview(actor, today, "stock");
  assert.ok(Array.isArray(items));
  const signal = items.find((row) => row.id === product);
  assert.ok(signal);
  assert.equal(signal.sold, 2);
  assert.equal(signal.balance, 8);
  assert.equal(signal.daysLeft, 4);
  assert.equal(signal.idle, false);
});
test("stok tidak cukup membatalkan seluruh nota dan pencatatan kas", async () => {
  const count = await db.sale.count();
  await assert.rejects(service.createSale(sale(9), owner), /Stok/);
  assert.equal(await db.sale.count(), count);
  assert.equal(
    (await db.product.findUniqueOrThrow({ where: { id: product } })).stock,
    8,
  );
});
test("dua kasir tidak dapat menjual stok terakhir dua kali", async () => {
  const result = await Promise.allSettled([
    service.createSale(sale(5), owner),
    service.createSale(sale(5), owner),
  ]);
  assert.equal(result.filter((r) => r.status === "fulfilled").length, 1);
  assert.equal(result.filter((r) => r.status === "rejected").length, 1);
  assert.equal(
    (await db.product.findUniqueOrThrow({ where: { id: product } })).stock,
    3,
  );
});
test("retry requestKey mengembalikan nota yang sama", async () => {
  const input = sale(1);
  const a = await service.createSale(input, owner);
  const b = await service.createSale(input, owner);
  assert.equal(a.id, b.id);
  const key = { requestKey: input.requestKey };
  assert.equal((await service.confirmSale(owner, key)).sale?.id, a.id);
  assert.equal((await service.confirmSale(owner, { saleId: a.id })).sale?.status, "PAID");
  assert.equal((await service.confirmSale("other", key)).sale, null);
  await assert.rejects(service.confirmSale(owner, { ...key, saleId: a.id }));
  await assert.rejects(service.createSale(sale(1), owner, true), /Harga.*berubah/);
  const over = sale(2, "DRAFT");
  over.lines[0].price = 30000;
  over.lines.push({ ...over.lines[0] });
  await assert.rejects(service.createSale(over, owner, true), /Stok/);
  assert.equal(
    (await db.product.findUniqueOrThrow({ where: { id: product } })).stock,
    2,
  );
});
test("penerimaan stok menghitung biaya rata-rata dan mencatat pengeluaran", async () => {
  const before = await db.product.findUniqueOrThrow({ where: { id: product } });
  const input = {
    quantity: 2,
    cost: 40000,
    supplier: "Supplier uji",
    note: "",
    requestKey: randomUUID(),
  };
  await assert.rejects(
    service.receiveStock(product, input, owner),
    PriceReviewRequired,
  );
  assert.equal(
    (await db.product.findUniqueOrThrow({ where: { id: product } })).stock,
    before.stock,
  );
  const confirmed = {
    ...input,
    priceConfirmation: receiptPriceReview(before, input.cost)!.key,
  };
  const [result, retried] = await Promise.all(
    [1, 2].map(() => service.receiveStock(product, confirmed, owner)),
  );
  assert.equal(result.stock, retried.stock);
  await assert.rejects(
    service.receiveStock(product, { ...confirmed, quantity: 1 }, owner),
    /rincian berbeda/,
  );
  assert.equal(result.stock, 4);
  assert.equal(result.buyPrice, 30000);
  const receipt = await db.stockMovement.findFirstOrThrow({
    where: { productId: product, kind: "IN" },
    include: { purchaseExpense: true },
  });
  assert.equal(receipt.recordedById, owner);
  assert.equal(receipt.supplier, "Supplier uji");
  assert.equal(receipt.purchaseDate, today);
  assert.equal(receipt.unitCost, 40000);
  assert.equal(receipt.purchaseExpense?.recordedById, owner);
  assert.equal(
    receipt.purchaseExpense?.amount,
    receipt.quantity * receipt.unitCost,
  );
  assert.equal(
    (
      await db.cashEntry.findFirstOrThrow({
        where: { category: "Pembelian stok" },
      })
    ).amount,
    80000,
  );
});
test("analisis live mengikuti nota lunas, HPP snapshot, dan pengeluaran", async () => {
  // Changing today's catalogue must not remove a past sale's category filter.
  await db.product.update({
    where: { id: product },
    data: { category: "Pelumas" },
  });
  const a = await analytics({ source: "live", from: today, to: today });
  assert.ok(a.categories.includes("Oli"));
  assert.ok(a.categories.includes("Pelumas"));
  assert.equal(a.transactions, 3);
  assert.equal(a.units, 8);
  assert.equal(a.revenue, 240000);
  assert.equal(a.cogs, 160000);
  assert.equal(a.grossProfit, 80000);
  assert.equal(
    a.months.reduce((n, m) => n + m.expense, 0),
    80000,
  );
  assert.equal(
    a.categoryRevenue.reduce((n, c) => n + c.value, 0),
    a.revenue,
  );
});
test("ongkos hari sepi minimum Rp35.000, bonus dan pembayaran tidak berganda", async () => {
  const result = await service.payWage(
    mechanic,
    { date: today, bonus: 5000 },
    owner,
  );
  assert.equal(result.earned, 0);
  assert.equal(result.total, 40000);
  await assert.rejects(
    service.payWage(mechanic, { date: today, bonus: 0 }, owner),
    /sudah dibayar/,
  );
  assert.equal(await db.cashEntry.count({ where: { wageId: result.id } }), 1);
});
test("NOTIFY diterima setelah commit, rollback tidak mengirim perubahan", async () => {
  const listener = new Client({ connectionString: process.env.DATABASE_URL });
  await listener.connect();
  await listener.query("LISTEN workshop_changes");
  let count = 0;
  listener.on("notification", () => count++);
  const beforeMove = await db.product.findUniqueOrThrow({ where: { id: product } });
  await service.moveProduct(product, "B-1", owner, beforeMove.updatedAt.toISOString());
  await assert.rejects(
    service.moveProduct(product, "B-3", owner, "2001-01-01T00:00:00.000Z"),
    /Periksa lokasi terbaru/,
  );
  assert.equal((await db.product.findUniqueOrThrow({ where: { id: product } })).location, "B-1");
  await assert.rejects(
    service.moveProduct(product, " b-\u200b1 ", owner),
    /Pilih lokasi yang berbeda/,
  );
  await new Promise((resolve) => setTimeout(resolve, 100));
  assert.equal(count, 1);
  await assert.rejects(
    service.transaction(async (tx) => {
      await tx.product.update({
        where: { id: product },
        data: { location: "C-1" },
      });
      throw new Error("Rollback test");
    }),
  );
  await new Promise((resolve) => setTimeout(resolve, 100));
  assert.equal(count, 1);
  await listener.end();
});
test("constraint database menolak stok negatif", async () => {
  await assert.rejects(
    db.product.update({ where: { id: product }, data: { stock: -1 } }),
  );
  assert.equal(
    (await db.product.findUniqueOrThrow({ where: { id: product } })).stock,
    4,
  );
});
test("ringkasan ruang kerja memuat katalog dan membaca riwayat hanya saat dibuka", async () => {
  const detail = await service.snapshot("OWNER", owner);
  const workspace = await service.snapshot("OWNER", owner, "workspace");
  const item = detail.products.find((p) => p.id === product)!;
  assert.ok(item.movements.length > 0);
  assert.deepEqual(
    workspace.products,
    detail.products.map(({ movements, ...fields }) => {
      assert.ok(Array.isArray(movements));
      return fields;
    }),
  );
  assert.deepEqual(workspace.cash, []);
  assert.ok(workspace.mechanics.every((m) => m.wages.length === 0));
  assert.deepEqual(workspace.cashSummary, detail.cashSummary);
  assert.deepEqual(workspace.dailySales, detail.dailySales);
  const history = await stockHistory(product, { page: "1" });
  assert.deepEqual(
    history.items.map((m) => m.id).sort(),
    item.movements.map((m) => m.id).sort(),
  );
  const mechanicView = await service.snapshot(
    "MECHANIC",
    undefined,
    "workspace",
  );
  assert.deepEqual(mechanicView.cashSummary, { balance: 0, cashBalance: 0 });
  assert.deepEqual(mechanicView.mechanics, []);
  assert.deepEqual(mechanicView.sales, []);
  assert.deepEqual(mechanicView.dailySales, []);
  assert.ok(
    mechanicView.products.every(
      (p) => p.buyPrice === 0 && p.movements.length === 0,
    ),
  );
});
test("snapshot menghitung seluruh nota di luar batas daftar dan menyaring akses montir", async () => {
  const key = `snapshot-${randomUUID()}`;
  const before = await service.snapshot("OWNER");
  await db.sale.createMany({
    data: Array.from({ length: 501 }, (_, i) => ({
      number: `${key}-${i}`,
      requestKey: `${key}-${i}`,
      customer: "Uji populasi",
      status: "PAID",
      subtotal: 100,
      total: 100,
      tendered: 100,
      userId: owner,
      paidAt: new Date(`${today}T00:05:00+07:00`),
    })),
  });
  try {
    const ownerSnapshot = await service.snapshot("OWNER");
    assert.equal(ownerSnapshot.sales.length, 20);
    const original = before.dailySales.find((row) => row.date === today)!;
    const latest = ownerSnapshot.dailySales.find((row) => row.date === today)!;
    assert.equal(latest.count, original.count + 501);
    assert.equal(latest.revenue, original.revenue + 50100);
    const restricted = await service.snapshot("MECHANIC");
    assert.deepEqual(restricted.sales, []);
    assert.deepEqual(restricted.cash, []);
    assert.deepEqual(restricted.closes, []);
    assert.deepEqual(restricted.dailySales, []);
    assert.ok(restricted.products.every((item) => item.buyPrice === 0));
  } finally {
    await db.sale.deleteMany({ where: { requestKey: { startsWith: key } } });
  }
});
test("buku kas pribadi menyaring baris, saldo, dan total dengan identitas kasir", async () => {
  const cashier = await db.user.create({
    data: {
      email: randomUUID() + "@example.test",
      name: "Kasir pribadi",
      role: "CASHIER",
      status: "ACTIVE",
      passwordHash: "unusable",
    },
  });
  try {
    const entry = await service.createCash(
      {
        kind: "INCOME",
        category: "Lainnya",
        description: "Uji buku pribadi",
        amount: 17000,
        method: "CASH",
        date: today,
      },
      cashier.id,
    );
    const ledger = await financeHistory({ from: today, to: today }, cashier.id);
    const summary = await operationsReview({ id: cashier.id, role: "CASHIER" }, today);
    assert.ok(!Array.isArray(summary));
    assert.equal(summary.income, 17000);
    assert.equal(summary.expense, 0);
    assert.deepEqual(summary.flagged, []);
    const view = await service.snapshot("CASHIER", cashier.id);
    const workspace = await service.snapshot(
      "CASHIER",
      cashier.id,
      "workspace",
    );
    assert.deepEqual(workspace.cash, []);
    assert.deepEqual(workspace.cashSummary, view.cashSummary);
    assert.deepEqual(workspace.dailySales, []);
    assert.deepEqual(
      ledger.items.map((i) => i.id),
      [entry.id],
    );
    assert.equal(ledger.income, 17000);
    assert.equal(ledger.expense, 0);
    assert.deepEqual(
      view.cash.map((i) => i.id),
      [entry.id],
    );
    assert.equal(view.cashSummary.cashBalance, 17000);
    assert.equal(view.settings.streamlitUrl, "");
  } finally {
    await db.cashEntry.deleteMany({ where: { recordedById: cashier.id } });
    await db.auditLog.deleteMany({ where: { userId: cashier.id } });
    await db.user.delete({ where: { id: cashier.id } });
  }
});
test("histori berhalaman tidak mengubah total dan filter berlaku di server", async () => {
  const q = await saleHistory({ page: "1", status: "PAID" });
  assert.ok(q.items.every((row) => row.status === "PAID"));
  const invalid = await saleHistory({ page: "1", query: "does-not-exist" });
  assert.equal(invalid.count, 0);
  const ledger = await financeHistory({
    from: today,
    to: today,
    method: "CASH",
  });
  const entries = await db.cashEntry.findMany({
    where: { date: today, method: "CASH" },
  });
  assert.deepEqual(ledger.methods.CASH, {
    income: ledger.income, expense: ledger.expense, count: entries.length,
  });
  assert.equal(ledger.methods.QRIS.count + ledger.methods.TRANSFER.count, 0);
  const annual = await financeHistory({ period: "yearly", group: "auto" });
  const breakdown = Object.values(annual.methods);
  for (const key of ["income", "expense", "count"] as const) {
    assert.equal(breakdown.reduce((n,row) => n + row[key], 0),
      key === "count" ? annual.total : annual[key]);
  }
  assert.equal(annual.count, annual.groups[0]?.[1].count ?? 0);
  assert.ok(annual.items.every(entry => entry.date.startsWith(annual.groups[0][0])));
  assert.equal(
    ledger.income - ledger.expense,
    entries.reduce(
      (n, e) => n + (e.kind === "INCOME" ? e.amount : -e.amount),
      0,
    ),
  );
});
test("constraint menolak pembayaran kurang, kas tanpa referensi, dan stok tanpa histori", async () => {
  const paid = await db.sale.findFirstOrThrow({
    where: { status: "PAID", total: { gt: 0 } },
  });
  await assert.rejects(
    db.sale.update({ where: { id: paid.id }, data: { tendered: 0 } }),
  );
  await assert.rejects(
    db.cashEntry.create({
      data: {
        date: today,
        category: "Penjualan",
        description: "Invalid reference",
        kind: "INCOME",
        amount: 1,
      },
    }),
  );
  await assert.rejects(
    db.product.update({
      where: { id: product },
      data: { stock: { increment: 1 } },
    }),
  );
});
test("pembayaran bulanan mencakup seluruh hari dan menolak periode tumpang tindih", async () => {
  const m = await service.createMechanic(
    {
      name: "Uji bulanan",
      specialty: "Servis",
      phone: "",
      dailyMinimum: 35000,
      payCycle: "MONTHLY",
      monthlyMinimum: 900000,
    },
    owner,
  );
  let paymentId = "";
  try {
    const payment = await service.payWage(
      m.id,
      { date: "2024-02-15", cycle: "MONTHLY", bonus: 50000 },
      owner,
    );
    paymentId = payment.id;
    assert.equal(payment.periodStart, "2024-02-01");
    assert.equal(payment.date, "2024-02-29");
    assert.equal(payment.total, 950000);
    assert.equal(await db.wageDay.count({ where: { paymentId } }), 29);
    await assert.rejects(
      service.payWage(
        m.id,
        { date: "2024-02-01", cycle: "MONTHLY", bonus: 0 },
        owner,
      ),
      /sudah dibayar/,
    );
    await db.mechanic.update({
      where: { id: m.id },
      data: { payCycle: "DAILY" },
    });
    await assert.rejects(
      service.payWage(
        m.id,
        { date: "2024-02-15", cycle: "DAILY", bonus: 0 },
        owner,
      ),
      /sudah dibayar/,
    );
  } finally {
    await db.$transaction(async (tx) => {
      await tx.cashEntry.deleteMany({ where: { wageId: paymentId } });
      await tx.wagePayment.deleteMany({ where: { mechanicId: m.id } });
      await tx.mechanic.delete({ where: { id: m.id } });
    });
  }
});
test("notifikasi dan hasil model terisolasi per penerima, termasuk role PostgreSQL terbatas", async () => {
  const u = await db.user.create({
    data: {
      name: "Montir privasi",
      email: "privacy@example.test",
      passwordHash: "not-a-login-hash",
      role: "MECHANIC",
      status: "ACTIVE",
      mechanicId: mechanic,
    },
  });
  await service.moveProduct(product, "B-2", owner);
  const own = await inbox(u.id);
  assert.ok(own.items.length > 0);
  const privateOwner = (await inbox(owner)).items.find(
    (n) => n.category !== "stok",
  )!;
  assert.ok(privateOwner);
  assert.equal((await markNotificationsRead(u.id, privateOwner.id)).count, 0);
  const client = new Client({ connectionString: process.env.DATABASE_URL });
  await client.connect();
  const role = "rls_test_" + randomUUID().replaceAll("-", "");
  try {
    await client.query("BEGIN");
    await client.query(`CREATE ROLE ${role} NOLOGIN NOSUPERUSER NOBYPASSRLS`);
    await client.query(`GRANT USAGE ON SCHEMA public TO ${role}`);
    await client.query(`GRANT SELECT, UPDATE ON "Notification" TO ${role}`);
    await client.query(`SET LOCAL ROLE ${role}`);
    assert.equal(
      (await client.query('SELECT id FROM "Notification"')).rowCount,
      0,
    );
    await client.query("SELECT set_config('yonk.user_id', $1, true)", [u.id]);
    const visible = await client.query('SELECT "userId" FROM "Notification"');
    assert.ok(visible.rowCount! > 0);
    assert.ok(visible.rows.every((r) => r.userId === u.id));
    assert.equal(
      (
        await client.query(
          'UPDATE "Notification" SET "readAt" = NOW() WHERE id = $1',
          [privateOwner.id],
        )
      ).rowCount,
      0,
    );
  } finally {
    await client.query("ROLLBACK");
    await client.end();
  }
  const previous = {
    executable: process.env.MODEL_EXECUTABLE,
    args: process.env.MODEL_ARGS,
  };
  process.env.MODEL_EXECUTABLE = process.execPath;
  process.env.MODEL_ARGS = JSON.stringify([
    resolve("tests/fixtures/model-adapter.cjs"),
  ]);
  try {
    const job = await withRowActor(u.id, (tx) =>
      tx.modelJob.create({
        data: {
          userId: u.id,
          eventKey: "model-fixture",
          input: {
            version: "1",
            actor: { role: "MECHANIC", mechanicId: mechanic },
          },
        },
      }),
    );
    assert.equal(await processModelJob(), true);
    assert.equal(
      (
        await withRowActor(u.id, (tx) =>
          tx.modelJob.findUniqueOrThrow({ where: { id: job.id } }),
        )
      ).status,
      "SUCCEEDED",
    );
    const findings = (await inbox(u.id)).items.filter(
      (n) => n.source === "MODEL",
    );
    assert.equal(findings.length, 1);
    assert.equal(findings[0].category, "stok");
  } finally {
    if (previous.executable === undefined) delete process.env.MODEL_EXECUTABLE;
    else process.env.MODEL_EXECUTABLE = previous.executable;
    if (previous.args === undefined) delete process.env.MODEL_ARGS;
    else process.env.MODEL_ARGS = previous.args;
  }
});
test("pertanyaan manual membatasi antrean bersamaan dan mengembalikan hasil sesuai akun", async () => {
  const user = await db.user.findUniqueOrThrow({
    where: { email: "privacy@example.test" },
  });
  const previous = {
    executable: process.env.MODEL_EXECUTABLE,
    args: process.env.MODEL_ARGS,
  };
  process.env.MODEL_EXECUTABLE = process.execPath;
  process.env.MODEL_ARGS = JSON.stringify([
    resolve("tests/fixtures/model-adapter.cjs"),
  ]);
  try {
    const questions = await Promise.allSettled(
      Array.from({ length: 4 }, () =>
        assistantRequest(user, "Ringkas pekerjaan saya"),
      ),
    );
    const ids: string[] = [];
    for (const result of questions) {
      if (result.status === "fulfilled") {
        assert.equal(result.value.mode, "queued");
        assert.equal(result.value.showStock, false);
        assert.ok(result.value.jobId);
        ids.push(result.value.jobId);
      } else {
        assert.equal(result.reason.status, 429);
      }
    }
    assert.equal(ids.length, 3);
    assert.equal(await processModelJob(), true);
    const completed = await withRowActor(user.id, (tx) =>
      tx.modelJob.findFirstOrThrow({
        where: { id: { in: ids }, status: "SUCCEEDED" },
        select: { id: true },
      }),
    );
    const result = await assistantResult(user.id, completed.id);
    const output = modelOutputSchema.parse(result.output);
    assert.equal(output.modelVersion, "protocol-test");
    assert.deepEqual(
      output.findings.map((f) => f.category),
      ["stok"],
    );
    await assert.rejects(assistantResult(owner, completed.id), { status: 404 });
    const restock = await assistantRequest(
      user,
      "Apa saja barang yang perlu direstok?",
    );
    assert.equal(restock.mode, "queued");
    assert.equal(restock.showStock, true);
    for (let i = 0; i < ids.length; i++)
      assert.equal(await processModelJob(), true);
    assert.equal(await processModelJob(), false);
  } finally {
    if (previous.executable === undefined) delete process.env.MODEL_EXECUTABLE;
    else process.env.MODEL_EXECUTABLE = previous.executable;
    if (previous.args === undefined) delete process.env.MODEL_ARGS;
    else process.env.MODEL_ARGS = previous.args;
  }
});
test("laporan Streamlit membaca KPI yang sama dengan Analisis dan membatasi peran pembaca", async () => {
  const live = await analytics({ source: "live", from: today, to: today });
  const [result] = await db.$queryRaw<
    Array<{ n: bigint; revenue: bigint; units: bigint; profit: bigint }>
  >`
    SELECT sum(receipts)::bigint AS n, sum(revenue)::bigint AS revenue,
           sum(units)::bigint AS units, sum(revenue-cogs)::bigint AS profit
    FROM workshop_reporting.sales_hourly WHERE day = CAST(${today} AS date)`;
  assert.deepEqual(
    [result.n, result.revenue, result.units, result.profit].map(Number),
    [
      live.transactions,
      Math.round(live.revenue),
      live.units,
      Math.round(live.grossProfit),
    ],
  );
  const client = new Client({ connectionString: process.env.DATABASE_URL });
  await client.connect();
  try {
    await client.query("BEGIN");
    await client.query(
      `INSERT INTO "User" (id, name, email, "passwordHash", role, status)
       VALUES ($1, 'Kasir uji', 'cashier-report@example.test', 'unusable', 'CASHIER', 'ACTIVE'),
              ($2, 'Akun nonaktif', 'disabled-report@example.test', 'unusable', 'CASHIER', 'DISABLED')`,
      [randomUUID(), randomUUID()],
    );
    await client.query(
      readFileSync(resolve("scripts/database-reporting-role.sql"), "utf8"),
    );
    await client.query("SET LOCAL ROLE yonk_reporting");
    const {
      rows: [access],
    } = await client.query(`
      SELECT workshop_reporting.can_view('OWNER@example.test') AS owner,
             workshop_reporting.can_view('cashier-report@example.test') AS cashier,
             workshop_reporting.can_view('privacy@example.test') AS mechanic,
             workshop_reporting.can_view('disabled-report@example.test') AS disabled,
             workshop_reporting.can_view('unknown@example.test') AS unknown,
             has_table_privilege('public."Sale"', 'SELECT') AS raw_sales,
             has_table_privilege('public."User"', 'SELECT') AS raw_accounts,
             has_table_privilege('public."Product"', 'SELECT') AS raw_products,
             has_table_privilege('workshop_reporting.inventory', 'SELECT') AS can_read_inventory,
             has_table_privilege('workshop_reporting.inventory', 'UPDATE') AS can_edit_inventory,
             has_table_privilege('workshop_reporting.sales_hourly', 'UPDATE') AS can_edit`);
    assert.deepEqual(access, {
      owner: true,
      cashier: false,
      mechanic: false,
      disabled: false,
      unknown: false,
      raw_sales: false,
      raw_accounts: false,
      raw_products: false,
      can_read_inventory: true,
      can_edit_inventory: false,
      can_edit: false,
    });
    const restrictedTotals = await client.query(
      "SELECT sum(receipts)::int AS receipts FROM workshop_reporting.sales_hourly WHERE day = $1",
      [today],
    );
    assert.equal(restrictedTotals.rows[0].receipts, live.transactions);
    const detailTotals = await client.query(
      `SELECT count(DISTINCT sale_id)::int AS receipts, sum(units)::int AS units,
              round(sum(revenue))::text AS revenue, round(sum(revenue - cogs))::text AS profit
       FROM workshop_reporting.paid_item_lines WHERE day = $1`,
      [today],
    );
    assert.deepEqual(detailTotals.rows[0], {
      receipts: live.transactions,
      units: live.units,
      revenue: String(Math.round(live.revenue)),
      profit: String(Math.round(live.grossProfit)),
    });
  } finally {
    await client.query("ROLLBACK");
    await client.end();
  }
});
test("kemajuan servis hanya dapat diubah oleh montir yang ditugaskan atau pengelola", async () => {
  const assigned = await db.user.findFirstOrThrow({
    where: { mechanicId: mechanic },
  });
  const other = await db.user.create({
    data: {
      name: "Montir kedua",
      email: "other-work@example.test",
      passwordHash: "fixture",
      role: "MECHANIC",
      status: "ACTIVE",
    },
  });
  const receipt = await service.createSale(
    {
      ...sale(1, "DRAFT"),
      plate: "Z 9417-BC",
      lines: [
        {
          kind: "service",
          name: "Servis uji",
          mechanicId: mechanic,
          quantity: 1,
          price: 5000,
          wage: 1000,
        },
      ],
    },
    owner,
  );
  const line = receipt.lines[0];
  assert.equal(line.progress, "PENDING");
  const workspace = (id: string) => service.snapshot("MECHANIC", id, "workspace");
  const mine = await workspace(assigned.id);
  assert.deepEqual(mine.mechanics.map((m) => m.id), [mechanic]);
  assert.ok(mine.mechanics[0].workload.waiting > 0);
  assert.deepEqual((await workspace(other.id)).mechanics, []);
  assert.deepEqual((await workspace(owner)).mechanics, []);
  const filters = { query: "z9417bc servis", stage: "unfinished", order: "oldest" };
  const queue = await service.openServiceWork(mechanic, 7, assigned, filters);
  assert.equal(queue.page, 1);
  assert.deepEqual(queue.rows.map((job) => job.id), [line.id]);
  const separated = await service.openServiceWork(mechanic, 1, assigned, {
    query: "Z.9417-BC servis",
  });
  assert.deepEqual(separated.rows.map((job) => job.id), [line.id]);
  assert.equal((await service.openServiceWork(mechanic, 1, assigned, { query: "..." })).count, 0);
  assert.equal((await service.openServiceWork(mechanic, 1, other, filters)).count, 0);
  assert.equal((await service.openServiceWork(mechanic, 1, assigned, { query: "%" })).count, 0);
  const history = await service.vehicleHistory({ plate: "Z.9417 bc" });
  assert.equal(history.unpaid, 1);
  assert.equal(history.items[0]?.id, receipt.id);
  assert.equal((await service.vehicleHistory({ plate: "Z9417B" })).count, 0);
  await assert.rejects(
    service.advanceWork(line.id, { progress: "IN_PROGRESS" }, other),
    /tidak tersedia/,
  );
  await assert.rejects(
    service.advanceWork(line.id, { progress: "DONE" }, assigned),
    /tidak tersedia/,
  );
  await service.advanceWork(line.id, { progress: "IN_PROGRESS" }, assigned);
  await service.advanceWork(line.id, { progress: "DONE" }, assigned);
  assert.equal((await service.openServiceWork(mechanic, 1, assigned, filters)).count, 0);
  const related = await db.notification.findMany({
    where: { title: "Pekerjaan servis selesai" },
  });
  assert.ok(related.some((n) => n.userId === assigned.id));
  assert.ok(related.every((n) => n.userId !== other.id));
});
test("worker FastAPI mengubah rekomendasi SKU menjadi notifikasi tanpa mengirim data pribadi", async () => {
  const { createServer } = await import("node:http");
  const { once } = await import("node:events");
  const seen: Array<Record<string, unknown>> = [];
  const server = createServer(async (req, res) => {
    let data = "";
    for await (const chunk of req) data += chunk;
    const fields = JSON.parse(data);
    seen.push(fields);
    res.writeHead(req.url === "/recommend/restock" ? 200 : 404, {
      "Content-Type": "application/json",
    });
    res.end(
      JSON.stringify({
        kode_barang: fields.kode_barang,
        minggu_target: fields.tanggal_target,
        jumlah_rekomendasi_beli: 2,
        prediksi_permintaan_mingguan: 3,
        model: "uji-kontrak",
      }),
    );
  });
  const prev = process.env.MODEL_SERVICE_URL;
  server.listen(0, "127.0.0.1");
  try {
    await once(server, "listening");
    const addr = server.address();
    assert.ok(addr && typeof addr !== "string");
    process.env.MODEL_SERVICE_URL = "http://127.0.0.1:" + addr.port;
    const job = await withRowActor(owner, (tx) =>
      tx.modelJob.create({
        data: {
          userId: owner,
          eventKey: "ae-fixture",
          input: {
            version: "1",
            actor: { role: "OWNER", mechanicId: null },
            event: { category: "stok" },
            productId: product,
          },
        },
      }),
    );
    for (let i = 0; i < 12; i++) {
      if (
        (await db.modelJob.findUniqueOrThrow({ where: { id: job.id } }))
          .status === "SUCCEEDED"
      )
        break;
      await processModelJob();
    }
    assert.equal(
      (await db.modelJob.findUniqueOrThrow({ where: { id: job.id } })).status,
      "SUCCEEDED",
    );
    assert.equal(seen.length, 1);
    assert.equal(seen[0].kode_barang, "TEST-001");
    assert.deepEqual(
      Object.keys(seen[0]).sort(),
      [
        "kode_barang",
        "nama_barang",
        "kategori",
        "harga_beli",
        "harga_jual",
        "stok_minimum",
        "tanggal_target",
        "penjualan_8_minggu_terakhir",
        "rata_rata_mingguan_historis",
        "stok_saat_ini",
        "lead_time_minggu",
        "cakupan_minggu",
      ].sort(),
    );
    assert.ok(
      await db.notification.findFirst({
        where: { userId: owner, modelVersion: "uji-kontrak", category: "stok" },
      }),
    );
  } finally {
    if (prev === undefined) delete process.env.MODEL_SERVICE_URL;
    else process.env.MODEL_SERVICE_URL = prev;
    server.closeAllConnections();
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});
test("ringkasan stok memeriksa identitas hasil dan memisahkan SKU di luar cakupan AE", async (t) => {
  const { createServer } = await import("node:http");
  const { once } = await import("node:events");
  const sku = "TEST-001";
  const productFixture = {
    sku: "SKU-UNSUPPORTED",
    name: "Kategori lokal",
    category: "Kategori baru",
    location: "Uji",
    buyPrice: 3000,
    sellPrice: 5000,
    stock: 0,
    minStock: 5,
    unit: "pcs",
  };
  await service.createProduct(productFixture, owner);
  let unsupported = false,
    wrongIdentity = false;
  const paths: string[] = [];
  const server = createServer(async (req, res) => {
    paths.push(req.url ?? "");
    let body = "";
    for await (const chunk of req) body += chunk;
    const input = JSON.parse(body);
    const item = input.items?.[0] ?? input;
    const expectedToken = "test-service-header";
    if (req.headers.authorization !== "Bearer " + expectedToken) {
      res.writeHead(401).end();
      return;
    }
    if (unsupported && (input.items || item.kode_barang !== sku)) {
      res.writeHead(422).end();
      return;
    }
    const prediction = {
      kode_barang: wrongIdentity ? "OTHER" : item.kode_barang,
      minggu_target: item.tanggal_target,
      jumlah_rekomendasi_beli: 2,
      prediksi_permintaan_mingguan: 1,
      model: "ae-uji",
    };
    res.setHeader("Content-Type", "application/json");
    res.end(
      JSON.stringify(
        input.items
          ? {
              ringkasan: "Periksa stok oli.",
              sumber_teks: "fallback",
              items: [prediction],
            }
          : prediction,
      ),
    );
  });
  const oldUrl = process.env.MODEL_SERVICE_URL,
    oldToken = process.env.MODEL_SERVICE_TOKEN;
  t.after(async () => {
    for (const [key, value] of Object.entries({
      MODEL_SERVICE_URL: oldUrl,
      MODEL_SERVICE_TOKEN: oldToken,
    })) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
    server.closeAllConnections();
    await new Promise<void>((resolve) => server.close(() => resolve()));
  });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const addr = server.address();
  assert.ok(addr && typeof addr !== "string");
  process.env.MODEL_SERVICE_URL = "http://127.0.0.1:" + addr.port;
  process.env.MODEL_SERVICE_TOKEN = "test-service-header";
  const result = await runStockModel({
    prompt: "Ringkas stok",
    productId: product,
  });
  assert.deepEqual(paths, ["/generate/stock-summary"]);
  assert.match(result.answer, /Ringkasan otomatis/);
  assert.equal(result.findings.length, 1);
  wrongIdentity = true;
  await assert.rejects(
    runStockModel({ prompt: "Ringkas stok", productId: product }),
    /berbeda/,
  );
  wrongIdentity = false;
  unsupported = true;
  const mixed = await runStockModel({ prompt: "Ringkas stok" });
  assert.match(mixed.answer, /luar cakupan model/);
  assert.match(mixed.answer, /menyarankan pembelian 2 unit/);
  assert.equal(mixed.modelVersion, "ae-uji");
  assert.equal(mixed.findings.length, 1);
});
test(
  "Streamlit menampilkan barang baru, nilai stok, dan pelunasan dari PostgreSQL",
  { skip: !process.env.STREAMLIT_PYTHON },
  async () => {
    const client = new Client({ connectionString: process.env.DATABASE_URL });
    await client.connect();
    try {
      await client.query(
        readFileSync(resolve("scripts/database-reporting-role.sql"), "utf8"),
      );
    } finally {
      await client.end();
    }
    const sku = "DS-LIVE-01";
    const report = () =>
      JSON.parse(
        execFileSync(
          process.env.STREAMLIT_PYTHON!,
          ["tests/streamlit_live.py", sku],
          { encoding: "utf8", timeout: 120000 },
        ),
      );
    const initial = report();
    assert.deepEqual(initial.rows, []);
    const item = await service.createProduct(
      {
        sku,
        name: "Barang demonstrasi DS",
        category: "Uji",
        location: "Rak C",
        stock: 5,
        minStock: 1,
        buyPrice: 3000,
        sellPrice: 5000,
        unit: "buah",
      },
      owner,
    );
    const draft = await service.createSale(
      {
        ...sale(1, "DRAFT"),
        discount: 600,
        lines: [
          {
            kind: "product",
            productId: item.id,
            name: item.name,
            price: item.sellPrice,
            quantity: 2,
          },
        ],
      },
      owner,
    );
    const before = report();
    assert.deepEqual(before.sales, initial.sales);
    assert.deepEqual(before.combined, initial.combined);
    assert.deepEqual(before.rows, [
      {
        SKU: sku,
        "Nama barang": item.name,
        Kategori: item.category,
        Lokasi: item.location,
        Stok: 5,
        Satuan: item.unit,
        "Batas minimum": 1,
        Status: "Aman",
        "Harga beli": "Rp3.000",
        "Harga jual": "Rp5.000",
        "Nilai stok": "Rp15.000",
      },
    ]);
    const value = (display: string) => Number(display.replace(/[^0-9]/g, ""));
    const inventoryValue = (snapshot: typeof before) =>
      value(snapshot.inventory["Nilai stok (harga beli)"]);
    assert.equal(inventoryValue(before) - inventoryValue(initial), 15000);
    assert.equal(
      Number(before.inventory["Jenis barang aktif"]) -
        Number(initial.inventory["Jenis barang aktif"]),
      1,
    );
    await service.paySale(draft.id, { method: "QRIS", tendered: 9400 }, owner);
    const after = report();
    assert.equal(inventoryValue(after) - inventoryValue(before), -6000);
    assert.equal(after.rows[0].Stok, 3);
    assert.equal(after.rows[0]["Nilai stok"], "Rp9.000");
    assert.equal(
      value(after.sales.Pendapatan) - value(before.sales.Pendapatan),
      9400,
    );
    assert.equal(
      Number(after.sales["Transaksi lunas"]) -
        Number(before.sales["Transaksi lunas"]),
      1,
    );
    assert.equal(
      Number(after.sales["Unit terjual"]) -
        Number(before.sales["Unit terjual"]),
      2,
    );
    assert.equal(
      value(after.combined.Pendapatan) - value(before.combined.Pendapatan),
      9400,
    );
    assert.equal(
      value(after.combined["Jumlah nota"]) -
        value(before.combined["Jumlah nota"]),
      1,
    );
    assert.equal(value(after.filtered.Pendapatan), 9400);
    assert.equal(value(after.filtered["Laba kotor"]), 3400);
    assert.equal(value(after.filtered["Jumlah nota"]), 1);
    assert.equal(value(after.filtered["Unit terjual"]), 2);

    // Move this test receipt to the final second of the archive in Jakarta.
    // It remains paid in PostgreSQL, but the combined dashboard now covers that date from the archive.
    const paid = await db.sale.findUniqueOrThrow({
      where: { id: draft.id },
      select: { paidAt: true },
    });
    try {
      await db.sale.update({
        where: { id: draft.id },
        data: { paidAt: new Date("2025-12-31T16:59:59Z") },
      });
      assert.deepEqual(report().combined, before.combined);
    } finally {
      await db.sale.update({
        where: { id: draft.id },
        data: { paidAt: paid.paidAt },
      });
    }
  },
);
test("tutup kas mengunci mutasi hari ini dan transaksi mundur tanggal", async () => {
  await assert.rejects(
    service.closeCash(
      { date: "2000-01-01", counted: 0, expectedCash: "0", notes: "Tanggal lama" },
      owner,
    ),
    { status: 409, message: /Tanggal operasional berubah/ },
  );
  await assert.rejects(
    service.closeCash(
      { date: today, counted: 120000, expectedCash: "115000", notes: "Saldo lama" },
      owner,
    ),
    { status: 409 },
  );
  const close = await service.closeCash(
    { date: today, counted: 120000, expectedCash: "120000", notes: "Uji penutupan" },
    owner,
  );
  assert.equal(close.expected, 120000);
  assert.equal(close.difference, 0);
  await assert.rejects(service.createSale(sale(1), owner), /ditutup/);
  await assert.rejects(
    service.receiveStock(
      product,
      { quantity: 1, cost: 3000, supplier: "Uji" },
      owner,
    ),
    /ditutup/,
  );
  await assert.rejects(
    service.createCash(
      {
        kind: "EXPENSE",
        category: "Listrik",
        description: "Uji",
        amount: 1000,
        method: "CASH",
        date: "2024-01-01",
      },
      owner,
    ),
    /ditutup/,
  );
  assert.equal(
    (await service.paySale(draft, { method: "CASH", tendered: 60000 }, owner))
      .status,
    "PAID",
  );
});

test("kode aktif dan arsip tetap unik saat penambahan bersamaan atau pengeditan", async () => {
  const input = {
    sku: "KODE_ARSiP",
    unit: "pcs",
    name: "Barang uji kode",
    category: "Uji",
    location: "Rak C",
    stock: 0,
    minStock: 0,
    buyPrice: 3000,
    sellPrice: 5000,
  };
  const attempts = await Promise.allSettled([
    service.createProduct(input, owner),
    service.createProduct({ ...input, sku: input.sku.toLowerCase() }, owner),
  ]);
  const saved = attempts.find((attempt) => attempt.status === "fulfilled");
  assert.ok(saved);
  const conflict = attempts.find((attempt) => attempt.status === "rejected");
  assert.equal(conflict?.reason.status, 409);
  const item = saved.value;
  await service.archiveProduct(item.id, owner);
  const { codes, suggested } = await service.productCodes();
  assert.ok(codes.includes("TEST-001"));
  assert.ok(codes.includes(item.sku));
  assert.ok(!(await service.productCodes(true)).codes.includes(suggested));
  await assert.rejects(
    service.createProduct({ ...input, sku: input.sku.toUpperCase() }, owner),
    /Kode barang sudah digunakan/,
  );
  await assert.rejects(
    service.updateProduct(product, { ...input, sku: item.sku }, owner),
    /Kode barang sudah digunakan/,
  );
  const distinct = await service.createProduct(
    { ...input, sku: "KODE-ARSIP" },
    owner,
  );
  assert.equal(distinct.sku, "KODE-ARSIP");
});

test("harga katalog, identitas barang, dan persediaan Streamlit tetap konsisten saat simpan bersamaan", async () => {
  const input = {
    name: "  Baut   roda ",
    category: "Roda",
    unit: "pcs",
    location: "Rak Uji",
    stock: 0,
    minStock: 0,
    buyPrice: 3000,
    sellPrice: 35000000,
  };
  const entries = [
    { ...input, sku: "QA-CLEAN-A" },
    { ...input, sku: "QA-CLEAN-B", name: "baut roda", location: "RAK UJI" },
  ];
  const results = await Promise.allSettled(
    entries.map((entry) =>
      service.createProduct(
        { ...entry, priceConfirmation: catalogPriceReview(entry)!.key },
        owner,
      ),
    ),
  );
  const created = results.filter((result) => result.status === "fulfilled");
  assert.equal(created.length, 1);
  const item = created[0].value;
  assert.equal(item.needsReview, false);
  for (const change of [
    { buyPrice: 1 },
    { sellPrice: 35000001 },
    { name: "  " },
    { needsReview: true },
  ]) {
    await assert.rejects(
      db.product.update({ where: { id: item.id }, data: change }),
    );
  }
  const rows = await db.$queryRaw<
    Array<{ buy_price: number; sell_price: number }>
  >`
    SELECT buy_price, sell_price FROM workshop_reporting.inventory WHERE sku = ${item.sku}
  `;
  assert.deepEqual(rows, [{ buy_price: 3000, sell_price: 35000000 }]);
});

test("server menahan harga salah digit, memeriksa median dan menolak konfirmasi lama", async () => {
  const base = {
    sku: "QA-ZERO",
    name: "Barang QA harga",
    category: "QA Harga",
    unit: "pcs",
    location: "Rak QA",
    buyPrice: 40000,
    sellPrice: 50000,
    stock: 2,
    minStock: 1,
  };
  for (let i = 0; i < 5; i++) {
    await service.createProduct(
      { ...base, sku: `QA-PEER-${i}`, name: `Pembanding ${i}` },
      owner,
    );
  }
  const entered = { ...base, buyPrice: 400000, sellPrice: 500000 };
  await assert.rejects(
    service.createProduct(entered, owner),
    (error) =>
      error instanceof PriceReviewRequired &&
      error.review.messages.some((message) =>
        message.includes("median kategori"),
      ),
  );
  assert.equal(await db.product.count({ where: { sku: base.sku } }), 0);
  const created = await service.createProduct(
    {
      ...entered,
      priceConfirmation: catalogPriceReview(entered, undefined, base)!.key,
    },
    owner,
  );
  assert.equal(created.sellPrice, 500000);
  const lower = { ...entered, sellPrice: 50000 };
  const oldConfirmation = catalogPriceReview(lower, created)!.key;
  const adjusted = await service.updateProduct(
    created.id,
    { ...entered, sellPrice: 480000, expectedUpdatedAt: created.updatedAt.toISOString() },
    owner,
  );
  await assert.rejects(
    service.updateProduct(created.id, { ...entered, expectedUpdatedAt: new Date(0).toISOString() }, owner),
    /Data barang berubah/,
  );
  await assert.rejects(
    service.updateProduct(
      created.id,
      { ...lower, priceConfirmation: oldConfirmation },
      owner,
    ),
    PriceReviewRequired,
  );
  assert.equal(
    (await db.product.findUniqueOrThrow({ where: { id: created.id } }))
      .sellPrice,
    480000,
  );
  const discounted = await service.updateProduct(
    created.id,
    { ...lower, priceConfirmation: catalogPriceReview(lower, adjusted)!.key },
    owner,
  );
  assert.equal(discounted.sellPrice, 50000);
  await assert.rejects(
    service.createProduct(
      { ...entered, priceConfirmation: oldConfirmation },
      owner,
    ),
    /Kode barang sudah digunakan/,
  );
});

test("asisten stok memakai SKU atau nama yang diminta dan membedakan pekan target", async (t) => {
  const insert = (sku: string, name: string, stock: number) =>
    service.createProduct(
      {
        sku,
        name,
        category: "Oli",
        unit: "pcs",
        stock,
        minStock: 0,
        buyPrice: 3000,
        sellPrice: 5000,
        location: "Uji",
      },
      owner,
    );
  await insert("QA_SUB_01", "Oli Atlas 0.8", 90);
  await insert("QA-SUB-02", "Oli Atlas 1.0", 80);
  await insert("QA-BRAKE", "Rem cakram", 50);
  await insert("QA-DIRECTION", "Rem cakram depan", 85);
  const archived = await insert("QA_ARCH", "Oli Atlas 0.6", 0);
  await service.archiveProduct(archived.id, owner);
  for (let i = 0; i < 5; i++) await insert(`QA-LOW-${i}`, `Produk uji ${i}`, 0);
  const previous = process.env.MODEL_SERVICE_URL;
  process.env.MODEL_SERVICE_URL = "http://127.0.0.1";
  t.after(() => {
    if (previous === undefined) delete process.env.MODEL_SERVICE_URL;
    else process.env.MODEL_SERVICE_URL = previous;
  });
  const requests: { kode_barang: string; tanggal_target: string }[] = [];
  t.mock.method(
    globalThis,
    "fetch",
    async (request: Request) => {
      const input = await request.json();
      requests.push(input);
      return Response.json({
        ...input,
        minggu_target: input.tanggal_target,
        model: "AE-uji",
        prediksi_permintaan_minggu_depan: 3,
        probabilitas_laris: 0.5,
        laris: true,
      });
    },
  );
  for (const prompt of [
    "Berapa permintaan SKU:qa_sub_01 pekan ini?",
    "Apakah Oli Atlas 0.8 laris pekan lalu?",
    'Apa prediksi permintaan untuk "Atlas 0.8"?',
  ]) {
    const result = await runStockModel({ prompt });
    assert.equal(result.modelVersion, "AE-uji");
    assert.match(result.answer, /Oli Atlas 0\.8/);
  }
  assert.deepEqual(
    requests.map((x) => x.kode_barang),
    Array(3).fill("QA_SUB_01"),
  );
  assert.deepEqual(
    requests.map((x) => x.tanggal_target),
    [targetWeek(today), targetWeek(today, -1), targetWeek(today)],
  );
  const ambiguous = await runStockModel({
    prompt: "Berapa permintaan oli Atlas?",
  });
  assert.match(ambiguous.answer, /QA_SUB_01/);
  assert.match(ambiguous.answer, /QA-SUB-02/);
  assert.doesNotMatch(ambiguous.answer, /QA_ARCH/);
  for (const prompt of [
    "Permintaan SKU QA_ARCH",
    "Permintaan SKU QA_SUB_99",
    'Permintaan "%"',
    "Restok pekan lalu",
    "Prediksi permintaan pekan depan",
  ]) {
    const result = await runStockModel({ prompt });
    assert.equal(result.modelVersion, "katalog");
    assert.deepEqual(result.findings, []);
    if (prompt.endsWith("pekan depan"))
      assert.ok(result.answer.includes(targetWeek(today, 1)));
  }
  assert.equal(requests.length, 3);
  await runStockModel({
    prompt: "Berapa prediksi permintaan barang pekan ini?",
  });
  assert.equal(requests.length, 8);
  assert.ok(requests.slice(3).every((x) => x.kode_barang !== "QA_SUB_01"));
  await runStockModel({ prompt: "Permintaan rem cakram depan pekan ini?" });
  assert.equal(requests.at(-1)?.kode_barang, "QA-DIRECTION");

  const actor = await db.user.findUniqueOrThrow({ where: { id: owner } });
  const countBefore = requests.length;
  const exact = await assistantRequest(actor, "Di rak mana SKU QA_SUB_01?");
  assert.equal(exact.mode, "catalog");
  assert.match(exact.answer, /Oli Atlas 0\.8\nUji · 90 pcs/);
  assert.doesNotMatch(exact.answer, /3000|5000/);
  const stock = await assistantRequest(actor, "Berapa stok oli Atlas?");
  assert.match(stock.answer, /QA-SUB-02/);
  assert.doesNotMatch(stock.answer, /QA_ARCH/);
  assert.equal(requests.length, countBefore);
  const previousVercel = process.env.VERCEL;
  t.after(() => {
    if (previousVercel === undefined) delete process.env.VERCEL;
    else process.env.VERCEL = previousVercel;
  });
  process.env.VERCEL = "1";
  const direct = await assistantRequest(
    actor,
    "Berapa permintaan SKU QA_SUB_01?",
  );
  assert.equal(direct.mode, "ai");
  assert.equal(direct.jobId, undefined);
  assert.equal(direct.saved, true);
  assert.match(direct.answer, /Oli Atlas 0\.8/);
  assert.equal(requests.length, countBefore + 1);
  delete process.env.VERCEL;
  const queued = await assistantRequest(
    actor,
    "Berapa permintaan SKU QA_SUB_01?",
  );
  assert.equal(queued.mode, "queued");
  assert.ok(queued.jobId);
  assert.equal(await processModelJob(), true);
  const completed = await assistantResult(owner, queued.jobId);
  assert.equal(completed.status, "SUCCEEDED");
  assert.ok((await assistantHistory(owner)).some((row) => row.id === queued.jobId));
  const stored = await withRowActor(owner, (tx) =>
    tx.modelJob.findUniqueOrThrow({ where: { id: queued.jobId! } }),
  );
  assert.doesNotMatch(JSON.stringify(stored.input), /prompt|context|QA_SUB_01/);
  assert.match(
    modelOutputSchema.parse(completed.output).answer,
    /Oli Atlas 0\.8/,
  );
  assert.equal(requests.at(-1)?.kode_barang, "QA_SUB_01");
  delete process.env.MODEL_SERVICE_URL;
  const executable = process.env.MODEL_EXECUTABLE;
  delete process.env.MODEL_EXECUTABLE;
  try {
    const offline = await assistantRequest(
      actor,
      "Berapa permintaan oli pekan ini?",
    );
    assert.equal(offline.mode, "fallback");
    assert.match(offline.answer, /Model stok belum terhubung/);
  } finally {
    if (executable !== undefined) process.env.MODEL_EXECUTABLE = executable;
  }
});

test("riwayat GenAI terbatas pada akun, peran, dan masa simpan jawaban", async (t) => {
  const previous = process.env.MODEL_SERVICE_URL;
  process.env.MODEL_SERVICE_URL = "http://127.0.0.1:8000";
  t.after(() => {
    if (previous === undefined) delete process.env.MODEL_SERVICE_URL;
    else process.env.MODEL_SERVICE_URL = previous;
  });
  const user = await db.user.create({
    data: {
      name: "Uji riwayat",
      email: "qa-history@example.test",
      passwordHash: "not-a-login-hash",
      role: "CASHIER",
      status: "ACTIVE",
    },
  });
  const legacyAnswer = JSON.stringify({
    answer: "Periksa stok minimum dan titik pesan ulang.",
    limitation: "Periksa stok di aplikasi atau Firestore.",
  });
  t.mock.method(globalThis, "fetch", async () =>
    Response.json({
      mode: "gemini_rag",
      in_scope: true,
      answer: legacyAnswer,
      intent: "restock_recommendation",
      confidence: 0.94,
      prompt_version: "btjm-assistant-v1.0",
      sources: [{ id: "policy-restock", title: "hidden", source: "/internal" }],
      warning: "internal-only",
    }),
  );
  const result = await assistantRequest(
    user,
    "Bagaimana cara restok untuk kontak uji@example.test?",
  );
  assert.equal(result.saved, true);
  const rows = await assistantHistory(user.id);
  assert.equal(rows.length, 1);
  assert.equal(rows[0].topic, "Rekomendasi pengadaan");
  assert.equal(rows[0].answer, result.answer);
  assert.match(result.answer, /15 botol/);
  assert.doesNotMatch(result.answer, /[{}]|Firestore|limitation/);
  assert.equal(rows[0].mode, "gemini_rag");
  const id = rows[0].id;
  const stored = await withRowActor(user.id, (tx) =>
    tx.modelJob.findUniqueOrThrow({ where: { id } }),
  );
  assert.doesNotMatch(JSON.stringify(stored), /prompt|context|example.test|internal|hidden/);
  assert.equal((stored.output as { answer: string }).answer, result.answer);
  const oldOutput = { version: "1", modelVersion: "gemini_rag", answer: legacyAnswer, findings: [] };
  await withRowActor(user.id, (tx) =>
    tx.modelJob.update({ where: { id }, data: { output: oldOutput } }),
  );
  assert.equal((await assistantHistory(user.id))[0].answer, result.answer);
  const unchanged = await withRowActor(user.id, (tx) =>
    tx.modelJob.findUniqueOrThrow({ where: { id } }),
  );
  assert.deepEqual(unchanged.output, oldOutput);
  assert.ok(!(await assistantHistory(owner)).some((row) => row.id === id));
  await assert.rejects(assistantResult(user.id, id), { status: 404 });
  await db.user.update({ where: { id: user.id }, data: { role: "OWNER" } });
  assert.deepEqual(await assistantHistory(user.id), []);
  assert.equal(await saveModelAnswer(user, { topic: "Stok", mode: "gemini", answer: "Periksa stok." }), false);
  await db.user.update({ where: { id: user.id }, data: { role: "CASHIER" } });
  await withRowActor(user.id, (tx) =>
    tx.modelJob.update({
      where: { id },
      data: { finishedAt: new Date(Date.now() - 8 * 86_400_000) },
    }),
  );
  assert.deepEqual(await assistantHistory(user.id), []);
});

test("ringkasan membaca seluruh antrean dan saldo mutasi, dengan cakupan per peran", async () => {
  const actor = { id: owner, role: "OWNER" } as const;
  const summary = await operationsReview(actor);
  assert.ok(!Array.isArray(summary));
  assert.equal(summary.drafts, await db.sale.count({ where: { status: "DRAFT" } }));
  assert.equal(summary.unpaid, await db.sale.count({ where: { status: "COMPLETED" } }));
  assert.equal(summary.queue.length, Math.min(5, summary.drafts + summary.unpaid));
  for (const item of summary.queue) assert.match(item.date, /^\d{4}-\d{2}-\d{2}$/);
  const entries = await financeHistory({ from: today, to: today });
  assert.equal(summary.income, entries.income);
  assert.equal(summary.expense, entries.expense);
  const stock = await operationsReview(actor, today, "stock");
  assert.ok(Array.isArray(stock));
  const signal = stock.find((row) => row.id === product);
  assert.ok(signal);
  assert.equal(signal.balance, signal.stock);
  assert.equal(signal.mismatch, false);
  await assert.rejects(operationsReview({ id: "staff", role: "MECHANIC" }), { status: 403 });
  await assert.rejects(operationsReview({ id: "staff", role: "CASHIER" }, today, "stock"), { status: 403 });
  await assert.rejects(operationsReview(actor, "1999-01-01"), { status: 400 });
  await assert.rejects(operationsReview(actor, today, "unknown"), { status: 400 });
});

test("restok umum memprioritaskan kekurangan terhadap batas minimum", async (t) => {
  const previous = process.env.MODEL_SERVICE_URL;
  process.env.MODEL_SERVICE_URL = "http://127.0.0.1";
  t.after(() => {
    if (previous === undefined) delete process.env.MODEL_SERVICE_URL;
    else process.env.MODEL_SERVICE_URL = previous;
  });
  await service.createProduct(
    {
      sku: "QA-REORDER",
      name: "Baut pengikat uji prioritas",
      category: "Baut",
      location: "Rak uji",
      stock: 50,
      minStock: 100,
      unit: "pcs",
      buyPrice: 3000,
      sellPrice: 5000,
    },
    owner,
  );
  const requested: string[] = [];
  t.mock.method(globalThis, "fetch", async (request: Request) => {
    const input = await request.json();
    requested.push(input.kode_barang);
    return Response.json({
      kode_barang: input.kode_barang,
      minggu_target: input.tanggal_target,
      jumlah_rekomendasi_beli: 50,
      prediksi_permintaan_mingguan: 1,
      model: "ae-uji",
    });
  });
  const result = await runStockModel({
    prompt: "Barang apa yang perlu dipesan kembali?",
  });
  assert.equal(requested.length, 5);
  assert.equal(requested[0], "QA-REORDER");
  assert.match(result.answer, /maksimal 5 barang/);
});

test("akhiri sesi lain hanya untuk akun sendiri, setelah konfirmasi", async () => {
  const password = randomToken();
  const account = await db.user.create({
    data: {
      name: "Uji sesi", email: "sessions@example.test", status: "ACTIVE",
      passwordHash: await hashPassword(password),
    },
  });
  const [here, other, outside, expired] = Array.from({length: 4}, () => randomToken());
  const expiresAt = new Date(Date.now() + 3_600_000);
  await db.session.createMany({
    data: [here, other, outside, expired].map((token) => ({
      id: hashToken(token), userId: token === outside ? owner : account.id,
      expiresAt: token === expired ? new Date(0) : expiresAt,
    })),
  });
  assert.deepEqual(await activeSessions(account.id, here), { expiresAt, others: 1 });
  await assert.rejects(endOtherSessions(account.id, outside, password), /Sesi berakhir/);
  await assert.rejects(endOtherSessions(account.id, here, "salah"), /Kata sandi/);
  await assert.rejects(endOtherSessions(account.id, expired, password), /Sesi berakhir/);
  assert.equal((await endOtherSessions(account.id, here, password)).ended, 1);
  assert.equal((await endOtherSessions(account.id, here, password)).ended, 0);
  assert.equal((await activeSessions(account.id, here)).others, 0);
  await assert.rejects(activeSessions(account.id, other), /Sesi berakhir/);
  assert.equal((await activeSessions(owner, outside)).expiresAt.getTime(), expiresAt.getTime());
});

test("ringkasan penjualan disimpan dengan sumber dan filter milik pemilik", async (t) => {
  const previous = process.env.MODEL_SERVICE_URL;
  process.env.MODEL_SERVICE_URL = "http://localhost:8000";
  t.after(() => {
    if (previous === undefined) delete process.env.MODEL_SERVICE_URL;
    else process.env.MODEL_SERVICE_URL = previous;
  });
  const period = { source: "historical", from: "2024-01-01", to: "2024-01-31" };
  const filters = { ...period, category: "Oli", status: "pending" };
  t.mock.method(globalThis, "fetch", async (request: Request) => {
    assert.equal(request.url, "http://localhost:8000/generate/key-insights");
    const body = await request.json();
    assert.equal(body.transaksi, 21);
    assert.equal(body.pendapatan, 3978000);
    return Response.json({
      sumber_teks: "gemini", model_genai: "model-uji",
      paragraf: "**21 nota** senilai Rp 3.978.000.",
    });
  });
  const result = await ownerInsight(owner, filters);
  assert.equal(result.saved, true);
  const saved = (await assistantHistory(owner)).find(row => row.topic === "Analisis penjualan · Menunggu · Oli");
  assert.ok(saved);
  assert.equal(saved.mode, "gemini");
  assert.equal(saved.answer, "**21 nota** senilai Rp3.978.000.");
  assert.deepEqual(saved.period, period);
  const stored = await db.modelJob.findUniqueOrThrow({ where: { id: saved.id } });
  assert.equal(stored.status, "SUCCEEDED");
  assert.equal(stored.userId, owner);
  assert.ok(!JSON.stringify(stored.input).includes("item_teratas"));
});

test("stok aktif memicu prediksi terpisah per penerima tanpa memproses SKU lain", async (t) => {
  const pending = () => db.modelJob.findMany({
    where: { status: { in: ["PENDING", "RUNNING"] } },
    select: { id: true, attempts: true },
    orderBy: { id: "asc" },
  });
  const unrelated = await pending();
  const previous = process.env.MODEL_SERVICE_URL;
  process.env.MODEL_SERVICE_URL = "http://localhost:8000";
  t.after(() => {
    if (previous === undefined) delete process.env.MODEL_SERVICE_URL;
    else process.env.MODEL_SERVICE_URL = previous;
  });
  const requests: string[] = [];
  t.mock.method(globalThis, "fetch", async (request: Request) => {
    assert.equal(request.url, "http://localhost:8000/recommend/restock");
    const body = await request.json();
    requests.push(body.kode_barang);
    assert.equal(body.stok_saat_ini, 1);
    assert.equal(body.stok_minimum, 5);
    assert.ok(!("userId" in body || "email" in body || "location" in body));
    return Response.json({
      kode_barang: body.kode_barang,
      minggu_target: body.tanggal_target,
      jumlah_rekomendasi_beli: 7,
      prediksi_permintaan_mingguan: 2,
      model: "uji-pekerja",
    });
  });
  const create = (sku: string) => service.createProduct({
    sku, name: "Oli latihan " + sku, category: "Oli", unit: "botol",
    location: "A-1", buyPrice: 20000, sellPrice: 30000, stock: 1, minStock: 5,
  }, owner);
  await db.user.create({
    data: {
      name: "Kasir latihan", email: "kasir-worker@example.test",
      passwordHash: "not-a-login-hash", role: "CASHIER", status: "ACTIVE",
    },
  });
  const first = await create("WORKER-001");
  const other = await create("WORKER-002");
  const jobs = (id: string) => db.modelJob.findMany({
    where: { input: { path: ["productId"], equals: id } },
  });
  const recipients = await jobs(first.id);
  assert.ok(recipients.length > 1);
  assert.ok(recipients.every((job) => job.status === "PENDING"));
  assert.equal(await processStockEvents([]), 0);
  assert.equal(await processStockEvents([first.id, first.id]), recipients.length);
  assert.equal(await processStockEvents([first.id]), 0);
  assert.deepEqual(requests, ["WORKER-001"]);
  assert.ok((await jobs(other.id)).every((job) => job.status === "PENDING"));
  assert.ok((await jobs(first.id)).every((job) => job.status === "SUCCEEDED" && job.attempts === 1));
  const notifications = await db.notification.findMany({ where: { modelVersion: "uji-pekerja" } });
  assert.deepEqual(notifications.map(n => n.userId).sort(), recipients.map(j => j.userId).sort());
  assert.equal((await stockWorkerHealth()).status, "partial");
  const counts = await Promise.all([processStockEvents([other.id]), processStockEvents([other.id])]);
  assert.equal(counts[0] + counts[1], recipients.length);
  assert.ok((await jobs(other.id)).every((job) => job.status === "SUCCEEDED" && job.attempts === 1));
  assert.deepEqual(await pending(), unrelated);
  assert.match((await stockWorkerHealth()).detail, /hasil tersimpan/);
});
