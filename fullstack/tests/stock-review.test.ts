import assert from "node:assert/strict";
import test from "node:test";
import { otherRackItems } from "../src/lib/stock-locations";
import { priceCorrections } from "../src/lib/stock-price-corrections";

test("koreksi satu nol pada barang baru hanya ditawarkan sebagai perubahan draf", () => {
  const draft = Object.freeze({ buyPrice: 40_000, sellPrice: 500_000 });
  assert.deepEqual(priceCorrections(draft), [
    { field: "sellPrice", amount: 50_000 },
  ]);
  assert.equal(draft.sellPrice, 500_000);
  for (const sellPrice of [50_000, 390_000, 500_001, 810_000, 35_000_001])
    assert.deepEqual(priceCorrections({ ...draft, sellPrice }), []);
});

test("harga tersimpan diutamakan dan koreksi hanya menyentuh kolom yang salah skala", () => {
  const stored = { buyPrice: 40_000, sellPrice: 50_000 };
  assert.deepEqual(
    priceCorrections({ buyPrice: 400_000, sellPrice: 5_000 }, stored),
    [
      { field: "buyPrice", amount: 40_000 },
      { field: "sellPrice", amount: 50_000 },
    ],
  );
  assert.deepEqual(
    priceCorrections({ buyPrice: 40_000, sellPrice: 500_000 }, stored),
    [{ field: "sellPrice", amount: 50_000 }],
  );
  const expensive = { buyPrice: 40_000, sellPrice: 500_000 };
  assert.deepEqual(priceCorrections(expensive, expensive), []);
  assert.deepEqual(priceCorrections(stored, { ...stored, buyPrice: 4001 }), []);
  assert.deepEqual(
    priceCorrections(
      { buyPrice: 20_000, sellPrice: 3_600_000 },
      { buyPrice: 2_000, sellPrice: 36_000_000 },
    ),
    [],
  );
});

test("pencocokan lintas rak menjaga tipe, kategori, satuan dan mengabaikan barang yang diedit", () => {
  const base = {
    name: "Oli Sintetik",
    unit: "botol",
    category: "Pelumas",
    id: "A",
    stock: 0,
    location: "Rak 1",
  };
  const catalog = [
    base,
    { ...base, id: "B", location: " RAK  1 " },
    { ...base, id: "C", location: "Rak 2", name: "Oli Mineral" },
    { ...base, id: "D", location: "Rak 2", unit: "liter" },
    { ...base, id: "E", location: "Rak 2", category: "Lainnya" },
    { ...base, id: "F", location: "Rak 10" },
    { ...base, id: "G", location: "Rak 2", name: "OLI\u200b   sintetik" },
    { ...base, id: "H", location: "Rak 9", stock: 4 },
    { ...base, id: "I", location: "Rak 3", stock: 12 },
  ];
  const before = structuredClone(catalog);
  assert.deepEqual(
    otherRackItems(catalog, base, "I").map((item) => item.id),
    ["H", "G", "F"],
  );
  assert.deepEqual(catalog, before);
  assert.deepEqual(otherRackItems([], base), []);
});
