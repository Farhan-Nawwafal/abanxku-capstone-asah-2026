import { activeSessions, endOtherSessions } from "@/backend/account-sessions";
import { readPhoto, savePhoto } from "@/backend/photos";
import { payrollQuote, payrollHistory } from "@/backend/payroll-query";
import { assistantRequest, assistantResult } from "@/backend/model-jobs";
import { assistantHistory } from "@/backend/assistant-history";
import { setSystemActor } from "@/backend/row-access";
import {
  createTeamAccount,
  deleteTeamAccount,
  deleteMechanicProfile,
} from "@/backend/team";
import { sessionToken } from "@/lib/session-cookie";
import { Prisma } from "@/generated/prisma/client";
import { z, ZodError } from "zod";
import { db } from "@/backend/db";
import {
  requireRole,
  requireUser,
  currentUser,
  createSession,
  destroySession,
  rateLimit,
} from "@/backend/auth";
import { issueStreamlitProof } from "@/backend/streamlit-access";
import {
  hashPassword,
  hashToken,
  randomToken,
  verifyPassword,
} from "@/backend/password";
import {
  loginSchema,
  registerSchema,
  dateSchema,
  newPasswordSchema,
} from "@/lib/schemas";
import { acquireRequest } from "@/backend/capacity";
import { applicationUrls, inlineModels } from "@/backend/environment";
import { AppError } from "@/lib/errors";
import {
  actorHeader,
  assertWorkspaceActor,
  workspaceActor,
} from "@/lib/workspace-actor";
import * as service from "@/backend/services";
import { localDate } from "@/lib/format";
import { getSettings, saveSettings } from "@/backend/settings";
import { PriceReviewRequired } from "@/lib/catalog-price-review";
import { inbox, markNotificationsRead } from "@/backend/notifications";
import { financeHistory, saleHistory, stockHistory } from "@/backend/history";
export type Defer = (task: () => Promise<void>) => void;

// Only schedule after the inventory transaction has returned successfully.
// Deployments with a separate worker leave the queued rows to that worker.
function stockResponse(
  after: Defer,
  result: {
    id: string;
    lines?: { productId: string | null }[];
    status?: string;
  },
  status = 200,
) {
  if (inlineModels() && process.env.MODEL_SERVICE_URL) {
    const ids = result.lines
      ? result.lines.flatMap((line) =>
          result.status === "PAID" && line.productId ? [line.productId] : [],
        )
      : [result.id];
    if (ids.length)
      after(async () => {
        try {
          const { processStockEvents } = await import("@/backend/model-worker");
          await processStockEvents(ids);
        } catch {
          console.warn(
            "Antrean prediksi stok belum selesai. Periksa koneksi layanan.",
          );
        }
      });
  }
  return json(result, status);
}

function analyticsFilters(q: URLSearchParams) {
  const source = q.get("source") === "live" ? "live" : "historical";
  const from = dateSchema.parse(
    q.get("from") ?? (source === "historical" ? "2024-01-01" : localDate()),
  );
  const to = dateSchema.parse(
    q.get("to") ?? (source === "historical" ? "2025-12-31" : localDate()),
  );
  if (from > to || +new Date(to) - +new Date(from) > 3660 * 86400000)
    throw new AppError("Pilih rentang tanggal yang valid, maksimal 10 tahun.");
  return {
    source,
    from,
    to,
    category: q.get("category") ?? "",
    status: q.get("status") ?? "all",
  };
}

export async function handle(req: Request, path: string[], after: Defer) {
  const release = acquireRequest();
  if (!release)
    return json(
      { error: "Server sedang sibuk. Tunggu sebentar lalu coba lagi." },
      503,
    );
  try {
    const session = sessionToken(req.headers);
    const url = new URL(req.url);
    const route = path.join("/");
    const method = req.method;
    let body: unknown = {};
    if (method !== "GET") {
      const origin = req.headers.get("origin");
      const accepted = new Set(
        applicationUrls().map((url) => new URL(url).origin),
      );
      if (process.env.NODE_ENV !== "production") {
        accepted.add("http://127.0.0.1:3000");
        accepted.add("http://localhost:3000");
      }
      if (!origin || !accepted.has(origin))
        throw new AppError(
          "Permintaan berasal dari halaman yang tidak diizinkan.",
          403,
        );
      if (!req.headers.get("content-type")?.startsWith("application/json"))
        throw new AppError("Gunakan format JSON.", 415);
      const reader = req.body?.getReader();
      const decoder = new TextDecoder();
      let raw = "",
        bytes = 0;
      if (Number(req.headers.get("content-length")) > 65536)
        throw new AppError("Data terlalu besar.", 413);
      if (reader) {
        while (true) {
          const chunk = await reader.read();
          if (chunk.done) break;
          bytes += chunk.value.byteLength;
          if (bytes > 65536) {
            await reader.cancel();
            throw new AppError("Data terlalu besar.", 413);
          }
          raw += decoder.decode(chunk.value, { stream: true });
        }
        raw += decoder.decode();
      }
      try {
        body = JSON.parse(raw);
      } catch {
        throw new AppError("Format data tidak valid.");
      }
    }
    if (method === "POST" && route === "auth/login") {
      const input = loginSchema.parse(body);
      await rateLimit("login", input.email);
      await rateLimit("login-global", "global", 300);
      const user = await db.user.findUnique({
        where: { email: input.email },
        select: { id: true, role: true, status: true, passwordHash: true },
      });
      // Equal scrypt work for unknown accounts reduces email enumeration by timing.
      const fallback =
        "scrypt:00000000000000000000000000000000:" + "0".repeat(128);
      const valid = await verifyPassword(
        input.password,
        user?.passwordHash ?? fallback,
      );
      if (!user || !valid)
        throw new AppError("Email atau kata sandi belum sesuai.", 401);
      if (user.status !== "ACTIVE")
        throw new AppError(
          "Akun belum aktif. Hubungi pemilik bengkel untuk persetujuan.",
          403,
        );
      const cookie = await createSession(user.id, input.remember);
      const response = json({ ok: true, actor: workspaceActor(user) });
      response.headers.set("Set-Cookie", cookie);
      return response;
    }
    if (method === "POST" && route === "auth/register") {
      const input = registerSchema.parse(body);
      await rateLimit("register", "global", 30);
      if (await db.user.findUnique({ where: { email: input.email } }))
        throw new AppError(
          "Pendaftaran tidak dapat diproses. Gunakan email lain atau hubungi pemilik.",
        );
      await db.user.create({
        data: {
          name: input.name,
          email: input.email,
          passwordHash: await hashPassword(input.password),
          role: input.role,
          status: "PENDING",
        },
      });
      return json({ ok: true }, 201);
    }
    if (method === "POST" && route === "auth/forgot") {
      const { email } = z
        .object({ email: z.email().transform((s) => s.toLowerCase()) })
        .parse(body);
      await rateLimit("reset", email, 3);
      await rateLimit("reset-global", "global", 50);
      const user = await db.user.findUnique({
        where: { email },
        select: { id: true, status: true },
      });
      if (user?.status === "ACTIVE") {
        const token = randomToken();
        await db.passwordReset.create({
          data: {
            id: hashToken(token),
            userId: user.id,
            expiresAt: new Date(Date.now() + 1800000),
          },
        });
        try {
          const { sendReset } = await import("@/backend/mail");
          await sendReset(email, token);
        } catch {
          console.error("Password reset delivery unavailable; configure SMTP.");
        }
      }
      return json({
        message:
          "Jika email terdaftar dan aktif, instruksi pemulihan akan dikirim. Jika tidak menerima email, hubungi pemilik bengkel.",
      });
    }
    if (method === "POST" && route === "auth/reset") {
      const { token, password } = z
        .object({
          token: z.string().min(32).max(128),
          password: newPasswordSchema,
        })
        .parse(body);
      await rateLimit("reset-use", "global", 30);
      const passwordHash = await hashPassword(password);
      await service.transaction(async (tx) => {
        const reset = await tx.passwordReset.findUnique({
          where: { id: hashToken(token) },
        });
        if (!reset || reset.usedAt || reset.expiresAt < new Date())
          throw new AppError(
            "Tautan sudah kedaluwarsa atau sudah digunakan. Minta tautan baru.",
          );
        await tx.user.update({
          where: { id: reset.userId },
          data: { passwordHash },
        });
        await tx.passwordReset.updateMany({
          where: { userId: reset.userId, usedAt: null },
          data: { usedAt: new Date() },
        });
        await tx.session.deleteMany({ where: { userId: reset.userId } });
      });
      return json({ ok: true });
    }
    const expectedActor = req.headers.get(actorHeader);
    if (method === "POST" && route === "auth/logout") {
      if (expectedActor !== null) {
        const active = await currentUser(session);
        if (active) assertWorkspaceActor(expectedActor, active);
      }
      const response = json({ ok: true });
      response.headers.set("Set-Cookie", await destroySession(session));
      return response;
    }
    const user = await requireUser(session);
    assertWorkspaceActor(expectedActor, user);
    const vehicleLookup = method === "POST" && route === "sales/vehicle";
    const read = method === "GET" || vehicleLookup;
    await rateLimit(
      read ? "api-read" : "api-write",
      user.id,
      read ? 900 : 180,
    );
    if (method === "GET" && route === "session") return json(user);
    if (method === "GET" && route === "workspace")
      return json({
        user,
        data: await service.snapshot(user.role, user.id, "workspace"),
      });
    if (route === "session/others" && (method === "GET" || method === "POST")) {
      const token = session;
      if (!token)
        throw new AppError("Sesi berakhir. Silakan masuk kembali.", 401);
      if (method === "GET") return json(await activeSessions(user.id, token));
      await rateLimit("end-sessions", user.id, 6);
      const { password } = z
        .object({ password: z.string().min(1).max(128) })
        .strict()
        .parse(body);
      return json(await endOtherSessions(user.id, token, password));
    }
    if (method === "POST" && route === "streamlit/authorize") {
      return json(issueStreamlitProof(user.role, session, body));
    }
    if (
      path.length === 3 &&
      path[0] === "mechanics" &&
      path[2] === "work" &&
      method === "GET"
    )
      return json(
        await service.openServiceWork(
          path[1],
          url.searchParams.get("page"),
          user,
          Object.fromEntries(url.searchParams),
        ),
      );
    if (path.length === 2 && path[0] === "work" && method === "PATCH")
      return json(await service.advanceWork(path[1], body, user));
    if (route === "photos/profile" || route === "photos/workshop") {
      const scope = route === "photos/profile" ? "profile" : "workshop";
      if (method === "GET") return await readPhoto(scope, user.id);
      if (method === "PATCH") {
        if (scope === "workshop" && user.role !== "OWNER")
          throw new AppError("Foto bengkel hanya dapat diubah pemilik.", 403);
        await rateLimit("photo", user.id, 12);
        return json(await savePhoto(scope, user.id, body));
      }
    }
    if (route === "notifications" && method === "GET")
      return json(await inbox(user.id));
    if (route === "notifications/read" && method === "POST") {
      const { id } = z
        .object({ id: z.string().max(100).optional() })
        .strict()
        .parse(body);
      return json(await markNotificationsRead(user.id, id));
    }
    if (route === "settings") {
      if (method === "GET") {
        requireRole(user.role, ["OWNER"]);
        return json(await getSettings());
      }
      if (method === "PATCH") {
        requireRole(user.role, ["OWNER"]);
        return json(await saveSettings(body, user.id));
      }
    }
    if (method === "GET" && route === "operations") {
      requireRole(user.role, ["OWNER", "CASHIER"]);
      const { operationsReview } = await import("@/backend/operations");
      const params = url.searchParams;
      return json(
        await operationsReview(user, params.get("date"), params.get("view")),
      );
    }
    if (method === "GET" && route === "system/health") {
      requireRole(user.role, ["OWNER"]);
      await rateLimit("system-health", user.id, 12);
      const { systemHealth } = await import("@/backend/system-health");
      return json(await systemHealth(user.id));
    }
    // Keep the exact registration out of URL logs during this read-only lookup.
    if (vehicleLookup) {
      requireRole(user.role, ["OWNER", "CASHIER"]);
      await rateLimit("vehicle-history", user.id, 60);
      return json(await service.vehicleHistory(body));
    }
    if (method === "GET" && route === "sales/confirmation") {
      requireRole(user.role, ["OWNER", "CASHIER"]);
      return json(
        await service.confirmSale(
          user.id,
          Object.fromEntries(url.searchParams),
        ),
      );
    }
    if (method === "GET" && route === "sales/search") {
      requireRole(user.role, ["OWNER", "CASHIER"]);
      const term = z
        .string()
        .trim()
        .min(2)
        .max(80)
        .parse(url.searchParams.get("q"));
      return json(
        await db.sale.findMany({
          where: {
            OR: ["number", "customer", "plate"].map((key) => ({
              [key]: {
                contains: term.replace(/[\\%_]/g, "\\$&"),
                mode: "insensitive",
              },
            })),
          },
          orderBy: [{ createdAt: "desc" }, { id: "desc" }],
          select: { id: true, number: true, plate: true, customer: true },
          take: 6,
        }),
      );
    }
    if (method === "GET" && ["sales", "finance/history"].includes(route)) {
      requireRole(user.role, ["OWNER", "CASHIER"]);
      const query = Object.fromEntries(url.searchParams);
      return json(
        route === "sales"
          ? await saleHistory(query)
          : await financeHistory(
              query,
              user.role === "CASHIER" ? user.id : undefined,
            ),
      );
    }
    if (
      method === "GET" &&
      path.length === 3 &&
      path[0] === "products" &&
      path[2] === "history"
    ) {
      requireRole(user.role, ["OWNER", "CASHIER"]);
      return json(
        await stockHistory(
          path[1],
          Object.fromEntries(url.searchParams),
          user.role === "OWNER",
        ),
      );
    }

    if (method === "GET" && route === "snapshot") {
      const view =
        url.searchParams.get("view") === "workspace" ? "workspace" : "detail";
      const data = await service.snapshot(user.role, user.id, view);
      // Older clients and full snapshots always receive the entire catalog.
      if (data.catalogVersion && req.headers.get("x-yonk-catalog") === data.catalogVersion)
        return json({ ...data, products: null });
      return json(data);
    }
    if (method === "GET" && route === "analytics") {
      requireRole(user.role, ["OWNER"]);
      const { analytics } = await import("@/backend/analytics");
      return json(await analytics(analyticsFilters(url.searchParams)));
    }
    if (method === "POST" && route === "analytics/insight") {
      requireRole(user.role, ["OWNER"]);
      await rateLimit("insight", user.id, 10);
      const { ownerInsight } = await import("@/backend/key-insights");
      return json(
        await ownerInsight(user.id, analyticsFilters(url.searchParams)),
      );
    }
    if (path[0] === "users") {
      if (method === "GET") requireRole(user.role, ["OWNER"]);
      else requireRole(user.role, ["OWNER"]);
      if (method === "GET" && path.length === 1)
        return json(
          await db.user.findMany({
            select: {
              id: true,
              name: true,
              email: true,
              role: true,
              status: true,
              mechanicId: true,
              createdAt: true,
            },
            orderBy: { createdAt: "desc" },
          }),
        );
      if (method === "POST" && path.length === 1)
        return json(await createTeamAccount(body, user.id), 201);
      if (method === "DELETE" && path.length === 2)
        return json(await deleteTeamAccount(path[1], user.id));
      if (method === "PATCH" && path.length === 2) {
        const data = z
          .object({
            status: z.enum(["ACTIVE", "DISABLED", "PENDING"]),
            name: registerSchema.shape.name.optional(),
            email: registerSchema.shape.email.optional(),
            role: z.enum(["CASHIER", "MECHANIC"]),
            mechanicId: z.string().min(1).max(100).nullable().optional(),
          })
          .strict()
          .parse(body);
        await service.transaction(async (tx) => {
          const target = await tx.user.findUnique({ where: { id: path[1] } });
          if (!target || target.role === "OWNER" || target.id === user.id)
            throw new AppError(
              "Akun pemilik tidak dapat diubah lewat formulir ini.",
            );
          const mechanicId =
            data.role === "MECHANIC"
              ? data.mechanicId === undefined
                ? target.mechanicId
                : data.mechanicId
              : null;
          if (
            mechanicId &&
            data.status === "ACTIVE" &&
            !(await tx.mechanic.findFirst({
              where: { id: mechanicId, active: true },
            }))
          )
            throw new AppError("Profil montir tidak ditemukan.", 404);
          if (
            data.role === "MECHANIC" &&
            data.status === "ACTIVE" &&
            !mechanicId
          )
            throw new AppError(
              "Hubungkan profil montir sebelum mengaktifkan akun.",
            );
          if (data.role !== target.role || mechanicId !== target.mechanicId) {
            await setSystemActor(tx);
            await tx.notification.deleteMany({ where: { userId: target.id } });
            await tx.modelJob.deleteMany({ where: { userId: target.id } });
          }
          if (data.email && data.email !== target.email)
            await tx.passwordReset.deleteMany({ where: { userId: target.id } });
          await tx.user.update({
            where: { id: target.id },
            data: { ...data, mechanicId },
          });
          await tx.session.deleteMany({ where: { userId: target.id } });
          await tx.auditLog.create({
            data: {
              userId: user.id,
              action: "UPDATE_USER",
              entity: target.id,
              detail: `${data.role} ${data.status}`,
            },
          });
        });
        return json({ ok: true });
      }
    }
    if (route === "audit" && method === "GET") {
      requireRole(user.role, ["OWNER"]);
      return json(
        await db.auditLog.findMany({
          take: 100,
          orderBy: { createdAt: "desc" },
          include: { user: { select: { name: true } } },
        }),
      );
    }
    if (route === "profile" && method === "PATCH") {
      const data = z
        .object({
          name: z.string().trim().min(2).max(80),
          currentPassword: z.string().min(1).max(128),
          password: newPasswordSchema.optional(),
        })
        .strict()
        .parse(body);
      const account = await db.user.findUniqueOrThrow({
        where: { id: user.id },
      });
      await rateLimit("profile", user.id);
      if (!(await verifyPassword(data.currentPassword, account.passwordHash)))
        throw new AppError("Kata sandi saat ini tidak sesuai.");
      await service.transaction(async (tx) => {
        await tx.user.update({
          where: { id: user.id },
          data: {
            name: data.name,
            ...(data.password
              ? { passwordHash: await hashPassword(data.password) }
              : {}),
          },
        });
        if (data.password)
          await tx.session.deleteMany({ where: { userId: user.id } });
      });
      return json({ ok: true, loginAgain: Boolean(data.password) });
    }
    if (
      method === "GET" &&
      (route === "payroll/history" ||
        (path[0] === "mechanics" && path.length === 3 && path[2] === "quote"))
    ) {
      requireRole(user.role, ["OWNER", "MECHANIC"]);
      const query = Object.fromEntries(url.searchParams);
      return json(
        route === "payroll/history"
          ? await payrollHistory(query, user)
          : await payrollQuote(path[1], query, user),
      );
    }
    if (route === "assistant" && method === "POST") {
      const { prompt } = z
        .object({ prompt: z.string().trim().min(1).max(1000) })
        .strict()
        .parse(body);
      await rateLimit("assistant", user.id, 20);
      return json(await assistantRequest(user, prompt));
    }
    if (route === "assistant/history" && method === "GET")
      return json(await assistantHistory(user.id));
    if (path[0] === "assistant" && path.length === 2 && method === "GET")
      return json(await assistantResult(user.id, path[1]));
    requireRole(user.role, ["OWNER", "CASHIER"]);
    if (method === "GET" && route === "export") {
      requireRole(user.role, ["OWNER"]);
      await rateLimit("export", user.id, 6);
      const { exportCash } = await import("@/backend/reports");
      const report = await exportCash(Object.fromEntries(url.searchParams));
      return new Response(new Uint8Array(report.body), {
        headers: {
          "Content-Type": report.contentType,
          "Content-Disposition": `attachment; filename="${report.filename}"`,
          "Cache-Control": "no-store",
          "X-Content-Type-Options": "nosniff",
        },
      });
    }
    if (path[0] === "products") {
      if (method === "GET" && route === "products/codes")
        return json(await service.productCodes(user.role === "OWNER"));
      if (method === "POST" && path.length === 1)
        return stockResponse(
          after,
          await service.createProduct(body, user.id),
          201,
        );
      if (method === "PATCH" && path.length === 2)
        return stockResponse(
          after,
          await service.updateProduct(path[1], body, user.id),
        );
      if (method === "DELETE" && path.length === 2) {
        requireRole(user.role, ["OWNER"]);
        await service.archiveProduct(path[1], user.id);
        return json({ ok: true });
      }
      if (method === "POST" && path[2] === "receive")
        return stockResponse(
          after,
          await service.receiveStock(path[1], body, user.id),
        );
      if (method === "POST" && path[2] === "move") {
        const move = z
          .object({
            location: z.string(),
            expectedUpdatedAt: z.string().datetime().optional(),
          })
          .parse(body);
        return stockResponse(
          after,
          await service.moveProduct(
            path[1],
            move.location,
            user.id,
            move.expectedUpdatedAt,
          ),
        );
      }
    }
    if (path[0] === "sales") {
      if (method === "POST" && path[2] === "complete")
        return json(await service.completeSale(path[1], user.id));
      if (method === "POST" && path.length === 1)
        return stockResponse(
          after,
          await service.createSale(body, user.id, true),
          201,
        );
      if (method === "POST" && path[2] === "pay")
        return stockResponse(
          after,
          await service.paySale(path[1], body, user.id),
        );
      if (method === "DELETE" && path.length === 2) {
        await service.discardSale(path[1], user.id);
        return json({ ok: true });
      }
    }
    if (path[0] === "mechanics") {
      requireRole(user.role, ["OWNER"]);
      if (method === "DELETE" && path.length === 2)
        return json(await deleteMechanicProfile(path[1], user.id));
      if (method === "PATCH" && path.length === 2)
        return json(await service.updateMechanic(path[1], body, user.id));
      if (method === "POST" && path.length === 1)
        return json(await service.createMechanic(body, user.id), 201);
      if (method === "POST" && path[2] === "pay")
        return json(await service.payWage(path[1], body, user.id));
    }
    if (route === "cash" && method === "POST")
      return json(await service.createCash(body, user.id), 201);
    if (route === "cash/close" && method === "POST") {
      requireRole(user.role, ["OWNER"]);
      return json(await service.closeCash(body, user.id), 201);
    }
    throw new AppError("Halaman API tidak ditemukan.", 404);
  } catch (e) {
    if (e instanceof PriceReviewRequired)
      return json({ error: e.message, priceReview: e.review }, e.status);
    if (e instanceof AppError) return json({ error: e.message }, e.status);
    if (e instanceof ZodError)
      return json(
        {
          error: e.issues[0]?.message ?? "Periksa kolom yang Anda isi.",
          fields: e.flatten().fieldErrors,
        },
        400,
      );
    if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002")
      return json(
        {
          error:
            e.meta?.modelName === "Product"
              ? "Kode barang atau kombinasi nama, kategori, satuan, dan lokasi sudah digunakan. Muat ulang katalog."
              : "Data sudah tersimpan. Periksa kode unik atau muat ulang halaman.",
        },
        409,
      );
    if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2004")
      return json(
        {
          error:
            "Data bertentangan dengan aturan transaksi. Muat ulang dan periksa kembali.",
        },
        409,
      );
    if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2025")
      return json({ error: "Data tidak ditemukan. Muat ulang halaman." }, 404);
    if (
      e instanceof Prisma.PrismaClientKnownRequestError &&
      ["P1001", "P1002", "P1008", "P1017", "P2024", "P2028"].includes(e.code)
    ) {
      console.error("API temporarily unavailable", e.code);
      return json(
        {
          error:
            "Server sedang sibuk atau koneksi database terputus. Tunggu sebentar lalu coba lagi.",
        },
        503,
      );
    }
    console.error(
      "API failure",
      e instanceof Error ? e.name : "UnknownError",
      e instanceof Prisma.PrismaClientKnownRequestError
        ? e.code
        : "UNCLASSIFIED",
    );
    return json(
      {
        error:
          "Permintaan belum dapat diproses. Periksa koneksi database lalu coba lagi.",
      },
      500,
    );
  } finally {
    release();
  }
}
function json(data: unknown, status = 200) {
  return Response.json(data, {
    status,
    headers: {
      "Cache-Control": "no-store",
      ...(status === 429
        ? { "Retry-After": "900" }
        : status === 503
          ? { "Retry-After": "5" }
          : {}),
    },
  });
}
