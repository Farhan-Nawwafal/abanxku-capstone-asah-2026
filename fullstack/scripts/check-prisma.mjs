import { spawnSync } from "node:child_process";

// Validate and generate with no database URL, including in local env files.
const env = { ...process.env, PRISMA_SCHEMA_ONLY: "1" };
delete env.DATABASE_URL;
for (const command of ["validate", "generate"]) {
  const result = spawnSync(
    process.execPath,
    ["node_modules/prisma/build/index.js", command],
    {
      env,
      stdio: "inherit",
    },
  );
  if (result.status !== 0) process.exit(result.status ?? 1);
}
console.log(
  "Prisma schema and client verified without DATABASE_URL or a database connection.",
);
