import type { CourierState, OrderStatus, Role } from "./types";

export const money = (v: number) => Number(v || 0).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
export const dt = (v: string | null | undefined) => (v ? new Date(v).toLocaleString("pt-BR") : "—");
export const hm = (v: string | null | undefined) =>
  v ? new Date(v).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" }) : "—";
export const mins = (v: number | null) => (v === null || v === undefined ? "—" : `${v.toFixed(1)} min`);

export const STATUS_LABEL: Record<OrderStatus, string> = {
  RECEBIDO: "Recebido",
  EM_PREPARO: "Em preparação",
  PRONTO: "Pronto p/ retirada",
  AGUARDANDO_ENTREGADOR: "Aguardando entregador",
  ENTREGADOR_CHAMADO: "Entregador chamado",
  ENTREGADOR_ASSOCIADO: "Entregador associado",
  SAIU_PARA_ENTREGA: "Saiu para entrega",
  EM_ROTA: "Em rota",
  ENTREGUE: "Entregue",
  CANCELADO: "Cancelado",
};
// classes do CSS original: available | receiving | delivery | queue | done
export const STATUS_CLASS: Record<OrderStatus, string> = {
  RECEBIDO: "queue",
  EM_PREPARO: "receiving",
  PRONTO: "available",
  AGUARDANDO_ENTREGADOR: "queue",
  ENTREGADOR_CHAMADO: "receiving",
  ENTREGADOR_ASSOCIADO: "receiving",
  SAIU_PARA_ENTREGA: "delivery",
  EM_ROTA: "delivery",
  ENTREGUE: "done",
  CANCELADO: "cancel",
};
export const ALL_STATUS = Object.keys(STATUS_LABEL) as OrderStatus[];

export const COURIER_LABEL: Record<CourierState, [string, string]> = {
  DISPONIVEL: ["DISPONÍVEL", "available"],
  RECEBENDO: ["RECEBENDO", "receiving"],
  EM_ENTREGA: ["EM ENTREGA", "delivery"],
};

export const ROLE_LABEL: Record<Role, string> = {
  admin: "Administrador",
  operador: "Operador/Caixa",
  cozinha: "Cozinha",
  expedicao: "Expedição",
  entregador: "Entregador",
};

export interface Tab {
  path: string;
  label: string;
  roles: Role[];
}
// "admin" vê tudo; as permissões reais são verificadas no backend.
export const TABS: Tab[] = [
  { path: "/", label: "📊 Fila", roles: ["operador", "expedicao"] },
  { path: "/pedidos", label: "🧾 Pedidos", roles: ["operador", "expedicao"] },
  { path: "/cozinha", label: "👨‍🍳 Cozinha", roles: ["cozinha"] },
  { path: "/expedicao", label: "📦 Expedição", roles: ["expedicao", "operador"] },
  { path: "/motoqueiros", label: "🏍️ Motoqueiros", roles: ["expedicao"] },
  { path: "/historico", label: "🕘 Histórico", roles: ["operador", "expedicao"] },
  { path: "/relatorios", label: "📈 Relatórios", roles: ["operador"] },
  { path: "/mensagens", label: "💬 Mensagens", roles: ["operador", "expedicao"] },
  { path: "/sistema", label: "⚙️ Sistema", roles: [] },
  { path: "/entregador", label: "🏍️ Minha entrega", roles: ["entregador"] },
];
export const canSee = (role: Role, t: Tab) => role === "admin" ? t.path !== "/entregador" : t.roles.includes(role);
export const can = (role: Role | undefined, ...roles: Role[]) => !!role && (role === "admin" || roles.includes(role));
export const homeFor = (role: Role) => TABS.find((t) => canSee(role, t))?.path ?? "/";

export const waLink = (phone: string, text: string) => `https://wa.me/${phone}?text=${encodeURIComponent(text)}`;
