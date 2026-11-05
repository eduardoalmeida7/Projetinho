import { Routes, Route, Navigate } from "react-router-dom";
import { Toaster } from "@/components/ui/sonner";
import Shell from "@/components/Shell";
import { useUser } from "@/components/common";
import { canSee, homeFor, TABS } from "@/lib/format";
import Login from "@/pages/Login";
import Fila from "@/pages/Fila";
import Pedidos from "@/pages/Pedidos";
import Cozinha from "@/pages/Cozinha";
import Expedicao from "@/pages/Expedicao";
import Motoqueiros from "@/pages/Motoqueiros";
import Historico from "@/pages/Historico";
import Relatorios from "@/pages/Relatorios";
import Mensagens from "@/pages/Mensagens";
import Sistema from "@/pages/Sistema";
import Entregador from "@/pages/Entregador";
import Rastreio from "@/pages/Rastreio";
import PainelTV from "@/pages/PainelTV";

// Guarda de rota na interface (o backend valida as permissões de verdade).
function Guard({ path, children }: { path: string; children: React.ReactNode }) {
  const user = useUser();
  const tab = TABS.find((t) => t.path === path)!;
  return canSee(user.role, tab) ? <>{children}</> : <Navigate to={homeFor(user.role)} replace />;
}

const PAGES: [string, React.ReactNode][] = [
  ["/", <Fila />],
  ["/pedidos", <Pedidos />],
  ["/cozinha", <Cozinha />],
  ["/expedicao", <Expedicao />],
  ["/motoqueiros", <Motoqueiros />],
  ["/historico", <Historico />],
  ["/relatorios", <Relatorios />],
  ["/mensagens", <Mensagens />],
  ["/sistema", <Sistema />],
  ["/entregador", <Entregador />],
];

export default function App() {
  return (
    <>
      <Routes>
        <Route path="/login" element={<Login />} />
        <Route path="/rastreio/:token" element={<Rastreio />} />
        <Route path="/painel" element={<PainelTV />} />
        <Route element={<Shell />}>
          {PAGES.map(([p, el]) => (
            <Route key={p} path={p} element={<Guard path={p}>{el}</Guard>} />
          ))}
        </Route>
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
      <Toaster richColors position="bottom-right" />
    </>
  );
}
