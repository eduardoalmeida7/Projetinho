"""Pedidos, preparação (cozinha), cancelamento e documentos anexados."""

from datetime import datetime

from bson import Binary
from fastapi import APIRouter, Depends, File, HTTPException, Query, UploadFile
from fastapi.responses import Response
from pymongo.errors import DuplicateKeyError

from lib.auth import current_user, require
from lib.common import audit, new_id, now
from lib.db import db
from lib.messaging import notify_customer
from models.schemas import CancelIn, FileMeta, KitchenIn, NextNumber, Order, OrderIn

router = APIRouter()

STAFF = ("operador", "cozinha", "expedicao")
EDITABLE = {"RECEBIDO", "EM_PREPARO", "PRONTO", "AGUARDANDO_ENTREGADOR"}
FINAL = {"ENTREGUE", "CANCELADO"}
KITCHEN_FLOW = {"EM_PREPARO": "RECEBIDO", "PRONTO": "EM_PREPARO", "AGUARDANDO_ENTREGADOR": "PRONTO"}
MAX_FILE = 5 * 1024 * 1024
MAGIC = {
    b"%PDF": "application/pdf",
    b"\x89PNG": "image/png",
    b"\xff\xd8\xff": "image/jpeg",
    b"RIFF": "image/webp",
}


def status_event(status: str, user: dict) -> dict:
    return {"status": status, "em": now(), "por": user.get("nome", "Sistema")}


async def set_status(order_id: str, status: str, user: dict, extra: dict | None = None, expect: set | None = None) -> dict:
    """Muda o status atomicamente (condicionado ao status esperado) e registra o horário."""
    flt: dict = {"id": order_id}
    if expect:
        flt["status"] = {"$in": list(expect)}
    doc = await db.orders.find_one_and_update(
        flt,
        {"$set": {"status": status, "atualizado_em": now(), **(extra or {})}, "$push": {"historico": status_event(status, user)}},
        return_document=True,
        projection={"_id": 0},
    )
    if not doc:
        raise HTTPException(409, "O pedido não está mais no estado esperado. Atualize a tela.")
    return doc


async def get_order(id: str) -> dict:
    doc = await db.orders.find_one({"id": id}, {"_id": 0})
    if not doc:
        raise HTTPException(404, "Pedido não encontrado")
    return doc


@router.get("/orders", response_model=list[Order])
async def list_orders(
    status: str | None = None,
    q: str | None = Query(default=None, max_length=60),
    abertos: bool = False,
    _: dict = Depends(require(*STAFF)),
):
    flt: dict = {}
    if status:
        flt["status"] = {"$in": status.split(",")}
    elif abertos:
        flt["status"] = {"$nin": list(FINAL)}
    if q:
        import re

        rx = {"$regex": re.escape(q), "$options": "i"}
        flt["$or"] = [{"numero": rx}, {"cliente": rx}, {"telefone": rx}, {"endereco": rx}]
    docs = await db.orders.find(flt, {"_id": 0}).sort("recebido_em", -1).to_list(1000)
    return [Order(**d) for d in docs]


@router.get("/orders/next-number", response_model=NextNumber)
async def next_number(_: dict = Depends(require("operador"))):
    nums = [int(d["numero"]) for d in await db.orders.find({"numero": {"$regex": r"^\d+$"}}, {"numero": 1}).to_list(10000)]
    return NextNumber(numero=str((max(nums) if nums else 1000) + 1))


@router.post("/orders", response_model=Order)
async def create_order(body: OrderIn, user: dict = Depends(require("operador"))):
    data = body.model_dump()
    data = {k: (v.strip() if isinstance(v, str) else v) for k, v in data.items()}
    if await db.orders.find_one({"numero": data["numero"]}):
        raise HTTPException(409, f"Já existe um pedido com o número {data['numero']}")
    doc = {
        "id": new_id(),
        **data,
        "recebido_em": data.get("recebido_em") or now(),
        "status": "RECEBIDO",
        "historico": [status_event("RECEBIDO", user)],
        "entregador_id": None,
        "entregador_nome": None,
        "doc_pedido": None,
        "doc_nota": None,
        "outros_docs": [],
        "tracking_token": None,
        "tracking_ativo": False,
        "is_demo": False,
        "criado_em": now(),
        "criado_por": user["nome"],
    }
    try:
        await db.orders.insert_one(doc)
    except DuplicateKeyError:
        raise HTTPException(409, f"Já existe um pedido com o número {data['numero']}")
    await audit(user, "PEDIDO_CRIADO", "pedido", doc["id"], f"#{doc['numero']} {doc['cliente']} R$ {doc['valor']:.2f}")
    await notify_customer(doc, "CONFIRMACAO")
    return Order(**doc)


@router.get("/orders/{id}", response_model=Order)
async def read_order(id: str, _: dict = Depends(require(*STAFF))):
    return Order(**await get_order(id))


@router.put("/orders/{id}", response_model=Order)
async def update_order(id: str, body: OrderIn, user: dict = Depends(require("operador"))):
    old = await get_order(id)
    if old["status"] not in EDITABLE:
        raise HTTPException(409, "Pedido não pode mais ser editado após a associação do entregador")
    data = {k: (v.strip() if isinstance(v, str) else v) for k, v in body.model_dump().items()}
    if data.get("recebido_em") is None:
        data.pop("recebido_em")
    dup = await db.orders.find_one({"numero": data["numero"], "id": {"$ne": id}})
    if dup:
        raise HTTPException(409, f"Já existe um pedido com o número {data['numero']}")
    changes = [f"{k}: '{old.get(k)}' → '{v}'" for k, v in data.items() if old.get(k) != v]
    doc = await db.orders.find_one_and_update(
        {"id": id, "status": {"$in": list(EDITABLE)}},
        {"$set": {**data, "atualizado_em": now()}},
        return_document=True,
        projection={"_id": 0},
    )
    if not doc:
        raise HTTPException(409, "Pedido mudou de estado. Atualize a tela.")
    await audit(user, "PEDIDO_ALTERADO", "pedido", id, "; ".join(changes) or "sem alterações")
    return Order(**doc)


@router.post("/orders/{id}/cancel", response_model=Order)
async def cancel_order(id: str, body: CancelIn, user: dict = Depends(require("operador"))):
    old = await get_order(id)
    if old["status"] in FINAL:
        raise HTTPException(409, "Pedido já finalizado ou cancelado")
    doc = await set_status(
        id, "CANCELADO", user, {"cancelado_motivo": body.motivo.strip(), "tracking_ativo": False}, expect={old["status"]}
    )
    # libera o entregador (volta ao final da fila) e encerra chamadas/rastreamento
    if old.get("entregador_id") or old["status"] == "ENTREGADOR_CHAMADO":
        await db.calls.update_many({"pedido_id": id, "status": "ATIVA"}, {"$set": {"status": "CANCELADA", "encerrada_em": now()}})
        await db.couriers.update_many(
            {"pedido_atual_id": id}, {"$set": {"estado": "DISPONIVEL", "pedido_atual_id": None, "fila_entrada_em": now()}}
        )
    await db.locations.delete_many({"pedido_id": id})
    await audit(user, "PEDIDO_CANCELADO", "pedido", id, f"#{old['numero']} motivo: {body.motivo}")
    await notify_customer(doc, "CANCELADO", {"motivo": body.motivo})
    return Order(**doc)


@router.post("/orders/{id}/kitchen", response_model=Order)
async def kitchen_step(id: str, body: KitchenIn, user: dict = Depends(require("cozinha", "expedicao"))):
    if body.para != "AGUARDANDO_ENTREGADOR" and user["role"] == "expedicao":
        raise HTTPException(403, "Somente a cozinha atualiza a preparação")
    doc = await set_status(id, body.para, user, expect={KITCHEN_FLOW[body.para]})
    labels = {"EM_PREPARO": "PREPARO_INICIADO", "PRONTO": "PEDIDO_PRONTO", "AGUARDANDO_ENTREGADOR": "LIBERADO_EXPEDICAO"}
    await audit(user, labels[body.para], "pedido", id, f"#{doc['numero']}")
    if body.para == "PRONTO":
        # pedido pronto entra direto na fila da expedição (sem etapa manual extra)
        doc = await set_status(id, "AGUARDANDO_ENTREGADOR", user, expect={"PRONTO"})
        await audit(user, "LIBERADO_EXPEDICAO", "pedido", id, f"#{doc['numero']} (automático ao ficar pronto)")
        await notify_customer(doc, "PRONTO")
        return Order(**doc)
    if body.para == "EM_PREPARO":
        await notify_customer(doc, "PREPARO")
    return Order(**doc)


@router.post("/orders/{id}/files/{kind}", response_model=Order)
async def upload_file(id: str, kind: str, file: UploadFile = File(...), user: dict = Depends(require("operador", "expedicao"))):
    if kind not in ("pedido", "nota", "outro"):
        raise HTTPException(404, "Tipo de documento inválido")
    if kind == "pedido" and user["role"] == "expedicao":
        raise HTTPException(403, "Somente o caixa/administrador substitui o pedido original")
    order = await get_order(id)
    if order["status"] == "CANCELADO":
        raise HTTPException(409, "Pedido cancelado")
    content = await file.read(MAX_FILE + 1)
    if len(content) > MAX_FILE:
        raise HTTPException(413, "Arquivo maior que 5 MB")
    mime = next((m for sig, m in MAGIC.items() if content.startswith(sig)), None)
    if mime == "image/webp" and content[8:12] != b"WEBP":
        mime = None
    if not mime:
        raise HTTPException(415, "Envie somente PDF ou imagem (PNG, JPG, WEBP)")
    name = (file.filename or "arquivo").replace("/", "_")[:120]
    fid = new_id()
    await db.files.insert_one(
        {"id": fid, "pedido_id": id, "kind": kind, "nome": name, "tipo": mime, "tamanho": len(content),
         "data": Binary(content), "enviado_em": now(), "enviado_por": user["nome"]}
    )
    meta = FileMeta(file_id=fid, nome=name, tipo=mime, tamanho=len(content), enviado_em=now(), enviado_por=user["nome"]).model_dump()
    field = {"pedido": "doc_pedido", "nota": "doc_nota"}.get(kind)
    replaced = bool(field and order.get(field))
    upd = {"$set": {field: meta}} if field else {"$push": {"outros_docs": meta}}
    doc = await db.orders.find_one_and_update({"id": id}, upd, return_document=True, projection={"_id": 0})
    label = {"pedido": "pedido original", "nota": "nota fiscal/comprovante", "outro": "outro documento"}[kind]
    await audit(user, "DOCUMENTO_SUBSTITUIDO" if replaced else "DOCUMENTO_ANEXADO", "pedido", id, f"#{order['numero']} {label}: {name}")
    return Order(**doc)


@router.get("/files/{file_id}")
async def get_file(file_id: str, download: bool = False, user: dict = Depends(current_user)):
    f = await db.files.find_one({"id": file_id}, {"_id": 0})
    if not f:
        raise HTTPException(404, "Documento não encontrado")
    if user["role"] == "entregador":
        order = await db.orders.find_one({"id": f["pedido_id"]}, {"entregador_id": 1})
        if not order or order.get("entregador_id") != user.get("entregador_id"):
            raise HTTPException(403, "Documento de outro pedido")
    disp = "attachment" if download else "inline"
    return Response(
        content=bytes(f["data"]),
        media_type=f["tipo"],
        headers={
            "Content-Disposition": f'{disp}; filename="{f["nome"]}"',
            "X-Content-Type-Options": "nosniff",
            "Cache-Control": "private, no-store",
        },
    )


def parse_dt(v: str | None) -> datetime | None:
    return datetime.fromisoformat(v) if v else None
