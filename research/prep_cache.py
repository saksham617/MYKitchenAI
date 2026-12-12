"""Phase 3 prep: (1) cache every photo once at 224x224 (small, uint8), (2) make the fixed
15% validation split with multi-label iterative stratification.

Run: research/.venv/bin/python -I research/prep_cache.py

Why squash to 224x224 instead of centre-crop: an ingredient can sit at the edge of a plate,
and a crop could throw it away while its label stays "present".
"""
import io, json
from pathlib import Path
import numpy as np, pandas as pd
import pyarrow.parquet as pq
from PIL import Image
from iterstrat.ml_stratifiers import MultilabelStratifiedShuffleSplit

ROOT = Path(__file__).resolve().parent
RAW = ROOT / "data" / "foodseg103_hf" / "data"
OUT = ROOT / "data" / "cache"
OUT.mkdir(parents=True, exist_ok=True)
S = 224
SEED = 42

for split, pat in [("train", "train-*.parquet"), ("test", "validation-*.parquet")]:
    ids, arrs = [], []
    for f in sorted(RAW.glob(pat)):
        for r in pq.read_table(f, columns=["id", "image"]).to_pylist():
            im = Image.open(io.BytesIO(r["image"]["bytes"])).convert("RGB").resize((S, S), Image.BILINEAR, reducing_gap=2.0)
            arrs.append(np.asarray(im, dtype=np.uint8)); ids.append(r["id"])
        print(split, len(arrs), flush=True)
    X = np.stack(arrs)
    csv_ids = pd.read_csv(ROOT / "data" / f"presence_{split}.csv", usecols=["id"])["id"].tolist()
    assert ids == csv_ids, "image order does not match the presence CSV"
    np.save(OUT / f"x_{split}.npy", X)
    print(split, X.shape, f"{X.nbytes/1e6:.0f} MB")

# --- validation split (15% of train), stratified on the 103 ingredient columns ---
Y = pd.read_csv(ROOT / "data" / "presence_train.csv").drop(columns="id").values.astype(int)
sp = MultilabelStratifiedShuffleSplit(n_splits=1, test_size=0.15, random_state=SEED)
tr_idx, va_idx = next(sp.split(np.zeros(len(Y)), Y))
json.dump({"seed": SEED, "train": sorted(map(int, tr_idx)), "val": sorted(map(int, va_idx))}, open(ROOT / "data" / "split_train_val.json", "w"))
ft, fv = Y[tr_idx].sum(0), Y[va_idx].sum(0)
print("train/val sizes:", len(tr_idx), len(va_idx))
print("classes with 0 val positives:", int((fv == 0).sum()), "| with 0 train-part positives:", int((ft == 0).sum()))
print("val share of each class: min %.3f median %.3f max %.3f" % tuple(np.percentile(fv / np.maximum(Y.sum(0), 1), [0, 50, 100])))
