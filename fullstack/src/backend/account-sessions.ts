import { db } from "./db";
import { transaction } from "./services";
import { hashToken, verifyPassword } from "./password";
import { AppError } from "../lib/errors";

const expired = () =>
  new AppError("Sesi berakhir. Silakan masuk kembali.", 401);

// A browser session can cover several tabs. Never expose session IDs or hashes.
export async function activeSessions(userId: string, token: string) {
  const id = hashToken(token);
  const now = new Date();
  const session = await db.session.findFirst({
    where: { id, userId, expiresAt: { gt: now }, user: { status: "ACTIVE" } },
    select: {
      expiresAt: true,
      user: {
        select: {
          _count: {
            select: {
              sessions: { where: { id: { not: id }, expiresAt: { gt: now } } },
            },
          },
        },
      },
    },
  });
  if (!session) throw expired();
  return { expiresAt: session.expiresAt, others: session.user._count.sessions };
}

export async function endOtherSessions(
  userId: string,
  token: string,
  password: string,
) {
  const id = hashToken(token);
  const account = await db.user.findFirst({
    where: { id: userId, status: "ACTIVE" },
    select: { passwordHash: true },
  });
  if (!account) throw expired();
  if (!(await verifyPassword(password, account.passwordHash)))
    throw new AppError("Kata sandi saat ini belum sesuai.", 403);

  return transaction(async (tx) => {
    const now = new Date();
    const current = await tx.session.findFirst({
      where: {
        id,
        userId,
        expiresAt: { gt: now },
        user: { status: "ACTIVE", passwordHash: account.passwordHash },
      },
      select: { expiresAt: true },
    });
    if (!current) throw expired();
    const { count } = await tx.session.deleteMany({
      where: { userId, id: { not: id }, expiresAt: { gt: now } },
    });
    if (count > 0)
      await tx.auditLog.create({
        data: {
          userId,
          action: "END_OTHER_SESSIONS",
          entity: userId,
          detail: count + " sesi lain diakhiri",
        },
      });
    return { ended: count };
  });
}
