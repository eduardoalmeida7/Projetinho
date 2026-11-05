"""Comunicação com o cliente (WhatsApp Business Cloud API).

Sem credenciais (WHATSAPP_TOKEN + WHATSAPP_PHONE_NUMBER_ID) a mensagem fica PENDENTE —
nunca é marcada como enviada. ENVIADO somente quando a Meta devolve messages[0].id (wamid).
Arquitetura preparada para outros canais (email/sms) pelo campo `canal`.
"""

import logging
import os

import httpx

from lib.common import new_id, now, only_digits
from lib.db import db

logger = logging.getLogger(__name__)


def whatsapp_configured() -> bool:
    return bool(os.environ.get("WHATSAPP_TOKEN") and os.environ.get("WHATSAPP_PHONE_NUMBER_ID"))


def normalize_phone(phone: str | None) -> str:
    d = only_digits(phone)
    if len(d) in (10, 11):
        d = "55" + d
    return d


def build_text(tipo: str, o: dict, extra: dict | None = None) -> str:
    extra = extra or {}
    n = o.get("numero")
    nome = (o.get("cliente") or "").split(" ")[0]
    end = ", ".join(x for x in [o.get("endereco"), o.get("complemento"), o.get("referencia")] if x)
    texts = {
        "CONFIRMACAO": f"Olá {nome}! A Esfiharia Aladim recebeu seu pedido #{n} (R$ {o.get('valor', 0):.2f}). Endereço de entrega: {end}.",
        "PREPARO": f"{nome}, seu pedido #{n} está em preparação na Esfiharia Aladim.",
        "PRONTO": f"{nome}, seu pedido #{n} está pronto e aguardando o entregador.",
        "SAIDA": f"{nome}, seu pedido #{n} saiu para entrega com {extra.get('entregador', 'nosso entregador')}"
        + (f" (moto {extra['placa']})" if extra.get("placa") else "")
        + f". Endereço confirmado: {end}.",
        "RASTREIO": f"Acompanhe a entrega do pedido #{n} em tempo real: {extra.get('link', '')}",
        "ENTREGUE": f"Pedido #{n} entregue. Obrigado por escolher a Esfiharia Aladim!",
        "CANCELADO": f"{nome}, seu pedido #{n} foi cancelado. Motivo: {extra.get('motivo', '-')}.",
    }
    return texts[tipo]


async def _send_whatsapp(to: str, body: str) -> tuple[str, str | None, str | None]:
    token = os.environ["WHATSAPP_TOKEN"]
    phone_id = os.environ["WHATSAPP_PHONE_NUMBER_ID"]
    version = os.environ.get("WHATSAPP_GRAPH_VERSION", "v21.0")
    url = f"https://graph.facebook.com/{version}/{phone_id}/messages"
    payload = {
        "messaging_product": "whatsapp",
        "recipient_type": "individual",
        "to": to,
        "type": "text",
        "text": {"preview_url": True, "body": body},
    }
    try:
        async with httpx.AsyncClient(timeout=15) as c:
            r = await c.post(url, headers={"Authorization": f"Bearer {token}"}, json=payload)
        data = r.json() if r.content else {}
        mid = ((data.get("messages") or [{}])[0]).get("id")
        if r.is_success and mid:
            return "ENVIADO", mid, None
        err = data.get("error", {})
        return "FALHOU", None, f"{err.get('code')}: {err.get('message', 'erro do provedor')}"
    except httpx.HTTPError as exc:
        logger.warning("whatsapp send error: %s", type(exc).__name__)
        return "FALHOU", None, "Falha de conexão com o provedor"


async def dispatch(msg: dict) -> dict:
    if not whatsapp_configured():
        msg.update(status="PENDENTE", erro="Integração WhatsApp não configurada — envio pendente")
        return msg
    if len(msg["para"]) < 12:
        msg.update(status="FALHOU", erro="Telefone do cliente inválido ou ausente")
        return msg
    status, mid, err = await _send_whatsapp(msg["para"], msg["texto"])
    msg.update(status=status, provider_id=mid, erro=err, enviado_em=now() if mid else None)
    return msg


async def notify_customer(order: dict, tipo: str, extra: dict | None = None) -> None:
    msg = {
        "id": new_id(),
        "pedido_id": order["id"],
        "pedido_numero": order["numero"],
        "canal": "whatsapp",
        "tipo": tipo,
        "para": normalize_phone(order.get("telefone")),
        "texto": build_text(tipo, order, extra),
        "status": "PENDENTE",
        "provider_id": None,
        "erro": None,
        "criado_em": now(),
        "enviado_em": None,
        "is_demo": order.get("is_demo", False),
    }
    msg = await dispatch(msg)
    await db.messages.insert_one(msg)
