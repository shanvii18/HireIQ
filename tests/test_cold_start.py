"""The API must start without loading the heavy text and LLM libraries.

On Vercel every cold start imports backend.main before answering the first
request. nltk (which pulls in scipy), scikit-learn and LangChain cost seconds
there, so they are loaded on first use instead. This test fails if a
module-level import brings one of them back into the startup path.
"""

from __future__ import annotations

import subprocess
import sys

HEAVY = ("nltk", "sklearn", "scipy", "langchain_core")


def test_api_import_skips_heavy_libraries() -> None:
    code = "import sys, backend.main; " f"print(','.join(m for m in {HEAVY!r} if m in sys.modules))"
    # A fresh interpreter: other tests in this process have already loaded them.
    out = subprocess.run(  # noqa: S603  (fixed command, no user input)
        [sys.executable, "-c", code], capture_output=True, text=True, check=True, timeout=120
    )
    assert out.stdout.strip() == ""
