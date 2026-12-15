import { AppError } from "./errors";
import type { User } from "./types";

type Actor = Pick<User, "id" | "role">;
export const actorHeader = "X-Workshop-Actor";
export const sessionChangeKey = "yonk-session-change";

export function workspaceActor(user: Actor) {
  return user.id + ":" + user.role;
}

// Compare the rendered operator with the authenticated cookie. This header
// can only reject stale requests. It never authorizes or selects an account.
export function assertWorkspaceActor(expected: string | null, user: Actor) {
  if (expected !== null && expected !== workspaceActor(user)) {
    throw new AppError(
      "Akun atau peran berubah. Buka kembali ruang kerja.",
      401,
    );
  }
}

export function sessionChanged(actor: string, next: string | null) {
  // Removal of the transient key sends a second event with a null value.
  return next !== null && next !== actor;
}

export function announceSessionChange(next: string) {
  try {
    localStorage.setItem(sessionChangeKey, next);
    localStorage.removeItem(sessionChangeKey);
  } catch {
    // The API still checks the active account when storage is disabled.
  }
}
