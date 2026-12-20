// Only the team's own production deployment opts into its hosted AE service.
// Explicit settings (including an empty URL) always win. Never forward a token
// left over from a different gateway to the default destination.
export function configureTeamModel(env: NodeJS.ProcessEnv) {
  if (
    env.NODE_ENV !== "production" ||
    env.VERCEL !== "1" ||
    env.VERCEL_ENV !== "production" ||
    !/^https:\/\/yonk-jaya\.vercel\.app\/?$/.test(env.APP_URL ?? "") ||
    env.MODEL_SERVICE_URL !== undefined ||
    env.MODEL_SERVICE_ALLOWED_HOST !== undefined ||
    env.MODEL_SERVICE_TOKEN ||
    env.MODEL_EXECUTABLE
  ) return;
  const host = "abanxku-capstone-asah-2026-liard.vercel.app";
  env.MODEL_SERVICE_URL = "https://" + host;
  env.MODEL_SERVICE_ALLOWED_HOST = host;
}

// A standalone Express deployment can use the same post-commit processing
// as Vercel without a second persistent worker or a new Redis instance.
export function inlineModels(env: Partial<NodeJS.ProcessEnv> = process.env) {
  return (
    env.VERCEL === "1" ||
    (env.MODEL_EXECUTION === "inline" &&
      !env.MODEL_QUEUE_REDIS_URL &&
      !env.MODEL_EXECUTABLE)
  );
}

/** Preview aliases come exclusively from this deployment's platform environment. */
export function applicationUrls(env: NodeJS.ProcessEnv = process.env) {
  const urls = env.APP_URL ? [env.APP_URL] : [];
  if (env.VERCEL === "1" && env.VERCEL_ENV === "preview") {
    for (const host of [env.VERCEL_BRANCH_URL, env.VERCEL_URL]) {
      if (host && /^[a-z0-9-]+(?:\.[a-z0-9-]+)+$/i.test(host))
        urls.push(`https://${host}`);
    }
  }
  return urls;
}

export function validateRuntimeEnvironment(env: NodeJS.ProcessEnv) {
  const problems: string[] = [];
  let app: URL | undefined;
  try {
    app = new URL(applicationUrls(env)[0]);
  } catch {
    problems.push("APP_URL wajib berupa URL yang valid.");
  }
  if (
    app &&
    (app.username ||
      app.password ||
      app.pathname !== "/" ||
      app.search ||
      app.hash)
  )
    problems.push("APP_URL harus berisi origin saja.");
  if (app && !["http:", "https:"].includes(app.protocol))
    problems.push("APP_URL harus HTTP atau HTTPS.");
  const loopback =
    app && ["localhost", "127.0.0.1", "[::1]"].includes(app.hostname);
  if (loopback && env.VERCEL === "1" && env.VERCEL_ENV !== "development")
    problems.push(
      "APP_URL Vercel harus menggunakan domain publik lingkungan ini.",
    );
  if (
    app &&
    env.NODE_ENV === "production" &&
    app.protocol !== "https:" &&
    !loopback
  )
    problems.push("Deployment publik wajib memakai HTTPS.");
  try {
    const database = new URL(env.DATABASE_URL ?? "");
    if (
      !["postgres:", "postgresql:"].includes(database.protocol) ||
      !database.hostname ||
      !database.pathname.slice(1)
    )
      throw new Error();
  } catch {
    problems.push("DATABASE_URL PostgreSQL wajib dikonfigurasi.");
  }
  for (const key of Object.keys(env))
    if (/^NEXT_PUBLIC_.*(SECRET|PASSWORD|TOKEN|DATABASE|API_KEY)/i.test(key))
      problems.push(`Rahasia tidak boleh memakai variabel publik: ${key}.`);
  if (problems.length) throw new Error(problems.join(" "));
}
