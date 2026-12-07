import { z } from "zod";
const text = (max = 120) =>
  z.string().trim().min(1, "Kolom ini wajib diisi.").max(max);
export const newPasswordSchema = z
  .string()
  .min(15, "Gunakan frasa sandi minimal 15 karakter.")
  .max(128)
  .refine(
    (value) => !/^(.)\1+$/u.test(value) && value.trim().length >= 15,
    "Gunakan frasa sandi yang sulit ditebak, bukan pengulangan satu karakter.",
  );
export const amount = z.coerce.number().int().min(0).max(1_000_000_000);
export const dateSchema = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/)
  .refine(
    (s) =>
      !Number.isNaN(Date.parse(s)) &&
      new Date(s).toISOString().slice(0, 10) === s,
    "Tanggal tidak valid.",
  );
export const loginSchema = z.object({
  email: z
    .email()
    .max(254)
    .transform((s) => s.toLowerCase()),
  password: z.string().min(1).max(128),
  remember: z.boolean().default(false),
});
export const registerSchema = loginSchema.extend({
  name: text(80),
  password: newPasswordSchema,
  role: z.enum(["CASHIER", "MECHANIC"]),
});
export const productSchema = z.object({
  sku: text(40).regex(
    /^[a-zA-Z0-9_-]+$/,
    "Kode hanya huruf, angka, garis bawah, dan tanda hubung.",
  ),
  name: text(),
  category: text(60),
  location: text(60),
  buyPrice: amount,
  sellPrice: amount,
  stock: z.coerce.number().int().min(0).max(1_000_000),
  minStock: z.coerce.number().int().min(0).max(100000),
  unit: text(16).default("pcs"),
});
export const movementSchema = z.object({
  date: dateSchema.optional(),
  quantity: z.coerce.number().int().min(1).max(100000),
  cost: amount,
  supplier: text(),
  note: z.string().trim().max(300).default(""),
});
export const saleSchema = z.object({
  requestKey: z.string().uuid(),
  customer: text(100),
  plate: z.string().trim().max(20).default(""),
  notes: z.string().trim().max(500).default(""),
  discount: amount,
  status: z.enum(["DRAFT", "PAID"]),
  method: z.enum(["CASH", "TRANSFER", "QRIS"]),
  tendered: amount,
  lines: z
    .array(
      z.object({
        productId: z.string().optional(),
        name: text(),
        kind: z.enum(["product", "service"]),
        quantity: z.coerce.number().int().min(1).max(1000),
        price: amount,
        mechanicId: z.string().optional(),
        wage: amount.default(0),
        difficulty: z.enum(["Ringan", "Sedang", "Berat"]).optional(),
      }),
    )
    .min(1, "Tambahkan minimal satu barang atau jasa.")
    .max(100),
});
export const mechanicSchema = z.object({
  name: text(80),
  specialty: text(80),
  phone: z
    .string()
    .trim()
    .max(20)
    .regex(/^[+0-9\s-]*$/),
  dailyMinimum: amount.default(35000),
  payCycle: z.enum(["DAILY", "WEEKLY", "MONTHLY"]).default("DAILY"),
  weeklyMinimum: amount.default(0),
  monthlyMinimum: amount.default(0),
});
export const cashSchema = z.object({
  kind: z.enum(["INCOME", "EXPENSE"]),
  category: text(50),
  description: text(300),
  amount: amount.refine((n) => n > 0, "Nominal harus lebih dari nol."),
  date: dateSchema,
  method: z.enum(["CASH", "TRANSFER", "QRIS"]),
});
