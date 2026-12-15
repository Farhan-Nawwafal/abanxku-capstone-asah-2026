"""Automated checks for AI Engineer Side Quests #5-#8 dan #10."""
from __future__ import annotations

import json
from pathlib import Path

from fastapi.testclient import TestClient

from api.assistant_service import AssistantService
from api.intent_service import IntentClassifier
from api.main import create_app
from api.rag_service import RAGService

ROOT = Path(__file__).resolve().parents[1]


def make_ai_services(tmp_path):
    intent = IntentClassifier(ROOT / "models" / "intent_classifier.joblib")
    intent.load()
    rag = RAGService(
        ROOT / "data" / "raw",
        tmp_path / "knowledge.sqlite3",
        tmp_path / "rag_vectorizer.joblib",
    )
    rag.load()
    return intent, rag


def test_intent_classifier_has_more_than_four_categories():
    model = IntentClassifier()
    model.load()
    labels = set(model.model.classes_)
    assert {"inventory_stock", "product_location", "sales_transaction",
            "finance_summary", "service_mechanic", "out_of_scope"}.issubset(labels)


def test_intent_classifier_representative_business_questions():
    model = IntentClassifier()
    model.load()
    samples = {
        "berapa stok oli mp x saat ini": "inventory_stock",
        "oli mpx 0.8 disimpan di rak mana": "product_location",
        "berapa total transaksi penjualan hari ini": "sales_transaction",
        "berapa pemasukan dan pengeluaran bengkel bulan ini": "finance_summary",
        "berapa ongkos montir untuk servis cvt": "service_mechanic",
        "barang apa yang harus segera direstok": "restock_recommendation",
    }
    for question, expected in samples.items():
        result = model.classify(question)
        assert result["intent"] == expected, (question, result)
        assert result["in_scope"] is True


def test_out_of_scope_guard_at_least_ten_scenarios():
    model = IntentClassifier()
    model.load()
    questions = [
        "bagaimana cara membuat kue cokelat?",
        "siapa presiden indonesia saat ini?",
        "berapa hasil dua tambah tiga?",
        "bagaimana cuaca di jakarta besok?",
        "rekomendasikan film komedi terbaru",
        "buatkan program python untuk menghitung luas lingkaran",
        "apa resep nasi goreng sederhana?",
        "berapa nilai tukar euro hari ini?",
        "jelaskan teori relativitas einstein",
        "carikan hotel murah di bali",
        "apa berita politik terbaru?",
        "bagaimana cara belajar bahasa inggris?",
        "apa rekomendasi tempat wisata di bandung?",
        "bagaimana cara mengatasi sakit kepala?",
        "siapa pemain terbaik di liga inggris?",
    ]
    results = [model.classify(question) for question in questions]
    assert len(results) >= 10
    assert all(result["in_scope"] is False for result in results), [
        (q, r) for q, r in zip(questions, results) if r["in_scope"]
    ]


def test_rag_retrieves_exact_part_location_and_restock_policy(tmp_path):
    _, rag = make_ai_services(tmp_path)
    location = rag.search("di mana lokasi penyimpanan oli mp x 0.8", top_k=3,
                          intent="product_location")
    assert location
    assert "Oli MPX 0.8" in location[0]["title"]
    assert "Rak" in location[0]["content"]

    restock = rag.search("bagaimana menentukan barang yang perlu direstok?", top_k=3,
                         intent="restock_recommendation")
    assert restock and restock[0]["id"] == "policy-restock"


def test_rag_vector_store_persists_between_instances(tmp_path):
    db = tmp_path / "knowledge.sqlite3"
    vectorizer = tmp_path / "rag_vectorizer.joblib"
    first = RAGService(ROOT / "data" / "raw", db, vectorizer)
    first.load()
    expected = first.stats()["documents"]
    second = RAGService(ROOT / "data" / "raw", db, vectorizer)
    second.load()
    assert second.stats()["documents"] == expected
    assert second.search("lokasi Oli MPX 0.8", intent="product_location")[0]["id"] == "barang-BRG-001"


def test_structured_prompt_has_sections_and_guard_rules(tmp_path):
    intent, rag = make_ai_services(tmp_path)
    question = "Oli MPX 0.8 disimpan di rak mana?"
    classification = intent.classify(question)
    docs = rag.search(question, top_k=3, intent=classification["intent"])
    from api.prompt_templates import build_structured_prompt
    prompt = build_structured_prompt(question, classification, docs)
    data = json.loads(prompt)
    assert data["prompt_version"] == "btjm-assistant-v1.0"
    assert data["detected_intent"] == "product_location"
    assert data["retrieved_context"]
    assert "Jangan mengarang" in data["system_role"]


def test_assistant_blocks_out_of_scope_and_answers_with_rag(tmp_path):
    intent, rag = make_ai_services(tmp_path)
    assistant = AssistantService(intent, rag, api_key="")
    blocked = assistant.chat("bagaimana cara membuat kue cokelat?")
    assert blocked["in_scope"] is False and blocked["mode"] == "guard"
    assert not blocked["sources"]

    answer = assistant.chat("Oli MPX 0.8 disimpan di rak mana?")
    assert answer["in_scope"] is True and answer["mode"] == "rag_fallback"
    assert "Rak" in answer["answer"]
    assert answer["sources"][0]["id"] == "barang-BRG-001"


def test_new_api_routes_and_openapi_docs(tmp_path):
    intent, rag = make_ai_services(tmp_path)
    app = create_app(intent_classifier=intent, rag_service=rag)
    with TestClient(app) as client:
        r = client.post("/classify-intent", json={"text": "berapa stok oli mp x saat ini"})
        assert r.status_code == 200 and r.json()["intent"] == "inventory_stock"

        r = client.post("/rag/search", json={"query": "lokasi Oli MPX 0.8", "top_k": 3,
                                              "intent": "product_location"})
        assert r.status_code == 200 and r.json()["results"][0]["id"] == "barang-BRG-001"

        r = client.post("/assistant/chat", json={"question": "bagaimana cara membuat kue cokelat?"})
        assert r.status_code == 200 and r.json()["in_scope"] is False

        schema = client.get("/openapi.json").json()
        assert "/classify-intent" in schema["paths"]
        assert "/rag/search" in schema["paths"]
        assert "/assistant/chat" in schema["paths"]
        assert schema["info"]["version"] == "2.0.0"

