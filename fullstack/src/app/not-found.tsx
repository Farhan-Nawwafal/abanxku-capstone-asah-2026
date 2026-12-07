import Link from "next/link";
export default function NotFound() {
  return (
    <main id="main-content" className="center-page">
      <section className="glass empty-state">
        <span className="eyebrow">404 · HALAMAN TIDAK DITEMUKAN</span>
        <h1>Kembali ke bengkel Anda</h1>
        <p>Tautan ini tidak tersedia. Buka dashboard untuk melanjutkan.</p>
        <Link className="button primary" href="/dashboard">
          Buka dashboard
        </Link>
      </section>
    </main>
  );
}
