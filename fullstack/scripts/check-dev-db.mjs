import env from "@next/env";
import { spawnSync } from "node:child_process";

// Match the database chosen by next dev, including .env.development.local.
env.loadEnvConfig(process.cwd(), true);
const check = spawnSync(
  process.execPath,
  ["node_modules/prisma/build/index.js", "migrate", "status"],
  { stdio: "pipe", encoding: "utf8" },
);
if (check.status !== 0) {
  console.error(check.stdout); // tambahkan
  console.error(check.stderr); // tambahkan
  console.error(
    "Database pengembangan belum siap. Periksa koneksi PostgreSQL, lalu jalankan npm run db:migrate sebelum npm run dev.",
  );
  process.exit(check.status ?? 1);
}
