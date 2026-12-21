import axios from "axios";
import { PriceReviewRequired } from "./catalog-price-review";
import { AppError } from "./errors";
import { actorHeader } from "./workspace-actor";

// Keep the JSON client, photos and native EventSource on one origin.
export function apiPath(path: string) {
  return `/api/v1/${path}`;
}

export async function api<T>(
  path: string,
  method = "GET",
  data?: unknown,
  signal?: AbortSignal,
  catalogVersion?: string,
): Promise<T> {
  const actor =
    typeof document === "undefined"
      ? undefined
      : document.getElementById("main-content")?.dataset.workshopActor;
  const read = method === "GET";
  let res;
  try {
    res = await axios.request({
      url: apiPath(path),
      method,
      signal,
      // A stuck snapshot must release the sync queue. Writes have their own
      // deadlines (e.g. checkout) and are never replayed by the client.
      timeout: read ? 30_000 : 0,
      headers: {
        ...(actor ? { [actorHeader]: actor } : {}),
        ...(read && catalogVersion && path === "snapshot?view=workspace"
          ? { "x-yonk-catalog": catalogVersion } : {}),
        ...(read ? {} : { "Content-Type": "application/json" }),
      },
      data: read ? undefined : (data ?? {}),
      responseType: "json",
      transitional: { silentJSONParsing: false },
      validateStatus: () => true,
    });
    if (res.data === "") throw new Error("Empty response");
  } catch {
    signal?.throwIfAborted();
    // An interrupted or unreadable response does not prove a rollback.
    // Never forward Axios' request configuration or payload to the UI.
    throw new Error(
      read
        ? "Data belum dapat dimuat. Periksa koneksi lalu coba lagi."
        : "Belum ada konfirmasi dari server. Periksa hasilnya sebelum mengirim ulang.",
    );
  }
  const result = res.data;
  if (res.status < 200 || res.status >= 300) {
    if (result?.priceReview) throw new PriceReviewRequired(result.priceReview);
    throw new AppError(
      result?.error ?? "Terjadi gangguan. Silakan coba lagi.",
      res.status,
    );
  }
  return result as T;
}
