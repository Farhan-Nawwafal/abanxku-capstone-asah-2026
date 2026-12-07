import "dotenv/config";
import { chromium, expect } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import assert from "node:assert/strict";
import fs from "node:fs/promises";

const base = process.env.APP_URL;
if (!base?.endsWith(":3100"))
  throw new Error("Run via npm run test:e2e against isolated fixtures.");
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
const streamStatuses = [];
page.on("response", (response) => {
  if (new URL(response.url()).pathname === "/api/events")
    streamStatuses.push(response.status());
});
const results = [],
  errors = [];
page.on("pageerror", (e) => errors.push(e.message));
const api = async (
  path,
  method = "GET",
  data,
  ctx = context,
  origin = base,
) => {
  const response = await ctx.request.fetch(base + "/api/" + path, {
    method,
    data,
    headers: { Origin: origin, "Content-Type": "application/json" },
  });
  return {
    status: response.status(),
    body: await response.json(),
    headers: response.headers(),
  };
};
const pass = (name) => {
  results.push(name);
  console.log("PASS " + name);
};
await fs.mkdir(".work/qa", { recursive: true });
async function closeModal() {
  await page.getByRole("button", { name: "Tutup dialog", exact: true }).click();
}
try {
  await page.goto(base + "/login");
  await page.locator('input[type="email"]').fill(process.env.SEED_ADMIN_EMAIL);
  await page
    .locator('input[type="password"]')
    .fill(process.env.SEED_ADMIN_PASSWORD);
  await page.getByRole("button", { name: "Masuk ke bengkel" }).click();
  await page.waitForURL("**/dashboard");
  const cookie = (await context.cookies()).find(
    (c) => c.name === "yonk_session",
  );
  assert.ok(cookie?.httpOnly && cookie.sameSite === "Lax");
  pass("login UI dan cookie HttpOnly/SameSite");

  const anon = await browser.newContext();
  assert.equal((await api("snapshot", "GET", undefined, anon)).status, 401);
  assert.equal(
    (await api("cash", "POST", {}, context, "https://untrusted.example"))
      .status,
    403,
  );
  assert.equal(
    (
      await api(
        "auth/register",
        "POST",
        {
          name: "QA",
          email: "owner-request@example.test",
          password: "A sufficiently long test password",
          role: "OWNER",
        },
        anon,
      )
    ).status,
    400,
  );
  for (const role of ["CASHIER", "MECHANIC"]) {
    const email = role.toLowerCase() + "@example.test",
      password = "A sufficiently long test password";
    assert.equal(
      (
        await api(
          "auth/register",
          "POST",
          { name: "QA " + role, email, password, role },
          anon,
        )
      ).status,
      201,
    );
    assert.equal(
      (await api("auth/login", "POST", { email, password }, anon)).status,
      403,
    );
    const users = (await api("users")).body;
    const user = users.find((u) => u.email === email);
    assert.equal(
      (
        await api("users/" + user.id, "PATCH", {
          role,
          status: "ACTIVE",
          ...(role === "MECHANIC"
            ? { mechanicId: (await api("snapshot")).body.mechanics.at(-1).id }
            : {}),
        })
      ).status,
      200,
    );
    assert.equal(
      (await api("auth/login", "POST", { email, password }, anon)).status,
      200,
    );
    assert.equal((await api("users", "GET", undefined, anon)).status, 403);
    assert.equal((await api("cash/close", "POST", {}, anon)).status, 403);
    if (role === "MECHANIC") {
      assert.equal(
        (await api("analytics?source=live", "GET", undefined, anon)).status,
        403,
      );
      const snap = (await api("snapshot", "GET", undefined, anon)).body;
      assert.equal(snap.cash.length, 0);
      assert.ok(snap.products.every((p) => p.buyPrice === 0));
    }
    await api("auth/logout", "POST", {}, anon);
  }
  await anon.close();
  pass(
    "API menolak sesi kosong, Origin asing, OWNER publik dan eskalasi peran",
  );

  await page.goto(base + "/stok");
  await page
    .getByRole("button", { name: "Tambah barang", exact: true })
    .click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Kode barang").fill("QA-001");
  await dialog.getByLabel("Nama barang").fill("Oli pengujian UI");
  await dialog.getByLabel("Kategori", { exact: true }).fill("Oli");
  await dialog.getByLabel("Harga beli / modal (Rp)").fill("20000");
  await dialog.getByLabel("Harga jual (Rp)").fill("30000");
  await dialog.getByLabel("Stok awal", { exact: false }).fill("10");
  await dialog.getByLabel("Batas minimum").fill("3");
  await dialog.getByLabel("Lokasi penyimpanan").fill("Rak QA-1");
  await dialog
    .getByRole("button", { name: "Simpan barang", exact: true })
    .click();
  await expect(dialog).toHaveCount(0);
  await page.getByLabel("Cari barang", { exact: true }).fill("QA-001");
  await page.locator(".master-row").first().click();
  await page.getByRole("button", { name: "Barang masuk", exact: true }).click();
  await dialog.getByLabel("Jumlah diterima").fill("2");
  await dialog.getByLabel("Harga beli per unit (Rp)").fill("20000");
  await dialog.getByLabel("Supplier").fill("Supplier uji");
  await dialog
    .getByRole("button", { name: "Catat barang masuk", exact: true })
    .click();
  await expect(dialog).toHaveCount(0);
  const product = (await api("snapshot")).body.products.find(
    (p) => p.sku === "QA-001",
  );
  assert.equal(product.stock, 12);
  pass("form tambah barang dan penerimaan memperbarui stok/kas");

  await page.goto(base + "/kasir?buat=1");
  await page.getByLabel("Cari barang untuk nota").fill("QA-001");
  await page
    .getByRole("button", {
      name: "Tambah Oli pengujian UI ke nota",
      exact: true,
    })
    .click();
  await page
    .getByLabel("Nama pelanggan", { exact: true })
    .fill("Pelanggan pengujian UI");
  await page.getByRole("button", { name: "Tambah jasa", exact: true }).click();
  await dialog.getByLabel("Nama pekerjaan").fill("Servis pengujian UI");
  await dialog.getByRole("button", { name: "Tambahkan jasa" }).click();
  await page.getByRole("button", { name: "Simpan sebagai draf" }).click();
  await page.waitForURL("**/kasir?nota=*");
  await page.getByRole("button", { name: "Selesaikan", exact: true }).click();
  await dialog.getByRole("button", { name: "Pekerjaan sudah selesai" }).click();
  await expect(dialog).toHaveCount(0);
  await page.getByRole("button", { name: "Bayar nota", exact: true }).click();
  await dialog.getByLabel("Uang diterima (Rp)").fill("100000");
  await dialog.getByRole("button", { name: /Selesaikan pembayaran/ }).click();
  await expect(dialog).toContainText("Pembayaran berhasil");
  await page.screenshot({
    path: "docs/previews/nota-modal.png",
    fullPage: true,
    caret: "initial",
  });
  await closeModal();
  assert.equal(
    (await api("snapshot")).body.products.find((p) => p.id === product.id)
      .stock,
    11,
  );
  pass("UI nota barang+jasa, draf â†’ selesai â†’ lunas, kembalian dan nota");

  await page.goto(base + "/analisis");
  await page.locator(".analytics-kpi").first().waitFor();
  assert.equal(await page.locator(".analytics-kpi").count(), 6);
  assert.equal(await page.locator(".chart-grid > *").count(), 8);
  await expect(page.getByText(/Pembaruan langsung aktif/))
    .toBeVisible({ timeout: 20000 })
    .catch((error) => {
      throw new Error(
        "Status koneksi SSE selama navigasi: " + streamStatuses.join(", "),
        { cause: error },
      );
    });
  const beforeText = await page
    .locator(".analytics-kpi strong")
    .first()
    .innerText();
  const now = new Date().toLocaleDateString("sv-SE", {
    timeZone: "Asia/Jakarta",
  });
  const before = (await api(`analytics?source=live&from=${now}&to=${now}`))
    .body;
  const paid = await api("sales", "POST", {
    requestKey: crypto.randomUUID(),
    customer: "Pelanggan SSE",
    discount: 0,
    status: "PAID",
    method: "CASH",
    tendered: 30000,
    lines: [
      {
        kind: "product",
        productId: product.id,
        name: product.name,
        quantity: 1,
        price: 30000,
      },
    ],
  });
  assert.equal(paid.status, 201);
  await expect(page.locator(".analytics-kpi strong").first()).not.toHaveText(
    beforeText,
    { timeout: 12000 },
  );
  const after = (await api(`analytics?source=live&from=${now}&to=${now}`)).body;
  assert.equal(after.revenue - before.revenue, 30000);
  assert.equal(after.transactions - before.transactions, 1);
  pass("SSE memperbarui 6 KPI / 8 visual tanpa reload halaman");
  await page.getByLabel("Sumber data").selectOption("historical");
  await expect(page.locator(".analytics-kpi strong").first()).toContainText(
    "4.637.507.712",
  );
  await page.screenshot({
    path: "docs/previews/analisis-historis.png",
    fullPage: true,
    caret: "initial",
  });
  pass("enam KPI historis tetap sesuai populasi DS");

  await page
    .getByRole("button", { name: "Asisten bengkel", exact: true })
    .click();
  await dialog
    .getByLabel("Pertanyaan untuk asisten")
    .fill("Apa stok barang yang perlu dibeli?");
  await dialog.getByRole("button", { name: "Kirim pertanyaan" }).click();
  await expect(dialog).toContainText("Ringkasan aturan");
  await dialog
    .getByLabel("Pertanyaan untuk asisten")
    .fill("Siapa presiden Mars?");
  await dialog.getByRole("button", { name: "Kirim pertanyaan" }).click();
  await expect(dialog).toContainText("Saya membantu pekerjaan bengkel");
  await closeModal();
  pass("asisten fallback dan di luar topik");

  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(base + "/kasir?buat=1");
  await page.getByLabel("Cari barang untuk nota").fill("QA-001");
  await page
    .getByRole("button", {
      name: "Tambah Oli pengujian UI ke nota",
      exact: true,
    })
    .click();
  await page.getByRole("button", { name: /Rincian nota \(1\)/ }).click();
  await expect(page.locator(".cart")).toBeVisible();
  await expect(page.locator(".catalog")).toBeHidden();
  await page.getByRole("button", { name: "Pilih barang", exact: true }).click();
  await expect(page.locator(".catalog")).toBeVisible();
  await page.getByRole("link", { name: "Stok", exact: true }).click();
  await expect(dialog).toContainText("Buang draf");
  await dialog.getByRole("button", { name: "Buang draf", exact: true }).click();
  await page.waitForURL("**/stok");
  await page
    .getByRole("button", { name: "Tambah barang", exact: true })
    .click();
  const accessibility = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21aa"])
    .analyze();
  assert.equal(
    accessibility.violations.length,
    0,
    JSON.stringify(
      accessibility.violations.map((v) => ({
        id: v.id,
        nodes: v.nodes.map((n) => n.failureSummary),
      })),
    ),
  );
  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
  pass("kasir mobile, konfirmasi navigasi, aksesibilitas dialog dan Escape");
  assert.equal(errors.length, 0, errors.join("\n"));
} catch (error) {
  await page
    .screenshot({ path: ".work/qa/flow-failure.png", fullPage: true })
    .catch(() => {});
  await fs
    .writeFile(".work/qa/flow-failure.html", await page.content())
    .catch(() => {});
  throw error;
} finally {
  await fs.writeFile(
    ".work/qa/flows-report.json",
    JSON.stringify({ results, errors }, null, 2),
  );
  await browser.close();
}
