import { PrismaClient } from "@/generated/prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";
const globalDatabase = globalThis as unknown as { prisma?: PrismaClient };
export const db =
  globalDatabase.prisma ??
  new PrismaClient({
    // A bounded burst of 100 requests can wait longer than Prisma's 2s default.
    // Keep the pool at 10 connections and bound both acquisition and execution.
    transactionOptions: { maxWait: 10000, timeout: 15000 },
    adapter: new PrismaPg({
      connectionString: process.env.DATABASE_URL,
      max: 10,
      connectionTimeoutMillis: 10000,
      statement_timeout: 15000,
      idle_in_transaction_session_timeout: 15000,
      application_name: "yonk-api",
    }),
  });
if (process.env.NODE_ENV !== "production") globalDatabase.prisma = db;
