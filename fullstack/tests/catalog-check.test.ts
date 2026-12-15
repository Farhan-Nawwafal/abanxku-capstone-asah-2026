import assert from "node:assert/strict";
import test from "node:test";
import { matchesCatalogCheck, shoppingList } from "../src/lib/catalog-check";
import { answerContext, answersByDay } from "../src/lib/answer-context";
import { searchAnswers } from "../src/lib/answer-search";
import { productSchema } from "../src/lib/schemas";

const item = {
  sku: "OLI-01",
  name: "Oli",
  category: "Pelumas",
  unit: "botol",
  location: "Rak 10",
  buyPrice: 30_000,
  sellPrice: 45_000,
  stock: 2,
  minStock: 2,
};
test("pemeriksaan katalog memisahkan margin nol, rugi, dan harga jual tinggi", () => {
  assert.equal(matchesCatalogCheck(item, "below"), false);
  assert.equal(
    matchesCatalogCheck({ ...item, sellPrice: 3000 }, "below"),
    true,
  );
  assert.equal(
    matchesCatalogCheck({ ...item, sellPrice: item.buyPrice }, "equal"),
    true,
  );
  assert.equal(
    matchesCatalogCheck({ ...item, sellPrice: 239999 }, "multiple"),
    false,
  );
  assert.equal(
    matchesCatalogCheck({ ...item, sellPrice: 240000 }, "multiple"),
    true,
  );
  assert.equal(
    matchesCatalogCheck({ ...item, sellPrice: 3000 }, "multiple"),
    false,
  );
  assert.equal(matchesCatalogCheck(item, "restock"), true);
});

test("daftar belanja mengikuti lokasi dan satuan, mendahulukan stok habis tanpa memuat harga", () => {
  const plan = shoppingList([
    item,
    { ...item, sku: "OLI-02", location: "Rak 2", unit: "dus", stock: 1 },
    { ...item, sku: "OLI-03", stock: 0, minStock: 0 },
    { ...item, sku: "OLI-04", stock: 3 },
  ]);
  assert.equal(plan.racks, 2);
  assert.equal(plan.empty, 1);
  assert.match(plan.text, /^Rak 2\n.*Tambah 2 dus/);
  assert.ok(plan.text.indexOf("OLI-03") < plan.text.indexOf("OLI-01"));
  assert.match(plan.text, /OLI-03 .*Tambah 1 botol/);
  assert.doesNotMatch(plan.text, /OLI-04|30000|45000|Rp/);
  assert.equal(shoppingList([]).text, "");
});

test("nama dan lokasi yang tersisa hanya karakter tersembunyi ditolak sebelum penyimpanan", () => {
  for (const key of ["location", "unit", "category", "name", "sku"])
    assert.equal(
      productSchema.safeParse({ ...item, [key]: " \u200b\u200d\t " }).success,
      false,
    );
});

const stock = {
  mode: "prediction",
  topic: "Prediksi dan pengadaan stok",
  finishedAt: "2026-12-15T18:00:00Z",
} as const;

test("filter tanggal pembuatan WIB memisahkan periode laporan dan mempertahankan urutan riwayat", () => {
  const latest = { ...stock, id: "1", answer: "Pesan oli" };
  const report = {
    id: "2",
    mode: "gemini",
    topic: "Analisis penjualan",
    answer: "Penjualan oli",
    period: { source: "historical", from: "2024-01-01", to: "2024-01-31" },
    finishedAt: "2026-12-15T17:00:00Z",
  } as const;
  const prior = { ...latest, id: "3", finishedAt: "2026-12-15T16:59:59Z" };
  const days = answersByDay([latest, report, prior]);
  assert.deepEqual([...days.keys()], ["2026-12-16", "2026-12-15"]);
  const today = days.get("2026-12-16")!;
  assert.deepEqual(today, [latest, report]);
  assert.deepEqual(days.get("2026-12-15"), [prior]);
  assert.deepEqual(searchAnswers(today, "oli", "prediction"), [latest]);
  assert.deepEqual(searchAnswers(today, "Januari 2024", "gemini"), [report]);
});

test("riwayat prediksi mengikuti pergantian tanggal WIB dan pembaruan katalog", () => {
  const time = Date.parse(stock.finishedAt);
  assert.equal(answerContext(stock, "2026-12-16", time).review, false);
  assert.equal(answerContext(stock, "2026-12-17", time).review, true);
  assert.equal(answerContext(stock, "2026-12-16", time + 1).review, true);
  assert.equal(
    answerContext(
      { ...stock, mode: "gemini_rag", topic: "Panduan" },
      "2026-12-17",
      time + 1,
    ).review,
    false,
  );
});

test("riwayat arsip tetap terpisah dari periode operasional yang belum selesai", () => {
  const entry = {
    mode: "gemini",
    topic: "Analisis",
    finishedAt: stock.finishedAt,
  } as const;
  const dates = { from: "2026-12-12", to: "2026-12-16" };
  const live = answerContext(
    { ...entry, period: { ...dates, source: "live" } },
    "2026-12-17",
    0,
  );
  assert.equal(live.review, true);
  const archive = answerContext(
    { ...entry, period: { ...dates, source: "historical" } },
    "2026-12-17",
    0,
  );
  assert.equal(archive.review, false);
  assert.match(archive.message, /Arsip sintetis/);
});
