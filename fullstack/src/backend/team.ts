import { z } from "zod";
import { AppError } from "@/lib/errors";
import { registerSchema } from "@/lib/schemas";
import { hashPassword } from "./password";
import { transaction } from "./services";
import { setSystemActor } from "./row-access";

export async function createTeamAccount(body: unknown, actorId: string) {
  const input = registerSchema
    .omit({ remember: true })
    .extend({
      mechanicId: z.string().min(1).max(100).nullable().optional(),
    })
    .strict()
    .parse(body);
  const mechanicId = input.role === "MECHANIC" ? input.mechanicId : null;
  if (input.role === "MECHANIC" && !mechanicId)
    throw new AppError("Pilih profil kerja untuk akun montir.");
  const passwordHash = await hashPassword(input.password);
  return transaction(async (tx) => {
    if (
      mechanicId &&
      !(await tx.mechanic.findFirst({
        where: { id: mechanicId, active: true },
      }))
    )
      throw new AppError("Pilih profil montir yang aktif.", 409);
    if (
      await tx.user.findFirst({
        where: {
          OR: [{ email: input.email }, ...(mechanicId ? [{ mechanicId }] : [])],
        },
        select: { id: true },
      })
    )
      throw new AppError(
        "Email atau profil montir sudah digunakan akun lain.",
        409,
      );
    const account = await tx.user.create({
      data: {
        name: input.name,
        email: input.email,
        passwordHash,
        role: input.role,
        status: "ACTIVE",
        mechanicId,
      },
      select: { id: true },
    });
    await tx.auditLog.create({
      data: {
        userId: actorId,
        entity: account.id,
        action: "CREATE_USER",
        detail: input.role,
      },
    });
    return account;
  });
}

export async function deleteTeamAccount(id: string, actorId: string) {
  return transaction(async (tx) => {
    const user = await tx.user.findUnique({
      where: { id },
      select: {
        role: true,
        _count: {
          select: {
            sales: true,
            stockReceipts: true,
            cashRecords: true,
            audit: true,
          },
        },
      },
    });
    if (!user) throw new AppError("Akun tidak ditemukan.", 404);
    if (user.role === "OWNER" || id === actorId)
      throw new AppError("Akun pemilik dilindungi.", 403);
    if (Object.values(user._count).some(Boolean))
      throw new AppError(
        "Akun memiliki riwayat operasional. Pilih Nonaktifkan akun untuk menutup akses dan menyimpan riwayat.",
        409,
      );
    await setSystemActor(tx);
    await tx.user.delete({ where: { id } });
    await tx.auditLog.create({
      data: {
        userId: actorId,
        entity: id,
        action: "DELETE_USER",
        detail: user.role,
      },
    });
    return { ok: true };
  });
}

export async function deleteMechanicProfile(id: string, actorId: string) {
  return transaction(async (tx) => {
    const profile = await tx.mechanic.findUnique({
      where: { id },
      select: {
        account: { select: { id: true } },
        _count: { select: { lines: true, wages: true, paidDays: true } },
      },
    });
    if (!profile) throw new AppError("Profil montir tidak ditemukan.", 404);
    if (Object.values(profile._count).some(Boolean))
      throw new AppError(
        "Profil memiliki riwayat pekerjaan atau ongkos. Pilih status Nonaktif agar riwayat tetap tersedia.",
        409,
      );
    if (profile.account)
      throw new AppError(
        "Profil masih terhubung ke akun. Kelola akun tersebut di Pengaturan sebelum menghapus profil.",
        409,
      );
    await tx.mechanic.delete({ where: { id } });
    await tx.auditLog.create({
      data: {
        userId: actorId,
        entity: id,
        action: "DELETE_MECHANIC",
        detail: "Profil tanpa riwayat dihapus.",
      },
    });
    return { ok: true };
  });
}
