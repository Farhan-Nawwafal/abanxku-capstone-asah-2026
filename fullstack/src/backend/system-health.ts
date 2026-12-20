import axios from "axios";
import { z } from "zod";
import { db } from "./db";
import { assistantHistory } from "./assistant-history";
import { requestModel } from "./model-service";
import { setSystemActor } from "./row-access";
import { verifyRestock } from "./stock-model";
import { settingsDefaults } from "../lib/settings-contract";
import { streamlitOrigin } from "../lib/streamlit";

type Probe = {
  status: "ready" | "tested" | "partial" | "failed" | "unknown";
  detail: string;
  recovery?: "open-dashboard";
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
        state.status === "ok" &&
        state.model_loaded &&
        chat &&
        state.genai_configured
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
    const url = new URL(address);
    if (url.origin !== streamlitOrigin || url.username || url.password)
      return {
        status: "unknown",
        detail: "Dasbor eksternal. Periksa melalui halaman Analisis.",
      };
    // Community Cloud serves the embedded app under /~/+/. The root path
    // can redirect to sign-in. Never follow it or forward session headers.
    const base = url.hostname.endsWith(".streamlit.app") ? "/~/+" : "";
    const response = await axios.get<string>(
      streamlitOrigin + base + "/_stcore/health",
      {
        adapter: "fetch",
        fetchOptions: { cache: "no-store", redirect: "manual" },
        timeout: 10_000,
        responseType: "text",
        maxContentLength: 64 * 1024,
        validateStatus: () => true,
      },
    );
    if (response.status === 200 && response.data.trim() === "ok")
      return {
        status: "ready",
        detail: "Server merespons. Periksa login dan isi laporan di Analisis.",
      };
    // Cloud returned 400 while sleeping and 503 while starting. Neither status
    // proves sleep, and an HTML sign-in page never proves readiness.
    if (base && (response.status === 400 || response.status === 503))
      return {
        status: response.status === 503 ? "failed" : "unknown",
        recovery: "open-dashboard",
        detail: `HTTP ${response.status}. Buka dasbor. Jika muncul “Yes, get this app back up!”, pilih tombol itu. Tunggu sampai laporan terbuka, lalu kembali dan pilih Periksa lagi.`,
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

// Inspect grants by OID. The web role itself needs no access to reporting data.
async function reportingHealth(): Promise<Probe> {
  try {
    const [reader] = await db.$queryRaw<
      Array<{ allowed: boolean; unsafe: boolean; views: number }>
    >`
      SELECT r.rolcanlogin AND has_database_privilege(r.oid, current_database(), 'CONNECT')
             AND has_schema_privilege(r.oid, n.oid, 'USAGE')
             AND EXISTS (SELECT FROM pg_proc p WHERE p.pronamespace = n.oid
               AND p.proname = 'can_view' AND p.pronargs = 1 AND p.proargtypes[0] = 'text'::regtype
               AND has_function_privilege(r.oid, p.oid, 'EXECUTE')) AS allowed,
             r.rolsuper OR r.rolbypassrls OR r.rolcreaterole OR EXISTS (
               SELECT FROM pg_class c WHERE c.relnamespace IN ('public'::regnamespace, n.oid)
                 AND c.relkind IN ('r', 'p', 'v')
                 AND has_table_privilege(r.oid, c.oid, 'INSERT, UPDATE, DELETE, TRUNCATE')
             ) AS unsafe,
             (SELECT count(*)::int FROM pg_class c WHERE c.relnamespace = n.oid
               AND c.relkind = 'v' AND c.relname IN (
                 'sales_hourly', 'paid_item_lines', 'item_daily', 'basket_pair_ids',
                 'stock_status', 'inventory', 'expense_daily'
               ) AND has_table_privilege(r.oid, c.oid, 'SELECT')) AS views
      FROM pg_roles r JOIN pg_namespace n ON n.nspname = 'workshop_reporting'
      WHERE r.rolname = 'streamlit_reader'`;
    if (reader?.unsafe)
      return {
        status: "failed",
        detail:
          "Server aktif. Batasi akun streamlit_reader ke akses baca laporan saja.",
      };
    if (!reader?.allowed || reader.views !== 7)
      return {
        status: "partial",
        detail:
          "Server aktif. Periksa izin streamlit_reader dan kelengkapan laporan di PostgreSQL.",
      };
    return {
      status: "ready",
      detail:
        "Server aktif dan izin baca 7 sumber laporan sesuai. Buka Analisis untuk menguji sesi dan tampilan data.",
    };
  } catch {
    return {
      status: "partial",
      detail: "Server aktif. Izin pembaca laporan belum dapat diperiksa.",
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
  return {
    database,
    dashboard:
      dashboard.status === "ready" ? await reportingHealth() : dashboard,
  };
}

async function samplePrediction(active: number): Promise<Probe> {
  const summary = `${active} barang aktif. Belum ada tugas stok dalam 24 jam terakhir.`;
  if (!process.env.MODEL_SERVICE_URL)
    return {
      status: "unknown",
      detail: `${summary} Layanan prediksi daring belum diatur.`,
    };
  try {
    const { valid, status } = await verifyRestock();
    if (!valid)
      return {
        status: "failed",
        detail:
          `${summary} ` +
          (status >= 400
            ? `Layanan prediksi merespons dengan HTTP ${status}.`
            : "Hasil uji tidak sesuai dengan barang, pekan, atau format prediksi."),
      };
    return {
      status: "tested",
      detail: `${summary} Izin antrean sesuai. Prediksi barang contoh berhasil tanpa mengubah stok atau membuat tugas.`,
    };
  } catch {
    return {
      status: "failed",
      detail: `${summary} Uji prediksi gagal. Periksa layanan AI dan coba lagi.`,
    };
  }
}

/** After reading real jobs, test a synthetic SKU only if no recent jobs exist. */
export async function stockWorkerHealth(): Promise<Probe> {
  try {
    const [report] = await db.$transaction(async (tx) => {
      await setSystemActor(tx);
      return tx.$queryRaw<
        Array<{
          permitted: boolean;
          active: number;
          pending: number;
          failed: number;
          completed: number;
          skipped: number;
        }>
      >`
        SELECT has_table_privilege('"ModelJob"', 'INSERT')
          AND has_table_privilege('"ModelJob"', 'UPDATE')
          AND has_table_privilege('"Notification"', 'INSERT')
          AND has_table_privilege('"User"', 'SELECT')
          AND has_table_privilege('"SaleLine"', 'SELECT')
          AND has_table_privilege('"Sale"', 'SELECT') AS permitted,
          (SELECT count(*)::int FROM "Product" WHERE active AND NOT "needsReview") AS active,
          (count(*) FILTER (WHERE status IN ('PENDING', 'RUNNING')))::int AS pending,
          (count(*) FILTER (WHERE status = 'FAILED'))::int AS failed,
          (count(*) FILTER (WHERE status = 'SUCCEEDED' AND predicted))::int AS completed,
          (count(*) FILTER (WHERE status = 'SUCCEEDED' AND predicted IS NOT TRUE))::int AS skipped
        FROM (
          SELECT status, (trim(output->>'modelVersion') NOT IN ('', 'katalog')
                          AND trim(output->>'answer') <> '') AS predicted
          FROM "ModelJob"
          WHERE (status IN ('PENDING', 'RUNNING') OR "finishedAt" >= timezone('UTC', NOW()) - INTERVAL '24 hours')
            AND input->'event'->>'category' = 'stok' AND input->>'productId' IS NOT NULL
            AND "eventKey" NOT LIKE 'question:%'
        ) jobs`;
    });
    const { active, pending, failed, completed, skipped } = report;
    if (!report.permitted)
      return {
        status: "failed",
        detail:
          "Periksa izin baca sumber data dan izin tulis antrean serta notifikasi untuk akun aplikasi.",
      };
    if (!pending && !failed && !completed && !skipped)
      return samplePrediction(active);
    return {
      status:
        failed && !completed
          ? "failed"
          : failed || pending || skipped
            ? "partial"
            : "ready",
      detail: `${active} barang aktif. Antrean saat ini ${pending} tugas. Dalam 24 jam terakhir, ${completed} hasil tersimpan, ${skipped} tanpa prediksi, dan ${failed} gagal.`,
    };
  } catch {
    return {
      status: "failed",
      detail: "Status antrean stok belum dapat dibaca.",
    };
  }
}

// Reuse the history reader's account, role and retention checks. Configuration
// alone does not prove a Gemini result was saved. Never return answer content.
export async function genaiPersistence(
  ownerId: string,
  readHistory = assistantHistory,
) {
  try {
    const rows = await readHistory(ownerId);
    const saved = rows.filter(
      (row) => row.mode === "gemini" || row.mode === "gemini_rag",
    );
    // The history reader returns the newest answers first.
    if (!saved.length) return { status: "unverified" } as const;
    return {
      status: "stored",
      count: saved.length,
      latest: saved[0].finishedAt,
    } as const;
  } catch {
    return { status: "unavailable" } as const;
  }
}

export async function systemHealth(ownerId: string) {
  const [model, { database, dashboard }, stock, genai] = await Promise.all([
    modelHealth(),
    workshopHealth(),
    stockWorkerHealth(),
    genaiPersistence(ownerId),
  ]);
  return {
    checkedAt: new Date().toISOString(),
    genai,
    checks: [
      { name: "PostgreSQL", ...database },
      { name: "Streamlit", ...dashboard },
      { name: "Layanan AI", ...model },
      { name: "Prediksi stok otomatis", ...stock },
    ],
  };
}
export type HealthReport = Awaited<ReturnType<typeof systemHealth>>;
