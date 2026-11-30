import math
import time
from collections.abc import Callable

from starlette.datastructures import Headers
from starlette.exceptions import HTTPException
from starlette.types import ASGIApp, Message, Receive, Scope, Send

from app.errors import error_response

# The largest planned request body is a small JSON token payload.
MAX_BODY_BYTES = 16 * 1024


class BodySizeLimit:
    def __init__(self, app: ASGIApp, max_bytes: int = MAX_BODY_BYTES) -> None:
        self.app = app
        self.max_bytes = max_bytes

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if scope["type"] != "http":
            await self.app(scope, receive, send)
            return
        length = Headers(scope=scope).get("content-length", "")
        if length.isdigit() and int(length) > self.max_bytes:
            await error_response(413)(scope, receive, send)
            return

        received = 0

        # Chunked bodies carry no length, so count bytes as the route reads them.
        async def limited_receive() -> Message:
            nonlocal received
            message = await receive()
            received += len(message.get("body", b""))
            if received > self.max_bytes:
                raise HTTPException(413)
            return message

        await self.app(scope, limited_receive, send)


# A burst covers a playlist's worth of quick requests; the refill holds a key guesser to one try a second.
BURST = 60
PER_SECOND = 1.0
# Idle buckets are only swept once this many addresses are tracked.
SWEEP_AT = 10_000


class RateLimit:
    def __init__(
        self,
        app: ASGIApp,
        burst: int = BURST,
        per_second: float = PER_SECOND,
        clock: Callable[[], float] = time.monotonic,
    ) -> None:
        self.app = app
        self.burst = burst
        self.per_second = per_second
        self.clock = clock
        self.buckets: dict[str, tuple[float, float]] = {}

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if scope["type"] != "http":
            await self.app(scope, receive, send)
            return
        client = scope.get("client")
        wait = self.take(client[0] if client else "unknown")
        if wait:
            retry = {"Retry-After": str(math.ceil(wait))}
            await error_response(429, retry)(scope, receive, send)
            return
        await self.app(scope, receive, send)

    def take(self, address: str) -> float:
        now = self.clock()
        if len(self.buckets) >= SWEEP_AT:
            self.sweep(now)
        tokens, at = self.buckets.get(address, (self.burst, now))
        tokens = min(self.burst, tokens + (now - at) * self.per_second)
        if tokens < 1:
            self.buckets[address] = (tokens, now)
            return (1 - tokens) / self.per_second
        self.buckets[address] = (tokens - 1, now)
        return 0.0

    def sweep(self, now: float) -> None:
        refill = self.burst / self.per_second
        self.buckets = {a: b for a, b in self.buckets.items() if now - b[1] < refill}
