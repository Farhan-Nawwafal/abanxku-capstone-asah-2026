import type { AnswerHistory } from "../backend/assistant-history";
import { dateLabel, localDate } from "./format";

export const answerSources = {
  gemini: "Gemini",
  fallback: "Ringkasan otomatis",
  gemini_rag: "Panduan dengan Gemini",
  rag_fallback: "Panduan bengkel",
  adapter: "Model lokal",
  prediction: "Model prediksi",
} satisfies Record<AnswerHistory[number]["mode"], string>;

const longDate = new Intl.DateTimeFormat("id-ID", {
  dateStyle: "long",
  timeZone: "Asia/Jakarta",
});

function searchableDate(date: string) {
  return [
    localDate(new Date(date)),
    dateLabel(date),
    longDate.format(new Date(date)),
  ].join(" ");
}

const normalize = (text: string) =>
  text.toLocaleLowerCase("id-ID").replace(/(\d)\.(?=\d{3}\b)/g, "$1");

// Filter only the user's authorized results, without sending search terms
// or individual answers back to the model.
export function searchAnswers(
  rows: AnswerHistory,
  query: string,
  mode: string,
) {
  const terms = normalize(query).trim().split(/\s+/).filter(Boolean);
  return rows.filter((row) => {
    if (mode && row.mode !== mode) return false;
    if (!terms.length) return true;
    const { period } = row;
    const text = normalize(
      [
        row.topic,
        row.answer,
        answerSources[row.mode],
        searchableDate(row.finishedAt),
        ...(period
          ? [
              period.source === "live" ? "Operasional" : "Arsip",
              searchableDate(period.from),
              searchableDate(period.to),
            ]
          : []),
      ].join(" "),
    );
    return terms.every((term) => text.includes(term));
  });
}
