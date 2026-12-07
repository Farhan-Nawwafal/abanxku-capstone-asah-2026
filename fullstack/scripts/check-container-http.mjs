import assert from "node:assert/strict";
import { mkdir, writeFile } from "node:fs/promises";

// Used by check-container.sh against its disposable, randomly published container.
const base = process.env.SMOKE_URL;
const password = process.env.SMOKE_PASSWORD;
if (!/^http:\/\/127\.0\.0\.1:\d+$/.test(base ?? "") || !password)
  throw new Error(
    "Container smoke requires its loopback URL and fixture password.",
  );
const groups = [];
const api = (path, options = {}) =>
  fetch(base + path, {
    ...options,
    signal: AbortSignal.timeout(10000),
    redirect: "manual",
  });
const post = (path, body, cookie) =>
  api(path, {
    method: "POST",
    headers: {
      Origin: "http://localhost:3000",
      "Content-Type": "application/json",
      ...(cookie ? { Cookie: cookie } : {}),
    },
    body: JSON.stringify(body),
  });
let ready = false;
for (let attempt = 0; attempt < 60; attempt++) {
  try {
    ready = (await api("/api/health/ready")).status === 200;
  } catch {
    // Container startup may not yet have bound its port.
  }
  if (ready) break;
  await new Promise((resolve) => setTimeout(resolve, 1000));
}
assert.ok(
  ready,
  "Runtime image must connect to PostgreSQL with the restricted role",
);
groups.push("database readiness with restricted runtime role");
const page = await api("/login");
assert.equal(page.status, 200);
assert.equal(page.headers.get("x-content-type-options"), "nosniff");
const html = await page.text();
assert.ok(!html.includes(password), "Fixture secret must not appear in HTML");
const asset = html.match(/src="(\/_next\/static\/[^"?]+\.js)(?:\?[^\"]*)?"/);
assert.ok(asset, "Login HTML must reference a bundled JavaScript asset");
assert.equal((await api(asset[1])).status, 200);
assert.equal((await api("/hero-dashboard.png")).status, 200);
groups.push("login HTML, security header, static bundle and hero asset");
assert.equal((await api("/api/snapshot")).status, 401);
for (const wrong of ["a", "1", "!"])
  assert.equal(
    (
      await post("/api/auth/login", {
        email: "container@example.test",
        password: wrong,
      })
    ).status,
    401,
  );
const login = await post("/api/auth/login", {
  email: "container@example.test",
  password,
});
assert.equal(login.status, 200);
const session = login.headers
  .getSetCookie()
  .find((value) => value.startsWith("yonk_session="));
assert.ok(
  session && /httponly/i.test(session) && /samesite=lax/i.test(session),
);
const cookie = session.split(";", 1)[0];
assert.equal(
  (await api("/api/snapshot", { headers: { Cookie: cookie } })).status,
  200,
);
assert.equal(
  (await api("/dashboard", { headers: { Cookie: cookie } })).status,
  200,
);
assert.equal((await post("/api/auth/logout", {}, cookie)).status, 200);
assert.equal(
  (await api("/api/snapshot", { headers: { Cookie: cookie } })).status,
  401,
);
groups.push(
  "single-character rejection, exact login, private page and logout revocation",
);
await mkdir(".work/qa", { recursive: true });
await writeFile(
  ".work/qa/container-smoke.json",
  JSON.stringify({ groups, errors: [] }, null, 2) + "\n",
);
for (const group of groups) console.log("PASS " + group);
