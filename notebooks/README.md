# Notebooks

## `resume_classifier.ipynb`: PyTorch resume-category classifier

[Open in Colab](https://colab.research.google.com/github/shanvii18/HireIQ/blob/main/notebooks/resume_classifier.ipynb) (works once the notebook is on `main`; before that, swap `main` for `phase-13-docs` in the link).

What it does, in order:
1. Loads the public [ResumeAtlas](https://huggingface.co/datasets/ahmedheakl/resume-atlas) dataset and prints its columns. Column names are detected, not assumed; check the printout.
2. Cleans it (empty texts, duplicates, rare classes) and makes a stratified train / validation / test split with a fixed seed.
3. Trains a **TF-IDF + logistic regression** baseline.
4. Fine-tunes **DistilBERT** with a hand-written PyTorch loop: AdamW, linear warm-up, gradient clipping, mixed precision, best epoch by validation macro-F1.
5. Tracks both runs in **MLflow** (parameters, per-epoch metrics, test metrics, artifacts).
6. Measures inference latency on CPU and GPU.
7. Writes `metrics.json`, `classification_report.txt`, `confusion_matrix.png` and a `MODEL_CARD.md` filled from this run's numbers, then downloads them as a zip.

### How to run (free, no GPU needed on your laptop)
1. Open the notebook in Google Colab.
2. *Runtime → Change runtime type → T4 GPU → Save*.
3. *Runtime → Run all*. Read the column printout in step 3.
4. When `hireiq_classifier_results.zip` downloads, unzip it into this repo as `results/classifier/`:
   ```powershell
   Expand-Archive "$HOME\Downloads\hireiq_classifier_results.zip" -DestinationPath results\classifier
   ```
5. Commit `results/classifier/` (the `mlruns.zip` inside is optional; leave it out if large).

### Status
**Run once on a free Colab T4 (2026-12-09).** Results are in [`results/classifier/`](../results/classifier/MODEL_CARD.md): on the test set, DistilBERT got accuracy 0.872 and macro-F1 0.867, against 0.795 and 0.796 for the TF-IDF baseline (one seed; 86% of test resumes were longer than the 256-token limit). The classifier is not used by the API: HireIQ's ranking stays the transparent skill-match score (see docs/DECISIONS.md, decision 56).
