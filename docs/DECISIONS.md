# Design decisions

Each entry: **what** we chose, **why**, and the **trade-off**.

## Phase 1 — Fixes and foundations

### 1. Provider list with automatic fallback (Groq → Gemini)
- **What:** `LLMRouter` tries providers in the order given by `LLM_PROVIDERS` and returns the first valid answer; if all fail, it returns a safe fallback payload.
- **Why:** free tiers have rate limits and models get retired (the old `llama3-70b-8192` was removed by Groq and silently broke every call). A second provider keeps the app working.
- **Trade-off:** answers can differ slightly depending on which provider replied; `llm_used` in the response makes this visible.

### 2. Lazy API clients
- **What:** each provider creates its SDK client on first use, not at import time.
- **Why:** before, a missing `GROQ_API_KEY` or `OPENAI_API_KEY` crashed the whole server on startup, even if that provider was never used.
- **Trade-off:** a missing key is discovered on the first request instead of at startup; it is logged and the router falls back.

### 3. JSON mode + tolerant parsing
- **What:** request JSON output (`response_format=json_object` / `response_mime_type`) and still strip ```json fences before parsing.
- **Why:** JSON mode makes valid JSON far more likely; the parser is a safety net for models that ignore it.
- **Trade-off:** valid JSON is not the same as the right fields, so `normalize_questions` and `_as_str_list` coerce the shape. Full schema validation with retries comes in Phase 5.

### 4. Two LLM calls run in parallel
- **What:** insights and questions are submitted to a 2-thread pool at the same time.
- **Why:** they don't depend on each other, so total wait ≈ the slower call instead of the sum.
- **Trade-off:** two simultaneous requests count against the free-tier rate limit at once.

### 5. Blocking work off the event loop
- **What:** `/analyze/` is a plain `def` (FastAPI runs it in a thread pool); `/upload-analyze` stays `async` for the upload but calls parsing and analysis via `run_in_threadpool`.
- **Why:** the old `async def` called blocking LLM code directly, freezing every other request while one analysis ran.
- **Trade-off:** thread pools have a size limit (40 by default); fine at this scale, a task queue would be the next step.

### 6. One response schema for both endpoints
- **What:** `backend/schemas.py` defines `AnalyzeResponse`, used by both routes and mirrored in `frontend/lib/api.ts`.
- **Why:** `/analyze/` declared a field (`insights`) the service never returned, so it always failed with 500. One shared contract prevents this drift.
- **Trade-off:** the TypeScript type is maintained by hand; generating it from the OpenAPI spec is a possible later improvement.

### 7. Upload validation by content, not filename
- **What:** check the `%PDF` magic bytes, read at most `MAX_UPLOAD_MB + 1 byte`, cap pages at 10, and return 400/413 with a friendly message.
- **Why:** filenames and content types are set by the client and can lie; reading with a cap avoids loading huge files into memory.
- **Trade-off:** Starlette may still spool a large upload to a temp file before our check; a reverse proxy body-size limit would stop it earlier.

### 8. Locked-down CORS and no leaked errors
- **What:** allowed origins come from `ALLOWED_ORIGINS` (default `http://localhost:3000`), credentials off; a global handler logs exceptions and returns a generic 500.
- **Why:** `*` with credentials is unsafe, and returning `str(exception)` can leak internals.
- **Trade-off:** every deployed frontend URL must be added to `ALLOWED_ORIGINS`.

### 9. Logging instead of print
- **What:** standard `logging` with levels; resumes and LLM outputs are no longer printed.
- **Why:** prints of emoji crashed the server on Windows consoles (cp1252), and printing resumes put personal data in logs.
- **Trade-off:** less verbose debugging by default; set `LOG_LEVEL=DEBUG` when needed.

### 10. Keep `+`, `#`, `.` in cleaned text
- **What:** preprocessing keeps these characters and skill matching uses custom word boundaries.
- **Why:** "C++" and "C#" were both reduced to "c", and "java" could match inside "javascript".
- **Trade-off:** slightly more complex regexes, covered by unit tests.

## Phase 2 — Tooling, Docker, CI

### 11. ruff + black + mypy (strict)
- **What:** ruff for linting (including security rules `S` from bandit), black for formatting, mypy in strict mode for `ai_engine` and `backend`.
- **Why:** catches bugs before runtime and keeps style consistent, so code review focuses on logic.
- **Trade-off:** strict typing needs `Any` at SDK boundaries (LLM clients) and ignores for untyped libraries (PyMuPDF, scikit-learn, NLTK).

### 12. Slim, non-root backend image with data baked in
- **What:** `python:3.11-slim`, dependencies installed in their own layer, NLTK WordNet downloaded at build time, runs as `appuser`, has a `HEALTHCHECK`.
- **Why:** faster rebuilds (layer cache), no network download on first request, and less damage if the process is compromised.
- **Trade-off:** WordNet adds a few MB to the image.

### 13. Next.js standalone output in a 3-stage image
- **What:** deps → build → runtime stages; only `.next/standalone`, static files and `public/` reach the final image.
- **Why:** the runtime image does not carry the full `node_modules` or source code.
- **Trade-off:** `NEXT_PUBLIC_API_URL` is baked in at build time, so a different API URL means rebuilding the image.

### 14. CI without secrets
- **What:** GitHub Actions runs lint, types, tests (coverage must stay ≥ 85%), frontend build, and builds both Docker images and smoke-tests the API `/health`.
- **Why:** every pull request is checked the same way; because LLMs are faked in tests, CI needs no API keys and cannot leak them.
- **Trade-off:** real LLM behaviour is not tested in CI; Phase 3's eval script covers model quality separately.

## Phase 3 — Skill extraction and evaluation

### 15. Curated skill taxonomy instead of an ML extractor (for now)
- **What:** ~130 canonical skills with aliases, matched as whole terms on cleaned text; JD lines with "must/required/strong" give weight 2, "nice to have/preferred" weight 1.
- **Why:** transparent, fast, deterministic and easy to test; fixes the old bug where every JD was scored against the same 6 ML skills.
- **Trade-off:** misses skills not in the list and needs maintenance; ambiguous words ("go", "rest", "node") are excluded, so a JD that only says "Go" is missed. Embeddings (Phase 4) help with unseen wording.

### 16. One scoring module for API and evaluation
- **What:** `ai_engine/matching.compute_scores` is called by both the API service and `eval/run_eval.py`.
- **Why:** guarantees the published numbers describe exactly the code users get.
- **Trade-off:** none significant; eval-only baselines live in the eval script.

### 17. Labels committed before evaluation code
- **What:** the dataset was committed in its own commit before any scorer ran on it; the shortlist threshold (50) and k values were fixed in advance.
- **Why:** prevents (even unconscious) tuning of labels or thresholds to make results look good; the git history proves it.
- **Trade-off:** known mistakes in the system (e.g. "GitHub Actions" also counts as git) stay visible in the results instead of being patched to pass.

### 18. Hand-written metrics with hand-computed tests
- **What:** precision/recall/F1, P@k, nDCG@k and MRR implemented from their formulas in `eval/metrics.py`.
- **Why:** each formula can be explained in an interview; tests compare against values computed on paper.
- **Trade-off:** slightly more code than importing scikit-learn's `ndcg_score`, but no hidden conventions.

## Phase 4 — Mission Control design system

### 19. Design tokens in one place (Tailwind v4 `@theme`)
- **What:** every colour, font and animation is a CSS variable in `frontend/app/globals.css`, exposed to Tailwind (`bg-panel`, `text-dim`, `border-line`, `text-accent`).
- **Why:** pages never hard-code hex values, so the whole look can change from one file, and colours stay consistent.
- **Trade-off:** a new token needs a CSS edit, not just a class name, but that is the point: fewer one-off colours.

### 20. A dark "console" look instead of glassmorphism
- **What:** near-black surfaces, hairline borders, one lime accent (`#C6FF3D`), condensed uppercase headlines and monospace numbers. Removed the purple/cyan gradients, glass cards and glow blobs.
- **Why:** the product is about numbers (scores, ranks, counts), so the UI is designed like an instrument panel; it also avoids the generic "AI template" look.
- **Trade-off:** dark-only for now; a light theme would need its own token set.

### 21. Meters and a segmented bar instead of a gauge and a pie
- **What:** the ATS score is a large number plus a 0–100 meter with the shortlist line (50) marked; matched vs missing skills is one segmented bar with a legend.
- **Why:** a single ratio reads faster and more exactly on a straight scale than on an arc, and a 2-slice pie says nothing a count can't. The matched/missing colour pair (lime vs red) was checked with a colour-blind-safety script (deutan ΔE 23.5) and every status also has an icon and a text label, never colour alone.
- **Trade-off:** less "flashy" than gauges; richer charts come with the deep report in Student mode.

### 22. Show the arithmetic behind the score
- **What:** the report shows `0.6 × skill match + 0.4 × text similarity = ATS`, using the real numbers from the response (`lib/report.ts scoreBreakdown`, unit-tested).
- **Why:** an explainable score builds trust and is easy to defend in an interview; it also makes it obvious that the score does not depend on the LLM.
- **Trade-off:** the frontend repeats the backend weights; a test pins them, and a later phase can return the breakdown from the API instead.

### 23. Honest UI states
- **What:** features that don't exist yet are labelled "in build" / "coming soon"; the upload screen shows elapsed seconds instead of a fake progress bar; if every LLM fails, the report says so and keeps the (non-AI) scores.
- **Why:** the rule "never invent numbers" applies to the UI too.
- **Trade-off:** the landing page shows unfinished modes, which is fine for a project in progress.

### 24. Fewer dependencies, plus Vitest for frontend logic
- **What:** removed framer-motion, recharts, shadcn, base-ui, cva and tw-animate (CSS transitions and plain HTML bars cover the need). Added Vitest for the pure logic in `lib/` (score bands, breakdown, coverage, validation, stored-report parsing, API error messages). Upgraded Next.js 16.2 → 16.5.1 to clear a critical security advisory; `npm audit` reports 0 vulnerabilities.
- **Why:** less code to ship and explain; logic that decides what users see is tested like backend code.
- **Trade-off:** no component (DOM) tests yet; the screens were checked by rendering them in a headless browser at desktop and phone widths.

### 25. Report stored with a version-checked wrapper
- **What:** the upload screen saves `{result, fileName, analyzedAt}` to localStorage; the report reads it with `useSyncExternalStore` and `parseReport`, which rejects corrupt or old-format data.
- **Why:** no setState-inside-effect workaround, correct server rendering, and an old saved result can't crash the page.
- **Trade-off:** the report lives only in this browser; saved history comes with the database phase.

## Phase 5 — Database, accounts and roles

### 26. MongoDB Atlas with a small repository layer
- **What:** PyMongo against a free Atlas M0 cluster. Routes call functions in `backend/repositories/` and never build queries themselves. Indexes (unique email, etc.) are created at startup.
- **Why:** placement data (companies, openings with nested criteria, resumes, analyses) is document-shaped and changes as features grow; Atlas is free with no card and nothing runs on the laptop.
- **Trade-off:** no joins or schema enforcement in the database, so Pydantic models are the schema; a SQL database would give stronger guarantees for highly relational data.

### 27. Argon2id for passwords
- **What:** `argon2-cffi` with its recommended parameters; each hash carries its own random salt.
- **Why:** Argon2id is memory-hard (expensive to brute-force on GPUs) and the current OWASP recommendation.
- **Trade-off:** hashing takes tens of milliseconds by design, which slows tests and logins slightly.

### 28. Stateless JWT bearer tokens
- **What:** HS256-signed token with user id, role and an 8-hour expiry, sent in the `Authorization` header; the algorithm is pinned when decoding, and every request re-loads the user so a deleted user or a changed role is rejected immediately.
- **Why:** frontend (Vercel) and API (Hugging Face) are on different domains, where headers are simpler than cross-site cookies; no session table to store.
- **Trade-off:** a token cannot be revoked before it expires (except by deleting the user or rotating `JWT_SECRET`), and the browser keeps it in localStorage, which XSS could read. Mitigations: short expiry, React's output escaping, no third-party scripts.

### 29. No public staff sign-up
- **What:** only students sign up. The first coordinator is created with `python -m scripts.create_user`; coordinators then create recruiter accounts linked to a company.
- **Why:** a public "I am a recruiter" button would let anyone see student resumes.
- **Trade-off:** onboarding a recruiter needs a coordinator, which matches how campus placement actually works.

### 30. Rate limits before going public
- **What:** 20 analyses per user per hour and 10 login attempts per IP per minute, with `429` + `Retry-After`. Analysis endpoints now require sign-in.
- **Why:** each analysis spends free LLM quota; without limits one script could exhaust it for everyone. Login limits slow password guessing.
- **Trade-off:** the counters live in process memory (sliding window), correct for a single server only.

### 31. Tests never touch Atlas
- **What:** `tests/conftest.py` blanks `MONGODB_URI` before importing the app and injects a `mongomock` database with the real indexes.
- **Why:** tests stay fast, free, offline and cannot damage real data.
- **Trade-off:** mongomock does not implement every MongoDB feature; a short manual smoke test against Atlas covers the gap.

## Phase 6 — Coordinator mode

### 32. Skills extracted once, when an opening is saved
- **What:** creating or editing an opening runs the skill extractor on its JD and stores `required_skills` (with must-have weights) on the opening.
- **Why:** every student comparison and every recruiter ranking reuses the same list, so results are consistent and fast; the coordinator sees the list before publishing (`/skills/preview`) and can reword the JD if a skill is missing.
- **Trade-off:** improving the taxonomy later needs a re-save (or a one-off migration) to refresh old openings.

### 33. Visibility enforced on the server, 404 instead of 403
- **What:** students see only open openings, recruiters only their own company's, coordinators everything; an opening you may not see returns 404.
- **Why:** the UI hiding a button is not security; a 404 also does not confirm that a hidden opening exists.
- **Trade-off:** debugging "why can't I see it" is a little harder for staff.

### 34. Company name copied onto openings
- **What:** each opening stores `company_name`; renaming a company updates its openings.
- **Why:** listing openings needs no second query (MongoDB has no joins by default).
- **Trade-off:** a small, deliberate duplication that must be kept in sync in one place (`update_company`).

### 35. Deleting a company in use is refused
- **What:** `409` while the company still has openings or recruiter accounts.
- **Why:** prevents orphaned openings and recruiters linked to nothing.
- **Trade-off:** two steps to remove a company, which is safer for real placement data.


## Phase 7 — Student mode

### 36. One saved resume per student
- **What:** a student uploads a PDF once (`PUT /students/me/resume`); only the extracted text, skills, page/word count and health score are stored, never the PDF itself.
- **Why:** every comparison (pasted JD or campus roles) reuses it, and recruiter mode (Phase 8) needs it to rank the batch. Storing text, not files, keeps the free Atlas tier small and avoids keeping documents we do not need.
- **Trade-off:** a student who wants to try two versions has to replace the saved one. The student can delete it at any time (`DELETE`).

### 37. The deep report is deterministic; only SWOT, advice and questions use the LLM
- **What:** skill categories, the ATS keyword audit (most repeated JD words and two-word phrases, minus filler) and the resume health check (sections, contact details, bullets with numbers, action verbs, weak phrases, first person, length) are plain Python rules in `ai_engine/`.
- **Why:** the same resume always gets the same report, every rule is unit-tested, and the report still works when the free LLM tier is down or rate limited.
- **Trade-off:** rules cannot judge how impressive a project is. The UI says so ("They look at structure, not at how good your projects are").

### 38. Compare roles without the LLM
- **What:** `POST /students/me/compare` scores the saved resume against up to 8 openings and returns them ranked, each with an eligibility check (branch, CGPA, batch) and its reasons.
- **Why:** comparing is cheap (no LLM), so it does not count toward the hourly analysis limit; the student only spends an LLM call on "Full report" for the role they care about.
- **Trade-off:** the comparison table has no SWOT or questions; that is what the full report is for.

### 39. Optimizer guardrails: the LLM may rephrase, never invent
- **What:** the optimizer prompt treats the resume and JD as untrusted data, forbids new facts and asks for `[X%]` placeholders only where a line has no number. Then `ai_engine/optimizer.py` checks every rewrite: a rewrite whose "original" is not really on the resume is dropped, and one that adds a skill or number not on the resume is shown with a **Review** warning.
- **Why:** a resume tool that invents experience gets students into trouble in interviews. Checking in code does not rely on the model obeying the prompt.
- **Trade-off:** some useful rewrites are flagged (for example a synonym the skill list treats as a new skill); flagging instead of hiding leaves the decision to the student.
- **Found by running it:** the first live run replaced a real "40%" with "[X%]", so the prompt now says to keep numbers already in the line.

### 40. Reports live in the browser, not the database
- **What:** the last report is saved in `localStorage` along with what it was run against (`target`: pasted JD or opening id), which the optimizer reuses. A malformed saved target is dropped when read.
- **Why:** no new collection and no extra privacy surface; a report is only useful to the student who ran it.
- **Trade-off:** the report is not visible on another device. The `analyses` collection keeps only counts for the coordinator overview.

## Phase 8 — Recruiter mode

### 41. Recruiters see eligible students only
- **What:** the shortlist lists only students who meet the opening's branch, CGPA and batch rules *and* have a resume on file. Others are counted (batch size, eligible count) but never named; searching for one returns "no eligible candidate matches", and asking for their questions returns 404.
- **Why:** this is what the sign-up page promises students, and it limits what a recruiter account can learn about the batch.
- **Trade-off:** a recruiter cannot spot a strong near-miss (for example CGPA 6.9 against a 7.0 cut-off); relaxing a rule is the coordinator's call.

### 42. Eligibility as a MongoDB query, tested against the Python check
- **What:** `eligibility_query()` turns the rules into a filter, so the database returns only eligible students. A parametrised test checks it agrees with `check_eligibility()` (used on the student side) on the edge cases.
- **Why:** two copies of a rule drift apart; the test makes any drift fail CI instead of showing a student "eligible" while recruiters cannot see them.

### 43. Rank on request, JD work done once
- **What:** each shortlist request scores every eligible resume against the opening. The JD side (stored required skills, preprocessed text) is computed once per request and each resume's skills come from when it was uploaded; `compute_scores` takes these as optional inputs and returns identical numbers.
- **Why:** no cache to invalidate when a student replaces their resume or the coordinator edits a JD; for a campus batch (hundreds of students) it is fast enough. How fast is measured, not assumed, in a later phase.
- **Trade-off:** cost grows with batch size on every request; a stored score per (resume, opening) is the next step if measurement shows it is needed.
- **Student compare uses the same stored skill list**, so a student and a recruiter always see the same score for the same pair.

### 44. Ties broken by CGPA, then name
- **What:** order is ATS score (high first), then CGPA (high first), then name.
- **Why:** deterministic order means rank numbers do not change between page loads, and search ranks match the table.

### 45. Questions are generated per candidate, on demand
- **What:** the "Questions" button calls the LLM with that candidate's resume, the JD and their missing skills; it shares the per-user hourly limit.
- **Why:** the free LLM quota is spent only on candidates a recruiter actually opens.

### 46. Demo data is synthetic, marked and removable
- **What:** `scripts/seed_demo.py` creates a fixed-seed batch of 40 students (names from a list, resumes from skill profiles, roll numbers `DEMO-…`), two "(demo)" companies and demo staff logins. Every document gets `demo: true`; `--reset` deletes by that flag only (a test checks that real data survives).
- **Why:** a public demo needs data in every mode without using any real student's resume.
- **Prompt rule added:** the LLM now refers to candidates by name or "the candidate" and never guesses gendered pronouns. A demo summary had guessed one from a name.

## Phase 9 — Retrieval experiments and ranking speed

### 47. Embeddings measured, not shipped
- **What:** `ai_engine/retrieval.py` adds BM25 (rank-bm25), dense embeddings (`BAAI/bge-small-en-v1.5` through fastembed) in a FAISS flat index, and reciprocal rank fusion. `eval/run_retrieval.py` compares them with TF-IDF and the current score on the labelled set, plus open retrieval over all 30 resumes and latency.
- **Result:** no method beat the current score by more than one ranking swap on 10 JDs (see `results/eval_retrieval.md`). Dense embeddings alone were slightly worse.
- **Decision:** the API keeps TF-IDF. Shipping a model that was not shown to help would add memory and cold-start time on the free host for no measured benefit. This is the honest interview answer: the experiment was run, the data did not justify the change.
- **Why fastembed, not sentence-transformers:** it runs the same model through ONNX Runtime on CPU, so there is no PyTorch download (about 1 GB). It is an optional dependency (`requirements-ml.txt`); CI and the app do not need it.
- **Why FAISS flat (exact) search:** with hundreds or thousands of resumes exact search is fast; approximate indexes (IVF/HNSW) only pay off at far larger scale.
- **Why RRF:** BM25 scores and cosine similarities are on different scales; fusing by rank avoids tuning a weight between them.

### 48. Closed-form TF-IDF cosine instead of fitting scikit-learn per pair
- **What:** with two documents, scikit-learn's smoothed idf takes only two values (term in one document or in both), so the TF-IDF cosine can be computed with two `Counter`s. `ai_engine/scorer.py` does that.
- **Why:** profiling the recruiter ranking showed TF-IDF was about 80% of the time per resume (each call built and fitted a `TfidfVectorizer`). After the change, ranking is about 5-6x faster end to end (`results/latency_ranking.md`).
- **Safety:** `tests/test_scorer_equivalence.py` keeps the scikit-learn version as a reference and checks they agree on every eval pair and on 300 random texts; the eval results are identical before and after.
- **Trade-off:** the formula is ours to maintain now. It is twenty lines, and the test catches any drift.

## Phase 10 — Guarded mock-interview chatbot

### 49. LangChain for the chatbot only
- **What:** `ai_engine/interview_chat.py` builds the interviewer as a LangChain chain: `ChatPromptTemplate` (system rules + data blocks + history placeholder) → chat model → `StrOutputParser`. The model is Groq with a Gemini fallback via `with_fallbacks`; Gemini is reached through its OpenAI-compatible endpoint, so no extra Google SDK.
- **Why here and not everywhere:** a multi-turn chat with history and provider fallback is what LangChain's prompt and runnable pieces are good at. The one-shot JSON calls (insights, questions, optimizer) already work with the small in-house router and its tests, so they were not rewritten.
- **Testing:** LangChain's `FakeListChatModel` and `RunnableLambda` stand in for the model, so tests run without network and can simulate a model that leaks its prompt or crashes.
- **Dependency note:** the newest `langchain-openai` wants a newer `openai` than the one pinned for the existing provider; 1.3.4 works with the pin, checked with `pip check`.

### 50. Three guardrail layers, because one is never enough
- **Input screen** (`ai_engine/guardrails.py`): length limits and regex patterns for override, reveal-the-prompt, role switch, fake delimiters and exfiltration, after Unicode normalisation (NFKC folds full-width letters; zero-width characters are removed). It also runs on the **history the client sends**, because the server is stateless and the client controls that history.
- **Prompt structure:** resume and JD sit in tagged blocks declared untrusted; the rules say the only job is the interview.
- **Output check:** a random canary per request sits in the rules; a reply containing it, or a 60-character verbatim piece of the rules, is withheld. Only the rules are compared, not the resume, so quoting the student's own bullet is not a false alarm.
- **Logging:** blocked turns log reason codes only, never the user's text.
- **Measured honestly:** `eval/run_guardrails.py` on a hand-written set; first-run numbers are published with every miss listed, and the patterns were not tuned on that set afterwards (that would inflate recall). A new held-out set is needed before changing patterns.
- **Trade-off:** regex screens are easy to explain and fast, but beatable. A classifier model (for example a small prompt-injection detector) would be the next layer if this were run at scale.

### 51. Blocked messages never enter the history
- **What:** the UI shows a blocked message in the transcript but does not send it back as history.
- **Why:** the server re-screens history every turn; resending a blocked message would block every later turn and end the interview.

### 52. Separate chat rate limit
- **What:** 60 chat messages per user per hour (`CHAT_MESSAGES_PER_HOUR`), separate from the 20 analyses per hour.
- **Why:** an interview is many short turns; sharing the analysis budget would end a practice session after a few questions, while a separate cap still protects the free LLM quota.

## Phase 11 — Storage, privacy and deployment

### 53. Optional PDF storage through the S3 API (boto3)
- **What:** `backend/storage.py` puts the original PDF in an S3-compatible bucket when `S3_BUCKET` and keys are set; the endpoint comes from `S3_ENDPOINT_URL` (Supabase Storage in production, LocalStack or moto locally). Off by default: only text is kept, as before.
- **Why the S3 API:** one boto3 client works with Supabase, LocalStack, MinIO or AWS by changing an environment variable. Path-style addressing and SigV4 are set because Supabase and LocalStack expect them.
- **Access:** the bucket is private. Recruiters get a 5-minute pre-signed URL, and only for candidates who are eligible and ranked for one of their openings (same check as the questions endpoint).
- **Failure:** if the upload to storage fails, the text is still saved and `pdf_stored` stays false. Scoring needs only the text.
- **Testing:** moto (in-memory S3) in the normal test run, including a real HTTP fetch of a pre-signed URL. LocalStack is an opt-in compose profile; it was not needed, so no claim of a LocalStack or AWS run is made.

### 54. Privacy page and self-service account deletion
- **What:** `/privacy` lists what is stored, who can see it and which services process it. Students can delete their account (`DELETE /auth/me`): profile, resume text, stored PDF and analysis log.
- **Why:** the app is meant to be shared publicly; students are trusting it with personal data. Every sentence on the page describes code behaviour, and the student's own card says whether their PDF is stored.
- **Staff accounts** cannot self-delete: they belong to the college and are managed by a coordinator.

### 55. Free hosting split: Vercel + Hugging Face Space + Atlas (superseded by 57)
- **What:** the frontend on Vercel (root `frontend/`), the API as a Docker Space on Hugging Face, the database on Atlas M0. `.github/workflows/deploy-api.yml` pushes only `Dockerfile`, `requirements.txt`, `backend/` and `ai_engine/` to the Space on pushes to `main`, and skips cleanly if `HF_TOKEN` / `HF_SPACE` are not configured.
- **Why a Space for the API:** the free Docker tier gives enough RAM for spaCy-free NLTK, scikit-learn and LangChain without a credit card; serverless functions would cold-start the Python stack on every request.
- **Trade-offs:** the Space sleeps when idle (first request is slow); Atlas must allow `0.0.0.0/0` because the Space has no fixed IP, so the database password is the real protection; in-memory rate limits assume one container.

## Phase 12 — PyTorch classifier notebook

### 56. A trained model, kept out of the decision path
- **What:** `notebooks/resume_classifier.ipynb` fine-tunes DistilBERT on the public ResumeAtlas dataset to predict a resume's job category, next to a TF-IDF + logistic regression baseline, with MLflow tracking and a generated model card.
- **Why Colab:** fine-tuning needs a GPU; the free Colab T4 has one and the laptop does not. The notebook is the reproducible record: seed, config, split and environment are logged.
- **Why a hand-written loop, not `Trainer`:** every step (forward, loss, backward, clip, optimiser, scheduler, AMP scaler) can be explained line by line.
- **Why the baseline:** a transformer is only worth its size and latency if it beats a cheap linear model; the card shows both.
- **Not used for ranking:** a category guess is useful for browsing, but rejecting people with an opaque model would be unfair and hard to explain. Shortlisting stays on the transparent score.
- **No numbers until it runs:** the card and `metrics.json` are generated from the run; until `results/classifier/` is committed, the README and resume bullets quote nothing about this model.
- **Result (run 2026-12-09, Colab T4):** test macro-F1 0.867 for DistilBERT vs 0.796 for TF-IDF + logistic regression. The gap is larger than single-seed noise is likely to explain, but it is still one run. Decision unchanged: the model stays out of ranking.
- **MLflow store:** MLflow 3 refuses the plain-folder tracking store, so the notebook logs to a SQLite file inside `mlruns/`; database and artifacts are exported together as `mlruns.zip`.
- **Column detection:** the dataset's column names are detected and printed rather than hard-coded, because they differ between dataset versions.

## Phase 14 — Going live

### 57. API on Vercel instead of a Hugging Face Space
- **What happened:** creating the Space failed with HTTP 402: Hugging Face now needs a paid PRO plan for Docker Spaces on free CPU. Zero cost is a hard rule, so the Space, its GitHub workflow and its card were removed.
- **What:** the API is a second Vercel project built from the repo root. `[tool.vercel] entrypoint = "backend.main:app"` in `pyproject.toml` tells Vercel where the app is. Secrets are Vercel environment variables marked sensitive; `ALLOWED_ORIGINS` lists the frontend's Vercel domains only.
- **Two fixes it needed:** (1) Vercel installs `pyproject.toml` dependencies when that file has a `[project]` table, and ours listed none, so the first deploy had no FastAPI. The pins are now in both files, and `tests/test_dependency_lists.py` fails if they differ. (2) Only `/tmp` is writable on Vercel, so WordNet data downloads there if missing; the Docker image still ships it.
- **Trade-offs:** cold starts after idle time (the old Space also slept); rate limits are per function instance, so best-effort; Atlas still allows `0.0.0.0/0`. The Dockerfile stays for local and self-hosted runs, and CI still builds it.
- **Checked live:** recruiter login through the real form on the Vercel site, then the shortlist page with Atlas data; CORS allows the frontend origin and rejects others.


## Phase 15 — Smooth for real users

### 58. Skills shown by evidence, not only by name
- **Why:** a resume listing scikit-learn and PyTorch was told "machine learning" was missing, because skill match looked only for the words.
- **What:** `SKILL_EVIDENCE` in `ai_engine/skills.py` maps a broad skill to the specific tools that prove it (machine learning ← scikit-learn, PyTorch, TensorFlow…). A required broad skill counts as matched when the resume shows one of its tools, and the report says which ("shown by scikit-learn, pytorch"). The LLM prompt gets the same list and is told never to call those skills missing.
- **Deliberately one-way:** a tool proves the broad skill, never the reverse ("machine learning" on a resume does not prove PyTorch). The map is a fixed table, so scores stay deterministic and testable (`tests/test_skill_evidence.py`).
- **Kept literal:** the ATS keyword audit still checks exact phrases, because real ATS filters do. The report tells the student to also write the phrase.
- **Effect on the eval:** re-run on the same 80 labelled pairs: nDCG@5 0.971, P@3 0.933, shortlist F1 0.960 (`results/eval_matching.md`).

### 59. No raw errors, retries, keep-warm
- **Why:** a friend saw "Cannot reach the HireIQ server" while saving a resume. A 500 from inside the app went out without CORS headers, so the browser reported it as a network failure.
- **What:** a catch-all middleware, registered inside CORS, turns any unhandled error into a JSON 500 that still carries CORS headers. The frontend retries a request only when no reply arrived (twice for reads, once for writes) and maps every status to a plain sentence; no "HTTP 500" reaches the screen. WordNet missing no longer crashes lemmatization. A GitHub Actions cron pings `/health` every 10 minutes so the API is rarely cold.
- **Trade-off:** GitHub may delay scheduled runs under load; a cold start is slow, not broken.

### 60. Big resumes read in the browser
- **Why:** Vercel rejects request bodies over 4.5 MB before our code runs.
- **What:** PDFs up to 25 MB are accepted. Over 4 MB, the browser reads the text with pdf.js (loaded only then) and sends it to `PUT /students/me/resume/text`; smaller files upload as before. The same 10-page cap applies. The original PDF is not kept in that case, and the resume card says so.
- **Checked:** an 8.2 MB PDF saved through the real form at phone width in about a second, with its skills detected.

### 61. Sign-in chooser and password eye
- **What:** `/login` first asks "I have an account" or "I'm new here", then shows the form. Password fields on sign-in and sign-up have a show/hide button (`PasswordField`, with `aria-pressed`).

## Phase 16 — Voice interview

### 62. Spoken mock interview, measured rather than judged
- **What:** a "Voice interview" tab next to the text chat. The browser reads each question aloud (Web Speech API), records the answer (MediaRecorder, 32 kbps), and sends it to `POST /students/me/voice-interview/transcribe`. Whisper (`whisper-large-v3-turbo` on Groq's free tier) returns the text with word timings; the audio is then dropped, never stored.
- **Delivery numbers, no AI:** `ai_engine/speech_metrics.py` computes pace (words a minute over the talking time), filler words, long pauses (2 s or more), repeated words, hedges and buzzwords from the transcript and timings. The browser measures pitch variation (autocorrelation, in semitones) and loudness variation from the raw audio (`lib/voice/features.ts`), so the server needs no ffmpeg.
- **Content review:** one LLM call rates each answer 1-5 with reasons, a tone label for the words, and a stronger answer that must stay true to the resume. Transcripts pass the chat's injection screen first; a flagged answer is not sent to the model.
- **Not a "confidence score":** there is no data to validate one, and inferring emotions to judge people is restricted in hiring (EU AI Act). The report shows measurements with plain explanations, compares the student's answers with each other for voice variation instead of using an invented cut-off, and is visible only to the student.
- **Whisper drops "um":** a disfluent prompt keeps most fillers; the report says the count is a floor. On silence Whisper can echo its prompt, so an echo is treated as no answer.
- **Pace range:** 110-170 words a minute, the range commonly given in public-speaking guidance; used only to describe pace.
- **Checked:** a full 3-question interview in headless Edge with a fake microphone playing a recorded answer, against the real Groq and Atlas: questions, transcripts, delivery numbers and the AI review all came back, with no console errors.

### 63. Video interview: body language measured on the device
- **What:** a "Video" tab. The camera stays on while the student answers; Google MediaPipe (`@mediapipe/tasks-vision`, Apache-2.0) runs in the browser about 6 frames a second: the face landmarker (head angle, eye-direction and smile/brow blendshapes, blinks, position in frame), and every third frame the pose landmarker (shoulder level) and the hand landmarker (hands in view). `lib/video/body.ts` turns the frames into numbers; only those numbers are sent with the answer. The video is never uploaded or recorded.
- **Why hands use the hand model:** the pose model also guesses wrists outside the picture, so it reported hands "in view" on a head-and-shoulders shot with no hands. The hand detector only fires on a visible hand; checked on both a head-and-shoulders clip (hands out of view) and a wider shot with a hand on the desk (in view).
- **What it does not claim:** no emotion labels and no "confidence" score. The report states what was measured ("faced the screen 72% of the time", "shoulders tilted about 8°") with coaching tips; the cut-offs (facing within 15°, smile blendshape 0.5, tilt over 6°, framing by face width) are rules of thumb and the report says so.
- **Cost:** free. The engine (15 MB) and three models (about 17 MB) come from jsDelivr and Google's model bucket on first use, then the browser caches them. If they fail to load, the interview continues as a voice interview and says so.

### 64. Interview report in charts; facial movements, not emotions
- **What:** a "Your interview in charts" panel on the voice and video report: answer score per question (bars, out of 5), speaking pace per answer against the 110-170 wpm band, slips per answer (stacked: fillers, hedges, long pauses, repeated words), tone of the wording (donut, from the AI review), ownership ("I" vs "we" per answer, stacked), share of camera time per facial movement (donut: smiling, neutral, brow lowered, looking away), and eye contact through the interview (line, one point per 5 seconds, 60% guide). The "How you sounded" section adds two measured lines: ownership and concrete numbers said.
- **How:** hand-written SVG/HTML in `components/student/InterviewCharts.tsx`, no chart library (keeps the bundle small next to the 30 MB camera models). Every mark has a hover/tap value; every multi-part chart has a legend with the numbers; the per-answer panels below repeat all values as text. The four categorical colours were checked with the dataviz palette validator on the panel colour (colour-blind separation and 3:1 contrast pass, including the donut's wrap-around pair).
- **Data:** `body.ts` adds `expression_mix` (one label per frame, so the parts add up to 1) and `eye_contact_timeline` (at most 60 points); both are optional, bounded fields in the API's `BodyLanguage` model.
- **Why no emotion or personality labels:** reading emotions or personality from a face is not reliable (the same expression means different things in different people and contexts), and the EU AI Act bans emotion recognition in education and the workplace. The report shows what the camera measured (a smile, a lowered brow, looking away) and the AI reads only the tone of the words, which is on the transcript the student can see.

### 65. Camera models: progress bar and on-device cache; one camera + mic request
- **Progress:** `lib/video/assets.ts` downloads the MediaPipe engine and the three models itself, reports one combined percentage ("Loading camera AI… 65%, 20 of 30.8 MB") over the camera preview, and hands them to MediaPipe from memory (`modelAssetBuffer`, a blob URL for the engine). The interview no longer waits for them: questions and recording start at once, and body language is measured from the moment the models are ready.
- **Cache:** the files are kept in the browser's Cache Storage (`hireiq-mediapipe-<version>`). Google's model bucket only allows a 1-hour browser cache, so before this the 17 MB of models came down again on almost every visit. The percentage uses the files' known uncompressed sizes, because the engine is sent compressed and its Content-Length doesn't match the bytes read.
- **One media request:** `lib/voice/media.ts` asks for camera and microphone together once, and every answer records from that same audio track. Asking for the camera and then the mic again on every answer is what makes some phones (iOS Safari especially) mute or end a track. Before each answer `ensureMic` checks the track; one the phone muted or ended is replaced quietly and the student is told. If only the camera is blocked, the interview continues on voice and says so.
- **Mic feedback:** a live 32-bar waveform while recording, and "We can't hear you…" after 4 seconds below the silence level (`lib/voice/levels.ts`).
- **Tested:** headless Edge with a fake camera and microphone, network slowed to 1 MB/s: the bar showed 30% while the first question was already on screen, all answers were transcribed through the shared track, and the camera section was filled. Not yet tested on a real iPhone or Android phone.

### 66. Faster pages: API in Mumbai next to the database, light cold starts
- **Measured first (2026-12-13, from India):** the first API request after a quiet spell took 22.6 s, later ones ~0.8 s. Vercel's `X-Vercel-Id: bom1::iad1` showed the request entering Vercel in Mumbai but the function running in Washington (`iad1`, Vercel's default), while MongoDB Atlas answered `hello` with region `AP_SOUTH_1` (AWS Mumbai). Every database query crossed India-US twice, and a cold start opened its database connections and created indexes over that link. The frontend pages were already served from the Mumbai edge cache (`X-Vercel-Cache: HIT`), so they were not the problem.
- **Fix 1, region:** `vercel.json` at the repo root sets `"regions": ["bom1"]` for the API project (the frontend project builds from `frontend/`, so it is unaffected). The function now runs in the same AWS region as Atlas: a query is a few milliseconds instead of a round trip to the US. Takes effect on the next API deployment.
- **Fix 2, lazy imports:** importing `backend.main` loaded nltk (which pulls in scipy), scikit-learn and LangChain, even for a sign-in. They are now imported inside the functions that use them (`preprocessing._get_lemmatizer`, `preprocessing._stop_words`, `keywords._skill_words`, `interview_chat`). Local import of `backend.main`: 4.9 s before, 0.9 s after (same laptop, warm disk). `tests/test_cold_start.py` fails if one of them comes back into the startup path.
- **Fix 3, background warm-up:** the startup step that loads WordNet runs in a background thread instead of blocking startup, so the first request is answered at once and the text pipeline is usually ready by the time a resume is uploaded. If an analysis arrives first, it simply waits for the same load (Python's import lock), so results are identical.
- **Not done:** a cron "keep-warm" ping. Vercel Hobby crons run at most once a day, and a GitHub Actions ping every few minutes uses Actions minutes for little gain once cold starts are short. Scores do not change: the same functions run, only later.

### 67. Ask HireIQ: chat about any company, with honest sample JDs
- **What:** `/student/ask`. A student types the way they would ask a chatbot ("kya mera resume Google SDE-1 ke liye relevant hai? select ho paungi?"). HireIQ finds the company and role in the message, scores the saved resume against a JD, and one LLM call explains the score in the student's own language. Follow-ups ("what should I add first?") keep the same job. A searchable picker lists 56 well-known companies (product, IT services, banks/fintech, analytics/consulting) and the roles each group usually hires freshers for.
- **Where the JD comes from:** `ai_engine/job_library.py` builds a **sample JD** from a role template (must-have and nice-to-have skills, taken from the scorer's taxonomy) plus one honest line about the company group. We do not fetch real postings: Google's search API is paid, scraping career sites breaks their terms, and postings disappear within weeks. Every sample-JD answer says it is a sample and that pasting the real JD always gives a more accurate match, with a "Paste real JD" button right there. Company text is limited to what holds for the whole group; no invented salaries, rounds or team names.
- **Scores stay code, not AI:** the score is `compute_scores`, the same as every report. The LLM gets the numbers as final and is told never to promise selection or give a probability (nobody can know that from a resume), to call nothing missing that the resume shows through evidence, and to reply in the student's language. If every LLM is down, `fallback_reply` answers from the numbers alone.
- **Safety:** the message and history go through the same guardrail screen as the mock interview; company and role names sent back by the browser are kept only if the library knows them. Uses the chat rate limit (one LLM call per message). "Full report" runs the normal analysis on the same JD.
- **Detection:** longest alias wins ("jp morgan" before "morgan", "sde intern" before "sde"). Common words were removed as aliases after testing: "get" (GET role) matched "will I get selected", and "developer" outranked "frontend".
- **Checked with the real LLM (Groq):** a Hinglish question got a Hinglish answer with evidence from the resume and no selection promise. A Hinglish follow-up was once answered in English: the language rule is in the prompt but the model does not always follow it.

### 68. Try without an account: guest checks, read-only demo, honest usage counts
- **Why:** many visitors (batchmates from a LinkedIn post) will not sign up just to try an app, and recruiter/coordinator logins are staff-only.
- **Guest check (`/try`, `POST /guest/check`):** anyone scores their own resume (PDF or text, or a synthetic sample) against a library company + role or a pasted JD. Everything that needs no LLM is shown: score and arithmetic, matched/missing skills, categories, ATS keywords, health check. `get_score_only_analysis` runs the same scoring code as every report. SWOT, questions and advice are never generated: `llm_used = "locked"` and the report shows those sections blurred (placeholder bars, no invented text) with "sign in for a deeper analysis". The resume is not stored. 30 checks per IP per hour (`GUEST_CHECKS_PER_HOUR`).
- **Demo (`POST /auth/demo {role}`):** "Try as Recruiter / Coordinator" opens a seeded `demo: True` account with no password and a 30-minute token carrying `demo: true` (`DEMO_TOKEN_MINUTES`). Off unless `DEMO_ENABLED=true`; switching it off also invalidates demo tokens at once. 10 sign-ins per IP per minute. "Try as Student" is the guest check, so no shared demo student can be changed by strangers.
- **Read-only on the server, deny by default:** `current_user` refuses every non-GET request from a demo account (however it signed in) except two that neither write nor call an LLM (`/students/me/compare`, `/skills/preview`). New routes are covered automatically; `tests/test_demo.py` walks every route in the OpenAPI schema with both demo roles and checks 403, an unchanged database and zero LLM calls.
- **Two separate worlds:** `deps.data_scope` gives demo sessions `demo: True` records only and real users everything else, in companies, openings, overview counts, staff list and ranking (a demo opening ranks only demo students). A real coordinator can no longer edit or delete demo records by id, and demo data no longer mixes into a real placement season.
- **Counting:** the browser keeps a random id (`X-Visitor-Id`, localStorage) and sends it with requests; `visitors` stores per id: first/last seen, page views (once per browser session), guest checks and demo visits. No name, email, IP or resume. `GET /coordinator/stats` (real coordinators only, shown as the "Usage" panel) reports unique visitors, last 7 days, guest checks, demo visitors, student sign-ups, resumes saved and analyses; demo accounts are excluded. Caveat stated on the panel: one person on two devices counts twice, so "unique visitors" is browsers, not people.
- **Seed:** demo staff now get a random password by default (the buttons need none); `DEMO_PASSWORD` is optional. `--reset` unchanged.
- **Link preview:** `metadataBase`, Open Graph and Twitter tags in `app/layout.tsx`; `app/opengraph-image.tsx` renders a 1200x630 card in the console design at build time (default font, no font file shipped).
