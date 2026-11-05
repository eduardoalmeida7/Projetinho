import { useEffect, useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { toast } from "sonner";
import MapView from "@/components/MapView";
import OrderDetailModal, { UploadButton } from "@/components/OrderDetailModal";
import { DemoTag, StatusPill, useRefreshOps, useUser } from "@/components/common";
import { apiGet, apiPost, errMsg } from "@/lib/api";
import { can, dt, money } from "@/lib/format";
import { useSettings } from "@/lib/hooks";
import type { LocationOut, Order } from "@/lib/types";
import Elapsed, { sinceStatus } from "@/components/Elapsed";

function LastLocation({ order, stale }: { order: Order; stale: number }) {
  const loc = useQuery({ queryKey: ["location", order.id], queryFn: () => apiGet<LocationOut | null>(`/tracking/order/${order.id}`), refetchInterval: 5000 });
  const l = loc.data ?? null;
  const old = l && (Date.now() - new Date(l.em).getTime()) / 1000 > stale;
  return (
    <div style={{ marginTop: 10 }}>
      <div className="queue-meta" data-testid={`last-location-${order.numero}`}>
        📍 {l ? (
          <>
            Última posição {dt(l.em)} {l.origem === "SIMULADO" ? <span className="status sim">SIMULAÇÃO</span> : <span className="status available">GPS REAL</span>}
            {old && <span className="status delivery">DESATUALIZADA</span>}
          </>
        ) : (
          "Localização indisponível — aguardando o entregador compartilhar."
        )}
      </div>
      <MapView loc={l} testid={`expedicao-map-${order.numero}`} />
    </div>
  );
}

export default function Expedicao() {
  const user = useUser();
  const refresh = useRefreshOps();
  const settings = useSettings().data;
  const [detail, setDetail] = useState<string | null>(null);
  const [sim, setSim] = useState<string[]>([]);
  const orders = useQuery({
    queryKey: ["orders", "expedicao"],
    queryFn: () => apiGet<Order[]>("/orders?status=ENTREGADOR_ASSOCIADO,SAIU_PARA_ENTREGA,EM_ROTA"),
    refetchInterval: 4000,
  });
  const canAct = can(user.role, "expedicao");

  useEffect(() => {
    if (!sim.length) return;
    const tick = () =>
      sim.forEach((id) =>
        apiPost<LocationOut>(`/tracking/simulate/${id}`).catch((e) => {
          toast.error(`Simulação interrompida: ${errMsg(e)}`);
          setSim((s) => s.filter((x) => x !== id));
        }),
      );
    tick();
    const t = setInterval(tick, 5000);
    return () => clearInterval(t);
  }, [sim]);

  const depart = useMutation({
    mutationFn: (id: string) => apiPost<Order>(`/orders/${id}/depart`, { origin: window.location.origin }),
    onSuccess: (o) => {
      toast.success(`Saída do pedido #${o.numero} registrada. Link de rastreamento gerado.`);
      refresh();
    },
    onError: (e) => toast.error(errMsg(e)),
  });
  const deliver = useMutation({
    mutationFn: (id: string) => apiPost<Order>(`/orders/${id}/deliver`),
    onSuccess: (o) => {
      setSim((s) => s.filter((x) => x !== o.id));
      toast.success(`Entrega do pedido #${o.numero} finalizada. Entregador voltou ao final da fila.`);
      refresh();
    },
    onError: (e) => toast.error(errMsg(e)),
  });

  const list = orders.data ?? [];
  return (
    <section data-testid="expedicao-page">
      <div className="section-title">
        <div>
          <h2>Expedição</h2>
          <p>Pedidos associados a entregadores: nota fiscal, saída, rastreamento e finalização.</p>
        </div>
      </div>
      <div className="queue-grid">
        {!list.length && <div className="card empty">Nenhum pedido associado ou em rota. Chame entregadores na aba 📊 Fila.</div>}
        {list.map((o) => {
          const link = o.tracking_token ? `${window.location.origin}/rastreio/${o.tracking_token}` : null;
          const simulating = sim.includes(o.id);
          return (
            <article key={o.id} className="card queue-card" style={{ gridColumn: o.status !== "ENTREGADOR_ASSOCIADO" ? "1 / -1" : undefined }} data-testid={`expedicao-card-${o.numero}`}>
              <div className="queue-head">
                Pedido #{o.numero} <StatusPill status={o.status} testid={`expedicao-status-${o.numero}`} /> <DemoTag show={o.is_demo} />
                {o.status === "ENTREGADOR_ASSOCIADO" && (
                  <span style={{ marginLeft: "auto" }}>
                    <Elapsed since={sinceStatus(o)} limitMin={settings?.limite_expedicao_min ?? 10} testid={`expedicao-timer-${o.numero}`} />
                  </span>
                )}
              </div>
              <div className="queue-meta">
                <strong>{o.cliente}</strong> · {o.telefone}
                <br />
                {[o.endereco, o.complemento, o.referencia].filter(Boolean).join(" · ")}
                <br />
                {money(o.valor)} · 🏍️ {o.entregador_nome}
                <br />
                {o.doc_pedido ? (
                  <a className="file-link" href={`/api/files/${o.doc_pedido.file_id}`} target="_blank" rel="noreferrer">
                    📎 Pedido original
                  </a>
                ) : (
                  <span className="muted">Sem pedido anexado</span>
                )}{" "}
                ·{" "}
                {o.doc_nota ? (
                  <a className="file-link" href={`/api/files/${o.doc_nota.file_id}`} target="_blank" rel="noreferrer" data-testid={`nota-link-${o.numero}`}>
                    🧾 Nota fiscal
                  </a>
                ) : (
                  <span className="muted">Sem nota fiscal</span>
                )}
              </div>
              {link && (
                <div className="banner info" data-testid={`tracking-link-box-${o.numero}`}>
                  🔗 Link do cliente:{" "}
                  <a className="file-link" href={link} target="_blank" rel="noreferrer" data-testid={`tracking-link-${o.numero}`}>
                    abrir
                  </a>
                  <button className="btn btn-secondary btn-sm" type="button" onClick={() => void navigator.clipboard?.writeText(link).then(() => toast.success("Link copiado."))} data-testid={`tracking-copy-button-${o.numero}`}>
                    Copiar
                  </button>
                </div>
              )}
              <div className="card-actions">
                {canAct && o.status !== "EM_ROTA" && o.status !== "SAIU_PARA_ENTREGA" && (
                  <UploadButton orderId={o.id} kind="nota" label={o.doc_nota ? "Substituir nota" : "🧾 Anexar nota/comprovante"} testid={`upload-nota-button-${o.numero}`} />
                )}
                {canAct && o.status === "ENTREGADOR_ASSOCIADO" && (
                  <button
                    className="btn btn-primary btn-sm"
                    type="button"
                    disabled={depart.isPending}
                    data-testid={`depart-button-${o.numero}`}
                    onClick={() => {
                      if (!o.doc_nota && !window.confirm("Nenhuma nota fiscal/comprovante anexado. Registrar a saída mesmo assim?")) return;
                      depart.mutate(o.id);
                    }}
                  >
                    🏍️ Registrar saída
                  </button>
                )}
                {canAct && o.status !== "ENTREGADOR_ASSOCIADO" && settings?.gps_simulacao && (
                  <button
                    className={`btn ${simulating ? "btn-warning" : "btn-secondary"} btn-sm`}
                    type="button"
                    onClick={() => setSim((s) => (simulating ? s.filter((x) => x !== o.id) : [...s, o.id]))}
                    data-testid={`simulate-gps-button-${o.numero}`}
                  >
                    {simulating ? "⏸ Parar simulação GPS" : "🧪 Simular GPS (teste)"}
                  </button>
                )}
                {canAct && o.status !== "ENTREGADOR_ASSOCIADO" && (
                  <button className="btn btn-success btn-sm" type="button" disabled={deliver.isPending} onClick={() => deliver.mutate(o.id)} data-testid={`deliver-button-${o.numero}`}>
                    ✓ Finalizar entrega
                  </button>
                )}
                <button className="btn btn-secondary btn-sm" type="button" onClick={() => setDetail(o.id)} data-testid={`expedicao-detail-button-${o.numero}`}>
                  Detalhes
                </button>
              </div>
              {o.status !== "ENTREGADOR_ASSOCIADO" && <LastLocation order={o} stale={settings?.gps_desatualizado_s ?? 120} />}
            </article>
          );
        })}
      </div>
      <OrderDetailModal orderId={detail} onClose={() => setDetail(null)} />
    </section>
  );
}
