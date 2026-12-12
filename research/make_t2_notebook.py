"""Builds research/T2_segmentation_colab.ipynb from the cells below.
Run: research/.venv/bin/python research/make_t2_notebook.py
(The code cells are plain Python, so they can also be smoke-tested locally; see t2_smoke_test.py.)"""
import json
from pathlib import Path

MD, CODE = "markdown", "code"
cells = []
def md(s): cells.append((MD, s.strip("\n")))
def code(s): cells.append((CODE, s.strip("\n")))

md("""
# T2: Ingredient semantic segmentation on FoodSeg103 (SegFormer-B0 vs DeepLabV3-ResNet50)

**What this notebook does:** trains two segmentation models on the FoodSeg103 photos so that every pixel gets an ingredient label
(103 ingredients + background), and compares them with mIoU. Both start from weights that were already trained for segmentation
(SegFormer on ADE20K, DeepLabV3 on COCO/VOC), and both train at a small resolution (**320x320**) so it fits a free Colab GPU.

## How to run it (step by step)
1. Open this file in Google Colab (upload it at colab.research.google.com -> File -> Upload notebook).
2. **Runtime -> Change runtime type -> T4 GPU** -> Save.
3. Run the cells from the top, one after another (or **Runtime -> Run all**). The first code cell shows the GPU name. If it says "no GPU", redo step 2.
4. Cell 2 asks to connect your Google Drive. Say yes. Checkpoints and results are saved in `MyDrive/mykitchen_t2/`, so nothing is lost if Colab disconnects.
5. Cell 3 downloads the dataset from Hugging Face (about 1.3 GB, no login needed) and shrinks every image once to 320x320 (a few minutes).
6. The SegFormer cell and the DeepLabV3 cell each train for several epochs. **If Colab disconnects, reconnect and run everything again: training resumes from the last saved epoch.**
7. The last cell prints the comparison table. Download `MyDrive/mykitchen_t2/results.json` and the figures and send them back to put in the report.

**Expected time (a guess for a free T4, not measured):** about 1-1.5 hours per model for 30 epochs. Free Colab can disconnect after a few hours, which is why every epoch is saved.
To do a quick test first, set `EPOCHS = 2` in cell 2.

**Fair-comparison notes (for the report):** same data, same 320x320 size, same epochs, same augmentation (random flip + random scale crop), best epoch chosen on a held-out 10% of the training set, test set used once at the end.
Numbers will NOT match the FoodSeg103 paper exactly (the paper uses larger images, and our Hugging Face copy may not be byte-identical to the official files).
""")

code("""
import subprocess, sys
try:
    print(subprocess.run(["nvidia-smi", "--query-gpu=name,memory.total", "--format=csv"], capture_output=True, text=True).stdout)
except FileNotFoundError:
    print("NO GPU FOUND - go to Runtime > Change runtime type > T4 GPU, then run again")
subprocess.run([sys.executable, "-m", "pip", "-q", "install", "transformers", "datasets", "accelerate"], check=False)
""")

code("""
# ---- settings (cell 2) ----
import os, json, time, math, random
import numpy as np, torch, torch.nn as nn, torch.nn.functional as F
from pathlib import Path

RES = 320            # training/eval resolution (square)
EPOCHS = 30          # set to 2 for a quick test
BS = 16
SEED = 42
NUM_CLASSES = 104    # 0 = background, 1..103 = ingredients
DEVICE = "cuda" if torch.cuda.is_available() else ("mps" if torch.backends.mps.is_available() else "cpu")
USE_AMP = DEVICE == "cuda"
SMOKE = os.environ.get("T2_SMOKE") == "1"   # only used for local testing

try:
    from google.colab import drive
    drive.mount("/content/drive")
    OUT = Path("/content/drive/MyDrive/mykitchen_t2")
except Exception:
    OUT = Path(os.environ.get("T2_OUT", "./t2_out"))
OUT.mkdir(parents=True, exist_ok=True)
random.seed(SEED); np.random.seed(SEED); torch.manual_seed(SEED)
print("device:", DEVICE, "| output folder:", OUT)
""")

code("""
# ---- cell 3: load FoodSeg103 and cache it small in memory ----
from PIL import Image
from datasets import load_dataset
raw = load_dataset("EduardoPacheco/FoodSeg103")          # train 4983, validation 2135 (= the paper's test split)

def shrink(split, limit=None):
    imgs, masks = [], []
    n = len(split) if limit is None else min(limit, len(split))
    for i in range(n):
        r = split[i]
        im = r["image"]; im.draft("RGB", (RES * 2, RES * 2))             # fast JPEG decode for big photos
        imgs.append(np.asarray(im.convert("RGB").resize((RES, RES), Image.BILINEAR)))
        masks.append(np.asarray(r["label"].convert("L").resize((RES, RES), Image.NEAREST)))   # nearest keeps class ids intact
        if i % 500 == 0: print(f"  {i}/{n}", flush=True)
    return np.stack(imgs), np.stack(masks)

cache = OUT / f"cache_{RES}{'_smoke' if SMOKE else ''}.npz"
if cache.exists():
    z = np.load(cache); Xall, Yall, Xte, Yte = z["Xall"], z["Yall"], z["Xte"], z["Yte"]
else:
    lim = 40 if SMOKE else None
    Xall, Yall = shrink(raw["train"], lim); Xte, Yte = shrink(raw["validation"], lim)
    np.savez(cache, Xall=Xall, Yall=Yall, Xte=Xte, Yte=Yte)
print("train+val", Xall.shape, "test", Xte.shape, "mask ids", int(Yall.min()), "to", int(Yall.max()))
assert Yall.max() < NUM_CLASSES

# hold out 10% of train for choosing the best epoch (the test set is never used for choices)
perm = np.random.RandomState(SEED).permutation(len(Xall)); nval = max(2, int(0.10 * len(Xall)))
va_idx, tr_idx = perm[:nval], perm[nval:]
Xtr, Ytr, Xva, Yva = Xall[tr_idx], Yall[tr_idx], Xall[va_idx], Yall[va_idx]
print("train", len(Xtr), "val", len(Xva), "test", len(Xte))
""")

code("""
# ---- cell 4: batches, augmentation, metric ----
MEAN = torch.tensor([0.485, 0.456, 0.406], device=DEVICE).view(1, 3, 1, 1)
STD = torch.tensor([0.229, 0.224, 0.225], device=DEVICE).view(1, 3, 1, 1)

def to_batch(X, Y, idx, train):
    x = torch.from_numpy(X[idx]).to(DEVICE).permute(0, 3, 1, 2).float() / 255.0
    y = torch.from_numpy(Y[idx]).to(DEVICE).long()
    if train:
        flip = torch.rand(len(idx), device=DEVICE) < 0.5                 # random horizontal flip per image
        x = torch.where(flip.view(-1, 1, 1, 1), x.flip(3), x); y = torch.where(flip.view(-1, 1, 1), y.flip(2), y)
        s = np.random.uniform(0.6, 1.0); h = w = int(RES * math.sqrt(s))   # random scale crop, same box for the batch
        y0, x0 = np.random.randint(0, RES - h + 1), np.random.randint(0, RES - w + 1)
        x = F.interpolate(x[:, :, y0:y0 + h, x0:x0 + w], size=(RES, RES), mode="bilinear", align_corners=False)
        y = F.interpolate(y[:, None, y0:y0 + h, x0:x0 + w].float(), size=(RES, RES), mode="nearest")[:, 0].long()
    return (x - MEAN) / STD, y

class Confusion:
    \"\"\"Pixel confusion matrix; IoU for class c = TP / (TP + FP + FN) over ALL pixels.\"\"\"
    def __init__(self): self.m = torch.zeros(NUM_CLASSES, NUM_CLASSES, dtype=torch.long, device=DEVICE)
    def add(self, pred, gt):
        k = gt.flatten() * NUM_CLASSES + pred.flatten()
        self.m += torch.bincount(k, minlength=NUM_CLASSES ** 2).view(NUM_CLASSES, NUM_CLASSES)
    def summary(self):
        m = self.m.cpu().double(); tp = m.diag(); gt = m.sum(1); pr = m.sum(0)
        iou = tp / (gt + pr - tp).clamp(min=1); acc = tp / gt.clamp(min=1); present = gt > 0
        fg = present.clone(); fg[0] = False
        return dict(mIoU_fg=float(iou[fg].mean() * 100),            # 103 ingredient classes, background not averaged in
                    mAcc_fg=float(acc[fg].mean() * 100),
                    mIoU_with_bg=float(iou[present].mean() * 100),
                    pixel_acc=float(tp.sum() / m.sum() * 100),
                    per_class_iou=[float(v) for v in iou], n_classes_present=int(fg.sum()))
""")

code("""
# ---- cell 5: the two models + one shared training loop ----
import torchvision
from transformers import SegformerForSemanticSegmentation

def build(name):
    if name == "segformer_b0":
        m = SegformerForSemanticSegmentation.from_pretrained("nvidia/segformer-b0-finetuned-ade-512-512", num_labels=NUM_CLASSES, ignore_mismatched_sizes=True)
        fwd = lambda x: F.interpolate(m(pixel_values=x).logits, size=x.shape[-2:], mode="bilinear", align_corners=False)   # logits are 1/4 size
        groups = [dict(params=[p for n, p in m.named_parameters() if "decode_head.classifier" not in n], lr=1e-4),
                  dict(params=m.decode_head.classifier.parameters(), lr=1e-3)]
    else:   # deeplabv3_resnet50, starting from the COCO/VOC segmentation weights
        m = torchvision.models.segmentation.deeplabv3_resnet50(weights="COCO_WITH_VOC_LABELS_V1")
        m.aux_classifier = None
        m.classifier[4] = nn.Conv2d(256, NUM_CLASSES, 1)
        fwd = lambda x: m(x)["out"]
        groups = [dict(params=[p for n, p in m.named_parameters() if not n.startswith("classifier.4")], lr=1e-4),
                  dict(params=m.classifier[4].parameters(), lr=1e-3)]
    return m.to(DEVICE), fwd, groups

@torch.no_grad()
def evaluate(m, fwd, X, Y):
    m.eval(); c = Confusion()
    for i in range(0, len(X), 16):
        x, y = to_batch(X, Y, np.arange(i, min(i + 16, len(X))), False)
        with torch.autocast(device_type="cuda", enabled=USE_AMP): z = fwd(x)
        c.add(z.argmax(1), y)
    return c.summary()

def train_model(name):
    done_file = OUT / f"{name}_done.json"
    if done_file.exists():
        print(name, "already finished; skipping"); return json.load(open(done_file))
    m, fwd, groups = build(name)
    opt = torch.optim.AdamW(groups, weight_decay=0.01)
    steps_per_epoch = len(Xtr) // BS; total = EPOCHS * steps_per_epoch
    base = [g["lr"] for g in groups]
    scaler = torch.amp.GradScaler("cuda", enabled=USE_AMP)
    ckpt, last, hist, best, start = OUT / f"{name}_best.pt", OUT / f"{name}_last.pt", [], -1.0, 0
    if last.exists():                                   # resume after a disconnect
        s = torch.load(last, map_location=DEVICE); m.load_state_dict(s["model"]); opt.load_state_dict(s["opt"])
        hist, best, start = s["hist"], s["best"], s["epoch"]; print("resuming", name, "from epoch", start)
    t_all = time.time()
    for ep in range(start + 1, EPOCHS + 1):
        m.train(); order = np.random.permutation(len(Xtr)); tl = 0.0; t0 = time.time()
        for b in range(steps_per_epoch):
            step = (ep - 1) * steps_per_epoch + b
            f = min(1.0, (step + 1) / steps_per_epoch) * 0.5 * (1 + math.cos(math.pi * step / total))   # 1-epoch warm-up, then cosine
            for g, lr in zip(opt.param_groups, base): g["lr"] = lr * f
            x, y = to_batch(Xtr, Ytr, order[b * BS:(b + 1) * BS], True)
            with torch.autocast(device_type="cuda", enabled=USE_AMP): loss = F.cross_entropy(fwd(x), y)
            opt.zero_grad(set_to_none=True); scaler.scale(loss).backward(); scaler.step(opt); scaler.update(); tl += loss.item()
        r = evaluate(m, fwd, Xva, Yva)
        hist.append(dict(epoch=ep, train_loss=tl / steps_per_epoch, val_mIoU=r["mIoU_fg"], val_pixel_acc=r["pixel_acc"], sec=time.time() - t0))
        if r["mIoU_fg"] > best: best = r["mIoU_fg"]; torch.save(m.state_dict(), ckpt)
        torch.save(dict(model=m.state_dict(), opt=opt.state_dict(), hist=hist, best=best, epoch=ep), last)
        print(f"{name} epoch {ep}/{EPOCHS} loss {tl/steps_per_epoch:.3f} val mIoU {r['mIoU_fg']:.2f} (best {best:.2f}) {time.time()-t0:.0f}s", flush=True)
    m.load_state_dict(torch.load(ckpt, map_location=DEVICE))        # best epoch by VALIDATION mIoU
    test = evaluate(m, fwd, Xte, Yte)                               # test set used once
    res = dict(name=name, epochs=EPOCHS, res=RES, best_val_mIoU=best, test=test, history=hist,
               params_millions=sum(p.numel() for p in m.parameters()) / 1e6)
    json.dump(res, open(done_file, "w")); print(name, "TEST mIoU %.2f  mAcc %.2f  pixel acc %.2f" % (test["mIoU_fg"], test["mAcc_fg"], test["pixel_acc"]))
    return res
""")

code("""
# ---- cell 6: train SegFormer-B0 ----
res_seg = train_model("segformer_b0")
""")

code("""
# ---- cell 7: train DeepLabV3-ResNet50 ----
res_dl = train_model("deeplabv3_r50")
""")

code("""
# ---- cell 8: comparison table + save everything ----
rows = [("SegFormer-B0 (ADE20K-pretrained)", res_seg), ("DeepLabV3-ResNet50 (COCO/VOC-pretrained)", res_dl)]
print(f"{'model':45s} {'params(M)':>9s} {'test mIoU':>10s} {'test mAcc':>10s} {'pix acc':>8s} {'best val mIoU':>14s}")
for n, r in rows:
    print(f"{n:45s} {r['params_millions']:9.1f} {r['test']['mIoU_fg']:10.2f} {r['test']['mAcc_fg']:10.2f} {r['test']['pixel_acc']:8.2f} {r['best_val_mIoU']:14.2f}")
print("\\nFoodSeg103 paper, for context (larger images, different setup, not directly comparable): CCNet 35.0 mIoU, FPN 27.8, SeTR ViT-16/B 41.3, ViT MLA 45.1")
json.dump({n: r for n, r in rows}, open(OUT / "results.json", "w"), indent=1)

import matplotlib; matplotlib.use("Agg"); import matplotlib.pyplot as plt
fig, ax = plt.subplots(figsize=(6, 3.6))
for n, r in rows: ax.plot([h["epoch"] for h in r["history"]], [h["val_mIoU"] for h in r["history"]], label=n.split(" (")[0])
ax.set_xlabel("epoch"); ax.set_ylabel("validation mIoU (%)"); ax.legend(); fig.tight_layout(); fig.savefig(OUT / "t2_val_curves.png", dpi=150)

print("saved to", OUT)
""")

def build():
    nb = {"nbformat": 4, "nbformat_minor": 5,
          "metadata": {"accelerator": "GPU", "colab": {"gpuType": "T4", "provenance": []},
                       "kernelspec": {"display_name": "Python 3", "name": "python3"}, "language_info": {"name": "python"}},
          "cells": []}
    for i, (t, s) in enumerate(cells):
        c = {"cell_type": t, "id": f"c{i}", "metadata": {}, "source": s.splitlines(keepends=True)}
        if t == CODE: c.update(execution_count=None, outputs=[])
        nb["cells"].append(c)
    return nb

if __name__ == "__main__":
    root = Path(__file__).resolve().parent
    json.dump(build(), open(root / "T2_segmentation_colab.ipynb", "w"), indent=1)
    (root / "data").mkdir(exist_ok=True)
    (root / "data" / "t2_cells.py").write_text("\n\n".join(s for t, s in cells if t == CODE))
    print("wrote notebook with", len(cells), "cells")
