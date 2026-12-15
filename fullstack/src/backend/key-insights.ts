import { AppError } from "../lib/errors";
import { z } from "zod";
import { analytics, type Analytics, type AnalyticsFilters } from "./analytics";
import { requestModel } from "./model-service";
import { saveModelAnswer } from "./assistant-history";

const insightResponse = z.object({
  paragraf: z.string().trim().min(1).max(2000),
  sumber_teks: z.enum(["gemini", "fallback"]),
  peringatan: z.string().max(1000).nullable().optional(),
  model_genai: z.string().max(150).nullable().optional(),
});
export type KeyInsight = (
  | z.infer<typeof insightResponse>
  | { paragraf: null; sumber_teks: "aplikasi"; peringatan: string }
) & { saved?: boolean };

const clip = (s: string) => s.replace(/\s+/g, " ").trim().slice(0, 120);
const nonNegative = (n: number) => (Number.isFinite(n) ? Math.max(0, n) : 0);
const peak = (rows: Array<{ name: string; value: number }>) => {
  const best = rows.reduce((m, r) => (r.value > m.value ? r : m), {
    name: "",
    value: 0,
  });
  return best.value > 0 ? best.name : null;
};

export function toInsightRequest(a: Analytics) {
  return {
    sumber: a.source === "historical" ? "historical" : "live",
    dari: a.from,
    sampai: a.to,
    pendapatan: nonNegative(a.revenue),
    transaksi: a.transactions,
    unit_terjual: nonNegative(a.units),
    profit_kotor: a.grossProfit,
    margin_persen: Math.max(-1000, Math.min(1000, a.margin)),
    rata_rata_nilai_transaksi: nonNegative(a.aov),
    pendapatan_kategori: a.categoryRevenue
      .map((c) => ({ name: clip(c.name), value: nonNegative(c.value) }))
      .filter((c) => c.name)
      .slice(0, 15),
    item_teratas: a.topItems
      .map((i) => ({ name: clip(i.name), units: nonNegative(i.units) }))
      .filter((i) => i.name)
      .slice(0, 10),
    hari_tersibuk: peak(a.weekdays),
    jam_tersibuk: peak(a.hours),
    pasangan_teratas: a.topPairs
      .map((p) => ({ a: clip(p.a.name), b: clip(p.b.name), count: p.count }))
      .filter((p) => p.a && p.b)
      .slice(0, 3),
  };
}

export async function keyInsight(
  filters: AnalyticsFilters,
): Promise<KeyInsight> {
  const address = process.env.MODEL_SERVICE_URL;
  if (!address)
    throw new AppError(
      "Layanan AI belum dihubungkan. Ringkasan angka bengkel tetap tersedia.",
      503,
    );
  const body = toInsightRequest(await analytics(filters));
  if (!body.transaksi)
    throw new AppError("Belum ada transaksi untuk dirangkum pada periode ini.");
  try {
    const response = await requestModel("/generate/key-insights", body);
    if (response.status === 404 || response.status === 405)
      return {
        paragraf: null,
        sumber_teks: "aplikasi",
        peringatan:
          "Versi layanan AE ini menyediakan prediksi stok. Paragraf penjualan dihitung dari data pada filter aktif.",
      };
    if (!response.ok)
      throw new Error("Layanan insight belum dapat memproses analisis.");
    const result = insightResponse.parse(await response.json());
    return {
      ...result,
      paragraf: result.paragraf.replace(/Rp\s+(?=\d)/g, "Rp").replace(/\s+/g, " "),
      peringatan: result.peringatan
        ? "Periksa kembali ringkasan dengan angka pada periode yang dipilih."
        : null,
    };
  } catch {
    throw new AppError(
      "Layanan AI belum dapat membuat ringkasan. Coba lagi nanti.",
      503,
    );
  }
}

export async function ownerInsight(userId: string, filters: AnalyticsFilters): Promise<KeyInsight> {
  const result = await keyInsight(filters);
  if (result.sumber_teks === "aplikasi") return result;
  const { source, from, to } = filters;
  const status = source === "live" ? "Lunas" : ({
    lunas: "Lunas", pending: "Menunggu", selesai: "Selesai",
  } as Record<string, string>)[filters.status ?? ""] ?? "Semua status";
  const saved = await saveModelAnswer({ id: userId, role: "OWNER" }, {
    topic: ["Analisis penjualan", status, filters.category || "Semua kategori"].join(" · ").slice(0, 120),
    period: { source, from, to },
    mode: result.sumber_teks,
    answer: result.paragraf,
    modelVersion: result.model_genai,
  });
  return { ...result, saved };
}
