"""Rule-based resume health check (no AI, fully deterministic).

Looks at structure rather than content: which sections exist, contact links,
bullet points, numbers in bullets, strong opening verbs and weak phrases.
Every rule is a plain regex or word list, so each result can be explained.
The thresholds are common resume-writing guidelines, labelled as such in the
UI, not measured facts.
"""

from __future__ import annotations

import re
from dataclasses import dataclass, field
from typing import Literal

Status = Literal["pass", "warn", "fail"]

SECTIONS: dict[str, tuple[str, ...]] = {
    "Summary": ("summary", "objective", "profile", "about me", "career objective"),
    "Education": ("education", "academic", "academics", "qualification", "qualifications"),
    "Experience": ("experience", "work experience", "internship", "internships", "employment"),
    "Projects": ("projects", "personal projects", "academic projects", "project"),
    "Skills": ("skills", "technical skills", "technologies", "tech stack", "core competencies"),
    "Certifications": ("certifications", "certification", "certificates", "courses", "licenses"),
    "Achievements": ("achievements", "awards", "honors", "honours", "accomplishments"),
}
ESSENTIAL_SECTIONS = ("Education", "Skills", "Projects")

ACTION_VERBS = frozenset(
    [
        "achieved",
        "analysed",
        "analyzed",
        "architected",
        "automated",
        "boosted",
        "built",
        "collaborated",
        "configured",
        "created",
        "cut",
        "debugged",
        "decreased",
        "delivered",
        "deployed",
        "designed",
        "developed",
        "drove",
        "engineered",
        "enhanced",
        "established",
        "evaluated",
        "executed",
        "expanded",
        "implemented",
        "improved",
        "increased",
        "integrated",
        "introduced",
        "launched",
        "led",
        "maintained",
        "managed",
        "mentored",
        "migrated",
        "modelled",
        "modeled",
        "optimised",
        "optimized",
        "orchestrated",
        "organised",
        "organized",
        "owned",
        "planned",
        "presented",
        "produced",
        "published",
        "redesigned",
        "reduced",
        "refactored",
        "resolved",
        "scaled",
        "shipped",
        "simplified",
        "solved",
        "spearheaded",
        "streamlined",
        "tested",
        "trained",
        "transformed",
        "tuned",
        "upgraded",
        "wrote",
    ]
)
WEAK_PHRASES = (
    "responsible for",
    "worked on",
    "helped with",
    "assisted in",
    "various",
    "etc",
    "hardworking",
    "team player",
    "quick learner",
    "go-getter",
)

_EMAIL = re.compile(r"[\w.+-]+@[\w-]+\.[\w.-]+")
_PHONE = re.compile(r"(?:\+?\d{1,3}[\s-]?)?(?:\d[\s-]?){10}(?!\d)")
_LINKEDIN = re.compile(r"linkedin\.com/in/", re.IGNORECASE)
_GITHUB = re.compile(r"github\.com/", re.IGNORECASE)
# Bullet markers: bullet dots, "*", en dash and hyphen, or numbered "1." / "1)".
_BULLET_CHARS = "•●▪◦‣∙·*–-"  # noqa: RUF001 - the en dash is a real bullet marker
_BULLET = re.compile(rf"^\s*(?:[{_BULLET_CHARS}]|\d+[.)])\s+")
_NUMBER = re.compile(r"\d")
_WORD = re.compile(r"[A-Za-z][A-Za-z+#.'-]*")
_FIRST_PERSON = re.compile(r"\b(?:i|me|my|myself)\b", re.IGNORECASE)


@dataclass(frozen=True)
class Check:
    id: str
    label: str
    status: Status
    detail: str


@dataclass
class ResumeAudit:
    word_count: int
    sections_found: list[str]
    sections_missing: list[str]
    has_email: bool
    has_phone: bool
    has_linkedin: bool
    has_github: bool
    bullet_count: int
    quantified_bullets: int
    action_verb_bullets: int
    weak_phrases: list[str]
    first_person_count: int
    page_count: int | None
    checks: list[Check] = field(default_factory=list)

    @property
    def score(self) -> int:
        """Share of checks passed (warn = half), 0-100."""
        if not self.checks:
            return 0
        points = sum(
            1.0 if c.status == "pass" else 0.5 if c.status == "warn" else 0 for c in self.checks
        )
        return round(100 * points / len(self.checks))


def find_sections(text: str) -> list[str]:
    """Section names whose heading appears on a short line of its own."""
    found = []
    lines = [ln.strip().lower().rstrip(":") for ln in text.splitlines()]
    headings = {ln for ln in lines if 0 < len(ln) <= 40}
    for name, aliases in SECTIONS.items():
        if any(h == a or h.startswith(a + " ") for h in headings for a in aliases):
            found.append(name)
    return found


def bullet_lines(text: str) -> list[str]:
    """Bullet text with the bullet marker removed."""
    return [_BULLET.sub("", ln).strip() for ln in text.splitlines() if _BULLET.match(ln)]


def starts_with_action_verb(line: str) -> bool:
    first = _WORD.match(line)
    return first is not None and first.group(0).lower() in ACTION_VERBS


def _ratio_check(
    cid: str, label: str, part: int, whole: int, good: float, ok: float, what: str
) -> Check:
    if whole == 0:
        return Check(cid, label, "fail", "No bullet points found to check.")
    share = part / whole
    status: Status = "pass" if share >= good else "warn" if share >= ok else "fail"
    return Check(cid, label, status, f"{part} of {whole} bullets {what} ({round(share * 100)}%).")


def audit_resume(text: str, page_count: int | None = None) -> ResumeAudit:
    words = _WORD.findall(text)
    sections = find_sections(text)
    bullets = bullet_lines(text)
    lower = text.lower()
    audit = ResumeAudit(
        word_count=len(words),
        sections_found=sections,
        sections_missing=[s for s in SECTIONS if s not in sections],
        has_email=bool(_EMAIL.search(text)),
        has_phone=bool(_PHONE.search(text)),
        has_linkedin=bool(_LINKEDIN.search(text)),
        has_github=bool(_GITHUB.search(text)),
        bullet_count=len(bullets),
        quantified_bullets=sum(1 for b in bullets if _NUMBER.search(b)),
        action_verb_bullets=sum(1 for b in bullets if starts_with_action_verb(b)),
        weak_phrases=[p for p in WEAK_PHRASES if re.search(rf"\b{re.escape(p)}\b", lower)],
        first_person_count=len(_FIRST_PERSON.findall(text)),
        page_count=page_count,
    )
    audit.checks = _checks(audit)
    return audit


def _checks(a: ResumeAudit) -> list[Check]:
    missing_core = [s for s in ESSENTIAL_SECTIONS if s not in a.sections_found]
    contact = [n for n, ok in (("email", a.has_email), ("phone", a.has_phone)) if not ok]
    links = [n for n, ok in (("LinkedIn", a.has_linkedin), ("GitHub", a.has_github)) if not ok]
    checks = [
        Check(
            "sections",
            "Core sections",
            "pass" if not missing_core else "fail",
            (
                "Education, Skills and Projects all present."
                if not missing_core
                else f"Add a clear heading for: {', '.join(missing_core)}."
            ),
        ),
        Check(
            "contact",
            "Contact details",
            "pass" if not contact else "fail",
            "Email and phone found." if not contact else f"Missing: {', '.join(contact)}.",
        ),
        Check(
            "links",
            "Profile links",
            "pass" if not links else "warn",
            "LinkedIn and GitHub found." if not links else f"Consider adding: {', '.join(links)}.",
        ),
        _length_check(a),
        _ratio_check(
            "metrics",
            "Numbers in bullets",
            a.quantified_bullets,
            a.bullet_count,
            0.4,
            0.2,
            "contain a number",
        ),
        _ratio_check(
            "verbs",
            "Action verbs",
            a.action_verb_bullets,
            a.bullet_count,
            0.6,
            0.3,
            "start with an action verb",
        ),
        Check(
            "weak",
            "Weak phrases",
            "pass" if not a.weak_phrases else "warn",
            (
                "None found."
                if not a.weak_phrases
                else f"Replace vague wording: {', '.join(repr(p) for p in a.weak_phrases)}."
            ),
        ),
        Check(
            "voice",
            "No first person",
            "pass" if a.first_person_count == 0 else "warn",
            (
                "Written without I / me / my."
                if a.first_person_count == 0
                else f"{a.first_person_count} use{'' if a.first_person_count == 1 else 's'} of I / me / my; resumes usually drop them."
            ),
        ),
    ]
    return checks


def _length_check(a: ResumeAudit) -> Check:
    if a.page_count is not None and a.page_count > 2:
        return Check("length", "Length", "fail", f"{a.page_count} pages; keep it to 1-2.")
    if a.word_count < 200:
        return Check("length", "Length", "warn", f"{a.word_count} words; likely too thin.")
    if a.word_count > 900:
        return Check(
            "length", "Length", "warn", f"{a.word_count} words; trim to the strongest points."
        )
    pages = f", {a.page_count} page{'s' if a.page_count != 1 else ''}" if a.page_count else ""
    return Check("length", "Length", "pass", f"{a.word_count} words{pages}.")
