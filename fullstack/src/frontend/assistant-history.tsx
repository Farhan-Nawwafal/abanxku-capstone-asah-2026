"use client";

import { useEffect, useRef, useState } from "react";
import { ArrowLeft } from "lucide-react";
import type { AnswerHistory } from "@/backend/assistant-history";
import { dateLabel, timeLabel } from "@/lib/format";
import { useQuery } from "./use-query";
import { Button, FormError } from "./ui";

const labels = {
  gemini: "Gemini",
  fallback: "Ringkasan otomatis",
  gemini_rag: "Panduan dengan Gemini",
  rag_fallback: "Panduan bengkel",
  adapter: "Model lokal",
  prediction: "Model prediksi",
};

export function AssistantHistory({ back }: { back: () => void }) {
  const [retry, setRetry] = useState(0);
  const { data, loading, error } = useQuery<AnswerHistory>(
    "assistant/history",
    retry,
  );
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
        <p className="small muted mb-4">
          Maksimal 20 jawaban dari 7 hari terakhir, khusus untuk akun dan peran
          Anda. Angka mengikuti waktu jawaban dibuat. Periksa kembali stok
          sebelum memesan.
        </p>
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
        {data?.map((row) => (
          <details key={row.id} className="border-b border-current/15 py-2">
            <summary className="cursor-pointer py-2 text-sm font-semibold">
              {row.topic}
              <small className="muted mt-1 block font-normal">
                {dateLabel(row.finishedAt)}, {timeLabel(row.finishedAt)} WIB ·{" "}
                {labels[row.mode]}
              </small>
              {row.period && (
                <small className="muted block font-normal">
                  {row.period.source === "live" ? "Operasional" : "Arsip"} ·{" "}
                  {dateLabel(row.period.from)} - {dateLabel(row.period.to)}
                </small>
              )}
            </summary>
            <p className="small whitespace-pre-wrap wrap-anywhere pb-3">
              {row.answer.replace(/\*\*([^*\n]+)\*\*/g, "$1")}
            </p>
          </details>
        ))}
      </div>
    </div>
  );
}
