import env from "@next/env";
import { spawnSync } from "node:child_process";

// Match the database chosen by next dev, including .env.development.local.
env.loadEnvConfig(process.cwd(), true);
// The Express process owns the database in a split deployment.
if (process.env.API_ORIGIN) process.exit(0);
const check = spawnSync(
  process.execPath,
  ["node_modules/prisma/build/index.js", "migrate", "status"],
  { stdio: "pipe", encoding: "utf8" },
);
if (check.status !== 0) {
  const prismaCode = (check.stdout + "\n" + check.stderr).match(/\bP\d{4}\b/)?.[0];
  if (prismaCode) console.error("Kode pemeriksaan Prisma", prismaCode);
  console.error(
    "Database pengembangan belum siap. Periksa koneksi PostgreSQL, lalu jalankan npm run db:migrate sebelum npm run dev.",
  );
  process.exit(check.status ?? 1);
}
