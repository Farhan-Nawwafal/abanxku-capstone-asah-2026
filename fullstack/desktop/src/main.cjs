"use strict";
const {
  app,
  BrowserWindow,
  Menu,
  dialog,
  ipcMain,
  session,
  shell,
} = require("electron");
const fs = require("node:fs/promises");
const path = require("node:path");
const { pathToFileURL } = require("node:url");
const { createHash } = require("node:crypto");
const {
  serverOrigin,
  isAppURL,
  isAllowedNavigation,
  externalURL,
  isSetupSender,
  reportDownload,
} = require("./policy.cjs");

const setupPath = path.join(__dirname, "../ui/setup.html");
const setupURL = pathToFileURL(setupPath).href;
const allowLocalHttp =
  !app.isPackaged && process.env.YONK_DESKTOP_ALLOW_LOCAL_HTTP === "1";
let setupWindow;
let appWindow;
let currentOrigin;
let setupMessage = "";
let changingServer = false;
let externalDialogOpen = false;
const hardenedSessions = new WeakSet();

// Single-instance prevents independent windows from racing to change the server.
if (!app.requestSingleInstanceLock()) app.quit();
else {
  app.on("second-instance", () => {
    const window = setupWindow ?? appWindow;
    if (window && !window.isDestroyed()) {
      if (window.isMinimized()) window.restore();
      window.show();
      window.focus();
    }
  });
  app
    .whenReady()
    .then(start)
    .catch(() => {
      dialog.showErrorBox(
        "YONK JAYA",
        "Aplikasi belum dapat dimulai. Tutup lalu buka kembali.",
      );
      app.quit();
    });
}

app.on("window-all-closed", () => {
  if (process.platform !== "darwin" && !changingServer) app.quit();
});
app.on("activate", () => {
  if (!BrowserWindow.getAllWindows().length) void startWindow();
});
// Never bypass TLS validation, even for a certificate failure on the configured server.
app.on(
  "certificate-error",
  (event, contents, url, error, certificate, callback) => {
    event.preventDefault();
    callback(false);
  },
);

function preferences(partition, preload) {
  return {
    partition,
    ...(preload ? { preload } : {}),
    nodeIntegration: false,
    nodeIntegrationInWorker: false,
    nodeIntegrationInSubFrames: false,
    contextIsolation: true,
    sandbox: true,
    webSecurity: true,
    allowRunningInsecureContent: false,
    webviewTag: false,
    devTools: !app.isPackaged,
    spellcheck: false,
  };
}

function hardenSession(ses) {
  if (hardenedSessions.has(ses)) return;
  hardenedSessions.add(ses);
  ses.setPermissionRequestHandler((_contents, _permission, callback) =>
    callback(false),
  );
  ses.setPermissionCheckHandler(() => false);
  ses.setDevicePermissionHandler(() => false);
  ses.on("will-download", (event, item, contents) => {
    const allowed =
      contents === appWindow?.webContents &&
      reportDownload(
        {
          url: item.getURL(),
          chain: item.getURLChain(),
          mime: item.getMimeType(),
          filename: item.getFilename(),
          totalBytes: item.getTotalBytes(),
        },
        currentOrigin,
      );
    if (!allowed) {
      event.preventDefault();
      return;
    }
    item.setSaveDialogOptions({
      title: "Simpan laporan YONK JAYA",
      defaultPath: path.join(app.getPath("downloads"), allowed.filename),
      filters: [
        {
          name: `Laporan ${allowed.extension.toUpperCase()}`,
          extensions: [allowed.extension],
        },
      ],
    });
    item.on("updated", () => {
      if (item.getReceivedBytes() > 25 * 1024 * 1024) item.cancel();
    });
  });
}

function restrictWindow(window, origin) {
  const contents = window.webContents;
  contents.on("will-attach-webview", (event) => event.preventDefault());
  const checkNavigation = (event) => {
    const allowed = origin
      ? isAllowedNavigation(event, origin)
      : event.url === setupURL;
    if (!allowed) event.preventDefault();
  };
  contents.on("will-frame-navigate", checkNavigation);
  contents.on("will-redirect", checkNavigation);
  contents.setWindowOpenHandler(({ url }) => {
    if (origin && isAppURL(url, origin)) {
      if (new URL(url).pathname === "/api/export") contents.downloadURL(url);
      else void contents.loadURL(url).catch(() => connectionFailed());
    } else if (origin) void confirmExternal(window, url);
    return { action: "deny" };
  });
}

async function confirmExternal(window, input) {
  const url = externalURL(input);
  if (!url || externalDialogOpen || window.isDestroyed()) return;
  externalDialogOpen = true;
  try {
    const result = await dialog.showMessageBox(window, {
      type: "question",
      title: "Buka tautan di browser?",
      message: "Tautan ini akan dibuka di luar YONK JAYA.",
      detail: url,
      buttons: ["Batal", "Buka browser"],
      defaultId: 0,
      cancelId: 0,
      noLink: true,
    });
    if (result.response === 1) await shell.openExternal(url);
  } catch {
    /* No URL or credential is written to logs. */
  } finally {
    externalDialogOpen = false;
  }
}

async function readConfig() {
  try {
    const value = JSON.parse(
      await fs.readFile(
        path.join(app.getPath("userData"), "server.json"),
        "utf8",
      ),
    );
    return serverOrigin(value.origin, allowLocalHttp);
  } catch {
    return null;
  }
}

async function saveConfig(origin) {
  const dir = app.getPath("userData");
  await fs.mkdir(dir, { recursive: true });
  const temp = path.join(dir, "server.next.json");
  await fs.writeFile(temp, JSON.stringify({ origin }), { mode: 0o600 });
  await fs.rename(temp, path.join(dir, "server.json"));
}

async function showSetup(message = "") {
  setupMessage = message;
  if (setupWindow && !setupWindow.isDestroyed()) {
    setupWindow.focus();
    return;
  }
  setupWindow = new BrowserWindow({
    width: 780,
    height: 650,
    minWidth: 420,
    minHeight: 550,
    title: "Hubungkan YONK JAYA",
    backgroundColor: "#e8edf8",
    show: false,
    webPreferences: preferences(
      "yonk-setup",
      path.join(__dirname, "preload.cjs"),
    ),
  });
  hardenSession(setupWindow.webContents.session);
  restrictWindow(setupWindow, null);
  setupWindow.once("ready-to-show", () => setupWindow?.show());
  setupWindow.on("closed", () => {
    setupWindow = undefined;
  });
  await setupWindow.loadFile(setupPath);
}

function connectionFailed() {
  if (changingServer || setupWindow) return;
  void showSetup(
    "Server belum dapat dihubungi. Periksa jaringan dan alamat bengkel, lalu coba lagi.",
  );
}

async function openWorkshop(origin) {
  changingServer = true;
  try {
    if (appWindow && !appWindow.isDestroyed()) {
      const oldSession = appWindow.webContents.session;
      appWindow.destroy();
      // Changing origin also removes the previous site's session from this device.
      if (currentOrigin !== origin) await oldSession.clearStorageData();
    }
    currentOrigin = origin;
    const partition =
      "persist:workshop-" +
      createHash("sha256").update(origin).digest("hex").slice(0, 20);
    const ses = session.fromPartition(partition);
    hardenSession(ses);
    appWindow = new BrowserWindow({
      width: 1440,
      height: 960,
      minWidth: 760,
      minHeight: 580,
      title: "YONK JAYA",
      backgroundColor: "#e8edf8",
      show: false,
      webPreferences: preferences(partition),
    });
    restrictWindow(appWindow, origin);
    appWindow.once("ready-to-show", () => appWindow?.show());
    appWindow.on("closed", () => {
      appWindow = undefined;
    });
    appWindow.webContents.on(
      "did-fail-load",
      (_event, code, _description, _url, isMainFrame) => {
        if (isMainFrame && code !== -3) connectionFailed();
      },
    );
    appWindow.webContents.on("render-process-gone", () => connectionFailed());
    if (setupWindow) setupWindow.close();
    changingServer = false;
    await appWindow.loadURL(origin + "/login");
  } catch {
    changingServer = false;
    connectionFailed();
  } finally {
    changingServer = false;
  }
}

async function startWindow() {
  currentOrigin = await readConfig();
  if (currentOrigin) await openWorkshop(currentOrigin);
  else await showSetup();
}

async function start() {
  Menu.setApplicationMenu(
    Menu.buildFromTemplate([
      ...(process.platform === "darwin" ? [{ role: "appMenu" }] : []),
      {
        label: "Aplikasi",
        submenu: [
          {
            label: "Alamat server bengkel",
            click: () => {
              void showSetup();
            },
          },
          {
            label: "Muat ulang",
            accelerator: "CmdOrCtrl+R",
            click: () => {
              if (appWindow && currentOrigin)
                void appWindow
                  .loadURL(currentOrigin + "/")
                  .catch(connectionFailed);
            },
          },
          { type: "separator" },
          {
            label: "Versi aplikasi",
            click: () => {
              void dialog.showMessageBox({
                type: "info",
                title: "Versi aplikasi",
                message: `YONK JAYA Desktop ${app.getVersion()}`,
                buttons: ["Tutup"],
              });
            },
          },
          { role: "quit", label: "Keluar" },
        ],
      },
      {
        label: "Sunting",
        submenu: [
          { role: "undo" },
          { role: "redo" },
          { type: "separator" },
          { role: "cut" },
          { role: "copy" },
          { role: "paste" },
          { role: "selectAll" },
        ],
      },
      {
        label: "Tampilan",
        submenu: [
          { role: "resetZoom" },
          { role: "zoomIn" },
          { role: "zoomOut" },
          { role: "togglefullscreen" },
        ],
      },
    ]),
  );
  ipcMain.handle("setup:status", (event) => {
    if (!isSetupSender(event, setupWindow, setupURL))
      throw new Error("Forbidden");
    return {
      origin: currentOrigin ?? "",
      message: setupMessage,
      localDevelopment: allowLocalHttp,
    };
  });
  ipcMain.handle("setup:connect", async (event, input) => {
    if (!isSetupSender(event, setupWindow, setupURL))
      throw new Error("Forbidden");
    if (changingServer) return { ok: false, error: "Koneksi masih disiapkan." };
    const origin = serverOrigin(input, allowLocalHttp);
    if (!origin)
      return {
        ok: false,
        error:
          "Masukkan alamat HTTPS server bengkel tanpa path, parameter, atau kredensial.",
      };
    try {
      await saveConfig(origin);
    } catch {
      return {
        ok: false,
        error:
          "Alamat belum dapat disimpan. Periksa izin penyimpanan aplikasi.",
      };
    }
    // Reply while the trusted setup frame is still alive, then open the app.
    setImmediate(() => {
      void openWorkshop(origin);
    });
    return { ok: true };
  });
  await startWindow();
}
