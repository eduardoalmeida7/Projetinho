"""Indicadores gerenciais e relatórios exportáveis (CSV e PDF), calculados dos dados reais."""

import csv
import io
from datetime import datetime, time, timedelta
from zoneinfo import ZoneInfo

from fastapi import APIRouter, Depends, HTTPException, Query
from fastapi.responses import Response
from fpdf import FPDF
from fpdf.fonts import FontFace

from lib.auth import require
from lib.common import TZ, aware
from lib.db import db
from models.schemas import CourierStat, DayStat, Summary

router = APIRouter()
ZONE = ZoneInfo(TZ)
IN_PROGRESS = {"ENTREGADOR_ASSOCIADO", "SAIU_PARA_ENTREGA", "EM_ROTA"}
LABEL = {
    "RECEBIDO": "Recebido", "EM_PREPARO": "Em preparação", "PRONTO": "Pronto", "AGUARDANDO_ENTREGADOR": "Aguardando entregador",
    "ENTREGADOR_CHAMADO": "Entregador chamado", "ENTREGADOR_ASSOCIADO": "Entregador associado", "SAIU_PARA_ENTREGA": "Saiu para entrega",
    "EM_ROTA": "Em rota", "ENTREGUE": "Entregue", "CANCELADO": "Cancelado",
}


def period(periodo: str, inicio: str | None, fim: str | None) -> tuple[datetime, datetime]:
    today = datetime.now(ZONE).date()
    if periodo == "hoje":
        a, b = today, today
    elif periodo == "ontem":
        a = b = today - timedelta(days=1)
    elif periodo == "7d":
        a, b = today - timedelta(days=6), today
    elif periodo == "30d":
        a, b = today - timedelta(days=29), today
    elif periodo == "custom" and inicio and fim:
        a, b = datetime.fromisoformat(inicio).date(), datetime.fromisoformat(fim).date()
        if b < a:
            raise HTTPException(422, "Data final anterior à inicial")
    else:
        raise HTTPException(422, "Período inválido")
    return datetime.combine(a, time.min, ZONE), datetime.combine(b, time.max, ZONE)


def ts(o: dict, status: str) -> datetime | None:
    for h in o.get("historico", []):
        if h["status"] == status:
            return aware(h["em"])
    return None


def avg_minutes(pairs: list[tuple[datetime | None, datetime | None]]) -> float | None:
    vals = [(b - a).total_seconds() / 60 for a, b in pairs if a and b and b >= a]
    return round(sum(vals) / len(vals), 1) if vals else None


async def load_orders(periodo: str, inicio: str | None, fim: str | None, entregador_id: str | None, status: str | None):
    a, b = period(periodo, inicio, fim)
    flt: dict = {"recebido_em": {"$gte": a, "$lte": b}}
    if entregador_id:
        flt["entregador_id"] = entregador_id
    if status:
        flt["status"] = {"$in": status.split(",")}
    docs = await db.orders.find(flt, {"_id": 0}).sort("recebido_em", 1).to_list(20000)
    return a, b, docs


def build_summary(a: datetime, b: datetime, docs: list[dict], couriers: list[dict]) -> Summary:
    st = lambda *s: sum(1 for o in docs if o["status"] in s)  # noqa: E731
    done = [o for o in docs if o["status"] == "ENTREGUE"]
    fat = round(sum(o["valor"] for o in done), 2)
    per: dict[str, dict] = {}
    for o in done:
        p = per.setdefault(o["entregador_id"] or "-", {"nome": o.get("entregador_nome") or "-", "n": 0, "fat": 0.0, "pairs": []})
        p["n"] += 1
        p["fat"] += o["valor"]
        p["pairs"].append((ts(o, "SAIU_PARA_ENTREGA"), ts(o, "ENTREGUE")))
    days: dict[str, dict] = {}
    for o in docs:
        if o["status"] == "CANCELADO":
            continue
        d = aware(o["recebido_em"]).astimezone(ZONE).strftime("%Y-%m-%d")
        x = days.setdefault(d, {"n": 0, "fat": 0.0})
        x["n"] += 1
        if o["status"] == "ENTREGUE":
            x["fat"] += o["valor"]
    cs = lambda e: sum(1 for c in couriers if c["ativo"] and c["estado"] == e)  # noqa: E731
    return Summary(
        inicio=a.date().isoformat(), fim=b.date().isoformat(),
        recebidos=len(docs), em_preparo=st("EM_PREPARO"), prontos=st("PRONTO"),
        aguardando_entregador=st("AGUARDANDO_ENTREGADOR", "ENTREGADOR_CHAMADO"), em_andamento=st(*IN_PROGRESS),
        concluidas=len(done), cancelados=st("CANCELADO"), faturamento=fat,
        ticket_medio=round(fat / len(done), 2) if done else 0.0,
        tempo_medio_preparo_min=avg_minutes([(ts(o, "EM_PREPARO"), ts(o, "PRONTO")) for o in docs]),
        tempo_medio_entrega_min=avg_minutes([(ts(o, "SAIU_PARA_ENTREGA"), ts(o, "ENTREGUE")) for o in docs]),
        tempo_medio_fila_min=avg_minutes([(ts(o, "AGUARDANDO_ENTREGADOR"), ts(o, "ENTREGADOR_ASSOCIADO")) for o in docs]),
        entregadores_disponiveis=cs("DISPONIVEL"), entregadores_recebendo=cs("RECEBENDO"), entregadores_em_entrega=cs("EM_ENTREGA"),
        por_entregador=sorted(
            [CourierStat(entregador_id=k, nome=v["nome"], entregas=v["n"], faturamento=round(v["fat"], 2),
                         tempo_medio_entrega_min=avg_minutes(v["pairs"])) for k, v in per.items()],
            key=lambda c: -c.entregas),
        por_dia=[DayStat(dia=k, pedidos=v["n"], faturamento=round(v["fat"], 2)) for k, v in sorted(days.items())],
    )


Filters = dict


def filters(
    periodo: str = "hoje", inicio: str | None = None, fim: str | None = None,
    entregador_id: str | None = None, status: str | None = None,
) -> Filters:
    return {"periodo": periodo, "inicio": inicio, "fim": fim, "entregador_id": entregador_id, "status": status}


@router.get("/reports/summary", response_model=Summary)
async def summary(f: Filters = Depends(filters), _: dict = Depends(require("operador"))):
    a, b, docs = await load_orders(**f)
    couriers = await db.couriers.find({}, {"_id": 0}).to_list(500)
    return build_summary(a, b, docs, couriers)


def fmt(dt: datetime | None) -> str:
    return aware(dt).astimezone(ZONE).strftime("%d/%m/%Y %H:%M") if dt else ""


def table_for(tipo: str, docs: list[dict], s: Summary) -> tuple[str, list[str], list[list[str]]]:
    money = lambda v: f"R$ {v:.2f}".replace(".", ",")  # noqa: E731
    mins = lambda v: "" if v is None else f"{v:.1f}"  # noqa: E731
    if tipo == "pedidos":
        return "Relatório de pedidos", ["Nº", "Recebido", "Cliente", "Telefone", "Valor", "Status", "Entregador"], [
            [o["numero"], fmt(o["recebido_em"]), o["cliente"], o.get("telefone", ""), money(o["valor"]), LABEL[o["status"]], o.get("entregador_nome") or ""] for o in docs]
    if tipo == "entregas":
        rows = [o for o in docs if o["status"] == "ENTREGUE"]
        return "Relatório de entregas", ["Nº", "Cliente", "Entregador", "Saída", "Entregue", "Min", "Valor"], [
            [o["numero"], o["cliente"], o.get("entregador_nome") or "", fmt(ts(o, "SAIU_PARA_ENTREGA")), fmt(ts(o, "ENTREGUE")),
             mins(avg_minutes([(ts(o, "SAIU_PARA_ENTREGA"), ts(o, "ENTREGUE"))])), money(o["valor"])] for o in rows]
    if tipo == "cancelamentos":
        rows = [o for o in docs if o["status"] == "CANCELADO"]
        return "Relatório de cancelamentos", ["Nº", "Recebido", "Cliente", "Valor", "Motivo", "Cancelado em"], [
            [o["numero"], fmt(o["recebido_em"]), o["cliente"], money(o["valor"]), o.get("cancelado_motivo") or "", fmt(ts(o, "CANCELADO"))] for o in rows]
    if tipo == "faturamento":
        return "Relatório de faturamento", ["Dia", "Pedidos", "Faturamento (entregues)"], [
            [d.dia, str(d.pedidos), money(d.faturamento)] for d in s.por_dia] + [["TOTAL", str(s.recebidos - s.cancelados), money(s.faturamento)]]
    if tipo in ("entregadores", "produtividade"):
        return "Relatório de produtividade por entregador", ["Entregador", "Entregas", "Faturamento", "Tempo médio (min)"], [
            [c.nome, str(c.entregas), money(c.faturamento), mins(c.tempo_medio_entrega_min)] for c in s.por_entregador]
    if tipo == "tempos":
        return "Relatório de tempos médios", ["Indicador", "Minutos"], [
            ["Tempo médio de preparação", mins(s.tempo_medio_preparo_min)], ["Tempo médio na fila de expedição", mins(s.tempo_medio_fila_min)],
            ["Tempo médio de entrega", mins(s.tempo_medio_entrega_min)], ["Ticket médio (R$)", money(s.ticket_medio)]]
    raise HTTPException(422, "Tipo de relatório inválido")


def latin(v: str) -> str:
    v = v.replace("→", "->").replace("—", "-").replace("–", "-").replace("…", "...")
    return v.encode("latin-1", "replace").decode("latin-1")


def make_pdf(title: str, lines: list[str], head: list[str], rows: list[list[str]]) -> bytes:
    """PDF no padrão visual do PuxaFila (faixa verde + tabela)."""
    pdf = FPDF(orientation="L", format="A4")
    pdf.set_auto_page_break(True, 12)
    pdf.add_page()
    pdf.set_fill_color(39, 174, 96)
    pdf.set_text_color(255, 255, 255)
    pdf.set_font("Helvetica", "B", 15)
    pdf.cell(0, 12, latin(f"PuxaFila - Esfiharia Aladim | {title}"), fill=True, new_x="LMARGIN", new_y="NEXT")
    pdf.set_text_color(44, 62, 80)
    pdf.set_font("Helvetica", "", 9)
    for ln in lines + [f"Gerado em {datetime.now(ZONE).strftime('%d/%m/%Y %H:%M')}"]:
        pdf.cell(0, 7, latin(ln), new_x="LMARGIN", new_y="NEXT")
    pdf.ln(2)
    pdf.set_font("Helvetica", "", 8)
    pdf.set_fill_color(255, 255, 255)
    with pdf.table(text_align="LEFT", line_height=6, headings_style=FontFace(emphasis="BOLD", fill_color=(236, 240, 241))) as t:
        r = t.row()
        for h in head:
            r.cell(latin(h))
        for row in rows or [["Sem registros no período"] + [""] * (len(head) - 1)]:
            rr = t.row()
            for v in row:
                rr.cell(latin(str(v)))
    return bytes(pdf.output())


def make_csv(head: list[str], rows: list[list[str]]) -> str:
    buf = io.StringIO()
    w = csv.writer(buf, delimiter=";")
    w.writerow(head)
    w.writerows(rows)
    return "\ufeff" + buf.getvalue()


def file_response(content: bytes | str, formato: str, fname: str) -> Response:
    media = "application/pdf" if formato == "pdf" else "text/csv; charset=utf-8"
    return Response(content, media_type=media, headers={"Content-Disposition": f'attachment; filename="{fname}.{formato}"'})


@router.get("/reports/export")
async def export(tipo: str = Query(...), formato: str = Query("csv"), f: Filters = Depends(filters), _: dict = Depends(require("operador"))):
    if formato not in ("csv", "pdf"):
        raise HTTPException(422, "Formato inválido")
    a, b, docs = await load_orders(**f)
    couriers = await db.couriers.find({}, {"_id": 0}).to_list(500)
    s = build_summary(a, b, docs, couriers)
    title, head, rows = table_for(tipo, docs, s)
    fname = f"puxafila-{tipo}-{s.inicio}_{s.fim}"
    if formato == "csv":
        return file_response(make_csv(head, rows), "csv", fname)
    lines = [
        f"Período: {a.strftime('%d/%m/%Y')} a {b.strftime('%d/%m/%Y')}",
        f"Recebidos: {s.recebidos}  Entregues: {s.concluidas}  Cancelados: {s.cancelados}  Faturamento: R$ {s.faturamento:.2f}  Ticket médio: R$ {s.ticket_medio:.2f}",
    ]
    return file_response(make_pdf(title, lines, head, rows), "pdf", fname)
