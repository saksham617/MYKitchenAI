"""Step 2 of the image classifier: MobileNetV2 transfer learning.

Plain-English idea: MobileNetV2 has already learnt, from 1.2 million
ImageNet photos, to see edges, textures, colours and shapes. We keep that
"eye" and only teach it a new final layer that maps what it sees to our 15
vegetables. With ~60 photos per class, training a CNN from scratch would
overfit badly; borrowing the learnt features is what makes this work.

Two phases:
  A. Frozen base: every pretrained layer is locked; only the new head
     (Dropout + Linear 1280 -> 15) learns. Fast, safe, high learning rate.
  B. Fine-tune: unlock the last few MobileNetV2 blocks and train them a
     little with a 10x smaller learning rate, so the high-level features
     adapt to vegetables without wrecking what was learnt.

Also: data augmentation (random crops, flips, rotations, colour changes, so
the model sees a "new" photo every epoch), class-weighted loss with label
smoothing (Capsicum has ~2x the photos of others), keeping the weights from
the epoch with the best VALIDATION accuracy, and a single final evaluation
on the untouched TEST set.

Run:  ml/.venv/bin/python ml/train.py            (full training)
      ml/.venv/bin/python ml/train.py --time     (estimate time only)
"""

import argparse
import json
import time
from pathlib import Path

import matplotlib

matplotlib.use("Agg")
import matplotlib.pyplot as plt
import numpy as np
import torch
from matplotlib.colors import LinearSegmentedColormap
from PIL import Image
from sklearn.metrics import classification_report, confusion_matrix
from torch import nn
from torch.utils.data import DataLoader, Dataset
from torchvision import models, transforms

ROOT = Path(__file__).resolve().parent
DATA = ROOT / "data/prepared"
RESULTS = ROOT / "results"
MODEL_DIR = ROOT / "models"
SEED = 42

HEAD_EPOCHS = 8
FINETUNE_EPOCHS = 7
FINETUNE_FROM_BLOCK = 14  # MobileNetV2 has 19 feature blocks (0..18)
BATCH = 32

MEAN, STD = [0.485, 0.456, 0.406], [0.229, 0.224, 0.225]  # ImageNet statistics

TRAIN_TF = transforms.Compose([
    transforms.RandomResizedCrop(224, scale=(0.6, 1.0)),
    transforms.RandomHorizontalFlip(),
    transforms.RandomRotation(15),
    transforms.ColorJitter(brightness=0.3, contrast=0.3, saturation=0.2, hue=0.03),
    transforms.ToTensor(),
    transforms.Normalize(MEAN, STD),
])
EVAL_TF = transforms.Compose([
    transforms.Resize(256),
    transforms.CenterCrop(224),
    transforms.ToTensor(),
    transforms.Normalize(MEAN, STD),
])

# Chart colours (validated categorical slots 1-2 + a one-hue blue ramp)
BLUE, ORANGE, INK, INK2 = "#257de0", "#f47230", "#191919", "#666666"
BLUES = LinearSegmentedColormap.from_list(
    "blues", ["#ffffff", "#cce3fd", "#84b9f3", "#338ced", "#1b64be", "#0f4a96"])


class Folder(Dataset):
    """Images kept in memory (the whole set is ~1,300 small JPEGs)."""

    def __init__(self, split: str, classes: list[str], tf):
        self.items = []
        for i, c in enumerate(classes):
            for f in sorted((DATA / split / c).glob("*.jpg")):
                self.items.append((Image.open(f).convert("RGB"), i))
        self.tf = tf

    def __len__(self):
        return len(self.items)

    def __getitem__(self, k):
        img, y = self.items[k]
        return self.tf(img), y


def build_model(n_classes: int) -> nn.Module:
    m = models.mobilenet_v2(weights=models.MobileNet_V2_Weights.IMAGENET1K_V2)
    for p in m.parameters():
        p.requires_grad = False
    m.classifier = nn.Sequential(nn.Dropout(0.3), nn.Linear(m.last_channel, n_classes))
    return m


def run_epoch(model, loader, device, loss_fn, optimizer=None):
    training = optimizer is not None
    model.train(training)
    total_loss, correct, n = 0.0, 0, 0
    with torch.set_grad_enabled(training):
        for x, y in loader:
            x, y = x.to(device), y.to(device)
            out = model(x)
            loss = loss_fn(out, y)
            if training:
                optimizer.zero_grad()
                loss.backward()
                optimizer.step()
            total_loss += loss.item() * len(y)
            correct += (out.argmax(1) == y).sum().item()
            n += len(y)
    return total_loss / n, correct / n


def predict_all(model, loader, device):
    model.eval()
    probs, ys = [], []
    with torch.no_grad():
        for x, y in loader:
            probs.append(torch.softmax(model(x.to(device)), 1).cpu())
            ys.append(y)
    return torch.cat(probs).numpy(), torch.cat(ys).numpy()


def plot_curves(history, switch_epoch, path):
    ep = np.arange(1, len(history) + 1)
    fig, axes = plt.subplots(1, 2, figsize=(11, 4), dpi=160)
    for ax, key, title in [(axes[0], "loss", "Loss (lower is better)"),
                           (axes[1], "acc", "Accuracy (higher is better)")]:
        tr = [h[f"train_{key}"] for h in history]
        va = [h[f"val_{key}"] for h in history]
        ax.plot(ep, tr, color=BLUE, lw=2, marker="o", ms=4, label="Training")
        ax.plot(ep, va, color=ORANGE, lw=2, marker="o", ms=4, label="Validation")
        ax.axvline(switch_epoch + 0.5, color=INK2, lw=1, ls="--")
        ax.text(switch_epoch + 0.6, ax.get_ylim()[1], " fine-tune starts",
                va="top", fontsize=8, color=INK2)
        ax.set_title(title, color=INK, fontsize=11, loc="left")
        ax.set_xlabel("Epoch", color=INK2)
        ax.grid(axis="y", color="#e6e6e6", lw=0.8)
        for s in ("top", "right"):
            ax.spines[s].set_visible(False)
        ax.tick_params(colors=INK2)
        # direct labels at the line ends
        ax.annotate(f"{tr[-1]:.2f}", (ep[-1], tr[-1]), xytext=(6, 0),
                    textcoords="offset points", fontsize=8, color=INK, va="center")
        ax.annotate(f"{va[-1]:.2f}", (ep[-1], va[-1]), xytext=(6, 0),
                    textcoords="offset points", fontsize=8, color=INK, va="center")
    axes[1].legend(frameon=False, loc="lower right")
    fig.suptitle("MobileNetV2 transfer learning: 15 vegetable classes",
                 x=0.01, ha="left", fontsize=12, color=INK)
    fig.tight_layout()
    fig.savefig(path, facecolor="white")
    plt.close(fig)


def plot_confusion(cm, classes, acc, path):
    norm = cm / cm.sum(1, keepdims=True)
    fig, ax = plt.subplots(figsize=(9, 8), dpi=160)
    ax.imshow(norm, cmap=BLUES, vmin=0, vmax=1)
    for i in range(len(classes)):
        for j in range(len(classes)):
            if cm[i, j]:
                ax.text(j, i, cm[i, j], ha="center", va="center", fontsize=8,
                        color="white" if norm[i, j] > 0.55 else INK)
    ax.set_xticks(range(len(classes)), classes, rotation=45, ha="right", fontsize=8)
    ax.set_yticks(range(len(classes)), classes, fontsize=8)
    ax.set_xlabel("Predicted", color=INK2)
    ax.set_ylabel("Actual", color=INK2)
    ax.set_title(f"Confusion matrix on the held-out test set (accuracy {acc:.1%})",
                 loc="left", fontsize=11, color=INK)
    for s in ax.spines.values():
        s.set_visible(False)
    fig.tight_layout()
    fig.savefig(path, facecolor="white")
    plt.close(fig)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--time", action="store_true", help="only estimate training time")
    args = ap.parse_args()

    torch.manual_seed(SEED)
    np.random.seed(SEED)
    device = torch.device("mps" if torch.backends.mps.is_available() else "cpu")
    classes = json.loads((DATA / "classes.json").read_text())

    train_ds = Folder("train", classes, TRAIN_TF)
    val_ds = Folder("val", classes, EVAL_TF)
    test_ds = Folder("test", classes, EVAL_TF)
    g = torch.Generator().manual_seed(SEED)
    train_dl = DataLoader(train_ds, BATCH, shuffle=True, generator=g)
    val_dl = DataLoader(val_ds, BATCH)
    test_dl = DataLoader(test_ds, BATCH)

    # Class weights: rarer classes count a bit more, so Capsicum (2x photos)
    # doesn't dominate. Label smoothing stops over-confident predictions.
    counts = np.bincount([y for _, y in train_ds.items], minlength=len(classes))
    weights = torch.tensor(counts.sum() / (len(classes) * counts), dtype=torch.float32)
    loss_fn = nn.CrossEntropyLoss(weight=weights.to(device), label_smoothing=0.1)

    model = build_model(len(classes)).to(device)

    if args.time:
        opt = torch.optim.Adam(model.classifier.parameters(), lr=1e-3)
        t = time.time(); run_epoch(model, train_dl, device, loss_fn, opt); run_epoch(model, val_dl, device, loss_fn)
        head = time.time() - t
        for p in model.features[FINETUNE_FROM_BLOCK:].parameters():
            p.requires_grad = True
        opt = torch.optim.Adam([p for p in model.parameters() if p.requires_grad], lr=1e-4)
        t = time.time(); run_epoch(model, train_dl, device, loss_fn, opt); run_epoch(model, val_dl, device, loss_fn)
        ft = time.time() - t
        print(f"device={device} head epoch {head:.1f}s, fine-tune epoch {ft:.1f}s, "
              f"estimated total {(head * HEAD_EPOCHS + ft * FINETUNE_EPOCHS) / 60:.1f} min")
        return

    history, best_acc, best_state = [], -1.0, None
    start = time.time()

    def fit(epochs, optimizer, scheduler, phase):
        nonlocal best_acc, best_state
        for e in range(epochs):
            tl, ta = run_epoch(model, train_dl, device, loss_fn, optimizer)
            vl, va = run_epoch(model, val_dl, device, loss_fn)
            if scheduler:
                scheduler.step()
            history.append({"phase": phase, "train_loss": tl, "train_acc": ta,
                            "val_loss": vl, "val_acc": va})
            if va > best_acc:
                best_acc = va
                best_state = {k: v.detach().cpu().clone() for k, v in model.state_dict().items()}
            print(f"[{phase}] epoch {len(history):2d}  train loss {tl:.3f} acc {ta:.3f}  "
                  f"val loss {vl:.3f} acc {va:.3f}  ({time.time() - start:.0f}s)", flush=True)

    # Phase A: frozen base, train the head only
    opt = torch.optim.Adam(model.classifier.parameters(), lr=1e-3)
    fit(HEAD_EPOCHS, opt, None, "head")

    # Phase B: unfreeze the last blocks, small learning rate, cosine decay
    for p in model.features[FINETUNE_FROM_BLOCK:].parameters():
        p.requires_grad = True
    trainable = [p for p in model.parameters() if p.requires_grad]
    opt = torch.optim.Adam(trainable, lr=1e-4)
    sched = torch.optim.lr_scheduler.CosineAnnealingLR(opt, FINETUNE_EPOCHS)
    fit(FINETUNE_EPOCHS, opt, sched, "finetune")
    minutes = (time.time() - start) / 60

    # Best-on-validation weights, then ONE evaluation on the test set
    model.load_state_dict(best_state)
    probs, y = predict_all(model, test_dl, device)
    pred = probs.argmax(1)
    top3 = np.mean([y[i] in np.argsort(-probs[i])[:3] for i in range(len(y))])
    acc = float((pred == y).mean())
    report = classification_report(y, pred, target_names=classes, output_dict=True, zero_division=0)
    cm = confusion_matrix(y, pred, labels=range(len(classes)))

    n_total = sum(p.numel() for p in model.parameters())
    n_trained = sum(p.numel() for p in trainable) - 0
    RESULTS.mkdir(exist_ok=True)
    MODEL_DIR.mkdir(exist_ok=True)
    torch.save({"state_dict": model.state_dict(), "classes": classes, "mean": MEAN, "std": STD},
               MODEL_DIR / "mobilenetv2_veg.pt")
    metrics = {
        "test_accuracy": acc,
        "test_top3_accuracy": float(top3),
        "best_val_accuracy": best_acc,
        "test_images": int(len(y)),
        "train_images": len(train_ds),
        "val_images": len(val_ds),
        "device": str(device),
        "training_minutes": round(minutes, 1),
        "parameters_total": n_total,
        "parameters_trained_in_finetune": n_trained,
        "per_class": {c: {k: round(report[c][k], 3) for k in ("precision", "recall", "f1-score", "support")}
                      for c in classes},
        "macro_avg": {k: round(report["macro avg"][k], 3) for k in ("precision", "recall", "f1-score")},
    }
    (RESULTS / "metrics.json").write_text(json.dumps(metrics, indent=2))
    (RESULTS / "history.json").write_text(json.dumps(history, indent=2))
    (RESULTS / "classification_report.txt").write_text(
        classification_report(y, pred, target_names=classes, digits=3, zero_division=0)
        + f"\ntop-3 accuracy {top3:.3f}\n")
    plot_curves(history, HEAD_EPOCHS, RESULTS / "training_curves.png")
    plot_confusion(cm, classes, acc, RESULTS / "confusion_matrix.png")

    print(f"\nTest accuracy {acc:.1%}  top-3 {top3:.1%}  (best val {best_acc:.1%})  in {minutes:.1f} min")
    print((RESULTS / "classification_report.txt").read_text())


if __name__ == "__main__":
    main()
