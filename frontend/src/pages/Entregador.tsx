import { useEffect, useRef, useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { toast } from "sonner";
import { StatusPill, useRefreshOps } from "@/components/common";
import { apiGet, apiPost, errMsg } from "@/lib/api";
import { COURIER_LABEL, dt, money } from "@/lib/format";
import { useSettings } from "@/lib/hooks";
import { isSoundOn, playBell, setSound } from "@/lib/sound";
import type { Call, DriverView, LocationOut, Order } from "@/lib/types";

export default function Entregador() {
  const refresh = useRefreshOps();
  const settings = useSettings().data;
  const me = useQuery({ queryKey: ["driver"], queryFn: () => apiGet<DriverView>("/driver/me"), refetchInterval: 3000 });
  const [sharing, setSharing] = useState(false);
  const [gpsMsg, setGpsMsg] = useState("");
  const lastSent = useRef(0);
  const rangFor = useRef<string | null>(null);
  const v = me.data;
  const call = v?.chamada;
  const order = v?.pedido;
  const onRoute = order && (order.status === "SAIU_PARA_ENTREGA" || order.status === "EM_ROTA");

  // toca a campainha no celular do entregador quando chega uma chamada nova ou um novo toque
  useEffect(() => {
    if (!call) return;
    const key = `${call.id}:${call.toques}`;
    if (rangFor.current !== key) {
      rangFor.current = key;
      playBell(settings);
    }
  }, [call, settings]);

  // compartilhamento de localização REAL (navegador do celular, com permissão do usuário)
  useEffect(() => {
    if (!sharing || !onRoute || !order) return;
    if (!("geolocation" in navigator)) {
      setGpsMsg("Este dispositivo não oferece geolocalização.");
      setSharing(false);
      return;
    }
    const interval = (settings?.gps_intervalo_s ?? 15) * 1000;
    const id = navigator.geolocation.watchPosition(
      (pos) => {
        if (Date.now() - lastSent.current < interval) return;
        lastSent.current = Date.now();
        apiPost<LocationOut>("/tracking/location", { pedido_id: order.id, lat: pos.coords.latitude, lng: pos.coords.longitude, precisao: pos.coords.accuracy })
          .then((l) => setGpsMsg(`Localização enviada às ${new Date(l.em).toLocaleTimeString("pt-BR")} (precisão ~${Math.round(pos.coords.accuracy)} m).`))
          .catch((e) => setGpsMsg(`Falha ao enviar: ${errMsg(e)}`));
      },
      (err) => {
        setGpsMsg(err.code === err.PERMISSION_DENIED ? "Permissão de localização negada. Libere nas configurações do navegador." : "Localização indisponível no momento.");
        if (err.code === err.PERMISSION_DENIED) setSharing(false);
      },
      { enableHighAccuracy: true, maximumAge: 5000, timeout: 20000 },
    );
    return () => navigator.geolocation.clearWatch(id);
  }, [sharing, onRoute, order, settings]);

  useEffect(() => {
    if (!onRoute) setSharing(false);
  }, [onRoute]);

  const callAct = useMutation({
    mutationFn: (a: "confirm" | "recusar") => apiPost<Call>(`/calls/${call!.id}/${a}`),
    onSuccess: (_c, a) => {
      toast[a === "confirm" ? "success" : "warning"](a === "confirm" ? "Recebimento confirmado." : "Chamada recusada. Você voltou ao final da fila.");
      refresh();
    },
    onError: (e) => toast.error(errMsg(e)),
  });
  const deliver = useMutation({
    mutationFn: () => apiPost<Order>(`/orders/${order!.id}/deliver`),
    onSuccess: () => {
      toast.success("Entrega finalizada! Você voltou para o final da fila.");
      setSharing(false);
      refresh();
    },
    onError: (e) => toast.error(errMsg(e)),
  });

  if (me.isError) return <div className="banner error">{errMsg(me.error)}</div>;
  if (!v) return <div className="card empty">Carregando…</div>;
  if (!v.entregador) return <div className="banner warn">Seu usuário não está vinculado a um cadastro de motoqueiro. Procure o administrador.</div>;
  const [label, cls] = COURIER_LABEL[v.entregador.estado];
  const maps = order ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(order.endereco)}` : "";

  return (
    <section data-testid="entregador-page" style={{ maxWidth: 640, margin: "0 auto" }}>
      {!isSoundOn() && (
        <div className="banner warn">
          🔇 Ative o som para ouvir as chamadas.
          <button className="btn btn-warning btn-sm" type="button" onClick={() => setSound(true)} data-testid="driver-enable-sound-button">
            🔊 Ativar som
          </button>
        </div>
      )}
      <div className="card system-card">
        <div className="queue-head">
          {v.entregador.posicao_fila && <span className="queue-position" data-testid="driver-queue-position">{v.entregador.posicao_fila}</span>}🏍️ {v.entregador.nome}
        </div>
        <p className="driver-big">
          <span className={`status ${cls}`} data-testid="driver-state">{label}</span>{" "}
          {v.entregador.posicao_fila ? `Você é o ${v.entregador.posicao_fila}º da fila.` : !v.entregador.ativo ? "Cadastro inativo." : ""}
        </p>
      </div>

      {call && (
        <div className="card system-card call-alert" style={{ marginTop: 12 }} data-testid="driver-call-alert">
          <div className="alert-icon ringing">🔔</div>
          <p className="alert-message">
            Você foi chamado para o pedido <strong>#{call.pedido_numero}</strong> ({call.toques}ª chamada). Vá até o balcão.
          </p>
          <div className="driver-actions">
            <button className="btn btn-success" type="button" disabled={callAct.isPending} onClick={() => callAct.mutate("confirm")} data-testid="driver-confirm-call-button">
              ✓ Confirmar recebimento
            </button>
            <button className="btn btn-secondary" type="button" disabled={callAct.isPending} onClick={() => callAct.mutate("recusar")} data-testid="driver-refuse-call-button">
              Recusar
            </button>
          </div>
        </div>
      )}

      {order && !call && (
        <div className="card system-card" style={{ marginTop: 12 }} data-testid="driver-order-card">
          <h3>
            Pedido #{order.numero} <StatusPill status={order.status} testid="driver-order-status" />
          </h3>
          <dl className="kv">
            <dt>Cliente</dt>
            <dd>{order.cliente}</dd>
            <dt>Telefone</dt>
            <dd>{order.telefone}</dd>
            <dt>Endereço</dt>
            <dd>{[order.endereco, order.complemento].filter(Boolean).join(", ")}</dd>
            <dt>Referência</dt>
            <dd>{order.referencia || "—"}</dd>
            <dt>Valor</dt>
            <dd>{money(order.valor)}</dd>
            <dt>Obs.</dt>
            <dd>{order.observacao || "—"}</dd>
          </dl>
          {order.status === "ENTREGADOR_ASSOCIADO" && <div className="banner info" style={{ marginTop: 12 }}>Aguarde a expedição registrar a saída e entregar a nota fiscal.</div>}
          {onRoute && (
            <div className="driver-actions">
              <a className="btn btn-secondary" href={maps} target="_blank" rel="noreferrer" style={{ textDecoration: "none" }} data-testid="driver-navigate-link">
                🗺️ Abrir rota no mapa
              </a>
              <button className={`btn ${sharing ? "btn-warning" : "btn-primary"}`} type="button" onClick={() => setSharing(!sharing)} data-testid="driver-share-location-button">
                {sharing ? "⏸ Parar de compartilhar localização" : "📍 Compartilhar minha localização"}
              </button>
              {gpsMsg && <p className="muted" data-testid="driver-gps-message">{gpsMsg}</p>}
              {v.ultima_localizacao && (
                <p className="muted">
                  Última posição registrada: {dt(v.ultima_localizacao.em)} {v.ultima_localizacao.origem === "SIMULADO" && <span className="status sim">SIMULAÇÃO</span>}
                </p>
              )}
              <button className="btn btn-success" type="button" disabled={deliver.isPending} onClick={() => deliver.mutate()} data-testid="driver-deliver-button">
                ✓ Finalizar entrega
              </button>
            </div>
          )}
        </div>
      )}
      {!order && !call && <div className="card empty" style={{ marginTop: 12 }}>Nenhum pedido no momento. Aguarde ser chamado.</div>}
    </section>
  );
}
