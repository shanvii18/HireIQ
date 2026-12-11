"""Text preprocessing: normalise, remove stopwords, lemmatise.

Characters such as "+", "#" and "." are kept so that tech terms like
"c++", "c#" and "node.js" survive cleaning.
"""

from __future__ import annotations

import logging
import re
import tempfile
from functools import lru_cache
from pathlib import Path

from nltk.stem import WordNetLemmatizer
from sklearn.feature_extraction.text import ENGLISH_STOP_WORDS

logger = logging.getLogger(__name__)

_WHITESPACE = re.compile(r"\s+")
_DISALLOWED = re.compile(r"[^a-z0-9.+# ]")


class _NoLemmatizer:
    """Fallback when WordNet data cannot be loaded: words pass through unchanged.

    Scores then differ slightly (e.g. "apis" is not reduced to "api"), but the
    request succeeds instead of failing; the cause is logged.
    """

    def lemmatize(self, word: str) -> str:
        return word


@lru_cache(maxsize=1)
def _get_lemmatizer() -> WordNetLemmatizer | _NoLemmatizer:
    """Return a lemmatiser, downloading WordNet data once if it is missing.

    The download goes to the system temp folder because serverless hosts
    (Vercel) only allow writing there; the Docker image ships the data instead.
    """
    import nltk

    try:
        nltk.data.find("corpora/wordnet.zip")
    except LookupError:
        target = str(Path(tempfile.gettempdir()) / "nltk_data")
        if target not in nltk.data.path:
            nltk.data.path.append(target)
        try:
            nltk.data.find("corpora/wordnet.zip")
        except LookupError:
            logger.info("Downloading NLTK WordNet data to %s (first run only)", target)
            nltk.download("wordnet", download_dir=target, quiet=True)
    lemmatizer = WordNetLemmatizer()
    try:
        lemmatizer.lemmatize("checks")  # forces WordNet to load now, not mid-request
    except LookupError:
        logger.error("WordNet data unavailable; continuing without lemmatisation")
        return _NoLemmatizer()
    return lemmatizer


def clean_text(text: str) -> str:
    """Lowercase, collapse whitespace, and drop characters outside [a-z0-9.+# ]."""
    text = _WHITESPACE.sub(" ", text.lower())
    text = _DISALLOWED.sub("", text)
    # Strip sentence-ending dots ("python." -> "python") but keep "node.js".
    words = [w.rstrip(".") for w in text.split()]
    return " ".join(w for w in words if w)


def remove_stopwords(text: str) -> str:
    """Remove common English stopwords (scikit-learn's list)."""
    return " ".join(w for w in text.split() if w not in ENGLISH_STOP_WORDS)


def lemmatize_text(text: str) -> str:
    """Reduce each word to its dictionary form, e.g. "models" -> "model"."""
    lemmatizer = _get_lemmatizer()
    return " ".join(lemmatizer.lemmatize(w) for w in text.split())


def preprocess(text: str) -> str:
    """Full pipeline used before scoring: clean, remove stopwords, lemmatise."""
    return lemmatize_text(remove_stopwords(clean_text(text)))
