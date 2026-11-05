import { useEffect, useRef } from "react";
import { Navigate } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { Header } from "@/components/Shell";
import Elapsed, { sinceStatus } from "@/components/Elapsed";
import { apiGet } from "@/lib/api";
import { can } from "@/lib/format";
import { useMe, useSettings } from "@/lib/hooks";
import { isSoundOn, playBell, setSound } from "@/lib/sound";
import type { Call, Courier, Order } from "@/lib/types";

// Painel para TV da loja: fila de entregadores, quem foi chamado e pedidos em andamento.
export default function PainelTV() {
  const me = useMe();
  const ok = !!me.data && can(me.data.role, "operador", "expedicao");
  const settings = useSettings(ok).data;
  const couriers = useQuery({ queryKey: ["couriers"], queryFn: () => apiGet<Courier[]>("/couriers"), refetchInterval: 3000, enabled: ok });
  const calls = useQuery({ queryKey: ["calls", "ativas"], queryFn: () => apiGet<Call[]>("/calls?ativas=true"), refetchInterval: 3000, enabled: ok });
  const orders = useQuery({ queryKey: ["orders", "abertos"], queryFn: () => apiGet<Order[]>("/orders?abertos=true"), refetchInterval: 3000, enabled: ok });
  const rung = useRef<string>("");

  const active = calls.data ?? [];
  // toca a campainha na TV quando aparece uma chamada nova ou um novo toque
  useEffect(() => {
    const key = active.map((c) => `${c.id}:${c.toques}`).join("|");
    if (key && key !== rung.current) playBell(settings);
    rung.current = key;
  }, [active, settings]);

  if (me.isError) return <Navigate to="/login" replace />;
  if (me.data && !ok) return <Navigate to="/" replace />;

  const queue = (couriers.data ?? []).filter((c) => c.posicao_fila).sort((a, b) => (a.posicao_fila ?? 0) - (b.posicao_fila ?? 0));
  const list = orders.data ?? [];
  const waiting = list.filter((o) => ["AGUARDANDO_ENTREGADOR", "ENTREGADOR_CHAMADO", "ENTREGADOR_ASSOCIADO"].includes(o.status)).sort((a, b) => a.recebido_em.localeCompare(b.recebido_em));
  const onRoute = list.filter((o) => o.status === "SAIU_PARA_ENTREGA" || o.status === "EM_ROTA");
  const limit = settings?.limite_expedicao_min ?? 10;
  const offline = couriers.isError || orders.isError;

  return (
    <div className="tv" data-testid="painel-tv-page">
      <Header>
        <button
          className={`icon-btn ${isSoundOn() ? "" : "off"}`}
          type="button"
          aria-label="Ativar som"
          onClick={() => setSound(!isSoundOn())}
          data-testid="tv-sound-button"
        >
          {isSoundOn() ? "🔊" : "🔇"}
        </button>
        <button className="icon-btn" type="button" title="Tela cheia" onClick={() => void document.documentElement.requestFullscreen?.()} data-testid="tv-fullscreen-button">
          ⛶
        </button>
        <a className="icon-btn" href="/" title="Voltar" style={{ display: "inline-flex", alignItems: "center", justifyContent: "center", textDecoration: "none" }} data-testid="tv-back-link">
          ←
        </a>
      </Header>
      <main>
        {offline && <div className="banner error" data-testid="tv-offline-banner">⚠️ Sem conexão com o servidor — reconectando…</div>}
        {active.map((c) => (
          <div key={c.id} className="tv-call" data-testid={`tv-call-${c.id}`}>
            🔔 {c.entregador_nome.toUpperCase()} — retirar pedido #{c.pedido_numero}
          </div>
        ))}
        <div className="tv-grid">
          <div className="tv-col" data-testid="tv-queue">
            <h3>🏍️ Próximos da fila</h3>
            {!queue.length && <div className="tv-empty">Nenhum entregador disponível</div>}
            {queue.slice(0, 8).map((c) => (
              <div key={c.id} className="tv-row">
                <span className="queue-position">{c.posicao_fila}</span>
                <span>
                  {c.nome}
                  <small>{c.placa || "sem placa"}</small>
                </span>
              </div>
            ))}
          </div>
          <div className="tv-col yellow" data-testid="tv-waiting">
            <h3>📦 Aguardando saída</h3>
            {!waiting.length && <div className="tv-empty">Nenhum pedido aguardando</div>}
            {waiting.map((o) => (
              <div key={o.id} className="tv-row" style={{ justifyContent: "space-between" }}>
                <span>
                  #{o.numero}
                  <small>{o.entregador_nome ? `com ${o.entregador_nome}` : o.status === "ENTREGADOR_CHAMADO" ? "chamando entregador…" : "sem entregador"}</small>
                </span>
                <Elapsed since={sinceStatus(o)} limitMin={limit} big testid={`tv-timer-${o.numero}`} />
              </div>
            ))}
          </div>
          <div className="tv-col red" data-testid="tv-onroute">
            <h3>🛵 Em entrega</h3>
            {!onRoute.length && <div className="tv-empty">Nenhuma entrega em andamento</div>}
            {onRoute.map((o) => (
              <div key={o.id} className="tv-row" style={{ justifyContent: "space-between" }}>
                <span>
                  #{o.numero}
                  <small>{o.entregador_nome}</small>
                </span>
                <Elapsed since={sinceStatus(o)} limitMin={40} big />
              </div>
            ))}
          </div>
        </div>
      </main>
    </div>
  );
}
