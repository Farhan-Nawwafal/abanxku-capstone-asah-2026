import { test } from "node:test";
import assert from "node:assert/strict";
import {
  boundedPage,
  workFilters,
  vehicleFilters,
} from "../src/lib/service-search";

test("riwayat kendaraan mengabaikan pemisah dan menolak nomor kosong", () => {
  assert.deepEqual(vehicleFilters.parse({ plate: " b-123. cd " }), {
    plate: "B123CD",
    page: 1,
  });
  for (const plate of ["", "-.  ", "x".repeat(21)])
    assert.equal(vehicleFilters.safeParse({ plate }).success, false);
  assert.equal(
    vehicleFilters.safeParse({ plate: "AB123", status: "VOID" }).success,
    false,
  );
});

test("filter antrean berbatas dan mempertahankan urutan bawaan", () => {
  assert.deepEqual(workFilters.parse({}), {
    page: 1,
    query: "",
    invoice: "",
    order: "newest",
    stage: "all",
  });
  for (const invalid of [
    { page: 0 },
    { page: 1.2 },
    { page: 100001 },
    { stage: "PAID" },
    { order: "desc" },
    { query: "a".repeat(121) },
  ])
    assert.equal(workFilters.safeParse(invalid).success, false);
});

test("halaman antrean tetap valid setelah pekerjaan terakhir selesai", () => {
  assert.deepEqual(boundedPage(11, 2, 10), { page: 2, pages: 2, skip: 10 });
  assert.deepEqual(boundedPage(10, 2, 10), { page: 1, pages: 1, skip: 0 });
  assert.deepEqual(boundedPage(0, 1, 5), { page: 1, pages: 1, skip: 0 });
});
