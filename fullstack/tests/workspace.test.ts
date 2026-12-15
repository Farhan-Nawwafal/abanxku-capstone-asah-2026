import { test } from "node:test";
import assert from "node:assert/strict";
import { ReadPool } from "../src/lib/read-pool";
import {
  previousPeriod,
  reportingRanges,
  changeRate,
} from "../src/lib/comparison";

test("periode cepat memakai batas kalender WIB termasuk hari terakhir", () => {
  const periods = reportingRanges("2024-03-01");
  assert.equal(periods[0].from, "2024-02-24");
  assert.equal(periods[1].from, "2024-02-01");
  assert.equal(periods[2].from, "2024-03-01");
  assert.equal(periods[3].from, "2024-02-01");
  assert.equal(periods[3].to, "2024-02-29");
  assert.equal(reportingRanges("2025-01-01")[3].from, "2024-12-01");
  assert.deepEqual(reportingRanges("2025-02-29"), []);
  assert.equal(changeRate(0, 10), "100%");
  assert.equal(changeRate(11, 10), "10%");
  assert.equal(changeRate(0, 0), "");
  assert.equal(changeRate(10, -10), "");
});

test("periode pembanding inklusif melintasi tahun dan hari kabisat", () => {
  assert.deepEqual(previousPeriod("2026-01-01", "2026-01-01"), {
    from: "2025-12-31",
    to: "2025-12-31",
  });
  assert.deepEqual(previousPeriod("2024-03-01", "2024-03-03"), {
    from: "2024-02-27",
    to: "2024-02-29",
  });
  assert.equal(previousPeriod("2026-02-30", "2026-03-01"), null);
  assert.equal(previousPeriod("2025-02-02", "2025-02-01"), null);
});

test("pembacaan langsung berbagi permintaan hanya untuk revisi dan sesi yang sama", async () => {
  let calls = 0;
  const read = async () => ++calls;
  const pool = new ReadPool(read);
  const a = pool.acquire("finance"),
    b = pool.acquire("finance");
  assert.equal(a.promise, b.promise);
  a.release();
  assert.equal(await b.promise, 1);
  const c = pool.acquire("finance", 1);
  const d = pool.acquire("finance", 2);
  assert.deepEqual(await Promise.all([c.promise, d.promise]), [2, 3]);
  assert.equal(await pool.acquire("finance", 2).promise, 4);
  const archive = "analytics?source=historical&category=oli";
  assert.equal(await pool.acquire(archive).promise, 5);
  assert.equal(await pool.acquire(archive).promise, 5);
  assert.equal(await pool.acquire(archive, 0, true).promise, 6);
  assert.equal(await new ReadPool(read).acquire(archive).promise, 7);
});

test("membatalkan pembaca terakhir tidak memutus pembaca aktif atau menyimpan kegagalan", async () => {
  const pool = new ReadPool(async (_, signal) => signal);
  const a = pool.acquire<AbortSignal>("stock"),
    b = pool.acquire<AbortSignal>("stock");
  a.release();
  a.release();
  b.release();
  assert.ok((await b.promise).aborted);
  assert.ok(!(await pool.acquire<AbortSignal>("stock").promise).aborted);
  let calls = 0;
  const retry = new ReadPool(async () => {
    if (++calls === 1) throw new Error("offline");
    return calls;
  });
  await assert.rejects(retry.acquire("analytics?source=historical").promise);
  assert.equal(await retry.acquire("analytics?source=historical").promise, 2);
});
