# Deploying HireIQ for free

Live: frontend https://hireiq-campus.vercel.app, API https://hireiq-campus-api.vercel.app (`/docs`, `/health`).

Everything below uses free tiers that need no credit card. Three pieces:

| Piece | Host | Free tier notes |
|---|---|---|
| Database | MongoDB Atlas M0 | 512 MB storage, shared cluster |
| API (FastAPI) | Vercel Hobby, Python function in `bom1` (Mumbai, set in `vercel.json`) | cold start after idle time; keep it in the same region as the Atlas cluster (decision 66) |
| Frontend (Next.js) | Vercel Hobby | for personal, non-commercial projects |
| PDF storage (optional) | Supabase Storage | S3-compatible API; leave off to store resume text only |

Check each provider's current free-tier terms before relying on them. (Hugging Face Docker Spaces were the first plan; they now need a paid plan, see decision 57.)

## 1. Database (Atlas)

1. Create a free M0 cluster and a database user (Atlas UI → *Database Access*).
2. *Network Access* → add `0.0.0.0/0`. Vercel functions have no fixed IP, so Atlas cannot allow-list them. The database user's strong password is then the protection; never reuse it.
3. Copy the `mongodb+srv://...` connection string. It is a secret: it goes into Vercel's environment variables only.

## 2. API (Vercel project from the repo root)

1. vercel.com → *Add New Project* → import the GitHub repo → name it e.g. `hireiq-api`. Leave **Root Directory** empty (repo root). Vercel detects FastAPI from `[tool.vercel] entrypoint = "backend.main:app"` in `pyproject.toml` and installs `pyproject.toml`'s dependencies (kept identical to `requirements.txt` by a test).
2. *Settings → Environment Variables* (Production). Mark the first four **Sensitive**:
   - `MONGODB_URI`: from step 1
   - `GROQ_API_KEY`, `GEMINI_API_KEY`: free keys from console.groq.com and aistudio.google.com
   - `JWT_SECRET`: a long random string, not the one in your local `.env`:
     `python -c "import secrets; print(secrets.token_urlsafe(48))"`
   - `MONGODB_DB`: `hireiq`
   - `LLM_PROVIDERS`: `groq,gemini`
   - `ALLOWED_ORIGINS`: the frontend's URLs, comma-separated, no trailing slash
   - `DEMO_ENABLED`: `true` to show the "Try as Recruiter / Coordinator" demo (needs step 5's `seed_demo`). Leave unset to switch it off. Guest checks (`/try`) work either way.
3. Deploy (or redeploy after adding variables: they apply to new deployments only).
4. Check `https://<api-project>.vercel.app/health` returns `{"status":"ok"}`.
5. Create the first coordinator from your laptop. The script talks to Atlas directly; it needs `MONGODB_URI` in your local `.env`:
   ```powershell
   python -m scripts.create_user --name "T&P Cell" --email tnp@college.edu
   ```
   Optional demo data: `python -m scripts.seed_demo` (remove it later with `--reset`).

The same steps work from the terminal with the Vercel CLI (`npx vercel login`, `vercel env add NAME production --sensitive`, `vercel deploy --prod`).

## 3. Frontend (Vercel)

1. vercel.com → *Add New Project* → import the same repo again → name it e.g. `hire-iq`.
2. **Root Directory:** `frontend`. **Framework Preset:** Next.js. If Vercel guessed FastAPI (it sees the Python files at the root), change it.
3. Environment variable: `NEXT_PUBLIC_API_URL` = the API URL from step 2 (no trailing slash). It is read at build time, so redeploy after changing it.
4. Every push to `main` redeploys both projects; pull requests get preview URLs. A preview URL is a different origin, so add it to the API's `ALLOWED_ORIGINS` if you want previews to reach the API.

## 4. Optional: PDF storage (Supabase)

1. supabase.com → new project → *Storage* → create a **private** bucket, e.g. `hireiq-resumes`.
2. *Project Settings → Storage → S3 connection*: enable it, note the endpoint and region, and create an access key pair.
3. Add API environment variables (sensitive): `S3_ENDPOINT_URL`, `S3_REGION`, `S3_BUCKET`, `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY`.
4. New uploads then keep the PDF; recruiters get a 5-minute signed link for eligible candidates. With these unset, only text is stored and the privacy page says so per student.

Local development without Supabase: tests use moto (in-memory S3, no Docker). LocalStack is available as an opt-in compose profile (`docker compose --profile storage up localstack`) if you want a real S3 API locally; it was not needed for the tests.

## Before you share the link publicly

- Rate limits are on by default: 20 AI analyses and 60 chat messages per user per hour, 10 login attempts per minute per IP (`ANALYSES_PER_HOUR`, `CHAT_MESSAGES_PER_HOUR`).
- Limits are kept in memory. Each Vercel function instance has its own counters, so they are best-effort; a shared store such as Redis would make them exact.
- The free LLM tiers have their own daily limits; when they run out, scores still work and AI sections show a clear "unavailable" message.
- The `/privacy` page states what is stored. Update it if you change what the app keeps.
- Rotate any key that was ever pasted into a chat, a screenshot or a commit.
