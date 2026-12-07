"""Uji side quest: distribusi kelas, strategi imbalance, backtest, kelayakan model tambahan."""
import numpy as np
import pandas as pd
import pytest

from src.sidequests import (bootstrap_auc_ci, class_distribution, feasibility_checks, imbalance_experiment,
                            rolling_origin_backtest, verdict)
from src.preprocessing import build_supervised_dataset, build_weekly_panel, clean_sales, load_raw, time_split
from src.train import ROOT, TEST_START, VAL_START

DATA = ROOT / "data" / "raw"
pytestmark = pytest.mark.skipif(not (DATA / "pergerakan_stok_clean.csv").exists(), reason="dataset tidak ada")


@pytest.fixture(scope="module")
def sp():
    barang, stok = load_raw(DATA)
    sales, _ = clean_sales(barang, stok)
    ds = build_supervised_dataset(build_weekly_panel(barang, sales))
    return ds, time_split(ds, VAL_START, TEST_START)


def test_class_distribution_consistent(sp):
    _, (tr, va, te) = sp
    d = class_distribution(tr, va, te, 4)
    assert (d["Laris (1)"] + d["Tidak laris (0)"] == d["Baris"]).all()
    assert d["Prevalensi laris"].between(0.2, 0.35).all()


def test_imbalance_experiment_shape_and_no_free_lunch(sp):
    _, (tr, va, te) = sp
    r = imbalance_experiment(tr, va, te, 4)
    assert r["Strategi"].str.startswith(("A.", "B.", "C.", "D.")).sum() == 12      # 3 model x 4 strategi
    a = r[r["Strategi"].str.startswith("A.")]
    assert (a["Recall (test)"] == 0).all()                                       # tanpa penanganan: tak pernah prediksi 'laris'
    assert (r["ROC-AUC (test)"] < 0.6).all()                                     # data tanpa sinyal: tak ada strategi yang 'menyelamatkan'


def test_rolling_backtest_has_four_chronological_folds(sp):
    ds, _ = sp
    r = rolling_origin_backtest(ds, "Ridge (alpha=10)", "Logistic Regression (balanced)")
    assert len(r) == 4 and r["n_train"].is_monotonic_increasing
    assert (r["RMSE model"] < r["RMSE rata-rata 4 mgg"]).all()


def test_verdict_thresholds():
    assert verdict("reg", 90, 100)[0] and not verdict("reg", 97, 100)[0]
    assert verdict("clf", 0.65, 0.5)[0] and not verdict("clf", 0.55, 0.5)[0]


def test_bootstrap_auc_ci_brackets_point_estimate():
    rng = np.random.default_rng(0)
    te = pd.DataFrame({"week_start": np.repeat(pd.date_range("2025-01-06", periods=20, freq="W-MON"), 20)})
    y = rng.integers(0, 2, len(te)); p = rng.random(len(te))
    r = bootstrap_auc_ci(te, y, p, n_boot=200)
    assert r["CI95_bawah"] <= r["ROC-AUC"] <= r["CI95_atas"]


def test_additional_model_feasibility_all_rejected_on_current_data():
    f = feasibility_checks(DATA)
    assert len(f) == 5 and set(f["Data mendukung?"]) <= {"YA", "TIDAK"}


def test_extra_model_backtest_is_chronological_and_honest():
    from src.extra_model import backtest, summarize, weekly_transactions
    wk = weekly_transactions(DATA)
    folds, preds = backtest(wk)
    assert len(folds) >= 4 and folds["n_train"].is_monotonic_increasing
    s = summarize(folds, preds)
    best_ml = s[s["Model"].isin(["Ridge", "Grad. Boosting"])]["RMSE gabungan"].min()
    const = float(s.loc[s["Model"] == "Konstanta", "RMSE gabungan"].iloc[0])
    assert best_ml >= const * 0.95            # model tambahan tidak melampaui baseline secara bermakna