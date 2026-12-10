"""Side quest AE nomor 1, 3, dan 4 (nomor 2 sengaja ditunda).

  1. Menangani ketidakseimbangan kelas  -> class_distribution(), imbalance_experiment()
  3. Menguji model pada data uji        -> holdout_report(), rolling_origin_backtest(),
                                           unseen_items_check(), bootstrap_*()
  4. Model tambahan jika data mendukung -> feasibility_checks()

Jalankan semuanya:  python -m src.sidequests     (hasil: reports/sidequests/*.csv)
"""
from __future__ import annotations

import argparse
from pathlib import Path

import numpy as np
import pandas as pd
from sklearn.base import clone
from sklearn.compose import ColumnTransformer
from sklearn.ensemble import HistGradientBoostingRegressor
from sklearn.linear_model import Ridge
from sklearn.metrics import (average_precision_score, balanced_accuracy_score, f1_score,
                             mean_squared_error, precision_score, r2_score, recall_score, roc_auc_score)
from sklearn.model_selection import GroupKFold
from sklearn.pipeline import Pipeline
from sklearn.preprocessing import OneHotEncoder, StandardScaler
from sklearn.utils import resample

from .modeling import SEED, classification_models, reg_metrics, regression_models
from .preprocessing import FEATURES

ROOT = Path(__file__).resolve().parents[1]


def _rmse(y, p) -> float:
    return float(np.sqrt(mean_squared_error(y, p)))


# =========================================================================== #
# 1. KETIDAKSEIMBANGAN KELAS
# =========================================================================== #
def class_distribution(tr, va, te, thr: int) -> pd.DataFrame:
    rows = []
    for name, d in [("train", tr), ("val", va), ("test", te)]:
        pos = int((d["demand"] >= thr).sum())
        rows.append({"Split": name, "Baris": len(d), "Laris (1)": pos, "Tidak laris (0)": len(d) - pos,
                     "Prevalensi laris": pos / len(d), "Rasio 0:1": (len(d) - pos) / max(pos, 1)})
    return pd.DataFrame(rows)


def class_distribution_by_category(tr, thr: int) -> pd.DataFrame:
    g = tr.assign(laris=(tr["demand"] >= thr).astype(int)).groupby("kategori")["laris"].agg(["size", "mean"])
    return g.rename(columns={"size": "Baris train", "mean": "Prevalensi laris"}).sort_values("Prevalensi laris")


def _cm(y, proba, thr: float = 0.5) -> dict[str, float]:
    y = np.asarray(y)
    pred = (np.asarray(proba) >= thr).astype(int)
    return {"Precision": precision_score(y, pred, zero_division=0),
            "Recall": recall_score(y, pred, zero_division=0),
            "F1": f1_score(y, pred, zero_division=0),
            "Balanced Acc": balanced_accuracy_score(y, pred),
            "ROC-AUC": roc_auc_score(y, proba),
            "PR-AUC": average_precision_score(y, proba)}


def _best_f1_threshold(y, proba) -> float:
    grid = np.linspace(0.05, 0.95, 91)
    f1s = [f1_score(y, (proba >= t).astype(int), zero_division=0) for t in grid]
    return float(grid[int(np.argmax(f1s))])


def imbalance_experiment(tr, va, te, thr: int) -> pd.DataFrame:
    """Bandingkan 4 strategi penanganan imbalance pada tiap model klasifikasi (metrik sama)."""
    ytr, yva, yte = ((d["demand"] >= thr).astype(int).to_numpy() for d in (tr, va, te))
    rows = []

    p = float(yva.mean()), float(yte.mean())
    for label, pos_pred in (("Baseline: selalu 'laris'", True), ("Baseline: selalu 'tidak laris'", False)):
        def _const(y, prev):
            pr = prev if pos_pred else 0.0
            rc = 1.0 if pos_pred else 0.0
            f1 = 2 * pr * rc / (pr + rc) if (pr + rc) else 0.0
            return {"Precision": pr, "Recall": rc, "F1": f1, "Balanced Acc": 0.5, "ROC-AUC": 0.5, "PR-AUC": prev}
        rows.append({"Model": "-", "Strategi": label, "Threshold": np.nan,
                     **{f"{k} (val)": v for k, v in _const(yva, p[0]).items()},
                     **{f"{k} (test)": v for k, v in _const(yte, p[1]).items()}})

    for name, base in classification_models().items():
        short = name.split(" (")[0]
        strategies = {
            "A. Tanpa penanganan": dict(cw=None, over=False, tune=False),
            "B. class_weight='balanced'": dict(cw="balanced", over=False, tune=False),
            "C. Random oversampling kelas laris": dict(cw=None, over=True, tune=False),
            "D. Tanpa bobot + threshold optimal (F1 di validasi)": dict(cw=None, over=False, tune=True),
        }
        for sname, cfg in strategies.items():
            m = clone(base).set_params(m__class_weight=cfg["cw"])
            Xtr, y_fit = tr[FEATURES], ytr
            if cfg["over"]:
                pos = tr[ytr == 1]
                neg = tr[ytr == 0]
                pos_up = resample(pos, replace=True, n_samples=len(neg), random_state=SEED)
                bal = pd.concat([neg, pos_up]).sample(frac=1, random_state=SEED)
                Xtr, y_fit = bal[FEATURES], (bal["demand"] >= thr).astype(int).to_numpy()
            m.fit(Xtr, y_fit)
            pv, pt = m.predict_proba(va[FEATURES])[:, 1], m.predict_proba(te[FEATURES])[:, 1]
            t = _best_f1_threshold(yva, pv) if cfg["tune"] else 0.5
            rows.append({"Model": short, "Strategi": sname, "Threshold": t,
                         **{f"{k} (val)": v for k, v in _cm(yva, pv, t).items()},
                         **{f"{k} (test)": v for k, v in _cm(yte, pt, t).items()}})
    return pd.DataFrame(rows)


# =========================================================================== #
# 3. UJI MODEL PADA DATA YANG TIDAK DIPAKAI TRAINING
# =========================================================================== #
def holdout_report(tr, va, te, reg_name: str, clf_name: str, thr: int) -> tuple[pd.DataFrame, pd.DataFrame]:
    """Model terpilih di-fit pada train+val, dievaluasi pada periode test (tidak pernah dilihat)."""
    trva = pd.concat([tr, va])
    reg = regression_models()[reg_name].fit(trva[FEATURES], trva["demand"])
    clf = classification_models()[clf_name].fit(trva[FEATURES], (trva["demand"] >= thr).astype(int))
    pred = np.clip(reg.predict(te[FEATURES]), 0, None)
    const = np.full(len(te), trva["demand"].mean())
    rrows = [{"Model": reg_name + " (dipilih)", **reg_metrics(te["demand"], pred)},
             {"Model": "Baseline: konstanta (rata-rata train+val)", **reg_metrics(te["demand"], const)},
             {"Model": "Baseline: rata-rata historis barang", **reg_metrics(te["demand"], te["hist_mean"])},
             {"Model": "Baseline: rata-rata 4 minggu", **reg_metrics(te["demand"], te["roll_mean_4"])},
             {"Model": "Baseline: minggu lalu", **reg_metrics(te["demand"], te["lag_1"])}]
    yte = (te["demand"] >= thr).astype(int).to_numpy()
    proba = clf.predict_proba(te[FEATURES])[:, 1]
    crows = [{"Model": clf_name + " (dipilih)", **_cm(yte, proba)},
             {"Model": "Baseline: skor = rata-rata 8 minggu", **_cm(yte, te["roll_mean_8"].to_numpy(), thr)}]
    return pd.DataFrame(rrows), pd.DataFrame(crows)


def rolling_origin_backtest(ds: pd.DataFrame, reg_name: str, clf_name: str,
                            n_folds: int = 4, block_weeks: int = 13) -> pd.DataFrame:
    """Uji beberapa periode berurutan: tiap fold dilatih pada masa lalu, diuji pada blok 13 minggu berikutnya."""
    weeks = np.sort(ds["week_start"].unique())
    rows = []
    for k in range(n_folds):
        start = len(weeks) - (n_folds - k) * block_weeks
        test_w = weeks[start:start + block_weeks]
        tr = ds[ds["week_start"] < test_w[0]]
        te = ds[ds["week_start"].isin(test_w)]
        thr = int(np.ceil(tr["demand"].quantile(0.75)))
        reg = regression_models()[reg_name].fit(tr[FEATURES], tr["demand"])
        pred = np.clip(reg.predict(te[FEATURES]), 0, None)
        const = np.full(len(te), tr["demand"].mean())
        clf = classification_models()[clf_name].fit(tr[FEATURES], (tr["demand"] >= thr).astype(int))
        yte = (te["demand"] >= thr).astype(int)
        rows.append({
            "Fold": k + 1, "Train sampai": str(pd.Timestamp(tr["week_start"].max()).date()),
            "Test": f"{pd.Timestamp(test_w[0]).date()} s.d. {pd.Timestamp(test_w[-1]).date()}",
            "n_train": len(tr), "n_test": len(te),
            "RMSE model": _rmse(te["demand"], pred), "RMSE konstanta": _rmse(te["demand"], const),
            "RMSE rata-rata 4 mgg": _rmse(te["demand"], te["roll_mean_4"]),
            "R2 model": r2_score(te["demand"], pred),
            "ROC-AUC klasifikasi": roc_auc_score(yte, clf.predict_proba(te[FEATURES])[:, 1]),
        })
    return pd.DataFrame(rows)


def unseen_items_check(ds: pd.DataFrame, reg_name: str, test_start: str, n_splits: int = 5) -> pd.DataFrame:
    """Uji ganda: barang yang tidak pernah muncul di training DAN periode di masa depan."""
    ts = pd.Timestamp(test_start)
    items = ds["barang_id"].to_numpy()
    rows = []
    for k, (_, held) in enumerate(GroupKFold(n_splits=n_splits).split(ds, groups=items)):
        held_items = set(items[held])
        is_held = ds["barang_id"].isin(held_items)
        tr = ds[(~is_held) & (ds["week_start"] < ts)]
        te = ds[is_held & (ds["week_start"] >= ts)]
        reg = regression_models()[reg_name].fit(tr[FEATURES], tr["demand"])
        pred = np.clip(reg.predict(te[FEATURES]), 0, None)
        rows.append({"Fold": k + 1, "Barang baru": len(held_items), "n_test": len(te),
                     "RMSE model": _rmse(te["demand"], pred),
                     "RMSE konstanta": _rmse(te["demand"], np.full(len(te), tr["demand"].mean())),
                     "RMSE rata-rata historis barang": _rmse(te["demand"], te["hist_mean"])})
    return pd.DataFrame(rows)


def bootstrap_rmse_diff(te: pd.DataFrame, pred, const_pred, n_boot: int = 2000, seed: int = SEED) -> dict:
    """CI 95% untuk (RMSE model - RMSE konstanta), resampling per MINGGU (galat antar-barang ssepekan berkorelasi)."""
    y = te["demand"].to_numpy()
    se_m, se_c = (y - np.asarray(pred)) ** 2, (y - np.asarray(const_pred)) ** 2
    wk = te["week_start"].to_numpy()
    uw = np.unique(wk)
    sm = np.array([se_m[wk == w].sum() for w in uw]); sc = np.array([se_c[wk == w].sum() for w in uw])
    n = np.array([(wk == w).sum() for w in uw])
    rng = np.random.default_rng(seed)
    idx = rng.integers(0, len(uw), size=(n_boot, len(uw)))
    diff = np.sqrt(sm[idx].sum(1) / n[idx].sum(1)) - np.sqrt(sc[idx].sum(1) / n[idx].sum(1))
    point = np.sqrt(sm.sum() / n.sum()) - np.sqrt(sc.sum() / n.sum())
    lo, hi = np.percentile(diff, [2.5, 97.5])
    return {"selisih_RMSE": float(point), "CI95_bawah": float(lo), "CI95_atas": float(hi),
            "model_lebih_baik_bermakna": bool(hi < 0)}


def bootstrap_auc_ci(te: pd.DataFrame, y, proba, n_boot: int = 1000, seed: int = SEED) -> dict:
    y, proba = np.asarray(y), np.asarray(proba)
    wk = te["week_start"].to_numpy()
    uw = np.unique(wk)
    groups = [np.where(wk == w)[0] for w in uw]
    rng = np.random.default_rng(seed)
    aucs = []
    for _ in range(n_boot):
        pick = rng.integers(0, len(uw), size=len(uw))
        ix = np.concatenate([groups[i] for i in pick])
        if y[ix].min() != y[ix].max():
            aucs.append(roc_auc_score(y[ix], proba[ix]))
    lo, hi = np.percentile(aucs, [2.5, 97.5])
    return {"ROC-AUC": float(roc_auc_score(y, proba)), "CI95_bawah": float(lo), "CI95_atas": float(hi),
            "CI_mencakup_0.5": bool(lo <= 0.5 <= hi)}


def significance_report(tr, va, te, reg_name: str, clf_name: str, thr: int) -> pd.DataFrame:
    trva = pd.concat([tr, va])
    reg = regression_models()[reg_name].fit(trva[FEATURES], trva["demand"])
    clf = classification_models()[clf_name].fit(trva[FEATURES], (trva["demand"] >= thr).astype(int))
    pred = np.clip(reg.predict(te[FEATURES]), 0, None)
    r = bootstrap_rmse_diff(te, pred, np.full(len(te), trva["demand"].mean()))
    c = bootstrap_auc_ci(te, (te["demand"] >= thr).astype(int), clf.predict_proba(te[FEATURES])[:, 1])
    return pd.DataFrame([
        {"Uji": "Regresi: RMSE model - RMSE konstanta (negatif = model lebih baik)", **{k: r[k] for k in r}},
        {"Uji": "Klasifikasi: ROC-AUC (0.5 = tebakan acak)", "selisih_RMSE": c["ROC-AUC"],
         "CI95_bawah": c["CI95_bawah"], "CI95_atas": c["CI95_atas"], "model_lebih_baik_bermakna": not c["CI_mencakup_0.5"]},
    ])


# =========================================================================== #
# 4. MODEL TAMBAHAN: APAKAH DATA MENDUKUNG?
# =========================================================================== #
MIN_GAIN_REG = 0.05     # model dianggap bermanfaat bila RMSE >= 5% lebih rendah dari baseline terbaik
MIN_AUC_CLF = 0.60      # atau ROC-AUC >= 0.60 untuk klasifikasi


def verdict(kind: str, model_score: float, baseline_score: float) -> tuple[bool, str]:
    """kind='reg': skor = RMSE (kecil lebih baik); kind='clf': skor = ROC-AUC (besar lebih baik)."""
    if kind == "reg":
        gain = (baseline_score - model_score) / baseline_score
        return gain >= MIN_GAIN_REG, f"RMSE {gain:+.1%} vs baseline terbaik (syarat >= {MIN_GAIN_REG:.0%})"
    return model_score >= MIN_AUC_CLF, f"ROC-AUC {model_score:.3f} (syarat >= {MIN_AUC_CLF:.2f})"


def _weekly_lag_frame(series: pd.Series, n_lags: int = 4) -> pd.DataFrame:
    df = pd.DataFrame({"y": series.values}, index=series.index)
    for k in range(1, n_lags + 1):
        df[f"lag_{k}"] = df["y"].shift(k)
    df["roll4"] = df[[f"lag_{k}" for k in range(1, 5)]].mean(axis=1)
    df["weekofyear"] = series.index.isocalendar().week.to_numpy().astype(float)
    return df.dropna()


def _forecast_candidate(name: str, series: pd.Series, first_train: int = 40, block: int = 10) -> dict:
    """Backtest expanding-window (blok 10 minggu). Layak bila gabungan RMSE >= 5% lebih baik DAN menang di mayoritas fold."""
    series = series.iloc[1:-1]                      # buang minggu pertama/terakhir (hampir pasti tidak penuh)
    df = _weekly_lag_frame(series)
    X = [c for c in df.columns if c != "y"]
    se = {"model": 0.0, "konstanta": 0.0, "rata-rata 4 minggu": 0.0, "minggu lalu": 0.0}
    wins = folds = n_eval = 0
    for fs in range(first_train, len(df) - block + 1, block):
        tr, te = df.iloc[:fs], df.iloc[fs:fs + block]
        m = Pipeline([("s", StandardScaler()), ("m", Ridge(alpha=10))]).fit(tr[X], tr["y"])
        preds = {"model": m.predict(te[X]), "konstanta": np.full(len(te), tr["y"].mean()),
                 "rata-rata 4 minggu": te["roll4"].to_numpy(), "minggu lalu": te["lag_1"].to_numpy()}
        for k, v in preds.items():
            se[k] += float(((te["y"].to_numpy() - v) ** 2).sum())
        wins += _rmse(te["y"], preds["model"]) < _rmse(te["y"], preds["konstanta"]); folds += 1; n_eval += len(te)
    rm = {k: float(np.sqrt(v / n_eval)) for k, v in se.items()}
    bname = min((k for k in rm if k != "model"), key=rm.get)
    ok, why = verdict("reg", rm["model"], rm[bname])
    ok = ok and wins > folds / 2
    return {"Kandidat": name, "Tabel": "-", "Jenis": "regresi deret waktu mingguan", "n": len(df),
            "Model terbaik": "Ridge (lag 1-4)", "Skor model": rm["model"], "Baseline terbaik": bname,
            "Skor baseline": rm[bname], "Metrik": "RMSE (backtest)", "Data mendukung?": "YA" if ok else "TIDAK",
            "Alasan": f"{why}; menang {wins}/{folds} fold"}


def feasibility_checks(data_dir: str | Path) -> pd.DataFrame:
    """Uji 5 kandidat model tambahan dengan protokol sama: split waktu + pembanding baseline + kriteria tetap."""
    d = Path(data_dir)
    servis = pd.read_csv(d / "pekerjaan_servis_clean.csv", parse_dates=["created_at"]).sort_values("created_at")
    trx = pd.read_csv(d / "transaksi_clean.csv", parse_dates=["tanggal"])
    out = []

    # (A) ongkos servis dari jenis pekerjaan
    s = servis.assign(bulan=servis["created_at"].dt.month.astype(float),
                      desk=servis["deskripsi_pekerjaan"].str.strip().str.lower())
    cut = int(len(s) * 0.75)
    tr, te = s.iloc[:cut], s.iloc[cut:]
    pre = ColumnTransformer([("c", OneHotEncoder(handle_unknown="ignore"), ["desk", "status"]),
                             ("n", "passthrough", ["bulan"])])
    m = Pipeline([("p", pre), ("m", Ridge(alpha=1.0))]).fit(tr, tr["ongkos_montir"])
    sc = _rmse(te["ongkos_montir"], m.predict(te)); bs = _rmse(te["ongkos_montir"], np.full(len(te), tr["ongkos_montir"].mean()))
    ok, why = verdict("reg", sc, bs)
    out.append({"Kandidat": "Prediksi ongkos montir per pekerjaan", "Tabel": "pekerjaan_servis", "Jenis": "regresi",
                "n": len(s), "Model terbaik": "Ridge", "Skor model": sc, "Baseline terbaik": "konstanta",
                "Skor baseline": bs, "Metrik": "RMSE", "Data mendukung?": "YA" if ok else "TIDAK", "Alasan": why})

    # (B) status pekerjaan selesai / belum
    y_tr, y_te = (tr["status"] == "selesai").astype(int), (te["status"] == "selesai").astype(int)
    from sklearn.linear_model import LogisticRegression
    pre2 = ColumnTransformer([("c", OneHotEncoder(handle_unknown="ignore"), ["desk"]),
                              ("n", StandardScaler(), ["bulan", "ongkos_montir"])])
    mc = Pipeline([("p", pre2), ("m", LogisticRegression(max_iter=1000))]).fit(tr, y_tr)
    auc = roc_auc_score(y_te, mc.predict_proba(te)[:, 1])
    ok, why = verdict("clf", auc, 0.5)
    out.append({"Kandidat": "Klasifikasi status pekerjaan servis (selesai/belum)", "Tabel": "pekerjaan_servis",
                "Jenis": "klasifikasi", "n": len(s), "Model terbaik": "Logistic Regression", "Skor model": auc,
                "Baseline terbaik": "tebakan acak", "Skor baseline": 0.5, "Metrik": "ROC-AUC",
                "Data mendukung?": "YA" if ok else "TIDAK", "Alasan": why})

    # (C) beban kerja servis mingguan
    wk = servis.set_index("created_at").resample("W-SUN").size().astype(float)
    r = _forecast_candidate("Prediksi jumlah pekerjaan servis mingguan", wk); r["Tabel"] = "pekerjaan_servis"; out.append(r)

    # (D) jumlah transaksi mingguan
    wt = trx.set_index("tanggal").resample("W-SUN").size().astype(float)
    r = _forecast_candidate("Prediksi jumlah transaksi mingguan", wt); r["Tabel"] = "transaksi"; out.append(r)

    # (E) pendapatan mingguan (total dibatasi pada persentil-99 agar nilai ekstrem tidak mendominasi)
    cap = trx["total"].quantile(0.99)
    wr = trx.assign(total=trx["total"].clip(upper=cap)).set_index("tanggal").resample("W-SUN")["total"].sum()
    r = _forecast_candidate("Prediksi pendapatan mingguan", wr); r["Tabel"] = "transaksi"; out.append(r)

    return pd.DataFrame(out)


# =========================================================================== #
# CLI
# =========================================================================== #
def run_all(data_dir: Path, models_dir: Path, out_dir: Path, verbose: bool = True) -> dict:
    import json
    from .preprocessing import build_supervised_dataset, build_weekly_panel, clean_sales, load_raw, time_split
    from .train import TEST_START, VAL_START

    out_dir.mkdir(parents=True, exist_ok=True)
    meta = json.loads((models_dir / "metadata.json").read_text())
    barang, stok = load_raw(data_dir)
    sales, _ = clean_sales(barang, stok)
    ds = build_supervised_dataset(build_weekly_panel(barang, sales))
    tr, va, te = time_split(ds, VAL_START, TEST_START)
    thr, reg_name, clf_name = meta["laris_threshold"], meta["regression_model"], meta["classification_model"]

    res = {
        "class_distribution": class_distribution(tr, va, te, thr),
        "class_distribution_by_category": class_distribution_by_category(tr, thr).reset_index(),
        "imbalance_experiment": imbalance_experiment(tr, va, te, thr),
    }
    hr, hc = holdout_report(tr, va, te, reg_name, clf_name, thr)
    res.update({"holdout_regression": hr, "holdout_classification": hc,
                "rolling_backtest": rolling_origin_backtest(ds, reg_name, clf_name),
                "unseen_items": unseen_items_check(ds, reg_name, TEST_START),
                "significance": significance_report(tr, va, te, reg_name, clf_name, thr),
                "feasibility": feasibility_checks(data_dir)})
    for k, v in res.items():
        v.to_csv(out_dir / f"{k}.csv", index=False)
    if verbose:
        pd.set_option("display.width", 250); pd.set_option("display.max_columns", 40)
        pd.set_option("display.float_format", lambda x: f"{x:.3f}")
        for k, v in res.items():
            print(f"\n===== {k} =====\n{v.to_string(index=False)}")
    return res


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("--data-dir", default=ROOT / "data" / "raw", type=Path)
    ap.add_argument("--models-dir", default=ROOT / "models", type=Path)
    ap.add_argument("--out-dir", default=ROOT / "reports" / "sidequests", type=Path)
    a = ap.parse_args()
    run_all(a.data_dir, a.models_dir, a.out_dir)
