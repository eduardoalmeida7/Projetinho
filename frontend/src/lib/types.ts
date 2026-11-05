// Espelho manual dos modelos Pydantic em backend/models/schemas.py — manter em sincronia.
export type Role = "admin" | "operador" | "cozinha" | "expedicao" | "entregador";
export type OrderStatus =
  | "RECEBIDO"
  | "EM_PREPARO"
  | "PRONTO"
  | "AGUARDANDO_ENTREGADOR"
  | "ENTREGADOR_CHAMADO"
  | "ENTREGADOR_ASSOCIADO"
  | "SAIU_PARA_ENTREGA"
  | "EM_ROTA"
  | "ENTREGUE"
  | "CANCELADO";
export type CourierState = "DISPONIVEL" | "RECEBENDO" | "EM_ENTREGA";

export interface User {
  id: string;
  nome: string;
  email: string;
  role: Role;
  ativo: boolean;
  entregador_id: string | null;
}
export interface UserIn {
  nome: string;
  email: string;
  role: Role;
  ativo: boolean;
  entregador_id: string | null;
  senha: string | null;
}

export interface FileMeta {
  file_id: string;
  nome: string;
  tipo: string;
  tamanho: number;
  enviado_em: string;
  enviado_por: string;
}
export interface StatusEvent {
  status: OrderStatus;
  em: string;
  por: string;
}
export interface Order {
  id: string;
  numero: string;
  cliente: string;
  telefone: string;
  endereco: string;
  complemento: string;
  referencia: string;
  valor: number;
  observacao: string;
  recebido_em: string;
  status: OrderStatus;
  entregador_id: string | null;
  entregador_nome: string | null;
  historico: StatusEvent[];
  doc_pedido: FileMeta | null;
  doc_nota: FileMeta | null;
  outros_docs: FileMeta[];
  cancelado_motivo: string | null;
  tracking_token: string | null;
  tracking_ativo: boolean;
  is_demo: boolean;
}
export interface OrderIn {
  numero: string;
  cliente: string;
  telefone: string;
  endereco: string;
  complemento: string;
  referencia: string;
  valor: number;
  observacao: string;
  recebido_em?: string | null;
}

export interface Courier {
  id: string;
  nome: string;
  telefone: string;
  placa: string;
  ativo: boolean;
  estado: CourierState;
  pedido_atual_id: string | null;
  pedido_atual_numero: string | null;
  fila_entrada_em: string | null;
  posicao_fila: number | null;
  entregas_realizadas: number;
  is_demo: boolean;
}
export interface CourierIn {
  nome: string;
  telefone: string;
  placa: string;
  ativo: boolean;
}

export interface Call {
  id: string;
  pedido_id: string;
  pedido_numero: string;
  entregador_id: string;
  entregador_nome: string;
  toques: number;
  status: "ATIVA" | "CONFIRMADA" | "SEM_RESPOSTA" | "RECUSADA" | "CANCELADA";
  criada_em: string;
  encerrada_em: string | null;
  por: string;
}

export interface LocationOut {
  lat: number;
  lng: number;
  em: string;
  origem: "REAL" | "SIMULADO";
  precisao: number | null;
}
export interface PublicTracking {
  numero: string;
  status: OrderStatus;
  cliente: string;
  endereco: string;
  entregador: string | null;
  placa: string | null;
  ativo: boolean;
  localizacao: LocationOut | null;
  desatualizada: boolean;
  historico: StatusEvent[];
}
export interface DriverView {
  entregador: Courier | null;
  pedido: Order | null;
  chamada: Call | null;
  ultima_localizacao: LocationOut | null;
}

export interface Message {
  id: string;
  pedido_id: string;
  pedido_numero: string;
  canal: string;
  tipo: string;
  para: string;
  texto: string;
  status: "PENDENTE" | "ENVIADO" | "FALHOU" | "ENVIADO_MANUAL";
  provider_id: string | null;
  erro: string | null;
  criado_em: string;
  enviado_em: string | null;
}
export interface ChannelStatus {
  whatsapp_configurado: boolean;
  email_configurado: boolean;
  sms_configurado: boolean;
}

export interface AuditEntry {
  id: string;
  em: string;
  acao: string;
  entidade: string;
  entidade_id: string | null;
  detalhes: string;
  usuario_nome: string;
  usuario_role: string;
}

export interface Settings {
  toques_chamada: number;
  exigir_todas_chamadas: boolean;
  som: "campainha" | "bip";
  volume: number;
  repetir_segundos: number;
  gps_simulacao: boolean;
  gps_intervalo_s: number;
  gps_desatualizado_s: number;
  loja_lat: number;
  loja_lng: number;
  limite_cozinha_min: number;
  limite_expedicao_min: number;
}

export interface CourierStat {
  entregador_id: string;
  nome: string;
  entregas: number;
  faturamento: number;
  tempo_medio_entrega_min: number | null;
}
export interface DayStat {
  dia: string;
  pedidos: number;
  faturamento: number;
}
export interface Summary {
  inicio: string;
  fim: string;
  recebidos: number;
  em_preparo: number;
  prontos: number;
  aguardando_entregador: number;
  em_andamento: number;
  concluidas: number;
  cancelados: number;
  faturamento: number;
  ticket_medio: number;
  tempo_medio_preparo_min: number | null;
  tempo_medio_entrega_min: number | null;
  tempo_medio_fila_min: number | null;
  entregadores_disponiveis: number;
  entregadores_recebendo: number;
  entregadores_em_entrega: number;
  por_entregador: CourierStat[];
  por_dia: DayStat[];
}

export interface Ok {
  ok: boolean;
  detail: string;
}
