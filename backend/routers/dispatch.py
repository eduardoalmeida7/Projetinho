"""Entregadores, fila, chamadas com alerta, saída e finalização de entregas."""

import secrets

from fastapi import APIRouter, Depends, HTTPException, Request

from lib.auth import current_user, require
from lib.common import audit, get_settings, new_id, now
from lib.db import db
from lib.messaging import notify_customer
from models.schemas import Call, CallIn, Courier, CourierIn, DepartIn, DriverView, LocationOut, Order
from routers.orders import get_order, set_status

router = APIRouter()


async def queue_ids() -> list[str]:
    docs = await db.couriers.find({"ativo": True, "estado": "DISPONIVEL"}, {"id": 1}).sort("fila_entrada_em", 1).to_list(500)
    return [d["id"] for d in docs]


async def courier_out(docs: list[dict]) -> list[Courier]:
    q = await queue_ids()
    counts = {
        r["_id"]: r["n"]
        for r in await db.orders.aggregate(
            [{"$match": {"status": "ENTREGUE"}}, {"$group": {"_id": "$entregador_id", "n": {"$sum": 1}}}]
        ).to_list(1000)
    }
    nums = {}
    ids = [d["pedido_atual_id"] for d in docs if d.get("pedido_atual_id")]
    if ids:
        nums = {o["id"]: o["numero"] for o in await db.orders.find({"id": {"$in": ids}}, {"id": 1, "numero": 1}).to_list(500)}
    return [
        Courier(
            **d,
            posicao_fila=(q.index(d["id"]) + 1) if d["id"] in q else None,
            entregas_realizadas=counts.get(d["id"], 0),
            pedido_atual_numero=nums.get(d.get("pedido_atual_id")),
        )
        for d in docs
    ]


# ---------------- entregadores ----------------
@router.get("/couriers", response_model=list[Courier])
async def list_couriers(_: dict = Depends(require("operador", "expedicao", "cozinha"))):
    docs = await db.couriers.find({}, {"_id": 0}).sort([("ativo", -1), ("fila_entrada_em", 1)]).to_list(500)
    return await courier_out(docs)


@router.post("/couriers", response_model=Courier)
async def create_courier(body: CourierIn, user: dict = Depends(require("expedicao"))):
    data = {k: v.strip() if isinstance(v, str) else v for k, v in body.model_dump().items()}
    data["placa"] = data["placa"].upper()
    if data["placa"] and await db.couriers.find_one({"placa": data["placa"]}):
        raise HTTPException(409, "Já existe um entregador com essa placa")
    doc = {"id": new_id(), **data, "estado": "DISPONIVEL", "pedido_atual_id": None, "fila_entrada_em": now(),
           "criado_em": now(), "is_demo": False}
    await db.couriers.insert_one(doc)
    await audit(user, "ENTREGADOR_CRIADO", "entregador", doc["id"], doc["nome"])
    return (await courier_out([doc]))[0]


@router.put("/couriers/{id}", response_model=Courier)
async def update_courier(id: str, body: CourierIn, user: dict = Depends(require("expedicao"))):
    old = await db.couriers.find_one({"id": id}, {"_id": 0})
    if not old:
        raise HTTPException(404, "Entregador não encontrado")
    data = {k: v.strip() if isinstance(v, str) else v for k, v in body.model_dump().items()}
    data["placa"] = data["placa"].upper()
    if data["placa"] and await db.couriers.find_one({"placa": data["placa"], "id": {"$ne": id}}):
        raise HTTPException(409, "Já existe um entregador com essa placa")
    if old["ativo"] and not data["ativo"] and old["estado"] != "DISPONIVEL":
        raise HTTPException(409, "Não é possível desativar um entregador que está atendendo um pedido")
    if not old["ativo"] and data["ativo"]:
        data["fila_entrada_em"] = now()  # reativado entra no final da fila
    doc = await db.couriers.find_one_and_update({"id": id}, {"$set": data}, return_document=True, projection={"_id": 0})
    acao = "ENTREGADOR_ALTERADO"
    if old["ativo"] != data["ativo"]:
        acao = "ENTREGADOR_ATIVADO" if data["ativo"] else "ENTREGADOR_DESATIVADO"
    await audit(user, acao, "entregador", id, doc["nome"])
    return (await courier_out([doc]))[0]


@router.get("/couriers/{id}/deliveries", response_model=list[Order])
async def courier_deliveries(id: str, _: dict = Depends(require("operador", "expedicao"))):
    docs = await db.orders.find({"entregador_id": id, "status": "ENTREGUE"}, {"_id": 0}).sort("recebido_em", -1).to_list(500)
    return [Order(**d) for d in docs]


# ---------------- chamadas ----------------
@router.get("/calls", response_model=list[Call])
async def list_calls(ativas: bool = False, _: dict = Depends(require("operador", "expedicao"))):
    flt = {"status": "ATIVA"} if ativas else {}
    return [Call(**c) for c in await db.calls.find(flt, {"_id": 0}).sort("criada_em", -1).to_list(200)]


@router.post("/calls", response_model=Call)
async def start_call(body: CallIn, user: dict = Depends(require("expedicao"))):
    order = await get_order(body.pedido_id)
    if order["status"] != "AGUARDANDO_ENTREGADOR":
        raise HTTPException(409, "O pedido precisa estar 'Aguardando entregador' para chamar")
    if await db.calls.find_one({"pedido_id": order["id"], "status": "ATIVA"}):
        raise HTTPException(409, "Já existe uma chamada ativa para este pedido")
    # pega atomicamente o primeiro da fila (ativo + disponível), respeitando a ordem
    courier = await db.couriers.find_one_and_update(
        {"ativo": True, "estado": "DISPONIVEL"},
        {"$set": {"estado": "RECEBENDO", "pedido_atual_id": order["id"]}},
        sort=[("fila_entrada_em", 1)],
        return_document=True,
        projection={"_id": 0},
    )
    if not courier:
        raise HTTPException(409, "Não há entregadores ativos e disponíveis na fila")
    try:
        await set_status(order["id"], "ENTREGADOR_CHAMADO", user, expect={"AGUARDANDO_ENTREGADOR"})
    except HTTPException:
        await db.couriers.update_one({"id": courier["id"]}, {"$set": {"estado": "DISPONIVEL", "pedido_atual_id": None}})
        raise
    call = {"id": new_id(), "pedido_id": order["id"], "pedido_numero": order["numero"], "entregador_id": courier["id"],
            "entregador_nome": courier["nome"], "toques": 1, "status": "ATIVA", "criada_em": now(),
            "encerrada_em": None, "por": user["nome"]}
    await db.calls.insert_one(call)
    await audit(user, "CHAMADA_REALIZADA", "pedido", order["id"], f"#{order['numero']} → {courier['nome']} (toque 1)")
    return Call(**call)


async def _active_call(id: str) -> dict:
    call = await db.calls.find_one({"id": id}, {"_id": 0})
    if not call:
        raise HTTPException(404, "Chamada não encontrada")
    if call["status"] != "ATIVA":
        raise HTTPException(409, "Esta chamada já foi encerrada")
    return call


@router.post("/calls/{id}/ring", response_model=Call)
async def ring(id: str, user: dict = Depends(require("expedicao"))):
    call = await _active_call(id)
    s = await get_settings()
    if call["toques"] >= s["toques_chamada"]:
        raise HTTPException(409, f"Limite de {s['toques_chamada']} toques atingido. Confirme ou registre sem resposta.")
    call = await db.calls.find_one_and_update({"id": id, "status": "ATIVA"}, {"$inc": {"toques": 1}}, return_document=True, projection={"_id": 0})
    await audit(user, "CHAMADA_REPETIDA", "pedido", call["pedido_id"], f"#{call['pedido_numero']} → {call['entregador_nome']} (toque {call['toques']})")
    return Call(**call)


@router.post("/calls/{id}/confirm", response_model=Call)
async def confirm_call(id: str, user: dict = Depends(require("expedicao", "entregador"))):
    call = await _active_call(id)
    if user["role"] == "entregador" and user.get("entregador_id") != call["entregador_id"]:
        raise HTTPException(403, "Esta chamada é para outro entregador")
    s = await get_settings()
    if s["exigir_todas_chamadas"] and call["toques"] < s["toques_chamada"] and user["role"] != "entregador":
        raise HTTPException(409, f"Faça as {s['toques_chamada']} chamadas antes de associar")
    await set_status(call["pedido_id"], "ENTREGADOR_ASSOCIADO", user,
                     {"entregador_id": call["entregador_id"], "entregador_nome": call["entregador_nome"]},
                     expect={"ENTREGADOR_CHAMADO"})
    call = await db.calls.find_one_and_update({"id": id}, {"$set": {"status": "CONFIRMADA", "encerrada_em": now()}}, return_document=True, projection={"_id": 0})
    await audit(user, "RECEBIMENTO_CONFIRMADO", "pedido", call["pedido_id"], f"#{call['pedido_numero']} associado a {call['entregador_nome']}")
    return Call(**call)


@router.post("/calls/{id}/{result}", response_model=Call)
async def close_call(id: str, result: str, user: dict = Depends(require("expedicao", "entregador"))):
    """sem-resposta | recusar: o entregador volta ao final da fila e o pedido volta a aguardar."""
    if result not in ("sem-resposta", "recusar"):
        raise HTTPException(404, "Ação inválida")
    call = await _active_call(id)
    if user["role"] == "entregador" and (result != "recusar" or user.get("entregador_id") != call["entregador_id"]):
        raise HTTPException(403, "Operação não permitida")
    status = "SEM_RESPOSTA" if result == "sem-resposta" else "RECUSADA"
    call = await db.calls.find_one_and_update({"id": id}, {"$set": {"status": status, "encerrada_em": now()}}, return_document=True, projection={"_id": 0})
    await db.couriers.update_one({"id": call["entregador_id"]}, {"$set": {"estado": "DISPONIVEL", "pedido_atual_id": None, "fila_entrada_em": now()}})
    await set_status(call["pedido_id"], "AGUARDANDO_ENTREGADOR", user, expect={"ENTREGADOR_CHAMADO"})
    await audit(user, "CHAMADA_SEM_RESPOSTA" if status == "SEM_RESPOSTA" else "CHAMADA_RECUSADA", "pedido",
                call["pedido_id"], f"#{call['pedido_numero']} — {call['entregador_nome']} após {call['toques']} toque(s)")
    return Call(**call)


# ---------------- saída e entrega ----------------
@router.post("/orders/{id}/depart", response_model=Order)
async def depart(id: str, body: DepartIn, request: Request, user: dict = Depends(require("expedicao"))):
    order = await get_order(id)
    if order["status"] != "ENTREGADOR_ASSOCIADO":
        raise HTTPException(409, "Associe um entregador antes de registrar a saída")
    token = secrets.token_urlsafe(24)
    doc = await set_status(id, "SAIU_PARA_ENTREGA", user, {"tracking_token": token, "tracking_ativo": True, "saida_por": user["nome"]},
                           expect={"ENTREGADOR_ASSOCIADO"})
    courier = await db.couriers.find_one_and_update({"id": order["entregador_id"]}, {"$set": {"estado": "EM_ENTREGA"}}, return_document=True)
    await audit(user, "SAIDA_PARA_ENTREGA", "pedido", id,
                f"#{order['numero']} com {order['entregador_nome']}" + (" — nota anexada" if order.get("doc_nota") else " — sem nota anexada"))
    origin = (body.origin or request.headers.get("origin") or "").rstrip("/")
    link = f"{origin}/rastreio/{token}"
    await notify_customer(doc, "SAIDA", {"entregador": order["entregador_nome"], "placa": (courier or {}).get("placa")})
    await notify_customer(doc, "RASTREIO", {"link": link})
    return Order(**doc)


@router.post("/orders/{id}/deliver", response_model=Order)
async def deliver(id: str, user: dict = Depends(require("expedicao", "entregador"))):
    order = await get_order(id)
    if user["role"] == "entregador" and user.get("entregador_id") != order.get("entregador_id"):
        raise HTTPException(403, "Pedido de outro entregador")
    doc = await set_status(id, "ENTREGUE", user, {"tracking_ativo": False, "entregue_em": now()}, expect={"SAIU_PARA_ENTREGA", "EM_ROTA"})
    # volta para o FINAL da fila de disponíveis
    await db.couriers.update_one({"id": order["entregador_id"]}, {"$set": {"estado": "DISPONIVEL", "pedido_atual_id": None, "fila_entrada_em": now()}})
    await db.locations.delete_many({"pedido_id": id})  # privacidade: descarta trajeto ao encerrar
    await audit(user, "ENTREGA_CONCLUIDA", "pedido", id, f"#{order['numero']} por {order['entregador_nome']}")
    await notify_customer(doc, "ENTREGUE")
    return Order(**doc)


# ---------------- visão do entregador ----------------
@router.get("/driver/me", response_model=DriverView)
async def driver_me(user: dict = Depends(current_user)):
    if user["role"] != "entregador" or not user.get("entregador_id"):
        raise HTTPException(403, "Usuário não vinculado a um entregador")
    c = await db.couriers.find_one({"id": user["entregador_id"]}, {"_id": 0})
    if not c:
        return DriverView()
    courier = (await courier_out([c]))[0]
    order = await db.orders.find_one({"id": c.get("pedido_atual_id")}, {"_id": 0}) if c.get("pedido_atual_id") else None
    call = await db.calls.find_one({"entregador_id": c["id"], "status": "ATIVA"}, {"_id": 0})
    loc = None
    if order:
        last = await db.locations.find_one({"pedido_id": order["id"]}, {"_id": 0}, sort=[("em", -1)])
        loc = LocationOut(**last) if last else None
    return DriverView(entregador=courier, pedido=Order(**order) if order else None, chamada=Call(**call) if call else None, ultima_localizacao=loc)
