# 📊 Data Science — Bengkel Terus Jaya Motor

Tim **A26-CS049** · Asah 2026 Capstone · jalur **Data Science** (Sela Nandarayu Maharani, Halena Rasendriya Burhani)

Modul Data Science untuk proyek **YONK JAYA (AbanXku Capstone Asah 2026)** yang mencakup pengolahan data (*data wrangling*), analisis kinerja operasional dan keuangan, penyediaan dataset bersih untuk tim Full-Stack dan AI Engineer, serta dasbor interaktif menggunakan **Streamlit** dan **Plotly**.

## Daftar Isi
1. [Permasalahan & Pertanyaan Bisnis](#1-permasalahan--pertanyaan-bisnis) · 2. [Data & Keterbatasan](#2-data--keterbatasan) · 3. [Data Wrangling & Validasi](#3-data-wrangling--validasi) · 4. [Ringkasan Temuan Utama (Key Insights)](#4-ringkasan-temuan-utama-key-insights) · 5. [Fitur Utama Dasbor Streamlit](#5-fitur-utama-dasbor-streamlit) · 6. [Kolaborasi dengan Tim FS & AE](#6-kolaborasi-dengan-tim-fs--ae) · 7. [Struktur Folder & Dataset](#7-struktur-folder--dataset) · 8. [Cara Menjalankan Secara Lokal](#8-cara-menjalankan-secara-lokal)

---

## 1. Permasalahan & Pertanyaan Bisnis
Bengkel Terus Jaya Motor sebelumnya mencatat transaksi penjualan, jasa servis, pergerakan stok gudang, dan pengeluaran secara manual di buku atau kertas. Tim Data Science berperan mengolah data operasional bengkel untuk menjawab **6 pertanyaan bisnis utama**:

1. **Kontribusi Pendapatan & Volume:** Sparepart dan kategori jasa servis apa yang memberikan kontribusi pendapatan serta volume penjualan tertinggi?
2. **Perputaran Stok:** Bagaimana distribusi perputaran stok barang di gudang (mana saja item *fast-moving* dan *slow-moving*)?
3. **Waktu Puncak Kunjungan (*Peak Hours*):** Kapan waktu puncak (jam dan hari tersibuk) transaksi servis dan penjualan sparepart berlangsung?
4. **Tren Arus Kas:** Bagaimana tren arus kas (pemasukan vs pengeluaran operasional serta ongkos montir) dari waktu ke waktu?
5. **Pola Pembelian Gabungan (*Bundling*):** Apakah terdapat pola pembelian gabungan antara jasa servis tertentu dengan sparepart spesifik?
6. **Risiko Stok Kritis (*Stockout Risk*):** Barang apa saja yang paling sering mengalami status stok kritis dan memerlukan pemesanan ulang segera?

---

## 2. Data & Keterbatasan
Seluruh dataset yang digunakan merupakan **data sintetis** periode **2024–2025** yang disusun berdasarkan referensi katalog dan karakteristik operasional Bengkel Terus Jaya Motor.

* **Label & Sifat Data:** Seluruh catatan transaksi, mutasi stok, dan pengeluaran bersifat simulasi (*dummy/sintetis*) untuk kebutuhan analisis, pengembangan aplikasi, dan pemodelan; bukan pembukuan transaksi pelanggan nyata.
* **Keterbatasan Saldo Stok:** Pada data simulasi ini tercatat **205 dari 211 item** berada pada status stok kritis hingga minus karena skenario penjualan berjalan tanpa pencatatan pemasukan barang (*restock*) yang memadai.
* **Keterbatasan Pola Musiman:** Distribusi permintaan pada data sintetis cenderung seragam antarwaktu sehingga belum mencerminkan lonjakan musiman riil bengkel (seperti musim hujan atau hari raya).

---

## 3. Data Wrangling & Validasi
Tahapan pengolahan data didokumentasikan pada *notebook* analisis (`notebooks/[Hands-on] Developing Capstone Projects by Maharani n Halena.ipynb`):

* **Pembersihan Data:** Menghapus duplikasi nomor faktur, menyaring transaksi bernilai nol, serta membuang nilai ekstrem (*outlier*) di atas persentil ke-99 pada rincian item transaksi hingga diperoleh **7.770 faktur transaksi valid** dan **26.882 baris rincian penjualan**.
* **Penggabungan & Ekstraksi Fitur:** Mengintegrasikan tabel transaksi, detail item, katalog barang/jasa, dan riwayat servis menjadi `df_master_bengkel.csv`, disertai perhitungan margin laba kotor, rasio perputaran stok, agregasi jam sibuk, dan matriks ko-okurensi pasangan item (*bundling*).
* **Validasi Angka:** Dilakukan pengecekan silang (*cross-check*) antara hasil agregasi di *notebook* Python dengan tampilan kartu KPI serta grafik pada dasbor Streamlit dan halaman Analisis web untuk memastikan konsistensi perhitungan.

---

## 4. Ringkasan Temuan Utama (Key Insights)
* **P1 — Pendapatan & Volume Tertinggi:** Kategori *Spare Part Umum* menyumbang pendapatan terbesar senilai **Rp1,06 miliar (22,96%)** dengan volume keluar tertinggi (**19.462 unit**), diikuti *Jasa Bubut* (15,14%) dan *Oli* (13,52%).
* **P2 — Perputaran Stok:** Kelompok *fast-moving* didominasi oleh oli mesin dan komponen *fast-wear* (seperti Oli MPX 0.8, Oli SPX 1, dan komponen rutin CVT), sementara kelompok *slow-moving* mencakup suku cadang spesifik.
* **P3 — Waktu Puncak Kunjungan:** Aktivitas bengkel padat sepanjang hari kerja (Senin–Jumat) dengan lonjakan kunjungan pada pukul **12.00**, **15.00**, dan mencapai puncaknya pada pukul **18.00 WIB**.
* **P4 — Tren Arus Kas:** Rekapitulasi arus kas bulanan menunjukkan adanya **6 bulan defisit kas** pada data uji akibat pola belanja stok dalam jumlah besar sekaligus.
* **P5 — Pola Pembelian Gabungan (*Bundling*):** Ditemukan keterkaitan kuat antara servis rutin motor matic dengan pembelian bersamaan *Oli MPX 0.8 + kampas otomatis vario*, serta *oli gearbox + slider*.
* **P6 — Risiko Stok Kritis:** Audit sisa stok terhadap laju penjualan simulasi menunjukkan **205 dari 211 item** berstatus stok kritis hingga minus.

---

## 5. Fitur Utama Dasbor Streamlit
Dasbor interaktif dibangun menggunakan **Streamlit** dan **Plotly** dengan fitur utama sebagai berikut:

1. **Panel Filter Interaktif:** Penyaringan data dinamis berdasarkan rentang tanggal transaksi, kategori suku cadang/jasa, serta nama item spesifik.
2. **6 KPI Scorecards Utama:** Ringkasan metrik *Total Pendapatan*, *Estimasi Laba Kotor*, *Total Transaksi*, *Total Unit Terjual*, *Margin Laba*, dan *Rata-Rata Nilai Transaksi*.
3. **7 Visualisasi Analitik Komprehensif:**
   - **Pendapatan per Kategori:** Kontribusi omzet kelompok suku cadang dan layanan servis.
   - **10 Barang & Layanan Terlaris:** Peringkat produk dan jasa berdasarkan kuantitas terjual.
   - **Proporsi Status Persediaan Gudang:** Pemantauan rasio stok aman vs. stok kritis (*reorder point*).
   - **Distribusi Transaksi Harian:** Pola kunjungan pelanggan per hari operasional.
   - **Arus Kas Bulanan:** Perbandingan tren pemasukan penjualan terhadap total pengeluaran (pembelian stok, operasional, dan gaji montir).
   - **Pola Jam Sibuk (*Peak Hours*):** Identifikasi jam puncak kunjungan pelanggan (WIB).
   - **Matriks Bundling (*Heatmap*):** Analisis keterkaitan pembelian dua item/jasa yang sering muncul dalam satu nota transaksi.
4. **Tabel Rincian Profitabilitas:** Rekapitulasi mendetail per item beserta jumlah transaksi, unit terjual, pendapatan kotor, dan estimasi laba kotor.

---

## 6. Kolaborasi dengan Tim FS & AE
* **Integrasi Aplikasi Web (Tim Full-Stack):** Menyepakati definisi metrik, rumus KPI, kamus data (`docs/KAMUS-DATA.md`), serta skema koneksi baca (*read-only*) dari dasbor Streamlit ke basis data PostgreSQL aplikasi web (`docs/SERAH-TERIMA-STREAMLIT.md`).
* **Dukungan Data Pemodelan (Tim AI Engineer):** Menyediakan 9 dataset bersih terstandar (khususnya `barang_clean.csv` dan `pergerakan_stok_clean.csv`) sebagai input pembentukan panel permintaan mingguan, pembagian data berbasis waktu (*time-based split*), evaluasi ketidakseimbangan kelas, serta pemodelan prediksi kebutuhan restok (`notebooks/01_preprocessing_dan_modeling.ipynb` dan `src/sidequests.py`).

---

## 7. Struktur Folder & Dataset

```text
data-science/
├── README.md                  # Dokumentasi utama Data Science
├── app.py                     # Kode utama aplikasi dasbor Streamlit
├── requirements.txt           # Daftar dependensi Python
├── notebooks/                 # Notebook eksplorasi, wrangling, dan analisis P1–P6
└── data/                      # Dataset bersih (.csv) untuk mode lokal/demo
```

**Daftar 9 Dataset Bersih (`.csv`):**
Pastikan file dataset bersih berada pada direktori yang sesuai dengan konfigurasi `app.py` (untuk mode baca file lokal) atau terhubung ke basis data PostgreSQL (untuk mode integrasi):

- `df_master_bengkel.csv` — Data gabungan utama transaksi, item, katalog, dan servis (separator `;`).
- `transaksi_clean.csv` — Data faktur induk transaksi dan waktu pencatatan (7.770 baris valid).
- `transaksi_detail_clean.csv` — Rincian item per transaksi (26.882 baris valid).
- `barang_clean.csv` — Master data katalog barang dan jasa (211 item, stok awal, dan stok minimum).
- `pergerakan_stok_clean.csv` — Riwayat arus masuk dan keluar stok gudang (28.223 baris).
- `pekerjaan_servis_clean.csv` — Riwayat layanan jasa servis montir.
- `pembelian_stok_clean.csv` — Data pengeluaran pengadaan/restock barang ke pemasok.
- `pengeluaran_clean.csv` — Data pengeluaran operasional rutin bengkel.
- `penggajian_montir_clean.csv` — Data pembayaran upah/gaji montir.

---

## 8. Cara Menjalankan Secara Lokal

1. **Clone repositori** ke komputer lokal:
   ```bash
   git clone https://github.com/Farhan-Nawwafal/abanxku-capstone-asah-2026.git
   ```

2. **Masuk ke direktori `data-science`:**
   ```bash
   cd abanxku-capstone-asah-2026/data-science
   ```

3. **Buat dan aktifkan virtual environment (disarankan):**
   - **Windows (CMD/PowerShell):**
     ```bash
     python -m venv venv
     venv\Scripts\activate
     ```
   - **macOS / Linux:**
     ```bash
     python3 -m venv venv
     source venv/bin/activate
     ```

4. **Instal seluruh dependensi yang dibutuhkan:**
   ```bash
   pip install -r requirements.txt
   ```

5. **Jalankan aplikasi dasbor Streamlit:**
   ```bash
   streamlit run app.py
   ```
   Setelah dijalankan, aplikasi akan otomatis terbuka di browser pada alamat `http://localhost:8501`.
