"use client";

import { useState } from "react";
import { Activity } from "lucide-react";
import type { HealthReport } from "@/backend/system-health";
import { api } from "@/lib/client";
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
  const { syncStatus, data, user, open } = useWorkshop();
  const [report, setReport] = useState<{
    ownerId: string;
    address: string;
    result: HealthReport;
  }>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const current =
    report?.ownerId === user.id && report.address === data.settings.streamlitUrl
      ? report.result
      : undefined;

  async function check() {
    setBusy(true);
    setError("");
    setReport(undefined);
    try {
      const response = await api<HealthReport>("system/health");
      setReport({
        ownerId: user.id,
        address: data.settings.streamlitUrl,
        result: response,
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
        {busy && (
          <p className="small muted mt-4">
            Memeriksa akses laporan, layanan AI, dan antrean stok…
          </p>
        )}
        {current && (
          <>
            <ul className="mt-4 grid gap-4 sm:grid-cols-2">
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
                      href={streamlitOrigin + "/?embed=true&laporan=Arsip+penjualan"}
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
