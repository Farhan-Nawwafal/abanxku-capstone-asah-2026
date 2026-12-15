import assert from "node:assert/strict";
import test, { type TestContext } from "node:test";
import { answerGuide, guideFor } from "../src/backend/assistant-guide";
import { dashboardHealth, modelHealth } from "../src/backend/system-health";
import { streamlitOrigin } from "../src/lib/streamlit";
import { assistantPrompts } from "../src/lib/model-contract";
import { stockSubject } from "../src/backend/stock-model";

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
  const [url, options] = fetch.mock.calls[0].arguments;
  assert.equal(url, "http://127.0.0.1:8000/assistant/chat");
  assert.equal(options?.method, "POST");
  assert.equal(options?.redirect, "error");
  assert.deepEqual(JSON.parse(String(options?.body)), {
    question: guide.question,
    top_k: 1,
  });
  assert.doesNotMatch(guide.question, /example/);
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
  const [url, options] = fetch.mock.calls[0].arguments;
  assert.equal(url, "http://127.0.0.1:8000/health");
  assert.equal(options?.method, "GET");
  assert.equal(options?.body, undefined);
  Object.assign(state, { rag_loaded: true, intent_model_loaded: true });
  assert.equal((await modelHealth()).status, "ready");
  state.status = "degraded";
  assert.equal((await modelHealth()).status, "partial");
  delete process.env.MODEL_SERVICE_URL;
  assert.equal((await modelHealth()).status, "unknown");
  assert.equal(fetch.mock.callCount(), 3);
});

test("pemeriksaan Streamlit mengabaikan alamat eksternal dan tidak menganggap halaman login sebagai hasil sehat", async (t) => {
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
  const [url, options] = fetch.mock.calls[1].arguments;
  assert.equal(url, streamlitOrigin + "/_stcore/health");
  assert.equal(options?.redirect, "manual");
  assert.equal(options?.headers, undefined);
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
