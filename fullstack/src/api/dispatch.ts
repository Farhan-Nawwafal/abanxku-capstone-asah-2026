import { GET as events } from "./events";
import { GET as ready } from "./health";
import { POST as verify } from "./streamlit";
import { handle, type Defer } from "./resources";

const dedicated = new Map<
  string,
  [string, (request: Request) => Promise<Response>]
>([
  ["events", ["GET", events]],
  ["health/ready", ["GET", ready]],
  ["streamlit/verify", ["POST", verify]],
]);

export async function dispatch(request: Request, path: string[], defer: Defer) {
  const special = dedicated.get(path.join("/"));
  if (special) {
    const [method, run] = special;
    if (method !== request.method)
      return Response.json(
        { error: "Metode tidak tersedia." },
        {
          status: 405,
          headers: { Allow: method, "Cache-Control": "no-store" },
        },
      );
    return run(request);
  }
  return handle(request, path, defer);
}
