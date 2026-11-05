import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import Modal from "@/components/Modal";
import { useRefreshOps } from "@/components/common";
import { apiDelete, apiDownload, apiGet, apiPost, apiPut, errMsg } from "@/lib/api";
import { ROLE_LABEL } from "@/lib/format";
import { useSettings } from "@/lib/hooks";
import { playBell } from "@/lib/sound";
import type { Courier, Ok, Role, Settings, User, UserIn } from "@/lib/types";

const EMPTY_USER: UserIn = { nome: "", email: "", role: "operador", ativo: true, entregador_id: null, senha: "" };

function SettingsCard() {
  const qc = useQueryClient();
  const s = useSettings();
  const [f, setF] = useState<Settings | null>(null);
  useEffect(() => {
    if (s.data) setF(s.data);
  }, [s.data]);
  const save = useMutation({
    mutationFn: (b: Settings) => apiPut<Settings>("/settings", b),
    onSuccess: () => {
      toast.success("Configurações salvas.");
      void qc.invalidateQueries({ queryKey: ["settings"] });
    },
    onError: (e) => toast.error(errMsg(e)),
  });
  if (!f) return <div className="card system-card">Carregando configurações…</div>;
  const num = (k: keyof Settings) => (e: React.ChangeEvent<HTMLInputElement>) => setF({ ...f, [k]: Number(e.target.value) });
  return (
    <div className="card system-card" style={{ gridColumn: "1 / -1" }} data-testid="settings-card">
      <h3>🔔 Chamada, som e GPS</h3>
      <div className="form-grid">
        <div className="form-group">
          <label htmlFor="s-toques">Toques por chamada</label>
          <input id="s-toques" type="number" min={1} max={10} value={f.toques_chamada} onChange={num("toques_chamada")} data-testid="settings-toques-input" />
        </div>
        <div className="form-group">
          <label htmlFor="s-som">Som da campainha</label>
          <select id="s-som" value={f.som} onChange={(e) => setF({ ...f, som: e.target.value as Settings["som"] })} data-testid="settings-som-select">
            <option value="campainha">Campainha original (PRRIM, PRRIM)</option>
            <option value="bip">Bip eletrônico</option>
          </select>
        </div>
        <div className="form-group">
          <label htmlFor="s-volume">Volume ({Math.round(f.volume * 100)}%)</label>
          <input id="s-volume" type="range" min={0} max={1} step={0.1} value={f.volume} onChange={num("volume")} data-testid="settings-volume-input" />
        </div>
        <div className="form-group">
          <label htmlFor="s-rep">Repetir alerta a cada (s, 0 = não)</label>
          <input id="s-rep" type="number" min={0} max={60} value={f.repetir_segundos} onChange={num("repetir_segundos")} data-testid="settings-repetir-input" />
        </div>
        <div className="form-group">
          <label htmlFor="s-lim-coz">Alerta de atraso na cozinha (min)</label>
          <input id="s-lim-coz" type="number" min={1} max={240} value={f.limite_cozinha_min} onChange={num("limite_cozinha_min")} data-testid="settings-limite-cozinha-input" />
        </div>
        <div className="form-group">
          <label htmlFor="s-lim-exp">Alerta de espera na expedição (min)</label>
          <input id="s-lim-exp" type="number" min={1} max={240} value={f.limite_expedicao_min} onChange={num("limite_expedicao_min")} data-testid="settings-limite-expedicao-input" />
        </div>
        <div className="form-group full">
          <label className="checkbox-row">
            <input className="checkbox-input" type="checkbox" checked={f.exigir_todas_chamadas} onChange={(e) => setF({ ...f, exigir_todas_chamadas: e.target.checked })} data-testid="settings-exigir-checkbox" />
            <span>Exigir todos os toques antes de associar (comportamento do sistema original)</span>
          </label>
        </div>
        <div className="form-group full">
          <label className="checkbox-row">
            <input className="checkbox-input" type="checkbox" checked={f.gps_simulacao} onChange={(e) => setF({ ...f, gps_simulacao: e.target.checked })} data-testid="settings-gps-sim-checkbox" />
            <span>Permitir simulação de GPS (somente ambiente de teste — sempre identificada como SIMULAÇÃO)</span>
          </label>
        </div>
        <div className="form-group">
          <label htmlFor="s-int">Intervalo de envio do GPS (s)</label>
          <input id="s-int" type="number" min={5} max={300} value={f.gps_intervalo_s} onChange={num("gps_intervalo_s")} data-testid="settings-gps-intervalo-input" />
        </div>
        <div className="form-group">
          <label htmlFor="s-old">Localização desatualizada após (s)</label>
          <input id="s-old" type="number" min={30} max={3600} value={f.gps_desatualizado_s} onChange={num("gps_desatualizado_s")} data-testid="settings-gps-stale-input" />
        </div>
        <div className="form-group">
          <label htmlFor="s-lat">Latitude da loja (ponto inicial da simulação)</label>
          <input id="s-lat" type="number" step="any" value={f.loja_lat} onChange={num("loja_lat")} data-testid="settings-lat-input" />
        </div>
        <div className="form-group">
          <label htmlFor="s-lng">Longitude da loja</label>
          <input id="s-lng" type="number" step="any" value={f.loja_lng} onChange={num("loja_lng")} data-testid="settings-lng-input" />
        </div>
      </div>
      <div className="system-actions">
        <button className="btn btn-secondary" type="button" onClick={() => playBell(f) || toast.warning("Ative o som no botão 🔊 do topo.")} data-testid="settings-test-sound-button">
          🔔 Testar som
        </button>
        <button className="btn btn-primary" type="button" disabled={save.isPending} onClick={() => save.mutate(f)} data-testid="settings-save-button">
          Salvar configurações
        </button>
      </div>
    </div>
  );
}

function UsersCard() {
  const qc = useQueryClient();
  const users = useQuery({ queryKey: ["users"], queryFn: () => apiGet<User[]>("/users") });
  const couriers = useQuery({ queryKey: ["couriers"], queryFn: () => apiGet<Courier[]>("/couriers") });
  const [edit, setEdit] = useState<User | "new" | null>(null);
  const [f, setF] = useState<UserIn>(EMPTY_USER);
  useEffect(() => {
    if (edit === "new") setF(EMPTY_USER);
    else if (edit) setF({ ...edit, senha: "" });
  }, [edit]);
  const save = useMutation({
    mutationFn: () => {
      const body = { ...f, senha: f.senha || null };
      return edit && edit !== "new" ? apiPut<User>(`/users/${edit.id}`, body) : apiPost<User>("/users", body);
    },
    onSuccess: () => {
      toast.success("Usuário salvo.");
      setEdit(null);
      void qc.invalidateQueries({ queryKey: ["users"] });
    },
    onError: (e) => toast.error(errMsg(e)),
  });
  return (
    <div className="card system-card" style={{ gridColumn: "1 / -1" }} data-testid="users-card">
      <div className="section-title">
        <h3>👥 Usuários e perfis</h3>
        <button className="btn btn-primary btn-sm" type="button" onClick={() => setEdit("new")} data-testid="new-user-button">
          ＋ Novo usuário
        </button>
      </div>
      <div className="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Nome</th>
              <th>E-mail</th>
              <th>Perfil</th>
              <th>Situação</th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            {users.data?.map((u) => (
              <tr key={u.id} data-testid={`user-row-${u.email}`}>
                <td data-label="Nome">{u.nome}</td>
                <td data-label="E-mail">{u.email}</td>
                <td data-label="Perfil">{ROLE_LABEL[u.role]}</td>
                <td data-label="Situação">{u.ativo ? "🟢 Ativo" : "⚪ Inativo"}</td>
                <td data-label="Ações" className="actions-cell">
                  <button className="btn btn-secondary btn-sm" type="button" onClick={() => setEdit(u)} data-testid={`user-edit-button-${u.email}`}>
                    Editar
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <Modal open={!!edit} onClose={() => setEdit(null)} title={edit === "new" ? "Novo usuário" : "Editar usuário"} testid="user-form-modal">
        <form
          id="form-user"
          onSubmit={(e) => {
            e.preventDefault();
            save.mutate();
          }}
        >
          <div className="form-grid">
            <div className="form-group full">
              <label htmlFor="u-nome">Nome *</label>
              <input id="u-nome" required minLength={2} value={f.nome} onChange={(e) => setF({ ...f, nome: e.target.value })} data-testid="user-nome-input" />
            </div>
            <div className="form-group">
              <label htmlFor="u-email">E-mail *</label>
              <input id="u-email" type="email" required value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} data-testid="user-email-input" />
            </div>
            <div className="form-group">
              <label htmlFor="u-senha">{edit === "new" ? "Senha *" : "Nova senha (opcional)"}</label>
              <input id="u-senha" type="password" minLength={6} required={edit === "new"} value={f.senha ?? ""} onChange={(e) => setF({ ...f, senha: e.target.value })} data-testid="user-senha-input" />
            </div>
            <div className="form-group">
              <label htmlFor="u-role">Perfil *</label>
              <select id="u-role" value={f.role} onChange={(e) => setF({ ...f, role: e.target.value as Role })} data-testid="user-role-select">
                {(Object.keys(ROLE_LABEL) as Role[]).map((r) => (
                  <option key={r} value={r}>
                    {ROLE_LABEL[r]}
                  </option>
                ))}
              </select>
            </div>
            {f.role === "entregador" && (
              <div className="form-group">
                <label htmlFor="u-moto">Vincular ao motoqueiro</label>
                <select id="u-moto" value={f.entregador_id ?? ""} onChange={(e) => setF({ ...f, entregador_id: e.target.value || null })} data-testid="user-courier-select">
                  <option value="">—</option>
                  {couriers.data?.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.nome}
                    </option>
                  ))}
                </select>
              </div>
            )}
            <div className="form-group full">
              <label className="checkbox-row">
                <input className="checkbox-input" type="checkbox" checked={f.ativo} onChange={(e) => setF({ ...f, ativo: e.target.checked })} data-testid="user-ativo-checkbox" />
                <span>Usuário ativo</span>
              </label>
            </div>
          </div>
        </form>
        <div className="modal-footer" style={{ margin: "8px -18px -18px" }}>
          <button className="btn btn-secondary" type="button" onClick={() => setEdit(null)} data-testid="user-form-cancel-button">
            Cancelar
          </button>
          <button className="btn btn-primary" type="submit" form="form-user" disabled={save.isPending} data-testid="user-form-submit-button">
            Salvar usuário
          </button>
        </div>
      </Modal>
    </div>
  );
}

export default function Sistema() {
  const refresh = useRefreshOps();
  const run = useMutation({
    mutationFn: (fn: () => Promise<Ok>) => fn(),
    onSuccess: (r) => {
      toast.success(r.detail || "Concluído.");
      refresh();
    },
    onError: (e) => toast.error(errMsg(e)),
  });

  const restore = (file: File) => {
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const data: unknown = JSON.parse(String(reader.result));
        if (!window.confirm("Restaurar este backup? Backups v2 substituem os dados operacionais atuais (a auditoria é preservada). Arquivos do puxafila.html antigo são mesclados.")) return;
        run.mutate(() => apiPost<Ok>("/system/restore", data));
      } catch {
        toast.error("Arquivo JSON inválido.");
      }
    };
    reader.readAsText(file);
  };

  return (
    <section data-testid="sistema-page">
      <div className="section-title">
        <div>
          <h2>Sistema</h2>
          <p>Dados centralizados no servidor (banco de dados compartilhado entre todos os dispositivos).</p>
        </div>
      </div>
      <div className="system-grid">
        <div className="card system-card">
          <h3>🧪 Dados de demonstração</h3>
          <p>Carrega motoqueiros e pedidos fictícios, todos marcados como DEMO. Remova antes de usar em produção.</p>
          <div className="system-actions">
            <button className="btn btn-primary" type="button" disabled={run.isPending} onClick={() => run.mutate(() => apiPost<Ok>("/system/demo"))} data-testid="demo-load-button">
              Carregar demonstração
            </button>
            <button className="btn btn-secondary" type="button" disabled={run.isPending} onClick={() => run.mutate(() => apiDelete<Ok>("/system/demo"))} data-testid="demo-remove-button">
              Remover DEMO
            </button>
          </div>
        </div>
        <div className="card system-card">
          <h3>📤 Backup</h3>
          <p>Baixa um JSON com pedidos, documentos, entregadores, chamadas, mensagens, configurações e auditoria.</p>
          <button
            className="btn btn-secondary"
            type="button"
            data-testid="backup-export-button"
            onClick={() =>
              apiDownload("/system/backup", `puxafila-backup-${new Date().toISOString().slice(0, 10)}.json`)
                .then(() => toast.success("Backup gerado."))
                .catch((e) => toast.error(errMsg(e)))
            }
          >
            Exportar backup
          </button>
        </div>
        <div className="card system-card">
          <h3>📥 Restaurar / importar</h3>
          <p>Aceita backups deste sistema e também o JSON exportado pelo puxafila.html original.</p>
          <label className="btn btn-secondary" data-testid="backup-import-button">
            Importar JSON
            <input
              type="file"
              hidden
              accept=".json,application/json"
              data-testid="backup-import-input"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) restore(f);
                e.target.value = "";
              }}
            />
          </label>
        </div>
        <div className="card system-card">
          <h3>🗑️ Resetar dados operacionais</h3>
          <p>Apaga pedidos, entregadores, chamadas, mensagens e documentos. Usuários, configurações e auditoria são mantidos.</p>
          <button
            className="btn btn-danger"
            type="button"
            data-testid="reset-button"
            onClick={() => {
              const c = window.prompt('Digite RESETAR para confirmar:');
              if (c) run.mutate(() => apiPost<Ok>("/system/reset", { confirm: c }));
            }}
          >
            Resetar dados
          </button>
        </div>
        <SettingsCard />
        <UsersCard />
      </div>
    </section>
  );
}
