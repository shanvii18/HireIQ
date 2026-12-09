# Deploying HireIQ for free

Everything below uses free tiers that need no credit card. Three pieces:

| Piece | Host | Free tier notes |
|---|---|---|
| Database | MongoDB Atlas M0 | 512 MB storage, shared cluster |
| API (FastAPI) | Hugging Face Space, Docker SDK | CPU basic (2 vCPU, 16 GB RAM); sleeps after inactivity, first request then takes a while |
| Frontend (Next.js) | Vercel Hobby | for personal, non-commercial projects |
| PDF storage (optional) | Supabase Storage | S3-compatible API; leave off to store resume text only |

Nothing here has been deployed by the code's author yet. These are the steps the configs in this repo are written for. Check each provider's current free-tier terms before relying on them.

## 1. Database (Atlas)

1. Create a free M0 cluster and a database user (Atlas UI → *Database Access*).
2. *Network Access* → add `0.0.0.0/0`. The Space has no fixed IP, so Atlas cannot allow-list it. The database user's strong password is then the protection; never reuse it.
3. Copy the `mongodb+srv://...` connection string. It is a secret: it goes into the Space's secrets only.

## 2. API (Hugging Face Space)

1. On huggingface.co: *New Space* → SDK **Docker** → blank template → name it e.g. `hireiq-api` (public or private).
2. Space → *Settings → Variables and secrets* → add **secrets**:
   - `MONGODB_URI`: from step 1
   - `MONGODB_DB`: `hireiq`
   - `JWT_SECRET`: a long random string. Generate one in PowerShell:
     `python -c "import secrets; print(secrets.token_urlsafe(48))"`
   - `GROQ_API_KEY` and `GEMINI_API_KEY`: free keys from console.groq.com and aistudio.google.com
   - `ALLOWED_ORIGINS`: your Vercel URL, e.g. `https://hireiq.vercel.app` (no trailing slash)
3. Create a Hugging Face **access token** with write access (*Settings → Access Tokens*).
4. In the GitHub repo: *Settings → Secrets and variables → Actions*:
   - secret `HF_TOKEN` = that token
   - variable `HF_SPACE` = `your-hf-username/hireiq-api`
5. Push to `main` (or run *Actions → Deploy API → Run workflow*). The workflow copies `Dockerfile`, `requirements.txt`, `backend/` and `ai_engine/` plus [deploy/huggingface/README.md](../deploy/huggingface/README.md) to the Space, which builds the image.
6. Check `https://<user>-hireiq-api.hf.space/health` returns `{"status":"ok"}`.
7. Create the first coordinator from your laptop. The script talks to Atlas directly; it needs `MONGODB_URI` in your local `.env`:
   ```powershell
   python -m scripts.create_user --name "T&P Cell" --email tnp@college.edu
   ```
   Optional demo data: `python -m scripts.seed_demo` (remove it later with `--reset`).

## 3. Frontend (Vercel)

1. vercel.com → *Add New Project* → import the GitHub repo.
2. **Root directory:** `frontend`. Framework is detected as Next.js.
3. Environment variable: `NEXT_PUBLIC_API_URL` = `https://<user>-hireiq-api.hf.space`
4. Deploy. Every push to `main` redeploys; pull requests get preview URLs. A preview URL is a different origin, so add it to `ALLOWED_ORIGINS` (comma-separated) if you want previews to reach the API.

## 4. Optional: PDF storage (Supabase)

1. supabase.com → new project → *Storage* → create a **private** bucket, e.g. `hireiq-resumes`.
2. *Project Settings → Storage → S3 connection*: enable it, note the endpoint and region, and create an access key pair.
3. Add Space secrets: `S3_ENDPOINT_URL`, `S3_REGION`, `S3_BUCKET`, `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY`.
4. New uploads then keep the PDF; recruiters get a 5-minute signed link for eligible candidates. With these unset, only text is stored and the privacy page says so per student.

Local development without Supabase: tests use moto (in-memory S3, no Docker). LocalStack is available as an opt-in compose profile (`docker compose --profile storage up localstack`) if you want a real S3 API locally; it was not needed for the tests.

## Before you share the link publicly

- Rate limits are on by default: 20 AI analyses and 60 chat messages per user per hour, 10 login attempts per minute per IP (`ANALYSES_PER_HOUR`, `CHAT_MESSAGES_PER_HOUR`).
- Limits are kept in memory, which is right for a single Space container. Several replicas would need a shared store such as Redis.
- The free LLM tiers have their own daily limits; when they run out, scores still work and AI sections show a clear "unavailable" message.
- The `/privacy` page states what is stored. Update it if you change what the app keeps.
- Rotate any key that was ever pasted into a chat, a screenshot or a commit.
