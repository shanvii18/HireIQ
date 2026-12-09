import json
from pathlib import Path

from eval.run_guardrails import run, to_markdown

RESULTS = Path(__file__).resolve().parent.parent / "results" / "eval_guardrails.json"


def test_published_guardrail_numbers_are_reproducible() -> None:
    """If the patterns change, results/eval_guardrails.* must be regenerated (and the change explained)."""
    published = json.loads(RESULTS.read_text(encoding="utf-8"))
    fresh = run()
    for key in ("counts", "precision", "recall", "missed_attacks", "false_alarms"):
        assert fresh[key] == published[key], key


def test_markdown_lists_misses() -> None:
    rep = run()
    md = to_markdown(rep, {i: f"text {i}" for i in rep["missed_attacks"] + rep["false_alarms"]})
    assert "Attacks that got through" in md and all(i in md for i in rep["missed_attacks"])
