"""T3 evaluation: how good is the diet verdict built on the classifier's predictions?
Ground truth = the diet rule applied to the TRUE FoodSeg103 ingredient labels of each test photo.
Prediction  = the same rule applied to the ingredients the model finds (thresholds chosen on validation only).
Also makes the Grad-CAM figure for the report.   Run: .venv/bin/python t3_eval.py [--model NAME]"""
import argparse, json
import numpy as np
from PIL import Image
import matplotlib; matplotlib.use("Agg"); import matplotlib.pyplot as plt
from t3_core import *
from diet_rules import DIETS, RULES, _hard, _soft

ap = argparse.ArgumentParser(); ap.add_argument("--model", default=None); a = ap.parse_args()
name = a.model or best_trained_name(); Yte = load_labels()[4]; Pt = np.load(PRED / f"{name}_test.npy"); TH = thresholds(name)
print("model:", name)
res = {}; L = ["| Diet rule | photos that truly break it | mode | recall (found) | precision | **unsafe photos missed** | false alarms | CHECK flags on the unsafe photos it missed |\n|---|---|---|---|---|---|---|---|"]
for d in DIETS:
    hard_cls = [c for c in range(NC) if _hard(d, NAMES[c])]
    truth = Yte[:, hard_cls].max(1) == 1 if hard_cls else np.zeros(len(Yte), bool)
    for mode in ("safety", "balanced"):
        det = Pt >= TH[mode][None, :]; pred = det[:, hard_cls].any(1)
        tp = int((truth & pred).sum()); fn = int((truth & ~pred).sum()); fp = int((~truth & pred).sum())
        soft_cls = [c for c in range(NC) if _soft(d, NAMES[c]) and c not in hard_cls]
        chk = int(((truth & ~pred) & det[:, soft_cls].any(1)).sum()) if soft_cls else 0
        rec = tp / max(tp + fn, 1); prec = tp / max(tp + fp, 1)
        res[f"{d}|{mode}"] = dict(n_unsafe=int(truth.sum()), recall=rec, precision=prec, missed=fn, false_alarms=fp, missed_but_checked=chk)
        L.append(f"| {d} | {int(truth.sum())} | {mode} | {rec:.0%} | {prec:.0%} | **{fn}** | {fp} | {chk} |")
json.dump(dict(model=name, results=res), open(DATA / "t3_diet_eval.json", "w"), indent=1)
open(DATA / "t3_diet_table.md", "w").write("\n".join(L)); print("\n".join(L))

# Grad-CAM figure: 6 test photos, top-3 predicted ingredients each
bb, m = build_model(name); X = np.load(DATA / "cache" / "x_test.npy", mmap_mode="r")
rng = np.random.RandomState(7); idx = rng.choice(len(X), 6, replace=False)
fig, axs = plt.subplots(6, 4, figsize=(9, 13))
for r, i in enumerate(idx):
    img = Image.fromarray(np.array(X[i])); p = predict(m, bb, img); top = [int(c) for c in np.argsort(-p)[:3]]; cams = gradcam(m, bb, img, top)
    truth = ", ".join(NAMES[c] for c in np.where(Yte[i] == 1)[0])
    axs[r, 0].imshow(img); axs[r, 0].set_title("truth: " + (truth[:44] + "…" if len(truth) > 44 else truth), fontsize=6, loc="left")
    for k, c in enumerate(top):
        axs[r, k + 1].imshow(overlay(img, cams[c], size=(224, 224))); ok = "✓" if Yte[i, c] == 1 else "✗"
        axs[r, k + 1].set_title(f"{NAMES[c]} {p[c]:.0%} {ok}", fontsize=7)
for ax in axs.ravel(): ax.axis("off")
fig.suptitle(f"Grad-CAM ({name}): red = where the model looked.  ✓ = ingredient really present, ✗ = not", fontsize=9); fig.tight_layout()
fig.savefig(FIG / "t3_01_gradcam_examples.png", dpi=130); print("saved Grad-CAM figure")
