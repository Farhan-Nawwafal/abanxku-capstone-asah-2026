import { z } from "zod";
import { Prisma } from "@/generated/prisma/client";
import { db } from "./db";
import { localDate, number } from "../lib/format";
import type { ModelOutput } from "../lib/model-contract";
import { requestModel } from "./model-service";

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
  items: z.array(recommendation).max(5),
});

export function targetWeek(day: string) {
  const date = new Date(day + "T00:00:00Z");
  date.setUTCDate(date.getUTCDate() - ((date.getUTCDay() + 6) % 7));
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
  /stok|persediaan|laris|permintaan|restok|dipesan|pengadaan/i;
export function supportsStockQuestion(prompt: string) {
  return stockQuestion.test(prompt) && !/lokasi|\brak\b/i.test(prompt);
}

// Only catalog and aggregated unit counts cross the service boundary.
export async function runStockModel(job: {
  prompt?: string;
  productId?: string;
}): Promise<ModelOutput> {
  const target = targetWeek(localDate());
  const products = await db.product.findMany({
    where: { active: true, ...(job.productId ? { id: job.productId } : {}) },
    orderBy: [{ stock: "asc" }, { sku: "asc" }],
    take: 5,
    select: {
      id: true,
      sku: true,
      name: true,
      category: true,
      stock: true,
      minStock: true,
      buyPrice: true,
      sellPrice: true,
    },
  });
  if (!products.length)
    return {
      version: "1",
      modelVersion: "katalog",
      answer: "Belum ada barang aktif untuk dianalisis.",
      findings: [],
    };
  const rows = await db.$queryRaw<WeeklySales[]>`
    SELECT l."productId", to_char(date_trunc('week', s."paidAt" + interval '7 hours'), 'YYYY-MM-DD') AS week,
           sum(l.quantity)::float8 AS units
      FROM "SaleLine" l JOIN "Sale" s ON s.id = l."saleId"
     WHERE s.status = 'PAID' AND l."productId" IN (${Prisma.join(products.map((p) => p.id))})
       AND s."paidAt" < (${target}::date - interval '7 hours') GROUP BY 1, 2`;
  const prompt = job.prompt ?? "";
  const catalog = products.map((p) => {
    const fields = {
      kode_barang: p.sku,
      nama_barang: p.name,
      kategori: p.category,
      harga_beli: p.buyPrice,
      harga_jual: p.sellPrice,
      stok_minimum: p.minStock,
      tanggal_target: target,
      ...salesFeatures(
        rows.filter((r) => r.productId === p.id),
        target,
      ),
    };
    const restock = {
      ...fields,
      stok_saat_ini: p.stock,
      lead_time_minggu: 1,
      cakupan_minggu: 4,
    };
    return { p, fields, restock };
  });
  const path = /laris/i.test(prompt)
    ? "/predict/laris"
    : /permintaan/i.test(prompt)
      ? "/predict/demand"
      : "/recommend/restock";
  if (path === "/recommend/restock" && /ringkas|rangkuman/i.test(prompt)) {
    const response = await requestModel("/generate/stock-summary", {
      items: catalog.map((row) => row.restock),
    });
    if (response.ok) {
      const summary = stockSummary.parse(await response.json());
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
        modelVersion: summary.items[0].model,
        answer:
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
      const response = await requestModel(
        path,
        path === "/recommend/restock" ? restock : fields,
      );
      if (response.status === 422)
        return {
          name: p.name,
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
        const qty = recommendation.parse(raw).jumlah_rekomendasi_beli;
        attention = qty > 0;
        text =
          "Stok " +
          p.stock +
          " unit. Model menyarankan pembelian " +
          number(qty) +
          " unit.";
      }
      return { name: p.name, text, attention, model: identity.model };
    }),
  );
  return {
    version: "1",
    modelVersion: results.find((r) => r.model)?.model ?? "katalog",
    answer:
      "Pekan " +
      target +
      "\n" +
      results.map((r) => r.name + ": " + r.text).join("\n"),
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
