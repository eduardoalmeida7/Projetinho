import { useParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { Header } from "@/components/Shell";
import MapView from "@/components/MapView";
import { StatusPill } from "@/components/common";
import { ApiError, apiGet } from "@/lib/api";
import { STATUS_LABEL, dt } from "@/lib/format";
import type { OrderStatus, PublicTracking } from "@/lib/types";

const STEPS: OrderStatus[] = ["RECEBIDO", "EM_PREPARO", "PRONTO", "SAIU_PARA_ENTREGA", "EM_ROTA", "ENTREGUE"];

export default function Rastreio() {
  const { token = "" } = useParams();
  const q = useQuery({
    queryKey: ["tracking", token],
    queryFn: () => apiGet<PublicTracking>(`/tracking/public/${token}`),
    refetchInterval: 5000,
    retry: (n, e) => !(e instanceof ApiError && e.status === 404) && n < 2,
  });
  const t = q.data;
  const reached = (s: OrderStatus) => t?.historico.find((h) => h.status === s);

  return (
    <>
      <Header />
      <main style={{ maxWidth: 820 }}>
        {q.isError && q.error instanceof ApiError && q.error.status === 404 ? (
          <div className="card empty" data-testid="tracking-invalid">Link de rastreamento inválido.</div>
        ) : !t ? (
          <div className="card empty">{q.isError ? "Sem conexão. Tentando novamente…" : "Carregando…"}</div>
        ) : (
          <section data-testid="tracking-page">
            <div className="section-title">
              <div>
                <h2>Olá, {t.cliente}! Pedido #{t.numero}</h2>
                <p>Endereço de entrega: {t.endereco}</p>
              </div>
              <StatusPill status={t.status} testid="tracking-status" />
            </div>
            {t.localizacao?.origem === "SIMULADO" && (
              <div className="banner warn" data-testid="tracking-simulation-banner">
                🧪 MODO SIMULAÇÃO — a posição exibida é fictícia, gerada para teste. Não é a localização real do entregador.
              </div>
            )}
            {t.desatualizada && <div className="banner error" data-testid="tracking-stale-banner">⚠️ Localização desatualizada — o entregador não enviou posição recentemente.</div>}
            {!t.ativo && (
              <div className="banner info" data-testid="tracking-ended-banner">
                {t.status === "ENTREGUE" ? "✅ Pedido entregue. O rastreamento foi encerrado." : t.status === "CANCELADO" ? "Pedido cancelado. Rastreamento encerrado." : "Rastreamento encerrado."}
              </div>
            )}
            {t.ativo && (
              <div className="card system-card" style={{ marginBottom: 14 }}>
                <p style={{ marginTop: 0 }}>
                  🏍️ Entregador: <strong>{t.entregador ?? "—"}</strong> {t.placa && <>· placa {t.placa}</>}
                  <br />
                  <small className="muted" data-testid="tracking-last-update">
                    {t.localizacao ? `Última atualização: ${dt(t.localizacao.em)}` : "Aguardando a primeira localização do entregador."}
                  </small>
                </p>
                <MapView loc={t.localizacao} testid="tracking-map" />
              </div>
            )}
            <div className="card system-card">
              <h3>Andamento</h3>
              <ul className="timeline" data-testid="tracking-timeline">
                {STEPS.map((s) => {
                  const h = reached(s);
                  const current = t.status === s;
                  return (
                    <li key={s} className={current && s !== "ENTREGUE" ? "current" : h ? "" : "pending"}>
                      <strong>{STATUS_LABEL[s]}</strong> {h && <span className="muted">— {dt(h.em)}</span>}
                    </li>
                  );
                })}
              </ul>
            </div>
          </section>
        )}
      </main>
    </>
  );
}
