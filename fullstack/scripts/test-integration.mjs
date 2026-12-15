import "dotenv/config";
import { Client } from "pg";
import { spawnSync } from "node:child_process";

const target = new URL(
  process.env.TEST_DATABASE_URL || process.env.DATABASE_URL || "",
);
if (!process.env.TEST_DATABASE_URL) target.pathname += "_test";
const name = target.pathname.slice(1);
if (!/^[a-zA-Z0-9_]+_test$/.test(name))
  throw new Error(
    "Integration tests require a separate database ending in _test.",
  );
const adminUrl = new URL(target);
adminUrl.pathname = "/postgres";
const admin = new Client({ connectionString: adminUrl.toString() });
await admin.connect();
if (
  !(await admin.query("SELECT 1 FROM pg_database WHERE datname = $1", [name]))
    .rowCount
) {
  await admin.query(`CREATE DATABASE "${name}"`);
}
await admin.end();
const env = {
  ...process.env,
  DATABASE_URL: target.toString(),
  // Use the test doubles in each case, even if a workstation points to a live model.
  MODEL_SERVICE_URL: "",
  MODEL_SERVICE_ALLOWED_HOST: "",
  MODEL_SERVICE_TOKEN: "",
  MODEL_EXECUTABLE: "",
  INTEGRATION_TEST_DATABASE: "true",
};
for (const args of [
  ["node_modules/prisma/build/index.js", "migrate", "deploy"],
  ["node_modules/tsx/dist/cli.mjs", "--test", "tests/database.integration.ts"],
]) {
  const result = spawnSync(process.execPath, args, { env, stdio: "inherit" });
  if (result.status !== 0) process.exit(result.status ?? 1);
}
