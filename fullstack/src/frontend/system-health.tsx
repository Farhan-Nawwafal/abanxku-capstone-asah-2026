"use client";

import { useState } from "react";
import { Activity } from "lucide-react";
import type { HealthReport } from "@/backend/system-health";
import { api } from "@/lib/client";
import { dateLabel, timeLabel } from "@/lib/format";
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
  const { syncStatus, data } = useWorkshop();
  const [report, setReport] = useState<HealthReport>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [address, setAddress] = useState("");
  const current = address === data.settings.streamlitUrl ? report : undefined;

  async function check() {
    setBusy(true);
    setError("");
    setReport(undefined);
    try {
      const response = await api<HealthReport>("system/health");
      setAddress(data.settings.streamlitUrl);
      setReport(response);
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
              {current.checks.map(({ name, status, detail }) => (
                <li key={name} className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <strong>{name}</strong>
                    <Badge tone={labels[status][1]}>{labels[status][0]}</Badge>
                  </div>
                  <p className="small muted mt-2">{detail}</p>
                </li>
              ))}
            </ul>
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
