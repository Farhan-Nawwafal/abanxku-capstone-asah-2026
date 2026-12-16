import assert from "node:assert/strict";
import { test } from "node:test";
import {
  outflowReview,
  partPickList,
  restockEstimate,
  serviceReview,
} from "../src/lib/workday";
import { serviceMatch } from "../src/lib/workshop-handoff";

test("belanja mengikuti batas minimum + 1 dan memisahkan biaya barang habis", () => {
  assert.deepEqual(
    restockEstimate([
      { stock: 0, minStock: 3, buyPrice: 5000 },
      { stock: 2, minStock: 2, buyPrice: 4000 },
      { stock: 5, minStock: 4, buyPrice: 3000 },
    ]),
    { total: 24000, empty: 20000 },
  );
  for (const buyPrice of [0, NaN, Number.MAX_SAFE_INTEGER]) {
    assert.equal(restockEstimate([{ stock: 0, minStock: 3, buyPrice }]), null);
  }
  assert.equal(
    restockEstimate([{ stock: -1, minStock: 3, buyPrice: 5000 }]),
    null,
  );
});

const stock = {
  sku: "OLI",
  name: "Oli",
  unit: "botol",
  stock: 4,
  minStock: 2,
  location: "Rak 10",
  buyPrice: 70000,
};
const products = new Map([
  ["oil", stock],
  [
    "plug",
    { ...stock, sku: "BS", name: "Busi", unit: "pcs", location: "Rak 2" },
  ],
]);
const oil = { kind: "product", productId: "oil", quantity: 2 } as const;

test("ambil barang sekali per kode, urut rak, tanpa harga atau jasa", () => {
  const service = { kind: "service", quantity: 1, name: "Servis" } as const;
  assert.deepEqual(
    partPickList([oil, { ...oil, productId: "plug" }, oil, service], products),
    {
      racks: 2,
      products: 2,
      text: "Rak 2\n• BS · Busi — 2 pcs\n\nRak 10\n• OLI · Oli — 4 botol",
    },
  );
  assert.equal(partPickList([service], products), null);
});

test("jangan keluarkan daftar pengambilan sebagian jika barang tidak tersedia", () => {
  assert.equal(partPickList([oil, oil, oil], products), null);
  assert.equal(
    partPickList([oil, { ...oil, productId: "gone" }], products),
    null,
  );
  assert.equal(partPickList([{ ...oil, quantity: -1 }], products), null);
});

test("peringatan jasa berulang mempertimbangkan montir dan baris yang diedit", () => {
  const task = { kind: "service", mechanicId: "a", name: "Setel rem" } as const;
  const cart = [
    task,
    { ...task, mechanicId: "b" },
    { ...task, name: "Ganti oli" },
  ];
  assert.deepEqual(
    serviceReview(cart, { ...task, name: " SETEL  rem " }, null),
    {
      assigned: 2,
      repeated: true,
    },
  );
  assert.deepEqual(serviceReview(cart, task, 0), {
    assigned: 1,
    repeated: false,
  });
});

test("antrean belum selesai tetap mengikuti filter nomor kendaraan", () => {
  const matches = serviceMatch("D123", "unfinished");
  const job = { name: "Servis", sale: { number: "N-1", plate: "D 123" } };
  for (const progress of [null, "PENDING", "IN_PROGRESS", "FINISHING"] as const)
    assert.ok(matches({ ...job, progress }));
  assert.ok(!matches({ ...job, progress: "DONE" }));
  assert.ok(
    !matches({ ...job, sale: { ...job.sale, plate: "B" }, progress: null }),
  );
});

test("rekap memilih selisih keluar terbesar, terbaru jika nilainya sama", () => {
  assert.deepEqual(
    outflowReview([
      ["2026-01", { income: 20000, expense: 50000 }],
      ["2026-02", { income: 70000, expense: 70000 }],
      ["2026-03", { income: 40000, expense: 70000 }],
      ["2026-04", { income: 10000, expense: 11000 }],
    ]),
    { count: 3, date: "2026-03", peak: 30000 },
  );
  assert.equal(
    outflowReview([["2026", { income: 35000, expense: 30000 }]]),
    null,
  );
  assert.equal(outflowReview([]), null);
});
