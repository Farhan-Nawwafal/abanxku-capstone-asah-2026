import test from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { analytics } from "../src/backend/analytics";
import { keyInsight } from "../src/backend/key-insights";

test("layanan AE menerima agregat sesuai filter dan membedakan hasil model dari gangguan", async (t) => {
  const previous = process.env.MODEL_SERVICE_URL;
  t.after(() => {
    if (previous === undefined) delete process.env.MODEL_SERVICE_URL;
    else process.env.MODEL_SERVICE_URL = previous;
  });
  const filters = {
    source: "historical",
    from: "2024-01-01",
    to: "2024-01-31",
    category: "Oli",
  };
  delete process.env.MODEL_SERVICE_URL;
  await assert.rejects(keyInsight(filters), { status: 503 });

  const requestBody: Record<string, unknown>[] = [];
  let url = "",
    method = "",
    status = 200;
  const model = createServer(async (request, response) => {
    url = request.url ?? "";
    method = request.method ?? "";
    const chunks: Buffer[] = [];
    for await (const chunk of request) chunks.push(chunk);
    requestBody.push(JSON.parse(Buffer.concat(chunks).toString()));
    response.writeHead(status, {
      "Content-Type": "application/json",
    });
    response.end(
      JSON.stringify({
        paragraf: "Pendapatan tertinggi berasal dari **Oli**.",
        sumber_teks: "fallback",
      }),
    );
  });
  await new Promise<void>((resolve) => model.listen(0, "127.0.0.1", resolve));
  t.after(() => new Promise<void>((resolve) => model.close(() => resolve())));
  const address = model.address();
  assert.ok(address && typeof address === "object");
  process.env.MODEL_SERVICE_URL = `http://127.0.0.1:${address.port}`;
  const result = await keyInsight(filters);
  assert.equal(result.sumber_teks, "fallback");
  assert.equal(method, "POST");
  assert.equal(url, "/generate/key-insights");
  const expected = await analytics(filters);
  assert.equal(requestBody[0].transaksi, expected.transactions);
  assert.equal(requestBody[0].pendapatan, expected.revenue);
  assert.deepEqual(requestBody[0].pendapatan_kategori, [
    { name: "Oli", value: expected.revenue },
  ]);
  status = 404;
  const local = await keyInsight(filters);
  assert.equal(local.sumber_teks, "aplikasi");
  assert.equal(local.paragraf, null);
  status = 503;
  await assert.rejects(keyInsight(filters), { status: 503 });
});

test("enam KPI historis cocok dengan PDF dan PNG DS", async () => {
  const r = await analytics({
    source: "historical",
    from: "2024-01-01",
    to: "2025-12-31",
  });
  assert.equal(r.revenue, 4637507712);
  assert.equal(r.transactions, 7770);
  assert.equal(r.units, 57174);
  assert.equal(r.grossProfit, 1227867712);
  assert.equal(Number(r.margin.toFixed(2)), 26.48);
  assert.equal(Number(r.aov.toFixed(2)), 596847.84);
  assert.equal(
    r.categoryRevenue.reduce((n, x) => n + x.value, 0),
    r.revenue,
  );
  assert.equal(
    r.months.reduce((n, x) => n + x.income, 0),
    r.revenue,
  );
  assert.equal(
    r.weekdays.reduce((n, x) => n + x.value, 0),
    r.transactions,
  );
  assert.equal(
    r.hours.reduce((n, x) => n + x.value, 0),
    r.transactions,
  );
  assert.equal(r.negativeStock, 205);
});
test("filter status, periode, kategori benar-benar mengubah populasi", async () => {
  const pending = await analytics({
    source: "historical",
    from: "2024-01-01",
    to: "2025-12-31",
    status: "pending",
  });
  assert.equal(pending.transactions, 836);
  assert.equal(pending.revenue, 507930532);
  const january = await analytics({
    source: "historical",
    from: "2024-01-01",
    to: "2024-01-31",
    category: "Oli",
  });
  assert.equal(january.categoryRevenue.length, 1);
  assert.equal(january.categoryRevenue[0].name, "Oli");
  assert.equal(january.months.length, 1);
  assert.ok(january.revenue > 0 && january.revenue < pending.revenue);
  const empty = await analytics({
    source: "historical",
    from: "2026-01-01",
    to: "2026-01-31",
  });
  assert.equal(empty.transactions, 0);
  assert.equal(empty.aov, 0);
  assert.equal(empty.margin, 0);
});
test("matriks bundling simetris dan support konsisten", async () => {
  const r = await analytics({
    source: "historical",
    from: "2024-01-01",
    to: "2025-12-31",
  });
  r.matrix.forEach((row, i) =>
    row.cells.forEach((n, j) => assert.equal(n, r.matrix[j].cells[i])),
  );
  r.matrix.forEach((row, i) => assert.equal(row.cells[i], 0));
  const strongest = r.topPairs[0];
  const a = r.matrix.findIndex((row) => row.name === strongest.a.name);
  const b = r.matrix.findIndex((row) => row.name === strongest.b.name);
  assert.ok(
    a >= 0 && b >= 0,
    "Strongest bundle must be represented in the matrix",
  );
  assert.equal(r.matrix[a].cells[b], strongest.count);
  assert.ok(
    r.topPairs.every(
      (p) => p.confidence <= 100 && p.support <= 100 && p.count > 0,
    ),
  );
});
