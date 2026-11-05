import { useEffect, useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { toast } from "sonner";
import Modal from "@/components/Modal";
import { DemoTag, useRefreshOps } from "@/components/common";
import { apiGet, apiPost, apiPut, errMsg } from "@/lib/api";
import { COURIER_LABEL, dt, hm, money } from "@/lib/format";
import type { Courier, CourierIn, Order } from "@/lib/types";

const EMPTY: CourierIn = { nome: "", telefone: "", placa: "", ativo: true };

export default function Motoqueiros() {
  const refresh = useRefreshOps();
  const [edit, setEdit] = useState<Courier | "new" | null>(null);
  const [hist, setHist] = useState<Courier | null>(null);
  const [form, setForm] = useState<CourierIn>(EMPTY);
  const couriers = useQuery({ queryKey: ["couriers"], queryFn: () => apiGet<Courier[]>("/couriers"), refetchInterval: 5000 });
  const deliveries = useQuery({ queryKey: ["orders", "courier", hist?.id], queryFn: () => apiGet<Order[]>(`/couriers/${hist!.id}/deliveries`), enabled: !!hist });

  useEffect(() => {
    if (edit === "new") setForm(EMPTY);
    else if (edit) setForm({ nome: edit.nome, telefone: edit.telefone, placa: edit.placa, ativo: edit.ativo });
  }, [edit]);

  const save = useMutation({
    mutationFn: ({ c, body }: { c: Courier | null; body: CourierIn }) => (c ? apiPut<Courier>(`/couriers/${c.id}`, body) : apiPost<Courier>("/couriers", body)),
    onSuccess: (c, v) => {
      toast.success(v.c ? `Motoqueiro ${c.nome} atualizado.` : `Motoqueiro ${c.nome} cadastrado.`);
      setEdit(null);
      refresh();
    },
    onError: (e) => toast.error(errMsg(e)),
  });

  return (
    <section data-testid="motoqueiros-page">
      <div className="section-title">
        <div>
          <h2>Motoqueiros</h2>
          <p>Cadastre e acompanhe a situação e a posição dos entregadores na fila.</p>
        </div>
        <div className="title-actions">
          <button className="btn btn-primary" type="button" onClick={() => setEdit("new")} data-testid="new-courier-button">
            ＋ Novo motoqueiro
          </button>
        </div>
      </div>
      <div className="moto-grid">
        {!couriers.data?.length && <div className="card empty">Nenhum motoqueiro cadastrado.</div>}
        {couriers.data?.map((m) => {
          const [l, cls] = COURIER_LABEL[m.estado];
          return (
            <article key={m.id} className="card queue-card" data-testid={`courier-card-${m.id}`}>
              <div className="queue-head">
                {m.posicao_fila && <span className="queue-position">{m.posicao_fila}</span>}🏍️ {m.nome} <DemoTag show={m.is_demo} />
              </div>
              <div className="queue-meta">
                <span className={`status ${cls}`} data-testid="courier-state">{l}</span>
                <br />
                <br />📞 {m.telefone || "Não informado"}
                <br />🪪 {m.placa || "Não informada"}
                <br />
                <span data-testid="courier-active">{m.ativo ? "🟢 Ativo" : "⚪ Inativo"}</span>
                {m.posicao_fila && <> · {m.posicao_fila}º na fila desde {hm(m.fila_entrada_em)}</>}
                {m.pedido_atual_numero && (
                  <>
                    <br />🧾 Pedido #{m.pedido_atual_numero}
                  </>
                )}
                <br />✅ {m.entregas_realizadas} entrega(s) realizada(s)
              </div>
              <div className="card-actions">
                <button className="btn btn-secondary btn-sm" type="button" onClick={() => setEdit(m)} data-testid={`courier-edit-button-${m.id}`}>
                  Editar
                </button>
                <button
                  className={`btn ${m.ativo ? "btn-danger" : "btn-primary"} btn-sm`}
                  type="button"
                  disabled={save.isPending}
                  onClick={() => save.mutate({ c: m, body: { nome: m.nome, telefone: m.telefone, placa: m.placa, ativo: !m.ativo } })}
                  data-testid={`courier-toggle-button-${m.id}`}
                >
                  {m.ativo ? "Desativar" : "Ativar"}
                </button>
                <button className="btn btn-secondary btn-sm" type="button" onClick={() => setHist(m)} data-testid={`courier-history-button-${m.id}`}>
                  Histórico
                </button>
              </div>
            </article>
          );
        })}
      </div>

      <Modal open={!!edit} onClose={() => setEdit(null)} title={edit === "new" ? "Novo motoqueiro" : "Editar motoqueiro"} testid="courier-form-modal">
        <form
          id="form-moto"
          onSubmit={(e) => {
            e.preventDefault();
            save.mutate({ c: edit === "new" ? null : edit, body: form });
          }}
        >
          <div className="form-grid">
            <div className="form-group full">
              <label htmlFor="moto-nome">Nome completo *</label>
              <input id="moto-nome" required minLength={2} maxLength={100} value={form.nome} onChange={(e) => setForm({ ...form, nome: e.target.value })} data-testid="courier-nome-input" />
            </div>
            <div className="form-group">
              <label htmlFor="moto-telefone">Telefone / WhatsApp</label>
              <input id="moto-telefone" type="tel" maxLength={20} value={form.telefone} onChange={(e) => setForm({ ...form, telefone: e.target.value })} data-testid="courier-telefone-input" />
            </div>
            <div className="form-group">
              <label htmlFor="moto-placa">Placa da motocicleta</label>
              <input id="moto-placa" maxLength={10} value={form.placa} onChange={(e) => setForm({ ...form, placa: e.target.value })} data-testid="courier-placa-input" />
            </div>
            <div className="form-group full">
              <label className="checkbox-row">
                <input className="checkbox-input" type="checkbox" checked={form.ativo} onChange={(e) => setForm({ ...form, ativo: e.target.checked })} data-testid="courier-ativo-checkbox" />
                <span>Entregador ativo</span>
              </label>
            </div>
          </div>
        </form>
        <div className="modal-footer" style={{ margin: "8px -18px -18px" }}>
          <button className="btn btn-secondary" type="button" onClick={() => setEdit(null)} data-testid="courier-form-cancel-button">
            Cancelar
          </button>
          <button className="btn btn-primary" type="submit" form="form-moto" disabled={save.isPending} data-testid="courier-form-submit-button">
            Salvar motoqueiro
          </button>
        </div>
      </Modal>

      <Modal open={!!hist} onClose={() => setHist(null)} title={`Entregas de ${hist?.nome ?? ""}`} large testid="courier-history-modal">
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Pedido</th>
                <th>Cliente</th>
                <th>Recebido</th>
                <th>Valor</th>
              </tr>
            </thead>
            <tbody>
              {!deliveries.data?.length && (
                <tr>
                  <td colSpan={4} className="empty">
                    Nenhuma entrega concluída.
                  </td>
                </tr>
              )}
              {deliveries.data?.map((o) => (
                <tr key={o.id}>
                  <td data-label="Pedido">#{o.numero}</td>
                  <td data-label="Cliente">{o.cliente}</td>
                  <td data-label="Recebido">{dt(o.recebido_em)}</td>
                  <td data-label="Valor">{money(o.valor)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Modal>
    </section>
  );
}
