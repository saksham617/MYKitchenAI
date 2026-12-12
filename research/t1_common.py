"""Shared helpers for T1 (multi-label ingredient recognition)."""
import json
from pathlib import Path
import numpy as np, pandas as pd
from sklearn.metrics import average_precision_score

ROOT = Path(__file__).resolve().parent
DATA = ROOT / "data"
PRED = DATA / "preds"; PRED.mkdir(exist_ok=True, parents=True)
CKPT = DATA / "checkpoints"; CKPT.mkdir(exist_ok=True, parents=True)
LOGS = DATA / "logs"; LOGS.mkdir(exist_ok=True, parents=True)
FIG = ROOT / "figures"; FIG.mkdir(exist_ok=True)

def load_labels():
    tr = pd.read_csv(DATA / "presence_train.csv"); te = pd.read_csv(DATA / "presence_test.csv")
    names = [c for c in tr.columns if c != "id"]
    Ytr_full = tr[names].values.astype(np.float32); Yte = te[names].values.astype(np.float32)
    sp = json.load(open(DATA / "split_train_val.json"))
    tri, vai = np.array(sp["train"]), np.array(sp["val"])
    return names, Ytr_full, tri, vai, Yte

def per_class_ap(Y, P):
    """AP for every class; NaN where the class has no positive in Y (AP undefined)."""
    ap = np.full(Y.shape[1], np.nan)
    for c in range(Y.shape[1]):
        if Y[:, c].sum() > 0:
            ap[c] = average_precision_score(Y[:, c], P[:, c])
    return ap

def mean_ap(Y, P):
    return float(np.nanmean(per_class_ap(Y, P)))

def f1_scores(Y, B):
    """micro and macro F1 from binary predictions B (macro skips classes with no positives in Y)."""
    tp = (Y * B).sum(0); fp = ((1 - Y) * B).sum(0); fn = (Y * (1 - B)).sum(0)
    micro = 2 * tp.sum() / max(2 * tp.sum() + fp.sum() + fn.sum(), 1)
    denom = 2 * tp + fp + fn
    f = np.where(denom > 0, 2 * tp / np.maximum(denom, 1), 0.0)
    has = Y.sum(0) > 0
    return float(micro), float(f[has].mean())
