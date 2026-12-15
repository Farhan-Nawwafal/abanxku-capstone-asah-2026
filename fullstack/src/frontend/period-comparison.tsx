"use client";
import { useState } from "react";
import type { Analytics } from "@/backend/analytics";
import { archiveStart } from "@/lib/streamlit";
import { dateLabel, money, number } from "@/lib/format";
import { changeRate, previousPeriod } from "@/lib/comparison";
import { useQuery } from "./use-query";
import { LoadingRows } from "./loading-rows";
import { FormError } from "./ui";

const metrics = [
  ["Pendapatan", "revenue", money],
  ["Nota unik", "transactions", number],
  ["Unit terjual", "units", number],
  ["Estimasi laba kotor", "grossProfit", money],
] as const;

export function PeriodComparison({
  current,
  query,
  revision,
}: {
  current: Analytics;
  query: string;
  revision: number;
}) {
  const [open, setOpen] = useState(false);
  const filters = new URLSearchParams(query);
  const previous = previousPeriod(current.from, current.to);
  const available =
    previous && (current.source === "live" || previous.from >= archiveStart);
  if (previous) {
    filters.set("from", previous.from);
    filters.set("to", previous.to);
  }
  const result = useQuery<Analytics>(
    open && available ? "analytics?" + filters : null,
    revision,
  );
  const baseline = result.data;
  return (
    <details
      className="workspace-compare"
      onToggle={(event) => setOpen(event.currentTarget.open)}
    >
      <summary>Bandingkan dengan periode sebelumnya</summary>
      {!available ? (
        <p className="small muted">
          Periode sebelumnya berada di luar arsip. Pilih rentang yang lebih
          pendek atau tanggal yang lebih baru.
        </p>
      ) : (
        <p className="small muted">
          {dateLabel(previous.from)} sampai {dateLabel(previous.to)} · Durasi,
          sumber, dan filter sama dengan laporan di atas.
        </p>
      )}
      {result.loading && <LoadingRows label="Memuat periode sebelumnya…" />}
      <FormError error={result.error ?? ""} />
      {baseline && (
        <dl>
          {metrics.map(([name, key, format]) => {
            const delta = current[key] - baseline[key];
            const rate = changeRate(current[key], baseline[key]);
            return (
              <div key={key}>
                <dt>{name}</dt>
                <dd>
                  {format(baseline[key])} → {format(current[key])}
                </dd>
                <dd>
                  {delta === 0
                    ? "Tetap"
                    : (delta > 0 ? "Naik " : "Turun ") +
                      format(Math.abs(delta))}
                  {rate && " (" + rate + ")"}
                </dd>
              </div>
            );
          })}
        </dl>
      )}
    </details>
  );
}
