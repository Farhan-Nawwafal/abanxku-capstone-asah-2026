import assert from "node:assert/strict";
import { test } from "node:test";
import {
  hasUnfinishedService,
  matchesWorkload,
  largestDifference,
  rackRestock,
  recentPaidInvoice,
  recentUnpaidInvoices,
  reviewCloses,
  serviceMatch,
} from "../src/lib/workshop-handoff";

test("montir tersedia hanya jika tidak ada antrean atau pekerjaan aktif", () => {
  const idle = { waiting: 0, working: 0, finishing: 0 };
  assert.ok(matchesWorkload(idle, "available"));
  for (const key of Object.keys(idle)) {
    assert.equal(matchesWorkload(idle, key), false);
    const busy = { ...idle, [key]: 1 };
    assert.equal(matchesWorkload(busy, "available"), false);
    assert.ok(matchesWorkload(busy, key));
  }
  const mixed = { waiting: 2, working: 1, finishing: 3 };
  assert.ok(matchesWorkload(mixed, "waiting"));
  assert.ok(matchesWorkload(mixed, "finishing"));
});

test("peringatan kendaraan hanya mengambil nota belum lunas dari nomor lengkap", () => {
  const records = [
    { status: "VOID", plate: "D-123-A" },
    { status: "PAID", plate: "D123A" },
    { status: "COMPLETED", plate: "D 123 A" },
    { status: "DRAFT", plate: "D 123 AB" },
    { status: "DRAFT", plate: "" },
  ] as const;
  assert.deepEqual(recentUnpaidInvoices(records, "d-123-a"), [records[2]]);
  assert.deepEqual(recentUnpaidInvoices(records, "D.123 AB"), [records[3]]);
  for (const value of ["D 12", "D 123", "D 123 ABC", " ", "-", ""]) {
    assert.deepEqual(recentUnpaidInvoices(records, value), []);
  }
  assert.deepEqual(recentUnpaidInvoices(records.slice(0, 2), "D123A"), []);
  assert.equal(recentPaidInvoice(records, "D-123-A"), records[1]);
  assert.equal(recentPaidInvoice(records, "D-123-AB"), undefined);
  assert.equal(recentPaidInvoice(records, ""), undefined);
});

test("kasir dapat memeriksa semua nota belum lunas dengan pelat yang sama dalam urutan daftar", () => {
  const records = [
    { id: 1, status: "PAID", plate: "D.123.A" },
    { id: 2, status: "DRAFT", plate: "D 123 A" },
    { id: 3, status: "VOID", plate: "D123A" },
    { id: 4, status: "COMPLETED", plate: "D123AB" },
    { id: 5, status: "COMPLETED", plate: "D-123-A" },
    { id: 6, status: "DRAFT", plate: "" },
  ] as const;
  assert.deepEqual(recentUnpaidInvoices(records, "d.123a"), [
    records[1],
    records[4],
  ]);
  assert.deepEqual(recentUnpaidInvoices(records, "D123"), []);
  assert.deepEqual(recentUnpaidInvoices(records, " .-"), []);
});

test("bayar nota lama menunggu semua jasa selesai, barang tidak memerlukan progres", () => {
  const product = { kind: "product", progress: null } as const;
  const done = { kind: "service", progress: "DONE" } as const;
  assert.equal(hasUnfinishedService([product]), false);
  assert.equal(hasUnfinishedService([product, done]), false);
  for (const progress of [
    null,
    "PENDING",
    "IN_PROGRESS",
    "FINISHING",
  ] as const) {
    assert.equal(
      hasUnfinishedService([product, done, { kind: "service", progress }]),
      true,
    );
  }
});

test("penutupan kas yang kurang dan lebih tidak saling meniadakan", () => {
  const short = { difference: -10000 };
  const over = { difference: 10000 };
  const matching = { difference: 0 };
  const closes = [short, over, matching];
  assert.deepEqual(reviewCloses(closes, "unbalanced"), [short, over]);
  assert.deepEqual(reviewCloses(closes, "short"), [short]);
  assert.deepEqual(reviewCloses(closes, "over"), [over]);
  assert.deepEqual(reviewCloses(closes, "all"), [short, over, matching]);
  assert.equal(largestDifference(closes), short);
  assert.equal(largestDifference([matching]), undefined);
  assert.equal(largestDifference(reviewCloses(closes, "over")), over);
  assert.equal(largestDifference([]), undefined);
});

test("pencarian servis menggabungkan nomor kendaraan, nota dan tahap kerja", () => {
  const job = {
    progress: "FINISHING" as const,
    name: "Ganti busi",
    sale: { number: "N-232", plate: "D 1923 AB" },
  };
  assert.ok(serviceMatch("D1923AB busi", "FINISHING")(job));
  assert.ok(serviceMatch("n-23 D 1923", "all")(job));
  assert.equal(serviceMatch("oli", "all")(job), false);
  assert.equal(serviceMatch("", "PENDING")(job), false);
  assert.ok(serviceMatch("", "PENDING")({ ...job, progress: null }));
});

test("daftar restok menghitung tambahan di atas batas minimum per kode dan satuan", () => {
  const item = { location: "Rak B", name: "Oli", unit: "botol", minStock: 5 };
  const list = rackRestock([
    { ...item, sku: "OL-1", stock: 5 },
    { ...item, sku: "OL-2", stock: 1 },
    { ...item, sku: "OL-3", stock: 12 },
    { ...item, sku: "OL-4", stock: 0, minStock: 0, unit: "dus" },
  ]);
  assert.match(list, /OL-1 .*Tambah 1 botol/);
  assert.match(list, /OL-2 .*Tambah 5 botol/);
  assert.doesNotMatch(list, /OL-3/);
  assert.match(list, /OL-4 .*Tambah 1 dus/);
  assert.equal(rackRestock([]), "");
});
