"""Prompt templates for the LLM calls.

Kept in one place so prompts can be reviewed, versioned and tested separately
from the code that sends them.
"""

from __future__ import annotations

import json
from typing import Any

SYSTEM_JSON_ONLY = (
    "You are an experienced technical recruiter. "
    "Reply with ONE valid JSON object only: no markdown, no text outside the JSON."
)

INSIGHTS_TEMPLATE = """Analyse how well this candidate fits the job.

Think like a recruiter, not a keyword matcher. Be specific and honest:
- real capability vs claimed skill
- depth and practical exposure
- job readiness

<resume>
{resume}
</resume>

<job_description>
{jd}
</job_description>

<system_scores>
{scores}
</system_scores>

Return JSON with exactly these keys:
{{
  "summary": "2-3 sentence summary (must not be empty)",
  "strengths": ["..."],
  "weaknesses": ["..."],
  "opportunities": ["..."],
  "threats": ["..."],
  "role_fit": [{{"role": "...", "fit_score": 0, "reason": "..."}}],
  "career_advice": "actionable next steps (must not be empty)"
}}"""

QUESTIONS_TEMPLATE = """Generate 8-10 realistic interview questions for this candidate.

Mix three types:
- "Technical": DSA, backend, system design relevant to the job
- "Project-based": about projects in the resume
- "Skill-gap": about the missing skills

<resume>
{resume}
</resume>

<job_description>
{jd}
</job_description>

<missing_skills>
{missing}
</missing_skills>

Return JSON:
{{"questions": [{{"question": "...", "type": "Technical | Project-based | Skill-gap", "level": "Easy | Medium | Hard"}}]}}"""


def build_insights_prompt(resume: str, jd: str, scores: dict[str, Any]) -> str:
    """Fill the insights template."""
    return INSIGHTS_TEMPLATE.format(resume=resume, jd=jd, scores=json.dumps(scores))


def build_questions_prompt(resume: str, jd: str, missing_skills: list[str]) -> str:
    """Fill the interview-questions template."""
    missing = ", ".join(missing_skills) if missing_skills else "none"
    return QUESTIONS_TEMPLATE.format(resume=resume, jd=jd, missing=missing)
