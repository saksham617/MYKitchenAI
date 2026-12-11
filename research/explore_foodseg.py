"""Phase 2: explore FoodSeg103 and build ingredient-presence labels.

Run:  research/.venv/bin/python research/explore_foodseg.py
Reads the Hugging Face copy in research/data/foodseg103_hf and writes
  research/data/presence_{train,test}.csv   (one 0/1 column per ingredient)
  research/data/stats.json                  (numbers used in data_report.md)
  research/figures/*.png                    (charts)

Terms: "presence label" = 1 if at least one pixel of that ingredient is in the image.
"""
import io, json, sys
from pathlib import Path
import numpy as np, pandas as pd
import pyarrow.parquet as pq
from PIL import Image
import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt

ROOT = Path(__file__).resolve().parent
RAW = ROOT / "data" / "foodseg103_hf"
OUT = ROOT / "data"
FIG = ROOT / "figures"
FIG.mkdir(exist_ok=True)

id2label = {int(k): v for k, v in json.load(open(RAW / "id2label.json")).items()}
NC = max(id2label) + 1  # ids 0..102 (0 = background)
print("label ids:", min(id2label), "to", max(id2label), "count", len(id2label))

def load(split_glob):
    rows = []
    for f in sorted((RAW / "data").glob(split_glob)):
        t = pq.read_table(f, columns=["id", "classes_on_image", "label", "image"]).to_pylist()
        for r in t:
            mask = np.array(Image.open(io.BytesIO(r["label"]["bytes"])))
            img = Image.open(io.BytesIO(r["image"]["bytes"]))
            cnt = np.bincount(mask.ravel(), minlength=NC)[:NC]
            rows.append(dict(id=r["id"], w=img.size[0], h=img.size[1],
                             listed=set(r["classes_on_image"]), counts=cnt))
        print(f.name, len(rows), flush=True)
    return rows

splits = {"train": load("train-*.parquet"), "test": load("validation-*.parquet")}

stats = {"n_images": {k: len(v) for k, v in splits.items()}}
names = [id2label.get(i, f"id{i}") for i in range(NC)]

for k, rows in splits.items():
    counts = np.stack([r["counts"] for r in rows])          # images x classes pixel counts
    pres = (counts[:, 1:] > 0).astype(np.uint8)            # drop background (id 0)
    df = pd.DataFrame(pres, columns=names[1:])
    df.insert(0, "id", [r["id"] for r in rows])
    df.to_csv(OUT / f"presence_{k}.csv", index=False)
    np.save(OUT / f"pixels_{k}.npy", counts)
    # does the dataset's own 'classes_on_image' agree with the mask?
    agree = sum(set(np.nonzero(c[1:])[0] + 1) == (r["listed"] - {0}) for r, c in zip(rows, counts))
    stats[f"classes_on_image_matches_mask_{k}"] = int(agree)
    stats[f"image_sizes_{k}"] = dict(w_min=int(min(r["w"] for r in rows)), w_max=int(max(r["w"] for r in rows)),
                                     h_min=int(min(r["h"] for r in rows)), h_max=int(max(r["h"] for r in rows)))

tr = pd.read_csv(OUT / "presence_train.csv").drop(columns="id")
te = pd.read_csv(OUT / "presence_test.csv").drop(columns="id")
ing = list(tr.columns)
stats["n_classes_present_train"] = int((tr.sum() > 0).sum())
stats["n_classes_present_test"] = int((te.sum() > 0).sum())
stats["classes_never_in_train"] = [c for c in ing if tr[c].sum() == 0]
stats["classes_never_in_test"] = [c for c in ing if te[c].sum() == 0]

# class frequency
freq = tr.sum().sort_values(ascending=False)
freq_te = te.sum()[freq.index]
stats["freq_train_top10"] = freq.head(10).to_dict()
stats["freq_train_bottom10"] = freq.tail(10).to_dict()
stats["median_images_per_class_train"] = float(freq.median())
# head / middle / tail by rank (33/35/35 classes)
n = len(freq)
stats["head_tail_cut"] = {"head": list(freq.index[:n // 3]), "tail": list(freq.index[-(n // 3):])}
stats["head_min_count"] = int(freq.iloc[n // 3 - 1]); stats["tail_max_count"] = int(freq.iloc[-(n // 3)])
stats["positive_rate_mean_train"] = float((tr.values.mean()))

# ingredients per image
per_img = {"train": tr.sum(axis=1), "test": te.sum(axis=1)}
for k, s in per_img.items():
    stats[f"ingredients_per_image_{k}"] = dict(mean=float(s.mean()), median=float(s.median()),
                                              min=int(s.min()), max=int(s.max()), std=float(s.std()))

# co-occurrence (train)
X = tr.values.astype(np.float64)
co = X.T @ X
diag = np.diag(co)
with np.errstate(divide="ignore", invalid="ignore"):
    jac = co / (diag[:, None] + diag[None, :] - co)
    lift = co * len(X) / (diag[:, None] * diag[None, :])
pairs = []
for i in range(len(ing)):
    for j in range(i + 1, len(ing)):
        if co[i, j] >= 30:
            pairs.append((ing[i], ing[j], int(co[i, j]), float(jac[i, j]), float(lift[i, j])))
pairs.sort(key=lambda p: -p[2]); stats["top_pairs_by_count"] = pairs[:15]
pairs.sort(key=lambda p: -p[3]); stats["top_pairs_by_jaccard"] = pairs[:10]
stats["train_test_prevalence_corr"] = float(np.corrcoef(freq.values, freq_te.values)[0, 1])

# pixel share: how much of an image each ingredient covers (non-background pixels)
px = np.load(OUT / "pixels_train.npy").astype(np.float64)
fg = px[:, 1:].sum(1); stats["background_share_mean"] = float(px[:, 0].sum() / px.sum())
share = px[:, 1:] / np.maximum(fg[:, None], 1)
stats["mean_pixel_share_when_present_top"] = {ing[i]: float(share[X[:, i] > 0, i].mean()) for i in np.argsort(-freq.values)[:10] if False} or {}
tot_px = px[:, 1:].sum(0); stats["pixel_total_top10"] = {ing[i]: float(tot_px[i] / tot_px.sum()) for i in np.argsort(-tot_px)[:10]}
small = [(ing[i], float(np.median(share[X[:, i] > 0, i]))) for i in range(len(ing)) if X[:, i].sum() > 0]
small.sort(key=lambda p: p[1]); stats["smallest_median_share"] = small[:8]; stats["largest_median_share"] = small[-8:]

json.dump(stats, open(OUT / "stats.json", "w"), indent=1, default=str)

# ---------------- charts ----------------
C1, C2 = "#2f6f9f", "#d9822b"
plt.rcParams.update({"font.size": 9, "axes.spines.top": False, "axes.spines.right": False})

# 1 class frequency (log y), sorted
fig, ax = plt.subplots(figsize=(10, 4))
ax.bar(range(n), freq.values, color=C1, label="train")
ax.set_yscale("log"); ax.set_xlabel("ingredient classes, sorted by frequency (rank)"); ax.set_ylabel("images containing it (log scale)")
ax.axvline(n // 3 - .5, color="gray", ls="--", lw=.8); ax.axvline(n - n // 3 - .5, color="gray", ls="--", lw=.8)
ax.text(n // 6, freq.max(), "head", ha="center", va="top"); ax.text(n / 2, freq.max(), "middle", ha="center", va="top"); ax.text(5 * n / 6, freq.max(), "tail", ha="center", va="top")
ax.set_title("Class imbalance in FoodSeg103 (train): top class in ~20% of images, rarest in 1")
fig.tight_layout(); fig.savefig(FIG / "01_class_frequency.png", dpi=150); plt.close()

# 2 top-25 and bottom-15 bars
fig, axs = plt.subplots(1, 2, figsize=(11, 5))
t = freq.head(25)[::-1]; axs[0].barh(t.index, t.values, color=C1); axs[0].set_title("25 most frequent (train images)")
b = freq.tail(15)[::-1]; axs[1].barh(b.index, b.values, color=C2); axs[1].set_title("15 rarest (train images)")
fig.tight_layout(); fig.savefig(FIG / "02_top_bottom_classes.png", dpi=150); plt.close()

# 3 ingredients per image
fig, ax = plt.subplots(figsize=(6, 3.6))
bins = np.arange(0, max(per_img["train"].max(), per_img["test"].max()) + 2) - .5
ax.hist(per_img["train"], bins=bins, alpha=.7, color=C1, label="train", density=True)
ax.hist(per_img["test"], bins=bins, alpha=.6, color=C2, label="test", density=True)
ax.set_xlabel("number of ingredients in an image"); ax.set_ylabel("share of images"); ax.legend(); ax.set_title("Ingredients per image")
fig.tight_layout(); fig.savefig(FIG / "03_ingredients_per_image.png", dpi=150); plt.close()

# 4 co-occurrence heatmap of 30 most frequent (Jaccard)
top = list(freq.index[:30]); idx = [ing.index(c) for c in top]
M = jac[np.ix_(idx, idx)].copy(); np.fill_diagonal(M, np.nan)
fig, ax = plt.subplots(figsize=(8.5, 7.5))
im = ax.imshow(M, cmap="viridis"); ax.set_xticks(range(30)); ax.set_yticks(range(30))
ax.set_xticklabels(top, rotation=90); ax.set_yticklabels(top)
fig.colorbar(im, label="Jaccard (share of images with either that have both)"); ax.set_title("Co-occurrence of the 30 most frequent ingredients")
fig.tight_layout(); fig.savefig(FIG / "04_cooccurrence.png", dpi=150); plt.close()

# 5 train vs test prevalence
fig, ax = plt.subplots(figsize=(4.8, 4.5))
ax.scatter(freq.values, freq_te.values, s=14, color=C1); ax.set_xscale("log"); ax.set_yscale("log")
ax.set_xlabel("images in train"); ax.set_ylabel("images in test"); ax.set_title("Train vs test class counts")
fig.tight_layout(); fig.savefig(FIG / "05_train_vs_test.png", dpi=150); plt.close()

# 6 sample masks: 6 images, image + mask
rng = np.random.default_rng(0)
files = sorted((RAW / "data").glob("validation-*.parquet"))
tbl = pq.read_table(files[0], columns=["image", "label", "id"]).to_pylist()
pick = rng.choice(len(tbl), 6, replace=False)
cmap = plt.get_cmap("tab20", 20); pal = np.array([[0, 0, 0]] + [cmap(i % 20)[:3] for i in range(NC - 1)])
fig, axs = plt.subplots(3, 4, figsize=(12, 9))
for k, pi in enumerate(pick):
    r = tbl[pi]; im = Image.open(io.BytesIO(r["image"]["bytes"])).convert("RGB")
    m = np.array(Image.open(io.BytesIO(r["label"]["bytes"])))
    a1, a2 = axs[k // 2][(k % 2) * 2], axs[k // 2][(k % 2) * 2 + 1]
    a1.imshow(im); a2.imshow((pal[m] * 255).astype(np.uint8))
    ids = [i for i in np.unique(m) if i != 0]
    a2.set_title(", ".join(names[i] for i in ids)[:60], fontsize=7)
    a1.axis("off"); a2.axis("off")
fig.suptitle("Sample test images and their ingredient masks (black = background)")
fig.tight_layout(); fig.savefig(FIG / "06_sample_masks.png", dpi=130); plt.close()

# 7 median pixel share
fig, ax = plt.subplots(figsize=(8, 5))
s = small[::-1][:25][::-1]
ax.barh([p[0] for p in s], [p[1] * 100 for p in s], color=C1)
ax.set_xlabel("median % of food pixels when present"); ax.set_title("Ingredients that take the most space (top 25)")
fig.tight_layout(); fig.savefig(FIG / "07_pixel_share.png", dpi=150); plt.close()
print("done"); print(json.dumps({k: v for k, v in stats.items() if k in ("n_images", "n_classes_present_train", "n_classes_present_test", "classes_on_image_matches_mask_train", "classes_on_image_matches_mask_test")}))
