import { useOutletContext } from "react-router-dom";
import { useQueryClient } from "@tanstack/react-query";
import type { OrderStatus, User } from "@/lib/types";
import { STATUS_CLASS, STATUS_LABEL } from "@/lib/format";

export const useUser = () => useOutletContext<User>();

export function StatusPill({ status, testid }: { status: OrderStatus; testid?: string }) {
  return (
    <span className={`status ${STATUS_CLASS[status]}`} data-testid={testid}>
      {STATUS_LABEL[status].toUpperCase()}
    </span>
  );
}

export function DemoTag({ show }: { show: boolean }) {
  return show ? <span className="status demo">DEMO</span> : null;
}

// Invalida tudo que depende de pedidos/entregadores após qualquer mutação operacional.
export function useRefreshOps() {
  const qc = useQueryClient();
  return () => {
    for (const k of ["orders", "couriers", "calls", "order", "messages", "audit", "summary", "driver", "location"]) {
      void qc.invalidateQueries({ queryKey: [k] });
    }
  };
}
