import "dotenv/config";
import { chromium } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
const browser = await chromium.launch({
  channel: process.env.PLAYWRIGHT_CHANNEL || "msedge",
  headless: true,
});
const context = await browser.newContext({ reducedMotion: "reduce" });
const page = await context.newPage();
page.setDefaultTimeout(15000);
const report = [],
  errors = [];
page.on("pageerror", (e) => errors.push(e.message));
try {
  for (const width of [1440, 834, 390, 320]) {
    await page.setViewportSize({ width, height: width === 1440 ? 1000 : 844 });
    for (const route of [
      "login",
      "register",
      "forgot-password",
      "reset-password?token=" + "a".repeat(64),
    ]) {
      await page.goto(
        (process.env.APP_URL || "http://localhost:3000") + "/" + route,
      );
      await page.locator("h1").waitFor();
      const slug = route.split("?")[0];
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth - innerWidth,
      );
      const axe = [1440, 390].includes(width)
        ? await new AxeBuilder({ page })
            .withTags(["wcag2a", "wcag2aa", "wcag21aa"])
            .analyze()
        : null;
      const violations =
        axe?.violations.map((v) => ({
          id: v.id,
          nodes: v.nodes.map((n) => n.failureSummary),
        })) || [];
      report.push({
        route: slug,
        width,
        overflow,
        violations,
        accessibilityScanned: !!axe,
      });
      await page.screenshot({
        path: `docs/previews/${slug}-${width}.png`,
        fullPage: true,
        caret: "initial",
      });
      if (slug === "register") {
        await page
          .getByLabel("Nama lengkap", { exact: true })
          .fill("Anggota demonstrasi");
        await page
          .getByLabel("Alamat email", { exact: true })
          .fill("anggota@example.test");
        await page
          .getByRole("button", { name: "Lanjutkan", exact: true })
          .click();
        const stepOverflow = await page.evaluate(
          () => document.documentElement.scrollWidth - innerWidth,
        );
        report.push({
          route: "register-step-2",
          width,
          overflow: stepOverflow,
          violations: [],
          accessibilityScanned: false,
        });
        await page.screenshot({
          path: `docs/previews/register-step-2-${width}.png`,
          fullPage: true,
          caret: "initial",
        });
      }
      console.log(
        `Auth ${slug} ${width}: overflow=${overflow}, findings=${violations.length}`,
      );
    }
  }
  assert.equal(errors.length, 0);
  assert.ok(report.every((r) => r.overflow <= 0 && r.violations.length === 0));
} finally {
  await fs.writeFile(
    ".work/qa/auth-ui-report.json",
    JSON.stringify({ report, errors }, null, 2),
  );
  await browser.close();
}
