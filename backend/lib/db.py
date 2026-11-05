"""Shared Mongo handle — import `client`/`db` from here (server.py, routers, seed.py)."""

import logging
import os
from pathlib import Path

from dotenv import load_dotenv
from motor.motor_asyncio import AsyncIOMotorClient
from pymongo import ASCENDING, DESCENDING, IndexModel

load_dotenv(Path(__file__).parent.parent / ".env")

mongo_url = os.environ["MONGO_URL"]
client = AsyncIOMotorClient(mongo_url, tz_aware=True)  # datetimes retornam com UTC (evita erro de fuso no navegador)
db = client[os.environ["DB_NAME"]]

logger = logging.getLogger(__name__)

# One entry per collection: every field a route filters, sorts, or dedupes on. Applied by ensure_indexes() at startup.
INDEXES: dict[str, list[IndexModel]] = {
    "status_checks": [IndexModel([("timestamp", DESCENDING)], name="timestamp_desc")],
    "users": [IndexModel([("id", ASCENDING)], name="id", unique=True), IndexModel([("email", ASCENDING)], name="email", unique=True)],
    "orders": [
        IndexModel([("id", ASCENDING)], name="id", unique=True),
        IndexModel([("numero", ASCENDING)], name="numero", unique=True),  # RNF009: sem duplicidade
        IndexModel([("status", ASCENDING), ("recebido_em", DESCENDING)], name="status_recebido"),
        IndexModel([("recebido_em", DESCENDING)], name="recebido"),
        IndexModel([("entregador_id", ASCENDING), ("status", ASCENDING)], name="entregador_status"),
        IndexModel([("tracking_token", ASCENDING)], name="tracking_token", sparse=True),
    ],
    "couriers": [IndexModel([("id", ASCENDING)], name="id", unique=True),
                 IndexModel([("ativo", ASCENDING), ("estado", ASCENDING), ("fila_entrada_em", ASCENDING)], name="fila")],
    "calls": [IndexModel([("id", ASCENDING)], name="id", unique=True),
              IndexModel([("pedido_id", ASCENDING), ("status", ASCENDING)], name="pedido_status"),
              IndexModel([("entregador_id", ASCENDING), ("status", ASCENDING)], name="entregador_status")],
    "messages": [IndexModel([("id", ASCENDING)], name="id", unique=True), IndexModel([("pedido_id", ASCENDING), ("criado_em", DESCENDING)], name="pedido")],
    "files": [IndexModel([("id", ASCENDING)], name="id", unique=True), IndexModel([("pedido_id", ASCENDING)], name="pedido")],
    "locations": [IndexModel([("pedido_id", ASCENDING), ("em", DESCENDING)], name="pedido_em")],
    "audit": [IndexModel([("em", DESCENDING)], name="em"), IndexModel([("entidade_id", ASCENDING), ("em", DESCENDING)], name="entidade")],
}


async def ensure_indexes() -> None:
    for collection, models in INDEXES.items():
        for model in models:  # one at a time so a bad spec skips only itself
            try:
                await db[collection].create_indexes([model])
            except Exception as exc:  # never block boot on an index; the log line names what to fix
                logger.error("ensure_indexes(%s.%s): %s", collection, model.document["name"], exc)
