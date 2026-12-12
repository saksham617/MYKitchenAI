# MyKitchen AIML: Research Plan (academic version)

**Team:** Saksham Malik (1RV24IS104), Nathan John Jibi (1RV24IS079)
**Branch:** `aiml-research`

## 1. Why we are changing direction

Our teacher's feedback on the first demo:
- Login, households and the database are *software / DBMS* work, not AIML.
- Classifying a photo that contains one whole tomato is too easy and not a real research problem.
- We should read more research papers and build a proper ML study.

## 2. New research question

> **Given a photo of a prepared dish (for example a salad or a plate of food), which ingredients does it contain, where are they in the image, and is the dish safe for a given diet?**

This is a real, open research problem. A single dish has many ingredients that are cut, mixed, cooked and partly hidden, so it is much harder than naming one whole vegetable.

**Proposed title:** *Ingredient-Level Understanding of Dish Images: Multi-Label Recognition and Semantic Segmentation for Diet-Aware Food Analysis*

## 3. The three ML tasks

| # | Task | Input → Output | Models to compare | Metrics |
|---|------|----------------|-------------------|---------|
| T1 | **Multi-label ingredient recognition** | dish photo → set of ingredients present | ResNet-50, EfficientNet-B0, ViT-S/16 (or ConvNeXt-T); losses: BCE vs Focal vs Asymmetric Loss; baseline: CLIP zero-shot | mAP, micro/macro F1, per-class AP, head vs tail classes |
| T2 | **Ingredient semantic segmentation** | dish photo → a mask that colours each ingredient's pixels | DeepLabV3 (ResNet-50) vs SegFormer (B0/B2) | mIoU, mean accuracy, per-class IoU |
| T3 | **Diet-aware analysis** (AI application) | predicted ingredients + area share → diet check + ingredient info | Rules from MyKitchen's ingredient facts (Jain, vegan, onion-garlic, egg); Grad-CAM explanations | Rule-check accuracy vs ground-truth labels; qualitative examples |

**Salad use case:** segmentation gives each ingredient's share of the plate, for example 40% lettuce, 25% tomato, 15% cucumber. We then show each ingredient's nutrition from IFCT/USDA tables and flag diet problems, for example "contains onion: not Jain-friendly".

## 4. Dataset

**Main: FoodSeg103** (Wu et al., ACM MM 2021). It has 7,118 food images, mostly Western, with pixel masks for 103 ingredient classes. The same masks give us:
- per-pixel labels for T2;
- ingredient presence labels for T1, because any class that appears in the mask is present.

So one dataset supports both tasks and the comparison is fair.

**Our own Indian test set (FUTURE WORK: skipped for now, 2026-12-12; the report must say domain shift on Indian food is NOT measured):** about 80-150 photos we take ourselves (salads, sabzi, dal, thali), labelled with ingredient presence. We use it only for testing, to measure **domain shift**: how much accuracy drops from Western training photos to Indian food. This is an honest research finding and is easy to explain in the viva.

**Optional:** Nutrition5k (Thames et al., CVPR 2021), for nutrition estimation, but only if time allows. It is large.

## 5. Experiments (what goes in the results chapter)

1. **Backbone comparison** (T1): CNN vs Transformer, same training budget.
2. **Loss ablation** (T1): BCE vs Focal vs ASL. Multi-label data is very imbalanced (many negatives), which ASL was designed for.
3. **Threshold tuning**: one global threshold of 0.5 vs per-class thresholds tuned on validation data.
4. **Foundation-model baseline**: CLIP zero-shot ("a photo of food containing tomato"), with no training, against our trained models.
5. **Segmentation comparison** (T2): DeepLabV3 vs SegFormer. Compare our mIoU with the numbers reported in the FoodSeg103 paper.
6. **Head vs tail classes**: accuracy for frequent vs rare ingredients.
7. **Domain shift**: FoodSeg103 test set vs our Indian photos.
8. **Explainability**: Grad-CAM heatmaps per ingredient, compared with the true segmentation masks.
9. **Error analysis**: which ingredients get confused, and why (similar colour, hidden, cooked).

## 6. Verified research papers

Papers 1-10 were checked online (title, authors, venue). Papers 11-20 are standard, widely cited method papers. Read the abstract and method section of each.

### Core food-ingredient papers
1. **X. Wu, X. Fu, Y. Liu, E.-P. Lim, S. C. H. Hoi, Q. Sun**, "A Large-Scale Benchmark for Food Image Segmentation," *ACM Multimedia*, 2021. arXiv:2105.05409. *(FoodSeg103, 103 ingredient classes; our main dataset.)*
2. **J. Chen, C.-W. Ngo**, "Deep-based Ingredient Recognition for Cooking Recipe Retrieval," *ACM Multimedia*, 2016, pp. 32-41. *(VIREO Food-172: 110,241 images, 353 ingredients; ingredient recognition is harder than dish recognition.)*
3. **M. Bolaños, A. Ferrà, P. Radeva**, "Food Ingredients Recognition through Multi-label Learning," 2017. arXiv:1707.08816. *(Ingredients101; ingredient recognition as multi-label learning with a pretrained CNN.)*
4. **A. Salvador, M. Drozdzal, X. Giró-i-Nieto, A. Romero**, "Inverse Cooking: Recipe Generation from Food Images," *CVPR*, 2019, pp. 10445-10454. *(Predicts the ingredient set from an image as a first step.)*
5. **Q. Thames et al.**, "Nutrition5k: Towards Automatic Nutritional Understanding of Generic Food," *CVPR*, 2021, pp. 8899-8907. *(About 5k dishes with ingredient weights and nutrition.)*
6. **L. Bossard, M. Guillaumin, L. Van Gool**, "Food-101: Mining Discriminative Components with Random Forests," *ECCV*, 2014. *(Classic food recognition benchmark.)*
7. **W. Min, S. Jiang, L. Liu, Y. Rui, R. Jain**, "A Survey on Food Computing," *ACM Computing Surveys*, 2019. arXiv:1808.07202. *(Overview of the whole field; good for the literature chapter.)*
8. **P. Pandey, A. Deepthi, B. Mandal, N. B. Puhan**, "FoodNet: Recognizing Foods Using Ensemble of Deep Networks," *IEEE Signal Processing Letters*, 2017. arXiv:1709.09429. *(Includes an Indian food image database.)*
9. **"Khana: A Comprehensive Indian Cuisine Dataset,"** arXiv:2509.06006, 2025. *(Recent Indian food benchmark, 80 classes; check its related-work table for more Indian datasets.)*
10. **R. Ismail, Z. Yuan**, "Food Ingredients Recognition through Multi-label Learning," arXiv:2210.14147, 2022 (arXiv preprint, no venue). *(Multi-label ingredient detection on Nutrition5k with several modern networks; a close comparison for T1.)*

### Methods papers (models, losses, explanations)
11. **K. He et al.**, "Deep Residual Learning for Image Recognition," *CVPR*, 2016. *(ResNet.)*
12. **M. Tan, Q. Le**, "EfficientNet: Rethinking Model Scaling for CNNs," *ICML*, 2019.
13. **A. Dosovitskiy et al.**, "An Image is Worth 16x16 Words: Transformers for Image Recognition at Scale," *ICLR*, 2021. *(ViT.)*
14. **T. Ridnik et al.**, "Asymmetric Loss for Multi-Label Classification," *ICCV*, 2021. *(ASL.)*
15. **T.-Y. Lin et al.**, "Focal Loss for Dense Object Detection," *ICCV*, 2017.
16. **L.-C. Chen et al.**, "Encoder-Decoder with Atrous Separable Convolution for Semantic Image Segmentation," *ECCV*, 2018. *(DeepLabV3+.)*
17. **E. Xie et al.**, "SegFormer: Simple and Efficient Design for Semantic Segmentation with Transformers," *NeurIPS*, 2021.
18. **A. Radford et al.**, "Learning Transferable Visual Models From Natural Language Supervision," *ICML*, 2021. *(CLIP.)*
19. **R. R. Selvaraju et al.**, "Grad-CAM: Visual Explanations from Deep Networks via Gradient-based Localization," *ICCV*, 2017.
20. **T. Longvah et al.**, *Indian Food Composition Tables*, NIN Hyderabad, 2017. *(Nutrition values for Indian ingredients.)*

**Rule for the report:** cite only papers we have actually opened. Before writing the final references, check each one's authors, venue and year against its arXiv or publisher page.

## 7. How it connects to MyKitchen (keep this small)

The app is no longer the focus. It only shows the model being used:
- "Scan a dish" → ingredient masks + list → per-ingredient info → diet check for each household member.
- All the marks come from Sections 3-5: tasks, experiments and analysis.

## 8. Plan of work

| Phase | Work | Output |
|-------|------|--------|
| 1 | Read papers 1-4, 7, 14, 17; write the literature notes | `research/literature.md` with notes per paper |
| 2 | Download FoodSeg103, explore it (class counts, co-occurrence), make presence labels | `research/data_report.md` + charts |
| 3 | T1 multi-label: baselines, 3 backbones, 3 losses, thresholds, CLIP | results table + PR curves |
| 4 | T2 segmentation: DeepLabV3 vs SegFormer | mIoU table + mask examples |
| 5 | **FUTURE WORK (skipped 2026-12-12, decided by Saksham):** Indian test set (collect + label) → domain shift | comparison table + error examples |
| 6 | Grad-CAM + diet rule check + salad demo | figures + small demo (notebook or Gradio, app optional) |
| 7 | New report and slides | report built around the experiments |

**Compute:** the Apple M3 GPU works for T1 and a small SegFormer. If segmentation training is too slow, use Google Colab's free GPU.
