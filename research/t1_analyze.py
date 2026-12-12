"""T1 analysis: metrics, threshold tuning, head/tail, safety table, charts.
Everything that needs a choice (best epoch, best loss, thresholds) uses ONLY the validation split.
Run from the research folder: .venv/bin/python t1_analyze.py"""
import json
import numpy as np
import matplotlib; matplotlib.use("Agg")
import matplotlib.pyplot as plt
from sklearn.metrics import precision_recall_curve
from t1_common import *

names, Yfull, tri, vai, Yte = load_labels()
Yva = Yfull[vai]; names_s = [n.strip() for n in names]
stats = json.load(open(DATA / "stats.json"))
head = [names_s.index(n.strip()) for n in stats["head_tail_cut"]["head"]]
tail = [names_s.index(n.strip()) for n in stats["head_tail_cut"]["tail"]]
mid = [i for i in range(len(names)) if i not in set(head) | set(tail)]
GRID = np.round(np.arange(0.02, 0.91, 0.01), 2)
bestloss = json.load(open(LOGS / "best_loss.json"))["best_loss"] if (LOGS / "best_loss.json").exists() else None
CANDIDATES = [("effb0_bce", "EffNet-B0 + BCE"), ("effb0_focal", "EffNet-B0 + Focal"), ("effb0_asl", "EffNet-B0 + ASL"),
              (f"resnet50_{bestloss}", f"ResNet-50 + {bestloss.upper()}"), (f"vits16_{bestloss}", f"ViT-S/16 + {bestloss.upper()}"),
              ("clip_zeroshot", "CLIP ViT-B/32 zero-shot")]
M = {k: (lab, np.load(PRED / f"{k}_val.npy"), np.load(PRED / f"{k}_test.npy")) for k, lab in CANDIDATES if (PRED / f"{k}_test.npy").exists()}
print("models found:", list(M))

def f1_at(Y, P, t):
    return f1_scores(Y, (P >= t).astype(np.float32))

def tune_global(Yv, Pv):
    sc = [f1_at(Yv, Pv, t)[0] for t in GRID]; return float(GRID[int(np.argmax(sc))])

def tune_per_class(Yv, Pv, g, min_pos=3):
    T = np.full(Yv.shape[1], g)
    for c in range(Yv.shape[1]):
        if Yv[:, c].sum() < min_pos: continue                    # too few validation examples: keep the global threshold
        f = []
        for t in GRID:
            b = Pv[:, c] >= t; tp = (b & (Yv[:, c] == 1)).sum()
            f.append(2 * tp / max(b.sum() + Yv[:, c].sum(), 1))
        f = np.array(f); T[c] = GRID[int(np.argmax(f - 1e-6 * np.abs(GRID - g)))]   # tie -> closest to the global one
    return T

def recall_first(Yv, Pv, c, min_rec=0.9, fallback=0.10, min_pos=3):
    """largest threshold whose validation recall for class c is >= 90%"""
    if Yv[:, c].sum() < min_pos: return fallback
    ok = [t for t in GRID if ((Pv[:, c] >= t) & (Yv[:, c] == 1)).sum() / Yv[:, c].sum() >= min_rec]
    return float(max(ok)) if ok else float(GRID[0])

R = {}
for k, (lab, Pv, Pt) in M.items():
    ap = per_class_ap(Yte, Pt); g = tune_global(Yva, Pv); Tc = tune_per_class(Yva, Pv, g)
    r = dict(label=lab, val_mAP=mean_ap(Yva, Pv), test_mAP=float(np.nanmean(ap)),
             head_mAP=float(np.nanmean(ap[head])), mid_mAP=float(np.nanmean(ap[mid])), tail_mAP=float(np.nanmean(ap[tail])),
             f1_05=f1_at(Yte, Pt, 0.5), global_thr=g, f1_global=f1_at(Yte, Pt, g),
             f1_perclass=f1_scores(Yte, (Pt >= Tc).astype(np.float32)), n_perclass_tuned=int((Tc != g).sum()))
    R[k] = dict(r=r, ap=ap, Tc=Tc, g=g)
json.dump({k: v["r"] for k, v in R.items()}, open(DATA / "t1_results.json", "w"), indent=1)

trained = [k for k in R if not k.startswith("clip")]
bestk = max(trained, key=lambda k: R[k]["r"]["val_mAP"])           # best TRAINED model by validation mAP
print("best trained model by val mAP:", bestk)

# ---------------- tables (markdown) ----------------
L = []
L.append("| Model | val mAP | **test mAP** | head | middle | tail | micro-F1 @0.5 | macro-F1 @0.5 |\n|---|---|---|---|---|---|---|---|")
for k, v in R.items():
    r = v["r"]; L.append(f"| {r['label']} | {r['val_mAP']*100:.1f} | **{r['test_mAP']*100:.1f}** | {r['head_mAP']*100:.1f} | {r['mid_mAP']*100:.1f} | {r['tail_mAP']*100:.1f} | {r['f1_05'][0]*100:.1f} | {r['f1_05'][1]*100:.1f} |")
T1 = "\n".join(L)
L = ["| Model | threshold | micro-F1 | macro-F1 |\n|---|---|---|---|"]
for k, v in R.items():
    r = v["r"]
    L.append(f"| {r['label']} | 0.5 (default) | {r['f1_05'][0]*100:.1f} | {r['f1_05'][1]*100:.1f} |")
    L.append(f"| | one global ({r['global_thr']:.2f}, tuned on val) | {r['f1_global'][0]*100:.1f} | {r['f1_global'][1]*100:.1f} |")
    L.append(f"| | per-class (tuned on val; {r['n_perclass_tuned']} classes changed) | {r['f1_perclass'][0]*100:.1f} | {r['f1_perclass'][1]*100:.1f} |")
T2 = "\n".join(L)

# ---------------- safety-critical analysis ----------------
SAFE = {"onion": "onion", "garlic": "garlic", "spring onion": "spring onion", "egg": "egg",
        "steak": "meat", "pork": "meat", "chicken duck": "meat", "sausage": "meat", "fried meat": "meat", "lamb": "meat",
        "hamburg": "meat", "crab": "seafood", "fish": "seafood", "shellfish": "seafood", "shrimp": "seafood"}
sk = bestk; lab, Pv, Pt = M[sk]; Tc = R[sk]["Tc"]; g = R[sk]["g"]
def pr_at(c, thr, P=Pt, Y=Yte):
    b = P[:, c] >= thr; y = Y[:, c] == 1; tp = (b & y).sum(); fp = (b & ~y).sum(); fn = (~b & y).sum()
    return (tp / max(tp + fp, 1), tp / max(tp + fn, 1), int(fn), int(y.sum()))
rows = ["| Ingredient | group | test images with it | AP | recall @0.5 | precision @0.5 | **missed @0.5** | recall (tuned) | precision (tuned) | recall (recall-first) | precision (recall-first) | missed (recall-first) |\n|---|---|---|---|---|---|---|---|---|---|---|---|"]
safety_json = {}
for n, grp in SAFE.items():
    c = names_s.index(n); p5, r5, fn5, npos = pr_at(c, 0.5); pt, rt, fnt, _ = pr_at(c, Tc[c]); thr_rf = recall_first(Yva, Pv, c); pr, rr, fnr, _ = pr_at(c, thr_rf)
    rows.append(f"| {n} | {grp} | {npos} | {R[sk]['ap'][c]*100:.1f} | {r5*100:.0f}% | {p5*100:.0f}% | **{fn5}** | {rt*100:.0f}% | {pt*100:.0f}% | {rr*100:.0f}% | {pr*100:.0f}% | {fnr} |")
    safety_json[n] = dict(group=grp, n_test=npos, AP=float(R[sk]["ap"][c]), recall_05=float(r5), precision_05=float(p5), missed_05=fn5, thr_tuned=float(Tc[c]), recall_tuned=float(rt), precision_tuned=float(pt), thr_recall_first=thr_rf, recall_rf=float(rr), precision_rf=float(pr), missed_rf=fnr)
T3 = "\n".join(rows)
# image-level diet checks: "does this photo contain ANY ingredient of this kind?"
GROUPS = {"any meat or seafood (not vegetarian)": ["steak", "pork", "chicken duck", "sausage", "fried meat", "lamb", "hamburg", "crab", "fish", "shellfish", "shrimp"],
          "onion or garlic (not Jain / onion-garlic-free)": ["onion", "garlic", "spring onion"], "egg (not vegan / eggless)": ["egg"]}
def group_eval(cols, thr_vec, P=Pt, Y=Yte):
    idx = [names_s.index(n) for n in cols]; truth = Y[:, idx].max(1) == 1; pred = (P[:, idx] >= thr_vec[idx]).any(1)
    tp = (truth & pred).sum(); fp = (~truth & pred).sum(); fn = (truth & ~pred).sum()
    return int(truth.sum()), tp / max(tp + fn, 1), tp / max(tp + fp, 1), int(fn), int(fp)
rf_vec = np.array([recall_first(Yva, Pv, c) for c in range(len(names))])
rows = ["| Diet check (photo-level) | photos that truly have it | recall @0.5 | precision @0.5 | **unsafe photos missed @0.5** | recall (recall-first) | precision (recall-first) | missed (recall-first) | false alarms (recall-first) |\n|---|---|---|---|---|---|---|---|---|"]
grp_json = {}
for gname, cols in GROUPS.items():
    n, r5, p5, f5, _ = group_eval(cols, np.full(len(names), 0.5)); n2, rr, pr, fr, fa = group_eval(cols, rf_vec)
    rows.append(f"| {gname} | {n} | {r5*100:.0f}% | {p5*100:.0f}% | **{f5}** | {rr*100:.0f}% | {pr*100:.0f}% | {fr} | {fa} |")
    grp_json[gname] = dict(n=n, recall_05=float(r5), precision_05=float(p5), missed_05=f5, recall_rf=float(rr), precision_rf=float(pr), missed_rf=fr, false_alarms_rf=fa)
T4 = "\n".join(rows)
json.dump(dict(model=lab, per_ingredient=safety_json, photo_level=grp_json), open(DATA / "t1_safety.json", "w"), indent=1)

open(DATA / "t1_tables.md", "w").write(f"## main\n{T1}\n\n## thresholds\n{T2}\n\n## safety (model: {lab})\n{T3}\n\n## photo-level\n{T4}\n")
print(T1, "\n\n", T2, "\n\n", T3, "\n\n", T4)

# ---------------- charts ----------------
C = ["#2f6f9f", "#d9822b", "#4a9a6b", "#8a5fb3", "#c24d4d", "#7f7f7f"]
# 1 validation curves
fig, ax = plt.subplots(figsize=(7.5, 4.2))
for i, (k, v) in enumerate(R.items()):
    if k.startswith("clip"): continue
    h = json.load(open(LOGS / f"{k}.json"))["history"]; ax.plot([e["epoch"] for e in h], [e["val_mAP"] * 100 for e in h], label=v["r"]["label"], color=C[i % 6])
ax.set_xlabel("epoch"); ax.set_ylabel("validation mAP (%)"); ax.set_title("T1 training curves (validation set)"); ax.legend(fontsize=8); ax.grid(alpha=.3)
fig.tight_layout(); fig.savefig(FIG / "t1_01_training_curves.png", dpi=150); plt.close()
# 2 test mAP bars
fig, ax = plt.subplots(figsize=(8, 4)); ks = list(R)
ax.bar(range(len(ks)), [R[k]["r"]["test_mAP"] * 100 for k in ks], color=[C[i % 6] for i in range(len(ks))])
for i, k in enumerate(ks): ax.text(i, R[k]["r"]["test_mAP"] * 100 + .5, f"{R[k]['r']['test_mAP']*100:.1f}", ha="center", fontsize=8)
ax.axhline(3.5, color="gray", ls="--", lw=.8); ax.text(len(ks) - .5, 4.5, "no-skill = 3.5", ha="right", fontsize=7)
ax.set_xticks(range(len(ks))); ax.set_xticklabels([R[k]["r"]["label"].replace(" + ", "\n+ ").replace(" zero-shot", "\nzero-shot") for k in ks], fontsize=7)
ax.set_ylabel("test mAP (%)"); ax.set_title("Test mAP, 103 ingredients"); fig.tight_layout(); fig.savefig(FIG / "t1_02_test_map.png", dpi=150); plt.close()
# 3 head / mid / tail
fig, ax = plt.subplots(figsize=(8.5, 4)); w = 0.8 / len(ks)
for i, k in enumerate(ks):
    r = R[k]["r"]; ax.bar(np.arange(3) + i * w, [r["head_mAP"] * 100, r["mid_mAP"] * 100, r["tail_mAP"] * 100], w, label=r["label"], color=C[i % 6])
ax.set_xticks(np.arange(3) + 0.4 - w / 2); ax.set_xticklabels(["head (34 most frequent)", "middle (35)", "tail (34 rarest)"]); ax.set_ylabel("mean test AP (%)")
ax.legend(fontsize=7); ax.set_title("Frequent vs rare ingredients"); fig.tight_layout(); fig.savefig(FIG / "t1_03_head_vs_tail.png", dpi=150); plt.close()
# 4 AP vs frequency (best trained model)
freq = Yfull[tri].sum(0); ap = R[bestk]["ap"]
fig, ax = plt.subplots(figsize=(7, 4.6)); ax.scatter(freq + 0.5, ap * 100, s=16, color=C[0])
for n in SAFE:
    c = names_s.index(n); ax.scatter(freq[c] + .5, ap[c] * 100, s=34, color=C[4]); ax.annotate(n, (freq[c] + .5, ap[c] * 100), fontsize=6, xytext=(3, 2), textcoords="offset points")
ax.set_xscale("log"); ax.set_xlabel("training images containing the ingredient (log)"); ax.set_ylabel("test AP (%)")
ax.set_title(f"Rare ingredients are harder ({R[bestk]['r']['label']}); red = diet-critical"); fig.tight_layout(); fig.savefig(FIG / "t1_04_ap_vs_frequency.png", dpi=150); plt.close()
# 5 micro PR curves
fig, ax = plt.subplots(figsize=(6, 4.6))
for i, k in enumerate(ks):
    p, r_, _ = precision_recall_curve(Yte.ravel(), M[k][2].ravel()); ax.plot(r_, p, label=R[k]["r"]["label"], color=C[i % 6], lw=1.4)
ax.set_xlabel("recall"); ax.set_ylabel("precision"); ax.set_title("Micro-averaged precision-recall (test)"); ax.legend(fontsize=7); ax.grid(alpha=.3)
fig.tight_layout(); fig.savefig(FIG / "t1_05_pr_curves.png", dpi=150); plt.close()
# 6 thresholds
fig, ax = plt.subplots(figsize=(7.5, 4)); kk = trained; w = 0.27
for j, (key, lab_) in enumerate([("f1_05", "threshold 0.5"), ("f1_global", "one global (val-tuned)"), ("f1_perclass", "per-class (val-tuned)")]):
    ax.bar(np.arange(len(kk)) + j * w, [R[k]["r"][key][1] * 100 for k in kk], w, label=lab_, color=C[j])
ax.set_xticks(np.arange(len(kk)) + w); ax.set_xticklabels([R[k]["r"]["label"].replace(" + ", "\n+ ") for k in kk], fontsize=7); ax.set_ylabel("macro-F1 on test (%)")
ax.legend(fontsize=8); ax.set_title("Effect of threshold tuning"); fig.tight_layout(); fig.savefig(FIG / "t1_06_thresholds.png", dpi=150); plt.close()
# 7 safety: recall-precision sweep per diet-critical ingredient (best model)
fig, axs = plt.subplots(1, 3, figsize=(12, 3.8))
for ax, (gname, cols) in zip(axs, GROUPS.items()):
    for n in cols:
        c = names_s.index(n); pr_ = [pr_at(c, t)[:2] for t in GRID[::3]]
        ax.plot([x[1] * 100 for x in pr_], [x[0] * 100 for x in pr_], marker=".", label=n, lw=1)
    ax.set_xlabel("recall % (finding it)"); ax.set_ylabel("precision %"); ax.set_title(gname.split(" (")[0], fontsize=9); ax.legend(fontsize=6); ax.grid(alpha=.3)
fig.suptitle(f"Safety-critical ingredients: moving the threshold trades recall for precision ({R[bestk]['r']['label']})", fontsize=9)
fig.tight_layout(); fig.savefig(FIG / "t1_07_safety_tradeoff.png", dpi=150); plt.close()
print("figures saved")
