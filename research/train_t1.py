"""T1: train one multi-label ingredient recogniser on the cached FoodSeg103 images.

Example:  research/.venv/bin/python -I research/train_t1.py --name effb0_bce --backbone effb0 --loss bce
Selection of the best epoch uses ONLY the validation split (15% of train). The test set is
only predicted once, at the end, with the chosen weights.
"""
import argparse, json, math, time
import numpy as np, torch, torch.nn as nn, torch.nn.functional as F
from t1_common import *

ap = argparse.ArgumentParser()
ap.add_argument("--name", required=True); ap.add_argument("--backbone", required=True, choices=["effb0", "resnet50", "vits16"])
ap.add_argument("--loss", required=True, choices=["bce", "focal", "asl"])
ap.add_argument("--epochs", type=int, default=15); ap.add_argument("--lr", type=float, default=None)
ap.add_argument("--bs", type=int, default=32); ap.add_argument("--seed", type=int, default=42)
a = ap.parse_args()
LR = a.lr or {"effb0": 5e-4, "resnet50": 3e-4, "vits16": 1e-4}[a.backbone]
torch.manual_seed(a.seed); np.random.seed(a.seed)
dev = torch.device("mps")

names, Yfull, tri, vai, Yte = load_labels()
NC = len(names)
Xfull = torch.from_numpy(np.load(DATA / "cache" / "x_train.npy"))     # uint8 N,224,224,3
Xte = torch.from_numpy(np.load(DATA / "cache" / "x_test.npy"))
Xtr, Ytr, Xva, Yva = Xfull[tri], Yfull[tri], Xfull[vai], Yfull[vai]

# ---------------- model ----------------
import torchvision, timm
if a.backbone == "effb0":
    m = torchvision.models.efficientnet_b0(weights="IMAGENET1K_V1"); m.classifier[1] = nn.Linear(1280, NC); head = m.classifier[1]
    mean, std = (0.485, 0.456, 0.406), (0.229, 0.224, 0.225)
elif a.backbone == "resnet50":
    m = torchvision.models.resnet50(weights="IMAGENET1K_V2"); m.fc = nn.Linear(2048, NC); head = m.fc
    mean, std = (0.485, 0.456, 0.406), (0.229, 0.224, 0.225)
else:
    m = timm.create_model("vit_small_patch16_224.augreg_in21k_ft_in1k", pretrained=True, num_classes=NC); head = m.head
    cfg = m.pretrained_cfg; mean, std = tuple(cfg["mean"]), tuple(cfg["std"])
# start every model predicting the base rate (about 3.5%) so no loss gets an unfair head start
p0 = float(Yfull[tri].mean()); nn.init.constant_(head.bias, -math.log((1 - p0) / p0))
m = m.to(dev)
MEAN = torch.tensor(mean, device=dev).view(1, 3, 1, 1); STD = torch.tensor(std, device=dev).view(1, 3, 1, 1)

def prep(xb, train):
    x = xb.to(dev).permute(0, 3, 1, 2).float() / 255.0
    if train:
        flip = torch.rand(x.shape[0], device=dev) < 0.5
        x = torch.where(flip.view(-1, 1, 1, 1), x.flip(3), x)
        s = float(np.random.uniform(0.65, 1.0)); h = w = int(224 * math.sqrt(s))
        y0 = np.random.randint(0, 224 - h + 1); x0 = np.random.randint(0, 224 - w + 1)
        x = F.interpolate(x[:, :, y0:y0 + h, x0:x0 + w], size=(224, 224), mode="bilinear", align_corners=False)
    return (x - MEAN) / STD

# ---------------- losses (all averaged over images x classes) ----------------
def loss_fn(z, y):
    if a.loss == "bce":
        return F.binary_cross_entropy_with_logits(z, y)
    p = torch.sigmoid(z)
    if a.loss == "focal":            # Lin et al. 2017, gamma=2, no alpha weighting
        bce = F.binary_cross_entropy_with_logits(z, y, reduction="none")
        pt = p * y + (1 - p) * (1 - y)
        return (((1 - pt) ** 2.0) * bce).mean()
    # Asymmetric loss (Ridnik et al. 2021): gamma_pos=1, gamma_neg=4, probability shift clip=0.05
    pn = (p - 0.05).clamp(min=0)
    lp = y * torch.log(p.clamp(min=1e-8)) * (1 - p) ** 1.0
    ln = (1 - y) * torch.log((1 - pn).clamp(min=1e-8)) * pn ** 4.0
    return -(lp + ln).mean()

opt = torch.optim.AdamW(m.parameters(), lr=LR, weight_decay=0.01)
steps_per_epoch = math.ceil(len(Xtr) / a.bs); total = a.epochs * steps_per_epoch; warm = steps_per_epoch
sched = torch.optim.lr_scheduler.LambdaLR(opt, lambda s: (s + 1) / warm if s < warm else 0.5 * (1 + math.cos(math.pi * (s - warm) / max(total - warm, 1))))

@torch.no_grad()
def predict(X):
    m.eval(); out = []
    for i in range(0, len(X), 64):
        out.append(torch.sigmoid(m(prep(X[i:i + 64], False))).float().cpu())
    return torch.cat(out).numpy()

hist, best, t_start = [], -1, time.time()
log = open(LOGS / f"{a.name}.log", "w")
def say(s):
    print(s, flush=True); log.write(s + "\n"); log.flush()
say(f"{a.name}: backbone={a.backbone} loss={a.loss} lr={LR} epochs={a.epochs} bs={a.bs} train={len(Xtr)} val={len(Xva)}")
Ytr_t = torch.from_numpy(Ytr)
for ep in range(1, a.epochs + 1):
    m.train(); perm = torch.randperm(len(Xtr)); tl, t0 = 0.0, time.time()
    for i in range(0, len(Xtr) - a.bs + 1, a.bs):          # drop the last partial batch (keeps BatchNorm stable)
        idx = perm[i:i + a.bs]
        z = m(prep(Xtr[idx], True)); l = loss_fn(z, Ytr_t[idx].to(dev))
        opt.zero_grad(set_to_none=True); l.backward(); opt.step(); sched.step(); tl += l.item()
    Pva = predict(Xva); vmap = mean_ap(Yva, Pva); vf1 = f1_scores(Yva, (Pva >= 0.5).astype(np.float32))[0]
    hist.append(dict(epoch=ep, train_loss=tl / (len(Xtr) // a.bs), val_mAP=vmap, val_microF1_at_0_5=vf1, sec=time.time() - t0))
    flag = ""
    if vmap > best:
        best = vmap; torch.save(m.state_dict(), CKPT / f"{a.name}.pt"); flag = " *best"
    say(f"ep {ep:2d}/{a.epochs} loss {tl/(len(Xtr)//a.bs):.4f} val mAP {vmap:.4f} val microF1@0.5 {vf1:.4f} ({time.time()-t0:.0f}s){flag}")

m.load_state_dict(torch.load(CKPT / f"{a.name}.pt"));
np.save(PRED / f"{a.name}_val.npy", predict(Xva)); np.save(PRED / f"{a.name}_test.npy", predict(Xte))
json.dump(dict(args=vars(a), lr=LR, best_val_mAP=best, total_minutes=(time.time() - t_start) / 60, history=hist), open(LOGS / f"{a.name}.json", "w"), indent=1)
say(f"done {a.name}: best val mAP {best:.4f}, {(time.time()-t_start)/60:.1f} min")
