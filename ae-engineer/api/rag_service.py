"""RAG lokal: dokumen bisnis -> TF-IDF sparse vectors -> SQLite vector store.

Tidak mengirim data bengkel ke layanan eksternal. Embedding di sini adalah vektor
TF-IDF lokal (sparse lexical embedding), bukan dense neural embedding.
"""
from __future__ import annotations

import hashlib
import json
import re
import sqlite3
from pathlib import Path
from typing import Any

import joblib
import numpy as np
import pandas as pd
from scipy.sparse import csr_matrix
from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.metrics.pairwise import cosine_similarity

ROOT = Path(__file__).resolve().parents[1]
DEFAULT_DATA_DIR = ROOT / "data" / "raw"
DEFAULT_DB_PATH = ROOT / "data" / "rag" / "knowledge_base.sqlite3"
DEFAULT_VECTORIZER_PATH = ROOT / "models" / "rag_vectorizer.joblib"

QUERY_EXPANSIONS = {
    "restok": "restock pengadaan pembelian pesan ulang reorder point titik pesan ulang stok minimum persediaan",
    "restock": "restok pengadaan pembelian pesan ulang reorder point titik pesan ulang stok minimum persediaan",
    "beli": "pembelian pengadaan pemesanan supplier restock",
    "stok": "persediaan inventory ketersediaan saldo barang",
    "gudang": "penyimpanan rak lokasi sparepart",
    "montir": "mekanik servis pekerjaan ongkos upah",
    "pemasukan": "pendapatan transaksi penjualan pemasukan",
    "pengeluaran": "biaya operasional ongkos montir pengeluaran",
}


def _clean(value: Any) -> str:
    if value is None or pd.isna(value):
        return ""
    return " ".join(str(value).strip().split())


class RAGService:
    def __init__(self, data_dir: str | Path = DEFAULT_DATA_DIR,
                 db_path: str | Path = DEFAULT_DB_PATH,
                 vectorizer_path: str | Path = DEFAULT_VECTORIZER_PATH):
        self.data_dir = Path(data_dir)
        self.db_path = Path(db_path)
        self.vectorizer_path = Path(vectorizer_path)
        self.vectorizer: TfidfVectorizer | None = None
        self.documents: list[dict[str, Any]] = []
        self.matrix: csr_matrix | None = None

    def load(self) -> None:
        docs = self._build_documents()
        if not docs:
            raise RuntimeError("Knowledge base kosong; periksa data/raw dan dokumen pengetahuan.")
        self.db_path.parent.mkdir(parents=True, exist_ok=True)
        self.vectorizer_path.parent.mkdir(parents=True, exist_ok=True)
        corpus_hash = hashlib.sha256("\n".join(
            f"{d['id']}|{d['title']}|{d['content']}|{d['intent']}" for d in docs
        ).encode("utf-8")).hexdigest()

        with sqlite3.connect(self.db_path) as conn:
            conn.execute("""CREATE TABLE IF NOT EXISTS rag_documents (
                id TEXT PRIMARY KEY, title TEXT NOT NULL, content TEXT NOT NULL,
                intent TEXT NOT NULL, source TEXT NOT NULL, metadata_json TEXT NOT NULL,
                embedding_json TEXT NOT NULL)""")
            conn.execute("""CREATE TABLE IF NOT EXISTS rag_metadata (
                key TEXT PRIMARY KEY, value TEXT NOT NULL)""")
            saved = conn.execute("SELECT value FROM rag_metadata WHERE key='corpus_hash'").fetchone()

            if saved and saved[0] == corpus_hash and self.vectorizer_path.exists():
                self.vectorizer = joblib.load(self.vectorizer_path)
                rows = conn.execute("SELECT id,title,content,intent,source,metadata_json,embedding_json FROM rag_documents ORDER BY id").fetchall()
                self.documents = [self._row_to_doc(row) for row in rows]
                self.matrix = self._rows_to_matrix([row[6] for row in rows], len(self.vectorizer.vocabulary_))
                return

            texts = [f"{d['title']} {d['content']} {d['intent']}" for d in docs]
            self.vectorizer = TfidfVectorizer(ngram_range=(1, 2), min_df=1,
                                              sublinear_tf=True, strip_accents="unicode",
                                              max_features=30000)
            matrix = self.vectorizer.fit_transform(texts).tocsr()
            conn.execute("DELETE FROM rag_documents")
            for idx, doc in enumerate(docs):
                start, end = matrix.indptr[idx], matrix.indptr[idx + 1]
                vector = {str(int(col)): float(val) for col, val in
                          zip(matrix.indices[start:end], matrix.data[start:end])}
                conn.execute("INSERT INTO rag_documents VALUES (?,?,?,?,?,?,?)", (
                    doc["id"], doc["title"], doc["content"], doc["intent"], doc["source"],
                    json.dumps(doc["metadata"], ensure_ascii=False),
                    json.dumps(vector, separators=(",", ":"))))
            conn.execute("INSERT OR REPLACE INTO rag_metadata(key,value) VALUES('corpus_hash',?)", (corpus_hash,))
            conn.commit()
            joblib.dump(self.vectorizer, self.vectorizer_path, compress=3)
            self.documents = docs
            self.matrix = matrix

    @staticmethod
    def _row_to_doc(row) -> dict[str, Any]:
        return {"id": row[0], "title": row[1], "content": row[2], "intent": row[3],
                "source": row[4], "metadata": json.loads(row[5])}

    @staticmethod
    def _rows_to_matrix(vectors: list[str], n_features: int) -> csr_matrix:
        indices, values, indptr = [], [], [0]
        for raw in vectors:
            vector = json.loads(raw)
            for k, v in sorted(vector.items(), key=lambda item: int(item[0])):
                indices.append(int(k)); values.append(float(v))
            indptr.append(len(indices))
        return csr_matrix((np.asarray(values, dtype=float), np.asarray(indices, dtype=int),
                           np.asarray(indptr, dtype=int)), shape=(len(vectors), n_features))

    def _build_documents(self) -> list[dict[str, Any]]:
        docs: list[dict[str, Any]] = []
        barang_file = self.data_dir / "barang_clean.csv"
        if barang_file.exists():
            barang = pd.read_csv(barang_file)
            for row in barang.to_dict("records"):
                kategori = _clean(row.get("kategori"))
                if kategori.lower() in {"jasa bubut", "jasa"}:
                    continue
                kode, nama = _clean(row.get("kode_barang")), _clean(row.get("nama"))
                lokasi = _clean(row.get("lokasi")) or "belum tercatat"
                content = (
                    f"Barang sparepart {nama}, kode {kode}, kategori {kategori}. "
                    f"Lokasi penyimpanan pada master barang: {lokasi}. "
                    f"Stok minimum tercatat: {_clean(row.get('stok_minimum')) or 'tidak tersedia'}. "
                    f"Harga beli: {_clean(row.get('harga_beli')) or 'tidak tersedia'}; "
                    f"harga jual: {_clean(row.get('harga_jual')) or 'tidak tersedia'}. "
                    "Lokasi dan stok minimum berasal dari master barang, bukan saldo stok aktual saat ini."
                )
                docs.append({"id": f"barang-{kode or row.get('id')}", "title": f"Lokasi dan master barang: {nama}",
                             "content": content, "intent": "product_location",
                             "source": "data/raw/barang_clean.csv",
                             "metadata": {"kode_barang": kode, "nama_barang": nama,
                                          "kategori": kategori, "lokasi": lokasi,
                                          "stok_minimum": row.get("stok_minimum")}})

        docs.extend([
            {"id": "policy-restock", "title": "Kebijakan rekomendasi restock",
             "content": ("Rekomendasi restock mempertimbangkan prediksi permintaan mingguan, stok minimum, "
                         "lead time pemasok, cakupan minggu, titik pesan ulang, dan cadangan pengaman. "
                         "Status KRITIS diberikan bila stok saat ini <= stok minimum; PERLU_RESTOCK bila "
                         "stok saat ini <= titik pesan ulang; selain itu AMAN. Jumlah beli diarahkan untuk "
                         "mencapai target stok selama cakupan minggu. Angka stok saat ini harus berasal dari "
                         "aplikasi/Firestore, bukan dihitung dari saldo historis pada dataset yang tidak valid."),
             "intent": "restock_recommendation", "source": "aturan bisnis pada api/model_service.py",
             "metadata": {"policy": "(s, S) stock policy"}},
            {"id": "policy-demand-model", "title": "Makna prediksi permintaan mingguan",
             "content": ("Model memprediksi jumlah unit terjual per barang untuk satu minggu ke depan. "
                         "Model klasifikasi terpisah memperkirakan apakah barang masuk kategori laris, "
                         "dengan ambang yang ditentukan dari persentil 75 data training. Prediksi adalah "
                         "estimasi, bukan kepastian dan bukan pengganti pemeriksaan stok fisik."),
             "intent": "inventory_stock", "source": "README.md bagian pemodelan",
             "metadata": {"horizon": "1 minggu"}},
            {"id": "policy-data-limitations", "title": "Keterbatasan data persediaan",
             "content": ("Dataset Bengkel Terus Jaya Motor bersifat sintetis. Saldo stok historis "
                         "berdasarkan stok awal ditambah barang masuk dikurangi barang keluar tidak valid "
                         "untuk sebagian besar barang. Karena itu sistem tidak boleh menyatakan saldo stok "
                         "aktual dari dataset historis. Untuk menjawab ketersediaan aktual, gunakan stok "
                         "terbaru dari database aplikasi. Evaluasi model menunjukkan sinyal permintaan lemah "
                         "dan hasil prediksi perlu ditafsirkan secara hati-hati."),
             "intent": "inventory_stock", "source": "README.md bagian keterbatasan",
             "metadata": {"data_type": "synthetic"}},
            {"id": "policy-sales-data", "title": "Data transaksi penjualan",
             "content": ("Riwayat transaksi dan rincian transaksi digunakan aplikasi untuk memeriksa "
                         "penjualan. Model permintaan memakai pergerakan stok jenis keluar yang sudah "
                         "dibersihkan, diagregasi per barang dan minggu. Ringkasan transaksi bukan "
                         "perhitungan laba bersih karena data biaya dan kewajiban akuntansi lengkap "
                         "tidak tersedia dalam ruang lingkup model."),
             "intent": "sales_transaction", "source": "README.md bagian data dan preprocessing",
             "metadata": {"scope": "penjualan"}},
            {"id": "policy-finance-data", "title": "Batasan informasi keuangan",
             "content": ("AI Engineering pada project ini difokuskan pada persediaan dan prediksi permintaan. "
                         "Data transaksi dan ongkos montir tersedia sebagai data pendukung, tetapi model "
                         "ini bukan sistem akuntansi dan tidak boleh mengarang laba, saldo kas, atau arus "
                         "kas. Untuk angka keuangan resmi, gunakan modul keuangan aplikasi."),
             "intent": "finance_summary", "source": "README.md bagian ruang lingkup",
             "metadata": {"scope": "bukan sistem akuntansi"}},
        ])

        service_file = self.data_dir / "pekerjaan_servis_clean.csv"
        if service_file.exists():
            servis = pd.read_csv(service_file)
            if {"deskripsi_pekerjaan", "ongkos_montir"}.issubset(servis.columns):
                servis["deskripsi_pekerjaan"] = servis["deskripsi_pekerjaan"].fillna("Pekerjaan servis lain").astype(str).str.strip()
                grouped = servis.groupby("deskripsi_pekerjaan").agg(
                    jumlah=("ongkos_montir", "size"), median_ongkos=("ongkos_montir", "median"),
                    rata_ongkos=("ongkos_montir", "mean")).reset_index()
                for row in grouped.to_dict("records"):
                    title = row["deskripsi_pekerjaan"]
                    docs.append({"id": "servis-" + hashlib.md5(title.encode()).hexdigest()[:12],
                                 "title": f"Data pekerjaan servis: {title}",
                                 "content": (f"Deskripsi pekerjaan servis: {title}. Jumlah catatan: {int(row['jumlah'])}. "
                                             f"Median ongkos montir pada dataset: {row['median_ongkos']:.0f} rupiah; "
                                             f"rata-rata historis: {row['rata_ongkos']:.0f} rupiah. "
                                             "Nilai ini adalah ringkasan dataset dan bukan tarif resmi terbaru."),
                                 "intent": "service_mechanic", "source": "data/raw/pekerjaan_servis_clean.csv",
                                 "metadata": {"description": title, "count": int(row["jumlah"]),
                                              "median_ongkos_montir": float(row["median_ongkos"])}})
        return docs

    @staticmethod
    def _expand_query(query: str) -> str:
        words = query.lower().split()
        extra = [exp for word in words for key, exp in QUERY_EXPANSIONS.items() if key == word]
        return query + " " + " ".join(extra)

    def search(self, query: str, top_k: int = 5, intent: str | None = None) -> list[dict[str, Any]]:
        if self.vectorizer is None or self.matrix is None:
            self.load()
        query = " ".join(str(query).strip().split())
        if not query:
            return []
        # Normalisasi ejaan sparepart yang sering dipisah (mis. "MP X" -> "MPX").
        query = re.sub(r"\bmp\s*x\b", "mpx", query, flags=re.IGNORECASE)
        query_norm = re.sub(r"[^a-z0-9.]+", " ", query.lower()).strip()
        q_vec = self.vectorizer.transform([self._expand_query(query)])
        scores = cosine_similarity(q_vec, self.matrix).ravel()
        compatible = {intent, "general"} if intent else None
        if intent == "inventory_stock":
            compatible.update({"product_location"})
        if intent == "restock_recommendation":
            compatible.update({"inventory_stock"})
        eligible = []
        for idx, doc in enumerate(self.documents):
            if compatible and doc["intent"] not in compatible:
                continue
            score = float(scores[idx])
            if intent and doc["intent"] == intent:
                score += 0.035
            # Exact match nama/kode barang mendapat boost agar hasil tidak kalah oleh
            # dokumen lain yang hanya berbagi kata umum seperti "oli" atau "motor".
            meta = doc.get("metadata", {})
            name = re.sub(r"[^a-z0-9.]+", " ", str(meta.get("nama_barang", "")).lower()).strip()
            code = str(meta.get("kode_barang", "")).lower()
            if name and name in query_norm:
                score += 0.5
            elif code and code in query.lower():
                score += 0.5
            eligible.append((idx, score))
        if not eligible:
            eligible = [(idx, float(scores[idx])) for idx in range(len(self.documents))]
        eligible.sort(key=lambda x: x[1], reverse=True)
        result = []
        for idx, score in eligible[:max(1, min(int(top_k), 10))]:
            doc = self.documents[idx]
            result.append({"id": doc["id"], "title": doc["title"], "content": doc["content"],
                           "intent": doc["intent"], "source": doc["source"],
                           "metadata": doc["metadata"], "score": round(score, 4)})
        return result

    def stats(self) -> dict[str, Any]:
        if self.vectorizer is None:
            self.load()
        return {"documents": len(self.documents), "embedding_dimensions": len(self.vectorizer.vocabulary_),
                "vector_store": str(self.db_path), "embedding_type": "TF-IDF sparse vectors"}
