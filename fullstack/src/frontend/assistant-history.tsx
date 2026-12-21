"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { ArrowLeft } from "lucide-react";
import type { AnswerHistory } from "@/backend/assistant-history";
import { dateLabel, timeLabel } from "@/lib/format";
import { answerSources, searchAnswers } from "@/lib/answer-search";
import { answerContext, answersByDay } from "@/lib/answer-context";
import { useWorkshop } from "./workshop";
import { useQuery } from "./use-query";
import { Button, Field, FormError } from "./ui";

export function GuideText({ text }: { text: string }) {
  return (
    <div className="guide-text">
      {text.split(/\n{2,}/).map((paragraph, index) => {
        const [heading, ...body] = paragraph.split("\n");
        return (
          <p key={index}>
            {heading.startsWith("Contoh ") && body.length ? (
              <>
                <strong className="block">{heading}</strong>
                {body.join("\n")}
              </>
            ) : paragraph}
          </p>
        );
      })}
    </div>
  );
}

export function AssistantHistory({ back }: { back: () => void }) {
  const [retry, setRetry] = useState(0);
  const [query, setQuery] = useState("");
  const [source, setSource] = useState("");
  const [day, setDay] = useState("");
  const [onlyReview, setOnlyReview] = useState(false);
  const { data: workshop } = useWorkshop();
  const lastChange = useMemo(
    () =>
      workshop.products.reduce(
        (latest, item) => Math.max(latest, Date.parse(item.updatedAt)),
        0,
      ),
    [workshop.products],
  );
  const { data, loading, error } = useQuery<AnswerHistory>(
    "assistant/history",
    retry,
  );
  const days = useMemo(() => answersByDay(data ?? []), [data]);
  const rows = day ? days.get(day) : data;
  const matches = searchAnswers(rows ?? [], query, source).map((row) => ({
    ...row,
    context: answerContext(row, workshop.today, lastChange),
  }));
  const review = matches.filter((row) => row.context.review);
  const results = onlyReview ? review : matches;
  const title = useRef<HTMLHeadingElement>(null);
  useEffect(() => title.current?.focus(), []);
  return (
    <div className="assistant-panel">
      <div className="flex items-center justify-between gap-2">
        <h3 tabIndex={-1} ref={title}>
          Riwayat jawaban
        </h3>
        <Button type="button" onClick={back}>
          <ArrowLeft size={15} aria-hidden /> Kembali
        </Button>
      </div>
      <div
        className="chat-log"
        role="region"
        tabIndex={0}
        aria-label="Jawaban tersimpan"
      >
        <p className="small muted">
          Hingga 20 jawaban dari 7 hari terakhir untuk akun dan peran Anda.
          Angka mengikuti waktu jawaban dibuat.
        </p>
        {data && data.length > 0 && (
          <div className="grid shrink-0 gap-3">
            <Field label="Cari di riwayat">
              <input
                type="search"
                value={query}
                maxLength={120}
                autoComplete="off"
                placeholder="Topik, isi, atau bulan laporan"
                onChange={(event) => setQuery(event.target.value)}
              />
            </Field>
            <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,11rem),1fr))] gap-3">
              <Field label="Sumber jawaban">
                <select
                  value={source}
                  onChange={(event) => setSource(event.target.value)}
                >
                  <option value="">Semua sumber</option>
                  {[...new Set(data.map((row) => row.mode))].map((mode) => (
                    <option key={mode} value={mode}>
                      {answerSources[mode]}
                    </option>
                  ))}
                </select>
              </Field>
              {days.size > 1 && (
                <Field label="Tanggal dibuat (WIB)">
                  <select
                    value={day}
                    onChange={(event) => setDay(event.target.value)}
                  >
                    <option value="">Semua tanggal</option>
                    {[...days.keys()].map((date) => (
                      <option key={date} value={date}>
                        {date === workshop.today ? "Hari ini" : dateLabel(date)}
                      </option>
                    ))}
                  </select>
                </Field>
              )}
            </div>
            {(onlyReview || review.length > 0) && (
              <label className="small flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={onlyReview}
                  onChange={(e) => setOnlyReview(e.target.checked)}
                />
                Perlu diperiksa kembali ({review.length})
              </label>
            )}
            {(query || source || day || onlyReview) && (
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="small" role="status">
                  {results.length
                    ? `${results.length} dari ${data.length} jawaban`
                    : "Tidak ada jawaban yang cocok."}
                </p>
                <Button
                  onClick={() => {
                    setQuery("");
                    setSource("");
                    setDay("");
                    setOnlyReview(false);
                  }}
                >
                  Atur ulang filter
                </Button>
              </div>
            )}
          </div>
        )}
        {loading && <p role="status">Memuat riwayat…</p>}
        {error && (
          <>
            <FormError error={error} />
            <Button onClick={() => setRetry((value) => value + 1)}>
              Coba lagi
            </Button>
          </>
        )}
        {data?.length === 0 && (
          <p role="status" className="small">
            Belum ada jawaban layanan model yang tersimpan.
          </p>
        )}
        {results.map((row) => (
          <details
            key={row.id}
            className="shrink-0 wrap-anywhere border-b border-current/15 py-2"
          >
            <summary className="cursor-pointer py-2 text-sm font-semibold">
              {row.topic}
              {row.context.review && (
                <small className="mt-1 block">Periksa kembali</small>
              )}
              <small className="muted mt-1 block font-normal">
                {dateLabel(row.finishedAt)}, {timeLabel(row.finishedAt)} WIB ·{" "}
                {answerSources[row.mode]}
              </small>
              {row.period && (
                <small className="muted block font-normal">
                  {row.period.source === "live" ? "Operasional" : "Arsip"} ·{" "}
                  {dateLabel(row.period.from)} - {dateLabel(row.period.to)}
                </small>
              )}
            </summary>
            <p className="small muted mb-2">{row.context.message}</p>
            <div className="small whitespace-pre-wrap wrap-anywhere pb-3">
              {row.mode === "gemini_rag" || row.mode === "rag_fallback" ? (
                <GuideText text={row.answer} />
              ) : row.answer.replace(/\*\*([^*\n]+)\*\*/g, "$1")}
            </div>
          </details>
        ))}
      </div>
    </div>
  );
}
