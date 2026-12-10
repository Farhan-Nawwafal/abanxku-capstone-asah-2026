import { z } from "zod";
import { db } from "./db";
import { AppError } from "../lib/errors";
import { transaction } from "./services";

const photoInput = z
  .object({
    image: z
      .string()
      .max(62000)
      .regex(/^data:image\/webp;base64,[A-Za-z0-9+/]+={0,2}$/)
      .nullable(),
  })
  .strict();
type PhotoScope = "profile" | "workshop";

export async function readPhoto(scope: PhotoScope, userId: string) {
  const select = { photoData: true };
  const row =
    scope === "profile"
      ? await db.user.findUnique({ where: { id: userId }, select })
      : await db.workshopSettings.findUnique({
          where: { id: "workshop" },
          select,
        });
  if (!row?.photoData) throw new AppError("Foto belum tersedia.", 404);
  return new Response(new Uint8Array(row.photoData), {
    headers: {
      "Content-Type": "image/webp",
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}

export async function savePhoto(
  scope: PhotoScope,
  userId: string,
  body: unknown,
) {
  const { image } = photoInput.parse(body);
  let photoData: Uint8Array<ArrayBuffer> | null = null;
  if (image) {
    const bytes = Buffer.from(image.slice(image.indexOf(",") + 1), "base64");
    if (
      bytes.toString("ascii", 0, 4) !== "RIFF" ||
      bytes.toString("ascii", 8, 12) !== "WEBP"
    )
      throw new AppError("Format foto tidak sesuai.");
    try {
      const { default: sharp } = await import("sharp");
      const decoded = sharp(bytes, {
        limitInputPixels: 512 * 512,
        failOn: "warning",
      });
      const buffer = await decoded
        .resize(192, 192, { fit: "cover" })
        .webp({ quality: 80 })
        .toBuffer();
      photoData = new Uint8Array(buffer);
    } catch {
      throw new AppError("Foto tidak dapat dibaca. Pilih gambar lain.");
    }
  }
  return transaction(async (tx) => {
    const data = { photoData, photoVersion: photoData ? { increment: 1 } : 0 };
    const select = { photoVersion: true };
    const result =
      scope === "profile"
        ? await tx.user.update({ where: { id: userId }, data, select })
        : await tx.workshopSettings.upsert({
            where: { id: "workshop" },
            update: data,
            create: {
              id: "workshop",
              photoData,
              photoVersion: photoData ? 1 : 0,
            },
            select,
          });
    await tx.auditLog.create({
      data: {
        userId,
        action: "UPDATE_PHOTO",
        entity: scope,
        detail:
          scope === "profile"
            ? "Foto profil diperbarui"
            : "Foto bengkel diperbarui",
      },
    });
    return result;
  });
}
