import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import OrderDetailModal from "@/components/OrderDetailModal";
import { DemoTag } from "@/components/common";
import { apiGet } from "@/lib/api";
import { dt, money } from "@/lib/format";
import type { AuditEntry, Order } from "@/lib/types";

export default function Historico() {
  const [tab, setTab] = useState<"entregas" | "auditoria">("entregas");
  const [acao, setAcao] = useState("");
  const [detail, setDetail] = useState<string | null>(null);
  const done = useQuery({ queryKey: ["orders", "entregues"], queryFn: () => apiGet<Order[]>("/orders?status=ENTREGUE"), enabled: tab === "entregas" });
  const audit = useQuery({ queryKey: ["audit", "all", acao], queryFn: () => apiGet<AuditEntry[]>(`/audit${acao ? `?acao=${acao}` : ""}`), enabled: tab === "auditoria", refetchInterval: 8000 });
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
        <>
          <div className="filters">
            <div className="form-group">
              <label htmlFor="audit-acao">Filtrar por ação</label>
              <input id="audit-acao" placeholder="ex.: CHAMADA_SEM_RESPOSTA" value={acao} onChange={(e) => setAcao(e.target.value.toUpperCase().trim())} data-testid="audit-action-filter" />
            </div>
          </div>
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
                      Nenhum registro.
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
      )}
      <OrderDetailModal orderId={detail} onClose={() => setDetail(null)} />
    </section>
  );
}
