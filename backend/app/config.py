from collections.abc import Mapping
from dataclasses import dataclass, field


@dataclass(frozen=True)
class Settings:
    google_client_id: str
    google_tv_client_id: str
    google_tv_client_secret: str = field(repr=False)
    allowed_emails: frozenset[str]


REQUIRED = ("GOOGLE_CLIENT_ID", "GOOGLE_TV_CLIENT_ID", "GOOGLE_TV_CLIENT_SECRET", "ALLOWED_EMAILS")


def load_settings(env: Mapping[str, str]) -> Settings:
    values = {name: env.get(name, "").strip() for name in REQUIRED}
    emails = frozenset(e.strip().lower() for e in values["ALLOWED_EMAILS"].split(",") if e.strip())
    missing = [name for name, value in values.items() if not value]
    if not emails and "ALLOWED_EMAILS" not in missing:
        missing.append("ALLOWED_EMAILS")
    if missing:
        raise SystemExit(f"Missing required settings: {', '.join(missing)}")
    return Settings(
        google_client_id=values["GOOGLE_CLIENT_ID"],
        google_tv_client_id=values["GOOGLE_TV_CLIENT_ID"],
        google_tv_client_secret=values["GOOGLE_TV_CLIENT_SECRET"],
        allowed_emails=emails,
    )
