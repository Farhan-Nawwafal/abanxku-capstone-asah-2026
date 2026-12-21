import "dotenv/config";
import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { cp, mkdir, mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { openSync, closeSync } from "node:fs";
import { randomUUID } from "node:crypto";
import { once } from "node:events";
import { createServer } from "node:net";
import { setTimeout as delay } from "node:timers/promises";
import { prepareFixture } from "./test-fixture.mjs";

const split = process.argv.includes("--split-api");
const vercelApi = process.argv.includes("--vercel-api");
if (vercelApi && !split) throw new Error("--vercel-api requires --split-api");
const apiOrigin = "http://127.0.0.1:3101";
// Never send fixture credentials to an existing server or reset another run.
for (const port of split ? [3100, 3101] : [3100]) {
  const probe = createServer().listen(port, "127.0.0.1");
  await once(probe, "listening");
  probe.close();
  await once(probe, "close");
}
const { db: fixtureDb, env: isolated } = await prepareFixture("ui");
const env = {
  ...isolated,
  APP_URL: "http://localhost:3100",
  API_ORIGIN: split ? apiOrigin : "",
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
try {
  run(["node_modules/prisma/build/index.js", "migrate", "deploy"]);
  // This connection has already verified current_database() against _ui_test.
  await fixtureDb.query(
    'TRUNCATE "WorkshopSettings", "AuditLog", "CashClose", "CashEntry", "WagePayment", "SaleLine", "Sale", "StockMovement", "Product", "Mechanic", "Session", "PasswordReset", "LoginAttempt", "User" CASCADE',
  );
} finally {
  await fixtureDb.end();
}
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
function start(name, args, childEnv) {
  const log = openSync(`.work/qa/fixture-${name}.log`, "w");
  try {
    return spawn(process.execPath, args, {
      env: childEnv,
      stdio: ["ignore", log, log],
    });
  } finally {
    closeSync(log);
  }
}
async function stop(child) {
  if (!child || child.exitCode !== null || child.signalCode !== null) return;
  const exited = once(child, "exit");
  const timeout = setTimeout(() => child.kill("SIGKILL"), 5000);
  try {
    child.kill("SIGTERM");
    await exited;
  } finally {
    clearTimeout(timeout);
  }
}
async function waitForServer(child, origin, name) {
  for (let attempt = 0; attempt < 40; attempt++) {
    if (child.exitCode !== null || child.signalCode !== null) break;
    try {
      const response = await fetch(origin + "/api/v1/health/ready", {
        signal: AbortSignal.timeout(2000),
        redirect: "manual",
      });
      if (response.ok && (await response.json()).status === "ready") {
        assert.equal(
          response.headers.get("x-yonk-api"),
          split ? "express" : "next",
        );
        return;
      }
      await response.body?.cancel();
    } catch (error) {
      if (error.code === "ERR_ASSERTION") throw error;
    }
    await delay(500);
  }
  throw new Error(`Fixture unavailable. See .work/qa/fixture-${name}.log`);
}

let server, api, output;
try {
  if (split) {
    let args = ["--import", "tsx", "src/api/server.ts"];
    if (vercelApi) {
      // Isolate the function from the repo's node_modules and public files.
      const { buildApi } = await import("./build-vercel-api.mjs");
      output = await mkdtemp(join(resolve(tmpdir()), "yonk-api-"));
      const fn = await buildApi(output);
      args = ["scripts/serve-api-fixture.mjs", fn];
    }
    api = start("api", args, {
      ...env,
      ...(vercelApi && { VERCEL: "1", VERCEL_ENV: "development" }),
      API_ORIGIN: "",
      API_HOST: "127.0.0.1",
      API_PORT: "3101",
      NODE_ENV: "production",
    });
    await waitForServer(api, apiOrigin, "api");
    if (vercelApi)
      run([
        "scripts/verify-deployment.mjs",
        apiOrigin,
        "express",
        "--api-only",
      ]);
  }
  // Prove that the split web process cannot fall back to a database connection.
  const webEnv = split
    ? { ...env, DATABASE_URL: "", SSE_DATABASE_URL: "" }
    : env;
  server = start("server", [".next/standalone/server.js"], webEnv);
  await waitForServer(server, env.APP_URL, "server");
  if (process.argv.includes("--api-only"))
    run([
      "scripts/verify-deployment.mjs",
      env.APP_URL,
      split ? "express" : "next",
    ]);
  if (process.argv.includes("--api-only")) {
    run(["scripts/check-api-compatibility.mjs"]);
  } else if (process.argv.includes("--messages-only")) {
    run(["scripts/check-message-sidebar.mjs"]);
  } else if (process.argv.includes("--operation-previews")) {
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
  if (split) {
    assert.ok(
      api.exitCode === null && api.signalCode === null,
      "Express must stay available throughout the suite",
    );
    await stop(api);
    for (const prefix of ["/api", "/api/v1"]) {
      for (const [route, options] of [
        ["/health/ready", {}],
        [
          "/auth/login",
          {
            method: "POST",
            headers: {
              Origin: env.APP_URL,
              "Content-Type": "application/json",
            },
            body: "{}",
          },
        ],
      ]) {
        const response = await fetch(env.APP_URL + prefix + route, {
          ...options,
          signal: AbortSignal.timeout(10000),
          redirect: "manual",
        });
        assert.equal(
          response.status,
          503,
          "An Express outage must not silently fall back to Next",
        );
        assert.match(response.headers.get("cache-control") ?? "", /no-store/);
        assert.ok(Number(response.headers.get("retry-after")) > 0);
        assert.ok((await response.json()).error);
      }
    }
    console.log("PASS Proxy reports an Express outage on both API paths");
  }
} finally {
  await Promise.all([stop(server), stop(api)]);
  if (output && dirname(output) === resolve(tmpdir()))
    await rm(output, { recursive: true, force: true, maxRetries: 3 });
}
