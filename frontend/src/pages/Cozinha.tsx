import { useMutation, useQuery } from "@tanstack/react-query";
import { toast } from "sonner";
import { DemoTag, useRefreshOps, useUser } from "@/components/common";
import { apiGet, apiPost, errMsg } from "@/lib/api";
import { can, hm } from "@/lib/format";
import { useSettings } from "@/lib/hooks";
import Elapsed, { sinceStatus } from "@/components/Elapsed";
import type { Order, OrderStatus } from "@/lib/types";

const COLS: { status: OrderStatus; label: string; cls: string; next: OrderStatus; action: string }[] = [
  { status: "RECEBIDO", label: "Recebido", cls: "", next: "EM_PREPARO", action: "▶ Iniciar preparo" },
  { status: "EM_PREPARO", label: "Em preparação", cls: "yellow", next: "PRONTO", action: "✓ Marcar pronto" },
  { status: "PRONTO", label: "Pronto · na expedição", cls: "green", next: "AGUARDANDO_ENTREGADOR", action: "📦 Liberar p/ expedição" },
];

export default function Cozinha() {
  const user = useUser();
  const refresh = useRefreshOps();
  const orders = useQuery({
    queryKey: ["orders", "cozinha"],
    queryFn: () => apiGet<Order[]>("/orders?status=RECEBIDO,EM_PREPARO,PRONTO,AGUARDANDO_ENTREGADOR"),
    refetchInterval: 4000,
  });
  const step = useMutation({
    mutationFn: ({ id, para }: { id: string; para: OrderStatus }) => apiPost<Order>(`/orders/${id}/kitchen`, { para }),
    onSuccess: (o) => {
      toast.success(`Pedido #${o.numero}: ${o.status === "AGUARDANDO_ENTREGADOR" ? "pronto e enviado para a expedição" : o.status === "PRONTO" ? "pronto" : "em preparação"}.`);
      refresh();
    },
    onError: (e) => {
      toast.error(errMsg(e));
      refresh();
    },
  });
  const list = [...(orders.data ?? [])].sort((a, b) => a.recebido_em.localeCompare(b.recebido_em));
  const limite = useSettings().data?.limite_cozinha_min ?? 20;

  return (
    <section data-testid="cozinha-page">
      <div className="section-title">
        <div>
          <h2>Cozinha</h2>
          <p>Toque no botão do cartão para avançar a preparação. Atualiza sozinho a cada 4 s.</p>
        </div>
      </div>
      <div className="kanban">
        {COLS.map((c) => {
          const items = list.filter((o) => o.status === c.status || (c.status === "PRONTO" && o.status === "AGUARDANDO_ENTREGADOR"));
          return (
            <div key={c.status} className={`kanban-col ${c.cls}`} data-testid={`kanban-col-${c.status}`}>
              <div className="kanban-head">
                <span>{c.label}</span>
                <span className="status queue">{items.length}</span>
              </div>
              <div className="kanban-body">
                {!items.length && <div className="empty">—</div>}
                {items.map((o) => (
                  <div key={o.id} className="kanban-card" data-testid={`kitchen-card-${o.numero}`}>
                    <div className="queue-head" style={{ justifyContent: "space-between", flexWrap: "wrap" }}>
                      <span>
                        #{o.numero} <DemoTag show={o.is_demo} />
                      </span>
                      <Elapsed since={sinceStatus(o)} limitMin={limite} testid={`kitchen-timer-${o.numero}`} />
                    </div>
                    <div className="queue-meta" style={{ margin: "6px 0 0" }}>
                      <strong>{o.cliente}</strong> · recebido {hm(o.recebido_em)}
                      {o.observacao && (
                        <>
                          <br />📝 {o.observacao}
                        </>
                      )}
                      {o.doc_pedido && (
                        <>
                          <br />
                          <a className="file-link" href={`/api/files/${o.doc_pedido.file_id}`} target="_blank" rel="noreferrer" data-testid={`kitchen-doc-link-${o.numero}`}>
                            📎 Ver pedido original
                          </a>
                        </>
                      )}
                    </div>
                    {o.status === "AGUARDANDO_ENTREGADOR" && <div className="banner info" style={{ margin: "10px 0 0" }} data-testid={`kitchen-sent-${o.numero}`}>📦 Na fila da expedição — aguardando entregador</div>}
                    {o.status === c.status && (can(user.role, "cozinha") || (c.status === "PRONTO" && can(user.role, "expedicao"))) && (
                      <button
                        className={`btn ${c.status === "PRONTO" ? "btn-success" : c.status === "EM_PREPARO" ? "btn-warning" : "btn-primary"}`}
                        type="button"
                        disabled={step.isPending}
                        onClick={() => step.mutate({ id: o.id, para: c.next })}
                        data-testid={`kitchen-advance-button-${o.numero}`}
                      >
                        {c.action}
                      </button>
                    )}
                  </div>
                ))}
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
}
