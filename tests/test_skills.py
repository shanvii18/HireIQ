from ai_engine.matching import compute_scores, skill_match
from ai_engine.skills import extract_required_skills, extract_skills


def test_extracts_aliases_as_canonical_names() -> None:
    skills = extract_skills("Used Postgres, k8s, sklearn and ReactJS")
    assert set(skills) == {"postgresql", "kubernetes", "scikit-learn", "react"}


def test_symbol_skills() -> None:
    assert set(extract_skills("C++, C#, ASP.NET and CI/CD")) == {"c++", "c#", ".net", "ci/cd"}


def test_ambiguous_words_are_not_skills() -> None:
    text = "For the rest of the project each graph node could express a lambda; let's go"
    assert extract_skills(text) == []


def test_java_not_inside_javascript() -> None:
    assert extract_skills("JavaScript developer") == ["javascript"]


def test_required_weights() -> None:
    jd = "Must have strong Java.\nWe use Docker.\nNice to have: strong Kafka skills."
    assert extract_required_skills(jd) == {"java": 2, "docker": 1, "kafka": 1}


def test_skill_match_weighted() -> None:
    matched, missing, pct = skill_match({"java"}, {"java": 2, "docker": 1, "kafka": 1})
    assert (matched, missing, pct) == (["java"], ["docker", "kafka"], 50.0)


def test_skill_match_nothing_required() -> None:
    assert skill_match({"java"}, {}) == ([], [], 0.0)


def test_compute_scores_uses_jd_skills() -> None:
    s = compute_scores(
        "Java and Spring Boot developer using Kafka",
        "Must have Java and Spring Boot. Nice to have: Kubernetes.",
    )
    assert s.required_skills == {"java": 2, "spring boot": 2, "kubernetes": 1}
    assert s.matched_skills == ["java", "spring boot"]
    assert s.missing_skills == ["kubernetes"]
    assert s.skill_match_percent == 80.0


def test_compute_scores_jd_without_known_skills_uses_cosine() -> None:
    s = compute_scores("friendly team player", "looking for a friendly team player")
    assert s.required_skills == {}
    assert s.ats_score == s.cosine_score
