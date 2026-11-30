import os

# app.main builds the app at import time, so tests need invented settings before collection.
os.environ["API_KEY"] = "test-key-0123456789abcdefghijklmnop"
