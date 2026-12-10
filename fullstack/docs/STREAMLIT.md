# Dashboard operasional Streamlit

Dashboard tim tersedia di [Streamlit Community Cloud](https://dashboard-bengkel-terus-jaya.streamlit.app/). Halaman Analisis membuka alamat tersebut dengan `embed=true`. Kode dashboard yang membaca transaksi PostgreSQL ada di `streamlit/dashboard.py`. Pengelola aplikasi Cloud memilih repository, branch dan file tersebut pada pengaturan deployment. Pembaruan repository web saja tidak mengubah deployment Streamlit yang dikelola secara terpisah.

## Koneksi dan akses

1. Terapkan migrasi dengan `npm run db:migrate`. Schema `workshop_reporting` menyediakan view nota lunas per jam, barang per hari, pasangan dalam nota, pengeluaran dan status stok. Penjualan menggunakan WIB, diskon proporsional per baris dan HPP saat nota dibuat.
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
   redirect_uri = "https://dashboard-bengkel-terus-jaya.streamlit.app/oauth2callback"
   cookie_secret = "RAHASIA_ACAK_KHUSUS_STREAMLIT"
   client_id = "CLIENT_ID_GOOGLE"
   client_secret = "CLIENT_SECRET_GOOGLE"
   server_metadata_url = "https://accounts.google.com/.well-known/openid-configuration"
   ```

   Sesuaikan sertifikat CA dengan penyedia PostgreSQL. Setiap refresh memeriksa alamat Google terverifikasi terhadap akun Pemilik atau Kasir aktif. Cookie Next.js tetap berada pada origin aplikasi bengkel.

5. Dari root repository, jalankan `python -m pip install -r streamlit/requirements.txt` dan `python -m streamlit run streamlit/dashboard.py`. Untuk Cloud, arahkan entry point ke file itu dan simpan Secrets melalui konsol deployment.

## Verifikasi bersama tim DS

Pilih periode yang mencakup hari ini di kedua dashboard. Lunasi satu nota di database demonstrasi. Halaman Next.js mengambil ulang enam KPI setelah menerima perubahan. Streamlit membaca snapshot PostgreSQL baru setiap 15 detik selama dashboard aktif. Cocokkan jumlah nota, unit, pendapatan, laba kotor, margin, dan rata-rata per nota. Rentang tanggal dan sumber data harus sama. Pengujian dengan akun montir dan akun yang dinonaktifkan harus berhenti pada pemberitahuan akses.
