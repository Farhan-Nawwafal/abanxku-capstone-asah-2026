"""REST API FastAPI AI Bengkel Terus Jaya Motor.
"""REST API FastAPI AI Bengkel Terus Jaya Motor.

Jalankan dari root repository: uvicorn api.main:app --reload --port 8000
Swagger UI: http://127.0.0.1:8000/docs
Jalankan dari root repository: uvicorn api.main:app --reload --port 8000
Swagger UI: http://127.0.0.1:8000/docs
"""
from __future__ import annotations

import logging
import os
from contextlib import asynccontextmanager

from fastapi import FastAPI, HTTPException, Request
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

try:
try:
    from dotenv import load_dotenv
    load_dotenv()
except ImportError:  # pragma: no cover
    pass

from .assistant_service import AssistantService
from .genai_service import (INSIGHT_SYSTEM_PROMPT, StockSummaryGenerator, build_insight_prompt,
                            insight_fallback, insight_valid)
from .intent_service import IntentClassifier, IntentModelNotLoaded
from .model_service import ModelNotLoaded, ModelService
from .rag_service import RAGService
from .schemas import (
    AssistantChatRequest, AssistantChatResponse, DemandResponse, HealthResponse,
    IntentClassificationRequest, IntentClassificationResponse, ItemInput,
    KeyInsightRequest, KeyInsightResponse,
    LarisResponse, RAGSearchRequest, RAGSearchResponse, RestockInput,
    RestockResponse, StockSummaryRequest, StockSummaryResponse,
)

log = logging.getLogger("api")

API_TAGS = [
    {"name": "sistem", "description": "Status layanan, model yang dimuat, dan metadata model."},
    {"name": "prediksi", "description": "Prediksi permintaan mingguan dan klasifikasi barang laris."},
    {"name": "rekomendasi", "description": "Rekomendasi restock berdasarkan prediksi dan stok aktual dari aplikasi."},
    {"name": "generatif", "description": "Ringkasan persediaan dan Key Insight dengan Gemini serta fallback deterministik."},
    {"name": "intent", "description": "Klasifikasi maksud pertanyaan pengguna untuk asisten bengkel."},
    {"name": "rag", "description": "Pencarian dokumen bisnis menggunakan TF-IDF sparse vector store lokal."},
    {"name": "asisten", "description": "Asisten percakapan: intent guard, RAG, dan structured prompt."},
]


def create_app(model_service: ModelService | None = None,
               generator: StockSummaryGenerator | None = None,
               intent_classifier: IntentClassifier | None = None,
               rag_service: RAGService | None = None,
               assistant_service: AssistantService | None = None) -> FastAPI:
               generator: StockSummaryGenerator | None = None,
               intent_classifier: IntentClassifier | None = None,
               rag_service: RAGService | None = None,
               assistant_service: AssistantService | None = None) -> FastAPI:
    svc = model_service or ModelService()
    gen = generator or StockSummaryGenerator()
    intent_svc = intent_classifier or IntentClassifier()
    rag_svc = rag_service or RAGService()
    assistant = assistant_service or AssistantService(intent_svc, rag_svc)
    intent_svc = intent_classifier or IntentClassifier()
    rag_svc = rag_service or RAGService()
    assistant = assistant_service or AssistantService(intent_svc, rag_svc)

    @asynccontextmanager
    async def lifespan(app: FastAPI):
        try:
            svc.load()
        except ModelNotLoaded as exc:
            log.error("Model prediksi belum siap: %s", exc)
        try:
            intent_svc.load()
        except IntentModelNotLoaded as exc:
            log.error("Model intent belum siap: %s", exc)
        try:
            rag_svc.load()
        except Exception as exc:  # knowledge base dapat dibangun ulang dari data/raw
            log.exception("Knowledge base RAG gagal dimuat: %s", type(exc).__name__)
            log.error("Model prediksi belum siap: %s", exc)
        try:
            intent_svc.load()
        except IntentModelNotLoaded as exc:
            log.error("Model intent belum siap: %s", exc)
        try:
            rag_svc.load()
        except Exception as exc:  # knowledge base dapat dibangun ulang dari data/raw
            log.exception("Knowledge base RAG gagal dimuat: %s", type(exc).__name__)
        yield

    app = FastAPI(
        title="Bengkel Terus Jaya Motor — AI Engineering API",
        summary="Prediksi persediaan, intent classification, RAG, dan asisten operasional bengkel.",
        description=(
            "REST API AI untuk Bengkel Terus Jaya Motor. Mencakup prediksi permintaan mingguan, "
            "klasifikasi barang laris, rekomendasi restock, ringkasan Gemini, intent classification, "
            "retrieval knowledge base, dan asisten percakapan terstruktur. "
            "Data sumber proyek bersifat sintetis; saldo stok aktual harus berasal dari aplikasi/Firestore."
        ),
        version="2.0.0",
        openapi_tags=API_TAGS,
        contact={"name": "Tim AI Engineer A26-CS049"},
        title="Bengkel Terus Jaya Motor — AI Engineering API",
        summary="Prediksi persediaan, intent classification, RAG, dan asisten operasional bengkel.",
        description=(
            "REST API AI untuk Bengkel Terus Jaya Motor. Mencakup prediksi permintaan mingguan, "
            "klasifikasi barang laris, rekomendasi restock, ringkasan Gemini, intent classification, "
            "retrieval knowledge base, dan asisten percakapan terstruktur. "
            "Data sumber proyek bersifat sintetis; saldo stok aktual harus berasal dari aplikasi/Firestore."
        ),
        version="2.0.0",
        openapi_tags=API_TAGS,
        contact={"name": "Tim AI Engineer A26-CS049"},
        lifespan=lifespan,
    )
    origins = [o.strip() for o in os.environ.get("ALLOWED_ORIGINS", "*").split(",") if o.strip()]
    app.add_middleware(CORSMiddleware, allow_origins=origins, allow_methods=["GET", "POST"], allow_headers=["*"])
    app.state.svc, app.state.gen = svc, gen
    app.state.intent_svc, app.state.rag_svc, app.state.assistant = intent_svc, rag_svc, assistant
    app.state.intent_svc, app.state.rag_svc, app.state.assistant = intent_svc, rag_svc, assistant

    def _err(status: int, code: str, message: str, details=None) -> JSONResponse:
        return JSONResponse(status_code=status,
                            content={"error": {"code": code, "message": message, "details": details}})

    @app.exception_handler(RequestValidationError)
    async def _validation(_: Request, exc: RequestValidationError):
        details = [{"field": ".".join(str(p) for p in e["loc"] if p != "body"), "message": e["msg"]}
                   for e in exc.errors()]
        return _err(422, "VALIDATION_ERROR", "Input tidak valid.", details)

    @app.exception_handler(HTTPException)
    async def _http(_: Request, exc: HTTPException):
        return _err(exc.status_code, "HTTP_ERROR", str(exc.detail))

    @app.exception_handler(ModelNotLoaded)
    async def _no_model(_: Request, exc: ModelNotLoaded):
        return _err(503, "MODEL_UNAVAILABLE", str(exc))

    @app.exception_handler(IntentModelNotLoaded)
    async def _no_intent(_: Request, exc: IntentModelNotLoaded):
        return _err(503, "INTENT_MODEL_UNAVAILABLE", str(exc))

    @app.exception_handler(IntentModelNotLoaded)
    async def _no_intent(_: Request, exc: IntentModelNotLoaded):
        return _err(503, "INTENT_MODEL_UNAVAILABLE", str(exc))

    @app.exception_handler(Exception)
    async def _unhandled(_: Request, exc: Exception):
        log.exception("Kesalahan tak terduga")
        return _err(500, "INTERNAL_ERROR", "Terjadi kesalahan pada server.")

    def _check_kategori(item: ItemInput) -> None:
        if svc.loaded and svc.normalize_kategori(item.kategori) is None:
            raise HTTPException(422, f"kategori '{item.kategori}' tidak dikenal. "
                                     f"Kategori valid: {', '.join(svc.kategori_list)}")

    def _check_assistant_ready() -> None:
        if not intent_svc.loaded:
            raise IntentModelNotLoaded("model intent belum dimuat; jalankan `python -m src.train_intent`")
        if rag_svc.vectorizer is None or rag_svc.matrix is None:
            raise HTTPException(503, "knowledge base RAG belum dimuat; periksa folder data/raw")

    # ------------------------------ sistem ------------------------------ #
    @app.get("/health", response_model=HealthResponse, tags=["sistem"],
             summary="Periksa status semua komponen AI")
    def _check_assistant_ready() -> None:
        if not intent_svc.loaded:
            raise IntentModelNotLoaded("model intent belum dimuat; jalankan `python -m src.train_intent`")
        if rag_svc.vectorizer is None or rag_svc.matrix is None:
            raise HTTPException(503, "knowledge base RAG belum dimuat; periksa folder data/raw")

    # ------------------------------ sistem ------------------------------ #
    @app.get("/health", response_model=HealthResponse, tags=["sistem"],
             summary="Periksa status semua komponen AI")
    def health():
        ok_model, ok_intent, ok_rag = svc.loaded, intent_svc.loaded, rag_svc.vectorizer is not None
        return HealthResponse(
            status="ok" if (ok_model and ok_intent and ok_rag) else "degraded",
            model_loaded=ok_model, genai_configured=gen.configured,
            intent_model_loaded=ok_intent, rag_loaded=ok_rag,
            detail=None if (ok_model and ok_intent and ok_rag) else
            "Satu atau lebih komponen belum siap. Periksa artefak model dan knowledge base.",
        )
        ok_model, ok_intent, ok_rag = svc.loaded, intent_svc.loaded, rag_svc.vectorizer is not None
        return HealthResponse(
            status="ok" if (ok_model and ok_intent and ok_rag) else "degraded",
            model_loaded=ok_model, genai_configured=gen.configured,
            intent_model_loaded=ok_intent, rag_loaded=ok_rag,
            detail=None if (ok_model and ok_intent and ok_rag) else
            "Satu atau lebih komponen belum siap. Periksa artefak model dan knowledge base.",
        )

    @app.get("/model/info", tags=["sistem"], summary="Lihat metadata model produksi")
    @app.get("/model/info", tags=["sistem"], summary="Lihat metadata model produksi")
    def model_info():
        if not svc.loaded:
            raise ModelNotLoaded("model belum dimuat")
        keep = ("regression_model", "classification_model", "target_regression", "target_classification",
                "laris_threshold", "kategori_list", "periods", "n_items", "created_at", "sklearn_version",
                "final_test_metrics_regression", "final_test_metrics_classification", "note")
        return {k: svc.meta[k] for k in keep if k in svc.meta}

    # ------------------------------ prediksi ------------------------------ #
    @app.post("/predict/demand", response_model=DemandResponse, tags=["prediksi"],
              summary="Prediksi permintaan barang untuk satu minggu ke depan")
    # ------------------------------ prediksi ------------------------------ #
    @app.post("/predict/demand", response_model=DemandResponse, tags=["prediksi"],
              summary="Prediksi permintaan barang untuk satu minggu ke depan")
    def predict_demand(item: ItemInput):
        _check_kategori(item)
        pred, wk = svc.predict_demand(item)
        return DemandResponse(kode_barang=item.kode_barang, nama_barang=item.nama_barang, minggu_target=wk,
                              prediksi_permintaan_minggu_depan=round(pred, 2),
                              simpangan_residual_mingguan=round(float(svc.meta["sigma_resid_weekly"]), 2),
                              model=svc.meta["regression_model"])

    @app.post("/predict/laris", response_model=LarisResponse, tags=["prediksi"],
              summary="Prediksi probabilitas barang laris minggu depan")
    @app.post("/predict/laris", response_model=LarisResponse, tags=["prediksi"],
              summary="Prediksi probabilitas barang laris minggu depan")
    def predict_laris(item: ItemInput):
        _check_kategori(item)
        p, wk = svc.predict_laris(item)
        return LarisResponse(kode_barang=item.kode_barang, nama_barang=item.nama_barang, minggu_target=wk,
                             probabilitas_laris=round(p, 4), laris=p >= 0.5,
                             definisi_laris=svc.meta["target_classification"],
                             model=svc.meta["classification_model"])

    @app.post("/recommend/restock", response_model=RestockResponse, tags=["rekomendasi"],
              summary="Hitung status stok dan jumlah restock yang disarankan")
    @app.post("/recommend/restock", response_model=RestockResponse, tags=["rekomendasi"],
              summary="Hitung status stok dan jumlah restock yang disarankan")
    def recommend_restock(item: RestockInput):
        _check_kategori(item)
        return svc.restock(item)

    # ------------------------------ generatif ------------------------------ #
    @app.post("/generate/stock-summary", response_model=StockSummaryResponse, tags=["generatif"],
              summary="Buat ringkasan stok untuk daftar barang")
    def stock_summary(req: StockSummaryRequest):
        for it in req.items:
            _check_kategori(it)
        rows = [svc.restock(it) for it in req.items]
        res = gen.generate(rows)
        return StockSummaryResponse(ringkasan=res.text, sumber_teks=res.source, peringatan=res.warning,
                                    model_genai=res.model, items=rows)

    @app.post("/generate/key-insights", response_model=KeyInsightResponse, tags=["generatif"],
              summary="Buat paragraf Key Insight dari ringkasan analisis bengkel")
    def key_insights(req: KeyInsightRequest):
        d = req.model_dump(mode="json")
        fallback = insight_fallback(d)
        if req.transaksi == 0:  # tidak ada yang perlu dinarasikan; hemat panggilan Gemini
            return KeyInsightResponse(paragraf=fallback, sumber_teks="fallback",
                                      peringatan="Tidak ada transaksi pada periode ini.")
        res = gen.generate_text(build_insight_prompt(d), INSIGHT_SYSTEM_PROMPT, fallback,
                                validate=insight_valid, max_tokens=600)
        return KeyInsightResponse(paragraf=res.text, sumber_teks=res.source, peringatan=res.warning,
                                  model_genai=res.model)

    # ------------------------------ side quests AI ------------------------------ #
    @app.post("/classify-intent", response_model=IntentClassificationResponse, tags=["intent"],
              summary="Klasifikasikan maksud pertanyaan pengguna",
              description="Intent percakapan terpisah dari classifier barang laris; mendukung tujuh kategori.")
    def classify_intent(req: IntentClassificationRequest):
        _check_assistant_ready()
        return intent_svc.classify(req.text)

    @app.post("/rag/search", response_model=RAGSearchResponse, tags=["rag"],
              summary="Cari informasi di knowledge base bengkel",
              description="Pencarian memakai TF-IDF sparse embeddings yang disimpan pada SQLite vector store lokal.")
    def rag_search(req: RAGSearchRequest):
        _check_assistant_ready()
        results = rag_svc.search(req.query, top_k=req.top_k, intent=req.intent)
        return RAGSearchResponse(query=req.query, results=results)

    @app.post("/assistant/chat", response_model=AssistantChatResponse, tags=["asisten"],
              summary="Tanya jawab bengkel dengan intent guard dan RAG",
              description=("Mengklasifikasikan intent, menolak pertanyaan di luar konteks, mengambil dokumen "
                           "terkait, lalu menyusun jawaban memakai structured prompt. Tanpa Gemini API key, "
                           "endpoint menggunakan jawaban berbasis retrieval."))
    def assistant_chat(req: AssistantChatRequest):
        _check_assistant_ready()
        try:
            return assistant.chat(req.question, top_k=req.top_k)
        except ValueError as exc:
            raise HTTPException(422, str(exc)) from exc

    return app


app = create_app()