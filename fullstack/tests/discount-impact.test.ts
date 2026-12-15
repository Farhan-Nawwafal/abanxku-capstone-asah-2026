import assert from "node:assert/strict";
import test from "node:test";
import { discountImpact } from "../src/lib/discount-impact";

test("a discount has one aggregate cost basis and a well-defined break-even point", () => {
  assert.deepEqual(discountImpact(50000, 30000, "10000"), {
    net: 40000,
    gross: 10000,
    margin: 25,
    ceiling: 20000,
  });
  assert.equal(discountImpact(50000, 30000, "20000")?.gross, 0);
  assert.equal(discountImpact(50000, 30000, "50000")?.margin, null);
  assert.equal(discountImpact(3000, 4000, "0")?.ceiling, null);
  assert.equal(discountImpact(3000, 4000, "1000")?.gross, -2000);
});

test("fractional allocations preserve the same loss as the report", () => {
  assert.deepEqual(discountImpact(5499.5, 5500, "0"), {
    gross: -0.5,
    net: 5499.5,
    margin: -0.01,
    ceiling: null,
  });
  assert.equal(discountImpact(5499.5, 4000, "5500"), null);
  assert.equal(discountImpact(5499.5, 4000, "0")?.ceiling, 1499);
});

test("discount simulation rejects malformed amounts and exceeding sales", () => {
  for (const input of ["", " ", "-1", "2e3", "1.5", "50.000", "50001"]) {
    assert.equal(discountImpact(50000, 30000, input), null);
  }
});
