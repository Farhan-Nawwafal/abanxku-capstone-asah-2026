import { test } from "node:test";
import assert from "node:assert/strict";
import { payrollPeriod } from "../src/lib/payroll";
import { dailyWage } from "../src/lib/business";

test("weekly payroll spans Monday to Sunday across a year boundary", () => {
  const period = payrollPeriod("2027-01-01", "WEEKLY");
  assert.equal(period.from, "2026-12-28");
  assert.equal(period.to, "2027-01-03");
  assert.equal(period.days.length, 7);
  assert.equal(new Set(period.days).size, 7);
});
test("monthly payroll handles leap years and daily periods remain one day", () => {
  assert.equal(payrollPeriod("2028-02-14", "MONTHLY").days.length, 29);
  assert.equal(payrollPeriod("2027-02-28", "MONTHLY").to, "2027-02-28");
  assert.deepEqual(payrollPeriod("2026-12-04", "DAILY").days, ["2026-12-04"]);
  assert.throws(() => payrollPeriod("2026-02-30", "DAILY"));
});
test("a period guarantee replaces the lower earned value, then adds bonus once", () => {
  assert.equal(dailyWage(250000, 900000, 50000).total, 950000);
  assert.equal(dailyWage(1200000, 900000, 50000).total, 1250000);
});
