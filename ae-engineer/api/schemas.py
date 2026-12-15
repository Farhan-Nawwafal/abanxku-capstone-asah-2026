"""Kontrak request/response REST API (Pydantic v2)."""
from __future__ import annotations

from datetime import date
from typing import Any, Literal, Optional

from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator


class ItemInput(BaseModel):
    """Data satu barang. Semua nilai bisa diambil FS dari Firestore (master barang + riwayat penjualan)."""
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)
    kode_barang: Optional[str] = Field(None, max_length=50, examples=["BRG-019"])
    nama_barang: Optional[str] = Field(None, max_length=120, examples=["Oli Texal 1 liter"])
    kategori: str = Field(..., min_length=1, max_length=50, examples=["Oli"])
    harga_beli: float = Field(..., gt=0, le=1e9, allow_inf_nan=False, examples=[50000])
    harga_jual: float = Field(..., gt=0, le=1e9, allow_inf_nan=False, examples=[61000])
    stok_minimum: int = Field(..., ge=0, le=100_000, examples=[4])
    penjualan_8_minggu_terakhir: list[float] = Field(
        ..., min_length=8, max_length=8,
        description="Unit terjual per minggu, 8 minggu terakhir, URUT dari yang TERLAMA ke TERBARU (elemen terakhir = minggu lalu). Minggu tanpa penjualan diisi 0.",
        examples=[[2, 0, 3, 4, 1, 2, 5, 3]],
    )
    rata_rata_mingguan_historis: float = Field(..., ge=0, le=10_000, allow_inf_nan=False,
                                               description="Rata-rata unit terjual per minggu sejak barang mulai dijual.", examples=[2.4])
    tanggal_target: Optional[date] = Field(None, description="Tanggal apa pun di minggu yang ingin diprediksi. Default: hari ini.")

    @field_validator("penjualan_8_minggu_terakhir")
    @classmethod
    def _non_negative(cls, v: list[float]) -> list[float]:
        for x in v:
            if x != x or x in (float("inf"), float("-inf")):
                raise ValueError("nilai penjualan harus berupa angka berhingga")
            if x < 0:
                raise ValueError("jumlah penjualan mingguan tidak boleh negatif")
            if x > 10_000:
                raise ValueError("jumlah penjualan mingguan terlalu besar (maks 10000)")
        return v


class RestockInput(ItemInput):
    stok_saat_ini: int = Field(..., ge=0, le=1_000_000, examples=[3], description="Saldo stok aktual dari database aplikasi.")
    lead_time_minggu: int = Field(1, ge=1, le=8, description="Lama pesanan sampai barang tiba (minggu).")
    cakupan_minggu: int = Field(4, ge=1, le=12, description="Pesanan diisi sampai cukup untuk N minggu permintaan.")


class StockSummaryRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")
    items: list[RestockInput] = Field(..., min_length=1, max_length=30)


# ------------------------------- key insight (request) ------------------------------- #
class NamaNilai(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)
    name: str = Field(..., min_length=1, max_length=120)
    value: float = Field(..., ge=0, le=1e13, allow_inf_nan=False)


class ItemTeratas(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)
    name: str = Field(..., min_length=1, max_length=120)
    units: float = Field(..., ge=0, le=1e9, allow_inf_nan=False)


class PasanganItem(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)
    a: str = Field(..., min_length=1, max_length=120)
    b: str = Field(..., min_length=1, max_length=120)
    count: int = Field(..., ge=0, le=10_000_000)


class KeyInsightRequest(BaseModel):
    """Angka agregat dari halaman Analisis (tab Kinerja bengkel). Dibentuk backend FS, bukan transaksi mentah."""
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)

    sumber: Literal["historical", "live"] = Field(..., description="historical = arsip sintetis DS; live = data aplikasi")
    dari: date
    sampai: date
    pendapatan: float = Field(..., ge=0, le=1e13, allow_inf_nan=False)
    transaksi: int = Field(..., ge=0, le=10_000_000)
    unit_terjual: float = Field(..., ge=0, le=1e9, allow_inf_nan=False)
    profit_kotor: float = Field(..., ge=-1e13, le=1e13, allow_inf_nan=False)
    margin_persen: float = Field(..., ge=-1000, le=1000, allow_inf_nan=False)
    rata_rata_nilai_transaksi: float = Field(..., ge=0, le=1e12, allow_inf_nan=False)
    pendapatan_kategori: list[NamaNilai] = Field(default_factory=list, max_length=15)
    item_teratas: list[ItemTeratas] = Field(default_factory=list, max_length=10)
    hari_tersibuk: Optional[str] = Field(None, max_length=20)
    jam_tersibuk: Optional[str] = Field(None, max_length=20)
    pasangan_teratas: list[PasanganItem] = Field(default_factory=list, max_length=3)

    @model_validator(mode="after")
    def _periode(self):
        if self.dari > self.sampai:
            raise ValueError("'dari' tidak boleh setelah 'sampai'")
        return self


# ------------------------------- intent, RAG, asisten ------------------------------- #
class IntentClassificationRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")
    text: str = Field(..., min_length=1, max_length=1000,
                      description="Pertanyaan Bahasa Indonesia untuk diklasifikasikan.",
                      examples=["berapa stok oli mp x saat ini"])


class IntentClassificationResponse(BaseModel):
    intent: str
    predicted_intent: str
    confidence: float
    in_scope: bool
    probabilities: dict[str, float]
    low_confidence_routed_out_of_scope: bool = False


class RAGSearchRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")
    query: str = Field(..., min_length=1, max_length=1000,
                       examples=["di mana lokasi oli MPX 0.8?"])
    top_k: int = Field(5, ge=1, le=10)
    intent: Optional[str] = Field(None, description="Filter intent, mis. product_location atau restock_recommendation.")


class RAGSearchResult(BaseModel):
    id: str
    title: str
    content: str
    intent: str
    source: str
    metadata: dict[str, Any]
    score: float


class RAGSearchResponse(BaseModel):
    query: str
    results: list[RAGSearchResult]
    embedding_type: str = "TF-IDF sparse vectors"


class AssistantChatRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")
    question: str = Field(..., min_length=1, max_length=1000,
                          examples=["Oli MPX 0.8 disimpan di rak mana?"])
    top_k: int = Field(4, ge=1, le=5)


class AssistantChatResponse(BaseModel):
    answer: str
    intent: str
    confidence: float
    in_scope: bool
    mode: Literal["guard", "rag_fallback", "gemini_rag"]
    sources: list[dict[str, Any]]
    prompt_version: str
    warning: Optional[str] = None


# ------------------------------- response model lama ------------------------------- #
class DemandResponse(BaseModel):
    kode_barang: Optional[str]
    nama_barang: Optional[str]
    minggu_target: date
    prediksi_permintaan_minggu_depan: float = Field(..., description="Unit/minggu (>= 0)")
    simpangan_residual_mingguan: float
    model: str


class LarisResponse(BaseModel):
    kode_barang: Optional[str]
    nama_barang: Optional[str]
    minggu_target: date
    probabilitas_laris: float
    laris: bool
    definisi_laris: str
    model: str


class RestockResponse(BaseModel):
    kode_barang: Optional[str]
    nama_barang: Optional[str]
    minggu_target: date
    status: Literal["KRITIS", "PERLU_RESTOCK", "AMAN"]
    stok_saat_ini: int
    stok_minimum: int
    prediksi_permintaan_mingguan: float
    titik_pesan_ulang: float
    jumlah_rekomendasi_beli: int
    penjelasan: str
    model: str


class StockSummaryResponse(BaseModel):
    ringkasan: str
    sumber_teks: Literal["gemini", "fallback"]
    peringatan: Optional[str] = None
    model_genai: Optional[str] = None
    items: list[RestockResponse]


class KeyInsightResponse(BaseModel):
    paragraf: str = Field(..., description="Satu paragraf; kata penting dibungkus **tebal**")
    sumber_teks: Literal["gemini", "fallback"]
    peringatan: Optional[str] = None
    model_genai: Optional[str] = None


class HealthResponse(BaseModel):
    status: Literal["ok", "degraded"]
    model_loaded: bool
    genai_configured: bool
    intent_model_loaded: bool = False
    rag_loaded: bool = False
    detail: Optional[str] = None