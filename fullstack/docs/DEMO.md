# Skenario demo kepada tim dan UMKM

Gunakan database demo. Beri tahu peserta bahwa nama pelanggan, montir dan transaksi awal adalah simulasi. Siapkan dua tab: Kasir dan Analisis (sumber Operasional aplikasi). Tutup kas dilakukan paling akhir karena mengunci periode.

## Alur utama 12–15 menit

1. **Masuk (1 menit).** Login menggunakan akun admin. Jelaskan navigasi enam modul dan ringkasan dashboard. Ganti tema Clear/Tinted lalu kembali ke tema pilihan.
2. **Cari lokasi (1 menit).** Buka Stok & Lokasi, cari oli atau sparepart, filter rak/kategori. Pilih barang, tunjukkan stok, batas minimum, harga dan lokasinya. Buka peta rak, pilih rak dan lihat barang di dalamnya.
3. **Penerimaan barang (1 menit).** Pilih Barang masuk, isi jumlah 5, harga beli per unit, supplier, tanggal pembelian dan catatan. Simpan. Stok bertambah dan pengeluaran pembelian muncul di buku kas. Riwayat barang mencatat pergerakannya.
4. **Buat nota (2 menit).** Klik Buat nota baru, pilih barang, atur jumlah. Tambah jasa: nama servis, Ringan/Sedang/Berat, montir, biaya jasa dan ongkos. Isi pelanggan, nomor kendaraan dan catatan. Harga barang berasal dari server, ongkos tidak boleh melebihi subtotal jasa.
5. **Bagikan pekerjaan (1 menit).** Pilih montir yang tersedia atau hampir selesai, lalu pilih **Kirim pekerjaan ke montir**. Di perangkat montir, buka pemberitahuan tugas atau **Dasbor > Buka antrean saya**. Pilih **Mulai pekerjaan**, lalu **Tandai hampir selesai**. Periksa status yang sama di rincian nota kasir. Pilih **Selesaikan pekerjaan** setelah servis selesai. Nota bisa dibayar setelah semua jasa selesai.
6. **Pembayaran (1 menit).** Bayar nota, pilih tunai, masukkan uang diterima; tampilkan kembalian. Simpan. Buka nota dan Cetak/simpan PDF. Tautan nota memerlukan login, bukan tautan publik tanpa kontrol akses.
7. **Verifikasi lintas modul (2 menit).** Stok berkurang sesuai jumlah, kas masuk bertambah, pekerjaan/ongkos montir muncul, grafik dan 6 KPI analisis live diperbarui otomatis. Tunjukkan tab analisis tanpa menekan refresh. Filter periode/kategori untuk memeriksa populasi.
8. **Analisis referensi (1 menit).** Pilih Sintetis tim DS, periode 1 Januari 2024 sampai 31 Desember 2025, serta semua kategori dan status. Bandingkan angka dengan [dokumentasi data](DATA.md). Buka **Dashboard Streamlit** dari halaman Analisis. Untuk demonstrasi data langsung di Streamlit, gunakan instance yang telah dikonfigurasi tim dengan akses baca ke database bengkel dan akun OIDC yang terdaftar.
9. **Ongkos (1 menit).** Masuk sebagai pemilik dan buka Montir. Pilih montir bersiklus harian untuk demo hari ini. Tunjukkan perhitungan ongkos pekerjaan, penyesuaian minimum sesuai perjanjian dan bonus. Bayar setelah nota servis terkait lunas, lalu cocokkan pengeluaran dengan riwayat pembayaran. Untuk siklus mingguan atau bulanan, pilih periode selesai yang belum dibayar.
10. **Keuangan (1 menit).** Filter rentang, ganti harian/bulanan/tahunan, cari transaksi, unduh laporan PDF atau XLSX. Bandingkan total ekspor dengan periode dan filter yang sama di buku kas.
11. **Tutup kas (terakhir).** Hitung uang tunai fisik, isi nominal dan catatan selisih. Transfer/QRIS tidak termasuk uang tunai. Setelah ditutup, transaksi kas pada periode tersebut dan tanggal sebelumnya ditolak.

## Skenario tambahan

| Skenario                             | Hasil yang ditunjukkan                                                                                                                        |
| ------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------- |
| Barang kosong / jumlah melebihi stok | Pesan jelas dan tidak ada transaksi setengah tersimpan                                                                                        |
| Klik bayar dua kali / dua kasir      | Tidak terjadi pencatatan pembayaran atau pengurangan stok ganda                                                                               |
| Daftar anggota                       | Akun PENDING; pemilik mengaktifkan melalui Pengaturan                                                                                         |
| Akun montir                          | Stok dan lokasi, pekerjaan dan riwayat ongkos sendiri, foto profil, pesan dan notifikasi sesuai peran                                         |
| Foto profil                          | Setiap peran dapat memilih berkas, meninjau foto, menyimpan atau membatalkan. Pemilik juga dapat mengganti foto bengkel di Pengaturan sistem. |
| Pembukaan aplikasi                   | Splash tampil ketika tab pertama dibuka. Berpindah modul dan memuat ulang tab melanjutkan sesi.                                               |
| Modal                                | Escape menutup, fokus tetap di dialog, tombol utama jelas                                                                                     |
| Ponsel                               | KPI dapat digeser, navigasi bawah, ketuk item untuk rincian, kembali ke daftar                                                                |
| Asisten                              | Pertanyaan stok dijawab dengan konteks; fallback berlabel; topik di luar bengkel ditolak                                                      |
| Browser offline                      | Data lama tidak dianggap tersimpan; kegagalan ditampilkan, koneksi dicoba kembali                                                             |
| Stok kosong setelah filter           | Empty state mengarahkan pengguna untuk reset filter                                                                                           |

## 6 KPI dan 8 bagian visual

KPI: pendapatan, transaksi unik, unit terjual, estimasi profit kotor, margin, rata-rata nilai transaksi.

Visual: pendapatan kategori; top 10 item; proporsi stok; pemasukan/pengeluaran per bulan; transaksi per hari; kesibukan per jam; matriks keterkaitan; **Key Insight**. Insight dihitung dari data yang tampil. Rekomendasi stok dan bundling berada pada tab tersendiri tanpa menambah jumlah delapan visual di tab kinerja.

## Catat hasil demo, jangan mengarang outcome

Sediakan tabel: tanggal/peserta, tugas, waktu penyelesaian, berhasil/tidak, kesalahan, komentar peserta, perbaikan dan penanggung jawab. Ukur waktu pencarian barang, pembuatan nota dan pemahaman laporan. Minta PIC memberi skor kemudahan 1–5 serta alasan. Isi hasil hanya setelah sesi benar-benar berlangsung. MVP belum membuktikan penurunan kehabisan stok atau peningkatan omzet UMKM.

## Sidebar pesan dan privasi montir

Buka **Pemberitahuan** melalui ikon lonceng. Pilih **Habis** atau **Menipis** untuk memeriksa sisa stok, batas minimum dan rak barang. Pemberitahuan mengikuti peran pengguna.

Tutup panel, lalu pilih ikon percakapan **Asisten bengkel**. Coba “Barang apa yang perlu dipesan kembali?” untuk melihat daftar stok di dalam jawaban. Montir dapat menanyakan pekerjaan dan ongkosnya sendiri. Label pada jawaban menunjukkan sumbernya. Escape menutup panel dan mengembalikan fokus ke ikon pesan.

Di Pengaturan pemilik, pilih profil montir pada akun staf lalu setujui/simpan hubungan. Masuk dengan akun montir tersebut: hanya pekerjaan dan ongkos profilnya yang tampil; akun yang belum dihubungkan mendapatkan daftar kosong. Kasir tetap mengelola nota bengkel bersama sesuai hak tugasnya.

## Presentasi capstone selama sepuluh menit

| Waktu      | Bagian                              | Bukti yang ditampilkan                                                                                         |
| ---------- | ----------------------------------- | -------------------------------------------------------------------------------------------------------------- |
| 0:00-1:00  | Masalah bengkel dan pembagian peran | Pencarian rak, pencatatan nota dan rekap ongkos.                                                               |
| 1:00-3:30  | Alur kasir                          | Pilih barang dan montir, kirim pekerjaan, selesaikan servis dari akun montir, lalu terima pembayaran di kasir. |
| 3:30-5:00  | Alur operasional                    | Cocokkan stok, progres servis milik montir dan pemasukan di buku kas.                                          |
| 5:00-7:00  | Data Science                        | Bandingkan KPI sebelum dan sesudah pembayaran di aplikasi dan di Streamlit yang memakai basis data uji.        |
| 7:00-8:30  | AI Engineer                         | Tunjukkan versi model, hasil evaluasi dan contoh prediksi aktual setelah artefak tersedia.                     |
| 8:30-10:00 | Validasi dan hasil tim              | Tunjukkan umpan balik UMKM yang sudah diperoleh dan langkah tindak lanjut.                                     |
