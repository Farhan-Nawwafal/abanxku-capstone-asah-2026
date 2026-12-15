"""Latih classifier intent percakapan untuk asisten Bengkel Terus Jaya Motor.

Jalankan dari root repository: python -m src.train_intent
Model target ini TERPISAH dari classifier laris/tidak laris pada models/classifier.joblib.
"""
from __future__ import annotations

import argparse
import json
from pathlib import Path

import joblib
import pandas as pd
from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.feature_selection import SelectKBest, chi2
from sklearn.linear_model import LogisticRegression
from sklearn.metrics import accuracy_score, classification_report, confusion_matrix, f1_score
from sklearn.model_selection import train_test_split
from sklearn.pipeline import FeatureUnion, Pipeline

ROOT = Path(__file__).resolve().parents[1]
DEFAULT_DATA = ROOT / "data" / "intent" / "intent_examples.csv"
DEFAULT_MODEL = ROOT / "models" / "intent_classifier.joblib"
DEFAULT_REPORT = ROOT / "reports" / "sidequests" / "intent_classifier_metrics.json"
RANDOM_STATE = 42


def build_pipeline() -> Pipeline:
    features = FeatureUnion([
        ("word_tfidf", TfidfVectorizer(ngram_range=(1, 2), min_df=1,
                                       strip_accents="unicode", sublinear_tf=True,
                                       max_features=12000)),
        ("char_tfidf", TfidfVectorizer(analyzer="char_wb", ngram_range=(3, 5),
                                       min_df=1, sublinear_tf=True, max_features=18000)),
    ])
    return Pipeline([
        ("features", features),
        ("classifier", LogisticRegression(C=2.0, class_weight="balanced",
                                           max_iter=4000, random_state=RANDOM_STATE)),
    ])


def train(data_path: Path = DEFAULT_DATA, model_path: Path = DEFAULT_MODEL,
          report_path: Path = DEFAULT_REPORT) -> dict:
    df = pd.read_csv(data_path).dropna(subset=["text", "intent"])
    df["text"] = df["text"].astype(str).str.strip()
    df["intent"] = df["intent"].astype(str).str.strip()
    if df["intent"].nunique() < 4:
        raise ValueError("Dataset intent harus memiliki minimal empat kategori.")
    if df["text"].duplicated().any():
        df = df.drop_duplicates(subset=["text", "intent"])

    x_train, x_test, y_train, y_test = train_test_split(
        df["text"], df["intent"], test_size=0.25,
        random_state=RANDOM_STATE, stratify=df["intent"])
    evaluation_model = build_pipeline().fit(x_train, y_train)
    pred = evaluation_model.predict(x_test)
    labels = sorted(df["intent"].unique())
    report = classification_report(y_test, pred, labels=labels, output_dict=True,
                                   zero_division=0)
    matrix = confusion_matrix(y_test, pred, labels=labels)

    # Model produksi dilatih ulang pada seluruh contoh berlabel setelah evaluasi holdout.
    production_model = build_pipeline().fit(df["text"], df["intent"])
    model_path.parent.mkdir(parents=True, exist_ok=True)
    report_path.parent.mkdir(parents=True, exist_ok=True)
    joblib.dump(production_model, model_path, compress=3)
    payload = {
        "model": str(model_path.relative_to(ROOT)),
        "dataset": str(data_path.relative_to(ROOT)),
        "examples_total": int(len(df)),
        "examples_train": int(len(x_train)),
        "examples_holdout": int(len(x_test)),
        "class_counts": {k: int(v) for k, v in df["intent"].value_counts().sort_index().items()},
        "labels": labels,
        "holdout_accuracy": float(accuracy_score(y_test, pred)),
        "holdout_macro_f1": float(f1_score(y_test, pred, average="macro")),
        "holdout_weighted_f1": float(f1_score(y_test, pred, average="weighted")),
        "classification_report": report,
        "confusion_matrix": matrix.tolist(),
        "confusion_matrix_labels": labels,
        "note": "Evaluasi holdout berasal dari contoh pertanyaan kurasi/sintetis; bukan estimasi akurasi percakapan pelanggan nyata.",
    }
    report_path.write_text(json.dumps(payload, ensure_ascii=False, indent=2), encoding="utf-8")
    print(json.dumps(payload, ensure_ascii=False, indent=2))
    return payload


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--data", type=Path, default=DEFAULT_DATA)
    parser.add_argument("--model", type=Path, default=DEFAULT_MODEL)
    parser.add_argument("--report", type=Path, default=DEFAULT_REPORT)
    args = parser.parse_args()
    train(args.data, args.model, args.report)
