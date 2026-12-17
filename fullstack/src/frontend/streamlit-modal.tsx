"use client";

import { useEffect, useRef, useState } from "react";
import { ArrowUpRight, RefreshCw } from "lucide-react";
import { api } from "@/lib/client";
import { analysisFromReport, streamlitOrigin, streamlitReportUrl, type AnalysisSelection } from "@/lib/streamlit";
import { Modal } from "./ui";

type Ticket = { proof: string; expiresAt: number };
const reports = ["Kinerja penjualan", "Persediaan saat ini", "Arsip penjualan", "Arsip dan penjualan baru"];
const filters = new Set(["laporan", "sales_period", "archive_period", "combined_period", "kategori", "status", "barang", "tema"]);

// Only accept report filters. The frame cannot choose a different destination.
function reportLink(address: string, query: unknown) {
  if (typeof query !== "string" || query.length > 4096) return;
  const params = new URLSearchParams(query);
  const name = params.get("laporan");
  if (!name || !reports.includes(name)) return;
  const url = new URL(address);
  url.search = "";
  for (const [key, value] of params) {
    if (filters.has(key)) url.searchParams.append(key, value);
  }
  return url.href;
}

export function StreamlitModal({ address, revision, selection, onClose }: {
  address: string;
  revision: number;
  selection: AnalysisSelection;
  onClose: (filters?: AnalysisSelection) => void;
}) {
  const trusted = new URL(address).origin === streamlitOrigin;
  const [src, setSrc] = useState(() => trusted ? streamlitReportUrl(address, selection, true) : undefined);
  const initialLink = trusted ? streamlitReportUrl(address, selection) : address;
  const [link, setLink] = useState(initialLink);
  const [reload, setReload] = useState(0);
  const [error, setError] = useState("");
  const frame = useRef<HTMLIFrameElement>(null);
  const wakeReport = useRef<(() => void) | undefined>(undefined);
  const query = trusted ? new URL(link).searchParams : undefined;
  const report = query?.get("laporan");
  const next = query ? analysisFromReport(query, selection) : undefined;
  const item = query?.get("barang");
  const note = !next
    ? ""
    : next.source === "historical"
      ? "Saat ditutup, Analisis mengikuti tanggal, kategori, dan status." +
        (item && item !== "Semua barang dan jasa" ? " Filter barang hanya berlaku di Streamlit." : "")
      : "Saat ditutup, Analisis mengikuti tanggal penjualan.";

  // No report data or credentials cross frames on a workspace update.
  // Only wake the same, still-authorized report. Streamlit reads the DB again.
  useEffect(() => {
    const wake = wakeReport.current;
    if (!wake) return;
    const timer = window.setTimeout(() => {
      if (wakeReport.current === wake) wake();
    }, 350);
    return () => window.clearTimeout(timer);
  }, [revision]);

  useEffect(() => {
    if (!src) return;
    let timer: number | undefined;
    let active = true;
    let pending = false;
    let current: { source: Window; challenge: string } | undefined;

    // Community Cloud renders Streamlit inside one additional, same-origin frame.
    function belongsToDialog(source: Window) {
      const outer = frame.current?.contentWindow;
      return outer && (source === outer || source.parent === outer);
    }

    async function authorize(request: { source: Window; challenge: string }) {
      pending = true;
      wakeReport.current = undefined;
      window.clearTimeout(timer);
      try {
        const ticket = await api<Ticket>("streamlit/authorize", "POST", { challenge: request.challenge });
        if (!active || current !== request || !belongsToDialog(request.source)) return;
        request.source.postMessage({
          type: "yonk:report-access",
          challenge: request.challenge,
          proof: ticket.proof,
          expiresAt: ticket.expiresAt,
        }, streamlitOrigin);
        wakeReport.current = () => {
          if (!active || current !== request || Date.now() >= ticket.expiresAt ||
              !belongsToDialog(request.source)) return;
          request.source.postMessage({
            type: "yonk:report-refresh",
            challenge: request.challenge,
          }, streamlitOrigin);
        };
        setError("");
        timer = window.setTimeout(() => void authorize(request), 240_000);
      } catch {
        if (active && current === request) {
          setError("Akses Pemilik belum dapat diverifikasi. Muat ulang dasbor atau buka di tab baru.");
        }
      } finally {
        if (current === request) pending = false;
      }
    }

    function receive(event: MessageEvent) {
      if (event.origin !== streamlitOrigin || !event.source || !("parent" in event.source)) return;
      const source = event.source;
      if (!belongsToDialog(source)) return;
      if (event.data?.type === "yonk:report-view") {
        const next = reportLink(address, event.data.query);
        if (next) {
          setLink(next);
          if (new URL(next).searchParams.get("laporan") === "Arsip penjualan") {
            current = undefined;
            pending = false;
            wakeReport.current = undefined;
            window.clearTimeout(timer);
            setError("");
          }
        }
        return;
      }
      if (event.data?.type !== "yonk:report-request") return;
      const challenge = event.data.challenge;
      if (typeof challenge !== "string" || !/^[a-f0-9]{64}$/.test(challenge)) return;
      if (pending && current?.source === source && current.challenge === challenge) return;
      current = { source, challenge };
      void authorize(current);
    }

    window.addEventListener("message", receive);
    return () => {
      active = false;
      wakeReport.current = undefined;
      window.clearTimeout(timer);
      window.removeEventListener("message", receive);
    };
  }, [address, src, reload]);

  return (
    <Modal
      title="Dasbor Streamlit"
      description={trusted ? [report, note].filter(Boolean).join(" · ") : "Dasbor eksternal"}
      wide
      onClose={() => onClose(next)}
      actions={
        <div className="streamlit-actions">
          {trusted && (
            <button
              type="button"
              className="icon-button"
              title="Muat ulang dasbor"
              aria-label="Muat ulang dasbor"
              onClick={() => {
                setError("");
                const url = new URL(link);
                url.searchParams.set("embed", "true");
                url.searchParams.set("embed_options", "show_toolbar");
                setSrc(url.href);
                setReload((value) => value + 1);
              }}
            >
              <RefreshCw size={16} />
            </button>
          )}
          <a href={link} className="button secondary" target="_blank" rel="noopener noreferrer">
            Buka di tab baru <ArrowUpRight size={16} />
          </a>
        </div>
      }
    >
      {error && <p role="alert" className="streamlit-error">{error}</p>}
      {src ? (
        <iframe
          key={reload}
          ref={frame}
          className="streamlit-frame"
          title="Dasbor kinerja Bengkel Terus Jaya Motor"
          allow={`clipboard-write ${streamlitOrigin}`}
          referrerPolicy="no-referrer"
          src={src}
        />
      ) : (
        <p>Alamat ini berada di luar dasbor tim. Pilih <strong>Buka di tab baru</strong> untuk melihatnya.</p>
      )}
    </Modal>
  );
}
