# Kamus data operasional

Pemetaan ini mencakup kedua lembar kamus data tim Data Science. Kasir memilih barang, pelanggan, jasa, montir, jumlah, dan metode pembayaran. Pemilik mengelola katalog, pembelian, pengeluaran, dan pembayaran montir. Montir dapat memperbarui pekerjaan yang ditugaskan kepadanya. Server menetapkan ID, akun pencatat, dan waktu simpan. Pengguna tidak perlu mengetik ulang nilai yang dapat dihitung dari nota.

## Lembar data_bengkel_clean

| Tabel sumber            | Kolom kamus data                                           | Asal nilai di aplikasi                                                                                                                                                               |
| ----------------------- | ---------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| barang_clean            | `id`, `created_at`, `updated_at`                           | ID barang serta waktu pembuatan dan perubahan pada `Product`.                                                                                                                        |
| barang_clean            | `kode_barang`, `nama`, `kategori`, `lokasi`                | Kode inventaris, nama, kategori, dan rak pada formulir barang.                                                                                                                       |
| barang_clean            | `harga_beli`, `harga_jual`, `stok_minimum`                 | Harga beli, harga jual, dan batas minimum. Penerimaan berikutnya memperbarui harga pokok rata-rata tertimbang.                                                                       |
| barang_clean            | `stok_awal`                                                | Jumlah pada gerakan pertama berjenis `INITIAL`. Saldo terkini ada pada `Product.stock`.                                                                                              |
| pekerjaan_servis_clean  | `id`, `transaksi_detail_id`                                | Baris jasa pada `SaleLine` mewakili satu pekerjaan. Kedua kolom merujuk ke ID baris yang sama.                                                                                       |
| pekerjaan_servis_clean  | `montir_id`, `deskripsi_pekerjaan`, `ongkos_montir`        | Montir, nama jasa, dan ongkos pada rincian nota.                                                                                                                                     |
| pekerjaan_servis_clean  | `status`, `created_at`                                     | Status per pekerjaan di `SaleLine.progress`. Waktu pembuatannya mengikuti nota karena baris dan nota dibuat dalam satu transaksi.                                                    |
| pekerjaan_servis_clean  | `penggajian_id`                                            | Untuk nota lunas, cocokkan ID montir dan tanggal pelunasan WIB dengan `WageDay.paymentId`. Kosong sampai periode dibayar.                                                            |
| pembelian_stok_clean    | `id`, `users_id`, `created_at`                             | ID penerimaan berjenis `IN`, akun pencatat dari sesi dan waktu simpan pada `StockMovement`. Satu penerimaan mencatat satu jenis barang.                                              |
| pembelian_stok_clean    | `tanggal`, `supplier`, `total_pembelian`                   | Tanggal pembelian, supplier, serta jumlah diterima × harga beli per unit. Pengeluaran pembelian bernilai positif terhubung melalui `CashEntry.purchaseMovementId`.                    |
| pengeluaran_clean       | `id`, `users_id`, `created_at`                             | ID entri kas keluar, akun pencatat, dan waktu simpan.                                                                                                                                |
| pengeluaran_clean       | `tanggal`, `kategori`, `keterangan`, `nominal`             | Tanggal buku kas, kategori, uraian, dan nilai rupiah pada `CashEntry`. Pembelian dan ongkos menghasilkan entri otomatis.                                                             |
| penggajian_montir_clean | `id`, `montir_id`, `tanggal`, `created_at`                 | ID pembayaran, ID montir, akhir periode, dan waktu pencatatan pembayaran pada `WagePayment`. Tanggal kas keluar tersimpan di buku kas.                                               |
| penggajian_montir_clean | `total_ongkos`, `tambahan`, `total_bayar`                  | Ongkos yang diperoleh, bonus, dan jumlah yang dibayarkan. Total bayar memakai nilai yang lebih tinggi antara ongkos yang diperoleh dan jaminan minimum, ditambah bonus.              |
| penggajian_montir_clean | `status_bayar`                                             | Bukti pembayaran dan rincian hari yang dibayar menunjukkan periode lunas. Periode yang belum dibayar ditampilkan pada perhitungan ongkos montir.                                     |
| pergerakan_stok_clean   | `id`, `barang_id`, `tanggal`                               | ID pergerakan, barang yang terkait, dan waktu pencatatan pada `StockMovement`.                                                                                                       |
| pergerakan_stok_clean   | `jenis`, `jumlah`                                          | Jenis dan kuantitas gerakan. Pengeluaran bertanda negatif di buku stok. Untuk data dengan kolom arah terpisah, gunakan nilai mutlak jumlah.                                          |
| pergerakan_stok_clean   | `sumber_tipe`, `sumber_id`                                 | Gerakan keluar mengacu pada transaksi lewat `reference = Sale.number` yang unik. Gerakan masuk mengacu pada ID penerimaan. Sistem juga mengenal pencatatan awal dan perpindahan rak. |
| transaksi_clean         | `id`, `users_id`, `nama_pelanggan`                         | ID nota, akun pembuat dari sesi, dan nama pelanggan pada `Sale`.                                                                                                                     |
| transaksi_clean         | `tanggal`, `created_at`, `updated_at`                      | Hari operasional saat nota dibuat, waktu pembuatan, dan waktu perubahan terakhir. Pembukuan pendapatan memakai waktu pelunasan `paidAt`.                                             |
| transaksi_clean         | `total`, `status`, `catatan`                               | Jumlah setelah diskon, status nota, dan catatan kasir. Status servis selesai dan status pembayaran lunas dibedakan.                                                                  |
| transaksi_detail_clean  | `id`, `transaksi_id`, `barang_id`                          | ID baris, ID nota, serta ID barang. Baris jasa tidak memiliki ID barang.                                                                                                             |
| transaksi_detail_clean  | `nama_item`, `jenis`, `jumlah`, `harga_satuan`, `subtotal` | Nama pada saat penjualan, jenis barang atau jasa, jumlah, harga per unit, serta jumlah × harga per unit sebelum diskon nota.                                                         |

## Lembar df_master_bengkel

Satu baris mewakili satu rincian nota.

| Kolom kamus data                                                             | Asal nilai                                                                                                                                    |
| ---------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------- |
| `detail_id`, `transaksi_id`, `tanggal`, `nama_pelanggan`, `status_transaksi` | Baris nota dan nota induknya.                                                                                                                 |
| `barang_id`, `kode_barang`, `lokasi_rak`                                     | ID barang pada baris serta kode dan lokasi pada katalog. Rak adalah lokasi saat katalog dibaca.                                               |
| `nama_item`, `jenis_item`, `kategori`, `jumlah`                              | Nama, jenis, kategori, dan jumlah yang disimpan saat nota dibuat.                                                                             |
| `harga_beli`, `harga_jual`, `subtotal`                                       | Harga pokok dan harga jual yang tersimpan pada baris nota, serta subtotal sebelum diskon.                                                     |
| `estimasi_profit_kotor`                                                      | Subtotal dikurangi jumlah × harga pokok. KPI penjualan aktual memperhitungkan diskon nota secara proporsional dan hanya mengambil nota lunas. |
| `stok_awal`, `stok_minimum`                                                  | Gerakan stok awal dan batas minimum katalog.                                                                                                  |

## Data terdahulu dan akses

Penerimaan lama mempertahankan catatan yang sudah ada. Supplier, harga per unit, dan akun pencatat yang tidak dapat ditentukan secara pasti dari catatan lama tetap kosong. Riwayat sintetis di arsip tim dan transaksi PostgreSQL memiliki ID masing-masing. Dasbor Streamlit memakai ringkasan penjualan, tanpa hak baca atas nama pelanggan, akun pengguna, atau tabel gaji. [Definisi metrik](DATA.md) · [Koneksi Streamlit](STREAMLIT.md)
