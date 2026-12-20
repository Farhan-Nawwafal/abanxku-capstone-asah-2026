import { expect } from "@playwright/test";

// Control the delivery order and network latency while exercising the actual
// workspace UI. This test uses the authenticated fixture snapshot as its payload.
export async function measureWorkspaceRefresh(context, base) {
  const page = await context.newPage();
  try {
    const response = await context.request.get(
      base + "/api/snapshot?view=workspace",
    );
    expect(response.ok()).toBeTruthy();
    const snapshot = await response.json();
    await page.clock.install({
      time: new Date(snapshot.today + "T12:00:00+07:00"),
    });
    await page.addInitScript(() => {
      const original = window.EventSource;
      window.fixtureStreams = [];
      window.EventSource = class extends EventTarget {
        static OPEN = 1;
        static CLOSED = 2;
        readyState = 0;
        constructor(url) {
          super();
          if (url !== "/api/v1/events") return new original(url);
          window.fixtureStreams.push(this);
        }
        close() {
          this.readyState = 2;
        }
        emit(type) {
          if (type === "ready" || type === "heartbeat") this.readyState = 1;
          if (type === "error") {
            this.readyState = 0;
            this.onerror?.(new Event("error"));
          } else {
            this.dispatchEvent(new Event(type));
          }
        }
      };
    });
    let count = 0,
      inFlight = 0,
      peak = 0,
      gate,
      release;
    await page.route(
      (url) => url.pathname === "/api/v1/snapshot",
      async (route) => {
        const seq = ++count;
        inFlight++;
        peak = Math.max(peak, inFlight);
        const delay = gate;
        gate = undefined;
        try {
          await delay;
          await route.fulfill({
            json: {
              ...snapshot,
              settings: {
                ...snapshot.settings,
                heroTitle: "Revisi data " + seq,
              },
            },
          });
        } finally {
          inFlight--;
        }
      },
    );
    await page.goto(base + "/dashboard", {
      waitUntil: "domcontentloaded",
      timeout: 150000,
    });
    const signal = (type) =>
      page.evaluate((event) => window.fixtureStreams.at(-1).emit(event), type);
    const tick = (ms) => page.clock.runFor(ms);
    await expect
      .poll(() => page.evaluate(() => window.fixtureStreams.length), {
        timeout: 90000,
      })
      .toBeGreaterThan(0);
    const button = page.getByRole("button", {
      name: "Muat ulang data",
      exact: true,
    });
    gate = new Promise((resolve) => {
      release = resolve;
    });
    await signal("ready");
    await tick(230);
    await expect.poll(() => inFlight).toBe(1);
    await expect(button).toHaveAttribute("aria-busy", "false");
    await expect(button.locator(".spin")).toHaveCount(0);
    release();
    await expect(
      page.getByRole("heading", { name: "Revisi data 1", exact: true }),
    ).toBeVisible();
    const first = count;
    const spinThrough = async () => {
      await page.clock.fastForward(29_000);
      await signal("heartbeat");
      await page.clock.fastForward(2_000);
      await tick(230);
      await expect.poll(() => inFlight).toBe(0);
    };
    await spinThrough();
    await spinThrough();
    // Merely returning to a healthy tab should not cause a full workspace read.
    await page.evaluate(() => {
      for (const value of [true, false]) {
        Object.defineProperty(document, "hidden", {
          value,
          configurable: true,
        });
        document.dispatchEvent(new Event("visibilitychange"));
      }
    });
    await tick(250);
    const idleReads = count - first;
    const previousStreams = await page.evaluate(
      () => window.fixtureStreams.length,
    );
    const beforeHidden = count;
    await page.evaluate(() => {
      Object.defineProperty(document, "hidden", {
        value: true,
        configurable: true,
      });
      document.dispatchEvent(new Event("visibilitychange"));
    });
    await signal("change");
    await tick(250);
    const hiddenReads = count - beforeHidden;
    await page.evaluate(() => {
      Object.defineProperty(document, "hidden", {
        value: false,
        configurable: true,
      });
      document.dispatchEvent(new Event("visibilitychange"));
    });
    await tick(230);
    await expect.poll(() => count).toBeGreaterThan(beforeHidden);
    await expect.poll(() => inFlight).toBe(0);
    const visibilityReconnects =
      (await page.evaluate(() => window.fixtureStreams.length)) -
      previousStreams;
    // Establish a healthy stream again for the legacy client that reopens it.
    await signal("ready");
    await tick(230);
    await expect.poll(() => inFlight).toBe(0);
    peak = 0;
    const raceStart = count;
    gate = new Promise((resolve) => {
      release = resolve;
    });
    await button.evaluate((node) => node.click());
    await expect.poll(() => inFlight).toBe(1);
    await expect(button).toBeDisabled();
    await expect(button).toHaveAttribute("aria-busy", "true");
    await expect(button.locator(".spin")).toHaveCount(1);
    await button.evaluate((node) => {
      node.click();
      node.click();
    });
    await signal("change");
    await tick(230);
    const peakBeforeRelease = peak;
    release();
    await expect.poll(() => count).toBeGreaterThan(raceStart + 1);
    await expect.poll(() => inFlight).toBe(0);
    await expect(button).toBeEnabled();
    await expect(button.locator(".spin")).toHaveCount(0);
    await tick(180);
    const appliedLatest = await expect(page.locator("h1"))
      .toHaveText("Revisi data " + count, { timeout: 3000 })
      .then(
        () => true,
        () => false,
      );
    const raceReads = count - raceStart;
    const beforeOffline = count;
    await signal("error");
    await page.clock.fastForward(30_100);
    await tick(230);
    await expect.poll(() => count).toBeGreaterThan(beforeOffline);
    await expect.poll(() => inFlight).toBe(0);
    const afterFallback = count;
    await page.evaluate(() => window.dispatchEvent(new Event("offline")));
    await expect(button).toBeDisabled();
    await expect(page.locator(".workspace-sync")).toContainText("Luring");
    await page.clock.fastForward(60_500);
    await tick(240);
    expect(count).toBe(afterFallback);
    await page.evaluate(() => window.dispatchEvent(new Event("online")));
    await signal("ready");
    await tick(240);
    await expect.poll(() => count).toBe(afterFallback + 1);
    await expect(button).toBeEnabled();
    return {
      idleReads,
      hiddenReads,
      visibilityReconnects,
      peakBeforeRelease,
      raceReads,
      appliedLatest,
      offlineFallbackReads: afterFallback - beforeOffline,
    };
  } finally {
    await page.close();
  }
}

// A read outage after the stock receipt commits must not invite a duplicate receipt.
// Stub both responses so this runtime check never changes workshop inventory.
export async function checkStockReceiptRefresh(context, base) {
  const page = await context.newPage();
  let saved = false;
  let attempts = 0;
  try {
    await page.route(
      (url) => url.pathname === "/api/v1/snapshot",
      (route) =>
        saved
          ? route.fulfill({
              status: 503,
              json: { error: "Daftar sementara tidak tersedia." },
            })
          : route.continue(),
    );
    await page.route(
      (url) => /^\/api\/v1\/products\/[^/]+\/receive$/.test(url.pathname),
      (route) => {
        attempts++;
        if (attempts === 1)
          return route.fulfill({
            status: 422,
            json: { error: "Penerimaan belum disimpan." },
          });
        saved = true;
        return route.fulfill({ json: { ok: true } });
      },
    );
    await Promise.all([
      page.waitForRequest(
        (req) => new URL(req.url()).pathname === "/api/v1/notifications",
        { timeout: 90000 },
      ),
      page.goto(base + "/stok", {
        waitUntil: "domcontentloaded",
        timeout: 150000,
      }),
    ]);
    await page
      .getByRole("button", { name: "Barang masuk", exact: true })
      .click({ timeout: 60000 });
    const form = page.getByRole("dialog", { name: "Catat barang masuk" });
    await form.getByLabel("Supplier", { exact: true }).fill("Supplier uji");
    await form
      .getByRole("button", { name: "Periksa penerimaan", exact: true })
      .click();
    await form
      .getByRole("button", { name: "Catat barang masuk", exact: true })
      .click();
    await expect(form.getByText("Penerimaan belum disimpan.")).toBeVisible();
    await expect(form.getByText("Supplier uji", { exact: true })).toBeVisible();
    await form
      .getByRole("button", { name: "Catat barang masuk", exact: true })
      .click();
    await expect(form).toHaveCount(0);
    await expect(
      page.getByText(
        "Perubahan sudah tersimpan. Tampilan akan diperbarui saat koneksi pulih.",
        { exact: true },
      ),
    ).toBeVisible();
    expect(attempts).toBe(2);
  } finally {
    await page.close();
  }
}
