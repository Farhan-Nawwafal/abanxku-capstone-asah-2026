import "dotenv/config";
import { chromium } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import fs from "node:fs/promises";
import assert from "node:assert/strict";

const base = process.env.APP_URL || "http://localhost:3000";
const browser = await chromium.launch({
  channel: process.env.PLAYWRIGHT_CHANNEL || "msedge",
  headless: true,
});
const context = await browser.newContext({
  viewport: { width: 1440, height: 1000 },
  reducedMotion: "reduce",
});
const page = await context.newPage();
page.setDefaultTimeout(20000);
const errors = [],
  report = [];
page.on("pageerror", (error) => errors.push(error.message));
await fs.mkdir("docs/previews", { recursive: true });
await fs.mkdir(".work/qa", { recursive: true });
try {
  await page.goto(base + "/login");
  await page.screenshot({
    path: "docs/previews/login-desktop.png",
    fullPage: true,
    caret: "initial",
  });
  await page.locator('input[type="email"]').fill(process.env.SEED_ADMIN_EMAIL);
  await page
    .locator('input[type="password"]')
    .fill(process.env.SEED_ADMIN_PASSWORD);
  await page.getByRole("button", { name: "Masuk ke bengkel" }).click();
  await page.waitForURL("**/dashboard");
  for (const width of [1440, 834, 390, 320]) {
    await page.setViewportSize({ width, height: width >= 1000 ? 1000 : 844 });
    for (const route of [
      "dashboard",
      "stok",
      "kasir",
      "kasir?buat=1",
      "montir",
      "keuangan",
      "analisis",
      "pengaturan",
      "panduan",
    ]) {
      await page.goto(base + "/" + route);
      if (route === "keuangan")
        await page.locator('.kpi-grid[aria-busy="false"]').waitFor();
      await page.locator("h1").waitFor();
      if (route === "analisis") {
        await page.locator(".analytics-kpi").first().waitFor();
        assert.equal(await page.locator(".analytics-kpi").count(), 6);
        assert.equal(await page.locator(".chart-grid > *").count(), 8);
      }
      if (route === "dashboard" || route === "kasir") {
        await page.locator(".master-row").first().waitFor();
        await page
          .getByText("Memuat daftar nota…", { exact: true })
          .first()
          .waitFor({ state: "hidden" });
        const bars = await page.locator(".mini-bar").evaluateAll(nodes =>
          nodes.map(node => ({value: Number(node.title.replace(/[^0-9]/g, "")), opacity: Number(getComputedStyle(node).opacity)})));
        assert.equal(bars.length, 7);
        const max = Math.max(1, ...bars.map(b => b.value));
        for (const bar of bars) assert.ok(Math.abs(bar.opacity - (0.32 + 0.68 * bar.value / max)) < 0.001);
      }
      await page.evaluate(() => document.fonts.ready);
      const overflow = await page.evaluate(() => ({
        viewport: innerWidth,
        width: document.documentElement.scrollWidth,
        offenders: [...document.querySelectorAll("body *")]
          .filter(
            (el) =>
              el.getBoundingClientRect().right > innerWidth + 2 &&
              getComputedStyle(el).position !== "fixed",
          )
          .slice(0, 12)
          .map((el) => el.className?.baseVal ?? el.className),
      }));
      const slug = route.replace(/[^a-z0-9]+/gi, "-");
      // Profile screenshots are captured by the isolated fixture runner.
      if (route !== "pengaturan")
        await page.screenshot({
          path: `docs/previews/${slug}-${width}.png`,
          fullPage: true,
          caret: "initial",
        });
      let violations = [];
      if (width === 1440 || width === 390) {
        const axe = await new AxeBuilder({ page })
          .withTags(["wcag2a", "wcag2aa", "wcag21aa"])
          .analyze();
        violations = axe.violations.map((v) => ({
          id: v.id,
          impact: v.impact,
          description: v.description,
          nodes: v.nodes.map((n) => ({
            target: n.target,
            summary: n.failureSummary,
          })),
        }));
      }
      report.push({
        route,
        width,
        overflow,
        violations,
        accessibilityScanned: width === 1440 || width === 390,
      });
      console.log(
        `${width} ${route}: overflow=${overflow.width - width}px, accessibility=${violations.length}`,
      );
    }
  }
  await fs.writeFile(
    ".work/qa/ui-report.json",
    JSON.stringify({ report, errors }, null, 2),
  );
  console.log("UI report written. Runtime errors:", errors.length);
  assert.equal(report.length, 36);
  assert.ok(
    report.every((r) => r.overflow.width <= r.width),
    "Horizontal page overflow detected",
  );
  assert.ok(
    report.every((r) => r.violations.length === 0),
    "Accessibility findings remain",
  );
  assert.equal(errors.length, 0, "Browser runtime errors detected");
} finally {
  await fs.writeFile(
    ".work/qa/ui-report.json",
    JSON.stringify({ report, errors }, null, 2),
  );
  await browser.close();
}
