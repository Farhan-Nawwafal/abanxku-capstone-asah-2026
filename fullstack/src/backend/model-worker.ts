import { db } from "./db";
import { setSystemActor } from "./row-access";
import { runStockModel, supportsStockQuestion } from "./stock-model";
import { runModel } from "./model-runner";
import { safeAnswer } from "./assistant-history";
import { modelCategories, type ModelOutput } from "../lib/model-contract";
import type { Prisma } from "@/generated/prisma/client";

/** Database-backed bounded queue; each claim owns a unique attempt number. */
export async function processModelJob() {
  const claim = await db.$transaction(async (tx) => {
    await setSystemActor(tx);
    const [candidate] = await tx.$queryRaw<
      Array<{ id: string; attempts: number }>
    >`SELECT id, attempts FROM "ModelJob"
      WHERE status = 'PENDING' OR (status = 'RUNNING' AND "claimedAt" < NOW() - INTERVAL '2 minutes')
      ORDER BY "createdAt", id LIMIT 1 FOR UPDATE SKIP LOCKED`;
    if (!candidate) return { processed: false };
    if (candidate.attempts >= 3) {
      await tx.modelJob.update({
        where: { id: candidate.id },
        data: {
          status: "FAILED",
          error: "Worker interrupted",
          finishedAt: new Date(),
        },
      });
      return { processed: true };
    }
    const job = await tx.modelJob.update({
      where: { id: candidate.id },
      data: {
        status: "RUNNING",
        claimedAt: new Date(),
        attempts: { increment: 1 },
      },
    });
    return { processed: true, job };
  });
  const job = claim.job;
  if (!job) return claim.processed;
  try {
    const user = await db.user.findUniqueOrThrow({
      where: { id: job.userId },
      select: { role: true, status: true, mechanicId: true },
    });
    const input = job.input as {
      prompt?: string;
      productId?: string;
      event?: { category?: string };
      actor?: { role?: string; mechanicId?: string | null };
    };
    if (
      user.status !== "ACTIVE" ||
      input.actor?.role !== user.role ||
      input.actor?.mechanicId !== user.mechanicId
    )
      throw new Error("Actor access changed");
    const stockJob =
      input.event?.category === "stok" ||
      supportsStockQuestion(input.prompt ?? "");
    const remoteStock = Boolean(process.env.MODEL_SERVICE_URL && stockJob);
    const output: ModelOutput & { generation?: "gemini" | "fallback" } =
      remoteStock ? await runStockModel(input) : await runModel(job.input);
    if (!safeAnswer(output.answer) || !safeAnswer(output.modelVersion))
      throw new Error("Model output contains private data");
    await db.$transaction(async (tx) => {
      await setSystemActor(tx);
      const actor = await tx.user.findUniqueOrThrow({
        where: { id: job.userId },
      });
      if (
        actor.status !== "ACTIVE" ||
        actor.role !== user.role ||
        actor.mechanicId !== user.mechanicId
      )
        throw new Error("Actor access changed");
      const allowed = modelCategories(actor.role);
      const findings = output.findings.filter(
        (f) =>
          allowed.includes(f.category) &&
          safeAnswer(f.title) &&
          safeAnswer(f.body),
      );
      const history =
        output.modelVersion === "katalog"
          ? {}
          : {
              history: {
                mode:
                  output.generation ?? (remoteStock ? "prediction" : "adapter"),
                topic: output.generation
                  ? "Ringkasan stok"
                  : remoteStock
                    ? "Prediksi dan pengadaan stok"
                    : "Ringkasan bengkel",
              },
            };
      const saved = await tx.modelJob.updateMany({
        where: { id: job.id, status: "RUNNING", attempts: job.attempts },
        data: {
          status: "SUCCEEDED",
          ...(job.eventKey.startsWith("question:") && {
            input: {
              version: "1",
              actor: { role: actor.role, mechanicId: actor.mechanicId },
              ...history,
            },
          }),
          output: {
            version: "1",
            modelVersion: output.modelVersion,
            answer: output.answer,
            findings,
          } as Prisma.InputJsonValue,
          finishedAt: new Date(),
          error: null,
        },
      });
      if (!saved.count) return;
      await tx.notification.createMany({
        data: findings.map((f, i) => ({
          userId: job.userId,
          eventKey: `model:${job.id}:${i}`,
          source: "MODEL",
          modelVersion: output.modelVersion,
          ...f,
          href: `/${f.category}`,
        })),
        skipDuplicates: true,
      });
    });
  } catch (error) {
    console.warn("Model job failed", {
      jobId: job.id,
      attempt: job.attempts,
      kind: error instanceof Error ? error.name : "Error",
    });
    await db.$transaction(async (tx) => {
      await setSystemActor(tx);
      await tx.modelJob.updateMany({
        where: { id: job.id, status: "RUNNING", attempts: job.attempts },
        data: {
          status: job.attempts >= 3 ? "FAILED" : "PENDING",
          finishedAt: job.attempts >= 3 ? new Date() : null,
          error:
            "Model belum berhasil memproses permintaan. Periksa adapter dan kontrak keluaran.",
        },
      });
    });
  }
  return true;
}
