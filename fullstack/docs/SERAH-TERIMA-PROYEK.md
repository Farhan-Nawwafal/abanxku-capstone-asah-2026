# Serah terima sistem YONK JAYA

YONK JAYA menghubungkan meja kasir, rak barang, pekerjaan montir, dan pembukuan Bengkel Terus Jaya Motor. Ketua tim dapat menggunakan tujuh bagian pertama untuk mengisi Project Brief A26-CS049. Bagian terakhir menjelaskan cara menjalankan sistem dan menerima hasil kerja dari ketiga jalur. Bukti internal menggunakan transaksi uji. Angka dampak usaha, hasil wawancara, dan akses produksi perlu dikonfirmasi kepada pihak yang bersangkutan.

## 1. Identitas proyek

| Isian | Isi |
| --- | --- |
| Tim dan program | AbanXku, A26-CS049, Capstone Project Asah 2026 |
| Produk dan mitra | YONK JAYA untuk Bengkel Terus Jaya Motor, Bandung |
| Judul use case | Sistem Informasi dan Manajemen Stok Barang, Pelacakan Lokasi Sparepart Bengkel, dan Monitoring Keuangan |
| Pengguna | Pemilik bengkel, kasir, dan montir dengan akun pribadi |
| Dokumen tim | Gunakan tautan Use Case dan Project Plan milik tim. Salin identitas anggota dari draf resmi, lalu konfirmasi status anggota, nama advisor, dan tanggal mentoring. |

### Contoh pemeriksaan saat serah terima

1. Masukkan nomor kendaraan pada nota baru. Jika ada tagihan di antara 20 nota terbaru, cocokkan tanggal, pelanggan, dan nominal. Buka **Periksa**. Tombol **Bayar nota** tersedia untuk pekerjaan yang siap dibayar. Draf baru tetap terpisah. Periksa daftar nota untuk menelusuri transaksi yang lebih lama.
2. Buka **Asisten bengkel → Riwayat jawaban**. Bila ada hasil dari beberapa hari, pilih **Tanggal dibuat (WIB)**. Tanggal tersebut menunjukkan waktu sistem menyimpan jawaban. Periode penjualan yang dibahas bisa berbeda.
3. Pada laporan **Persediaan saat ini** di Streamlit, pilih lokasi dan kondisi stok. Aktifkan **Ringkasan per lokasi**. Bila ada kekurangan, buka **Salin daftar belanja per rak**. Cocokkan kode, satuan, dan kebutuhan dengan hasil filter yang sama di web. Menyalin daftar tidak memesan barang atau mengubah persediaan.

## 2. Ringkasan hasil proyek

Bengkel Terus Jaya Motor mencatat penjualan dan ongkos montir secara manual. Saat kasir harus bertanya kepada pemilik tentang harga atau lokasi suku cadang, pelanggan ikut menunggu. Di YONK JAYA, kasir mencari barang dan rak, memeriksa nota kendaraan yang kembali, lalu memilih montir berdasarkan antreannya. Montir menerima pemberitahuan dan memperbarui tugasnya. Setelah seluruh jasa selesai, kasir menerima pembayaran pada nota yang sama. Pelunasan mengurangi stok, menambah penerimaan dan memperbarui laporan penjualan. Pemilik dapat mencocokkan penerimaan QRIS atau transfer dengan laporan bank dan memeriksa kebutuhan belanja per rak.

Tim full-stack mengembangkan aplikasi web dan pengendalian akses. Tim Data Science menyediakan data historis sintetis dan dasbor kinerja. Tim AI Engineer menyediakan model persediaan dan layanan rekomendasi. Uji integrasi pada PostgreSQL membuktikan bahwa pelunasan baru memperbarui data yang dibaca Streamlit. Uji peramban menjalankan alur kasir dan montir dengan dua akun berbeda, termasuk bunyi penugasan. Hasil ini menunjukkan kesiapan alur pada lingkungan uji. Pengurangan waktu pelayanan, ketepatan pengadaan, dan manfaat bagi usaha perlu diukur setelah digunakan bersama bengkel.

## 3. Status akhir dan perubahan proyek

| Hasil kerja | Target awal | Status dan bukti | Perubahan atau tindak lanjut |
| --- | --- | --- | --- |
| Gudang dan peta rak | Pegawai menemukan harga, lokasi, dan persediaan barang. | Selesai. Pencarian inventaris, peta rak, penerimaan, serta histori tersedia. [Panduan](DEMO.md) | Simpan lokasi dan stok awal yang disahkan pemilik sebelum operasional. |
| Kasir, nota, dan servis | Barang, jasa, montir, dan pembayaran terhubung. | Selesai. Satu nota digunakan sejak penugasan sampai pelunasan. [Uji alur](../scripts/check-flows.mjs) | Pekerjaan yang belum selesai menahan pelunasan nota servis. |
| Ongkos dan keuangan | Pemilik memeriksa ongkos, pengeluaran, penerimaan, dan tutup kas. | Selesai. Penggajian mendukung periode harian, mingguan, dan bulanan. [Uji basis data](../tests/database.integration.ts) | Siklus serta nilai minimum ditetapkan menurut kesepakatan bengkel. |
| Akun dan akses | Setiap petugas menggunakan fitur pekerjaannya. | Selesai. Pemilik mengaktifkan akun, kasir mencatat transaksi, dan montir memperbarui tugas sendiri. [Hak akses](SECURITY.md) | Profil montir dapat didaftarkan lebih dahulu. Akun masuk perlu dihubungkan ke profil untuk akses pribadi. |
| Analisis dan dasbor DS | Pemilik memperoleh enam KPI dan delapan visualisasi, termasuk ringkasan temuan. | [Streamlit](https://dashboard-yonk-jaya-terus.streamlit.app/) menampilkan arsip sintetis kepada pengunjung. Laporan operasional membaca PostgreSQL dengan akses Pemilik. [Integrasi DS](SERAH-TERIMA-STREAMLIT.md) | Cocokkan stok satu barang baru dan dampak satu nota lunas pada lingkungan tujuan. |
| Rekomendasi persediaan | Prediksi dan rekomendasi tersedia dalam alur kerja. | Layanan tim AE mengembalikan prediksi permintaan, peluang laris dan rekomendasi pengadaan untuk SKU latihan. [Kontrak AE](INTEGRATIONS.md) | Verifikasi SKU dengan riwayat yang cukup dan periksa pemberitahuan otomatis dari worker secara terpisah. |
| Akses web dan desktop | Pengguna membuka aplikasi dari perangkatnya. | [Web di Vercel](https://yonk-jaya.vercel.app/) dan [prarilis desktop](DESKTOP.md) tersedia. | Uji akses asesor dan perangkat bengkel dengan akun sesuai peran. |

Project Plan mencantumkan beberapa alternatif teknologi. Implementasi menggunakan satu aplikasi Next.js dengan folder antarmuka dan logika server yang terpisah serta PostgreSQL sebagai penyimpanan persisten. Status konfirmasi perubahan dengan PIC UMKM diisi berdasarkan catatan tim.

## 4. Checklist teknis dan bukti

Penilaian di bawah merujuk pada butir Main Quest di Project Plan lokal. Status menunjukkan bukti yang bisa diperiksa saat serah terima. Ketua jalur menyesuaikannya dengan bukti terbaru sebelum pengumpulan.

| Jalur | Butir Main Quest | Status | Lokasi bukti |
| --- | --- | --- | --- |
| Full-stack | Masalah UMKM dan pengguna spesifik | Terpenuhi | [Alur operasional dan peran](../README.md) |
| Full-stack | Minimal dua fitur utama | Terpenuhi | [Gudang, kasir, dan montir](DEMO.md) |
| Full-stack | Hasil sesuai tindakan pengguna | Terpenuhi | [Transaksi dan pergerakan stok](../tests/database.integration.ts) |
| Full-stack | Umpan balik proses | Terpenuhi | [Formulir, pemberitahuan, dan transaksi](../scripts/check-flows.mjs) |
| Full-stack | Kemudahan penggunaan dan panduan | Terpenuhi | [Panduan penggunaan](Panduan-Penggunaan.pdf) dan [uji antarmuka](QA.md) |
| Full-stack | Akses daring dari peramban dan ponsel | Web tersedia | [Buka YONK JAYA](https://yonk-jaya.vercel.app/). Ulangi alur kasir dan montir pada perangkat yang dipakai untuk demo. |
| Gen AI | Masalah model dijelaskan di README | Terpenuhi | [Masalah, tujuan, dan ruang lingkup](https://github.com/Farhan-Nawwafal/abanxku-capstone-asah-2026/tree/master/ae-engineer) |
| Gen AI | Model dilatih dengan data dari DS | Terpenuhi | [Artefak regresi, klasifikasi, dan metadata](https://github.com/Farhan-Nawwafal/abanxku-capstone-asah-2026/tree/master/ae-engineer/models) |
| Gen AI | Prapemrosesan data | Terpenuhi | [Notebook pelatihan](https://github.com/Farhan-Nawwafal/abanxku-capstone-asah-2026/tree/master/ae-engineer/notebooks) |
| Gen AI | Sumber data dan komponen dicatat | Terpenuhi | [README AE bagian Data dan sumber](https://github.com/Farhan-Nawwafal/abanxku-capstone-asah-2026/blob/master/ae-engineer/README.md) |
| Gen AI | Fitur generatif dengan API proprietary | Sebagian | [Layanan generatif tim](https://github.com/Farhan-Nawwafal/abanxku-capstone-asah-2026/blob/master/ae-engineer/api/genai_service.py). Lampirkan contoh keluaran model dengan konfigurasi final. |
| Gen AI | Dua model atau konfigurasi dibandingkan dengan metrik yang sama | Terpenuhi | [Laporan metrik regresi dan klasifikasi](https://github.com/Farhan-Nawwafal/abanxku-capstone-asah-2026/tree/master/ae-engineer/reports) |
| Gen AI | REST API dengan FastAPI atau Flask | Terpenuhi | [Aplikasi FastAPI](https://github.com/Farhan-Nawwafal/abanxku-capstone-asah-2026/blob/master/ae-engineer/api/main.py) dan [kontrak full-stack](INTEGRATIONS.md) |
| DS | Identifikasi masalah dan peran data | Terpenuhi | [Stok, transaksi, dan sumber data](DATA.md) |
| DS | Pertanyaan bisnis | Terpenuhi | [Dasbor tim DS](https://github.com/Maharani87/dashboard-bengkel/blob/main/app.py). Contohnya, barang apa yang menghasilkan penjualan terbesar pada periode pilihan? |
| DS | Pengumpulan, pemeriksaan, pembersihan, transformasi | Sebagian | [Data bersih DS](https://github.com/Maharani87/dashboard-bengkel) dan [hasil rekonsiliasi](DATA.md). Tambahkan tautan notebook proses asli dan sumber pengumpulan. |
| DS | Pengolahan dan analisis | Terpenuhi | [Definisi KPI, populasi, dan rumus](DATA.md) |
| DS | Temuan dan rekomendasi | Terpenuhi | [Halaman Analisis](../src/frontend/analysis.tsx) menampilkan ringkasan yang mengikuti filter dan data terpilih. |
| DS | Data dan hasil tersedia bagi jalur lain | Terpenuhi | [Kamus data](KAMUS-DATA.md) dan [panduan serah terima DS](SERAH-TERIMA-STREAMLIT.md) |
| DS | Ketepatan data dan hasil | Terpenuhi | [Uji perhitungan analisis](../tests/analytics.test.ts) dan [uji pembacaan Streamlit](../tests/database.integration.ts) |

Bukti Side Quest yang dapat dilampirkan mencakup antarmuka responsif, Tailwind, validasi skema, Git, penyimpanan persisten, dan kontrak data pada jalur full-stack. Untuk DS, sertakan dasbor interaktif, filter periode dan kategori, kamus data, serta pembaruan dari PostgreSQL di lingkungan uji. Untuk AE, tersedia laporan distribusi kelas, percobaan ketidakseimbangan kelas, pengujian holdout, dan perbandingan model dalam folder laporan tim. Cantumkan hasil serta batasan masing-masing eksperimen. [Galeri UI](previews/index.html) · [Laporan eksperimen AE](https://github.com/Farhan-Nawwafal/abanxku-capstone-asah-2026/tree/master/ae-engineer/reports/sidequests)

## 5. Ringkasan pengujian dan evaluasi

| Alur yang diuji | Skenario dan hasil yang diharapkan | Hasil aktual atau bukti | Tindak lanjut |
| --- | --- | --- | --- |
| Pendaftaran dan persetujuan | Buat akun kasir dan montir, setujui, lalu masuk. Setiap akun memperoleh menu dan data sesuai tugasnya. | Lulus pada akun uji terpisah. Kasir melihat kas pribadi. Montir melihat pekerjaan dan ongkos sendiri. [Uji peran](../scripts/check-flows.mjs) | Pemilik mencocokkan profil dengan anggota sebenarnya. |
| Servis sampai pelunasan | Kasir memilih montir, mengirim tugas dan menunggu pekerjaan selesai sebelum menerima pembayaran. | Lulus. Bunyi penugasan terdeteksi, status nota berubah dan stok berkurang setelah pembayaran. [Uji peramban](../scripts/check-flows.mjs) | Pengguna dapat mendengar contoh nada atau membisukannya di panel pemberitahuan. |
| Pembayaran dan tutup kas | Cegah pembayaran berulang, kekurangan stok, pembayaran ongkos periode bertumpang tindih, dan pencatatan pada periode tertutup. | Lulus pada basis data uji. [Skenario integrasi](../tests/database.integration.ts) | Ulangi pada konfigurasi produksi saat uji penerimaan. |
| Analisis dan DS | Catat penjualan, lunasi, lalu periksa ringkasan dengan sumber dan periode yang sama. | Lulus pada PostgreSQL uji, termasuk pembacaan Streamlit. [Skenario dan batas pengujian](QA.md) | Pemilik dan DS mengulang skenario pada dasbor publik yang telah dikonfigurasi. |
| Kegagalan model | Layanan tidak tersedia atau menghasilkan data yang tidak sesuai kontrak. | Aplikasi menyediakan pesan kegagalan atau ringkasan berbasis aturan sesuai jalur integrasi. [Worker dan kontrak](INTEGRATIONS.md) | AE merekam hasil dari layanan final dan mengevaluasi mutu rekomendasi. |
| Penggunaan lintas perangkat | Buka halaman dan dialog melalui papan ketik, layar sempit, serta tema terang dan gelap. | Pengujian mencakup lebar 320, 390, 834, dan 1.440 piksel. [Galeri](previews/index.html) · [Cakupan uji](QA.md) | Tim mencatat perangkat, masukan PIC, dan keputusan perbaikan saat uji lapangan. |

Pada pengujian akhir yang dilaporkan tim AE setelah pelatihan ulang, model regresi menghasilkan MAE 1,858 unit per barang per pekan dan RMSE 2,328 unit. Model klasifikasi mencatat recall 0,779, presisi 0,282, dan ROC-AUC 0,528. Hasil tersebut menunjukkan banyak barang yang diprediksi laris masih merupakan positif palsu. Pemilik perlu memeriksa rekomendasi sebelum memutuskan jumlah pembelian. [Evaluasi tim AE, bagian 8.3](https://github.com/Farhan-Nawwafal/abanxku-capstone-asah-2026/blob/master/ae-engineer/README.md)

Tim DS dapat menjelaskan pertanyaan “Berapa nilai penjualan pada arsip yang dapat dicocokkan dengan nota?” Pada arsip sintetis 2024-2025 dengan seluruh status, jumlah subtotal detail valid sebesar Rp4.637.507.712 sama dengan total header yang sesuai. Populasi ini juga mencakup nota yang belum lunas. Analisis operasional menggunakan tanggal pelunasan untuk menampilkan pendapatan aktual yang tercatat. [Rekonsiliasi data](DATA.md)

Contoh isian logbook. “Kami menguji alur penugasan dari kasir ke montir sampai pelunasan nota. Kami memeriksa pembaruan stok, buku kas, dan laporan setelah transaksi, lalu menguji batas akses setiap peran. Kami menyiapkan paket dan panduan agar ketua tim dapat melanjutkan pemasangan aplikasi, model, serta dasbor DS.” Tambahkan tanggal dan durasi aktual anggota yang mengerjakan kegiatan.

## 6. Data yang digunakan

| Dataset atau sumber | Jenis | Penggunaan | Izin atau keterbatasan |
| --- | --- | --- | --- |
| Use Case, observasi, dan Project Plan | Informasi primer kebutuhan UMKM | Menentukan pekerjaan kasir, montir, dan pemilik serta masalah stok dan pencatatan. | Tim memegang dokumen asli dan menentukan akses asesor bersama PIC. |
| Dataset bengkel bersih 2024-2025 dari DS | Sintetis | Menyediakan katalog, histori, dan bahan analisis. Ada 7.770 header nota dan 26.882 detail yang cocok. | Sebanyak 3.638 detail tanpa header dikeluarkan dari perhitungan historis. Hasil historis mencakup beberapa status. [Rincian](DATA.md) |
| Transaksi demo dan basis data uji | Sintetis | Menguji penugasan, pelunasan, stok, ongkos, tutup kas, dan dasbor. | Angka uji digunakan untuk verifikasi fungsi. Data usaha baru berasal dari pencatatan operasional setelah aktivasi. |
| Data operasional baru | Entri oleh akun bengkel | PostgreSQL menjadi sumber buku kas, stok, nota lunas, dan pelaporan berizin. | Gunakan akun uji untuk demo dan berikan akses terbatas sesuai peran. [Pemetaan 82 entri](KAMUS-DATA.md) |

## 7. Tautan deliverable dan petunjuk akses

| Deliverable | Lokasi | Petunjuk akses |
| --- | --- | --- |
| Aplikasi utama | [YONK JAYA](https://yonk-jaya.vercel.app/) · [Desktop V1.0.0](https://github.com/Farhan-Nawwafal/abanxku-capstone-asah-2026/releases/tag/desktop-v1.0.0) | Uji dari ponsel dan akun peramban lain. Berikan akses demo melalui kanal terbatas. |
| Kode sumber dan ZIP | [Web V1.0.2 pribadi](https://github.com/alzakki624-afk/yonk-jaya/releases/tag/V1.0.2) · [Web V1.0.2 tim](https://github.com/Farhan-Nawwafal/abanxku-capstone-asah-2026/releases/tag/V1.0.2) | Unduh `yonk_jaya.zip` untuk sumber FS. Di repositori grup, sumber FS berada di `fullstack/`. |
| Dasbor tim | `streamlit/app.py` pada repositori pribadi atau `fullstack/streamlit/app.py` pada grup | [Arsip penjualan](https://dashboard-yonk-jaya-terus.streamlit.app/) terbuka untuk pengunjung. Untuk laporan operasional, buka **Analisis → Dasbor Streamlit** melalui sesi Pemilik atau masuk dengan akun Google Pemilik di tab terpisah. [Pemasangan](SERAH-TERIMA-STREAMLIT.md) |
| Model dan layanan AE | [Sumber layanan AE](https://github.com/Farhan-Nawwafal/abanxku-capstone-asah-2026/tree/master/ae-engineer) · [Kontrak integrasi](INTEGRATIONS.md) | Di **Pengaturan → Koneksi layanan**, pilih **Periksa koneksi**, lalu uji satu prediksi dan satu ringkasan. Cantumkan tautan unduhan model yang dapat diakses penilai secara terpisah. |
| Panduan penggunaan | [Panduan PDF](Panduan-Penggunaan.pdf) atau [tutorial operasional](tutorial-bengkel.mp4) | Pilih satu bukti penggunaan pada formulir. Tunjukkan aktivitas pelanggan sampai transaksi tercatat. |
| Video pitching dan slide | Tautan YouTube Unlisted dan tautan slide diisi tim | Maksimal 10 menit untuk video pitching. Pastikan asesor dapat melihat presentasi dengan akun lain. |

Gunakan salinan draf resmi dan pertahankan judul bagian serta tabel. Atur Inter 12 dengan spasi 1,5. Ringkasan dibatasi 250 kata. Sesudah tim melengkapi tautan, identitas, dan bukti terakhir, ekspor sebagai `Project Brief - A26-CS049.pdf` dengan ukuran maksimal 10 MB. Simpan berkas internal dan kredensial di kanal tim.

## Alur kerja di bengkel

**Akses tim.** Pemilik menyiapkan identitas bengkel, rak, harga dan kesepakatan ongkos. Di **Pengaturan → Akses tim bengkel**, pilih **Tambah akun tim** atau tinjau pendaftaran melalui **Kelola akun**. Periksa peran dan hubungkan akun montir dengan profil kerjanya sebelum memilih **Setujui akun**. Kasir melihat nota bersama dan kas yang ia catat. Montir dapat mencari lokasi barang, memperbarui tugasnya serta melihat ongkos dan pembayaran pribadi. [Hak akses setiap peran](../src/lib/access.ts)

**Navigasi ponsel.** Ikon dan label ungu menandai satu tujuan aktif di bilah bawah. Ketuk **Lainnya** untuk membuka menu sesuai peran. Saat halaman dari menu itu dibuka, tombol terakhir menampilkan ikon dan nama tujuannya. Ketuk tombol tersebut untuk membuka kembali menu.

### Dari kendaraan masuk sampai nota lunas

1. **Periksa kendaraan.** Di **Kasir & Nota**, masukkan nomor kendaraan. Sistem mendahulukan nota yang belum dibayar dalam daftar terbaru. Jika yang cocok adalah nota lunas berisi barang, buka **Beli ulang barang dari nota**. Setiap ketukan **Tambah 1** memasukkan satu unit dengan harga saat ini selama stok cukup. Jasa dan diskon lama tidak ikut disalin.
2. **Bagikan pekerjaan.** Di **Montir**, bila daftar memuat lebih dari satu montir aktif, **Beban teringan di daftar** menunjukkan siapa yang memiliki tugas terbuka paling sedikit. Kasir memilih montir, membuka **Buat nota servis**, memilih jasa dan menekan **Kirim pekerjaan ke montir**. Pemberitahuan tugas memakai tiga nada. Pengguna dapat mencoba atau mematikan bunyi setelah berinteraksi dengan peramban.
3. **Ikuti servis.** Montir dapat memulai, menunda, menandai hampir selesai, atau menyelesaikan tugasnya. Jika halaman memuat beberapa nota dan satu nota memiliki beberapa pekerjaan, pilih nomor nota untuk memusatkan daftar. Pilihan ini dihapus saat berpindah halaman. Pemilik dapat memperbarui pekerjaan dan kasir memantau statusnya.
4. **Terima pembayaran.** Seluruh jasa pada nota harus selesai. Draf belum mengurangi persediaan atau menghasilkan penjualan. Saat pelunasan, server memeriksa stok, mengurangi jumlah barang dan membukukan penerimaan dalam satu transaksi PostgreSQL. Kasir dapat mencetak nota. [Aturan nota dan stok](DATA.md)
5. **Cocokkan penerimaan.** Di **Keuangan**, Pemilik memilih rentang tanggal, **QRIS** atau **Transfer**, lalu **Pemasukan** dan mengosongkan pencarian. Masukkan angka laporan bank sebelum potongan biaya dalam rupiah bulat tanpa pemisah. Selisih dihitung terhadap pemasukan dari semua halaman. Pemeriksaan ini tidak menulis ke buku kas. Untuk tutup kas tunai, cocokkan saldo dengan uang fisik. Pembayaran ongkos mengikuti periode yang disepakati.

### Mencocokkan penerimaan

Di Keuangan, pilih periode, metode dan kategori yang akan diperiksa. Unduh Excel lalu buka **Rekap per metode**. Periksa jumlah transaksi, pemasukan, pengeluaran, dan arus bersih setiap metode. Cocokkan penerimaan QRIS dan transfer dengan catatan penyedia sebelum potongan biaya. Telusuri perbedaan di **Buku kas**. Untuk mengubah cakupan rekap, pilih filter baru di aplikasi dan unduh ulang. Perbandingan ini tidak mencatat pembayaran kedua.

### Menentukan kebutuhan belanja

Di **Stok & Lokasi → Filter lanjutan → Pemeriksaan katalog**, Pemilik dan kasir dapat menyaring harga jual yang lebih rendah, sama dengan, atau sedikitnya delapan kali harga beli. Cocokkan nominal dengan bukti pembelian. Saat membuat barang, pilih kode yang tersedia dan periksa rincian sebelum menyimpan. Harga, stok awal dan batas minimum negatif ditolak. [Validasi harga dan kode](DATA.md#aturan-katalog-operasional)

Pilih **Belanja per rak** untuk melihat barang habis dan menipis sesuai filter. Daftar mendahulukan barang habis di tiap rak dan dapat disalin tanpa harga setelah data tersinkron. Di Streamlit, Pemilik membuka **Persediaan saat ini**, mencari satu atau beberapa kata, memilih **Lokasi penyimpanan**, lalu mengaktifkan **Ringkasan per lokasi**. Ringkasan menghitung jenis barang per rak. Kolom **Tambah** menghitung kebutuhan tiap barang agar stok satu satuan di atas batas minimum.

**Contoh satu nota latihan.** Stok awal 5 botol, batas minimum 4, harga beli Rp3.000 dan harga jual Rp5.000 per botol. Pelunasan dua botol dengan diskon Rp600 menambah pendapatan Rp9.400 dan laba kotor Rp3.400. Sisa stok 3 botol berstatus **Menipis**. Daftar belanja dan kolom **Tambah** menunjukkan 2 botol agar stok kembali ke 5. Periksa stok fisik sebelum memesan. Membuka atau menyalin daftar tidak mengubah stok.

### Membaca laporan dan jawaban AI

Di **Analisis → Kinerja bengkel**, Pemilik memilih **Operasional aplikasi** untuk nota lunas menurut tanggal pembayaran atau **Arsip penjualan** untuk data sintetis 2024–2025. Di Streamlit, laporan persediaan memeriksa pembaruan setiap 2 detik dan laporan penjualan operasional setiap 15 detik selama laporan terbuka. Cocokkan sumber, periode, kategori dan status sebelum membandingkan hasil.

**Key Insight** langsung menyajikan ringkasan transaksi. **Buat ringkasan dengan AI** mengirim angka agregat sesuai filter ke layanan AE. Periksa sumber jawaban dan tanda penyimpanan. Jika muncul **Belum tersimpan di riwayat**, jawaban masih bisa dibaca di layar. [Riwayat jawaban](../src/backend/assistant-history.ts) menampilkan paling banyak 20 hasil tersimpan dari tujuh hari terakhir untuk akun, peran dan profil montir yang sama.

Di **Asisten bengkel → Riwayat jawaban**, saring **Perlu diperiksa kembali**. Hitung ulang ringkasan operasional bila periodenya masih berjalan saat dibuat. Minta prediksi atau ringkasan stok baru bila hari sudah berganti atau katalog berubah. Perubahan katalog dapat berasal dari barang lain. Prediksi permintaan, peluang laris dan saran pengadaan memberi Pemilik bahan pertimbangan. Pembelian tetap memerlukan keputusan petugas. [Kriteria peninjauan](../src/lib/answer-context.ts) · [Integrasi model](INTEGRATIONS.md)

## Serah terima operasional kepada ketua tim

| Penanggung jawab | Yang diterima | Pemeriksaan penerimaan |
| --- | --- | --- |
| Full-stack dan ketua tim | ZIP sumber, migrasi, contoh konfigurasi, workflow CI, panduan, dan pratinjau | Ekstrak satu folder. Jalankan perintah instalasi di folder yang berisi `package.json`. Pada repo grup, aplikasi berada di `fullstack/`. |
| Pengelola server | Aplikasi Next.js, PostgreSQL, image runtime dan migrasi, serta konfigurasi reverse proxy | Gunakan HTTPS, akun database terbatas, cadangan harian, dan uji pemulihan. Workflow di dalam subfolder grup tidak otomatis aktif di GitHub Actions. Ketua grup mengatur workflow tingkat repositori apabila memakai CI grup. [Deployment](DEPLOYMENT.md) |
| Tim DS | `dashboard-bengkel-integrasi.zip` berisi aplikasi, dependensi, templat Secrets, izin baca dan petunjuk | Gunakan dasbor langsung dari repositori atau ekstrak ZIP untuk demo. Pada Cloud, isi Secrets dan OIDC, lalu bandingkan perubahan KPI satu pelunasan dengan aplikasi. [Langkah dan lokasi klik](SERAH-TERIMA-STREAMLIT.md) |
| Tim AE dan FS | Kontrak layanan FastAPI, pemetaan data SKU dan worker | Di Vercel, pertanyaan prediksi diproses langsung oleh web. Di server biasa, jalankan worker untuk antrean prediksi. Setelah transaksi stok Vercel menjalankan prediksi terbatas bagi penerima yang memenuhi syarat. Pantau hasil di Pengaturan → Koneksi layanan. Gunakan worker terpisah untuk sisa antrean. Periksa SKU, pekan, versi model dan penerima. [Integrasi AE](INTEGRATIONS.md) |
| Pemilik dan PIC UMKM | Akun, panduan penggunaan dan skenario demo | Uji penerimaan barang, penugasan, pembayaran, pencetakan, ongkos, dan tutup kas. Catat hasil aktual, selisih, perangkat, tanggal serta persetujuan PIC. |

Untuk instalasi baru, siapkan Node.js 24 dan PostgreSQL, salin `.env.example` ke `.env`, lalu isi koneksi serta kredensial awal secara lokal. Jalankan `npm ci`, `npm run db:migrate`, `npm run db:seed`, dan `npm run dev`. Untuk instalasi yang sudah berisi transaksi, cadangkan database dan terapkan migrasi tertunda sebelum memulai aplikasi versi baru. Desktop memakai layanan bengkel melalui HTTPS sehingga data dan kredensial PostgreSQL tetap dikelola di server. [Instalasi lengkap](SETUP.md) · [Distribusi desktop](DESKTOP.md)

Sebelum menyerahkan proyek, ketua tim mencatat commit dan tag yang digunakan, menguji tautan sebagai penilai, melengkapi tautan bukti jalur DS dan AE, serta menyimpan kata sandi dan konfigurasi layanan di penyimpanan rahasia tim. Daftar berkas, log pengujian, dan tanggal dapat digunakan sebagai bukti kemajuan teknis. Klaim penghematan waktu atau dampak penjualan membutuhkan pengukuran langsung bersama bengkel.
