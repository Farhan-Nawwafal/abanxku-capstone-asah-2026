import type { IncomingMessage, ServerResponse } from "node:http";
import { startBackend } from "./bootstrap";

// No listener or persistent worker. Concurrent requests share a single startup
// check. A database waking up must not poison the instance until a redeploy.
async function initialize() {
  Object.assign(process.env, { NODE_ENV: "production", VERCEL: "1" });
  await startBackend();
  return (await import("./app")).app;
}

let ready: Promise<Awaited<ReturnType<typeof initialize>> | null> | undefined;
export default async function handler(
  req: IncomingMessage,
  res: ServerResponse,
) {
  ready ??= initialize().catch(() => {
    ready = undefined;
    console.error(
      "API belum siap. Periksa APP_URL, koneksi dan izin database.",
    );
    return null;
  });
  const app = await ready;
  if (!app) {
    res.writeHead(503, {
      "Cache-Control": "no-store",
      "Content-Type": "application/json",
      "Retry-After": "5",
      "X-Yonk-API": "express",
    });
    res.end(
      JSON.stringify({ error: "Layanan belum siap. Coba lagi sebentar." }),
    );
    return;
  }
  app(req, res);
}
