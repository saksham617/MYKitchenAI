"""Step 1 of the image classifier: build a clean, leak-free dataset.

Source: Kaggle "Fruit and Vegetable Image Recognition" (kritikseth), 36 classes
of web images. We keep the 15 vegetables that exist in MyKitchen's ingredient
catalog and name each class after the EXACT catalog ingredient, so a
prediction can be added to a household's inventory directly.

Why not use the dataset's own train/validation/test folders? They leak: 149
photos appear in more than one split (the "test" set is mostly copies of
training photos), so test accuracy would be inflated. Instead we:
  1. pool every image of our 15 classes,
  2. drop exact copies (same MD5 fingerprint) and resized near-copies (same
     perceptual "difference hash", see dhash() below),
  3. split the unique images 70 / 15 / 15 per class (stratified, fixed seed),
  4. shrink each image so its longest side is 320 px (faster training; the
     model only sees 224 x 224 anyway).

Run:  ml/.venv/bin/python ml/prepare_data.py
"""

import hashlib
import json
import random
import shutil
from pathlib import Path

from PIL import Image, ImageOps

ROOT = Path(__file__).resolve().parent
RAW = ROOT / "data/raw/datasets/kritikseth/fruit-and-vegetable-image-recognition/versions/8"
OUT = ROOT / "data/prepared"
SEED = 42
SPLITS = {"train": 0.70, "val": 0.15, "test": 0.15}
MAX_SIDE = 320

# dataset folder(s) -> exact MyKitchen catalog ingredient name
CLASSES = {
    "Tomato": ["tomato"],
    "Onion": ["onion"],
    "Potato": ["potato"],
    "Garlic": ["garlic"],
    "Ginger": ["ginger"],
    "Lemon": ["lemon"],
    "Capsicum": ["capsicum", "bell pepper"],  # same vegetable in India
    "Carrot": ["carrot"],
    "Cauliflower": ["cauliflower"],
    "Cabbage": ["cabbage"],
    "Green peas": ["peas"],
    "Brinjal (large)": ["eggplant"],
    "Green chilli": ["chilli pepper"],
    "Cucumber": ["cucumber"],
    "Spinach": ["spinach"],
}


def dhash(img: Image.Image, size: int = 8) -> int:
    """Perceptual 'difference hash': shrink to 9x8 greyscale and record, for
    each pixel, whether it is brighter than its right neighbour (64 bits).
    A resized or re-compressed copy of a photo gets the same (or a nearly
    identical) hash, unlike MD5 which changes if a single byte changes."""
    g = img.convert("L").resize((size + 1, size), Image.Resampling.LANCZOS)
    px = list(g.getdata())
    bits = 0
    for row in range(size):
        for col in range(size):
            left = px[row * (size + 1) + col]
            right = px[row * (size + 1) + col + 1]
            bits = (bits << 1) | (left > right)
    return bits


def hamming(a: int, b: int) -> int:
    return bin(a ^ b).count("1")


def main() -> None:
    random.seed(SEED)
    if OUT.exists():
        shutil.rmtree(OUT)

    seen_md5: set[str] = set()
    kept_hashes: list[int] = []
    per_class: dict[str, list[tuple[Path, Image.Image]]] = {c: [] for c in CLASSES}
    dropped_exact = dropped_near = unreadable = 0

    for label, folders in CLASSES.items():
        for folder in folders:
            for split in ("train", "validation", "test"):
                d = RAW / split / folder
                for f in sorted(d.iterdir()) if d.exists() else []:
                    data = f.read_bytes()
                    md5 = hashlib.md5(data).hexdigest()
                    if md5 in seen_md5:
                        dropped_exact += 1
                        continue
                    seen_md5.add(md5)
                    try:
                        img = ImageOps.exif_transpose(Image.open(f)).convert("RGB")
                    except Exception:
                        unreadable += 1
                        continue
                    h = dhash(img)
                    # near-copy of ANY kept image (any class): drop it, so
                    # no near-copy can straddle train and test
                    if any(hamming(h, k) <= 4 for k in kept_hashes):
                        dropped_near += 1
                        continue
                    kept_hashes.append(h)
                    img.thumbnail((MAX_SIDE, MAX_SIDE))
                    per_class[label].append((f, img))

    counts = {}
    for label, items in per_class.items():
        random.shuffle(items)
        n = len(items)
        n_train = round(n * SPLITS["train"])
        n_val = round(n * SPLITS["val"])
        parts = {
            "train": items[:n_train],
            "val": items[n_train : n_train + n_val],
            "test": items[n_train + n_val :],
        }
        counts[label] = {s: len(v) for s, v in parts.items()}
        for split, part in parts.items():
            d = OUT / split / label
            d.mkdir(parents=True, exist_ok=True)
            for i, (_, img) in enumerate(part):
                img.save(d / f"{i:03d}.jpg", quality=92)

    labels = list(CLASSES)
    (OUT / "classes.json").write_text(json.dumps(labels, indent=2))
    (ROOT / "results").mkdir(exist_ok=True)
    summary = {
        "dropped_exact_copies": dropped_exact,
        "dropped_near_copies": dropped_near,
        "unreadable": unreadable,
        "per_class": counts,
        "totals": {s: sum(c[s] for c in counts.values()) for s in SPLITS},
    }
    (ROOT / "results/dataset_summary.json").write_text(json.dumps(summary, indent=2))
    print(json.dumps(summary, indent=2))


if __name__ == "__main__":
    main()
