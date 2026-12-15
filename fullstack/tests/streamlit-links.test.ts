import assert from "node:assert/strict";
import test from "node:test";
import { analysisFromReport, archiveOverlap, streamlitReportUrl } from "../src/lib/streamlit";

const address = "https://dashboard.example.org/?tema=dark&embed=true&embed_options=show_toolbar&laporan=Arsip+penjualan";
const selected = {
  tab: "performance", source: "live", from: "2026-11-30", to: "2026-12-10",
  category: "Oli & Pelumas", status: "all",
};

test("filter arsip dapat kembali ke Analisis, termasuk satu hari dan pilihan ulang semua status", () => {
  const query = new URLSearchParams("laporan=Arsip+penjualan&archive_period=2025-12-31&archive_period=2025-12-31&kategori=Oli&status=Menunggu");
  const next = analysisFromReport(query, selected);
  assert.deepEqual(next, {
    ...selected, source: "historical", from: "2025-12-31", to: "2025-12-31", category: "Oli", status: "pending",
  });
  assert.deepEqual(analysisFromReport(new URL(streamlitReportUrl(address, next, true)).searchParams, next), next);
  query.set("status", "Semua status");
  query.set("kategori", "Semua kategori");
  assert.deepEqual(analysisFromReport(query, next), { ...next, category: "", status: "all" });
  const live = new URLSearchParams("laporan=Kinerja+penjualan&sales_period=2026-01-01&sales_period=2026-01-02");
  assert.deepEqual(analysisFromReport(live, next), {
    ...selected, from: "2026-01-01", to: "2026-01-02", category: "", status: "all",
  });
});

test("tanggal tidak lengkap dan laporan khusus Streamlit tidak mengubah filter web", () => {
  for (const invalid of [
    "laporan=Arsip+penjualan&archive_period=2025-12-31",
    "laporan=Arsip+penjualan&archive_period=2025-02-29&archive_period=2025-03-01",
    "laporan=Arsip+penjualan&archive_period=2025-12-31&archive_period=2025-01-01",
    "laporan=Arsip+dan+penjualan+baru&combined_period=2024-01-01&combined_period=2026-03-31",
    "laporan=Persediaan+saat+ini",
  ]) assert.equal(analysisFromReport(new URLSearchParams(invalid), selected), undefined);
  assert.deepEqual(archiveOverlap("2025-12-20", "2026-01-31"), { from: "2025-12-20", to: "2025-12-31" });
  assert.equal(archiveOverlap("2026-01-01", "2026-01-31"), undefined);
});

test("periode penjualan sama di panel dan di tab mandiri", () => {
  const query = new URL(streamlitReportUrl(address, selected)).searchParams;
  assert.equal(query.get("laporan"), "Kinerja penjualan");
  assert.deepEqual(query.getAll("sales_period"), ["2026-11-30", "2026-12-10"]);
  assert.equal(query.has("kategori"), false);
  assert.equal(query.get("tema"), "dark");
  assert.equal(query.has("embed"), false);
  assert.equal(query.has("embed_options"), false);
  const panel = new URL(streamlitReportUrl(address, selected, true)).searchParams;
  assert.deepEqual(panel.getAll("embed"), ["true"]);
  assert.deepEqual(panel.getAll("embed_options"), ["show_toolbar"]);
  panel.delete("embed");
  panel.delete("embed_options");
  assert.deepEqual([...panel], [...query]);
});

test("arsip dan persediaan membawa filter sesuai jenis laporan", () => {
  const archive = new URL(streamlitReportUrl(address, {
    ...selected, source: "historical", status: "pending", from: "2024-01-01", to: "2024-01-01",
  }, true)).searchParams;
  assert.equal(archive.get("laporan"), "Arsip penjualan");
  assert.deepEqual(archive.getAll("archive_period"), ["2024-01-01", "2024-01-01"]);
  assert.equal(archive.get("status"), "Menunggu");
  assert.equal(archive.get("kategori"), "Oli & Pelumas");
  assert.equal(archive.get("embed"), "true");
  const stock = new URL(streamlitReportUrl(address, { ...selected, tab: "restock" }, true)).searchParams;
  assert.equal(stock.get("laporan"), "Persediaan saat ini");
  assert.equal(stock.get("embed"), "true");
  assert.equal(stock.get("embed_options"), "show_toolbar");
  assert.equal(stock.has("sales_period"), false);
  assert.equal(stock.has("kategori"), false);
  const standaloneStock = new URL(streamlitReportUrl(address, {
    ...selected, tab: "restock",
  })).searchParams;
  assert.deepEqual([...standaloneStock], [
    ["tema", "dark"],
    ["laporan", "Persediaan saat ini"],
  ]);
});
