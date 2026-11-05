import { useEffect, useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { toast } from "sonner";
import Modal from "./Modal";
import { useRefreshOps } from "./common";
import { apiGet, apiPost, apiPut, apiUpload, errMsg } from "@/lib/api";
import type { Order, OrderIn } from "@/lib/types";

const EMPTY: OrderIn = { numero: "", cliente: "", telefone: "", endereco: "", complemento: "", referencia: "", valor: 0, observacao: "" };
const MAX = 5 * 1024 * 1024;

export function validateFile(f: File | undefined | null): string | null {
  if (!f) return null;
  if (f.size > MAX) return "O arquivo deve ter no máximo 5 MB.";
  if (!(f.type.startsWith("image/") || f.type === "application/pdf")) return "Anexe somente imagem (PNG/JPG/WEBP) ou PDF.";
  return null;
}

export default function OrderFormModal({ open, order, onClose }: { open: boolean; order: Order | null; onClose: () => void }) {
  const refresh = useRefreshOps();
  const [form, setForm] = useState<OrderIn>(EMPTY);
  const [valor, setValor] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const next = useQuery({ queryKey: ["next-number", open], queryFn: () => apiGet<{ numero: string }>("/orders/next-number"), enabled: open && !order });

  useEffect(() => {
    if (!open) return;
    setFile(null);
    if (order) {
      setForm({ ...EMPTY, ...order });
      setValor(String(order.valor));
    } else {
      setForm({ ...EMPTY, numero: next.data?.numero ?? "" });
      setValor("");
    }
  }, [open, order, next.data]);

  const save = useMutation({
    mutationFn: async () => {
      const body: OrderIn = { ...form, valor: Number(valor.replace(",", ".")) };
      const saved = order ? await apiPut<Order>(`/orders/${order.id}`, body) : await apiPost<Order>("/orders", body);
      if (file) {
        try {
          await apiUpload<Order>(`/orders/${saved.id}/files/pedido`, file);
        } catch (e) {
          toast.error(`Pedido salvo, mas o anexo falhou: ${errMsg(e)}`);
        }
      }
      return saved;
    },
    onSuccess: (o) => {
      toast.success(order ? `Pedido #${o.numero} alterado com sucesso.` : `Pedido #${o.numero} cadastrado com sucesso.`);
      refresh();
      onClose();
    },
    onError: (e) => toast.error(errMsg(e)),
  });

  const set = (k: keyof OrderIn) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setForm({ ...form, [k]: e.target.value });

  return (
    <Modal open={open} onClose={onClose} title={order ? `Editar pedido #${order.numero}` : "Novo pedido"} large testid="order-form-modal">
      <form
        id="form-pedido"
        onSubmit={(e) => {
          e.preventDefault();
          if (!save.isPending) save.mutate();
        }}
      >
        <div className="form-grid">
          <div className="form-group">
            <label htmlFor="pedido-numero">Número do pedido *</label>
            <input id="pedido-numero" required maxLength={30} value={form.numero} onChange={set("numero")} data-testid="order-numero-input" />
          </div>
          <div className="form-group">
            <label htmlFor="pedido-valor">Valor total (R$) *</label>
            <input id="pedido-valor" required inputMode="decimal" pattern="[0-9]+([.,][0-9]{1,2})?" value={valor} onChange={(e) => setValor(e.target.value)} data-testid="order-valor-input" />
          </div>
          <div className="form-group full">
            <label htmlFor="pedido-cliente">Cliente *</label>
            <input id="pedido-cliente" required minLength={2} maxLength={120} value={form.cliente} onChange={set("cliente")} data-testid="order-cliente-input" />
          </div>
          <div className="form-group">
            <label htmlFor="pedido-telefone">Telefone / WhatsApp *</label>
            <input id="pedido-telefone" type="tel" required minLength={8} maxLength={20} placeholder="(21) 99999-0000" value={form.telefone} onChange={set("telefone")} data-testid="order-telefone-input" />
          </div>
          <div className="form-group">
            <label htmlFor="pedido-endereco">Endereço completo *</label>
            <input id="pedido-endereco" required minLength={5} maxLength={250} value={form.endereco} onChange={set("endereco")} data-testid="order-endereco-input" />
          </div>
          <div className="form-group">
            <label htmlFor="pedido-complemento">Complemento</label>
            <input id="pedido-complemento" maxLength={120} value={form.complemento} onChange={set("complemento")} data-testid="order-complemento-input" />
          </div>
          <div className="form-group">
            <label htmlFor="pedido-referencia">Referência</label>
            <input id="pedido-referencia" maxLength={200} value={form.referencia} onChange={set("referencia")} data-testid="order-referencia-input" />
          </div>
          <div className="form-group full">
            <label htmlFor="pedido-observacao">Observações</label>
            <textarea id="pedido-observacao" maxLength={500} value={form.observacao} onChange={set("observacao")} data-testid="order-observacao-input" />
          </div>
          <div className="form-group full">
            <label htmlFor="pedido-anexo">{order?.doc_pedido ? "Substituir pedido original" : "Anexar pedido original"} (imagem/PDF, até 5 MB)</label>
            <input
              id="pedido-anexo"
              type="file"
              accept="image/png,image/jpeg,image/webp,application/pdf"
              data-testid="order-file-input"
              onChange={(e) => {
                const f = e.target.files?.[0];
                const err = validateFile(f);
                if (err) {
                  toast.error(err);
                  e.target.value = "";
                  setFile(null);
                  return;
                }
                setFile(f ?? null);
              }}
            />
            <div className="preview" data-testid="order-file-preview">
              {file ? `📎 ${file.name}` : order?.doc_pedido ? `📎 Atual: ${order.doc_pedido.nome}` : "Nenhum arquivo selecionado."}
            </div>
          </div>
        </div>
      </form>
      <div className="modal-footer" style={{ margin: "8px -18px -18px" }}>
        <button className="btn btn-secondary" type="button" onClick={onClose} data-testid="order-form-cancel-button">
          Cancelar
        </button>
        <button className="btn btn-primary" type="submit" form="form-pedido" disabled={save.isPending} data-testid="order-form-submit-button">
          {save.isPending ? "Salvando…" : "Salvar pedido"}
        </button>
      </div>
    </Modal>
  );
}
