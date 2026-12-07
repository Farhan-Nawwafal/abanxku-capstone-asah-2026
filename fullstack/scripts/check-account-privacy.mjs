import "dotenv/config";
import { chromium, expect } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { Client } from "pg";
import { randomUUID } from "node:crypto";
import fs from "node:fs/promises";
import assert from "node:assert/strict";

const base = process.env.APP_URL;
if (
  base !== "http://localhost:3100" ||
  !new URL(process.env.DATABASE_URL).pathname.endsWith("_ui_test")
)
  throw Error("Use isolated fixtures.");
const browser = await chromium.launch({
  channel: process.env.PLAYWRIGHT_CHANNEL || "msedge",
  headless: true,
});
const owner = await browser.newContext({ reducedMotion: "reduce" });
const staff = await browser.newContext({
  viewport: { width: 390, height: 844 },
  reducedMotion: "reduce",
});
const db = new Client({ connectionString: process.env.DATABASE_URL });
await db.connect();
let createdId;
const report = [],
  errors = [];
const password = randomUUID(),
  email = "montir-privacy@example.test";
const api = (context, path, method = "GET", data) =>
  context.request.fetch(`${base}/api/${path}`, {
    method,
    data,
    headers: { Origin: base, "Content-Type": "application/json" },
  });
try {
  assert.equal(
    (
      await api(owner, "auth/login", "POST", {
        email: process.env.SEED_ADMIN_EMAIL,
        password: process.env.SEED_ADMIN_PASSWORD,
      })
    ).status(),
    200,
  );
  assert.equal(
    (
      await api(owner, "auth/register", "POST", {
        name: "Montir Demo",
        email,
        password,
        role: "MECHANIC",
      })
    ).status(),
    201,
  );
  const accounts = await (await api(owner, "users")).json();
  createdId = accounts.find((u) => u.email === email).id;
  const snapshot = await (await api(owner, "snapshot")).json();
  const mechanic = snapshot.mechanics[0];
  const page = await owner.newPage();
  const accountCard = page.locator(".user-card").filter({
    has: page.getByText(email, { exact: true }),
  });
  page.on("pageerror", (error) => errors.push(error.message));
  for (const width of [1440, 834, 390, 320]) {
    await page.setViewportSize({ width, height: width === 1440 ? 1000 : 844 });
    await page.goto(base + "/pengaturan");
    await page
      .getByLabel("Profil montir untuk Montir Demo", { exact: true })
      .waitFor();
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - innerWidth,
    );
    assert.ok(overflow <= 0);
    const axe = await new AxeBuilder({ page })
      .withTags(["wcag2a", "wcag2aa", "wcag21aa"])
      .analyze();
    assert.equal(axe.violations.length, 0);
    await page.screenshot({
      path: `docs/previews/pengaturan-${width}.png`,
      fullPage: true,
    });
    report.push({ width, overflow, violations: axe.violations.length });
  }
  await page
    .getByLabel("Profil montir untuk Montir Demo", { exact: true })
    .selectOption(mechanic.id);
  await expect(accountCard).toHaveCount(1);
  await accountCard
    .getByRole("button", { name: "Setujui akun", exact: true })
    .click();
  await expect(
    accountCard.getByRole("button", { name: "Simpan akses akun" }),
  ).toBeVisible();
  const linked = (await (await api(owner, "users")).json()).find(
    (u) => u.id === createdId,
  );
  assert.equal(linked.mechanicId, mechanic.id);
  assert.equal(linked.status, "ACTIVE");
  assert.equal(
    (await api(staff, "auth/login", "POST", { email, password })).status(),
    200,
  );
  const staffPage = await staff.newPage();
  staffPage.on("pageerror", (error) => errors.push(error.message));
  await staffPage.goto(base + "/montir");
  await expect(staffPage.locator(".master-row")).toHaveCount(1);
  await expect(staffPage.locator(".master-row")).toContainText(mechanic.name);
  // Active mechanics cannot be detached from their own profile.
  assert.equal(
    (
      await api(owner, `users/${createdId}`, "PATCH", {
        role: "MECHANIC",
        status: "ACTIVE",
        mechanicId: null,
      })
    ).status(),
    400,
  );
  assert.equal(
    (await api(staff, "settings", "PATCH", { name: "Not allowed" })).status(),
    403,
  );
  const other = snapshot.mechanics.find((m) => m.id !== mechanic.id);
  assert.equal(
    (await api(staff, "photos/workshop", "PATCH", { image: null })).status(),
    403,
  );
  assert.equal(
    (await api(staff, "photos/profile", "PATCH", { image: null })).status(),
    200,
  );
  if (other)
    assert.equal(
      (await api(staff, `mechanics/${other.id}/quote`)).status(),
      404,
    );
  // Deactivation revokes all sessions and blocks further login.
  assert.equal(
    (
      await api(owner, `users/${createdId}`, "PATCH", {
        role: "MECHANIC",
        status: "DISABLED",
        mechanicId: mechanic.id,
      })
    ).status(),
    200,
  );
  assert.equal((await api(staff, "snapshot")).status(), 401);
  assert.equal(
    (await api(staff, "auth/login", "POST", { email, password })).status(),
    403,
  );
  assert.deepEqual(errors, []);
  console.log(
    "PASS owner linking UI at 4 widths, mechanic SSR isolation, active profile guard, role endpoints and session revocation",
  );
} finally {
  await browser.close();
  try {
    if (createdId) {
      await db.query("BEGIN");
      await db.query('DELETE FROM "AuditLog" WHERE "userId"=$1', [createdId]);
      await db.query('DELETE FROM "User" WHERE id=$1', [createdId]);
      await db.query("COMMIT");
    }
  } finally {
    // Closing the fixture connection rolls back an unfinished transaction.
    await db.end();
    await fs.writeFile(
      ".work/qa/account-privacy-report.json",
      JSON.stringify({ report, errors }, null, 2),
    );
  }
}
