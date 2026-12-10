"""Side quest #4: model tambahan (pembanding) - prediksi jumlah transaksi mingguan.

Tidak dipakai di API. Tujuannya menguji secara jujur apakah data tabel `transaksi` mendukung model tambahan.
"""
from __future__ import annotations

from pathlib import Path

import numpy as np
import pandas as pd
from sklearn.ensemble import HistGradientBoostingRegressor
from sklearn.linear_model import Ridge
from sklearn.pipeline import Pipeline
from sklearn.preprocessing import StandardScaler

from .modeling import SEED
from .sidequests import _rmse, _weekly_lag_frame


def weekly_transactions(data_dir: str | Path) -> pd.Series:
    trx = pd.read_csv(Path(data_dir) / "transaksi_clean.csv", parse_dates=["tanggal"])
    s = trx.set_index("tanggal").resample("W-SUN").size().astype(float)
    return s.iloc[1:-1]                      # buang minggu pertama/terakhir yang tidak penuh


def backtest(series: pd.Series, first_train: int = 40, block: int = 10) -> tuple[pd.DataFrame, pd.DataFrame]:
    """Expanding-window: latih pada masa lalu, uji pada 10 minggu berikutnya. Return (ringkasan per fold, prediksi)."""
    df = _weekly_lag_frame(series)
    X = [c for c in df.columns if c != "y"]
    models = {"Ridge": lambda: Pipeline([("s", StandardScaler()), ("m", Ridge(alpha=10))]),
              "Grad. Boosting": lambda: HistGradientBoostingRegressor(max_iter=150, max_leaf_nodes=6, min_samples_leaf=10,
                                                                    learning_rate=0.05, random_state=SEED)}
    folds, preds = [], []
    for k, fs in enumerate(range(first_train, len(df) - block + 1, block), start=1):
        tr, te = df.iloc[:fs], df.iloc[fs:fs + block]
        p = {n: f().fit(tr[X], tr["y"]).predict(te[X]) for n, f in models.items()}
        p["Konstanta"] = np.full(len(te), tr["y"].mean())
        p["Rata-rata 4 minggu"] = te["roll4"].to_numpy()
        p["Minggu lalu"] = te["lag_1"].to_numpy()
        folds.append({"Fold": k, "n_train": len(tr), **{f"RMSE {n}": _rmse(te["y"], v) for n, v in p.items()}})
        preds.append(pd.DataFrame({"week": te.index, "Aktual": te["y"].to_numpy(), **p, "Fold": k}))
    return pd.DataFrame(folds), pd.concat(preds, ignore_index=True)


def summarize(folds: pd.DataFrame, preds: pd.DataFrame) -> pd.DataFrame:
    """RMSE gabungan semua fold + jumlah fold yang dimenangkan terhadap konstanta."""
    rows = []
    for n in ["Ridge", "Grad. Boosting", "Konstanta", "Rata-rata 4 minggu", "Minggu lalu"]:
        rows.append({"Model": n, "RMSE gabungan": _rmse(preds["Aktual"], preds[n]),
                     "Menang vs konstanta (fold)": int((folds[f"RMSE {n}"] < folds["RMSE Konstanta"]).sum())
                     if n != "Konstanta" else np.nan})
    out = pd.DataFrame(rows).sort_values("RMSE gabungan").reset_index(drop=True)
    return out