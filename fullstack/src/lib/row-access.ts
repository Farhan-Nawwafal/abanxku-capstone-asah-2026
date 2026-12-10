import { db } from "./db";
import type { Prisma } from "@/generated/prisma/client";
// Transaction-local values cannot leak to the next user of a pooled connection.
export async function setRowActor(tx: Prisma.TransactionClient, id: string) {
  await tx.$queryRaw`SELECT set_config('yonk.user_id', ${id}, true)`;
}
export async function setSystemActor(tx: Prisma.TransactionClient) {
  await tx.$queryRaw`SELECT set_config('yonk.system', 'on', true)`;
}
export function withRowActor<T>(
  id: string,
  work: (tx: Prisma.TransactionClient) => Promise<T>,
) {
  return db.$transaction(async (tx) => {
    await setRowActor(tx, id);
    return work(tx);
  });
}
