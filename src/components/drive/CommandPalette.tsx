import { useState } from "react";
import type { DriveFile, TopicFolder } from "../../types";
import { formatBytes } from "../../lib/manifest";
import { Modal } from "../ui/Modal";

interface CommandPaletteProps {
  open: boolean;
  onClose: () => void;
  topics: TopicFolder[];
  allFiles: DriveFile[];
  onSelectFolder: (folderId: number | null) => void;
  onPreviewFile: (file: DriveFile) => void;
  onUpload: () => void;
  onCreateFolder: () => void;
  onOpenSettings: () => void;
  onOpenReceiveShare: () => void;
}

export function CommandPalette({
  open,
  onClose,
  topics,
  allFiles,
  onSelectFolder,
  onPreviewFile,
  onUpload,
  onCreateFolder,
  onOpenSettings,
  onOpenReceiveShare,
}: CommandPaletteProps) {
  const [query, setQuery] = useState("");
  const [tab, setTab] = useState<"search" | "shortcuts">("search");
  const [prevOpen, setPrevOpen] = useState(open);

  if (open !== prevOpen) {
    setPrevOpen(open);
    if (open) setQuery("");
  }

  if (!open) return null;

  const q = query.trim().toLowerCase();
  const matchingFolders = topics.filter((t) => !q || t.title.toLowerCase().includes(q)).slice(0, 6);
  const matchingFiles = q
    ? allFiles.filter((f) => f.name.toLowerCase().includes(q)).slice(0, 10)
    : allFiles.slice(0, 6);

  return (
    <Modal open={open} onClose={onClose} size="lg" noPadding>
      <div className="p-4 space-y-3">
        <div className="flex items-center gap-2 border-b border-[var(--bansify-outline-variant)]/20 pb-3">
          <span className="material-symbols-outlined icon-md text-[var(--bansify-primary)]">search</span>
          <input
            type="text"
            autoFocus
            value={query}
            onChange={(e) => { setQuery(e.target.value); setTab("search"); }}
            placeholder="Jump to file, folder, or command... (Esc to close)"
            className="flex-1 bg-transparent text-sm text-[var(--bansify-on-surface)] focus:outline-none"
          />
          <button
            type="button"
            onClick={() => setTab((t) => (t === "search" ? "shortcuts" : "search"))}
            className="px-2.5 py-1 rounded-lg bg-[var(--bansify-surface-container-high)] text-[11px] font-semibold cursor-pointer"
          >
            {tab === "search" ? "Shortcuts (?)" : "Back"}
          </button>
        </div>

        {tab === "shortcuts" ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs py-1">
            {[
              ["Ctrl/Cmd + K", "Open Command Palette"],
              ["?", "View Keyboard Shortcuts"],
              ["Escape", "Close Modal / Clear Selection"],
              ["[ / ]", "Previous / Next File in Preview"],
              ["Space / K", "Play / Pause Media Preview"],
              ["Shift + Click", "Select File Range"],
            ].map(([keys, desc]) => (
              <div key={keys} className="flex items-center justify-between p-2.5 rounded-xl bg-[var(--bansify-surface-container-lowest)]">
                <span className="text-[var(--bansify-on-surface-variant)]">{desc}</span>
                <kbd className="px-2 py-0.5 rounded bg-[var(--bansify-surface-container-high)] font-mono text-[11px] font-semibold">{keys}</kbd>
              </div>
            ))}
          </div>
        ) : (
          <div className="max-h-[340px] overflow-y-auto space-y-3">
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
              <button type="button" onClick={() => { onClose(); onUpload(); }} className="p-2 rounded-xl bg-[var(--bansify-surface-container-lowest)] hover:bg-[var(--bansify-surface-container-high)] text-xs font-semibold text-left cursor-pointer">
                Upload File
              </button>
              <button type="button" onClick={() => { onClose(); onCreateFolder(); }} className="p-2 rounded-xl bg-[var(--bansify-surface-container-lowest)] hover:bg-[var(--bansify-surface-container-high)] text-xs font-semibold text-left cursor-pointer">
                New Folder
              </button>
              <button type="button" onClick={() => { onClose(); onOpenReceiveShare(); }} className="p-2 rounded-xl bg-[var(--bansify-surface-container-lowest)] hover:bg-[var(--bansify-surface-container-high)] text-xs font-semibold text-left cursor-pointer">
                Shared Links
              </button>
              <button type="button" onClick={() => { onClose(); onOpenSettings(); }} className="p-2 rounded-xl bg-[var(--bansify-surface-container-lowest)] hover:bg-[var(--bansify-surface-container-high)] text-xs font-semibold text-left cursor-pointer">
                Settings &amp; Cleanup
              </button>
            </div>

            {matchingFolders.length > 0 && (
              <div className="space-y-1">
                <p className="text-[10px] font-semibold uppercase tracking-widest text-[var(--bansify-on-surface-variant)] px-1">Folders</p>
                {matchingFolders.map((folder) => (
                  <button
                    key={folder.id}
                    type="button"
                    onClick={() => { onClose(); onSelectFolder(folder.id); }}
                    className="w-full px-3 py-2 rounded-xl hover:bg-[var(--bansify-surface-container-high)] flex items-center justify-between text-xs cursor-pointer text-left"
                  >
                    <span className="font-semibold truncate">{folder.title}</span>
                    <span className="text-[11px] font-mono text-[var(--bansify-on-surface-variant)]">{folder.messageCount} items</span>
                  </button>
                ))}
              </div>
            )}

            {matchingFiles.length > 0 && (
              <div className="space-y-1">
                <p className="text-[10px] font-semibold uppercase tracking-widest text-[var(--bansify-on-surface-variant)] px-1">Files</p>
                {matchingFiles.map((file) => (
                  <button
                    key={file.id}
                    type="button"
                    onClick={() => { onClose(); onPreviewFile(file); }}
                    className="w-full px-3 py-2 rounded-xl hover:bg-[var(--bansify-surface-container-high)] flex items-center justify-between text-xs cursor-pointer text-left"
                  >
                    <span className="font-medium truncate mr-2">{file.name}</span>
                    <span className="text-[11px] font-mono text-[var(--bansify-on-surface-variant)] shrink-0">{formatBytes(file.size)}</span>
                  </button>
                ))}
              </div>
            )}
          </div>
        )}
      </div>
    </Modal>
  );
}
