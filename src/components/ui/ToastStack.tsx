export interface ToastItem {
  id: string;
  message: string;
  type: "success" | "error" | "info";
}

interface ToastStackProps {
  toasts: ToastItem[];
  onDismiss: (id: string) => void;
  offline?: boolean;
  swUpdateReady?: boolean;
  onReloadForUpdate?: () => void;
}

export function ToastStack({
  toasts,
  onDismiss,
  offline = false,
  swUpdateReady = false,
  onReloadForUpdate,
}: ToastStackProps) {
  if (toasts.length === 0 && !offline && !swUpdateReady) return null;

  return (
    <div
      className="fixed top-4 left-1/2 -translate-x-1/2 z-[100] max-w-[92vw] md:max-w-md w-full px-3 flex flex-col gap-2 pointer-events-none"
      aria-live="polite"
    >
      {offline && (
        <div className="pointer-events-auto bg-[var(--bansify-surface-container-high)] border border-amber-500/40 rounded-2xl px-4 py-2.5 text-xs font-semibold text-[var(--bansify-on-surface)] flex items-center justify-between shadow-xl">
          <span>Offline mode — showing locally cached Drive folders</span>
        </div>
      )}

      {swUpdateReady && (
        <div className="pointer-events-auto bg-[var(--bansify-primary-container)] text-[var(--bansify-on-primary-container)] rounded-2xl px-4 py-2.5 text-xs font-semibold flex items-center justify-between shadow-xl gap-3">
          <span>A new version of Bansify Drive is ready.</span>
          {onReloadForUpdate && (
            <button
              type="button"
              onClick={onReloadForUpdate}
              className="px-3 py-1 rounded-full bg-[var(--bansify-primary)] text-[var(--bansify-on-primary)] text-[11px] font-bold cursor-pointer shrink-0"
            >
              Reload
            </button>
          )}
        </div>
      )}

      {toasts.map((toast) => (
        <div
          key={toast.id}
          className="pointer-events-auto bg-[var(--bansify-surface-container-high)] rounded-2xl px-4 py-3 flex items-center gap-3 border border-[var(--bansify-outline-variant)]/40 shadow-2xl animate-slide-down"
        >
          <div
            className={`w-7 h-7 rounded-xl flex items-center justify-center shrink-0 text-xs font-bold ${
              toast.type === "success"
                ? "bg-success/15 text-success"
                : toast.type === "error"
                  ? "bg-danger/15 text-danger"
                  : "bg-[var(--bansify-primary-container)]/20 text-[var(--bansify-primary)]"
            }`}
          >
            {toast.type === "success" ? "✓" : toast.type === "error" ? "!" : "i"}
          </div>
          <p className="text-xs font-semibold text-[var(--bansify-on-surface)] leading-tight flex-1">
            {toast.message}
          </p>
          <button
            type="button"
            onClick={() => onDismiss(toast.id)}
            aria-label="Dismiss notification"
            className="text-xs text-[var(--bansify-on-surface-variant)] hover:text-[var(--bansify-on-surface)] cursor-pointer p-1"
          >
            ✕
          </button>
        </div>
      ))}
    </div>
  );
}
