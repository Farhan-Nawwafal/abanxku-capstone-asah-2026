import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { closeRedisLimiter, redisRateCount } from "../src/backend/redis-limit";
import { startModelQueue } from "../src/backend/model-queue";

const redisUrl = process.env.TEST_REDIS_URL;
if (
  !redisUrl ||
  new URL(redisUrl).hostname !== "127.0.0.1" ||
  new URL(redisUrl).pathname !== "/14"
)
  throw new Error("Gunakan database Redis fixture pada loopback, database 14.");
try {
  const key = randomUUID();
  const counts = await Promise.all(
    Array.from({ length: 12 }, () => redisRateCount(redisUrl, key)),
  );
  assert.deepEqual(
    counts.sort((a, b) => a - b),
    Array.from({ length: 12 }, (_, i) => i + 1),
  );
  let processed = false;
  const stop = await startModelQueue(redisUrl, async () => {
    processed = true;
    return false;
  });
  try {
    for (let i = 0; !processed && i < 100; i++)
      await new Promise((resolve) => setTimeout(resolve, 100));
    assert.ok(processed, "Worker should receive its scheduled job");
  } finally {
    await stop();
  }
  console.log("PASS Redis atomic rate counter and BullMQ job delivery");
} finally {
  await closeRedisLimiter();
}
