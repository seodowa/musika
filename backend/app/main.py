import os

from fastapi import FastAPI

from app.config import Settings, load_settings


def create_app(settings: Settings) -> FastAPI:
    app = FastAPI(title="Musika API", docs_url=None, redoc_url=None, openapi_url=None)
    app.state.settings = settings

    @app.get("/health")
    def health() -> dict[str, str]:
        return {"status": "ok"}

    return app


app = create_app(load_settings(os.environ))
