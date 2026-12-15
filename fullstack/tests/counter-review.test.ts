import assert from "node:assert/strict";
import test from "node:test";
import {
  compareAssignments,
  repeatItems,
  settlementDelta,
} from "../src/lib/counter-review";

test("urutan penugasan memprioritaskan ketersediaan lalu jumlah pekerjaan dan tahap akhir", () => {
  const staff = [
    { name: "Ali", workload: { waiting: 0, working: 1, finishing: 0 } },
    { name: "Eka", workload: { waiting: 0, working: 0, finishing: 1 } },
    { name: "Dani", workload: { waiting: 1, working: 0, finishing: 1 } },
    { name: "Ina", workload: { waiting: 0, working: 0, finishing: 0 } },
  ];
  assert.deepEqual(
    staff.sort(compareAssignments).map((m) => m.name),
    ["Ina", "Eka", "Ali", "Dani"],
  );
});

test("beli ulang mengikuti ID dan harga katalog terbaru tanpa menyalin jasa atau menggandakan produk", () => {
  const current = { stock: 2, sellPrice: 65_000 };
  const oldItem = {
    kind: "product",
    productId: "A",
    name: "Oli",
    price: 50_000,
  };
  const items = repeatItems(
    [
      oldItem,
      oldItem,
      { kind: "service", productId: null, name: "Ganti oli" },
      { kind: "product", productId: "B", name: "Oli" },
    ],
    new Map([["A", current]]),
  );
  assert.deepEqual(items, [
    ["A", { name: "Oli", item: current }],
    ["B", { name: "Oli", item: undefined }],
  ]);
});

test("pencocokan bank membedakan belum diisi, nol, kurang, sesuai dan lebih", () => {
  for (const value of [
    "",
    "-1",
    "1.000",
    "1e4",
    "  ",
    "1,2",
    "9007199254740992",
  ]) {
    assert.equal(settlementDelta(100, value), null);
  }
  assert.equal(settlementDelta(100, "0"), -100);
  assert.equal(settlementDelta(100, "99"), -1);
  assert.equal(settlementDelta(100, "100"), 0);
  assert.equal(settlementDelta(100, "101"), 1);
  assert.equal(settlementDelta(2_000_000_000, "2000000000"), 0);
});
