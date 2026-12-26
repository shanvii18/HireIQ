"""Ask HireIQ: chat about resume fit in plain words.

One turn:
    message -> guardrail screen -> work out the target (company + role from the
    message, else the one carried over from the last turn, or a pasted JD)
    -> score with the same code as every report (no LLM) -> one LLM call that
    explains the scores in the student's own language -> reply.

The scores never depend on the LLM. If every provider is down, the reply is
built from the scores alone (`fallback_reply`), so the student still gets an
answer.
"""

from __future__ import annotations

import logging
from dataclasses import dataclass, field
from typing import Literal

from ai_engine import job_library
from ai_engine.guardrails import check_input
from ai_engine.interview_chat import Turn as ChatTurn
from ai_engine.interview_chat import screen_history
from ai_engine.matching import MatchScores, compute_scores
from ai_engine.prompts import build_ask_prompt
from backend.services import analyzer_service

logger = logging.getLogger(__name__)

# Same cut-off as the evaluation's "shortlist" (eval/run_eval.py SHORTLIST_THRESHOLD)
# and the frontend's SHORTLIST_LINE.
SHORTLIST_LINE = 50
MAX_REPLY_CHARS = 3_000
HISTORY_TURNS_FOR_PROMPT = 6

Status = Literal["ok", "need_target", "blocked"]


@dataclass(frozen=True)
class Target:
    """What the resume is compared with: a library company + role, or a pasted JD."""

    company: str | None = None
    role: str | None = None
    jd_text: str | None = None

    @property
    def complete(self) -> bool:
        return bool(self.jd_text) or self.role is not None


@dataclass(frozen=True)
class AskResult:
    status: Status
    reply: str
    target: Target | None = None
    label: str | None = None
    jd_text: str | None = None
    sample_jd: bool = False
    scores: MatchScores | None = None
    suggestions: list[str] = field(default_factory=list)
    reasons: list[str] = field(default_factory=list)
    llm_used: str = "none"


EXAMPLES = ["Google SDE-1", "Amazon SDE-1", "Microsoft Data Scientist", "TCS Systems Engineer"]


def resolve_target(message: str, previous: Target | None) -> Target | None:
    """Company and role named in this message win; missing pieces come from the last turn.

    A pasted JD from an earlier turn stays the target until a company or role is named.
    """
    company = job_library.find_company(message)
    role = job_library.find_role(message)
    if company is None and role is None:
        return previous
    if previous is not None and not previous.jd_text:
        company = company or previous.company
        role = role or previous.role
    if company and role and role not in job_library.COMPANY_BY_NAME[company].roles:
        # e.g. "Android at TCS": keep the role, score against a typical JD for it.
        logger.info("role %s not in %s's usual list; using it anyway", role, company)
    return Target(company=company, role=role)


def _ask_for_target(target: Target | None) -> AskResult:
    if target and target.company and not target.role:
        roles = job_library.COMPANY_BY_NAME[target.company].roles
        titles = [job_library.ROLES[k].title for k in roles]
        return AskResult(
            status="need_target",
            reply=(
                f"Which role at {target.company}? For example: {', '.join(titles[:4])}. "
                "You can also pick it from the list, or paste the real JD for the most accurate match."
            ),
            target=target,
            suggestions=[
                f"{target.company} {job_library.ROLES[k].title.split(' /')[0]}" for k in roles[:4]
            ],
        )
    return AskResult(
        status="need_target",
        reply=(
            'Tell me the company and role you want to check, for example "Google SDE-1" or '
            '"Deloitte Business Analyst". You can also search the list, or paste the job '
            "description if you have it: a real JD gives the most accurate match."
        ),
        target=target,
        suggestions=EXAMPLES,
    )


def _scores_payload(s: MatchScores, label: str, sample: bool) -> dict[str, object]:
    return {
        "target": label,
        "sample_jd": sample,
        # Whole numbers: the reply should say "50/100", not "50.02".
        "ats_score": round(s.ats_score),
        "shortlist_line": SHORTLIST_LINE,
        "skill_match_percent": round(s.skill_match_percent),
        "text_similarity_percent": round(s.cosine_score),
        "matched_skills": s.matched_skills,
        "missing_skills": s.missing_skills,
        "skills_shown_by_evidence": s.inferred_skills,
    }


def clean_reply(text: str) -> str:
    """Models sometimes double-escape line breaks inside JSON ("\\n" as text)."""
    return text.replace("\\r\\n", "\n").replace("\\n", "\n").strip()


def fallback_reply(s: MatchScores, label: str) -> str:
    """A plain answer from the scores alone, for when no LLM is reachable."""
    verdict = (
        "a strong match"
        if s.ats_score >= 75
        else (
            "above the shortlist line"
            if s.ats_score >= SHORTLIST_LINE
            else "below the shortlist line"
        )
    )
    lines = [
        f"Your resume scores {s.ats_score:.0f}/100 against {label}: {verdict} "
        f"(shortlist line {SHORTLIST_LINE}). Nobody can predict selection from a resume alone, "
        "but this shows how well it matches the JD.",
    ]
    if s.matched_skills:
        lines.append("- Already matching: " + ", ".join(s.matched_skills[:8]))
    if s.missing_skills:
        lines.append("- Missing or not shown: " + ", ".join(s.missing_skills[:6]))
        lines.append(
            "- Next step: add a project or bullet that shows "
            + ", ".join(s.missing_skills[:3])
            + ", with a number for the result."
        )
    lines.append(
        "(The AI explanation is unavailable right now; these numbers come from the scoring code.)"
    )
    return "\n".join(lines)


def ask(
    resume_text: str,
    message: str,
    history: list[ChatTurn],
    previous: Target | None,
) -> AskResult:
    """Run one chat turn. Never raises for LLM failures."""
    screened = check_input(message)
    history_issues = screen_history(history)
    if not screened.allowed or history_issues:
        reasons = sorted(set(screened.reasons) | set(history_issues))
        logger.info("ask input blocked: %s", reasons)  # codes only, never user text
        return AskResult(
            status="blocked",
            reply="I can only help with checking your resume against a job. Ask me about a company and role.",
            target=previous,
            reasons=reasons,
        )

    target = resolve_target(message, previous)
    if target is None or not target.complete:
        return _ask_for_target(target)

    if target.jd_text:
        jd, label, sample = target.jd_text, "the job description you pasted", False
    elif target.role is not None:
        jd = job_library.sample_jd(target.company, target.role)
        label = job_library.target_label(target.company, target.role)
        sample = True
    else:  # unreachable: a complete target has a JD or a role
        return _ask_for_target(target)

    scores = compute_scores(resume_text, jd)
    payload = _scores_payload(scores, label, sample)
    recent = [(t.role, t.content) for t in history[-HISTORY_TURNS_FOR_PROMPT:]]
    prompt = build_ask_prompt(resume_text, jd, payload, recent, message, SHORTLIST_LINE)
    # Through the module, so tests can swap the router for a fake.
    llm = analyzer_service.get_router().complete_json(prompt, temperature=0.4)
    text = clean_reply(str(llm.data.get("reply") or "")) if llm else ""
    reply = text[:MAX_REPLY_CHARS] if text else fallback_reply(scores, label)
    return AskResult(
        status="ok",
        reply=reply,
        target=target,
        label=label,
        jd_text=jd,
        sample_jd=sample,
        scores=scores,
        llm_used=llm.provider if llm and text else "none",
    )
