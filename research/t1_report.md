# T1 report: multi-label ingredient recognition on FoodSeg103

Authors: Saksham Malik (1RV24IS104), Nathan John Jibi (1RV24IS079). Branch `aiml-research`. All numbers come from `research/t1_analyze.py` and `research/data/t1_results.json`.

## 1. Plain-language summary
- **Task:** given a dish photo, say which of 103 ingredients are in it (a photo can contain many at once).
- **Best model:** ViT-S/16 (a small transformer) trained with ordinary binary cross-entropy reaches **50.1 test mAP** (average precision over ingredients; random guessing gives 3.5). Next are ResNet-50 (42.1) and EfficientNet-B0 (38.5).
- **Fancy losses did not help here.** ASL and Focal loss, designed for rare labels, were not better than plain BCE on EfficientNet-B0 (Focal tied it on test, 38.5; ASL was lower, 36.1).
- **CLIP with no training** (just the ingredient names) gets 36.2 mAP, about as good as a trained EfficientNet-B0, but needs a tuned threshold.
- **Rare ingredients are much harder:** the ViT scores 70.5 on the 34 most frequent ingredients and 28.3 on the 34 rarest.
- **Safety:** at the normal 0.5 threshold the model misses most onion (105 of 158 test photos), garlic (18 of 20), spring onion (52 of 57) and 470 of 1,183 photos that contain any meat or seafood. A threshold chosen on validation data to keep 90% recall cuts the "any meat" misses to 8 of 1,183, at the price of many false alarms. For onion/garlic, 30 of 229 photos are still missed. The model cannot guarantee that a dish is onion-free.

## 2. Setup
- **Data:** FoodSeg103 from the public Hugging Face copy `EduardoPacheco/FoodSeg103`: 4,983 train / 2,135 test images, 103 ingredient classes. The copy matches the paper's counts, **but it may not be byte-identical to the official files** (we could not compare checksums with the authors' release). A class counts as present if at least one mask pixel has it (background excluded). About 3.5% of image-class pairs are positive, so accuracy is meaningless (always saying "absent" is 96.5% accurate); we report mAP and F1.
- **Validation split:** 15% of train (4,240 train / 743 validation), made with iterative stratification for multi-label data (seed 42). Three rare classes have no validation example, so they use the global threshold. **Best epoch, best loss and thresholds were chosen on validation only. The test set was predicted once per model.**
- **Images:** squashed to 224x224 (not cropped, so edge ingredients are kept). Augmentation: horizontal flip and a random resized crop (scale 0.65-1).
- **Models:** EfficientNet-B0, ResNet-50 (ImageNet-pretrained), ViT-S/16 (ImageNet-21k pretrained, fine-tuned on 1k). AdamW, weight decay 0.01, 15 epochs, batch 32, 1 warm-up epoch then cosine decay. Learning rates fixed in advance (5e-4, 3e-4, 1e-4); **no hyperparameter search**. Final-layer bias starts at the base rate so no loss has a head start.
- **Losses:** BCE; Focal (gamma 2, no alpha); ASL (gamma+ 1, gamma- 4, clip 0.05). The loss comparison ran on EfficientNet-B0 only; ResNet-50 and ViT used the loss with the best validation mAP (BCE).
- **Single seed (42).** Gaps of 1-2 mAP points between models could change with another seed; the ViT vs EfficientNet gap (11.6 points) is much larger.

## 3. Main results (test set, %)
| Model | val mAP | **test mAP** | head | middle | tail | micro-F1 @0.5 | macro-F1 @0.5 |
|---|---|---|---|---|---|---|---|
| EffNet-B0 + BCE | 42.5 | **38.5** | 61.4 | 37.2 | 16.8 | 58.0 | 33.0 |
| EffNet-B0 + Focal | 40.2 | **38.5** | 58.3 | 36.8 | 20.5 | 54.8 | 31.7 |
| EffNet-B0 + ASL | 38.4 | **36.1** | 57.9 | 34.2 | 16.4 | 52.5 | 33.6 |
| ResNet-50 + BCE | 45.2 | **42.1** | 63.5 | 41.0 | 21.9 | 59.5 | 36.5 |
| ViT-S/16 + BCE | 54.3 | **50.1** | 70.5 | 51.3 | 28.3 | 65.4 | 39.7 |
| CLIP ViT-B/32 zero-shot | 37.8 | **36.2** | 47.1 | 33.3 | 28.4 | 8.1 | 11.6 |

Charts: `figures/t1_01_training_curves.png`, `t1_02_test_map.png`, `t1_03_head_vs_tail.png`, `t1_04_ap_vs_frequency.png`, `t1_05_pr_curves.png`.

**Loss ablation (EfficientNet-B0):** BCE 38.5, Focal 38.5, ASL 36.1 test mAP. On validation BCE was best (42.5 vs 40.2 vs 38.4), so BCE was chosen without looking at test. Focal helps the tail a little (20.5 vs 16.8) but hurts head classes. We did not tune gamma or alpha, so this does not show these losses are bad in general.

**Backbones (all BCE):** EfficientNet-B0 38.5 < ResNet-50 42.1 < ViT-S/16 50.1. The ViT also had the strongest pretraining (ImageNet-21k), so part of the gain is pretraining, not only architecture.

**Head vs tail:** ingredients are split by training frequency into 34 head (at least 157 train images), 35 middle and 34 tail (at most 38). Rare ingredients score far lower for every model.

## 4. Threshold tuning (tuned on validation, evaluated on test)
| Model | threshold | micro-F1 | macro-F1 |
|---|---|---|---|
| EffNet-B0 + BCE | 0.5 (default) | 58.0 | 33.0 |
| | one global (0.38, tuned on val) | 58.7 | 35.1 |
| | per-class (tuned on val; 74 classes changed) | 54.2 | 35.8 |
| EffNet-B0 + Focal | 0.5 (default) | 54.8 | 31.7 |
| | one global (0.43, tuned on val) | 56.1 | 34.7 |
| | per-class (tuned on val; 78 classes changed) | 46.3 | 33.7 |
| EffNet-B0 + ASL | 0.5 (default) | 52.5 | 33.6 |
| | one global (0.60, tuned on val) | 56.3 | 32.4 |
| | per-class (tuned on val; 77 classes changed) | 46.5 | 32.9 |
| ResNet-50 + BCE | 0.5 (default) | 59.5 | 36.5 |
| | one global (0.34, tuned on val) | 60.3 | 38.6 |
| | per-class (tuned on val; 75 classes changed) | 58.8 | 38.6 |
| ViT-S/16 + BCE | 0.5 (default) | 65.4 | 39.7 |
| | one global (0.27, tuned on val) | 67.0 | 44.7 |
| | per-class (tuned on val; 76 classes changed) | 64.4 | 44.4 |
| CLIP ViT-B/32 zero-shot | 0.5 (default) | 8.1 | 11.6 |
| | one global (0.05, tuned on val) | 36.4 | 28.7 |
| | per-class (tuned on val; 77 classes changed) | 40.3 | 31.4 |

One global threshold tuned on validation helps every trained model except ASL's macro-F1 (e.g. ViT macro-F1 39.7 to 44.7). Per-class thresholds did not beat the single global one: with only a handful of validation positives per rare class they overfit. Chart: `t1_06_thresholds.png`.

## 5. CLIP zero-shot baseline
OpenCLIP ViT-B/32 (OpenAI weights), prompt "a photo of food containing {ingredient}.", no training. Test mAP 36.2 (softmax scores) or 27.7 (raw similarity). F1 at 0.5 is meaningless (8.1) because a softmax over 103 names gives small probabilities; with a validation-tuned global threshold micro-F1 is 36.4. It is as good as the ViT on the tail (28.4) but much worse on frequent ingredients (47.1 vs 70.5 head).

## 6. Safety-critical analysis (vegetarian / Jain / onion-garlic-free / egg-free users)
A **false negative** means the model says an ingredient is absent when it is present. For a vegetarian, Jain or allergic user that is the dangerous error: the app would call an unsafe dish safe. A false positive only wastes a safe dish. So recall and precision are reported separately. Model: ViT-S/16 + BCE (best on validation). "Recall-first" threshold = the largest threshold that keeps at least 90% recall on the **validation** set for that class (classes with fewer than 3 validation positives use 0.10).

| Ingredient | group | test images with it | AP | recall @0.5 | precision @0.5 | **missed @0.5** | recall (tuned) | precision (tuned) | recall (recall-first) | precision (recall-first) | missed (recall-first) |
|---|---|---|---|---|---|---|---|---|---|---|---|
| onion | onion | 158 | 46.9 | 34% | 60% | **105** | 35% | 57% | 78% | 24% | 35 |
| garlic | garlic | 20 | 22.1 | 10% | 33% | **18** | 30% | 30% | 75% | 8% | 5 |
| spring onion | spring onion | 57 | 27.8 | 9% | 33% | **52** | 44% | 28% | 86% | 12% | 8 |
| egg | egg | 69 | 64.0 | 46% | 82% | **37** | 54% | 62% | 87% | 19% | 9 |
| steak | meat | 337 | 69.0 | 64% | 68% | **120** | 68% | 65% | 92% | 36% | 28 |
| pork | meat | 195 | 26.7 | 12% | 35% | **171** | 51% | 27% | 85% | 18% | 30 |
| chicken duck | meat | 394 | 62.9 | 48% | 66% | **204** | 59% | 58% | 87% | 39% | 51 |
| sausage | meat | 53 | 39.4 | 23% | 50% | **41** | 38% | 43% | 83% | 12% | 9 |
| fried meat | meat | 84 | 24.0 | 7% | 75% | **78** | 40% | 17% | 76% | 11% | 20 |
| lamb | meat | 28 | 20.0 | 7% | 25% | **26** | 36% | 16% | 89% | 7% | 3 |
| hamburg | meat | 1 | 0.2 | 0% | 0% | **1** | 0% | 0% | 0% | 0% | 1 |
| crab | seafood | 6 | 50.3 | 33% | 100% | **4** | 33% | 100% | 33% | 33% | 4 |
| fish | seafood | 95 | 50.2 | 29% | 61% | **67** | 59% | 41% | 89% | 13% | 10 |
| shellfish | seafood | 13 | 89.7 | 77% | 100% | **3** | 92% | 39% | 92% | 39% | 1 |
| shrimp | seafood | 45 | 75.6 | 49% | 96% | **23** | 58% | 96% | 82% | 33% | 8 |

Photo-level check ("does the photo contain ANY ingredient of this kind?"):

| Diet check (photo-level) | photos that truly have it | recall @0.5 | precision @0.5 | **unsafe photos missed @0.5** | recall (recall-first) | precision (recall-first) | missed (recall-first) | false alarms (recall-first) |
|---|---|---|---|---|---|---|---|---|
| any meat or seafood (not vegetarian) | 1183 | 60% | 94% | **470** | 99% | 68% | 8 | 550 |
| onion or garlic (not Jain / onion-garlic-free) | 229 | 28% | 62% | **165** | 87% | 25% | 30 | 593 |
| egg (not vegan / eggless) | 69 | 46% | 82% | **37** | 87% | 19% | 9 | 263 |

Reading the tables:
- **At the default 0.5 threshold the model is not safe.** It misses 105 of 158 onion photos, 18 of 20 garlic photos and 470 of 1,183 photos with meat or seafood.
- **A recall-first threshold fixes meat, not onion/garlic.** Missed meat photos fall to 8 of 1,183, but 550 meat-free photos are flagged (precision 68%). Onion/garlic still has 30 misses of 229.
- **Why onion and garlic are hard:** they are small, chopped, often hidden in a sauce or curry, and rare in the data (garlic 20 test photos). The photo may not show them at all, which is a limit of image-only analysis, not only of our model.
- **Ambiguous classes** (sauce, soup, wonton dumplings, buns, cake) can hide meat, egg or onion. The Phase 6 diet checker returns "CHECK", not "safe", for these.
- **Mapping caveat:** FoodSeg103 has no "beef" class, so *steak* and *hamburg* are treated as beef and *sausage* as pork. These are assumptions, flagged in `diet_rules.py`.
- Chart: `t1_07_safety_tradeoff.png`. A green "no problem found" is never a guarantee.

## 7. Limitations
- Single seed, no hyperparameter search, one resolution (224).
- Rare classes have few validation positives, so their thresholds and AP are noisy.
- FoodSeg103 has few Indian dishes. **We did not measure Indian-food domain shift** (Phase 5 postponed as future work).
- The Hugging Face copy may not be byte-identical to the official release.
- Presence labels come from segmentation masks; a class counts even if only a few pixels are labelled.

## 8. Cost
Apple M3 (MPS): about 34-35 min per EfficientNet-B0 or ViT-S/16 run (15 epochs); ResNet-50 about 3.4 min per epoch. Some logged run times are inflated because the Mac slept. Disk: image cache 1.0 GB, checkpoints 241 MB, predictions 8 MB, venv 1.5 GB.

## 9. Files
`prep_cache.py`, `t1_common.py`, `train_t1.py`, `run_queue.py`, `t1_clip.py`, `t1_analyze.py`; results `data/t1_results.json`, `data/t1_safety.json`, `data/t1_tables.md`; charts `figures/t1_*.png`.
