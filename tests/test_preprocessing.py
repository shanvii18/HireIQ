from ai_engine.preprocessing import clean_text, lemmatize_text, preprocess, remove_stopwords


def test_clean_text_lowercases_and_collapses_whitespace() -> None:
    assert clean_text("  Hello\n\n  WORLD\t") == "hello world"


def test_clean_text_keeps_tech_symbols() -> None:
    assert clean_text("C++, C#, Node.js!") == "c++ c# node.js"


def test_clean_text_strips_sentence_dots() -> None:
    assert clean_text("I know Python.") == "i know python"


def test_remove_stopwords() -> None:
    assert remove_stopwords("i am good at the python") == "good python"


def test_lemmatize_plural_to_singular() -> None:
    assert lemmatize_text("models databases") == "model database"


def test_preprocess_pipeline_keeps_skills() -> None:
    assert preprocess("Machine Learning and NLP with AWS") == "machine learning nlp aws"
