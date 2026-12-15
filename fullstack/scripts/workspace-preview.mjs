// A browser places a fixed bar at the viewport edge even in a tall PNG.
// For full-document images only, anchor it in the page's existing bottom
// padding. Use Playwright's temporary style so scrolling tests keep the live UI.
export async function captureWorkspace(page, options) {
  await page.locator("#workspace-update time").waitFor({ state: "attached" });
  await page.evaluate(() => document.fonts.ready);
  await page.screenshot({
    ...options,
    fullPage: true,
    animations: "disabled",
    style: "body { position: relative !important; } .mobile-nav { position: absolute !important; }",
  });
}
