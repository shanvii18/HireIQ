# HireIQ architecture

HireIQ is a campus placement console for three roles: **students** check and improve their fit for roles, **recruiters** rank the eligible students for their company's roles, and **coordinators** (the training and placement cell) run the season. This document explains how the pieces fit; [DECISIONS.md](DECISIONS.md) explains why each choice was made.

## 1. Components

```mermaid
flowchart TB
    subgraph FE["frontend/ (Next.js 16, React 19, TypeScript)"]
        PAGES["app/: landing, login, signup, privacy<br/>student/*, recruiter, coordinator"]
        LIB["lib/: API client, session, pure report logic (Vitest)"]
        MC["components/mc/: design system"]
    end

    subgraph BE["backend/ (FastAPI)"]
        MAIN["main.py: app, CORS, error handlers, routers"]
        DEPS["deps.py: current user, role guards, rate limits"]
        ROUTES["routes/: auth, placement, students, recruiter, analysis, upload"]
        SERVICES["services/: analyzer, ranking, eligibility, chat"]
        REPOS["repositories/: users, placement, resumes"]
        STORE["storage.py: S3 API (optional)"]
    end

    subgraph AI["ai_engine/ (pure Python, no web code)"]
        PARSE["parser: PyMuPDF text"]
        SKILLS["skills: taxonomy, aliases, must-have weights"]
        SCORE["matching + scorer: skill match, TF-IDF cosine"]
        RULES["keywords, resume_audit, report: deterministic deep report"]
        LLMR["llm_router + prompts: JSON calls with fallback"]
        OPT["optimizer: rewrite checks"]
        CHAT["interview_chat (LangChain) + guardrails"]
        RET["retrieval: BM25 + embeddings + RRF (experiments)"]
    end

    PAGES --> LIB -->|HTTPS, JWT bearer| MAIN
    MAIN --> ROUTES --> DEPS
    ROUTES --> SERVICES --> AI
    ROUTES --> REPOS --> DB[(MongoDB Atlas)]
    ROUTES --> STORE --> OBJ[(Supabase Storage)]
    LLMR --> GROQ[Groq] & GEM[Gemini]
    CHAT --> GROQ & GEM
```

Layering rule: `ai_engine/` never imports from `backend/`. It takes text in and returns plain dataclasses, which keeps it testable without a server and lets the evaluation scripts call exactly the code the API serves.

## 2. Request flows

### Student: full report for a campus role
1. `POST /students/me/openings/{id}/report` with the student's token.
2. `deps.current_user` decodes the JWT (algorithm pinned to HS256), reloads the user from the database and checks the role. `limit_analyses` charges one unit of the hourly budget.
3. `get_visible_opening` loads the opening, or returns 404 if it is closed (students only see open roles).
4. The stored resume text is scored against the JD (`ai_engine.matching.compute_scores`): weighted skill match (must-have skills count double) × 0.6 + TF-IDF cosine × 0.4.
5. The deterministic deep report runs (skill categories, ATS keyword audit, resume health checks).
6. Two LLM calls run in parallel through the router (insights, interview questions); if Groq fails, Gemini answers; if both fail, placeholders come back and the scores are still complete.
7. A history row (type, score, time, no text) is written to `analyses`.

### Recruiter: shortlist
1. `GET /recruiter/openings/{id}/shortlist?top=10&q=…` (recruiter of that company, or coordinator).
2. `eligibility_query()` turns the opening's branch / CGPA / batch rules into a MongoDB filter, so the database returns only eligible students. A test keeps it in agreement with the Python `check_eligibility` used on the student side.
3. Their resumes are loaded; the JD's stored skill list and preprocessed text are computed once; each resume is scored with the same function the student sees.
4. Sorted by score, then CGPA, then name (deterministic ranks). The response holds counts, a 10-bin histogram, the top N and any search hits with their rank. Ineligible students are counted, never listed.

### Student: one mock-interview turn
1. `POST /students/me/interview` with the job, the history so far (from the browser) and the new message. A separate chat rate limit applies.
2. The input screen checks the message **and every history turn** (the client controls the history).
3. If clean, the LangChain chain runs: system rules with a fresh canary + untrusted resume / JD blocks + history → Groq (Gemini fallback) → string.
4. The output check withholds a reply that contains the canary or a verbatim piece of the rules.
5. The reply comes back with a status (`ok`, `blocked`, `withheld`, `unavailable`). Nothing from the chat is stored on the server.

## 3. Data model (MongoDB)

| Collection | Key fields | Indexes |
|---|---|---|
| `users` | `role` (student / recruiter / coordinator), `email`, `password_hash` (Argon2id), students: `branch`, `batch_year`, `cgpa`, `roll_no`; recruiters: `company_id`; demo data: `demo: true` | `email` unique; (`role`, `batch_year`) for eligibility queries |
| `companies` | `name`, `name_lower`, `industry`, `description` | `name_lower` unique |
| `openings` | `company_id`, `company_name` (copied), `title`, `jd_text`, `eligibility {branches, min_cgpa, batch_year}`, `required_skills [{skill, weight}]` (extracted on save), `status` | (`company_id`, `status`) |
| `resumes` | `user_id`, `text`, `skills`, `health_score`, `page_count`, `word_count`, `pdf_stored` | `user_id` unique (one resume per student) |
| `analyses` | `user_id`, `kind`, `opening_id`, `ats_score`, `created_at`; no text | (`user_id`, `created_at`) |

Reports and chat transcripts live in the browser's `localStorage`, not in the database.

## 4. Security model

- **Authentication:** email + password, Argon2id hashing, JWT bearer tokens (HS256, 8-hour expiry, secret from the environment). Students sign up themselves; staff accounts are created by a coordinator (or the bootstrap script).
- **Authorisation on the server, per route:** role guards in `deps.py`; object-level checks (`get_visible_opening`, `_candidate_or_404`). Hidden objects return 404, so their existence is not confirmed.
- **Abuse limits:** login attempts per IP per minute, AI analyses and chat messages per user per hour. In-process sliding windows (one container).
- **LLM safety:** user text is wrapped as untrusted data; the chatbot has three guardrail layers; optimizer rewrites that invent skills or numbers are flagged, and rewrites of lines not on the resume are dropped.
- **Data minimisation:** resume text only, unless private PDF storage is switched on; PDFs are reachable only through 5-minute signed URLs; students can delete their resume or account.
- **Secrets:** only in environment variables (`.env` locally, gitignored; Vercel project environment variables, marked sensitive, in deployment). `.env.example` lists names without values.

## 5. Failure behaviour

| Failure | What the user sees |
|---|---|
| Both LLM providers down or out of quota | Scores and deterministic report complete; AI sections say they are unavailable |
| Database not configured or unreachable | `503` with a clear message; `/health` still answers |
| Object storage down during upload | Resume text saved, `pdf_stored` false |
| Rate limit hit | `429` with `Retry-After` |
| Unreadable or scanned PDF | `400` with what to do (export a text PDF) |

## 6. Testing strategy

- **Backend (pytest):** unit tests for every `ai_engine` module; API tests through FastAPI's `TestClient` against **mongomock**; LLMs replaced by fake providers / LangChain fake models; S3 replaced by **moto**. No network, no keys, no cost. Coverage gate 85% in CI.
- **Equivalence tests:** the closed-form TF-IDF is checked against scikit-learn; the MongoDB eligibility filter against the Python check.
- **Reproducibility tests:** the published guardrail numbers must equal a fresh run.
- **Frontend (Vitest):** all logic that decides what the user sees (score bands, breakdowns, coverage, transcript rules, session parsing) lives in `lib/` as pure functions with tests.
- **Evaluation scripts** (`eval/`, `scripts/bench_ranking.py`): write to `results/`; every number in the README comes from there.

## 7. Scaling notes

What would change first, in order, if usage grew past a campus:
1. Store a score per (resume, opening) and refresh it on upload or JD edit, instead of ranking on request (`results/latency_ranking.md` shows the current cost).
2. Move rate limits to Redis so several API containers share them.
3. Queue the LLM calls (they dominate latency) and stream results to the browser.
4. Replace exact FAISS search with an approximate index only if semantic search is shipped and the corpus reaches hundreds of thousands of resumes.
