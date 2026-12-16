# Pengujian dan verifikasi

## Pemeriksaan dasar

```bash
npm ci
npm run check
npm run test:integration
npm audit --audit-level=moderate
npm --prefix desktop audit --audit-level=moderate
npm run build
npm run test:e2e -- --full-ui
```

`npm run check` menjalankan TypeScript, ESLint, tes unit, dan pemeriksaan kredensial. Tes integrasi memerlukan PostgreSQL dan hak membuat database fixture. Gunakan lingkungan pengembangan/CI untuk menjalankannya.

## Cakupan

| Kelompok      | Pemeriksaan                                                                                                 |
| ------------- | ----------------------------------------------------------------------------------------------------------- |
| Unit/data     | Hitungan nota, ongkos, CSV, validasi, metrik historis, password, dan environment                            |
| PostgreSQL    | Atomicity, konflik stok, pembayaran ganda, idempotency, tutup kas, constraint, snapshot, dan notifikasi     |
| Alur UI       | Stok, nota barang/jasa, pembayaran, kas, ongkos, analisis realtime, dan pemulihan error                     |
| Hidrasi       | Login dan keuangan saat HTML dimodifikasi ekstensi formulir, serta deteksi perubahan label aksesibilitas    |
| Pengaturan    | Unggah, konversi dan hapus foto profil/bengkel, pembatasan peran, posisi filter keuangan, splash sekali per tab |
| Responsivitas | Halaman Clear/Tinted dan autentikasi pada 320/390/834/1440px; cekungan status pada sepuluh lebar 320-1920px |
| Aksesibilitas | Label, fokus, dialog, keyboard, overflow, dan pemindaian Axe pada cakupan skrip                             |
| Otorisasi     | Akun montir terhubung/tidak terhubung, isolasi profil, modul terlarang, dan pencabutan sesi                 |
| Beban baca    | 100 sesi, 100 koneksi SSE, dan 500 pembacaan API pada fixture terisolasi                                    |
| Container     | Migrasi, role SQL terbatas, login/logout, aset, readiness, serta dump/restore ke database terpisah          |
| PWA           | Halaman offline publik dan pemulihan koneksi tanpa cache data akun                                          |

Pengujian otomatis melengkapi review kode dan pengujian pengguna. Hasil workload fixture tidak digunakan sebagai jaminan kapasitas server produksi. Pengujian fisik lintas perangkat dan alur bisnis pada lingkungan deployment tetap diperlukan.

## Database fixture

Tes integrasi menggunakan database berakhiran `_test`. Runner E2E membuat `_ui_test`, menjalankan aplikasi pada port 3100, serta menutup server setelah selesai. Pembersihan data dibatasi ke database fixture; data operasional tidak digunakan sebagai fixture.

Browser lokal menggunakan Microsoft Edge secara default. Untuk Chromium:

```bash
npx playwright install chromium
```

Atur `PLAYWRIGHT_CHANNEL=chromium` pada environment pengujian. Opsi `--panels-only` dan `--accounts-only` tersedia untuk pemeriksaan terarah.

Uji hidrasi menggunakan build pengembangan React. Jalankan `npm run dev` dengan akun pemilik dari seed, lalu `npm run test:hydration` pada terminal kedua. CI menjalankan pemeriksaan ini setelah pengujian browser produksi.

## Laporan dan galeri

Laporan disimpan di `.work/qa`. GitHub Actions mengunggah artifact `qa-results`, `container-qa`, dan `ui-previews`; hasil aktual tersedia pada [workflow CI](https://github.com/alzakki624-afk/yonk-jaya/actions/workflows/ci.yml).

Galeri hanya memakai identitas sintetis. Untuk memperbaruinya:

```bash
npm run test:e2e -- --operation-previews
npm run test:e2e -- --full-ui
python scripts/gallery.py
```

`docs/previews/manifest.json` memuat dimensi dan checksum gambar serta fingerprint sumber aplikasi. Buka [galeri](previews/index.html) untuk membandingkan halaman, tema, dan ukuran layar.
