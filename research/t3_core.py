"""Shared code for Phase 6: load the trained ingredient classifier, predict, Grad-CAM, optional SegFormer, overlays.
Run from the research folder (imports t1_common)."""
import json, math
from pathlib import Path
import numpy as np, torch, torch.nn as nn, torch.nn.functional as F
from PIL import Image
import matplotlib; matplotlib.use("Agg")
from matplotlib import cm
from t1_common import *

DEV = torch.device("cpu")          # one image at a time: CPU is fast enough and does not fight with training for the GPU
NAMES = [n.strip() for n in load_labels()[0]]
NC = len(NAMES)
MEANS = {"effb0": (0.485, 0.456, 0.406), "resnet50": (0.485, 0.456, 0.406)}
STDS = {"effb0": (0.229, 0.224, 0.225), "resnet50": (0.229, 0.224, 0.225)}

def best_trained_name():
    """the trained model with the highest VALIDATION mAP (never the test set)"""
    best, bn = -1, None
    for f in LOGS.glob("*.json"):
        try: j = json.load(open(f))
        except Exception: continue
        if "best_val_mAP" in j and (CKPT / f"{f.stem}.pt").exists() and j["best_val_mAP"] > best: best, bn = j["best_val_mAP"], f.stem
    return bn

def build_model(name):
    import torchvision, timm
    bb = name.split("_")[0]
    if bb == "effb0": m = torchvision.models.efficientnet_b0(weights=None); m.classifier[1] = nn.Linear(1280, NC)
    elif bb == "resnet50": m = torchvision.models.resnet50(weights=None); m.fc = nn.Linear(2048, NC)
    else:
        m = timm.create_model("vit_small_patch16_224.augreg_in21k_ft_in1k", pretrained=False, num_classes=NC)
        cfg = m.pretrained_cfg; MEANS[bb] = tuple(cfg["mean"]); STDS[bb] = tuple(cfg["std"])
    m.load_state_dict(torch.load(CKPT / f"{name}.pt", map_location="cpu")); return bb, m.eval().to(DEV)

def thresholds(name):
    """thresholds picked on the VALIDATION split only.
    'balanced' = per-class F1-best (global fallback);  'safety' = largest threshold keeping >=90% validation recall"""
    Yfull, tri, vai = load_labels()[1:4]; Yva = Yfull[vai]; Pv = np.load(PRED / f"{name}_val.npy")
    grid = np.round(np.arange(0.02, 0.91, 0.01), 2)
    gl = grid[int(np.argmax([2 * ((Pv >= t) * Yva).sum() / max((Pv >= t).sum() + Yva.sum(), 1) for t in grid]))]
    bal = np.full(NC, gl); saf = np.full(NC, 0.10)
    for c in range(NC):
        npos = Yva[:, c].sum()
        if npos < 3: continue
        f = [2 * ((Pv[:, c] >= t) & (Yva[:, c] == 1)).sum() / max((Pv[:, c] >= t).sum() + npos, 1) for t in grid]; bal[c] = grid[int(np.argmax(f))]
        ok = [t for t in grid if ((Pv[:, c] >= t) & (Yva[:, c] == 1)).sum() / npos >= 0.9]; saf[c] = max(ok) if ok else grid[0]
    return dict(balanced=bal, safety=saf)

def to_tensor(img, bb):
    x = torch.from_numpy(np.asarray(img.convert("RGB").resize((224, 224), Image.BILINEAR))).permute(2, 0, 1).float()[None] / 255.0   # squash, as in training
    return (x - torch.tensor(MEANS[bb]).view(1, 3, 1, 1)) / torch.tensor(STDS[bb]).view(1, 3, 1, 1)

@torch.no_grad()
def predict(model, bb, img):
    return torch.sigmoid(model(to_tensor(img, bb))).numpy()[0]

def _target_layer(model, bb):
    return model.features[-1] if bb == "effb0" else (model.layer4[-1] if bb == "resnet50" else model.blocks[-1].norm1)   # ViT: the classifier reads only the class token, so use the input of the LAST attention layer (its output tokens have zero gradient)

def gradcam(model, bb, img, class_ids):
    """Grad-CAM (Selvaraju 2017): weight the last feature maps by the gradient of the class score, sum, ReLU.
    returns {class_id: heatmap in [0,1], 224x224}"""
    store = {}
    layer = _target_layer(model, bb)
    h1 = layer.register_forward_hook(lambda m, i, o: store.__setitem__("a", o))
    x = to_tensor(img, bb).requires_grad_(True)
    out = {}
    try:
        with torch.enable_grad():
            logits = model(x)
            for k, c in enumerate(class_ids):
                model.zero_grad(set_to_none=True)
                g = torch.autograd.grad(logits[0, c], store["a"], retain_graph=k < len(class_ids) - 1)[0]; a = store["a"]
                if bb == "vits16":                                     # tokens -> 14x14 grid (drop the class token)
                    a, g = [t[:, 1:, :].transpose(1, 2).reshape(1, -1, 14, 14) for t in (a, g)]
                w = g.mean((2, 3), keepdim=True); cam = F.relu((w * a).sum(1, keepdim=True))
                cam = F.interpolate(cam, size=(224, 224), mode="bilinear", align_corners=False)[0, 0].detach().numpy()
                out[c] = (cam - cam.min()) / (cam.max() - cam.min() + 1e-8)
    finally:
        h1.remove()
    return out

def overlay(img, heat, alpha=0.5, size=(320, 320)):
    base = np.asarray(img.convert("RGB").resize(size, Image.BILINEAR)).astype(np.float32) / 255.0
    h = np.asarray(Image.fromarray((heat * 255).astype(np.uint8)).resize(size, Image.BILINEAR)).astype(np.float32) / 255.0
    col = cm.jet(h)[..., :3]; w = (alpha * h)[..., None]
    return Image.fromarray((((1 - w) * base + w * col) * 255).astype(np.uint8))

# ---------------- optional segmentation (SegFormer-B0 trained on Colab) ----------------
SEG_PATHS = [DATA / "segformer_b0_best.pt", ROOT / "segformer_b0_best.pt"]
def load_segformer():
    p = next((p for p in SEG_PATHS if p.exists()), None)
    if p is None: return None
    from transformers import SegformerForSemanticSegmentation, SegformerConfig
    cfg = SegformerConfig.from_pretrained("nvidia/segformer-b0-finetuned-ade-512-512", num_labels=104)
    m = SegformerForSemanticSegmentation(cfg); m.load_state_dict(torch.load(p, map_location="cpu")); return m.eval()

@torch.no_grad()
def segment(seg, img):
    x = torch.from_numpy(np.asarray(img.convert("RGB").resize((320, 320), Image.BILINEAR))).permute(2, 0, 1).float()[None] / 255.0
    x = (x - torch.tensor(MEANS["effb0"]).view(1, 3, 1, 1)) / torch.tensor(STDS["effb0"]).view(1, 3, 1, 1)
    z = F.interpolate(seg(pixel_values=x).logits, size=(320, 320), mode="bilinear", align_corners=False)
    return z.argmax(1)[0].numpy()                       # 0 = background, 1..103 = NAMES[k-1]

_rng = np.random.RandomState(3); PALETTE = (_rng.rand(NC + 1, 3) * 200 + 40).astype(np.uint8); PALETTE[0] = 0
def seg_overlay(img, mask, alpha=0.55):
    base = np.asarray(img.convert("RGB").resize((320, 320), Image.BILINEAR)).astype(np.float32)
    col = PALETTE[mask].astype(np.float32); w = np.where(mask[..., None] > 0, alpha, 0.0)
    return Image.fromarray(((1 - w) * base + w * col).astype(np.uint8))

def area_shares(mask):
    """share of the FOOD area (non-background pixels) per ingredient"""
    ids, cnt = np.unique(mask[mask > 0], return_counts=True); tot = max(cnt.sum(), 1)
    return sorted([(NAMES[i - 1], float(c / tot), int(i)) for i, c in zip(ids, cnt)], key=lambda t: -t[1])
