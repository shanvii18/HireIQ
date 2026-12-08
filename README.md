# HireIQ

![CI](https://github.com/shanvii18/HireIQ/actions/workflows/ci.yml/badge.svg)

AI resume analyser: upload a PDF resume and a job description, get a match score, skill gaps, a SWOT-style review and tailored interview questions.

> **Status:** in active development. Live link, screenshots and measured results will be added once the deployment and evaluation phases are done. No accuracy or speed numbers are claimed until a script in this repo measures them.

## Features (working today)

- PDF resume parsing (PyMuPDF) with clear errors for non-PDF, corrupted, scanned or oversized files
- Scoring: 60% weighted skill match + 40% TF-IDF cosine similarity (scikit-learn)
- LLM insights and interview questions, with automatic fallback across providers (Groq → Gemini, both free tiers)
- Typed API contract (Pydantic) shared by both endpoints; interactive docs at `/docs`
- Next.js + TypeScript frontend with charts (Recharts)

## Tech stack

| Layer | Tools |
|---|---|
| Backend | Python 3.11, FastAPI, Pydantic, Uvicorn |
| NLP / ML | scikit-learn (TF-IDF), NLTK (WordNet lemmatiser) |
| LLM | Groq (`openai/gpt-oss-120b`), Google Gemini (`gemini-2.5-flash`); OpenAI optional |
| Frontend | Next.js 16, React 19, TypeScript (strict), Tailwind CSS 4, Recharts |
| Testing | pytest, pytest-cov, FastAPI TestClient (LLM calls are faked, so tests are free and offline) |
| Quality | ruff, black, mypy (strict), ESLint, TypeScript strict |
| DevOps | Docker (multi-stage), docker compose, GitHub Actions CI |

## Architecture

```mermaid
flowchart LR
    U[Browser<br/>Next.js] -->|PDF + JD| API[FastAPI<br/>/upload-analyze]
    U -->|text + JD| API2[FastAPI<br/>/analyze/]
    API --> P[PyMuPDF<br/>extract text]
    P --> S[Analyzer service]
    API2 --> S
    S --> PRE[Preprocess<br/>clean, stopwords, lemmatise]
    PRE --> SC[Scorer<br/>skills + TF-IDF cosine]
    S -->|parallel| R[LLM router]
    R --> G[Groq]
    R -. fallback .-> GM[Gemini]
    S --> RES[AnalyzeResponse JSON]
```

## Project structure

```
ai_engine/      parser, preprocessing, scorer, prompts, llm_providers, llm_router
backend/        main (app, CORS, error handler), config, schemas, routes/, services/
frontend/       Next.js app (app/, components/, lib/api.ts)
tests/          pytest suite
.github/        CI workflow
docs/           DECISIONS.md (design decisions)
```

## Run locally (Windows PowerShell)

Backend (from the project root):

```powershell
python -m venv .venv
.venv\Scripts\Activate.ps1
pip install -r requirements-dev.txt
Copy-Item .env.example .env      # then add your free GROQ_API_KEY (and GEMINI_API_KEY)
uvicorn backend.main:app --reload --port 8000
```

API docs: http://localhost:8000/docs

Frontend (second terminal):

```powershell
cd frontend
npm install
Copy-Item .env.example .env.local
npm run dev
```

App: http://localhost:3000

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
ruff check .; black --check .; mypy   # lint, format, strict types
cd frontend; npx tsc --noEmit; npm run lint; npm run build
```

## API

| Method | Path | Body | Returns |
|---|---|---|---|
| POST | `/upload-analyze` | multipart: `file` (PDF ≤ 5 MB), `jd_text` | `AnalyzeResponse` |
| POST | `/analyze/` | JSON: `resume_text`, `jd_text` | `AnalyzeResponse` |
| GET | `/health` | – | `{"status": "ok"}` |

Errors: `400` unreadable/non-PDF file, `413` file too large, `422` invalid input, `500` internal error (details are logged, never returned).

## Known limitations (next phases)

- The required-skill list is still fixed (6 ML skills). Phase 3 extracts skills from the job description.
- TF-IDF is fitted on just two documents; Phase 4 adds embeddings and hybrid search.
- No database, auth or deployment yet.

## Results

_Coming in Phase 3 (evaluation scripts write to `results/`)._
