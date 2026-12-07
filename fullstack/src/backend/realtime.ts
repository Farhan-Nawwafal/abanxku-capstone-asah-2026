import { Client } from "pg";
import { db } from "./db";
import { AppError } from "../lib/errors";

type Subscriber = {
  sessionId: string;
  userId: string;
  send: (event: string) => void;
  close: () => void;
};

/** One LISTEN connection per Node process. Events carry no private records. */
class RealtimeHub {
  private listeners = new Set<Subscriber>();
  private client?: Client;
  private connecting?: Promise<void>;
  private timer?: ReturnType<typeof setInterval>;
  private checking = false;

  private async connect() {
    if (this.client) return;
    if (this.connecting) return this.connecting;
    this.connecting = (async () => {
      const client = new Client({
        connectionString:
          process.env.SSE_DATABASE_URL || process.env.DATABASE_URL,
        connectionTimeoutMillis: 5000,
        application_name: "yonk-realtime",
      });
      client.on("error", () => this.shutdown());
      client.on("notification", () => {
        for (const listener of this.listeners) listener.send("change");
      });
      try {
        await client.connect();
        await client.query("LISTEN workshop_changes");
        this.client = client;
        this.timer = setInterval(() => void this.heartbeat(), 20000);
        this.timer.unref();
      } catch {
        await client.end().catch(() => {});
        throw new AppError(
          "Koneksi realtime belum tersedia. Coba kembali.",
          503,
        );
      }
    })().finally(() => {
      this.connecting = undefined;
    });
    return this.connecting;
  }

  async subscribe(listener: Subscriber) {
    if (
      this.listeners.size >= 1000 ||
      [...this.listeners].filter((item) => item.userId === listener.userId)
        .length >= 5
    )
      throw new AppError(
        "Batas tab realtime tercapai. Tutup tab yang tidak digunakan.",
        429,
      );
    this.listeners.add(listener);
    try {
      await this.connect();
    } catch (error) {
      this.listeners.delete(listener);
      throw error;
    }
    return () => {
      this.listeners.delete(listener);
      if (!this.listeners.size) this.shutdown();
    };
  }

  private async heartbeat() {
    if (this.checking) return;
    this.checking = true;
    try {
      const sessions = await db.session.findMany({
        where: {
          id: { in: [...new Set([...this.listeners].map((s) => s.sessionId))] },
          expiresAt: { gt: new Date() },
          user: { status: "ACTIVE" },
        },
        select: { id: true },
      });
      const valid = new Set(sessions.map((s) => s.id));
      for (const listener of [...this.listeners]) {
        if (valid.has(listener.sessionId)) listener.send("heartbeat");
        else {
          listener.send("expired");
          listener.close();
        }
      }
    } catch {
      this.shutdown();
    } finally {
      this.checking = false;
    }
  }

  private shutdown() {
    clearInterval(this.timer);
    const client = this.client;
    this.client = undefined;
    const listeners = [...this.listeners];
    this.listeners.clear();
    for (const listener of listeners) listener.close();
    void client?.end().catch(() => {});
  }
}
const processState = globalThis as unknown as {
  workshopRealtime?: RealtimeHub;
};
export const realtime = (processState.workshopRealtime ??= new RealtimeHub());
