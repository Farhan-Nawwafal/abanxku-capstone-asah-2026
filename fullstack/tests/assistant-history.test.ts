import assert from "node:assert/strict";
import test from "node:test";
import { safeAnswer, saveModelAnswer } from "../src/backend/assistant-history";
import { queuedStockTask } from "../src/backend/stock-model";

test("riwayat menolak data kontak, nomor kendaraan, dan rahasia yang terulang dalam jawaban", () => {
  for (const text of [
    "Hubungi nama@example.test",
    "Nomor 0812-1234-5678",
    "Kontak +62 812 1234 5678",
    "Kendaraan B 1234 XYZ",
    "Buka https://example.test",
    "Authorization: Bearer example",
    "Kata sandi awal",
    "api_key=test",
    "DATABASE_URL=example",
    "stok\0rusak",
  ])
    assert.equal(safeAnswer(text), false);
  assert.ok(
    safeAnswer("Periksa stok BRG-001 di 2 rak. Nilai penjualan Rp10.500.000."),
  );
});

test("hasil kosong, terlalu panjang, atau informasi pribadi ditolak sebelum permintaan ke basis data", async () => {
  const actor = { id: "uji", role: "OWNER" } as const;
  const input = {
    mode: "gemini",
    answer: "Ringkasan stok.",
    topic: "Stok",
  } as const;
  for (const change of [
    { answer: "  " },
    { answer: "x".repeat(6001) },
    { answer: "081234567890" },
    { topic: "email@example.test" },
    { period: { from: "kemarin", to: "hari ini", source: "live" } },
  ])
    assert.equal(await saveModelAnswer(actor, { ...input, ...change }), false);
});

test("antrean stok menyimpan tugas baku dan periode tanpa menyalin pertanyaan", async () => {
  assert.deepEqual(
    await queuedStockTask("Barang apa yang perlu dipesan kembali?"),
    {
      prompt: "Rekomendasi pengadaan pekan ini",
    },
  );
  assert.deepEqual(
    await queuedStockTask(
      "Prediksi permintaan pekan depan untuk uji@example.test",
    ),
    {
      prompt: "Prediksi permintaan pekan depan",
    },
  );
  assert.deepEqual(await queuedStockTask("Ringkas stok pekan lalu."), {
    prompt: "Ringkas stok pekan lalu",
  });
});
