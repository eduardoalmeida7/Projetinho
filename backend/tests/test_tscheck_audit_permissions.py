"""Criterion: API validation and permissions on the audit endpoint.

- GET /api/audit?periodo=custom&inicio=2026-11-05&fim=2026-11-01 -> 422 (fim < inicio)
- cozinha user GET /api/audit -> 403 (role has no permission)
- unauthenticated GET /api/audit -> 401
"""

import httpx
import pytest


def test_audit_custom_period_invalid_range_returns_422(client):
    r = client.post("/auth/login", json={"email": "expedicao@aladim.com", "senha": "Expedicao@123"})
    assert r.status_code == 200
    r = client.get(
        "/audit",
        params={"periodo": "custom", "inicio": "2026-11-05", "fim": "2026-11-01"},
    )
    assert r.status_code == 422, r.text


def test_audit_forbidden_for_cozinha_role(client):
    r = client.post("/auth/login", json={"email": "cozinha@aladim.com", "senha": "Cozinha@123"})
    assert r.status_code == 200
    r = client.get("/audit")
    assert r.status_code == 403, r.text


def test_audit_unauthenticated_returns_401():
    with httpx.Client(base_url=client_base_url()) as anon:
        r = anon.get("/audit")
        assert r.status_code == 401, r.text


def client_base_url() -> str:
    import os

    backend_url = os.environ.get("BACKEND_URL", "http://localhost:8001")
    return f"{backend_url}/api"
