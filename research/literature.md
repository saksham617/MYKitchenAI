# Literature notes: papers 1-10

**Project:** Ingredient-Level Understanding of Dish Images (branch `aiml-research`)
**Status:** Phase 1. Checked on 2026-12-11.

## How each paper was verified

- **arXiv papers (1, 3, 4, 5, 7, 8, 9, 10):** title, authors and date come from the arXiv API record. I downloaded the PDF and took the numbers in "key result" from its tables or text.
- **Venue and pages:** these come from Crossref, the DOI registry. Crossref lists the publisher's own metadata. The exception is Khana (paper 9), which is not in Crossref.
- **Paper 2 (Chen & Ngo) and paper 6 (Bossard):** I confirmed the title, authors, venue, pages and year through Crossref only. I did **not** read the full text, because the publisher PDFs are behind paywalls. Their numbers are marked **UNVERIFIED**.
- **Rule for the report:** only cite a result you have opened and read yourselves. Anything marked UNVERIFIED must not go into the report as a fact until one of you has read the paper.

## Easy to get wrong in the viva

1. **Papers 3 and 10 have the same title.** Bolaños (2017) and Ismail (2022) are different papers by different authors. Always cite the author and year.
2. **Khana's 80 classes are dishes, not ingredients.** The abstract mentions segmentation, but I found no masks or results for it in the text. Do not say Khana has ingredient masks.
3. **FoodSeg103 is 7,118 images and 103 classes.** The 9,490 images and 154 classes in the arXiv abstract are the FoodSeg154 extension (it adds 2,372 Asian-food images).
4. **FoodSeg103 images are mostly Western.** That is why our Indian test set matters, and the paper itself ran a cross-domain test on its Asian subset.
5. **FoodNet's Indian database is dish classification (50 classes, 100 images each).** It is not ingredient recognition, so its accuracy numbers cannot be compared with ours.
6. **Do not quote any number from a paper we have not opened.** Papers 2 and 6 are marked UNVERIFIED for that reason.

## Corrections made to `AIML_Research_Plan.md` (done 2026-12-11)

The three wrong details below have been fixed in the plan itself. The other rows are things to watch.

| Paper | Plan says | Verified | Why it matters |
|---|---|---|---|
| 4 Inverse Cooking | pp. 10453-10462 | **pp. 10445-10454** (Crossref, DOI 10.1109/CVPR.2019.01070) | Wrong page range in the references |
| 5 Nutrition5k | pp. 8903-8911 | **pp. 8899-8907** (Crossref, DOI 10.1109/CVPR46437.2021.00879) | Wrong page range in the references |
| 10 | "N. Ismail, Y. Yuan" | **Rameez Ismail, Zhaorui Yuan** | Wrong author initial. This is an arXiv preprint, so it has no venue. |
| 3 and 10 | Both are titled "Food Ingredients Recognition through Multi-label Learning" | Both titles are correct. They are **two different papers by different authors** (2017 and 2022). | Cite them as Bolaños 2017 and Ismail 2022. They are easy to mix up in the viva. |
| 9 Khana | "80 classes" | 80 classes is correct. They are **dish classes**, not ingredients. The abstract says "classification, segmentation, and retrieval", but I found no mask or IoU results in the text (0 mentions of IoU, mask or SegFormer). | Do not say Khana has ingredient masks. For us it is a dish-level Indian dataset only. |
| 1 FoodSeg103 | "7,118 images, 103 classes" | Correct. The paper's own text confirms it. The arXiv abstract quotes a bigger number (9,490 images, 154 classes), but that is the **FoodSeg154 extension** (7,118 + 2,372 Asian-food images). | Use 7,118 and 103 for our dataset. |

---

## 1. FoodSeg103: A Large-Scale Benchmark for Food Image Segmentation
**Wu, Fu, Liu, Lim, Hoi, Sun. ACM Multimedia 2021, pp. 506-515. arXiv:2105.05409.**
- **Problem:** earlier food datasets only said what dish was in the photo. They had no pixel masks for each ingredient, so you could not locate ingredients.
- **Method:** the authors annotated 7,118 images with 103 ingredient classes (more than 40k masks). They also proposed ReLeM, a pre-training trick that feeds recipe text into the segmentation model. They tested three segmentation models: CCNet (dilated convolutions), Semantic-FPN, and SeTR (a ViT-based model).
- **Dataset:** images are taken from Recipe1M and are mostly Western food. A random 7:3 split gives 4,983 training and 2,135 test images. The FoodSeg154 extension adds 2,372 Asian-food images for out-of-domain tests.
- **Key result:** the best model, ViT-16/B with an MLA decoder, gets **45.1 mIoU**. Plain CCNet gets 35.0 mIoU. On Cityscapes the same models score much higher (CCNet 79.0 against 35.0 on FoodSeg103), so food ingredients are far harder than street objects. Models trained on FoodSeg103 lose a lot on Asian food. For example, CCNet gets 28.6 mIoU on the 62 overlapping classes before fine-tuning and 41.3 after.
- **How we use it:** this is our main dataset. The masks give us T2 directly, and "class appears in the mask" gives us T1 labels. Its 45.1 mIoU is the number we compare our SegFormer and DeepLabV3 results against. Its Asian-food experiment is a **precedent for our domain-shift test**.

## 2. Deep-based Ingredient Recognition for Cooking Recipe Retrieval
**J. Chen, C.-W. Ngo. ACM Multimedia 2016, pp. 32-41. DOI 10.1145/2964284.2964315.**
- **Problem:** recipe retrieval systems usually recognize the dish. Recognizing the ingredients directly is harder, because they are small, mixed and cooked.
- **Method:** a deep network (not fully read) predicts ingredients and uses them for recipe retrieval.
- **Dataset:** VIREO Food-172: **110,241 images, 172 dish categories, 353 ingredients, all labelled by hand**. Checked against the official dataset page text (see the note at the end of this file). It is only available by emailing the authors, not by direct download.
- **Key result:** UNVERIFIED (numbers inside the paper not read). The plan's note is that ingredient recognition is harder than dish recognition. I have not read the paper's numbers.
- **How we use it:** background for why ingredient-level recognition is a real research problem. Read the paper itself before citing any number.

## 3. Food Ingredients Recognition through Multi-label Learning
**M. Bolaños, A. Ferrà, P. Radeva. arXiv:1707.08816, 2017 (preprint, 8 pages).**
- **Problem:** build a food diary that tracks ingredients. A dish photo has many ingredients, so this is a multi-label problem.
- **Method:** a pretrained CNN (InceptionV3 or ResNet50) is adapted into a multi-label predictor. The paper also visualizes which neurons respond to which ingredients.
- **Dataset:** it releases two new datasets. Ingredients101 adds an ingredient list per dish type for the 101,000 Food-101 images. Recipes5k has 4,826 unique recipes with 3,213 ingredients (or 1,013 after simplifying).
- **Key result:** on the Ingredients101 test set, ResNet50 gets **F1 80.11** (precision 88.11, recall 73.45) and InceptionV3 gets F1 80.06. Random guessing gets F1 2.04. A model trained on more varied recipes generalizes better.
- **How we use it:** the earliest direct "ingredients as multi-label" baseline. Our T1 follows its idea (CNN backbone plus a sigmoid output per ingredient). Note that its labels come from the dish type, not from each photo.

## 4. Inverse Cooking: Recipe Generation from Food Images
**A. Salvador, M. Drozdzal, X. Giró-i-Nieto, A. Romero. CVPR 2019, pp. 10445-10454. arXiv:1812.06164.**
- **Problem:** given a food photo, produce the recipe. This needs the ingredient list first.
- **Method:** a transformer predicts the ingredient **set** (order does not matter, and it models how ingredients depend on each other). A second network then writes the instructions from the image plus the predicted ingredients.
- **Dataset:** Recipe1M. An average dish has 7.99 ± 3.21 ingredients.
- **Key result (validation):** plain feed-forward with BCE loss gets IoU 17.85 and F1 30.30. Their set-based transformer (TFset) gets **IoU 31.80 and F1 48.26**. So the choice of loss and decoder matters a lot.
- **How we use it:** it motivates our **loss ablation** (BCE against better losses), since BCE was the worst here. It also gives the IoU/F1 way of scoring a predicted ingredient set. We do not generate recipes.

## 5. Nutrition5k: Towards Automatic Nutritional Understanding of Generic Food
**Q. Thames, A. Karpur, W. Norris, F. Xia, L. Panait, T. Weyand, J. Sim. CVPR 2021, pp. 8899-8907. arXiv:2103.03375.**
- **Problem:** estimate calories and macronutrients from a photo of a real dish. Earlier datasets lacked the labels for this.
- **Method:** they collected dishes with video, depth images and weighed ingredients. They trained an InceptionV2-based regressor. They also tried adding depth.
- **Dataset:** about 5,000 unique dishes from more than 250 ingredients. It has per-ingredient weights and nutrition values. The dishes come from a cafeteria setting.
- **Key result:** a plain RGB model predicts calories with MAE **70.6 kcal (26.1%)**. Always predicting the mean gives 150.8 kcal (60.2%). With depth, MAE falls to 47.6 kcal (18.8%).
- **How we use it:** optional dataset for later. For now it supports our T3 idea (ingredient list plus amounts leads to nutrition) and our argument for why ingredient shares matter.

## 6. Food-101: Mining Discriminative Components with Random Forests
**L. Bossard, M. Guillaumin, L. Van Gool. ECCV 2014 (LNCS), pp. 446-461. DOI 10.1007/978-3-319-10599-4_29.**
- **Problem:** there was no large, realistic benchmark for recognizing food dishes.
- **Method:** the paper mines discriminative parts of each image with random forests. It is a pre-deep-learning method.
- **Dataset:** Food-101 has 101 dish classes with 1,000 images each, 101,000 in total (confirmed through the Bolaños paper's description).
- **Key result:** UNVERIFIED in its own text. A table in the FoodNet paper (8) lists this method as 50.76% top-1, which matches the commonly cited figure. Confirm against the original paper.
- **How we use it:** historical context in the literature chapter. It is the benchmark papers 3 and 8 use. We do not train on it.

## 7. A Survey on Food Computing
**W. Min, S. Jiang, L. Liu, Y. Rui, R. Jain. ACM Computing Surveys, vol. 52, 2019. arXiv:1808.07202.**
- **Problem:** food research is spread over many fields and had no single overview.
- **Method:** a literature survey. It covers perception, recognition, retrieval, recommendation and monitoring of food, plus open problems.
- **Dataset:** none. It is a review. (I read the abstract only. The survey is long, so read the recognition and ingredient sections before the viva.)
- **Key result:** it names food recognition, ingredient recognition and nutrition estimation as active areas with open challenges. I have not verified specific numbers from the body.
- **How we use it:** the main citation for the field overview and for placing our question inside food computing.

## 8. FoodNet: Recognizing Foods Using Ensemble of Deep Networks
**P. Pandey, A. Deepthi, B. Mandal, N. B. Puhan. IEEE Signal Processing Letters, vol. 24, no. 12, pp. 1758-1762, 2017. DOI 10.1109/LSP.2017.2758862. arXiv:1709.09429.**
- **Problem:** recognize dishes more accurately, including Indian food, which had no good database.
- **Method:** an ensemble. It fuses features from several fine-tuned CNNs (AlexNet, GoogLeNet, ResNet) into one network.
- **Dataset:** Food-101 and a new Indian food database with **50 classes of 100 images each (5,000 images)**, split 80/20 per class.
- **Key result:** the ensemble gets **72.12% top-1 on Food-101** (ResNet alone 67.59%). It gets **73.50% top-1 on the Indian database** (GoogLeNet 70.70%). In that table ResNet got only 43.90%, which shows small datasets behave unpredictably.
- **How we use it:** shows Indian food was studied only as whole-dish classification, never ingredients. This supports our gap. It is a hint about expected Indian accuracy, but we must not compare numbers directly, since the tasks differ.

## 9. Khana: A Comprehensive Indian Cuisine Dataset
**O. Prabhu. arXiv:2509.06006, 2025 (preprint, no journal or conference seen).**
- **Problem:** Indian cuisine has few good labelled image datasets.
- **Method:** a new dataset plus baseline evaluation of ResNet, EfficientNet, ViT and ConvNeXt.
- **Dataset:** about 131K images, 80 dish labels, 500x500 pixels, split 70/15/15. The labels are **dishes, not ingredients**.
- **Key result:** ConvNeXt-S is best with **86.72% top-1 and 97.58% top-5** accuracy. The abstract also lists segmentation and retrieval, but I found no segmentation numbers or masks in the text (see corrections above).
- **How we use it:** evidence that Indian food data exists only at dish level. Its Table 1 compares food datasets, so read that for related-work citations. Single author, preprint, so treat it with some caution.

## 10. Food Ingredients Recognition through Multi-label Learning
**R. Ismail, Z. Yuan. arXiv:2210.14147, 2022 (preprint).**
- **Problem:** recognize an arbitrary number of ingredients in a dish photo, for automated diet assessment.
- **Method:** an encoder plus decoder. Encoders are DenseNet, EfficientNet, MobileNet, Inception and Xception. Decoders are global average pooling (GAP) and an attention-based ML-Decoder.
- **Dataset:** Nutrition5K (about 5,000 dishes, over 250 ingredients).
- **Key result:** Xception with GAP is best at **78.4% mAP** (36.6 billion multiply-adds per image). MobileNetV2 reaches 74.5% mAP with only 2.4 billion. Larger EfficientNets did not help because they overfit. Attention decoding did not improve results.
- **How we use it:** the closest published comparison for T1. It uses mAP as the metric, as we do. It also shows that **bigger is not always better**, which supports comparing three backbones fairly.

---

## BibTeX

```bibtex
@inproceedings{wu2021foodseg,
  author    = {Wu, Xiongwei and Fu, Xin and Liu, Ying and Lim, Ee-Peng and Hoi, Steven C. H. and Sun, Qianru},
  title     = {A Large-Scale Benchmark for Food Image Segmentation},
  booktitle = {Proceedings of the 29th ACM International Conference on Multimedia},
  pages     = {506--515},
  year      = {2021},
  doi       = {10.1145/3474085.3475201},
  note      = {arXiv:2105.05409}
}

@inproceedings{chen2016ingredient,
  author    = {Chen, Jingjing and Ngo, Chong-Wah},
  title     = {Deep-based Ingredient Recognition for Cooking Recipe Retrieval},
  booktitle = {Proceedings of the 24th ACM International Conference on Multimedia},
  pages     = {32--41},
  year      = {2016},
  doi       = {10.1145/2964284.2964315}
}

@misc{bolanos2017ingredients,
  author        = {Bola{\~n}os, Marc and Ferr{\`a}, Aina and Radeva, Petia},
  title         = {Food Ingredients Recognition through Multi-label Learning},
  year          = {2017},
  eprint        = {1707.08816},
  archivePrefix = {arXiv}
}

@inproceedings{salvador2019inverse,
  author    = {Salvador, Amaia and Drozdzal, Michal and Gir{\'o}-i-Nieto, Xavier and Romero, Adriana},
  title     = {Inverse Cooking: Recipe Generation from Food Images},
  booktitle = {Proceedings of the IEEE/CVF Conference on Computer Vision and Pattern Recognition (CVPR)},
  pages     = {10445--10454},
  year      = {2019},
  doi       = {10.1109/CVPR.2019.01070},
  note      = {arXiv:1812.06164}
}

@inproceedings{thames2021nutrition5k,
  author    = {Thames, Quin and Karpur, Arjun and Norris, Wade and Xia, Fangting and Panait, Liviu and Weyand, Tobias and Sim, Jack},
  title     = {Nutrition5k: Towards Automatic Nutritional Understanding of Generic Food},
  booktitle = {Proceedings of the IEEE/CVF Conference on Computer Vision and Pattern Recognition (CVPR)},
  pages     = {8899--8907},
  year      = {2021},
  doi       = {10.1109/CVPR46437.2021.00879},
  note      = {arXiv:2103.03375}
}

@inproceedings{bossard2014food101,
  author    = {Bossard, Lukas and Guillaumin, Matthieu and Van Gool, Luc},
  title     = {Food-101 -- Mining Discriminative Components with Random Forests},
  booktitle = {Computer Vision -- ECCV 2014},
  series    = {Lecture Notes in Computer Science},
  pages     = {446--461},
  year      = {2014},
  doi       = {10.1007/978-3-319-10599-4_29}
}

@article{min2019survey,
  author  = {Min, Weiqing and Jiang, Shuqiang and Liu, Linhu and Rui, Yong and Jain, Ramesh},
  title   = {A Survey on Food Computing},
  journal = {ACM Computing Surveys},
  volume  = {52},
  year    = {2019},
  doi     = {10.1145/3329168},
  note    = {arXiv:1808.07202. Check issue and article number on the ACM page before the final report.}
}

@article{pandey2017foodnet,
  author  = {Pandey, Paritosh and Deepthi, Akella and Mandal, Bappaditya and Puhan, N. B.},
  title   = {FoodNet: Recognizing Foods Using Ensemble of Deep Networks},
  journal = {IEEE Signal Processing Letters},
  volume  = {24},
  number  = {12},
  pages   = {1758--1762},
  year    = {2017},
  doi     = {10.1109/LSP.2017.2758862},
  note    = {arXiv:1709.09429}
}

@misc{prabhu2025khana,
  author        = {Prabhu, Omkar},
  title         = {Khana: A Comprehensive Indian Cuisine Dataset},
  year          = {2025},
  eprint        = {2509.06006},
  archivePrefix = {arXiv}
}

@misc{ismail2022ingredients,
  author        = {Ismail, Rameez and Yuan, Zhaorui},
  title         = {Food Ingredients Recognition through Multi-label Learning},
  year          = {2022},
  eprint        = {2210.14147},
  archivePrefix = {arXiv}
}
```

## Still not verified

1. Paper 2: the paper's own results (paywalled; I did not read it). The dataset figures (110,241 images, 353 ingredients) match the official page as quoted by a web search tool. **My own direct fetch of `fvl.fudan.edu.cn/dataset/vireofood172` returned 404** (the working page is `.../vireofood172/list.htm`, which also gave 404 from my machine). So the check is second-hand. Open it in your browser once and confirm.
2. Paper 6: its own reported accuracy. The 50.76% figure comes second-hand from paper 8.
3. Paper 7: issue and article number for the BibTeX, plus all numbers in the body of the survey.
4. Paper 9: whether Khana has any segmentation masks. The abstract says so, but the text does not show any.
5. Papers 11-20 (methods papers and IFCT) have not been checked yet. The plan says to verify them before the final references.
