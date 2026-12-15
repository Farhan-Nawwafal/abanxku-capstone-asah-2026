import assert from "node:assert/strict";
import { test } from "node:test";
import {
  cashLimit,
  drawerTotal,
  tenderChoices,
  validCash,
} from "../src/lib/cash-tools";

test("nominal tunai menyesuaikan tagihan tanpa mengulang uang pas", () => {
  assert.deepEqual(tenderChoices(47_500), [50_000, 60_000, 100_000]);
  assert.deepEqual(tenderChoices(310_000), [315_000, 320_000, 350_000]);
  assert.deepEqual(tenderChoices(cashLimit - 1), [cashLimit]);
  assert.deepEqual(tenderChoices(cashLimit), []);
  assert.deepEqual(tenderChoices(0), []);
});

test("uang tunai harus berupa rupiah bulat dan dalam batas transaksi", () => {
  for (const amount of [NaN, Infinity, -1, 0.5, cashLimit + 1]) {
    assert.equal(validCash(amount), false);
    assert.deepEqual(tenderChoices(amount), []);
  }
  assert.equal(validCash(cashLimit), true);
  assert.equal(validCash(0), true);
});

test("hitung pecahan membedakan laci kosong dan hitungan yang belum diisi", () => {
  assert.equal(drawerTotal({}), undefined);
  assert.equal(drawerTotal({ 500: "" }), undefined);
  assert.equal(drawerTotal({ 500: "0" }), 0);
  assert.equal(drawerTotal({ 100000: "2", 5000: "03", 100: "6" }), 215_600);
});

test("hitung pecahan menolak isian rusak dan total terlalu besar", () => {
  for (const value of ["-1", "1e4", "1.2", "+1", " ", "9".repeat(50)]) {
    assert.equal(drawerTotal({ 100000: "2", 100: value }), null);
  }
  assert.equal(drawerTotal({ 100000: "10000" }), cashLimit);
  assert.equal(drawerTotal({ 100000: "10000", 100: "1" }), null);
});
