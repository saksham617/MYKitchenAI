"""Time one training step of each candidate model on this Mac's GPU (MPS) with fake data.
Used only to estimate Phase 3/4 training time. Run: ml/.venv/bin/python research/bench_m3.py"""
import time, torch, torch.nn as nn, torchvision
from torchvision.models import resnet50, efficientnet_b0, convnext_tiny
from torchvision.models.vision_transformer import VisionTransformer
from torchvision.models.segmentation import deeplabv3_resnet50

dev = torch.device("mps")

def bench(name, model, shape, bs, steps=8, seg=False):
    model = model.to(dev).train()
    opt = torch.optim.AdamW(model.parameters(), 1e-4)
    x = torch.randn(bs, *shape, device=dev)
    try:
        for i in range(steps + 3):
            if i == 3:
                torch.mps.synchronize(); t = time.time()
            out = model(x)
            out = out["out"] if seg else out
            loss = out.float().mean()
            opt.zero_grad(); loss.backward(); opt.step()
        torch.mps.synchronize()
        dt = (time.time() - t) / steps
        print(f"{name:28s} batch {bs:3d}  {dt:6.3f} s/step  {bs/dt:7.1f} img/s", flush=True)
    except Exception as e:
        print(f"{name:28s} FAILED: {str(e)[:100]}", flush=True)
    del model, opt, x; torch.mps.empty_cache()

vit_s = VisionTransformer(image_size=224, patch_size=16, num_layers=12, num_heads=6, hidden_dim=384, mlp_dim=1536, num_classes=103)
bench("ResNet-50 224", resnet50(num_classes=103), (3, 224, 224), 32)
bench("EfficientNet-B0 224", efficientnet_b0(num_classes=103), (3, 224, 224), 32)
bench("ConvNeXt-T 224", convnext_tiny(num_classes=103), (3, 224, 224), 32)
bench("ViT-S/16 224", vit_s, (3, 224, 224), 32)
bench("DeepLabV3-R50 512 (bs 4)", deeplabv3_resnet50(num_classes=104, weights=None, weights_backbone=None, aux_loss=False), (3, 512, 512), 4, seg=True)
bench("DeepLabV3-R50 384 (bs 8)", deeplabv3_resnet50(num_classes=104, weights=None, weights_backbone=None, aux_loss=False), (3, 384, 384), 8, seg=True)
