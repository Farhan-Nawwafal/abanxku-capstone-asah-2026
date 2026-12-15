import { z } from "zod";
import { db } from "./db";
import { requestModel } from "./model-service";
import { settingsDefaults } from "../lib/settings-contract";
import { streamlitOrigin } from "../lib/streamlit";

type Probe = {
  status: "ready" | "partial" | "failed" | "unknown";
  detail: string;
};

const healthSchema = z.object({
  status: z.enum(["ok", "degraded"]),
  model_loaded: z.boolean(),
  genai_configured: z.boolean(),
  intent_model_loaded: z.boolean().optional(),
  rag_loaded: z.boolean().optional(),
});

export async function modelHealth(): Promise<Probe> {
  if (!process.env.MODEL_SERVICE_URL) {
    return {
      status: "unknown",
      detail: process.env.MODEL_EXECUTABLE
        ? "Adapter lokal diatur. Periksa proses worker di server."
        : "Layanan AI belum diatur. Asisten tetap memakai data aplikasi.",
    };
  }
  try {
    const response = await requestModel("/health");
    if (!response.ok)
      return {
        status: "failed",
        detail: `Layanan AI merespons dengan HTTP ${response.status}.`,
      };
    const parsed = healthSchema.safeParse(await response.json());
    if (!parsed.success)
      return {
        status: "unknown",
        detail: "Format laporan kesiapan AI belum dikenali.",
      };
    const state = parsed.data;
    const chat = state.intent_model_loaded && state.rag_loaded;
    const speech = chat
      ? "Panduan siap."
      : state.intent_model_loaded === false || state.rag_loaded === false
        ? "Panduan belum siap."
        : "Kesiapan panduan belum dilaporkan.";
    return {
      status:
        state.status === "ok" && state.model_loaded && chat
          ? "ready"
          : "partial",
      detail: [
        state.model_loaded ? "Model stok siap." : "Model stok belum dimuat.",
        speech,
        state.genai_configured
          ? "Gemini dikonfigurasi."
          : "Gemini belum diatur.",
      ].join(" "),
    };
  } catch {
    return {
      status: "failed",
      detail: "Periksa alamat, izin, dan ketersediaan layanan AI.",
    };
  }
}

export async function dashboardHealth(address: string): Promise<Probe> {
  if (!address)
    return {
      status: "unknown",
      detail: "Dasbor dinonaktifkan di Pengaturan sistem.",
    };
  try {
    // A URL saved in workshop settings is never used as a server-side destination.
    if (new URL(address).origin !== streamlitOrigin)
      return {
        status: "unknown",
        detail: "Dasbor eksternal. Periksa melalui halaman Analisis.",
      };
    const response = await fetch(streamlitOrigin + "/_stcore/health", {
      cache: "no-store",
      redirect: "manual",
      signal: AbortSignal.timeout(5_000),
    });
    if (response.status === 200 && (await response.text()).trim() === "ok")
      return {
        status: "ready",
        detail: "Server merespons. Periksa login dan isi laporan di Analisis.",
      };
    if (response.status >= 500)
      return {
        status: "failed",
        detail: `Server merespons dengan HTTP ${response.status}.`,
      };
    return {
      status: "unknown",
      detail: "Buka dasbor di Analisis untuk memeriksa akses secara langsung.",
    };
  } catch {
    return {
      status: "failed",
      detail: "Server dasbor belum dapat dijangkau. Coba lagi.",
    };
  }
}

async function workshopHealth() {
  const start = performance.now();
  const workshop = await db.workshopSettings
    .findUnique({
      where: { id: "workshop" },
      select: { streamlitUrl: true },
    })
    .then((settings) => ({
      address: settings?.streamlitUrl ?? settingsDefaults.streamlitUrl,
      latency: Math.round(performance.now() - start),
    }))
    .catch(() => null);
  const database: Probe = workshop
    ? {
        status: "ready",
        detail: `Pengaturan bengkel terbaca dalam ${workshop.latency} ms.`,
      }
    : { status: "failed", detail: "Pengaturan bengkel tidak dapat dibaca." };
  const dashboard: Probe = workshop
    ? await dashboardHealth(workshop.address)
    : { status: "unknown", detail: "Alamat dasbor belum dapat diperiksa." };
  return { database, dashboard };
}

export async function systemHealth() {
  const [model, { database, dashboard }] = await Promise.all([
    modelHealth(),
    workshopHealth(),
  ]);
  return {
    checkedAt: new Date().toISOString(),
    checks: [
      { name: "PostgreSQL", ...database },
      { name: "Streamlit", ...dashboard },
      { name: "Layanan AI", ...model },
    ],
  };
}
export type HealthReport = Awaited<ReturnType<typeof systemHealth>>;
