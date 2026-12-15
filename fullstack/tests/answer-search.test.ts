import assert from "node:assert/strict";
import test from "node:test";
import type { AnswerHistory } from "../src/backend/assistant-history";
import { searchAnswers } from "../src/lib/answer-search";

const rows: AnswerHistory = [
  {
    id: "a",
    topic: "Penjualan · Oli",
    mode: "gemini",
    answer: "21 nota senilai Rp3.978.000.",
    finishedAt: "2026-12-15T20:11:00.000Z",
    period: { from: "2024-01-01", to: "2024-01-31", source: "historical" },
  },
  {
    id: "b",
    topic: "Pengadaan",
    mode: "gemini_rag",
    answer: "Periksa jumlah oli.",
    finishedAt: "2026-12-15T12:10:00.000Z",
  },
];

test("pencarian riwayat mencocokkan topik, rupiah, periode arsip, dan tanggal pembuatan WIB", () => {
  for (const query of [
    "ARSIP oli nota",
    "Rp3978000",
    "2024-01",
    "Januari 2024",
    "2026-12-16",
  ]) {
    assert.deepEqual(searchAnswers(rows, query, ""), [rows[0]]);
  }
  assert.deepEqual(searchAnswers(rows, "operasional", ""), []);
});

test("sumber jawaban dan pencarian diterapkan bersamaan tanpa mencampur jenis Gemini", () => {
  assert.deepEqual(searchAnswers(rows, "oli", "gemini_rag"), [rows[1]]);
  assert.deepEqual(searchAnswers(rows, "oli", "gemini"), [rows[0]]);
  assert.deepEqual(searchAnswers(rows, "nota", "gemini_rag"), []);
  assert.deepEqual(searchAnswers(rows, " ", ""), rows);
});
