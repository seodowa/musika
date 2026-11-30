import os

from fastapi import FastAPI

from app.config import Settings, load_settings
from app.errors import install_error_handlers


def create_app(settings: Settings) -> FastAPI:
    app = FastAPI(title="Musika API", docs_url=None, redoc_url=None, openapi_url=None)
    app.state.settings = settings
    install_error_handlers(app)

    @app.get("/health")
    def health() -> dict[str, str]:
        return {"status": "ok"}

    return app


app = create_app(load_settings(os.environ))
