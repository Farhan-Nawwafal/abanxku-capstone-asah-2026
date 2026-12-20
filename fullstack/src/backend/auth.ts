import { serialize } from "cookie";
import { SESSION_COOKIE } from "@/lib/session-cookie";
import { db } from "./db";
import { applicationUrls } from "./environment";
import { AppError } from "../lib/errors";
import { hashToken, randomToken } from "./password";
import type { Role } from "@/generated/prisma/client";
export async function currentUser(raw: string | undefined) {
  if (!raw || !/^[a-f0-9]{64}$/.test(raw)) return null;
  // Resolve both authorization conditions in one statement, scoped to this request.
  return db.user.findFirst({
    where: {
      status: "ACTIVE",
      sessions: { some: { id: hashToken(raw), expiresAt: { gt: new Date() } } },
    },
    select: {
      id: true,
      name: true,
      email: true,
      role: true,
      status: true,
      photoVersion: true,
    },
  });
}
export function requireRole(role: Role, roles: readonly Role[]) {
  if (!roles.includes(role))
    throw new AppError(
      "Akun Anda tidak memiliki akses untuk tindakan ini.",
      403,
    );
}
export async function requireUser(
  token: string | undefined,
  roles: Role[] = ["OWNER", "CASHIER", "MECHANIC"],
) {
  const user = await currentUser(token);
  if (!user) throw new AppError("Sesi berakhir. Silakan masuk kembali.", 401);
  requireRole(user.role, roles);
  return user;
}
export async function createSession(userId: string, remember: boolean) {
  const token = randomToken();
  const duration = remember ? 30 * 86400 : 8 * 3600;
  await db.session.create({
    data: {
      id: hashToken(token),
      userId,
      expiresAt: new Date(Date.now() + duration * 1000),
    },
  });
  return serialize(SESSION_COOKIE, token, {
    httpOnly: true,
    secure: new URL(applicationUrls()[0]).protocol === "https:",
    sameSite: "lax",
    path: "/",
    ...(remember ? { maxAge: duration } : {}),
  });
}
export async function destroySession(token: string | undefined) {
  if (token) await db.session.deleteMany({ where: { id: hashToken(token) } });
  return serialize(SESSION_COOKIE, "", {
    httpOnly: true,
    secure: new URL(applicationUrls()[0]).protocol === "https:",
    sameSite: "lax",
    path: "/",
    maxAge: 0,
  });
}
export async function rateLimit(scope: string, identifier: string, limit = 10) {
  const key = hashToken(scope + ":" + identifier.toLowerCase());
  if (process.env.RATE_LIMIT_REDIS_URL) {
    const { redisRateCount } = await import("./redis-limit");
    if ((await redisRateCount(process.env.RATE_LIMIT_REDIS_URL, key)) > limit)
      throw new AppError(
        "Terlalu banyak percobaan. Coba kembali dalam 15 menit.",
        429,
      );
    return;
  }
  // PostgreSQL atomic increment keeps limits consistent across application instances.
  const results = await db.$queryRaw<Array<{ count: number }>>`
    INSERT INTO "LoginAttempt" ("key", "count", "expiresAt")
    VALUES (${key}, 1, NOW() + INTERVAL '15 minutes')
    ON CONFLICT ("key") DO UPDATE SET
      "count" = CASE WHEN "LoginAttempt"."expiresAt" < NOW() THEN 1 ELSE "LoginAttempt"."count" + 1 END,
      "expiresAt" = CASE WHEN "LoginAttempt"."expiresAt" < NOW() THEN NOW() + INTERVAL '15 minutes' ELSE "LoginAttempt"."expiresAt" END
    RETURNING "count"`;
  if (results[0].count > limit)
    throw new AppError(
      "Terlalu banyak percobaan. Coba kembali dalam 15 menit.",
      429,
    );
}
