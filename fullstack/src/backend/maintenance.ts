import { db } from "./db";
import { setSystemActor } from "./row-access";
import { deliver } from "./notifications";
import { localDate } from "../lib/format";
import { settingsDefaults } from "../lib/settings-contract";

/** Bounded batches; the database lock coordinates all application replicas. */
export async function cleanupExpiredRecords() {
  return db.$transaction(async (tx) => {
    await setSystemActor(tx);
    const [lock] = await tx.$queryRaw<
      Array<{ acquired: boolean }>
    >`SELECT pg_try_advisory_xact_lock(724029401) AS acquired`;
    if (!lock?.acquired) return { skipped: true, attempts: 0 };
    const attempts = await tx.$executeRaw`
      DELETE FROM "LoginAttempt" WHERE key IN (
        SELECT key FROM "LoginAttempt" WHERE "expiresAt" < NOW()
        ORDER BY "expiresAt" LIMIT 2000 FOR UPDATE SKIP LOCKED
      )`;
    await tx.$executeRaw`DELETE FROM "Session" WHERE id IN (SELECT id FROM "Session" WHERE "expiresAt" < NOW() ORDER BY "expiresAt" LIMIT 1000 FOR UPDATE SKIP LOCKED)`;
    await tx.$executeRaw`DELETE FROM "PasswordReset" WHERE id IN (SELECT id FROM "PasswordReset" WHERE "expiresAt" < NOW() - INTERVAL '1 day' LIMIT 1000 FOR UPDATE SKIP LOCKED)`;
    await tx.$executeRaw`DELETE FROM "Notification" WHERE id IN (SELECT id FROM "Notification" WHERE "createdAt" < NOW() - INTERVAL '180 days' LIMIT 1000 FOR UPDATE SKIP LOCKED)`;
    await tx.$executeRaw`DELETE FROM "ModelJob" WHERE id IN (SELECT id FROM "ModelJob" WHERE status IN ('SUCCEEDED','FAILED') AND "finishedAt" < NOW() - INTERVAL '7 days' LIMIT 1000 FOR UPDATE SKIP LOCKED)`;
    const settings = await tx.workshopSettings.findUnique({
      where: { id: "workshop" },
      select: { closingTime: true },
    });
    const time = new Intl.DateTimeFormat("en-GB", {
      timeZone: "Asia/Jakarta",
      hour: "2-digit",
      minute: "2-digit",
      hour12: false,
    }).format(new Date());
    const today = localDate();
    if (
      time >= (settings?.closingTime ?? settingsDefaults.closingTime) &&
      !(await tx.cashClose.findUnique({ where: { date: today } }))
    ) {
      await deliver(
        tx,
        `closing-reminder:${today}`,
        {
          category: "keuangan",
          severity: "info",
          title: "Waktunya memeriksa kas",
          body: `Periksa nota dan saldo tunai ${today}. Pemilik dapat menutup kas setelah seluruh transaksi selesai.`,
        },
        ["OWNER", "CASHIER"],
      );
    }
    return { skipped: false, attempts };
  });
}

const processState = globalThis as unknown as {
  workshopMaintenance?: ReturnType<typeof setInterval>;
};
export function startMaintenance() {
  if (processState.workshopMaintenance) return;
  const run = () =>
    void cleanupExpiredRecords().catch(() =>
      console.error("Scheduled database cleanup will retry later."),
    );
  run();
  processState.workshopMaintenance = setInterval(run, 15 * 60 * 1000);
  processState.workshopMaintenance.unref();
}
