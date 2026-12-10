# Integrasi bengkel

## Model stok tim AI Engineer

Jalankan implementasi FastAPI tim AE pada loopback atau jaringan privat Compose dengan nama layanan `ae-model`. Atur `MODEL_SERVICE_URL` pada aplikasi dan worker, lalu jalankan `npm run model:worker`. Endpoint yang diperlukan sesuai kontrak tim adalah sebagai berikut.

| Operasi                      | Kegunaan                                                                                                                            |
| ---------------------------- | ----------------------------------------------------------------------------------------------------------------------------------- |
| GET /health                  | Memeriksa `status`, `model_loaded` dan `genai_configured`.                                                                          |
| GET /model/info              | Melihat informasi versi dari layanan.                                                                                               |
| POST /predict/demand         | Menghasilkan prediksi permintaan untuk pekan target.                                                                                |
| POST /predict/laris          | Menghitung probabilitas laris untuk barang.                                                                                         |
| POST /recommend/restock      | Menghasilkan rekomendasi pengadaan per barang.                                                                                      |
| POST /generate/stock-summary | Kontrak opsional untuk ringkasan beberapa barang. Penggunaan penyedia generatif eksternal memerlukan keputusan tersendiri dari tim. |
| POST /generate/key-insights | Menyusun paragraf dari angka agregat pada filter Analisis yang dipilih pemilik. |

Di **Analisis > Kinerja bengkel > Key Insight**, pemilik langsung melihat ringkasan dari angka transaksi. Dengan memilih **Buat ringkasan dengan AI**, pemilik meminta server menghitung ulang periode, kategori, dan status yang dipilih. Server mengirim KPI, kategori, item, waktu ramai, dan pasangan pembelian ke layanan privat AE. Data pelanggan, nomor kendaraan, dan nomor nota tetap berada di sistem bengkel. Hasil hanya berlaku untuk filter dan versi data tersebut.

Ketua menempatkan versi layanan AE yang menyediakan `POST /generate/key-insights` pada jaringan internal, mengisi `MODEL_SERVICE_URL` di server, lalu membuat ulang kontainer aplikasi. Commit fullstack `984170d` menambahkan pemanggil layanan. Implementasi FastAPI pasangannya terdapat pada commit tim `7655641`. Untuk memasang versi yang cocok, unduh `ae-engineer.zip` dari rilis fullstack atau ambil folder `ae-engineer` dari commit tersebut. Lihat [sumber layanan AE yang kompatibel](https://github.com/Farhan-Nawwafal/abanxku-capstone-asah-2026/tree/76556413413f5ce386a06cd38bb145e16f43e278/ae-engineer).

Dari folder `ae-engineer`, buat lingkungan Python terpisah, pasang dependensi dengan `python -m pip install -r requirements.txt`, lalu jalankan `python -m uvicorn api.main:app --host 127.0.0.1 --port 8000` untuk pengujian lokal. Gunakan `http://127.0.0.1:8000` jika Next.js dan AE berjalan pada mesin yang sama di luar Docker. Dalam Compose, layanan AE perlu mendengarkan pada antarmuka kontainernya dan satu jaringan privat dengan aplikasi dan worker. Gunakan nama layanan `ae-model` dan URL internal `http://ae-model:8000`. Tim AE mengelola pengaturan penyedia generatif pada layanan tersebut.

Untuk memeriksa hasilnya, pilih periode yang berisi transaksi, buat ringkasan, lalu ubah kategori. Ringkasan baru harus mengikuti kategori yang dipilih. Respons `sumber_teks` menyatakan apakah layanan memakai Gemini atau ringkasan otomatis. Jika layanan terputus, pemilik tetap dapat membaca ringkasan angka dan mencoba kembali.

Worker memproses perubahan stok untuk SKU yang berubah. Pertanyaan tentang stok menggunakan maksimal lima barang aktif dengan stok paling sedikit. Fitur dihitung dari unit pada nota lunas, dengan pekan Senin sampai Minggu dalam WIB. Delapan pekan lengkap disusun dari yang terlama. Pekan lengkap tanpa penjualan bernilai nol. Rata-rata historis dihitung sejak pekan penjualan pertama hingga pekan lengkap terakhir. Contoh kontrak dipakai sebagai asumsi pengadaan awal, dengan waktu tunggu satu pekan dan cakupan empat pekan.

Hasil menyertakan identitas model dari layanan. SKU dan pekan respons diverifikasi sebelum penyimpanan. Temuan stok dikirim ke penerima melalui antrean dan lonceng. Pertanyaan mengenai gaji atau kas memakai data operasional sesuai peran. Bobot model, evaluasi eksperimen, dan layanan inferensi disediakan tim AI Engineer.

## Adapter lokal tambahan

AI Engineer menyediakan artefak, versi, runtime dan hasil evaluasi model. Adapter menerima satu objek JSON UTF-8 melalui stdin dan menulis satu objek JSON ke stdout. Kontrak versi 1 mendukung pertanyaan interaktif dan kejadian operasional. Model dapat dikembangkan dalam bahasa apa pun yang mendukung aliran tersebut.

Contoh input kejadian:

```json
{
  "version": "1",
  "actor": { "role": "MECHANIC", "mechanicId": "contoh" },
  "event": {
    "category": "stok",
    "severity": "warning",
    "title": "Stok menipis",
    "body": "Sisa dua unit di rak A."
  }
}
```

Pertanyaan interaktif mengirim `prompt` dan `context` dengan data yang diizinkan untuk akun peminta. Output memuat versi model, jawaban teks, dan paling banyak lima temuan.

```json
{
  "version": "1",
  "modelVersion": "contoh-v1",
  "answer": "Periksa stok fisik di rak A.",
  "findings": [
    {
      "category": "stok",
      "severity": "warning",
      "title": "Periksa rak A",
      "body": "Cocokkan stok tercatat dengan stok fisik."
    }
  ]
}
```

Atur `MODEL_EXECUTABLE` ke path absolut adapter milik operator dan `MODEL_ARGS` ke array JSON argumen. Jalankan `npm run model:worker` bersama server. Pada Compose, gunakan profil `model` dan image worker yang menyertakan runtime model. Folder models pada host terpasang hanya-baca di /models. Server memilih penerima dan menyaring modul sesuai peran. Worker membatasi waktu proses 30 detik, total output 128 KiB, dan percobaan tiga kali. Gunakan adapter tepercaya serta akun sistem dengan akses minimum.

Saat model belum terpasang, aplikasi menggunakan ringkasan aturan stok dan konteks pekerjaan sesuai peran. Pemberitahuan operasional tetap tersedia melalui lonceng. Setelah adapter dipasang, worker memproses pekerjaan tertunda dan menyampaikan temuan ke penerima yang berhak. Tim AI Engineer menentukan artefak, versi dan hasil evaluasi model. Tim Data Science mengelola dashboard Streamlit.

## Email

SMTP mengirim tautan pemulihan kata sandi. Konfigurasi dan perbedaan mode pengembangan/produksi dijelaskan di [SETUP.md](SETUP.md). Token reset tidak dikirim melalui respons API publik.

## Dashboard eksternal

Pada halaman Analisis, tombol Dashboard Streamlit membuka dashboard tim di dalam dialog. Tautan tab baru tersedia untuk login terpisah atau browser yang membatasi cookie lintas situs. Pemilik dapat mengganti tujuan melalui Pengaturan sistem. Domain eksternal lain dibuka di tab baru. Koneksi PostgreSQL, izin pembaca dan konfigurasi OIDC ada pada [panduan Streamlit](STREAMLIT.md).

## Pembayaran

Tunai, transfer, dan QRIS merupakan metode pencatatan pelunasan. Integrasi payment gateway dan verifikasi dana otomatis tidak termasuk versi saat ini.
