import test from "node:test";
import assert from "node:assert/strict";
import { configureTeamModel } from "../src/backend/environment";
import { modelOrigin } from "../src/backend/model-service";

test("layanan AE otomatis hanya untuk produksi YONK JAYA tanpa konfigurasi lain", () => {
  const deployed: NodeJS.ProcessEnv = {
    NODE_ENV: "production", VERCEL: "1", VERCEL_ENV: "production",
    APP_URL: "https://yonk-jaya.vercel.app",
  };
  const env = { ...deployed };
  configureTeamModel(env);
  assert.equal(modelOrigin(env.MODEL_SERVICE_URL!, env.MODEL_SERVICE_ALLOWED_HOST),
    "https://abanxku-capstone-asah-2026-liard.vercel.app");
  for (const overrides of [
    { VERCEL: "0" }, { VERCEL_ENV: "preview" }, { APP_URL: "https://example.org" },
    { MODEL_SERVICE_URL: "" }, { MODEL_SERVICE_ALLOWED_HOST: "example.org" },
    { MODEL_SERVICE_TOKEN: "gateway" }, { MODEL_EXECUTABLE: "/model" },
  ]) {
    const custom = { ...deployed, ...overrides };
    configureTeamModel(custom);
    assert.deepEqual(custom, { ...deployed, ...overrides });
  }
});
