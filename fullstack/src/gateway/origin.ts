export function apiOrigin(env: NodeJS.ProcessEnv = process.env) {
  if (!env.API_ORIGIN) return null;
  let url: URL;
  try {
    url = new URL(env.API_ORIGIN);
  } catch {
    throw new Error("API_ORIGIN harus berupa alamat server Express.");
  }
  const loopback = ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname);
  if (
    url.username ||
    url.password ||
    url.search ||
    url.hash ||
    url.pathname !== "/" ||
    !(url.protocol === "https:" || (loopback && url.protocol === "http:"))
  )
    throw new Error(
      "Gunakan origin HTTPS untuk API_ORIGIN, tanpa path atau kredensial.",
    );
  if (env.APP_URL && url.origin === new URL(env.APP_URL).origin)
    throw new Error("API_ORIGIN harus berbeda dari alamat situs.");
  return url.origin;
}
