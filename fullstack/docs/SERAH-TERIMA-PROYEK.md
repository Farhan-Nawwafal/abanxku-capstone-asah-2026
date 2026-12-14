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

## 2. Ringkasan hasil proyek

Bengkel Terus Jaya Motor mencatat penjualan dan ongkos montir secara manual. Saat kasir harus bertanya kepada pemilik tentang harga atau lokasi sparepart, pelanggan ikut menunggu. YONK JAYA menyatukan pencarian rak, pencatatan barang dan jasa, penugasan servis, pembayaran, serta buku kas. Kasir memilih montir berdasarkan antreannya. Montir menerima pemberitahuan dan memperbarui status pekerjaan. Setelah seluruh jasa selesai, kasir menerima pembayaran pada nota yang sama. Pemilik dapat menelusuri nota, perubahan stok, arus kas, dan ongkos melalui akun pengelola.

Tim full-stack mengembangkan aplikasi web dan pengendalian akses. Tim Data Science menyediakan data historis sintetis dan dasbor kinerja. Tim AI Engineer menyediakan model persediaan dan layanan rekomendasi. Uji integrasi pada PostgreSQL membuktikan bahwa pelunasan baru memperbarui data yang dibaca Streamlit. Uji peramban menjalankan alur kasir dan montir dengan dua akun berbeda, termasuk bunyi penugasan. Hasil ini menunjukkan kesiapan alur pada lingkungan uji. Pengurangan waktu pelayanan, ketepatan pengadaan, dan manfaat bagi usaha perlu diukur setelah digunakan bersama bengkel.

## 3. Status akhir dan perubahan proyek

| Hasil kerja | Target awal | Status dan bukti | Perubahan atau tindak lanjut |
| --- | --- | --- | --- |
| Gudang dan peta rak | Pegawai menemukan harga, lokasi, dan persediaan barang. | Selesai. Pencarian inventaris, peta rak, penerimaan, serta histori tersedia. [Panduan](DEMO.md) | Simpan lokasi dan stok awal yang disahkan pemilik sebelum operasional. |
| Kasir, nota, dan servis | Barang, jasa, montir, dan pembayaran terhubung. | Selesai. Satu nota digunakan sejak penugasan sampai pelunasan. [Uji alur](../scripts/check-flows.mjs) | Pekerjaan yang belum selesai menahan pelunasan nota servis. |
| Ongkos dan keuangan | Pemilik memeriksa ongkos, pengeluaran, penerimaan, dan tutup kas. | Selesai. Penggajian mendukung periode harian, mingguan, dan bulanan. [Uji basis data](../tests/database.integration.ts) | Siklus serta nilai minimum ditetapkan menurut kesepakatan bengkel. |
| Akun dan akses | Setiap petugas menggunakan fitur pekerjaannya. | Selesai. Pemilik mengaktifkan akun, kasir mencatat transaksi, dan montir memperbarui tugas sendiri. [Hak akses](SECURITY.md) | Profil montir dapat didaftarkan lebih dahulu. Akun masuk perlu dihubungkan ke profil untuk akses pribadi. |
| Analisis dan dasbor DS | Pemilik memperoleh enam KPI dan delapan visualisasi, termasuk ringkasan temuan. | Sebagian selesai. Halaman analisis dan jalur baca PostgreSQL ke Streamlit lulus uji. [Integrasi DS](SERAH-TERIMA-STREAMLIT.md) | Pengelola tim memilih alamat Cloud, mengisi Secrets dan menguji satu pelunasan pada database yang dipakai aplikasi web. |
| Rekomendasi persediaan | Prediksi dan rekomendasi tersedia dalam alur kerja. | Model tim berhasil dimuat pada layanan lokal. Prediksi permintaan, klasifikasi barang laris, dan rekomendasi pengadaan mengembalikan SKU serta pekan target yang sesuai. Pengiriman notifikasi oleh worker juga lulus pengujian integrasi. [Kontrak AE](INTEGRATIONS.md) | Ketua tim memasang layanan di server produksi dan memeriksa hasil untuk satu SKU bersama tim AE. |
| Akses web dan desktop | Pengguna membuka aplikasi dari perangkatnya. | Sebagian selesai. Build web, container, dan paket desktop tersedia. [Aplikasi desktop](DESKTOP.md) | Publikasi domain HTTPS serta uji akses oleh asesor menunggu VPS dan pengelola. |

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
| Full-stack | Akses daring dari peramban dan ponsel | Sebagian | [Konfigurasi deployment](DEPLOYMENT.md). Masukkan URL aplikasi utama setelah diuji melalui HTTPS. |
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
| Aplikasi utama | URL HTTPS diisi ketua tim sesudah VPS siap | Uji dari ponsel dan akun peramban lain. Berikan akses demo melalui kanal terbatas. |
| Kode sumber dan ZIP | [Repo pribadi dan rilis](https://github.com/alzakki624-afk/yonk-jaya/releases) · [Folder fullstack grup](https://github.com/Farhan-Nawwafal/abanxku-capstone-asah-2026/tree/master/fullstack) | Unduh `yonk_jaya.zip` dari rilis untuk serah terima sumber. Setelah PR grup diterima, periksa bahwa versi di grup sesuai dengan rilis. |
| Dasbor tim | `streamlit/app.py` pada repositori pribadi atau `fullstack/streamlit/app.py` pada grup | Dasbor bawaan dapat dibuka dari Analisis atau tautan langsung. Pilih **Arsip penjualan** untuk demo. Pemilik memakai login Google untuk membaca data operasional setelah koneksi PostgreSQL tersedia. [Dasbor YONK JAYA](https://dashboard-yonk-jaya-terus.streamlit.app/) · [Pemasangan](SERAH-TERIMA-STREAMLIT.md) |
| Model dan layanan AE | [Versi layanan yang menyediakan Key Insight](https://github.com/Farhan-Nawwafal/abanxku-capstone-asah-2026/tree/76556413413f5ce386a06cd38bb145e16f43e278/ae-engineer) | Gunakan paket `ae-engineer.zip` dari rilis. Ketua tim memasang layanan internal dan memeriksa kesehatannya bersama tim AE. |
| Panduan penggunaan | [Panduan PDF](Panduan-Penggunaan.pdf) atau [tutorial operasional](tutorial-bengkel.mp4) | Pilih satu bukti penggunaan pada formulir. Tunjukkan aktivitas pelanggan sampai transaksi tercatat. |
| Video pitching dan slide | Tautan YouTube Unlisted dan tautan slide diisi tim | Maksimal 10 menit untuk video pitching. Pastikan asesor dapat melihat presentasi dengan akun lain. |

Gunakan salinan draf resmi dan pertahankan judul bagian serta tabel. Atur Inter 12 dengan spasi 1,5. Ringkasan dibatasi 250 kata. Sesudah tim melengkapi tautan, identitas, dan bukti terakhir, ekspor sebagai `[Asah 2026] Project Brief - A26-CS049.pdf` dengan ukuran maksimal 10 MB. Simpan berkas internal dan kredensial di kanal tim.

## Alur kerja di bengkel

Pada halaman Analisis, pemilik dapat meminta narasi dari layanan AE menggunakan angka agregat untuk periode, kategori, dan status yang sedang dipilih. Ringkasan penjualan dari sistem langsung tersedia sejak halaman dibuka. Ketua tim dan tim AE dapat memeriksa kontrak, konfigurasi, dan langkah uji pada [panduan integrasi model](INTEGRATIONS.md).

1. Pemilik mengisi identitas bengkel, rak, barang, harga, serta kesepakatan ongkos. Pendaftaran mandiri kasir dan montir menunggu persetujuan. Di **Pengaturan**, buka **Akses tim bengkel**, cari nama anggota, lalu pilih **Kelola akun**. Periksa peran, pilih profil kerja untuk montir, lalu tekan **Setujui akun**. Tombol **Batal** menutup formulir dan membuang perubahan. Pemilik juga dapat membuat akun aktif melalui **Tambah akun tim**.
2. Kasir mencari harga atau lokasi barang di peta rak. Untuk pelanggan servis, ia membuat nota, memilih jasa dan montir, kemudian mengirim penugasan. Montir melihatnya pada dasbor atau halaman pekerjaan.
3. Montir memulai, menunda, menandai hampir selesai, atau menyelesaikan tugas. Pemilik dapat memantau. Kasir melihat perubahan status untuk memberi kabar kepada pelanggan. Kumpulan tugas pada satu nota harus selesai sebelum pembayaran servis.
4. Kasir menerima pembayaran dan mencetak nota. Sistem memeriksa stok, membukukan penerimaan, lalu menampilkan penjualan pada Analisis. Draf masih dapat diperiksa tanpa mengakui penjualan.
5. Pemilik memeriksa penerimaan dan pengeluaran, membayar ongkos menurut periode, serta menutup kas setelah membandingkan saldo dengan uang yang dihitung. Penutupan membatasi transaksi mundur. Laba kotor menggunakan pendapatan dan harga pokok. Selisih penerimaan serta pengeluaran merupakan arus kas.
6. Pembaruan yang tersimpan memicu penyegaran halaman dan pemberitahuan menurut penerimanya. Nada umum memakai dua nada, tugas servis memakai tiga. Pengguna dapat memilih **Coba nada** atau menonaktifkan suara. Perlu interaksi pertama agar peramban mengizinkan audio.

## Serah terima operasional kepada ketua tim

| Penanggung jawab | Yang diterima | Pemeriksaan penerimaan |
| --- | --- | --- |
| Full-stack dan ketua tim | ZIP sumber, migrasi, contoh konfigurasi, workflow CI, panduan, dan pratinjau | Ekstrak satu folder. Jalankan perintah instalasi di folder yang berisi `package.json`. Pada repo grup, aplikasi berada di `fullstack/`. |
| Pengelola server | Aplikasi Next.js, PostgreSQL, image runtime dan migrasi, serta konfigurasi reverse proxy | Gunakan HTTPS, akun database terbatas, cadangan harian, dan uji pemulihan. Workflow di dalam subfolder grup tidak otomatis aktif di GitHub Actions. Ketua grup mengatur workflow tingkat repositori apabila memakai CI grup. [Deployment](DEPLOYMENT.md) |
| Tim DS | `dashboard-bengkel-integrasi.zip` berisi aplikasi, dependensi, templat Secrets, izin baca dan petunjuk | Gunakan dasbor langsung dari repositori atau ekstrak ZIP untuk demo. Pada Cloud, isi Secrets dan OIDC, lalu bandingkan perubahan KPI satu pelunasan dengan aplikasi. [Langkah dan lokasi klik](SERAH-TERIMA-STREAMLIT.md) |
| Tim AE | Kontrak layanan FastAPI, pemetaan data SKU dan worker | Tetapkan URL layanan internal di server. Periksa kesehatan model, jalankan worker, picu peristiwa uji, dan cocokkan rekomendasi, SKU, versi model, serta penerima. [Integrasi AE](INTEGRATIONS.md) |
| Pemilik dan PIC UMKM | Akun, panduan penggunaan dan skenario demo | Uji penerimaan barang, penugasan, pembayaran, pencetakan, ongkos, dan tutup kas. Catat hasil aktual, selisih, perangkat, tanggal serta persetujuan PIC. |

Untuk instalasi baru, siapkan Node.js 24 dan PostgreSQL, salin `.env.example` ke `.env`, lalu isi koneksi serta kredensial awal secara lokal. Jalankan `npm ci`, `npm run db:migrate`, `npm run db:seed`, dan `npm run dev`. Untuk instalasi yang sudah berisi transaksi, cadangkan database dan terapkan migrasi tertunda sebelum memulai aplikasi versi baru. Desktop memakai layanan bengkel melalui HTTPS sehingga data dan kredensial PostgreSQL tetap dikelola di server. [Instalasi lengkap](SETUP.md) · [Distribusi desktop](DESKTOP.md)

Sebelum menyerahkan proyek, ketua tim mencatat commit dan tag yang digunakan, menguji tautan sebagai penilai, melengkapi tautan bukti jalur DS dan AE, serta menyimpan kata sandi dan konfigurasi layanan di penyimpanan rahasia tim. Daftar berkas, log pengujian, dan tanggal dapat digunakan sebagai bukti kemajuan teknis. Klaim penghematan waktu atau dampak penjualan membutuhkan pengukuran langsung bersama bengkel.
