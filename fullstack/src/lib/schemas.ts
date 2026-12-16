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
export const MIN_PRODUCT_PRICE = 3_000;
export const MAX_PRODUCT_PRICE = 35_000_000;

export function normalizeProductSku(value: string) {
  return value.replace(/\s+/gu, "").toUpperCase();
}

export function availableProductCode(codes: string[]) {
  const used = new Set(codes.map(normalizeProductSku));
  for (let serial = 1; ; serial++) {
    const candidate = `BRG-${String(serial).padStart(3, "0")}`;
    if (!used.has(candidate)) return candidate;
  }
}

// Pasted labels can contain invisible formatting characters. Normalize before
// both validation and duplicate checks so the reviewed and saved text agree.
const cleanText = (value: string) =>
  value
    .replace(/\p{White_Space}/gu, " ")
    .replace(/[\p{Default_Ignorable_Code_Point}\p{Cc}]/gu, "")
    .normalize("NFC")
    .trim()
    .replace(/ +/g, " ");
export const catalogTextKey = (value: string) => cleanText(value).toLowerCase();
const catalogText = (max: number) =>
  z.string().transform(cleanText).pipe(text(max));

type ProductIdentity = {
  name: string;
  category: string;
  unit: string;
  location: string;
};
export function productIdentityKey(product: ProductIdentity) {
  return JSON.stringify(
    [product.name, product.category, product.unit, product.location].map(
      catalogTextKey,
    ),
  );
}

function productInteger(label: string, maximum: number, minimum = 0) {
  const message = `${label} harus berupa bilangan bulat dari ${minimum.toLocaleString("id-ID")} sampai ${maximum.toLocaleString("id-ID")}.`;
  return z
    .union([z.number(), z.string().trim().regex(/^\d+$/, message)], {
      error: message,
    })
    .pipe(
      z.coerce
        .number<string | number>()
        .int(message)
        .min(minimum, message)
        .max(maximum, message),
    );
}
export const productLimits = {
  category: 50,
  price: MAX_PRODUCT_PRICE,
  initialStock: 1_000_000,
  minimum: 100_000,
};
export const productSchema = z.object({
  priceConfirmation: z.string().max(2000).optional(),
  sku: z
    .string()
    .transform(normalizeProductSku)
    .pipe(
      text(40).regex(
        /^[A-Z0-9_-]+$/,
        "Kode hanya boleh mengandung huruf, angka, garis bawah, dan tanda hubung.",
      ),
    ),
  name: catalogText(120),
  category: z
    .string()
    .transform(cleanText)
    .pipe(
      z
        .string()
        .min(1, "Kategori wajib diisi.")
        .max(
          productLimits.category,
          "Gunakan kategori maksimal 50 karakter agar bisa dibaca oleh model stok.",
        ),
    ),
  location: catalogText(60),
  buyPrice: productInteger("Harga beli", MAX_PRODUCT_PRICE, MIN_PRODUCT_PRICE),
  sellPrice: productInteger("Harga jual", MAX_PRODUCT_PRICE, MIN_PRODUCT_PRICE),
  stock: productInteger("Stok awal", productLimits.initialStock),
  minStock: productInteger("Batas minimum", productLimits.minimum),
  unit: catalogText(16),
});
// Receipts can bring existing stock above the limit for a single opening entry.
export const editProductSchema = productSchema.extend({
  // The service permits legacy names only while the category stays unchanged.
  category: catalogText(60),
  stock: productInteger("Stok saat ini", 2_147_483_647),
});
export const movementSchema = z.object({
  priceConfirmation: z.string().max(2000).optional(),
  requestKey: z.uuid().optional(),
  date: dateSchema.optional(),
  quantity: productInteger("Jumlah yang diterima", 100_000, 1),
  cost: productInteger(
    "Harga beli per unit",
    MAX_PRODUCT_PRICE,
    MIN_PRODUCT_PRICE,
  ),
  supplier: catalogText(120),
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
