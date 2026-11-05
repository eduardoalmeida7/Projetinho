import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import OrderDetailModal from "@/components/OrderDetailModal";
import OrderFormModal from "@/components/OrderFormModal";
import { DemoTag, StatusPill, useUser } from "@/components/common";
import { apiGet } from "@/lib/api";
import { ALL_STATUS, STATUS_LABEL, can, dt, money } from "@/lib/format";
import type { Order } from "@/lib/types";

const EDITABLE = ["RECEBIDO", "EM_PREPARO", "PRONTO", "AGUARDANDO_ENTREGADOR"];

export default function Pedidos() {
  const user = useUser();
  const [q, setQ] = useState("");
  const [status, setStatus] = useState("");
  const [form, setForm] = useState<{ open: boolean; order: Order | null }>({ open: false, order: null });
  const [detail, setDetail] = useState<string | null>(null);
  const params = new URLSearchParams();
  if (q.trim()) params.set("q", q.trim());
  if (status) params.set("status", status);
  const orders = useQuery({ queryKey: ["orders", "list", q, status], queryFn: () => apiGet<Order[]>(`/orders?${params}`), refetchInterval: 5000 });
  const canEdit = can(user.role, "operador");

  return (
    <section data-testid="pedidos-page">
      <div className="section-title">
        <div>
          <h2>Pedidos</h2>
          <p>Cadastro, consulta, edição, documentos e cancelamento.</p>
        </div>
        {canEdit && (
          <div className="title-actions">
            <button className="btn btn-primary" type="button" onClick={() => setForm({ open: true, order: null })} data-testid="new-order-button">
              ＋ Novo pedido
            </button>
          </div>
        )}
      </div>
      <div className="filters">
        <div className="form-group">
          <label htmlFor="busca">Buscar</label>
          <input id="busca" placeholder="Nº, cliente, telefone ou endereço" value={q} onChange={(e) => setQ(e.target.value)} data-testid="orders-search-input" />
        </div>
        <div className="form-group">
          <label htmlFor="filtro-status">Status</label>
          <select id="filtro-status" value={status} onChange={(e) => setStatus(e.target.value)} data-testid="orders-status-filter">
            <option value="">Todos</option>
            {ALL_STATUS.map((s) => (
              <option key={s} value={s}>
                {STATUS_LABEL[s]}
              </option>
            ))}
          </select>
        </div>
      </div>
      <div className="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Nº</th>
              <th>Recebido</th>
              <th>Cliente</th>
              <th>Telefone</th>
              <th>Valor</th>
              <th>Status</th>
              <th>Entregador</th>
              <th>Docs</th>
              <th>Ações</th>
            </tr>
          </thead>
          <tbody data-testid="orders-table-body">
            {!orders.data?.length && (
              <tr>
                <td colSpan={9} className="empty">
                  {orders.isError ? "Não foi possível carregar os pedidos." : "Nenhum pedido encontrado."}
                </td>
              </tr>
            )}
            {orders.data?.map((o) => (
              <tr key={o.id} data-testid={`order-row-${o.numero}`}>
                <td data-label="Nº">
                  <strong>#{o.numero}</strong>
                  <DemoTag show={o.is_demo} />
                </td>
                <td data-label="Recebido">{dt(o.recebido_em)}</td>
                <td data-label="Cliente">{o.cliente}</td>
                <td data-label="Telefone">{o.telefone || "—"}</td>
                <td data-label="Valor">{money(o.valor)}</td>
                <td data-label="Status">
                  <StatusPill status={o.status} testid={`order-status-${o.numero}`} />
                </td>
                <td data-label="Entregador">{o.entregador_nome || "—"}</td>
                <td data-label="Docs">
                  {o.doc_pedido ? "📎" : "—"} {o.doc_nota ? "🧾" : ""}
                </td>
                <td data-label="Ações" className="actions-cell">
                  <button className="btn btn-secondary btn-sm" type="button" onClick={() => setDetail(o.id)} data-testid={`order-detail-button-${o.numero}`}>
                    Ver
                  </button>
                  {canEdit && EDITABLE.includes(o.status) && (
                    <button className="btn btn-secondary btn-sm" type="button" onClick={() => setForm({ open: true, order: o })} data-testid={`order-edit-button-${o.numero}`}>
                      Editar
                    </button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <OrderFormModal open={form.open} order={form.order} onClose={() => setForm({ open: false, order: null })} />
      <OrderDetailModal orderId={detail} onClose={() => setDetail(null)} />
    </section>
  );
}
