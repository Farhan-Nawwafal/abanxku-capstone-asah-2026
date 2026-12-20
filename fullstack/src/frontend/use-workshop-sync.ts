"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { api, apiPath } from "@/lib/client";
import { AppError } from "@/lib/errors";
import { clearCheckoutStorage } from "@/lib/checkout-session";
import { localDate } from "@/lib/format";
import type { Snapshot } from "@/lib/types";

// Both inputs are JSON payloads. Stop at the first change instead of allocating
// two large strings for the whole catalog on the browser's main thread.
function samePayload(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (!a || !b || typeof a !== "object" || typeof b !== "object") return false;
  if (Array.isArray(a)) {
    if (!Array.isArray(b) || a.length !== b.length) return false;
    for (let i = 0; i < a.length; i++) {
      if (!samePayload(a[i], b[i])) return false;
    }
    return true;
  }
  if (Array.isArray(b)) return false;
  const left = a as Record<string, unknown>;
  const right = b as Record<string, unknown>;
  const keys = Object.keys(left);
  if (keys.length !== Object.keys(right).length) return false;
  for (const key of keys) {
    if (!samePayload(left[key], right[key])) return false;
  }
  return true;
}

export function useWorkshopSync(initialData: Snapshot) {
  const router = useRouter();
  const [data, setData] = useState(initialData);
  const [revision, setRevision] = useState(0);
  const [lastSynced, setLastSynced] = useState<Date | null>(null);
  const [offline, setOffline] = useState(false);
  const [readFailed, setReadFailed] = useState(false);
  const [inboxUpdates, setInboxUpdates] = useState(0);
  const [syncStatus, setSyncStatus] = useState(
    "Menghubungkan pembaruan langsung…",
  );
  const lastDay = useRef(initialData.today);
  const needsRetry = useRef(false);
  const active = useRef<Promise<void> | undefined>(undefined);
  const queued = useRef(false);
  const scheduled = useRef<ReturnType<typeof setTimeout> | undefined>(
    undefined,
  );
  const initial = useRef<Snapshot | undefined>(initialData);
  const products = useRef(initialData.products);
  const dirty = useRef(false);

  const readWorkspace = useCallback((initialCheck = false) => {
    // A foreground read also covers any change already waiting for the timer.
    clearTimeout(scheduled.current);
    scheduled.current = undefined;
    dirty.current = false;
    const read = async () => {
      try {
        const snapshot = await api<Snapshot>("snapshot?view=workspace");
        lastDay.current = snapshot.today;
        setLastSynced(new Date());
        setReadFailed(false);
        needsRetry.current = false;
        // Close the SSR-to-subscription gap, but don't reload every open list
        // on an identical first snapshot. Later events may affect history only.
        const first = initial.current;
        initial.current = undefined;
        // A cash or staffing event needn't rebuild inventory filters and indexes.
        if (samePayload(products.current, snapshot.products)) {
          snapshot.products = products.current;
          if (initialCheck && first && samePayload(first, snapshot)) return;
        } else {
          products.current = snapshot.products;
        }
        setData(snapshot);
        setRevision((n) => n + 1);
      } catch (error) {
        if (error instanceof AppError && error.status === 401) {
          clearCheckoutStorage();
          router.replace("/login");
        }
        needsRetry.current = true;
        setReadFailed(true);
        throw error;
      }
    };
    const start = () => {
      queued.current = false;
      const request = read();
      active.current = request;
      const finish = () => {
        if (active.current === request) active.current = undefined;
      };
      void request.then(finish, finish);
      return request;
    };
    if (!active.current) return start();
    // A change may have committed after the in-flight snapshot was read.
    // All callers in that batch wait for one fresh read, even if the prior one fails.
    if (!queued.current) {
      queued.current = true;
      active.current = active.current.then(start, start);
    }
    return active.current;
  }, [router]);
  const refresh = useCallback(() => readWorkspace(), [readWorkspace]);

  useEffect(() => {
    let source: EventSource;
    let lastSignal = 0;
    let mounted = true;
    let connectedOnce = false;
    let online = navigator.onLine;
    const healthy = () =>
      source.readyState === EventSource.OPEN &&
      Date.now() - lastSignal < 45_000;
    // The server sends a heartbeat every 20 seconds. Poll the snapshot when
    // delivery stops, a read failed, or the reporting day changes in Jakarta.
    const signal = () => {
      lastSignal = Date.now();
    };
    const queue = (initialCheck = false) => {
      if (!initialCheck) dirty.current = true;
      if (!online) return;
      if (scheduled.current !== undefined) return;
      scheduled.current = setTimeout(() => {
        scheduled.current = undefined;
        if (document.hidden) {
          dirty.current = true;
          setInboxUpdates((n) => n + 1);
          return;
        }
        const compareInitial = !dirty.current && !active.current;
        void readWorkspace(compareInitial).then(
          () => {
            if (mounted && healthy()) setSyncStatus("Pembaruan langsung aktif");
          },
          () => {
            if (mounted)
              setSyncStatus("Koneksi terputus · mencoba kembali otomatis");
          },
        );
      }, 180);
    };
    const connect = () => {
      source?.close();
      source = new EventSource(apiPath("events"));
      source.addEventListener("ready", () => {
        signal();
        setSyncStatus("Pembaruan langsung aktif");
        queue(!connectedOnce);
        connectedOnce = true;
      });
      source.addEventListener("change", () => {
        signal();
        queue();
      });
      source.addEventListener("heartbeat", signal);
      source.addEventListener("expired", () => {
        source.close();
        clearCheckoutStorage();
        router.replace("/login");
      });
      source.onerror = () =>
        setSyncStatus("Menghubungkan ulang · cadangan cek 30 detik");
    };
    const disconnected = () => {
      online = false;
      setOffline(true);
      dirty.current = true;
      clearTimeout(scheduled.current);
      scheduled.current = undefined;
      source?.close();
    };
    const resume = (event: Event) => {
      if (event.type === "online") {
        online = true;
        setOffline(false);
        setSyncStatus("Menghubungkan pembaruan langsung…");
      }
      if (!online || document.hidden) return;
      if (!source || source.readyState === EventSource.CLOSED) connect();
      if (
        event.type === "online" ||
        dirty.current ||
        !healthy() ||
        needsRetry.current ||
        lastDay.current !== localDate()
      )
        queue();
    };
    if (online) connect();
    else queueMicrotask(() => { if (mounted && !online) disconnected(); });
    const fallback = setInterval(() => {
      if (!online || document.hidden) return;
      if (!source || source.readyState === EventSource.CLOSED)
        connect();
      else if (source.readyState === EventSource.OPEN && !healthy()) {
        setSyncStatus("Menghubungkan ulang · cadangan cek 30 detik");
        connect();
      }
      if (!healthy() || needsRetry.current || lastDay.current !== localDate()) {
        queue();
      } else {
        // Reading an existing notification on another device doesn't emit a stock change.
        setInboxUpdates((n) => n + 1);
      }
    }, 30_000);
    document.addEventListener("visibilitychange", resume);
    window.addEventListener("online", resume);
    window.addEventListener("offline", disconnected);
    return () => {
      mounted = false;
      source?.close();
      clearTimeout(scheduled.current);
      scheduled.current = undefined;
      clearInterval(fallback);
      document.removeEventListener("visibilitychange", resume);
      window.removeEventListener("online", resume);
      window.removeEventListener("offline", disconnected);
    };
  }, [readWorkspace, router]);

  return {
    data,
    refresh,
    revision,
    lastSynced,
    syncStatus: offline ? "Luring" : readFailed ? "Data belum diperbarui" : syncStatus,
    inboxRevision: revision + inboxUpdates,
  };
}
