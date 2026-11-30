import pytest

from app.config import load_settings

FULL_ENV = {
    "GOOGLE_CLIENT_ID": "web.apps.googleusercontent.com",
    "GOOGLE_TV_CLIENT_ID": "tv.apps.googleusercontent.com",
    "GOOGLE_TV_CLIENT_SECRET": "tv-secret",
    "ALLOWED_EMAILS": " Listener@Example.com, ,second@example.com ",
}


def test_full_env_loads_settings():
    settings = load_settings(FULL_ENV)
    assert settings.google_client_id == "web.apps.googleusercontent.com"
    assert settings.allowed_emails == {"listener@example.com", "second@example.com"}


@pytest.mark.parametrize("name", list(FULL_ENV))
def test_missing_setting_stops_startup_and_names_it(name):
    env = {k: v for k, v in FULL_ENV.items() if k != name}
    with pytest.raises(SystemExit, match=name):
        load_settings(env)


def test_blank_allowlist_stops_startup():
    with pytest.raises(SystemExit, match="ALLOWED_EMAILS"):
        load_settings({**FULL_ENV, "ALLOWED_EMAILS": " , "})


def test_secret_never_appears_in_repr():
    assert "tv-secret" not in repr(load_settings(FULL_ENV))


def test_error_names_settings_without_values():
    with pytest.raises(SystemExit) as stopped:
        load_settings({"GOOGLE_TV_CLIENT_SECRET": "tv-secret"})
    assert "tv-secret" not in str(stopped.value)
