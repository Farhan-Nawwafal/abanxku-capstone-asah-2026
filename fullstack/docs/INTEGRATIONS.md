# Integrasi bengkel

## Model stok tim AI Engineer

Layanan tim AE tersedia di [alamat pemeriksaan model](https://abanxku-capstone-asah-2026-liard.vercel.app/health). Untuk produksi Vercel pada `https://yonk-jaya.vercel.app`, server memakai layanan ini bila pengelola belum menetapkan konfigurasi model. Pengaturan yang sudah ada diutamakan. URL kosong secara eksplisit menonaktifkan sambungan HTTP. Di lingkungan lain, periksa alamat dan izin pengiriman data sebelum menyalin konfigurasi dari `.env.example`.

Hasil yang lolos pemeriksaan disimpan di `ModelJob` untuk akun yang meminta ringkasan atau prediksi. **Asisten bengkel → Riwayat jawaban** menampilkan hingga 20 hasil selama tujuh hari untuk peran yang sama. Sumber Gemini dan ringkasan cadangan dibedakan. Jika penyimpanan gagal, periksa pesan di layar. [Dokumentasi AI Engineer](AI-ENGINEERING.md)

Pada produksi Vercel dengan `APP_URL=https://yonk-jaya.vercel.app`, aplikasi menggunakan alamat tim ketika URL dan host model belum diatur serta tidak ada token atau program model lain. URL yang sengaja diisi dengan teks kosong menonaktifkan panggilan HTTP tersebut. Untuk salinan lokal, worker, atau server sendiri, atur `MODEL_SERVICE_URL` pada lingkungan yang akan memakai layanan AE. Pada satu mesin, gunakan loopback. Pada jaringan privat Compose, gunakan nama layanan `ae-model`. Untuk layanan AE terpisah, gunakan URL HTTPS serta nama host persis pada `MODEL_SERVICE_ALLOWED_HOST`. Jika gateway AE memeriksa token Bearer, simpan token yang sesuai pada `MODEL_SERVICE_TOKEN` di kedua layanan.

Di Vercel, pertanyaan prediksi stok langsung diproses dalam permintaan web. Pada server biasa, jalankan `npm run model:worker` untuk antrean prediksi stok. Setelah penyimpanan stok atau pelunasan berhasil di Vercel, aplikasi memproses antrean prediksi untuk barang terkait menggunakan `after()`. Pengguna menerima hasil penyimpanan terlebih dahulu. Pertanyaan asisten dan pekerjaan SKU lain tetap terpisah.

Buka **Pengaturan → Koneksi layanan → Periksa koneksi** sebagai Pemilik. **Prediksi stok otomatis** menunjukkan jumlah barang aktif yang siap dianalisis, antrean, hasil tersimpan, hasil tanpa prediksi, dan kegagalan. Periksa juga tanggal, SKU, serta hak penerima notifikasi. Angka tugas dapat melebihi jumlah barang karena setiap penerima mendapat hasil sendiri.

Satu permintaan membatasi pengambilan pada 32 tugas dan dua proses paralel. Setelah 20 detik proses berhenti mengambil tugas berikutnya. Batas durasi fungsi hosting tetap berlaku. Untuk volume besar atau pemulihan setelah layanan terganggu, jalankan `npm run model:worker` di server persisten atau `npm run model:worker -- --once` untuk satu putaran. Gunakan database dan alamat model yang sama. Klaim tugas memakai UTC. Pembaruan stok tetap dapat dilihat di Streamlit walaupun prediksi belum selesai. Panduan asisten memakai koneksi HTTP langsung di kedua lingkungan.

| Operasi                      | Kegunaan                                                                                                                            |
| ---------------------------- | ----------------------------------------------------------------------------------------------------------------------------------- |
| GET /health                  | Memeriksa `status`, `model_loaded`, `genai_configured`, `intent_model_loaded`, dan `rag_loaded`. |
| POST /assistant/chat         | Mengelompokkan pertanyaan panduan, mencari rujukan, dan menyusun jawaban. |
| GET /model/info              | Melihat informasi versi dari layanan.                                                                                               |
| POST /predict/demand         | Menghasilkan prediksi permintaan untuk pekan target.                                                                                |
| POST /predict/laris          | Menghitung probabilitas laris untuk barang.                                                                                         |
| POST /recommend/restock      | Menghasilkan rekomendasi pengadaan per barang.                                                                                      |
| POST /generate/stock-summary | Menjawab permintaan ringkasan stok dengan rekomendasi beberapa barang. Layanan AE menyediakan ringkasan otomatis saat Gemini tidak digunakan. |
| POST /generate/key-insights | Menyusun paragraf dari angka agregat pada filter Analisis. Aplikasi juga menyusun paragraf dari transaksi. |

Di **Analisis > Kinerja bengkel > Key Insight**, pemilik langsung melihat ringkasan dari angka transaksi. Dengan memilih **Buat ringkasan dengan AI**, pemilik meminta server menghitung ulang periode, kategori, dan status yang dipilih. Server mengirim KPI, kategori, item, waktu ramai, dan pasangan pembelian ke layanan privat AE. Data pelanggan, nomor kendaraan, dan nomor nota tetap berada di sistem bengkel. Hasil hanya berlaku untuk filter dan versi data tersebut.

Jika layanan mengembalikan HTTP 404 atau 405 untuk `/generate/key-insights`, halaman Analisis menggunakan narasi aplikasi berdasarkan filter aktif dan menampilkan sumbernya. Tim dapat mengaktifkan narasi model jika versi yang mereka terapkan juga menyediakan ekstensi tersebut. [Kontrak layanan AE](https://github.com/Farhan-Nawwafal/abanxku-capstone-asah-2026/tree/258efd2/ae-engineer)

Di **Asisten bengkel**, pilih “Bagaimana menentukan jumlah restok?” atau ketik “Apa arti prediksi permintaan?”. Server mengirim pertanyaan baku sesuai topik beserta `top_k: 1`. Hanya jawaban dengan topik dan rujukan yang cocok yang ditampilkan. Label **AI · Panduan bengkel** menandai jawaban generatif. **Panduan bengkel** menandai kutipan layanan AE. **Panduan aplikasi** menandai bantuan lokal saat rujukan tidak sesuai atau layanan belum siap. Pertanyaan tentang lokasi dan stok aktual memakai katalog aktif PostgreSQL. Data arsip sintetis tidak dapat menggantikan jumlah stok berjalan.

Di **Pengaturan → Koneksi layanan → Periksa koneksi**, pemilik dapat memeriksa waktu baca PostgreSQL, respons server Streamlit, izin pembaca tujuh sumber laporan, kesiapan AI dan antrean prediksi. Jika belum ada tugas stok dalam 24 jam terakhir, aplikasi menguji prediksi dengan satu barang contoh. **Lulus uji contoh** berarti layanan mengembalikan hasil yang valid. Uji ini tidak menambah barang, tugas atau notifikasi. Periksa kembali setelah perubahan stok yang nyata untuk melihat hasil pemrosesan antrean.

Pemeriksaan GenAI membaca kembali paling banyak 20 jawaban dalam tujuh hari terakhir dari akun Pemilik yang sedang masuk. Hanya jawaban `gemini` dan `gemini_rag` yang dihitung. Waktu terakhir memberi bukti kapan jawaban tersimpan. Jika belum ada hasil, ajukan satu pertanyaan di Asisten, periksa sumber jawabannya, lalu ulangi pemeriksaan. Jawaban berbasis aturan tidak dihitung sebagai hasil Gemini.

Di modal Analisis, setelah akses disetujui, perubahan data bengkel memberi tahu laporan aktif agar membaca ulang PostgreSQL. Pesan hanya berisi jenis sinyal dan kode verifikasi sesi. Streamlit tetap memeriksa hak akses. Laporan operasional juga memeriksa perubahan setiap 15 detik dan persediaan setiap 2 detik. Arsip menggunakan periode historis tetap.

Buka **Analisis** untuk memeriksa sesi dan isi laporan. Kesiapan AI menurut `/health` menunjukkan komponen yang dikonfigurasi. Ajukan pertanyaan panduan untuk memeriksa sumber jawaban sebenarnya, karena konfigurasi saja belum membuktikan bahwa Gemini dapat merespons.

Dari folder `ae-engineer`, buat lingkungan Python terpisah, pasang dependensi dengan `python -m pip install -r requirements.txt`, lalu jalankan `python -m uvicorn api.main:app --host 127.0.0.1 --port 8000` untuk pengujian lokal. Gunakan `http://127.0.0.1:8000` jika Next.js dan AE berjalan pada mesin yang sama di luar Docker. Dalam Compose, layanan AE perlu mendengarkan pada antarmuka kontainernya dan satu jaringan privat dengan aplikasi dan worker. Gunakan nama layanan `ae-model` dan URL internal `http://ae-model:8000`. Tim AE mengelola pengaturan penyedia generatif pada layanan tersebut.

Untuk memeriksa hasilnya, pilih periode yang berisi transaksi, buat ringkasan, lalu ubah kategori. Ringkasan baru harus mengikuti kategori yang dipilih. Respons `sumber_teks` menyatakan apakah layanan memakai Gemini atau ringkasan otomatis. Jika layanan terputus, pemilik tetap dapat membaca ringkasan angka dan mencoba kembali.

Worker memproses perubahan stok untuk SKU yang berubah. Pengguna dapat menanyakan SKU atau nama barang aktif, misalnya “Berapa permintaan SKU BRG-001 pekan ini?” Nama di antara tanda petik dapat memuat ukuran atau istilah khusus. Jika beberapa nama cocok, asisten menampilkan pilihan SKU. Untuk pertanyaan umum, model memeriksa maksimal lima barang aktif dengan stok paling sedikit.

Model menggunakan penjualan dari nota lunas selama delapan pekan lengkap sebelum Senin awal pekan target, dalam WIB. Data disusun dari pekan terlama. Pekan lengkap tanpa penjualan bernilai nol. Rata-rata historis dihitung sejak pekan penjualan pertama hingga pekan lengkap terakhir. Permintaan dan peluang laris dapat dihitung untuk pekan ini atau pekan lalu dengan atribut katalog saat ini. Prediksi untuk pekan depan tersedia setelah penjualan pekan berjalan lengkap. Rekomendasi pengadaan memakai stok saat ini, waktu tunggu satu pekan, dan cakupan empat pekan.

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

Pada halaman Analisis, tombol Dashboard Streamlit membuka dashboard tim di dalam dialog. Tautan tab baru tersedia untuk login terpisah atau browser yang membatasi cookie lintas situs. Pemilik dapat mengganti tujuan melalui Pengaturan sistem. Domain eksternal lain dibuka di tab baru. Koneksi PostgreSQL, izin pembaca dan konfigurasi OIDC ada pada [panduan Streamlit](SERAH-TERIMA-STREAMLIT.md).

## Pembayaran

Tunai, transfer, dan QRIS merupakan metode pencatatan pelunasan. Integrasi payment gateway dan verifikasi dana otomatis tidak termasuk versi saat ini.
