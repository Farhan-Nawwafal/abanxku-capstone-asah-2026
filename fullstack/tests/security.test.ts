import { test } from "node:test";
import assert from "node:assert/strict";
import { hashPassword, verifyPassword } from "../src/backend/password";
import { newPasswordSchema } from "../src/lib/schemas";
import { validateRuntimeEnvironment } from "../src/backend/environment";
import { acquireRequest } from "../src/backend/capacity";

test("password comparison rejects single characters, prefixes and modified credentials", async () => {
  const password = "A long private passphrase";
  const hash = await hashPassword(password);
  for (const wrong of [
    "",
    "a",
    "1",
    "!",
    password + "!",
    password.slice(1),
    password.toLowerCase(),
  ])
    assert.equal(await verifyPassword(wrong, hash), false);
  assert.equal(await verifyPassword(password, hash), true);
  assert.equal(await verifyPassword(password, hash + ":extra"), false);
  for (const weak of ["a", "1", "!", "a".repeat(20), " ".repeat(20)])
    assert.equal(newPasswordSchema.safeParse(weak).success, false);
});
test("runtime environment fails closed without leaking secret values", () => {
  const valid = {
    NODE_ENV: "production" as const,
    APP_URL: "https://bengkel.example.com",
    DATABASE_URL: "postgresql://runtime:private@db/app",
  };
  assert.doesNotThrow(() => validateRuntimeEnvironment(valid));
  for (const change of [
    { APP_URL: "http://bengkel.example.com" },
    { DATABASE_URL: "broken-private-value" },
    { NEXT_PUBLIC_API_KEY: "private-value" },
  ])
    assert.throws(
      () => validateRuntimeEnvironment({ ...valid, ...change }),
      (error: Error) => !error.message.includes("private-value"),
    );
});
test("API admission is bounded and release is idempotent", () => {
  const releases = Array.from({ length: 128 }, () => acquireRequest());
  assert.ok(releases.every(Boolean));
  assert.equal(acquireRequest(), null);
  releases.forEach((release) => {
    release!();
    release!();
  });
  const next = acquireRequest();
  assert.ok(next);
  next();
});
