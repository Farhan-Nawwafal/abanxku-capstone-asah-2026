# Menjalankan dasbor Streamlit tim Capstone

Masuk sebagai **Pemilik** di [Analisis YONK JAYA](https://yonk-jaya.vercel.app/analisis). Pilih laporan, lalu klik **Dasbor Streamlit**. Laporan tim muncul di jendela di atas halaman Analisis (modal). Anda tetap di halaman yang sama.

- Untuk nota lunas, pilih **Kinerja bengkel → Operasional aplikasi** dan tentukan periode. [Kinerja penjualan](https://dashboard-yonk-jaya-terus.streamlit.app/?laporan=Kinerja+penjualan)
- Untuk stok, pilih **Rekomendasi stok**. [Persediaan saat ini](https://dashboard-yonk-jaya-terus.streamlit.app/?laporan=Persediaan+saat+ini)
- Untuk demo, pilih **Kinerja bengkel → Arsip penjualan · 2024–2025**. [Arsip penjualan](https://dashboard-yonk-jaya-terus.streamlit.app/?laporan=Arsip+penjualan)

Jika tanggal operasional beririsan dengan arsip, klik **Lihat arsip penjualan** untuk menampilkan periode yang tersedia. Data sintetis tetap terpisah dari buku kas. Saat modal ditutup, Analisis mengikuti tanggal, kategori, dan status pada laporan arsip atau tanggal pada laporan operasional. Pemilihan satu barang, laporan gabungan, dan persediaan hanya berlaku di Streamlit. Perubahan di tab terpisah tidak memengaruhi Analisis.

Di dalam modal, laporan operasional memakai sesi Pemilik yang aktif di YONK JAYA. Jika laporan belum muncul, klik ikon panah melingkar **Muat ulang dasbor**. Untuk layar yang lebih luas, klik **Buka di tab baru**. Hanya saat membuka Streamlit secara terpisah, Anda mungkin perlu mengeklik **Masuk dengan Google** dan memilih email Pemilik. [Autentikasi Streamlit](https://docs.streamlit.io/develop/api-reference/user/st.login)

Dasbor Bengkel Terus Jaya Motor mengambil susunan laporan dari aplikasi tim Data Science (DS) di repositori grup. Paket integrasi Full Stack (FS) menyediakan pembacaan PostgreSQL, pemeriksaan akses Pemilik, dan daftar persediaan per SKU. Tampilan awal menggunakan mode terang YONK JAYA. [Acuan aplikasi DS](https://github.com/Farhan-Nawwafal/abanxku-capstone-asah-2026/blob/094451afab034061326f82cb851bb6c9111db8a3/data-science/streamlit/app.py)

## 1. Buka dasbor di komputer

Buka terminal di direktori yang memuat aplikasi. Pilih satu baris sesuai sumber yang digunakan.

| Sumber | Direktori kerja | Perintah setelah dependensi terpasang |
| --- | --- | --- |
| Repositori pribadi | Akar proyek | `python -m streamlit run streamlit/app.py --server.address 127.0.0.1` |
| Repositori grup | `fullstack/` | `python -m streamlit run streamlit/app.py --server.address 127.0.0.1` |
| ZIP dasbor yang sudah diekstrak | Folder yang memuat `app.py` | `python -m streamlit run app.py --server.address 127.0.0.1` |

Gunakan Python 3.12 untuk mengikuti lingkungan demonstrasi. Sebelum menjalankan perintah di atas, buat lingkungan virtual dengan `python -m venv .venv` dan aktifkan. Di Windows PowerShell gunakan `.\.venv\Scripts\Activate.ps1`. Jalankan `python -m pip install -r streamlit/requirements.txt` pada repositori, atau `python -m pip install -r requirements.txt` pada ZIP. Kemudian buka [dasbor lokal](http://127.0.0.1:8501/).

Pengunjung bisa langsung memeriksa arsip sintetis dengan memilih semua kategori dan seluruh periode 2024 sampai 2025. Hasil acuannya **7.770 nota**, **57.174 unit**, **pendapatan Rp4.637.507.712**, dan **laba kotor Rp1.227.867.712**. Di CSV master grup sebelumnya, satu rincian *discpad* senilai Rp1 terlewat. Arsip dasbor ini memakai rincian yang sudah dicocokkan dengan total nota. [Definisi dan rekonsiliasi data](https://github.com/alzakki624-afk/yonk-jaya/blob/main/docs/DATA.md)

Buka panel samping dan pilih **Tema dasbor**. **Terang** memakai latar cerah, **Gelap** memakai latar gelap, dan **Ikuti sistem** menyesuaikan dengan perangkat. Pilihan ini juga tersedia saat dasbor dibuka dari halaman Analisis.

## 2. Kelola dasbor Cloud atau terbitkan salinan

1. Untuk mengelola aplikasi tim, masuk ke ruang kerja Streamlit Community Cloud dan pilih dasbor yang sudah terbit. Untuk membuat salinan di lingkungan lain, gunakan akun dengan hak admin pada repo sumber, klik **Create app**, lalu **Yup, I have an app**. [Ruang kerja Streamlit](https://share.streamlit.io/) · [Izin GitHub untuk deployment](https://docs.streamlit.io/deploy/streamlit-community-cloud/get-started/connect-your-github-account)
2. **Untuk memakai tema terang bawaan di Cloud**, pilih `alzakki624-afk/yonk-jaya`, cabang `main`, dan berkas `streamlit/app.py`. Repo ini menempatkan konfigurasi tema di `.streamlit/config.toml` pada akar repositori. Kode yang sama tersedia di `Farhan-Nawwafal/abanxku-capstone-asah-2026`, cabang `master`, pada `fullstack/streamlit/app.py`. Saat menjalankan dari salinan grup, gunakan direktori kerja `fullstack/`. Community Cloud membaca konfigurasi tema dari **akar repo yang dideploy**, sehingga file tema di dalam `fullstack/` sendiri tidak mengatur tema bawaan seluruh monorepo. [Struktur berkas Streamlit Cloud](https://docs.streamlit.io/deploy/streamlit-community-cloud/deploy-your-app/file-organization)
3. Pilih nama aplikasi baru yang tersedia. Pada **Advanced settings**, pilih Python 3.12, lalu klik **Deploy**. Arsip historis dapat dibuka tanpa kredensial. Untuk membuka laporan operasional, lanjutkan ke bagian berikut.
4. **Alamat resmi tim sudah sesuai.** Untuk salinan mandiri, isi `NEXT_PUBLIC_STREAMLIT_ORIGIN` di **Vercel → Settings → Environment Variables** dengan alamat dasar HTTPS Streamlit, lalu klik **Redeploy**. Di lingkungan server Streamlit, isi `YONK_REPORT_ORIGIN` dengan alamat dasar web tepercaya (bawaan `https://yonk-jaya.vercel.app`), lalu mulai ulang Streamlit. Gunakan alamat tanpa nama halaman, misalnya tanpa `/analisis`. Untuk latihan lokal, gunakan `http://127.0.0.1:8501` pada variabel pertama sebelum `npm run dev` dan `http://127.0.0.1:3000` pada variabel kedua sebelum menjalankan Streamlit. Jika **Pengaturan → Alamat dasbor Streamlit** mengarah ke situs di luar alamat dasar yang diizinkan web, modal hanya menawarkan **Buka di tab baru**.
5. Tim yang bekerja dari GitHub dapat langsung memperbarui aplikasi melalui cabang yang dipilih. ZIP dasbor diperlukan jika tim ingin menjalankan atau memindahkan salinan terpisah. Dari akar proyek buat paket dengan `npm run package -- --streamlit-only`. Paket tersedia di `artifacts/dashboard-bengkel-integrasi.zip`.

Repositori `alzakki624-afk/yonk-jaya` bersifat publik. Pengelola mengatur visibilitas aplikasi di **Settings → Sharing**. Penyematan di dalam panel Analisis memakai aplikasi Cloud publik. Untuk salinan privat, undang penilai melalui **Share → Invite** dan bagikan URL untuk dibuka di tab tersendiri. [Berbagi aplikasi](https://docs.streamlit.io/deploy/streamlit-community-cloud/share-your-app) · [Penyematan aplikasi](https://docs.streamlit.io/deploy/streamlit-community-cloud/share-your-app/embed-your-app)

## 3. Aktifkan laporan operasional untuk Pemilik

Di modal, Streamlit membuat tantangan acak untuk setiap sesi. Web memeriksa sesi Pemilik dan menerbitkan bukti akses sementara. Server Streamlit memverifikasi bukti itu langsung ke server web. Di tab terpisah, Streamlit memakai email terverifikasi dari Google. Pada kedua jalur, PostgreSQL harus mengizinkan akses melalui `workshop_reporting.can_view(email)` sebelum laporan dibaca.

FS menyiapkan **database PostgreSQL yang sama dengan aplikasi Next.js**. Terapkan migrasi rilis dengan `npm run db:migrate`. Administrator database menjalankan `scripts/database-reporting-role.sql` atau `database-reporting-role.sql` pada ZIP. Buat satu login pelaporan, misalnya dengan perintah psql berikut.

```sql
CREATE ROLE streamlit_reader LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS;
GRANT yonk_reporting TO streamlit_reader;
ALTER ROLE streamlit_reader SET statement_timeout = '15s';
\password streamlit_reader
```

Untuk login pelaporan yang sudah tersedia, gunakan nama akun yang ada dan periksa izin efektifnya. Login ini memerlukan akses ke skema laporan. Database produksi harus dapat dijangkau Streamlit melalui koneksi TLS yang memverifikasi sertifikat. `localhost` dari Streamlit Cloud menunjuk ke mesin Cloud.

Di Google Auth Platform, gunakan klien **Web application** pada proyek tim. Pada **Authorized redirect URIs**, daftarkan `https://dashboard-yonk-jaya-terus.streamlit.app/oauth2callback` untuk dasbor tim. Untuk salinan lain, pakai URL HTTPS salinan tersebut diikuti `/oauth2callback`. Akun Google penguji perlu memakai email terverifikasi yang sama dengan akun Pemilik aktif di YONK JAYA. [Google Auth Platform](https://console.cloud.google.com/auth/overview)

Di Streamlit Cloud, buka **⋮ → Settings → Secrets**, salin struktur dari `streamlit/.streamlit/secrets.example.toml` (pada ZIP, `.streamlit/secrets.example.toml`), lalu ganti nilai contoh. Isi `[connections.workshop]` untuk URL PostgreSQL pembaca serta `[auth]` untuk URL callback, rahasia cookie, dan kredensial Google. Simpan nilai asli di Secrets. Untuk pengujian lokal, simpan `.streamlit/secrets.toml` di direktori tempat perintah Streamlit dijalankan. [Pengelolaan Secrets](https://docs.streamlit.io/deploy/streamlit-community-cloud/deploy-your-app/secrets-management)

## 4. Buktikan bahwa data baru masuk

Di bilah samping, **Arsip penjualan** menampilkan data sintetis yang dapat dipakai untuk latihan. Untuk membandingkan periode arsip dengan penjualan baru, Pemilik memilih **Arsip dan penjualan baru**. Nota operasional masuk ke laporan gabungan sejak **1 Januari 2026 WIB** menurut tanggal pelunasan. Stok pada laporan gabungan adalah saldo saat ini. Pengeluaran bulanan mencakup seluruh bengkel pada periode pilihan. Filter barang dan kategori membatasi indikator penjualan.

1. Di database latihan, catat satu barang dengan stok awal **5**, harga beli **Rp3.000**, dan harga jual **Rp5.000**. Sebagai Pemilik, klik **Analisis → Rekomendasi stok → Dasbor Streamlit** dan cari kode barang di **Persediaan saat ini**. Pembacaan stok diperbarui setiap dua detik selama laporan terbuka.
2. Buka **Kinerja penjualan** dan gunakan tanggal pembayaran WIB yang sama di kedua aplikasi. Catat pendapatan, jumlah nota, serta unit. Buat draf untuk dua unit. Draf belum menambah penjualan.
3. Lunasi nota dengan diskon Rp600. Pada siklus pembacaan laporan penjualan berikutnya, pendapatan bertambah **Rp9.400**, nota bertambah **1**, dan penjualan bertambah **2 unit**. Stok tersisa **3**. Gunakan periode tenang agar perubahan dapat dicocokkan dengan satu nota.
4. Coba membuka laporan operasional dengan akun kasir, montir, atau Pemilik yang dinonaktifkan. Laporan hanya tersedia untuk Pemilik aktif. Arsip sintetis dapat dilihat pengunjung.

Jika angka operasional tetap, periksa status pelunasan, periode WIB, filter barang, database tujuan dan login pembaca. Jika Google menampilkan `redirect_uri_mismatch` di tab baru, cocokkan alamat callback di Secrets dan di Google dengan URL aplikasi yang digunakan.
