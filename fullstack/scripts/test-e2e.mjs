import "dotenv/config";
import { Client } from "pg";
import { spawn, spawnSync } from "node:child_process";
import { cp, mkdir } from "node:fs/promises";
import { openSync, closeSync } from "node:fs";
import { randomUUID } from "node:crypto";

const target = new URL(process.env.DATABASE_URL);
target.pathname += "_ui_test";
const name = target.pathname.slice(1);
if (!/^[a-zA-Z0-9_]+_ui_test$/.test(name))
  throw new Error("Unsafe UI test database name");
const adminUrl = new URL(target);
adminUrl.pathname = "/postgres";
const admin = new Client({ connectionString: adminUrl.toString() });
await admin.connect();
if (
  !(await admin.query("SELECT 1 FROM pg_database WHERE datname = $1", [name]))
    .rowCount
)
  await admin.query(`CREATE DATABASE "${name}"`);
await admin.end();
const env = {
  ...process.env,
  DATABASE_URL: target.toString(),
  APP_URL: "http://localhost:3100",
  HOSTNAME: "127.0.0.1",
  PORT: "3100",
  DEMO_DATA: "true",
  SEED_ADMIN_EMAIL: "admin@example.test",
  SEED_ADMIN_NAME: "Pemilik Demo",
  SEED_ADMIN_PASSWORD: randomUUID(),
};
function run(args) {
  const result = spawnSync(process.execPath, args, { env, stdio: "inherit" });
  if (result.status !== 0)
    throw new Error(`Test preparation failed: ${args.join(" ")}`);
}
run(["node_modules/prisma/build/index.js", "migrate", "deploy"]);
const fixtureDb = new Client({ connectionString: target.toString() });
await fixtureDb.connect();
// All cleanup is confined to the explicitly named _ui_test database.
await fixtureDb.query(
  'TRUNCATE "WorkshopSettings", "AuditLog", "CashClose", "CashEntry", "WagePayment", "SaleLine", "Sale", "StockMovement", "Product", "Mechanic", "Session", "PasswordReset", "LoginAttempt", "User" CASCADE',
);
await fixtureDb.end();
run(["node_modules/tsx/dist/cli.mjs", "prisma/seed.ts"]);
await cp("public", ".next/standalone/public", {
  recursive: true,
  force: false,
});
await cp(".next/static", ".next/standalone/.next/static", {
  recursive: true,
  force: false,
});
await mkdir(".work/qa", { recursive: true });
const log = openSync(".work/qa/fixture-server.log", "w");
const server = spawn(process.execPath, [".next/standalone/server.js"], {
  env,
  stdio: ["ignore", log, log],
});
closeSync(log);
try {
  let ready = false;
  for (let attempt = 0; attempt < 30; attempt++) {
    try {
      ready = (await fetch(env.APP_URL + "/login")).ok;
    } catch {
      /* startup */
    }
    if (ready) break;
    await new Promise((resolve) => setTimeout(resolve, 500));
  }
  if (!ready) throw new Error("UI test server unavailable");
  if (process.argv.includes("--operation-previews")) {
    run(["scripts/check-operation-previews.mjs"]);
  } else if (process.argv.includes("--accounts-only")) {
    run(["scripts/check-account-privacy.mjs"]);
    process.exitCode = 0;
  } else {
    const securityOnly = process.argv.includes("--security-only");
    if (!process.argv.includes("--panels-only") && !securityOnly) {
      run(["scripts/check-workspace-tools.mjs"]);
      run(["scripts/check-flows.mjs"]);
      run(["scripts/check-secondary-flows.mjs"]);
      run(["scripts/check-design-revision.mjs"]);
    }
    if (!securityOnly) {
      run(["scripts/check-status-notch.mjs"]);
      run(["scripts/check-message-sidebar.mjs"]);
    }
    if (!process.argv.includes("--panels-only"))
      run(["scripts/check-security-load.mjs"]);
    if (!process.argv.includes("--panels-only"))
      run(["scripts/check-account-privacy.mjs"]);
    if (process.argv.includes("--full-ui")) {
      for (const script of [
        "check-ui",
        "check-auth-ui",
        "check-theme-ui",
        "check-runtime",
      ])
        run([`scripts/${script}.mjs`]);
    }
  }
} finally {
  server.kill("SIGTERM");
}
