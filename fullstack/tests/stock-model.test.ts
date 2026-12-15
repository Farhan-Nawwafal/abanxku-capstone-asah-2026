import { strict as assert } from "node:assert";
import { test } from "node:test";
import {
  salesFeatures,
  targetWeek,
  supportsStockQuestion,
} from "../src/backend/stock-model";
import { modelOrigin } from "../src/backend/model-service";

test("pekan target memakai Senin dan delapan pekan lengkap dari yang terlama", () => {
  assert.equal(targetWeek("2026-12-06"), "2026-11-30");
  assert.equal(targetWeek("2026-12-31", 1), "2027-01-04");
  assert.equal(targetWeek("2026-01-05", -1), "2025-12-29");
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

test("worker stok menerima jaringan internal atau HTTPS pada host pilihan operator", () => {
  assert.equal(modelOrigin("http://ae-model:8000"), "http://ae-model:8000");
  assert.throws(() => modelOrigin("https://example.test", ""));
  assert.equal(
    modelOrigin("https://model.example.test/", "model.example.test"),
    "https://model.example.test",
  );
  for (const raw of [
    "http://model.example.test",
    "https://other.example.test",
    "https://model.example.test:8443",
    "https://model.example.test?next=other",
    "https://user@model.example.test",
  ])
    assert.throws(() => modelOrigin(raw, "model.example.test"));
  assert.throws(() => modelOrigin("http://localhost:8000/redirect"));
  assert.equal(supportsStockQuestion("Apa prediksi permintaan?"), true);
  assert.equal(supportsStockQuestion("Di rak mana stok oli?"), false);
  assert.equal(supportsStockQuestion("Berapa ongkos saya?"), false);
});
