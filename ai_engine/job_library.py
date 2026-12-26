"""Well-known companies, the roles they hire freshers for, and sample JDs.

Lets a student check a resume against "Google SDE-1" even when Google is not
visiting campus and no real JD is at hand.

Honesty rules (decision 67):
- A sample JD is written by HireIQ from the skills that public postings for
  that kind of role commonly ask for. It is NOT the company's official posting,
  and every place that shows one says so and suggests pasting the real JD.
- Company-specific text is limited to what is safe to say about a whole group
  (product, IT services, finance, analytics/consulting). No invented salaries,
  team names, headcounts or interview rounds.

The skill names below are taxonomy names (ai_engine/skills.py) so the scorer
recognises them; a test checks that every one of them is found.
"""

from __future__ import annotations

import re
from dataclasses import dataclass
from functools import lru_cache
from typing import Literal

Kind = Literal["product", "services", "finance", "analytics"]

KIND_LABEL: dict[Kind, str] = {
    "product": "Product / tech company",
    "services": "IT services company",
    "finance": "Bank / fintech technology",
    "analytics": "Analytics / consulting",
}

# One honest line per group, added to every sample JD of that group.
KIND_NOTE: dict[Kind, str] = {
    "product": (
        "Product companies usually test data structures, algorithms and problem solving "
        "in coding rounds, then look at projects."
    ),
    "services": (
        "IT services companies usually hire freshers in large batches through an aptitude "
        "test and a technical interview, then train them for client projects."
    ),
    "finance": (
        "Technology teams at banks and fintechs build trading, payments and risk systems, "
        "so reliability, clean code and SQL matter."
    ),
    "analytics": (
        "Analytics and consulting firms look for structured problem solving, clear "
        "communication with clients, and hands-on work with data."
    ),
}


@dataclass(frozen=True)
class RoleTemplate:
    key: str
    title: str
    aliases: tuple[str, ...]
    summary: str
    duties: tuple[str, ...]
    must: tuple[str, ...]
    nice: tuple[str, ...]


ROLES: dict[str, RoleTemplate] = {
    r.key: r
    for r in [
        RoleTemplate(
            key="sde1",
            title="SDE-1 / Software Engineer (new grad)",
            aliases=(
                "sde1",
                "sde-1",
                "sde 1",
                "sde i",
                "sde",
                "swe",
                "swe1",
                "swe-1",
                "swe 1",
                "software engineer",
                "software developer",
                "software development engineer",
                "new grad",
                "l3",
            ),
            summary="Design, build and maintain software features as part of an engineering team.",
            duties=(
                "Write clean, tested code for new features and bug fixes",
                "Take part in code reviews and design discussions",
                "Debug production issues with senior engineers",
            ),
            must=("data structures", "algorithms", "oop", "dbms", "operating systems", "sql"),
            # No language named: one good language is enough, and naming three would
            # mark two of them "missing" for almost everyone.
            nice=("system design", "computer networks", "git", "rest api"),
        ),
        RoleTemplate(
            key="sde_intern",
            title="Software Engineering Intern",
            aliases=(
                "sde intern",
                "swe intern",
                "software intern",
                "software engineering intern",
                "intern",
                "internship",
                "summer intern",
            ),
            summary="A 2-6 month internship on a real team, usually ending in a pre-placement offer decision.",
            duties=(
                "Build and ship one scoped project with a mentor",
                "Write tests and documentation for your code",
                "Present your work at the end of the internship",
            ),
            must=("data structures", "algorithms", "oop"),
            nice=("git", "sql", "rest api"),
        ),
        RoleTemplate(
            key="frontend",
            title="Frontend Engineer",
            aliases=(
                "frontend",
                "front end",
                "front-end",
                "ui developer",
                "ui engineer",
                "react developer",
            ),
            summary="Build fast, accessible web interfaces used by many people.",
            duties=(
                "Build reusable UI components from designs",
                "Improve page load speed and accessibility",
                "Work with backend engineers on APIs",
            ),
            must=("javascript", "html", "css", "react", "typescript"),
            nice=("next.js", "redux", "jest", "webpack", "rest api", "git", "figma"),
        ),
        RoleTemplate(
            key="backend",
            title="Backend Engineer",
            aliases=("backend", "back end", "back-end", "api developer", "server side"),
            summary="Build the APIs, services and databases behind the product.",
            duties=(
                "Design and build REST APIs and services",
                "Model data and write efficient queries",
                "Monitor and improve reliability and latency",
            ),
            must=("data structures", "algorithms", "rest api", "sql", "dbms"),
            nice=(
                "java",
                "spring boot",
                "node.js",
                "python",
                "microservices",
                "redis",
                "kafka",
                "docker",
                "system design",
            ),
        ),
        RoleTemplate(
            key="fullstack",
            title="Full Stack Developer",
            aliases=(
                "full stack",
                "fullstack",
                "full-stack",
                "mern",
                "mern stack",
                "web developer",
                "web dev",
            ),
            summary="Own features end to end, from the database to the screen.",
            duties=(
                "Build features across the frontend and backend",
                "Write APIs and the pages that use them",
                "Deploy and monitor what you build",
            ),
            must=("javascript", "react", "node.js", "rest api", "sql"),
            nice=("typescript", "mongodb", "express.js", "docker", "git", "aws", "html", "css"),
        ),
        RoleTemplate(
            key="android",
            title="Android Developer",
            aliases=(
                "android",
                "android developer",
                "mobile developer",
                "app developer",
                "mobile engineer",
            ),
            summary="Build and improve the company's Android app.",
            duties=(
                "Build app screens and features",
                "Improve app performance, battery use and crash rate",
                "Integrate with backend APIs",
            ),
            must=("android", "kotlin", "java", "oop", "data structures"),
            nice=("jetpack compose", "rest api", "firebase", "git", "unit testing"),
        ),
        RoleTemplate(
            key="data_analyst",
            title="Data Analyst",
            aliases=(
                "data analyst",
                "business intelligence",
                "bi analyst",
                "analytics analyst",
                "product analyst",
            ),
            summary="Turn data into answers and dashboards that teams use to decide.",
            duties=(
                "Write SQL to answer business questions",
                "Build and maintain dashboards",
                "Present findings and recommendations to stakeholders",
            ),
            must=("sql", "excel", "statistics", "python"),
            nice=("power bi", "tableau", "pandas", "a/b testing", "bigquery"),
        ),
        RoleTemplate(
            key="data_scientist",
            title="Data Scientist",
            aliases=("data scientist", "data science", "ds"),
            summary="Build models and run analyses that improve products and decisions.",
            duties=(
                "Explore data and build predictive models",
                "Design and read experiments",
                "Explain results to non-technical teams",
            ),
            must=("python", "machine learning", "statistics", "sql", "pandas"),
            nice=("scikit-learn", "deep learning", "a/b testing", "numpy", "tensorflow", "pytorch"),
        ),
        RoleTemplate(
            key="ml_engineer",
            title="ML / AI Engineer",
            aliases=(
                "ml engineer",
                "machine learning engineer",
                "ai engineer",
                "mle",
                "ai/ml",
                "aiml",
                "ai ml",
                "genai",
                "gen ai",
                "llm engineer",
                "machine learning",
                "ml",
            ),
            summary="Train, ship and monitor machine-learning models in production.",
            duties=(
                "Build training and evaluation pipelines",
                "Deploy models behind APIs and monitor them",
                "Work on LLM features such as retrieval and prompting",
            ),
            must=("python", "machine learning", "deep learning", "pytorch", "data structures"),
            nice=("tensorflow", "nlp", "llm", "rag", "mlops", "docker", "hugging face", "sql"),
        ),
        RoleTemplate(
            key="data_engineer",
            title="Data Engineer",
            aliases=("data engineer", "etl developer", "big data", "data platform"),
            summary="Build the pipelines and warehouses that every analysis depends on.",
            duties=(
                "Build batch and streaming data pipelines",
                "Model data in the warehouse",
                "Keep pipelines reliable and well monitored",
            ),
            must=("sql", "python", "etl", "data warehousing"),
            nice=("apache spark", "airflow", "kafka", "aws", "snowflake", "dbt", "bigquery"),
        ),
        RoleTemplate(
            key="devops",
            title="DevOps / Cloud Engineer",
            aliases=(
                "devops",
                "dev ops",
                "sre",
                "site reliability",
                "cloud engineer",
                "platform engineer",
                "infrastructure engineer",
            ),
            summary="Keep systems running, automate deployments and manage cloud infrastructure.",
            duties=(
                "Build and maintain CI/CD pipelines",
                "Manage containers and cloud resources",
                "Set up monitoring and respond to incidents",
            ),
            must=("linux", "docker", "ci/cd", "aws", "bash"),
            nice=(
                "kubernetes",
                "terraform",
                "jenkins",
                "prometheus",
                "grafana",
                "python",
                "computer networks",
            ),
        ),
        RoleTemplate(
            key="qa",
            title="QA / SDET (Test Engineer)",
            aliases=(
                "qa",
                "sdet",
                "test engineer",
                "quality assurance",
                "automation tester",
                "tester",
                "quality engineer",
            ),
            summary="Find bugs before users do, mostly through automated tests.",
            duties=(
                "Write automated UI and API tests",
                "Plan test cases for new features",
                "Track and reproduce bugs with developers",
            ),
            must=("unit testing", "selenium", "java", "sql"),
            nice=("python", "pytest", "junit", "cypress", "rest api", "ci/cd", "git"),
        ),
        RoleTemplate(
            key="pm",
            title="Associate Product Manager",
            aliases=(
                "product manager",
                "apm",
                "associate product manager",
                "pm",
                "product management",
                "product role",
            ),
            summary="Decide what to build and why, and work with engineering and design to ship it.",
            duties=(
                "Talk to users and turn problems into clear requirements",
                "Prioritise features using data",
                "Work with engineers and designers through launch",
            ),
            must=("sql", "a/b testing", "excel"),
            nice=("figma", "statistics", "tableau", "python"),
        ),
        RoleTemplate(
            key="ba",
            title="Business Analyst",
            aliases=("business analyst", "ba", "analyst", "business analytics"),
            summary="Connect business teams and tech teams: gather needs, analyse data, recommend.",
            duties=(
                "Gather requirements from business teams",
                "Analyse data and build reports",
                "Write clear documents and presentations",
            ),
            must=("sql", "excel"),
            nice=("power bi", "tableau", "python", "statistics"),
        ),
        RoleTemplate(
            key="security",
            title="Security Engineer / Analyst",
            aliases=(
                "security",
                "cybersecurity",
                "cyber security",
                "security analyst",
                "security engineer",
                "infosec",
                "soc analyst",
            ),
            summary="Protect the company's systems and users from attacks.",
            duties=(
                "Monitor alerts and investigate incidents",
                "Review code and systems for vulnerabilities",
                "Help teams fix security issues",
            ),
            must=("computer networks", "linux", "operating systems", "python"),
            nice=("oauth", "jwt", "aws", "bash", "docker"),
        ),
        RoleTemplate(
            key="get",
            title="Graduate Engineer Trainee / Systems Engineer",
            aliases=(
                "graduate engineer trainee",
                "systems engineer",
                "system engineer",
                "trainee",
                "associate software engineer",
                "programmer analyst",
                "ninja",
                "tcs digital",
                "specialist programmer",
                "power programmer",
                "genc",
                "associate engineer",
            ),
            summary="Entry-level engineering role: training first, then work on client projects.",
            duties=(
                "Complete the training programme",
                "Develop and test modules for client projects",
                "Support and maintain applications",
            ),
            must=("oop", "sql", "dbms", "java"),
            nice=("python", "data structures", "html", "css", "javascript", "git", "linux"),
        ),
    ]
}

# Which roles each group usually hires freshers for (order = shown order).
KIND_ROLES: dict[Kind, tuple[str, ...]] = {
    "product": (
        "sde1",
        "sde_intern",
        "frontend",
        "backend",
        "fullstack",
        "android",
        "ml_engineer",
        "data_scientist",
        "data_engineer",
        "data_analyst",
        "devops",
        "qa",
        "security",
        "pm",
    ),
    "services": (
        "get",
        "sde1",
        "fullstack",
        "data_analyst",
        "data_engineer",
        "devops",
        "qa",
        "security",
        "ba",
    ),
    "finance": (
        "sde1",
        "sde_intern",
        "backend",
        "data_analyst",
        "data_scientist",
        "data_engineer",
        "devops",
        "qa",
        "security",
        "ba",
    ),
    "analytics": ("ba", "data_analyst", "data_scientist", "data_engineer", "ml_engineer"),
}


@dataclass(frozen=True)
class Company:
    name: str
    kind: Kind
    aliases: tuple[str, ...] = ()

    @property
    def roles(self) -> tuple[str, ...]:
        return KIND_ROLES[self.kind]


COMPANIES: tuple[Company, ...] = (
    # Product / tech
    Company("Google", "product", ("google", "alphabet")),
    Company("Microsoft", "product", ("microsoft", "msft")),
    Company("Amazon", "product", ("amazon",)),
    Company("Meta", "product", ("meta", "facebook")),
    Company("Apple", "product", ("apple",)),
    Company("Adobe", "product", ("adobe",)),
    Company("Salesforce", "product", ("salesforce",)),
    Company("Oracle", "product", ("oracle",)),
    Company("Atlassian", "product", ("atlassian",)),
    Company("Uber", "product", ("uber",)),
    Company("Intuit", "product", ("intuit",)),
    Company("Cisco", "product", ("cisco",)),
    Company("Nvidia", "product", ("nvidia",)),
    Company("Samsung R&D", "product", ("samsung", "samsung r&d", "srib")),
    Company("Walmart Global Tech", "product", ("walmart",)),
    Company("Flipkart", "product", ("flipkart",)),
    Company("Swiggy", "product", ("swiggy",)),
    Company("Zomato", "product", ("zomato", "eternal")),
    Company("Paytm", "product", ("paytm",)),
    Company("PhonePe", "product", ("phonepe", "phone pe")),
    Company("Razorpay", "product", ("razorpay",)),
    Company("CRED", "product", ("cred",)),
    Company("Meesho", "product", ("meesho",)),
    Company("Myntra", "product", ("myntra",)),
    Company("Zoho", "product", ("zoho",)),
    Company("Freshworks", "product", ("freshworks",)),
    Company("Ola", "product", ("ola",)),
    Company("Juspay", "product", ("juspay",)),
    # IT services
    Company("TCS", "services", ("tcs", "tata consultancy", "tata consultancy services")),
    Company("Infosys", "services", ("infosys", "infy")),
    Company("Wipro", "services", ("wipro",)),
    Company("HCLTech", "services", ("hcl", "hcltech", "hcl tech")),
    Company("Accenture", "services", ("accenture",)),
    Company("Cognizant", "services", ("cognizant", "cts")),
    Company("Capgemini", "services", ("capgemini",)),
    Company("Tech Mahindra", "services", ("tech mahindra", "techm")),
    Company("LTIMindtree", "services", ("ltimindtree", "lti mindtree", "mindtree", "lti")),
    Company("IBM", "services", ("ibm",)),
    # Banks / fintech technology
    Company("Goldman Sachs", "finance", ("goldman sachs", "goldman")),
    Company(
        "JPMorgan Chase",
        "finance",
        ("jpmorgan", "jp morgan", "j.p. morgan", "jpmc", "jpmorgan chase"),
    ),
    Company("Morgan Stanley", "finance", ("morgan stanley",)),
    Company("American Express", "finance", ("american express", "amex")),
    Company("Deutsche Bank", "finance", ("deutsche bank", "deutsche")),
    Company("Barclays", "finance", ("barclays",)),
    Company("Wells Fargo", "finance", ("wells fargo",)),
    Company("Citi", "finance", ("citi", "citibank", "citigroup")),
    Company("Visa", "finance", ("visa",)),
    Company("Mastercard", "finance", ("mastercard",)),
    # Analytics / consulting
    Company("Deloitte", "analytics", ("deloitte",)),
    Company("EY", "analytics", ("ey", "ernst & young", "ernst and young")),
    Company("KPMG", "analytics", ("kpmg",)),
    Company("PwC", "analytics", ("pwc",)),
    Company("ZS Associates", "analytics", ("zs", "zs associates")),
    Company("Mu Sigma", "analytics", ("mu sigma", "musigma")),
    Company("Fractal Analytics", "analytics", ("fractal", "fractal analytics")),
    Company("Tiger Analytics", "analytics", ("tiger analytics",)),
)

COMPANY_BY_NAME: dict[str, Company] = {c.name: c for c in COMPANIES}

SAMPLE_JD_NOTE = (
    "Sample JD written by HireIQ from skills common in public postings for this kind of role. "
    "It is not the company's official job description: pasting the real JD always gives a "
    "more accurate match."
)


def sample_jd(company: str | None, role_key: str) -> str:
    """A sample JD for `role_key` at `company` (None = any company, product-style).

    Each must-have skill sits on its own "Required" line and each extra on a
    "Nice to have" line, so the scorer weights them the way a real JD would
    (ai_engine/skills.py: must-haves count double).
    """
    role = ROLES[role_key]
    comp = COMPANY_BY_NAME.get(company or "")
    kind: Kind = comp.kind if comp else "product"
    at = f" at {comp.name}" if comp else ""
    lines = [
        f"{role.title}{at} (sample job description)",
        "",
        f"About the role: {role.summary} {KIND_NOTE[kind]}",
        "",
        "What you will do:",
        *(f"- {d}" for d in role.duties),
        "",
        "Requirements:",
        *(f"- Required: {s}" for s in role.must),
        "- Required: good communication and problem solving",
        "",
        "Nice to have:",
        *(f"- Nice to have: {s}" for s in role.nice),
        "- Nice to have: projects or internships that show these skills",
    ]
    return "\n".join(lines)


def target_label(company: str | None, role_key: str) -> str:
    title = ROLES[role_key].title
    return f"{company} · {title}" if company else f"{title} (any company)"


# ---------- finding a company / role in a chat message ----------


def _norm(text: str) -> str:
    return " " + re.sub(r"[^a-z0-9&/+.]+", " ", text.lower()).strip() + " "


@lru_cache(maxsize=1)
def _company_terms() -> list[tuple[str, str]]:
    """(alias, company name), longest alias first so "jp morgan" beats "morgan"."""
    terms = {_norm(a).strip(): c.name for c in COMPANIES for a in (c.name, *c.aliases)}
    return sorted(terms.items(), key=lambda t: -len(t[0]))


@lru_cache(maxsize=1)
def _role_terms() -> list[tuple[str, str]]:
    terms = {_norm(a).strip(): r.key for r in ROLES.values() for a in r.aliases}
    return sorted(terms.items(), key=lambda t: -len(t[0]))


def _find(message: str, terms: list[tuple[str, str]]) -> str | None:
    text = _norm(message)
    for alias, value in terms:
        if f" {alias} " in text:
            return value
    return None


def find_company(message: str) -> str | None:
    """The first library company named in the message (by its longest alias), or None."""
    return _find(message, _company_terms())


def find_role(message: str) -> str | None:
    """The role key named in the message, or None. "SDE-1", "sde 1" and "swe" all map to sde1."""
    return _find(message, _role_terms())
