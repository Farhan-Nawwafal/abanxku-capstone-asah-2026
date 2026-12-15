"""Orkestrasi intent -> guard -> RAG -> structured prompt -> jawaban."""
from __future__ import annotations

import os
from typing import Any

from .intent_service import IntentClassifier
from .prompt_templates import SYSTEM_INSTRUCTIONS, build_structured_prompt
from .rag_service import RAGService
from .genai_service import DEFAULT_MODEL

OUT_OF_SCOPE_REPLY = (
    "Maaf, saya hanya dapat membantu informasi operasional Bengkel Terus Jaya Motor, "
    "seperti persediaan, lokasi sparepart, restock, transaksi, servis, dan catatan keuangan bengkel."
)


class AssistantService:
    def __init__(self, intent_classifier: IntentClassifier | None = None,
                 rag_service: RAGService | None = None, api_key: str | None = None,
                 model: str | None = None, client: Any = None):
        self.intent_classifier = intent_classifier or IntentClassifier()
        self.rag_service = rag_service or RAGService()
        self.api_key = api_key if api_key is not None else os.getenv("GEMINI_API_KEY", "")
        self.model = model or os.getenv("GEMINI_MODEL", "DEFAULT_MODEL")
        self.client = client

    @property
    def configured(self) -> bool:
        return bool(self.api_key) or self.client is not None

    def load(self) -> None:
        if not self.intent_classifier.loaded:
            self.intent_classifier.load()
        if self.rag_service.vectorizer is None:
            self.rag_service.load()

    def _generate(self, prompt: str) -> str:
        if self.client is None:
            from google import genai
            from google.genai import types
            self.client = genai.Client(api_key=self.api_key,
                           http_options=types.HttpOptions(timeout=20000))
            config = types.GenerateContentConfig(
                system_instruction=SYSTEM_INSTRUCTIONS,
                temperature=0.2,
                max_output_tokens=400,
            )
        else:
            try:
                from google.genai import types
                config = types.GenerateContentConfig(
                    system_instruction=SYSTEM_INSTRUCTIONS,
                    temperature=0.2,
                    max_output_tokens=400,
                )
            except ImportError:
                config = {"system_instruction": SYSTEM_INSTRUCTIONS, "temperature": 0.2,
                          "max_output_tokens": 400}
        response = self.client.models.generate_content(model=self.model, contents=prompt, config=config)
        answer = (getattr(response, "text", None) or "").strip()
        if not answer:
            raise ValueError("Gemini mengembalikan respons kosong.")
        return answer

    @staticmethod
    def _fallback(question: str, intent: str, docs: list[dict[str, Any]]) -> str:
        if not docs or docs[0].get("score", 0) < 0.015:
            return ("Saya belum menemukan informasi yang cukup pada knowledge base bengkel. "
                    "Silakan periksa data pada modul aplikasi terkait.")
        first = docs[0]
        content = first["content"]
        # Master barang hanya menyimpan lokasi dan stok minimum, bukan saldo stok berjalan.
        if intent == "inventory_stock":
            return ("Saya menemukan informasi persediaan pada knowledge base. " + content +
                    " Untuk jumlah stok aktual, periksa saldo terbaru pada modul Gudang aplikasi.")
        if intent == "finance_summary":
            return (content + " Untuk nilai keuangan resmi per periode, gunakan rekap pada modul Keuangan aplikasi.")
        if intent == "service_mechanic":
            return (content + " Nilai ongkos pada dataset merupakan ringkasan historis dan bukan tarif resmi terbaru.")
        return content

    def chat(self, question: str, top_k: int = 4) -> dict[str, Any]:
        self.load()
        q = " ".join(str(question).strip().split())
        if not q:
            raise ValueError("Pertanyaan tidak boleh kosong.")
        intent_result = self.intent_classifier.classify(q)
        intent = intent_result["intent"]
        if not intent_result["in_scope"]:
            return {"answer": OUT_OF_SCOPE_REPLY, "intent": intent,
                    "confidence": intent_result["confidence"], "in_scope": False,
                    "mode": "guard", "sources": [], "prompt_version": "btjm-assistant-v1.0",
                    "warning": "Pertanyaan di luar ruang lingkup asisten bengkel."}

        docs = self.rag_service.search(q, top_k=top_k, intent=intent)
        prompt = build_structured_prompt(q, intent_result, docs)
        warning = None
        if self.configured:
            try:
                answer = self._generate(prompt)
                mode = "gemini_rag"
            except Exception as exc:  # noqa: BLE001 - fallback tetap tersedia
                answer = self._fallback(q, intent, docs)
                mode = "rag_fallback"
                warning = f"Generative AI tidak tersedia ({type(exc).__name__}); jawaban berasal dari knowledge base."
        else:
            answer = self._fallback(q, intent, docs)
            mode = "rag_fallback"
            warning = "GEMINI_API_KEY belum diatur; menggunakan jawaban berbasis retrieval."

        return {"answer": answer, "intent": intent, "confidence": intent_result["confidence"],
                "in_scope": True, "mode": mode,
                "sources": [{"id": d["id"], "title": d["title"], "source": d["source"],
                             "score": d["score"]} for d in docs],
                "prompt_version": "btjm-assistant-v1.0", "warning": warning}
