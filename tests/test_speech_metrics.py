from typing import Any

import pytest

from ai_engine.speech_metrics import (
    LONG_PAUSE_SECONDS,
    Word,
    count_fillers,
    delivery_metrics,
    pauses,
    repetitions,
    tokens,
)
from ai_engine.transcribe import DISFLUENT_PROMPT, parse_transcription, transcribe


def words_from(text: str, gap_after: dict[int, float] | None = None) -> list[Word]:
    """One word every 0.4 s, with optional extra silence after word i."""
    out, t = [], 0.0
    for i, w in enumerate(text.split()):
        out.append(Word(w, t, t + 0.3))
        t += 0.4 + (gap_after or {}).get(i, 0.0)
    return out


def test_fillers_counted_and_like_kept_when_meaningful() -> None:
    text = "Um, so I would like to say, uh, it was like, basically, you know, fine. It looks like rain."
    found = count_fillers(text)
    assert found == {"um": 1, "uh": 1, "like": 1, "basically": 1, "you know": 1}


def test_hedges_and_buzzwords() -> None:
    m = delivery_metrics("I think I'm a passionate team player. Maybe I am hardworking.", [], 10.0)
    assert m.hedges == {"i think": 1, "maybe": 1}
    assert m.buzzwords == {"passionate": 1, "team player": 1, "hardworking": 1}


def test_repetitions_are_stumbles() -> None:
    assert repetitions(tokens("I I went to the the lab, um um")) == ["i", "the"]


def test_long_pauses_from_word_timings() -> None:
    ws = words_from("one two three four", gap_after={1: 2.5, 2: 0.5})
    gaps = pauses(ws)
    assert len(gaps) == 1 and gaps[0] >= LONG_PAUSE_SECONDS


def test_pace_ignores_silence_before_speaking() -> None:
    ws = [Word(w.text, w.start + 5, w.end + 5) for w in words_from("a " * 60)]
    m = delivery_metrics("a " * 60, ws, duration_seconds=40.0)
    # 60 words over about 23.9 s of talking, not over the 40 s recording
    assert 140 < m.words_per_minute < 160


def test_empty_answer() -> None:
    m = delivery_metrics("", [], 3.0)
    assert m.word_count == 0 and m.words_per_minute == 0 and m.filler_count == 0


def test_parse_groq_verbose_json() -> None:
    raw = {
        "text": " Hello there ",
        "duration": 2.5,
        "words": [
            {"word": " Hello", "start": 0.1, "end": 0.5},
            {"word": "there", "start": 0.6, "end": 1.0},
        ],
    }
    t = parse_transcription(raw)
    assert t.text == "Hello there" and t.duration_seconds == 2.5
    assert [w.text for w in t.words] == ["Hello", "there"]


class _FakeAudio:
    def __init__(self, reply: Any = None, fail: bool = False) -> None:
        self.reply, self.fail, self.kwargs = reply, fail, {}
        self.audio = self
        self.transcriptions = self

    def create(self, **kwargs: Any) -> Any:
        self.kwargs = kwargs
        if self.fail:
            raise TimeoutError("slow")
        return self.reply


def test_transcribe_asks_for_word_timings_and_keeps_fillers() -> None:
    client = _FakeAudio({"text": "um yes", "duration": 1.0, "words": []})
    assert transcribe(b"x", "a.webm", client).text == "um yes"
    assert client.kwargs["timestamp_granularities"] == ["word", "segment"]
    assert client.kwargs["prompt"] == DISFLUENT_PROMPT


def test_transcribe_drops_echoed_prompt_on_silence() -> None:
    client = _FakeAudio({"text": DISFLUENT_PROMPT, "duration": 4.0, "words": []})
    assert transcribe(b"x", "a.webm", client).text == ""


def test_transcribe_failure_is_one_error_type() -> None:
    from ai_engine.transcribe import TranscriptionError

    with pytest.raises(TranscriptionError):
        transcribe(b"x", "a.webm", _FakeAudio(fail=True))
