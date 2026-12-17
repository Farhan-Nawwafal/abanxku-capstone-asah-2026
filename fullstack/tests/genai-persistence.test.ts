import assert from "node:assert/strict";
import test from "node:test";
import type { AnswerHistory } from "../src/backend/assistant-history";
import { genaiPersistence } from "../src/backend/system-health";

function entry(mode: AnswerHistory[number]["mode"], day: string) {
  return {
    id: "private-id",
    topic: "private-topic",
    answer: "private-answer",
    finishedAt: day + "T17:15:00.000Z",
    mode,
  };
}

test("diagnostik penyimpanan hanya merangkum jawaban Gemini akun yang diperiksa", async (t) => {
  const request = t.mock.method(globalThis, "fetch", async () => {
    throw new Error("Tidak boleh menghubungi layanan AI");
  });
  const rows = [
    entry("prediction", "2026-01-05"),
    entry("gemini_rag", "2026-01-04"),
    entry("gemini", "2026-01-03"),
    entry("fallback", "2026-01-02"),
  ];
  const read = async (id: string) => (id === "pemilik-a" ? rows : []);
  assert.deepEqual(await genaiPersistence("pemilik-a", read), {
    status: "stored",
    count: 2,
    latest: "2026-01-04T17:15:00.000Z",
  });
  assert.deepEqual(await genaiPersistence("pemilik-b", read), {
    status: "unverified",
  });
  assert.equal(request.mock.callCount(), 0);
});

test("riwayat tanpa Gemini dan gangguan baca tidak ditandai sebagai kegagalan penyimpanan", async () => {
  const rows = [
    entry("fallback", "2026-01-04"),
    entry("rag_fallback", "2026-01-03"),
    entry("adapter", "2026-01-02"),
    entry("prediction", "2026-01-01"),
  ];
  assert.deepEqual(await genaiPersistence("pemilik", async () => rows), {
    status: "unverified",
  });
  const unavailable = await genaiPersistence("pemilik", async () => {
    throw new Error("private-database-message");
  });
  assert.deepEqual(unavailable, { status: "unavailable" });
});
