import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import { chromium, expect as baseExpect } from "@playwright/test";

const base = process.env.APP_URL;
if (
  base !== "http://localhost:3100" ||
  !new URL(process.env.DATABASE_URL).pathname.endsWith("_ui_test") ||
  process.env.SEED_ADMIN_EMAIL !== "admin@example.test"
)
  throw new Error("This check needs the isolated UI fixture.");

const expect = baseExpect.configure({ timeout: 15000 });
async function navigationPalette(page, width) {
  const mobile = width < 768;
  const nav = page.getByRole("navigation", {
    name: mobile ? "Navigasi ponsel" : "Navigasi utama",
  });
  await expect(nav).toBeInViewport();
  await expect(nav.locator("[aria-current]")).toHaveCount(1);
  await page.mouse.move(0, 0);
  const { colors, touchTargets } = await nav.evaluate((bar, raised) => {
    const surface = getComputedStyle(bar);
    const active = bar.querySelector("[aria-current]");
    const inactive = bar.querySelector("a:not([aria-current])");
    return {
      colors: {
        surface: surface.backgroundColor,
        image: surface.backgroundImage,
        edge: surface.borderTopColor,
        shadow: surface.boxShadow,
        glass: surface.backdropFilter,
        label: getComputedStyle(inactive).color,
        icon: getComputedStyle(inactive.querySelector("svg")).stroke,
        selected: getComputedStyle(active).color,
        selectedIcon: getComputedStyle(active.querySelector("svg")).stroke,
        fill: getComputedStyle(active, raised ? "::before" : null)
          .backgroundColor,
      },
      touchTargets: [...bar.children].every(
        (el) =>
          el.clientWidth >= 44 &&
          el.clientHeight >= 44 &&
          el.scrollWidth <= el.clientWidth + 1,
      ),
    };
  }, mobile);
  assert.notEqual(colors.surface, colors.fill);
  assert.match(colors.glass, /blur\(/);
  if (mobile)
    assert.ok(
      touchTargets,
      "Setiap tombol dapat disentuh tanpa label terpotong",
    );
  const link = nav.locator("a:not([aria-current])").first();
  await link.hover();
  const hover = await link.evaluate(
    (el) => getComputedStyle(el).backgroundColor,
  );
  assert.notEqual(hover, "rgba(0, 0, 0, 0)");
  await page.mouse.move(0, 0);
  return { ...colors, hover };
}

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
  await mkdir(".work/qa", { recursive: true });
  // Sample each bar while it is visible. A hidden desktop nav at a phone
  // breakpoint cannot serve as the desktop reference for responsive styles.
  let desktop;
  for (const width of [1440, 320, 390, 481, 767, 768, 1024, 1251]) {
    await page.setViewportSize({ width, height: 900 });
    const layout = await page.evaluate(() => {
      const rect = (selector) =>
        document.querySelector(selector).getBoundingClientRect();
      const trail = rect(".workspace-trail");
      const sync = rect(".workspace-sync");
      const search = rect(".workspace-lookup");
      return {
        fit: document.documentElement.scrollWidth <= innerWidth + 1,
        separate:
          search.bottom <= trail.top &&
          trail.right < sync.left &&
          sync.bottom <= rect("h1").top,
        usable:
          search.width >= 44 &&
          search.height >= 44 &&
          rect(".workspace-refresh").width >= 44,
      };
    });
    assert.deepEqual(
      layout,
      { fit: true, separate: true, usable: true },
      "Header " + width,
    );
    const clear = await navigationPalette(page, width);
    await page.getByRole("button", { name: "Gunakan tema gelap" }).click();
    await expect(page.locator("html")).toHaveAttribute("data-theme", "tinted");
    const tinted = await navigationPalette(page, width);
    assert.notEqual(
      clear.surface,
      tinted.surface,
      "Tema gelap harus ikut mengubah navigasi",
    );
    desktop ??= { clear, tinted };
    assert.deepEqual(
      { clear, tinted },
      desktop,
      "Warna navigasi pada lebar " + width,
    );
    await page.getByRole("button", { name: "Gunakan tema terang" }).click();
    await expect(page.locator("html")).toHaveAttribute("data-theme", "clear");
    if ([320, 390, 1440].includes(width)) {
      await page.screenshot({
        path: ".work/qa/header-" + width + ".png",
        clip: { x: 0, y: 0, width, height: width < 500 ? 360 : 260 },
      });
    }
  }
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.getByRole("button", { name: "Buka peta rak stok" }).click();
  const rack = page.getByRole("dialog");
  await rack.getByLabel("Cari barang atau lokasi").fill("xyz-tidak-ada-45000");
  await expect(
    rack.getByText("Tidak ada barang yang sesuai dengan filter ini."),
  ).toBeVisible();
  await rack.getByRole("button", { name: "Atur ulang filter" }).click();
  await expect(
    rack.getByRole("button", { name: "Salin daftar cek" }),
  ).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(rack).toHaveCount(0);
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
  const ranges = page.getByRole("group", { name: "Periode cepat" });
  await ranges.getByText("7 hari terakhir").click();
  await expect(ranges.getByText("7 hari terakhir")).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await ranges.getByText("Atur ulang filter").click();
  await expect(ranges.getByText("Bulan berjalan")).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  const compare = page.locator(".workspace-compare");
  await compare.locator("summary").click();
  await expect(compare.locator("dt")).toHaveCount(4);
  await page.goto(base + "/keuangan");
  const methods = page.getByText("Rincian tunai, transfer dan QRIS", { exact: true });
  await methods.click();
  await page.getByRole("button", { name: "Telusuri Tunai", exact: true }).click();
  const payment = page.getByLabel("Metode pembayaran laporan");
  await expect(payment).toHaveValue("CASH");
  await page.getByRole("button", { name: /Kembali ke rekap/ }).click();
  await expect(payment).toHaveValue("all");
  await expect(methods).toBeVisible();
  await page.goto(base + "/pengaturan");
  await page.getByText("Sesi masuk akun saya").click();
  await expect(page.getByText(/Sesi ini berlaku hingga/)).toBeVisible();
  await page.getByLabel("Cari aktivitas").fill("tidak-ada-aktivitas-ini");
  await expect(page.getByLabel("Jenis tindakan")).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Periksa koneksi" }),
  ).toBeVisible();
  const checks = page.getByRole("region", { name: "Koneksi layanan" });
  await checks.getByRole("button", { name: "Periksa koneksi" }).click();
  await expect(checks.getByText("Akses data laporan")).toBeVisible({
    timeout: 45000,
  });
  await expect(checks.getByText("Sinyal diterima")).toBeVisible();
  await expect(
    checks.getByText(/API v1 · .*ms untuk memeriksa akses database/),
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
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto(base + "/montir");
  const workload = page.getByLabel("Beban kerja montir");
  await workload.selectOption("available");
  await workload.selectOption("all");
  const handoff = page.getByRole("link", { name: "Buat nota servis" }).first();
  const id = new URL(await handoff.getAttribute("href"), base).searchParams.get(
    "montir",
  );
  assert.ok(id);
  await handoff.click();
  await expect(page.getByLabel("Montir bertugas")).toHaveValue(id);
  assert.deepEqual(errors, []);
  console.log(
    "Workspace, global search, stock, comparison and owner controls passed.",
  );
} finally {
  await browser.close();
}
