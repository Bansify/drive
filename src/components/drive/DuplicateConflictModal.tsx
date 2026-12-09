import { Modal } from "../ui/Modal";
import { formatBytes } from "../../lib/manifest";
import type { DriveFile } from "../../types";

export type ConflictResolution = "keep_both" | "replace" | "skip";

interface DuplicateConflictModalProps {
  file: File | null;
  existingFile: DriveFile | null;
  remainingCount: number;
  onResolve: (action: ConflictResolution, applyToAll: boolean) => void;
  onClose: () => void;
}

export function DuplicateConflictModal({
  file,
  existingFile,
  remainingCount,
  onResolve,
  onClose,
}: DuplicateConflictModalProps) {
  if (!file || !existingFile) return null;

  return (
    <Modal open={true} onClose={onClose} title="Duplicate File Found" size="md">
      <div className="space-y-4">
        <div className="p-3.5 rounded-2xl bg-[var(--bansify-surface-container)] border border-[var(--bansify-outline-variant)]/30 space-y-1.5">
          <p className="text-xs font-bold text-[var(--bansify-on-surface)] truncate" title={file.name}>
            {file.name}
          </p>
          <p className="text-[11px] text-[var(--bansify-on-surface-variant)]">
            A file with this name already exists in this folder ({formatBytes(existingFile.size)} vs new {formatBytes(file.size)}).
          </p>
        </div>

        <div className="flex flex-col gap-2">
          <button
            type="button"
            onClick={() => onResolve("keep_both", false)}
            className="w-full py-2.5 px-4 rounded-xl bg-[var(--bansify-primary)] text-[var(--bansify-on-primary)] text-xs font-semibold cursor-pointer hover:brightness-95 transition-all text-left flex items-center justify-between"
          >
            <span>Keep both (auto-rename new file)</span>
            <span className="material-symbols-outlined icon-sm">file_copy</span>
          </button>
          <button
            type="button"
            onClick={() => onResolve("replace", false)}
            className="w-full py-2.5 px-4 rounded-xl bg-[var(--bansify-surface-container-high)] text-[var(--bansify-on-surface)] text-xs font-semibold cursor-pointer hover:brightness-95 transition-all text-left flex items-center justify-between"
          >
            <span>Replace existing file</span>
            <span className="material-symbols-outlined icon-sm">sync</span>
          </button>
          <button
            type="button"
            onClick={() => onResolve("skip", false)}
            className="w-full py-2.5 px-4 rounded-xl bg-[var(--bansify-surface-container)] text-[var(--bansify-on-surface-variant)] text-xs font-semibold cursor-pointer hover:text-[var(--bansify-on-surface)] transition-all text-left flex items-center justify-between"
          >
            <span>Skip uploading this file</span>
            <span className="material-symbols-outlined icon-sm">skip_next</span>
          </button>
        </div>

        {remainingCount > 0 && (
          <div className="pt-2 border-t border-[var(--bansify-outline-variant)]/20 flex items-center justify-between gap-2">
            <span className="text-[11px] text-[var(--bansify-on-surface-variant)]">
              {remainingCount} more item{remainingCount === 1 ? "" : "s"} in batch:
            </span>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => onResolve("keep_both", true)}
                className="px-2.5 py-1 rounded-lg bg-[var(--bansify-primary-container)] text-[var(--bansify-on-primary-container)] text-[11px] font-semibold cursor-pointer"
              >
                Keep all
              </button>
              <button
                type="button"
                onClick={() => onResolve("skip", true)}
                className="px-2.5 py-1 rounded-lg bg-[var(--bansify-surface-container-high)] text-[var(--bansify-on-surface)] text-[11px] font-semibold cursor-pointer"
              >
                Skip all
              </button>
            </div>
          </div>
        )}
      </div>
    </Modal>
  );
}
