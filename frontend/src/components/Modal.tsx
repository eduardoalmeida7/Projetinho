import { useEffect, type ReactNode } from "react";

interface Props {
  open: boolean;
  title: string;
  onClose: () => void;
  children: ReactNode;
  footer?: ReactNode;
  large?: boolean;
  alert?: boolean;
  testid: string;
}

// Mesmo markup/CSS dos modais do puxafila.html (bottom-sheet no celular).
export default function Modal({ open, title, onClose, children, footer, large, alert, testid }: Props) {
  useEffect(() => {
    if (!open) return;
    document.body.classList.add("modal-open");
    const esc = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", esc);
    return () => {
      document.body.classList.remove("modal-open");
      window.removeEventListener("keydown", esc);
    };
  }, [open, onClose]);
  if (!open) return null;
  return (
    <div
      className={`modal-overlay open ${alert ? "alert-modal" : ""}`}
      role="dialog"
      aria-modal="true"
      data-testid={testid}
      onMouseDown={(e) => e.target === e.currentTarget && onClose()}
    >
      <div className={`modal-content ${large ? "modal-large" : ""}`}>
        <div className="modal-head">
          <h3>{title}</h3>
          <button className="modal-close" type="button" aria-label="Fechar" onClick={onClose} data-testid={`${testid}-close`}>
            ×
          </button>
        </div>
        <div className="modal-body">{children}</div>
        {footer && <div className="modal-footer">{footer}</div>}
      </div>
    </div>
  );
}
