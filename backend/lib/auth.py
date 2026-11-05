"""Autenticação por sessão (JWT em cookie httpOnly) e verificação de perfis no backend."""

import os
from datetime import datetime, timedelta, timezone
from typing import Iterable

import bcrypt
import jwt
from fastapi import Depends, HTTPException, Request, Response

from lib.db import db

COOKIE = "puxafila_session"
SECRET = os.environ["JWT_SECRET"]
SESSION_HOURS = 12

ROLES = ("admin", "operador", "cozinha", "expedicao", "entregador")
ROLE_LABEL = {
    "admin": "Administrador",
    "operador": "Operador/Caixa",
    "cozinha": "Cozinha",
    "expedicao": "Expedição",
    "entregador": "Entregador",
}


def hash_password(raw: str) -> str:
    return bcrypt.hashpw(raw.encode(), bcrypt.gensalt()).decode()


def verify_password(raw: str, hashed: str) -> bool:
    try:
        return bcrypt.checkpw(raw.encode(), hashed.encode())
    except ValueError:
        return False


def set_session(response: Response, request: Request, user_id: str) -> None:
    exp = datetime.now(timezone.utc) + timedelta(hours=SESSION_HOURS)
    token = jwt.encode({"sub": user_id, "exp": exp}, SECRET, algorithm="HS256")
    secure = request.headers.get("x-forwarded-proto", request.url.scheme) == "https"
    response.set_cookie(
        COOKIE, token, httponly=True, samesite="lax", secure=secure, max_age=SESSION_HOURS * 3600, path="/"
    )


def clear_session(response: Response) -> None:
    response.delete_cookie(COOKIE, path="/")


async def current_user(request: Request) -> dict:
    token = request.cookies.get(COOKIE)
    if not token:
        raise HTTPException(401, "Não autenticado")
    try:
        payload = jwt.decode(token, SECRET, algorithms=["HS256"])
    except jwt.PyJWTError:
        raise HTTPException(401, "Sessão expirada ou inválida")
    user = await db.users.find_one({"id": payload.get("sub")}, {"_id": 0, "senha_hash": 0})
    if not user or not user.get("ativo", True):
        raise HTTPException(401, "Usuário inexistente ou desativado")
    return user


def require(*roles: str):
    allowed: Iterable[str] = roles

    async def dep(user: dict = Depends(current_user)) -> dict:
        if user["role"] != "admin" and user["role"] not in allowed:
            raise HTTPException(403, "Seu perfil não tem permissão para esta operação")
        return user

    return dep
