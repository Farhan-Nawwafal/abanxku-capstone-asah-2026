import "dotenv/config";
import assert from "node:assert/strict";
import { randomBytes, createHash, scryptSync } from "node:crypto";
import { Client } from "pg";
import fs from "node:fs/promises";

const base = process.env.APP_URL;
if (
  base !== "http://localhost:3100" ||
  !new URL(process.env.DATABASE_URL).pathname.endsWith("_ui_test")
)
  throw new Error(
    "Security/load checks require the isolated UI fixture server.",
  );
const db = new Client({ connectionString: process.env.DATABASE_URL });
await db.connect();
const report = { groups: [], load: {}, errors: [] };
const users = [],
  streams = [];
const digest = (value) => createHash("sha256").update(value).digest("hex");
const password = randomBytes(24).toString("hex");
const salt = randomBytes(16).toString("hex");
const saved = `scrypt:${salt}:${scryptSync(password, salt, 64).toString("hex")}`;
const headers = (token) => ({
  Origin: base,
  "Content-Type": "application/json",
  ...(token ? { Cookie: `yonk_session=${token}` } : {}),
});
async function api(path, token, method = "GET", data) {
  return fetch(`${base}/api/${path}`, {
    method,
    headers: headers(token),
    ...(data ? { body: JSON.stringify(data) } : {}),
    signal: AbortSignal.timeout(30000),
  });
}
async function account(role = "CASHIER", mechanicId = null) {
  const id = "security-" + randomBytes(12).toString("hex"),
    token = randomBytes(32).toString("hex");
  const email = id + "@example.test";
  await db.query(
    'INSERT INTO "User" (id,name,email,"passwordHash",role,status,"mechanicId") VALUES ($1,$2,$3,$4,$5,\'ACTIVE\',$6)',
    [id, "Pengguna uji", email, saved, role, mechanicId],
  );
  users.push(id);
  await db.query(
    'INSERT INTO "Session" (id,"userId","expiresAt") VALUES ($1,$2,NOW()+INTERVAL \'1 hour\')',
    [digest(token), id],
  );
  return { id, token, email };
}
const pass = (name) => {
  report.groups.push(name);
  console.log("PASS " + name);
};
try {
  assert.equal((await api("health/ready")).status, 200);
  const runtimeRole = "yonk_qa_" + randomBytes(8).toString("hex");
  await db.query("BEGIN");
  try {
    const sql = (
      await fs.readFile("scripts/database-runtime-role.sql", "utf8")
    ).replaceAll("yonk_runtime", runtimeRole);
    await db.query(sql);
    await db.query(`SET LOCAL ROLE ${runtimeRole}`);
    await db.query('SELECT id FROM "Product" LIMIT 1');
    for (const forbidden of [
      'TRUNCATE "User" CASCADE',
      "CREATE TABLE public.security_probe (id integer)",
      'SELECT * FROM "_prisma_migrations"',
    ]) {
      await db.query("SAVEPOINT privilege_probe");
      await assert.rejects(
        db.query(forbidden),
        (error) => error.code === "42501",
      );
      await db.query("ROLLBACK TO SAVEPOINT privilege_probe");
    }
  } finally {
    await db.query("ROLLBACK");
  }
  pass(
    "runtime SQL role can read application tables but cannot migrate, create tables or truncate",
  );
  const auth = await account();
  assert.equal((await api("analytics?source=live", auth.token)).status, 403);
  assert.equal(
    (await api("analytics/insight", auth.token, "POST", {})).status,
    403,
  );
  for (const wrong of [
    "a",
    "1",
    "!",
    password + "x",
    password.slice(1),
    "' OR 1=1 --",
  ])
    assert.equal(
      (
        await api("auth/login", null, "POST", {
          email: auth.email,
          password: wrong,
        })
      ).status,
      401,
    );
  assert.equal(
    (await api("auth/login", null, "POST", { email: auth.email, password }))
      .status,
    200,
  );
  for (const token of ["1", "!", auth.id, "0".repeat(64), auth.token + "a"])
    assert.equal((await api("snapshot", token)).status, 401);
  for (const weak of ["a", "1", "!", "a".repeat(20)])
    assert.equal(
      (
        await api("auth/register", null, "POST", {
          name: "Uji",
          email: "weak@example.test",
          password: weak,
          role: "CASHIER",
        })
      ).status,
      400,
    );
  let limited;
  for (let i = 0; i < 4; i++)
    limited = await api("auth/login", null, "POST", {
      email: auth.email,
      password: "wrong",
    });
  assert.equal(limited.status, 429);
  assert.ok(limited.headers.get("retry-after"));
  pass(
    "exact-password, malformed session, weak registration and brute-force rejection",
  );

  const mechanics = (
    await db.query(
      'SELECT id FROM "Mechanic" WHERE active = true AND id NOT IN (SELECT "mechanicId" FROM "User" WHERE "mechanicId" IS NOT NULL) LIMIT 2',
    )
  ).rows;
  assert.equal(mechanics.length, 2);
  const a = await account("MECHANIC", mechanics[0].id),
    b = await account("MECHANIC", mechanics[1].id);
  const unlinked = await account("MECHANIC");
  assert.equal(
    (await (await api("snapshot", unlinked.token)).json()).mechanics.length,
    0,
  );
  for (const who of [a, b]) {
    const snapshot = await (
      await api(
        `snapshot?userId=${who === a ? b.id : a.id}&mechanicId=${mechanics[who === a ? 1 : 0].id}`,
        who.token,
      )
    ).json();
    assert.equal(snapshot.mechanics.length, 1);
    assert.equal(snapshot.mechanics[0].id, mechanics[who === a ? 0 : 1].id);
    assert.equal(snapshot.sales.length, 0);
    assert.equal(snapshot.cash.length, 0);
    assert.ok(
      snapshot.products.every((p) => p.buyPrice === 0 && !p.movements.length),
    );
    assert.ok(snapshot.mechanics[0].lines.every((line) => line.cost === 0));
    assert.equal(
      (
        await api(`users/${who === a ? b.id : a.id}`, who.token, "PATCH", {
          status: "ACTIVE",
          role: "CASHIER",
        })
      ).status,
      403,
    );
    assert.equal(
      (
        await api("profile", who.token, "PATCH", {
          id: who === a ? b.id : a.id,
          name: "Injected",
          currentPassword: password,
        })
      ).status,
      400,
    );
    for (const path of ["analytics?source=live", "export", "audit", "users"])
      assert.equal((await api(path, who.token)).status, 403);
    assert.equal(
      (await api("analytics/insight", who.token, "POST", {})).status,
      403,
    );
  }
  const profile = await api("profile", a.token, "PATCH", {
    name: "Profil sendiri",
    currentPassword: password,
  });
  assert.equal(profile.status, 200);
  assert.equal(
    (await db.query('SELECT name FROM "User" WHERE id=$1', [b.id])).rows[0]
      .name,
    "Pengguna uji",
  );
  pass(
    "object access isolation: two linked mechanics, unlinked deny, own profile and protected modules",
  );

  // Seed distinct authenticated sessions so the workload measures normal API/SSE use, not password hashing.
  const clients = [];
  for (let i = 0; i < 100; i++) {
    const role = i === 0 ? "OWNER" : "CASHIER";
    clients.push({ ...(await account(role)), role });
  }
  const open = async (client) => {
    const abort = new AbortController();
    streams.push(abort);
    const response = await fetch(`${base}/api/events`, {
      headers: headers(client.token),
      signal: abort.signal,
    });
    assert.equal(response.status, 200);
    const reader = response.body.getReader();
    const first = await reader.read();
    assert.match(new TextDecoder().decode(first.value), /event: ready/);
    return { reader, abort };
  };
  const connections = await Promise.all(clients.map(open));
  for (let i = 0; i < 5; i++) await open(auth);
  const sixth = await fetch(`${base}/api/events`, {
    headers: headers(auth.token),
  });
  assert.equal(sixth.status, 429);
  assert.ok(sixth.headers.get("retry-after"));
  const postgres = await db.query(
    "SELECT application_name, count(*)::int AS count FROM pg_stat_activity WHERE datname = current_database() AND application_name IN ('yonk-api','yonk-realtime') GROUP BY application_name",
  );
  report.load.postgresConnections = postgres.rows;
  assert.equal(
    postgres.rows.find((r) => r.application_name === "yonk-realtime")?.count,
    1,
  );
  const duration = [],
    statuses = {};
  const start = performance.now();
  await Promise.all(
    clients.map(async (client) => {
      const routes = [
        "snapshot",
        "notifications",
        "sales",
        client.role === "OWNER" ? "analytics?source=live" : "finance/history",
        "snapshot",
      ];
      for (const route of routes) {
        const at = performance.now();
        const response = await api(route, client.token);
        const body = await response.json();
        duration.push(performance.now() - at);
        statuses[response.status] = (statuses[response.status] ?? 0) + 1;
        if (response.status !== 200)
          report.errors.push(
            `${client.role} GET ${route}: HTTP ${response.status} ${body.error}`,
          );
        assert.equal(response.headers.get("cache-control"), "no-store");
      }
    }),
  );
  duration.sort((x, y) => x - y);
  report.load = {
    concurrentUsers: 100,
    openSse: 100,
    requests: duration.length,
    statuses,
    p50Ms: Math.round(duration[Math.floor(duration.length * 0.5)]),
    p95Ms: Math.round(duration[Math.floor(duration.length * 0.95)]),
    elapsedMs: Math.round(performance.now() - start),
    postgresConnections: postgres.rows,
    note: "Production build with an isolated test database, one owner and 99 cashiers.",
  };
  assert.deepEqual(statuses, { 200: 500 });
  pass(
    "100 authenticated clients / 500 API reads / 100 SSE streams share one LISTEN connection",
  );
  // Revoke a real session while its stream remains open; heartbeat must close it.
  await db.query('DELETE FROM "Session" WHERE id=$1', [
    digest(clients[0].token),
  ]);
  const expire = (async () => {
    let value = "";
    while (true) {
      const next = await connections[0].reader.read();
      if (next.done) break;
      value += new TextDecoder().decode(next.value);
    }
    return value;
  })();
  const expired = await Promise.race([
    expire,
    new Promise((_, reject) => {
      const timer = setTimeout(
        () => reject(new Error("SSE revocation timeout")),
        25000,
      );
      timer.unref();
    }),
  ]);
  assert.match(expired, /event: expired/);
  pass("realtime session revocation and batched heartbeat");
} catch (error) {
  report.errors.push(error.message);
  throw error;
} finally {
  streams.forEach((stream) => stream.abort());
  await db.query('DELETE FROM "User" WHERE id = ANY($1::text[])', [users]);
  await db.end();
  await fs.mkdir(".work/qa", { recursive: true });
  await fs.writeFile(
    ".work/qa/security-load-report.json",
    JSON.stringify(report, null, 2),
  );
}
