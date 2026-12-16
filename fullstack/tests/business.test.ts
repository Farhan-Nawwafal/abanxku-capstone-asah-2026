import test from "node:test";
import assert from "node:assert/strict";
import { totals, dailyWage, stockState, csvCell } from "../src/lib/business";
import {
  availableProductCode,
  dateSchema,
  editProductSchema,
  productSchema,
  movementSchema,
  productIdentityKey,
  registerSchema,
} from "../src/lib/schemas";
import { hashPassword, verifyPassword } from "../src/backend/password";
import {
  catalogPriceReview,
  peerMedian,
  PriceReviewRequired,
  receiptPriceReview,
  requirePriceConfirmation,
} from "../src/lib/catalog-price-review";

test("periksa besaran harga memakai data pembanding tersedia tanpa mengubah nominal", () => {
  const item = {
    sku: "QA-HARGA",
    category: "Oli",
    unit: "botol",
    buyPrice: 40000,
    sellPrice: 50000,
  };
  assert.equal(catalogPriceReview(item), undefined);
  const changed = { ...item, sellPrice: 500000 };
  assert.match(
    catalogPriceReview(changed, item)!.messages.join(" "),
    /Rp500\.000.*Rp50\.000/,
  );
  assert.match(catalogPriceReview(changed)!.messages.join(" "), /8 kali/);
  assert.equal(catalogPriceReview(changed, changed), undefined);
  assert.match(
    catalogPriceReview({ ...item, sellPrice: 35000 })!.messages[0],
    /lebih rendah/,
  );
  assert.equal(peerMedian(Array(4).fill(item)), undefined);
  const median = peerMedian([
    ...Array(5).fill(item),
    { ...item, sellPrice: 5000000 },
  ]);
  assert.deepEqual(median, { buyPrice: 40000, sellPrice: 50000 });
  assert.match(
    catalogPriceReview(
      { ...item, buyPrice: 400000, sellPrice: 500000 },
      undefined,
      median,
    )!.messages[0],
    /median kategori Oli per botol/,
  );
  assert.equal(receiptPriceReview(item, 41000), undefined);
  assert.match(
    receiptPriceReview(item, 400000)!.messages[0],
    /Rp400\.000.*Rp40\.000/,
  );
});
test("peringatan satu nol meminta konfirmasi khusus untuk nominal yang diperiksa", () => {
  const item = {
    sku: "QA-NOL",
    category: "Oli",
    unit: "botol",
    buyPrice: 40000,
    sellPrice: 50000,
  };
  const anomaly = catalogPriceReview({ ...item, sellPrice: 500000 }, item)!;
  const newItem = catalogPriceReview({ ...item, buyPrice: 50000, sellPrice: 500000 })!;
  assert.match(newItem.messages[0], /nol berlebih/);
  assert.match(anomaly.messages[0], /Rp500\.000.*Rp50\.000.*nol berlebih/);
  assert.throws(() => requirePriceConfirmation(anomaly), PriceReviewRequired);
  assert.doesNotThrow(() => requirePriceConfirmation(anomaly, anomaly.key));
  const changed = catalogPriceReview({ ...item, sellPrice: 5000 }, item)!;
  assert.match(changed.messages[0], /nol yang terlewat/);
  assert.throws(
    () => requirePriceConfirmation(changed, anomaly.key),
    PriceReviewRequired,
  );
  assert.match(receiptPriceReview(item, 400000)!.messages[0], /nol berlebih/);
  assert.doesNotMatch(receiptPriceReview(item, 320000)!.messages[0], /nol/);
});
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
    if (field === "stock" || field === "minStock") {
      assert.equal(schema.parse("0"), 0);
      assert.equal(schema.parse(12), 12);
    }
  }
  assert.equal(productSchema.shape.stock.safeParse(1_000_001).success, false);
  assert.equal(editProductSchema.shape.stock.parse(1_000_001), 1_000_001);
});
test("harga barang dan penerimaan membatasi rupiah utuh pada kedua ambang", () => {
  for (const schema of [
    productSchema.shape.buyPrice,
    productSchema.shape.sellPrice,
    editProductSchema.shape.buyPrice,
    movementSchema.shape.cost,
  ]) {
    for (const value of [3000, "3000", 35000000, "35000000"])
      assert.equal(schema.parse(value), Number(value));
    for (const value of [
      0,
      2999,
      35000001,
      "35000000.1",
      "3e3",
      "",
      null,
      false,
    ])
      assert.equal(schema.safeParse(value).success, false);
  }
  for (const value of [0, -1, null, "", true, "1.2"])
    assert.equal(movementSchema.shape.quantity.safeParse(value).success, false);
});
test("saran kode melewati semua kode tersimpan, termasuk variasi kode lama", () => {
  assert.equal(availableProductCode([]), "BRG-001");
  assert.equal(
    availableProductCode(["brg- 001", "BRG-003", " BRG-002 ", "BRG-005"]),
    "BRG-004",
  );
});
test("identitas katalog mengabaikan kapital dan variasi spasi serta membedakan rak atau satuan", () => {
  const entry = {
    sku: " ab- 12 ",
    name: "Oli  Matic",
    category: " Oli ",
    location: " rak A ",
    unit: "Botol",
    buyPrice: 3000,
    sellPrice: 3000,
    stock: 0,
    minStock: 0,
  };
  const clean = productSchema.parse(entry);
  const category = "A".repeat(50);
  assert.equal(productSchema.shape.category.parse(" " + category + " "), category);
  assert.equal(productSchema.safeParse({ ...entry, category: category + "B" }).success, false);
  assert.equal(clean.sku, "AB-12");
  assert.equal(clean.name, "Oli Matic");
  assert.equal(
    productIdentityKey(entry),
    productIdentityKey({ ...entry, name: "oli matic", location: "RAK A" }),
  );
  assert.notEqual(
    productIdentityKey(entry),
    productIdentityKey({ ...entry, location: "Rak B" }),
  );
  assert.notEqual(
    productIdentityKey(entry),
    productIdentityKey({ ...entry, unit: "liter" }),
  );
  for (const field of ["name", "category", "location", "unit", "sku"]) {
    assert.equal(
      productSchema.safeParse({ ...entry, [field]: " \t " }).success,
      false,
    );
    assert.equal(
      productSchema.safeParse({ ...entry, [field]: null }).success,
      false,
    );
  }
});
test("label tak terlihat ditolak dan teks salinan tidak menghasilkan identitas ganda", () => {
  for (const schema of [
    productSchema.shape.name,
    productSchema.shape.category,
    productSchema.shape.unit,
    productSchema.shape.location,
    movementSchema.shape.supplier,
  ]) {
    assert.equal(schema.safeParse(" \u200b\u2060\u200f\u0000 ").success, false);
  }
  const item = {
    name: "Oli Matik",
    category: "Oli",
    unit: "pcs",
    location: "Rak A",
  };
  const copy = {
    ...item,
    name: "Ol\u200bi\t \u200f  Matik",
    location: "RAK\u00a0A",
  };
  assert.equal(productSchema.shape.name.parse(copy.name), item.name);
  assert.equal(productIdentityKey(copy), productIdentityKey(item));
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
