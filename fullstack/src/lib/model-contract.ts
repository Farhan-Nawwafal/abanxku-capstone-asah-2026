import { z } from "zod";
export const modelOutputSchema = z
  .object({
    version: z.literal("1"),
    modelVersion: z.string().trim().min(1).max(80),
    answer: z.string().trim().min(1).max(6000),
    findings: z
      .array(
        z
          .object({
            category: z.enum([
              "stok",
              "kasir",
              "montir",
              "keuangan",
              "analisis",
            ]),
            severity: z.enum(["info", "success", "warning", "danger"]),
            title: z.string().trim().min(1).max(120),
            body: z.string().trim().min(1).max(1200),
          })
          .strict(),
      )
      .max(5)
      .default([]),
  })
  .strict();
export type ModelOutput = z.infer<typeof modelOutputSchema>;
export function modelCategories(role: string) {
  return role === "MECHANIC"
    ? ["stok", "montir"]
    : role === "CASHIER"
      ? ["stok", "kasir", "keuangan"]
      : ["stok", "kasir", "montir", "keuangan", "analisis"];
}
export const assistantPrompts = {
  OWNER: [
    "Barang apa yang perlu dipesan kembali?",
    "Ringkas kondisi bengkel",
    "Bagaimana perkembangan penjualan?",
    "Bagaimana menentukan jumlah restok?",
    "Apa arti prediksi permintaan?",
  ],
  CASHIER: [
    "Barang apa yang perlu dipesan kembali?",
    "Bantu cek lokasi sparepart",
    "Ringkas nota dan kas saya hari ini",
    "Apa kegunaan riwayat penjualan?",
  ],
  MECHANIC: [
    "Bantu cek lokasi sparepart",
    "Ringkas pekerjaan saya",
    "Apakah ongkos saya sudah dibayar?",
    "Apa itu stok minimum?",
  ],
};
