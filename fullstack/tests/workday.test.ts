import assert from "node:assert/strict";
import { test } from "node:test";
import {
  cartQuantity,
  customerEstimate,
  ledgerRange,
  outflowReview,
  partPickList,
  paymentSlip,
  payrollNeighbors,
  restockBudget,
  restockEstimate,
  serviceReview,
} from "../src/lib/workday";
import { serviceMatch } from "../src/lib/workshop-handoff";

test("jumlah langsung tidak memotong masukan atau melampaui stok terbaru", () => {
  assert.equal(cartQuantity("25", 25), 25);
  assert.equal(cartQuantity("1000", 2000), 1000);
  assert.equal(cartQuantity("25", 24), null);
  assert.equal(cartQuantity("1", 0), null);
  for (const input of ["", "0", "-1", "1.5", "1e2", "1001", "10000"])
    assert.equal(cartQuantity(input, 2000), null);
});

test("anggaran membedakan kebutuhan barang habis dan keseluruhan belanja", () => {
  const estimate = { total: 24000, empty: 20000 };
  for (const budget of ["", "-1", "1.000", "1.5", "1e3", "9007199254740992"]) {
    assert.equal(restockBudget(estimate, budget), null);
  }
  assert.deepEqual(restockBudget(estimate, "20000"), {
    remaining: -4000,
    coversEmpty: true,
  });
  assert.deepEqual(restockBudget(estimate, "0"), {
    remaining: -24000,
    coversEmpty: false,
  });
  assert.deepEqual(restockBudget(estimate, "24000"), {
    remaining: 0,
    coversEmpty: true,
  });
  assert.deepEqual(restockBudget(estimate, "25000"), {
    remaining: 1000,
    coversEmpty: true,
  });
});

test("estimasi pelanggan memuat subtotal, potongan dan jasa tanpa data internal", () => {
  const product = {
    kind: "product",
    productId: "internal",
    name: "Oli",
    quantity: 2,
    price: 70000,
  } as const;
  const service = {
    kind: "service",
    name: "Ganti\noli",
    quantity: 1,
    price: 20000,
    wage: 12000,
    mechanicId: "montir",
  } as const;
  const estimate = customerEstimate(
    [product, service],
    5000,
    "Bengkel",
    "2026-03-01",
  );
  assert.ok(estimate);
  assert.match(estimate, /Oli · 2 × Rp70\.000 = Rp140\.000/);
  assert.match(estimate, /Jasa · Ganti oli/);
  assert.match(
    estimate,
    /Subtotal Rp160\.000\nDiskon Rp5\.000\nTotal estimasi Rp155\.000/,
  );
  assert.doesNotMatch(estimate, /internal|12\.000|montir|lunas/i);
  assert.equal(customerEstimate([], 0, "Bengkel", "2026-03-01"), null);
  assert.throws(() =>
    customerEstimate([product], 150000, "Bengkel", "2026-03-01"),
  );
});

test("buku kas hanya menelusuri bagian periode yang tercakup filter", () => {
  const from = "2024-02-12";
  const to = "2024-03-05";
  assert.deepEqual(ledgerRange("2024", from, to), { from, to });
  assert.deepEqual(ledgerRange("2024-02", from, to), {
    from,
    to: "2024-02-29",
  });
  assert.deepEqual(ledgerRange("2024-03", from, to), {
    from: "2024-03-01",
    to,
  });
  assert.deepEqual(ledgerRange(from, from, to), { from, to: from });
  assert.equal(ledgerRange("2024-02-30", from, to), null);
  assert.equal(ledgerRange("2024-01", from, to), null);
  assert.equal(ledgerRange("2024", to, from), null);
});

test("navigasi ongkos melintasi akhir Februari dan membatasi periode mendatang", () => {
  assert.deepEqual(
    payrollNeighbors({ from: "2024-03-01", to: "2024-03-31" }, "2024-04-01"),
    { previous: "2024-02-29", next: "2024-04-01" },
  );
  assert.deepEqual(
    payrollNeighbors({ from: "2024-01-01", to: "2024-01-07" }, "2024-01-04"),
    { previous: "2023-12-31", next: null },
  );
});

test("slip memakai nilai pembayaran tersimpan dan tanggal bayar WIB", () => {
  const payment = {
    mechanic: { name: "Ari" },
    cycle: "DAILY" as const,
    periodStart: "2026-01-10",
    date: "2026-01-10",
    createdAt: "2026-01-10T17:30:00.000Z",
    earned: 15000,
    minimum: 35000,
    bonus: 5000,
    total: 40000,
  };
  const slip = paymentSlip(payment);
  assert.match(slip, /Ari/);
  assert.match(slip, /Penyesuaian minimum Rp20\.000/);
  assert.match(slip, /Bonus Rp5\.000/);
  assert.match(slip, /Total dibayar Rp40\.000 · 11 Jan 2026/);
  assert.match(
    paymentSlip({ ...payment, earned: 40000, total: 45000 }),
    /Penyesuaian minimum Rp0/,
  );
});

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
