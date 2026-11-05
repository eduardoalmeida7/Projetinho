"""Seed idempotente dos usuários de demonstração (um por perfil). Executado na inicialização e via `python seed.py`."""

import asyncio

from lib.auth import hash_password
from lib.common import new_id, now
from lib.db import db, ensure_indexes

USERS = [
    ("Administrador", "admin@aladim.com", "Admin@123", "admin"),
    ("Caixa Aladim", "caixa@aladim.com", "Caixa@123", "operador"),
    ("Cozinha Aladim", "cozinha@aladim.com", "Cozinha@123", "cozinha"),
    ("Expedição Aladim", "expedicao@aladim.com", "Expedicao@123", "expedicao"),
    ("Entregador Teste", "entregador@aladim.com", "Entregador@123", "entregador"),
]


async def seed_users() -> None:
    courier = await db.couriers.find_one({"id": "courier-teste"})
    if not courier:
        await db.couriers.insert_one({"id": "courier-teste", "nome": "Entregador Teste", "telefone": "(21) 99999-0000", "placa": "TST0A00",
                                      "ativo": True, "estado": "DISPONIVEL", "pedido_atual_id": None, "fila_entrada_em": now(),
                                      "criado_em": now(), "is_demo": False})
    for nome, email, senha, role in USERS:
        if await db.users.find_one({"email": email}):
            continue
        await db.users.insert_one({"id": new_id(), "nome": nome, "email": email, "senha_hash": hash_password(senha), "role": role,
                                   "ativo": True, "entregador_id": "courier-teste" if role == "entregador" else None, "criado_em": now()})


if __name__ == "__main__":
    async def main():
        await ensure_indexes()
        await seed_users()
        print("seed ok")

    asyncio.run(main())
