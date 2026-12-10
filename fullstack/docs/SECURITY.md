# Arsitektur, keamanan dan batas operasional

## Batas kepercayaan

Browser hanya mengirim input, bukan otoritas akses/harga/stok. Server Next.js memeriksa sesi dan role, memvalidasi Zod, menghitung harga/total, kemudian menjalankan transaksi PostgreSQL. Prisma tidak diekspos ke browser. Variabel rahasia tidak menggunakan awalan NEXT_PUBLIC.

```mermaid
flowchart LR
  B[Browser Next.js + Tailwind] -->|Cookie HttpOnly + JSON| A[API Next.js]
  A --> V[Sesi / peran / Origin / Zod]
  V --> T[Transaksi Serializable]
  T --> P[(PostgreSQL)]
  P -->|NOTIFY setelah commit| S[SSE terautentikasi]
  S -->|Sinyal perubahan| B
  A -->|Opsional, server ke server| AI[API tim AE]
```

## Kontrol yang diterapkan

| Area        | Implementasi                                                                                                                                                                                 |
| ----------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Password    | scrypt, salt acak per akun, perbandingan timing-safe; minimal 15 karakter untuk akun baru/reset                                                                                              |
| Sesi        | Token acak 32 byte, hash SHA-256 dalam database, sesi peramban maksimal 8 jam atau 30 hari jika pengguna memilih perangkat pribadi; cookie HttpOnly, SameSite=Lax, Secure bila APP_URL HTTPS |
| Pendaftaran | CASHIER/MECHANIC saja, PENDING, persetujuan OWNER; backend menolak pemilihan OWNER                                                                                                           |
| Pemulihan   | Token sekali pakai 30 menit, respons generik, revoke seluruh sesi setelah reset                                                                                                              |
| Rate limit  | Counter atomik PostgreSQL untuk login, daftar, reset, profil, asisten dan semua API terautentikasi                                                                                           |
| CSRF        | Origin harus cocok APP_URL untuk mutasi, Content-Type JSON, cookie same-site; tidak membuka CORS publik                                                                                      |
| Validasi    | ID/role/status/tanggal/nominal/jumlah tervalidasi; maksimum nota Rp1 miliar; ukuran payload dibatasi                                                                                         |
| Integritas  | Serializable dengan retry konflik, update stok bersyarat, idempotency key, unique pembayaran dan ledger, SQL CHECK constraint                                                                |
| Riwayat     | Soft archive barang, pembatalan hanya draf, snapshot baris nota dan audit aksi bisnis                                                                                                        |
| Tutup kas   | Advisory lock + pengecekan periode tertutup dalam transaksi server, termasuk penolakan backdating                                                                                            |
| Ekspor      | CSV quoting dan pencegahan formula injection                                                                                                                                                 |
| Browser     | CSP, frame denial, nosniff, referrer/permissions policy, font/gambar lokal, React escaping                                                                                                   |
| Offline     | Service worker hanya menyimpan halaman pemberitahuan publik; halaman akun/nota/API tidak dicache                                                                                             |
| Rahasia     | .env dan dokumen asli diabaikan Git/ZIP proyek; tidak dicetak dalam log                                                                                                                      |

## Hak akses

| Aksi                                 | Pemilik            | Kasir | Montir                          |
| ------------------------------------ | ------------------ | ----- | ------------------------------- |
| Stok/lokasi baca                     | Ya                 | Ya    | Ya (harga modal disembunyikan)  |
| Barang, penerimaan, nota, kas        | Ya                 | Ya    | Tidak                           |
| Arsip barang                         | Ya, stok harus nol | Tidak | Tidak                           |
| Analisis usaha, ekspor dan Streamlit | Ya | Tidak | Tidak |
| Asisten sesuai peran | Ya | Ya | Ya |
| Buku kas | Semua pencatatan | Pencatatan akun sendiri | Tidak |
| Antrean servis dan ongkos | Semua | Antrean servis | Pekerjaan dan ongkos sendiri |
| Tambah montir/bayar ongkos/tutup kas | Ya                 | Tidak | Tidak                           |
| Kelola akun/audit                    | Ya                 | Tidak | Tidak                           |
| Ubah profil sendiri                  | Ya                 | Ya    | Ya (profil akun sendiri)        |

Montir hanya membaca profil, pekerjaan dan ongkos miliknya melalui relasi unik User-Mechanic yang dipilih pemilik di Pengaturan. Akun yang belum dihubungkan mendapatkan daftar kosong. Harga modal, riwayat stok, biaya baris dan identitas pelanggan disembunyikan dari montir. Profil akun selalu diambil dari sesi; field ID tambahan ditolak. Pemilik/kasir tetap berbagi transaksi bengkel sesuai tugas operasional, bukan dipisahkan berdasarkan siapa pembuat nota.

## Batas keamanan yang harus dipahami

Kontrol aplikasi perlu dilengkapi pengujian penetrasi dan konfigurasi infrastruktur sesuai lingkungan deployment. CSP saat ini mengizinkan inline script/style yang dibutuhkan bootstrap Next.js; peningkatan nonce per request dapat dikerjakan sebelum peluncuran publik. Server memvalidasi unggahan foto sebagai WebP, membatasi jumlah piksel, dan menyandikan ulang foto menjadi 192 × 192 piksel. MFA, pemindaian antivirus, pemantauan SIEM, dan audit eksternal belum diterapkan. Endpoint SSE memakai satu koneksi LISTEN per proses Node, maksimal 1.000 stream per proses dan lima tab per akun. Heartbeat memeriksa sesi secara batch setiap 20 detik. Batas ini adalah proteksi, bukan bukti kemampuan 1.000 pengguna.

Aktifkan HTTPS, batasi akses database ke jaringan internal, gunakan user database aplikasi dengan hak minimum, simpan kredensial di secret store/server, rotasi password demo sebelum penggunaan nyata. Backup terenkripsi di lokasi terpisah dan latihan restore diperlukan; file backup juga berisi data pribadi/keuangan.

`npm audit` adalah pemeriksaan advisory dependency pada waktu pengujian, bukan bukti bahwa seluruh kode aman. Override `effect=3.22.1` mengatasi [GHSA-7589-6fvf-x4pw](https://github.com/advisories/GHSA-7589-6fvf-x4pw) pada toolchain Prisma. Pembaruan dependency berikutnya harus diikuti build dan pengujian ulang, bukan `npm audit fix --force` tanpa review.

## Batas resource dan konfigurasi runtime

- Login memverifikasi seluruh sandi dengan scrypt; awalan, satu karakter, perubahan satu simbol dan token sesi palsu ditolak. Sandi baru minimal 15 dan maksimal 128 karakter, tanpa pemotongan diam-diam. Passphrase diperbolehkan; tidak memaksa komposisi simbol tertentu. Kredensial bootstrap dirotasi sebelum penggunaan operasional.
- API membatasi 128 permintaan aktif per proses; kelebihan mendapat 503 + Retry-After. Batas baca 900/15 menit dan mutasi 180/15 menit per akun, sementara limit login/asisten tetap lebih ketat. Counter berada di PostgreSQL sehingga konsisten lintas replika. Reverse proxy tetap perlu membatasi trafik sebelum mencapai Node/database.
- Akuisisi transaksi dibatasi 10 detik; query dan transaksi memiliki timeout 15 detik. Error koneksi/antrean database yang dikenal dipetakan ke 503/Retry-After tanpa detail rahasia. Koneksi pool tetap maksimum 10 per proses, ditambah satu LISTEN. Antrean SSE dibatasi; client yang lambat ditutup dan dapat menyambung kembali.
- Startup memeriksa APP_URL/DATABASE_URL, menolak rahasia bernama NEXT_PUBLIC, mewajibkan HTTPS untuk host produksi non-loopback dan menolak runtime PostgreSQL superuser/BYPASSRLS/CREATEDB/CREATEROLE. Compose hanya memasukkan variabel yang diperlukan runtime; sandi seed dan URL migrasi tidak diteruskan ke kontainer app.
- CI memeriksa kemungkinan secret, typecheck, lint, 14 tes unit, integrasi transaksi, audit dependency, build, alur UI, geometri tab, sidebar, isolasi akun, dan uji 100 sesi. Readiness deployment memeriksa database, bukan sekadar halaman login.

## Row-level authorization dan PostgreSQL RLS

Implementasi ini **memfilter akses baris di server berdasarkan sesi dan relasi akun**. PostgreSQL RLS belum diaktifkan; tidak ada klaim bahwa RBAC saja adalah RLS. Browser tidak memperoleh kredensial database. Produk dan nota adalah data satu bengkel yang memang dibagikan kepada peran berwenang; data akun dan rekap montir dibatasi secara terpisah.

Jika aplikasi dikembangkan menjadi SaaS banyak bengkel, tambahkan tenant/workshopId pada seluruh entitas terkait, foreign key gabungan, transaksi dengan konteks tenant lokal, lalu policy USING/WITH CHECK dan FORCE ROW LEVEL SECURITY. Uji memakai role non-owner/non-superuser; superuser dan BYPASSRLS melewati policy, sedangkan pemilik tabel biasanya juga melewatinya. Jangan sekadar mengaktifkan RLS tanpa konteks sesi dan pengujian kebocoran connection pool. [Dokumentasi PostgreSQL 17](https://www.postgresql.org/docs/17/ddl-rowsecurity.html).

Kebijakan panjang/passphrase merujuk [OWASP Authentication Cheat Sheet](https://cheatsheetseries.owasp.org/cheatsheets/Authentication_Cheat_Sheet.html). Ini bukan audit penetrasi eksternal; MFA, proteksi DDoS edge dan observabilitas produksi masih harus disediakan sesuai lingkungan deployment.

## Data per penerima

Pengguna memilih foto melalui Pengaturan. Browser membuat pratinjau persegi 192 piksel dari berkas hingga 5 MB. Server memeriksa format dan batas piksel, kemudian mengodekan ulang gambar ke WebP. SVG asli dan metadata berkas tidak disimpan. Rute foto profil menggunakan identitas sesi. Foto bengkel dapat dilihat tim dan hanya pemilik yang dapat mengubahnya. Respons gambar menggunakan `private, no-store`.

PostgreSQL menerapkan FORCE ROW LEVEL SECURITY pada Notification dan ModelJob. Server mengikat identitas akun ke transaksi melalui set_config lokal. Pengiriman dan pemeliharaan memakai konteks sistem di dalam transaksi server. Perubahan peran atau hubungan profil mencabut sesi dan membersihkan hasil lama. Pada modul bengkel bersama, pemeriksaan peran dan hubungan profil tetap dilakukan oleh server.
