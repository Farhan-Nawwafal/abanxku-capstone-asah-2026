import { strict as assert } from "node:assert";
import { test } from "node:test";
import {
  modelOrigin,
  salesFeatures,
  targetWeek,
  supportsStockQuestion,
} from "../src/backend/stock-model";

test("pekan target memakai Senin dan delapan pekan lengkap dari yang terlama", () => {
  assert.equal(targetWeek("2026-12-06"), "2026-11-30");
  const result = salesFeatures(
    [
      { productId: "p", week: "2026-09-28", units: 3 },
      { productId: "p", week: "2026-10-05", units: 2 },
      { productId: "p", week: "2026-11-23", units: 4 },
      { productId: "p", week: "2026-11-30", units: 100 },
    ],
    "2026-11-30",
  );
  assert.deepEqual(
    result.penjualan_8_minggu_terakhir,
    [2, 0, 0, 0, 0, 0, 0, 4],
  );
  assert.equal(result.rata_rata_mingguan_historis, 1);
});

test("worker stok hanya menerima tujuan internal dan pertanyaan yang relevan", () => {
  assert.equal(modelOrigin("http://ae-model:8000"), "http://ae-model:8000");
  assert.throws(() => modelOrigin("https://example.test"));
  assert.throws(() => modelOrigin("http://localhost:8000/redirect"));
  assert.equal(supportsStockQuestion("Apa prediksi permintaan?"), true);
  assert.equal(supportsStockQuestion("Di rak mana stok oli?"), false);
  assert.equal(supportsStockQuestion("Berapa ongkos saya?"), false);
});
