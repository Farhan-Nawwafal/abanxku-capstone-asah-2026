import { PriceReviewRequired } from "./catalog-price-review";
import { AppError } from "./errors";

export async function api<T>(
  path: string,
  method = "GET",
  data?: unknown,
  signal?: AbortSignal,
): Promise<T> {
  const res = await fetch(`/api/${path}`, {
    method,
    signal,
    headers: method === "GET" ? {} : { "Content-Type": "application/json" },
    ...(method !== "GET" ? { body: JSON.stringify(data ?? {}) } : {}),
  });
  const result = await res.json();
  if (!res.ok && result.priceReview)
    throw new PriceReviewRequired(result.priceReview);
  if (!res.ok)
    throw new AppError(
      result.error ?? "Terjadi gangguan. Silakan coba lagi.",
      res.status,
    );
  return result as T;
}
