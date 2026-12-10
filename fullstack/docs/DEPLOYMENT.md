# Deployment dan pengoperasian

Deployment menggunakan monolit Next.js, PostgreSQL, migrasi Prisma, Docker standalone, GitHub Container Registry, dan Nginx Proxy Manager. CI memverifikasi kode serta image sebelum rilis. Server produksi memerlukan domain HTTPS, kredensial deployment, dan kebijakan backup.

## CI dan image

Workflow `.github/workflows/ci.yml` memeriksa typecheck, lint, unit/data tests, PostgreSQL integration, audit dependency, build dan UI E2E. Push ke main yang lulus menghasilkan dua image GHCR ber-tag SHA commit: aplikasi runtime non-root dan `SHA-migrate` untuk migrasi/seed. Action CI dikunci ke SHA commit yang diverifikasi melalui repository resmi; Dependabot mengusulkan pembaruan melalui PR. Rahasia tidak ikut build; `.dockerignore` menolak `.env`, dokumen asli dan database lokal.

Repository private memerlukan izin akses GHCR pada VPS. Login GHCR menggunakan token read:packages yang disimpan server/secret store; jangan masukkan token ke file Git. Gunakan `docker login ghcr.io --password-stdin`, bukan argumen password yang terekam history.

## Menyiapkan VPS Linux

Pasang Docker + Compose plugin melalui dokumentasi resminya, siapkan SSH user deployment, firewall 80/443 dan SSH terbatas. Buat folder `/opt/yonk-jaya`, salin `compose.production.yml` serta folder `scripts` (termasuk `database-runtime-role.sql`), dan buat `.env.production` dengan izin baca hanya administrator (`chmod 600 .env.production`).

Isi variabel berikut memakai nilai server sendiri:

```dotenv
POSTGRES_PASSWORD=PASSWORD_DB_YANG_KUAT
MIGRATION_DATABASE_URL=postgresql://yonk_jaya:PASSWORD_DB_URL_ENCODED@db:5432/yonk_jaya
DATABASE_URL=postgresql://yonk_runtime:PASSWORD_RUNTIME_URL_ENCODED@db:5432/yonk_jaya
APP_URL=https://bengkel.example.com
APP_IMAGE=ghcr.io/alzakki624-afk/yonk-jaya:SHA_COMMIT
MIGRATION_IMAGE=ghcr.io/alzakki624-afk/yonk-jaya:SHA_COMMIT-migrate
PROXY_NETWORK=nginx-proxy-manager_default
DEMO_DATA=false
SEED_ADMIN_EMAIL=EMAIL_PEMILIK
SEED_ADMIN_PASSWORD=PASSWORD_AWAL_MINIMAL_15_KARAKTER
SEED_ADMIN_NAME=Pemilik Bengkel
SMTP_HOST=HOST_SMTP
SMTP_PORT=587
SMTP_USER=USER_SMTP
SMTP_PASSWORD=PASSWORD_SMTP
SMTP_FROM=EMAIL_PENGIRIM
SSE_DATABASE_URL=
MODEL_EXECUTABLE=
MODEL_ARGS=[]
```

Password DB pada URL harus sesuai POSTGRES_PASSWORD. Network proxy harus sama dengan network Nginx Proxy Manager yang benar-benar ada (`docker network ls`). Compose produksi tidak mem-publish port aplikasi 3000 maupun PostgreSQL 5432 ke internet.

```bash
# Bootstrap pertama: siapkan schema dan role runtime sebelum aplikasi.
docker compose --env-file .env.production -f compose.production.yml pull
docker compose --env-file .env.production -f compose.production.yml up -d db
docker compose --env-file .env.production -f compose.production.yml run --rm migrate
docker compose --env-file .env.production -f compose.production.yml exec -T db psql -v ON_ERROR_STOP=1 -U yonk_jaya -d yonk_jaya < scripts/database-runtime-role.sql
docker compose --env-file .env.production -f compose.production.yml exec db psql -U yonk_jaya -d yonk_jaya
# Di prompt psql: \password yonk_runtime
# Masukkan password runtime, lalu \q. Samakan dengan DATABASE_URL di .env.production.
docker compose --env-file .env.production -f compose.production.yml run --rm migrate node node_modules/tsx/dist/cli.mjs prisma/seed.ts
bash scripts/deploy.sh
```

Seed dengan DEMO_DATA=false hanya membuat owner. Setelah berhasil, simpan password awal secara aman dan gunakan fitur ubah kata sandi sebelum mengundang staf. Jangan mengubah `.env.production` menjadi publik. Setelah data nyata masuk, jangan mengulang demo seed pada database yang sama.

## Nginx Proxy Manager

Buat Proxy Host untuk domain bengkel dengan scheme `http`, forward hostname `nextjs-app` dan port 3000. Alias tersebut ada pada jaringan bersama Nginx Proxy Manager. Aktifkan sertifikat TLS dan Force SSL. Domain harus sudah mengarah ke VPS. Untuk SSE, tambahkan pada Advanced:

```nginx
proxy_buffering off;
proxy_cache off;
proxy_read_timeout 3600s;
```

Pastikan tidak ada caching API atau halaman akun. APP_URL harus sama dengan origin HTTPS yang dipakai pengguna; pemeriksaan Origin sengaja menolak alamat lain. Uji login, cetak nota, perubahan lintas dua tab, logout dan session expiry setelah proxy dikonfigurasi.

## SSH deploy dan rollback

Setelah PR merge dan CI/image selesai, login SSH ke VPS, ubah APP_IMAGE/MIGRATION_IMAGE ke SHA yang lulus, backup database, lalu jalankan `bash scripts/deploy.sh`. Skrip berhenti bila migrasi gagal.

Job deploy aktif bila repository variable DEPLOY_ENABLED=true. Gunakan GitHub Environment production, lalu isi secrets DEPLOY_HOST, DEPLOY_USER, DEPLOY_SSH_KEY, DEPLOY_KNOWN_HOSTS dari server yang diverifikasi. Siapkan scripts/deploy.sh dan compose.production.yml versi ini di /opt/yonk-jaya serta login GHCR read:packages di server. Host key wajib diverifikasi; jangan menonaktifkan StrictHostKeyChecking. Workflow mengirim tag SHA immutable setelah quality dan container sukses, migrasi dijalankan sebelum restart, lalu readiness database harus lulus. Aktifkan deployment setelah bootstrap server dan pemeriksaan konfigurasi selesai.

Rollback kode: gunakan tag SHA aplikasi sebelumnya setelah menilai kompatibilitas schema. Migrasi yang telah berjalan bersifat immutable; perbaikan schema memakai migrasi baru. Jangan rollback database dengan menghapus tabel atau menjalankan migrate reset.

## Backup harian dan restore

`scripts/backup.sh` membuat pg_dump format custom dengan izin file ketat. Hasil ditulis ke file sementara, diperiksa dengan `pg_restore --list`, lalu diberi nama `.dump` final hanya setelah berhasil; kegagalan tidak meninggalkan file final yang seolah siap dipulihkan. Jalankan via cron harian, simpan salinan terenkripsi di host terpisah, tentukan masa retensi bersama pemilik. Folder backups diabaikan Git.

Contoh jadwal pada `crontab -e` milik user deployment (pukul 02.00 mengikuti zona waktu VPS):

```cron
0 2 * * * cd /opt/yonk-jaya && bash scripts/backup.sh
```

Pastikan `command -v docker` berhasil pada environment cron dan user tersebut dapat mengakses Docker. Periksa hasil dump setiap hari; jadwal di atas baru aktif setelah benar-benar dipasang di VPS. Setelah rilis sehat, periksa `docker image ls ghcr.io/alzakki624-afk/yonk-jaya`; pertahankan image aktif dan pasangan runtime/migrasi SHA sebelumnya untuk rollback. Hapus hanya ID image proyek yang telah dipastikan tidak dipakai; jangan menjalankan prune volume database.

Contoh restore untuk **database baru yang kosong**, bukan menimpa data produksi:

```bash
docker compose --env-file .env.production -f compose.production.yml exec -T db createdb -U yonk_jaya yonk_jaya_restore
docker compose --env-file .env.production -f compose.production.yml exec -T db pg_restore -U yonk_jaya -d yonk_jaya_restore < backups/NAMA_BACKUP.dump
```

Validasi jumlah nota, stok dan kas sebelum mengganti koneksi aplikasi. Lakukan latihan restore, bukan hanya memastikan file dump ada. Log, backup dan nota dapat mengandung informasi internal UMKM.

## Bootstrap role database sebelum rilis pertama

Sesudah database dibuat dan migrasi dijalankan dengan MIGRATION_DATABASE_URL, jalankan `scripts/database-runtime-role.sql` sebagai administrator database. Atur password role `yonk_runtime` lewat perintah interaktif psql `\password yonk_runtime`, kemudian isi DATABASE_URL runtime dengan password tersebut. Role runtime hanya mendapat DML pada tabel aplikasi; tidak mendapat DDL/TRUNCATE atau hak migrasi. Tambahkan grant eksplisit bila migrasi berikutnya menambah tabel.

Untuk bootstrap Compose, lakukan urutan: `pull`, `up -d db`, `run --rm migrate`, terapkan SQL role/set password, kemudian `bash scripts/deploy.sh`. Jangan menjalankan app produksi memakai role yang dibuat oleh POSTGRES_USER karena image PostgreSQL memberi role itu hak superuser. Startup aplikasi akan menolaknya untuk host publik. Setup lokal loopback tetap didukung tanpa mengganti data lama.

Readiness tersedia di `/api/health/ready` dengan payload status generik, no-store dan 503 jika database gagal. Batasi akses health publik di proxy. Healthcheck Docker dan deploy script memakai endpoint yang sama. Kegagalan readiness menggagalkan job; rollback kode menggunakan SHA sebelumnya setelah memastikan schema kompatibel. Verifikasi DNS, TLS, proxy, dan alur bisnis tetap dilakukan pada domain produksi.

Lihat [SCALING.md](SCALING.md) untuk cache, CDN, rate limit edge, pool koneksi, dan batas bukti uji beban.

## Verifikasi image sebelum deploy

CI menjalankan image runtime dan migrasi pada job `container`, termasuk pada PR. PR memakai image lokal runner CI; push main menerbitkan image bertag SHA ke GHCR. Skrip `scripts/check-container.sh` membuat PostgreSQL sementara yang terisolasi, menerapkan migrasi, menyiapkan role SQL terbatas, dan menguji readiness, aset, login, penolakan kata sandi satu karakter, akses tanpa sesi, serta pencabutan sesi saat logout. Dump format custom juga dipulihkan ke database sementara lain dan jumlah produk, akun serta nota dibandingkan. Seluruh container uji dibersihkan setelah selesai. Hasil tersimpan sebagai artifact `container-qa`. Job deploy hanya dapat berjalan bila quality dan pemeriksaan container lulus.

Smoke test ini tidak menggantikan verifikasi DNS, TLS, backup, reverse proxy, email dan kapasitas server VPS.
