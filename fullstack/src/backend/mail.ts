import nodemailer from "nodemailer";
import { mkdir, writeFile } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import { applicationUrls } from "./environment";
export async function sendReset(email: string, token: string) {
  const link = new URL("/reset-password", applicationUrls()[0]);
  link.searchParams.set("token", token);
  const message = {
    from: process.env.SMTP_FROM,
    to: email,
    subject: "Atur ulang kata sandi YONK JAYA",
    text: `Gunakan tautan ini dalam 30 menit untuk mengganti kata sandi:\n${link}\n\nAbaikan jika Anda tidak meminta perubahan.`,
  };
  if (process.env.SMTP_HOST) {
    const transport = nodemailer.createTransport({
      host: process.env.SMTP_HOST,
      port: Number(process.env.SMTP_PORT ?? 587),
      secure: process.env.SMTP_PORT === "465",
      auth: { user: process.env.SMTP_USER, pass: process.env.SMTP_PASSWORD },
    });
    await transport.sendMail(message);
  } else if (process.env.NODE_ENV !== "production") {
    await mkdir(".work/outbox", { recursive: true });
    await writeFile(
      `.work/outbox/${randomUUID()}.json`,
      JSON.stringify(message, null, 2),
      { mode: 0o600 },
    );
  } else throw new Error("SMTP belum dikonfigurasi.");
}
