"""Ingredient embeddings for the "Similar ingredients" card (DEMO, Stage 4).

Idea: two ingredients are similar when they show up in the same kinds of
dishes ("same company"). Method, all from the 118 catalog recipes:

  1. Co-occurrence matrix: C[i, j] = number of recipes that use both i and j.
  2. PPMI (positive pointwise mutual information): how much MORE often i and j
     appear together than chance, with negatives clipped to 0. Raw counts
     would make salt/oil "similar" to everything.
  3. Truncated SVD of the PPMI matrix -> a short dense vector per ingredient
     (the classic word-embedding recipe, same idea as word2vec/GloVe).
  4. Similarity = cosine of those vectors, skipping pairs that are mostly
     cooked together (alternatives replace each other, they don't join), and
     only within the same category and diet class (never chicken for carrot). We only compare an ingredient with
     others of the same category (perishable vs staple), so a vegetable gets
     vegetable alternatives.
  5. PCA of the vectors to 2-D, for the little map in the app.

Run:  ml/.venv/bin/python ml/embeddings.py
Reads  ml/data/recipe_ingredients.json   (read-only export from the database)
Writes mobile/src/data/ingredient-similar.json and ml/results/ingredient_embeddings_pca.png
"""

import json
from pathlib import Path

import numpy as np

ROOT = Path(__file__).resolve().parent
rows = json.load(open(ROOT / "data/recipe_ingredients.json"))

DIM = 12          # SVD size
TOP_K = 5         # neighbours kept per ingredient
MIN_RECIPES = 2   # an ingredient used in fewer dishes has too little evidence
TOGETHER_MAX = 0.5  # skip neighbours that appear together in over half of the rarer one's dishes
ALPHA = 0.75      # context smoothing (standard PPMI trick)

names = sorted({r["iname"] for r in rows})
category = {r["iname"]: r["category"] for r in rows}
diet = {r["iname"]: r["diet_class"] for r in rows}
idx = {n: i for i, n in enumerate(names)}
recipes = sorted({r["rid"] for r in rows})
ridx = {r: i for i, r in enumerate(recipes)}

X = np.zeros((len(recipes), len(names)))
for r in rows:
    X[ridx[r["rid"]], idx[r["iname"]]] = 1
uses = X.sum(axis=0)

# 1. co-occurrence
C = X.T @ X
np.fill_diagonal(C, 0)

# 2. PPMI
total = C.sum()
row_p = C.sum(axis=1) / total
ctx = C.sum(axis=0) ** ALPHA
col_p = ctx / ctx.sum()
with np.errstate(divide="ignore", invalid="ignore"):
    pmi = np.log((C / total) / np.outer(row_p, col_p))
ppmi = np.where(np.isfinite(pmi) & (pmi > 0), pmi, 0.0)

# 3. SVD embeddings
U, S, _ = np.linalg.svd(ppmi, full_matrices=False)
E = U[:, :DIM] * np.sqrt(S[:DIM])
norm = np.linalg.norm(E, axis=1, keepdims=True)
E = E / np.where(norm == 0, 1, norm)

# 5. PCA to 2-D (of the embeddings, among ingredients with enough evidence)
ok = uses >= MIN_RECIPES
Z = E[ok] - E[ok].mean(axis=0)
_, s2, Vt = np.linalg.svd(Z, full_matrices=False)
P = Z @ Vt[:2].T
explained = (s2[:2] ** 2).sum() / (s2 ** 2).sum()
lo, hi = P.min(axis=0), P.max(axis=0)
P = (P - lo) / (hi - lo)
coords = {n: P[k] for k, n in enumerate(np.array(names)[ok])}

# 4. neighbours
sim = E @ E.T
out = {}
for n in names:
    if uses[idx[n]] < MIN_RECIPES:
        continue
    i = idx[n]
    cands = [
        (sim[i, idx[m]], m)
        for m in names
        if m != n and category[m] == category[n] and diet[m] == diet[n] and uses[idx[m]] >= MIN_RECIPES
        # A real alternative is used INSTEAD of the other, so skip pairs that
        # are usually cooked together (onion + tomato, ginger + garlic).
        and C[i, idx[m]] / min(uses[i], uses[idx[m]]) <= TOGETHER_MAX
    ]
    cands.sort(reverse=True)
    out[n] = {
        "x": round(float(coords[n][0]), 4),
        "y": round(float(coords[n][1]), 4),
        "category": category[n],
        "recipes": int(uses[i]),
        "similar": [{"name": m, "score": round(float(s), 3)} for s, m in cands[:TOP_K]],
    }

meta = {
    "method": "PPMI + truncated SVD",
    "dim": DIM,
    "ingredients": int(ok.sum()),
    "recipes": len(recipes),
    "pca_explained_variance": round(float(explained), 3),
}
json.dump({"meta": meta, "ingredients": out}, open(ROOT.parent / "mobile/src/data/ingredient-similar.json", "w"), indent=1)
print(meta)

SCAN = ["Tomato", "Onion", "Potato", "Garlic", "Ginger", "Lemon", "Capsicum", "Carrot", "Cauliflower",
        "Cabbage", "Green peas", "Brinjal (large)", "Green chilli", "Cucumber", "Spinach"]
for n in SCAN:
    if n in out:
        print(f"{n:16s}", ", ".join(f"{s['name']} {s['score']:.2f}" for s in out[n]["similar"]), f"[{out[n]['recipes']} recipes]")
    else:
        print(f"{n:16s} (not enough data)")

# plot for the slides
import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt

fig, ax = plt.subplots(figsize=(9, 7))
for n, (x, y) in coords.items():
    per = category[n] == "perishable"
    ax.scatter(x, y, s=30, c="#2E9E5B" if per else "#C9C9C9", zorder=2)
    if per or uses[idx[n]] >= 12:
        ax.annotate(n.split(" (")[0], (x, y), fontsize=7, xytext=(3, 3), textcoords="offset points")
ax.set_title(f"Ingredients that appear in similar dishes sit close together\n"
             f"PPMI + SVD ({DIM} dims) -> PCA 2-D ({explained:.0%} of variance). Green = fresh, grey = staples")
ax.set_xticks([]); ax.set_yticks([])
fig.tight_layout()
fig.savefig(ROOT / "results/ingredient_embeddings_pca.png", dpi=150)
