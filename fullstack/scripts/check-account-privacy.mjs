import { captureWorkspace } from "./workspace-preview.mjs";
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
  const sessionCookie = (await owner.cookies()).find(
    (c) => c.name === "yonk_session",
  );
  assert.equal(sessionCookie.expires, -1);
  const createProfile = await api(owner, "mechanics", "POST", {
    name: "Montir Tim Uji",
    specialty: "Mesin",
    phone: "",
  });
  assert.equal(createProfile.status(), 201);
  const profile = await createProfile.json();
  const teamPage = await owner.newPage();
  await teamPage.goto(base + "/login");
  await expect(teamPage).toHaveURL(base + "/dashboard");
  await teamPage.goto(base + "/pengaturan#tim");
  const search = teamPage.getByLabel("Cari anggota tim");
  await search.fill("Montir Tim Uji");
  const createAccount = teamPage.getByRole("button", { name: "Buat akun montir" });
  await expect(createAccount).toHaveCount(1);
  await expect(search).toHaveValue("Montir Tim Uji");
  await createAccount.click();
  const form = teamPage.getByRole("dialog");
  await expect(form.getByLabel("Profil kerja montir")).toHaveValue(profile.id);
  const memberEmail = "tim-" + randomUUID() + "@example.test";
  await form.getByLabel("Email anggota").fill(memberEmail);
  await form.getByLabel("Kata sandi awal").fill(password);
  await form.getByRole("button", { name: "Buat akun aktif" }).click();
  await expect(form).toHaveCount(0);
  await expect(teamPage.getByText(memberEmail, { exact: true })).toBeVisible();
  assert.equal(
    (await api(owner, "mechanics/" + profile.id, "DELETE", {})).status(),
    409,
  );
  const trusted = await browser.newContext();
  assert.equal(
    (
      await api(trusted, "auth/login", "POST", {
        email: memberEmail,
        password,
        remember: true,
      })
    ).status(),
    200,
  );
  const persistent = (await trusted.cookies()).find(
    (c) => c.name === "yonk_session",
  );
  assert.ok(
    persistent.httpOnly && persistent.expires > Date.now() / 1000 + 29 * 86400,
  );
  await teamPage
    .getByRole("button", { name: "Kelola akun Montir Tim Uji", exact: true })
    .click();
  await form.getByRole("button", { name: "Ubah identitas" }).click();
  await form.getByLabel("Nama anggota").fill("Montir Tim Uji Baru");
  await form.getByRole("button", { name: "Simpan identitas" }).click();
  await expect(form).toHaveCount(0);
  assert.equal((await api(trusted, "session")).status(), 401);
  await trusted.close();
  await teamPage
    .getByRole("button", {
      name: "Kelola akun Montir Tim Uji Baru",
      exact: true,
    })
    .click();
  await teamPage
    .getByRole("button", { name: "Hapus akun", exact: true })
    .click();
  await form.getByRole("button", { name: "Ya, hapus akun" }).click();
  await expect(form).toHaveCount(0);
  await expect(
    teamPage.getByRole("button", { name: "Buat akun montir" }),
  ).toBeVisible();
  assert.equal(
    (await api(owner, "mechanics/" + profile.id, "DELETE", {})).status(),
    200,
  );
  const cashier = await api(owner, "users", "POST", {
    name: "Kasir Tim",
    email: "kasir-" + randomUUID() + "@example.test",
    role: "CASHIER",
    password,
  });
  assert.equal(cashier.status(), 201);
  assert.equal(
    (
      await api(owner, "users/" + (await cashier.json()).id, "DELETE", {})
    ).status(),
    200,
  );
  await teamPage.close();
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
    const manage = accountCard.getByRole("button", {
      name: "Kelola akun Montir Demo",
    });
    await manage.waitFor();
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - innerWidth,
    );
    assert.ok(overflow <= 0);
    const axe = await new AxeBuilder({ page })
      .withTags(["wcag2a", "wcag2aa", "wcag21aa"])
      .analyze();
    assert.equal(axe.violations.length, 0);
    await captureWorkspace(page, {
      path: `docs/previews/pengaturan-${width}.png`,
    });
    await page.getByRole("button", { name: "Gunakan tema gelap" }).click();
    await expect(page.locator("html")).toHaveAttribute("data-theme", "tinted");
    await captureWorkspace(page, {
      path: `docs/previews/pengaturan-tinted-${width}.png`,
    });
    await page.getByRole("button", { name: "Gunakan tema terang" }).click();
    await manage.click();
    const access = page.getByRole("dialog", { name: "Kelola akun tim" });
    await expect(
      access.getByLabel("Profil montir untuk Montir Demo", { exact: true }),
    ).toBeVisible();
    await access
      .getByLabel("Peran Montir Demo", { exact: true })
      .selectOption("CASHIER");
    await access.getByRole("button", { name: "Batal", exact: true }).click();
    await expect(access).toHaveCount(0);
    report.push({ width, overflow, violations: axe.violations.length });
  }
  await accountCard
    .getByRole("button", { name: "Kelola akun Montir Demo" })
    .click();
  await page
    .getByLabel("Profil montir untuk Montir Demo", { exact: true })
    .selectOption(mechanic.id);
  await expect(accountCard).toHaveCount(1);
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "Setujui akun", exact: true })
    .click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(accountCard.getByText("Aktif", { exact: true })).toBeVisible();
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
  await expect(
    staffPage.getByRole("heading", {
      name: "Ongkos saya",
      level: 2,
      exact: true,
    }),
  ).toBeVisible();
  await expect(staffPage.locator("#ongkos")).toContainText(mechanic.name);
  await expect(
    staffPage.getByRole("textbox", { name: "Cari montir" }),
  ).toHaveCount(0);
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
