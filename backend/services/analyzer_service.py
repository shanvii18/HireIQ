from ai_engine.preprocessing import clean_text, remove_stopwords, lemmatize_text
from ai_engine.scorer import get_cosine_similarity, weighted_match, get_final_score
from ai_engine.llm_router import LLMRouter
from ai_engine.question_generator import QuestionGenerator
import json

llm = LLMRouter()


def _normalize_questions(questions_response):
    """Normalize LLM question payloads into [{question: str}, ...]."""
    data = questions_response.get("data", questions_response)

    if isinstance(data, str):
        try:
            data = json.loads(data)
        except json.JSONDecodeError:
            data = {}

    raw_qs = []
    if isinstance(data, list):
        raw_qs = data
    elif isinstance(data, dict):
        raw_qs = (
            data.get("questions")
            or data.get("interview_questions")
            or []
        )
        if isinstance(raw_qs, dict):
            flattened = []
            for value in raw_qs.values():
                if isinstance(value, list):
                    flattened.extend(value)
                elif value:
                    flattened.append(value)
            raw_qs = flattened

    if isinstance(raw_qs, str):
        raw_qs = [raw_qs]

    if not isinstance(raw_qs, list):
        raw_qs = []

    normalized = []
    for item in raw_qs:
        if isinstance(item, str) and item.strip():
            normalized.append({"question": item.strip()})
        elif isinstance(item, dict):
            text = (
                item.get("question")
                or item.get("description")
                or item.get("text")
                or item.get("q")
                or item.get("Question")
            )
            if not text:
                for value in item.values():
                    if isinstance(value, str) and value.strip():
                        text = value.strip()
                        break
            if text:
                raw_type = (item.get("type") or item.get("category") or "").lower()

                if "tech" in raw_type:
                    q_type = "Technical"
                elif "project" in raw_type:
                    q_type = "Project-based"
                elif "skill" in raw_type:
                    q_type = "Skill-gap"
                else:
                    q_type = "General"

                entry = {
                    "question": str(text).strip(),
                    "type": q_type
                }   
                if item.get("level"):
                    entry["level"] = item["level"]
                normalized.append(entry)

    return normalized


def get_full_analysis(resume_text: str, jd_text: str):
    print("STEP 1: function called")

    # -----------------------------
    # 1. Preprocessing
    # -----------------------------
    resume = lemmatize_text(remove_stopwords(clean_text(resume_text)))
    jd = lemmatize_text(remove_stopwords(clean_text(jd_text)))
    print("STEP 2: preprocessing done")

    # -----------------------------
    # 2. Skills
    # -----------------------------
    required_skills = {
        "python": 3,
        "sql": 2,
        "machine learning": 4,
        "aws": 2,
        "deep learning": 4,
        "nlp": 3
    }

    # -----------------------------
    # 3. Scoring
    # -----------------------------
    cosine = get_cosine_similarity(resume, jd)

    matched, missing, match_percent = weighted_match(resume, required_skills)

    final_score = get_final_score(match_percent, cosine, True)

    scores = {
        "ats_score": round(final_score, 2),
        "cosine_score": round(cosine, 2),
        "skill_match_percent": round(match_percent, 2),
        "matched_skills": matched,
        "missing_skills": missing
    }

    print("STEP 3: scoring done", scores)

   # question generate
    qg = QuestionGenerator()
    questions = qg.generate_questions(resume_text, jd_text, missing)


    questions_list = _normalize_questions(questions)
    print("FINAL QUESTIONS:", questions_list)
    # -----------------------------
    # 4. LLM Insights
    # -----------------------------
    print("STEP 4: calling LLM")

    insights = llm.generate(resume_text, jd_text, scores)
    print("STEP Q: questions", questions)



    print("STEP 5: LLM response", insights)

    # -----------------------------
    # 5. Final Response
    # -----------------------------
    insight_data = insights.get("data", {})

    final_response = {
        # SCORES
        "ats_score": scores.get("ats_score"),
        "cosine_score": scores.get("cosine_score"),
        "skill_match_percent": scores.get("skill_match_percent"),

        "matched_skills": scores.get("matched_skills", []),
        "missing_skills": scores.get("missing_skills", []),

        # 🔥 FLATTEN SWOT
        "strengths": insight_data.get("strengths", []),
        "weaknesses": insight_data.get("weaknesses", []),
        "opportunities": insight_data.get("opportunities", []),
        "threats": insight_data.get("threats", []),

        # 🔥 QUESTIONS FIX (ENSURE ARRAY)
        "questions": questions_list,

        # 🔥 RENAME
        "advice": insight_data.get("career_advice", ""),

        "llm_used": insights.get("provider", "unknown")
    }

    return final_response