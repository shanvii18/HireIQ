"""Delivery signals from a spoken answer: pace, fillers, pauses, fumbles, hedges, buzzwords.

Pure functions over the transcript and the word timings that speech-to-text returns,
so every number in the voice report can be traced and tested. These are observable
facts about the recording, not a verdict on the person: the report shows them with
plain explanations and never turns them into a "confidence score".
"""

from __future__ import annotations

import itertools
import re
from collections import Counter
from dataclasses import dataclass, field

# Pauses at least this long between two words are counted as long pauses.
LONG_PAUSE_SECONDS = 2.0
# Comfortable conversational pace, as commonly cited in public-speaking guidance.
# The report uses it to describe pace, never to score the content.
PACE_RANGE_WPM = (110, 170)

# Single-word fillers. "like" and "so" are only fillers in some positions, so they are
# counted in FILLER_PHRASES with context rules instead.
FILLER_WORDS = {"um", "umm", "uh", "uhh", "er", "erm", "ah", "hmm", "mm"}
FILLER_PHRASES = ["you know", "i mean", "sort of", "kind of", "basically", "actually", "like"]
HEDGES = [
    "i think",
    "i guess",
    "i feel like",
    "maybe",
    "probably",
    "i'm not sure",
    "i am not sure",
    "not really sure",
    "i suppose",
    "hopefully",
]
# Words that sound impressive but say little unless backed by an example.
BUZZWORDS = [
    "synergy",
    "passionate",
    "hardworking",
    "hard-working",
    "team player",
    "go-getter",
    "think outside the box",
    "results-driven",
    "detail-oriented",
    "self-motivated",
    "dynamic",
    "leverage",
    "proactive",
    "perfectionist",
    "fast learner",
    "quick learner",
    "best of breed",
    "value add",
]

_WORD = re.compile(r"[a-z']+")


@dataclass(frozen=True)
class Word:
    """One recognised word with its start and end time in seconds."""

    text: str
    start: float
    end: float


@dataclass(frozen=True)
class DeliveryMetrics:
    duration_seconds: float
    word_count: int
    words_per_minute: float
    fillers: dict[str, int] = field(default_factory=dict)
    filler_count: int = 0
    long_pauses: int = 0
    longest_pause_seconds: float = 0.0
    repetitions: list[str] = field(default_factory=list)
    hedges: dict[str, int] = field(default_factory=dict)
    buzzwords: dict[str, int] = field(default_factory=dict)


def tokens(text: str) -> list[str]:
    return _WORD.findall(text.lower().replace("\u2019", "'"))


def _count_phrases(toks: list[str], phrases: list[str]) -> dict[str, int]:
    """Count whole-word phrase matches; each token is used by at most one phrase."""
    joined = " " + " ".join(toks) + " "
    found: dict[str, int] = {}
    for phrase in sorted(phrases, key=len, reverse=True):  # longest first
        needle = f" {phrase} "
        n = joined.count(needle)
        if n:
            found[phrase] = n
            joined = joined.replace(needle, " # ")
    return found


def _filler_like(toks: list[str]) -> int:
    """'like' as a filler: not after a verb that takes it ('would like', 'looks like', ...)."""
    keep_before = {
        "would",
        "i'd",
        "looks",
        "look",
        "looked",
        "feel",
        "feels",
        "felt",
        "seems",
        "just",
        "things",
        "something",
    }
    return sum(
        1 for i, t in enumerate(toks) if t == "like" and (i == 0 or toks[i - 1] not in keep_before)
    )


def count_fillers(text: str) -> dict[str, int]:
    toks = tokens(text)
    found = Counter(t for t in toks if t in FILLER_WORDS)
    phrases = _count_phrases(
        [t for t in toks if t not in FILLER_WORDS], [p for p in FILLER_PHRASES if p != "like"]
    )
    found.update(phrases)
    likes = _filler_like(toks)
    if likes:
        found["like"] = likes
    return dict(found)


def repetitions(toks: list[str]) -> list[str]:
    """Stumbles such as 'I I went' or 'the the': the same word said twice in a row."""
    return [a for a, b in itertools.pairwise(toks) if a == b and a not in FILLER_WORDS]


def pauses(words: list[Word]) -> list[float]:
    """Gaps between consecutive words that are at least LONG_PAUSE_SECONDS long."""
    return [
        round(b.start - a.end, 2)
        for a, b in itertools.pairwise(words)
        if b.start - a.end >= LONG_PAUSE_SECONDS
    ]


def delivery_metrics(text: str, words: list[Word], duration_seconds: float) -> DeliveryMetrics:
    """All delivery signals for one answer.

    Pace uses the time from the first to the last word, so silence before the
    student starts talking does not count against them.
    """
    toks = tokens(text)
    spoken = [t for t in toks if t not in FILLER_WORDS]
    if len(words) >= 2:
        talk_time = max(words[-1].end - words[0].start, 1.0)
    else:
        talk_time = max(duration_seconds, 1.0)
    fillers = count_fillers(text)
    gaps = pauses(words)
    return DeliveryMetrics(
        duration_seconds=round(duration_seconds, 1),
        word_count=len(spoken),
        words_per_minute=round(len(spoken) / talk_time * 60, 1) if spoken else 0.0,
        fillers=fillers,
        filler_count=sum(fillers.values()),
        long_pauses=len(gaps),
        longest_pause_seconds=max(gaps, default=0.0),
        repetitions=repetitions(toks),
        hedges=_count_phrases(toks, HEDGES),
        buzzwords=_count_phrases(toks, BUZZWORDS),
    )
