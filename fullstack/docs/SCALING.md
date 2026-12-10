# Kapasitas, cache dan operasional

YONK JAYA ditujukan untuk operasional satu bengkel. Kapasitas ditentukan oleh ukuran data, pola transaksi, resource server, dan konfigurasi PostgreSQL. Suite pengujian menyertakan workload fixture 100 sesi, 100 koneksi SSE, dan 500 pembacaan API; hasil aktual tersedia pada artifact `qa-results` di GitHub Actions. Workload tersebut mengukur pembacaan dari sesi yang sudah aktif, bukan login simultan atau soak test produksi.

## Batas resource

- Pool PostgreSQL maksimum 10 koneksi per proses Node; satu koneksi tambahan untuk LISTEN bersama. Heartbeat SSE melakukan satu kueri batch, bukan satu kueri per tab. Setiap replika mendengar NOTIFY dari database yang sama.
- Maksimal 128 request API aktif per proses. Request berlebih mendapat 503/Retry-After; batas frekuensi per akun tersimpan atomik di PostgreSQL dan menghasilkan 429/Retry-After. Ini mengurangi beban internal, tetapi serangan volumetrik harus ditangani sebelum aplikasi.
- SSE maksimal 1.000 stream per proses dan lima tab per akun. Antrean tiap stream terbatas; sesi dicabut terdeteksi pada heartbeat berikutnya (maksimal sekitar 20 detik). API biasa selalu memeriksa sesi saat request.
- Akuisisi transaksi dibatasi 10 detik, eksekusi transaksi dan statement timeout 15 detik; stok/pembayaran memakai transaksi dan constraint. Snapshot menghitung KPI seluruh populasi, meskipun halaman nota menampilkan 20 baris. Pemberitahuan frontend digabung selama 180ms dan tidak memuat ulang tab tersembunyi.

Dengan N replika, anggarkan paling sedikit `N × (10 pool + 1 LISTEN)` ditambah koneksi migrasi, backup, pemantauan dan cadangan administrator. Jangan menaikkan replika tanpa meninjau max_connections. [Panduan node-postgres](https://node-postgres.com/guides/pool-sizing).

## Cache, CDN dan database

| Konten                                           | Kebijakan                                                                                              |
| ------------------------------------------------ | ------------------------------------------------------------------------------------------------------ |
| `/_next/static/*` ber-hash, font dan aset publik | Dapat dilayani CDN; gunakan cache immutable untuk aset ber-hash                                        |
| `/api/*`, HTML/RSC akun, nota, profil            | Bypass CDN/shared cache; no-store pada API; jangan cache berdasarkan URL saja                          |
| SSE                                              | Tidak dicache dan tidak dibuffer; koneksi panjang harus didukung proxy                                 |
| Stok, pembayaran, kas, otorisasi                 | Query database otoritatif; tidak memakai cache yang dapat membuat keputusan berdasarkan stok/sesi lama |
| Analisis historis                                | Dataset tetap server-side; jangan mencampurkannya dengan analisis operasional live                     |

PostgreSQL menangani pembatasan permintaan pada konfigurasi dasar. Untuk memakai penghitung Redis bersama antar-replika, nyalakan layanan internal dengan `docker compose --env-file .env.production -f compose.production.yml --profile redis up -d redis`, lalu atur `RATE_LIMIT_REDIS_URL=redis://redis:6379/0` di environment aplikasi dan buat ulang kontainer aplikasi. Setiap kunci menyimpan hash identitas dan kedaluwarsa setelah 15 menit. Saat Redis yang dipilih gagal, permintaan terkait menerima 503. Layanan Redis hanya terhubung ke jaringan backend. Gunakan autentikasi dan TLS untuk Redis terkelola di luar jaringan privat.

Worker model dapat memakai BullMQ dengan `MODEL_QUEUE_REDIS_URL=redis://redis:6379/1` di environment worker dan profil Compose `model`. Aktifkan profil ini setelah adapter model tersedia. Scheduler mengirim sinyal untuk mengambil pekerjaan yang telah tercatat di PostgreSQL. Klaim baris, penerima dan hasil tetap tersimpan dalam transaksi database. CI menguji penghitung paralel dan pengiriman pekerjaan terjadwal.

## Reverse proxy dan rate limit edge

Gunakan Nginx Proxy Manager sebagai reverse proxy. Tempatkan definisi zone pada konteks `http` (konfigurasi custom Nginx), bukan langsung pada kolom Advanced yang berada dalam konteks server:

```nginx
limit_req_zone $binary_remote_addr zone=yonk_per_ip:10m rate=10r/s;
limit_req_zone $server_name zone=yonk_total:10m rate=100r/s;
limit_conn_zone $binary_remote_addr zone=yonk_connections:10m;
```

Pada server/location aplikasi yang sesuai:

```nginx
client_max_body_size 64k;
client_body_timeout 10s;
limit_req zone=yonk_per_ip burst=30 nodelay;
limit_req zone=yonk_total burst=150 nodelay;
limit_req_status 429;
limit_conn yonk_connections 30;
proxy_buffering off;
proxy_cache off;
proxy_read_timeout 3600s;
```

Angka tersebut adalah titik awal konfigurasi, belum hasil sizing VPS. Uji NAT banyak staf, login, reload dan SSE; sesuaikan burst agar tidak menolak pengguna sah. Jalankan `nginx -t` sebelum reload. Bila memakai CDN, percaya header IP hanya dari rentang proxy/CDN yang terverifikasi; jangan menerima X-Forwarded-For bebas dari internet. Tutup port 3000/5432 dan arahkan semua trafik melalui proxy. [Dokumentasi Nginx limit_req](https://nginx.org/en/docs/http/ngx_http_limit_req_module.html).

## Load balancing dan pengukuran berikutnya

Sesi, rate limit dan data ada di PostgreSQL sehingga tidak bergantung sticky session. Replika harus memakai APP_URL, database dan image SHA yang sama; SSE perlu graceful drain saat rolling restart. LISTEN memerlukan koneksi session/direct, bukan transaction pooling PgBouncer. Konfigurasi load balancer harus diuji pada lingkungan deployment.

Sebelum rilis: jalankan ulang workload dengan ukuran data nyata, kemudian soak test; catat throughput, p50/p95/p99, CPU/RAM, event-loop lag, pool wait, active connections, query lambat dan 429/503/5xx. Tentukan SLO dan alert berdasarkan VPS. Uji restore backup, database tidak tersedia, reconnect SSE, dan migrasi kompatibel versi lama. Readiness hijau diperlukan, tetapi tidak menggantikan pemeriksaan alur login–nota–analisis di domain produksi.

Bersihkan Session/PasswordReset/LoginAttempt kedaluwarsa melalui job administrator terjadwal dengan penghapusan bertahap. Jangan menghapus audit atau data transaksi tanpa kebijakan retensi yang disepakati.
