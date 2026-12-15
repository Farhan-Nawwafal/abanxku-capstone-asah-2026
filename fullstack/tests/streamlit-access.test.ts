import test from "node:test";
import assert from "node:assert/strict";
import type { Prisma } from "../src/generated/prisma/client";
import { hashToken, randomToken } from "../src/backend/password";

// Install a read-only in-memory double before importing the isolated route.
// Prisma's generated methods are proxies, not replaceable class methods.
const sessionStore = {
  async findMany(query: Prisma.SessionFindManyArgs) {
    assert.fail("Unexpected session lookup: " + Object.keys(query).join(", "));
  },
};
const context = globalThis as typeof globalThis & { prisma?: unknown };
const original = context.prisma;
context.prisma = { session: sessionStore };
const { POST } = await import("../src/app/api/streamlit/verify/route");
const { issueStreamlitProof } = await import("../src/backend/streamlit-access");
const { db } = await import("../src/backend/db");
context.prisma = original;
assert.equal(db.session, sessionStore);

const cookie = randomToken();
const nonce = randomToken();
const challenge = hashToken(nonce);

function verify(body: unknown, extraHeaders: Record<string, string> = {}) {
  return POST(
    new Request("https://workshop.example.test/api/streamlit/verify", {
      method: "POST",
      body: typeof body === "string" ? body : JSON.stringify(body),
      headers: { "content-type": "application/json", ...extraHeaders },
    }),
  );
}

test("hanya sesi pemilik dengan tantangan valid yang dapat membuka panel", () => {
  for (const role of ["CASHIER", "MECHANIC"] as const)
    assert.throws(() => issueStreamlitProof(role, cookie, { challenge }));
  assert.throws(() => issueStreamlitProof("OWNER", undefined, { challenge }));
  assert.throws(() => issueStreamlitProof("OWNER", "invalid", { challenge }));
  for (const body of [
    {},
    { challenge: "?" },
    { challenge, email: "other@example.test" },
  ])
    assert.throws(() => issueStreamlitProof("OWNER", cookie, body));
  const start = Date.now();
  const grant = issueStreamlitProof("OWNER", cookie, { challenge });
  assert.deepEqual(Object.keys(grant).sort(), ["expiresAt", "proof"]);
  assert.match(grant.proof, /^[0-9a-f]{64}$/);
  assert.ok(
    grant.expiresAt >= start + 300_000 &&
      grant.expiresAt <= Date.now() + 300_000,
  );
  for (const secret of [cookie, hashToken(cookie), nonce])
    assert.ok(!JSON.stringify(grant).includes(secret));
});

test("verifikasi mengecek kembali sesi asli pada setiap permintaan", async (t) => {
  const email = "owner@example.test";
  const session = {
    id: hashToken(cookie),
    expiresAt: new Date(Date.now() + 3600_000),
    user: { email },
  };
  const sessions = [session];
  const lookup = t.mock.method(sessionStore, "findMany", async () => sessions);
  const proof = issueStreamlitProof("OWNER", cookie, { challenge });
  const ticket = { nonce, ...proof };
  const response = await verify(ticket);
  assert.equal(response.status, 200);
  assert.equal(response.headers.get("cache-control"), "no-store");
  assert.deepEqual(await response.json(), { email });
  const query = lookup.mock.calls[0].arguments[0];
  assert.deepEqual(query?.where?.user, { role: "OWNER", status: "ACTIVE" });
  const expiry = query.where?.expiresAt;
  assert.ok(
    typeof expiry === "object" && "gt" in expiry && expiry.gt instanceof Date,
  );
  for (const invalid of [
    { ...ticket, nonce: randomToken() },
    { ...ticket, proof: randomToken() },
    { ...ticket, expiresAt: proof.expiresAt - 1 },
    {
      ...ticket,
      ...issueStreamlitProof("OWNER", randomToken(), { challenge }),
    },
  ]) {
    const denied = await verify(invalid);
    assert.equal(denied.status, 403);
    assert.ok(!(await denied.text()).includes(email));
  }
  session.expiresAt = new Date(Date.now() - 10);
  assert.equal((await verify(ticket)).status, 403);
  sessions.pop();
  assert.equal((await verify(ticket)).status, 403);
  assert.equal(lookup.mock.callCount(), 7);
});

test("pemeriksaan server menolak masukan asing sebelum membaca basis data", async (t) => {
  const lookup = t.mock.method(sessionStore, "findMany", async () => []);
  const ticket = {
    nonce,
    ...issueStreamlitProof("OWNER", cookie, { challenge }),
  };
  for (const body of [
    { ...ticket, expiresAt: Date.now() - 1 },
    { ...ticket, expiresAt: Date.now() + 3600_000 },
    { ...ticket, email: "someone@example.test" },
    { ...ticket, nonce: "wrong" },
    { ...ticket, proof: "0".repeat(63) },
    { ...ticket, proof: "a".repeat(63) + "!" },
  ])
    assert.equal((await verify(body)).status, 403);
  assert.equal(
    (await verify(ticket, { origin: "https://example.test" })).status,
    403,
  );
  assert.equal((await verify(ticket, { cookie: "a=b" })).status, 403);
  assert.equal(
    (await verify(ticket, { "content-type": "text/plain" })).status,
    415,
  );
  assert.equal((await verify(ticket, { "content-length": "513" })).status, 400);
  assert.equal(
    (await verify(" ".repeat(520) + JSON.stringify(ticket))).status,
    400,
  );
  assert.equal((await verify("{")).status, 400);
  assert.equal(lookup.mock.callCount(), 0);
});
