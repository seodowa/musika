from collections.abc import Mapping
from dataclasses import dataclass, field

# 32 characters of a random key is far past guessing range; `secrets.token_urlsafe(32)` gives 43.
MIN_KEY_LENGTH = 32


@dataclass(frozen=True)
class Settings:
    api_key: str = field(repr=False)


def load_settings(env: Mapping[str, str]) -> Settings:
    api_key = env.get("API_KEY", "").strip()
    if not api_key:
        raise SystemExit("Missing required setting: API_KEY")
    if len(api_key) < MIN_KEY_LENGTH:
        raise SystemExit(f"API_KEY must be at least {MIN_KEY_LENGTH} characters")
    return Settings(api_key=api_key)
