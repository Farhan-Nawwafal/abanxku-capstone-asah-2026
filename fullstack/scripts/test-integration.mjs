import "dotenv/config";
import { spawnSync } from "node:child_process";
import { prepareFixture } from "./test-fixture.mjs";

const { db, env } = await prepareFixture("integration");
await db.end();
env.INTEGRATION_TEST_DATABASE = "true";
for (const args of [
  ["node_modules/prisma/build/index.js", "migrate", "deploy"],
  ["node_modules/tsx/dist/cli.mjs", "--test", "tests/database.integration.ts"],
]) {
  const result = spawnSync(process.execPath, args, { env, stdio: "inherit" });
  if (result.status !== 0) process.exit(result.status ?? 1);
}
