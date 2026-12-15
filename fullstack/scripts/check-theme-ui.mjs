import { captureWorkspace } from "./workspace-preview.mjs";
import "dotenv/config";
import { chromium } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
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
page.setDefaultTimeout(15000);
const report = [],
  errors = [];
page.on("pageerror", (e) => errors.push(e.message));
try {
  const login = await context.request.post(base + "/api/auth/login", {
    data: {
      email: process.env.SEED_ADMIN_EMAIL,
      password: process.env.SEED_ADMIN_PASSWORD,
    },
    headers: { Origin: base },
  });
  assert.equal(login.status(), 200);
  await page.goto(base + "/dashboard");
  await page.getByRole("button", { name: "Gunakan tema gelap" }).click();
  for (const width of [1440, 834, 390, 320]) {
    await page.setViewportSize({ width, height: width === 1440 ? 1000 : 844 });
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
      await page.locator('html[data-theme="tinted"]').waitFor();
      if (route === "analisis")
        await page.locator(".analytics-kpi").first().waitFor();
      const axe = await new AxeBuilder({ page })
        .withTags(["wcag2a", "wcag2aa", "wcag21aa"])
        .analyze();
      const violations = axe.violations.map((v) => ({
        id: v.id,
        nodes: v.nodes.map((n) => ({
          target: n.target,
          summary: n.failureSummary,
        })),
      }));
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth - innerWidth,
      );
      report.push({ route, width, violations, overflow });
      console.log(
        `Tinted ${route} ${width}: findings=${violations.length}, overflow=${overflow}`,
      );
      // Only publish settings identities from the isolated synthetic fixture.
      if (route !== "pengaturan" || base.endsWith(":3100"))
        await captureWorkspace(page, {
          path: `docs/previews/${route.replace(/[^a-z0-9]+/gi, "-")}-tinted-${width}.png`,
          caret: "initial",
        });
    }
  }
  assert.equal(errors.length, 0);
  assert.ok(report.every((r) => !r.violations.length && r.overflow <= 0));
} finally {
  await fs.writeFile(
    ".work/qa/theme-ui-report.json",
    JSON.stringify({ report, errors }, null, 2),
  );
  await browser.close();
}
