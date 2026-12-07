import { Queue, Worker } from "bullmq";

// Redis contains only wake-up messages. Jobs and recipients are committed in PostgreSQL.
export async function startModelQueue(
  redisUrl: string,
  processOne: () => Promise<boolean>,
) {
  const url = new URL(redisUrl);
  if (!["redis:", "rediss:"].includes(url.protocol))
    throw new Error("Gunakan URL Redis atau Redis TLS untuk antrean model.");
  const connection = {
    host: url.hostname,
    port: Number(url.port || 6379),
    ...(url.username && { username: decodeURIComponent(url.username) }),
    ...(url.password && { password: decodeURIComponent(url.password) }),
    db: Number(url.pathname.slice(1) || 0),
    ...(url.protocol === "rediss:" && { tls: {} }),
  };
  const queue = new Queue("yonk-model", { connection });
  queue.on("error", () =>
    console.error("Antrean model menunggu koneksi Redis."),
  );
  try {
    await queue.upsertJobScheduler(
      "process-pending",
      { every: 2000 },
      {
        name: "process-pending",
        data: {},
        opts: { removeOnComplete: true, removeOnFail: 20 },
      },
    );
  } catch (error) {
    await queue.close();
    throw error;
  }
  const worker = new Worker(
    "yonk-model",
    async () => {
      for (let i = 0; i < 4; i++) if (!(await processOne())) break;
    },
    { connection },
  );
  worker.on("error", () =>
    console.error("Worker model menunggu koneksi Redis."),
  );
  return async () => {
    try {
      await worker.close();
    } finally {
      await queue.close();
    }
  };
}
