import "dotenv/config";
import { chromium, expect } from "@playwright/test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import {
  measureWorkspaceRefresh,
  checkStockReceiptRefresh,
} from "./check-realtime-refresh.mjs";

const dev = process.argv.includes("--dev");
const base = process.env.APP_URL || "http://localhost:3000";
const browser = await chromium.launch({
  channel: process.env.PLAYWRIGHT_CHANNEL || "msedge",
  headless: true,
});
const context = await browser.newContext({ reducedMotion: "reduce" });
const page = await context.newPage();
page.setDefaultTimeout(60000);
const errors = [],
  results = [];
page.on("pageerror", (error) => errors.push(error.message));
page.on("console", (message) => {
  if (
    message.type() === "error" &&
    /content security policy|refused to/i.test(message.text())
  )
    errors.push(message.text());
});
try {
  await page.goto(base + "/login");
  const icon = page.locator('link[rel="icon"][type="image/svg+xml"]');
  await expect(icon).toHaveAttribute("href", "/icon.svg");
  await expect(page.locator('link[rel="shortcut icon"]')).toHaveAttribute("href", "/favicon.ico");
  for (const path of ["/icon.svg", "/favicon.ico"]) {
    const response = await context.request.get(base + path);
    assert.equal(response.status(), 200);
    assert.match(response.headers()["content-type"], /^image\//);
    assert.deepEqual(await response.body(), await fs.readFile("public" + path));
  }
  await page
    .getByLabel("Alamat email", { exact: true })
    .fill(process.env.SEED_ADMIN_EMAIL);
  await page
    .locator('input[type="password"]')
    .fill(process.env.SEED_ADMIN_PASSWORD);
  const [login] = await Promise.all([
    page.waitForResponse(
      (response) =>
        new URL(response.url()).pathname === "/api/v1/auth/login" &&
        response.request().method() === "POST",
    ),
    page.getByRole("button", { name: "Masuk ke bengkel" }).click(),
  ]);
  assert.equal(login.status(), 200, "Login fixture harus berhasil");
  await page.waitForURL("**/dashboard");
  await expect(icon).toHaveAttribute("href", "/icon.svg");
  await page.goto(base + "/analisis");
  await expect(page.locator(".analytics-kpi")).toHaveCount(6);
  await expect(page.locator(".chart-grid > *")).toHaveCount(8);
  await expect(
    page.getByText("Pembaruan langsung aktif", { exact: false }),
  ).toBeVisible();
  results.push("login, halaman analisis 6 KPI / 8 visual, SSE tersambung");
  const syncContext = await browser.newContext({
    storageState: await context.storageState(),
    serviceWorkers: "block",
    reducedMotion: "reduce",
  });
  try {
    const sync = await measureWorkspaceRefresh(syncContext, base);
    assert.deepEqual(sync, {
      idleReads: 0,
      hiddenReads: 0,
      visibilityReconnects: 0,
      peakBeforeRelease: 1,
      raceReads: 2,
      appliedLatest: true,
      offlineFallbackReads: 1,
    });
    results.push(
      "snapshot saat ada perubahan, antrean refresh, dan pemulihan SSE",
    );
    await checkStockReceiptRefresh(syncContext, base);
    results.push(
      "penerimaan stok mempertahankan isian ketika ditolak dan menutup form setelah berhasil",
    );
  } finally {
    await syncContext.close();
  }
  assert.ok(
    await page.evaluate(
      () => matchMedia("(prefers-reduced-motion: reduce)").matches,
    ),
  );
  if (!dev) {
    await page.evaluate(() => navigator.serviceWorker.ready);
    await page.waitForFunction(() => !!navigator.serviceWorker.controller);
    const cached = await page.evaluate(async () => {
      const entries = await Promise.all(
        (await caches.keys()).map(async (name) => {
          return (await (await caches.open(name)).keys()).map(
            (request) => new URL(request.url).pathname,
          );
        }),
      );
      return entries.flat();
    });
    assert.deepEqual(cached.sort(), ["/icon.svg", "/offline.html"]);
    await context.setOffline(true);
    await page.goto(base + "/dashboard");
    await expect(
      page.getByRole("heading", { name: "Koneksi sedang terputus." }),
    ).toBeVisible();
    assert.equal(await page.locator(".analytics-kpi").count(), 0);
    await expect(icon).toHaveAttribute("href", "/icon.svg");
    assert.equal(await page.evaluate(async () => (await fetch("/icon.svg")).ok), true);
    await context.setOffline(false);
    await page.getByRole("link", { name: "Coba hubungkan kembali" }).click();
    // Streaming navigation can briefly contain both the loading fallback and
    // the hidden completed tree. Wait for the actual workspace to settle.
    await expect(page.locator("main.page-enter")).toBeVisible({
      timeout: 15000,
    });
    await expect(page.locator("main")).toHaveCount(1);
    results.push(
      "cache hanya pemberitahuan publik dan ikon, tampilan luring dan pemulihan koneksi",
    );
  }
  assert.deepEqual(errors, []);
  console.log(
    `${dev ? "Development" : "Production"} runtime: PASS (${results.length} groups)`,
  );
} finally {
  await fs.mkdir(".work/qa", { recursive: true });
  await fs.writeFile(
    `.work/qa/runtime-${dev ? "dev" : "production"}.json`,
    JSON.stringify({ results, errors }, null, 2),
  );
  await browser.close();
}
