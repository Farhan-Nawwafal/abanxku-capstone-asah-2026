import "dotenv/config";
import assert from "node:assert/strict";
import { chromium, expect } from "@playwright/test";

// Development React reports attribute differences that production does not log.
// Run against a local Next dev server with a seeded workshop owner.
const origin = new URL(process.env.APP_URL || "http://localhost:3000").origin;
if (!["localhost", "127.0.0.1"].includes(new URL(origin).hostname)) {
  throw new Error("Gunakan server pengembangan lokal untuk uji hidrasi.");
}
const browser = await chromium.launch({
  channel: process.env.PLAYWRIGHT_CHANNEL || "msedge",
});

async function checkPage(context, path, mutation) {
  const page = await context.newPage();
  try {
    page.setDefaultTimeout(60000);
    page.setDefaultNavigationTimeout(120000);
    const warnings = [];
    const errors = [];
    page.on("pageerror", (error) => errors.push(error.name));
    page.on("console", (message) => {
      if (message.type() === "error" && /hydrat/i.test(message.text())) {
        warnings.push(message.text());
      }
    });
    await page.addInitScript((mode) => {
      window.changedControls = 0;
      if (mode === "clean") return;
      const selector = mode === "extension"
        ? "input,button,select,textarea"
        : 'button[aria-label="Tampilkan kata sandi"]';
      const seen = new WeakSet();
      const mark = (control) => {
        if (seen.has(control)) return;
        seen.add(control);
        if (mode === "extension") control.setAttribute("fdprocessedid", "test-form-extension");
        else control.setAttribute("aria-label", "Buka kata sandi");
        window.changedControls++;
      };
      const observer = new MutationObserver(records => {
        for (const record of records) for (const node of record.addedNodes) {
          if (!(node instanceof Element)) continue;
          if (node.matches(selector)) mark(node);
          node.querySelectorAll(selector).forEach(mark);
        }
      });
      observer.observe(document, { subtree: true, childList: true });
      window.addEventListener("load", () => observer.disconnect(), { once: true });
    }, mutation);
    const response = await page.goto(origin + path, { waitUntil: "domcontentloaded" });
    assert.equal(response.status(), 200);
    assert.doesNotMatch(await response.text(), /\sfdprocessedid=/);
    await expect(page.locator(".startup-splash")).toHaveClass(/is-ready/, {
      timeout: 60000,
    });
    if (path === "/login") {
      await page
        .locator('input[autocomplete="current-password"] + button')
        .click();
      await expect(
        page.locator('input[autocomplete="current-password"]'),
      ).toHaveAttribute("type", "text");
    } else {
      await page.getByRole("button", { name: "Pilih rentang" }).click();
      await expect(page.getByRole("dialog")).toBeVisible();
    }
    assert.deepEqual(errors, []);
    const changedControls = await page.evaluate(() => window.changedControls);
    if (mutation !== "clean") assert.ok(changedControls > 0);
    if (mutation === "app-attribute") {
      assert.ok(
        warnings.some((warning) => warning.includes("aria-label")),
        "Peringatan untuk atribut aksesibilitas harus tetap terdeteksi",
      );
    } else {
      assert.equal(
        warnings.length,
        0,
        `Hidrasi ${path} (${mutation}) menghasilkan peringatan`,
      );
    }
    console.log(
      `PASS ${path} (${mutation}), ${changedControls} perubahan pada HTML uji.`,
    );
  } finally {
    await page.close();
  }
}

try {
  const context = await browser.newContext({ reducedMotion: "reduce" });
  for (const mutation of ["clean", "extension", "app-attribute"]) {
    await checkPage(context, "/login", mutation);
  }
  const login = await context.request.post(origin + "/api/auth/login", {
    timeout: 120000,
    headers: { Origin: origin },
    data: {
      email: process.env.SEED_ADMIN_EMAIL,
      password: process.env.SEED_ADMIN_PASSWORD,
    },
  });
  assert.equal(login.status(), 200);
  try {
    for (const mutation of ["clean", "extension"]) {
      await checkPage(context, "/keuangan", mutation);
    }
  } finally {
    await context.request.post(origin + "/api/auth/logout", {
      headers: { Origin: origin },
      data: {},
    });
  }
} finally {
  await browser.close();
}
