import { acquireRequest } from "@/backend/capacity";
import { verifyStreamlitProof } from "@/backend/streamlit-access";

export const runtime = "nodejs";
const maxBytes = 512;
const headers = { "Cache-Control": "no-store" };
function deny(status: number) {
  return Response.json(
    { error: "Akses laporan tidak tersedia." },
    { status, headers },
  );
}

// The Streamlit server posts a small JSON object without browser credentials.
// Bound streamed requests as well as those with a declared Content-Length.
async function readVerification(request: Request) {
  if (!request.body || Number(request.headers.get("content-length")) > maxBytes)
    return null;
  const reader = request.body.getReader();
  const buffer = Buffer.alloc(maxBytes);
  let length = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (length + value.byteLength > maxBytes) {
        await reader.cancel();
        return null;
      }
      buffer.set(value, length);
      length += value.byteLength;
    }
    return JSON.parse(buffer.toString("utf8", 0, length));
  } catch {
    return null;
  } finally {
    reader.releaseLock();
  }
}

// Keep unauthenticated verification traffic from monopolising the API pool.
let verifying = 0;
export async function POST(request: Request) {
  if (request.headers.has("cookie") || request.headers.has("origin"))
    return deny(403);
  if (
    request.headers.get("content-type")?.split(";")[0].trim().toLowerCase() !==
    "application/json"
  )
    return deny(415);
  if (verifying >= 8) return deny(429);
  const release = acquireRequest();
  if (!release) return deny(503);
  verifying++;
  try {
    const body = await readVerification(request);
    if (!body) return deny(400);
    const email = await verifyStreamlitProof(body);
    if (!email) return deny(403);
    return Response.json({ email }, { headers });
  } catch {
    return deny(503);
  } finally {
    verifying--;
    release();
  }
}
