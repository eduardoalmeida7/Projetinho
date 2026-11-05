"""Criterion: audit export respects filters (CSV/PDF) and returns correct content.

GET /api/audit/export?formato=pdf&periodo=hoje -> 200, application/pdf
GET /api/audit/export?formato=csv&periodo=hoje -> 200, csv with header
Data/hora;Ação;Detalhes;Usuário;Perfil
"""

import pytest


@pytest.fixture
def expedicao_client(client):
    r = client.post("/auth/login", json={"email": "expedicao@aladim.com", "senha": "Expedicao@123"})
    assert r.status_code == 200
    return client


def test_audit_export_pdf(expedicao_client):
    r = expedicao_client.get("/audit/export", params={"formato": "pdf", "periodo": "hoje"})
    assert r.status_code == 200, r.text
    assert "application/pdf" in r.headers.get("content-type", "")
    assert r.content[:4] == b"%PDF"


def test_audit_export_csv_header_and_filters(expedicao_client):
    r = expedicao_client.get("/audit/export", params={"formato": "csv", "periodo": "hoje"})
    assert r.status_code == 200, r.text
    text = r.content.decode("utf-8-sig")
    first_line = text.splitlines()[0]
    assert first_line == "Data/hora;Ação;Detalhes;Usuário;Perfil"
    # at least one data row beyond header
    assert len(text.splitlines()) > 1
