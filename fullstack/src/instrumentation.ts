export async function register() {
  if (
    process.env.NEXT_RUNTIME === "nodejs" &&
    process.env.NEXT_PHASE !== "phase-production-build"
  ) {
    const { applicationUrls, configureTeamModel, validateRuntimeEnvironment } =
      await import("./backend/environment");
    validateRuntimeEnvironment(process.env);
    configureTeamModel(process.env);
    const origin = new URL(applicationUrls()[0]);
    if (
      process.env.NODE_ENV === "production" &&
      !["localhost", "127.0.0.1", "[::1]"].includes(origin.hostname)
    ) {
      const { db } = await import("./backend/db");
      const roles = await db.$queryRaw<Array<{ unsafe: boolean }>>`
        SELECT (rolsuper OR rolbypassrls OR rolcreatedb OR rolcreaterole) AS unsafe
        FROM pg_roles WHERE rolname = current_user`;
      if (!roles.length || roles[0].unsafe)
        throw new Error(
          "Gunakan role PostgreSQL runtime dengan hak minimum untuk deployment publik.",
        );
    }
    if (process.env.VERCEL !== "1") {
      const { startMaintenance } = await import("./backend/maintenance");
      startMaintenance();
    }
  }
}
