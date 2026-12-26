"""Public endpoints: demo sign-in, guest checks, visitor counting, usage stats.

Decision 68 in docs/DECISIONS.md:
- Demo sign-in gives a short-lived token for a seeded read-only account
  (recruiter or coordinator) that sees only `demo: True` data. No password.
- Guest checks let anyone score a resume without an account. Nothing is
  stored except a counter, and no LLM is called: the AI sections come back
  locked and the page asks the visitor to sign in for them.
- A random browser id (X-Visitor-Id) counts unique visitors. No name, email,
  IP or resume is stored with it.
"""

from __future__ import annotations

import re
from datetime import UTC, datetime, timedelta
from typing import Annotated, Literal

from fastapi import APIRouter, Depends, File, Form, Header, HTTPException, Response, UploadFile
from fastapi import status as http
from pydantic import BaseModel, Field
from starlette.concurrency import run_in_threadpool

from ai_engine import job_library
from backend.auth_schemas import TokenResponse
from backend.config import get_settings
from backend.db import Doc
from backend.deps import DB, Coordinator, is_demo, limit_demo_login, limit_guest, limit_visit
from backend.repositories import users
from backend.routes.students import build_job_library
from backend.schemas import MAX_TEXT, MIN_TEXT, AnalyzeResponse
from backend.security import create_access_token
from backend.services.analyzer_service import get_score_only_analysis
from backend.student_schemas import JobLibrary
from backend.uploads import read_pdf

router = APIRouter(tags=["Public"])

DEMO_EMAIL_DOMAIN = "demo.example.edu"  # same as scripts/seed_demo.py EMAIL_DOMAIN
DEMO_EMAILS: dict[str, str] = {
    "recruiter": f"recruiter@{DEMO_EMAIL_DOMAIN}",
    "coordinator": f"coordinator@{DEMO_EMAIL_DOMAIN}",
}
_VISITOR_ID = re.compile(r"^[A-Za-z0-9-]{16,64}$")

# A synthetic resume for visitors who want to try without their own. Invented
# person and projects; marked as a sample everywhere it is shown.
SAMPLE_RESUME = """Aarav Sharma (sample resume, synthetic)
aarav@demo.example.edu | github.com/demo
Education
B.Tech CSE, Demo Institute of Technology, 2027. CGPA 8.2
Skills
Python, Java, SQL, data structures, algorithms, OOP, DBMS, Git, Flask, React, Docker
Projects
- Built a REST API in Flask with PostgreSQL for a library app used by 120 students
- Solved 350 problems on LeetCode; reduced a scheduling script's runtime by 40%
- Built a React dashboard for the college fest with 2,000 visits
Experience
- Backend intern, Demo Startup: wrote unit tests with pytest and fixed 25 bugs
"""


def _now() -> datetime:
    return datetime.now(UTC)


def _visitor(x_visitor_id: str | None) -> str | None:
    return x_visitor_id if x_visitor_id and _VISITOR_ID.match(x_visitor_id) else None


def count_event(db: DB, visitor_id: str | None, event: str) -> None:
    """Count one event for one browser. Unknown or malformed ids are not counted."""
    if visitor_id is None:
        return
    now = _now()
    db.visitors.update_one(
        {"_id": visitor_id},
        {"$setOnInsert": {"first_seen": now}, "$set": {"last_seen": now}, "$inc": {event: 1}},
        upsert=True,
    )


VisitorId = Annotated[str | None, Header(alias="X-Visitor-Id")]


# ---------- demo ----------


class DemoStatus(BaseModel):
    enabled: bool


class DemoLogin(BaseModel):
    role: Literal["recruiter", "coordinator"]


@router.get("/demo/status", response_model=DemoStatus)
def demo_status() -> DemoStatus:
    return DemoStatus(enabled=get_settings().demo_enabled)


@router.post("/auth/demo", response_model=TokenResponse, dependencies=[Depends(limit_demo_login)])
def demo_login(data: DemoLogin, db: DB, x_visitor_id: VisitorId = None) -> TokenResponse:
    """Sign in to a seeded read-only demo account. No password: the account can't change anything."""
    settings = get_settings()
    if not settings.demo_enabled:
        raise HTTPException(http.HTTP_404_NOT_FOUND, "The demo is switched off.")
    user = db.users.find_one({"email": DEMO_EMAILS[data.role], "demo": True})
    if user is None:
        raise HTTPException(http.HTTP_503_SERVICE_UNAVAILABLE, "The demo is not set up yet.")
    count_event(db, _visitor(x_visitor_id), f"demo_{data.role}")
    return TokenResponse(
        access_token=create_access_token(str(user["_id"]), user["role"], demo=True),
        expires_in=settings.demo_token_minutes * 60,
        user=users.to_public(user),
    )


# ---------- guest checks ----------


@router.get("/guest/job-library", response_model=JobLibrary)
def guest_job_library() -> JobLibrary:
    return build_job_library()


@router.get("/guest/sample-resume")
def sample_resume() -> dict[str, str]:
    return {"file_name": "sample-resume.txt", "text": SAMPLE_RESUME}


@router.post("/guest/check", response_model=AnalyzeResponse, dependencies=[Depends(limit_guest)])
async def guest_check(
    db: DB,
    file: Annotated[UploadFile | None, File(description="Resume PDF")] = None,
    resume_text: Annotated[str | None, Form(max_length=100_000)] = None,
    company: Annotated[str | None, Form(max_length=100)] = None,
    role: Annotated[str | None, Form(max_length=40)] = None,
    jd_text: Annotated[str | None, Form(min_length=MIN_TEXT, max_length=MAX_TEXT)] = None,
    x_visitor_id: VisitorId = None,
) -> AnalyzeResponse:
    """Score a resume without an account. No LLM; the resume is not stored."""
    if jd_text:
        jd = jd_text
    elif role in job_library.ROLES:
        jd = job_library.sample_jd(
            company if company in job_library.COMPANY_BY_NAME else None, role
        )
    else:
        raise HTTPException(
            http.HTTP_422_UNPROCESSABLE_CONTENT, "Pick a role or paste a job description."
        )

    page_count: int | None = None
    if file is not None:
        parsed = await read_pdf(file)
        text, page_count = parsed.text, parsed.page_count
    else:
        text = (resume_text or "").strip()
    if len(text) < MIN_TEXT:
        raise HTTPException(http.HTTP_400_BAD_REQUEST, "Add your resume (a PDF or its text) first.")

    result = await run_in_threadpool(get_score_only_analysis, text[:MAX_TEXT], jd, page_count)
    count_event(db, _visitor(x_visitor_id), "guest_checks")
    return result


# ---------- counting ----------


class VisitIn(BaseModel):
    path: str = Field(default="/", max_length=200)


@router.post("/visits", status_code=http.HTTP_204_NO_CONTENT, dependencies=[Depends(limit_visit)])
def visit(_: VisitIn, db: DB, x_visitor_id: VisitorId = None) -> Response:
    """One page view from one browser (counted once per browser session by the frontend)."""
    count_event(db, _visitor(x_visitor_id), "page_views")
    return Response(status_code=http.HTTP_204_NO_CONTENT)


class UsageStats(BaseModel):
    """Real usage only: demo accounts and their data are left out of every number."""

    unique_visitors: int = Field(description="Distinct browsers that opened the site")
    visitors_last_7_days: int
    guest_visitors: int = Field(description="Browsers that scored a resume without an account")
    guest_checks: int = Field(description="Resume checks run without an account")
    demo_visitors: int = Field(description="Browsers that opened the recruiter or coordinator demo")
    student_accounts: int = Field(description="Students who signed up")
    students_with_resume: int
    analyses_by_students: int = Field(description="Full analyses run by signed-in students")


@router.get("/coordinator/stats", response_model=UsageStats)
def usage_stats(db: DB, user: Coordinator) -> UsageStats:
    """How many people used HireIQ. Real coordinators only."""
    if is_demo(user):
        raise HTTPException(http.HTTP_404_NOT_FOUND, "Not available in the demo.")
    week_ago = _now() - timedelta(days=7)
    real_students: list[Doc] = list(
        db.users.find({"role": "student", "demo": {"$ne": True}}, {"_id": 1})
    )
    ids = [s["_id"] for s in real_students]
    guest_total = next(
        db.visitors.aggregate([{"$group": {"_id": None, "n": {"$sum": "$guest_checks"}}}]),
        {"n": 0},
    )["n"]
    return UsageStats(
        unique_visitors=db.visitors.count_documents({}),
        visitors_last_7_days=db.visitors.count_documents({"last_seen": {"$gte": week_ago}}),
        guest_visitors=db.visitors.count_documents({"guest_checks": {"$gt": 0}}),
        guest_checks=int(guest_total),
        demo_visitors=db.visitors.count_documents(
            {"$or": [{"demo_recruiter": {"$gt": 0}}, {"demo_coordinator": {"$gt": 0}}]}
        ),
        student_accounts=len(ids),
        students_with_resume=db.resumes.count_documents({"user_id": {"$in": ids}}),
        analyses_by_students=db.analyses.count_documents({"user_id": {"$in": ids}}),
    )
