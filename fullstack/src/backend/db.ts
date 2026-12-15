import { PrismaClient } from "@/generated/prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";
import { attachDatabasePool } from "@vercel/functions/db-connections";
import { Pool } from "pg";
const globalDatabase = globalThis as unknown as { prisma?: PrismaClient };

function createDatabase() {
  const serverless = process.env.VERCEL === "1";
  const options = {
    connectionString: process.env.DATABASE_URL,
    max: serverless ? 4 : 10,
    idleTimeoutMillis: serverless ? 5000 : 10000,
    connectionTimeoutMillis: 10000,
    statement_timeout: 15000,
    idle_in_transaction_session_timeout: 15000,
    application_name: "yonk-api",
  };
  let adapter: PrismaPg;
  if (serverless) {
    const pool = new Pool(options);
    attachDatabasePool(pool);
    adapter = new PrismaPg(pool, { disposeExternalPool: true });
  } else {
    adapter = new PrismaPg(options);
  }
  return new PrismaClient({
    // Bound both the wait for a connection and time spent inside a transaction.
    transactionOptions: { maxWait: 10000, timeout: 15000 },
    adapter,
  });
}

export const db = (globalDatabase.prisma ??= createDatabase());
