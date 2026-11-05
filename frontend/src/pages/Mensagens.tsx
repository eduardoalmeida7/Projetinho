import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { MessageRow } from "@/components/OrderDetailModal";
import { apiGet } from "@/lib/api";
import type { ChannelStatus, Message } from "@/lib/types";

export default function Mensagens() {
  const [status, setStatus] = useState("");
  const ch = useQuery({ queryKey: ["messages", "channels"], queryFn: () => apiGet<ChannelStatus>("/messages/channels") });
  const msgs = useQuery({ queryKey: ["messages", "all", status], queryFn: () => apiGet<Message[]>(`/messages${status ? `?status=${status}` : ""}`), refetchInterval: 8000 });

  return (
    <section data-testid="mensagens-page">
      <div className="section-title">
        <div>
          <h2>Mensagens ao cliente</h2>
          <p>Geradas automaticamente a cada etapa do pedido. Canal prioritário: WhatsApp.</p>
        </div>
      </div>
      {ch.data &&
        (ch.data.whatsapp_configurado ? (
          <div className="banner info" data-testid="whatsapp-status-banner">
            ✅ WhatsApp Business API configurada. "ENVIADO" só aparece quando a Meta confirma (ID wamid).
          </div>
        ) : (
          <div className="banner warn" data-testid="whatsapp-status-banner">
            ⚠️ WhatsApp Business API NÃO configurada — nenhuma mensagem é enviada automaticamente. As mensagens ficam PENDENTES; use "Abrir no WhatsApp" para enviar manualmente e depois marque como enviada. E-mail e SMS: não configurados.
          </div>
        ))}
      <div className="filters">
        <div className="form-group">
          <label htmlFor="m-status">Status</label>
          <select id="m-status" value={status} onChange={(e) => setStatus(e.target.value)} data-testid="messages-status-filter">
            <option value="">Todos</option>
            <option value="PENDENTE">Pendentes</option>
            <option value="FALHOU">Falharam</option>
            <option value="ENVIADO">Enviadas (API)</option>
            <option value="ENVIADO_MANUAL">Enviadas manualmente</option>
          </select>
        </div>
      </div>
      <div className="card system-card" data-testid="messages-list">
        {!msgs.data?.length ? <p className="muted">Nenhuma mensagem.</p> : msgs.data.map((m) => <MessageRow key={m.id} m={m} />)}
      </div>
    </section>
  );
}
