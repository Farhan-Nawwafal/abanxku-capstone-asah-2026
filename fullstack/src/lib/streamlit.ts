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
    const labels: Record<string, string> = { lunas: "Lunas", selesai: "Selesai", pending: "Menunggu" };
    if (archived && labels[selection.status]) query.set("status", labels[selection.status]);
  }
  if (embed && query.get("laporan") === "Arsip penjualan") {
    query.set("embed", "true");
    query.set("embed_options", "show_toolbar");
  }
  return url.href;
}
