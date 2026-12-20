import {
  catalogAnswer,
  queuedStockTask,
  runStockModel,
  stockSubject,
  supportsStockQuestion,
} from "./stock-model";
import { answerGuide, guideFor } from "./assistant-guide";
import {
  earliestAnswer,
  safeAnswer,
  saveModelAnswer,
} from "./assistant-history";
import { randomUUID } from "node:crypto";
import { inlineModels } from "./environment";
import { db } from "./db";
import { withRowActor } from "./row-access";
import { AppError } from "../lib/errors";
import { dayBounds, localDate, money } from "../lib/format";
import type { User } from "../lib/types";

/** Only allowed fields enter the model context. The model never receives DB credentials. */
export async function assistantRequest(
  user: User,
  prompt: string,
): Promise<{
  answer: string;
  mode: string;
  showStock?: boolean;
  jobId?: string;
  source?: string;
  saved?: boolean;
}> {
  const showStock =
    /\b(?:di)?resto(?:k|ck)\b|\b(?:status|kondisi|ringkasan) stok\b/i.test(
      prompt,
    ) ||
    (/stok|barang|suku cadang|sparepart|persediaan/i.test(prompt) &&
      /habis|kosong|menipis|kritis|minimum|perhatian|perlu (?:dibeli|dipesan|diisi)/i.test(
        prompt,
      ));
  const asksLocation =
    /\b(?:rak|lokasi|letak|disimpan|tersimpan|diletakkan|ketersediaan|di ?mana)\b/i.test(
      prompt,
    );
  if (
    !showStock &&
    !asksLocation &&
    !supportsStockQuestion(prompt) &&
    !guideFor(prompt, user.role) &&
    !/stok|barang|bengkel|servis|montir|nota|jual|kas|oli|suku cadang|sparepart|bundling|rak|lokasi|pengeluaran|pendapatan|pekerjaan|ongkos|gaji/i.test(
      prompt,
    )
  )
    return {
      mode: "out-of-scope",
      answer:
        "Saya membantu pekerjaan bengkel sesuai akses akun Anda. Pilih salah satu pertanyaan yang tersedia untuk mulai.",
    };
  const actor = await db.user.findFirst({
    where: { id: user.id, status: "ACTIVE" },
    select: { role: true, mechanicId: true },
  });
  if (!actor) throw new AppError("Akun tidak aktif.", 403);
  if (
    actor.role === "MECHANIC" &&
    /keuangan|harga beli|modal|margin|laba|profit|omzet|pendapatan|pengeluaran|gaji (?:orang|montir lain)|ongkos (?:orang|montir lain)/i.test(
      prompt,
    )
  )
    return {
      mode: "out-of-scope",
      answer:
        "Akun montir dapat memeriksa stok, lokasi, pekerjaan, dan ongkos milik sendiri. Ringkasan keuangan bengkel dikelola oleh pemilik.",
    };
  if (
    actor.role === "CASHIER" &&
    /laba|profit|omzet|margin|gaji montir/i.test(prompt)
  ) {
    return {
      mode: "out-of-scope",
      answer:
        "Laporan kinerja dan penggajian tersedia untuk pemilik. Saya dapat membantu Anda memeriksa nota, stok, dan kas pribadi.",
    };
  }
  const guide = guideFor(prompt, actor.role);
  if (guide) {
    const result = await answerGuide(guide);
    if (result.mode !== "gemini_rag" && result.mode !== "rag_fallback")
      return result;
    if (!safeAnswer(result.answer))
      return { mode: "guide", answer: guide.answer };
    const saved = await saveModelAnswer(
      { id: user.id, ...actor },
      {
        topic: guide.title,
        mode: result.mode,
        answer: result.answer,
      },
    );
    return { ...result, saved };
  }
  if (
    asksLocation ||
    (/\b(?:stok|persediaan)\b/i.test(prompt) &&
      (!showStock || stockSubject(prompt).text) &&
      !/prediksi|laris|permintaan|rekomendasi|pesan|pengadaan|ringkas/i.test(
        prompt,
      ))
  )
    return { mode: "catalog", answer: await catalogAnswer(prompt) };

  // Deployments without a persistent worker keep data queries
  // and the bounded HTTP request in the same invocation, without a polling job.
  if (
    inlineModels() &&
    process.env.MODEL_SERVICE_URL &&
    supportsStockQuestion(prompt)
  ) {
    try {
      const output = await runStockModel({ prompt, actor });
      if (!safeAnswer(output.answer))
        throw new Error("Konten jawaban tidak tersedia.");
      if (output.modelVersion === "katalog")
        return { mode: "catalog", answer: output.answer, showStock };
      const saved = await saveModelAnswer(
        { id: user.id, ...actor },
        {
          topic: output.generation
            ? "Ringkasan stok"
            : "Prediksi dan pengadaan stok",
          mode: output.generation ?? "prediction",
          modelVersion: output.modelVersion,
          answer: output.answer,
        },
      );
      return {
        mode: output.generation ?? "ai",
        answer: output.answer,
        showStock,
        saved,
      };
    } catch {
      return {
        mode: "fallback",
        answer:
          "Prediksi belum tersedia. Periksa jumlah dan batas minimum di Stok & Lokasi sebelum memesan.",
        showStock,
      };
    }
  }
  const hasModel = Boolean(
    process.env.MODEL_EXECUTABLE ||
    (process.env.MODEL_SERVICE_URL && supportsStockQuestion(prompt)),
  );
  if (!hasModel && showStock)
    return {
      mode: "fallback",
      showStock,
      answer: "Berikut kondisi stok berdasarkan pencatatan terakhir bengkel.",
    };
  if (!hasModel && supportsStockQuestion(prompt))
    return {
      mode: "fallback",
      answer:
        "Model stok belum terhubung. Anda dapat melihat jumlah barang dan batas minimum di Stok & Lokasi.",
    };
  if (
    !hasModel &&
    /suku cadang|lokasi|\brak\b|\bstok\b|\bsparepart\b|\bbarang\b/i.test(prompt)
  )
    return {
      mode: "fallback",
      answer:
        "Buka Stok & Lokasi lalu cari nama atau SKU barang. Lokasi rak tercantum pada detail barang.",
    };
  const queuedStock = Boolean(
    process.env.MODEL_SERVICE_URL && supportsStockQuestion(prompt),
  );
  const task = queuedStock
    ? await queuedStockTask(prompt)
    : {
        prompt: showStock
          ? "Ringkas stok"
          : actor.role === "MECHANIC"
            ? /gaji|ongkos/i.test(prompt)
              ? "Ringkas ongkos saya"
              : "Ringkas pekerjaan saya"
            : /nota|kas|pengeluaran|pendapatan/i.test(prompt)
              ? "Ringkas nota dan kas saya hari ini"
              : "Ringkas kondisi bengkel",
      };
  if ("answer" in task && task.answer)
    return { mode: "catalog", answer: task.answer };
  const products =
    !queuedStock && showStock
      ? await db.product.findMany({
          where: {
            active: true,
            needsReview: false,
            stock: { lte: db.product.fields.minStock },
          },
          select: { name: true, stock: true, minStock: true, location: true },
          orderBy: { stock: "asc" },
          take: 50,
        })
      : [];
  const work =
    !queuedStock && actor.role === "MECHANIC" && actor.mechanicId
      ? await db.saleLine.findMany({
          where: {
            mechanicId: actor.mechanicId,
            sale: {
              status: { not: "VOID" },
              createdAt: dayBounds(localDate()),
            },
          },
          select: {
            quantity: true,
            wage: true,
            sale: { select: { status: true } },
          },
          take: 50,
        })
      : [];
  const ownWages =
    !queuedStock && actor.role === "MECHANIC" && actor.mechanicId
      ? await db.wagePayment.findMany({
          where: { mechanicId: actor.mechanicId },
          select: { date: true, periodStart: true, total: true, cycle: true },
          orderBy: { date: "desc" },
          take: 5,
        })
      : [];
  if (!hasModel && actor.role === "MECHANIC")
    return {
      mode: "fallback",
      answer: `Hari ini ada ${work.length}${work.length === 50 ? "+" : ""} baris pekerjaan atas nama Anda. ${ownWages[0] ? `Pembayaran ongkos terakhir sebesar ${money(ownWages[0].total)} untuk periode ${ownWages[0].periodStart} sampai ${ownWages[0].date}.` : "Belum ada pembayaran ongkos tercatat untuk Anda."}`,
    };
  const cash =
    !queuedStock && actor.role !== "MECHANIC"
      ? await db.cashEntry.groupBy({
          by: ["kind"],
          where: {
            date: localDate(),
            ...(actor.role === "CASHIER" && { recordedById: user.id }),
          },
          _sum: { amount: true },
        })
      : [];
  const sales =
    !queuedStock && actor.role !== "MECHANIC"
      ? await db.sale.groupBy({
          by: ["status"],
          where: {
            createdAt: dayBounds(localDate()),
            ...(actor.role === "CASHIER" && { userId: user.id }),
          },
          _count: true,
          _sum: { total: true },
        })
      : [];
  if (!hasModel) {
    const paid = sales.find((s) => s.status === "PAID");
    const income = cash.find((c) => c.kind === "INCOME");
    const expense = cash.find((c) => c.kind === "EXPENSE");
    return {
      mode: "fallback",
      answer: `Dari nota yang ${actor.role === "CASHIER" ? "Anda buat" : "dibuat"} hari ini, ${paid?._count ?? 0} sudah lunas senilai ${money(paid?._sum.total ?? 0)}. ${actor.role === "CASHIER" ? "Kas Anda" : "Kas bengkel"} hari ini mencatat pemasukan ${money(income?._sum.amount ?? 0)} dan pengeluaran ${money(expense?._sum.amount ?? 0)}.`,
    };
  }
  const job = await withRowActor(user.id, async (tx) => {
    await tx.$queryRaw`SELECT 1 FROM pg_advisory_xact_lock(hashtextextended(${user.id}, 4821))`;
    if (
      (await tx.modelJob.count({
        where: {
          userId: user.id,
          eventKey: { startsWith: "question:" },
          status: { in: ["PENDING", "RUNNING"] },
        },
      })) >= 3
    )
      throw new AppError(
        "Masih ada pertanyaan yang diproses. Tunggu hasil sebelumnya.",
        429,
      );
    return tx.modelJob.create({
      data: {
        userId: user.id,
        eventKey: "question:" + randomUUID(),
        input: {
          version: "1",
          actor,
          ...task,
          context: {
            lowStock: products,
            ownWork: work,
            ownWages,
            cash,
            sales,
            date: localDate(),
          },
        },
      },
      select: { id: true },
    });
  });
  return {
    mode: "queued",
    showStock,
    jobId: job.id,
    answer: "Pertanyaan sedang diproses oleh layanan model.",
  };
}
export async function assistantResult(userId: string, id: string) {
  const job = await withRowActor(userId, async (tx) => {
    const actor = await tx.user.findFirst({
      where: { id: userId, status: "ACTIVE" },
      select: { role: true, mechanicId: true },
    });
    if (!actor) return null;
    return tx.modelJob.findFirst({
      where: {
        id,
        userId,
        eventKey: { startsWith: "question:" },
        input: { path: ["actor"], equals: actor },
        OR: [{ finishedAt: null }, { finishedAt: { gte: earliestAnswer() } }],
      },
      select: { status: true, output: true },
    });
  });
  if (!job) throw new AppError("Percakapan tidak ditemukan.", 404);
  return job;
}
