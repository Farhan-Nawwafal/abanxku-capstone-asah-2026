# Kontribusi dan alur Git

Tim mengembangkan fitur pada cabang terpisah dan mengajukan pull request ke `main`.

## Serah terima ke repositori tim

Ketua tim menerima `yonk_jaya.zip`. Ekstrak arsip, buka folder `yonk_jaya`, lalu pastikan `package.json`, `.github/workflows`, `.gitignore`, dan `.env.example` berada di dalamnya. Kode aplikasi, migrasi, pengujian, dan dokumentasi dapat ditinjau sebelum mengisi konfigurasi AE atau memasang paket DS.

**Untuk repositori grup yang masih kosong**, buka PowerShell di folder hasil ekstraksi yang memuat `package.json`. Siapkan URL HTTPS repositori privat milik grup. Jalankan perintah berikut dan periksa daftar berkas sebelum membuat commit.

```powershell
git init -b main
git add .
git diff --cached --stat
```

Setelah daftar berkas sesuai, simpan commit awal dan kirim ke tujuan yang ditetapkan ketua tim.

```powershell
git commit -m "Tambahkan aplikasi bengkel YONK JAYA"
$repoTim = Read-Host "Masukkan URL HTTPS repositori grup capstone"
git remote add origin $repoTim
git remote -v
git push -u origin main
```

**Untuk repositori grup yang sudah memiliki commit**, klon repositori grup terlebih dahulu. Buat cabang dengan `git switch -c serah-terima/yonk-jaya`. Salin isi folder proyek ke akar salinan repositori itu, termasuk berkas tersembunyi. Tinjau berkas yang namanya sama dengan milik tim sebelum menggantinya. Periksa `git status` dan `git diff`, lalu buat commit, kirim cabang, dan buka pull request. Riwayat grup tetap tersimpan.

**Konfigurasi oleh ketua tim**

- **AE.** Produksi resmi YONK JAYA memakai layanan tim jika belum ada pengaturan model khusus. Untuk lingkungan lain, tetapkan URL dan host di server dan worker sesuai panduan integrasi. Berkas `.env.example` tidak mengaktifkan pengiriman data ke layanan eksternal pada instalasi lokal. Simpan kredensial layanan di lingkungan yang menggunakannya. [Kontrak dan cara menjalankan worker](INTEGRATIONS.md)
- **DS.** Dasbor tim tersedia pada `streamlit/app.py` dan dapat dijalankan dari ZIP. Pengelola memilih ruang kerja Streamlit, memasang koneksi PostgreSQL khusus baca serta login Google, lalu memeriksa satu pelunasan dari aplikasi. [Paket dan petunjuk pemasangan](SERAH-TERIMA-STREAMLIT.md)

Untuk demo lokal, salin `.env.example` menjadi `.env`, isi koneksi PostgreSQL, lalu ikuti [panduan instalasi](SETUP.md).

## Memulai pekerjaan

```bash
git switch main
git pull --ff-only origin main
git switch -c feature/nama-fitur
```

Gunakan awalan `feature/`, `fix/`, atau `docs/` sesuai jenis perubahan. Simpan commit dengan pesan yang menjelaskan perubahan perilaku atau dokumentasi.

## Sebelum membuka Pull Request

```bash
npm run check
git diff --check
git status
git add <berkas-yang-diubah>
git commit -m "feat: deskripsi perubahan"
git push -u origin feature/nama-fitur
```

Jalankan pengujian integrasi dan browser sesuai dampak perubahan. Jangan memasukkan `.env`, dokumen internal, backup, hasil runtime, atau ZIP ke staging. `.gitignore` menentukan batas sumber yang dilacak.

## Review dan merge

PR menjelaskan masalah, perilaku setelah perubahan, dan validasi. Reviewer memeriksa logika bisnis, hak akses, migrasi, dan dampak antarmuka. Check `quality` dan `container` harus lulus pada commit terakhir sebelum merge.

Untuk repositori yang mendukung proteksi cabang, wajibkan PR dan kedua pemeriksaan tersebut. Blokir force push dan penghapusan `main`. Ketersediaan proteksi cabang pada repositori privat mengikuti paket GitHub.

Migrasi yang sudah digabungkan tidak diedit. Perubahan schema berikutnya memakai migrasi baru dan harus kompatibel dengan prosedur deployment serta rollback.

## Setelah merge

```bash
git switch main
git pull --ff-only origin main
npm ci
npm run db:migrate
```

Jalankan migrasi menggunakan koneksi basis data yang sesuai dengan lingkungan. Gunakan Git Credential Manager atau GitHub CLI untuk autentikasi melalui HTTPS. Simpan token di pengelola kredensial.

## CI/CD

Pull Request menjalankan pemeriksaan kode, database, browser, dan container. Push ke `main` yang lulus menerbitkan image GHCR bertag SHA commit. Deployment menggunakan environment `production`, SSH host-key verification, migrasi, dan readiness database. Aktivasi dilakukan melalui `DEPLOY_ENABLED` setelah server dan Secrets dikonfigurasi.

Lihat [QA.md](QA.md) untuk pengujian dan [DEPLOYMENT.md](DEPLOYMENT.md) untuk pengoperasian server.

## Paket dari monorepo tim

Setelah perubahan `fullstack/` masuk ke `master`, [Fullstack packages](https://github.com/Farhan-Nawwafal/abanxku-capstone-asah-2026/actions/workflows/fullstack-packages.yml) menggunakan direktori tersebut sebagai konteks Docker. Workflow di akar repositori menguji kedua image dengan PostgreSQL sementara sebelum login ke GHCR. Hanya job publikasi yang memperoleh izin tulis paket melalui token sementara GitHub Actions.

- Image aplikasi menggunakan `ghcr.io/farhan-nawwafal/abanxku-capstone-asah-2026:<SHA_MASTER>`.
- Image migrasi menggunakan tag yang sama dengan akhiran `-migrate`.

Ganti `<SHA_MASTER>` dengan SHA lengkap commit grup yang lulus. Jangan mencampur SHA dari dua repositori. Lihat ringkasan workflow untuk mencocokkan digest. Paket pribadi tetap mengikuti `main`. Akses unduhan paket mengikuti izin GitHub Packages pemilik repositori.
