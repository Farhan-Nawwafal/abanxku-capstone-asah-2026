export default function Loading() {
  return (
    <main
      id="main-content"
      className="app-container"
      aria-busy="true"
      aria-label="Memuat halaman"
    >
      <div className="skeleton" style={{ height: 64 }} />
      <div
        className="skeleton"
        style={{ height: 60, width: "40%", marginTop: 40 }}
      />
      <div className="kpi-grid">
        {[1, 2, 3, 4].map((i) => (
          <div key={i} className="skeleton" style={{ height: 186 }} />
        ))}
      </div>
      <div className="skeleton" style={{ height: 480, marginTop: 24 }} />
      <span className="sr-only">Sedang memuat data bengkel.</span>
    </main>
  );
}
