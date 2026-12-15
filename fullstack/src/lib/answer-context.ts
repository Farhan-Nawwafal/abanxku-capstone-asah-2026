import type { AnswerHistory } from "../backend/assistant-history";
import { localDate } from "./format";

type Entry = Pick<
  AnswerHistory[number],
  "mode" | "period" | "finishedAt" | "topic"
>;

// Group by the time the answer was saved, independently of its report period.
export function answersByDay(rows: AnswerHistory) {
  const days = new Map<string, AnswerHistory>();
  for (const row of rows) {
    const date = localDate(new Date(row.finishedAt));
    const group = days.get(date);
    if (group) group.push(row);
    else days.set(date, [row]);
  }
  return days;
}

// History has no per-SKU input. A newer product timestamp can only show
// that the catalog changed, not that a specific recommendation is wrong.
export function answerContext(
  row: Entry,
  today: string,
  lastCatalogChange: number,
) {
  if (row.period?.source === "historical")
    return {
      review: false,
      message:
        "Arsip sintetis. Nilai mengikuti periode dan status nota pada ringkasan.",
    };
  if (row.period?.source === "live")
    return {
      review: row.period.to >= localDate(new Date(row.finishedAt)),
      message:
        "Hanya nota lunas sampai waktu ringkasan dibuat. Buka Analisis untuk menghitung ulang.",
    };
  if (row.mode === "prediction" || row.topic === "Ringkasan stok") {
    if (lastCatalogChange > Date.parse(row.finishedAt))
      return {
        review: true,
        message:
          "Katalog berubah setelah jawaban ini dibuat. Periksa stok dan harga terbaru sebelum memesan.",
      };
    if (localDate(new Date(row.finishedAt)) < today)
      return {
        review: true,
        message:
          "Jawaban dibuat sebelum hari ini. Minta rekomendasi baru sebelum memesan.",
      };
    return {
      review: false,
      message:
        "Periksa jumlah fisik sebelum memesan. Rekomendasi mengikuti waktu pembuatan.",
    };
  }
  if (row.mode === "adapter")
    return {
      review: localDate(new Date(row.finishedAt)) < today,
      message: "Ringkasan mengikuti pencatatan saat jawaban dibuat.",
    };
  return {
    review: false,
    message: "Panduan umum. Periksa catatan bengkel untuk angka terbaru.",
  };
}
