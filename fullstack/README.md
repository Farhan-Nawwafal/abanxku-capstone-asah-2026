# YONK JAYA

**Sistem manajemen operasional Bengkel Terus Jaya Motor.**

YONK JAYA menyatukan pencatatan stok dan lokasi sparepart, transaksi barang dan jasa, pekerjaan montir, buku kas, serta analisis penjualan dalam satu aplikasi web. Perubahan transaksi terhubung langsung dengan stok, keuangan, dan laporan kinerja bengkel.

Proyek capstone **Asah 2026**, tim **AbanXku**, ID **A26-CS049**.

![Dashboard YONK JAYA](docs/previews/dashboard-1440.png)

[Preview antarmuka](docs/previews/) · [Dokumentasi](#dokumentasi) · [CI](https://github.com/alzakki624-afk/yonk-jaya/actions/workflows/ci.yml)

## Fitur utama

| Modul         | Fitur                                                                                               |
| ------------- | --------------------------------------------------------------------------------------------------- |
| Dashboard     | Ringkasan operasional, tren penjualan, daftar nota, dan notifikasi stok                             |
| Stok & Lokasi | Katalog barang, pencarian rak, penerimaan barang, pergerakan stok, dan pengarsipan                  |
| Kasir & Nota  | Transaksi barang dan jasa, draf, penyelesaian servis, pelunasan, kembalian, serta cetak nota        |
| Montir        | Pembagian pekerjaan, ongkos harian, mingguan dan bulanan, bonus, pembayaran, dan riwayat            |
| Keuangan      | Buku kas, pemasukan dan pengeluaran, rekap periode, ekspor PDF, XLSX dan CSV, serta tutup kas       |
| Analisis      | Enam KPI, delapan visualisasi, filter periode/kategori, rekomendasi stok, dan keterkaitan pembelian |
| Akun          | Login, persetujuan pendaftar, pemulihan kata sandi, unggah foto profil, dan pembatasan akses        |

Antarmuka mendukung desktop, tablet, dan ponsel, dengan tema **Clear** dan **Tinted**. Peran Pemilik, Kasir, dan Montir mempunyai hak akses berbeda; akun montir hanya dapat melihat pekerjaan dan ongkos profil yang dihubungkan kepadanya.

Installer Windows, macOS dan Linux menggunakan server HTTPS bengkel dan database PostgreSQL yang sama. [Panduan desktop](docs/DESKTOP.md) | [Unduhan rilis](https://github.com/alzakki624-afk/yonk-jaya/releases)

Pemilik mengelola identitas bengkel, konten dashboard, nota, akses tim dan URL Streamlit melalui Pengaturan. Panel **Pesan bengkel** dan lonceng menampilkan stok habis atau menipis serta pemberitahuan sesuai peran. Pilih **Tanya asisten** untuk meminta rincian restok atau ringkasan pekerjaan. Tim AI dapat menambahkan temuan model melalui [kontrak worker lokal](docs/INTEGRATIONS.md). Dashboard Streamlit membaca ringkasan PostgreSQL melalui [koneksi baca khusus](docs/STREAMLIT.md).

## Analisis dan data

Enam KPI mencakup pendapatan, transaksi unik, unit terjual, estimasi profit kotor, margin, dan rata-rata nilai transaksi. Delapan visualisasi meliputi pendapatan kategori, item terlaris, status stok, arus kas bulanan, transaksi per hari, kesibukan per jam, matriks keterkaitan pembelian, dan **Key Insight**.

Data operasional bersumber dari PostgreSQL dan diperbarui melalui Server-Sent Events setelah transaksi tersimpan. Dataset sintetis 2024-2025 tersedia sebagai sumber analisis terpisah untuk demonstrasi. Definisi metrik, aturan perhitungan, dan batas dataset dijelaskan di [dokumentasi data](docs/DATA.md).

## Teknologi

| Lapisan                | Teknologi                                         |
| ---------------------- | ------------------------------------------------- |
| Aplikasi               | Next.js 16 App Router, React 19, TypeScript       |
| Antarmuka              | Tailwind CSS 4, Radix UI, Lucide, Recharts        |
| Database               | PostgreSQL 17, Prisma 7                           |
| Validasi dan pengujian | Zod, Node.js Test Runner, Playwright, Axe         |
| Pengiriman aplikasi    | Docker, GitHub Actions, GitHub Container Registry |

## Instalasi

Prasyarat: **Node.js 24**, npm, Git, dan PostgreSQL 17. Python 3 diperlukan untuk galeri dan pengemasan ZIP.

```bash
git clone https://github.com/alzakki624-afk/yonk-jaya.git
cd yonk-jaya
npm ci
```

Salin `.env.example` menjadi `.env`, lalu isi koneksi database, origin aplikasi, dan kredensial akun pemilik awal. Gunakan `DEMO_DATA=true` untuk database demonstrasi atau `false` untuk instalasi operasional baru.

Setelah PostgreSQL tersedia, jalankan bootstrap pada database baru:

```bash
npm run db:migrate
npm run db:seed
npm run dev
```

Aplikasi tersedia di **http://localhost:3000**. Panduan konfigurasi Windows/Linux, Docker, SMTP, dan pemecahan masalah tersedia di [SETUP.md](docs/SETUP.md).

## Integrasi analisis dan model stok

Dasbor operasional Streamlit membaca ringkasan PostgreSQL melalui akun pelaporan khusus. Panduan pemasangan tersedia pada [integrasi Streamlit](docs/STREAMLIT.md). Worker stok dapat menggunakan layanan FastAPI internal dari tim AI Engineer. Konfigurasi, data mingguan dan operasi yang didukung tercantum dalam [kontrak integrasi](docs/INTEGRATIONS.md). Artefak model terlatih dan hasil evaluasinya masih menunggu rilis tim AI Engineer.

## Pengembangan

```bash
npm run check
npm run test:integration
npm run build
npm run test:e2e -- --full-ui
```

Tes integrasi dan E2E memakai database terpisah berakhiran `_test` dan `_ui_test`. CI memeriksa kode, transaksi database, antarmuka, akses akun, image Docker, dan pemulihan backup. Build produksi lokal dijalankan dengan `npm run build` lalu `npm run start`.

Kontribusi dilakukan melalui feature branch dan Pull Request. Lihat [alur kontribusi](docs/GITHUB.md) dan [cakupan pengujian](docs/QA.md).

## Struktur proyek

```text
src/app/           Halaman, layout, dan endpoint API
src/frontend/      Komponen, formulir, interaksi dan navigasi
src/backend/       Autentikasi, transaksi, kueri dan pelaporan
src/lib/           Tipe, validasi dan format bersama
prisma/            Schema, migrasi, dan seed
data/              Dataset sintetis untuk demo dan analisis
public/            Logo, ilustrasi, dan aset publik
scripts/           Pengembangan, pengujian, deployment, dan pengemasan
tests/             Pengujian logika bisnis, data, dan keamanan
docs/              Dokumentasi teknis dan galeri antarmuka
.github/           Workflow CI/CD dan pembaruan dependency
```

## Dokumentasi

- [Instalasi dan konfigurasi](docs/SETUP.md)
- [Alur kontribusi dan Pull Request](docs/GITHUB.md)
- [Data dan definisi metrik](docs/DATA.md)
- [Kamus data dan sumber isian](docs/KAMUS-DATA.md)
- [Pemasangan paket dan Secrets untuk tim Data Science](docs/SERAH-TERIMA-STREAMLIT.md)
- [Panduan penggunaan bengkel (PDF)](docs/Panduan-Penggunaan.pdf)
- [Tutorial operasional bengkel (video MP4)](docs/tutorial-bengkel.mp4)
- [Sistem desain dan aksesibilitas](docs/UI-UX.md)
- [Arsitektur dan kontrol akses](docs/SECURITY.md)
- [Pengujian](docs/QA.md)
- [Deployment, backup, dan rollback](docs/DEPLOYMENT.md)
- [Kapasitas, cache, dan reverse proxy](docs/SCALING.md)
- [Integrasi layanan eksternal](docs/INTEGRATIONS.md)
- [Skenario demonstrasi](docs/DEMO.md)

## Cakupan

YONK JAYA merupakan MVP untuk operasional satu bengkel. Transfer dan QRIS dicatat sebagai metode pembayaran dan memerlukan konfirmasi dana melalui kanal pembayaran terkait. Integrasi payment gateway, sinkronisasi transaksi offline, dan operasional banyak bengkel berada di luar cakupan versi ini.
