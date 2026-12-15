"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const {
  serverOrigin,
  isAppURL,
  isAllowedNavigation,
  externalURL,
  isSetupSender,
  reportDownload,
} = require("../src/policy.cjs");

test("only an HTTPS origin without credentials, paths or query is configurable", () => {
  assert.equal(
    serverOrigin(" https://BENGKEL.example.com:443/ "),
    "https://bengkel.example.com",
  );
  for (const input of [
    null,
    {},
    "",
    "http://example.com",
    "https://user:pass@example.com",
    "https://example.com/login",
    "https://example.com?token=secret",
    "https://example.com#anchor",
    "javascript:alert(1)",
    "file:///tmp/app",
    "https://example.com\\@evil.com",
    "https://exa\nmple.com",
    "https://example.com/" + "a".repeat(2048),
  ])
    assert.equal(serverOrigin(input), null, String(input));
});
test("HTTP development exception is restricted to exact loopback hosts", () => {
  for (const host of ["localhost", "127.0.0.1", "[::1]"]) {
    assert.equal(
      serverOrigin(`http://${host}:3000`, true),
      `http://${host}:3000`,
    );
    assert.equal(serverOrigin(`http://${host}:3000`), null);
  }
  for (const host of [
    "example.com",
    "localhost.attacker.test",
    "192.168.1.2",
    "127.0.0.2",
  ])
    assert.equal(serverOrigin(`http://${host}`, true), null);
});
test("navigation enforces the full origin, including port and scheme", () => {
  const origin = "https://workshop.example.com";
  assert.equal(isAppURL(origin + "/kasir?nota=123#detail", origin), true);
  for (const url of [
    "https://workshop.example.com.evil.test",
    "https://evil.test/workshop.example.com",
    "https://user@workshop.example.com",
    "http://workshop.example.com",
    "https://workshop.example.com:8443",
    "javascript:alert(1)",
    "file:///tmp/file",
  ])
    assert.equal(isAppURL(url, origin), false);
});
test("Streamlit is restricted to the workshop report subframes", () => {
  const origin = "https://yonk-jaya.vercel.app";
  const report = "https://dashboard-yonk-jaya-terus.streamlit.app";
  const frame = (url) => isAllowedNavigation({ url, isMainFrame: false }, origin);
  assert.ok(isAllowedNavigation({ url: origin + "/analisis", isMainFrame: true }, origin));
  for (const path of ["/?embed=true&laporan=Arsip+penjualan", "/~/+", "/~/+/"]) {
    const url = report + path;
    assert.ok(frame(url));
    assert.equal(isAllowedNavigation({ url, isMainFrame: true }, origin), false);
    assert.equal(isAllowedNavigation({ url }, origin), false);
    assert.equal(isAllowedNavigation({ url, isMainFrame: false }, null), false);
  }
  for (const url of [report + ".example.org/", report + "/oauth2callback",
    report + ":8443/", "https://another.streamlit.app/", "https://accounts.google.com/"]) {
    assert.equal(frame(url), false);
  }
});
test("external URLs require HTTPS and never contain URL credentials", () => {
  assert.equal(
    externalURL("https://dashboard.example.com/report?a=1"),
    "https://dashboard.example.com/report?a=1",
  );
  for (const url of [
    "mailto:test@example.com",
    "ms-settings:",
    "javascript:alert(1)",
    "file:///C:/Windows/cmd.exe",
    "https://user:pass@example.com",
    "http://example.com",
    "https://example.com\n",
  ])
    assert.equal(externalURL(url), null);
});
test("setup IPC requires the exact trusted top frame and its WebContents", () => {
  const mainFrame = { url: "file:///app/ui/setup.html" };
  const contents = { mainFrame };
  const win = { isDestroyed: () => false, webContents: contents };
  const event = { sender: contents, senderFrame: mainFrame };
  assert.equal(isSetupSender(event, win, mainFrame.url), true);
  assert.equal(
    isSetupSender({ ...event, sender: {} }, win, mainFrame.url),
    false,
  );
  assert.equal(
    isSetupSender(
      { ...event, senderFrame: { ...mainFrame } },
      win,
      mainFrame.url,
    ),
    false,
  );
  assert.equal(
    isSetupSender(event, { ...win, isDestroyed: () => true }, mainFrame.url),
    false,
  );
  assert.equal(
    isSetupSender(event, win, "https://workshop.example.com"),
    false,
  );
});
test("only finite trusted finance exports can download, with a safe filename", () => {
  const origin = "https://workshop.example.com";
  const valid = {
    url: origin + "/api/export?format=pdf",
    chain: [origin + "/api/export?format=pdf"],
    mime: "application/pdf",
    filename: "../../report.pdf",
    totalBytes: 10000,
  };
  assert.deepEqual(reportDownload(valid, origin), {
    extension: "pdf",
    filename: "YONK-JAYA-report.pdf",
  });
  assert.equal(
    reportDownload({ ...valid, filename: "report.exe" }, origin),
    null,
  );
  assert.equal(
    reportDownload({ ...valid, mime: "application/octet-stream" }, origin),
    null,
  );
  assert.equal(
    reportDownload({ ...valid, url: origin + "/download" }, origin),
    null,
  );
  assert.equal(
    reportDownload(
      { ...valid, chain: ["https://evil.example.com/report", valid.url] },
      origin,
    ),
    null,
  );
  assert.equal(reportDownload({ ...valid, chain: [] }, origin), null);
  assert.equal(
    reportDownload({ ...valid, totalBytes: 26 * 1024 * 1024 }, origin),
    null,
  );
  for (const [mime, extension] of [
    ["text/csv; charset=utf-8", "csv"],
    [
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "xlsx",
    ],
  ])
    assert.equal(
      reportDownload(
        { ...valid, mime, filename: `report.${extension}` },
        origin,
      ).extension,
      extension,
    );
});
