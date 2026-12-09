---
title: HireIQ API
emoji: 🎯
colorFrom: gray
colorTo: green
sdk: docker
app_port: 8000
pinned: false
short_description: FastAPI backend for the HireIQ campus placement console
---

# HireIQ API

Backend of [HireIQ](https://github.com/shanvii18/HireIQ): resume–JD scoring, recruiter ranking, and a guarded mock-interview bot.

This Space is deployed automatically from the GitHub repository by `.github/workflows/deploy-api.yml`.
Interactive API docs: `/docs`. Health check: `/health`.

Configuration lives in this Space's **Settings → Variables and secrets** (never in the code):
`MONGODB_URI`, `MONGODB_DB`, `JWT_SECRET`, `GROQ_API_KEY`, `GEMINI_API_KEY`, `ALLOWED_ORIGINS`, and optionally the `S3_*` storage settings.
