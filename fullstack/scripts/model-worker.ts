import "dotenv/config";
import { db } from "../src/lib/db";
import { processModelJob } from "../src/lib/model-worker";
if (!process.env.MODEL_EXECUTABLE)
  throw new Error(
    "Configure MODEL_EXECUTABLE before starting the model worker.",
  );
let stopping = false;
process.on("SIGINT", () => {
  stopping = true;
});
process.on("SIGTERM", () => {
  stopping = true;
});
try {
  if (process.env.MODEL_QUEUE_REDIS_URL && !process.argv.includes("--once")) {
    const { startModelQueue } = await import("../src/lib/model-queue");
    const close = await startModelQueue(
      process.env.MODEL_QUEUE_REDIS_URL,
      processModelJob,
    );
    try {
      while (!stopping)
        await new Promise((resolve) => setTimeout(resolve, 500));
    } finally {
      await close();
    }
  } else
    do {
      const processed = await processModelJob();
      if (process.argv.includes("--once")) break;
      if (!processed) await new Promise((resolve) => setTimeout(resolve, 2000));
    } while (!stopping);
} finally {
  await db.$disconnect();
}
