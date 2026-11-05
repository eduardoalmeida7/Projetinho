"""Criterion: audit filters by acao and usuario combine with date period.

GET /api/audit?periodo=hoje&acao=LOGIN&usuario=Caixa should narrow results to
only matching entries (acao == LOGIN and usuario_nome containing 'Caixa').
"""

import pytest


@pytest.fixture
def expedicao_client(client):
    r = client.post("/auth/login", json={"email": "expedicao@aladim.com", "senha": "Expedicao@123"})
    assert r.status_code == 200
    return client


def test_audit_filter_by_acao(expedicao_client):
    r = expedicao_client.get("/audit", params={"periodo": "hoje", "acao": "LOGIN"})
    assert r.status_code == 200, r.text
    rows = r.json()
    assert len(rows) > 0
    assert all(row["acao"] == "LOGIN" for row in rows)


def test_audit_filter_by_acao_and_usuario(expedicao_client):
    r = expedicao_client.get(
        "/audit", params={"periodo": "hoje", "acao": "LOGIN", "usuario": "Caixa"}
    )
    assert r.status_code == 200, r.text
    rows = r.json()
    # Every remaining row must match both filters
    for row in rows:
        assert row["acao"] == "LOGIN"
        assert "caixa" in row["usuario_nome"].lower()
    # Cross-check: unfiltered-by-usuario set is a superset
    r_all_login = expedicao_client.get("/audit", params={"periodo": "hoje", "acao": "LOGIN"})
    assert len(r_all_login.json()) >= len(rows)
