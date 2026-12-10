# Resume bullets: HireIQ

Every number below comes from a script you can re-run in this repo (source in brackets). On a synthetic set, say "synthetic"; do not drop that word to make a bullet look bigger.

## Title line
**HireIQ: AI Campus Placement Platform** | Python, FastAPI, Next.js, TypeScript, MongoDB, LangChain, PyTorch | [GitHub](https://github.com/shanvii18/HireIQ) · [Live demo](https://hire-iq-iota-seven.vercel.app)

## Bullets (pick 3–4)
- Built a three-role campus placement platform (student, recruiter, coordinator) with **FastAPI**, **Next.js/TypeScript** and **MongoDB Atlas**. It uses JWT auth, Argon2id hashing, role-based and object-level access control, and per-user rate limits.
- Designed an explainable resume–JD scorer that combines a weighted skill match with TF-IDF cosine similarity. Reading skills from each JD raised shortlist **F1 from 0.143 to 0.960** (nDCG@5 0.963) on an 80-pair hand-labelled synthetic set. [`eval/run_eval.py`]
- Profiled recruiter ranking and replaced a per-pair scikit-learn vectorizer with an exact closed-form TF-IDF cosine. An equivalence test against scikit-learn keeps it honest, and ranking got **5–6× faster** (1,000 resumes: 5.8 s → 1.2 s). [`scripts/bench_ranking.py`]
- Benchmarked **BM25**, dense embeddings (bge-small + **FAISS**) and reciprocal rank fusion against the production scorer. Dense retrieval brought no measurable gain (nDCG@5 0.947 vs 0.963), so I kept the lighter TF-IDF model. [`eval/run_retrieval.py`]
- Built a **LangChain** mock-interview chatbot (Groq with a Gemini fallback) with layered prompt-injection guardrails: an input screen, untrusted-data prompt blocks, and a canary output check. On 80 labelled messages the input screen scored **precision 0.967, recall 0.725 and a 2.5% false-positive rate**. [`eval/run_guardrails.py`]
- Wrote **185 backend tests (90% coverage, CI gate at 85%)** and 63 frontend tests, using mongomock, moto (S3) and fake LLMs so CI needs no secrets. CI runs on GitHub Actions with ruff, mypy (strict) and ESLint.
- Fine-tuned **DistilBERT** in **PyTorch** with a hand-written training loop (mixed precision, warm-up, gradient clipping) to classify resumes into 43 job categories. It reached **0.867 macro-F1 vs 0.796** for a TF-IDF + logistic regression baseline on 1,813 held-out resumes, with both runs tracked in **MLflow**. [`notebooks/resume_classifier.ipynb`, `results/classifier/metrics.json`]

## ATS keywords
Python, FastAPI, REST API, Pydantic, TypeScript, React, Next.js, Tailwind CSS, MongoDB, NoSQL, JWT, OAuth2 bearer, Argon2, RBAC, scikit-learn, TF-IDF, NLP, information retrieval, BM25, embeddings, FAISS, vector search, LLM, Generative AI, LangChain, prompt engineering, prompt-injection defense, Groq, Gemini, PyTorch, Transformers, Hugging Face, MLflow, model evaluation, nDCG, precision/recall, pytest, Vitest, unit testing, CI/CD, GitHub Actions, Docker, boto3, S3 API, Vercel, serverless, ruff, mypy.

## Don't claim
- Real-world accuracy: the matching, retrieval and guardrail sets are synthetic. The classifier's numbers are on a public dataset, not on campus resumes.
- AWS: storage uses the S3 API through boto3 with a configurable endpoint (Supabase Storage), not AWS.
- User counts or production traffic: there are none yet.
