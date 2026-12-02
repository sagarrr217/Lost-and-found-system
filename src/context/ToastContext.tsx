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

const TOAST_DURATION_MS = 5500;
const RESUME_MIN_MS = 800;

interface TimerEntry {
  timerId: number | null;
  remainingMs: number;
  startedAt: number | null;
  hovered: boolean;
  focused: boolean;
}

const ToastContext = createContext<ToastContextValue | undefined>(undefined);

export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [toasts, setToasts] = useState<ToastMessage[]>([]);
  const popoverRef = useRef<HTMLDivElement>(null);
  const announcerRef = useRef<HTMLDivElement>(null);
  const timersRef = useRef<Map<string, TimerEntry>>(new Map());

  useEffect(() => {
    if (!Object.hasOwn(HTMLElement.prototype, 'popover')) {
      void import('@oddbird/popover-polyfill');
    }
  }, []);

  const clearTimerEntry = useCallback((id: string) => {
    const entry = timersRef.current.get(id);
    if (entry) {
      if (entry.timerId !== null) {
        window.clearTimeout(entry.timerId);
      }
      timersRef.current.delete(id);
    }
  }, []);

  const dismiss = useCallback(
    (id: string) => {
      clearTimerEntry(id);
      setToasts((prev) => prev.filter((t) => t.id !== id));
    },
    [clearTimerEntry],
  );

  const scheduleToastTimer = useCallback(
    (id: string) => {
      const entry = timersRef.current.get(id);
      if (!entry || entry.hovered || entry.focused || entry.timerId !== null) return;
      const delay = Math.max(RESUME_MIN_MS, entry.remainingMs);
      entry.startedAt = Date.now();
      entry.timerId = window.setTimeout(() => {
        dismiss(id);
      }, delay);
    },
    [dismiss],
  );

  const pauseToastTimer = useCallback((id: string) => {
    const entry = timersRef.current.get(id);
    if (!entry || entry.timerId === null) return;
    window.clearTimeout(entry.timerId);
    entry.timerId = null;
    const elapsed = entry.startedAt !== null ? Date.now() - entry.startedAt : 0;
    entry.remainingMs = Math.max(RESUME_MIN_MS, entry.remainingMs - elapsed);
    entry.startedAt = null;
  }, []);

  const handleMouseEnter = useCallback(
    (id: string) => {
      const entry = timersRef.current.get(id);
      if (!entry) return;
      entry.hovered = true;
      pauseToastTimer(id);
    },
    [pauseToastTimer],
  );

  const handleMouseLeave = useCallback(
    (id: string) => {
      const entry = timersRef.current.get(id);
      if (!entry) return;
      entry.hovered = false;
      if (!entry.focused) {
        scheduleToastTimer(id);
      }
    },
    [scheduleToastTimer],
  );

  const handleFocusCapture = useCallback(
    (id: string) => {
      const entry = timersRef.current.get(id);
      if (!entry) return;
      entry.focused = true;
      pauseToastTimer(id);
    },
    [pauseToastTimer],
  );

  const handleBlurCapture = useCallback(
    (id: string, e: React.FocusEvent<HTMLDivElement>) => {
      if (e.currentTarget.contains(e.relatedTarget as Node | null)) return;
      const entry = timersRef.current.get(id);
      if (!entry) return;
      entry.focused = false;
      if (!entry.hovered) {
        scheduleToastTimer(id);
      }
    },
    [scheduleToastTimer],
  );

  const showToast = useCallback(
    (toast: Omit<ToastMessage, 'id'>) => {
      const id = `toast-${crypto.randomUUID()}`;
      timersRef.current.set(id, {
        timerId: null,
        remainingMs: TOAST_DURATION_MS,
        startedAt: null,
        hovered: false,
        focused: false,
      });
      setToasts((prev) => [...prev.slice(-3), { ...toast, id }]);
      if (announcerRef.current) {
        announcerRef.current.textContent = `${toast.title}${toast.description ? `: ${toast.description}` : ''}`;
      }
      scheduleToastTimer(id);
    },
    [scheduleToastTimer],
  );

  useEffect(() => {
    const activeIds = new Set(toasts.map((t) => t.id));
    for (const id of Array.from(timersRef.current.keys())) {
      if (!activeIds.has(id)) {
        clearTimerEntry(id);
      }
    }
  }, [toasts, clearTimerEntry]);

  useEffect(() => {
    const timers = timersRef.current;
    return () => {
      for (const entry of timers.values()) {
        if (entry.timerId !== null) {
          window.clearTimeout(entry.timerId);
        }
      }
      timers.clear();
    };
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
      <div className="visually-hidden" aria-live="polite" aria-atomic="true" ref={announcerRef} />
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
            onMouseEnter={() => handleMouseEnter(t.id)}
            onMouseLeave={() => handleMouseLeave(t.id)}
            onFocusCapture={() => handleFocusCapture(t.id)}
            onBlurCapture={(e) => handleBlurCapture(t.id, e)}
            className="liquid-glass-elevated flex items-start gap-3 rounded-2xl px-4 py-3 text-sm"
            role="status"
          >
            <span
              className={`mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-xl ${
                t.tone === 'error'
                  ? 'bg-[var(--status-lost-bg)] text-[var(--status-lost-fg)]'
                  : t.tone === 'success'
                    ? 'bg-[var(--status-returned-bg)] text-[var(--status-returned-fg)]'
                    : 'bg-[var(--status-info-bg)] text-[var(--status-info-fg)]'
              }`}
              aria-hidden="true"
            >
              {t.tone === 'error' ? (
                <AlertCircle className="h-4 w-4" />
              ) : t.tone === 'success' ? (
                <CheckCircle2 className="h-4 w-4" />
              ) : (
                <Info className="h-4 w-4" />
              )}
            </span>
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
