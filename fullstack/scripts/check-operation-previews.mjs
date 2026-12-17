import { captureWorkspace } from "./workspace-preview.mjs";
import assert from "node:assert/strict";
import { writeFile } from "node:fs/promises";
import { chromium, expect } from "@playwright/test";
import sharp from "sharp";

const base = process.env.APP_URL;
if (
  base !== "http://localhost:3100" ||
  !new URL(process.env.DATABASE_URL).pathname.endsWith("_ui_test") ||
  process.env.SEED_ADMIN_EMAIL !== "admin@example.test"
)
  throw new Error("Run through the isolated UI fixture.");

const browser = await chromium.launch({
  channel: process.env.PLAYWRIGHT_CHANNEL || "msedge",
});
const captures = [];
try {
  const firstVisit = await browser.newContext({
    reducedMotion: "no-preference",
  });
  try {
    const page = await firstVisit.newPage();
    await page.goto(base + "/login");
    const splash = page.locator(".startup-splash");
    await expect(splash).toHaveClass(/is-ready/, { timeout: 15000 });
    await expect(splash).toBeHidden();
    await expect(splash.locator(".splash-stage")).toHaveCount(0);
  } finally {
    await firstVisit.close();
  }
  for (const width of [1440, 390]) {
    const context = await browser.newContext({
      viewport: { width, height: width === 1440 ? 1000 : 844 },
      reducedMotion: "reduce",
      serviceWorkers: "block",
    });
    const page = await context.newPage();
    const capture = async (name, options = {}) => {
      const file = `${name}-${width}.png`;
      await page.evaluate(() => document.fonts.ready);
      await page.screenshot({ path: "docs/previews/" + file, ...options });
      captures.push(file);
    };
    // Keep the first server-rendered frame visible while its illustration loads.
    const chunks = "**/_next/static/**/*.js*";
    await page.route(chunks, (route) => route.abort());
    await page.goto(base + "/login");
    await expect(page.locator(".startup-splash")).toBeVisible();
    await expect(
      page.locator(".startup-splash .glass, .startup-splash .splash-card"),
    ).toHaveCount(0);
    await expect(page.locator(".splash-title")).toHaveText("Yonk Jaya");
    await page
      .locator(".startup-splash img")
      .evaluate((image) => image.decode());
    for (const [w, h] of [
      [width, width === 1440 ? 1000 : 844],
      [320, 568],
      [568, 320],
    ]) {
      await page.setViewportSize({ width: w, height: h });
      const art = await page.locator(".startup-splash img").boundingBox();
      const title = await page
        .locator(".startup-splash .splash-title")
        .boundingBox();
      assert.ok(
        art &&
          title &&
          (art.y + art.height <= title.y + 1 ||
            art.x + art.width <= title.x + 1),
      );
    }
    await page.setViewportSize({ width, height: width === 1440 ? 1000 : 844 });
    await capture("splash");
    await page.reload();
    await expect(page.locator(".startup-splash")).toBeHidden();
    await page.unroute(chunks);

    const login = await context.request.post(base + "/api/auth/login", {
      data: {
        email: process.env.SEED_ADMIN_EMAIL,
        password: process.env.SEED_ADMIN_PASSWORD,
      },
      headers: { Origin: base },
    });
    assert.equal(login.status(), 200);
    await page.goto(base + "/montir");
    await page
      .getByRole("button", { name: "Tambah montir", exact: true })
      .click();
    const footer = page.getByRole("dialog").locator(".modal-footer");
    await expect(footer).toHaveCSS("background-color", "rgba(0, 0, 0, 0)");
    await expect(footer).toHaveCSS("position", "static");
    await page.getByRole("button", { name: "Tutup dialog" }).click();
    await page.goto(base + "/kasir?buat=1");
    await expect(
      page.getByRole("link", { name: "Buat nota baru", exact: true }),
    ).toHaveCount(0);
    const catalog = page.getByRole("region", { name: "Katalog barang" });
    await catalog.locator("button:enabled").first().click();
    if (width === 390) {
      await page.getByRole("button", { name: /Lihat nota/ }).click();
      await expect(catalog).toBeHidden();
    } else {
      await page.setViewportSize({ width: 834, height: 900 });
      const boxes = await Promise.all([
        catalog.boundingBox(),
        page.locator(".cart").boundingBox(),
      ]);
      assert.ok(boxes[0].x + boxes[0].width <= boxes[1].x);
      for (const width of [834, 1440]) {
        await page.setViewportSize({ width, height: 900 });
        const heights = await page
          .locator(".pos-layout > :is(.catalog, .cart)")
          .evaluateAll((panels) =>
            panels.map((panel) => panel.getBoundingClientRect().height),
          );
        assert.ok(
          Math.abs(heights[0] - heights[1]) <= 1,
          JSON.stringify(heights),
        );
      }
      await expect(catalog).toHaveJSProperty("scrollTop", 0);
    }
    await page
      .getByLabel("Nama pelanggan", { exact: true })
      .fill("Pelanggan uji");
    const quantityButton = page.getByRole("button", { name: /^Ubah jumlah .+, saat ini / }).first();
    await quantityButton.click();
    const quantityModal = page.getByRole("dialog", { name: "Ubah jumlah barang" });
    const amount = quantityModal.locator("input");
    const applyQuantity = quantityModal.getByRole("button", { name: "Terapkan jumlah" });
    for (const invalid of ["", "-1", "0", "1.5", "1001"]) {
      await amount.fill(invalid);
      await expect(applyQuantity).toBeDisabled();
    }
    await amount.fill("1");
    await applyQuantity.click();
    await expect(quantityModal).toHaveCount(0);
    await expect(quantityButton).toHaveText("1");
    const estimate = page.locator(".cart details").filter({ hasText: "Estimasi biaya untuk pelanggan" });
    await estimate.locator("summary").click();
    await expect(estimate.getByText(/Total estimasi/)).toBeVisible();
    await expect(estimate).not.toContainText("Pelanggan uji");
    await expect(estimate).toContainText("tidak berlaku sebagai bukti pembayaran");
    await estimate.locator("summary").click();
    console.log("PASS customer estimate and quantity review", width);
    await page.getByRole("button", { name: "Lanjut ke pembayaran" }).click();
    await expect(page.getByRole("dialog")).toBeVisible();
    await page.getByRole("button", { name: "Tutup dialog" }).click();
    await page.goto(base + "/keuangan");
    await page.locator('.kpi-grid[aria-busy="false"]').waitFor();
    // Observe calls from trusted pointer events without leaving a native popup open.
    const startDate = page.getByLabel("Awal periode keuangan");
    await startDate.evaluate((input) => {
      input.showPicker = () => {
        input.dataset.picker = "opened";
      };
    });
    await startDate.click({ position: { x: 12, y: 15 } });
    await expect(startDate).toHaveAttribute("data-picker", "opened");
    for (const screen of [320, 390, 834, 1440]) {
      await page.setViewportSize({ width: screen, height: 900 });
      if (width === 1440) {
        await page.setViewportSize({
          width: screen,
          height: screen === 1440 ? 1000 : 844,
        });
        await captureWorkspace(page, {
          path: `docs/previews/keuangan-${screen}.png`,
        });
        await page.getByRole("button", { name: "Gunakan tema gelap" }).click();
        await captureWorkspace(page, {
          path: `docs/previews/keuangan-tinted-${screen}.png`,
        });
        await page.getByRole("button", { name: "Gunakan tema terang" }).click();
      }
      const boxes = await page
        .locator(".finance-method-actions > *")
        .evaluateAll((controls) =>
          controls.map((control) => {
            const box = control.getBoundingClientRect();
            return {
              center: box.y + box.height / 2,
              left: box.left,
              right: box.right,
            };
          }),
        );
      assert.equal(boxes.length, 3);
      for (let i = 1; i < boxes.length; i++) {
        assert.ok(Math.abs(boxes[0].center - boxes[i].center) < 2);
        assert.ok(
          boxes[i - 1].right <= boxes[i].left && boxes[i].right <= screen,
        );
      }
    }
    await page.setViewportSize({ width, height: width === 1440 ? 1000 : 844 });
    await page
      .locator(".filter-bar")
      .getByRole("button", { name: "Unduh laporan" })
      .click();
    const dialog = page.getByRole("dialog");
    await expect(dialog.getByLabel("Format file")).toHaveValue("pdf");
    await expect(
      dialog.getByLabel("Format file").locator("option"),
    ).toHaveCount(3);
    await capture("ekspor-laporan");

    await page.goto(base + "/montir");
    await page.locator(".master-row").first().click();
    await page.getByRole("button", { name: "Ubah profil" }).click();
    await dialog.getByLabel("Siklus pembayaran").selectOption("MONTHLY");
    await expect(dialog.getByLabel("Minimum bulanan (Rp)")).toBeVisible();
    await capture("pengaturan-ongkos-bulanan");

    await page.goto(base + "/dashboard");
    const bell = page.getByRole("button", { name: /^Notifikasi:/ });
    await bell.click();
    await expect(dialog.getByLabel("Filter pemberitahuan")).toBeVisible();
    await expect(
      dialog.getByText("Operasional", { exact: true }).first(),
    ).toBeVisible();
    await capture("kotak-pemberitahuan");
    const attention = dialog.getByRole("region", {
      name: "Stok perlu perhatian",
    });
    await expect(attention).toBeVisible();
    await page.keyboard.press("Escape");
    await bell.click();
    await expect(attention).toBeInViewport();
    await capture("stok-perlu-perhatian-pesan");
    await page.keyboard.press("Escape");
    await bell.click();
    if (width === 390) {
      const create = await context.request.post(base + "/api/products", {
        headers: { Origin: base },
        data: {
          sku: "000-CEK-STOK",
          name: "Barang uji pemulihan stok",
          category: "Uji",
          location: "Rak uji",
          stock: 0,
          minStock: 1,
          buyPrice: 3000,
          sellPrice: 5000,
          unit: "pcs",
        },
      });
      assert.ok(create.ok());
      const { id } = await create.json();
      const row = attention
        .getByRole("listitem")
        .filter({ hasText: "Barang uji pemulihan stok" });
      await attention.getByRole("combobox").selectOption("Habis");
      await expect(row).toContainText("Sisa 0", { timeout: 20000 });
      await page.keyboard.press("Escape");
      await bell.click();
      await expect(row).toContainText("Habis");
      const receive = () =>
        context.request.post(base + "/api/products/" + id + "/receive", {
          headers: { Origin: base },
          data: { quantity: 1, cost: 3000, supplier: "Supplier uji" },
        });
      assert.ok((await receive()).ok());
      await attention.getByRole("combobox").selectOption("Menipis");
      await expect(row).toContainText("Sisa 1", { timeout: 20000 });
      assert.ok((await receive()).ok());
      await expect(row).toHaveCount(0, { timeout: 20000 });
      await page.keyboard.press("Escape");
      await bell.click();
      await attention.getByRole("combobox").selectOption("Menipis");
      await expect(row).toHaveCount(0);
    }

    // Validate the real local dialog and destination without loading remote business data.
    const dashboardOrigin =
      process.env.NEXT_PUBLIC_STREAMLIT_ORIGIN?.trim() ||
      "https://dashboard-yonk-jaya-terus.streamlit.app";
    await context.route(new URL("/**", dashboardOrigin).href, (route) => {
      const { searchParams } = new URL(route.request().url());
      // Reproduce the Cloud wrapper for sales and a direct embed for inventory.
      const wrapped = searchParams.has("embed") &&
        searchParams.get("laporan") === "Kinerja penjualan";
      return route.fulfill({
        contentType: "text/html",
        body: wrapped ? '<iframe src="/~/+/"></iframe>' : "<body>Streamlit</body>",
      });
    });
    const analysisPage = await page.goto(base + "/analisis");
    const directives = analysisPage
      ?.headers()
      ["content-security-policy"]?.split("; ");
    assert.ok(
      directives?.includes("frame-src " + new URL(dashboardOrigin).origin),
    );
    const openReport = page.getByRole("button", { name: "Dasbor Streamlit", exact: true });
    const link = dialog.getByRole("link", { name: "Buka di tab baru" });
    const frame = dialog.locator('iframe[title="Dasbor kinerja Bengkel Terus Jaya Motor"]');
    const showReport = async (standalone) => {
      await openReport.click();
      await expect(dialog).toBeVisible();
      await expect(link).toHaveAttribute("href", standalone.href);
      await expect(link).toHaveAttribute("target", "_blank");
      await expect(link).toHaveAttribute("rel", /noopener/);
      const embedded = new URL(standalone);
      embedded.searchParams.set("embed", "true");
      embedded.searchParams.append("embed_options", "show_toolbar");
      await expect(frame).toHaveAttribute("src", embedded.href);
      await expect(frame).toBeVisible();
      assert.equal(context.pages().length, 1);
    };
    const checkAccess = async (report) => {
      const body = report.locator("body");
      await expect(body).toHaveText("Streamlit");
      await body.evaluate((element, origin) => {
        const challenge = Array.from(crypto.getRandomValues(new Uint8Array(32)),
          (byte) => byte.toString(16).padStart(2, "0")).join("");
        window.addEventListener("message", (event) => {
          if (event.origin !== origin || event.source !== window.top) return;
          const data = event.data;
          if (data?.type === "yonk:report-access" && data.challenge === challenge &&
              /^[a-f0-9]{64}$/.test(data.proof) && data.expiresAt > Date.now()) {
            element.textContent = "Akses diterima";
          }
          if (data?.type === "yonk:report-refresh" && data.challenge === challenge &&
              Object.keys(data).sort().join(",") === "challenge,type") {
            element.dataset.refresh = "received";
          }
        });
        window.top.postMessage({ type: "yonk:report-request", challenge }, origin);
      }, base);
      await expect(body).toHaveText("Akses diterima", { timeout: 15000 });
      assert.equal(context.pages().length, 1);
    };
    const closeReport = async () => {
      await dialog.getByRole("button", { name: "Tutup dialog" }).click();
      await expect(frame).toHaveCount(0);
    };
    const expected = new URL("/", dashboardOrigin);
    expected.searchParams.set("laporan", "Kinerja penjualan");
    for (const label of ["Dari tanggal", "Sampai tanggal"]) {
      expected.searchParams.append("sales_period", await page.getByLabel(label, { exact: true }).inputValue());
    }
    await showReport(expected);
    const salesFrame = frame.contentFrame().frameLocator("iframe");
    await checkAccess(salesFrame);
    // The normal connection recovery path fetches a fresh workspace snapshot.
    // The nested frame must get only a wake-up signal, without an iframe reload.
    await page.evaluate(() => window.dispatchEvent(new Event("online")));
    await expect(salesFrame.locator("body")).toHaveAttribute("data-refresh", "received", { timeout: 15000 });
    // Follow the currently selected report, but never copy embed flags to a new tab.
    await salesFrame.locator("body").evaluate((_, origin) => {
      window.top.postMessage({
        type: "yonk:report-view",
        query: "laporan=Arsip+dan+penjualan+baru&status=Lunas&embed=true",
      }, origin);
    }, base);
    expected.search = "?laporan=Arsip+dan+penjualan+baru&status=Lunas";
    await expect(link).toHaveAttribute("href", expected.href);
    const newTab = page.waitForEvent("popup");
    await link.click();
    const reportTab = await newTab;
    await expect(reportTab).toHaveURL(expected.href);
    await reportTab.close();
    await expect(dialog).toBeVisible();
    await closeReport();
    await page.getByRole("button", { name: "Rekomendasi stok", exact: true }).click();
    await showReport(new URL("/?laporan=Persediaan+saat+ini", dashboardOrigin));
    await checkAccess(frame.contentFrame());
    await dialog.getByRole("button", { name: "Muat ulang dasbor" }).click();
    await checkAccess(frame.contentFrame());
    await closeReport();
    await page.getByRole("button", { name: "Kinerja bengkel", exact: true }).click();
    await page.getByLabel("Sumber data", { exact: true }).selectOption("historical");
    expected.search = "?laporan=Arsip+penjualan&archive_period=2024-01-01&archive_period=2025-12-31";
    await showReport(expected);
    const bounds = await frame.boundingBox();
    assert.ok(bounds && bounds.y > 0);
    await capture("navigasi-streamlit", {
      clip: { x: 0, y: 0, width, height: Math.floor(bounds.y) },
    });
    const archiveFrame = frame.contentFrame().locator("body");
    await expect(archiveFrame).toHaveText("Streamlit");
    await archiveFrame.evaluate((_, origin) => {
      window.top.postMessage({
        type: "yonk:report-view",
        query: "laporan=Arsip+penjualan&archive_period=2025-12-31&archive_period=2025-12-31&status=Semua+status&kategori=Semua+kategori",
      }, origin);
    }, base);
    await expect(link).toHaveAttribute("href", /archive_period=2025-12-31&archive_period=2025-12-31/);
    await closeReport();
    await expect(page.getByLabel("Dari tanggal", { exact: true })).toHaveValue("2025-12-31");
    await expect(page.getByLabel("Sampai tanggal", { exact: true })).toHaveValue("2025-12-31");
    await expect(page.locator(".analytics-kpi strong").first()).toHaveText("Rp9.795.000", { timeout: 15000 });
    await page.getByLabel("Sumber data", { exact: true }).selectOption("live");
    await page.getByLabel("Dari tanggal", { exact: true }).fill("2024-01-01");
    await page.getByLabel("Sampai tanggal", { exact: true }).fill("2024-01-31");
    await page.getByRole("button", { name: "Lihat arsip penjualan" }).click();
    await expect(page.getByLabel("Sumber data", { exact: true })).toHaveValue("historical");
    await expect(page.locator(".analytics-kpi strong").first()).toHaveText("Rp211.462.007", { timeout: 15000 });
    if (width === 390) {
      await page.goto(base + "/pengaturan");
      const personal = page.getByRole("group", {
        name: "Foto profil saya",
        exact: true,
      });
      for (const [extension, format] of [
        ["jpg", "jpeg"],
        ["jpeg", "jpeg"],
        ["png", "png"],
        ["webp", "webp"],
      ]) {
        const buffer = await sharp({
          create: { width: 24, height: 32, channels: 3, background: "#334663" },
        })
          .toFormat(format)
          .toBuffer();
        await personal
          .getByLabel("Foto profil saya", { exact: true })
          .setInputFiles({
            name: "foto." + extension,
            mimeType: "image/" + format,
            buffer,
          });
        await expect(personal.locator("img")).toHaveAttribute(
          "src",
          /^data:image\/webp;base64,/,
        );
        await personal.getByRole("button", { name: "Batalkan" }).click();
      }
      const svg = Buffer.from(
        '<svg xmlns="http://www.w3.org/2000/svg" width="64" height="64"><circle cx="32" cy="32" r="28" fill="navy"/></svg>',
      );
      for (const [name, scope] of [
        ["Foto profil saya", "profile"],
        ["Foto profil bengkel", "workshop"],
      ]) {
        const group = page.getByRole("group", { name, exact: true });
        await group.getByLabel(name, { exact: true }).setInputFiles({
          name: "foto.svg",
          mimeType: "image/svg+xml",
          buffer: svg,
        });
        await group.getByRole("button", { name: "Simpan foto" }).click();
        await expect(
          group.getByRole("button", { name: "Hapus foto" }),
        ).toBeVisible();
        const image = await context.request.get(base + "/api/photos/" + scope);
        assert.equal(image.status(), 200);
        assert.equal(image.headers()["content-type"], "image/webp");
        assert.equal((await image.body()).subarray(8, 12).toString(), "WEBP");
        await group.getByRole("button", { name: "Hapus foto" }).click();
        await expect(
          group.getByRole("button", { name: "Hapus foto" }),
        ).toHaveCount(0);
      }
    }
    await context.close();
  }
  await writeFile(
    ".work/qa/operation-previews.json",
    JSON.stringify({ captures }, null, 2),
  );
  console.log(
    `PASS ${captures.length} operational previews using synthetic fixtures`,
  );
} finally {
  await browser.close();
}
