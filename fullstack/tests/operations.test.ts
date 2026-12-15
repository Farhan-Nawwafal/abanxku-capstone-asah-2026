import assert from "node:assert/strict";
import { test } from "node:test";
import {
  movementWindow,
  stockSignal,
  type StockLedger,
} from "../src/lib/operations";

const now = new Date("2026-12-15T11:00:00Z");
const row: StockLedger = {
  id: "test",
  createdAt: new Date("2025-09-27T10:00:00Z"),
  stock: 7,
  sold: 30,
  opening: 1,
  balance: 7,
  lastMove: null,
  needsReview: false,
};

test("perkiraan stok memakai hari pengamatan dan tidak membagi dengan nol", () => {
  assert.equal(stockSignal(row, now).daysLeft, 7);
  assert.equal(stockSignal({ ...row, sold: 0 }, now).daysLeft, null);
  assert.equal(stockSignal({ ...row, stock: 0, balance: 0 }, now).daysLeft, 0);
  assert.equal(
    stockSignal({ ...row, createdAt: now, sold: 2 }, now).daysLeft,
    4,
  );
});

test("stok diam memerlukan 30 hari penuh tanpa penjualan atau mutasi", () => {
  const unsold = { ...row, sold: 0 };
  const lastMove = movementWindow(now);
  assert.equal(stockSignal(unsold, now).idle, true);
  assert.equal(stockSignal({ ...unsold, lastMove }, now).idle, false);
  assert.equal(stockSignal({ ...unsold, createdAt: now }, now).idle, false);
  assert.equal(
    stockSignal({ ...unsold, stock: 0, balance: 0 }, now).idle,
    false,
  );
  assert.equal(stockSignal(row, now).idle, false);
});

test("saldo tidak cocok dan barang yang perlu ditinjau dikecualikan dari perkiraan", () => {
  for (const patch of [
    { opening: 0 },
    { opening: 2 },
    { balance: 8 },
    { needsReview: true },
  ]) {
    const item = { ...row, ...patch };
    assert.equal(stockSignal(item, now).daysLeft, null);
    assert.equal(stockSignal({ ...item, sold: 0 }, now).idle, false);
    assert.equal(stockSignal(item, now).mismatch, !item.needsReview);
  }
});
