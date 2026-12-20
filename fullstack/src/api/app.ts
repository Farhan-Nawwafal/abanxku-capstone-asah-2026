import express, { type ErrorRequestHandler } from "express";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import { waitUntil } from "@vercel/functions";
import { dispatch } from "./dispatch";
import { missingRoute, resourcePath } from "@/lib/api-route";

export const app = express();
app.disable("x-powered-by");
app.disable("etag");
app.enable("case sensitive routing");
app.use((_req, res, next) => {
  res.set({
    "X-Yonk-API": "express",
    "Cache-Control": "no-store",
    "X-Content-Type-Options": "nosniff",
    "Content-Security-Policy": "default-src 'none'; frame-ancestors 'none'",
  });
  next();
});

// Keep raw bytes for the shared validation layer. Bound even chunked input.
const router = express.Router({ caseSensitive: true });
router.use(express.raw({ type: () => true, limit: 65_536, inflate: false }));
router.all("/*segments", async (req, res) => {
  const path = resourcePath(req.params.segments);
  const method = req.method;
  if (!["GET", "POST", "PATCH", "DELETE"].includes(method)) {
    res
      .status(405)
      .set("Allow", "GET, POST, PATCH, DELETE")
      .json({ error: "Metode tidak tersedia." });
    return;
  }
  const abort = new AbortController();
  res.once("close", () => abort.abort());
  const headers = new Headers();
  for (const [name, value] of Object.entries(req.headers))
    if (typeof value === "string") headers.set(name, value);
  const request = new Request("http://api.internal" + req.originalUrl, {
    method,
    headers,
    signal: abort.signal,
    body: method === "GET" ? undefined : req.body,
  });
  const response = path
    ? await dispatch(request, path, (task) => waitUntil(task()))
    : missingRoute();
  if (res.destroyed) {
    await response.body?.cancel();
    return;
  }
  res.status(response.status);
  response.headers.forEach((value, key) => res.setHeader(key, value));
  if (!response.body) return void res.end();
  // Request/Response use lib.dom; Node exposes the same stream with different
  // BYOB reader declarations in node:stream/web.
  await pipeline(
    Readable.fromWeb(response.body as import("node:stream/web").ReadableStream),
    res,
  );
});
app.use("/api", router);
app.use((_req, res) => {
  res.status(404).json({ error: "Alamat API tidak tersedia." });
});
const onError: ErrorRequestHandler = (error, _req, res, next) => {
  if (res.destroyed) return;
  if (res.headersSent) return next(new Error("Sambungan API terputus."));
  const code = [400, 413, 415].includes(error.status) ? error.status : 500;
  res.status(code).json({
    error:
      code === 413
        ? "Data terlalu besar."
        : code === 415
          ? "Gunakan format JSON tanpa kompresi."
          : code === 400
            ? "Permintaan tidak valid."
            : "Permintaan belum dapat diproses.",
  });
};
app.use(onError);
