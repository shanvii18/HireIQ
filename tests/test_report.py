"""Deterministic report pieces: resume audit, keyword audit, categories, optimizer checks."""

from ai_engine.keywords import jd_keywords, keyword_audit
from ai_engine.optimizer import check_rewrite, validate_optimization
from ai_engine.report import category_coverage
from ai_engine.resume_audit import audit_resume, find_sections, starts_with_action_verb
from ai_engine.skills import CATEGORY_OF, SKILL_CATEGORIES, SKILL_TAXONOMY
from backend.services.eligibility import check_eligibility

GOOD_RESUME = """Rohan Mehta
rohan@example.edu | +91 98765 43210 | linkedin.com/in/rohan | github.com/rohan

Education
B.Tech CSE, 2027, CGPA 8.1

Skills
Python, SQL, Docker, React

Projects
- Built a Flask API serving 2,000 daily users
- Reduced query time by 35% with PostgreSQL indexes
- Designed a React dashboard for the placement cell
- Deployed services on AWS with Docker

Experience
- Developed ETL jobs in Python at a startup internship
"""


def test_every_skill_has_exactly_one_category() -> None:
    flat = [s for skills in SKILL_CATEGORIES.values() for s in skills]
    assert sorted(flat) == sorted(SKILL_TAXONOMY)
    assert len(flat) == len(set(flat))
    assert CATEGORY_OF["python"] == "Languages"


def test_find_sections_needs_heading_on_its_own_line() -> None:
    assert find_sections(GOOD_RESUME) == ["Education", "Experience", "Projects", "Skills"]
    # "skills" inside a sentence is not a heading.
    assert find_sections("I have strong skills in Python and teamwork.") == []
    assert find_sections("TECHNICAL SKILLS:\nPython") == ["Skills"]


def test_action_verbs() -> None:
    assert starts_with_action_verb("Built a parser")
    assert not starts_with_action_verb("Responsible for testing")


def test_audit_counts_and_checks() -> None:
    a = audit_resume(GOOD_RESUME, page_count=1)
    assert a.has_email and a.has_phone and a.has_linkedin and a.has_github
    assert a.bullet_count == 5
    assert a.quantified_bullets == 2  # "2,000 daily users", "35%"
    assert a.action_verb_bullets == 5
    status = {c.id: c.status for c in a.checks}
    assert status["sections"] == status["contact"] == status["links"] == "pass"
    assert status["verbs"] == "pass" and status["metrics"] == "pass"
    assert status["length"] == "warn"  # under 200 words
    assert 0 < a.score <= 100


def test_audit_flags_weak_writing() -> None:
    a = audit_resume("I was responsible for various tasks and I am a team player.")
    status = {c.id: c.status for c in a.checks}
    assert status["sections"] == status["contact"] == "fail"
    assert status["weak"] == "warn" and status["voice"] == "warn"
    assert set(a.weak_phrases) == {"responsible for", "various", "team player"}
    assert a.score < 50


def test_jd_keywords_skip_skills_and_filler() -> None:
    jd = (
        "We are hiring a payments engineer. Payments experience required. "
        "You will own merchant onboarding for payments. Merchant onboarding at scale. "
        "Must have Python and Kafka."
    )
    kws = jd_keywords(jd)
    assert kws[0] == "payment"  # most frequent, lemmatised
    assert "merchant onboarding" in kws
    assert "python" not in kws and "kafka" not in kws  # skills are reported separately
    assert "hiring" not in kws and "experience" not in kws


def test_keyword_audit_matches_lemmas() -> None:
    jd = "Payments engineer for payments APIs. Payments and dashboards. Dashboards daily."
    audit = keyword_audit("I built payment dashboards.", jd)
    assert "payment" in audit.present and "dashboard" in audit.present
    assert audit.coverage == round(
        100 * len(audit.present) / (len(audit.present) + len(audit.missing))
    )


def test_category_coverage() -> None:
    rows = category_coverage({"python", "react", "docker"}, ["python", "java", "docker"])
    by = {r.category: r for r in rows}
    assert by["Languages"].required == 2 and by["Languages"].matched == 1
    assert by["Cloud & DevOps"].matched == 1
    assert by["Frontend"].required == 0 and by["Frontend"].on_resume == 1
    assert rows[0].category == "Languages"  # most required first


def test_check_rewrite_flags_new_skills_and_numbers() -> None:
    skills, numbers = check_rewrite(
        "Built ETL in Python",
        "Built Kafka ETL in Python cutting cost 40% for [N] teams",
        {"python", "etl"},
    )
    assert skills == ["kafka"]
    assert numbers == ["40"]  # placeholders like [N] are fine


def test_validate_optimization_drops_invented_originals() -> None:
    resume = "Built ETL scripts in Python for sales data.\nWrote unit tests."
    data = {
        "headline": "Data engineer",
        "rewrites": [
            {
                "original": "Built ETL scripts in Python for sales data",
                "improved": "Built Python ETL for [N] rows",
            },
            {"original": "Led a team of 50 engineers at Google", "improved": "Led 50 engineers"},
            "not a dict",
            {"original": "", "improved": "x"},
        ],
        "keywords_to_add": ["docker", 3, None],
        "tips": "not a list",
    }
    opt = validate_optimization(data, resume)
    assert [r.original for r in opt.rewrites] == ["Built ETL scripts in Python for sales data"]
    assert not opt.rewrites[0].needs_review
    assert opt.dropped == 1
    assert opt.keywords_to_add == ["docker", "3"] and opt.tips == []


def test_eligibility() -> None:
    student = {"branch": "ECE", "cgpa": 7.2, "batch_year": 2027}
    ok, reasons = check_eligibility(student, {"branches": [], "min_cgpa": 7, "batch_year": 2027})
    assert ok and reasons == []
    ok, reasons = check_eligibility(
        student, {"branches": ["CSE", "IT"], "min_cgpa": 7.5, "batch_year": 2026}
    )
    assert not ok and len(reasons) == 3
