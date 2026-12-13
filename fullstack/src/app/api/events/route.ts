import { NextRequest } from "next/server";
import { currentUser, SESSION_COOKIE } from "@/backend/auth";
import { hashToken } from "@/backend/password";
import { realtime } from "@/backend/realtime";
import { AppError } from "@/lib/errors";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 300;

export async function GET(request: NextRequest) {
  const started = Date.now();
  let rotation: ReturnType<typeof setTimeout> | undefined;
  let unsubscribe: (() => void) | undefined;
  let disposed = false;
  let controller: ReadableStreamDefaultController<Uint8Array> | undefined;
  const encoder = new TextEncoder();
  const dispose = () => {
    if (disposed) return;
    disposed = true;
    clearTimeout(rotation);
    request.signal.removeEventListener("abort", dispose);
    unsubscribe?.();
    try {
      controller?.close();
    } catch {
      /* cancelled */
    }
  };
  try {
    const user = await currentUser();
    if (!user)
      return Response.json(
        { error: "Sesi berakhir." },
        { status: 401, headers: { "Cache-Control": "no-store" } },
      );
    const send = (event: string) => {
      if (disposed || !controller) return;
      if ((controller.desiredSize ?? 0) <= 0) {
        dispose();
        return;
      }
      controller.enqueue(encoder.encode(`event: ${event}\ndata: {}\n\n`));
    };
    unsubscribe = await realtime.subscribe({
      sessionId: hashToken(request.cookies.get(SESSION_COOKIE)!.value),
      userId: user.id,
      send,
      close: dispose,
    });
    if (disposed || request.signal.aborted) {
      unsubscribe();
      return new Response(null, { status: 499 });
    }
    const stream = new ReadableStream<Uint8Array>(
      {
        start(value) {
          controller = value;
          request.signal.addEventListener("abort", dispose, { once: true });
          // End the response cleanly before Vercel's deadline. EventSource reconnects.
          if (process.env.VERCEL === "1")
            rotation = setTimeout(
              dispose,
              Math.max(1, started + 270_000 - Date.now()),
            );
          send("ready");
        },
        cancel: dispose,
      },
      { highWaterMark: 16 },
    );
    return new Response(stream, {
      headers: {
        "Content-Type": "text/event-stream",
        "Cache-Control": "no-store, no-transform",
        Connection: "keep-alive",
        "X-Accel-Buffering": "no",
      },
    });
  } catch (error) {
    dispose();
    return Response.json(
      {
        error:
          error instanceof AppError
            ? error.message
            : "Koneksi realtime belum tersedia.",
      },
      {
        status: error instanceof AppError ? error.status : 503,
        headers: { "Cache-Control": "no-store", "Retry-After": "20" },
      },
    );
  }
}
