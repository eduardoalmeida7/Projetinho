"""Utilidades compartilhadas: tempo, auditoria (somente inserção) e configurações."""

import re
import uuid
from datetime import datetime, timezone
from typing import Any

from lib.db import db

TZ = "America/Sao_Paulo"

DEFAULT_SETTINGS: dict[str, Any] = {
    "toques_chamada": 3,
    "exigir_todas_chamadas": False,
    "som": "campainha",
    "volume": 1.0,
    "repetir_segundos": 0,
    "gps_simulacao": True,
    "gps_intervalo_s": 15,
    "gps_desatualizado_s": 120,
    "loja_lat": -22.9068,
    "loja_lng": -43.1729,
    "limite_cozinha_min": 20,
    "limite_expedicao_min": 10,
}


def now() -> datetime:
    return datetime.now(timezone.utc)


def new_id() -> str:
    return str(uuid.uuid4())


def aware(dt: datetime | None) -> datetime | None:
    if dt is None:
        return None
    return dt if dt.tzinfo else dt.replace(tzinfo=timezone.utc)


def only_digits(v: str | None) -> str:
    return re.sub(r"\D", "", v or "")


async def audit(user: dict | None, acao: str, entidade: str, entidade_id: str | None, detalhes: str = "") -> None:
    """Registro de auditoria — apenas insert; não há rota de edição/exclusão."""
    await db.audit.insert_one(
        {
            "id": new_id(),
            "em": now(),
            "acao": acao,
            "entidade": entidade,
            "entidade_id": entidade_id,
            "detalhes": detalhes,
            "usuario_id": (user or {}).get("id"),
            "usuario_nome": (user or {}).get("nome", "Sistema"),
            "usuario_role": (user or {}).get("role", "sistema"),
        }
    )


async def get_settings() -> dict[str, Any]:
    doc = await db.settings.find_one({"id": "global"}, {"_id": 0}) or {}
    return {**DEFAULT_SETTINGS, **{k: v for k, v in doc.items() if k in DEFAULT_SETTINGS}}
