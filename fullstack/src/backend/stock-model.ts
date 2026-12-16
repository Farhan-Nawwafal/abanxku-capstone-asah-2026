import { z } from "zod";
import { Prisma } from "@/generated/prisma/client";
import { db } from "./db";
import { localDate, number } from "../lib/format";
import type { ModelOutput } from "../lib/model-contract";
import { requestModel } from "./model-service";
import { safeAnswer } from "./assistant-history";

const weekMs = 7 * 86400000;
const common = z.object({
  kode_barang: z.string(),
  minggu_target: z.iso.date(),
  model: z.string().min(1).max(80),
});
const recommendation = common.extend({
  jumlah_rekomendasi_beli: z.number().nonnegative(),
  prediksi_permintaan_mingguan: z.number().nonnegative(),
});
const demand = common.extend({
  prediksi_permintaan_minggu_depan: z.number().nonnegative(),
});
const popular = common.extend({
  probabilitas_laris: z.number().min(0).max(1),
  laris: z.boolean(),
});
const stockSummary = z.object({
  ringkasan: z.string().trim().min(1).max(5500),
  sumber_teks: z.enum(["gemini", "fallback"]),
  model_genai: z.string().max(150).nullish(),
  items: z.array(recommendation).max(5),
});

export function targetWeek(day: string, offset = 0) {
  const date = new Date(day + "T00:00:00Z");
  date.setUTCDate(
    date.getUTCDate() - ((date.getUTCDay() + 6) % 7) + offset * 7,
  );
  return date.toISOString().slice(0, 10);
}

type WeeklySales = { productId: string; week: string; units: number };
export function salesFeatures(rows: WeeklySales[], target: string) {
  const start = Date.parse(target + "T00:00:00Z");
  const recent = Array<number>(8).fill(0);
  let total = 0,
    history = 0;
  for (const row of rows) {
    const age = (start - Date.parse(row.week + "T00:00:00Z")) / weekMs;
    if (!Number.isInteger(age) || age < 1) continue;
    if (age <= 8) recent[8 - age] += row.units;
    history = Math.max(history, age);
    total += row.units;
  }
  return {
    penjualan_8_minggu_terakhir: recent,
    rata_rata_mingguan_historis: history ? total / history : 0,
  };
}

const stockQuestion =
  /stok|persediaan|laris|permintaan|restock|dipesan|pengadaan/i;
export function supportsStockQuestion(prompt: string) {
  return stockQuestion.test(prompt) && !/lokasi|\brak\b/i.test(prompt);
}

// Strip the language of a stock question while retaining part numbers, dimensions and brands.
const questionWords = new Set(
  `apa apakah apasaja saja berapa berapakah bagaimana mana tolong bantu saya kami ingin tahu
  cek lihat tampilkan periksa sebutkan hitung prediksi prediksikan proyeksi perkiraan permintaan
  jumlah unit peluang kemungkinan laris paling terlaris barang produk sparepart stok persediaan
  restok restock direstok rekomendasi rekomendasikan perlu sebaiknya harus dibeli dipesan diisi
  kembali ulang pembelian pengadaan ringkas ringkasan rangkuman kondisi status semua seluruh
  saat ini hari periode pekan minggu sekarang rak lokasi disimpan dimana berada letak ada
  penyimpanan gudang cari carikan tunjukkan masih sisa sudah ya posisi tersimpan diletakkan
  perhatian dipantau rendah sedikit daftar cekkan
  tempat menyimpan bagian mengambil menemukan bisa ketersediaan saldo fisik kosong
  penjualan bengkel yang dan di untuk dari pada dengan menipis habis minimum kritis segera tersedia`.split(
    /\s+/,
  ),
);

export function stockSubject(prompt: string) {
  const spacedCode = prompt.match(/\bbrg\s+(\d{3,})\b/i);
  if (spacedCode) return { text: "BRG-" + spacedCode[1], skuOnly: true };
  const marked = prompt.match(
    /\b(?:sku|kode(?:\s+barang)?)\b[\s:=]+["“]?([a-z\d_-]+)/i,
  );
  if (marked) return { text: marked[1], skuOnly: true };
  const quoted = prompt.match(/["“]([^"”]+)["”]/);
  if (quoted) return { text: quoted[1].trim(), skuOnly: false };
  const withoutPeriod = prompt.replace(
    /\b(?:pekan|minggu)\s+(?:yang\s+)?(?:lalu|kemarin|ini|berjalan)\b/gi,
    " ",
  );
  const words =
    withoutPeriod.match(/[\p{L}\p{N}_-]+(?:[./][\p{L}\p{N}_-]+)*/gu) ?? [];
  const terms = words.filter((w) => !questionWords.has(w.toLowerCase()));
  return { text: terms.join(" "), skuOnly: false };
}

const productFields = {
  id: true,
  sku: true,
  name: true,
  location: true,
  unit: true,
  category: true,
  stock: true,
  minStock: true,
  buyPrice: true,
  sellPrice: true,
} satisfies Prisma.ProductSelect;

type CatalogProduct = Prisma.ProductGetPayload<{
  select: typeof productFields;
}>;

function predictionInput(
  product: Pick<
    CatalogProduct,
    | "sku"
    | "name"
    | "category"
    | "buyPrice"
    | "sellPrice"
    | "minStock"
    | "stock"
  >,
  rows: WeeklySales[],
  target: string,
) {
  const fields = {
    kode_barang: product.sku,
    nama_barang: product.name,
    kategori: product.category,
    harga_beli: product.buyPrice,
    harga_jual: product.sellPrice,
    stok_minimum: product.minStock,
    tanggal_target: target,
    ...salesFeatures(rows, target),
  };
  return {
    fields,
    restock: {
      ...fields,
      stok_saat_ini: product.stock,
      lead_time_minggu: 1,
      cakupan_minggu: 4,
    },
  };
}

// Exercise the same contract as the worker, without reading a SKU or creating a job.
export async function verifyRestock() {
  const target = targetWeek(localDate());
  const { restock } = predictionInput(
    {
      sku: "UJI-KONEKSI",
      name: "Oli contoh",
      category: "Oli",
      buyPrice: 50_000,
      sellPrice: 61_000,
      minStock: 4,
      stock: 3,
    },
    [],
    target,
  );
  const response = await requestModel("/recommend/restock", restock);
  if (!response.ok) return { valid: false, status: response.status };
  const parsed = recommendation.safeParse(await response.json());
  return {
    valid:
      parsed.success &&
      parsed.data.kode_barang === restock.kode_barang &&
      parsed.data.minggu_target === target &&
      parsed.data.model.trim() !== "" &&
      parsed.data.model !== "katalog" &&
      safeAnswer(parsed.data.model),
    status: response.status,
  };
}

// Keep the request bounded, but rank against each item's own reorder point.
// A stock of 50 with a minimum of 100 takes priority over 1 with a minimum of 0.
function restockPriorities() {
  return db.$queryRaw<CatalogProduct[]>`
    SELECT id, sku, name, location, unit, category, stock, "minStock", "buyPrice", "sellPrice"
    FROM "Product" WHERE active AND NOT "needsReview"
    ORDER BY ("minStock" - stock) DESC, stock, sku LIMIT 5`;
}

async function findStockProducts(
  productId: string | undefined,
  subject: ReturnType<typeof stockSubject>,
) {
  if (productId || !subject.text)
    return db.product.findMany({
      where: {
        active: true,
        needsReview: false,
        ...(productId && { id: productId }),
      },
      orderBy: [{ stock: "asc" }, { sku: "asc" }],
      take: 5,
      select: productFields,
    });
  type ProductMatch = CatalogProduct & { priority: number };
  // Prefer an exact SKU, then an exact name. POSITION treats underscores and percent signs literally.
  const matches = await db.$queryRaw<ProductMatch[]>`
    SELECT id, sku, name, location, unit, category, stock, "minStock", "buyPrice", "sellPrice",
           CASE WHEN lower(sku) = lower(${subject.text}) THEN 1
                WHEN lower(name) = lower(${subject.text}) THEN 2 ELSE 3 END AS priority
      FROM "Product" WHERE active AND NOT "needsReview" AND (lower(sku) = lower(${subject.text})
        ${subject.skuOnly ? Prisma.empty : Prisma.sql`OR strpos(lower(name), lower(${subject.text})) > 0`})
     ORDER BY priority, name, sku LIMIT 5`;
  return matches.filter((p) => p.priority === matches[0].priority);
}

function catalogReply(answer: string): ModelOutput {
  return { version: "1", modelVersion: "katalog", answer, findings: [] };
}

const nextWeek =
  /\b(?:pekan|minggu)\s+(?:(?:yang|akan)\s+)*(?:depan|datang|mendatang|berikutnya)\b/i;
const lastWeek = /\b(?:pekan|minggu)\s+(?:yang\s+)?(?:lalu|kemarin)\b/i;

// Queue only a resolved catalog ID and a canonical task. The typed question
// can contain customer details that the model worker must never receive.
export async function queuedStockTask(prompt: string) {
  const action = /laris/i.test(prompt)
    ? "Peluang laris"
    : /permintaan/i.test(prompt)
      ? "Prediksi permintaan"
      : /ringkas|rangkuman/i.test(prompt)
        ? "Ringkas stok"
        : "Rekomendasi pengadaan";
  const period = nextWeek.test(prompt)
    ? "pekan depan"
    : lastWeek.test(prompt)
      ? "pekan lalu"
      : "pekan ini";
  const subject = stockSubject(prompt);
  const task = { prompt: action + " " + period };
  if (!subject.text || nextWeek.test(prompt)) return task;
  const matches = await findStockProducts(undefined, subject);
  if (matches.length === 1) return { ...task, productId: matches[0].id };
  return {
    answer: matches.length
      ? "Pilih salah satu SKU berikut.\n" +
        matches.map((p) => `${p.sku} · ${p.name}`).join("\n")
      : "Barang aktif belum ditemukan. Periksa kode atau nama di Stok & Lokasi.",
  };
}

export async function catalogAnswer(prompt: string) {
  const subject = stockSubject(prompt);
  if (!subject.text)
    return "Sebutkan kode atau nama barang, misalnya “Di rak mana SKU BRG-001?”";
  const rows = await findStockProducts(undefined, subject);
  if (!rows.length)
    return "Barang aktif belum ditemukan. Periksa kode atau nama di Stok & Lokasi.";
  return rows
    .map(
      (p) =>
        `${p.sku} · ${p.name}\n${p.location || "Lokasi belum tercatat"} · ${number(p.stock)} ${p.unit} (minimum ${number(p.minStock)})`,
    )
    .join("\n\n");
}

// Only catalog and aggregated unit counts cross the service boundary.
export async function runStockModel(job: {
  prompt?: string;
  productId?: string;
  actor?: { role?: string };
}): Promise<ModelOutput & { generation?: "gemini" | "fallback" }> {
  const prompt = job.prompt ?? "";
  const today = localDate();
  if (nextWeek.test(prompt))
    return catalogReply(
      `Prediksi untuk pekan mulai ${targetWeek(today, 1)} tersedia mulai Senin tersebut, setelah penjualan pekan ini lengkap. Anda dapat meminta prediksi pekan ini sekarang.`,
    );
  const historical = lastWeek.test(prompt);
  if (historical && !/permintaan|laris/i.test(prompt))
    return catalogReply(
      "Rekomendasi pengadaan memakai stok saat ini. Untuk pekan lalu, Anda dapat meminta prediksi permintaan atau peluang laris.",
    );
  const target = targetWeek(today, historical ? -1 : 0);
  const subject = stockSubject(prompt);
  const path = /laris/i.test(prompt)
    ? "/predict/laris"
    : /permintaan/i.test(prompt)
      ? "/predict/demand"
      : "/recommend/restock";
  const prioritize =
    path === "/recommend/restock" && !job.productId && !subject.text;
  const products = await (prioritize
    ? restockPriorities()
    : findStockProducts(job.productId, subject));
  const scope = prioritize
    ? "Prioritas pengadaan berdasarkan selisih terhadap stok minimum (maksimal 5 barang).\n"
    : "";
  if (!products.length)
    return catalogReply(
      subject.text
        ? "Barang aktif yang dimaksud belum ditemukan. Periksa SKU di Stok & Lokasi, lalu ulangi pertanyaan dengan SKU tersebut."
        : "Belum ada barang aktif untuk dianalisis.",
    );
  if (!job.productId && subject.text && products.length > 1)
    return catalogReply(
      "Ada beberapa barang yang cocok. Ulangi pertanyaan dengan salah satu SKU berikut.\n" +
        products.map((p) => `${p.sku} · ${p.name}`).join("\n"),
    );
  const rows = await db.$queryRaw<WeeklySales[]>`
    SELECT l."productId", to_char(date_trunc('week', s."paidAt" + interval '7 hours'), 'YYYY-MM-DD') AS week,
           sum(l.quantity)::float8 AS units
      FROM "SaleLine" l JOIN "Sale" s ON s.id = l."saleId"
     WHERE s.status = 'PAID' AND l."productId" IN (${Prisma.join(products.map((p) => p.id))})
       AND s."paidAt" < (${target}::date - interval '7 hours') GROUP BY 1, 2`;
  const catalog = products.map((p) => ({
    p,
    ...predictionInput(
      p,
      rows.filter((r) => r.productId === p.id),
      target,
    ),
  }));
  if (
    path === "/recommend/restock" &&
    /ringkas|rangkuman/i.test(prompt) &&
    (!job.actor || job.actor.role === "OWNER")
  ) {
    const response = await requestModel("/generate/stock-summary", {
      items: catalog.map((row) => row.restock),
    });
    if (response.ok) {
      const summary = stockSummary.parse(await response.json());
      if (!safeAnswer(summary.ringkasan))
        throw new Error("Periksa isi ringkasan model.");
      const bySku = new Map(summary.items.map((row) => [row.kode_barang, row]));
      if (
        summary.items.length !== catalog.length ||
        catalog.some(({ p }) => bySku.get(p.sku)?.minggu_target !== target)
      )
        throw new Error(
          "Ringkasan model berbeda dari barang atau pekan permintaan.",
        );
      return {
        version: "1",
        modelVersion:
          summary.model_genai &&
          summary.model_genai.length <= 80 &&
          safeAnswer(summary.model_genai)
            ? summary.model_genai
            : summary.items[0].model,
        generation: summary.sumber_teks,
        answer:
          scope +
          (summary.sumber_teks === "gemini"
            ? "Ringkasan AI"
            : "Ringkasan otomatis") +
          " · Pekan " +
          target +
          "\n" +
          summary.ringkasan.replace(/Rp\s+(?=\d)/g, "Rp"),
        findings: catalog.flatMap(({ p }) => {
          const qty = bySku.get(p.sku)!.jumlah_rekomendasi_beli;
          return qty > 0
            ? [
                {
                  category: "stok",
                  severity: "warning",
                  title: "Pengadaan " + p.name.slice(0, 100),
                  body: "Model menyarankan pembelian " + number(qty) + " unit.",
                },
              ]
            : [];
        }),
      };
    }
    // Older services and unsupported items still allow independent per-SKU results.
    if (![404, 405, 422].includes(response.status))
      throw new Error("Layanan model belum dapat menyusun ringkasan stok.");
  }
  const results = await Promise.all(
    catalog.map(async ({ p, fields, restock }) => {
      const label = `${p.sku} · ${p.name}`;
      const response = await requestModel(
        path,
        path === "/recommend/restock" ? restock : fields,
      );
      if (response.status === 422)
        return {
          name: label,
          attention: false,
          model: null,
          text: "Data barang ini berada di luar cakupan model. Periksa kategori, harga, stok, dan riwayat penjualannya.",
        };
      if (!response.ok)
        throw new Error("Layanan model belum dapat memproses barang.");
      const raw: unknown = await response.json();
      const identity = common.parse(raw);
      if (identity.kode_barang !== p.sku || identity.minggu_target !== target)
        throw new Error("Hasil model berbeda dari permintaan.");
      let text: string;
      let attention = false;
      if (path === "/predict/laris") {
        text =
          "Peluang laris " +
          number(popular.parse(raw).probabilitas_laris * 100) +
          "%.";
      } else if (path === "/predict/demand") {
        text =
          "Prediksi permintaan " +
          number(demand.parse(raw).prediksi_permintaan_minggu_depan) +
          " unit.";
      } else {
        const {
          jumlah_rekomendasi_beli: qty,
          prediksi_permintaan_mingguan: weekly,
        } = recommendation.parse(raw);
        attention = qty > 0;
        text =
          `Stok ${number(p.stock)} ${p.unit}, minimum ${number(p.minStock)} ${p.unit}. ` +
          `Perkiraan permintaan ${number(weekly)} unit per pekan. ` +
          (attention
            ? `Model menyarankan pembelian ${number(qty)} unit.`
            : "Model belum menyarankan pembelian tambahan.");
      }
      return { name: label, text, attention, model: identity.model };
    }),
  );
  return {
    version: "1",
    modelVersion: results.find((r) => r.model)?.model ?? "katalog",
    answer:
      scope +
      "Pekan " +
      target +
      "\n" +
      results.map((r) => r.name + "\n" + r.text).join("\n\n") +
      (path === "/recommend/restock" && results.some((r) => r.model)
        ? "\n\nPerkiraan memakai waktu tunggu 1 pekan dan cakupan stok 4 pekan. Periksa stok fisik sebelum memesan."
        : ""),
    findings: results
      .filter((r) => r.attention)
      .map((r) => ({
        category: "stok",
        severity: "warning",
        title: "Pengadaan " + r.name.slice(0, 100),
        body: r.text,
      })),
  };
}
