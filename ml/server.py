"""The prediction server the app talks to (DEMO, runs on Saksham's Mac).

POST /predict  (multipart form, field "image")  ->  the top 3 ingredients:
    {"predictions": [{"ingredient": "Tomato", "confidence": 0.94}, ...],
     "ms": 41}
GET  /health  ->  {"ok": true, "classes": 15}

The phone and the Mac must be on the same Wi-Fi / hotspot. At startup the
server prints the Mac's local IP and the exact EXPO_PUBLIC_ML_URL line for
mobile/.env (restart Expo after changing .env: the value is baked into the
app bundle when Expo starts).

Run:  ml/.venv/bin/python ml/server.py
"""

import base64
import binascii
import io
import socket
import time
from pathlib import Path

import torch
import uvicorn
from fastapi import FastAPI, File, HTTPException, UploadFile
from pydantic import BaseModel
from PIL import Image, ImageOps, UnidentifiedImageError
from torch import nn
from torchvision import models, transforms

ROOT = Path(__file__).resolve().parent
MODEL_PATH = ROOT / "models/mobilenetv2_veg.pt"
PORT = 8000
TOP_K = 3

# Same architecture as train.py; weights come from our trained file.
ckpt = torch.load(MODEL_PATH, map_location="cpu")
CLASSES: list[str] = ckpt["classes"]
model = models.mobilenet_v2(weights=None)
model.classifier = nn.Sequential(nn.Dropout(0.3), nn.Linear(model.last_channel, len(CLASSES)))
model.load_state_dict(ckpt["state_dict"])
model.eval()  # turns off dropout; single images run fast enough on the CPU

# Exactly the evaluation preprocessing used for the test set in train.py.
PREPROCESS = transforms.Compose([
    transforms.Resize(256),
    transforms.CenterCrop(224),
    transforms.ToTensor(),
    transforms.Normalize(ckpt["mean"], ckpt["std"]),
])

app = FastAPI(title="MyKitchen ingredient scanner (demo)")


def load_image(data: bytes) -> Image.Image:
    try:
        # exif_transpose: phone photos are often stored sideways with a
        # "rotate me" tag; apply it so the model sees the photo upright.
        return ImageOps.exif_transpose(Image.open(io.BytesIO(data))).convert("RGB")
    except (UnidentifiedImageError, OSError):
        raise HTTPException(400, "That file isn't an image we can read.")


def predict_image(img: Image.Image) -> list[dict]:
    with torch.no_grad():
        probs = torch.softmax(model(PREPROCESS(img).unsqueeze(0)), 1)[0]
    top = torch.topk(probs, TOP_K)
    return [{"ingredient": CLASSES[i], "confidence": round(float(p), 4)}
            for p, i in zip(top.values, top.indices)]


@app.get("/health")
def health():
    return {"ok": True, "classes": len(CLASSES)}


@app.post("/predict")
async def predict(image: UploadFile = File(...)):
    start = time.perf_counter()
    img = load_image(await image.read())
    preds = predict_image(img)
    ms = round((time.perf_counter() - start) * 1000)
    print(f"predict: {preds[0]['ingredient']} {preds[0]['confidence']:.0%} ({ms} ms)", flush=True)
    return {"predictions": preds, "ms": ms}


class B64Body(BaseModel):
    image_b64: str


@app.post("/predict_b64")
def predict_b64(body: B64Body):
    """Same as /predict, but the photo arrives as base64 in JSON (the app uses this)."""
    start = time.perf_counter()
    data = body.image_b64
    if "," in data[:100]:  # tolerate a "data:image/jpeg;base64," prefix
        data = data.split(",", 1)[1]
    try:
        raw = base64.b64decode(data, validate=False)
    except (binascii.Error, ValueError):
        raise HTTPException(400, "image_b64 isn't valid base64.")
    preds = predict_image(load_image(raw))
    ms = round((time.perf_counter() - start) * 1000)
    print(f"predict_b64: {preds[0]['ingredient']} {preds[0]['confidence']:.0%} ({ms} ms)", flush=True)
    return {"predictions": preds, "ms": ms}


def local_ip() -> str:
    """The Mac's address on the current Wi-Fi/hotspot. Connecting a UDP
    socket sends nothing; it just makes the OS pick the outgoing interface."""
    s = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
    try:
        s.connect(("8.8.8.8", 80))
        return s.getsockname()[0]
    except OSError:
        return "127.0.0.1"
    finally:
        s.close()


if __name__ == "__main__":
    ip = local_ip()
    print("\n" + "=" * 60)
    print(f"  MyKitchen scanner: {len(CLASSES)} classes loaded")
    print(f"  Mac's IP on this network: {ip}")
    print("  mobile/.env must contain:")
    print(f"    EXPO_PUBLIC_ML_URL=http://{ip}:{PORT}")
    print(f"  Phone check: open http://{ip}:{PORT}/health in Safari")
    print("=" * 60 + "\n", flush=True)
    uvicorn.run(app, host="0.0.0.0", port=PORT, log_level="warning")
