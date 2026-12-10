import { Redis } from "ioredis";
import { AppError } from "../lib/errors";

let client: Redis | undefined;
export async function closeRedisLimiter() {
  if (client) await client.quit();
  client = undefined;
}
// Set expiry in the same operation as the first increment, including on retries.
const increment =
  "local n=redis.call('INCR',KEYS[1]); if n==1 then redis.call('PEXPIRE',KEYS[1],ARGV[1]) end; return n";

export async function redisRateCount(url: string, key: string) {
  if (!client) {
    client = new Redis(url, {
      connectTimeout: 2000,
      commandTimeout: 2000,
      maxRetriesPerRequest: 1,
    });
    client.on("error", () => {
      /* Requests report service availability without connection details. */
    });
  }
  try {
    return Number(
      await client.eval(increment, 1, "yonk:limit:" + key, 15 * 60 * 1000),
    );
  } catch {
    throw new AppError(
      "Pembatas akses sementara tidak tersedia. Coba kembali sebentar lagi.",
      503,
    );
  }
}
