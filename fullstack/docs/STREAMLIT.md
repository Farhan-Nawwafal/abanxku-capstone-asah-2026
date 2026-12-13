# Dashboard operasional Streamlit

Dashboard tim tersedia di [Streamlit Community Cloud](https://dashboard-bengkel-terus-jaya-motor.streamlit.app/). Halaman Analisis membuka alamat tersebut dengan `embed=true`. Kode dashboard yang membaca transaksi PostgreSQL ada di `streamlit/app.py`. Pengelola aplikasi Cloud memilih repository, branch dan file tersebut pada pengaturan deployment. Pembaruan repository web saja tidak mengubah deployment Streamlit yang dikelola secara terpisah.

## Koneksi dan akses

1. Terapkan migrasi dengan `npm run db:migrate`. Schema `workshop_reporting` menyediakan view nota lunas per jam, barang per hari, pasangan dalam nota, pengeluaran, status stok, dan persediaan per SKU aktif. Penjualan menggunakan WIB, diskon proporsional per baris dan HPP saat nota dibuat.
2. Administrator PostgreSQL menjalankan `scripts/database-reporting-role.sql` pada database yang sama dengan Next.js. Buat login khusus menggunakan perintah di bawah melalui psql. Password dimasukkan melalui prompt.

   ```sql
   CREATE ROLE streamlit_reader LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS;
   GRANT yonk_reporting TO streamlit_reader;
   ALTER ROLE streamlit_reader SET statement_timeout = '15s';
   \password streamlit_reader
   ```

3. Sediakan jalur jaringan privat atau endpoint PostgreSQL terkelola dengan pembatasan koneksi dan TLS. Aplikasi Cloud memerlukan akses ke endpoint tersebut. Pada VPS, penempatan Streamlit dalam jaringan privat database menghindari publikasi port PostgreSQL.
4. Daftarkan redirect URI aplikasi Streamlit dengan penyedia Google OpenID Connect. Simpan pengaturan berikut di Secrets milik aplikasi Streamlit. Untuk pengembangan, gunakan `.streamlit/secrets.toml` pada direktori tempat Streamlit dijalankan.

   ```toml
   [connections.workshop]
   url = "postgresql+psycopg2://streamlit_reader:PASSWORD_TERPERSEN@HOST:5432/yonk_jaya?sslmode=verify-full"

   [auth]
   redirect_uri = "https://dashboard-bengkel-terus-jaya-motor.streamlit.app/oauth2callback"
   cookie_secret = "RAHASIA_ACAK_KHUSUS_STREAMLIT"
   client_id = "CLIENT_ID_GOOGLE"
   client_secret = "CLIENT_SECRET_GOOGLE"
   server_metadata_url = "https://accounts.google.com/.well-known/openid-configuration"
   ```

   Sesuaikan sertifikat CA dengan penyedia PostgreSQL. Setiap refresh memeriksa alamat Google terverifikasi terhadap akun Pemilik aktif. Cookie Next.js tetap berada pada origin aplikasi bengkel.

5. Dari root repository, jalankan `python -m pip install -r streamlit/requirements.txt` dan `python -m streamlit run streamlit/app.py`. Untuk Cloud, arahkan entry point ke file itu dan simpan Secrets melalui konsol deployment.

## Verifikasi bersama tim DS

Pilih **Persediaan saat ini** di Streamlit, lalu simpan barang baru dari halaman Stok YONK JAYA pada basis data uji. Saat laporan terbuka, Streamlit membaca ulang SKU aktif setiap dua detik. Cocokkan SKU, jumlah, harga beli, harga jual, dan nilai stok (jumlah × harga beli). Barang dengan stok awal nol juga tampil. Harga dan stok dapat diperiksa sebelum ada nota penjualan.

Pilih periode yang mencakup hari ini di kedua dashboard. Lunasi satu nota di database demonstrasi. Halaman Next.js mengambil ulang enam KPI setelah menerima perubahan. Streamlit membaca snapshot PostgreSQL baru setiap 15 detik selama dashboard aktif. Cocokkan jumlah nota, unit, pendapatan, laba kotor, margin, dan rata-rata per nota. Rentang tanggal dan sumber data harus sama. Pengujian dengan akun montir dan akun yang dinonaktifkan harus berhenti pada pemberitahuan akses.

## Aplikasi yang dikelola tim Data Science

Repo sumber tim adalah [Maharani87/dashboard-bengkel](https://github.com/Maharani87/dashboard-bengkel/tree/fe82c9c433c3e5592a75fcafc5a586c3fbc1d548). Ekspor awal tim menggunakan `app.py` dan membaca CSV melalui `pd.read_csv`. Untuk mempertahankan nama berkas pada deployment tersebut, salin `streamlit/app.py` dan `streamlit/requirements.txt` ke akar repositori dasbor tim. Paket serah terima berisi kedua berkas dan panduan ini. Simpan CSV historis pada arsip internal. Publikasikan perubahan melalui akun pengelola aplikasi Streamlit.

Gunakan akun pelaporan PostgreSQL dan konfigurasi OIDC yang dijelaskan di atas. Sesudah masuk sebagai pemilik, buka periode hari ini, lunasi satu nota uji pada lingkungan pengujian dan bandingkan jumlah nota serta pendapatan sesudah satu siklus pembaruan (15 detik). Pembatalan draf tidak menambah penjualan. Peramban pengguna hanya mengakses aplikasi melalui HTTPS.

Untuk mengunduh paket dari GitHub, memasang kode pada repositori DS, mengisi Secrets dan membuktikan hasil satu pembayaran, ikuti [panduan pemasangan tim DS](SERAH-TERIMA-STREAMLIT.md).
