# 📊 Data Science — Dasbor Kinerja Bengkel Terus Jaya Motor

Modul Data Science untuk proyek **Abanxku Capstone Asah 2026** yang menyajikan dasbor interaktif analitik operasional, keuangan, dan inventaris menggunakan **Streamlit** dan **Plotly**.

## 🚀 Fitur Utama Dasbor

1. **Panel Filter Interaktif:** Penyaringan data dinamis berdasarkan rentang tanggal transaksi, kategori suku cadang/jasa, serta nama item spesifik.
2. **6 KPI Scorecards Utama:** Ringkasan metrik *Total Pendapatan*, *Estimasi Laba Kotor*, *Total Transaksi*, *Total Unit Terjual*, *Margin Laba*, dan *Rata-Rata Transaksi*.
3. **Visualisasi Analitik Komprehensif:**
   - **Pendapatan per Kategori:** Kontribusi omzet kelompok suku cadang dan layanan servis.
   - **10 Barang & Layanan Terlaris:** Peringkat produk dan jasa berdasarkan kuantitas terjual.
   - **Proporsi Status Persediaan Gudang:** Pemantauan rasio stok aman vs. stok kritis (*reorder point*).
   - **Distribusi Transaksi Harian:** Pola kunjungan pelanggan per hari operasional (Senin–Sabtu).
   - **Arus Kas Bulanan:** Perbandingan tren pemasukan penjualan terhadap total pengeluaran (pembelian stok, operasional, dan gaji montir).
   - **Pola Jam Sibuk (*Peak Hours*):** Identifikasi jam puncak kunjungan pelanggan (WIB).
   - **Matriks Bundling (*Heatmap*):** Analisis keterkaitan pembelian dua item/jasa yang sering muncul dalam satu nota transaksi.
4. **Tabel Rincian Profitabilitas:** Rekapitulasi mendetail per item beserta jumlah transaksi, unit terjual, pendapatan kotor, dan estimasi laba kotor.

## 📁 Struktur Dataset

Pastikan seluruh file dataset bersih (`.csv`) berada dalam direktori yang sama dengan `app.py`:

- `df_master_bengkel.csv` — Data gabungan utama transaksi dan item (separator `;`).
- `transaksi_clean.csv` — Data header transaksi dan waktu pencatatan.
- `transaksi_detail_clean.csv` — Rincian item per transaksi.
- `barang_clean.csv` — Master data barang, stok awal, dan stok minimum.
- `pergerakan_stok_clean.csv` — Riwayat arus masuk dan keluar stok gudang.
- `pekerjaan_servis_clean.csv` — Master data layanan jasa servis.
- `pembelian_stok_clean.csv` — Data pengeluaran untuk restock barang.
- `pengeluaran_clean.csv` — Data pengeluaran operasional bengkel.
- `penggajian_montir_clean.csv` — Data pembayaran gaji montir.

## 🛠️ Cara Menjalankan Secara Lokal

1. **Clone repositori** ke komputer lokal:
   ```bash
   git clone [https://github.com/Farhan-Nawwafal/abanxku-capstone-asah-2026.git](https://github.com/Farhan-Nawwafal/abanxku-capstone-asah-2026.git)
   ```

2. **Masuk ke direktori `data-science`:**
   ```bash
   cd abanxku-capstone-asah-2026/data-science
   ```

3. **Buat dan aktifkan virtual environment (opsional, disarankan):**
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
