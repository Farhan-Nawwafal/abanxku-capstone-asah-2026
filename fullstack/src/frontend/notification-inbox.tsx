"use client";
import Link from "next/link";
import { Volume2 } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { api } from "@/lib/client";
import { dateLabel, timeLabel } from "@/lib/format";
import { Button, Badge, CompactIconButton, Empty, FormError } from "./ui";
import { StockAttention } from "./stock-attention";
import type { Serialized } from "@/lib/types";
import type { inbox } from "@/backend/notifications";
export type InboxData = Serialized<Awaited<ReturnType<typeof inbox>>>;

let audio: AudioContext | undefined;
async function prepareSound() {
  try {
    audio ??= new AudioContext();
    if (audio.state !== "running") await audio.resume();
    return audio;
  } catch {
    /* A visual notification is always available. */
  }
}
function playChime(context: AudioContext, assignment: boolean) {
  if (context.state !== "running") return;
  const notes = assignment ? [440, 554.37, 659.25] : [523.25, 659.25];
  const t = context.currentTime;
  for (const [index, frequency] of notes.entries()) {
    const start = t + 0.16 * index;
    const tone = context.createOscillator(),
      volume = context.createGain();
    tone.type = "sine";
    tone.frequency.value = frequency;
    volume.gain.setValueAtTime(0.001, start);
    volume.gain.exponentialRampToValueAtTime(0.055, start + 0.035);
    volume.gain.exponentialRampToValueAtTime(0.001, start + 0.3);
    tone.connect(volume).connect(context.destination);
    tone.onended = () => {
      tone.disconnect();
      volume.disconnect();
    };
    tone.start(start);
    tone.stop(start + 0.31);
  }
}

export function useInbox(
  userId: string,
  revision: number,
  notify: (text: string, error?: boolean) => void,
) {
  const [data, setData] = useState<InboxData>({ items: [], unread: 0 });
  const [error, setError] = useState("");
  const preferenceKey = "yonk-assignment-sound-" + userId;
  const soundEnabled = useRef(true);
  const lastChime = useRef(-Infinity);
  const [sound, setSound] = useState(true);
  useEffect(() => {
    const arm = () => {
      if (soundEnabled.current && audio?.state !== "running")
        void prepareSound();
    };
    try {
      soundEnabled.current = localStorage.getItem(preferenceKey) !== "off";
    } catch {}
    const frame = requestAnimationFrame(() => setSound(soundEnabled.current));
    window.addEventListener("pointerdown", arm);
    window.addEventListener("keydown", arm);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("pointerdown", arm);
      window.removeEventListener("keydown", arm);
    };
  }, [preferenceKey]);
  function changeSound(value: boolean) {
    soundEnabled.current = value;
    setSound(value);
    try {
      localStorage.setItem(preferenceKey, value ? "on" : "off");
    } catch {}
    if (value) void prepareSound();
  }
  const seen = useRef(new Set<string>());
  const initialized = useRef(false);
  useEffect(() => {
    let active = true;
    api<InboxData>("notifications")
      .then((result) => {
        if (!active) return;
        const fresh = result.items.filter(
          (n) => !n.readAt && !seen.current.has(n.id),
        );
        seen.current = new Set(result.items.map((n) => n.id));
        if (initialized.current && fresh.length) {
          // Multiple events from one payment may arrive together.
          if (
            soundEnabled.current &&
            audio?.state === "running" &&
            performance.now() - lastChime.current > 1500
          ) {
            lastChime.current = performance.now();
            playChime(
              audio,
              fresh.some((n) => n.eventKey.includes(":assignment:")),
            );
          }
          const latest = fresh[0];
          notify(
            fresh.length > 1
              ? `${fresh.length} pemberitahuan baru. ${latest.title}. Buka lonceng untuk detail.`
              : `${latest.title}. ${latest.body}`,
            latest.severity === "danger",
          );
        }
        initialized.current = true;
        setData(result);
        setError("");
      })
      .catch(() => {
        if (active)
          setError("Pemberitahuan belum dapat dimuat. Coba muat ulang.");
      });
    return () => {
      active = false;
    };
  }, [userId, revision, notify]);
  return { data, error, setData, sound, changeSound };
}

export function NotificationInbox({
  data,
  error,
  onRead,
  sound,
  onSound,
  onClose,
}: {
  data: InboxData;
  error: string;
  sound: boolean;
  onSound: (value: boolean) => void;
  onRead: (id?: string) => Promise<void>;
  onClose: () => void;
}) {
  const [filter, setFilter] = useState("all");
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState("");
  const items = data.items.filter(
    (n) =>
      filter === "all" ||
      (filter === "unread" ? !n.readAt : n.source === "MODEL"),
  );
  async function read(id?: string) {
    setBusy(true);
    setFailure("");
    try {
      await onRead(id);
    } catch {
      setFailure("Status baca belum tersimpan. Coba lagi.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="stack">
      <div className="button-row inbox-sound">
        <label className="row">
          <input
            type="checkbox"
            checked={sound}
            onChange={(e) => onSound(e.target.checked)}
          />{" "}
          Bunyi pemberitahuan
        </label>
        <CompactIconButton
          icon={Volume2}
          label="Coba nada"
          onClick={async () => {
            const context = await prepareSound();
            if (context) playChime(context, false);
            else
              setFailure(
                "Suara belum dapat diputar. Periksa izin audio dan volume perangkat.",
              );
          }}
        />
      </div>
      <StockAttention />
      <div className="button-row">
        <select
          aria-label="Filter pemberitahuan"
          value={filter}
          onChange={(e) => setFilter(e.target.value)}
        >
          <option value="all">Semua pemberitahuan</option>
          <option value="unread">Belum dibaca</option>
          <option value="model">Hasil model AI</option>
        </select>
        <Button disabled={busy || !data.unread} onClick={() => read()}>
          Tandai semua dibaca
        </Button>
      </div>
      <FormError error={error || failure} />
      {!items.length && !error && (
        <Empty
          title="Belum ada pemberitahuan"
          text="Pembaruan yang sesuai dengan pekerjaan Anda akan tampil di sini."
        />
      )}
      {items.map((n) => (
        <article key={n.id} className="glass p-4 stack">
          <div className="row space-between">
            <Badge
              tone={
                n.severity === "danger"
                  ? "danger"
                  : n.severity === "warning"
                    ? "warning"
                    : "info"
              }
            >
              {n.source === "MODEL" ? "Model AI" : "Operasional"}
            </Badge>
            {!n.readAt && <span className="small">Baru</span>}
          </div>
          <strong>{n.title}</strong>
          <p className="small">{n.body}</p>
          <small className="muted">
            {dateLabel(n.createdAt)} · {timeLabel(n.createdAt)}
            {n.modelVersion ? ` · ${n.modelVersion}` : ""}
          </small>
          <div className="button-row">
            <Link
              className="button secondary"
              href={n.href}
              onClick={() => {
                void read(n.id);
                onClose();
              }}
            >
              Buka {n.category}
            </Link>
            {!n.readAt && (
              <Button disabled={busy} onClick={() => read(n.id)}>
                Tandai dibaca
              </Button>
            )}
          </div>
        </article>
      ))}
      {data.items.length === 100 && (
        <p className="small muted">Menampilkan 100 pemberitahuan terbaru.</p>
      )}
    </div>
  );
}
