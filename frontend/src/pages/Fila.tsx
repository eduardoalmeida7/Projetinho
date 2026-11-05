import { useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { toast } from "sonner";
import CallModal from "@/components/CallModal";
import OrderDetailModal from "@/components/OrderDetailModal";
import { DemoTag, StatusPill, useRefreshOps, useUser } from "@/components/common";
import { apiGet, apiPost, errMsg } from "@/lib/api";
import { COURIER_LABEL, can, hm, money } from "@/lib/format";
import { useSettings } from "@/lib/hooks";
import { playBell } from "@/lib/sound";
import Elapsed, { sinceStatus } from "@/components/Elapsed";
import type { Call, Courier, Order } from "@/lib/types";

export default function Fila() {
  const user = useUser();
  const refresh = useRefreshOps();
  const settings = useSettings().data;
  const [call, setCall] = useState<Call | null>(null);
  const [detail, setDetail] = useState<string | null>(null);
  const orders = useQuery({ queryKey: ["orders", "abertos"], queryFn: () => apiGet<Order[]>("/orders?abertos=true"), refetchInterval: 4000 });
  const couriers = useQuery({ queryKey: ["couriers"], queryFn: () => apiGet<Courier[]>("/couriers"), refetchInterval: 4000 });
  const calls = useQuery({ queryKey: ["calls", "ativas"], queryFn: () => apiGet<Call[]>("/calls?ativas=true"), refetchInterval: 4000 });
  const canCall = can(user.role, "expedicao");

  const start = useMutation({
    mutationFn: (pedido_id: string) => apiPost<Call>("/calls", { pedido_id }),
    onSuccess: (c) => {
      playBell(settings);
      setCall(c);
      refresh();
    },
    onError: (e) => toast.error(errMsg(e)),
  });

  const list = orders.data ?? [];
  const waiting = list.filter((o) => o.status === "AGUARDANDO_ENTREGADOR").sort((a, b) => a.recebido_em.localeCompare(b.recebido_em));
  const cs = couriers.data ?? [];
  const queue = cs.filter((c) => c.posicao_fila).sort((a, b) => (a.posicao_fila ?? 0) - (b.posicao_fila ?? 0));
  const busy = cs.filter((c) => c.ativo && c.estado !== "DISPONIVEL");
  const count = (s: Order["status"][]) => list.filter((o) => s.includes(o.status)).length;
  const activeCall = call ? (calls.data?.find((c) => c.id === call.id) ?? call) : null;

  const stats: [string, number, string][] = [
    ["Disponíveis", queue.length, ""],
    ["Recebendo pedido", cs.filter((c) => c.ativo && c.estado === "RECEBENDO").length, "yellow"],
    ["Em entrega", cs.filter((c) => c.ativo && c.estado === "EM_ENTREGA").length, "red"],
    ["Aguardando entregador", count(["AGUARDANDO_ENTREGADOR", "ENTREGADOR_CHAMADO"]), "gray"],
    ["Em preparação", count(["RECEBIDO", "EM_PREPARO"]), "yellow"],
    ["Prontos (cozinha)", count(["PRONTO"]), ""],
  ];

  return (
    <section data-testid="fila-page">
      <div className="section-title">
        <div>
          <h2>Fila de entregadores</h2>
          <p>Chame o próximo entregador disponível para receber um pedido. Atualização automática a cada 4 s.</p>
        </div>
        {canCall && (
          <div className="title-actions">
            <button className="btn btn-primary" type="button" disabled={!waiting.length || !queue.length || start.isPending} onClick={() => start.mutate(waiting[0].id)} data-testid="call-next-button">
              📣 Chamar entregador
            </button>
          </div>
        )}
      </div>

      <div className="stats-grid wide">
        {stats.map(([l, v, c]) => (
          <div key={l} className={`stat-card ${c}`} data-testid={`stat-${l.toLowerCase().replace(/[^a-z]+/g, "-")}`}>
            <div className="stat-label">{l}</div>
            <div className="stat-value">{v}</div>
          </div>
        ))}
      </div>

      {(calls.data ?? []).map((c) => (
        <div key={c.id} className="banner warn" data-testid={`active-call-banner-${c.id}`}>
          🔔 Chamada ativa: <strong>{c.entregador_nome}</strong> → pedido #{c.pedido_numero} ({c.toques} toque(s), desde {hm(c.criada_em)})
          {canCall && (
            <button className="btn btn-warning btn-sm" type="button" onClick={() => setCall(c)} data-testid="active-call-open-button">
              Abrir chamada
            </button>
          )}
        </div>
      ))}

      <h3 className="subsection">🧾 Pedidos aguardando entregador</h3>
      <div className="queue-grid" data-testid="waiting-orders-list">
        {!waiting.length && <div className="card empty">🟢 Nenhum pedido aguardando na fila de expedição.</div>}
        {waiting.map((o, i) => (
          <article key={o.id} className="card queue-card" data-testid={`waiting-order-card-${o.numero}`}>
            <div className="queue-head">
              <span className="queue-position">{i + 1}</span>
              <span>Pedido #{o.numero}</span>
              <DemoTag show={o.is_demo} />
              <span style={{ marginLeft: "auto" }}>
                <Elapsed since={sinceStatus(o)} limitMin={settings?.limite_expedicao_min ?? 10} testid={`waiting-timer-${o.numero}`} />
              </span>
            </div>
            <div className="queue-meta">
              <strong>{o.cliente}</strong>
              <br />
              {o.endereco}
              <br />
              {money(o.valor)} · desde {hm(o.historico.find((h) => h.status === "AGUARDANDO_ENTREGADOR")?.em)}
            </div>
            <div className="card-actions">
              {canCall && (
                <button className="btn btn-primary btn-sm" type="button" disabled={start.isPending} onClick={() => start.mutate(o.id)} data-testid={`call-order-button-${o.numero}`}>
                  📣 Chamar próximo
                </button>
              )}
              <button className="btn btn-secondary btn-sm" type="button" onClick={() => setDetail(o.id)} data-testid={`order-view-button-${o.numero}`}>
                Ver
              </button>
            </div>
          </article>
        ))}
      </div>

      <h3 className="subsection">🏍️ Ordem da fila (ativos e disponíveis)</h3>
      <div className="queue-grid" data-testid="courier-queue-list">
        {!queue.length && <div className="card empty">Nenhum entregador disponível na fila.</div>}
        {queue.map((c) => (
          <article key={c.id} className="card queue-card" data-testid={`queue-courier-${c.posicao_fila}`}>
            <div className="queue-head">
              <span className="queue-position">{c.posicao_fila}</span>
              <span>🏍️ {c.nome}</span>
            </div>
            <div className="queue-meta">
              <span className="status available">DISPONÍVEL</span> · na fila desde {hm(c.fila_entrada_em)}
              <br />🪪 {c.placa || "sem placa"} · {c.entregas_realizadas} entrega(s)
            </div>
          </article>
        ))}
      </div>

      {!!busy.length && (
        <>
          <h3 className="subsection">⏳ Recebendo pedido / em entrega</h3>
          <div className="queue-grid">
            {busy.map((c) => {
              const [l, cls] = COURIER_LABEL[c.estado];
              const o = list.find((x) => x.id === c.pedido_atual_id);
              return (
                <article key={c.id} className="card queue-card" data-testid={`busy-courier-${c.id}`}>
                  <div className="queue-head">🏍️ {c.nome}</div>
                  <div className="queue-meta">
                    <span className={`status ${cls}`}>{l}</span>
                    {o && (
                      <>
                        <br />
                        🧾 Pedido #{o.numero} · <StatusPill status={o.status} />
                      </>
                    )}
                  </div>
                </article>
              );
            })}
          </div>
        </>
      )}

      <CallModal call={activeCall} onClose={() => setCall(null)} onCall={setCall} />
      <OrderDetailModal orderId={detail} onClose={() => setDetail(null)} />
    </section>
  );
}
