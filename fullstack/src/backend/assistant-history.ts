import { randomUUID } from "node:crypto";
import { z } from "zod";
import { withRowActor } from "./row-access";
import { guideAnswer } from "./guide-answer";
import { modelOutputSchema } from "../lib/model-contract";
import type { User } from "../lib/types";

type Account = Pick<User, "id" | "role" | "mechanicId">;
const mode = z.enum([
  "gemini",
  "fallback",
  "gemini_rag",
  "rag_fallback",
  "prediction",
  "adapter",
]);
const metadata = z.object({
  mode,
  topic: z.string().trim().min(1).max(120),
  period: z
    .object({
      from: z.iso.date(),
      to: z.iso.date(),
      source: z.enum(["live", "historical"]),
    })
    .optional(),
});

// The request, credentials, raw retrieval documents and system prompts are never part
// of a saved answer. Reject identifiers or credentials echoed by a model as well.
export function safeAnswer(text: string) {
  return (
    !text.includes("\0") &&
    !/\b[A-Z]{1,2}[- ]\d{1,4}[- ][A-Z]{1,3}\b/.test(text) &&
    !/(?:@|:\/\/|\b(?:bearer|password|token|api[_ -]?key|kata sandi|database_url)\b|\b(?:sk-|ghp_|AIza)[a-z0-9_-]{16,}|(?:^|[^\d])(?:\+?62|0)[ .-]*8(?:[ .-]*\d){7,13}\b)/i.test(
      text,
    )
  );
}

type Answer = {
  topic: string;
  mode: z.infer<typeof mode>;
  answer: string;
  modelVersion?: string | null;
  period?: { from: string; to: string; source: string };
};

export const earliestAnswer = () => new Date(Date.now() - 7 * 86_400_000);

// A completed row cannot be claimed by the queue worker. Existing RLS and
// maintenance cover synchronous answers as well as asynchronous requests.
export async function saveModelAnswer(
  user: Account,
  result: Answer,
): Promise<boolean> {
  const meta = metadata.safeParse(result);
  if (
    !meta.success ||
    !safeAnswer(meta.data.topic) ||
    !safeAnswer(result.answer)
  )
    return false;
  const model = result.modelVersion?.trim();
  const output = modelOutputSchema.safeParse({
    version: "1",
    modelVersion:
      model && model.length <= 80 && safeAnswer(model) ? model : result.mode,
    answer: result.answer,
    findings: [],
  });
  if (!output.success) return false;
  const actor = { role: user.role, mechanicId: user.mechanicId ?? null };
  try {
    return await withRowActor(user.id, async (tx) => {
      const active = await tx.user.findFirst({
        where: { id: user.id, status: "ACTIVE", ...actor },
        select: { id: true },
      });
      if (!active) return false;
      await tx.modelJob.create({
        data: {
          userId: user.id,
          eventKey: "answer:" + randomUUID(),
          status: "SUCCEEDED",
          input: { version: "1", actor, history: meta.data },
          output: output.data,
          attempts: 1,
          finishedAt: new Date(),
        },
        select: { id: true },
      });
      return true;
    });
  } catch {
    // Keep the answer usable on a transient database error. The caller must
    // display an unsaved indicator and never log the user's question.
    return false;
  }
}

export async function assistantHistory(userId: string) {
  return withRowActor(userId, async (tx) => {
    const actor = await tx.user.findFirst({
      where: { id: userId, status: "ACTIVE" },
      select: { role: true, mechanicId: true },
    });
    if (!actor) return [];
    const rows = await tx.modelJob.findMany({
      where: {
        userId,
        status: "SUCCEEDED",
        finishedAt: { gte: earliestAnswer() },
        OR: [
          { eventKey: { startsWith: "answer:" } },
          { eventKey: { startsWith: "question:" } },
        ],
        input: { path: ["actor"], equals: actor },
      },
      select: { id: true, input: true, output: true, finishedAt: true },
      orderBy: [{ finishedAt: "desc" }, { id: "desc" }],
      take: 20,
    });
    return rows.flatMap((row) => {
      const input = z.object({ history: metadata }).safeParse(row.input);
      const output = modelOutputSchema.safeParse(row.output);
      if (
        !input.success ||
        !output.success ||
        !row.finishedAt ||
        !safeAnswer(input.data.history.topic) ||
        !safeAnswer(output.data.answer)
      )
        return [];
      const { mode, topic } = input.data.history;
      const answer =
        mode === "gemini_rag" || mode === "rag_fallback"
          ? guideAnswer(output.data.answer, topic)
          : output.data.answer;
      if (!answer || !safeAnswer(answer)) return [];
      return [
        {
          id: row.id,
          ...input.data.history,
          answer,
          finishedAt: row.finishedAt.toISOString(),
        },
      ];
    });
  });
}

export type AnswerHistory = Awaited<ReturnType<typeof assistantHistory>>;
