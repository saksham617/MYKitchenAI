# FoodSeg103 data report (Phase 2)

All numbers come from `research/explore_foodseg.py` (re-run it to reproduce them). Raw numbers are in `research/data/stats.json` and `stats_extra.json`. Charts are in `research/figures/`.

## 1. Where the data came from

| Item | Finding |
|---|---|
| Source used | Hugging Face copy `EduardoPacheco/FoodSeg103` (public, not gated, Apache-2.0, no login or form needed) |
| Official source | The project page says to contact the authors, and the original repo uses a zip with a password. We did not need it. |
| Size on disk | about 1.25 GB (4 parquet files), stored in `research/data/foodseg103_hf/` (git-ignored) |
| Split | **4,983 train / 2,135 test = 7,118 images.** This exactly matches the paper's numbers (4,983 and 2,135, a random 7:3 split). The HF card calls the test split "validation". |
| Classes | **103 ingredient classes (ids 1-103) plus background (id 0).** Class 103 is "other ingredients". All 103 appear in both train and test. |
| Mask check | For all 7,118 images, the dataset's own `classes_on_image` list matches the classes I counted in the mask pixels. |

**What I could not confirm:** that the specific images in this copy's train/test split are the same files as the official split. The counts match exactly, which is strong evidence but not proof. We cannot compare directly with the paper's 45.1 mIoU unless the split is the same. I have flagged this in section 8.

## 2. Presence labels (the multi-label targets for T1)

**Rule:** an ingredient counts as present in an image if at least one pixel of the mask has that class. (Background is not a label.)

Files, each with one row per image and one 0/1 column per ingredient (103 columns):
- `research/data/presence_train.csv` (4,983 rows)
- `research/data/presence_test.csv` (2,135 rows)
- `research/data/pixels_{train,test}.npy`: the pixel count per class per image, which we need later for ingredient area shares (T3).

## 3. How many ingredients does one image have?

![ingredients per image](figures/03_ingredients_per_image.png)

- Mean **3.68** (train) and 3.61 (test); median 3; range 1 to 11. Only 6 train images have just one ingredient.
- So a typical photo has a few ingredients (not 20), but never one. This is why it is a real multi-label problem.
- A model that predicts "nothing" for every ingredient on every image is right **96.5%** of the time (the average fraction of 1s is about 3.5%). So **plain accuracy is useless here**, and we use mAP and F1 as the plan says.
- The no-skill baseline for mAP is about **3.5%** (an uninformed scorer's AP equals how common the class is). Anything we report must be compared with this.

## 4. Class frequencies (the imbalance)

![class frequency](figures/01_class_frequency.png)
![top and bottom classes](figures/02_top_bottom_classes.png)

- The most common ingredient is bread, in **991 of 4,983** train images (20%). The next ones are carrot 881, chicken/duck 848, sauce 818, tomato 790, potato 785.
- The rarest: **kelp has 1 train image**, bamboo shoots 3, egg tart 3, pudding 4, hamburg 5, enoki mushroom 6.
- Median class: 80 images. 45 classes have at least 100 images, 42 have fewer than 50, **20 have fewer than 20, and 11 have fewer than 10.**
- The test set has the same shape (correlation of class counts between train and test: 0.995), so it has the same long tail. 90 test images contain at least one class that has fewer than 20 train images.
- **Head / middle / tail groups for experiment 6:** I cut the 103 classes by rank into 34 head (at least 157 train images), 35 middle, and 34 tail (at most 38 train images). The lists are in `stats.json` under `head_tail_cut`. We can change the cut, but we must state it in the report.
- Why this matters: the many tiny classes are what ASL (asymmetric loss) and per-class thresholds are supposed to help. Expect low scores on tail classes, because a class with 3 images has almost nothing to learn from.

**Classes that are not really single ingredients.** "sauce" (818 images), "soup" (67), "salad" (12), "other ingredients" (155) and some dish names (pizza, hamburg, pie, wonton dumplings) are in the label list. They are broader than ingredients. We keep them because the benchmark does, but we should say so in the error analysis.

## 5. Which ingredients appear together?

![co-occurrence](figures/04_cooccurrence.png)

Most frequent pairs in train images: potato+carrot (286), steak+potato (255), chicken/duck+broccoli (242), bread+tomato (235), carrot+broccoli (235), tomato+lettuce (232). The strongest links (relative to how common each ingredient is) are:

| Pair | Images together | Lift (how many times more often than chance) |
|---|---|---|
| tomato + lettuce | 232 | 3.6 |
| fish + lemon | 100 | 4.6 |
| cake + strawberry | 101 | 3.9 |
| ice cream + strawberry | 144 | 2.9 |
| chicken/duck + rice | 201 | 2.5 |

Why this matters: the pattern is mostly Western plates (steak with potato and broccoli, cake with strawberry). Models can partly guess a hidden ingredient from the company it keeps, which is a shortcut that may not carry over to Indian food. This is useful to say in the domain-shift discussion.

## 6. How much space does an ingredient take? (matters for T2 and the salad idea)

![pixel share](figures/07_pixel_share.png)

- About **53% of all pixels are background** (plate, table).
- Ingredients that are usually small when present (median share of the food pixels): garlic 6.0%, spring onion 6.1%, olives 7.6%, dried cranberries 7.7%, peanut 9.0%, onion 9.8%, cilantro/mint 9.9%. These are the ones segmentation will find hardest, and onion and garlic are exactly the ones our Jain diet rule cares about.
- Largest total pixel share overall: chicken/duck 10.5%, bread 7.1%, potato 5.4%, pork 5.1%, steak 4.7%, rice 4.3%.
- Image sizes vary a lot: from 113x122 to 5616x5312 pixels. We must resize and cache them before training or loading will dominate the training time.

## 7. Sample masks

![sample masks](figures/06_sample_masks.png)

The masks are rough polygons, not exact edges. In the last example the mask called "ice cream" actually covers a white yogurt-style sauce on the plate. This is label noise that will cap how well any model can score, so keep it in mind when reading the error analysis.

## 8. Things to know before Phase 3 (honest limitations)

1. **Western bias, and the gaps for Indian food.** From the class list (my own reading, not computed): FoodSeg103 has rice, tomato, onion, garlic, ginger, potato, carrot, cauliflower, eggplant, okra, cabbage, cucumber, lemon, egg, tofu, fish, shrimp and cilantro/mint. It has **no lentils/dal, paneer, curd, ghee, roti/chapati, spinach, green chilli or coconut**, and no spice classes. Our Indian test photos will contain ingredients the model has never been trained to name. For the domain-shift test we should score only the classes that exist in both, and report which Indian ingredients are missing. This is an honest finding.
2. **The "salad" class has just 12 train images.** The plan's salad demo cannot rely on that class. It has to work from the individual ingredients (lettuce, tomato, cucumber, and so on).
3. **The split is random by image, not stratified.** Rare classes appear only 1-10 times in the test set (for example egg tart 1, pudding 1, hamburg 1), so their per-class AP is very noisy. Report per-class numbers for rare classes with that warning, and prefer group averages (head/middle/tail).
4. **Do not tune on the test set.** The dataset has only train and test. For validation (threshold tuning, early stopping) we must carve a validation set out of train (for example 15% = about 750 images), keeping the test set untouched until the end. The report must say how we did it. I haven't made this split yet, since you may want to choose the rule.
5. **Same-split check is open** (section 1): we match the paper's counts, not necessarily its files.
6. **Disk space:** this Mac has only about 24 GB free (95% full). The dataset is 1.25 GB, and cached resized images for training will add roughly 1.5-3 GB. That is fine, but leave room for model checkpoints.

## 9. Files produced

| File | What it is |
|---|---|
| `research/explore_foodseg.py` | the script that makes everything here |
| `research/bench_m3.py` | speed test used for the time estimates below |
| `research/data/presence_{train,test}.csv` | multi-label targets |
| `research/data/pixels_{train,test}.npy` | per-image pixel counts per class |
| `research/data/stats.json`, `stats_extra.json` | numbers quoted above |
| `research/figures/01-07_*.png` | charts |

---

# Phase 3 and 4: expected training time on your M3

**Your machine:** Apple M3, 8 CPU cores, 16 GB memory (the GPU is used through PyTorch's MPS backend).

**How I measured:** I timed real training steps (forward, backward and optimizer) on random images of the right size, with each model using the M3 GPU. This measures the model's speed only. It does **not** include loading and decoding photos, which is why I recommend resizing all images once and caching them first.

| Model (T1, 224x224, batch 32) | Measured speed | One epoch (4,983 imgs) | 20 epochs |
|---|---|---|---|
| EfficientNet-B0 | 75 img/s | about 1.1 min | **about 22 min** |
| ViT-S/16 | 49 img/s | about 1.7 min | **about 34 min** |
| ResNet-50 | 45 img/s | about 1.9 min | **about 37 min** |
| ConvNeXt-T (optional extra) | 24 img/s | about 3.5 min | about 70 min |

Add roughly 10-15% for evaluating on the validation set every epoch. These models start from ImageNet-pretrained weights, so 15-20 epochs is a normal budget.

**T1 total on the M3 (estimate):**
- The three backbones: about **1.5-2 hours** in total.
- Loss ablation (BCE, Focal, ASL) on one chosen backbone, probably EfficientNet-B0: two more runs, about **45-50 min**.
- Threshold tuning and the CLIP zero-shot baseline need no training, only inference (minutes). CLIP inference on 2,135 test images is a few minutes, but CLIP is not installed yet and would need a library (`open_clip` or `transformers`), which I'll ask about before installing.
- So **T1 is about 3 hours of compute in total on the M3**, which is practical. Running each of them with 3 random seeds (better science, but not required) would triple that to about 9 hours, which we should consider doing on Colab.

| Model (T2 segmentation) | Measured speed | One epoch (4,983 imgs) | 30 epochs |
|---|---|---|---|
| DeepLabV3-ResNet50 at 512x512, batch 4 | 1.4 img/s | about **59 min** | about **30 hours** |
| DeepLabV3-ResNet50 at 384x384, batch 8 | 2.5 img/s | about 33 min | about 17 hours |
| SegFormer-B0 | not measured (library not installed) | my guess: 5-10x faster than DeepLabV3 | my guess: a few hours |

**Recommendation for T2: use Google Colab.** DeepLabV3 at 17-30 hours on your laptop is not realistic (and would heat and drain it). On a free Colab GPU (usually a T4) I expect it to be several times faster, though I have **not measured Colab**, so treat "a few hours per model" as a guess. Free Colab sessions also disconnect, so we would save a checkpoint every epoch. SegFormer-B0 is small enough that it might be feasible on the M3 at a lower resolution, and I can benchmark it once we are cleared to install the `transformers` library.

**Decision for you before Phase 3:** run T1 on your M3 (about 3 hours total, all fine), and plan T2 for Colab. I won't install anything or start training until you say go.


**Note (2026-12-12):** the Hugging Face copy matches the paper's counts (4,983 train / 2,135 test, 103 classes) but may not be byte-identical to the official FoodSeg103 files; we could not compare checksums with the authors' release.
