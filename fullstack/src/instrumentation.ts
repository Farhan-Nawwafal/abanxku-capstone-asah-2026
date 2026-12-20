export async function register() {
  if (
    process.env.NEXT_RUNTIME === "nodejs" &&
    process.env.NEXT_PHASE !== "phase-production-build"
  ) {
    const { apiOrigin } = await import("./gateway/origin");
    // A split web server never connects to PostgreSQL or starts backend tasks.
    if (apiOrigin()) return;
    const { startBackend } = await import("./api/bootstrap");
    await startBackend();
  }
}
