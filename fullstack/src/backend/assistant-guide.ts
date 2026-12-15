import { z } from "zod";
import type { User } from "../lib/types";
import { requestModel } from "./model-service";

const responseSchema = z.object({
  answer: z.string().trim().min(1).max(6000),
  intent: z.string().max(80),
  // Match the threshold on the AE classifier's out-of-scope guard.
  confidence: z.number().min(0.28).max(1),
  in_scope: z.boolean(),
  mode: z.enum(["guard", "rag_fallback", "gemini_rag"]),
  prompt_version: z.string().min(1).max(100),
  sources: z.array(z.object({ id: z.string().min(1).max(128) })).max(1),
});

const guides = [
  {
    intent: "restock_recommendation",
    source: "policy-restock",
    title: "Rekomendasi pengadaan",
    topic:
      /resto(?:k|ck)|pengadaan|pesan ulang|stok minimum|batas minimum|stok pengaman/i,
    question:
      "Bagaimana cara menentukan jumlah restock berdasarkan stok minimum dan permintaan mingguan?",
    answer:
      "Bandingkan stok di rak dengan batas minimum dan perkiraan permintaan. Perhitungkan waktu tunggu pengiriman serta cadangan sebelum menentukan jumlah pesanan.",
  },
  {
    intent: "inventory_stock",
    source: "policy-demand-model",
    title: "Prediksi permintaan",
    topic: /prediksi|permintaan|barang laris|peluang laris/i,
    question: "Apa arti prediksi permintaan mingguan dan peluang barang laris?",
    answer:
      "Prediksi memperkirakan jumlah unit terjual selama satu pekan. Peluang laris menunjukkan kemungkinan barang masuk kelompok terlaris. Pastikan stok fisik sebelum memesan.",
  },
  {
    intent: "inventory_stock",
    source: "policy-data-limitations",
    title: "Stok dan arsip",
    topic: /arsip|stok historis|stok aktual|stok saat ini/i,
    question: "Mengapa stok aktual berbeda dari saldo stok historis?",
    answer:
      "Arsip penjualan digunakan untuk melihat tren. Untuk stok terkini, periksa jumlah barang aktif di Stok & Lokasi dan cocokkan dengan stok fisik.",
  },
  {
    intent: "sales_transaction",
    source: "policy-sales-data",
    title: "Riwayat penjualan",
    topic: /riwayat (transaksi|penjualan)|data transaksi/i,
    question: "Apa kegunaan data transaksi penjualan?",
    answer:
      "Riwayat penjualan mencatat barang dan jasa pada nota. Untuk memeriksa sebuah transaksi, buka daftar nota lalu lihat rincian dan status pembayarannya.",
  },
  {
    intent: "finance_summary",
    source: "policy-finance-data",
    title: "Laporan keuangan",
    topic: /ringkasan keuangan|laporan keuangan|laba bersih/i,
    question: "Apa batasan ringkasan keuangan bengkel?",
    answer:
      "Arus kas menunjukkan uang masuk dan keluar. Perhitungan laba bersih memerlukan rincian biaya yang lengkap. Periksa pencatatan di Keuangan sebelum mengambil keputusan.",
  },
];

export function guideFor(prompt: string, role: User["role"]) {
  if (
    !/^(?:tolong |bantu )?(?:bagaimana|gimana|apa (?:itu|arti|maksud|fungsi|kegunaan|beda|batasan)|mengapa|kenapa|jelaskan|cara )/i.test(
      prompt.trim(),
    )
  )
    return;
  if (
    /\b(?:sku|kode|berapa|saya|hari ini|pekan ini|minggu ini|nota|lokasi|rak)\b/i.test(
      prompt,
    )
  )
    return;
  return guides.find(
    ({ intent, topic }) =>
      topic.test(prompt) &&
      (intent !== "finance_summary" || role === "OWNER") &&
      (intent !== "sales_transaction" || role !== "MECHANIC"),
  );
}

// The AE reference catalog is synthetic. Send a canonical policy question, never
// raw user text, customer details, or account context. Keep live data local.
export async function answerGuide(guide: (typeof guides)[number]) {
  const local = { mode: "guide", answer: guide.answer };
  if (!process.env.MODEL_SERVICE_URL) return local;
  try {
    const response = await requestModel("/assistant/chat", {
      question: guide.question,
      top_k: 1,
    });
    if (!response.ok) return local;
    const result = responseSchema.parse(await response.json());
    if (
      !result.in_scope ||
      result.mode === "guard" ||
      // The deployed classifier groups weekly demand with procurement.
      // This exception applies only to the exact demand-model document.
      (result.intent !== guide.intent &&
        !(guide.source === "policy-demand-model" &&
          result.intent === "restock_recommendation")) ||
      result.sources[0]?.id !== guide.source ||
      /https?:\/\/|@|(?:Rp|IDR)\s*\d|harga beli|gaji|password|token|api[_ -]?key/i.test(
        result.answer,
      )
    )
      return local;
    return {
      mode: result.mode,
      source: guide.title,
      answer: result.answer
        .replace(/^\s*\*\*Jawaban:\*\*\s*/i, "")
        .replace(/\*\*([^*\n]+)\*\*/g, "$1")
        .replace(/aplikasi\/Firestore/gi, "aplikasi bengkel")
        .replace(/modul Gudang/gi, "Stok & Lokasi")
        .replace(/knowledge base/gi, "panduan bengkel")
        .replace(/\s*\u2014\s*/g, " - "),
    };
  } catch {
    return local;
  }
}
