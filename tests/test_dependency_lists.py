"""requirements.txt and pyproject.toml must pin the same runtime packages.

Docker and CI install requirements.txt; Vercel installs pyproject.toml's
[project].dependencies. If they drift, one deployment runs different code.
"""

import tomllib
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]


def _requirements() -> list[str]:
    lines = (ROOT / "requirements.txt").read_text(encoding="utf-8").splitlines()
    return [spec for line in lines if (spec := line.split("#", 1)[0].strip())]


def test_pyproject_dependencies_match_requirements() -> None:
    with (ROOT / "pyproject.toml").open("rb") as f:
        project = tomllib.load(f)["project"]
    assert project["dependencies"] == _requirements()


def test_every_requirement_is_pinned() -> None:
    assert all("==" in spec for spec in _requirements())
