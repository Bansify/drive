import { useEffect } from "react";

interface UseDashboardShortcutsOptions {
  activeFolderId: number | null;
  hasSelection: boolean;
  onSelectAll: () => void;
  onClearSelection: () => void;
  onOpenCommandPalette: () => void;
}

export function useDashboardShortcuts({
  activeFolderId,
  hasSelection,
  onSelectAll,
  onClearSelection,
  onOpenCommandPalette,
}: UseDashboardShortcutsOptions) {
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const isInput =
        target?.tagName === "INPUT" ||
        target?.tagName === "TEXTAREA" ||
        target?.isContentEditable;

      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        onOpenCommandPalette();
        return;
      }

      if (isInput) return;

      if (e.key === "?") {
        e.preventDefault();
        onOpenCommandPalette();
        return;
      }

      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "a" && activeFolderId !== null) {
        e.preventDefault();
        onSelectAll();
        return;
      }

      if (e.key === "Escape" && hasSelection) {
        e.preventDefault();
        onClearSelection();
      }
    };

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [activeFolderId, hasSelection, onSelectAll, onClearSelection, onOpenCommandPalette]);
}
