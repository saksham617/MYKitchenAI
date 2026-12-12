"""Live demo: upload a dish photo -> ingredients + confidence, segmentation mask, area share, Grad-CAM, diet verdict.
Run from the research folder:   .venv/bin/python demo_app.py [--model effb0_bce] [--share]
Segmentation appears automatically once data/segformer_b0_best.pt exists (downloaded from Colab)."""
import argparse
import numpy as np, pandas as pd, gradio as gr
from PIL import Image
from t3_core import *
from diet_rules import DIETS, RULES, verdicts

ap = argparse.ArgumentParser(); ap.add_argument("--model", default=None); ap.add_argument("--share", action="store_true"); ap.add_argument("--port", type=int, default=7860)
a = ap.parse_args()
NAME = a.model or best_trained_name(); BB, MODEL = build_model(NAME); TH = thresholds(NAME); SEG = load_segformer()
print(f"classifier: {NAME} | segmentation: {'SegFormer-B0 loaded' if SEG else 'NOT available yet (data/segformer_b0_best.pt missing)'}")
ICON = {"NOT OK": "🔴", "CHECK": "🟡", "no problem found": "🟢"}
SEG_MIN_SHARE = 0.03      # a segmented ingredient covering >=3% of the food area also counts as "seen"

def analyze(img, mode, diets, topk, use_seg):
    if img is None: return None, None, None, "Upload a photo first.", ""
    p = predict(MODEL, BB, img); thr = TH["safety" if mode.startswith("Safety") else "balanced"]
    det = [c for c in np.argsort(-p) if p[c] >= thr[c]]
    seen = {NAMES[c]: float(p[c]) for c in det}
    mask = shares = None
    if SEG is not None and use_seg:
        mask = segment(SEG, img); shares = {n: s for n, s, _ in area_shares(mask)}
        for n, s in shares.items():
            if s >= SEG_MIN_SHARE and n not in seen: seen[n] = max(float(p[NAMES.index(n)]), 0.0)   # confidence = classifier prob, may be low
    rows = []
    for c in np.argsort(-p)[:15]:
        n = NAMES[c]; r = RULES[n]
        flags = ", ".join(x for x in (["meat/fish"] if r[0] == "non_vegetarian" else []) + (["egg"] if r[0] == "eggetarian" else []) + (["onion/garlic"] if r[3] else [])
                          + (["Jain-excluded"] if r[2] and r[0] == "vegan" else []) if x)
        rows.append({"ingredient": n, "confidence": f"{p[c]:.0%}", "counted as present": "yes" if n in seen else "no",
                     "area share": f"{shares[n]:.0%}" if shares and n in shares else ("-" if shares else "n/a (no segmentation)"), "diet flags": flags})
    table = pd.DataFrame(rows)
    cams = gradcam(MODEL, BB, img, [int(c) for c in np.argsort(-p)[:int(topk)]])
    gal = [(overlay(img, h), f"{NAMES[c]} ({p[c]:.0%})") for c, h in cams.items()]
    segimg = seg_overlay(img, mask) if mask is not None else None
    v = verdicts(list(seen.items()), diets or list(DIETS))
    md = ["| Diet rule | Verdict | Why |", "|---|---|---|"]
    for d, r in v.items():
        why = "; ".join(r["because"]) or ""
        if r["check"]: why += (" | " if why else "") + "; ".join(sorted(set(r["check"])))
        md.append(f"| **{d}** ({DIETS[d]}) | {ICON[r['status']]} {r['status']} | {why} |")
    note = ("🔴 NOT OK = a confidently found ingredient breaks the rule.  🟡 CHECK = the photo shows something that *could* hide a forbidden "
            "ingredient (sauce, soup, cake...).  🟢 = nothing found, **not a guarantee**: the model can miss ingredients "
            f"(mode: {mode}).")
    return table, segimg, gal, "\n".join(md), note

with gr.Blocks(title="Ingredient-level dish analysis") as demo:
    gr.Markdown("## Ingredient-level understanding of dish images\nUpload a dish photo. Classifier: **%s** (103 FoodSeg103 ingredients). "
                "Diet rules come from MyKitchen's ingredient facts." % NAME)
    with gr.Row():
        with gr.Column(scale=1):
            inp = gr.Image(type="pil", label="Dish photo", height=320)
            mode = gr.Radio(["Safety-first (find more, more false alarms)", "Balanced"], value="Safety-first (find more, more false alarms)", label="Detection mode")
            diets = gr.CheckboxGroup(list(DIETS), value=["Vegetarian", "Jain", "No onion-garlic", "Eggless"], label="Diet rules to check")
            topk = gr.Slider(1, 6, value=4, step=1, label="Grad-CAM: how many top ingredients")
            use_seg = gr.Checkbox(value=SEG is not None, label="Use segmentation", interactive=SEG is not None)
            go = gr.Button("Analyse", variant="primary")
        with gr.Column(scale=2):
            verdict = gr.Markdown(); note = gr.Markdown()
            table = gr.Dataframe(label="Predicted ingredients (top 15 by confidence)", wrap=True)
    with gr.Row():
        segimg = gr.Image(label="Segmentation mask (SegFormer-B0)" if SEG else "Segmentation mask (weights not loaded yet)", height=320)
        gal = gr.Gallery(label="Grad-CAM: where the model looked for each ingredient (red = most important)", columns=4, height=320)
    go.click(analyze, [inp, mode, diets, topk, use_seg], [table, segimg, gal, verdict, note])

if __name__ == "__main__":
    demo.launch(server_name="127.0.0.1", server_port=a.port, share=a.share)
