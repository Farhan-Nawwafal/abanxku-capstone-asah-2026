import { test } from "node:test";
import assert from "node:assert/strict";
import { modelOutputSchema, modelCategories } from "../src/lib/model-contract";
import { runModel } from "../src/backend/model-runner";
import { resolve } from "node:path";
test("model output cannot set audience, arbitrary links, or financial mutations", () => {
  const base = {
    version: "1",
    modelVersion: "fixture",
    answer: "Informasi",
    findings: [],
  };
  assert.equal(
    modelOutputSchema.safeParse({ ...base, userId: "other" }).success,
    false,
  );
  assert.equal(
    modelOutputSchema.safeParse({
      ...base,
      findings: [
        {
          category: "stok",
          severity: "warning",
          title: "Stok",
          body: "Periksa",
          href: "javascript:alert(1)",
        },
      ],
    }).success,
    false,
  );
  assert.deepEqual(modelCategories("MECHANIC"), ["stok", "montir"]);
});
test("local adapter receives contract but not database or mail secrets", async () => {
  const prior = {
    executable: process.env.MODEL_EXECUTABLE,
    args: process.env.MODEL_ARGS,
    db: process.env.DATABASE_URL,
    smtp: process.env.SMTP_PASSWORD,
  };
  process.env.MODEL_EXECUTABLE = process.execPath;
  process.env.MODEL_ARGS = JSON.stringify([
    resolve("tests/fixtures/model-adapter.cjs"),
  ]);
  process.env.DATABASE_URL = "must-not-reach-adapter";
  process.env.SMTP_PASSWORD = "must-not-reach-adapter";
  try {
    const output = await runModel({
      version: "1",
      actor: { role: "MECHANIC", mechanicId: "test" },
    });
    assert.equal(output.modelVersion, "protocol-test");
  } finally {
    for (const [key, value] of Object.entries({
      MODEL_EXECUTABLE: prior.executable,
      MODEL_ARGS: prior.args,
      DATABASE_URL: prior.db,
      SMTP_PASSWORD: prior.smtp,
    })) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  }
});
