import assert from "node:assert/strict";
import test from "node:test";
import { enterCount, stocktakeSummary } from "../src/lib/stocktake";

const item = {
  id: "a",
  sku: "OLI-001",
  name: "Oli",
  unit: "botol",
  stock: 3,
  location: "Rak A",
  updatedAt: "2026-12-15T10:00:00Z",
};
const other = { ...item, id: "b", sku: "OLI-002", location: "Rak B", stock: 8 };
const exact = { ...item, id: "c", sku: "OLI-003" };
const catalog = [item, other, exact];

test("stok fisik nol tetap dihitung, kolom kosong diabaikan, laporan hanya memuat selisih", () => {
  const start = enterCount(new Map(), item, "0");
  const counts = enterCount(enterCount(start, other, "10"), exact, "3");
  const result = stocktakeSummary(catalog, counts);
  assert.equal(result.counted, 3);
  assert.equal(result.differenceCount, 2);
  assert.match(result.report, /Rak A .*Fisik 0 botol .*Kurang 3 botol/);
  assert.match(result.report, /Rak B .*Lebih 2 botol/);
  assert.doesNotMatch(result.report, /OLI-003/);
  assert.equal(enterCount(start, item, "").size, 0);
  assert.equal(start.size, 1);
  assert.equal(item.stock, 3);
});

test("jumlah fisik tidak valid menahan seluruh laporan sampai diperbaiki", () => {
  const counts = enterCount(new Map(), item, "2");
  for (const bad of [" ", "-1", "1.2", "1,2", "1e4", "2147483648", "dua"]) {
    const result = stocktakeSummary(catalog, enterCount(counts, other, bad));
    assert.deepEqual(result.invalid, ["OLI-002"]);
    assert.equal(result.report, "");
    assert.deepEqual([...result.valid.keys()], ["a"]);
  }
});

test("perubahan stok, versi, unit, lokasi, SKU, dan pengarsipan mewajibkan hitung ulang lintas rak", () => {
  const counts = enterCount(enterCount(new Map(), item, "2"), other, "7");
  for (const change of [
    { stock: 5 },
    { updatedAt: "2026-12-16T11:00:00Z" },
    { unit: "pcs" },
    { location: "Rak C" },
    { sku: "BARU" },
  ]) {
    const moved = { ...other, ...change };
    const result = stocktakeSummary([item, moved], counts);
    assert.deepEqual(result.changed, ["OLI-002"]);
    assert.equal(result.report, "");
    assert.equal(result.counted, 1);
    const fresh = enterCount(counts, moved, "4");
    assert.ok(stocktakeSummary([item, moved], fresh).report);
  }
  assert.equal(stocktakeSummary([item], counts).report, "");
});
