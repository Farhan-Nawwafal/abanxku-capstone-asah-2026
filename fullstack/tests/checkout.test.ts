import { test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { clearCheckoutStorage } from "../src/lib/checkout-session";
import {
  checkoutDraft,
  matchesCheckout,
  pendingPayment,
  rejectedCheckout,
  type CheckoutDraft,
} from "../src/lib/checkout-storage";
import { AppError } from "../src/lib/errors";

test("Draf dan konfirmasi dipisah per kasir, kedaluwarsa dan dibersihkan saat keluar", (t) => {
  const entries = new Map<string, string>();
  const previous = Object.getOwnPropertyDescriptor(
    globalThis,
    "sessionStorage",
  );
  Object.defineProperty(globalThis, "sessionStorage", {
    configurable: true,
    value: {
      getItem: (k: string) => entries.get(k) ?? null,
      setItem: (k: string, value: string) => entries.set(k, value),
      removeItem: (k: string) => entries.delete(k),
      key: (index: number) => [...entries.keys()][index],
      get length() {
        return entries.size;
      },
    },
  });
  t.after(() => {
    if (previous) Object.defineProperty(globalThis, "sessionStorage", previous);
    else Reflect.deleteProperty(globalThis, "sessionStorage");
  });
  const draft: CheckoutDraft = {
    requestKey: randomUUID(),
    lines: [
      {
        name: "Oli",
        productId: "abc",
        kind: "product",
        quantity: 1,
        price: 40000,
        wage: 0,
      },
    ],
    customer: "",
    notes: "",
    plate: "",
    method: "CASH",
    tendered: 0,
    discount: 0,
    status: null,
  };
  const a = checkoutDraft("a");
  a.write(draft);
  assert.deepEqual(a.read(), draft);
  assert.equal(checkoutDraft("b").read(), null);
  const inFlight = {
    ...draft,
    customer: "Umum",
    status: "PAID" as const,
    tendered: 50000,
  };
  a.write(inFlight);
  assert.deepEqual(a.read(), inFlight);
  pendingPayment("a").write("nota");
  assert.equal(pendingPayment("a").read(), "nota");
  const now = Date.now();
  const clock = t.mock.method(Date, "now", () => now + 7200001);
  assert.equal(a.read(), null);
  assert.equal(pendingPayment("a").read(), null);
  clock.mock.restore();
  a.write(inFlight);
  pendingPayment("b").write("lain");
  entries.set("theme", "light");
  clearCheckoutStorage();
  assert.deepEqual([...entries], [["theme", "light"]]);
});

test("Hanya penolakan eksplisit yang mengizinkan koreksi transaksi", () => {
  assert.equal(rejectedCheckout(new AppError("stok", 409)), true);
  assert.equal(rejectedCheckout(new AppError("timeout", 408)), false);
  assert.equal(rejectedCheckout(new AppError("gateway", 502)), false);
  assert.equal(rejectedCheckout(new TypeError("network")), false);
});

test("salinan tab tidak menganggap perubahan draf sebagai konfirmasi nota lama", () => {
  const receipt = {
    customer: "Umum",
    notes: "",
    plate: "B 1",
    discount: 0,
    lines: ["a", "b"].map((productId) => ({
      id: productId,
      saleId: "nota",
      productId,
      kind: "product" as const,
      name: "Barang",
      quantity: 1,
      price: 5000,
      cost: 3000,
      subtotal: 5000,
      category: "Oli",
      wage: 0,
      mechanicId: null,
      difficulty: null,
      progress: null,
    })),
  };
  const draft = {
    ...receipt,
    customer: " Umum ",
    lines: ["b", "a"].map((productId) => ({
      productId,
      kind: "product" as const,
      quantity: 1,
      name: "Barang",
      price: 5000,
      wage: 0,
    })),
  };
  assert.equal(matchesCheckout(draft, receipt), true);
  assert.equal(matchesCheckout({ ...draft, customer: "Lain" }, receipt), false);
  assert.equal(matchesCheckout({ ...draft, discount: 500 }, receipt), false);
  draft.lines[0].quantity++;
  assert.equal(matchesCheckout(draft, receipt), false);
});
