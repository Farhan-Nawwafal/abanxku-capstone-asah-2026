"""Layanan klasifikasi intent untuk pertanyaan pengguna (bukan classifier barang laris)."""
from __future__ import annotations

from pathlib import Path
from typing import Any

import joblib

DEFAULT_INTENT_MODEL = Path(__file__).resolve().parents[1] / "models" / "intent_classifier.joblib"

class IntentModelNotLoaded(RuntimeError):
    pass

class IntentClassifier:
    def __init__(self, model_path: str | Path | None = None):
        self.model_path = Path(model_path or DEFAULT_INTENT_MODEL)
        self.model = None

    def load(self) -> None:
        if not self.model_path.exists():
            raise IntentModelNotLoaded(
                f"model intent tidak ditemukan: {self.model_path}; jalankan `python -m src.train_intent`")
        self.model = joblib.load(self.model_path)

    @property
    def loaded(self) -> bool:
        return self.model is not None

    def classify(self, text: str) -> dict[str, Any]:
        if not self.loaded:
            raise IntentModelNotLoaded("model intent belum dimuat")
        question = " ".join(str(text).strip().split())
        if not question:
            raise ValueError("Pertanyaan tidak boleh kosong.")
        probabilities = self.model.predict_proba([question])[0]
        classes = list(self.model.classes_)
        best_idx = int(probabilities.argmax())
        predicted_intent = str(classes[best_idx])
        confidence = float(probabilities[best_idx])
        # Ambang konservatif: pertanyaan ambigu tidak dipaksa masuk ke domain bengkel.
        # Nilai ambang dikalibrasi sebagai guard operasional; confidence tetap dikembalikan.
        routed_out_of_scope = confidence < 0.28
        intent = "out_of_scope" if routed_out_of_scope else predicted_intent
        return {
            "intent": intent,
            "predicted_intent": predicted_intent,
            "low_confidence_routed_out_of_scope": routed_out_of_scope,
            "confidence": round(confidence, 4),
            "in_scope": intent != "out_of_scope",
            "probabilities": {str(label): round(float(prob), 4)
                              for label, prob in zip(classes, probabilities)},
        }
