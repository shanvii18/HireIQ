"""ATS-style keyword audit: which important JD terms appear in the resume.

Two lists:
- skill keywords: the skills extracted from the JD (taxonomy, with aliases)
- other keywords: the most frequent meaningful words and two-word phrases of
  the JD that are not skills (e.g. "payments", "distributed systems").

Words are compared after the same cleaning + lemmatising as scoring, so
"APIs" in a JD matches "API" in a resume.
"""

from __future__ import annotations

from collections import Counter
from dataclasses import dataclass
from functools import lru_cache
from itertools import pairwise

from ai_engine.preprocessing import preprocess
from ai_engine.skills import SKILL_TAXONOMY

# Words that appear in almost every JD and say nothing about the role.
JD_FILLER = frozenset(
    [
        "ability",
        "able",
        "also",
        "apply",
        "candidate",
        "company",
        "role",
        "responsibility",
        "responsibilities",
        "requirement",
        "requirements",
        "required",
        "require",
        "must",
        "nice",
        "plus",
        "good",
        "great",
        "strong",
        "excellent",
        "experience",
        "experienced",
        "year",
        "years",
        "work",
        "working",
        "team",
        "teams",
        "job",
        "opportunity",
        "looking",
        "join",
        "knowledge",
        "understanding",
        "skill",
        "skills",
        "including",
        "include",
        "etc",
        "using",
        "use",
        "used",
        "preferred",
        "bonus",
        "minimum",
        "least",
        "proficiency",
        "proficient",
        "familiarity",
        "familiar",
        "hand",
        "hands",
        "background",
        "degree",
        "bachelor",
        "equivalent",
        "field",
        "related",
        "new",
        "day",
        "help",
        "build",
        "building",
        "ensure",
        "well",
        "based",
        "across",
        "within",
        "environment",
        "level",
        "high",
        "fast",
        "paced",
        "hiring",
        "hire",
        "seeking",
        "want",
        "need",
        "needs",
        "write",
        "writing",
        "design",
        "designed",
        "develop",
        "developing",
        "develops",
        "create",
        "creating",
        "take",
        "taking",
        "make",
        "making",
        "solid",
        "deep",
        "get",
        "like",
        "way",
        "ideal",
        "ideally",
        "great",
        "good",
        "best",
        "range",
        "various",
        "key",
        "core",
    ]
)


# Words that belong to taxonomy skills, cleaned exactly like JD text
# ("scikit-learn" -> "scikitlearn"), so skills never repeat in this list.
# Built on first use, not at import: preprocess() loads nltk and scikit-learn,
# which would otherwise slow every cold start of the API.
@lru_cache(maxsize=1)
def _skill_words() -> frozenset[str]:
    return frozenset(
        w
        for name, aliases in SKILL_TAXONOMY.items()
        for term in [name, *aliases]
        for w in preprocess(term).split()
    )


@dataclass(frozen=True)
class KeywordAudit:
    present: list[str]
    missing: list[str]

    @property
    def coverage(self) -> int:
        total = len(self.present) + len(self.missing)
        return round(100 * len(self.present) / total) if total else 0


def _terms(tokens: list[str]) -> Counter[str]:
    skill_words = _skill_words()
    counts: Counter[str] = Counter()
    keep = [t for t in tokens if len(t) > 2 and not t.isdigit() and t not in JD_FILLER]
    counts.update(t for t in keep if t not in skill_words)
    for a, b in pairwise(tokens):
        if a in keep and b in keep and not (a in skill_words and b in skill_words):
            counts[f"{a} {b}"] += 1
    return counts


def jd_keywords(jd_text: str, limit: int = 15) -> list[str]:
    """Most frequent non-skill terms. Phrases need 2+ uses; on a tie, the earlier
    term wins, and a phrase beats its own words ("merchant onboarding" over "merchant")."""
    tokens = preprocess(jd_text).split()
    counts = _terms(tokens)
    first_seen = {t: i for i, t in reversed(list(enumerate(tokens)))}
    candidates = [t for t, c in counts.items() if " " not in t or c >= 2]
    candidates.sort(key=lambda t: (-counts[t], first_seen.get(t.split()[0], 0), " " not in t))
    chosen: list[str] = []
    for term in candidates:
        # Skip a single word already covered by a chosen phrase, and vice versa.
        if any(term in c.split() or c in term.split() for c in chosen):
            continue
        chosen.append(term)
        if len(chosen) == limit:
            break
    return chosen


def keyword_audit(resume_text: str, jd_text: str, limit: int = 15) -> KeywordAudit:
    resume = f" {preprocess(resume_text)} "
    present: list[str] = []
    missing: list[str] = []
    for kw in jd_keywords(jd_text, limit):
        (present if f" {kw} " in resume else missing).append(kw)
    return KeywordAudit(present=present, missing=missing)
