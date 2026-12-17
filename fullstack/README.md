# YONK JAYA

**Sistem manajemen operasional Bengkel Terus Jaya Motor.**

[Web V1.0.2](https://github.com/alzakki624-afk/yonk-jaya/releases/tag/V1.0.2) · [Rilis tim](https://github.com/Farhan-Nawwafal/abanxku-capstone-asah-2026/releases/tag/V1.0.2) · [Desktop V1.0.0 (prarilis)](docs/DESKTOP.md)

YONK JAYA menyatukan pencatatan stok dan lokasi sparepart, transaksi barang dan jasa, pekerjaan montir, buku kas, serta analisis penjualan dalam satu aplikasi web. Perubahan transaksi terhubung langsung dengan stok, keuangan, dan laporan kinerja bengkel.

Capstone Project **Asah Led 2026 by Dicoding Supported by Goto**, tim **AbanXku**, ID **A26-CS049**.

**Dasbor dalam tema terang (Clear)**

![Dasbor terang dengan peta rak, prioritas restok, buku kas, dan daftar nota](docs/previews/dashboard-1440.png)

**Dasbor dalam tema gelap (Tinted)**

![Dasbor gelap dengan ringkasan penjualan dan akses langsung ke pekerjaan bengkel](docs/previews/dashboard-tinted-1440.png)

[Pratinjau antarmuka](docs/previews/) · [Dokumentasi](#dokumentasi) · [Serah terima ke repositori tim](docs/GITHUB.md#serah-terima-ke-repositori-tim)

## Fitur utama

| Modul         | Fitur                                                                                                |
| ------------- | ---------------------------------------------------------------------------------------------------- |
| Dasbor        | Ringkasan penjualan, peta rak, prioritas restok, buku kas, dan pencarian nota                        |
| Stok & Lokasi | Katalog barang, pencarian rak, penerimaan barang, pergerakan stok, dan pengarsipan                   |
| Kasir & Nota  | Transaksi barang dan jasa, draf, penyelesaian servis, pelunasan, kembalian, serta cetak nota         |
| Montir        | Pembagian pekerjaan, pembayaran ongkos harian, mingguan, atau bulanan, bonus, dan riwayat pembayaran |
| Keuangan      | Buku kas, pemasukan dan pengeluaran, rekap periode, ekspor PDF, XLSX, dan CSV, serta tutup kas       |
| Analisis      | Enam KPI, delapan visualisasi, filter periode/kategori, rekomendasi stok, dan keterkaitan pembelian  |
| Akun          | Login, persetujuan pendaftar, pemulihan kata sandi, unggah foto profil, dan pembatasan akses         |

Antarmuka mendukung desktop, tablet, dan ponsel dengan tema **Clear** dan **Tinted**. Pemilik, kasir, dan montir memiliki hak akses yang berbeda. Setiap montir dapat melihat pekerjaan dan ongkos yang terhubung dengan profilnya.

| Peran | Ruang kerja setelah akun aktif |
| --- | --- |
| Pemilik | Seluruh modul, termasuk laporan usaha, Streamlit, tutup kas, pembayaran ongkos, dan pengaturan tim. |
| Kasir | Meja kasir, lokasi dan penerimaan barang, nota bersama, penugasan servis, serta buku kas untuk transaksi yang ia catat. |
| Montir | Lokasi barang, antrean servis yang ditugaskan kepadanya, pembaruan progres, serta rincian ongkos dan pembayaran pribadi. |

[Dasbor kasir](docs/previews/dasbor-kasir-1440.png) · [Dasbor montir](docs/previews/dasbor-montir-1440.png)

Aplikasi desktop 1.0.0 untuk Windows x64, macOS Apple Silicon, dan Linux x64 mengakses server bengkel melalui HTTPS. Transaksi dari semua perangkat tersimpan di basis data PostgreSQL yang sama. [Panduan desktop](docs/DESKTOP.md) · [Unduh dari repositori tim](https://github.com/Farhan-Nawwafal/abanxku-capstone-asah-2026/releases/tag/desktop-v1.0.0) · [Unduh dari repositori pribadi](https://github.com/alzakki624-afk/yonk-jaya/releases/tag/desktop-v1.0.0)

Saat menambahkan barang, pilih kode dari daftar dan periksa harga, stok, serta lokasi pada ringkasan. Jika nominal jauh berbeda dari harga pembanding, formulir menampilkan nominal yang perlu diperiksa sebelum stok tercatat. [Aturan katalog](docs/DATA.md#aturan-katalog-operasional)

Di **Analisis → Kinerja bengkel**, pilih **Operasional aplikasi** untuk nota lunas atau **Arsip penjualan · 2024–2025** untuk data sintetis. Setelah membuka **Dasbor Streamlit**, Pemilik dapat memilih tanggal, kategori, dan status arsip. Saat jendela ditutup, grafik Analisis mengikuti filter tersebut. [Panduan laporan](docs/SERAH-TERIMA-STREAMLIT.md)

Melalui Pengaturan, pemilik mengelola identitas bengkel, konten dasbor, nota, akses tim, dan URL Streamlit. Lonceng menampilkan pemberitahuan sesuai peran, termasuk stok yang menipis atau habis. Ikon percakapan membuka **Asisten bengkel** untuk pertanyaan tentang restok atau pekerjaan.

Saat membuat nota servis, kasir memilih montir berdasarkan antrean dan status ketersediaannya. **Kirim pekerjaan ke montir** menyimpan draf dan mengirim pemberitahuan ke pemilik serta akun montir yang ditugaskan. Dari antrean, montir atau pemilik dapat memulai, menunda, menandai pekerjaan hampir selesai, dan menyelesaikannya. Setelah seluruh jasa selesai, kasir dapat menerima pembayaran pada nota yang sama. Stok, buku kas, dan penjualan diperbarui saat pembayaran tersimpan. Setiap peran mendengar nada lembut saat pemberitahuan baru masuk. Penugasan servis memakai tiga nada agar montir dapat mengenalinya. Di panel **Pemberitahuan**, pilih **Coba nada** untuk memeriksa suara atau matikan **Bunyi pemberitahuan**. Preferensi tersimpan per akun pada perangkat tersebut. Peramban mengizinkan suara setelah pengguna berinteraksi dengan aplikasi.

Di **Pengaturan > Akses tim bengkel**, pemilik dapat membuat, mencari, mengubah, dan menghapus akun kasir atau montir. Kasir memakai akun pribadi untuk bertransaksi. Untuk mencatat pekerjaan serta ongkos, montir cukup memiliki profil di modul Montir. Pemilik dapat menghubungkan profil itu ke akun agar montir bisa melihat dan memperbarui pekerjaannya sendiri. Akun atau profil yang sudah memiliki riwayat operasional dapat dinonaktifkan.

Pada perangkat pribadi, pilihan **Tetap masuk 30 hari** memungkinkan pengguna membuka kembali aplikasi selama sesinya masih berlaku. Pada perangkat bersama, biarkan pilihan itu kosong dan keluar setelah selesai. Perubahan akses atau kata sandi mencabut sesi aktif pengguna.

## Bekerja di bengkel

Di ponsel, ikon ungu yang sedikit terangkat menandai halaman aktif. Ketuk **Lainnya** untuk membuka menu sesuai peran. Saat Anda membuka halaman seperti Analisis, posisi terakhir menampilkan ikon dan nama halaman tersebut. Ketuk lagi untuk berpindah modul. [Lihat tema Clear](docs/previews/dashboard-390.png) · [Lihat tema Tinted](docs/previews/dashboard-tinted-390.png)

- **Stok & Lokasi** membantu menemukan barang di batas minimum, membandingkan harga dan menyalin daftar belanja per rak. Pemilik dapat melihat estimasi belanja berdasarkan harga beli. Jumlah usulan cukup untuk melewati batas minimum satu unit. Sesuaikan dengan kebutuhan bengkel sebelum memesan.
- **Kasir** menampilkan nota yang belum lunas untuk nomor kendaraan yang sama di antara 20 nota terbaru. Petugas dapat membuka rincian dan membayar nota yang sudah siap tanpa mengganti draf baru. Bila tidak ada tagihan yang cocok, petugas dapat mengambil barang dari nota lunas kendaraan sebagai acuan. Periksa harga dan jumlah tersedia pada katalog saat ini. Gunakan saran beban teringan untuk memilih montir. Kasir juga bisa memakai nama pelanggan setelah memeriksa nota lunas, mengecek jasa berulang, dan menyalin daftar pengambilan per rak tanpa harga atau identitas pelanggan.
- **Keuangan** membandingkan penerimaan QRIS atau transfer dengan angka yang Anda salin dari bank. Pemeriksaan ini tidak membukukan penerimaan baru. Pemilik juga dapat membuka periode ketika pengeluaran paling jauh melampaui pemasukan.

- **Cari** pada bilah alat atau **Ctrl+K** membuka pencarian halaman, barang, rak, dan montir. Pemilik dan kasir juga bisa mencari nomor nota, kendaraan, dan pelanggan. Gunakan panah atas atau bawah dan Enter untuk membuka hasil.
- **Peta rak stok** menampilkan lokasi yang tercatat di katalog. Cari nama atau kode barang, saring barang yang menipis atau habis, lalu salin daftar cek untuk menghitung stok fisik.
- Di **Montir**, periksa pekerjaan yang belum selesai atau saring beban kerja lalu pilih **Buat nota servis**. Periksa nama montir dan ubah jasa sebelum mengirim pekerjaan. Nomor kendaraan yang cocok dengan nota belum lunas pada daftar terbaru memunculkan tautan untuk memeriksanya.
- Pemilik dapat menelusuri selisih penutupan hingga ke buku kas tunai pada tanggal yang dipilih. Di **Analisis**, pilih periode cepat atau tanggal sendiri. Dasbor Streamlit menyediakan petunjuk sesuai laporan dan opsi mengatur ulang filter. Di **Persediaan saat ini**, gabungkan kategori, lokasi, kata pencarian, dan kondisi stok. Aktifkan **Ringkasan per lokasi** untuk menyalin daftar belanja tanpa harga sesuai filter.
- **Pengaturan → Profil & keamanan → Sesi masuk akun saya** menampilkan batas waktu sesi dan jumlah sesi lain. Gunakan kata sandi saat ini untuk mengakhiri sesi lain jika diperlukan.
- **Tindak lanjut hari ini** menampilkan nota tertunda, arus kas sesuai akses, dan pemeriksaan stok. Estimasi kecukupan menggunakan penjualan lunas hingga 30 hari. Tanpa riwayat penjualan yang memadai, periksa mutasi barang sebelum memutuskan jumlah pesanan.
- Saat membuat nota, gunakan **F2** untuk mencari barang, **F4** untuk jasa, dan **F8** untuk rincian. Draf sementara berlaku dua jam pada tab dan akun yang sama. Jika koneksi putus, periksa status nota sebelum mengulangi pembayaran.
- Pemilik dapat membandingkan dua periode berdurasi sama di **Analisis**, menyaring **Jejak aktivitas**, serta menguji koneksi layanan di **Pengaturan**. Waktu sinkronisasi di bagian atas menunjukkan kapan aplikasi terakhir berhasil memuat data bengkel.

## Analisis dan data

Enam KPI mencakup pendapatan, transaksi unik, unit terjual, estimasi profit kotor, margin, dan rata-rata nilai transaksi. Delapan visualisasi meliputi pendapatan kategori, item terlaris, status stok, arus kas bulanan, transaksi per hari, kesibukan per jam, matriks keterkaitan pembelian, dan **Key Insight**.

Di **Key Insight**, pemilik dapat membuat ringkasan AI sesuai filter. Buka **Asisten bengkel → Riwayat jawaban** untuk meninjau hingga 20 hasil dalam tujuh hari terakhir. Riwayat mengikuti akun dan peran aktif. Jika jawaban dibuat pada beberapa hari berbeda, pilih **Tanggal dibuat (WIB)** untuk menyaring tanggal jawaban, terlepas dari periode penjualan. Pilih **Perlu diperiksa kembali** untuk meninjau jawaban lama atau jawaban yang mendahului perubahan katalog. Layanan tim AE juga mendukung prediksi permintaan, peluang barang laris, saran pengadaan, dan panduan bengkel. [Integrasi layanan](docs/INTEGRATIONS.md) · [Pemodelan dan evaluasi tim AE](docs/AI-ENGINEERING.md)

Di Streamlit, buka **Cara menggunakan dasbor dan filter** dan pilih **Coba contoh filter oli** untuk mencoba arsip Januari 2024. Bila hasil kosong, tampilkan semua nota pada periode yang sama atau gunakan **Atur ulang filter** untuk kembali ke pilihan awal.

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

Instal **Node.js 24**, npm, Git, dan PostgreSQL 17. Python 3 diperlukan untuk membuat galeri dan paket ZIP.

Ekstrak `yonk_jaya.zip` atau klon repositori tim. Buka terminal di folder yang memuat `package.json`, lalu jalankan `npm ci`.

Salin `.env.example` menjadi `.env`, lalu isi koneksi database, origin aplikasi, dan kredensial akun pemilik awal. Gunakan `DEMO_DATA=true` untuk database demonstrasi atau `false` untuk instalasi operasional baru.

Setelah PostgreSQL siap, jalankan perintah berikut pada basis data baru.

```bash
npm run db:migrate
npm run db:seed
npm run dev
```

Aplikasi tersedia di **http://localhost:3000**. Panduan konfigurasi Windows/Linux, Docker, SMTP, dan pemecahan masalah tersedia di [SETUP.md](docs/SETUP.md).

## Integrasi analisis dan model stok

Pada **Analisis → Dasbor Streamlit**, Pemilik dapat melihat penjualan dan persediaan dari PostgreSQL langsung di dalam modal menggunakan sesi YONK JAYA yang aktif. Pilih **Buka di tab baru** untuk membuka Streamlit terpisah dan masuk dengan Google jika diminta. Pengunjung dapat memilih **Arsip penjualan** untuk melihat data sintetis 2024–2025. [Buka dasbor YONK JAYA](https://dashboard-yonk-jaya-terus.streamlit.app/) · [Konfigurasi dan uji satu nota](docs/SERAH-TERIMA-STREAMLIT.md)

Setelah stok berubah di Vercel, aplikasi menjalankan prediksi untuk barang terkait. Pemilik dapat memantau hasil dan antrean melalui **Pengaturan → Koneksi layanan → Periksa koneksi**. Di Keuangan, lembar Excel **Rekap per metode** menyajikan jumlah transaksi dan arus kas untuk mencocokkan tunai, QRIS, dan transfer.

Untuk membuat estimasi pelanggan, pilih barang dan jasa di Kasir, ketuk jumlah untuk mengubahnya, lalu salin estimasi sebelum menerbitkan nota. Di Keuangan, pilih periode untuk meninjau transaksi yang membentuk saldo. Pemilik juga dapat mencocokkan hasil GenAI dengan riwayat akun melalui [pemeriksaan layanan](docs/INTEGRATIONS.md).

Worker stok menggunakan layanan FastAPI tim AI Engineer. [Kontrak integrasi model](docs/INTEGRATIONS.md)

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
src/frontend/      Komponen, formulir, interaksi, dan navigasi
src/backend/       Autentikasi, transaksi, kueri, dan pelaporan
src/lib/           Tipe, validasi, dan format bersama
prisma/            Schema, migrasi, dan seed
data/              Dataset sintetis untuk demo dan analisis
public/            Logo, ilustrasi, dan aset publik
scripts/           Pengembangan, pengujian, deployment, dan pengemasan
tests/             Pengujian logika bisnis, data, dan keamanan
docs/              Dokumentasi teknis dan galeri antarmuka
.github/           Workflow CI/CD dan pembaruan dependency
```

## Dokumentasi

- [Penjelasan sistem, bahan Project Brief, dan serah terima untuk ketua tim](docs/SERAH-TERIMA-PROYEK.md)
- [Unduh bahan Project Brief dan serah terima dalam format Word](docs/Bahan-Project-Brief-A26-CS049.docx)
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
