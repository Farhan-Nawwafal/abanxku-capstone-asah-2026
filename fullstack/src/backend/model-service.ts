import axios, { AxiosHeaders } from "axios";

type ModelEndpoint =
  | "/assistant/chat"
  | "/predict/demand"
  | "/predict/laris"
  | "/recommend/restock"
  | "/generate/stock-summary"
  | "/generate/key-insights";

// Keep redirects disabled even on the server. The service token must only
// reach the configured host. Older AE endpoints use 404/405/422 for fallback.
const model = axios.create({
  adapter: "fetch",
  fetchOptions: { redirect: "error", cache: "no-store" },
  validateStatus: () => true,
  responseType: "arraybuffer",
  maxContentLength: 1024 * 1024,
  redact: ["authorization", "data"],
});

// The operator configures one exact destination. A request cannot supply a URL.
export function modelOrigin(
  raw: string,
  allowedHost = process.env.MODEL_SERVICE_ALLOWED_HOST,
) {
  const url = new URL(raw);
  const internal = ["localhost", "127.0.0.1", "[::1]", "ae-model"].includes(
    url.hostname,
  );
  const permitted = internal
    ? ["http:", "https:"].includes(url.protocol)
    : url.protocol === "https:" &&
      url.host === allowedHost?.trim().toLowerCase();
  if (
    !permitted ||
    url.username ||
    url.password ||
    url.pathname !== "/" ||
    url.search ||
    url.hash
  )
    throw new Error(
      "Periksa alamat HTTPS dan host layanan model pada konfigurasi server.",
    );
  return url.origin;
}

export function requestModel(endpoint: "/health"): Promise<Response>;
export function requestModel(
  endpoint: ModelEndpoint,
  body: unknown,
): Promise<Response>;
export function requestModel(
  endpoint: ModelEndpoint | "/health",
  body?: unknown,
) {
  const origin = modelOrigin(process.env.MODEL_SERVICE_URL ?? "");
  const token = process.env.MODEL_SERVICE_TOKEN;
  const check = endpoint === "/health";
  return model
    .request<ArrayBuffer>({
      url: origin + endpoint,
      method: check ? "GET" : "POST",
      timeout: endpoint.startsWith("/generate/")
        ? 65_000
        : endpoint === "/assistant/chat"
          ? 35_000
          : 15_000,
      headers: {
        ...(!check && { "Content-Type": "application/json" }),
        ...(token && { Authorization: `Bearer ${token}` }),
      },
      data: check ? undefined : body,
    })
    .then(({ data, status, statusText, headers }) =>
      // Callers still parse the original bytes and validate the JSON with Zod.
      new Response(data.byteLength ? data : null, {
        status,
        statusText,
        headers: headers instanceof AxiosHeaders ? headers.toJSON(true) : undefined,
      }),
    );
}
