import "dotenv/config";
import { chromium, expect as baseExpect } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import assert from "node:assert/strict";
import fs from "node:fs/promises";

const base = process.env.APP_URL || "http://localhost:3000";
const expect = baseExpect.configure({ timeout: 30000 });
const previews = base.endsWith(":3100") ? "docs/previews" : ".work/qa";
const browser = await chromium.launch({
  channel: process.env.PLAYWRIGHT_CHANNEL || "msedge",
  headless: true,
});
const context = await browser.newContext({
  viewport: { width: 1440, height: 1000 },
  reducedMotion: "reduce",
});
const page = await context.newPage();
page.setDefaultTimeout(30000);
const report = [],
  errors = [];
page.on("pageerror", (e) => errors.push(e.message));
await fs.mkdir(".work/qa", { recursive: true });
await fs.mkdir("docs/previews", { recursive: true });

async function geometry() {
  return page.locator(".notched-panel").evaluate((panel) => {
    const tabs = panel.querySelector(".panel-topline > .tabs"),
      title = panel.querySelector(".panel-topline > h2");
    const p = panel.getBoundingClientRect(),
      t = tabs.getBoundingClientRect(),
      h = title.getBoundingClientRect();
    const source = panel.style.getPropertyValue("--notch-cutout");
    if (!source) return { ready: false };
    const svg = new DOMParser().parseFromString(
      decodeURIComponent(source.slice('url("data:image/svg+xml,'.length, -2)),
      "image/svg+xml",
    );
    const path = new Path2D(svg.querySelector("path").getAttribute("d"));
    const canvas = document.createElement("canvas").getContext("2d");
    const gap = parseFloat(
      getComputedStyle(panel).getPropertyValue("--notch-gap"),
    );
    const cy = t.top - p.top + t.height / 2,
      half = t.height / 2;
    const arcs = [];
    // Sample the actual SVG mask on both sides of the expected gap. This catches
    // stretched/wrong-radius cutouts even when the page has no root overflow.
    for (const side of ["left", "right"]) {
      const cx =
        side === "left" ? t.left - p.left + half : t.right - p.left - half;
      for (const degrees of side === "left"
        ? [100, 120, 145, 170]
        : [10, 35, 60, 80]) {
        const angle = (degrees * Math.PI) / 180;
        arcs.push({
          inside: canvas.isPointInPath(
            path,
            cx + (half + gap - 0.5) * Math.cos(angle),
            cy + (half + gap - 0.5) * Math.sin(angle),
          ),
          outside: canvas.isPointInPath(
            path,
            cx + (half + gap + 0.5) * Math.cos(angle),
            cy + (half + gap + 0.5) * Math.sin(angle),
          ),
        });
      }
    }
    const body = panel
      .querySelector(".master-detail, .empty-state")
      ?.getBoundingClientRect();
    return {
      ready: true,
      arcs,
      gap,
      maskWidth: Number(svg.documentElement.getAttribute("width")),
      panelWidth: p.width,
      bottomGap:
        parseFloat(panel.style.getPropertyValue("--notch-depth")) -
        1 -
        (t.bottom - p.top),
      titleOverlap: !(
        h.right <= t.left - gap ||
        h.left >= t.right + gap ||
        h.top >= t.bottom + gap ||
        h.bottom <= t.top - gap
      ),
      bodyGap: body ? body.top - t.bottom : null,
      overflow: document.documentElement.scrollWidth - innerWidth,
      tabsClipped: tabs.scrollWidth > tabs.clientWidth + 1,
      inlineInsets: [
        tabs.firstElementChild.getBoundingClientRect().left - t.left,
        t.right - tabs.lastElementChild.getBoundingClientRect().right,
      ],
      buttons: [...tabs.querySelectorAll("button")].map((button) => {
        const b = button.getBoundingClientRect();
        return {
          height: b.height,
          inside:
            b.left >= t.left + 4 - 0.5 &&
            b.right <= t.right - 4 + 0.5 &&
            b.top >= t.top + 4 - 0.5 &&
            b.bottom <= t.bottom - 4 + 0.5,
        };
      }),
    };
  });
}

try {
  const login = await context.request.post(base + "/api/auth/login", {
    data: {
      email: process.env.SEED_ADMIN_EMAIL,
      password: process.env.SEED_ADMIN_PASSWORD,
    },
    headers: { Origin: base },
  });
  assert.equal(login.status(), 200);
  let selectedTheme = "clear";
  for (const theme of ["clear", "tinted"]) {
    for (const route of ["dashboard", "kasir", "stok"]) {
      await page.goto(base + "/" + route);
      // A full navigation restores the persisted theme after hydration. Reading
      // count() immediately can mistake the initial HTML for a user selection.
      await expect(page.locator("html")).toHaveAttribute(
        "data-theme",
        selectedTheme,
      );
      if (theme !== selectedTheme) {
        await page.getByRole("button", { name: "Gunakan tema gelap" }).click();
        await expect(page.locator("html")).toHaveAttribute("data-theme", theme);
        selectedTheme = theme;
      }
      await page.evaluate(() => document.fonts.ready);
      const panel = page.locator(".notched-panel");
      await expect(panel).toHaveAttribute("data-notch-ready", "true");
      for (const width of [
        320, 360, 390, 640, 768, 834, 1024, 1280, 1440, 1920,
      ]) {
        await page.setViewportSize({ width, height: 1000 });
        await expect
          .poll(async () => {
            const g = await geometry();
            return (
              g.ready &&
              Math.abs(g.maskWidth - g.panelWidth) < 0.1 &&
              Math.abs(g.bottomGap - g.gap) < 0.1 &&
              g.arcs.every((a) => a.inside && !a.outside)
            );
          })
          .toBe(true);
        const g = await geometry();
        assert.equal(
          g.titleOverlap,
          false,
          `${theme} ${route} ${width}: title overlaps cutout`,
        );
        assert.equal(
          g.tabsClipped,
          false,
          `${theme} ${route} ${width}: capsule clips its buttons`,
        );
        assert.equal(g.overflow, 0);
        assert.ok(
          g.inlineInsets.every((inset) => Math.abs(inset - 5) < 1),
          "Capsule must hug buttons with 4px padding + 1px border",
        );
        assert.ok(g.buttons.every((b) => b.inside && b.height >= 44));
        if (g.bodyGap !== null) assert.ok(g.bodyGap >= g.gap + 8);
        const tabs = panel.locator(".tabs");
        await tabs.getByRole("button").last().click();
        await expect(tabs.getByRole("button").last()).toHaveAttribute(
          "aria-pressed",
          "true",
        );
        await tabs.getByRole("button").first().click();
        const findings = [390, 1440].includes(width)
          ? (
              await new AxeBuilder({ page })
                .include(".notched-panel")
                .withTags(["wcag2a", "wcag2aa", "wcag21aa"])
                .analyze()
            ).violations
          : [];
        assert.deepEqual(
          findings.map((v) => v.id),
          [],
        );
        report.push({ theme, route, width, ...g, violations: findings.length });
        if (route === "dashboard" && [320, 390, 834, 1440].includes(width)) {
          const box = await panel.boundingBox();
          await panel.scrollIntoViewIfNeeded();
          const visible = await panel.boundingBox();
          await page.screenshot({
            path: `${previews}/status-notch-${theme}-${width}.png`,
            clip: {
              x: visible.x,
              y: visible.y,
              width: box.width,
              height: 180,
            },
            caret: "initial",
          });
        }
      }
      // Badge changes must resize the cutout without a viewport resize.
      await page.setViewportSize({ width: 320, height: 1000 });
      await panel.locator(".tab-count").evaluateAll((nodes) =>
        nodes.forEach((n) => {
          n.dataset.previous = n.textContent;
          n.textContent = "500";
        }),
      );
      await expect
        .poll(async () => {
          const g = await geometry();
          return (
            g.arcs.every((a) => a.inside && !a.outside) &&
            !g.tabsClipped &&
            g.buttons.every((b) => b.inside)
          );
        })
        .toBe(true);
      await panel.locator(".tab-count").evaluateAll((nodes) =>
        nodes.forEach((n) => {
          n.textContent = n.dataset.previous;
          delete n.dataset.previous;
        }),
      );
      await panel.locator(".tabs button").last().focus();
      await page.keyboard.press("Space");
      await expect(panel.locator(".tabs button").last()).toHaveAttribute(
        "aria-pressed",
        "true",
      );
      console.log(
        `PASS ${theme} ${route}: 10 widths, concentric mask, badge resize and keyboard`,
      );
    }
  }
  assert.equal(errors.length, 0);
} finally {
  await fs.writeFile(
    ".work/qa/status-notch-report.json",
    JSON.stringify({ report, errors }, null, 2),
  );
  await browser.close();
}
