# Instalasi dan konfigurasi

## Prasyarat

- Node.js 24.x dan npm. Gunakan `npm ci --include=dev` dengan lockfile proyek. Versi Node ini juga dipakai di Docker dan CI.
- Persetujuan skrip pemasangan di `package.json` mengikat empat paket pada versi yang ditinjau. Setelah memperbarui Prisma, esbuild, atau msgpackr-extract, gunakan [npm install-scripts ls](https://docs.npmjs.com/cli/v11/commands/npm-install-scripts/) pada npm yang mendukungnya. Tinjau perubahan skrip sebelum menyetujui versi baru.
- ESLint 10 memakai aturan Next.js dan TypeScript. Tiga plugin yang masih mencantumkan rentang lama memakai ESLint yang sama melalui `overrides`. Saat memperbarui dependensi, jalankan lint, tes laporan Excel dan tes antrean Redis di CI. BullMQ memakai AbortController bawaan Node 24. Alias paket hanya memenuhi impor cadangan pustaka itu.
- PostgreSQL 17 dengan database khusus aplikasi.
- Git untuk memperoleh sumber proyek.
- Python 3 untuk membuat galeri dan ZIP.
- Docker opsional untuk database lokal dan deployment.

Gunakan `npm ci` agar dependency mengikuti `package-lock.json`.

## Konfigurasi awal

Clone repository dan buka direktori proyek. Untuk instalasi baru, salin `.env.example` ke `.env` menggunakan file manager atau salah satu perintah berikut.

PowerShell:

```powershell
Copy-Item .env.example .env
```

Linux/macOS:

```bash
cp .env.example .env
```

Jangan menimpa `.env` instalasi yang sudah digunakan. Isi variabel berikut:

| Variabel              | Keterangan                                                                                          |
| --------------------- | --------------------------------------------------------------------------------------------------- |
| `DATABASE_URL`        | Koneksi PostgreSQL, termasuk user, password, host, port, dan nama database                          |
| `APP_URL`             | Origin aplikasi; `http://localhost:3000` untuk pengembangan, HTTPS untuk produksi                   |
| `SEED_ADMIN_EMAIL`    | Email akun pemilik awal                                                                             |
| `SEED_ADMIN_PASSWORD` | Frasa sandi akun pemilik awal, 15 hingga 128 karakter. Aturan yang sama berlaku saat mengganti kata sandi. |
| `SEED_ADMIN_NAME`     | Nama akun pemilik                                                                                   |
| `DEMO_DATA`           | `true` untuk fixture sintetis; `false` untuk instalasi operasional baru                             |

Kredensial database berbeda dari akun aplikasi. Karakter khusus pada password dalam `DATABASE_URL` harus di-URL-encode. `.env` tidak dilacak Git.

## Database lokal

Gunakan database PostgreSQL yang dikelola sendiri, atau layanan pada `compose.yml`. Untuk Docker, isi `POSTGRES_PASSWORD`, samakan dengan password dalam `DATABASE_URL`, dan gunakan port host 55432:

```bash
docker compose up -d db
```

Pada Windows dengan PostgreSQL Laragon, helper `scripts/start-local-db.ps1` dapat membuat cluster pengembangan pada `.work/postgres`, port 55432. Direktori itu menyimpan database persisten dan tidak boleh dihapus sebagai cache. Pilih satu penyedia database untuk port yang sama.

```powershell
powershell -File scripts/start-local-db.ps1
```

User database pengembangan memerlukan hak membuat database tambahan untuk tes integrasi/E2E. Produksi menggunakan akun migrasi dan runtime terpisah sebagaimana dijelaskan di [DEPLOYMENT.md](DEPLOYMENT.md).

## Menjalankan aplikasi

Pada database baru:

```bash
npm ci
npm run db:migrate
npm run db:seed
npm run dev
```

Buka `http://localhost:3000/login`. Akun pemilik dibuat dari konfigurasi seed. Pendaftaran anggota menghasilkan akun berstatus menunggu sampai diaktifkan pemilik.

Untuk penggunaan berikutnya, hidupkan database lalu jalankan `npm run dev`. Pada pembaruan kode, pasang dependency sesuai lockfile dan terapkan migrasi yang belum dijalankan. Seed bukan bagian dari pembaruan produksi rutin. Jangan menjalankan `prisma migrate reset` pada data operasional.

## Build produksi lokal

`npm run dev` memeriksa status migrasi pada database yang dipilih Next.js, termasuk override .env lokal. Jika Prisma melaporkan P2022 untuk `Mechanic.payCycle`, pastikan PostgreSQL aktif, jalankan `npm run db:migrate` dari root proyek lalu buka kembali halaman Montir. Migrasi mengisi siklus harian untuk profil yang sudah ada.

```bash
npm run build
npm run start
```

Skrip start menyiapkan aset standalone dan menjalankan server pada loopback. Pengembangan dan build produksi menggunakan bundler bawaan Next.js. Untuk memeriksa hidrasi pada server pengembangan yang sedang berjalan, jalankan `npm run test:hydration` dari terminal kedua.

## Email dan layanan eksternal

Pemulihan kata sandi pada produksi memerlukan `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASSWORD`, dan `SMTP_FROM`. Pada mode pengembangan tanpa SMTP, pesan simulasi disimpan secara lokal di `.work/outbox`. Token reset berlaku sekali selama 30 menit dan pencabutan sesi terjadi setelah reset berhasil.

Kontrak layanan asisten dijelaskan di [INTEGRATIONS.md](INTEGRATIONS.md).

## Pemecahan masalah

| Gejala                             | Pemeriksaan                                                     |
| ---------------------------------- | --------------------------------------------------------------- |
| PowerShell menolak `npm.ps1`       | Jalankan `npm.cmd`                                              |
| Koneksi database gagal             | Periksa layanan PostgreSQL, port, kredensial, dan migrasi       |
| Port 3000 digunakan                | Hentikan server lama atau sesuaikan `PORT` dan `APP_URL`        |
| Build Windows menghasilkan `EBUSY` | Hentikan proses yang masih memakai `.next/standalone`           |
| Login ditolak                      | Periksa database tujuan, status akun, email, dan kata sandi     |
| Akun baru belum dapat masuk        | Pemilik harus mengaktifkan akun melalui Pengaturan              |
| Grafik operasional tidak berubah   | Periksa pelunasan nota, periode/kategori, dan indikator koneksi |
| Realtime tertunda di balik proxy   | Nonaktifkan buffering/cache SSE sesuai DEPLOYMENT.md            |

Untuk mengulang demonstrasi dari awal, buat database demo baru dan jalankan migrasi serta seed pada database tersebut.

Untuk memeriksa schema dan membuat client tanpa koneksi PostgreSQL, jalankan `npm run check:prisma`.
