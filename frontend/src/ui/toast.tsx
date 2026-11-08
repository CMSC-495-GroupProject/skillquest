import { createContext, useCallback, useContext, useMemo, useRef, useState, type ReactNode } from "react";
import { IconCheck, IconAlert, IconX } from "./icons";

type ToastKind = "default" | "danger";
interface Toast { id: number; text: string; kind: ToastKind }

const ToastContext = createContext<((text: string, kind?: ToastKind) => void) | null>(null);

/** Short confirmations ("Saved", "Roadmap updated"). Announced politely; errors assertively. */
export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([]);
  const next = useRef(1);

  const dismiss = useCallback((id: number) => setToasts((t) => t.filter((x) => x.id !== id)), []);
  const show = useCallback((text: string, kind: ToastKind = "default") => {
    const id = next.current++;
    setToasts((t) => [...t.slice(-2), { id, text, kind }]);
    window.setTimeout(() => dismiss(id), kind === "danger" ? 7000 : 4000);
  }, [dismiss]);

  const value = useMemo(() => show, [show]);
  return (
    <ToastContext.Provider value={value}>
      {children}
      <div className="ui-toasts" aria-live="polite">
        {toasts.map((t) => (
          <div key={t.id} className={t.kind === "danger" ? "ui-toast ui-toast--danger" : "ui-toast"}
            role={t.kind === "danger" ? "alert" : "status"}>
            {t.kind === "danger" ? <IconAlert /> : <IconCheck />}
            <span>{t.text}</span>
            <button type="button" aria-label="Dismiss" onClick={() => dismiss(t.id)}><IconX size={14} /></button>
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  );
}

export function useToast() {
  const ctx = useContext(ToastContext);
  if (!ctx) throw new Error("useToast must be used inside ToastProvider");
  return ctx;
}
