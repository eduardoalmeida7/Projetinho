import { useEffect, useState } from "react";
import type { Order } from "@/lib/types";

// Relógio compartilhado: um único intervalo de 1 s para todos os cronômetros da tela.
let tick = Date.now();
const subs = new Set<(n: number) => void>();
setInterval(() => {
  tick = Date.now();
  subs.forEach((s) => s(tick));
}, 1000);

export function useNow() {
  const [n, setN] = useState(tick);
  useEffect(() => {
    subs.add(setN);
    return () => {
      subs.delete(setN);
    };
  }, []);
  return n;
}

// Desde quando o pedido está no status atual (último evento do histórico).
export const sinceStatus = (o: Order) => [...o.historico].reverse().find((h) => h.status === o.status)?.em ?? o.recebido_em;

export function fmtElapsed(ms: number) {
  const s = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const ss = String(s % 60).padStart(2, "0");
  return h ? `${h}h${String(m).padStart(2, "0")}` : `${m}:${ss}`;
}

// Cronômetro de espera: verde → amarelo (75% do limite) → vermelho (atrasado).
export default function Elapsed({ since, limitMin, testid, big }: { since: string; limitMin: number; testid?: string; big?: boolean }) {
  const now = useNow();
  const ms = now - new Date(since).getTime();
  const ratio = ms / (limitMin * 60_000);
  const cls = ratio >= 1 ? "late" : ratio >= 0.75 ? "warn" : "ok";
  return (
    <span className={`elapsed ${cls} ${big ? "big" : ""}`} title={`Limite: ${limitMin} min`} data-testid={testid} data-state={cls}>
      ⏱ {fmtElapsed(ms)}
      {ratio >= 1 && " · ATRASADO"}
    </span>
  );
}
