import "dotenv/config";
import { chromium, expect } from "@playwright/test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
const base = process.env.APP_URL;
if (!base?.endsWith(":3100"))
  throw new Error("Use the isolated UI test runner.");
const browser = await chromium.launch({
  channel: process.env.PLAYWRIGHT_CHANNEL || "msedge",
  headless: true,
});
const context = await browser.newContext({
  viewport: { width: 1440, height: 1000 },
  reducedMotion: "reduce",
});
const page = await context.newPage();
page.setDefaultTimeout(15000);
const results = [],
  errors = [];
page.on("pageerror", (e) => errors.push(e.message));
const api = async (path, method = "GET", data) => {
  const r = await context.request.fetch(base + "/api/" + path, {
    method,
    data,
    headers: { Origin: base, "Content-Type": "application/json" },
  });
  return { status: r.status(), body: await r.json() };
};
const pass = (name) => {
  results.push(name);
  console.log("PASS " + name);
};
try {
  await api("auth/login", "POST", {
    email: process.env.SEED_ADMIN_EMAIL,
    password: process.env.SEED_ADMIN_PASSWORD,
  });
  const dialog = page.getByRole("dialog");
  await page.goto(base + "/stok");
  const stale = await context.request.post(base + "/api/auth/logout", {
    headers: { Origin: base, "X-Workshop-Actor": "old-cashier:CASHIER" },
    data: {},
  });
  assert.equal(stale.status(), 401);
  assert.equal((await api("session")).status, 200);
  pass("tab lama tidak dapat menutup sesi operator baru");
  await page.getByLabel("Cari barang", { exact: true }).fill("QA-001");
  await page.locator(".master-row").first().click();
  await page
    .getByRole("button", { name: "Pindahkan barang", exact: true })
    .click();
  await dialog.getByLabel("Lokasi tujuan", { exact: true }).fill("Rak QA-2");
  await dialog.getByRole("button", { name: "Simpan lokasi baru" }).click();
  await expect(dialog).toHaveCount(0);
  await page.getByRole("button", { name: "Riwayat stok", exact: true }).click();
  await expect(dialog).toContainText("Rak QA-2");
  await dialog.getByRole("button", { name: "Tutup dialog" }).click();
  await page
    .getByRole("button", { name: "Lihat peta rak", exact: true })
    .click();
  await expect(dialog).toContainText("Rak QA-2");
  await page.screenshot({
    path: "docs/previews/peta-rak-modal.png",
    fullPage: true,
    caret: "initial",
  });
  const qaItem = async () =>
    (await api("snapshot")).body.products.find((p) => p.sku === "QA-001");
  const beforeCount = await qaItem();
  await dialog.getByRole("button", { name: "Hitung stok fisik" }).click();
  const physical = dialog.getByRole("textbox", {
    name: "Jumlah fisik QA-001",
    exact: true,
  });
  const copyDiff = dialog.getByRole("button", { name: "Salin selisih" });
  await physical.fill("-1");
  await expect(physical).toHaveAttribute("aria-invalid", "true");
  await physical.fill(String(beforeCount.stock + 1));
  await expect(dialog).toContainText("Lebih 1 " + beforeCount.unit);
  await expect(copyDiff).toHaveCount(0);
  await dialog.getByRole("button", { name: "Periksa stok terbaru" }).click();
  await expect(copyDiff).toBeVisible({ timeout: 15000 });
  await physical.fill(String(beforeCount.stock));
  await expect(copyDiff).toHaveCount(0);
  await expect(dialog).toContainText("1 jenis dihitung · 0 berselisih");
  assert.equal((await qaItem()).stock, beforeCount.stock);
  pass("hitung fisik, validasi dan pemeriksaan selisih tanpa mengubah stok");
  await dialog.getByRole("button", { name: "Tutup dialog" }).click();
  await page.getByRole("button", { name: "Ubah barang", exact: true }).click();
  let productUpdates = 0;
  page.on("request", (request) => {
    if (
      request.method() === "PATCH" &&
      new URL(request.url()).pathname.startsWith("/api/products/")
    )
      productUpdates++;
  });
  await dialog.getByLabel("Batas minimum").fill("6");
  await dialog.getByRole("button", { name: "Periksa barang" }).click();
  await expect(
    dialog.getByRole("heading", { name: "Periksa data barang" }),
  ).toBeVisible();
  await expect(dialog.getByText("Rp30.000", { exact: true })).toBeVisible();
  await expect(
    dialog
      .locator("dl > div")
      .filter({ hasText: "Batas minimum" })
      .locator("dd"),
  ).toHaveText("6 pcs");
  assert.equal(productUpdates, 0);
  await dialog.getByRole("button", { name: "Kembali mengubah" }).click();
  await expect(dialog.getByLabel("Batas minimum")).toHaveValue("6");
  await dialog.getByRole("button", { name: "Periksa barang" }).click();
  await dialog.getByRole("button", { name: "Simpan perubahan" }).click();
  await expect(dialog).toHaveCount(0);
  assert.equal(productUpdates, 1);
  assert.equal(
    (await api("snapshot")).body.products.find((p) => p.sku === "QA-001")
      .minStock,
    6,
  );
  pass("pindah rak, riwayat, peta rak dan edit barang");

  await page.goto(base + "/montir");
  await page
    .getByRole("button", { name: "Tambah montir", exact: true })
    .click();
  await dialog.getByLabel("Nama montir").fill("Montir QA hari sepi");
  await dialog.getByLabel("Keahlian utama").fill("Servis ringan");
  await dialog.getByRole("button", { name: "Simpan montir" }).click();
  await expect(dialog).toHaveCount(0);
  await page.getByLabel("Cari montir").fill("Montir QA hari sepi");
  await page.locator(".master-row").first().click();
  await page.getByRole("button", { name: "Bayar ongkos", exact: true }).click();
  await dialog.getByLabel("Tambahan / bonus (Rp)").fill("5000");
  await page.screenshot({
    path: "docs/previews/ongkos-modal.png",
    fullPage: true,
    caret: "initial",
  });
  await dialog.getByRole("button", { name: "Konfirmasi bayar ongkos" }).click();
  await expect(dialog).toHaveCount(0);
  const mechanic = (await api("snapshot")).body.mechanics.find(
    (m) => m.name === "Montir QA hari sepi",
  );
  assert.equal(mechanic.wages[0].total, 40000);
  pass("tambah montir dan pembayaran minimum Rp35.000 + bonus");

  await page.goto(base + "/keuangan");
  await page
    .locator(".page-heading")
    .getByRole("button", { name: "Catat transaksi", exact: true })
    .click();
  await dialog.getByLabel("Jenis transaksi").selectOption("EXPENSE");
  await dialog
    .getByLabel("Kategori", { exact: true })
    .selectOption("Operasional");
  await dialog.getByLabel("Nominal (Rp)").fill("20000");
  await dialog.getByLabel("Keterangan").fill("Pembelian alat uji UI");
  await dialog.getByRole("button", { name: "Simpan transaksi" }).click();
  await expect(dialog).toHaveCount(0);
  assert.ok(
    (await api("snapshot")).body.cash.some(
      (e) => e.description === "Pembelian alat uji UI" && e.amount === 20000,
    ),
  );
  const exported = await context.request.get(base + "/api/export");
  assert.equal(exported.status(), 200);
  assert.ok((await exported.text()).includes("Pembelian alat uji UI"));
  await page
    .getByRole("button", { name: "Pilih rentang", exact: true })
    .click();
  await expect(dialog).toContainText("Pilih rentang tanggal");
  await dialog.getByRole("button", { name: "Tutup dialog" }).click();
  pass("form kas, rentang dan ekspor CSV");

  await page
    .getByRole("button", { name: "Tutup kas hari ini", exact: true })
    .click();
  const snapshot = (await api("snapshot")).body;
  const expected = snapshot.cash
    .filter((e) => e.method === "CASH")
    .reduce((n, e) => n + (e.kind === "INCOME" ? e.amount : -e.amount), 0);
  const counted = dialog.getByLabel("Jumlah uang fisik (Rp)");
  const counter = dialog.getByText("Hitung per pecahan", { exact: true });
  await counter.click();
  const notes = dialog.getByLabel("Jumlah pecahan Rp100.000", { exact: true });
  const coins = dialog.getByLabel("Jumlah pecahan Rp500", { exact: true });
  await notes.fill("2");
  await coins.fill("3");
  await expect(counted).toHaveValue("201500");
  await expect(dialog).toContainText("Total pecahan Rp201.500");
  await counted.fill("");
  await expect(notes).toHaveValue("");
  await expect(coins).toHaveValue("");
  await counter.click();
  pass("hitung pecahan uang dan pengosongan rincian setelah input manual");
  await counted.fill(String(expected + 1));
  await expect(dialog).toContainText("Uang fisik lebih Rp1");
  await counted.fill(String(expected));
  await expect(dialog).toContainText("Uang fisik sesuai dengan saldo");
  await dialog
    .getByLabel("Catatan selisih / penutupan")
    .fill("Penutupan database pengujian UI");
  await page.screenshot({
    path: "docs/previews/tutup-kas-modal.png",
    fullPage: true,
    caret: "initial",
  });
  await dialog.getByRole("button", { name: "Konfirmasi tutup kas" }).click();
  await expect(dialog).toHaveCount(0);
  assert.equal((await api("snapshot")).body.closes[0].difference, 0);
  assert.equal(
    (
      await api("cash", "POST", {
        kind: "EXPENSE",
        category: "Operasional",
        description: "Ditolak",
        amount: 1000,
        date: snapshot.today,
        method: "CASH",
      })
    ).status,
    409,
  );
  pass("tutup kas UI dan penolakan perubahan periode tertutup");

  await page.goto(base + "/dashboard");
  const operations = page.getByRole("region", {
    name: "Ringkasan operasional",
  });
  await operations
    .getByRole("button", { name: /Tindak lanjut hari ini/ })
    .click();
  await expect(operations).toContainText("Arus kas bersih");
  await operations
    .getByRole("button", { name: /Periksa kualitas data/ })
    .click();
  const filters = operations.getByRole("group", {
    name: "Pemeriksaan barang aktif",
  });
  await expect(
    filters.getByRole("button", { name: /Stok ≤ 7 hari/ }),
  ).toHaveAttribute("aria-pressed", "true");
  await filters.getByRole("button", { name: /Tanpa mutasi/ }).click();
  await expect(operations).toContainText("Pindah rak tidak dihitung");
  await filters.getByRole("button", { name: /Periksa data/ }).click();
  await expect(operations).toContainText("Saldo dihitung dari stok awal");
  await filters.getByRole("button", { name: /Semua barang/ }).click();
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(operations).toBeVisible();
  assert.ok(
    await operations.evaluate((el) => el.scrollWidth <= el.clientWidth + 1),
  );
  const items = (await api("operations?view=stock")).body;
  const first = items.slice(0, 6).find((row) => !row.needsReview);
  const product = snapshot.products.find((item) => item.id === first.id);
  await operations
    .getByRole("button")
    .filter({ hasText: product.sku })
    .first()
    .click();
  await expect(dialog).toContainText("Riwayat pergerakan stok");
  await dialog.getByRole("button", { name: "Tutup dialog" }).click();
  await page.setViewportSize({ width: 1440, height: 1000 });
  pass(
    "tindak lanjut, kualitas data, perkiraan stok, mutasi dan riwayat seluler",
  );

  // Public handoff screenshots use fixture identity, never the local owner's profile.
  await page.goto(base + "/pengaturan");
  await page.getByLabel("Nama lengkap", { exact: true }).waitFor();
  for (const width of [1440, 834, 390]) {
    await page.setViewportSize({ width, height: width === 1440 ? 1000 : 844 });
    await page.screenshot({
      path: `docs/previews/pengaturan-${width}.png`,
      fullPage: true,
      caret: "initial",
    });
  }
  // A second sign-in as the same operator must not discard a checkout.
  const other = await context.newPage();
  await other.goto(base + "/dashboard");
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.goto(base + "/kasir?buat=1");
  const customer = page.getByLabel("Nama pelanggan", { exact: true });
  await page.getByLabel("Cari barang untuk nota").waitFor();
  await customer.fill("Latihan dua tab");
  const hasDraft = () => page.evaluate(() =>
    Object.keys(sessionStorage).some((key) => key.startsWith("yonk-checkout:draft:")),
  );
  await expect.poll(hasDraft).toBe(true);
  await other.evaluate(() => {
    const actor = document.getElementById("main-content").dataset.workshopActor;
    localStorage.setItem("yonk-session-change", actor);
    localStorage.removeItem("yonk-session-change");
  });
  await other.locator('button[aria-label^="Akun "]').click();
  await expect(customer).toHaveValue("Latihan dua tab");
  assert.ok(await hasDraft());
  const prompts = [];
  page.on("dialog", async (d) => {
    prompts.push(d.type());
    await d.accept();
  });
  await other.getByRole("button", { name: "Keluar dari akun" }).click();
  await page.waitForURL("**/login");
  assert.deepEqual(prompts, []);
  assert.equal(await hasDraft(), false);
  await other.close();
  pass("draf tetap saat akun sama dan ditutup saat keluar di tab lain");
  assert.equal(errors.length, 0);
} catch (error) {
  await page
    .screenshot({ path: ".work/qa/secondary-failure.png", fullPage: true })
    .catch(() => {});
  throw error;
} finally {
  await fs.writeFile(
    ".work/qa/secondary-report.json",
    JSON.stringify({ results, errors }, null, 2),
  );
  await browser.close();
}
