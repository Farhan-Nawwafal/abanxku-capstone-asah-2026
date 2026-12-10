export function validateRuntimeEnvironment(env: NodeJS.ProcessEnv) {
  const problems: string[] = [];
  let app: URL | undefined;
  try {
    app = new URL(env.APP_URL ?? "");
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
  if (
    app &&
    env.NODE_ENV === "production" &&
    app.protocol !== "https:" &&
    !["localhost", "127.0.0.1", "[::1]"].includes(app.hostname)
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
