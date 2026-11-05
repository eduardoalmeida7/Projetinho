"""Configurações, backup/restauração (inclui formato legado do puxafila.html), demonstração e reset."""

import base64
from datetime import datetime, timedelta

from bson import Binary
from fastapi import APIRouter, Body, Depends, HTTPException

from lib.auth import current_user, require
from lib.common import audit, get_settings, new_id, now
from lib.db import db
from models.schemas import Ok, Settings

router = APIRouter()
COLLECTIONS = ["orders", "couriers", "calls", "messages", "files", "settings", "audit"]
FORMAT = "puxafila-backup-v2"


@router.get("/settings", response_model=Settings)
async def read_settings(_: dict = Depends(current_user)):
    return Settings(**await get_settings())


@router.put("/settings", response_model=Settings)
async def save_settings(body: Settings, user: dict = Depends(require())):
    await db.settings.update_one({"id": "global"}, {"$set": body.model_dump()}, upsert=True)
    await audit(user, "CONFIGURACOES_ALTERADAS", "sistema", "global", str(body.model_dump()))
    return body


def _enc(v):
    if isinstance(v, datetime):
        return {"$date": v.isoformat()}
    if isinstance(v, (bytes, Binary)):
        return {"$b64": base64.b64encode(bytes(v)).decode()}
    if isinstance(v, dict):
        return {k: _enc(x) for k, x in v.items() if k != "_id"}
    if isinstance(v, list):
        return [_enc(x) for x in v]
    return v


def _dec(v):
    if isinstance(v, dict):
        if set(v) == {"$date"}:
            return datetime.fromisoformat(v["$date"])
        if set(v) == {"$b64"}:
            return Binary(base64.b64decode(v["$b64"]))
        return {k: _dec(x) for k, x in v.items()}
    if isinstance(v, list):
        return [_dec(x) for x in v]
    return v


@router.get("/system/backup")
async def backup(user: dict = Depends(require())):
    data = {c: _enc(await db[c].find({}, {"_id": 0}).to_list(100000)) for c in COLLECTIONS}
    await audit(user, "BACKUP_GERADO", "sistema", None, ", ".join(f"{c}={len(v)}" for c, v in data.items()))
    return {"formato": FORMAT, "gerado_em": now().isoformat(), "dados": data}


def _legacy_status(s: str) -> str:
    return {"FILA": "AGUARDANDO_ENTREGADOR", "ASSOCIADO": "SAIU_PARA_ENTREGA", "FINALIZADO": "ENTREGUE"}.get(s, "AGUARDANDO_ENTREGADOR")


async def _restore_legacy(data: dict, user: dict) -> str:
    """Importa o JSON exportado pelo puxafila.html original (motoqueiros/pedidos/historico) sem apagar dados."""
    ev = lambda st, em: {"status": st, "em": em, "por": "Importação legado"}  # noqa: E731
    motos = {}
    for m in data.get("motoqueiros", []):
        if await db.couriers.find_one({"id": m.get("id")}):
            continue
        busy = m.get("status") in ("RECEBENDO", "EM_ENTREGA") and m.get("pedidoAtual")
        doc = {"id": m.get("id") or new_id(), "nome": m.get("nome") or "Sem nome", "telefone": m.get("telefone", ""),
               "placa": (m.get("placa") or "").upper(), "ativo": m.get("ativo", True) is not False,
               "estado": "EM_ENTREGA" if busy else "DISPONIVEL", "pedido_atual_id": m.get("pedidoAtual") if busy else None,
               "fila_entrada_em": datetime.fromisoformat(m["criadoEm"].replace("Z", "+00:00")) if m.get("criadoEm") else now(),
               "criado_em": now(), "is_demo": str(m.get("id", "")).startswith("demo_")}
        await db.couriers.insert_one(doc)
        motos[doc["id"]] = doc["nome"]
    n_ped = 0
    for p in data.get("pedidos", []):
        if not p.get("numero") or await db.orders.find_one({"numero": str(p["numero"])}):
            continue
        criado = datetime.fromisoformat(p["criadoEm"].replace("Z", "+00:00")) if p.get("criadoEm") else now()
        st = _legacy_status(p.get("status", "FILA"))
        hist = [ev("RECEBIDO", criado), ev("AGUARDANDO_ENTREGADOR", criado)]
        if st != "AGUARDANDO_ENTREGADOR":
            hist += [ev("ENTREGADOR_ASSOCIADO", criado), ev("SAIU_PARA_ENTREGA", criado)]
        if st == "ENTREGUE":
            fin = datetime.fromisoformat(p["finalizadoEm"].replace("Z", "+00:00")) if p.get("finalizadoEm") else criado
            hist.append(ev("ENTREGUE", fin))
        oid = p.get("id") or new_id()
        doc_pedido = None
        if p.get("anexoData", "").startswith("data:"):
            raw = base64.b64decode(p["anexoData"].split(",", 1)[1])
            fid = new_id()
            mime = p.get("anexoTipo") or "application/octet-stream"
            await db.files.insert_one({"id": fid, "pedido_id": oid, "kind": "pedido", "nome": p.get("anexoNome") or "anexo",
                                       "tipo": mime, "tamanho": len(raw), "data": Binary(raw), "enviado_em": criado, "enviado_por": "Importação legado"})
            doc_pedido = {"file_id": fid, "nome": p.get("anexoNome") or "anexo", "tipo": mime, "tamanho": len(raw), "enviado_em": criado, "enviado_por": "Importação legado"}
        await db.orders.insert_one({
            "id": oid, "numero": str(p["numero"]), "cliente": p.get("cliente") or "-", "telefone": p.get("telefone", ""),
            "endereco": p.get("endereco", ""), "complemento": "", "referencia": "", "valor": float(p.get("valor") or 0),
            "observacao": p.get("observacao", ""), "recebido_em": criado, "status": st, "historico": hist,
            "entregador_id": p.get("motoqueiroId"), "entregador_nome": motos.get(p.get("motoqueiroId")) or None,
            "doc_pedido": doc_pedido, "doc_nota": None, "outros_docs": [], "tracking_token": None, "tracking_ativo": False,
            "is_demo": str(oid).startswith("demo_"), "criado_em": now(), "criado_por": "Importação legado"})
        n_ped += 1
    # completa nome do entregador nos pedidos importados
    for o in await db.orders.find({"entregador_nome": None, "entregador_id": {"$ne": None}}).to_list(5000):
        c = await db.couriers.find_one({"id": o["entregador_id"]})
        if c:
            await db.orders.update_one({"id": o["id"]}, {"$set": {"entregador_nome": c["nome"]}})
    return f"legado: {len(motos)} entregadores, {n_ped} pedidos importados"


@router.post("/system/restore", response_model=Ok)
async def restore(payload: dict = Body(...), user: dict = Depends(require())):
    if isinstance(payload.get("motoqueiros"), list) and isinstance(payload.get("pedidos"), list):
        detail = await _restore_legacy(payload, user)
    elif payload.get("formato") == FORMAT and isinstance(payload.get("dados"), dict):
        dados = payload["dados"]
        for c in COLLECTIONS:
            if c == "audit" or not isinstance(dados.get(c), list):
                continue
            await db[c].delete_many({})
            if dados[c]:
                await db[c].insert_many(_dec(dados[c]))
        existing = {a["id"] for a in await db.audit.find({}, {"id": 1}).to_list(200000)}
        missing = [a for a in _dec(dados.get("audit", [])) if a.get("id") not in existing]
        if missing:
            await db.audit.insert_many(missing)  # auditoria nunca é apagada, apenas complementada
        await db.locations.delete_many({})
        detail = "backup v2 restaurado: " + ", ".join(f"{c}={len(dados.get(c, []))}" for c in COLLECTIONS)
    else:
        raise HTTPException(422, "Arquivo de backup inválido ou incompatível")
    await audit(user, "BACKUP_RESTAURADO", "sistema", None, detail)
    return Ok(detail=detail)


@router.post("/system/demo", response_model=Ok)
async def load_demo(user: dict = Depends(require())):
    await _remove_demo()
    t = now()
    motos = [("Carlos (DEMO)", "(21) 99999-1111", "ABC1D23", True, 300), ("João (DEMO)", "(21) 99999-2222", "DEF4G56", True, 250),
             ("Marcos (DEMO)", "(21) 99999-3333", "GHI7J89", True, 200), ("Rafael (DEMO)", "(21) 99999-4444", "KLM0N12", False, 100)]
    for nome, tel, placa, ativo, ago in motos:
        await db.couriers.insert_one({"id": new_id(), "nome": nome, "telefone": tel, "placa": placa, "ativo": ativo, "estado": "DISPONIVEL",
                                      "pedido_atual_id": None, "fila_entrada_em": t - timedelta(seconds=ago), "criado_em": t, "is_demo": True})
    peds = [("D1001", "Ana Souza (DEMO)", "(21) 98888-1001", "Rua das Flores, 100", 89.90, "Sem cebola", ["RECEBIDO", "EM_PREPARO", "PRONTO", "AGUARDANDO_ENTREGADOR"]),
            ("D1002", "Bruno Lima (DEMO)", "(21) 98888-1002", "Av. Central, 200", 124.50, "", ["RECEBIDO", "EM_PREPARO"]),
            ("D1003", "Camila Alves (DEMO)", "(21) 98888-1003", "Rua A, 300", 67.00, "Entregar na portaria", ["RECEBIDO"])]
    for i, (num, cli, tel, end, val, obs, sts) in enumerate(peds):
        base = t - timedelta(minutes=30 - i * 8)
        hist = [{"status": s, "em": base + timedelta(minutes=k * 4), "por": "Demonstração"} for k, s in enumerate(sts)]
        await db.orders.insert_one({
            "id": new_id(), "numero": num, "cliente": cli, "telefone": tel, "endereco": end, "complemento": "", "referencia": "",
            "valor": val, "observacao": obs, "recebido_em": base, "status": sts[-1], "historico": hist, "entregador_id": None,
            "entregador_nome": None, "doc_pedido": None, "doc_nota": None, "outros_docs": [], "tracking_token": None,
            "tracking_ativo": False, "is_demo": True, "criado_em": t, "criado_por": "Demonstração"})
    await audit(user, "DEMO_CARREGADA", "sistema", None, "4 entregadores e 3 pedidos marcados como DEMO")
    return Ok(detail="Dados de demonstração carregados")


async def _remove_demo() -> None:
    ids = [o["id"] for o in await db.orders.find({"is_demo": True}, {"id": 1}).to_list(5000)]
    cids = [c["id"] for c in await db.couriers.find({"is_demo": True}, {"id": 1}).to_list(5000)]
    for col, key, vals in [("files", "pedido_id", ids), ("calls", "pedido_id", ids), ("messages", "pedido_id", ids), ("locations", "pedido_id", ids)]:
        await db[col].delete_many({key: {"$in": vals}})
    await db.orders.delete_many({"is_demo": True})
    await db.couriers.delete_many({"is_demo": True})
    await db.couriers.update_many({"pedido_atual_id": {"$in": ids}}, {"$set": {"estado": "DISPONIVEL", "pedido_atual_id": None}})
    await db.calls.delete_many({"entregador_id": {"$in": cids}})


@router.delete("/system/demo", response_model=Ok)
async def remove_demo(user: dict = Depends(require())):
    await _remove_demo()
    await audit(user, "DEMO_REMOVIDA", "sistema", None, "")
    return Ok(detail="Dados de demonstração removidos")


@router.post("/system/reset", response_model=Ok)
async def reset(confirm: str = Body(..., embed=True), user: dict = Depends(require())):
    if confirm != "RESETAR":
        raise HTTPException(422, "Digite RESETAR para confirmar")
    for c in ["orders", "couriers", "calls", "messages", "files", "locations"]:
        await db[c].delete_many({})
    await audit(user, "SISTEMA_RESETADO", "sistema", None, "Dados operacionais apagados (usuários, configurações e auditoria mantidos)")
    return Ok(detail="Dados operacionais apagados")
