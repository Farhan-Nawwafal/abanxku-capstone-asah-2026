"""Hyperparameter tuning dengan validasi silang kronologis.

Side Quest AE #2. Search hanya memakai periode TRAIN; validation dipakai
untuk laporan pemilihan, sedangkan TEST tidak pernah dipakai saat tuning.
Jalankan dari root repository: python -m src.hyperparameter_tuning
"""
from __future__ import annotations

import argparse
import json
from pathlib import Path

import joblib
import numpy as np
import pandas as pd
from sklearn.model_selection import RandomizedSearchCV, TimeSeriesSplit

from .modeling import (classification_models, clf_metrics, regression_models,
                       reg_metrics)
from .preprocessing import (FEATURES, build_supervised_dataset, build_weekly_panel,
                            clean_sales, load_raw, time_split)
from .train import ROOT, TEST_START, VAL_START

SEED = 42


def chronological_row_splits(frame: pd.DataFrame, n_splits: int = 3,
                             test_size_weeks: int = 8) -> list[tuple[np.ndarray, np.ndarray]]:
    """Buat expanding-window folds pada minggu utuh, bukan membelah baris acak."""
    weeks = np.array(sorted(pd.to_datetime(frame["week_start"]).unique()))
    splitter = TimeSeriesSplit(n_splits=n_splits, test_size=test_size_weeks)
    splits: list[tuple[np.ndarray, np.ndarray]] = []
    week_values = pd.to_datetime(frame["week_start"])
    for train_week_idx, valid_week_idx in splitter.split(weeks):
        train_weeks = set(weeks[train_week_idx])
        valid_weeks = set(weeks[valid_week_idx])
        tr_idx = np.flatnonzero(week_values.isin(train_weeks).to_numpy())
        va_idx = np.flatnonzero(week_values.isin(valid_weeks).to_numpy())
        if len(tr_idx) == 0 or len(va_idx) == 0:
            raise ValueError("Fold time-series kosong; periksa rentang tanggal data.")
        splits.append((tr_idx, va_idx))
    return splits


def _tune_regressor(tr: pd.DataFrame, cv_splits):
    estimator = regression_models()["Grad. Boosting Poisson B (besar)"]
    params = {
        "m__learning_rate": [0.02, 0.03, 0.05, 0.08],
        "m__max_iter": [100, 200, 300, 400],
        "m__max_leaf_nodes": [7, 15, 31],
        "m__min_samples_leaf": [20, 40, 70, 100],
        "m__l2_regularization": [0.0, 0.1, 0.5, 1.0, 2.0],
    }
    search = RandomizedSearchCV(
        estimator=estimator, param_distributions=params, n_iter=12,
        scoring="neg_root_mean_squared_error", cv=cv_splits,
        random_state=SEED, n_jobs=1, refit=True, return_train_score=True,
    )
    search.fit(tr[FEATURES], tr["demand"])
    return search


def _tune_classifier(tr: pd.DataFrame, threshold: int, cv_splits):
    estimator = classification_models()["Grad. Boosting (kecil)"]
    params = {
        "m__learning_rate": [0.02, 0.03, 0.05, 0.08],
        "m__max_iter": [75, 100, 150, 250, 350],
        "m__max_leaf_nodes": [5, 7, 11, 15, 23],
        "m__min_samples_leaf": [20, 40, 70, 100, 150],
        "m__l2_regularization": [0.0, 0.1, 0.5, 1.0, 2.0],
    }
    search = RandomizedSearchCV(
        estimator=estimator, param_distributions=params, n_iter=12,
        scoring="roc_auc", cv=cv_splits,
        random_state=SEED, n_jobs=1, refit=True, return_train_score=True,
    )
    y = (tr["demand"] >= threshold).astype(int)
    search.fit(tr[FEATURES], y)
    return search


def run(data_dir: Path = ROOT / "data" / "raw",
        models_dir: Path = ROOT / "models",
        reports_dir: Path = ROOT / "reports" / "sidequests",
        verbose: bool = True) -> dict:
    reports_dir.mkdir(parents=True, exist_ok=True)
    (models_dir / "candidates").mkdir(parents=True, exist_ok=True)

    barang, stok = load_raw(data_dir)
    sales, _ = clean_sales(barang, stok)
    panel = build_weekly_panel(barang, sales)
    ds = build_supervised_dataset(panel)
    tr, va, te = time_split(ds, VAL_START, TEST_START)
    threshold = int(np.ceil(tr["demand"].quantile(0.75)))
    cv_splits = chronological_row_splits(tr, n_splits=3, test_size_weeks=8)

    if verbose:
        print(f"Train/validasi/test: {len(tr)}/{len(va)}/{len(te)} baris")
        print(f"CV: {len(cv_splits)} expanding-window fold; setiap validasi = 8 minggu")
        print("Mulai tuning regresi...")
    reg_search = _tune_regressor(tr, cv_splits)
    if verbose:
        print("Mulai tuning klasifikasi...")
    clf_search = _tune_classifier(tr, threshold, cv_splits)

    # Pembanding: estimator yang dipakai versi awal project, dilatih hanya pada TRAIN.
    reg_default = regression_models()["Grad. Boosting Poisson B (besar)"].fit(tr[FEATURES], tr["demand"])
    clf_default = classification_models()["Grad. Boosting (kecil)"].fit(
        tr[FEATURES], (tr["demand"] >= threshold).astype(int))
    constant_val = np.full(len(va), float(tr["demand"].mean()))
    constant_test = np.full(len(te), float(tr["demand"].mean()))

    rows = []
    for name, model in [("Model awal (parameter tetap)", reg_default),
                        ("Model hasil RandomizedSearchCV", reg_search.best_estimator_)]:
        rows.append({"target": "regresi", "model": name,
                     "cv_score": float(-reg_search.best_score_) if name.startswith("Model hasil") else np.nan,
                     "rmse_validasi": reg_metrics(va["demand"], model.predict(va[FEATURES]))["RMSE"],
                     "rmse_test": reg_metrics(te["demand"], model.predict(te[FEATURES]))["RMSE"],
                     "baseline_konstan_rmse_validasi": reg_metrics(va["demand"], constant_val)["RMSE"],
                     "baseline_konstan_rmse_test": reg_metrics(te["demand"], constant_test)["RMSE"]})

    y_va, y_te = (va["demand"] >= threshold).astype(int), (te["demand"] >= threshold).astype(int)
    for name, model in [("Model awal (parameter tetap)", clf_default),
                        ("Model hasil RandomizedSearchCV", clf_search.best_estimator_)]:
        pv = model.predict_proba(va[FEATURES])[:, 1]
        pt = model.predict_proba(te[FEATURES])[:, 1]
        rows.append({"target": "klasifikasi_laris", "model": name,
                     "cv_score": float(clf_search.best_score_) if name.startswith("Model hasil") else np.nan,
                     "roc_auc_validasi": clf_metrics(y_va, pv)["ROC-AUC"],
                     "roc_auc_test": clf_metrics(y_te, pt)["ROC-AUC"],
                     "baseline_acak_roc_auc": 0.5})

    comparison = pd.DataFrame(rows)
    comparison.to_csv(reports_dir / "hyperparameter_tuning.csv", index=False)

    # Simpan kandidat terpisah. Model produksi tidak otomatis diganti tanpa bukti
    # bahwa hasil tuning mengungguli baseline pada validasi dan test.
    reg_path = models_dir / "candidates" / "regressor_tuned_candidate.joblib"
    clf_path = models_dir / "candidates" / "classifier_tuned_candidate.joblib"
    joblib.dump(reg_search.best_estimator_, reg_path, compress=3)
    joblib.dump(clf_search.best_estimator_, clf_path, compress=3)

    reg_tuned_row = comparison[(comparison.target == "regresi") &
                               (comparison.model == "Model hasil RandomizedSearchCV")].iloc[0]
    clf_tuned_row = comparison[(comparison.target == "klasifikasi_laris") &
                               (comparison.model == "Model hasil RandomizedSearchCV")].iloc[0]
    reg_pass = (reg_tuned_row["rmse_validasi"] < reg_tuned_row["baseline_konstan_rmse_validasi"] and
                reg_tuned_row["rmse_test"] < reg_tuned_row["baseline_konstan_rmse_test"])
    clf_pass = (clf_tuned_row["roc_auc_validasi"] > 0.5 and clf_tuned_row["roc_auc_test"] > 0.5)

    result = {
        "protocol": "RandomizedSearchCV; 3 expanding-window folds; each validation fold = 8 whole weeks; search only on train.",
        "dataset": {"train_rows": len(tr), "validation_rows": len(va), "test_rows": len(te),
                    "train_weeks": int(tr.week_start.nunique()), "laris_threshold": threshold},
        "regression": {"best_params": reg_search.best_params_, "cv_rmse": float(-reg_search.best_score_),
                       "validation_rmse": float(reg_tuned_row["rmse_validasi"]),
                       "test_rmse": float(reg_tuned_row["rmse_test"]),
                       "baseline_validation_rmse": float(reg_tuned_row["baseline_konstan_rmse_validasi"]),
                       "baseline_test_rmse": float(reg_tuned_row["baseline_konstan_rmse_test"]),
                       "beats_constant_baseline_on_validation_and_test": bool(reg_pass),
                       "candidate_artifact": str(reg_path.relative_to(models_dir.parent))},
        "classification": {"best_params": clf_search.best_params_, "cv_roc_auc": float(clf_search.best_score_),
                            "validation_roc_auc": float(clf_tuned_row["roc_auc_validasi"]),
                            "test_roc_auc": float(clf_tuned_row["roc_auc_test"]),
                            "random_baseline_roc_auc": 0.5,
                            "above_random_on_validation_and_test": bool(clf_pass),
                            "candidate_artifact": str(clf_path.relative_to(models_dir.parent))},
        "deployment_note": "Kandidat tuning disimpan terpisah. Jangan mengganti artefak produksi bila metrik tidak mengungguli baseline secara konsisten.",
    }
    (reports_dir / "hyperparameter_tuning.json").write_text(
        json.dumps(result, ensure_ascii=False, indent=2), encoding="utf-8")

    if verbose:
        print("\nHasil perbandingan tuning:")
        print(comparison.to_string(index=False))
        print("\nBest params regresi:", reg_search.best_params_)
        print("Best params klasifikasi:", clf_search.best_params_)
        print("Kandidat disimpan ke models/candidates/; model produksi awal tidak ditimpa.")
    return {"comparison": comparison, "result": result}


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--data-dir", type=Path, default=ROOT / "data" / "raw")
    parser.add_argument("--models-dir", type=Path, default=ROOT / "models")
    parser.add_argument("--reports-dir", type=Path, default=ROOT / "reports" / "sidequests")
    args = parser.parse_args()
    run(args.data_dir, args.models_dir, args.reports_dir)
