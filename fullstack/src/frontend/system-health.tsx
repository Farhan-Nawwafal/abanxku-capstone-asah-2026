"use client";

import { useState } from "react";
import { Activity } from "lucide-react";
import type { HealthReport } from "@/backend/system-health";
import { api } from "@/lib/client";
import { checkConnection } from "@/lib/connection-check";
import { dateLabel, timeLabel } from "@/lib/format";
import { streamlitOrigin } from "@/lib/streamlit";
import { Badge, Button, FormError } from "./ui";
import { useWorkshop } from "./workshop";

const labels = {
  ready: ["Terhubung", "success"],
  tested: ["Lulus uji contoh", "success"],
  partial: ["Sebagian siap", "warning"],
  failed: ["Terkendala", "danger"],
  unknown: ["Belum terverifikasi", "neutral"],
};

export function SystemHealth() {
  const { syncStatus, data, user, open, lastSignalAge } = useWorkshop();
  const [report, setReport] = useState<{
    ownerId: string;
    address: string;
    signalAge: number | null;
    result: HealthReport;
  }>();
  const [busy, setBusy] = useState(false);
  const [connection, setConnection] =
    useState<Awaited<ReturnType<typeof checkConnection>>>();
  const [error, setError] = useState("");
  const current =
    report?.ownerId === user.id && report.address === data.settings.streamlitUrl
      ? report.result
      : undefined;

  async function check() {
    setBusy(true);
    setConnection(undefined);
    setError("");
    setReport(undefined);
    try {
      const [probe, report] = await Promise.allSettled([
        checkConnection(),
        api<HealthReport>("system/health"),
      ]);
      setConnection(probe.status === "fulfilled" ? probe.value : null);
      if (report.status === "rejected") throw report.reason;
      setReport({
        ownerId: user.id,
        address: data.settings.streamlitUrl,
        signalAge: lastSignalAge(),
        result: report.value,
      });
    } catch {
      setError(
        "Pemeriksaan gagal. Periksa koneksi Anda dan coba lagi sebentar.",
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <section
      className="glass settings-card system-settings"
      aria-label="Koneksi layanan"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="row">
            <Activity size={19} aria-hidden /> Koneksi layanan
          </h2>
          <p className="small muted mt-2">{syncStatus}</p>
          <p className="small muted mt-2">
            Jika belum ada tugas stok terbaru, pemeriksaan memakai satu barang
            contoh.
          </p>
        </div>
        <Button type="button" busy={busy} onClick={check}>
          {busy ? "Memeriksa…" : current ? "Periksa lagi" : "Periksa koneksi"}
        </Button>
      </div>
      <FormError error={error} />
      <div role="status" aria-busy={busy}>
        {!busy && connection !== undefined && (
          <p className="small muted mt-4">
            {connection
              ? `API v1 · ${connection.name} · ${connection.elapsed} ms untuk memeriksa akses database.`
              : "API v1 belum terverifikasi. Periksa koneksi dan alamat server sebelum mengulang pemeriksaan."}
          </p>
        )}
        {busy && (
          <p className="small muted mt-4">
            Memeriksa akses laporan, layanan AI, dan antrean stok…
          </p>
        )}
        {current && report && (
          <>
            <ul className="mt-4 grid gap-4 sm:grid-cols-2">
              <li className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <strong>Pembaruan langsung</strong>
                  {report.signalAge === null ? (
                    <Badge tone="warning">Perlu diperiksa</Badge>
                  ) : (
                    <Badge tone="success">Sinyal diterima</Badge>
                  )}
                </div>
                <p className="small muted mt-2">
                  {report.signalAge === null
                    ? "Saat diperiksa, tab ini belum menerima sinyal baru. Periksa jaringan dan coba lagi setelah 30 detik."
                    : `Tab ini menerima sinyal server ${Math.floor(report.signalAge / 1000)} detik sebelum pemeriksaan selesai.`}
                </p>
              </li>
              {current.checks.map(({ name, status, detail, recovery }) => (
                <li key={name} className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <strong>{name}</strong>
                    <Badge tone={labels[status][1]}>{labels[status][0]}</Badge>
                  </div>
                  <p className="small muted mt-2">{detail}</p>
                  {recovery === "open-dashboard" && (
                    <a
                      className="button secondary mt-2"
                      href={
                        streamlitOrigin + "/?embed=true&laporan=Arsip+penjualan"
                      }
                      target="_blank"
                      rel="noopener noreferrer"
                    >
                      Buka dasbor di tab baru
                    </a>
                  )}
                </li>
              ))}
            </ul>
            {current.genai && (
              <div className="mt-4 border-t border-current/15 pt-4">
                <div className="flex flex-wrap items-center gap-2">
                  <strong>Riwayat GenAI akun Anda</strong>
                  {current.genai.status === "stored" ? (
                    <Badge tone="success">Tersimpan</Badge>
                  ) : (
                    <Badge>Belum terverifikasi</Badge>
                  )}
                </div>
                <p className="small muted mt-2">
                  {current.genai.status === "stored" ? (
                    <>
                      Ada {current.genai.count} jawaban Gemini di riwayat.
                      Terakhir disimpan pada {dateLabel(current.genai.latest)}{" "}
                      pukul {timeLabel(current.genai.latest)} WIB.
                    </>
                  ) : current.genai.status === "unavailable" ? (
                    "Riwayat belum dapat dibaca. Coba periksa lagi."
                  ) : (
                    "Belum terlihat jawaban Gemini di riwayat. Coba pilih saran tentang cara menentukan jumlah restok di asisten, lalu periksa lagi."
                  )}
                </p>
                <p className="small muted mt-2">
                  Pemeriksaan membaca hingga 20 jawaban terbaru dalam 7 hari
                  terakhir tanpa mengirim pertanyaan baru.
                </p>
                <button
                  type="button"
                  className="text-link py-2"
                  aria-haspopup="dialog"
                  onClick={() => open({ kind: "assistant" })}
                >
                  Ke asisten bengkel
                </button>
              </div>
            )}
            <p className="small muted mt-4">
              Diperiksa pada {dateLabel(current.checkedAt)} pukul{" "}
              {timeLabel(current.checkedAt)} WIB.
            </p>
          </>
        )}
      </div>
    </section>
  );
}
