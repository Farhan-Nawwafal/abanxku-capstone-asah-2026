const localDashboard = "http://127.0.0.1:8501";

export function configuredOrigin(value: string | undefined) {
  const development = process.env.NODE_ENV === "development";
  if (!value?.trim()) return "https://dashboard-yonk-jaya-terus.streamlit.app";
  const url = new URL(value.trim());
  const local = development && url.origin === localDashboard;
  if (
    (url.protocol !== "https:" && !local) ||
    url.username ||
    url.password ||
    url.pathname !== "/" ||
    url.search ||
    url.hash
  ) {
    throw new Error(
      "NEXT_PUBLIC_STREAMLIT_ORIGIN harus berisi origin HTTPS dasbor milik tim.",
    );
  }
  return url.origin;
}

export const streamlitOrigin = configuredOrigin(
  process.env.NEXT_PUBLIC_STREAMLIT_ORIGIN,
);

export function isDevelopmentDashboard(url: URL) {
  return (
    process.env.NODE_ENV === "development" && url.origin === localDashboard
  );
}

export type AnalysisSelection = {
  tab: string;
  source: string;
  from: string;
  to: string;
  category: string;
  status: string;
};

export const archiveStart = "2024-01-01";
export const archiveEnd = "2025-12-31";
const statusLabels = new Map([
  ["all", "Semua status"], ["lunas", "Lunas"], ["selesai", "Selesai"], ["pending", "Menunggu"],
]);

function validDay(value: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const day = new Date(value);
  return Number.isFinite(day.getTime()) && day.toISOString().slice(0, 10) === value;
}

/** A date alone must never reclassify operational receipts as sample data. */
export function archiveOverlap(from: string, to: string) {
  if (!validDay(from) || !validDay(to) || from > to || from > archiveEnd || to < archiveStart) return;
  return { from: from < archiveStart ? archiveStart : from, to: to > archiveEnd ? archiveEnd : to };
}

/** Only transfer complete, supported report filters back into the web application. */
export function analysisFromReport(query: URLSearchParams, current: AnalysisSelection) {
  const report = query.get("laporan");
  const archive = report === "Arsip penjualan";
  if (!archive && report !== "Kinerja penjualan") return;
  const period = query.getAll(archive ? "archive_period" : "sales_period");
  if (period.length !== 2 || !period.every(validDay)) return;
  const [from, to] = period;
  if (from > to || +new Date(to) - +new Date(from) > 3660 * 86400000) return;
  const tab = current.tab === "bundling" ? "bundling" : "performance";
  if (!archive) {
    if (from < "2000-01-01") return;
    const category = current.source === "live" ? current.category : "";
    return { tab, source: "live", from, to, category, status: "all" };
  }
  const overlap = archiveOverlap(from, to);
  if (!overlap) return;
  const label = query.get("status") ?? "Semua status";
  const status = [...statusLabels].find(([, value]) => value === label)?.[0];
  const category = query.get("kategori") ?? "";
  if (!status || category.length > 120 || /\p{Cc}/u.test(category)) return;
  return { tab, source: "historical", ...overlap, category: category === "Semua kategori" ? "" : category, status };
}

/** Streamlit binds report labels and ISO dates directly to its widget query parameters. */
export function streamlitReportUrl(address: string, selection: AnalysisSelection, embed = false) {
  const url = new URL(address);
  const query = url.searchParams;
  for (const key of ["embed", "embed_options", "laporan", "sales_period", "archive_period",
    "combined_period", "kategori", "status", "barang"]) query.delete(key);
  if (selection.tab === "restock") {
    query.set("laporan", "Persediaan saat ini");
  } else {
    const archived = selection.source === "historical";
    query.set("laporan", archived ? "Arsip penjualan" : "Kinerja penjualan");
    const period = archived ? "archive_period" : "sales_period";
    query.append(period, selection.from);
    query.append(period, selection.to);
    if (archived && selection.category) query.set("kategori", selection.category);
    const label = statusLabels.get(selection.status);
    if (archived && selection.status !== "all" && label) query.set("status", label);
  }
  if (embed) {
    query.set("embed", "true");
    query.set("embed_options", "show_toolbar");
  }
  return url.href;
}
