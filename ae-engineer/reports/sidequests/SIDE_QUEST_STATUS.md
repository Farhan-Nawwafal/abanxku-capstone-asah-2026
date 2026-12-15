# Ringkasan Pengerjaan Side Quest AI Engineer — A26-CS049

Project: Bengkel Terus Jaya Motor. Side Quest yang dikerjakan: 2, 5, 6, 7, 8, dan 10. Side Quest 1, 3, dan 4 dipertahankan dari implementasi awal dan tidak diubah.

## Status

| No. | Pekerjaan | Implementasi | Status verifikasi |
|---:|---|---|---|
| 2 | Hyperparameter tuning | `src/hyperparameter_tuning.py` | Tuning dan evaluasi selesai; regresi tidak mengalahkan baseline, classifier naik sedikit |
| 5 | RAG | `api/rag_service.py` | TF-IDF sparse vector store SQLite berjalan; smoke test relevansi tersedia |
| 6 | Intent classification | `src/train_intent.py`, `api/intent_service.py` | 7 kategori; holdout accuracy 0.8966, macro-F1 0.8953 |
| 7 | Structured prompt | `api/prompt_templates.py` | Prompt terstruktur dan aturan anti-hallucination diuji |
| 8 | Out-of-context guard | `api/assistant_service.py` | 15/15 pertanyaan luar konteks diblokir pada skenario uji |
| 10 | Swagger/OpenAPI | `api/main.py` | Endpoint baru tersedia di `/docs` dan `/openapi.json` |

## Hasil tuning (#2)

Pencarian parameter memakai RandomizedSearchCV pada 3 expanding-window folds dengan setiap validation fold berisi 8 minggu utuh. Pencarian hanya menggunakan data train; validasi dan test hanya untuk evaluasi setelah tuning.

| Target | Model | Validasi | Test |
|---|---|---:|---:|
| Regresi | RMSE awal | 2.364414 | 2.325552 |
| Regresi | RMSE tuning | 2.364042 | 2.322645 |
| Regresi | RMSE baseline konstan | 2.363596 | 2.321715 |
| Klasifikasi | ROC-AUC awal | 0.502511 | 0.531318 |
| Klasifikasi | ROC-AUC tuning | 0.516259 | 0.535205 |
| Klasifikasi | baseline acak | 0.500000 | 0.500000 |

Interpretasi: kenaikan klasifikasi kecil dan model tetap memiliki kemampuan diskriminasi rendah. Regresi hasil tuning tidak mengalahkan baseline konstan; kandidat disimpan di `models/candidates/` dan model produksi tidak diganti.

## Hasil intent (#6)

- 230 contoh pertanyaan kurasi/sintetis.
- 7 kategori: inventory_stock, product_location, sales_transaction, finance_summary, service_mechanic, restock_recommendation, out_of_scope.
- Holdout 25%: accuracy 0.8966, macro-F1 0.8953, weighted-F1 0.8965.
- Model: `models/intent_classifier.joblib`.

Metrik holdout bukan estimasi performa pada percakapan pelanggan nyata. Tambahkan pertanyaan aktual yang telah dianonimkan sebelum pemakaian operasional.

## RAG (#5)

- 206 dokumen dari master barang, ringkasan pekerjaan servis, dan kebijakan/keterbatasan project.
- Sparse TF-IDF vectors; SQLite vector store di `data/rag/knowledge_base.sqlite3`.
- Vectorizer di `models/rag_vectorizer.joblib`.
- Exact match nama/kode barang dan normalisasi istilah MPX ditambahkan untuk membantu retrieval.

## Pengujian chatbot (#7-#10)

- Structured prompt version: `btjm-assistant-v1.0`.
- Out-of-scope: 15 dari 15 skenario uji diarahkan ke guard tanpa retrieval.
- Swagger UI: `http://127.0.0.1:8000/docs`.
- Seluruh test suite pada environment verifikasi: 62 passed.

## Menjalankan

```bash
python -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
cp .env.example .env
python -m src.train_intent
python -m src.hyperparameter_tuning
uvicorn api.main:app --reload --port 8000
```

Jangan masukkan token rahasia ke Git/ZIP yang dibagikan.
