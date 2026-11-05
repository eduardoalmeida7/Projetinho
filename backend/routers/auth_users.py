"""Autenticação, sessão e gestão de usuários (somente administrador)."""

import time

from fastapi import APIRouter, Depends, HTTPException, Request, Response
from pymongo.errors import DuplicateKeyError

from lib.auth import clear_session, current_user, hash_password, require, set_session, verify_password
from lib.common import audit, new_id, now
from lib.db import db
from models.schemas import LoginIn, Ok, User, UserIn

router = APIRouter()

_failures: dict[str, list[float]] = {}  # proteção simples contra força bruta (por e-mail)
MAX_FAIL, WINDOW = 5, 300


@router.post("/auth/login", response_model=User)
async def login(body: LoginIn, request: Request, response: Response):
    email = body.email.strip().lower()
    recent = [t for t in _failures.get(email, []) if time.time() - t < WINDOW]
    if len(recent) >= MAX_FAIL:
        raise HTTPException(429, "Muitas tentativas. Aguarde 5 minutos.")
    doc = await db.users.find_one({"email": email})
    if not doc or not doc.get("ativo", True) or not verify_password(body.senha, doc["senha_hash"]):
        _failures[email] = recent + [time.time()]
        raise HTTPException(401, "E-mail ou senha inválidos")
    _failures.pop(email, None)
    set_session(response, request, doc["id"])
    await audit(doc, "LOGIN", "usuario", doc["id"])
    return User(**doc)


@router.post("/auth/logout", response_model=Ok)
async def logout(response: Response):
    clear_session(response)
    return Ok()


@router.get("/auth/me", response_model=User)
async def me(user: dict = Depends(current_user)):
    return User(**user)


@router.get("/users", response_model=list[User])
async def list_users(_: dict = Depends(require())):
    return [User(**u) for u in await db.users.find({}, {"_id": 0}).sort("nome", 1).to_list(500)]


def _clean(body: UserIn) -> dict:
    data = body.model_dump(exclude={"senha"})
    data["email"] = data["email"].strip().lower()
    if data["role"] != "entregador":
        data["entregador_id"] = None
    return data


@router.post("/users", response_model=User)
async def create_user(body: UserIn, user: dict = Depends(require())):
    if not body.senha:
        raise HTTPException(422, "Informe uma senha (mínimo 6 caracteres)")
    doc = {"id": new_id(), **_clean(body), "senha_hash": hash_password(body.senha), "criado_em": now()}
    try:
        await db.users.insert_one(doc)
    except DuplicateKeyError:
        raise HTTPException(409, "Já existe um usuário com esse e-mail")
    await audit(user, "USUARIO_CRIADO", "usuario", doc["id"], f"{doc['email']} ({doc['role']})")
    return User(**doc)


@router.put("/users/{id}", response_model=User)
async def update_user(id: str, body: UserIn, user: dict = Depends(require())):
    data = _clean(body)
    if body.senha:
        data["senha_hash"] = hash_password(body.senha)
    if id == user["id"] and (not data["ativo"] or data["role"] != "admin"):
        raise HTTPException(400, "Você não pode desativar ou rebaixar o próprio acesso")
    try:
        doc = await db.users.find_one_and_update({"id": id}, {"$set": data}, return_document=True, projection={"_id": 0})
    except DuplicateKeyError:
        raise HTTPException(409, "Já existe um usuário com esse e-mail")
    if not doc:
        raise HTTPException(404, "Usuário não encontrado")
    await audit(user, "USUARIO_ALTERADO", "usuario", id, f"{doc['email']} ({doc['role']}, ativo={doc['ativo']})")
    return User(**doc)
