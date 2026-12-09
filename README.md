# HireIQ 🎯
**Know your real placement readiness — not just your ATS score.**  
Paste a resume and a job description; HireIQ tells you how well you match, what skills you're missing, and which interview questions to expect.

<!-- DEMO GIF: record 10–15s of a request → response (ScreenToGif / Kap), save as docs/demo.gif, then uncomment the line below -->
<!-- <p align="center"><img src="docs/demo.gif" alt="HireIQ demo" width="700"></p> -->

![Python](https://img.shields.io/badge/Python-3776AB?style=flat-square&logo=python&logoColor=white)
![FastAPI](https://img.shields.io/badge/FastAPI-009688?style=flat-square&logo=fastapi&logoColor=white)
![scikit-learn](https://img.shields.io/badge/scikit--learn-F7931E?style=flat-square&logo=scikitlearn&logoColor=white)
![LLM](https://img.shields.io/badge/LLM-Groq%20%7C%20OpenAI-412991?style=flat-square)
![Status](https://img.shields.io/badge/status-MVP-orange?style=flat-square)

---

## ✨ Key features
- **ATS score** — how a screening system would rate the resume for this JD
- **Resume ↔ JD match** — TF-IDF + cosine similarity, shown as a match %
- **Skill gap detection** — weighted check of key skills, split into matched vs missing
- **AI insights** — LLM review of depth of experience, not just keywords
- **Interview question generator** — questions targeted at your weakest areas
- **PDF upload** — send a resume PDF directly, no copy-pasting
- **Clean REST API** — one call returns everything

## 🧠 How it works
```
Resume text + JD text
        │
        ▼
 TF-IDF vectorizer ──► cosine similarity ──► match % + ATS score
        │
        ▼
 Skill extractor ──► missing skills
        │
        ▼
 LLM (Groq / OpenAI) ──► insights + interview questions
```

## 🛠️ Tech stack
| Layer | Tools |
|---|---|
| API | FastAPI, Uvicorn, Pydantic |
| NLP / ML | scikit-learn (TF-IDF, cosine similarity), NLTK |
| LLM | Groq, OpenAI |
| Parsing | PyMuPDF |

## ⚡ Setup (2 minutes)
```bash
git clone https://github.com/shanvii18/HireIQ.git
cd HireIQ
python -m venv venv
# Windows: venv\Scripts\activate   |   Mac/Linux: source venv/bin/activate
pip install -r requirements.txt
```
Create a `.env` file in the project root:
```env
GROQ_API_KEY=your_groq_key
OPENAI_API_KEY=your_openai_key   # optional
```
Run the API:
```bash
uvicorn backend.main:app --reload
```
Open **http://127.0.0.1:8000/docs** to try it in the browser.

## 📡 API
| Method | Endpoint | Input |
|---|---|---|
| `POST` | `/analyze/` | JSON: `{ "resume_text": "...", "jd_text": "..." }` |
| `POST` | `/upload-analyze` | Form data: `file` (resume PDF) + `jd_text` |

Both return: `ats_score`, `cosine_score`, `skill_match_percent`, `matched_skills`, `missing_skills`, `insights`, `llm_used`, `questions`

## 📁 Project structure
```
HireIQ/
├── ai_engine/     # preprocessing, scoring, PDF parser, LLM router, question generator
├── backend/
│   ├── main.py    # FastAPI app
│   ├── routes/    # /analyze and /upload-analyze
│   └── services/  # analysis pipeline
└── requirements.txt
```

## 🗺️ Roadmap
- [x] Core resume intelligence engine (ATS, matching, gaps, questions)
- [x] FastAPI backend
- [x] PDF resume upload endpoint
- [ ] Extract required skills from the JD automatically
- [ ] Web frontend (student dashboard)
- [ ] Compare one resume against multiple JDs
- [ ] Recruiter panel with candidate ranking
- [ ] Auth + Docker + cloud deployment with live demo

## 👩‍💻 Author
**Shanvi Verma** · B.Tech CSE '28 · [Portfolio](https://shanvi-verma.netlify.app) · [GitHub](https://github.com/shanvii18)
