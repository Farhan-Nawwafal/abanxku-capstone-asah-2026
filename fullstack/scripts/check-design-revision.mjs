import { captureWorkspace } from "./workspace-preview.mjs";
import "dotenv/config";
import { chromium, expect } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import assert from "node:assert/strict";
import fs from "node:fs/promises";

// Read-only checks; the only server write is creating the authenticated session.
const base = process.env.APP_URL || "http://localhost:3000";
const browser = await chromium.launch({
  channel: process.env.PLAYWRIGHT_CHANNEL || "msedge",
  headless: true,
});
const context = await browser.newContext({
  viewport: { width: 1440, height: 1000 },
  reducedMotion: "reduce",
  serviceWorkers: "block",
});
const page = await context.newPage();
page.setDefaultTimeout(30000);
const results = [],
  errors = [];
page.on("pageerror", (e) => errors.push(e.message));
const pass = (name) => {
  results.push(name);
  console.log("PASS " + name);
};
await fs.mkdir(".work/qa", { recursive: true });
try {
  const login = await context.request.post(base + "/api/auth/login", {
    data: {
      email: process.env.SEED_ADMIN_EMAIL,
      password: process.env.SEED_ADMIN_PASSWORD,
    },
    headers: { Origin: base },
  });
  assert.equal(login.status(), 200);
  for (const route of [
    "dashboard",
    "stok",
    "kasir",
    "montir",
    "keuangan",
    "analisis",
  ]) {
    await page.goto(base + "/" + route);
    await expect(page.locator("h1")).toBeVisible();
    assert.equal(
      await page.locator(".page-heading .lucide-arrow-left").count(),
      0,
    );
  }
  pass("Enam judul utama tanpa panah kembali");
  await page.goto(base + "/dashboard");
  const hero = page.locator('.kpi-art[src="/hero-dashboard.png"]');
  await expect(hero).toBeVisible();
  await expect.poll(() => hero.evaluate((el) => el.naturalWidth)).toBe(500);
  assert.match(
    await page
      .locator(".kpi.glass")
      .first()
      .evaluate((el) => getComputedStyle(el).backdropFilter),
    /blur\(64px\)/,
    "Production CSS must retain the standard backdrop-filter declaration",
  );
  const radii = await page
    .locator(
      ".desktop-nav, .nav-link, .page-heading .button, .topbar .icon-button",
    )
    .evaluateAll((nodes) =>
      nodes.map((n) => ({
        height: n.getBoundingClientRect().height,
        radius: parseFloat(getComputedStyle(n).borderTopLeftRadius),
      })),
    );
  assert.ok(radii.length > 6 && radii.every((r) => r.radius >= r.height / 2));
  await expect
    .poll(() =>
      page.evaluate(() => {
        const el = document.querySelector(".workspace-panel .detail-panel");
        const parent = el?.closest(".workspace-panel");
        if (!parent) return false;
        const style = getComputedStyle(parent);
        const outer = parseFloat(style.borderBottomRightRadius);
        const inset =
          parseFloat(style.paddingRight) + parseFloat(style.borderRightWidth);
        return (
          parseFloat(getComputedStyle(el).borderBottomRightRadius) ===
          Math.max(outer / 2, outer - inset)
        );
      }),
    )
    .toBe(true);
  pass(
    "Hero asli termuat; navbar/tombol kapsul dan radius panel mengikuti inset border",
  );
  for (const width of [1440, 834, 390, 320]) {
    await page.setViewportSize({ width, height: 844 });
    for (const route of ["dashboard", "stok"]) {
      await page.goto(base + "/" + route);
      const tabs = page.locator(".notched-panel .tabs");
      await expect(tabs).toBeVisible();
      await expect
        .poll(
          async () => {
            const box = await tabs.boundingBox();
            return box !== null && box.x >= 0 && box.x + box.width <= width;
          },
          { message: `Posisi tab ${route} pada lebar ${width} px` },
        )
        .toBe(true);
      assert.ok(
        await tabs.evaluate((el) => el.scrollWidth <= el.clientWidth + 1),
        `Clipped status controls at ${width}`,
      );
      assert.notEqual(
        await page
          .locator(".notched-panel")
          .evaluate((el) => getComputedStyle(el, "::before").maskImage),
        "none",
      );
      await tabs.getByRole("button").last().click();
      await expect(tabs.getByRole("button").last()).toHaveAttribute(
        "aria-pressed",
        "true",
      );
      await tabs.getByRole("button").first().click();
      assert.equal(
        await page.evaluate(
          () => document.documentElement.scrollWidth - innerWidth,
        ),
        0,
      );
    }
  }
  pass("Navigasi cekung dan filter berfungsi tanpa terpotong pada empat lebar");
  await page.goto(base + "/stok");
  await page
    .getByRole("button", { name: "Tambah barang", exact: true })
    .click();
  const dialog = page.getByRole("dialog"),
    body = dialog.locator(".modal-body");
  await expect(dialog).toBeVisible();
  // Wait for the lazy form to replace the loading dialog before measuring.
  await expect(dialog.getByLabel("Kode barang", { exact: true })).toBeVisible();
  assert.match(
    await page
      .locator(".modal-overlay")
      .evaluate((el) => getComputedStyle(el).backdropFilter),
    /blur\(22px\)/,
  );
  assert.equal(
    await body.evaluate((el) => getComputedStyle(el).scrollbarWidth),
    "none",
  );
  assert.ok(await body.evaluate((el) => el.scrollHeight > el.clientHeight));
  await body.hover();
  await page.mouse.wheel(0, 450);
  await expect
    .poll(() => body.evaluate((el) => el.scrollTop))
    .toBeGreaterThan(0);
  await expect(
    dialog.getByRole("button", { name: "Tutup dialog" }),
  ).toBeInViewport();
  await dialog.getByLabel("Kode barang").focus();
  await page.keyboard.press("End");
  await page.keyboard.press("Tab");
  assert.ok(await dialog.evaluate((el) => el.contains(document.activeElement)));
  // Use a valid synthetic item for the input and review previews.
  await dialog.getByLabel("Kode barang", { exact: true }).selectOption(":suggested");
  await dialog.getByLabel("Nama barang").fill("Oli mesin 10W-40 (800 ml)");
  await dialog.getByLabel("Kategori", { exact: true }).selectOption("Oli");
  await dialog.getByLabel("Satuan").selectOption("botol");
  await dialog.getByLabel("Harga beli / modal (Rp)").fill("48000");
  await dialog.getByLabel("Harga jual (Rp)").fill("60000");
  await dialog.getByLabel("Stok awal").fill("12");
  await dialog.getByLabel("Batas minimum").fill("4");
  await dialog.getByLabel("Lokasi penyimpanan").fill("Rak A-2");
  await page.evaluate(() => document.fonts.ready);
  const formHeight = await dialog.evaluate(el => el.scrollHeight + el.querySelector(".modal-body").scrollHeight - el.querySelector(".modal-body").clientHeight);
  await page.setViewportSize({ width: 320, height: Math.max(850, Math.ceil(formHeight * 1.13)) });
  await body.evaluate(el => { el.scrollTop = 0; });
  await expect(dialog.getByRole("button", { name: "Periksa barang" })).toBeInViewport();
  await page.screenshot({ path: "docs/previews/modal-barang-320.png" });
  await page.setViewportSize({ width: 390, height: 844 });
  await dialog.getByRole("button", { name: "Periksa barang" }).click();
  await expect(dialog.getByRole("heading", { name: "Periksa data barang" })).toBeVisible();
  await expect(dialog.getByText("Rp60.000", { exact: true })).toBeVisible();
  await expect(dialog.getByRole("button", { name: "Simpan barang" })).toBeInViewport();
  await page.screenshot({ path: "docs/previews/modal-tinjau-barang-390.png" });
  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
  pass(
    "Modal 320px: scrollbar tersembunyi, gulir/fokus/tutup/Escape tetap berfungsi",
  );
  await page.setViewportSize({ width: 1440, height: 1000 });
  // Let the server document finish while the browser still cannot hydrate.
  // A visible source selector at this point would accept a choice and lose it.
  const source = page.getByLabel("Sumber data", { exact: true });
  const asset = (url) =>
    url.origin === new URL(base).origin &&
    url.pathname.startsWith("/_next/static/") &&
    url.pathname.endsWith(".js");
  let releaseScripts;
  const gate = new Promise((resolve) => {
    releaseScripts = resolve;
  });
  let heldScripts = 0;
  const hold = async (route) => {
    heldScripts++;
    await gate;
    await route.continue();
  };
  await page.route(asset, hold);
  try {
    const document = await page.goto(base + "/analisis", {
      waitUntil: "commit",
    });
    assert.ok(document?.ok());
    await document.finished();
    await expect.poll(() => heldScripts).toBeGreaterThan(0);
    await expect(
      page.getByRole("heading", { name: "Analisis Bengkel" }),
    ).toBeVisible();
    await expect(
      page.getByRole("status").filter({ hasText: "Memuat analisis" }),
    ).toBeVisible();
    await expect(source).toHaveCount(0);
  } finally {
    releaseScripts();
    await page.unrouteAll({ behavior: "wait" });
  }
  async function chooseSource(value) {
    const [response] = await Promise.all([
      page.waitForResponse((response) => {
        const url = new URL(response.url());
        return (
          url.pathname === "/api/v1/analytics" &&
          url.searchParams.get("source") === value
        );
      }),
      source.selectOption(value),
    ]);
    assert.ok(
      response.ok(),
      `Sumber ${value} membalas HTTP ${response.status()}`,
    );
    const analytics = await response.json();
    assert.equal(analytics.source, value);
    await expect(source).toHaveValue(value);
    const rupiah = new Intl.NumberFormat("id-ID", {
      style: "currency",
      currency: "IDR",
      maximumFractionDigits: 0,
    })
      .format(analytics.revenue)
      .replace(/\s+/gu, "");
    await expect(page.locator(".analytics-kpi strong").first()).toHaveText(
      rupiah,
      { timeout: 30000 },
    );
    return analytics;
  }
  const historical = await chooseSource("historical");
  assert.equal(historical.revenue, 4637507712);
  assert.equal(await page.locator(".analytics-kpi").count(), 6);
  assert.equal(await page.locator(".chart-grid > *").count(), 8);
  const insight = page.locator("p.insight-summary");
  await expect(insight).toHaveCSS("text-align", "justify");
  await expect(insight.locator("strong").first()).toHaveText(
    "Pendapatan mencapai Rp4.637.507.712",
  );
  await expect(insight).toContainText("laba kotor mencapai Rp1.227.867.712");
  const charts = page.locator(".chart-grid > *");
  assert.equal(await charts.nth(3).locator(".recharts-line").count(), 2);
  assert.equal(await charts.nth(5).locator(".recharts-line").count(), 1);
  assert.equal(await charts.nth(2).locator(".recharts-pie").count(), 1);
  const barOpacity = await charts
    .first()
    .locator(".recharts-bar-rectangle path")
    .evaluateAll((paths) =>
      paths
        .map((path) => ({
          width: path.getBBox().width,
          opacity: Number(getComputedStyle(path).fillOpacity),
        }))
        .sort((a, b) => a.width - b.width),
    );
  assert.ok(
    barOpacity.length > 1 && barOpacity.at(-1).opacity > barOpacity[0].opacity,
    "Kepadatan warna harus berbeda untuk nilai yang berbeda",
  );
  assert.ok(
    barOpacity.every(
      (bar, i) => !i || bar.opacity >= barOpacity[i - 1].opacity,
    ),
    "Urutan intensitas mengikuti nilai",
  );
  const diagonals = await page
    .locator(".heatmap tbody tr")
    .evaluateAll((rows) =>
      rows.map((row, i) => row.querySelectorAll("td")[i].textContent),
    );
  assert.ok(diagonals.length > 1 && diagonals.every((v) => v === "–"));
  for (const theme of ["clear", "tinted"]) {
    if (theme === "tinted")
      await page.getByRole("button", { name: "Gunakan tema gelap" }).click();
    for (const width of [1440, 390]) {
      await page.setViewportSize({
        width,
        height: width === 1440 ? 1000 : 844,
      });
      const axe = await new AxeBuilder({ page })
        .withTags(["wcag2a", "wcag2aa", "wcag21aa"])
        .analyze();
      assert.deepEqual(
        axe.violations.map((v) => ({
          id: v.id,
          nodes: v.nodes.map((n) => n.target),
        })),
        [],
      );
      assert.equal(
        await page.evaluate(
          () => document.documentElement.scrollWidth - innerWidth,
        ),
        0,
      );
      await captureWorkspace(page, {
        path: `docs/previews/analisis-historis-${theme}-${width}.png`,
        caret: "initial",
      });
    }
  }
  pass(
    "6 KPI / 8 visual: arsip, dua seri bulanan, donut, jam, diagonal bundling dan Axe kedua tema",
  );
  await chooseSource("live");
  pass(
    "Pilihan pertama setelah hidrasi dan perpindahan kembali ke operasional memperbarui KPI",
  );
  assert.equal(errors.length, 0);
} finally {
  await fs.writeFile(
    ".work/qa/design-revision-report.json",
    JSON.stringify({ results, errors }, null, 2),
  );
  await browser.close();
}
