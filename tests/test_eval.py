"""Runs the real evaluation on the dataset: catches crashes and quality regressions."""

from pathlib import Path

from eval.run_eval import run, to_markdown


def test_eval_runs_and_current_method_beats_legacy(tmp_path: Path) -> None:
    report = run()
    assert report["dataset"]["pairs"] == 80
    methods = report["methods"]
    # The JD-aware scorer must stay clearly better than the old fixed-skill scorer.
    assert methods["hybrid_ats"]["ndcg_at_5"] > methods["legacy_fixed_skills"]["ndcg_at_5"]
    assert (
        methods["hybrid_ats"]["shortlist"]["f1"] > methods["legacy_fixed_skills"]["shortlist"]["f1"]
    )
    assert "| hybrid_ats" in to_markdown(report)
