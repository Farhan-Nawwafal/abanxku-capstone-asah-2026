import assert from "node:assert/strict";
import test from "node:test";
import { fixtureEnvironment } from "../scripts/test-fixture.mjs";

const base = {
  NODE_ENV: "test",
  DATABASE_URL: "postgresql://127.0.0.1:5432/workshop?schema=public",
  API_ORIGIN: "https://api.example",
  SSE_DATABASE_URL: "postgresql://db.example/production",
  MODEL_SERVICE_URL: "https://model.example",
  MODEL_QUEUE_REDIS_URL: "redis://queue.example",
  RATE_LIMIT_REDIS_URL: "redis://limits.example",
  SMTP_HOST: "mail.example",
} as const;

test("pengujian memakai database terpisah termasuk untuk SSE tanpa layanan produksi", () => {
  for (const [suite, path] of [
    ["ui", "/workshop_ui_test"],
    ["integration", "/workshop_test"],
  ]) {
    const env = fixtureEnvironment(suite, base);
    assert.equal(new URL(env.DATABASE_URL).pathname, path);
    assert.equal(env.DATABASE_URL, env.SSE_DATABASE_URL);
    assert.equal(env.MODEL_SERVICE_URL, "");
    assert.equal(env.MODEL_QUEUE_REDIS_URL, "");
    assert.equal(env.RATE_LIMIT_REDIS_URL, "");
    assert.equal(env.API_ORIGIN, "");
    assert.equal(env.SMTP_HOST, "");
  }
});

test("database remote hanya boleh ditunjuk secara eksplisit dengan akhiran pengujian", () => {
  const remote = {
    ...base,
    DATABASE_URL: "postgresql://db.example/production",
  };
  assert.throws(() => fixtureEnvironment("ui", remote), /UI_TEST_DATABASE_URL/);
  assert.throws(
    () => fixtureEnvironment("integration", remote),
    /TEST_DATABASE_URL/,
  );
  const explicit = {
    ...remote,
    TEST_DATABASE_URL: "postgresql://db.example/ci_test",
  };
  assert.equal(
    fixtureEnvironment("integration", explicit).DATABASE_URL,
    explicit.TEST_DATABASE_URL,
  );
  assert.throws(
    () => fixtureEnvironment("ui", explicit),
    /UI_TEST_DATABASE_URL/,
  );
});

test("nama database yang ambigu atau bisa dialihkan ditolak sebelum membuka koneksi", () => {
  for (const path of [
    "production",
    "only_test",
    "demo_ui_test?database=production",
    "demo_ui_test?host=db.example",
    "x".repeat(60) + "_ui_test",
  ]) {
    assert.throws(
      () =>
        fixtureEnvironment("ui", {
          ...base,
          UI_TEST_DATABASE_URL: "postgresql://localhost/" + path,
        }),
      /Unsafe test database URL/,
    );
  }
});
