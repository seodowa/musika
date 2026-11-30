import os

from fastapi import FastAPI
from ytmusicapi import YTMusic

from app.config import Settings, load_settings
from app.errors import install_error_handlers
from app.limits import BodySizeLimit, RateLimit
from app.models.ytmusic import YTMusicGateway
from app.routers import collections, search


def create_app(settings: Settings) -> FastAPI:
    app = FastAPI(title="Musika API", docs_url=None, redoc_url=None, openapi_url=None)
    app.state.settings = settings
    app.state.ytmusic = YTMusicGateway(YTMusic())
    install_error_handlers(app)
    app.add_middleware(BodySizeLimit)
    app.add_middleware(RateLimit)

    @app.get("/health")
    def health() -> dict[str, str]:
        return {"status": "ok"}

    app.include_router(search.router)
    app.include_router(collections.router)
    return app


app = create_app(load_settings(os.environ))
