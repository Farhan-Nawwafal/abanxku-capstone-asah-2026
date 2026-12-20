import "dotenv/config";
import { chromium, expect as baseExpect } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import assert from "node:assert/strict";
import fs from "node:fs/promises";

const expect = baseExpect.configure({ timeout: 20000 });
const base = process.env.APP_URL || "http://localhost:3000";
const previews = base.endsWith(":3100") ? "docs/previews" : ".work/qa";
const browser = await chromium.launch({
  channel: process.env.PLAYWRIGHT_CHANNEL || "msedge",
  headless: true,
});
const context = await browser.newContext({
  viewport: { width: 1440, height: 900 },
  reducedMotion: "reduce",
});
const page = await context.newPage();
const report = [],
  errors = [];
page.on("pageerror", (error) => errors.push(error.message));
await fs.mkdir(".work/qa", { recursive: true });
try {
  assert.equal(
    (
      await context.request.post(base + "/api/auth/login", {
        data: {
          email: process.env.SEED_ADMIN_EMAIL,
          password: process.env.SEED_ADMIN_PASSWORD,
        },
        headers: { Origin: base },
      })
    ).status(),
    200,
  );
  await page.goto(base + "/dashboard");
  for (const theme of ["clear", "tinted"]) {
    if (theme === "tinted")
      await page.getByRole("button", { name: "Gunakan tema gelap" }).click();
    for (const width of [1440, 834, 390, 320]) {
      await page.setViewportSize({ width, height: 844 });
      const trigger = page.getByRole("button", {
        name: "Buka asisten bengkel",
      });
      const bell = page.getByRole("button", { name: /^Notifikasi:/ });
      await bell.click();
      const inbox = page.getByRole("dialog", { name: "Pemberitahuan" });
      await expect(
        inbox.getByRole("region", { name: "Stok perlu perhatian" }),
      ).toBeInViewport();
      await expect(inbox.getByLabel("Filter pemberitahuan")).toBeVisible();
      const box = await inbox.boundingBox();
      assert.ok(
        box.x >= 0 &&
          box.x + box.width <= width + 1 &&
          box.y >= 0 &&
          box.y + box.height <= 845,
      );
      assert.ok(
        width > 600
          ? Math.abs(box.x + box.width - (width - 16)) < 1
          : Math.abs(box.width - width) < 1,
      );
      await page.screenshot({
        path: `${previews}/message-sidebar-${theme}-${width}.png`,
        caret: "initial",
      });
      await page.keyboard.press("Escape");
      await expect(bell).toBeFocused();
      await trigger.click();
      const dialog = page.getByRole("dialog", { name: "Asisten bengkel" });
      const stock = dialog.getByRole("region", {
        name: "Stok perlu perhatian",
      });
      await expect(stock).toHaveCount(0);
      const input = dialog.getByRole("textbox", {
        name: "Pertanyaan untuk asisten",
      });
      const send = dialog.getByRole("button", { name: "Kirim pertanyaan" });
      await expect(send).toBeDisabled();
      const captureChat =
        theme === "clear" && (width === 1440 || width === 390);
      if (captureChat)
        await page.screenshot({
          path: `${previews}/asisten-bengkel-awal-${width}.png`,
        });
      await dialog
        .getByRole("button", {
          name: "Barang apa yang perlu dipesan kembali?",
          exact: true,
        })
        .click();
      await expect(dialog.locator(".chat-bubble")).toHaveCount(2);
      await expect(stock).toHaveCount(1);
      await expect(
        dialog.getByText("Ringkasan aturan", { exact: true }),
      ).toBeVisible();
      await expect(input).toBeFocused();
      if (captureChat)
        await page.screenshot({
          path: `${previews}/asisten-bengkel-restok-${width}.png`,
        });
      await input.fill("Bagaimana cuaca hari ini?");
      await input.press("Enter");
      await expect(dialog.locator(".chat-bubble")).toHaveCount(4);
      await expect(
        dialog.getByText("Di luar konteks", { exact: true }),
      ).toBeVisible();
      await expect(input).toBeInViewport();
      await expect(send).toBeInViewport();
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
      await page.keyboard.press("Tab");
      assert.ok(
        await dialog.evaluate((el) => el.contains(document.activeElement)),
      );
      assert.equal(
        await page.evaluate(
          () => document.documentElement.scrollWidth - innerWidth,
        ),
        0,
      );
      await expect(stock).toHaveCount(1);
      await page.keyboard.press("Escape");
      await expect(dialog).toHaveCount(0);
      await expect(trigger).toBeFocused();
      report.push({
        theme,
        width,
        sidebar: true,
        messages: 4,
        keyboard: true,
        violations: 0,
        overflow: 0,
      });
      console.log(`PASS message sidebar ${theme} ${width}`);
    }
  }
  // Error path uses a simulated network response, never a fake success reply.
  await page.setViewportSize({ width: 390, height: 420 });
  await page.getByRole("button", { name: "Buka asisten bengkel" }).click();
  const dialog = page.getByRole("dialog");
  const send = dialog.getByRole("button", { name: "Kirim pertanyaan" });
  await expect(dialog.getByRole("textbox")).toBeInViewport();
  await expect(send).toBeInViewport();
  const pending = Promise.withResolvers();
  let requests = 0;
  await page.route("**/api/v1/assistant", async (route) => {
    requests++;
    await pending.promise;
    await route.fulfill({
      status: 503,
      contentType: "application/json",
      body: JSON.stringify({ error: "Layanan sedang tidak tersedia." }),
    });
  });
  await dialog.getByRole("textbox").fill("Ringkas kondisi bengkel");
  try {
    await send.dblclick();
    await expect(send).toHaveAttribute("aria-busy", "true");
    await expect(send).toBeDisabled();
    await expect(send.locator("svg")).toHaveCount(1);
    await expect(send.locator("svg.spin")).toBeVisible();
    await expect(dialog.locator(".chat-bubble.user")).toHaveCount(1);
    const centered = await send.evaluate((button) => {
      const icon = button.querySelector("svg").getBoundingClientRect();
      const box = button.getBoundingClientRect();
      return (
        Math.abs(icon.left + icon.right - box.left - box.right) < 2 &&
        Math.abs(icon.top + icon.bottom - box.top - box.bottom) < 2
      );
    });
    assert.ok(centered, "Indikator pengiriman harus di tengah tombol.");
  } finally {
    pending.resolve();
  }
  await expect(dialog.getByRole("alert")).toBeVisible();
  assert.equal(requests, 1);
  await expect(send).toBeEnabled();
  await expect(send).toHaveAttribute("aria-busy", "false");
  await expect(send.locator("svg:not(.spin)")).toBeVisible();
  await expect(dialog.getByRole("textbox")).toHaveValue(
    "Ringkas kondisi bengkel",
  );
  await page.unroute("**/api/v1/assistant");
  await send.click();
  await expect(
    dialog.getByText("Ringkasan aturan", { exact: true }),
  ).toBeVisible();
  await expect(
    dialog.getByRole("region", { name: "Stok perlu perhatian" }),
  ).toHaveCount(0);
  await expect(dialog.locator(".chat-bubble").last()).toContainText("nota");
  await dialog.getByRole("button", { name: "Tutup dialog" }).click();
  await page.getByRole("button", { name: /^Notifikasi:/ }).click();
  await expect(page.locator(".modal-sidebar")).toBeVisible();
  await page.keyboard.press("Escape");
  assert.equal(errors.length, 0);
} finally {
  await fs.writeFile(
    ".work/qa/message-sidebar-report.json",
    JSON.stringify({ report, errors }, null, 2),
  );
  await browser.close();
}
