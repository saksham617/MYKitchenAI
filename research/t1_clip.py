"""T1 baseline: CLIP zero-shot ingredient recognition (no training at all).
Prompt: "a photo of food containing {ingredient}."  Writes research/data/preds/clip_*.npy.
Run from the research folder: .venv/bin/python t1_clip.py"""
import json
import numpy as np, torch, open_clip
from t1_common import *

names, Yfull, tri, vai, Yte = load_labels()
# plain-English versions of the dataset's label names so CLIP understands them
NICE = {"chicken duck": "chicken or duck", "cheese butter": "cheese or butter", "hanamaki baozi": "steamed bun (baozi)",
        "hamburg": "hamburger", "rape": "rape (leafy green)", "cilantro mint": "cilantro or mint", "fried meat": "fried meat",
        "wonton dumplings": "wonton dumplings", "pepper": "bell pepper", "other ingredients": "other ingredients",
        "white radish": "white radish", "snow peas": "snow peas", "red beans": "red beans", "soy": "soybeans"}
prompts = [f"a photo of food containing {NICE.get(n.strip(), n.strip())}." for n in names]

dev = torch.device("mps")
model, _, _ = open_clip.create_model_and_transforms("ViT-B-32", pretrained="openai")
tok = open_clip.get_tokenizer("ViT-B-32"); model = model.to(dev).eval()
mean = torch.tensor([0.48145466, 0.4578275, 0.40821073], device=dev).view(1, 3, 1, 1)
std = torch.tensor([0.26862954, 0.26130258, 0.27577711], device=dev).view(1, 3, 1, 1)

@torch.no_grad()
def sims(X):
    t = model.encode_text(tok(prompts).to(dev)); t = t / t.norm(dim=-1, keepdim=True)
    out = []
    for i in range(0, len(X), 64):
        x = torch.from_numpy(X[i:i + 64]).to(dev).permute(0, 3, 1, 2).float() / 255.0
        f = model.encode_image((x - mean) / std); f = f / f.norm(dim=-1, keepdim=True)
        out.append((f @ t.T).float().cpu())
    return torch.cat(out).numpy()

Xfull = np.load(DATA / "cache" / "x_train.npy", mmap_mode="r"); Xte = np.load(DATA / "cache" / "x_test.npy", mmap_mode="r")
S_val = sims(np.ascontiguousarray(Xfull[vai])); S_te = sims(np.ascontiguousarray(Xte))
sm = lambda S: torch.softmax(torch.from_numpy(S) * 100.0, dim=1).numpy()   # CLIP's usual temperature
np.save(PRED / "clip_zeroshot_val.npy", sm(S_val)); np.save(PRED / "clip_zeroshot_test.npy", sm(S_te))
np.save(PRED / "clip_rawsim_val.npy", S_val); np.save(PRED / "clip_rawsim_test.npy", S_te)
res = dict(test_mAP_softmax=mean_ap(Yte, sm(S_te)), test_mAP_raw_similarity=mean_ap(Yte, S_te),
           val_mAP_softmax=mean_ap(Yfull[vai], sm(S_val)), model="open_clip ViT-B-32 (openai weights)")
json.dump(res, open(LOGS / "clip_zeroshot.json", "w"), indent=1); print(res)
