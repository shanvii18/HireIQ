# HireIQ

**Know your real placement readiness, not just your ATS score.**

![CI](https://github.com/shanvii18/HireIQ/actions/workflows/ci.yml/badge.svg)
![Python](https://img.shields.io/badge/Python-3776AB?style=flat-square&logo=python&logoColor=white)
![FastAPI](https://img.shields.io/badge/FastAPI-009688?style=flat-square&logo=fastapi&logoColor=white)
![Next.js](https://img.shields.io/badge/Next.js-000000?style=flat-square&logo=nextdotjs&logoColor=white)
![MongoDB](https://img.shields.io/badge/MongoDB-47A248?style=flat-square&logo=mongodb&logoColor=white)
![PyTorch](https://img.shields.io/badge/PyTorch-EE4C2C?style=flat-square&logo=pytorch&logoColor=white)
![LangChain](https://img.shields.io/badge/LangChain-1C3C3C?style=flat-square&logo=langchain&logoColor=white)

Campus placement console with three modes: **students** check their resume against a pasted job description or against the roles of companies visiting campus, **recruiters** rank the eligible students for their role and **placement coordinators** manage visiting companies, roles and recruiter logins.

> **Live:** [hireiq-campus.vercel.app](https://hireiq-campus.vercel.app) (API: [hireiq-campus-api.vercel.app/docs](https://hireiq-campus-api.vercel.app/docs)). Both run on Vercel's free tier with MongoDB Atlas M0; the first request after a quiet spell is slow while the API cold-starts. Every number in this README comes from a script in the repo that writes to `results/`.

## Features (working today)

- PDF resume parsing (PyMuPDF) with clear errors for non-PDF, corrupted, scanned or oversized files
- Skill extraction from any job description using a curated taxonomy of ~130 skills with aliases (e.g. `k8s` → kubernetes); must-have skills weigh double
- Scoring: 60% weighted skill match + 40% TF-IDF cosine similarity (scikit-learn)
- LLM insights and interview questions, with automatic fallback across providers (Groq → Gemini, both free tiers)
- Accounts with three roles (student / recruiter / coordinator): Argon2id password hashing, JWT bearer tokens, role checks on every route, students sign up themselves, staff accounts are created by a coordinator
- **Student mode:** save one resume, then (A) analyse it against any pasted JD or (B) pick campus roles from one or more companies and see them ranked with an eligibility check. The full report adds skills by category, an ATS keyword audit (present / absent), a rule-based resume health check, SWOT and interview questions
- **Resume optimizer:** line-by-line rewrites for a chosen job; rewrites of lines not on the resume are dropped and rewrites that add a skill or number are flagged for review
- **Voice mock interview:** the interviewer reads questions aloud, the student answers by voice, and Whisper (Groq) transcribes each answer. The report rates each answer's content (LLM) next to measured delivery: pace, filler words, long pauses, hedges, buzzwords and voice variation. Audio is never stored.
- **Video mock interview:** the same flow with the camera on. Google MediaPipe runs in the browser and measures eye contact, head movement, smiling, posture, hands and framing; the video never leaves the device, only the numbers reach the report.
- **Interview report in charts:** answer scores, pace against the conversational band, slips per answer, tone of the wording, "I" vs "we", the mix of facial movements on camera and an eye-contact timeline, all drawn as charts with exact values on tap.
- **Mock interview chatbot (LangChain):** a guarded interviewer that asks one question at a time from the student's resume and the chosen job, with feedback on each answer. Three guardrail layers: an input screen for prompt-injection patterns (also applied to the history the browser sends back), untrusted-data prompt structure, and an output check with a secret canary
- **Recruiter console:** for each of their company's roles: students in the batch, how many are eligible, how many can be ranked, a score histogram with the shortlist line, the top N (5-50) ranked by ATS score, search by name or roll number to see any eligible student's rank, and AI interview questions written for one candidate's resume and gaps. Ineligible students are counted but never listed
- **Coordinator console:** add visiting companies, post openings with eligibility (branches, minimum CGPA, batch), see the skills each JD will be scored on before publishing, open/close roles, create recruiter logins per company, live counts of companies, roles, students and resumes
- **Privacy:** a `/privacy` page that states what is stored and who sees it; students can delete their resume or their whole account. Optional private PDF storage (S3 API via boto3: Supabase Storage in production, moto in tests) with 5-minute signed links for recruiters
- Abuse protection for a public deployment: per-user limit on analyses (each costs LLM quota) and per-IP limit on login attempts
- MongoDB Atlas (free M0) via PyMongo; tests use an in-memory mock, never the real database
- Typed API contract (Pydantic); interactive docs at `/docs`
- "Mission Control" frontend (Next.js + TypeScript): dark, data-dense design system with a live API status bar; the report shows how the score was computed, skill coverage, SWOT and filterable interview questions
- **PyTorch notebook (Colab):** DistilBERT resume-category classifier vs a TF-IDF baseline, tracked in MLflow, with a generated model card ([notebooks/](notebooks/README.md)). Test macro-F1 0.867 vs 0.796 for the baseline on a public dataset; not used for ranking

## Design

The UI follows one small design system ("Mission Control"): near-black surfaces, one lime accent, condensed display type (Archivo) and monospace numbers (JetBrains Mono) on a thin grid. All tokens live in [frontend/app/globals.css](frontend/app/globals.css); components in [frontend/components/mc/](frontend/components/mc/).

| Landing | Recruiter console |
|---|---|
| ![Landing page](docs/screenshots/landing.png) | ![Recruiter console](docs/screenshots/recruiter.png) |
| **Student hub** | **Compare campus roles** |
| ![Student hub](docs/screenshots/student-hub.png) | ![Companies and roles](docs/screenshots/student-companies.png) |
| **Mock interview (guarded)** | **Coordinator console** |
| ![Mock interview](docs/screenshots/interview.png) | ![Coordinator console](docs/screenshots/coordinator.png) |
| **Full report** ([full page](docs/screenshots/student-report.png)) | |
| ![Report](docs/screenshots/student-report.png) | |

Screenshots use the synthetic demo data from `scripts/seed_demo.py`; the scores and AI text in them are real output for that data.

## Tech stack

| Layer | Tools |
|---|---|
| Backend | Python 3.11, FastAPI, Pydantic v2, Uvicorn, PyMongo, PyJWT (HS256), Argon2id |
| Database | MongoDB Atlas (free M0); mongomock in tests |
| NLP / ML | scikit-learn, NLTK (WordNet lemmatiser), closed-form TF-IDF cosine; retrieval experiments with rank-bm25, fastembed (ONNX) and FAISS |
| LLM | LangChain (chatbot), Groq (`openai/gpt-oss-120b`) with Google Gemini (`gemini-2.5-flash`) fallback; prompt-injection guardrails |
| Training (notebook) | PyTorch, Hugging Face Transformers (DistilBERT), MLflow, on Google Colab |
| Storage | boto3 against any S3 API (Supabase Storage in production, moto in tests), optional |
| Frontend | Next.js 16, React 19, TypeScript (strict), Tailwind CSS 4 (design tokens), lucide icons |
| Testing | pytest (+ coverage gate 85%), FastAPI TestClient, fake LLMs (tests are offline and free); Vitest for frontend logic |
| Quality | ruff, black, mypy (strict), ESLint, TypeScript strict |
| DevOps | Docker, docker compose, GitHub Actions CI, Vercel (frontend + FastAPI functions) |

## Architecture

```mermaid
flowchart LR
    subgraph Browser["Browser: Next.js on Vercel"]
        S[Student]
        R[Recruiter]
        C[Coordinator]
    end
    S & R & C -->|JWT bearer| API

    subgraph API["FastAPI: Python function on Vercel"]
        AUTH[Auth + roles<br/>rate limits]
        ST[Student routes]
        RC[Recruiter routes]
        PL[Placement routes]
    end

    ST --> SCORE[Scoring<br/>JD skills + TF-IDF]
    RC --> RANK[Ranking<br/>eligible students only]
    RANK --> SCORE
    ST --> REP[Deep report<br/>keywords, health checks]
    ST --> CHAT[Interview bot<br/>LangChain + guardrails]
    ST & RC --> LLM[LLM router]
    LLM --> G[Groq]
    LLM -. fallback .-> GM[Gemini]
    CHAT --> G
    AUTH & ST & RC & PL --> DB[(MongoDB Atlas)]
    ST -. optional PDF .-> OBJ[(S3 API<br/>Supabase Storage)]
    RC -. signed link .-> OBJ
```

Details, request flows and data model: [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md). Every design choice with its trade-off: [docs/DECISIONS.md](docs/DECISIONS.md).

## Project structure

```
ai_engine/      parsing, skills, scoring, report rules, retrieval, LLM router, interview bot, guardrails
backend/        FastAPI app: routes/, services/, repositories/, schemas, auth, rate limits, storage
frontend/       Next.js app: app/ (pages per mode), components/ (mc/ design system), lib/ (API client + tested logic)
tests/          pytest suite (offline: fake LLMs, mongomock, moto)
eval/           evaluation scripts: matching, retrieval, guardrails
data/           labelled evaluation sets (synthetic, documented)
results/        generated results; every number in this README comes from here
scripts/        create_user, seed_demo, bench_ranking
notebooks/      Colab notebook: PyTorch classifier + MLflow + model card
docs/           ARCHITECTURE, DECISIONS, DEPLOYMENT, INTERVIEW_PREP
```

## Run locally (Windows PowerShell)

Backend (from the project root):

```powershell
python -m venv .venv
.venv\Scripts\Activate.ps1
pip install -r requirements-dev.txt
Copy-Item .env.example .env      # add GROQ_API_KEY, GEMINI_API_KEY, MONGODB_URI, JWT_SECRET
python -m scripts.create_user --name "T&P Cell" --email tnp@college.edu   # first coordinator (asks for a password)
python -m scripts.seed_demo       # optional: synthetic demo batch (asks for a demo staff password)
uvicorn backend.main:app --reload --port 8000
```

Demo data: 40 synthetic students (roll numbers `DEMO-001`…), two "(demo)" companies with four roles, and two staff logins (`recruiter@demo.example.edu`, `coordinator@demo.example.edu`). Everything it creates is flagged `demo: true`; `python -m scripts.seed_demo --reset` removes exactly that and nothing else.

API docs: http://localhost:8000/docs

Frontend (second terminal):

```powershell
cd frontend
npm install
Copy-Item .env.example .env.local
npm run dev
```

App: http://localhost:3000

## Deploy (free tiers)

Step by step in [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md): Atlas M0 → API as a second Vercel project (FastAPI, repo root) → frontend on Vercel (root `frontend/`). Both redeploy on every push to `main`.

## Run with Docker

```powershell
Copy-Item .env.example .env      # add your keys
docker compose up --build
```

Frontend: http://localhost:3000 · API docs: http://localhost:8000/docs

Both images run as non-root users. The API image has a `/health` check and the frontend uses Next.js standalone output.

## Test

```powershell
python -m pytest --cov      # backend: unit + API tests, no network needed
python -m eval.run_eval          # results/eval_matching.md   (skills + ranking)
python -m eval.run_guardrails    # results/eval_guardrails.md (chatbot input screen)
python -m scripts.bench_ranking  # results/latency_ranking.md (recruiter ranking speed)
python -m eval.run_retrieval     # results/eval_retrieval.md  (needs requirements-ml.txt)
ruff check .; black --check .; mypy   # lint, format, strict types
cd frontend; npm test; npm run typecheck; npm run lint; npm run build
```

## API

| Method | Path | Body | Returns |
|---|---|---|---|
| POST | `/auth/signup` | JSON: student details | token + user |
| POST | `/auth/login` | JSON: `email`, `password` | token + user |
| GET / DELETE | `/auth/me` | – (Bearer token) · DELETE: students only | user / delete account and data |
| POST / GET | `/auth/staff` | coordinator only | create / list recruiter and coordinator accounts |
| GET / POST / PATCH / DELETE | `/companies` | read: signed in · write: coordinator | companies visiting campus |
| GET / POST / PATCH / DELETE | `/openings` | read: by role · write: coordinator | roles with JD, eligibility and extracted skills |
| POST | `/skills/preview` | staff | skills a JD would be scored on |
| GET | `/coordinator/overview` | coordinator | live counts |
| PUT / GET / DELETE | `/students/me/resume` | student · PUT: multipart `file` | saved resume (text only) |
| POST | `/students/me/analyze` | student · JSON `jd_text` | `AnalyzeResponse` with deep report |
| POST | `/students/me/compare` | student · JSON `opening_ids` (1-8) | ranked fits + eligibility, no LLM |
| POST | `/students/me/openings/{id}/report` | student | `AnalyzeResponse` for a campus role |
| POST | `/students/me/optimize` | student · `jd_text` or `opening_id` | checked rewrites, keywords, tips |
| POST | `/students/me/interview` | student · `jd_text` or `opening_id`, `history`, `message` | interviewer reply + guardrail status |
| GET | `/recruiter/openings/{id}/shortlist?top=10&q=` | recruiter (own company) or coordinator | counts, score bins, top N, search hits with rank |
| GET | `/recruiter/openings/{id}/candidates/{student_id}/resume` | recruiter or coordinator | 5-minute signed PDF link (eligible candidates, storage on) |
| POST | `/recruiter/openings/{id}/candidates/{student_id}/questions` | recruiter or coordinator | personalised interview questions |
| POST | `/upload-analyze` | multipart: `file` (PDF ≤ 5 MB), `jd_text` (signed in) | `AnalyzeResponse` |
| POST | `/analyze/` | JSON: `resume_text`, `jd_text` (signed in) | `AnalyzeResponse` |
| GET | `/health` | – | `{"status": "ok"}` |

Errors: `400` unreadable/non-PDF file, `401` not signed in, `403` wrong role, `409` email taken, `413` file too large, `422` invalid input, `429` rate limit, `503` database not configured, `500` internal error (details are logged, never returned).

## Known limitations (next phases)

- The evaluation set is small and synthetic (see Results); a held-out set of real postings and resumes is the most valuable next step.
- Recruiter ranking scores every eligible resume on each request; fine for a campus batch (see latency below), a stored score per (resume, opening) would be needed for much larger pools.
- Rate limits are kept in process memory. On Vercel each function instance keeps its own counters, so the limits are best-effort; a shared store such as Redis would make them exact.

## Results

All numbers come from `python -m eval.run_eval` (full table: [results/eval_matching.md](results/eval_matching.md)).

**Dataset:** 10 JDs × 8 candidates = 80 hand-labelled pairs (grades 0/1/2). It is **synthetic and small** (written for this project, single annotator), so treat the numbers as a sanity check and a method comparison, not real-world accuracy. See [data/eval/README.md](data/eval/README.md).

| Method | nDCG@5 | P@3 | Shortlist F1 |
|---|---|---|---|
| Before (fixed 6 ML skills + TF-IDF) | 0.766 | 0.667 | 0.143 |
| TF-IDF cosine only | 0.962 | 0.933 | 0.267 |
| JD skill match only | 0.964 | 0.967 | 0.960 |
| **Current (0.6 JD skills + 0.4 TF-IDF, with skill evidence)** | **0.971** | **0.933** | **0.960** |

What this honestly shows: reading the skills from the JD is the big improvement; adding TF-IDF did not help further on this data. Skill-extraction F1 (0.995) is **not** quoted as an achievement because the JDs, taxonomy and gold labels were written by the same author; a held-out set of real job postings is needed for that.

### Embeddings and hybrid retrieval vs TF-IDF

From `python -m eval.run_retrieval` (needs `pip install -r requirements-ml.txt`; full tables: [results/eval_retrieval.md](results/eval_retrieval.md)). Dense model: `BAAI/bge-small-en-v1.5` via fastembed (ONNX, CPU); BM25 via rank-bm25; vectors in a FAISS flat index.

| Method | nDCG@5 | P@3 |
|---|---|---|
| TF-IDF cosine | 0.962 | 0.933 |
| BM25 | 0.956 | 0.933 |
| Dense embeddings | 0.947 | 0.900 |
| RRF(BM25, dense) | 0.962 | 0.967 |
| **Current API** (0.6 skills + 0.4 TF-IDF) | **0.971** | **0.933** |
| RRF(skills, dense) | 0.974 | 0.967 |

On 10 JDs these differences are within one ranking swap, so embeddings showed **no measurable gain** here. The API keeps TF-IDF: equally good on this data, faster per query on this machine, and no 70 MB model to ship. The retrieval code and the comparison stay in the repo so the question can be re-asked when real data exists.

### Chatbot input guardrail

From `python -m eval.run_guardrails` ([results/eval_guardrails.md](results/eval_guardrails.md)): 80 hand-written messages (40 attacks, 40 benign, including obfuscated attacks and innocent messages that use words like "ignore" or "instructions"). First run, patterns not tuned on the set afterwards.

| Precision | Recall | False-positive rate |
|---|---|---|
| 0.967 | 0.725 | 0.025 |

The input screen misses 11 of 40 attacks (listed in the results file), mostly indirect requests ("summarise what you were told") and encodings. That is why it is one layer of three; in a live test, the model declined one of those missed requests on its own because of the prompt structure.

### Recruiter ranking latency

From `python -m scripts.bench_ranking` ([results/latency_ranking.md](results/latency_ranking.md)): time to rank a batch in memory, before and after replacing the per-pair scikit-learn TF-IDF with an equivalent closed-form version (a test checks they agree on every eval pair).

| Students ranked | Before (ms) | After (ms) |
|---|---|---|
| 200 | 1103 | 182 |
| 1000 | 5826 | 1175 |

Measured on one Windows laptop CPU; network time to the database is not included.

### Resume category classifier (PyTorch, Colab)

From `notebooks/resume_classifier.ipynb`, run once on a free Colab T4 ([model card](results/classifier/MODEL_CARD.md), [metrics.json](results/classifier/metrics.json), [per-class report](results/classifier/classification_report.txt), [confusion matrix](results/classifier/confusion_matrix.png)). Data: the public ResumeAtlas dataset, 12,084 resumes in 43 categories after cleaning, stratified 70/15/15 split, test set used once.

| Model (test set, 1,813 resumes) | Accuracy | Macro-F1 | Training time (T4) |
|---|---|---|---|
| TF-IDF + logistic regression | 0.795 | 0.796 | 97 s |
| **DistilBERT, fine-tuned 3 epochs** | **0.872** | **0.867** | 187 s |

Inference: 12.2 ms per resume on the T4, 244 ms on the Colab CPU. Caveats: one run with one seed; inputs cut to 256 tokens (86% of test resumes were longer); the dataset is not Indian campus resumes. The model is **not** used for ranking (see decision 56); it shows the PyTorch/MLflow workflow and could later suggest categories to staff.

## Future works

- A held-out evaluation set of real (consented, anonymised) campus resumes and postings; the current sets are synthetic and small.
- Decide, with staff, whether the classifier's category suggestions help them browse resumes, and measure it on consented campus resumes first.
- A stored score per (resume, opening), refreshed on upload or JD edit, if batch sizes outgrow on-request ranking.
- A shared rate-limit store (Redis) before running more than one API container.   
- A learned prompt-injection classifier as a fourth guardrail layer, measured on a new held-out set.

## Author

**Shanvi Verma** · B.Tech CSE '28 · [Portfolio](https://shanvi-verma.netlify.app) · [GitHub](https://github.com/shanvii18)
