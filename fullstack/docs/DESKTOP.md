# YONK JAYA Desktop

YONK JAYA Desktop V1.0.0 (prarilis) menampilkan versi aplikasi web yang berjalan di alamat HTTPS bengkel. Saat pengelola memperbarui aplikasi web, pengguna desktop dapat memuat ulang jendela untuk membuka versi tersebut.

## Arsitektur data

```mermaid
flowchart LR
  Desktop[Aplikasi desktop] -->|HTTPS + cookie sesi| Proxy[Nginx Proxy Manager]
  Browser[Browser ponsel / komputer] -->|HTTPS + cookie sesi| Proxy
  Proxy --> Next[Monolith Next.js]
  Next --> DB[(PostgreSQL)]
```

PostgreSQL tetap berada di server bengkel. Installer tidak membawa salinan database, `DATABASE_URL`, akun PostgreSQL, atau kata sandi admin. Semua perangkat memakai server yang sama sehingga transaksi, stok, dan laporan tetap konsisten. Aplikasi memerlukan koneksi jaringan ke server; pencatatan offline dan sinkronisasi konflik tidak disediakan.

Pola ini mempertahankan satu monolith Next.js beserta aturan akses, transaksi database, dan notifikasi yang juga digunakan aplikasi web. Port PostgreSQL tidak perlu dibuka ke internet. Detail server tersedia di [panduan deployment](DEPLOYMENT.md).

## Memasang dan menghubungkan

| Sistem operasi | Installer | Berkas checksum |
| --- | --- | --- |
| Windows x64 | `YONK-JAYA-1.0.0-win-x64.exe` | `SHA256SUMS-win32-x64.txt` |
| macOS Apple Silicon | `YONK-JAYA-1.0.0-mac-arm64.dmg` | `SHA256SUMS-darwin-arm64.txt` |
| Linux x64 | `YONK-JAYA-1.0.0-linux-x86_64.AppImage` | `SHA256SUMS-linux-x64.txt` |

1. Unduh installer dan berkas checksum untuk sistem operasi Anda dari halaman rilis yang sama. [Repositori tim](https://github.com/Farhan-Nawwafal/abanxku-capstone-asah-2026/releases/tag/desktop-v1.0.0) · [Repositori pribadi](https://github.com/alzakki624-afk/yonk-jaya/releases/tag/desktop-v1.0.0)
2. Periksa SHA-256 installer. Di Windows, jalankan `Get-FileHash .\YONK-JAYA-1.0.0-win-x64.exe -Algorithm SHA256` dan bandingkan hasilnya dengan berkas checksum. Di macOS, jalankan `shasum -a 256 -c SHA256SUMS-darwin-arm64.txt`. Di Linux, jalankan `sha256sum -c SHA256SUMS-linux-x64.txt`.
3. Jalankan installer lalu buka **YONK JAYA**.
4. Isi origin HTTPS resmi bengkel, misalnya `https://bengkel.example.com`. Alamat ini disediakan pengelola server; jangan memasukkan alamat database atau kredensial.
5. Masuk menggunakan akun yang telah diaktifkan admin. Hak akses kasir, montir, dan pemilik tetap diperiksa server.

Pilih **Aplikasi > Versi aplikasi** untuk melihat versi desktop yang terpasang. Nomor ini dapat disampaikan kepada pengelola saat meminta bantuan.

Menu **Aplikasi > Alamat server bengkel** membuka pengaturan koneksi. Pergantian server membersihkan penyimpanan sesi server sebelumnya pada perangkat tersebut. URL server tersimpan di direktori data aplikasi milik pengguna; kata sandi tidak disimpan pada file konfigurasi desktop.

Unduhan PDF, XLSX, dan CSV dari `/api/export` menggunakan dialog simpan sistem. File tidak dijalankan atau dibuka otomatis. Tautan dashboard eksternal HTTPS dibuka melalui browser sistem setelah tujuan ditampilkan dan dikonfirmasi.

## Build lokal

Jalankan dari root repositori dengan Node.js 22.12 atau lebih baru:

```powershell
cd desktop
npm ci
npm run check
npm run dist -- --win --x64
npm run checksums
```

Installer berada di `desktop/dist/`. Build mengambil logo dan ilustrasi dari `public/icon.svg` serta `public/hero-dashboard.png`. `dist`, dependensi, dan aset hasil konversi tidak masuk Git. Package desktop mempunyai lockfile sendiri dan tidak mengubah dependensi runtime Next.js.

Untuk menjalankan pengembangan terhadap server lokal:

```powershell
cd desktop
npm ci
npm run install:runtime
npm run prepare:assets
$env:YONK_DESKTOP_ALLOW_LOCAL_HTTP = "1"
npm start
```

Masukkan `http://127.0.0.1:3000` ketika server pengembangan sudah berjalan. Pengecualian HTTP hanya berlaku bagi aplikasi yang **belum dipaketkan**, dengan flag di atas dan hostname loopback yang tepat. Installer tetap mewajibkan HTTPS, termasuk bila environment tersebut terpasang.

## CI dan distribusi

Workflow `.github/workflows/desktop.yml` memeriksa sintaks, kebijakan keamanan, audit dependensi, lalu membangun installer pada runner sistem operasi masing-masing. Semua build harus berhasil sebelum job rilis berjalan.

Tag `desktop-v*` memicu publikasi installer dan checksum sebagai prerelease GitHub. Pastikan versi di `desktop/package.json` dan lockfile sudah disesuaikan sebelum membuat tag. Untuk versi berikutnya, jalankan perintah ini dari commit yang sudah lolos CI. Tag mengikuti versi pada paket desktop.

```powershell
$desktopVersion = (Get-Content desktop/package.json -Raw | ConvertFrom-Json).version
git tag "desktop-v$desktopVersion"
git push origin "refs/tags/desktop-v$desktopVersion"
```

Paket awal belum memakai sertifikat code signing Windows atau Apple Developer notarization. Karena itu OS dapat menampilkan peringatan penerbit yang belum terverifikasi. Distribusi produksi memerlukan sertifikat, proses signing/notarization, serta pembaruan Electron rutin. Aplikasi tidak mengunduh atau menjalankan pembaruan otomatis; instal versi baru dari kanal rilis yang dipercaya.

## Batas keamanan desktop

- Halaman server berjalan tanpa Node.js, tanpa preload atau IPC desktop, dengan sandbox, context isolation, dan web security aktif.
- Kamera, mikrofon, lokasi, perangkat, webview, dan pop-up tidak diberi akses.
- Navigasi dan pengalihan jendela utama dibatasi ke alamat server bengkel. Modal Analisis mengizinkan halaman dasbor dan bingkai laporan milik `dashboard-yonk-jaya-terus.streamlit.app`. Pilih **Buka di tab baru** untuk melanjutkan di peramban sistem. Halaman pengaturan lokal memvalidasi pengirim IPC sampai ke bingkai utama.
- Sertifikat TLS tidak valid tetap ditolak. Tautan `file:`, `javascript:`, custom protocol, dan URL yang membawa kredensial tidak boleh dibuka secara eksternal.
- Unduhan dibatasi ke origin server, endpoint ekspor, tipe PDF/XLSX/CSV, dan ukuran maksimum 25 MiB. Redirect unduhan ke origin lain ditolak.
- Perubahan server menghapus sesi lokal lama. Sesudah memakai komputer bersama, keluar dari akun melalui aplikasi web sebelum menutup jendela.

Kontrol tersebut mengikuti [panduan keamanan Electron](https://www.electronjs.org/docs/latest/tutorial/security). Keamanan data tetap bergantung pada autentikasi dan otorisasi server, pembaruan dependensi, konfigurasi HTTPS, backup, dan pengelolaan perangkat pengguna.

## Pemeriksaan installer

GitHub Actions memeriksa target ARM64 pada program di dalam DMG, versi aplikasi dan keberadaan arsip Electron. Bila kapasitas macOS ARM64 habis, pengelola dapat memilih mesin pembuat Intel melalui variabel repositori `DESKTOP_MACOS_INTEL=true` dan menjalankan ulang workflow. Nilai ini opsional. Target unduhan tetap macOS Apple Silicon. Setelah kapasitas kembali tersedia, hapus variabel tersebut.

Workflow menyimpan artefak dari tag desktop selama tiga hari untuk pemeriksaan. Rilis yang sudah terbit mempertahankan pemasang lama sampai pasangan pemasang dan checksum pengganti diperiksa. Cocokkan setiap SHA-256 dengan berkas platformnya sebelum memperbarui unduhan.
