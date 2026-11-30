import os

import pytest
from fastapi import Request
from fastapi.testclient import TestClient

from app.config import load_settings
from app.limits import BURST, MAX_BODY_BYTES, RateLimit
from app.main import create_app


@pytest.fixture
def client():
    app = create_app(load_settings(os.environ))

    @app.post("/size")
    async def size(request: Request) -> int:
        return len(await request.body())

    return TestClient(app)


def test_body_at_the_cap_is_accepted(client):
    response = client.post("/size", content=b"x" * MAX_BODY_BYTES)
    assert response.status_code == 200
    assert response.json() == MAX_BODY_BYTES


def test_declared_length_over_the_cap_is_refused(client):
    response = client.post("/size", content=b"x" * (MAX_BODY_BYTES + 1))
    assert response.status_code == 413
    assert response.json() == {"error": "request_entity_too_large"}


def test_chunked_body_over_the_cap_is_refused(client):
    def chunks():
        for _ in range(3):
            yield b"x" * (MAX_BODY_BYTES // 2)

    response = client.post("/size", content=chunks())
    assert "content-length" not in response.request.headers
    assert response.status_code == 413
    assert response.json() == {"error": "request_entity_too_large"}


class FakeClock:
    def __init__(self) -> None:
        self.now = 0.0

    def __call__(self) -> float:
        return self.now


@pytest.fixture
def clock():
    return FakeClock()


def limited(clock: FakeClock, address: str = "203.0.113.1") -> TestClient:
    app = RateLimit(create_app(load_settings(os.environ)), burst=3, per_second=0.5, clock=clock)
    return TestClient(app, client=(address, 50000))


def test_requests_past_the_burst_get_429_with_retry_after(clock):
    client = limited(clock)
    assert [client.get("/health").status_code for _ in range(3)] == [200, 200, 200]
    response = client.get("/health")
    assert response.status_code == 429
    assert response.json() == {"error": "too_many_requests"}
    assert response.headers["retry-after"] == "2"


def test_tokens_refill_over_time(clock):
    client = limited(clock)
    for _ in range(3):
        client.get("/health")
    clock.now = 1.9
    assert client.get("/health").status_code == 429
    clock.now = 2.0
    assert client.get("/health").status_code == 200


def test_long_idle_refills_only_to_the_burst(clock):
    client = limited(clock)
    client.get("/health")
    clock.now = 3600.0
    statuses = [client.get("/health").status_code for _ in range(4)]
    assert statuses == [200, 200, 200, 429]


def test_addresses_have_separate_buckets(clock):
    first = limited(clock, "203.0.113.1")
    for _ in range(3):
        first.get("/health")
    assert first.get("/health").status_code == 429
    second = TestClient(first.app, client=("203.0.113.2", 50000))
    assert second.get("/health").status_code == 200


def test_failed_calls_count_too(clock):
    client = limited(clock)
    statuses = [client.get("/nope").status_code for _ in range(4)]
    assert statuses == [404, 404, 404, 429]


def test_sweep_forgets_only_idle_addresses(clock):
    limit = RateLimit(app=None, burst=3, per_second=0.5, clock=clock)
    limit.take("idle")
    clock.now = 6.0
    limit.take("busy")
    limit.sweep(clock.now)
    assert set(limit.buckets) == {"busy"}


def test_app_limits_each_address_to_the_burst():
    client = TestClient(create_app(load_settings(os.environ)))
    statuses = [client.get("/health").status_code for _ in range(BURST + 1)]
    assert statuses.count(200) == BURST
    assert statuses[-1] == 429
