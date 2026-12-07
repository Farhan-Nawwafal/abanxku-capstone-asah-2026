import { spawnSync } from "node:child_process";
const result = spawnSync(
  process.platform === "win32" ? "python" : "python3",
  ["scripts/package.py"],
  { stdio: "inherit" },
);
if (result.error)
  console.error(
    "Pengemasan membutuhkan Python 3. Instal Python atau gunakan git archive untuk ZIP kode.",
  );
process.exit(result.status ?? 1);
