import { spawnSync } from "node:child_process";
const commands =
  process.platform === "win32"
    ? [["py", "-3"], ["python"]]
    : [["python3"], ["python"]];
for (const [command, ...flags] of commands) {
  const probe = spawnSync(
    command,
    [...flags, "-c", "import sys; sys.exit(sys.version_info < (3, 9))"],
    {
      stdio: "ignore",
      windowsHide: true,
    },
  );
  if (probe.status !== 0) continue;
  const run = spawnSync(
    command,
    [...flags, "scripts/package.py", ...process.argv.slice(2)],
    {
      stdio: "inherit",
      windowsHide: true,
    },
  );
  process.exit(run.status ?? 1);
}
console.error("Pengemasan memerlukan Python 3.9 atau lebih baru.");
process.exit(1);
