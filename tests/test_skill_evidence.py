"""Skills shown through tools count as present; the reverse never does."""

from ai_engine.matching import compute_scores
from ai_engine.prompts import MAX_PROMPT_RESUME_CHARS, build_insights_prompt, clip
from ai_engine.report import build_report
from ai_engine.skills import SKILL_EVIDENCE, SKILL_TAXONOMY, infer_skills

JD_ML = "Machine Learning Intern. Must have: machine learning, Python, SQL."
RESUME_TOOLS = """Projects
- Built a churn model with scikit-learn and PyTorch; served it with FastAPI.
- Cleaned 50k rows with pandas; queries in PostgreSQL."""


def test_evidence_map_only_uses_known_skills() -> None:
    for broad, specific in SKILL_EVIDENCE.items():
        assert broad in SKILL_TAXONOMY, broad
        assert broad not in specific, broad
        for skill in specific:
            assert skill in SKILL_TAXONOMY, (broad, skill)


def test_machine_learning_shown_by_tools_counts_as_matched() -> None:
    scores = compute_scores(RESUME_TOOLS, JD_ML)
    assert "machine learning" in scores.matched_skills
    assert "machine learning" not in scores.missing_skills
    assert scores.inferred_skills["machine learning"] == ["scikit-learn", "pytorch"]
    # python (pandas, scikit-learn...) and sql (postgresql) are shown the same way
    assert set(scores.inferred_skills) == {"machine learning", "python", "sql"}
    assert scores.skill_match_percent == 100.0


def test_broad_claim_never_proves_a_specific_tool() -> None:
    scores = compute_scores("Skills: machine learning, deep learning.", "Must have PyTorch.")
    assert scores.missing_skills == ["pytorch"]
    assert scores.inferred_skills == {}


def test_explicit_skills_are_not_reported_as_inferred() -> None:
    assert "python" not in infer_skills({"python", "pandas"})
    assert infer_skills({"pandas"}) == {"python": ["pandas"]}


def test_report_category_chart_agrees_with_the_score() -> None:
    report = build_report(RESUME_TOOLS, JD_ML, ["machine learning", "python", "sql"], page_count=1)
    assert sum(c.matched for c in report.categories) == sum(c.required for c in report.categories)


def test_long_resumes_are_clipped_for_the_llm_only() -> None:
    long_resume = ("- Built and shipped a feature with Python and SQL.\n" * 600) + "LAST LINE"
    assert len(long_resume) > MAX_PROMPT_RESUME_CHARS
    prompt = build_insights_prompt(long_resume, JD_ML, {})
    assert "LAST LINE" not in prompt
    assert "rest of the text omitted" in prompt
    assert clip("short", 100) == "short"
    # the score still reads the whole resume
    assert (
        compute_scores(long_resume + "\nkubernetes", "Must know Kubernetes.").missing_skills == []
    )
