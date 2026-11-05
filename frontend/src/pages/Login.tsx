import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { useMutation } from "@tanstack/react-query";
import { Header } from "@/components/Shell";
import { apiPost, errMsg } from "@/lib/api";
import { homeFor } from "@/lib/format";
import { beginSession } from "@/lib/session";
import type { User } from "@/lib/types";

export default function Login() {
  const nav = useNavigate();
  const [email, setEmail] = useState("");
  const [senha, setSenha] = useState("");
  const login = useMutation({
    mutationFn: () => apiPost<User>("/auth/login", { email, senha }),
    onSuccess: (u) => {
      beginSession();
      nav(homeFor(u.role), { replace: true });
    },
  });
  return (
    <>
      <Header />
      <div className="login-wrap">
        <form
          className="card login-card"
          data-testid="login-form"
          onSubmit={(e) => {
            e.preventDefault();
            login.mutate();
          }}
        >
          <h2 style={{ marginTop: 0 }}>Entrar no PuxaFila</h2>
          <p className="muted">Acesso por perfil: administrador, caixa, cozinha, expedição ou entregador.</p>
          {login.isError && (
            <div className="banner error" data-testid="login-error">
              {errMsg(login.error)}
            </div>
          )}
          <div className="form-group">
            <label htmlFor="email">E-mail</label>
            <input id="email" type="email" autoComplete="username" required value={email} onChange={(e) => setEmail(e.target.value)} data-testid="login-email-input" />
          </div>
          <div className="form-group">
            <label htmlFor="senha">Senha</label>
            <input id="senha" type="password" autoComplete="current-password" required value={senha} onChange={(e) => setSenha(e.target.value)} data-testid="login-password-input" />
          </div>
          <button className="btn btn-primary" type="submit" style={{ width: "100%" }} disabled={login.isPending} data-testid="login-submit-button">
            {login.isPending ? "Entrando…" : "Entrar"}
          </button>
        </form>
      </div>
    </>
  );
}
