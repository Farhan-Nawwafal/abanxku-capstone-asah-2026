import assert from "node:assert/strict";
import { once } from "node:events";
import { createServer, type RequestListener } from "node:http";
import test, { type TestContext } from "node:test";
import { forward } from "../src/gateway/forward";
import { apiOrigin } from "../src/gateway/origin";
import { missingRoute, resourcePath } from "../src/lib/api-route";

const web = "https://bengkel.example";
const session = "yonk_session=" + "a".repeat(64);
const marker = { "X-Yonk-API": "express" };

async function mockApi(t: TestContext, handler: RequestListener) {
  const server = createServer(handler).listen(0, "127.0.0.1");
  await once(server, "listening");
  t.after(() => server[Symbol.asyncDispose]());
  const address = server.address();
  assert.ok(address && typeof address !== "string");
  return "http://127.0.0.1:" + address.port;
}

test("API_ORIGIN menerima HTTPS atau loopback dan mencegah penerusan ke web sendiri", () => {
  const resolve = (origin?: string) =>
    apiOrigin({
      NODE_ENV: "production",
      APP_URL: web,
      API_ORIGIN: origin,
    });
  assert.equal(resolve(), null);
  assert.equal(resolve("http://127.0.0.1:3101/"), "http://127.0.0.1:3101");
  assert.equal(resolve("https://API.example/"), "https://api.example");
  for (const invalid of [
    web + "/",
    "http://api.example",
    "https://user@example.test",
    "https://api.example/api/v1",
    "https://api.example/?key=abc",
    "https://api.example/#route",
    "not a URL",
  ])
    assert.throws(() => resolve(invalid));
});

test("jalur lama dan v1 sama, versi asing dan segmen ambigu ditolak", async () => {
  for (const parts of [
    ["auth", "login"],
    ["events"],
    ["health", "ready"],
    ["streamlit", "verify"],
  ]) {
    assert.deepEqual(resourcePath(parts), parts);
    assert.deepEqual(resourcePath(["v1", ...parts]), parts);
  }
  for (const parts of [[], ["v1"], ["v2", "session"], ["v1", "v1", "session"]])
    assert.equal(resourcePath(parts), null);
  for (const part of ["", ".", "..", "a/b", "a\\b", "a?b", "a#b", "%2F"])
    assert.equal(resourcePath(["products", part]), null);
  const missing = missingRoute();
  assert.equal(missing.status, 404);
  assert.equal(missing.headers.get("cache-control"), "no-store");
  assert.ok((await missing.json()).error);
});

test("ekspor mempertahankan byte, filter dan nama berkas tanpa meneruskan cookie lain", async (t) => {
  const data = Buffer.from([0, 80, 75, 255, 254, 128, 10, 0, 1]);
  const filename = 'attachment; filename="buku-kas.xlsx"';
  const query = "?kategori=Oli%20%26%20Filter&jenis=masuk&jenis=keluar";
  const origin = await mockApi(t, (req, res) => {
    assert.equal(req.url, "/api/v1/export" + query);
    assert.equal(req.headers.cookie, session);
    assert.equal(req.headers["x-workshop-actor"], "1:OWNER");
    assert.equal(req.headers.authorization, undefined);
    assert.equal(req.headers["x-custom"], undefined);
    res.writeHead(200, {
      ...marker,
      "Content-Disposition": filename,
      "Content-Type": "application/octet-stream",
      "X-Content-Type-Options": "nosniff",
      "X-Internal": "private",
      "Set-Cookie": session,
      "Cache-Control": "public",
    });
    res.write(data.subarray(0, 4));
    res.end(data.subarray(4));
  });
  const response = await forward(
    origin,
    ["export"],
    new Request(web + "/api/export" + query, {
      headers: {
        Cookie: "locale=id; " + session + "; theme=dark",
        Authorization: "Bearer ignored",
        "X-Custom": "other",
        "X-Workshop-Actor": "1:OWNER",
      },
    }),
  );
  assert.equal(response.status, 200);
  assert.equal(response.headers.get("content-disposition"), filename);
  assert.equal(
    response.headers.get("content-type"),
    "application/octet-stream",
  );
  assert.equal(response.headers.get("x-content-type-options"), "nosniff");
  assert.equal(response.headers.get("cache-control"), "no-store");
  assert.equal(response.headers.has("x-internal"), false);
  assert.equal(response.headers.has("set-cookie"), false);
  assert.deepEqual(Buffer.from(await response.arrayBuffer()), data);
});

test("autentikasi hanya meneruskan cookie sesi dan atribut aslinya", async (t) => {
  const login = session + "; Path=/; HttpOnly; Secure; SameSite=Lax";
  const logout =
    "yonk_session=; Path=/; Max-Age=0; HttpOnly; Secure; SameSite=Lax";
  const origin = await mockApi(t, (req, res) => {
    assert.equal(req.method, "POST");
    assert.equal(req.headers.origin, web);
    assert.equal(req.headers["content-type"], "application/json");
    const cookies = req.url?.endsWith("/login")
      ? ["theme=dark", login]
      : [logout, "theme=dark"];
    res.writeHead(200, { ...marker, "Set-Cookie": cookies }).end("{}");
  });
  for (const action of ["login", "logout"]) {
    const response = await forward(
      origin,
      ["auth", action],
      new Request(web + "/api/auth/" + action, {
        method: "POST",
        headers: { Origin: web, "Content-Type": "application/json" },
        body: "{}",
      }),
    );
    assert.deepEqual(response.headers.getSetCookie(), [
      action === "login" ? login : logout,
    ]);
    await response.body?.cancel();
  }
});

test("kegagalan layanan tidak mengulang pembayaran dan batas permintaan tetap terbaca", async (t) => {
  const paths: string[] = [];
  const body = JSON.stringify({ amount: 50000 });
  const origin = await mockApi(t, async (req, res) => {
    paths.push(req.url ?? "");
    let received = "";
    for await (const part of req) received += part;
    assert.equal(received, body);
    if (paths.length === 1)
      res.writeHead(307, { ...marker, Location: "/redirect" }).end();
    else if (paths.length === 2) res.writeHead(200).end("unrelated page");
    else
      res
        .writeHead(429, { ...marker, "Retry-After": "20" })
        .end('{"error":"Batas permintaan"}');
  });
  const path = ["sales", "1", "pay"];
  const submit = () =>
    forward(
      origin,
      path,
      new Request(web + "/api/sales/1/pay", {
        method: "POST",
        body,
      }),
    );
  for (let i = 0; i < 2; i++) {
    const failed = await submit();
    assert.equal(failed.status, 503);
    assert.equal(failed.headers.get("cache-control"), "no-store");
    assert.ok((await failed.json()).error);
  }
  const limited = await submit();
  assert.equal(limited.status, 429);
  assert.equal(limited.headers.get("retry-after"), "20");
  assert.equal((await limited.json()).error, "Batas permintaan");
  assert.deepEqual(paths, Array(3).fill("/api/v1/sales/1/pay"));
});
