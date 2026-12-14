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
