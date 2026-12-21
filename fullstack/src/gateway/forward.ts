import { actorHeader } from "@/lib/workspace-actor";
import { SESSION_COOKIE, sessionToken } from "@/lib/session-cookie";

const responseHeaders = [
  "content-type",
  "content-disposition",
  "retry-after",
  "allow",
  "x-accel-buffering",
  "x-content-type-options",
  "x-yonk-api",
];

export function unavailable(method: string) {
  return Response.json(
    {
      error:
        method === "GET"
          ? "Layanan bengkel belum dapat dihubungi. Coba lagi sebentar."
          : "Belum ada konfirmasi dari server. Periksa hasilnya sebelum mengirim ulang.",
    },
    {
      status: 503,
      headers: { "Cache-Control": "no-store", "Retry-After": "5" },
    },
  );
}

// Preserve streams (including SSE), binary files and status codes. Do not
// forward arbitrary cookies, host headers or redirects to a second origin.
export async function forward(
  origin: string,
  path: string[],
  request: Request,
) {
  const source = new URL(request.url);
  const target = new URL(origin);
  target.pathname = "/api/v1/" + path.map(encodeURIComponent).join("/");
  target.search = source.search;
  const route = path.join("/");
  const headers = new Headers();
  for (const key of ["content-type", "origin", actorHeader, "x-yonk-catalog"]) {
    const value = request.headers.get(key);
    if (value !== null) headers.set(key, value);
  }
  if (route === "streamlit/verify" && request.headers.has("cookie"))
    return Response.json(
      { error: "Akses laporan tidak tersedia." },
      {
        status: 403,
        headers: { "Cache-Control": "no-store" },
      },
    );
  const token = sessionToken(request.headers);
  if (token) headers.set("cookie", SESSION_COOKIE + "=" + token);
  const length = Number(request.headers.get("content-length"));
  if (length > 65536)
    return Response.json(
      { error: "Data terlalu besar." },
      {
        status: 413,
        headers: { "Cache-Control": "no-store" },
      },
    );
  try {
    const options: RequestInit & { duplex: "half" } = {
      method: request.method,
      body: request.body,
      duplex: "half",
      headers,
      redirect: "error",
      cache: "no-store",
      signal: AbortSignal.any([
        request.signal,
        AbortSignal.timeout(route === "events" ? 280_000 : 90_000),
      ]),
    };
    const upstream = await fetch(target, options);
    if (upstream.headers.get("x-yonk-api") !== "express") {
      await upstream.body?.cancel();
      return unavailable(request.method);
    }
    const out = new Headers({
      "Cache-Control":
        route === "events" ? "no-store, no-transform" : "no-store",
    });
    for (const key of responseHeaders) {
      const value = upstream.headers.get(key);
      if (value !== null) out.set(key, value);
    }
    if (route === "auth/login" || route === "auth/logout") {
      const cookie = upstream.headers
        .getSetCookie()
        .find((item) => item.startsWith(SESSION_COOKIE + "="));
      if (cookie) out.set("set-cookie", cookie);
    }
    return new Response(upstream.body, {
      status: upstream.status,
      headers: out,
    });
  } catch {
    // Never replay a payment through the in-process backend on failure.
    return unavailable(request.method);
  }
}
