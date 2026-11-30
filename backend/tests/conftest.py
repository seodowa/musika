import os

# app.main builds the app at import time, so tests need invented settings before collection.
os.environ.update(
    GOOGLE_CLIENT_ID="test-client.apps.googleusercontent.com",
    GOOGLE_TV_CLIENT_ID="test-tv-client.apps.googleusercontent.com",
    GOOGLE_TV_CLIENT_SECRET="test-tv-secret",
    ALLOWED_EMAILS="listener@example.com",
)
