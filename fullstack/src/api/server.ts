import { startBackend } from "./bootstrap";

// This process runs independently of Next, which sets NODE_ENV for the web.
if (!process.env.NODE_ENV) {
  Object.assign(process.env, {
    NODE_ENV: process.argv.includes("--development") ? "development" : "production",
  });
}
process.env.MODEL_EXECUTION ??= "inline";

const port = Number(process.env.API_PORT || process.env.PORT || 4000);
if (!Number.isInteger(port) || port < 1 || port > 65535)
  throw new Error("API_PORT harus antara 1 dan 65535.");
await startBackend();
const { app } = await import("./app");
const server = app.listen(port, process.env.API_HOST || "127.0.0.1", () => {
  console.info("API bengkel aktif di port %d.", port);
});
for (const signal of ["SIGINT", "SIGTERM"]) {
  process.once(signal, () => {
    server.close(() => process.exit(0));
    setTimeout(() => server.closeAllConnections(), 10_000).unref();
  });
}
