"""Modelos Pydantic v2 — espelhados manualmente em frontend/src/lib/types.ts."""

from datetime import datetime
from typing import Literal, Optional

from pydantic import BaseModel, Field

Role = Literal["admin", "operador", "cozinha", "expedicao", "entregador"]
OrderStatus = Literal[
    "RECEBIDO",
    "EM_PREPARO",
    "PRONTO",
    "AGUARDANDO_ENTREGADOR",
    "ENTREGADOR_CHAMADO",
    "ENTREGADOR_ASSOCIADO",
    "SAIU_PARA_ENTREGA",
    "EM_ROTA",
    "ENTREGUE",
    "CANCELADO",
]
CourierState = Literal["DISPONIVEL", "RECEBENDO", "EM_ENTREGA"]


# ---------- auth / users ----------
class LoginIn(BaseModel):
    email: str = Field(min_length=3, max_length=120)
    senha: str = Field(min_length=1, max_length=200)


class User(BaseModel):
    id: str
    nome: str
    email: str
    role: Role
    ativo: bool = True
    entregador_id: Optional[str] = None


class UserIn(BaseModel):
    nome: str = Field(min_length=2, max_length=120)
    email: str = Field(min_length=3, max_length=120)
    role: Role
    ativo: bool = True
    entregador_id: Optional[str] = None
    senha: Optional[str] = Field(default=None, min_length=6, max_length=200)


# ---------- orders ----------
class FileMeta(BaseModel):
    file_id: str
    nome: str
    tipo: str
    tamanho: int
    enviado_em: datetime
    enviado_por: str


class StatusEvent(BaseModel):
    status: OrderStatus
    em: datetime
    por: str


class Order(BaseModel):
    id: str
    numero: str
    cliente: str
    telefone: str = ""
    endereco: str = ""
    complemento: str = ""
    referencia: str = ""
    valor: float
    observacao: str = ""
    recebido_em: datetime
    status: OrderStatus
    entregador_id: Optional[str] = None
    entregador_nome: Optional[str] = None
    historico: list[StatusEvent] = []
    doc_pedido: Optional[FileMeta] = None
    doc_nota: Optional[FileMeta] = None
    outros_docs: list[FileMeta] = []
    cancelado_motivo: Optional[str] = None
    tracking_token: Optional[str] = None
    tracking_ativo: bool = False
    is_demo: bool = False


class OrderIn(BaseModel):
    numero: str = Field(min_length=1, max_length=30, pattern=r"^[A-Za-z0-9\-_.]+$")
    cliente: str = Field(min_length=2, max_length=120)
    telefone: str = Field(min_length=8, max_length=20)
    endereco: str = Field(min_length=5, max_length=250)
    complemento: str = Field(default="", max_length=120)
    referencia: str = Field(default="", max_length=200)
    valor: float = Field(ge=0, le=100000)
    observacao: str = Field(default="", max_length=500)
    recebido_em: Optional[datetime] = None


class CancelIn(BaseModel):
    motivo: str = Field(min_length=3, max_length=300)


class KitchenIn(BaseModel):
    para: Literal["EM_PREPARO", "PRONTO", "AGUARDANDO_ENTREGADOR"]


class NextNumber(BaseModel):
    numero: str


# ---------- couriers / dispatch ----------
class Courier(BaseModel):
    id: str
    nome: str
    telefone: str = ""
    placa: str = ""
    ativo: bool = True
    estado: CourierState = "DISPONIVEL"
    pedido_atual_id: Optional[str] = None
    pedido_atual_numero: Optional[str] = None
    fila_entrada_em: Optional[datetime] = None
    posicao_fila: Optional[int] = None
    entregas_realizadas: int = 0
    is_demo: bool = False


class CourierIn(BaseModel):
    nome: str = Field(min_length=2, max_length=100)
    telefone: str = Field(default="", max_length=20)
    placa: str = Field(default="", max_length=10)
    ativo: bool = True


class Call(BaseModel):
    id: str
    pedido_id: str
    pedido_numero: str
    entregador_id: str
    entregador_nome: str
    toques: int
    status: Literal["ATIVA", "CONFIRMADA", "SEM_RESPOSTA", "RECUSADA", "CANCELADA"]
    criada_em: datetime
    encerrada_em: Optional[datetime] = None
    por: str


class CallIn(BaseModel):
    pedido_id: str


class DepartIn(BaseModel):
    origin: str = Field(default="", max_length=200)


# ---------- tracking ----------
class LocationIn(BaseModel):
    pedido_id: str
    lat: float = Field(ge=-90, le=90)
    lng: float = Field(ge=-180, le=180)
    precisao: Optional[float] = None


class LocationOut(BaseModel):
    lat: float
    lng: float
    em: datetime
    origem: Literal["REAL", "SIMULADO"]
    precisao: Optional[float] = None


class PublicTracking(BaseModel):
    numero: str
    status: OrderStatus
    cliente: str
    endereco: str
    entregador: Optional[str] = None
    placa: Optional[str] = None
    ativo: bool
    localizacao: Optional[LocationOut] = None
    desatualizada: bool = False
    historico: list[StatusEvent] = []


# ---------- messages ----------
class Message(BaseModel):
    id: str
    pedido_id: str
    pedido_numero: str
    canal: str
    tipo: str
    para: str
    texto: str
    status: Literal["PENDENTE", "ENVIADO", "FALHOU", "ENVIADO_MANUAL"]
    provider_id: Optional[str] = None
    erro: Optional[str] = None
    criado_em: datetime
    enviado_em: Optional[datetime] = None


class ChannelStatus(BaseModel):
    whatsapp_configurado: bool
    email_configurado: bool = False
    sms_configurado: bool = False


# ---------- audit / settings / reports ----------
class AuditEntry(BaseModel):
    id: str
    em: datetime
    acao: str
    entidade: str
    entidade_id: Optional[str] = None
    detalhes: str = ""
    usuario_nome: str
    usuario_role: str


class Settings(BaseModel):
    toques_chamada: int = Field(ge=1, le=10)
    exigir_todas_chamadas: bool
    som: Literal["campainha", "bip"]
    volume: float = Field(ge=0, le=1)
    repetir_segundos: int = Field(ge=0, le=60)
    gps_simulacao: bool
    gps_intervalo_s: int = Field(ge=5, le=300)
    gps_desatualizado_s: int = Field(ge=30, le=3600)
    loja_lat: float = Field(ge=-90, le=90)
    loja_lng: float = Field(ge=-180, le=180)
    limite_cozinha_min: int = Field(default=20, ge=1, le=240)
    limite_expedicao_min: int = Field(default=10, ge=1, le=240)


class CourierStat(BaseModel):
    entregador_id: str
    nome: str
    entregas: int
    faturamento: float
    tempo_medio_entrega_min: Optional[float] = None


class DayStat(BaseModel):
    dia: str
    pedidos: int
    faturamento: float


class Summary(BaseModel):
    inicio: str
    fim: str
    recebidos: int
    em_preparo: int
    prontos: int
    aguardando_entregador: int
    em_andamento: int
    concluidas: int
    cancelados: int
    faturamento: float
    ticket_medio: float
    tempo_medio_preparo_min: Optional[float] = None
    tempo_medio_entrega_min: Optional[float] = None
    tempo_medio_fila_min: Optional[float] = None
    entregadores_disponiveis: int
    entregadores_recebendo: int
    entregadores_em_entrega: int
    por_entregador: list[CourierStat]
    por_dia: list[DayStat]


class DriverView(BaseModel):
    entregador: Optional[Courier] = None
    pedido: Optional[Order] = None
    chamada: Optional[Call] = None
    ultima_localizacao: Optional[LocationOut] = None


class Ok(BaseModel):
    ok: bool = True
    detail: str = ""
