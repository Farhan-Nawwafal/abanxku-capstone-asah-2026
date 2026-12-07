"use client";
import Link from "next/link";
export default function ErrorPage({
  reset,
}: {
  error: Error;
  reset: () => void;
}) {
  return (
    <main id="main-content" className="center-page">
      <section className="glass empty-state">
        <h1>Halaman belum bisa dimuat</h1>
        <p>
          Periksa koneksi PostgreSQL, lalu coba kembali. Data yang sudah
          tersimpan tetap ada.
        </p>
        <button className="button primary" onClick={reset}>
          Coba lagi
        </button>
        <Link className="text-link" href="/login">
          Kembali ke halaman masuk
        </Link>
      </section>
    </main>
  );
}
