import pytest
from fastapi.testclient import TestClient
from pydantic import ValidationError

from app.config import Settings
from app.main import create_app


def test_configured_origin_preflight(client):
    response = client.options(
        "/chat",
        headers={
            "Origin": "http://localhost:5173",
            "Access-Control-Request-Method": "POST",
            "Access-Control-Request-Headers": "content-type",
        },
    )
    assert response.status_code == 200
    assert response.headers["access-control-allow-origin"] == "http://localhost:5173"


def test_unconfigured_origin_rejected(client):
    headers = {"Origin": "https://untrusted.example", "Access-Control-Request-Method": "POST"}
    response = client.options("/chat", headers=headers)
    assert response.status_code == 400
    assert "access-control-allow-origin" not in response.headers


def test_custom_origin(settings):
    settings.frontend_origin = "http://localhost:3000"
    with TestClient(create_app(settings)) as client:
        response = client.get("/health", headers={"Origin": "http://localhost:3000"})
        assert response.headers["access-control-allow-origin"] == "http://localhost:3000"
        response = client.get("/health", headers={"Origin": "http://localhost:5173"})
        assert "access-control-allow-origin" not in response.headers


@pytest.mark.parametrize("origin", ["*", "https://*.example.com", "http://localhost:5173/path"])
def test_origin_configuration_rejects_wildcards_and_paths(origin):
    with pytest.raises(ValidationError):
        Settings(_env_file=None, frontend_origin=origin)
