# Dasbor Bengkel Terus Jaya Motor

Dasbor Streamlit milik tim menyajikan laporan DS dalam tema terang YONK JAYA. Grafik dan tabel memakai arsip penjualan yang sudah direkonsiliasi. Pemilik aktif juga dapat melihat transaksi serta persediaan dari database bengkel.

| Data | Sumber dan akses |
| --- | --- |
| Arsip 2024 sampai 2025 | Data sintetis dalam `data/historical-analytics.json`. Pengunjung dapat memeriksa indikator, memilih tanggal, kategori, barang, atau status, dan membaca rincian penjualan. |
| Arsip dan penjualan baru | Pemilik dapat menelusuri arsip sampai 31 Desember 2025 dan nota operasional yang dibayar mulai 1 Januari 2026 WIB dalam satu laporan. Filter barang menghitung jumlah nota berbeda yang memuat barang itu. |
| Penjualan operasional | Nota lunas pada PostgreSQL, menurut waktu pembayaran WIB. Diskon dan HPP mengikuti rincian saat pelunasan. Pengelola memakai login PostgreSQL khusus baca dan login Google Pemilik. |
| Persediaan saat ini | SKU aktif, lokasi, harga dan saldo terakhir dari skema `workshop_reporting`. Saldo ini diperbarui setelah transaksi bengkel. |

Dalam repositori pribadi, jalankan aplikasi dari akar proyek. Dalam repositori grup, mulai dari direktori `fullstack/`.

```sh
python -m pip install -r streamlit/requirements.txt
python -m streamlit run streamlit/app.py --server.address 127.0.0.1
```

Pada ZIP mandiri, jalankan dari folder hasil ekstraksi dan gunakan `requirements.txt` serta `app.py` di akar. Mulailah dengan [dasbor lokal](http://127.0.0.1:8501/) dan cocokkan **7.770 nota** serta **pendapatan Rp4.637.507.712** untuk periode penuh arsip.

Langkah membuat aplikasi Cloud baru, menghubungkannya ke halaman Analisis, mengatur akses Pemilik, serta menguji satu nota terdapat dalam [panduan pemasangan](https://github.com/alzakki624-afk/yonk-jaya/blob/main/docs/SERAH-TERIMA-STREAMLIT.md). ZIP juga menyertakan salinan panduan tersebut sebagai `SERAH-TERIMA-STREAMLIT.md`.
