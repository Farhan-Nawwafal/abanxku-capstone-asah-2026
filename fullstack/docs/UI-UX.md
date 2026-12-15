# Sistem desain dan antarmuka

YONK JAYA menggunakan navigasi konsisten untuk enam modul utama, panel daftar/detail untuk pekerjaan operasional, serta formulir yang dikelompokkan berdasarkan tugas. Tema Clear dan Tinted memakai palet terpisah dengan permukaan kaca transparan.

## Tata letak responsif

- Desktop: area kerja maksimal 1600px, navigasi kapsul, ringkasan KPI, filter, dan panel daftar/detail.
- Tablet: navigasi menempati baris tersendiri dan grid menyesuaikan ruang yang tersedia.
- Di ponsel, bilah bawah mengikuti tema Clear atau Tinted. Ikon halaman aktif sedikit terangkat dengan latar ungu. Nama halaman tetap sejajar dengan label lainnya. Pembaca layar mengenalinya melalui penanda `aria-current`. Mengarahkan penunjuk memberi garis bawah. Fokus papan ketik ditandai garis tepi. Saat membuka halaman melalui **Lainnya**, posisi terakhir menampilkan ikon dan nama halaman dengan panah untuk membuka kembali menu. Kasir memisahkan pemilihan barang dan rincian nota.
- Login dan pendaftaran: ilustrasi dan formulir berdampingan pada layar besar; formulir menjadi fokus pada layar kecil.

## Token visual

| Unsur                | Spesifikasi                                                                  |
| -------------------- | ---------------------------------------------------------------------------- |
| Tipografi            | Plus Jakarta Sans, disertakan lokal                                          |
| Warna                | Aksen violet, navy berlapis, latar biru/aqua; warna status disertai teks     |
| Permukaan            | Blur 64px dengan transparansi Clear/Tinted dan lapisan penyangga keterbacaan |
| Radius               | Kartu 28px, panel 32px, navbar dan tombol berbentuk kapsul                   |
| Spasi                | Skala 4/8/12/16/24/32/40/48/64                                               |
| Ikon                 | Lucide dengan label atau accessible name                                     |
| Motion               | Transisi singkat, hover ringan, dukungan reduced motion                      |
| Preferensi perangkat | Reduced transparency, safe-area, dan navigasi keyboard                       |

Radius elemen bersarang memperhitungkan border dan padding dari tepi luar. Radius anak tidak turun di bawah setengah radius induk dan beralih ke radius mandiri ketika jaraknya semakin jauh. Cekungan panel status diukur dari ukuran kapsul sebenarnya, termasuk ketika badge jumlah berubah.

## Interaksi dan aksesibilitas

Tombol aksi mempunyai target sentuh yang memadai. Formulir memakai label, petunjuk, status penyimpanan, dan pesan validasi yang terkait dengan input. Aksi pembatalan, pengarsipan, dan tutup kas meminta konfirmasi yang menjelaskan akibatnya.

Dialog memiliki judul, focus trap, tombol tutup, dukungan Escape, dan pengembalian fokus. Scrollbar modal disembunyikan tanpa menghilangkan gulir. Panel Pemberitahuan berada di kanan desktop dan memenuhi layar ponsel. Panel menampilkan stok yang perlu perhatian serta pemberitahuan akun. Ikon percakapan **Asisten bengkel** di bilah atas langsung membuka panel percakapan. Daftar stok muncul dalam jawaban saat pengguna menanyakan stok kritis atau kebutuhan restok. Pertanyaan yang gagal dikirim tetap tersedia untuk dicoba kembali.

Tabel dan grafik menyediakan label, satuan, serta keterangan sumber. Heatmap dapat digeser tanpa melebarkan halaman. Kontras, overflow, dan interaksi keyboard diperiksa melalui [suite pengujian](QA.md).

## State aplikasi

Komponen mencakup keadaan memuat, kosong, validasi gagal, menyimpan, sukses, dan kegagalan koneksi. Nota memiliki status draf, selesai, lunas, atau batal. Status stok, kas tertutup, akun menunggu persetujuan, dan koneksi realtime ditampilkan secara eksplisit.

Lihat [galeri antarmuka](previews/index.html) untuk render desktop, tablet, ponsel, modal, dan kedua tema. Semua identitas pada galeri berasal dari data demonstrasi.
