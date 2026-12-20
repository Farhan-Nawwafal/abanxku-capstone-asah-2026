import axios from "axios";
import { apiPath } from "./client";

export async function checkConnection() {
  const start = performance.now();
  try {
    const result = await axios.get(apiPath("health/ready"), {
      timeout: 8000,
      responseType: "json",
      validateStatus: () => true,
    });
    const engine = result.headers["x-yonk-api"];
    if (
      result.status !== 200 ||
      result.data?.status !== "ready" ||
      (engine !== "express" && engine !== "next")
    )
      return null;
    return {
      name: engine === "express" ? "Express terpisah" : "Next.js terpadu",
      elapsed: Math.max(1, Math.round(performance.now() - start)),
    };
  } catch {
    return null;
  }
}
