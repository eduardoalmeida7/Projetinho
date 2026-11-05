"""Criterion: audit report has date filters (periodo query param) and results vary by period.

Covers: GET /api/audit?periodo=hoje|ontem returns different counts, and the endpoint
accepts the documented periodo values.
"""

import pytest


@pytest.fixture
def expedicao_client(client):
    r = client.post("/auth/login", json={"email": "expedicao@aladim.com", "senha": "Expedicao@123"})
    assert r.status_code == 200
    return client


def test_audit_periodo_hoje_has_rows(expedicao_client):
    r = expedicao_client.get("/audit", params={"periodo": "hoje"})
    assert r.status_code == 200, r.text
    rows = r.json()
    assert isinstance(rows, list)
    assert len(rows) > 0, "expected today's audit log to have rows (seed data logs in today)"


def test_audit_periodo_ontem_differs_from_hoje(expedicao_client):
    r_hoje = expedicao_client.get("/audit", params={"periodo": "hoje"})
    r_ontem = expedicao_client.get("/audit", params={"periodo": "ontem"})
    assert r_hoje.status_code == 200
    assert r_ontem.status_code == 200
    hoje_rows = r_hoje.json()
    ontem_rows = r_ontem.json()
    assert len(ontem_rows) <= len(hoje_rows)
    assert len(ontem_rows) == 0  # seed data confirms no activity "yesterday"


def test_audit_periodo_todo_includes_all(expedicao_client):
    r = expedicao_client.get("/audit", params={"periodo": "todos"})
    assert r.status_code == 200, r.text
    assert len(r.json()) > 0
