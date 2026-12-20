import assert from "node:assert/strict";
import { test, type TestContext } from "node:test";
import axios, { type InternalAxiosRequestConfig } from "axios";
import { PriceReviewRequired } from "../src/lib/catalog-price-review";
import { rejectedCheckout } from "../src/lib/checkout-storage";
import { api, apiPath } from "../src/lib/client";
import { checkConnection } from "../src/lib/connection-check";
import { AppError } from "../src/lib/errors";
import { actorHeader } from "../src/lib/workspace-actor";

// Only replace the wire transport. Exercise Axios' request and response parsers.
function transport(t: TestContext, ...responses: ([number, string] | Error)[]) {
  const previous = axios.defaults.adapter;
  const requests: InternalAxiosRequestConfig[] = [];
  axios.defaults.adapter = async (config) => {
    requests.push(config);
    const reply = responses.shift();
    if (!reply || reply instanceof Error) throw reply;
    const [status, data] = reply;
    return { config, status, statusText: "", headers: {}, data };
  };
  t.after(() => {
    axios.defaults.adapter = previous;
  });
  return requests;
}

test("status koneksi memerlukan respons siap dan identitas server yang dikenal", async (t) => {
  const previous = axios.defaults.adapter;
  t.after(() => {
    axios.defaults.adapter = previous;
  });
  for (const [engine, status, expected] of [
    ["express", "ready", "Express terpisah"],
    ["next", "ready", "Next.js terpadu"],
    ["lain", "ready", undefined],
    ["express", "unavailable", undefined],
  ] as const) {
    axios.defaults.adapter = async (config) => ({
      config,
      status: 200,
      statusText: "OK",
      headers: { "x-yonk-api": engine },
      data: { status },
    });
    const report = await checkConnection();
    assert.equal(report?.name, expected);
    if (expected) assert.ok(report && report.elapsed > 0);
  }
  axios.defaults.adapter = async () => {
    throw new Error("timeout");
  };
  assert.equal(await checkConnection(), null);
});

test("GET v1 memakai asal web, mempertahankan filter, dan membatasi waktu baca", async (t) => {
  const calls = transport(t, [200, '{"total":2}']);
  const signal = new AbortController().signal;
  const path = "analytics?category=Oli%20Mesin&source=historical";
  assert.deepEqual(await api(path, "GET", undefined, signal), { total: 2 });
  assert.equal(calls[0].url, "/api/v1/" + path);
  assert.equal(calls[0].method, "get");
  assert.equal(calls[0].data, undefined);
  assert.equal(calls[0].headers.get(actorHeader), undefined);
  assert.equal(calls[0].signal, signal);
  assert.equal(calls[0].timeout, 30_000);
  assert.equal(apiPath("events"), "/api/v1/events");
  assert.equal(apiPath("photos/profile?v=3"), "/api/v1/photos/profile?v=3");
});

test("Permintaan JSON membaca operator saat dikirim, termasuk DELETE tanpa isian", async (t) => {
  const calls = transport(t, [201, '{"ok":true}'], [200, '{"ok":true}']);
  const dataset = { workshopActor: "a:OWNER" };
  const previous = Object.getOwnPropertyDescriptor(globalThis, "document");
  Object.defineProperty(globalThis, "document", {
    configurable: true,
    value: {
      getElementById: (id: string) =>
        id === "main-content" ? { dataset } : null,
    },
  });
  t.after(() => {
    if (previous) Object.defineProperty(globalThis, "document", previous);
    else Reflect.deleteProperty(globalThis, "document");
  });
  await api("products", "POST", { sku: "OLI" });
  dataset.workshopActor = "b:OWNER";
  await api("products/123", "DELETE");
  assert.equal(calls[0].headers.get(actorHeader), "a:OWNER");
  assert.equal(calls[1].headers.get(actorHeader), "b:OWNER");
  assert.equal(calls[0].data, '{"sku":"OLI"}');
  assert.equal(calls[1].data, "{}");
  assert.equal(calls[1].method, "delete");
  for (const call of calls) {
    assert.equal(call.headers.get("Content-Type"), "application/json");
    assert.equal(call.timeout, 0);
  }
});

test("Penolakan sesi dan konfirmasi harga tetap dapat ditangani antarmuka", async (t) => {
  const review = { key: "oli", messages: ["Periksa nominal."] };
  transport(
    t,
    [401, '{"error":"Sesi berakhir."}'],
    [409, JSON.stringify({ priceReview: review })],
  );
  await assert.rejects(
    api("snapshot"),
    (e) =>
      e instanceof AppError &&
      e.status === 401 &&
      e.message === "Sesi berakhir.",
  );
  await assert.rejects(api("products", "PATCH", {}), (e) => {
    assert.ok(e instanceof PriceReviewRequired);
    assert.deepEqual(e.review, review);
    return true;
  });
});

test("Respons kasir yang hilang atau rusak tidak mengulang atau menolak pembayaran", async (t) => {
  const calls = transport(t, new Error("secret"), [200, "<html/>"], [200, ""]);
  for (let count = 1; count <= 3; count++) {
    await assert.rejects(
      api("sales/123/pay", "POST", { method: "CASH" }),
      (e) => {
        assert.ok(e instanceof Error);
        assert.equal(rejectedCheckout(e), false);
        assert.match(e.message, /Belum ada konfirmasi/);
        assert.doesNotMatch(e.message, /secret|html/);
        return true;
      },
    );
    assert.equal(calls.length, count);
  }
});

test("Pembatalan sebelum permintaan dikirim mempertahankan alasan asli", async (t) => {
  const calls = transport(t);
  const controller = new AbortController();
  controller.abort();
  await assert.rejects(
    api("snapshot", "GET", undefined, controller.signal),
    (error) => error === controller.signal.reason,
  );
  assert.equal(calls.length, 0);
});
