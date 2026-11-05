import { useEffect, useState } from "react";
import { NavLink, Navigate, Outlet, useLocation } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { apiGet } from "@/lib/api";
import { useMe } from "@/lib/hooks";
import { endSession } from "@/lib/session";
import { isSoundOn, onSoundChange, playBell, setSound } from "@/lib/sound";
import { ROLE_LABEL, TABS, can, canSee } from "@/lib/format";

export function Header({ children }: { children?: React.ReactNode }) {
  const [clock, setClock] = useState(() => new Date().toLocaleTimeString("pt-BR"));
  useEffect(() => {
    const t = setInterval(() => setClock(new Date().toLocaleTimeString("pt-BR")), 1000);
    return () => clearInterval(t);
  }, []);
  return (
    <header>
      <div className="header-inner">
        <div className="logo" aria-label="Logo Esfiharia Aladim">
          <span className="logo-fallback" style={{ display: "block" }}>
            ALADIM
          </span>
        </div>
        <div className="header-main">
          <h1 className="header-title" data-testid="header-title">
            PUXAFILA
          </h1>
          <p className="header-subtitle">Esfiharia Aladim · Pedidos e entregas</p>
        </div>
        <div className="header-tools">
          <span className="clock" aria-live="polite" data-testid="header-clock">
            {clock}
          </span>
          {children}
        </div>
      </div>
    </header>
  );
}

function SoundButton() {
  const [on, setOn] = useState(isSoundOn());
  useEffect(() => onSoundChange(setOn), []);
  return (
    <button
      className={`icon-btn ${on ? "" : "off"}`}
      type="button"
      title={on ? "Som ativado — clique para silenciar" : "Som desativado — clique para ativar"}
      aria-label="Ativar ou desativar som"
      data-testid="sound-toggle-button"
      onClick={() => {
        setSound(!on);
        if (!on) playBell();
      }}
    >
      {on ? "🔊" : "🔇"}
    </button>
  );
}

export default function Shell() {
  const me = useMe();
  const loc = useLocation();
  const ping = useQuery({ queryKey: ["ping"], queryFn: () => apiGet<unknown>("/"), refetchInterval: 10_000, retry: 1 });

  if (me.isError) return <Navigate to="/login" replace state={{ from: loc.pathname }} />;
  const user = me.data;
  const tabs = user ? TABS.filter((t) => canSee(user.role, t)) : [];

  return (
    <>
      <Header>
        {user && (
          <>
            <div className="header-user" data-testid="header-user">
              <strong>{user.nome}</strong>
              <span>{ROLE_LABEL[user.role]}</span>
            </div>
            <SoundButton />
            <button className="icon-btn" type="button" title="Sair" aria-label="Sair" data-testid="logout-button" onClick={() => void endSession()}>
              ⏻
            </button>
          </>
        )}
      </Header>
      <nav aria-label="Navegação principal">
        <div className="nav-inner">
          {tabs.map((t) => (
            <NavLink
              key={t.path}
              to={t.path}
              end={t.path === "/"}
              className={({ isActive }) => `tab-btn ${isActive ? "active" : ""}`}
              style={{ textDecoration: "none", display: "inline-flex", alignItems: "center" }}
              data-testid={`nav-tab-${t.path.replace("/", "") || "fila"}`}
            >
              {t.label}
            </NavLink>
          ))}
          {user && can(user.role, "operador", "expedicao") && (
            <NavLink to="/painel" className="tab-btn" style={{ textDecoration: "none", display: "inline-flex", alignItems: "center" }} data-testid="nav-tab-painel">
              📺 Painel TV
            </NavLink>
          )}
        </div>
      </nav>
      <main>
        {ping.isError && (
          <div className="banner error" data-testid="connection-error-banner">
            ⚠️ Sem conexão com o servidor. Os dados exibidos podem estar desatualizados — tentando reconectar…
          </div>
        )}
        {user ? <Outlet context={user} /> : <div className="card empty">Carregando…</div>}
      </main>
    </>
  );
}
