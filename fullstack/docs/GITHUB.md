# Kontribusi dan alur Git

Pengembangan dilakukan melalui branch terpisah dan Pull Request ke `main`.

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

Untuk repository yang mendukung branch protection, wajibkan PR dan kedua check tersebut; larang force push serta penghapusan `main`. Ketersediaan fitur proteksi repository privat mengikuti paket GitHub. Workflow CI tidak menggantikan aturan proteksi branch.

Migrasi yang sudah digabungkan tidak diedit. Perubahan schema berikutnya memakai migrasi baru dan harus kompatibel dengan prosedur deployment serta rollback.

## Setelah merge

```bash
git switch main
git pull --ff-only origin main
npm ci
npm run db:migrate
```

Jalankan migrasi menggunakan koneksi database yang sesuai lingkungan. Autentikasi Git HTTPS memakai Git Credential Manager atau GitHub CLI; jangan menyimpan token pada URL remote atau dokumentasi.

## CI/CD

Pull Request menjalankan pemeriksaan kode, database, browser, dan container. Push ke `main` yang lulus menerbitkan image GHCR bertag SHA commit. Deployment menggunakan environment `production`, SSH host-key verification, migrasi, dan readiness database. Aktivasi dilakukan melalui `DEPLOY_ENABLED` setelah server dan Secrets dikonfigurasi.

Lihat [QA.md](QA.md) untuk pengujian dan [DEPLOYMENT.md](DEPLOYMENT.md) untuk pengoperasian server.
