import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { AlertCircle, CheckCircle2, Info, X } from 'lucide-react';

export interface ToastMessage {
  id: string;
  title: string;
  description?: string;
  tone?: 'success' | 'error' | 'info';
}

interface ToastContextValue {
  showToast: (toast: Omit<ToastMessage, 'id'>) => void;
}

const ToastContext = createContext<ToastContextValue | undefined>(undefined);

export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [toasts, setToasts] = useState<ToastMessage[]>([]);
  const popoverRef = useRef<HTMLDivElement>(null);
  const announcerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!Object.hasOwn(HTMLElement.prototype, 'popover')) {
      void import('@oddbird/popover-polyfill');
    }
  }, []);

  const dismiss = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const showToast = useCallback((toast: Omit<ToastMessage, 'id'>) => {
    const id = `toast-${crypto.randomUUID()}`;
    setToasts((prev) => [...prev.slice(-3), { ...toast, id }]);
    if (announcerRef.current) {
      announcerRef.current.textContent = `${toast.title}${toast.description ? `: ${toast.description}` : ''}`;
    }
    window.setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 5500);
  }, []);

  useEffect(() => {
    const el = popoverRef.current as (HTMLDivElement & { showPopover?: () => void; hidePopover?: () => void }) | null;
    if (!el) return;
    try {
      if (toasts.length > 0) {
        if (!el.matches(':popover-open') && el.showPopover) {
          el.showPopover();
        }
      } else if (el.matches(':popover-open') && el.hidePopover) {
        el.hidePopover();
      }
    } catch {
      // graceful fallback
    }
  }, [toasts.length]);

  return (
    <ToastContext.Provider value={{ showToast }}>
      {children}
      <div className="visually-hidden" aria-live="polite" ref={announcerRef} />
      <div
        ref={popoverRef}
        id="campus-toast-region"
        {...({ popover: 'manual' } as Record<string, string>)}
        role="region"
        aria-label="Toast notifications"
        className="toast-popover flex flex-col gap-3"
      >
        {toasts.map((t) => (
          <div
            key={t.id}
            className="surface-card flex items-start gap-3 rounded-2xl px-4 py-3 text-sm shadow-lg"
            role="status"
          >
            {t.tone === 'error' ? (
              <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-red-600" aria-hidden="true" />
            ) : t.tone === 'success' ? (
              <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-emerald-600" aria-hidden="true" />
            ) : (
              <Info className="mt-0.5 h-5 w-5 shrink-0 text-[var(--brand-teal)]" aria-hidden="true" />
            )}
            <div className="min-w-0 flex-1">
              <p className="font-semibold text-[var(--text-primary)]">{t.title}</p>
              {t.description && <p className="mt-0.5 text-sm text-[var(--text-secondary)]">{t.description}</p>}
            </div>
            <button
              type="button"
              onClick={() => dismiss(t.id)}
              aria-label="Close notification"
              className="ui-icon-btn shrink-0 border-0 bg-transparent"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  );
}

export function useToast() {
  const ctx = useContext(ToastContext);
  if (!ctx) throw new Error('useToast must be used within ToastProvider');
  return ctx;
}
