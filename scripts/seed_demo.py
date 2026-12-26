"""Fill the database with clearly-marked demo data so every mode can be tried.

Everything this script creates carries `demo: True`; demo students also get a
roll number starting with DEMO- (visible to recruiters) and demo companies end
in "(demo)". Nothing here is real: names, resumes and companies are synthetic.

Usage (from the project root, with MONGODB_URI in .env):
    python -m scripts.seed_demo            # add demo data
    python -m scripts.seed_demo --reset    # remove every demo document

Visitors open the demo staff accounts with the "Try as recruiter / coordinator"
buttons (POST /auth/demo), which need no password and give a read-only session.
So every demo account gets a random password by default; set DEMO_PASSWORD only
if you also want to sign in to them with the normal form (still read-only).
Demo students exist to be ranked, not to log in.
"""

from __future__ import annotations

import argparse
import os
import random
import secrets
import sys
from dataclasses import dataclass
from typing import Any

from pymongo.database import Database

from backend.auth_schemas import Branch, StaffCreate, StudentSignup
from backend.db import Doc, ensure_indexes, get_db
from backend.placement_schemas import CompanyIn, Eligibility, OpeningIn
from backend.repositories import placement, resumes, users

SEED = 2027  # fixed, so every run creates the same demo batch
EMAIL_DOMAIN = "demo.example.edu"
BATCH = 2027

FIRST = [
    "Aarav",
    "Ananya",
    "Vihaan",
    "Diya",
    "Kabir",
    "Isha",
    "Arjun",
    "Meera",
    "Rohan",
    "Sara",
    "Aditya",
    "Nisha",
    "Dev",
    "Tara",
    "Karan",
    "Riya",
    "Neel",
    "Pooja",
    "Yash",
    "Zoya",
]
LAST = ["Sharma", "Iyer", "Khan", "Patel", "Reddy", "Das", "Gupta", "Nair", "Singh", "Mehta"]
BRANCHES: list[Branch] = ["CSE", "CSE", "CSE", "IT", "IT", "ECE", "EE", "ME"]

# Skill "profiles": each demo student leans one way, plus a few random extras.
PROFILES: dict[str, list[str]] = {
    "backend": [
        "Python",
        "FastAPI",
        "Django",
        "SQL",
        "PostgreSQL",
        "Docker",
        "Redis",
        "REST APIs",
        "Git",
        "Linux",
    ],
    "frontend": [
        "JavaScript",
        "TypeScript",
        "React",
        "Next.js",
        "HTML",
        "CSS",
        "Tailwind",
        "Git",
        "Jest",
    ],
    "data": ["Python", "SQL", "Pandas", "NumPy", "Tableau", "Excel", "Statistics", "Power BI"],
    "ml": [
        "Python",
        "PyTorch",
        "scikit-learn",
        "Pandas",
        "NumPy",
        "Machine Learning",
        "Deep Learning",
        "NLP",
    ],
    "java": ["Java", "Spring Boot", "MySQL", "Microservices", "Kafka", "Docker", "AWS", "Git"],
}
EXTRAS = [
    "Kubernetes",
    "AWS",
    "MongoDB",
    "GraphQL",
    "CI/CD",
    "Go",
    "C++",
    "Data Structures",
    "Algorithms",
]
BULLETS: dict[str, list[str]] = {
    "backend": [
        "Built REST APIs in {a} serving {n} internal users",
        "Reduced p95 latency by {p}% with {b} caching",
        "Containerised services with Docker for the college fest app",
        "Wrote unit tests with pytest",
    ],
    "frontend": [
        "Built a {a} dashboard used by {n} students",
        "Cut bundle size by {p}% with code splitting",
        "Implemented responsive layouts with {b}",
        "Worked on the club website",
    ],
    "data": [
        "Analysed {n} rows of sales data with {a}",
        "Built a {b} dashboard tracking weekly KPIs",
        "Automated a report that saved {p}% of manual effort",
        "Responsible for cleaning survey data",
    ],
    "ml": [
        "Trained a {a} model on {n} labelled images",
        "Improved validation F1 by {p}% with augmentation",
        "Deployed a {b} model behind a Flask API",
        "Read papers on transformers",
    ],
    "java": [
        "Developed {a} microservices handling {n} requests a day",
        "Reduced build time by {p}% in CI",
        "Integrated {b} for event streaming",
        "Helped with bug fixes",
    ],
}


@dataclass(frozen=True)
class DemoStudent:
    name: str
    email: str
    branch: Branch
    cgpa: float
    roll_no: str
    resume: str | None  # None: student signed up but has not uploaded a resume


def make_resume(name: str, branch: str, profile: str, rng: random.Random) -> str:
    """A short, plain-text resume with the sections the health check looks for."""
    # Main profile, plus a little of a second one: real batches are not cleanly split.
    other = rng.choice([p for p in PROFILES if p != profile])
    main = PROFILES[profile][: rng.randint(4, len(PROFILES[profile]))]
    side = [x for x in rng.sample(PROFILES[other], 3) if x not in main]
    skills = main + side + rng.sample(EXTRAS, 2)
    picked = rng.sample(BULLETS[profile], 3)
    bullets = [
        b.format(
            a=skills[0],
            b=skills[min(2, len(skills) - 1)],
            n=rng.choice([40, 120, 500, 2000]),
            p=rng.randint(10, 45),
        )
        for b in picked
    ]
    return "\n".join(
        [
            f"{name} (synthetic demo profile)",
            f"{name.split()[0].lower()}@{EMAIL_DOMAIN} | github.com/demo",
            "Education",
            f"B.Tech {branch}, Demo Institute of Technology, {BATCH}",
            "Skills",
            ", ".join(skills),
            "Projects",
            *(f"- {b}" for b in bullets),
        ]
    )


def make_students(count: int = 40, seed: int = SEED) -> list[DemoStudent]:
    """Deterministic demo batch: the same seed always gives the same students."""
    rng = random.Random(seed)  # noqa: S311 - demo data, not security
    out = []
    for i in range(count):
        name = f"{FIRST[i % len(FIRST)]} {LAST[(i * 7 + i // len(FIRST)) % len(LAST)]}"
        branch = rng.choice(BRANCHES)
        cgpa = round(rng.uniform(6.2, 9.7), 2)
        has_resume = rng.random() > 0.12  # a few students never upload
        resume = make_resume(name, branch, rng.choice(list(PROFILES)), rng) if has_resume else None
        out.append(
            DemoStudent(
                name, f"student{i:02d}@{EMAIL_DOMAIN}", branch, cgpa, f"DEMO-{i + 1:03d}", resume
            )
        )
    return out


COMPANIES: list[dict[str, Any]] = [
    {
        "company": CompanyIn(
            name="Northwind Systems (demo)", industry="SaaS", description="Synthetic demo company."
        ),
        "openings": [
            (
                "Backend Engineer (Python)",
                "Full-time",
                18.0,
                ["CSE", "IT"],
                7.0,
                "Backend Engineer. Must have Python, SQL and REST APIs. Docker is required. "
                "Experience with FastAPI or Django. Nice to have: Redis, Kubernetes, AWS.",
            ),
            (
                "Frontend Engineer (React)",
                "Full-time",
                16.0,
                ["CSE", "IT", "ECE"],
                6.5,
                "Frontend Engineer. Must have JavaScript, TypeScript and React. Next.js is a plus. "
                "Strong HTML and CSS. Nice to have: Jest, GraphQL.",
            ),
        ],
    },
    {
        "company": CompanyIn(
            name="Kestrel Analytics (demo)",
            industry="Analytics",
            description="Synthetic demo company.",
        ),
        "openings": [
            (
                "Data Analyst",
                "Full-time",
                12.0,
                [],
                6.0,
                "Data Analyst. Must have SQL and Excel. Python with Pandas required. "
                "Build dashboards in Tableau or Power BI. Statistics knowledge expected.",
            ),
            (
                "ML Engineer Intern",
                "Internship + PPO",
                None,
                ["CSE", "IT", "ECE", "EE"],
                8.0,
                "ML intern. Must have Python and machine learning fundamentals. PyTorch or scikit-learn required. "
                "Nice to have: NLP, deep learning, Docker.",
            ),
        ],
    },
]


def reset(db: Database[Doc]) -> dict[str, int]:
    """Delete every demo document. Real data is never touched (filter is demo: True)."""
    demo_users = [u["_id"] for u in db.users.find({"demo": True}, {"_id": 1})]
    return {
        "resumes": db.resumes.delete_many({"user_id": {"$in": demo_users}}).deleted_count,
        "analyses": db.analyses.delete_many({"user_id": {"$in": demo_users}}).deleted_count,
        "openings": db.openings.delete_many({"demo": True}).deleted_count,
        "companies": db.companies.delete_many({"demo": True}).deleted_count,
        "users": db.users.delete_many({"demo": True}).deleted_count,
    }


def _mark(db: Database[Doc], collection: str, doc: Doc) -> None:
    db[collection].update_one({"_id": doc["_id"]}, {"$set": {"demo": True}})


def seed(db: Database[Doc], staff_password: str, count: int = 40) -> dict[str, int]:
    """Create demo companies, openings, staff logins and students (after removing old demo data)."""
    reset(db)
    coordinator = users.create_staff(
        db,
        StaffCreate(
            name="Demo Coordinator",
            email=f"coordinator@{EMAIL_DOMAIN}",
            password=staff_password,
            role="coordinator",
        ),
        None,
    )
    _mark(db, "users", coordinator)

    first_company = None
    for entry in COMPANIES:
        company = placement.create_company(db, entry["company"], coordinator["_id"])
        _mark(db, "companies", company)
        first_company = first_company or company
        for title, kind, ctc, branches, cgpa, jd in entry["openings"]:
            opening = placement.create_opening(
                db,
                OpeningIn(
                    company_id=str(company["_id"]),
                    title=title,
                    employment_type=kind,
                    location="Bengaluru",
                    ctc_lpa=ctc,
                    jd_text=jd,
                    eligibility=Eligibility(branches=branches, min_cgpa=cgpa, batch_year=BATCH),
                ),
                company,
                coordinator["_id"],
            )
            _mark(db, "openings", opening)

    if first_company is None:
        raise RuntimeError("COMPANIES is empty")
    recruiter = users.create_staff(
        db,
        StaffCreate(
            name="Demo Recruiter",
            email=f"recruiter@{EMAIL_DOMAIN}",
            password=staff_password,
            role="recruiter",
        ),
        first_company["_id"],
    )
    _mark(db, "users", recruiter)

    uploaded = 0
    for s in make_students(count):
        student = users.create_student(
            db,
            StudentSignup(
                name=s.name,
                email=s.email,
                password=secrets.token_urlsafe(16),
                branch=s.branch,
                batch_year=BATCH,
                cgpa=s.cgpa,
                roll_no=s.roll_no,
            ),
        )
        _mark(db, "users", student)
        if s.resume:
            resumes.save(db, student["_id"], f"{s.roll_no.lower()}.pdf", s.resume, 1)
            uploaded += 1
    return {"students": count, "resumes": uploaded, "companies": len(COMPANIES)}


def main() -> int:
    parser = argparse.ArgumentParser(description="Add or remove HireIQ demo data.")
    parser.add_argument("--reset", action="store_true", help="only remove demo data")
    parser.add_argument("--students", type=int, default=40)
    args = parser.parse_args()

    db = get_db()
    ensure_indexes(db)
    if args.reset:
        print("Removed:", reset(db))
        return 0
    password = os.environ.get("DEMO_PASSWORD") or secrets.token_urlsafe(24)
    if len(password) < 8:
        print("DEMO_PASSWORD must be at least 8 characters.", file=sys.stderr)
        return 1
    print("Created:", seed(db, password, args.students))
    print("Open the demo with the Try as recruiter / coordinator buttons (DEMO_ENABLED=true).")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
