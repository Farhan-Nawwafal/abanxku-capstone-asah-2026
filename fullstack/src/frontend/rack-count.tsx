"use client";

import { useId, useMemo, useState } from "react";
import { Copy, RefreshCw } from "lucide-react";
import {
  countResult,
  stocktakeSummary,
  type Count,
  type Counts,
} from "@/lib/stocktake";
import { dateLabel, number, timeLabel } from "@/lib/format";
import type { Product } from "@/lib/types";
import { useWorkshop } from "./workshop";
import { Button } from "./ui";

export function CountField({
  item,
  count,
  change,
}: {
  item: Product;
  count?: Count;
  change: (value: string) => void;
}) {
  const id = useId();
  const result = count && countResult(item, count);
  const stale = result?.kind === "changed";
  return (
    <label className="grid min-w-0 basis-44 grow gap-1">
      <small>Fisik ({item.unit})</small>
      <input
        aria-label={`Jumlah fisik ${item.sku}`}
        aria-describedby={id}
        aria-invalid={result?.kind === "invalid"}
        className="bg-(--glass-solid)! tabular-nums focus-visible:outline-white!"
        inputMode="numeric"
        maxLength={20}
        value={stale ? "" : (count?.quantity ?? "")}
        placeholder={stale ? "Hitung ulang" : "Belum dihitung"}
        autoComplete="off"
        onChange={(event) => change(event.target.value)}
      />
      <small id={id} role="status" className="font-semibold">
        {result?.label}
      </small>
    </label>
  );
}

export function CountReview({
  counts,
  setCounts,
}: {
  counts: Counts;
  setCounts: (counts: Counts) => void;
}) {
  const { data, refresh, notify, syncStatus } = useWorkshop();
  const [busy, setBusy] = useState(false);
  const [confirm, setConfirm] = useState<Counts>();
  const [verified, setVerified] = useState<{ counts: Counts; at: Date }>();
  const summary = useMemo(
    () => stocktakeSummary(data.products, counts),
    [data.products, counts],
  );
  const { changed, invalid, differenceCount, counted, report } = summary;
  const problems = changed.length + invalid.length;
  const checkedAt = verified?.counts === counts ? verified.at : null;
  const offline =
    syncStatus === "Luring" || syncStatus === "Data belum diperbarui";

  async function check() {
    setBusy(true);
    try {
      await refresh();
      // A fresh workspace snapshot is compared with the original count on
      // render. Any change made while the read was in flight requires a recheck.
      setVerified({ counts, at: new Date() });
    } catch {
      setVerified(undefined);
      notify(
        "Stok belum dapat diperiksa. Periksa koneksi lalu coba lagi.",
        true,
      );
    } finally {
      setBusy(false);
    }
  }
  async function copy() {
    if (!report || !checkedAt || offline) return;
    try {
      await navigator.clipboard.writeText(
        `Diperiksa ${dateLabel(checkedAt)}, ${timeLabel(checkedAt)} WIB\n${report}`,
      );
      notify("Selisih stok fisik dari semua rak yang dihitung disalin.");
    } catch {
      notify("Izinkan akses papan klip untuk menyalin selisih.", true);
    }
  }
  return (
    <section className="glass grid gap-2 p-4" aria-label="Hitung stok fisik">
      <strong className="small" role="status">
        Semua rak · {number(counted)} jenis dihitung · {number(differenceCount)}{" "}
        berselisih
      </strong>
      <p className="small muted">
        Pilih rak, lalu isi jumlah fisik. Tulis 0 jika kosong. Hitungan tetap
        ada saat berganti rak dan hilang saat peta ditutup. Saldo stok tidak
        berubah.
      </p>
      {changed.length > 0 && (
        <p className="small" role="alert">
          Data berubah atau barang sudah dipindahkan. Hitung ulang{" "}
          {changed.join(", ")}.
        </p>
      )}
      {invalid.length > 0 && (
        <p className="small" role="alert">
          Perbaiki jumlah fisik {invalid.join(", ")}.
        </p>
      )}
      {offline && (
        <p className="small" role="status">
          Data belum diperbarui. Periksa koneksi sebelum menyalin selisih.
        </p>
      )}
      {!!counts.size && (
        <div className="flex min-w-0 flex-wrap items-center gap-2 [&_button]:whitespace-normal!">
          {confirm === counts ? (
            <>
              <span className="small">Hapus semua hitungan fisik?</span>
              <Button onClick={() => setConfirm(undefined)}>Batal</Button>
              <Button onClick={() => setCounts(new Map())}>Ya, hapus</Button>
            </>
          ) : (
            <>
              {problems > 0 ? (
                <Button onClick={() => setCounts(summary.valid)}>
                  Buang {problems} hitungan bermasalah
                </Button>
              ) : checkedAt && !offline ? (
                <>
                  <span className="small" role="status">
                    {report ? "Diperiksa" : "Semua hitungan sesuai"} pukul{" "}
                    {timeLabel(checkedAt)} WIB
                  </span>
                  {report && (
                    <Button variant="primary" onClick={copy}>
                      <Copy size={15} aria-hidden /> Salin selisih
                    </Button>
                  )}
                </>
              ) : (
                <Button busy={busy} variant="primary" onClick={check}>
                  {!busy && <RefreshCw size={15} aria-hidden />} Periksa stok
                  terbaru
                </Button>
              )}
              <Button onClick={() => setConfirm(counts)}>
                Atur ulang hitungan
              </Button>
            </>
          )}
        </div>
      )}
    </section>
  );
}
