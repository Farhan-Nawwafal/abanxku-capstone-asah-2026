import assert from "node:assert/strict";
import { createHash, randomBytes } from "node:crypto";

const {
  APP_URL: web,
  API_ORIGIN: backend,
  SEED_ADMIN_EMAIL: email,
  SEED_ADMIN_PASSWORD: password,
} = process.env;
if (
  web !== "http://localhost:3100" ||
  (backend && backend !== "http://127.0.0.1:3101") ||
  email !== "admin@example.test" ||
  !password ||
  !new URL(process.env.DATABASE_URL).pathname.endsWith("_ui_test")
)
  throw new Error(
    "Run via npm run test:e2e -- --api-only with local fixtures.",
  );

const origins = backend ? [web, backend] : [web];
const prefixes = ["/api", "/api/v1"];

async function request(url, status, options = {}) {
  const response = await fetch(url, {
    ...options,
    signal: AbortSignal.timeout(15000),
    redirect: "manual",
  });
  assert.equal(response.status, status, url + " returned " + response.status);
  assert.match(response.headers.get("cache-control") ?? "", /no-store/);
  // A blocked request (e.g. browser cookies sent to Streamlit verification)
  // can be rejected by the proxy itself before reaching the API.
  if (response.ok || response.headers.has("x-yonk-api"))
    assert.equal(
      response.headers.get("x-yonk-api"),
      backend ? "express" : "next",
    );
  return response;
}

function post(data, headers = {}) {
  return {
    method: "POST",
    body: JSON.stringify(data),
    headers: { "Content-Type": "application/json", ...headers },
  };
}

for (const origin of origins) {
  for (const prefix of prefixes) {
    const api = origin + prefix;
    const ready = await request(api + "/health/ready", 200);
    assert.equal((await ready.json()).status, "ready");
    await request(api + "/session", 401);
    await request(api + "/events", 401);
    await request(
      api + "/auth/login",
      403,
      post({}, { Origin: "https://other.example" }),
    );
    const invalid = await request(
      api + "/auth/login",
      400,
      post({}, { Origin: web }),
    );
    assert.ok((await invalid.json()).fields.email);
  }
}
console.log(
  "PASS Readiness, unauthenticated access, origin checks and schema errors",
);

// Login via the browser's origin. The same cookie must work for old clients,
// versioned routes, server-rendered pages and the standalone HTTP API.
const login = await request(
  web + "/api/v1/auth/login",
  200,
  post({ email, password }, { Origin: web }),
);
const session = login.headers
  .getSetCookie()
  .find((item) => item.startsWith("yonk_session="));
assert.ok(
  session && /httponly/i.test(session) && /samesite=lax/i.test(session),
);
const cookie = session.split(";", 1)[0];
const actor = (await login.json()).actor;
assert.match(actor, /:OWNER$/);
const headers = { Cookie: cookie, "X-Workshop-Actor": actor };
// These exercise the runtime assets that are easy to miss in an isolated
// function, including native image codecs, the report font and workbook code.
for (const [format, magic] of [
  ["pdf", "%PDF-"],
  ["xlsx", "PK"],
]) {
  const report = await request(web + "/api/v1/export?format=" + format, 200, {
    headers,
  });
  assert.equal(
    Buffer.from(await report.arrayBuffer()).toString("ascii", 0, magic.length),
    magic,
  );
}
const { default: sharp } = await import("sharp");
const pixel = await sharp({
  create: { width: 1, height: 1, channels: 3, background: "white" },
})
  .webp()
  .toBuffer();
const photo = web + "/api/v1/photos/profile";
for (const image of [
  "data:image/webp;base64," + pixel.toString("base64"),
  null,
]) {
  await request(photo, 200, {
    ...post({ image }, { Origin: web, ...headers }),
    method: "PATCH",
  });
  if (image) {
    const saved = await request(photo, 200, { headers });
    assert.equal(saved.headers.get("content-type"), "image/webp");
    assert.equal(
      (await sharp(await saved.arrayBuffer()).metadata()).width,
      192,
    );
  }
}
console.log("PASS PDF, XLSX and profile photo processing");
const url = web + "/api/v1/snapshot?view=workspace";
const original = await (await request(url, 200, { headers })).json();
assert.ok(Array.isArray(original.products));
assert.match(original.catalogVersion, /^[a-f0-9]{64}$/);
const compact = await (
  await request(url, 200, {
    headers: { ...headers, "x-yonk-catalog": original.catalogVersion },
  })
).json();
assert.equal(compact.products, null);
assert.equal(compact.catalogVersion, original.catalogVersion);
const refreshed = await (
  await request(url, 200, {
    headers: { ...headers, "x-yonk-catalog": "outdated" },
  })
).json();
assert.deepEqual(refreshed.products, original.products);
console.log(
  "PASS Catalog reuse",
  JSON.stringify(original).length,
  "to",
  JSON.stringify(compact).length,
  "characters",
);
for (const origin of origins) {
  for (const prefix of prefixes) {
    const session = await request(origin + prefix + "/session", 200, {
      headers,
    });
    assert.equal((await session.json()).email, email);
  }
}
const dashboard = await fetch(web + "/dashboard", {
  headers: { Cookie: cookie },
  redirect: "manual",
  signal: AbortSignal.timeout(15000),
});
assert.equal(dashboard.status, 200);
assert.ok(!(await dashboard.text()).includes(password));
await request(web + "/api/v1/session", 401, {
  headers: { ...headers, "X-Workshop-Actor": "stale:CASHIER" },
});
await request(
  web + "/api/v1/analytics?source=live&from=2026-03-05&to=2026-03-01",
  400,
  { headers },
);
console.log(
  "PASS Session cookie, dashboard, operator identity and query forwarding",
);

// Read a complete event, even when TCP splits it across chunks. A buffering
// proxy must fail this check rather than holding the runner open indefinitely.
for (const prefix of prefixes) {
  const events = await request(web + prefix + "/events", 200, { headers });
  assert.match(events.headers.get("content-type") ?? "", /^text\/event-stream/);
  const reader = events.body.pipeThrough(new TextDecoderStream()).getReader();
  try {
    let event = "";
    while (!event.includes("\n\n")) {
      const { done, value } = await reader.read();
      assert.ok(!done && event.length < 2048, "SSE ready event missing");
      event += value;
    }
    assert.match(event, /^event: ready\ndata: \{\}\n\n/);
  } finally {
    await reader.cancel();
  }
}
console.log("PASS Realtime ready events on both API paths");

// Exercise the actual owner handoff without sending credentials to Streamlit.
const nonce = randomBytes(32).toString("hex");
const challenge = createHash("sha256").update(nonce).digest("hex");
const authorize = await request(
  web + "/api/v1/streamlit/authorize",
  200,
  post({ challenge }, { Origin: web, ...headers }),
);
const proof = { nonce, ...(await authorize.json()) };
for (const prefix of prefixes) {
  const verify = web + prefix + "/streamlit/verify";
  await request(verify, 403, post(proof, { Origin: web, ...headers }));
  const verified = await request(verify, 200, post(proof));
  assert.equal((await verified.json()).email, email);
}
const logout = await request(
  web + "/api/auth/logout",
  200,
  post({}, { Origin: web, ...headers }),
);
assert.ok(
  logout.headers
    .getSetCookie()
    .some((item) => item.startsWith("yonk_session=;")),
);
await request(web + "/api/v1/session", 401, { headers });
await request(web + "/api/v1/streamlit/verify", 403, post(proof));
console.log(
  "PASS Streamlit server verification and revocation after legacy logout",
);
