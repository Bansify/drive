import type { DriveFile } from "../../types";
import { formatBytes } from "../../lib/manifest";
import { FileIcon } from "./FileIcon";

interface FileListViewProps {
  files: DriveFile[];
  selectedFileIds: Set<number>;
  favouriteChunks: Set<string>;
  onPreview: (file: DriveFile) => void;
  onDownload: (file: DriveFile) => void;
  onToggleSelect?: (fileId: number, shiftKey?: boolean) => void;
  onToggleLike?: (file: DriveFile) => void;
  onContextMenu: (e: React.MouseEvent, file: DriveFile, anchorRect?: DOMRect) => void;
}

export function FileListView({
  files,
  selectedFileIds,
  favouriteChunks,
  onPreview,
  onDownload,
  onToggleSelect,
  onToggleLike,
  onContextMenu,
}: FileListViewProps) {
  return (
    <div className="rounded-2xl border border-[var(--bansify-outline-variant)]/30 bg-[var(--bansify-surface-container-low)] overflow-hidden divide-y divide-[var(--bansify-outline-variant)]/15">
      <div className="hidden sm:grid grid-cols-[auto_1fr_100px_110px_88px] items-center gap-3 px-4 py-2 text-[10px] font-semibold uppercase tracking-wider text-[var(--bansify-on-surface-variant)] bg-[var(--bansify-surface-container)]">
        <span className="w-5" />
        <span>Name</span>
        <span className="text-right">Size</span>
        <span className="text-right">Modified</span>
        <span className="text-right">Actions</span>
      </div>
      {files.map((file) => {
        const isSelected = selectedFileIds.has(file.id);
        const isLiked = favouriteChunks.has(file.manifest.chunks.join(","));
        const dateStr = new Date(file.date * 1000).toLocaleDateString(undefined, {
          month: "short",
          day: "numeric",
          year: "numeric",
        });

        return (
          <div
            key={file.id}
            draggable
            onDragStart={(e) => {
              const dragIds = isSelected ? Array.from(selectedFileIds) : [file.id];
              e.dataTransfer?.setData("application/x-bansify-file-ids", JSON.stringify(dragIds));
            }}
            onClick={() => onPreview(file)}
            onContextMenu={(e) => onContextMenu(e, file)}
            className={`grid grid-cols-[auto_1fr_auto] sm:grid-cols-[auto_1fr_100px_110px_88px] items-center gap-3 px-4 py-2.5 cursor-pointer transition-colors ${
              isSelected
                ? "bg-[var(--bansify-primary)]/10"
                : "hover:bg-[var(--bansify-surface-container-high)]/60"
            }`}
          >
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onToggleSelect?.(file.id, e.shiftKey);
              }}
              aria-label={`Select ${file.name}`}
              className={`w-5 h-5 rounded-md border flex items-center justify-center cursor-pointer ${
                isSelected
                  ? "bg-[var(--bansify-primary)] border-[var(--bansify-primary)] text-[var(--bansify-on-primary)]"
                  : "border-[var(--bansify-outline-variant)] bg-[var(--bansify-surface-container-lowest)]"
              }`}
            >
              {isSelected && <span className="text-[11px] font-bold">✓</span>}
            </button>

            <div className="flex items-center gap-2.5 min-w-0">
              <FileIcon fileName={file.name} className="w-5 h-5 shrink-0" />
              <div className="min-w-0">
                <p className="text-xs font-semibold text-[var(--bansify-on-surface)] truncate">{file.name}</p>
                <p className="text-[10px] text-[var(--bansify-on-surface-variant)] sm:hidden">
                  {formatBytes(file.size)} • {dateStr}
                </p>
              </div>
            </div>

            <span className="hidden sm:block text-right text-xs font-mono text-[var(--bansify-on-surface-variant)]">
              {formatBytes(file.size)}
            </span>
            <span className="hidden sm:block text-right text-xs text-[var(--bansify-on-surface-variant)]">
              {dateStr}
            </span>

            <div className="flex items-center justify-end gap-1" onClick={(e) => e.stopPropagation()}>
              {onToggleLike && (
                <button
                  type="button"
                  onClick={() => onToggleLike(file)}
                  className={`p-1 rounded-lg cursor-pointer ${isLiked ? "text-yellow-500" : "text-[var(--bansify-on-surface-variant)]"}`}
                  title="Star"
                >
                  ★
                </button>
              )}
              <button
                type="button"
                onClick={() => onDownload(file)}
                className="p-1 rounded-lg text-[var(--bansify-on-surface-variant)] hover:text-[var(--bansify-primary)] cursor-pointer"
                title="Download"
              >
                ↓
              </button>
              <button
                type="button"
                onClick={(e) => onContextMenu(e, file, e.currentTarget.getBoundingClientRect())}
                className="p-1 rounded-lg text-[var(--bansify-on-surface-variant)] hover:text-[var(--bansify-on-surface)] cursor-pointer"
                title="More actions"
              >
                ⋮
              </button>
            </div>
          </div>
        );
      })}
    </div>
  );
}
