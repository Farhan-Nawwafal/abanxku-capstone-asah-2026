import { after } from "next/server";
import { missingRoute, resourcePath } from "@/lib/api-route";
import { apiOrigin } from "@/gateway/origin";
import { forward, unavailable } from "@/gateway/forward";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 300;

type Context = { params: Promise<{ path: string[] }> };

async function handle(req: Request, context: Context) {
  const path = resourcePath((await context.params).path);
  if (!path) return missingRoute();
  const origin = apiOrigin();
  if (origin) {
    if (origin === new URL(req.url).origin) return unavailable(req.method);
    return forward(origin, path, req);
  }
  const { dispatch } = await import("@/api/dispatch");
  const response = await dispatch(req, path, after);
  response.headers.set("X-Yonk-API", "next");
  return response;
}

export { handle as GET, handle as POST, handle as PATCH, handle as DELETE };
