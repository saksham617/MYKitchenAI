"""Runs the rest of the T1 queue one job at a time (the GPU can only do one well).
Order: [effb0_bce already running] -> effb0_asl -> effb0_focal -> best loss (by VALIDATION mAP) on resnet50 and vits16."""
import json, subprocess, sys, time
from pathlib import Path
D = Path(__file__).resolve().parent / "data" / "logs"
def wait(name):
    while not (D / f"{name}.json").exists(): time.sleep(15)
def run(name, bb, loss):
    if (D / f"{name}.json").exists(): return
    with open(D / f"run_{name}.out", "w") as f:
        subprocess.run([sys.executable, "train_t1.py", "--name", name, "--backbone", bb, "--loss", loss], stdout=f, stderr=subprocess.STDOUT, check=True)
wait("effb0_bce"); run("effb0_asl", "effb0", "asl"); run("effb0_focal", "effb0", "focal")
sc = {l: json.load(open(D / f"effb0_{l}.json"))["best_val_mAP"] for l in ["bce", "asl", "focal"]}
best = max(sc, key=sc.get); print("val mAP by loss:", sc, "-> best:", best, flush=True)
json.dump({"val_mAP_by_loss": sc, "best_loss": best}, open(D / "best_loss.json", "w"))
run(f"resnet50_{best}", "resnet50", best); run(f"vits16_{best}", "vits16", best)
print("queue finished", flush=True)
