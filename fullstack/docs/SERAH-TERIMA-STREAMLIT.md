# Memasang dasbor transaksi untuk tim Data Science

Saat pengguna menyimpan barang di YONK JAYA, laporan **Persediaan saat ini** di Streamlit membaca jumlah, harga, dan nilai stok dari PostgreSQL pada siklus berikutnya. Laporan ini diperbarui setiap dua detik selama terbuka. Laporan **Kinerja penjualan** membaca ringkasan nota lunas setiap 15 detik. Pilih periode WIB yang sama saat membandingkan penjualan dengan halaman Analisis di Next.js.

Repositori sistem utama adalah `alzakki624-afk/yonk-jaya`. Tim DS dapat mempertahankan grafik CSV historis dan memasang laporan operasional sebagai aplikasi kedua. Berkas utama laporan operasional adalah `streamlit/app.py` di repositori pribadi atau `fullstack/streamlit/app.py` di repositori grup. Langkah di bawah juga berlaku untuk pemasangan paket pada repositori dasbor DS.

## 1. Dapatkan paket

1. Masuk ke GitHub menggunakan akun yang memiliki akses ke repositori YONK JAYA. Pada halaman **Releases**, pilih tag yang sama dengan versi aplikasi dari ketua tim. Buka **Assets**, lalu klik **dashboard-bengkel-integrasi.zip**. Paket ini menggunakan skema pelaporan yang sesuai dengan versi aplikasi tersebut. [Daftar rilis GitHub](https://github.com/alzakki624-afk/yonk-jaya/releases)
2. Pada komputer pengembang YONK JAYA, salinan paket juga tersedia di `C:\laragon\www\yonk_jaya\artifacts\dashboard-bengkel-integrasi.zip`. Untuk membuat ulang dari kode sumber, jalankan `npm run package` dari akar proyek. Gunakan Python 3 jika diminta oleh skrip pengemasan.
3. Di Windows, klik kanan ZIP, pilih **Extract All** atau **Ekstrak Semua**, lalu buka folder hasil ekstraksi. File **app.py** harus terlihat. Simpan folder ini terpisah dari repositori DS agar Anda dapat memilih berkas yang akan diterapkan.

| Berkas dalam paket | Kegunaan |
| --- | --- |
| `app.py` dan `requirements.txt` | Aplikasi yang membaca ringkasan transaksi dan daftar pustaka Python yang dipasang Community Cloud. |
| `database-reporting-role.sql` | Pengelola PostgreSQL memberikan izin baca pada data pelaporan. |
| `.streamlit/secrets.example.toml` | Templat untuk kolom Secrets. Nilai contoh perlu diganti oleh pengelola. |
| `PANDUAN.md` dan `SERAH-TERIMA-STREAMLIT.md` | Referensi arsitektur dan langkah pemasangan ini. |

## 2. Siapkan basis data bersama pengelola Full Stack

1. Sepakati lingkungan yang akan dipakai. Untuk uji penerimaan, gunakan aplikasi Next.js dan basis data pengujian yang berpasangan. Untuk Cloud, alamat PostgreSQL harus dapat dijangkau dari server Streamlit melalui TLS. Alamat `localhost` merujuk ke perangkat tempat proses sedang berjalan.
2. Di terminal proyek YONK JAYA, pengelola memeriksa tujuan koneksi dan menjalankan `npm run db:migrate` dengan akun migrasi. Tunggu konfirmasi semua migrasi telah diterapkan. Migrasi menyediakan schema `workshop_reporting`.
3. Pengelola membuka **psql**, masuk ke basis data yang sama sebagai administrator, lalu menjalankan perintah berikut. Sesuaikan jalur dengan folder ekstraksi. Gunakan garis miring biasa untuk jalur Windows di psql.

   ```sql
   \i 'C:/folder-paket/database-reporting-role.sql'
   CREATE ROLE streamlit_reader LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS;
   GRANT yonk_reporting TO streamlit_reader;
   ALTER ROLE streamlit_reader SET statement_timeout = '15s';
   \password streamlit_reader
   ```

   Buat login cukup sekali. Untuk login khusus baca yang sudah ada, gunakan nama tersebut pada pemberian izin dan di konfigurasi. Masukkan kata sandi saat psql memintanya. Pengelola menyerahkan URL koneksi melalui pengelola rahasia tim. Akun ini hanya memerlukan akses pelaporan. Simpan kredensial migrasi dan akun administrator di server.
4. Sebagai akun pembaca, jalankan `SELECT count(*) FROM workshop_reporting.sales_hourly;` dan `SELECT count(*) FROM workshop_reporting.inventory;`. Keduanya harus mengembalikan angka, termasuk nol bila datanya masih kosong. Pastikan email Google penguji terdaftar sebagai **Pemilik** aktif di aplikasi bengkel.

## 3. Siapkan login Google untuk pengelola dasbor

Pengguna masuk melalui Google karena aplikasi Streamlit berada pada domain tersendiri. Setelah Google memverifikasi email, Streamlit memeriksa hak akses bengkel pada PostgreSQL.

1. Buka Google Cloud Console. Pilih proyek milik tim pada pemilih proyek di bagian atas. Buka **Google Auth Platform**. Jika ini pemasangan pertama, gunakan **Get started** untuk mengisi nama aplikasi, email kontak, dan audiens. Untuk aplikasi eksternal yang masih dalam tahap pengujian, masukkan email penguji ke daftar **Test users** pada **Audience**. [Google Auth Platform](https://console.cloud.google.com/auth/overview)
2. Buka **Clients**, pilih **Create client**, lalu pilih **Web application**. Beri nama yang mudah dikenali, misalnya **Dasbor Bengkel Streamlit**. Pada **Authorized redirect URIs**, pilih **Add URI**, lalu masukkan persis `https://dashboard-bengkel-terus-jaya-motor.streamlit.app/oauth2callback`. Klik **Create**. Untuk klien yang sudah ada, buka klien itu, tambahkan URI dan simpan. [Pengaturan OpenID Connect Google](https://developers.google.com/identity/openid-connect/openid-connect)
3. Pengelola menyimpan **Client ID** dan **Client secret** untuk tahap berikutnya. Buat satu rahasia acak tersendiri untuk cookie sesi dengan perintah berikut di terminal pribadi. Simpan hasilnya di pengelola rahasia tim.

   ```bash
   python -c "import secrets; print(secrets.token_hex(32))"
   ```

## 4. Pasang kode di repositori DS

1. Masuk ke repositori DS, buka tab **Code**, klik pemilih cabang **main**, dan buat cabang `integrasi-postgresql` dari `main`. Catat commit awal sebagai acuan pemulihan. [Repositori dasbor tim DS](https://github.com/Maharani87/dashboard-bengkel)
2. Buat direktori `operasional` pada salinan lokal cabang DS, lalu salin **app.py** dan **requirements.txt** dari paket ke dalamnya. Commit kedua berkas tersebut dan kirim cabang ke GitHub. Grafik historis tetap memakai berkas utama yang telah digunakan tim.
3. Untuk menguji secara lokal, buka terminal di direktori `operasional`. Jalankan `python -m venv .venv`. Pada Windows, jalankan `.venv\Scripts\python.exe -m pip install -r requirements.txt`, lalu `.venv\Scripts\python.exe -m streamlit run app.py`. Sebelum mencoba login lokal, buat `.streamlit/secrets.toml` memakai templat, koneksi basis data **uji**, dan URI lokal `http://localhost:8501/oauth2callback` yang juga telah didaftarkan pada klien OAuth pengujian. Abaikan berkas Secrets dan direktori lingkungan virtual melalui `.gitignore`. Di Cloud, konfigurasi dibaca dari panel Secrets.
4. Buka **Pull requests**, pilih **New pull request**, lalu pilih **base: main** dan **compare: integrasi-postgresql**. Periksa **Files changed** dan tunggu persetujuan tim. Siapkan Secrets Cloud sebelum menggabungkan agar aplikasi langsung memiliki konfigurasi saat dibangun ulang.

## 5. Masukkan Secrets di tempat yang benar

1. Masuk ke ruang kerja Streamlit yang mengelola `dashboard-bengkel-terus-jaya-motor`. Pada baris aplikasi, klik **menu tiga titik** di sebelah namanya, lalu **Settings**. Dari dasbor yang sedang terbuka, jalur lainnya adalah **Manage app** di kanan bawah, **menu tiga titik** pada panel log, lalu **Settings**. [Ruang kerja Streamlit](https://share.streamlit.io/) · [Petunjuk resmi membuka pengaturan](https://docs.streamlit.io/deploy/streamlit-community-cloud/manage-your-app/app-settings)
2. Pilih **Secrets**. Buka `.streamlit/secrets.example.toml` dari paket dengan editor teks. Salin isinya ke kolom Secrets. Bila sudah ada pengaturan layanan lain, pertahankan bagian tersebut dan perbarui blok terkait sekali saja.
3. Ganti nilai contoh sesuai tabel. Pada URL PostgreSQL gunakan `postgresql+psycopg2://`, nama basis data yang sama dengan Next.js, dan `sslmode=verify-full`. Pengelola basis data menyediakan rantai sertifikat tepercaya dan jalur koneksi yang sesuai. Karakter khusus dalam nama pengguna atau kata sandi harus di-encode sebagai komponen URL.

| Kunci | Nilai dan asalnya |
| --- | --- |
| `[connections.workshop] url` | URL pembaca dari pengelola Full Stack, termasuk host, port, nama basis data, dan opsi TLS. |
| `[auth] redirect_uri` | URL HTTPS berakhiran `/oauth2callback` yang didaftarkan pada langkah 3. |
| `cookie_secret` | Hasil acak yang dibuat pada langkah 3. Pertahankan nilainya di antara proses mulai ulang. |
| `client_id` dan `client_secret` | Sepasang nilai dari klien aplikasi web Google yang sama. |
| `server_metadata_url` | `https://accounts.google.com/.well-known/openid-configuration` |

4. Klik **Save** atau **Save changes**. Setelah PR disetujui, gabungkan ke cabang deployment DS. Untuk aplikasi operasional baru pada repositori **Maharani87/dashboard-bengkel**, pilih cabang **main** dan **Main file path** `operasional/app.py`. Jika memakai repositori grup, pilih **master** dan `fullstack/streamlit/app.py`. **Advanced settings** juga menyediakan kolom Secrets saat membuat deployment. Daftarkan alamat aplikasi operasional di pengaturan analisis Next.js dan cocokkan alamat callback Google. [Pengelolaan Secrets Streamlit](https://docs.streamlit.io/deploy/streamlit-community-cloud/deploy-your-app/secrets-management)
5. Buka aplikasi dan tunggu instalasi dependensi. Bila perlu, di ruang kerja klik **menu tiga titik** pada aplikasi, pilih **Reboot**, lalu konfirmasi. Dari YONK JAYA, buka **Analisis**, lalu **Dasbor Streamlit**. Gunakan pilihan membuka tab baru jika peramban membatasi login di dalam panel. [Dasbor tim](https://dashboard-bengkel-terus-jaya-motor.streamlit.app/)

## 6. Buktikan satu transaksi sampai ke dasbor

Untuk memeriksa stok terlebih dahulu, buka **Persediaan saat ini** sebagai pemilik. Di lingkungan uji, tambahkan SKU baru dengan stok lima, harga beli Rp1.000 dan harga jual Rp3.000 pada YONK JAYA. Setelah disimpan, periksa baris SKU tersebut pada pembaruan berikutnya. Nilai stoknya Rp5.000. Gunakan SKU ini pada uji penjualan di bawah.

1. Masuk sebagai Pemilik aktif. Buka halaman Analisis YONK JAYA dengan sumber **Operasional**, dan buka Streamlit. Pada keduanya pilih periode yang mencakup hari pembayaran dalam WIB. Catat pendapatan, jumlah nota lunas, dan unit terjual.
2. Di **lingkungan uji**, buat satu nota berisi dua unit barang seharga Rp3.000 per unit tanpa diskon. Simpan sebagai draf. Ketiga indikator penjualan masih sama.
3. Lunasi nota sejumlah Rp6.000. Pada aplikasi, tunggu pembaruan langsung. Pada Streamlit, biarkan halaman aktif selama satu siklus pembaruan, sekitar 15 detik.
4. Cocokkan selisih dengan urutan berikut: **pendapatan +Rp6.000, nota lunas +1, dan unit terjual +2**. Gunakan rentang tenang tanpa penjualan lain untuk pemeriksaan tersebut. Catat waktu uji, lingkungan, dan hasil pengamatan untuk logbook tim. Montir dan akun yang dinonaktifkan tidak mendapat akses laporan.
5. Buka kembali **Persediaan saat ini**. Setelah pelunasan dua unit tersebut, SKU uji menyisakan tiga unit dengan nilai stok Rp3.000.

## Jika hasilnya berbeda

| Gejala | Pemeriksaan dan tindakan |
| --- | --- |
| Aplikasi masih menampilkan halaman CSV lama | Periksa commit cabang deployment dan letak `app.py` pada repositori DS. Mulai ulang setelah pembaruan selesai. |
| Tombol masuk Google belum tersedia | Periksa bagian `[auth]` dalam Secrets dan pemasangan dependensi dari `requirements.txt`. |
| Google menampilkan `redirect_uri_mismatch` | Bandingkan skema, domain, dan akhiran `/oauth2callback` di Secrets dengan URI pada Google Cloud. |
| Login berhasil, tetapi akses ditolak | Pengelola YONK JAYA memeriksa kecocokan email terverifikasi, status akun, dan peran Pemilik. |
| Koneksi laporan gagal | Periksa endpoint, TLS, akun pembaca, hasil migrasi, dan izin schema. Baca log melalui **Manage app**. Bagikan pesan galat yang sudah dibersihkan dari kredensial. |
| Angka tidak bergerak | Periksa basis data tujuan, status lunas, tanggal pembayaran WIB, periode kedua dasbor, dan sesi yang masih aktif. |

Untuk memulihkan laporan operasional, pengelola mengembalikan revisi aplikasi operasional yang terakhir lulus uji. Ulangi pemeriksaan persediaan dan nota lunas pada basis data yang sama. Dasbor historis tetap dapat diakses melalui alamatnya sendiri.
