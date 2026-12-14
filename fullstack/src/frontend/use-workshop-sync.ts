"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { api } from "@/lib/client";
import { localDate } from "@/lib/format";
import type { Snapshot } from "@/lib/types";

export function useWorkshopSync(initialData: Snapshot) {
  const router = useRouter();
  const [data, setData] = useState(initialData);
  const [revision, setRevision] = useState(0);
  const [inboxUpdates, setInboxUpdates] = useState(0);
  const [refreshing, setRefreshing] = useState(false);
  const [syncStatus, setSyncStatus] = useState(
    "Menghubungkan pembaruan langsung…",
  );
  const lastDay = useRef(initialData.today);
  const needsRetry = useRef(false);
  const active = useRef<Promise<void> | undefined>(undefined);
  const queued = useRef(false);

  const refresh = useCallback(() => {
    const read = async () => {
      setRefreshing(true);
      try {
        const snapshot = await api<Snapshot>("snapshot?view=workspace");
        lastDay.current = snapshot.today;
        needsRetry.current = false;
        setData(snapshot);
        setRevision((n) => n + 1);
      } catch (error) {
        needsRetry.current = true;
        throw error;
      } finally {
        setRefreshing(false);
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
  }, []);

  useEffect(() => {
    let source: EventSource;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let lastSignal = 0;
    let mounted = true;
    const healthy = () =>
      source.readyState === EventSource.OPEN &&
      Date.now() - lastSignal < 45_000;
    // The server sends a heartbeat every 20 seconds. Poll the snapshot when
    // delivery stops, a read failed, or the reporting day changes in Jakarta.
    const signal = () => {
      lastSignal = Date.now();
    };
    const queue = () => {
      if (timer !== undefined) return;
      timer = setTimeout(() => {
        timer = undefined;
        if (document.hidden) {
          setInboxUpdates((n) => n + 1);
          return;
        }
        void refresh().then(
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
      source = new EventSource("/api/events");
      source.addEventListener("ready", () => {
        signal();
        setSyncStatus("Pembaruan langsung aktif");
        queue();
      });
      source.addEventListener("change", () => {
        signal();
        queue();
      });
      source.addEventListener("heartbeat", signal);
      source.addEventListener("expired", () => {
        source.close();
        router.replace("/login");
      });
      source.onerror = () =>
        setSyncStatus("Menghubungkan ulang · cadangan cek 30 detik");
    };
    const resume = () => {
      if (document.hidden) return;
      if (source.readyState === EventSource.CLOSED) connect();
      queue();
    };
    connect();
    const fallback = setInterval(() => {
      if (!document.hidden && source.readyState === EventSource.CLOSED)
        connect();
      if (!healthy() || needsRetry.current || lastDay.current !== localDate()) {
        queue();
      } else {
        // Reading an existing notification on another device doesn't emit a stock change.
        setInboxUpdates((n) => n + 1);
      }
    }, 30_000);
    document.addEventListener("visibilitychange", resume);
    window.addEventListener("online", resume);
    return () => {
      mounted = false;
      source.close();
      clearTimeout(timer);
      clearInterval(fallback);
      document.removeEventListener("visibilitychange", resume);
      window.removeEventListener("online", resume);
    };
  }, [refresh, router]);

  return {
    data,
    refresh,
    refreshing,
    revision,
    syncStatus,
    inboxRevision: revision + inboxUpdates,
  };
}
