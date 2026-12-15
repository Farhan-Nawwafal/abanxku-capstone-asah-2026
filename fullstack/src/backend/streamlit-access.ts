import { createHmac, timingSafeEqual } from "node:crypto";
import { z } from "zod";
import type { Role } from "@/generated/prisma/client";
import { AppError } from "@/lib/errors";
import { hashToken } from "./password";
import { db } from "./db";

const lifetime = 5 * 60 * 1000;
const hex = z.string().regex(/^[a-f0-9]{64}$/);
const requestSchema = z.strictObject({ challenge: hex });
const verificationSchema = z.strictObject({
  nonce: hex,
  proof: hex,
  expiresAt: z.int().positive(),
});

// Only the Streamlit server knows the nonce. The browser sees its SHA-256
// challenge and a short-lived proof, never the session id or the nonce.
function sign(sessionId: string, challenge: string, expiresAt: number) {
  return createHmac("sha256", sessionId)
    .update(`yonk-jaya:streamlit:owner:v1:${challenge}:${expiresAt}`)
    .digest();
}

/** Called after requireUser() has authenticated this same request. */
export function issueStreamlitProof(
  role: Role,
  cookie: string | undefined,
  body: unknown,
) {
  if (role !== "OWNER" || !cookie || !hex.safeParse(cookie).success)
    throw new AppError("Dasbor ini hanya tersedia untuk pemilik aktif.", 403);
  const { challenge } = requestSchema.parse(body);
  const expiresAt = Date.now() + lifetime;
  const proof = sign(hashToken(cookie), challenge, expiresAt).toString("hex");
  return { proof, expiresAt };
}

export async function verifyStreamlitProof(body: unknown) {
  const input = verificationSchema.safeParse(body);
  if (!input.success) return null;
  const { nonce, proof, expiresAt } = input.data;
  const now = Date.now();
  if (expiresAt <= now || expiresAt > now + lifetime) return null;

  // Recheck the original session on every verification. Signing out or
  // revoking owner access must invalidate even an unexpired proof.
  const sessions = await db.session.findMany({
    where: {
      expiresAt: { gt: new Date(now) },
      user: { role: "OWNER", status: "ACTIVE" },
    },
    select: { id: true, expiresAt: true, user: { select: { email: true } } },
  });
  const challenge = hashToken(nonce);
  const supplied = Buffer.from(proof, "hex");
  let email: string | null = null;
  for (const session of sessions) {
    const expected = sign(session.id, challenge, expiresAt);
    if (
      timingSafeEqual(expected, supplied) &&
      session.expiresAt.getTime() > Date.now()
    )
      email = session.user.email;
  }
  return expiresAt > Date.now() ? email : null;
}
