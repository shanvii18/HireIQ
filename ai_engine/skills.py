"""Skill extraction with a curated taxonomy.

Each canonical skill has a list of aliases (other ways people write it).
Text is cleaned with the same function as the scorer, aliases are cleaned the
same way, and a skill is found when any alias appears as a whole term.

Ambiguous words are deliberately left out as aliases (for example "go", "r",
"c", "cv", "rest", "node", "express", "lambda") because they cause false
matches in normal English text.
"""

from __future__ import annotations

import re
from dataclasses import dataclass
from functools import lru_cache

from ai_engine.preprocessing import clean_text

# canonical name -> aliases (the canonical name is always an alias too)
SKILL_TAXONOMY: dict[str, list[str]] = {
    # Languages
    "python": [],
    "java": [],
    "javascript": ["js", "es6"],
    "typescript": [],
    "c++": ["cpp"],
    "c#": ["csharp"],
    "golang": ["go lang", "go language"],
    "rust": [],
    "kotlin": [],
    "swift": [],
    "dart": [],
    "ruby": [],
    "php": [],
    "scala": [],
    "sql": [],
    "bash": ["shell scripting", "shell script"],
    # Backend frameworks and APIs
    "spring boot": ["spring framework", "springboot"],
    "django": [],
    "flask": [],
    "fastapi": [],
    "node.js": ["nodejs"],
    "express.js": ["expressjs"],
    "ruby on rails": ["rails"],
    "laravel": [],
    ".net": ["asp.net", "dotnet"],
    "rest api": ["rest apis", "restful", "restful api"],
    "graphql": [],
    "grpc": [],
    "microservices": ["microservice"],
    "kafka": ["apache kafka"],
    "rabbitmq": [],
    "celery": [],
    # Frontend
    "react": ["react.js", "reactjs"],
    "next.js": ["nextjs"],
    "angular": [],
    "vue.js": ["vue", "vuejs"],
    "redux": [],
    "html": ["html5"],
    "css": ["css3"],
    "tailwind css": ["tailwind", "tailwindcss"],
    "sass": ["scss"],
    "webpack": [],
    "figma": [],
    # Mobile
    "android": [],
    "ios": [],
    "flutter": [],
    "react native": [],
    "jetpack compose": [],
    "firebase": [],
    # Databases
    "postgresql": ["postgres"],
    "mysql": [],
    "mongodb": ["mongo"],
    "redis": [],
    "sqlite": [],
    "dynamodb": [],
    "cassandra": [],
    "elasticsearch": [],
    "nosql": [],
    # Cloud and DevOps
    "aws": ["amazon web services"],
    "aws s3": ["s3"],
    "aws lambda": [],
    "gcp": ["google cloud", "google cloud platform"],
    "azure": ["microsoft azure"],
    "docker": [],
    "kubernetes": ["k8s"],
    "terraform": [],
    "ansible": [],
    "jenkins": [],
    "github actions": [],
    "ci/cd": ["ci cd", "continuous integration"],
    "linux": [],
    "nginx": [],
    "prometheus": [],
    "grafana": [],
    "helm": [],
    "git": ["github", "gitlab"],
    # Data engineering and analytics
    "apache spark": ["spark", "pyspark"],
    "hadoop": [],
    "airflow": ["apache airflow"],
    "dbt": [],
    "snowflake": [],
    "bigquery": [],
    "redshift": [],
    "etl": ["elt"],
    "data warehousing": ["data warehouse"],
    "pandas": [],
    "numpy": [],
    "excel": ["ms excel", "microsoft excel"],
    "power bi": ["powerbi"],
    "tableau": [],
    "statistics": ["statistical analysis"],
    "a/b testing": ["ab testing"],
    # ML and AI
    "machine learning": ["ml"],
    "deep learning": [],
    "nlp": ["natural language processing"],
    "computer vision": [],
    "scikit-learn": ["sklearn", "scikit learn"],
    "tensorflow": [],
    "keras": [],
    "pytorch": ["torch"],
    "hugging face": ["huggingface", "hugging face transformers"],
    "llm": ["llms", "large language model", "large language models"],
    "langchain": [],
    "rag": ["retrieval augmented generation", "retrieval-augmented generation"],
    "vector database": ["vector databases", "faiss", "chroma", "chromadb", "pinecone", "qdrant"],
    "prompt engineering": [],
    "mlops": [],
    "mlflow": [],
    "opencv": [],
    "spacy": [],
    "nltk": [],
    # CS fundamentals
    "data structures": ["dsa"],
    "algorithms": ["algorithm"],
    "oop": ["object oriented programming", "object-oriented programming"],
    "dbms": ["database management systems"],
    "operating systems": [],
    "computer networks": [],
    "system design": [],
    "distributed systems": [],
    # Testing
    "unit testing": ["unit tests"],
    "pytest": [],
    "junit": [],
    "jest": [],
    "selenium": [],
    "cypress": [],
    # Security
    "jwt": [],
    "oauth": ["oauth2"],
}

# Category of each skill, used for the coverage chart in reports.
# tests/test_skills.py checks every taxonomy skill appears here exactly once.
SKILL_CATEGORIES: dict[str, tuple[str, ...]] = {
    "Languages": (
        "python",
        "java",
        "javascript",
        "typescript",
        "c++",
        "c#",
        "golang",
        "rust",
        "kotlin",
        "swift",
        "dart",
        "ruby",
        "php",
        "scala",
        "sql",
        "bash",
    ),
    "Backend": (
        "spring boot",
        "django",
        "flask",
        "fastapi",
        "node.js",
        "express.js",
        "ruby on rails",
        "laravel",
        ".net",
        "rest api",
        "graphql",
        "grpc",
        "microservices",
        "kafka",
        "rabbitmq",
        "celery",
    ),
    "Frontend": (
        "react",
        "next.js",
        "angular",
        "vue.js",
        "redux",
        "html",
        "css",
        "tailwind css",
        "sass",
        "webpack",
        "figma",
    ),
    "Mobile": (
        "android",
        "ios",
        "flutter",
        "react native",
        "jetpack compose",
        "firebase",
    ),
    "Databases": (
        "postgresql",
        "mysql",
        "mongodb",
        "redis",
        "sqlite",
        "dynamodb",
        "cassandra",
        "elasticsearch",
        "nosql",
    ),
    "Cloud & DevOps": (
        "aws",
        "aws s3",
        "aws lambda",
        "gcp",
        "azure",
        "docker",
        "kubernetes",
        "terraform",
        "ansible",
        "jenkins",
        "github actions",
        "ci/cd",
        "linux",
        "nginx",
        "prometheus",
        "grafana",
        "helm",
        "git",
    ),
    "Data": (
        "apache spark",
        "hadoop",
        "airflow",
        "dbt",
        "snowflake",
        "bigquery",
        "redshift",
        "etl",
        "data warehousing",
        "pandas",
        "numpy",
        "excel",
        "power bi",
        "tableau",
        "statistics",
        "a/b testing",
    ),
    "ML & AI": (
        "machine learning",
        "deep learning",
        "nlp",
        "computer vision",
        "scikit-learn",
        "tensorflow",
        "keras",
        "pytorch",
        "hugging face",
        "llm",
        "langchain",
        "rag",
        "vector database",
        "prompt engineering",
        "mlops",
        "mlflow",
        "opencv",
        "spacy",
        "nltk",
    ),
    "CS fundamentals": (
        "data structures",
        "algorithms",
        "oop",
        "dbms",
        "operating systems",
        "computer networks",
        "system design",
        "distributed systems",
    ),
    "Testing": (
        "unit testing",
        "pytest",
        "junit",
        "jest",
        "selenium",
        "cypress",
    ),
    "Security": (
        "jwt",
        "oauth",
    ),
}

CATEGORY_OF: dict[str, str] = {s: c for c, skills in SKILL_CATEGORIES.items() for s in skills}

# Evidence: broader skill -> specific skills that demonstrate it.
# A resume listing scikit-learn and PyTorch shows machine learning even if it
# never writes the words "machine learning". Inference goes one way only:
# "machine learning" on a resume never proves PyTorch. Every entry is a tool or
# technique that cannot be used without the broader skill, so recruiters would
# agree with the match. Single level on purpose: no chains of guesses.
SKILL_EVIDENCE: dict[str, tuple[str, ...]] = {
    "machine learning": (
        "scikit-learn",
        "tensorflow",
        "keras",
        "pytorch",
        "hugging face",
        "deep learning",
        "nlp",
        "computer vision",
        "mlops",
        "mlflow",
    ),
    "deep learning": ("pytorch", "tensorflow", "keras", "hugging face"),
    "nlp": ("hugging face", "spacy", "nltk"),
    "computer vision": ("opencv",),
    "llm": ("langchain", "rag"),
    "mlops": ("mlflow",),
    "python": (
        "pandas",
        "numpy",
        "scikit-learn",
        "pytorch",
        "tensorflow",
        "keras",
        "django",
        "flask",
        "fastapi",
        "pytest",
        "langchain",
        "spacy",
        "nltk",
    ),
    "java": ("spring boot", "junit"),
    "javascript": (
        "typescript",
        "react",
        "next.js",
        "angular",
        "vue.js",
        "node.js",
        "express.js",
        "redux",
        "jest",
    ),
    "react": ("next.js", "redux", "react native"),
    "node.js": ("express.js",),
    "css": ("tailwind css", "sass"),
    "rest api": ("fastapi", "flask", "django", "spring boot", "express.js"),
    "sql": ("postgresql", "mysql", "sqlite", "bigquery", "snowflake", "redshift"),
    "nosql": ("mongodb", "dynamodb", "cassandra", "redis"),
    "dbms": ("postgresql", "mysql", "mongodb"),
    "aws": ("aws s3", "aws lambda", "dynamodb", "redshift"),
    "ci/cd": ("github actions", "jenkins"),
    "unit testing": ("pytest", "junit", "jest"),
    "data warehousing": ("snowflake", "bigquery", "redshift"),
    "etl": ("airflow", "dbt"),
    "statistics": ("a/b testing",),
    "linux": ("bash",),
}


def infer_skills(found: list[str] | set[str]) -> dict[str, list[str]]:
    """Broader skills demonstrated by specific ones, with the evidence.

    Only skills not already found explicitly are returned, e.g.
    {"machine learning": ["scikit-learn", "pytorch"]}.
    """
    have = set(found)
    inferred: dict[str, list[str]] = {}
    for broad, specific in SKILL_EVIDENCE.items():
        if broad in have:
            continue
        evidence = [s for s in specific if s in have]
        if evidence:
            inferred[broad] = evidence
    return inferred


# Words that mark a requirement as important in a job description.
_REQUIRED_MARKERS = re.compile(
    r"\b(must|required|requirement|requirements|mandatory|strong|proficien\w*|expert\w*|essential)\b"
)
_OPTIONAL_MARKERS = re.compile(r"\b(nice to have|preferred|bonus|plus|good to have|optional)\b")
_LINE_SPLIT = re.compile(r"[\n;]|(?<=[a-z])\.\s")

REQUIRED_WEIGHT = 2
DEFAULT_WEIGHT = 1


@dataclass(frozen=True)
class _CompiledSkill:
    name: str
    pattern: re.Pattern[str]


def _term_pattern(terms: list[str]) -> re.Pattern[str]:
    """One regex that matches any of the terms as a whole term."""
    alternatives = "|".join(re.escape(t) for t in sorted(terms, key=len, reverse=True))
    return re.compile(rf"(?<![a-z0-9+#.])(?:{alternatives})(?![a-z0-9+#])")


@lru_cache(maxsize=1)
def _compiled_taxonomy() -> tuple[_CompiledSkill, ...]:
    compiled = []
    for name, aliases in SKILL_TAXONOMY.items():
        # Clean aliases exactly like the text, e.g. "ci/cd" -> "cicd".
        terms = {clean_text(term) for term in [name, *aliases]}
        terms.discard("")
        compiled.append(_CompiledSkill(name, _term_pattern(sorted(terms))))
    return tuple(compiled)


def extract_skills(text: str) -> list[str]:
    """Return canonical skills found in the text, in taxonomy order."""
    cleaned = clean_text(text)
    return [s.name for s in _compiled_taxonomy() if s.pattern.search(cleaned)]


def extract_required_skills(jd_text: str) -> dict[str, int]:
    """Skills in a job description with an importance weight.

    A skill gets weight 2 if any line mentioning it contains a "must have"
    marker (must, required, strong, proficient...) and no "nice to have"
    marker; otherwise weight 1.
    """
    weights: dict[str, int] = {}
    for line in _LINE_SPLIT.split(jd_text.lower()):
        if not line.strip():
            continue
        is_optional = bool(_OPTIONAL_MARKERS.search(line))
        is_required = bool(_REQUIRED_MARKERS.search(line)) and not is_optional
        weight = REQUIRED_WEIGHT if is_required else DEFAULT_WEIGHT
        for skill in extract_skills(line):
            weights[skill] = max(weights.get(skill, 0), weight)
    return weights
