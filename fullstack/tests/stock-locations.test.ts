import assert from "node:assert/strict";
import test from "node:test";
import {
  catalogMatch,
  countSheet,
  groupRacks,
  productSuggestions,
} from "../src/lib/stock-locations";

const stock = [
  {
    sku: "BRG-10",
    name: "Oli sintetik",
    location: "Rak 10",
    stock: 11,
    minStock: 5,
    unit: "botol",
  },
  {
    sku: "BRG-2",
    name: "Oli mesin",
    location: "Rak 2",
    stock: 1,
    minStock: 1,
    unit: "liter",
  },
  {
    sku: "BRG-3",
    name: "Kabel gas",
    location: "Rak 2",
    stock: 0,
    minStock: 0,
    unit: "pcs",
  },
];

test("peta rak mengikuti katalog dan filter stok, termasuk nol dan tepat batas minimum", () => {
  assert.deepEqual(groupRacks([], "", "all"), []);
  const all = groupRacks(stock, "", "all");
  assert.deepEqual(
    all.map(({ location }) => location),
    ["Rak 2", "Rak 10"],
  );
  assert.equal(all[0].attention, 2);
  const low = groupRacks(stock, "", "attention");
  assert.deepEqual(low[0].items, stock.slice(1));
  assert.equal(low.length, 1);
  assert.deepEqual(groupRacks(stock, "rak 2", "empty")[0].items, [stock[2]]);
  assert.deepEqual(groupRacks(stock, "oli", "empty"), []);
});

test("pencarian menggabungkan nama, SKU, dan lokasi tanpa membedakan urutan atau kapitalisasi", () => {
  assert.deepEqual(stock.filter(catalogMatch(" 2   oli  RAK")), [stock[1]]);
  assert.deepEqual(stock.filter(catalogMatch("brg-3 gas")), [stock[2]]);
  assert.deepEqual(stock.filter(catalogMatch("  ")), stock);
  assert.deepEqual(stock.filter(catalogMatch("oli kabel")), []);
});

test("daftar cek mencakup lebih dari 20 baris terpilih tanpa menyalin harga beli", () => {
  const rows = Array.from({ length: 22 }, (_, index) => ({
    ...stock[0],
    sku: `BRG-${index}`,
    buyPrice: 150000,
  }));
  const copy = countSheet(groupRacks(rows, "", "all")[0].items);
  assert.equal(copy.split("\n").length, 22);
  assert.match(
    copy,
    /BRG-21 · Oli sintetik · Rak 10.*Tercatat 11 botol.*Fisik ____/,
  );
  assert.doesNotMatch(copy, /150000|buyPrice/);
});

test("asisten mengutamakan SKU persis di atas empat saran nama yang serupa", () => {
  const items = Array.from({ length: 7 }, (_, index) => ({
    name: "Oli",
    sku: `OL-${index}`,
  }));
  const exact = { sku: "OL", name: "Oli mesin" };
  assert.deepEqual(productSuggestions(items, "o"), []);
  assert.equal(productSuggestions(items, " OLi ").length, 4);
  assert.deepEqual(productSuggestions([...items, exact], "ol"), [exact]);
  assert.deepEqual(productSuggestions(items, "Berapa sisa stok?"), []);
});
