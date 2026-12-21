import assert from "node:assert/strict";
import { once } from "node:events";
import { createServer } from "node:http";
import test, { type TestContext } from "node:test";
import { answerGuide, guideFor } from "../src/backend/assistant-guide";
import { guideAnswer } from "../src/backend/guide-answer";
import { requestModel } from "../src/backend/model-service";
import { dashboardHealth, modelHealth } from "../src/backend/system-health";
import { streamlitOrigin } from "../src/lib/streamlit";
import { assistantPrompts } from "../src/lib/model-contract";
import { stockSubject, verifyRestock } from "../src/backend/stock-model";

function service(t: TestContext) {
  const previous = {
    MODEL_SERVICE_URL: process.env.MODEL_SERVICE_URL,
    MODEL_SERVICE_TOKEN: process.env.MODEL_SERVICE_TOKEN,
  };
  process.env.MODEL_SERVICE_URL = "http://127.0.0.1:8000";
  process.env.MODEL_SERVICE_TOKEN = "test-only";
  t.after(() => {
    for (const [key, value] of Object.entries(previous)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  });
}

const reply = {
  mode: "gemini_rag",
  in_scope: true,
  answer: "Periksa stok minimum.",
  intent: "restock_recommendation",
  confidence: 0.94,
  prompt_version: "btjm-assistant-v1.0",
  sources: [
    { id: "policy-restock", title: "hidden", source: "/internal", score: 0.43 },
  ],
  warning: "internal-only",
};

test("HTTP AE mempertahankan status, menolak pengalihan, dan membatasi respons bertahap", async (t) => {
  service(t);
  const paths: string[] = [];
  const server = createServer((request, response) => {
    paths.push(request.url ?? "");
    if (request.url === "/health") {
      response.writeHead(307, { Location: "/login" }).end();
    } else if (request.url === "/generate/stock-summary") {
      response.write("x".repeat(1024 * 1024));
      response.end("x");
    } else {
      response.writeHead(422, { "Content-Type": "application/json" });
      response.end(JSON.stringify({ message: "Di luar cakupan" }));
    }
  });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  t.after(() => server[Symbol.asyncDispose]());
  const address = server.address();
  assert.ok(address && typeof address !== "string");
  process.env.MODEL_SERVICE_URL = "http://127.0.0.1:" + address.port;
  const result = await requestModel("/recommend/restock", {});
  assert.equal(result.status, 422);
  assert.equal(result.headers.get("content-type"), "application/json");
  assert.equal(result.ok, false);
  assert.deepEqual(await result.json(), { message: "Di luar cakupan" });
  await assert.rejects(requestModel("/health"), (error) => {
    assert.doesNotMatch(JSON.stringify(error), /test-only/);
    return true;
  });
  await assert.rejects(
    requestModel("/generate/stock-summary", {}),
    /maxContentLength/,
  );
  assert.deepEqual(paths, [
    "/recommend/restock",
    "/health",
    "/generate/stock-summary",
  ]);
});

test("panduan AE hanya mengirim pertanyaan baku dan mengenali sumber jawaban", async (t) => {
  service(t);
  const guide = guideFor(
    "Bagaimana cara restok untuk kontak uji@example.test?",
    "OWNER",
  );
  assert.ok(guide);
  let mode = "gemini_rag";
  const fetch = t.mock.method(globalThis, "fetch", async () =>
    Response.json({ ...reply, mode }),
  );
  for (mode of ["gemini_rag", "rag_fallback"]) {
    const result = await answerGuide(guide);
    assert.deepEqual(result, {
      mode,
      source: "Rekomendasi pengadaan",
      answer: reply.answer,
    });
  }
  const [request] = fetch.mock.calls[0].arguments;
  assert.ok(request instanceof Request);
  assert.equal(request.url, "http://127.0.0.1:8000/assistant/chat");
  assert.equal(request.method, "POST");
  assert.equal(request.redirect, "error");
  assert.equal(request.cache, "no-store");
  assert.equal(request.headers.get("authorization"), "Bearer test-only");
  assert.equal(request.headers.get("content-type"), "application/json");
  assert.deepEqual(await request.json(), {
    question: guide.question,
    top_k: 1,
  });
  assert.doesNotMatch(guide.question, /example/);
});

test("panduan restok memisahkan jawaban AE dari JSON, catatan teknis dan metadata", async (t) => {
  service(t);
  const guide = guideFor("Bagaimana menentukan jumlah restok?", "OWNER");
  assert.ok(guide);
  const parts = {
    answer:
      "Jumlah restock mempertimbangkan stok minimum, lead time pemasok dan titik pesan ulang. Informasi ini bersumber dari aturan bisnis pada api/model_service.py.",
    limitation: "Periksa stok aktual melalui aplikasi atau Firestore.",
    debug: "internal-only",
  };
  const json = JSON.stringify(parts, null, 2);
  for (const answer of [
    json,
    parts,
    "```json\n" + json + "\n```",
    JSON.stringify(json),
  ]) {
    const formatted = guideAnswer(answer, guide.title);
    assert.ok(formatted);
    assert.match(formatted, /Jumlah restok.*waktu tunggu pemasok/);
    assert.match(formatted, /Contoh.*\n.*15 botol/);
    assert.match(formatted, /Stok & Lokasi/);
    assert.doesNotMatch(
      formatted,
      /answer|limitation|internal|Firestore|model_service|[`{}]/i,
    );
    assert.equal(guideAnswer(formatted, guide.title), formatted);
  }
  t.mock.method(globalThis, "fetch", async () =>
    Response.json({ ...reply, answer: json }),
  );
  assert.deepEqual(await answerGuide(guide), {
    mode: reply.mode,
    source: guide.title,
    answer: guideAnswer(json, guide.title),
  });
});

test("panduan lain mempertahankan catatan yang berguna tanpa contoh restok", () => {
  const topic = "Prediksi permintaan";
  assert.equal(
    guideAnswer(
      {
        answer: "**Jawaban:** Periksa **permintaan**.",
        limitation: "Hasilnya berupa perkiraan.",
      },
      topic,
    ),
    "Periksa permintaan.\n\nHasilnya berupa perkiraan.",
  );
  assert.equal(
    guideAnswer("Periksa modul Gudang.", topic),
    "Periksa Stok & Lokasi.",
  );
});

test("JSON rusak dan data terlarang setelah diurai kembali ke panduan lokal", async (t) => {
  service(t);
  const guide = guideFor("Bagaimana menentukan jumlah restok?", "OWNER");
  assert.ok(guide);
  const answers = [
    '{"answer":"terpotong',
    '{"answer":42}',
    { answer: "   " },
    { answer: "Lihat stok", limitation: ["internal"] },
    '{ "answer": "g\\u0061ji" }',
    '{ "answer": "OK", "limitation": "R\\u007050000" }',
    '{"answer":"https\\u003a//example.test"}',
    'Berikut hasilnya {"answer":"internal"}',
    { answer: "Lihat api/model_service.py" },
    "```json\n{\n```",
  ];
  t.mock.method(globalThis, "fetch", async () =>
    Response.json({ ...reply, answer: answers.shift() }),
  );
  for (let remaining = answers.length; remaining > 0; remaining--) {
    assert.deepEqual(await answerGuide(guide), {
      mode: "guide",
      answer: guide.answer,
    });
  }
});

test("kelas pengadaan pada prediksi mingguan harus menyertakan sumber prediksi yang tepat", async (t) => {
  service(t);
  const guide = guideFor("Apa arti prediksi permintaan mingguan?", "OWNER");
  assert.ok(guide);
  let id = "policy-demand-model";
  t.mock.method(globalThis, "fetch", async () =>
    Response.json({ ...reply, sources: [{ id }], confidence: 0.3545 }),
  );
  assert.equal((await answerGuide(guide)).mode, "gemini_rag");
  id = "policy-restock";
  assert.equal((await answerGuide(guide)).mode, "guide");
});

test("ringkasan pribadi, nota aktual, dan kegiatan di luar hak akses tetap lokal", () => {
  for (const role of ["OWNER", "MECHANIC", "CASHIER"] as const) {
    for (const text of [
      "Berapa permintaan SKU A?",
      "Ringkas pekerjaan saya",
      "Apa itu stok minimum SKU B?",
      "Bagaimana perkembangan penjualan?",
      "Di rak mana Oli MPX 0.8?",
    ])
      assert.equal(guideFor(text, role), undefined);
    assert.ok(assistantPrompts[role].some((text) => guideFor(text, role)));
  }
  assert.equal(
    guideFor("Jelaskan ringkasan keuangan bengkel", "CASHIER"),
    undefined,
  );
  assert.equal(
    guideFor("Apa fungsi riwayat penjualan?", "MECHANIC"),
    undefined,
  );
  assert.equal(
    guideFor("Jelaskan ringkasan keuangan bengkel", "OWNER")?.intent,
    "finance_summary",
  );
});

test("klasifikasi keliru, respons tak sesuai, atau model belum aktif memakai panduan aplikasi", async (t) => {
  service(t);
  const guide = guideFor("Apa itu stok minimum?", "MECHANIC");
  assert.ok(guide);
  const answers = [
    { ...reply, sources: [{ id: "product-historical" }] },
    { ...reply, intent: "finance_summary" },
    { ...reply, mode: "guard", in_scope: false },
    { ...reply, answer: "Harga beli Rp50.000" },
    { ...reply, confidence: 10 },
    { ...reply, confidence: 0.2 },
    {},
  ];
  t.mock.method(globalThis, "fetch", async () => {
    if (!answers.length) throw new Error("internal-only");
    return Response.json(answers.shift());
  });
  const fallback = { mode: "guide", answer: guide.answer };
  for (let i = answers.length; i >= 0; i--)
    assert.deepEqual(await answerGuide(guide), fallback);
  delete process.env.MODEL_SERVICE_URL;
  assert.deepEqual(await answerGuide(guide), fallback);
});

test("pemeriksaan AI membedakan status sebagian, siap, dan belum dikonfigurasi", async (t) => {
  service(t);
  const state = {
    status: "ok",
    model_loaded: true,
    genai_configured: false,
    detail: "internal-only",
  };
  const fetch = t.mock.method(globalThis, "fetch", async () =>
    Response.json(state),
  );
  const legacy = await modelHealth();
  assert.equal(legacy.status, "partial");
  assert.doesNotMatch(legacy.detail, /internal/);
  const [request] = fetch.mock.calls[0].arguments;
  assert.ok(request instanceof Request);
  assert.equal(request.url, "http://127.0.0.1:8000/health");
  assert.equal(request.method, "GET");
  assert.equal(request.body, null);
  assert.equal(request.redirect, "error");
  Object.assign(state, { rag_loaded: true, intent_model_loaded: true });
  const noGemini = await modelHealth();
  assert.equal(noGemini.status, "partial");
  assert.match(noGemini.detail, /Gemini belum diatur/);
  state.genai_configured = true;
  assert.equal((await modelHealth()).status, "ready");
  state.status = "degraded";
  assert.equal((await modelHealth()).status, "partial");
  delete process.env.MODEL_SERVICE_URL;
  assert.equal((await modelHealth()).status, "unknown");
  assert.equal(fetch.mock.callCount(), 4);
});

test("pemeriksaan Streamlit mengabaikan alamat eksternal dan tidak menganggap halaman login sebagai hasil sehat", async (t) => {
  service(t);
  let body = "<html>login</html>";
  const fetch = t.mock.method(
    globalThis,
    "fetch",
    async () => new Response(body),
  );
  assert.equal(
    (await dashboardHealth("https://alternate.example.test/")).status,
    "unknown",
  );
  assert.equal(fetch.mock.callCount(), 0);
  assert.equal((await dashboardHealth(streamlitOrigin)).status, "unknown");
  body = "ok";
  assert.equal(
    (await dashboardHealth(streamlitOrigin + "/?key=hidden")).status,
    "ready",
  );
  const [request] = fetch.mock.calls[1].arguments;
  assert.ok(request instanceof Request);
  const prefix = new URL(streamlitOrigin).hostname.endsWith(".streamlit.app")
    ? "/~/+"
    : "";
  assert.equal(request.url, streamlitOrigin + prefix + "/_stcore/health");
  assert.equal(request.redirect, "manual");
  assert.equal(request.cache, "no-store");
  assert.equal(request.headers.has("authorization"), false);
  assert.equal(request.headers.has("cookie"), false);
  if (prefix) {
    for (const status of [400, 503]) {
      fetch.mock.mockImplementationOnce(async () => new Response("", { status }));
      const probe = await dashboardHealth(streamlitOrigin);
      assert.equal(probe.status, status === 400 ? "unknown" : "failed");
      assert.equal(probe.recovery, "open-dashboard");
    }
    const online = await dashboardHealth(streamlitOrigin);
    assert.equal(online.status, "ready");
    assert.equal(online.recovery, undefined);
  }
});

test("dasbor tidak mengikuti pengalihan atau meneruskan kredensial", async (t) => {
  const fetch = t.mock.method(globalThis, "fetch", async () =>
    Response.redirect("https://example.test/login", 303),
  );
  const address = new URL(streamlitOrigin);
  address.username = "test";
  assert.equal((await dashboardHealth(address.href)).status, "unknown");
  assert.equal(fetch.mock.callCount(), 0);
  assert.equal((await dashboardHealth(streamlitOrigin)).status, "unknown");
  assert.equal(fetch.mock.callCount(), 1);
  const [request] = fetch.mock.calls[0].arguments;
  assert.ok(request instanceof Request);
  assert.equal(request.redirect, "manual");
});

test("uji contoh hanya mengirim data sintetis dan memvalidasi kontrak prediksi", async (t) => {
  service(t);
  let override: Record<string, unknown> = {};
  let status = 200;
  const fetch = t.mock.method(
    globalThis,
    "fetch",
    async (request: Request) => {
      const input = await request.clone().json();
      return Response.json(
        {
          kode_barang: input.kode_barang,
          minggu_target: input.tanggal_target,
          jumlah_rekomendasi_beli: 13,
          prediksi_permintaan_mingguan: 2.47,
          model: "stok-v1",
          ...override,
        },
        { status },
      );
    },
  );
  assert.deepEqual(await verifyRestock(), { valid: true, status: 200 });
  const [request] = fetch.mock.calls[0].arguments;
  assert.ok(request instanceof Request);
  assert.equal(request.url, "http://127.0.0.1:8000/recommend/restock");
  assert.equal(request.method, "POST");
  assert.equal(request.redirect, "error");
  const { tanggal_target, ...body } = await request.json();
  assert.match(tanggal_target, /^\d{4}-\d{2}-\d{2}$/);
  assert.deepEqual(body, {
    kode_barang: "UJI-KONEKSI",
    nama_barang: "Oli contoh",
    kategori: "Oli",
    harga_beli: 50_000,
    harga_jual: 61_000,
    stok_minimum: 4,
    stok_saat_ini: 3,
    cakupan_minggu: 4,
    lead_time_minggu: 1,
    penjualan_8_minggu_terakhir: Array(8).fill(0),
    rata_rata_mingguan_historis: 0,
  });
  for (override of [
    { kode_barang: "LAIN" },
    { minggu_target: "2000-01-01" },
    { model: "katalog" },
    { model: "" },
    { jumlah_rekomendasi_beli: -1 },
    { prediksi_permintaan_mingguan: "tinggi" },
  ])
    assert.equal((await verifyRestock()).valid, false);
  override = {};
  status = 403;
  assert.deepEqual(await verifyRestock(), { valid: false, status: 403 });
});

test("contoh pencarian dari tim AE mempertahankan nama, ukuran, dan kode barang", () => {
  for (const [prompt, text] of [
    ["Oli MPX 0.8 disimpan di rak mana?", "Oli MPX 0.8"],
    ["Di mana lokasi penyimpanan oli gardan?", "oli gardan"],
    ["Apakah stok busi sudah habis?", "busi"],
    ["Cek persediaan kampas rem", "kampas rem"],
    ["Letak kabel gas ada di mana?", "kabel gas"],
    ["Berapa stok minimum untuk oli mesin?", "oli mesin"],
  ])
    assert.deepEqual(stockSubject(prompt), { text, skuOnly: false });
  assert.deepEqual(stockSubject("Apa lokasi barang kode BRG 019?"), {
    text: "BRG-019",
    skuOnly: true,
  });
});
