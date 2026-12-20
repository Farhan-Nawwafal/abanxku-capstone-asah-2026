import { Client } from "pg";

export function fixtureEnvironment(suite, source = process.env) {
  const ui = suite === "ui";
  const override = ui ? source.UI_TEST_DATABASE_URL : source.TEST_DATABASE_URL;
  const target = new URL(override || source.DATABASE_URL || "");
  if (!override) {
    if (!["localhost", "127.0.0.1", "[::1]"].includes(target.hostname))
      throw new Error(
        "Refusing to derive a test database from a remote DATABASE_URL. Set a dedicated " +
          (ui
            ? "UI_TEST_DATABASE_URL ending in _ui_test."
            : "TEST_DATABASE_URL ending in _test."),
      );
    target.pathname += ui ? "_ui_test" : "_test";
  }
  const name = target.pathname.slice(1);
  // pg accepts connection parameters in the query string too. Do not let
  // them override the server or the database name checked here.
  if (
    !["postgresql:", "postgres:"].includes(target.protocol) ||
    !target.hostname ||
    !/^[a-zA-Z0-9_]+_test$/.test(name) ||
    name.length > 63 ||
    (ui && !name.endsWith("_ui_test")) ||
    [...target.searchParams.keys()].some((key) =>
      /^(host|hostaddr|port|database|dbname|service)$/i.test(key),
    )
  )
    throw new Error("Unsafe test database URL");

  // Explicit empty values prevent child processes from reloading live
  // services via dotenv, including a separate LISTEN connection to Neon.
  return {
    ...source,
    DATABASE_URL: target.toString(),
    SSE_DATABASE_URL: target.toString(),
    API_ORIGIN: "",
    VERCEL: "",
    RATE_LIMIT_REDIS_URL: "",
    MODEL_QUEUE_REDIS_URL: "",
    MODEL_EXECUTION: "",
    MODEL_SERVICE_URL: "",
    MODEL_SERVICE_ALLOWED_HOST: "",
    MODEL_SERVICE_TOKEN: "",
    MODEL_EXECUTABLE: "",
    MODEL_ARGS: "[]",
    SMTP_HOST: "",
    SMTP_USER: "",
    SMTP_PASSWORD: "",
    SMTP_FROM: "",
  };
}

export async function prepareFixture(suite) {
  const env = fixtureEnvironment(suite);
  const adminUrl = new URL(env.DATABASE_URL);
  const name = adminUrl.pathname.slice(1);
  adminUrl.pathname = "/postgres";
  const admin = new Client({ connectionString: adminUrl.toString() });
  await admin.connect();
  try {
    const existing = await admin.query(
      "SELECT 1 FROM pg_database WHERE datname = $1",
      [name],
    );
    if (!existing.rowCount) await admin.query(`CREATE DATABASE "${name}"`);
  } finally {
    await admin.end();
  }
  const db = new Client({ connectionString: env.DATABASE_URL });
  await db.connect();
  try {
    const { rows } = await db.query("SELECT current_database() AS name");
    if (rows[0].name !== name)
      throw new Error("PostgreSQL did not select the requested test database");
    return { db, env };
  } catch (error) {
    await db.end();
    throw error;
  }
}
