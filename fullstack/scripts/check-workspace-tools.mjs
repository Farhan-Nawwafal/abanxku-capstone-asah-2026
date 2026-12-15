import assert from "node:assert/strict";
import { chromium, expect as baseExpect } from "@playwright/test";

const base = process.env.APP_URL;
if (
  base !== "http://localhost:3100" ||
  !new URL(process.env.DATABASE_URL).pathname.endsWith("_ui_test") ||
  process.env.SEED_ADMIN_EMAIL !== "admin@example.test"
)
  throw new Error("This check needs the isolated UI fixture.");

const expect = baseExpect.configure({ timeout: 15000 });
const browser = await chromium.launch({
  channel: process.env.PLAYWRIGHT_CHANNEL || "msedge",
});
try {
  const context = await browser.newContext({
    reducedMotion: "reduce",
    serviceWorkers: "block",
  });
  const login = await context.request.post(base + "/api/auth/login", {
    data: {
      email: process.env.SEED_ADMIN_EMAIL,
      password: process.env.SEED_ADMIN_PASSWORD,
    },
    headers: { Origin: base },
  });
  assert.equal(login.status(), 200);
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto(base + "/dashboard");
  await expect(page.locator(".workspace-sync time")).toContainText("WIB");
  await page.keyboard.press("Control+k");
  const search = page.getByRole("searchbox", { name: "Cari di ruang kerja" });
  await expect(search).toBeFocused();
  await search.fill("Stok & Lokasi");
  await page.keyboard.press("ArrowDown");
  await expect(page.locator(".workspace-hits a").first()).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/\/stok$/);
  const list = page.locator(".workspace-stock .master-list");
  await expect(list.locator(".master-row").first()).toBeVisible();
  const first = await list.locator("strong").first().innerText();
  if ((await list.getAttribute("data-windowed")) === "true") {
    assert.ok((await list.locator(".master-row").count()) < 80);
    await list.evaluate((el) => {
      el.scrollTop = el.scrollHeight;
    });
    await expect(list.locator("strong").first()).not.toHaveText(first);
    await page.locator(".workspace-stock > button").click();
    assert.ok((await list.locator(".master-row").count()) > 80);
  }
  await page.goto(base + "/analisis");
  const compare = page.locator(".workspace-compare");
  await compare.locator("summary").click();
  await expect(compare.locator("dt")).toHaveCount(4);
  await page.goto(base + "/pengaturan");
  await page.getByLabel("Cari aktivitas").fill("tidak-ada-aktivitas-ini");
  await expect(page.getByLabel("Jenis tindakan")).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Periksa koneksi" }),
  ).toBeVisible();
  await page.setViewportSize({ width: 360, height: 800 });
  await page.getByRole("button", { name: "Pencarian global" }).click();
  await expect(search).toBeVisible();
  assert.ok(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth + 1,
    ),
  );
  await page.keyboard.press("Escape");
  await expect(search).toBeHidden();
  assert.deepEqual(errors, []);
  console.log(
    "Workspace, global search, stock, comparison and owner controls passed.",
  );
} finally {
  await browser.close();
}
