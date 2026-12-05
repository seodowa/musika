from pydantic import BaseModel


class Lyrics(BaseModel):
    text: str
    source: str | None
