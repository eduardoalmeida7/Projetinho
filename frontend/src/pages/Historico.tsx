import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { toast } from "sonner";
import OrderDetailModal from "@/components/OrderDetailModal";
import { DemoTag } from "@/components/common";
import { apiDownload, apiGet, errMsg } from "@/lib/api";
import { dt, money } from "@/lib/format";
import type { AuditEntry, Order } from "@/lib/types";

const PERIODS: [string, string][] = [
  ["todos", "Todo o histórico"],
  ["hoje", "Hoje"],
  ["ontem", "Ontem"],
  ["7d", "Últimos 7 dias"],
  ["30d", "Últimos 30 dias"],
  ["custom", "Período personalizado"],
];
const ACOES = [
  "PEDIDO_CRIADO", "PEDIDO_ALTERADO", "PEDIDO_CANCELADO", "PREPARO_INICIADO", "PEDIDO_PRONTO", "LIBERADO_EXPEDICAO",
  "CHAMADA_REALIZADA", "CHAMADA_REPETIDA", "RECEBIMENTO_CONFIRMADO", "CHAMADA_SEM_RESPOSTA", "CHAMADA_RECUSADA",
  "DOCUMENTO_ANEXADO", "DOCUMENTO_SUBSTITUIDO", "SAIDA_PARA_ENTREGA", "RASTREAMENTO_INICIADO", "ENTREGA_CONCLUIDA",
  "ENTREGADOR_CRIADO", "ENTREGADOR_ALTERADO", "ENTREGADOR_ATIVADO", "ENTREGADOR_DESATIVADO", "MENSAGEM_ENVIO_MANUAL",
  "MENSAGEM_REENVIO", "LOGIN", "USUARIO_CRIADO", "USUARIO_ALTERADO", "CONFIGURACOES_ALTERADAS", "BACKUP_GERADO",
  "BACKUP_RESTAURADO", "DEMO_CARREGADA", "DEMO_REMOVIDA", "SISTEMA_RESETADO",
];

function AuditTab() {
  const [periodo, setPeriodo] = useState("hoje");
  const [inicio, setInicio] = useState("");
  const [fim, setFim] = useState("");
  const [acao, setAcao] = useState("");
  const [usuario, setUsuario] = useState("");
  const [busy, setBusy] = useState(false);
  const p = new URLSearchParams({ periodo });
  if (periodo === "custom") {
    p.set("inicio", inicio);
    p.set("fim", fim);
  }
  if (acao) p.set("acao", acao);
  if (usuario.trim()) p.set("usuario", usuario.trim());
  const ready = periodo !== "custom" || (!!inicio && !!fim);
  const audit = useQuery({ queryKey: ["audit", "all", p.toString()], queryFn: () => apiGet<AuditEntry[]>(`/audit?${p}`), enabled: ready, refetchInterval: 8000 });

  const exportar = async (formato: "csv" | "pdf") => {
    setBusy(true);
    try {
      await apiDownload(`/audit/export?formato=${formato}&${p}`, `puxafila-auditoria.${formato}`);
      toast.success(`Relatório de auditoria (${formato.toUpperCase()}) gerado.`);
    } catch (e) {
      toast.error(errMsg(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <div className="filters">
        <div className="form-group">
          <label htmlFor="a-periodo">Período</label>
          <select id="a-periodo" value={periodo} onChange={(e) => setPeriodo(e.target.value)} data-testid="audit-period-select">
            {PERIODS.map(([v, l]) => (
              <option key={v} value={v}>
                {l}
              </option>
            ))}
          </select>
        </div>
        {periodo === "custom" && (
          <>
            <div className="form-group">
              <label htmlFor="a-inicio">Data inicial</label>
              <input id="a-inicio" type="date" value={inicio} onChange={(e) => setInicio(e.target.value)} data-testid="audit-start-input" />
            </div>
            <div className="form-group">
              <label htmlFor="a-fim">Data final</label>
              <input id="a-fim" type="date" value={fim} min={inicio || undefined} onChange={(e) => setFim(e.target.value)} data-testid="audit-end-input" />
            </div>
          </>
        )}
        <div className="form-group">
          <label htmlFor="a-acao">Ação</label>
          <select id="a-acao" value={acao} onChange={(e) => setAcao(e.target.value)} data-testid="audit-action-filter">
            <option value="">Todas</option>
            {ACOES.map((a) => (
              <option key={a} value={a}>
                {a}
              </option>
            ))}
          </select>
        </div>
        <div className="form-group">
          <label htmlFor="a-usuario">Usuário</label>
          <input id="a-usuario" placeholder="Nome do usuário" value={usuario} onChange={(e) => setUsuario(e.target.value)} data-testid="audit-user-filter" />
        </div>
        <button className="btn btn-secondary" type="button" disabled={busy || !ready} onClick={() => void exportar("csv")} data-testid="audit-export-csv-button">
          ⬇ CSV
        </button>
        <button className="btn btn-dark" type="button" disabled={busy || !ready} onClick={() => void exportar("pdf")} data-testid="audit-export-pdf-button">
          ⬇ PDF
        </button>
      </div>
      {!ready && <div className="banner warn">Escolha a data inicial e a final.</div>}
      {audit.isError && <div className="banner error">{errMsg(audit.error)}</div>}
      <p className="muted" data-testid="audit-count">
        {audit.data ? `${audit.data.length} registro(s)${audit.data.length >= 500 ? " — mostrando os 500 mais recentes; exporte para ver todos" : ""}` : ""}
      </p>
      <div className="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Data/hora</th>
              <th>Ação</th>
              <th>Detalhes</th>
              <th>Usuário</th>
              <th>Perfil</th>
            </tr>
          </thead>
          <tbody data-testid="audit-table-body">
            {!audit.data?.length && (
              <tr>
                <td colSpan={5} className="empty">
                  Nenhum registro no período.
                </td>
              </tr>
            )}
            {audit.data?.map((a) => (
              <tr key={a.id}>
                <td data-label="Data/hora" className="nowrap">
                  {dt(a.em)}
                </td>
                <td data-label="Ação">
                  <strong>{a.acao}</strong>
                </td>
                <td data-label="Detalhes">{a.detalhes}</td>
                <td data-label="Usuário">{a.usuario_nome}</td>
                <td data-label="Perfil">{a.usuario_role}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}

export default function Historico() {
  const [tab, setTab] = useState<"entregas" | "auditoria">("entregas");
  const [detail, setDetail] = useState<string | null>(null);
  const done = useQuery({ queryKey: ["orders", "entregues"], queryFn: () => apiGet<Order[]>("/orders?status=ENTREGUE"), enabled: tab === "entregas" });
  const delivered = (o: Order) => o.historico.find((h) => h.status === "ENTREGUE")?.em;

  return (
    <section data-testid="historico-page">
      <div className="section-title">
        <div>
          <h2>Histórico</h2>
          <p>Entregas concluídas e registro de auditoria de todas as operações (não pode ser apagado).</p>
        </div>
      </div>
      <div className="pill-tabs">
        <button className={`tab-btn ${tab === "entregas" ? "active" : ""}`} type="button" onClick={() => setTab("entregas")} data-testid="history-tab-entregas">
          Entregas finalizadas
        </button>
        <button className={`tab-btn ${tab === "auditoria" ? "active" : ""}`} type="button" onClick={() => setTab("auditoria")} data-testid="history-tab-auditoria">
          Auditoria
        </button>
      </div>
      {tab === "entregas" ? (
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Data</th>
                <th>Pedido</th>
                <th>Cliente</th>
                <th>Entregador</th>
                <th>Valor</th>
                <th></th>
              </tr>
            </thead>
            <tbody data-testid="history-deliveries-body">
              {!done.data?.length && (
                <tr>
                  <td colSpan={6} className="empty">
                    Nenhuma entrega finalizada ainda.
                  </td>
                </tr>
              )}
              {done.data?.map((o) => (
                <tr key={o.id} data-testid={`history-row-${o.numero}`}>
                  <td data-label="Data">{dt(delivered(o))}</td>
                  <td data-label="Pedido">
                    #{o.numero}
                    <DemoTag show={o.is_demo} />
                  </td>
                  <td data-label="Cliente">{o.cliente}</td>
                  <td data-label="Entregador">{o.entregador_nome}</td>
                  <td data-label="Valor">{money(o.valor)}</td>
                  <td data-label="Ações" className="actions-cell">
                    <button className="btn btn-secondary btn-sm" type="button" onClick={() => setDetail(o.id)} data-testid={`history-detail-button-${o.numero}`}>
                      Ver
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <AuditTab />
      )}
      <OrderDetailModal orderId={detail} onClose={() => setDetail(null)} />
    </section>
  );
}
