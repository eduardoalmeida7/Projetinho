"""Rastreamento GPS, mensagens ao cliente e auditoria."""

import random
import re

from fastapi import APIRouter, Depends, HTTPException, Query

from lib.auth import require
from lib.common import audit, aware, get_settings, now
from lib.db import db
from lib.messaging import dispatch, whatsapp_configured
from models.schemas import AuditEntry, ChannelStatus, LocationIn, LocationOut, Message, PublicTracking, StatusEvent
from routers.orders import get_order, set_status
from routers.reports import file_response, fmt, make_csv, make_pdf, period

router = APIRouter()
ON_ROUTE = {"SAIU_PARA_ENTREGA", "EM_ROTA"}


async def _store_location(order: dict, lat: float, lng: float, origem: str, precisao: float | None, user: dict) -> LocationOut:
    if order["status"] not in ON_ROUTE or not order.get("tracking_ativo"):
        raise HTTPException(409, "Rastreamento encerrado ou pedido ainda não saiu para entrega")
    loc = {"pedido_id": order["id"], "lat": lat, "lng": lng, "origem": origem, "precisao": precisao, "em": now()}
    await db.locations.insert_one(dict(loc))
    if order["status"] == "SAIU_PARA_ENTREGA":
        await set_status(order["id"], "EM_ROTA", user, expect={"SAIU_PARA_ENTREGA"})
        await audit(user, "RASTREAMENTO_INICIADO", "pedido", order["id"], f"#{order['numero']} origem {origem}")
    return LocationOut(**loc)


@router.post("/tracking/location", response_model=LocationOut)
async def driver_location(body: LocationIn, user: dict = Depends(require("entregador"))):
    order = await get_order(body.pedido_id)
    if user["role"] == "entregador" and order.get("entregador_id") != user.get("entregador_id"):
        raise HTTPException(403, "Pedido de outro entregador")
    return await _store_location(order, body.lat, body.lng, "REAL", body.precisao, user)


@router.post("/tracking/simulate/{pedido_id}", response_model=LocationOut)
async def simulate(pedido_id: str, user: dict = Depends(require("expedicao"))):
    s = await get_settings()
    if not s["gps_simulacao"]:
        raise HTTPException(403, "Modo de simulação de GPS desativado nas configurações")
    order = await get_order(pedido_id)
    last = await db.locations.find_one({"pedido_id": pedido_id, "origem": "SIMULADO"}, sort=[("em", -1)])
    lat, lng = (last["lat"], last["lng"]) if last else (s["loja_lat"], s["loja_lng"])
    lat += random.uniform(0.0004, 0.0012)
    lng += random.uniform(-0.0006, 0.0012)
    return await _store_location(order, lat, lng, "SIMULADO", 0, user)


@router.get("/tracking/order/{pedido_id}", response_model=LocationOut | None)
async def order_location(pedido_id: str, _: dict = Depends(require("operador", "expedicao"))):
    last = await db.locations.find_one({"pedido_id": pedido_id}, {"_id": 0}, sort=[("em", -1)])
    return LocationOut(**last) if last else None


@router.get("/tracking/public/{token}", response_model=PublicTracking)
async def public_tracking(token: str):
    if len(token) < 20:
        raise HTTPException(404, "Link de rastreamento inválido")
    o = await db.orders.find_one({"tracking_token": token}, {"_id": 0})
    if not o:
        raise HTTPException(404, "Link de rastreamento inválido")
    s = await get_settings()
    loc, stale = None, False
    if o.get("tracking_ativo") and o["status"] in ON_ROUTE:
        last = await db.locations.find_one({"pedido_id": o["id"]}, {"_id": 0}, sort=[("em", -1)])
        if last:
            loc = LocationOut(**last)
            stale = (now() - aware(last["em"])).total_seconds() > s["gps_desatualizado_s"]
    courier = await db.couriers.find_one({"id": o.get("entregador_id")}, {"placa": 1}) if o.get("entregador_id") else None
    end = ", ".join(x for x in [o.get("endereco"), o.get("complemento")] if x)
    return PublicTracking(
        numero=o["numero"], status=o["status"], cliente=(o["cliente"] or "").split(" ")[0], endereco=end,
        entregador=(o.get("entregador_nome") or "").split(" ")[0] or None, placa=(courier or {}).get("placa"),
        ativo=bool(o.get("tracking_ativo")), localizacao=loc, desatualizada=stale,
        historico=[StatusEvent(status=h["status"], em=h["em"], por="") for h in o.get("historico", [])],
    )


# ---------------- mensagens ----------------
@router.get("/messages/channels", response_model=ChannelStatus)
async def channels(_: dict = Depends(require("operador", "expedicao"))):
    return ChannelStatus(whatsapp_configurado=whatsapp_configured())


@router.get("/messages", response_model=list[Message])
async def list_messages(pedido_id: str | None = None, status: str | None = None, _: dict = Depends(require("operador", "expedicao"))):
    flt: dict = {}
    if pedido_id:
        flt["pedido_id"] = pedido_id
    if status:
        flt["status"] = status
    return [Message(**m) for m in await db.messages.find(flt, {"_id": 0}).sort("criado_em", -1).to_list(500)]


@router.post("/messages/{id}/retry", response_model=Message)
async def retry(id: str, user: dict = Depends(require("operador", "expedicao"))):
    m = await db.messages.find_one({"id": id}, {"_id": 0})
    if not m:
        raise HTTPException(404, "Mensagem não encontrada")
    if m["status"] in ("ENVIADO", "ENVIADO_MANUAL"):
        raise HTTPException(409, "Mensagem já enviada")
    m = await dispatch(m)
    await db.messages.update_one({"id": id}, {"$set": m})
    await audit(user, "MENSAGEM_REENVIO", "pedido", m["pedido_id"], f"{m['tipo']} → {m['status']}")
    return Message(**m)


@router.post("/messages/{id}/manual", response_model=Message)
async def mark_manual(id: str, user: dict = Depends(require("operador", "expedicao"))):
    m = await db.messages.find_one_and_update(
        {"id": id, "status": {"$in": ["PENDENTE", "FALHOU"]}},
        {"$set": {"status": "ENVIADO_MANUAL", "enviado_em": now(), "erro": f"Enviado manualmente por {user['nome']} (sem confirmação do provedor)"}},
        return_document=True, projection={"_id": 0},
    )
    if not m:
        raise HTTPException(409, "Mensagem não encontrada ou já enviada")
    await audit(user, "MENSAGEM_ENVIO_MANUAL", "pedido", m["pedido_id"], f"{m['tipo']} para {m['para']}")
    return Message(**m)


# ---------------- auditoria ----------------
def audit_filters(
    entidade_id: str | None = None,
    acao: str | None = Query(default=None, max_length=40),
    usuario: str | None = Query(default=None, max_length=60),
    periodo: str = "todos",
    inicio: str | None = None,
    fim: str | None = None,
) -> dict:
    flt: dict = {}
    if entidade_id:
        flt["entidade_id"] = entidade_id
    if acao:
        flt["acao"] = {"$regex": re.escape(acao.strip().upper()), "$options": "i"}
    if usuario:
        flt["usuario_nome"] = {"$regex": re.escape(usuario.strip()), "$options": "i"}
    if periodo != "todos":
        a, b = period(periodo, inicio, fim)
        flt["em"] = {"$gte": a, "$lte": b}
    return flt


@router.get("/audit", response_model=list[AuditEntry])
async def list_audit(
    flt: dict = Depends(audit_filters),
    limit: int = Query(default=500, le=5000),
    _: dict = Depends(require("operador", "expedicao")),
):
    return [AuditEntry(**a) for a in await db.audit.find(flt, {"_id": 0}).sort("em", -1).to_list(limit)]


@router.get("/audit/export")
async def export_audit(
    formato: str = Query("csv"),
    flt: dict = Depends(audit_filters),
    periodo: str = "todos",
    inicio: str | None = None,
    fim: str | None = None,
    _: dict = Depends(require("operador", "expedicao")),
):
    if formato not in ("csv", "pdf"):
        raise HTTPException(422, "Formato inválido")
    docs = await db.audit.find(flt, {"_id": 0}).sort("em", -1).to_list(20000)
    head = ["Data/hora", "Ação", "Detalhes", "Usuário", "Perfil"]
    rows = [[fmt(a["em"]), a["acao"], a.get("detalhes", ""), a["usuario_nome"], a["usuario_role"]] for a in docs]
    label = "Todo o histórico"
    if periodo != "todos":
        a, b = period(periodo, inicio, fim)
        label = f"Período: {a.strftime('%d/%m/%Y')} a {b.strftime('%d/%m/%Y')}"
    fname = f"puxafila-auditoria-{periodo}"
    if formato == "csv":
        return file_response(make_csv(head, rows), "csv", fname)
    return file_response(make_pdf("Relatório de auditoria", [label, f"{len(rows)} registro(s)"], head, rows), "pdf", fname)
