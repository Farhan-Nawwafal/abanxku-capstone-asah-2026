import "dotenv/config";
import { chromium, expect as baseExpect } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import assert from "node:assert/strict";
import fs from "node:fs/promises";

const base = process.env.APP_URL;
const expect = baseExpect.configure({ timeout: 15000 });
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
page.setDefaultNavigationTimeout(60000);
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
  await page.waitForURL("**/dashboard", { waitUntil: "commit" });
  const cookie = (await context.cookies()).find(
    (c) => c.name === "yonk_session",
  );
  assert.ok(cookie?.httpOnly && cookie.sameSite === "Lax");
  pass("login UI dan cookie HttpOnly/SameSite");

  const shortcuts = page.getByRole("region", { name: "Akses cepat" });
  await shortcuts.getByRole("button", { name: "Buka peta rak stok" }).click();
  await expect(
    page.getByRole("dialog", { name: "Peta lokasi penyimpanan" }),
  ).toBeVisible();
  await closeModal();
  await shortcuts.getByRole("button", { name: "Catat transaksi kas" }).click();
  await expect(
    page.getByRole("dialog", { name: "Catat transaksi kas" }),
  ).toBeVisible();
  await closeModal();
  const rack = shortcuts.locator(".rack-preview button").first();
  const location = await rack.locator("strong").innerText();
  await rack.click();
  await expect(
    page.getByRole("dialog").getByRole("button", { pressed: true }),
  ).toContainText(location);
  await closeModal();
  await expect(
    shortcuts.getByRole("link", { name: "Cari nota pelanggan" }),
  ).toHaveCount(0);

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
    for (const endpoint of ["analytics?source=live", "export", "settings"]) {
      assert.equal((await api(endpoint, "GET", undefined, anon)).status, 403);
    }
    const rolePage = await anon.newPage();
    await rolePage.goto(base + "/analisis");
    await expect(rolePage).toHaveURL(base + "/dashboard");
    await expect(rolePage.locator('a[href="/analisis"]')).toHaveCount(0);
    const snap = (await api("snapshot", "GET", undefined, anon)).body;
    assert.deepEqual(snap.dailySales, []);
    assert.equal(snap.settings.streamlitUrl, "");
    if (role === "CASHIER") {
      await expect(
        rolePage.getByRole("heading", { name: "Meja kasir", level: 1 }),
      ).toBeVisible();
      const ledger = await api(
        "finance/history?recordedById=ignored",
        "GET",
        undefined,
        anon,
      );
      assert.equal(ledger.status, 200);
      assert.deepEqual(ledger.body.items, []);
      assert.deepEqual(snap.cash, []);
      await rolePage.goto(base + "/keuangan");
      await expect(
        rolePage.getByRole("heading", { name: "Buku kas saya" }),
      ).toBeVisible();
      await expect(
        rolePage.getByRole("button", {
          name: /Ekspor laporan|Tutup kas|Unduh laporan/,
        }),
      ).toHaveCount(0);
    }
    await rolePage.goto(base + "/panduan");
    await expect(rolePage.locator('a[href="/analisis"]')).toHaveCount(0);
    if (role === "MECHANIC")
      await expect(rolePage.locator('a[href^="/kasir"]')).toHaveCount(0);
    const workspace = role === "CASHIER" ? "kasir" : "montir";
    for (const width of [320, 834, 1440]) {
      await rolePage.setViewportSize({
        width,
        height: width === 1440 ? 1000 : 844,
      });
      for (const path of role === "CASHIER"
        ? [
            "dashboard",
            "keuangan",
            "kasir",
            "montir",
            "stok",
            "pengaturan",
            "panduan",
          ]
        : ["dashboard", "montir", "stok", "pengaturan", "panduan"]) {
        await rolePage.goto(base + "/" + path);
        await expect(rolePage.locator("h1")).toBeVisible();
        if (path === "keuangan")
          await expect(
            rolePage.locator('.kpi-grid[aria-busy="false"]'),
          ).toBeVisible();
        if (path === "dashboard" && role === "CASHIER")
          await expect(rolePage.locator(".master-row").first()).toBeVisible();
        if (path === "montir")
          await expect(rolePage.locator("#pekerjaan")).toBeVisible();
        if (path === "dashboard" && role === "MECHANIC") {
          const queue = rolePage.locator("#pekerjaan");
          await expect(queue).toBeVisible();
          await expect(queue.getByText("Memuat pekerjaan servis…")).toHaveCount(
            0,
          );
          await expect(
            queue
              .locator(".row")
              .first()
              .or(queue.getByText(/^Antrean kosong/))
              .first(),
          ).toBeVisible();
        }
        if (path === "pengaturan") {
          await expect(rolePage.locator("#tim, .system-settings")).toHaveCount(
            0,
          );
          const profile = rolePage.locator(".profile-settings");
          const grid = await rolePage.locator(".settings-grid").boundingBox();
          const card = await profile.boundingBox();
          assert.ok(grid && card && Math.abs(grid.width - card.width) <= 1);
        }
        assert.equal(
          await rolePage.evaluate(
            () => document.documentElement.scrollWidth > innerWidth,
          ),
          false,
          workspace + "/" + path + " " + width,
        );
        if ((path === "dashboard" || path === "pengaturan") && width !== 834) {
          await rolePage.evaluate(() => document.fonts.ready);
          await rolePage.screenshot({
            path: `docs/previews/${path === "dashboard" ? "dasbor" : "profil"}-${workspace}-${width}.png`,
            fullPage: true,
            animations: "disabled",
          });
        }
      }
    }
    await rolePage.close();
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
  await dialog.getByLabel("Kategori", { exact: true }).selectOption("__new");
  await dialog.getByLabel("Nama kategori baru").fill("Perlengkapan uji");
  await dialog.getByLabel("Harga beli / modal (Rp)").fill("20000");
  await dialog.getByLabel("Harga jual (Rp)").fill("30000");
  await dialog.getByLabel("Stok awal", { exact: false }).fill("10");
  await dialog.getByLabel("Batas minimum").fill("3");
  await dialog.getByLabel("Lokasi penyimpanan").fill("Rak QA-1");
  await dialog
    .getByRole("button", { name: "Simpan barang", exact: true })
    .click();
  await expect(dialog).toHaveCount(0);
  await page
    .getByRole("button", { name: "Tambah barang", exact: true })
    .click();
  await expect(
    dialog
      .getByLabel("Kategori", { exact: true })
      .getByRole("option", { name: "Perlengkapan uji", exact: true }),
  ).toHaveCount(1);
  await dialog.getByRole("button", { name: "Batal", exact: true }).click();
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

  {
    const cashier = await browser.newContext({ reducedMotion: "reduce" });
    assert.equal(
      (
        await api(
          "auth/login",
          "POST",
          {
            email: "cashier@example.test",
            password: "A sufficiently long test password",
          },
          cashier,
        )
      ).status,
      200,
    );
    const page = await cashier.newPage();
    page.on("pageerror", (e) => errors.push(e.message));
    const dialog = page.getByRole("dialog");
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
    await page
      .getByRole("button", { name: "Tambah jasa", exact: true })
      .click();
    const worker = await browser.newContext({ reducedMotion: "reduce" });
    assert.equal(
      (
        await api(
          "auth/login",
          "POST",
          {
            email: "mechanic@example.test",
            password: "A sufficiently long test password",
          },
          worker,
        )
      ).status,
      200,
    );
    const assigned = (await api("snapshot", "GET", undefined, worker)).body
      .mechanics[0];
    await worker.addInitScript(() => {
      window.notificationNotes = [];
      const start = OscillatorNode.prototype.start;
      OscillatorNode.prototype.start = function (...args) {
        window.notificationNotes.push(Math.round(this.frequency.value));
        return start.apply(this, args);
      };
    });
    const workerPage = await worker.newPage();
    await workerPage.goto(base + "/dashboard");
    await expect(
      workerPage.getByRole("link", { name: "Buka antrean saya" }),
    ).toBeVisible();
    await expect(
      workerPage.getByRole("link", { name: "Mulai transaksi" }),
    ).toHaveCount(0);
    await workerPage.getByRole("link", { name: "Buka antrean saya" }).click();
    await workerPage
      .getByRole("heading", { name: "Pekerjaan servis " + assigned.name })
      .waitFor();
    await workerPage.getByRole("button", { name: /^Notifikasi:/ }).click();
    const bell = workerPage.getByRole("dialog", { name: "Pemberitahuan" });
    await expect(bell.getByLabel("Bunyi pemberitahuan")).toBeChecked();
    await bell.getByRole("button", { name: "Coba nada" }).click();
    await expect
      .poll(() => workerPage.evaluate(() => window.notificationNotes.slice(-2)))
      .toEqual([523, 659]);
    await workerPage.keyboard.press("Escape");
    await dialog.getByLabel("Montir bertugas").selectOption(assigned.id);
    await dialog.getByLabel("Nama pekerjaan").fill("Servis pengujian UI");
    await dialog.getByRole("button", { name: "Tambahkan jasa" }).click();
    await page
      .getByRole("button", { name: "Kirim pekerjaan ke montir" })
      .click();
    await page.waitForURL("**/kasir?nota=*");
    await expect(
      page.getByRole("button", { name: "Bayar nota" }),
    ).toBeDisabled();
    const job = workerPage
      .locator("#pekerjaan .row")
      .filter({ hasText: "Servis pengujian UI" });
    await expect(
      job.getByRole("button", { name: "Mulai pekerjaan" }),
    ).toBeVisible({ timeout: 35000 });
    const inbox = (await api("notifications", "GET", undefined, worker)).body;
    await expect
      .poll(
        () => workerPage.evaluate(() => window.notificationNotes.includes(554)),
        { timeout: 40000 },
      )
      .toBe(true);
    assert.ok(
      inbox.items.some(
        (n) => n.title === "Tugas servis baru" && n.href.includes(assigned.id),
      ),
    );
    await job.getByRole("button", { name: "Mulai pekerjaan" }).click();
    await job.getByRole("button", { name: "Tandai hampir selesai" }).click();
    await expect(page.locator(".service-line-detail")).toContainText(
      "Hampir selesai",
      { timeout: 35000 },
    );
    await job.getByRole("button", { name: "Tunda pekerjaan" }).click();
    await job.getByRole("button", { name: "Mulai pekerjaan" }).click();
    await job.getByRole("button", { name: "Selesaikan pekerjaan" }).click();
    await expect(page.getByRole("button", { name: "Bayar nota" })).toBeEnabled({
      timeout: 35000,
    });
    await worker.close();
    await page.getByRole("button", { name: "Bayar nota", exact: true }).click();
    await dialog.getByLabel("Uang diterima (Rp)").fill("100000");
    await dialog.getByRole("button", { name: /Selesaikan pembayaran/ }).click();
    await expect(dialog).toContainText("Pembayaran berhasil");
    await expect(dialog.locator(".receipt-status")).toHaveText("LUNAS");
    await expect(dialog.locator(".receipt")).not.toContainText(/Rp\s+\d/);
    await page.emulateMedia({ media: "print" });
    await expect(dialog.locator(".receipt-status svg")).toBeVisible();
    await expect(dialog.locator(".receipt-status")).toHaveCSS(
      "color",
      "rgb(0, 0, 0)",
    );
    await page.emulateMedia({ media: "screen" });
    await page.screenshot({
      path: "docs/previews/nota-modal.png",
      fullPage: true,
      caret: "initial",
    });
    await dialog
      .getByRole("button", { name: "Tutup dialog", exact: true })
      .click();
    await cashier.close();
  }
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
  await expect(page.locator(".insight-card p")).toHaveCount(1);
  await expect(page.locator(".insight-summary")).toContainText("pendapatan");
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
