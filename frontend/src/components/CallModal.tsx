import { useEffect, useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { toast } from "sonner";
import Modal from "./Modal";
import { useRefreshOps } from "./common";
import { apiPost, errMsg } from "@/lib/api";
import { useSettings } from "@/lib/hooks";
import { isSoundOn, playBell } from "@/lib/sound";
import type { Call } from "@/lib/types";

// Central de chamada — preserva o fluxo original (campainha + contador de toques + confirmação).
export default function CallModal({ call, onClose, onCall }: { call: Call | null; onClose: () => void; onCall: (c: Call) => void }) {
  const refresh = useRefreshOps();
  const settings = useSettings().data;
  const max = settings?.toques_chamada ?? 3;
  const [closed, setClosed] = useState<Call | null>(null);

  useEffect(() => setClosed(null), [call?.id]);

  // repetição automática do alerta (somente som local) enquanto a chamada estiver ativa
  useEffect(() => {
    if (!call || closed || !settings?.repetir_segundos) return;
    const t = setInterval(() => playBell(settings), settings.repetir_segundos * 1000);
    return () => clearInterval(t);
  }, [call, closed, settings]);

  const act = useMutation({
    mutationFn: (a: "ring" | "confirm" | "sem-resposta" | "recusar") => apiPost<Call>(`/calls/${call!.id}/${a}`),
    onSuccess: (c, a) => {
      refresh();
      if (a === "ring") {
        playBell(settings);
        onCall(c);
        toast(`Campainha ${c.toques} de ${max} acionada.`);
      } else if (a === "confirm") {
        toast.success(`${c.entregador_nome} confirmou o recebimento do pedido #${c.pedido_numero}.`);
        onClose();
      } else {
        setClosed(c);
        toast.warning(`${c.entregador_nome}: ${a === "recusar" ? "recusou" : "não respondeu"}. Voltou ao final da fila.`);
      }
    },
    onError: (e) => {
      toast.error(errMsg(e));
      refresh();
    },
  });
  const next = useMutation({
    mutationFn: () => apiPost<Call>("/calls", { pedido_id: closed!.pedido_id }),
    onSuccess: (c) => {
      playBell(settings);
      refresh();
      onCall(c);
      toast(`Chamando ${c.entregador_nome}…`);
    },
    onError: (e) => toast.error(errMsg(e)),
  });

  if (!call) return null;
  const mustRing = settings?.exigir_todas_chamadas && call.toques < max;
  return (
    <Modal open onClose={onClose} title="Entregador chamado" alert testid="call-modal">
      {!isSoundOn() && <div className="banner warn" data-testid="call-sound-off-warning">🔇 Som desativado — ative no botão 🔊 do topo para ouvir a campainha.</div>}
      <div className={`alert-icon ${closed ? "" : "ringing"}`}>🔔</div>
      {closed ? (
        <>
          <div className="alert-message" data-testid="call-closed-message">
            <strong>{closed.entregador_nome}</strong> {closed.status === "RECUSADA" ? "recusou" : "não respondeu"} ao pedido <strong>#{closed.pedido_numero}</strong>. O registro foi salvo e ele voltou ao final da fila.
          </div>
          <div className="alert-actions" style={{ marginTop: 16 }}>
            <button className="btn btn-primary" type="button" onClick={() => next.mutate()} disabled={next.isPending} data-testid="call-next-courier-button">
              📣 Chamar o próximo da fila
            </button>
            <button className="btn btn-secondary" type="button" onClick={onClose} data-testid="call-close-button">
              Fechar
            </button>
          </div>
        </>
      ) : (
        <>
          <div className="alert-message" data-testid="call-message">
            <strong>{call.entregador_nome}</strong> foi chamado para o pedido <strong>#{call.pedido_numero}</strong>.
          </div>
          <div className="call-counter" data-testid="call-counter">
            Chamadas: {call.toques} de {max}
          </div>
          <div className="call-dots" aria-hidden="true">
            {Array.from({ length: max }, (_, i) => (
              <span key={i} className={`call-dot ${i < call.toques ? "called" : ""}`} />
            ))}
          </div>
          <div className="alert-actions">
            <button className="btn btn-warning" type="button" disabled={call.toques >= max || act.isPending} onClick={() => act.mutate("ring")} data-testid="call-ring-button">
              🔔 {call.toques >= max ? `${max} chamadas realizadas` : `Chamar ${call.toques + 1}ª vez`}
            </button>
            <button className="btn btn-success" type="button" disabled={!!mustRing || act.isPending} onClick={() => act.mutate("confirm")} data-testid="call-confirm-button">
              ✓ {mustRing ? `Confirmar após ${max} chamadas` : "Confirmar recebimento"}
            </button>
            <button className="btn btn-secondary" type="button" disabled={act.isPending} onClick={() => act.mutate("sem-resposta")} data-testid="call-no-answer-button">
              Sem resposta
            </button>
            <button className="btn btn-danger" type="button" disabled={act.isPending} onClick={() => act.mutate("recusar")} data-testid="call-refuse-button">
              Recusou
            </button>
          </div>
        </>
      )}
    </Modal>
  );
}
