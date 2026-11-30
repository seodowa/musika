import pytest

from app.config import MIN_KEY_LENGTH, load_settings

KEY = "k" * MIN_KEY_LENGTH


def test_key_is_loaded_and_trimmed():
    assert load_settings({"API_KEY": f"  {KEY} "}).api_key == KEY


@pytest.mark.parametrize("env", [{}, {"API_KEY": "   "}], ids=["missing", "blank"])
def test_missing_key_stops_startup(env):
    with pytest.raises(SystemExit, match="API_KEY"):
        load_settings(env)


def test_short_key_stops_startup_without_echoing_it():
    with pytest.raises(SystemExit, match="at least") as stopped:
        load_settings({"API_KEY": "short-secret"})
    assert "short-secret" not in str(stopped.value)


def test_key_never_appears_in_repr():
    assert KEY not in repr(load_settings({"API_KEY": KEY}))
