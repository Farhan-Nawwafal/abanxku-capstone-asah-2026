"use strict";
const path = require("node:path");
const LOOPBACK = new Set(["localhost", "127.0.0.1", "[::1]"]);
const MIME_EXTENSIONS = new Map([
  ["application/pdf", "pdf"],
  ["application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", "xlsx"],
  ["text/csv", "csv"],
]);

function parseURL(input) {
  if (
    typeof input !== "string" ||
    input.length > 2048 ||
    /[\u0000-\u001f\u007f\\]/u.test(input)
  )
    return null;
  try {
    const url = new URL(input.trim());
    return url.hostname && !url.username && !url.password ? url : null;
  } catch {
    return null;
  }
}

function serverOrigin(input, allowLocalHttp = false) {
  const url = parseURL(input);
  if (!url || url.pathname !== "/" || url.search || url.hash) return null;
  if (
    url.protocol !== "https:" &&
    !(allowLocalHttp && url.protocol === "http:" && LOOPBACK.has(url.hostname))
  )
    return null;
  return url.origin;
}

function isAppURL(input, origin) {
  const url = parseURL(input);
  return Boolean(
    origin &&
    url &&
    url.origin === origin &&
    ["https:", "http:"].includes(url.protocol),
  );
}

// Allow the embedded dashboard and Cloud's nested report frame only.
// Never grant them the app's main window or any desktop IPC privileges.
function isAllowedNavigation({ url, isMainFrame }, origin) {
  if (isAppURL(url, origin)) return true;
  if (!origin || isMainFrame !== false) return false;
  const target = parseURL(url);
  return Boolean(
    target &&
    target.origin === "https://dashboard-yonk-jaya-terus.streamlit.app" &&
    (target.pathname === "/" || ["/~/+", "/~/+/"].includes(target.pathname)),
  );
}

function externalURL(input) {
  const url = parseURL(input);
  return url?.protocol === "https:" ? url.href : null;
}

function isSetupSender(event, window, setupURL) {
  return Boolean(
    window &&
    !window.isDestroyed() &&
    event.sender === window.webContents &&
    event.senderFrame &&
    event.senderFrame === window.webContents.mainFrame &&
    event.senderFrame.url === setupURL,
  );
}

function reportDownload({ url, chain, mime, filename, totalBytes }, origin) {
  if (
    !isAppURL(url, origin) ||
    new URL(url).pathname !== "/api/export" ||
    !Array.isArray(chain) ||
    chain.length === 0 ||
    !chain.every((item) => isAppURL(item, origin))
  )
    return null;
  const extension = MIME_EXTENSIONS.get(
    String(mime).split(";")[0].trim().toLowerCase(),
  );
  if (!extension || totalBytes > 25 * 1024 * 1024) return null;
  const name = path.win32
    .basename(path.posix.basename(String(filename)))
    .replace(/[<>:"/\\|?*\u0000-\u001f\u007f]/gu, "_");
  if (!name.toLowerCase().endsWith(`.${extension}`)) return null;
  return { extension, filename: `YONK-JAYA-${name.slice(0, 120)}` };
}

module.exports = {
  serverOrigin,
  isAppURL,
  isAllowedNavigation,
  externalURL,
  isSetupSender,
  reportDownload,
};
