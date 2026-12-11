# Interview prep: 15 questions about HireIQ

Answers are short on purpose: say the first two sentences, then go deeper only if asked. Every number comes from a file in `results/` that a script regenerates; say which one if someone asks "how do you know?".

---

### 1. Walk me through the system in two minutes.
Three roles share one FastAPI backend and a Next.js frontend. Students save a resume once, then compare it with a pasted JD or with campus roles; they get a score with its arithmetic, a rule-based report, AI insights, a rewrite helper and a guarded mock interview. Coordinators post companies and roles; skills are extracted from each JD when it is saved. Recruiters see only eligible students for their company's roles, ranked, with search and per-candidate questions. MongoDB Atlas stores the data, Groq with a Gemini fallback provides the LLM, and the AI code lives in `ai_engine/`, which never imports web code. *(docs/ARCHITECTURE.md)*

### 2. How is the score computed, and why not just ask the LLM?
`0.6 × weighted skill match + 0.4 × TF-IDF cosine`. Skills come from a taxonomy with aliases; skills on a must-have line count double. A skill also counts when the resume shows it through tools: scikit-learn and PyTorch show machine learning even if those words never appear. That map is reviewed by hand and works one way only ("machine learning" never proves PyTorch). The ATS keyword audit stays literal on purpose, because real ATS filters match exact words, so the report also tells the student to write the phrase. If the JD names no known skill, the score is the cosine alone. I kept the LLM out of scoring because the same resume must always get the same score, the UI can show the arithmetic, and a recruiter can defend a shortlist. The LLM only writes text around the numbers. *(ai_engine/matching.py, decision 37)*

### 3. How did you evaluate it?
I hand-labelled 80 resume–JD pairs (10 JDs × 8 candidates, grades 0/1/2) and committed the labels **before** running any scorer, so I could not tune labels to results. Metrics: P@3, nDCG@5, MRR for ranking, and shortlist F1 at the fixed 50 line. The old fixed-skill version had shortlist F1 0.143; reading skills from the JD raised it to 0.960, with nDCG@5 0.971. Caveat I always state: the set is synthetic and written by me, so it is a method comparison, not real-world accuracy. *(results/eval_matching.md)*

### 4. Did you try embeddings? Why is it still TF-IDF?
Yes: BM25, `bge-small` embeddings in a FAISS index, and reciprocal rank fusion, all compared on the same set. Nothing beat the current score by more than one ranking swap across 10 JDs (best nDCG@5 0.974 vs 0.971), and dense embeddings alone were slightly worse (0.947). With no measured gain, I did not ship a 70 MB model to a free CPU host. The experiment stays in the repo so the question can be re-asked with real data. *(results/eval_retrieval.md, decision 47)*

### 5. Tell me about a performance problem you found and fixed.
Ranking a batch was slow. Profiling one resume showed TF-IDF was about 80% of the time, because scikit-learn fitted a new vectorizer for every pair. With two documents, smoothed IDF has only two possible values, so I wrote the cosine in closed form with two `Counter`s. A test compares it with scikit-learn on every eval pair and on 300 random texts, and the eval results stayed identical. Ranking 1000 resumes went from 5826 ms to 1175 ms on my laptop, about 5×. *(results/latency_ranking.md, tests/test_scorer_equivalence.py)*

### 6. How do you stop prompt injection in the chatbot?
Three layers, because each one alone is beatable:
1. **Input screen:** regex patterns after Unicode normalisation. It also runs on the history the browser sends back, because the server is stateless and the client controls that history.
2. **Prompt structure:** resume and JD sit in blocks the rules declare untrusted.
3. **Output check:** a random canary per request; a reply containing it, or a verbatim piece of the rules, is withheld.

On a hand-written set of 40 attacks and 40 benign messages, the input screen has precision 0.967 and recall 0.725. I published the misses and did not tune the patterns on that set. In a live test, the model refused one of the missed attacks on its own. *(results/eval_guardrails.md, decision 50)*

### 7. Why did you use LangChain only for the chatbot?
A multi-turn chat with a history placeholder and provider fallback is exactly what its prompt templates and `with_fallbacks` do well. The one-shot JSON calls already had a small, tested router, so rewriting them would add a dependency without a benefit. LangChain also has fake chat models, so the tests can simulate a model that leaks its prompt or crashes. *(decision 49)*

### 8. How does authorisation work? Why 404 instead of 403?
JWT bearer tokens (HS256 pinned, 8-hour expiry) with Argon2id password hashes. Every request reloads the user and checks the role, so a deleted user's token stops working. Object-level checks run on the server: a recruiter can only load their own company's openings, and only eligible candidates. Anything hidden returns 404, so the API does not even confirm it exists. Hiding a button in the UI is not security. *(backend/deps.py, decision 33)*

### 9. A recruiter should only see eligible students. How do you guarantee that?
The eligibility rules become a MongoDB filter, so ineligible students never leave the database. The same rule exists in Python for the student side, and a parametrised test checks the two agree on edge cases. Search and the questions endpoint use the same ranked list, so searching for an ineligible student returns "no match" and asking for their questions gives 404. *(services/ranking.py, decisions 41-42)*

### 10. Why MongoDB, and how did you model it?
The data is document-shaped: an opening carries its JD, eligibility and extracted skills together. Atlas has a free tier with no card. I copy `company_name` onto openings so listing needs no join, and keep it in sync in one function. Indexes match the queries: unique email, (role, batch_year) for eligibility, unique `user_id` on resumes. Tests use mongomock, so they never touch the real database. *(decision 34, docs/ARCHITECTURE.md §3)*

### 11. What happens when the LLM is down or out of free quota?
The router tries Groq, then Gemini; if both fail it returns a safe placeholder. Scores and the rule-based report never depend on the LLM, so the user still gets a complete result plus a clear "AI unavailable" note. The chatbot returns an `unavailable` status rather than an error. Per-user hourly limits protect the free quota in the first place. *(ai_engine/llm_router.py, decisions 37, 52)*

### 12. How do you test code that calls LLMs, a database and S3, for free?
Fakes at each boundary: fake providers and LangChain fake models for LLMs, mongomock for MongoDB, moto for S3 (including fetching a real pre-signed URL). CI needs no secrets. There are 185 backend tests with 90% coverage (CI fails below 85%), and 63 Vitest tests for frontend logic. I also use equivalence tests (fast TF-IDF vs scikit-learn, Mongo filter vs Python rule) and a reproducibility test: the published guardrail numbers must equal a fresh run.

### 13. The resume optimizer uses an LLM. How do you stop it from inventing experience?
Code checks every rewrite, not just the prompt. A rewrite whose "original" line is not actually on the resume is dropped. A rewrite that adds a skill or a number not on the resume is shown with a Review warning. `[X]` placeholders are allowed for metrics only the student knows. The first live run replaced a real "40%" with "[X%]", so I added a rule to keep existing numbers. *(ai_engine/optimizer.py, decision 39)*

### 14. You trained a PyTorch model. What does it do and why isn't it in the product?
The Colab notebook fine-tunes DistilBERT to predict a resume's job category on the public ResumeAtlas dataset. It uses a hand-written training loop (AdamW, warm-up, gradient clipping, mixed precision), a TF-IDF + logistic regression baseline, MLflow tracking, and a model card generated from the run. On 1,813 held-out test resumes in 43 categories it reached **0.872 accuracy and 0.867 macro-F1**, against 0.795 and 0.796 for the baseline. Training took 187 s on a free T4. It is not used for ranking, because rejecting people with an opaque model is unfair and hard to explain.

Caveats to volunteer:
- One seed only.
- 86% of resumes were cut at 256 tokens, which is the next thing I would test.
- The weakest classes are ones that overlap: Management vs PMO, and React vs Java/Python developer.

*(results/classifier/MODEL_CARD.md, decision 56)*

### 15. What would you change to serve 100× more users?
In order:
1. Store a score per (resume, opening) instead of ranking on request.
2. Move rate limits to Redis so several containers share them.
3. Queue LLM calls and stream results.
4. Build a held-out evaluation set of real, consented resumes before claiming any accuracy.

The free hosting choices (serverless cold starts, per-instance rate limits, Atlas open to all IPs) are fine for a campus demo but would change for production. *(docs/ARCHITECTURE.md §7)*

---

## Questions to expect back, and honest answers
- **"Is 0.96 F1 real?"** On my synthetic 80-pair set, yes, and reproducible with `python -m eval.run_eval`. On real resumes it is unmeasured.
- **"What would you do differently?"** Collect a small real evaluation set first; I would have learned more from 50 real pairs than from tuning on synthetic ones.
- **"What was hardest?"** Keeping claims honest: every number had to come from a script, and some results (embeddings, guardrail recall) were less flattering than expected. I published them anyway.
