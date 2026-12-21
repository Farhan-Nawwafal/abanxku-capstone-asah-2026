import { z } from "zod";
import { vehicleKey } from "./service-work";

const page = z.coerce.number().int().min(1).max(100_000).default(1);
export const workFilters = z.object({
  page,
  query: z.string().trim().max(120).default(""),
  stage: z
    .enum(["all", "unfinished", "PENDING", "IN_PROGRESS", "FINISHING", "DONE"])
    .default("all"),
  order: z.enum(["newest", "oldest"]).default("newest"),
  invoice: z.string().max(100).default(""),
});

export const vehicleFilters = z
  .object({
    plate: z
      .string()
      .trim()
      .max(20)
      .transform(vehicleKey)
      .pipe(z.string().min(1)),
    page,
  })
  .strict();

export function boundedPage(count: number, requested: number, size: number) {
  const pages = Math.max(1, Math.ceil(count / size));
  const current = Math.min(requested, pages);
  return { page: current, pages, skip: (current - 1) * size };
}
