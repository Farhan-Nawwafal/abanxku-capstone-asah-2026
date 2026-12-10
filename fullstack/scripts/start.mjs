import "dotenv/config";
import { cp, access } from "node:fs/promises";
import { spawn } from "node:child_process";
try {
  await access(".next/standalone/server.js");
} catch {
  console.error("Jalankan npm run build terlebih dahulu.");
  process.exit(1);
}
await cp("public", ".next/standalone/public", {
  recursive: true,
  force: false,
});
await cp(".next/static", ".next/standalone/.next/static", {
  recursive: true,
  force: false,
});
const child = spawn(process.execPath, [".next/standalone/server.js"], {
  env: {
    ...process.env,
    HOSTNAME: "127.0.0.1",
    PORT: process.env.PORT || "3000",
  },
  stdio: "inherit",
});
for (const signal of ["SIGINT", "SIGTERM"])
  process.on(signal, () => child.kill(signal));
child.on("exit", (code) => process.exit(code ?? 0));
