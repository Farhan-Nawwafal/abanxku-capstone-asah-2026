import assert from "node:assert/strict";

// Public, read-only checks. No dotenv, credentials, redirects or checkout calls.
const [raw, expected, flag, ...extra] = process.argv.slice(2);
const apiOnly = flag === "--api-only";
if (
  !raw ||
  !URL.canParse(raw) ||
  (expected !== undefined &&
    !["next", "express", "legacy"].includes(expected)) ||
  (flag !== undefined && !apiOnly) ||
  (apiOnly && expected !== "express") ||
  extra.length
) {
  console.error(
    "npm run verify:deployment -- https://alamat-web [next|express|legacy]\n" +
      "npm run verify:deployment -- https://alamat-api express --api-only\n" +
      "Opsi --api-only hanya berlaku untuk mode express.",
  );
  process.exit(1);
}
const site = new URL(raw);
if (
  site.username ||
  site.password ||
  site.pathname !== "/" ||
  site.search ||
  site.hash ||
  !(
    site.protocol === "https:" ||
    (site.protocol === "http:" &&
      ["localhost", "127.0.0.1", "[::1]"].includes(site.hostname))
  )
)
  throw new Error(
    "Gunakan alamat utama HTTPS atau server lokal tanpa kredensial.",
  );

async function read(path, status) {
  const response = await fetch(new URL(path, site), {
    redirect: "manual",
    signal: AbortSignal.timeout(20_000),
  });
  assert.equal(
    response.status,
    status,
    path + " memberi HTTP " + response.status,
  );
  return response;
}

if (!apiOnly) {
  const login = await read("/login", 200);
  assert.match(login.headers.get("content-type") ?? "", /text\/html/);
  assert.ok(
    (await login.text()).includes('type="password"'),
    "Formulir masuk tidak ditemukan",
  );
  console.log("PASS Formulir masuk tersedia");
}
let engine;
for (const prefix of expected === "legacy" ? ["/api"] : ["/api", "/api/v1"]) {
  const ready = await read(prefix + "/health/ready", 200);
  assert.equal((await ready.json()).status, "ready");
  assert.match(ready.headers.get("cache-control") ?? "", /no-store/);
  const marker = ready.headers.get("x-yonk-api");
  if (expected !== "legacy") {
    assert.ok(
      ["next", "express"].includes(marker),
      prefix + "/health/ready tidak mengenali X-Yonk-API",
    );
    assert.equal(
      marker,
      expected ?? engine ?? marker,
      prefix + "/health/ready mengembalikan mode server yang berbeda",
    );
  }
  engine = marker;
  const session = await read(prefix + "/session", 401);
  if (apiOnly)
    assert.equal(
      session.headers.get("x-yonk-api"),
      "express",
      prefix + "/session harus mengembalikan X-Yonk-API express",
    );
  assert.match(session.headers.get("cache-control") ?? "", /no-store/);
  assert.equal(typeof (await session.json()).error, "string");
  console.log(
    "PASS",
    prefix,
    engine ?? "lama",
    "· database siap · akses tanpa sesi ditolak",
  );
}
