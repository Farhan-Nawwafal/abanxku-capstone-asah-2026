import { z } from "zod";
import { saleSchema } from "./schemas";
import { AppError } from "./errors";
import type { Sale } from "./types";

const prefix = "yonk-checkout:";
const lifetime = 2 * 60 * 60 * 1000;
const draftSchema = saleSchema.extend({
  customer: z.string().max(100),
  lines: z.array(saleSchema.shape.lines.element).max(100),
  status: saleSchema.shape.status.nullable(),
});
export type CheckoutDraft = z.infer<typeof draftSchema>;

// A duplicated browser tab can inherit a draft key but edit a different cart.
// Compare immutable receipt details independently of DB line order and progress.
type Details = "customer" | "plate" | "notes" | "discount" | "lines";
export function matchesCheckout(
  draft: Pick<CheckoutDraft, Details>,
  sale: Pick<Sale, Details>,
) {
  const lines = (items: CheckoutDraft["lines"] | Sale["lines"]) =>
    items
      .map((item) =>
        JSON.stringify([
          item.kind,
          item.quantity,
          item.price,
          ...(item.kind === "product"
            ? [item.productId]
            : [
                item.name.trim(),
                item.mechanicId,
                item.wage,
                item.difficulty ?? "Ringan",
              ]),
        ]),
      )
      .sort();
  if (
    draft.customer.trim() !== sale.customer ||
    draft.plate.trim() !== sale.plate ||
    draft.notes.trim() !== sale.notes ||
    draft.discount !== sale.discount ||
    draft.lines.length !== sale.lines.length
  )
    return false;
  const saved = lines(sale.lines);
  return lines(draft.lines).every((line, index) => line === saved[index]);
}

// Tab only. Do not carry guest details to the next operator on a shared till.
function stored<T>(key: string, schema: z.ZodType<T>) {
  return {
    read(): T | null {
      try {
        const raw = sessionStorage.getItem(key);
        if (!raw) return null;
        const record = JSON.parse(raw);
        if (
          record?.until > Date.now() &&
          record.until <= Date.now() + lifetime
        ) {
          const parsed = schema.safeParse(record.value);
          if (parsed.success) return parsed.data;
        }
        sessionStorage.removeItem(key);
      } catch {
        // Browsers may block storage, or the entry may be damaged.
      }
      return null;
    },
    write(value: T | null) {
      try {
        if (value === null) sessionStorage.removeItem(key);
        else
          sessionStorage.setItem(
            key,
            JSON.stringify({ until: Date.now() + lifetime, value }),
          );
        return true;
      } catch {
        return false;
      }
    },
  };
}

export const checkoutDraft = (id: string) =>
  stored(prefix + "draft:" + id, draftSchema);
export const pendingPayment = (id: string) =>
  stored(prefix + "payment:" + id, z.string().min(1).max(100));

export function clearCheckoutStorage() {
  try {
    for (let i = sessionStorage.length - 1; i >= 0; i--) {
      const key = sessionStorage.key(i);
      if (key?.startsWith(prefix)) sessionStorage.removeItem(key);
    }
  } catch {
    // Logout must also work with storage disabled.
  }
}

// Network loss, an aborted response or a gateway error cannot establish rollback.
export function rejectedCheckout(error: unknown): error is AppError {
  return (
    error instanceof AppError &&
    error.status >= 400 &&
    error.status < 500 &&
    error.status !== 408
  );
}
