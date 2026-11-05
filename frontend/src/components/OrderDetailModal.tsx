import { useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { toast } from "sonner";
import Modal from "./Modal";
import { DemoTag, StatusPill, useRefreshOps, useUser } from "./common";
import { validateFile } from "./OrderFormModal";
import { apiGet, apiPost, apiUpload, errMsg } from "@/lib/api";
import { STATUS_LABEL, can, dt, money, waLink } from "@/lib/format";
import type { AuditEntry, FileMeta, Message, Order } from "@/lib/types";

const MSG_LABEL: Record<Message["status"], [string, string]> = {
  PENDENTE: ["PENDENTE · não enviado", "pending"],
  FALHOU: ["FALHOU", "delivery"],
  ENVIADO: ["ENVIADO (WhatsApp API)", "done"],
  ENVIADO_MANUAL: ["ENVIADO MANUALMENTE", "receiving"],
};

export function MessageRow({ m }: { m: Message }) {
  const refresh = useRefreshOps();
  const act = useMutation({
    mutationFn: (a: "retry" | "manual") => apiPost<Message>(`/messages/${m.id}/${a}`),
    onSuccess: (r) => {
      toast[r.status === "ENVIADO" || r.status === "ENVIADO_MANUAL" ? "success" : "warning"](`Mensagem: ${MSG_LABEL[r.status][0]}`);
      refresh();
    },
    onError: (e) => toast.error(errMsg(e)),
  });
  const [label, cls] = MSG_LABEL[m.status];
  return (
    <div className="doc-row" data-testid={`message-row-${m.id}`}>
      <div style={{ flex: "1 1 260px" }}>
        <strong>#{m.pedido_numero} · {m.tipo}</strong> <span className={`status ${cls}`} data-testid="message-status">{label}</span>
        <div className="msg-text">{m.texto}</div>
        <small className="muted">
          {dt(m.criado_em)} · para {m.para || "sem telefone"} {m.erro ? `· ${m.erro}` : ""}
        </small>
      </div>
      {(m.status === "PENDENTE" || m.status === "FALHOU") && (
        <div className="actions-cell">
          {m.para && (
            <a className="btn btn-success btn-sm" href={waLink(m.para, m.texto)} target="_blank" rel="noreferrer" style={{ textDecoration: "none" }} data-testid="message-open-whatsapp-link">
              Abrir no WhatsApp
            </a>
          )}
          <button className="btn btn-secondary btn-sm" type="button" onClick={() => act.mutate("manual")} disabled={act.isPending} data-testid="message-mark-manual-button">
            Marcar enviada manualmente
          </button>
          <button className="btn btn-secondary btn-sm" type="button" onClick={() => act.mutate("retry")} disabled={act.isPending} data-testid="message-retry-button">
            Tentar via API
          </button>
        </div>
      )}
    </div>
  );
}

function DocRow({ label, doc, testid }: { label: string; doc: FileMeta | null; testid: string }) {
  return (
    <div className="doc-row" data-testid={testid}>
      <div>
        <strong>{label}</strong>
        <br />
        <small className="muted">{doc ? `${doc.nome} · ${(doc.tamanho / 1024).toFixed(0)} KB · ${dt(doc.enviado_em)} por ${doc.enviado_por}` : "Não anexado"}</small>
      </div>
      {doc && (
        <div className="actions-cell">
          <a className="btn btn-secondary btn-sm" href={`/api/files/${doc.file_id}`} target="_blank" rel="noreferrer" style={{ textDecoration: "none" }} data-testid={`${testid}-view-link`}>
            📎 Ver
          </a>
          <a className="btn btn-secondary btn-sm" href={`/api/files/${doc.file_id}?download=true`} style={{ textDecoration: "none" }} data-testid={`${testid}-download-link`}>
            ⬇ Baixar
          </a>
        </div>
      )}
    </div>
  );
}

export function UploadButton({ orderId, kind, label, testid }: { orderId: string; kind: "pedido" | "nota" | "outro"; label: string; testid: string }) {
  const refresh = useRefreshOps();
  const up = useMutation({
    mutationFn: (f: File) => apiUpload<Order>(`/orders/${orderId}/files/${kind}`, f),
    onSuccess: () => {
      toast.success("Documento anexado.");
      refresh();
    },
    onError: (e) => toast.error(errMsg(e)),
  });
  return (
    <label className="btn btn-secondary btn-sm" style={{ margin: 0 }} data-testid={testid}>
      {up.isPending ? "Enviando…" : label}
      <input
        type="file"
        hidden
        accept="image/png,image/jpeg,image/webp,application/pdf"
        data-testid={`${testid}-input`}
        onChange={(e) => {
          const f = e.target.files?.[0];
          const err = validateFile(f);
          if (err) toast.error(err);
          else if (f) up.mutate(f);
          e.target.value = "";
        }}
      />
    </label>
  );
}

export default function OrderDetailModal({ orderId, onClose }: { orderId: string | null; onClose: () => void }) {
  const user = useUser();
  const refresh = useRefreshOps();
  const [motivo, setMotivo] = useState("");
  const [cancelOpen, setCancelOpen] = useState(false);
  const order = useQuery({ queryKey: ["order", orderId], queryFn: () => apiGet<Order>(`/orders/${orderId}`), enabled: !!orderId, refetchInterval: 5000 });
  const msgs = useQuery({ queryKey: ["messages", orderId], queryFn: () => apiGet<Message[]>(`/messages?pedido_id=${orderId}`), enabled: !!orderId && can(user.role, "operador", "expedicao") });
  const audit = useQuery({ queryKey: ["audit", orderId], queryFn: () => apiGet<AuditEntry[]>(`/audit?entidade_id=${orderId}`), enabled: !!orderId && can(user.role, "operador", "expedicao") });
  const cancel = useMutation({
    mutationFn: () => apiPost<Order>(`/orders/${orderId}/cancel`, { motivo }),
    onSuccess: (o) => {
      toast.success(`Pedido #${o.numero} cancelado.`);
      setCancelOpen(false);
      setMotivo("");
      refresh();
    },
    onError: (e) => toast.error(errMsg(e)),
  });
  const o = order.data;
  const open = !!orderId;
  const finished = o && (o.status === "ENTREGUE" || o.status === "CANCELADO");
  const trackUrl = o?.tracking_token ? `${window.location.origin}/rastreio/${o.tracking_token}` : null;

  return (
    <Modal open={open} onClose={onClose} title={o ? `Pedido #${o.numero}` : "Pedido"} large testid="order-detail-modal">
      {!o ? (
        <div className="empty">{order.isError ? errMsg(order.error) : "Carregando…"}</div>
      ) : (
        <>
          <p>
            <StatusPill status={o.status} testid="order-detail-status" /> <DemoTag show={o.is_demo} />
          </p>
          <dl className="kv">
            <dt>Cliente</dt>
            <dd data-testid="order-detail-cliente">{o.cliente}</dd>
            <dt>Telefone</dt>
            <dd>{o.telefone || "—"}</dd>
            <dt>Endereço</dt>
            <dd>{[o.endereco, o.complemento].filter(Boolean).join(", ")}</dd>
            <dt>Referência</dt>
            <dd>{o.referencia || "—"}</dd>
            <dt>Valor</dt>
            <dd>{money(o.valor)}</dd>
            <dt>Recebido em</dt>
            <dd>{dt(o.recebido_em)}</dd>
            <dt>Entregador</dt>
            <dd>{o.entregador_nome || "—"}</dd>
            <dt>Observações</dt>
            <dd>{o.observacao || "—"}</dd>
            {o.cancelado_motivo && (
              <>
                <dt>Motivo cancel.</dt>
                <dd data-testid="order-detail-cancel-reason">{o.cancelado_motivo}</dd>
              </>
            )}
            {trackUrl && (
              <>
                <dt>Rastreamento</dt>
                <dd>
                  <a className="file-link" href={trackUrl} target="_blank" rel="noreferrer" data-testid="order-detail-tracking-link">
                    {o.tracking_ativo ? "Abrir link do cliente" : "Link encerrado"}
                  </a>
                </dd>
              </>
            )}
          </dl>

          <h4 className="subsection">📎 Documentos</h4>
          <DocRow label="Pedido original" doc={o.doc_pedido} testid="doc-pedido" />
          <DocRow label="Nota fiscal / comprovante de saída" doc={o.doc_nota} testid="doc-nota" />
          {o.outros_docs.map((d, i) => (
            <DocRow key={d.file_id} label={`Outro documento ${i + 1}`} doc={d} testid={`doc-outro-${i}`} />
          ))}
          {o.status !== "CANCELADO" && (
            <div className="actions-cell" style={{ marginTop: 8 }}>
              {can(user.role, "operador") && <UploadButton orderId={o.id} kind="pedido" label={o.doc_pedido ? "Substituir pedido" : "Anexar pedido"} testid="upload-pedido-button" />}
              {can(user.role, "operador", "expedicao") && <UploadButton orderId={o.id} kind="nota" label={o.doc_nota ? "Substituir nota" : "Anexar nota fiscal"} testid="upload-nota-button" />}
              {can(user.role, "operador", "expedicao") && <UploadButton orderId={o.id} kind="outro" label="Outro documento" testid="upload-outro-button" />}
            </div>
          )}

          <h4 className="subsection">🕘 Linha do tempo</h4>
          <ul className="timeline" data-testid="order-timeline">
            {o.historico.map((h, i) => (
              <li key={i} className={i === o.historico.length - 1 && !finished ? "current" : ""}>
                <strong>{STATUS_LABEL[h.status]}</strong> — {dt(h.em)} <span className="muted">por {h.por}</span>
              </li>
            ))}
          </ul>

          {msgs.data && (
            <>
              <h4 className="subsection">💬 Mensagens ao cliente</h4>
              {msgs.data.length ? msgs.data.map((m) => <MessageRow key={m.id} m={m} />) : <p className="muted">Nenhuma mensagem.</p>}
            </>
          )}
          {audit.data && (
            <>
              <h4 className="subsection">🔒 Auditoria</h4>
              <ul className="timeline">
                {audit.data.map((a) => (
                  <li key={a.id} className="pending">
                    <strong>{a.acao}</strong> — {dt(a.em)} · {a.usuario_nome} ({a.usuario_role})<br />
                    <small className="muted">{a.detalhes}</small>
                  </li>
                ))}
              </ul>
            </>
          )}

          {can(user.role, "operador") && !finished && (
            <div style={{ marginTop: 16 }}>
              {!cancelOpen ? (
                <button className="btn btn-danger" type="button" onClick={() => setCancelOpen(true)} data-testid="order-cancel-open-button">
                  Cancelar pedido
                </button>
              ) : (
                <div className="card system-card">
                  <label htmlFor="cancel-motivo">Motivo do cancelamento *</label>
                  <textarea id="cancel-motivo" value={motivo} onChange={(e) => setMotivo(e.target.value)} maxLength={300} data-testid="order-cancel-reason-input" />
                  <div className="system-actions" style={{ marginTop: 8 }}>
                    <button className="btn btn-secondary" type="button" onClick={() => setCancelOpen(false)} data-testid="order-cancel-abort-button">
                      Voltar
                    </button>
                    <button className="btn btn-danger" type="button" disabled={motivo.trim().length < 3 || cancel.isPending} onClick={() => cancel.mutate()} data-testid="order-cancel-confirm-button">
                      Confirmar cancelamento
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}
        </>
      )}
    </Modal>
  );
}
