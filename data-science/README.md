```markdown
# 📊 Dokumentasi Main Quest & Side Quest — Data Science (Bengkel Terus Jaya Motor)

**Tim:** A26-CS049 · **Path:** Data Science (*Sela Nandarayu Maharani*, *Halena Rasendriya Burhani*)  
**UMKM:** Bengkel Terus Jaya Motor · **Proyek:** *YONK JAYA (AbanXku Capstone Asah 2026)*  
**Dashboard Interaktif:** [Dasbor Kinerja Bengkel Terus Jaya Motor](https://dashboard-bengkel-terus-jaya-motor.streamlit.app/)

---

## Ringkasan Alur Kerja & Ilustrasi Arsitektur Data Science


[Pencatatan Manual UMKM]
   ├── Stok & Lokasi Sparepart
   ├── Transaksi Penjualan & Jasa Servis
   └── Pemasukan, Pengeluaran & Gaji Montir
          │
          ▼
[1. Data Wrangling & Validasi]  ──► notebooks/[Hands-on] Developing Capstone Projects by Maharani n Halena.ipynb
   ├── Hapus duplikasi faktur, nilai nol, & outlier (>P99)
   ├── Hasil valid: 7.770 nota transaksi | 26.882 baris item | 211 katalog barang/jasa
   └── Gabungan utama: df_master_bengkel.csv + 8 tabel bersih (*.csv)
          │
          ├──► [2. Analisis Eksploratif & Insight P1–P6]
          │       └── Pendapatan, Stok Fast/Slow-Moving, Peak Hours, Arus Kas, Bundling, Stockout Risk
          │
          ├──► [3. Dashboard Streamlit & Plotly] ──► app.py (https://dashboard-bengkel-terus-jaya-motor.streamlit.app/)
          │       └── 6 KPI Scorecards, 7 Visualisasi Analitik, Filter Interaktif, Tabel Profitabilitas
          │
          └──► [4. Kolaborasi Lintas Tim]
                  ├── Tim Full-Stack (FS): kamus data, rumus KPI, koneksi read-only PostgreSQL
                  └── Tim AI Engineer (AE): barang_clean.csv, pergerakan_stok_clean.csv, panel mingguan & restok
```

---

## 1. Jawaban Main Quest (Data Science)

### MQ-1: Identifikasi Masalah UMKM dan Peran Data
* **Keterangan:** Bengkel Terus Jaya Motor sebelumnya mencatat transaksi penjualan, jasa servis, pergerakan stok gudang, dan pengeluaran secara manual di buku atau kertas. Kondisi tersebut menghambat pemantauan stok, memperlambat pencarian barang/layanan, dan menyulitkan rekapitulasi keuangan. Peran data hadir untuk mengonsolidasikan catatan stok, transaksi, dan arus kas agar dapat dianalisis secara terukur sebagai dasar pengambilan keputusan operasional.
* **Bukti:**
  * Bagian **1. Permasalahan & Pertanyaan Bisnis** pada `data-science/README.md`.
  * Dokumen `[Asah 2026] Project Plan - A26-CS049` (Ringkasan Eksekutif & Cakupan Proyek).
* **Lokasi Folder & File:** `data-science/README.md`, `data-science/data-wrangling/`

### MQ-2: Merumuskan Pertanyaan Bisnis
* **Keterangan:** Dirumuskan **6 pertanyaan bisnis utama (P1–P6)** yang mencakup kontribusi pendapatan dan volume (`P1`), distribusi perputaran stok *fast-moving* vs *slow-moving* (`P2`), waktu puncak kunjungan berdasarkan jam dan hari (`P3`), tren arus kas bulanan (`P4`), pola pembelian gabungan/*bundling* (`P5`), serta risiko stok kritis/*stockout risk* (`P6`).
* **Bukti:** Daftar 6 pertanyaan bisnis pada bagian **1. Permasalahan & Pertanyaan Bisnis** di `data-science/README.md` dan pemetaan analisis `P1–P6` di folder `notebooks/`.
* **Lokasi Folder & File:** `data-science/README.md`, `data-science/data-wrangling/`

### MQ-3: Seluruh Tahapan Data Wrangling
* **Keterangan:** Dilakukan pengumpulan, pembersihan, penggabungan, dan ekstraksi fitur pada dataset simulasi periode **2024–2025**:
  * **Pembersihan:** Menghapus duplikasi nomor faktur, menyaring transaksi bernilai nol, serta membuang *outlier* di atas persentil ke-99 pada rincian item transaksi hingga menghasilkan **7.770 faktur transaksi valid** dan **26.882 baris rincian penjualan**.
  * **Penggabungan & Ekstraksi Fitur:** Menggabungkan tabel transaksi, detail item, katalog barang/jasa, dan riwayat servis menjadi `df_master_bengkel.csv`, serta menghitung margin laba kotor, rasio perputaran stok, agregasi jam sibuk, dan matriks ko-okurensi *bundling*.
* **Bukti:** Bagian **3. Data Wrangling & Validasi** pada `data-science/README.md` serta folder `data-wrangling/`, `data-sintetis/`, dan `data-clean/`.
* **Lokasi Folder & File:**
  * `data-science/data-wrangling/`
  * `data-science/data-sintetis/`
  * `data-science/data-clean/`
  * `data-science/data-wrangling/[Hands-on] Developing Capstone Projects by Maharani n Halena.ipynb`

### MQ-4: Mengolah dan Menganalisis Data
* **Keterangan:** Data diolah untuk menjawab seluruh pertanyaan bisnis operasional dan keuangan bengkel:
  * **Pendapatan & Volume (P1):** Kategori **Spare Part Umum** mencatat pendapatan tertinggi **Rp1.064.602.057** (**Rp1,06 miliar** / **22,96%**) dengan volume **19.462 unit**, diikuti **Jasa Bubut** (**15,14%**) dan **Oli** (**13,52%**). Total keseluruhan pada dashboard menampilkan pendapatan **Rp4.637.507.711**, estimasi laba kotor **Rp1.227.867.711** (**26,48%**), **7.770 nota**, **57.173 unit**, dan rata-rata transaksi **Rp596.848**.
  * **Perputaran Stok (P2):** *Fast-moving* didominasi oli mesin dan komponen *fast-wear* (seperti *Oli MPX 0.8*, *Oli SPX 1*, dan komponen rutin CVT), sedangkan *slow-moving* meliputi suku cadang yang lebih spesifik.
  * **Waktu Puncak Kunjungan (P3):** Kunjungan padat pada hari kerja (Senin–Jumat) dengan lonjakan pada pukul **12.00**, **15.00**, dan puncak di **18.00 WIB** (sementara Sabtu tercatat **756 nota** dan Minggu libur).
  * **Tren Arus Kas (P4):** Terdapat **6 bulan defisit kas** pada data uji akibat pembelian stok dalam jumlah besar sekaligus.
  * **Pola Bundling (P5):** Terlihat keterkaitan pembelian servis rutin motor matic dengan *Oli MPX 0.8 + kampas otomatis vario* serta *oli gearbox + slider*.
  * **Risiko Stok Kritis (P6):** Tercatat **205 dari 211 item** (**97,2%**) berada pada status stok kritis hingga minus karena skenario penjualan berjalan tanpa pencatatan *restock* yang memadai.
* **Bukti:** Bagian **2. Data & Keterbatasan** serta **4. Ringkasan Temuan Utama (Key Insights)** pada `data-science/README.md`, dan tampilan visualisasi pada dashboard Streamlit.
* **Lokasi Folder & File:** `data-science/data-wrangling/`, `data-science/streamlit/`, `data-science/modeling-testing/`

### MQ-5: Menyajikan Temuan dan Rekomendasi
* **Keterangan:** Temuan `P1–P6` dirangkum secara sistematis untuk membantu pemilik bengkel mengelola ketersediaan item *fast-moving* dan *bundling*, menyeimbangkan jadwal pengadaan stok agar arus kas bulanan lebih stabil, serta menyesuaikan kesiapan staf/montir pada jam puncak (`12.00`, `15.00`, `18.00 WIB`).
* **Bukti:** Bagian **4. Ringkasan Temuan Utama (Key Insights)** pada `data-science/README.md` dan tampilan insight/visualisasi pada dashboard Streamlit.
* **Lokasi Folder & File:** `data-science/README.md`, `data-science/streamlit/`

### MQ-6: Menyediakan Data / Hasil Analisis untuk Anggota Lain
* **Keterangan:** Menyediakan dataset bersih terstandar beserta dokumentasi definisi metrik, rumus KPI, dan alur integrasi untuk tim **Full-Stack (FS)** (kamus data, kesepakatan metrik, dan koneksi *read-only* ke PostgreSQL) serta tim **AI Engineer (AE)** (khususnya `barang_clean.csv` dan `pergerakan_stok_clean.csv` untuk pembentukan panel permintaan mingguan, *time-based split*, dan pemodelan prediksi *restock*).
* **Bukti:** Bagian **6. Kolaborasi dengan Tim FS & AE** dan **7. Struktur Folder & Dataset** pada `data-science/README.md`, serta dokumen `[Asah 2026] Project Plan - A26-CS049`.
* **Lokasi Folder & File:**
  * `data-science/data/` (`df_master_bengkel.csv`, `transaksi_clean.csv`, `transaksi_detail_clean.csv`, `barang_clean.csv`, `pergerakan_stok_clean.csv`, `pekerjaan_servis_clean.csv`, `pembelian_stok_clean.csv`, `pengeluaran_clean.csv`, `penggajian_montir_clean.csv`)
  * `data-science/data-clean/`

### MQ-7: Memeriksa Ketepatan Data dan Hasil Analisis
* **Keterangan:** Dilakukan pemeriksaan silang (*cross-check*) antara agregasi perhitungan di *notebook* Python dengan angka kartu KPI serta grafik pada dasbor Streamlit dan halaman analisis web untuk memastikan konsistensi angka sebelum integrasi. Selain itu, keterbatasan data sintetis (saldo stok simulasi tanpa *restock* memadai dan pola permintaan yang relatif seragam antarwaktu) didokumentasikan secara transparan.
* **Bukti:** Bagian **2. Data & Keterbatasan** dan **3. Data Wrangling & Validasi** pada `data-science/README.md` serta kesesuaian angka pada dashboard Streamlit.
* **Lokasi Folder & File:** `data-science/README.md`, `data-science/data-wrangling/`, `data-science/modeling-testing/`

---

## 2. Jawaban Side Quest (Data Science)

### SQ-1: Dashboard Interaktif
* **Keterangan:** Dibangun dashboard interaktif berbasis **Streamlit** dan **Plotly** yang menampilkan metrik operasional, persediaan, penjualan, dan arus kas bulanan Bengkel Terus Jaya Motor.
* **Bukti:** Bagian **5. Fitur Utama Dasbor Streamlit** pada `data-science/README.md` dan aplikasi aktif di [https://dashboard-bengkel-terus-jaya-motor.streamlit.app/](https://dashboard-bengkel-terus-jaya-motor.streamlit.app/).
* **Lokasi Folder & File:** `data-science/streamlit/`

### SQ-2: Indikator dan Filter Bisnis
* **Keterangan:** Menyediakan panel filter interaktif (rentang tanggal transaksi, kategori suku cadang/jasa, serta nama item spesifik), **6 KPI scorecards** (*Total Pendapatan*, *Estimasi Laba Kotor*, *Total Transaksi*, *Total Unit Terjual*, *Margin Laba*, *Rata-Rata Nilai Transaksi*), **7 visualisasi analitik**, serta tabel rincian profitabilitas per item.
* **Bukti:** Bagian **5. Fitur Utama Dasbor Streamlit** pada `data-science/README.md` dan kontrol/kartu KPI pada dashboard Streamlit.
* **Lokasi Folder & File:** `data-science/streamlit/`

### SQ-3: Pembaruan Data melalui Unggahan File / Koneksi Sumber Data
* **Keterangan:** Mendukung penggunaan dataset lokal/CSV maupun koneksi basis data PostgreSQL (mode baca/*read-only*) sesuai konfigurasi sumber data pada aplikasi dashboard dan kolaborasi dengan tim Full-Stack.
* **Bukti:** Bagian **6. Kolaborasi dengan Tim FS & AE**, **7. Struktur Folder & Dataset**, dan **8. Cara Menjalankan Secara Lokal** pada `data-science/README.md`.
* **Lokasi Folder & File:** `data-science/streamlit/`, `data-science/data/`

### SQ-4: Memprioritaskan Data Primer UMKM
* **Keterangan:** Penyusunan dataset dan karakteristik operasional merujuk pada katalog serta alur kerja Bengkel Terus Jaya Motor, dan dilengkapi data sintetis periode **2024–2025** untuk menutupi keterbatasan pencatatan historis lengkap pada tahap pengembangan.
* **Bukti:** Bagian **2. Data & Keterbatasan** pada `data-science/README.md` dan `[Asah 2026] Project Plan - A26-CS049`.
* **Lokasi Folder & File:** `data-science/data-sintetis/`, `data-science/data-clean/`

### SQ-5: Integrasi Dashboard ke Aplikasi Web
* **Keterangan:** Hasil analisis, kesepakatan definisi metrik/KPI, dan skema koneksi/integrasi disiapkan untuk dihubungkan dengan aplikasi web dan halaman analisis bersama tim Full-Stack.
* **Bukti:** Bagian **3. Data Wrangling & Validasi** dan **6. Kolaborasi dengan Tim FS & AE** pada `data-science/README.md`.
* **Lokasi Folder & File:** `data-science/streamlit/`

### SQ-6: Kebutuhan dan Format Data Bersama Gen AI
* **Keterangan:** Dataset bersih berformat CSV (`barang_clean.csv`, `pergerakan_stok_clean.csv`, serta tabel pendukung lainnya) disiapkan dan diselaraskan strukturnya untuk kebutuhan pemodelan dan analisis lanjutan bersama tim AI Engineer.
* **Bukti:** Bagian **6. Kolaborasi dengan Tim FS & AE** dan **7. Struktur Folder & Dataset** pada `data-science/README.md`.
* **Lokasi Folder & File:** `data-science/data/`, `data-science/data-clean/`

### SQ-7: Pelabelan, Transformasi, dan Feature Engineering
* **Keterangan:** Dilakukan transformasi dan rekayasa fitur seperti perhitungan margin laba kotor, rasio perputaran stok, agregasi waktu/jam sibuk, matriks ko-okurensi *bundling*, serta pembentukan panel permintaan mingguan untuk kebutuhan pemodelan.
* **Bukti:** Bagian **3. Data Wrangling & Validasi** dan **6. Kolaborasi dengan Tim FS & AE** pada `data-science/README.md`.
* **Lokasi Folder & File:** `data-science/data-wrangling/`, `data-science/data-wrangling/`, `data-science/modeling-testing/`

### SQ-8: Data Dictionary
* **Keterangan:** Struktur tabel, kolom, serta definisi metrik/variabel disusun dan disepakati bersama tim Full-Stack dan AI Engineer sebagai acuan pembacaan data dan dashboard.
* **Bukti:** Bagian **6. Kolaborasi dengan Tim FS & AE** dan **7. Struktur Folder & Dataset** pada `data-science/README.md`.
* **Lokasi Folder & File:** `data-science/data/`, `data-science/data-clean/`

### SQ-9: Pembagian Training dan Testing
* **Keterangan:** Pembagian data berbasis waktu (*time-based split*) diterapkan pada tahap persiapan pemodelan untuk menjaga urutan kronologis data transaksi/permintaan dan mencegah kebocoran data (*data leakage*).
* **Bukti:** Bagian **6. Kolaborasi dengan Tim FS & AE** pada `data-science/README.md` dan folder `modeling-testing/`.
* **Lokasi Folder & File:** `data-science/modeling-testing/`, `data-science/data-wrangling/`

### SQ-10: Model Prediksi
* **Keterangan:** Eksperimen dan pengujian pemodelan (termasuk kebutuhan prediksi permintaan/risiko *restock*) disiapkan pada alur pemodelan dan pengujian berdasarkan dataset bersih yang tersedia.
* **Bukti:** Folder `modeling-testing/` pada direktori `data-science` dan bagian **6. Kolaborasi dengan Tim FS & AE** pada `data-science/README.md`.
* **Lokasi Folder & File:** `data-science/modeling-testing/`, `data-science/data-wrangling/`

### SQ-11: Evaluasi Pengaruh Feature Engineering
* **Keterangan:** Fitur turunan (seperti margin laba, perputaran stok, pola waktu, dan fitur panel/permintaan) dievaluasi perannya dalam memperjelas pola analitik dan kebutuhan model.
* **Bukti:** Bagian **3. Data Wrangling & Validasi** dan **6. Kolaborasi dengan Tim FS & AE** pada `data-science/README.md`.
* **Lokasi Folder & File:** `data-science/data-wrangling/`, `data-science/modeling-testing/`

### SQ-12: Pengujian pada Data yang Tidak Digunakan Training
* **Keterangan:** Pengujian dilakukan pada data/skenario di luar set pelatihan untuk memeriksa konsistensi hasil dan metrik sebelum tahap integrasi lebih lanjut.
* **Bukti:** Folder `modeling-testing/` pada direktori `data-science` dan bagian **3. Data Wrangling & Validasi** pada `data-science/README.md`.
* **Lokasi Folder & File:** `data-science/modeling-testing/`

### SQ-13: Integrasi Hasil Prediksi ke Aplikasi Web
* **Keterangan:** Hasil analisis dan keluaran pemodelan diarahkan agar dapat dimanfaatkan pada fitur/halaman yang relevan sesuai kesepakatan integrasi antar-tim (FS, DS, dan AE).
* **Bukti:** Bagian **6. Kolaborasi dengan Tim FS & AE** pada `data-science/README.md` dan `[Asah 2026] Project Plan - A26-CS049`.
* **Lokasi Folder & File:** `data-science/modeling-testing/`, `data-science/streamlit/`

---

## 3. Referensi Folder & File Utama di `data-science/`

| Folder / File | Peran dalam Proyek |
| :--- | :--- |
| `data-science/README.md` | Dokumentasi utama modul Data Science, temuan P1–P6, daftar 9 dataset, dan panduan lokal |
| `data-science/data-sintetis/` | Dataset simulasi/sintetis periode 2024–2025 |
| `data-science/data-wrangling/` | Tahapan pembersihan, penggabungan, dan transformasi data |
| `data-science/data-clean/` | Dataset hasil pembersihan dan validasi |
| `data-science/data/` | Kumpulan dataset bersih (`.csv`) untuk mode lokal/demo (`df_master_bengkel.csv`, `transaksi_clean.csv`, `transaksi_detail_clean.csv`, `barang_clean.csv`, `pergerakan_stok_clean.csv`, `pekerjaan_servis_clean.csv`, `pembelian_stok_clean.csv`, `pengeluaran_clean.csv`, `penggajian_montir_clean.csv`) |
| `data-science/data-wrangling/` | Notebook eksplorasi, *data wrangling*, dan analisis pertanyaan bisnis P1–P6 |
| `data-science/modeling-testing/` | Eksperimen pemodelan dan pengujian |
| `data-science/streamlit/` | Aplikasi dasbor interaktif berbasis Streamlit & Plotly |
```
