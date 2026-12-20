import { cookies } from "next/headers";
import { SESSION_COOKIE } from "@/lib/session-cookie";
import type { User, Snapshot } from "@/lib/types";
import { apiOrigin } from "./origin";
import { forward } from "./forward";

export async function webSession(
  withData: true,
): Promise<{ user: User; data: Snapshot } | null>;
export async function webSession(
  withData: false,
): Promise<{ user: User } | null>;
export async function webSession(withData: boolean) {
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  if (!token || !/^[a-f0-9]{64}$/.test(token)) return null;
  const origin = apiOrigin();
  if (origin) {
    // Resolve the account and its initial workspace in the same authenticated call.
    const response = await forward(
      origin,
      [withData ? "workspace" : "session"],
      new Request("http://web.internal/", {
        headers: { cookie: SESSION_COOKIE + "=" + token },
      }),
    );
    if (response.status === 401) return null;
    if (!response.ok) throw new Error("Ruang kerja belum dapat dimuat.");
    const result = await response.json();
    return withData ? result : { user: result };
  }
  const { currentUser } = await import("@/backend/auth");
  const user = await currentUser(token);
  if (!user) return null;
  if (!withData) return { user };
  const { snapshot } = await import("@/backend/services");
  const data = JSON.parse(
    JSON.stringify(await snapshot(user.role, user.id, "workspace")),
  );
  return { user, data };
}
