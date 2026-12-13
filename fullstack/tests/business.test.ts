import test from "node:test";
import assert from "node:assert/strict";
import { totals, dailyWage, stockState, csvCell } from "../src/lib/business";
import {
  dateSchema,
  editProductSchema,
  productSchema,
  registerSchema,
} from "../src/lib/schemas";
import { hashPassword, verifyPassword } from "../src/backend/password";
test("nota menghitung banyak barang, jasa, dan diskon", () => {
  assert.deepEqual(
    totals(
      [
        { quantity: 2, price: 71000 },
        { quantity: 1, price: 50000 },
      ],
      10000,
    ),
    { subtotal: 192000, discount: 10000, total: 182000 },
  );
});
test("diskon berlebih dan total tidak aman ditolak", () => {
  assert.throws(() => totals([{ quantity: 1, price: 1000 }], 1001));
  assert.throws(() => totals([{ quantity: 1000, price: 1000000000 }], 0));
});
test("minimum hari sepi dan bonus tidak dihitung dua kali", () => {
  assert.equal(dailyWage(0, 35000, 0).total, 35000);
  assert.equal(dailyWage(25000, 35000, 10000).total, 45000);
  assert.equal(dailyWage(60000, 35000, 5000).total, 65000);
});
test("klasifikasi stok mencakup nol dan tepat batas minimum", () => {
  assert.equal(stockState(0, 5), "Habis");
  assert.equal(stockState(5, 5), "Menipis");
  assert.equal(stockState(6, 5), "Aman");
});
test("harga dan jumlah barang memerlukan bilangan bulat nonnegatif", () => {
  for (const field of ["buyPrice", "sellPrice", "stock", "minStock"] as const) {
    const schema = productSchema.shape[field];
    for (const invalid of [
      -1,
      "-1",
      0.5,
      "0.5",
      "",
      " ",
      null,
      false,
      [],
      undefined,
    ])
      assert.equal(schema.safeParse(invalid).success, false, field);
    assert.equal(schema.parse("0"), 0);
    assert.equal(schema.parse(12), 12);
  }
  assert.equal(productSchema.shape.stock.safeParse(1_000_001).success, false);
  assert.equal(editProductSchema.shape.stock.parse(1_000_001), 1_000_001);
});
test("CSV melindungi formula injection dan kutipan", () => {
  assert.equal(csvCell("=SUM(1,1)"), '"\'=SUM(1,1)"');
  assert.equal(csvCell('a"b'), '"a""b"');
});
test("tanggal kalender invalid ditolak", () => {
  assert.equal(dateSchema.safeParse("2025-02-29").success, false);
  assert.equal(dateSchema.safeParse("2024-02-29").success, true);
});
test("register tidak dapat meminta role pemilik", () => {
  assert.equal(
    registerSchema.safeParse({
      name: "Pengguna",
      email: "test@example.com",
      password: "strong password example",
      role: "OWNER",
    }).success,
    false,
  );
});
test("hash kata sandi disalt dan verifikasi konstan", async () => {
  const a = await hashPassword("a private passphrase");
  const b = await hashPassword("a private passphrase");
  assert.notEqual(a, b);
  assert.equal(await verifyPassword("a private passphrase", a), true);
  assert.equal(await verifyPassword("wrong passphrase", a), false);
});
