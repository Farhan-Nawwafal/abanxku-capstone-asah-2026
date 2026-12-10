import nextEnv from "@next/env";
import { defineConfig } from "prisma/config";
if (!process.env.PRISMA_SCHEMA_ONLY)
  nextEnv.loadEnvConfig(process.cwd(), process.env.NODE_ENV !== "production");
export default defineConfig({
  schema: "prisma/schema.prisma",
  migrations: { path: "prisma/migrations", seed: "tsx prisma/seed.ts" },
  // Client generation is schema-only. Commands that access a database require
  // DATABASE_URL explicitly; never silently connect to a fallback database.
  datasource: { url: process.env.DATABASE_URL },
});
