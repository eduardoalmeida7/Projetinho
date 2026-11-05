import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { toast } from "sonner";
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { apiDownload, apiGet, errMsg } from "@/lib/api";
import { ALL_STATUS, STATUS_LABEL, mins, money } from "@/lib/format";
import type { Courier, Summary } from "@/lib/types";

const PERIODS: [string, string][] = [
  ["hoje", "Hoje"],
  ["ontem", "Ontem"],
  ["7d", "Últimos 7 dias"],
  ["30d", "Últimos 30 dias"],
  ["custom", "Período personalizado"],
];
const TYPES: [string, string][] = [
  ["pedidos", "Pedidos"],
  ["entregas", "Entregas"],
  ["entregadores", "Entregadores / produtividade"],
  ["cancelamentos", "Cancelamentos"],
  ["faturamento", "Faturamento"],
  ["tempos", "Tempos médios"],
];

export default function Relatorios() {
  const [periodo, setPeriodo] = useState("hoje");
  const [inicio, setInicio] = useState("");
  const [fim, setFim] = useState("");
  const [entregador, setEntregador] = useState("");
  const [status, setStatus] = useState("");
  const [tipo, setTipo] = useState("pedidos");
  const [busy, setBusy] = useState(false);
  const p = new URLSearchParams({ periodo });
  if (periodo === "custom") {
    p.set("inicio", inicio);
    p.set("fim", fim);
  }
  if (entregador) p.set("entregador_id", entregador);
  if (status) p.set("status", status);
  const ready = periodo !== "custom" || (inicio && fim);
  const sum = useQuery({ queryKey: ["summary", p.toString()], queryFn: () => apiGet<Summary>(`/reports/summary?${p}`), enabled: !!ready, refetchInterval: 15000 });
  const couriers = useQuery({ queryKey: ["couriers"], queryFn: () => apiGet<Courier[]>("/couriers") });
  const s = sum.data;

  const exportar = async (formato: "csv" | "pdf") => {
    setBusy(true);
    try {
      await apiDownload(`/reports/export?tipo=${tipo}&formato=${formato}&${p}`, `puxafila-${tipo}.${formato}`);
      toast.success(`Relatório ${formato.toUpperCase()} gerado.`);
    } catch (e) {
      toast.error(errMsg(e));
    } finally {
      setBusy(false);
    }
  };

  const cards: [string, string, string][] = s
    ? [
        ["Pedidos recebidos", String(s.recebidos), ""],
        ["Em preparação", String(s.em_preparo), "yellow"],
        ["Prontos", String(s.prontos), ""],
        ["Aguardando entregador", String(s.aguardando_entregador), "gray"],
        ["Entregas em andamento", String(s.em_andamento), "red"],
        ["Entregas concluídas", String(s.concluidas), ""],
        ["Cancelados", String(s.cancelados), "red"],
        ["Faturamento", money(s.faturamento), ""],
        ["Ticket médio", money(s.ticket_medio), "yellow"],
        ["Tempo médio preparo", mins(s.tempo_medio_preparo_min), "yellow"],
        ["Tempo médio na fila", mins(s.tempo_medio_fila_min), "gray"],
        ["Tempo médio entrega", mins(s.tempo_medio_entrega_min), "red"],
        ["Entregadores disponíveis", String(s.entregadores_disponiveis), ""],
        ["Recebendo pedido", String(s.entregadores_recebendo), "yellow"],
        ["Em entrega agora", String(s.entregadores_em_entrega), "red"],
      ]
    : [];

  return (
    <section data-testid="relatorios-page">
      <div className="section-title">
        <div>
          <h2>Relatórios e indicadores</h2>
          <p>Calculados a partir dos dados reais registrados no sistema (pedidos DEMO entram se estiverem carregados).</p>
        </div>
      </div>
      <div className="filters">
        <div className="form-group">
          <label htmlFor="r-periodo">Período</label>
          <select id="r-periodo" value={periodo} onChange={(e) => setPeriodo(e.target.value)} data-testid="report-period-select">
            {PERIODS.map(([v, l]) => (
              <option key={v} value={v}>
                {l}
              </option>
            ))}
          </select>
        </div>
        {periodo === "custom" && (
          <>
            <div className="form-group">
              <label htmlFor="r-inicio">Início</label>
              <input id="r-inicio" type="date" value={inicio} onChange={(e) => setInicio(e.target.value)} data-testid="report-start-input" />
            </div>
            <div className="form-group">
              <label htmlFor="r-fim">Fim</label>
              <input id="r-fim" type="date" value={fim} onChange={(e) => setFim(e.target.value)} data-testid="report-end-input" />
            </div>
          </>
        )}
        <div className="form-group">
          <label htmlFor="r-entregador">Entregador</label>
          <select id="r-entregador" value={entregador} onChange={(e) => setEntregador(e.target.value)} data-testid="report-courier-select">
            <option value="">Todos</option>
            {couriers.data?.map((c) => (
              <option key={c.id} value={c.id}>
                {c.nome}
              </option>
            ))}
          </select>
        </div>
        <div className="form-group">
          <label htmlFor="r-status">Status</label>
          <select id="r-status" value={status} onChange={(e) => setStatus(e.target.value)} data-testid="report-status-select">
            <option value="">Todos</option>
            {ALL_STATUS.map((x) => (
              <option key={x} value={x}>
                {STATUS_LABEL[x]}
              </option>
            ))}
          </select>
        </div>
      </div>

      {sum.isError && <div className="banner error">{errMsg(sum.error)}</div>}
      <div className="stats-grid wide" data-testid="report-indicators">
        {cards.map(([l, v, c]) => (
          <div key={l} className={`stat-card ${c}`} data-testid={`report-${l.toLowerCase().normalize("NFD").replace(/[^a-z]+/g, "-")}`}>
            <div className="stat-label">{l}</div>
            <div className="stat-value sm">{v}</div>
          </div>
        ))}
      </div>

      <div className="card system-card" style={{ marginBottom: 16 }}>
        <h3>📤 Exportar relatório</h3>
        <div className="filters" style={{ marginBottom: 0 }}>
          <div className="form-group">
            <label htmlFor="r-tipo">Tipo</label>
            <select id="r-tipo" value={tipo} onChange={(e) => setTipo(e.target.value)} data-testid="report-type-select">
              {TYPES.map(([v, l]) => (
                <option key={v} value={v}>
                  {l}
                </option>
              ))}
            </select>
          </div>
          <button className="btn btn-secondary" type="button" disabled={busy || !ready} onClick={() => void exportar("csv")} data-testid="report-export-csv-button">
            ⬇ CSV
          </button>
          <button className="btn btn-dark" type="button" disabled={busy || !ready} onClick={() => void exportar("pdf")} data-testid="report-export-pdf-button">
            ⬇ PDF
          </button>
        </div>
      </div>

      {s && s.por_dia.length > 0 && (
        <div className="card system-card" style={{ marginBottom: 16 }}>
          <h3>Faturamento diário (entregues)</h3>
          <div style={{ height: 240 }}>
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={s.por_dia}>
                <CartesianGrid strokeDasharray="3 3" stroke="#ecf0f1" />
                <XAxis dataKey="dia" fontSize={12} />
                <YAxis fontSize={12} />
                <Tooltip formatter={(value: number) => money(value)} />
                <Bar dataKey="faturamento" fill="#2ecc71" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      )}

      <h3 className="subsection">🏍️ Produtividade por entregador</h3>
      <div className="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Entregador</th>
              <th>Entregas</th>
              <th>Faturamento</th>
              <th>Tempo médio de entrega</th>
            </tr>
          </thead>
          <tbody data-testid="report-courier-table">
            {!s?.por_entregador.length && (
              <tr>
                <td colSpan={4} className="empty">
                  Nenhuma entrega concluída no período.
                </td>
              </tr>
            )}
            {s?.por_entregador.map((c) => (
              <tr key={c.entregador_id}>
                <td data-label="Entregador">{c.nome}</td>
                <td data-label="Entregas">{c.entregas}</td>
                <td data-label="Faturamento">{money(c.faturamento)}</td>
                <td data-label="Tempo médio">{mins(c.tempo_medio_entrega_min)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
