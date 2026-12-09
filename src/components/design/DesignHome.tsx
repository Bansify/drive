import React from "react";
import type { TopicFolder, DriveFile } from "../../types";
import { formatBytes } from "../../lib/manifest";
import { ScallopBadge } from "./ScallopBadge";
import { folderPastel, fileTypeVisual } from "./pastels";

interface DesignHomeProps {
  searchQuery: string;
  storageUsedBytes: number;
  storageLimitBytes: number;
  folders: TopicFolder[];
  matchingFiles: DriveFile[];
  favouriteFiles: DriveFile[];
  recentFiles: DriveFile[];
  shellSection: string;
  starredOnly: boolean;
  foldersOnly: boolean;
  onFolderClick: (id: number) => void;
  onCreateFolder?: () => void;
  onRenameFolder: (folder: TopicFolder) => void;
  onDeleteFolder: (id: number) => void;
  onCustomizeFolder?: (folder: TopicFolder) => void;
  onDropFilesToFolder?: (folderId: number, files: File[]) => void;
  onMoveFileIdsToFolder?: (folderId: number, fileIds: number[]) => void;
  onUpload?: () => void;
  onOpenReceiveShare?: () => void;
  onPreview: (file: DriveFile) => void;
  onRecentContextMenu: (e: React.MouseEvent, file: DriveFile) => void;
}

function relativeAge(dateSeconds: number): string {
  const ms = dateSeconds > 100_000_000_000 ? dateSeconds : dateSeconds * 1000;
  const diff = Math.max(0, Date.now() - ms);
  const mins = Math.floor(diff / 60000);
  if (mins < 1) return "just now";
  if (mins < 60) return `${mins}m ago`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  if (days === 1) return "Yesterday";
  if (days < 30) return `${days}d ago`;
  return new Date(ms).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" });
}

function fileMeta(file: DriveFile): string {
  const ext = (file.name.split(".").pop() || "FILE").toUpperCase();
  return `${ext} • ${formatBytes(file.size || 0)} • ${relativeAge(file.date)}`;
}

/** Storage snapshot card — design: card-cyan tinted meter, tabular numbers. */
export function StorageSnapshot({ usedBytes, limitBytes }: { usedBytes: number; limitBytes: number }) {
  const pctValue = limitBytes > 0 ? (usedBytes / limitBytes) * 100 : 0;
  const pctLabel = `${Math.max(0, Math.min(100, Math.round(pctValue)))}%`;
  return (
    <section aria-label="Storage quota" className="bd-card p-5 flex flex-col gap-3">
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-baseline gap-2 min-w-0">
          <span className="bd-font-body text-[16px] leading-[22px] font-medium text-[var(--bansify-on-surface)] tabular-nums">
            {formatBytes(usedBytes)}
          </span>
          <span className="bd-font-body text-[13px] leading-[18px] bd-on-variant tabular-nums">
            of {formatBytes(limitBytes)} used
          </span>
        </div>
        <span className="bd-font-mono text-[12px] px-3 py-1 rounded-full tabular-nums" style={{ background: "var(--bansify-card-cyan)", color: "var(--bansify-on-card-cyan)" }}>
          {pctLabel}
        </span>
      </div>
      <div className="bd-progress h-2 w-full" role="progressbar" aria-label="Storage used" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(pctValue)}>
        <div className="bd-progress-fill" style={{ width: `${Math.min(100, pctValue)}%` }} />
      </div>
    </section>
  );
}

/** Grouped file list row — design: rounded ends, hairline gaps, pastel icon discs. */
function FileRow({
  file, isFirst, isLast, onPreview, onContextMenu,
}: {
  file: DriveFile;
  isFirst: boolean;
  isLast: boolean;
  onPreview: (file: DriveFile) => void;
  onContextMenu: (e: React.MouseEvent, file: DriveFile) => void;
}) {
  const visual = fileTypeVisual(file.name);
  const radius = isFirst && isLast
    ? "rounded-2xl"
    : isFirst
      ? "rounded-t-2xl rounded-b-md"
      : isLast
        ? "rounded-t-md rounded-b-2xl"
        : "rounded-md";
  const disc = { purple: "#E8D5FC", peach: "#F3DDC4", blue: "#D3E2FC", mint: "#CDEFD8", rose: "#F6D4E3", cyan: "#CDEAF4" } as const;
  const discFg = { purple: "#4B1C80", peach: "#63380A", blue: "#0D3D7A", mint: "#115C2D", rose: "#741945", cyan: "#0C5166" } as const;
  const pastel = visual.pastel as keyof typeof disc;
  return (
    <li>
      <button type="button" onClick={() => onPreview(file)} onContextMenu={(e) => onContextMenu(e, file)} className={`bd-row px-4 sm:px-5 py-3.5 ${radius}`}>
        <span className="w-10 h-10 rounded-full flex items-center justify-center shrink-0" style={{ background: disc[pastel], color: discFg[pastel] }}>
          <span className="material-symbols-outlined icon-md">{visual.icon}</span>
        </span>
        <span className="min-w-0 flex-1 flex flex-col gap-0.5">
          <span className="bd-font-body text-[14px] leading-5 font-medium text-[var(--bansify-on-surface)] truncate">{file.name}</span>
          <span className="bd-font-body text-[12px] leading-4 bd-on-variant tabular-nums truncate">{fileMeta(file)}</span>
        </span>
        <span className="material-symbols-outlined icon-md bd-on-variant shrink-0">chevron_right</span>
      </button>
    </li>
  );
}

/**
 * The Drive home view from the design system:
 * storage snapshot → folders bento grid → recent files grouped list.
 */
export function DesignHome(props: DesignHomeProps) {
  const {
    searchQuery, storageUsedBytes, storageLimitBytes, folders, matchingFiles, favouriteFiles,
    recentFiles, shellSection, starredOnly, foldersOnly,
    onFolderClick, onCreateFolder, onRenameFolder, onDeleteFolder, onCustomizeFolder,
    onDropFilesToFolder, onMoveFileIdsToFolder, onUpload, onOpenReceiveShare,
    onPreview, onRecentContextMenu,
  } = props;

  const [menuFor, setMenuFor] = React.useState<TopicFolder | null>(null);
  const [dragOverFolderId, setDragOverFolderId] = React.useState<number | null>(null);
  const menuRef = React.useRef<HTMLDivElement | null>(null);

  React.useEffect(() => {
    if (!menuFor) return;
    const onDoc = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) setMenuFor(null);
    };
    document.addEventListener("mousedown", onDoc);
    return () => document.removeEventListener("mousedown", onDoc);
  }, [menuFor]);

  void shellSection;
  const searching = searchQuery.trim().length > 0;
  const showingStarred = starredOnly && !searching;
  const filesToShow = showingStarred ? favouriteFiles : searching ? matchingFiles : recentFiles;
  const showStorageCard = !searching && shellSection === "my-drive";
  const showFolders = !searching && shellSection === "my-drive";

  return (
    <div className="flex flex-col gap-6">
      {showStorageCard && <StorageSnapshot usedBytes={storageUsedBytes} limitBytes={storageLimitBytes} />}

      {showFolders && (
        <section aria-label="Folders" className="flex flex-col gap-3">
          <div className="flex items-center justify-between gap-2 px-1">
            <h2 className="bd-font-body text-[16px] leading-[22px] font-medium text-[var(--bansify-on-surface)]">Folders</h2>
            <div className="flex items-center gap-2">
              <span className="bd-font-mono text-[12px] bd-on-variant tabular-nums">{folders.length} {folders.length === 1 ? "folder" : "folders"}</span>
              {onCreateFolder && (
                <button
                  type="button"
                  onClick={onCreateFolder}
                  className="bd-pill bd-pill-ghost bd-focus px-3 py-1 text-[12px] font-semibold cursor-pointer"
                >
                  <span className="material-symbols-outlined icon-sm">create_new_folder</span>
                  New folder
                </button>
              )}
            </div>
          </div>
          {folders.length === 0 ? (
            <p className="bd-font-body text-[13px] bd-on-variant px-1 py-4">No folders yet. Create your first folder to start organizing.</p>
          ) : (
            <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-4 gap-3">
              {folders.map((folder, index) => {
                const badgePastel = (folder.colorTag as any) || folderPastel(index);
                const badgeIcon = folder.iconName || (folder.isTrash ? "delete" : "folder");
                const isDragTarget = dragOverFolderId === folder.id;
                return (
                <div
                  key={folder.id}
                  onDragOver={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    setDragOverFolderId(folder.id);
                  }}
                  onDragLeave={(e) => {
                    e.stopPropagation();
                    setDragOverFolderId((prev) => (prev === folder.id ? null : prev));
                  }}
                  onDrop={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    setDragOverFolderId(null);
                    const fileIdData = e.dataTransfer?.getData("application/x-bansify-file-ids");
                    if (fileIdData && onMoveFileIdsToFolder) {
                      try {
                        const ids = JSON.parse(fileIdData) as number[];
                        if (Array.isArray(ids) && ids.length > 0) {
                          onMoveFileIdsToFolder(folder.id, ids);
                          return;
                        }
                      } catch { /* ignore */ }
                    }
                    const dropped = Array.from(e.dataTransfer?.files || []);
                    if (dropped.length > 0) onDropFilesToFolder?.(folder.id, dropped);
                  }}
                  className={`relative bd-card bd-card-hover p-4 flex flex-col justify-between gap-4 min-h-[132px] transition-all ${isDragTarget ? "ring-2 ring-[var(--bansify-primary)] scale-[1.01]" : ""}`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <ScallopBadge pastel={badgePastel} size={40} icon={badgeIcon} />
                    <button
                      type="button"
                      aria-label={`More options for ${folder.title}`}
                      onClick={() => setMenuFor(menuFor?.id === folder.id ? null : folder)}
                      className="inline-flex items-center justify-center w-8 h-8 rounded-full bd-on-variant hover:text-[var(--bansify-on-surface)] hover:bg-[var(--bansify-surface-container-high)] transition-colors duration-[120ms]"
                    >
                      <span className="material-symbols-outlined icon-md">more_vert</span>
                    </button>
                    {menuFor?.id === folder.id && (
                      <div ref={menuRef} className="absolute right-3 top-12 z-30 bd-surface-high rounded-2xl shadow-xl border bd-outline p-1.5 w-44">
                        <button type="button" onClick={() => { setMenuFor(null); onRenameFolder(folder); }} className="w-full flex items-center gap-2 px-3 py-2 rounded-xl text-[13px] bd-font-body text-[var(--bansify-on-surface)] hover:bg-[var(--bansify-surface-highest)]">
                          <span className="material-symbols-outlined icon-sm">edit</span> Rename
                        </button>
                        {onCustomizeFolder && (
                          <button type="button" onClick={() => { setMenuFor(null); onCustomizeFolder(folder); }} className="w-full flex items-center gap-2 px-3 py-2 rounded-xl text-[13px] bd-font-body text-[var(--bansify-on-surface)] hover:bg-[var(--bansify-surface-highest)]">
                            <span className="material-symbols-outlined icon-sm">palette</span> Customize
                          </button>
                        )}
                        <button type="button" onClick={() => { setMenuFor(null); onDeleteFolder(folder.id); }} className="w-full flex items-center gap-2 px-3 py-2 rounded-xl text-[13px] bd-font-body text-[var(--bansify-error,#BA1A1A)] hover:bg-[var(--bansify-error-container)] hover:text-[var(--bansify-on-error-container)]">
                          <span className="material-symbols-outlined icon-sm">delete</span> Delete
                        </button>
                      </div>
                    )}
                  </div>
                  <button type="button" onClick={() => onFolderClick(folder.id)} className="min-w-0 flex flex-col gap-0.5 text-left rounded-xl bd-focus">
                    <span className="bd-font-body text-[14px] leading-5 font-semibold text-[var(--bansify-on-surface)] truncate">{folder.title}</span>
                    <span className="bd-font-body text-[12px] leading-4 bd-on-variant tabular-nums">{folder.messageCount ?? 0} {(folder.messageCount ?? 0) === 1 ? "item" : "items"}</span>
                  </button>
                </div>
                );
              })}
            </div>
          )}
        </section>
      )}

      {!foldersOnly && (
        <section aria-label="Files" className="flex flex-col gap-3">
          <div className="flex items-center justify-between px-1">
            <h2 className="bd-font-body text-[16px] leading-[22px] font-medium text-[var(--bansify-on-surface)]">
              {searching ? "Results" : showingStarred ? "Starred" : "Recent files"}
            </h2>
            <span className="bd-font-mono text-[12px] bd-on-variant tabular-nums">{filesToShow.length} {filesToShow.length === 1 ? "file" : "files"}</span>
          </div>
          {filesToShow.length === 0 ? (
            <div className="flex flex-col gap-3 px-1 py-4">
              <p className="bd-font-body text-[13px] bd-on-variant">
                {searching ? "Nothing matches that search yet." : showingStarred ? "Star files to see them here." : "No recent files. Upload a file or import a share link to get started."}
              </p>
              {!searching && !showingStarred && (onUpload || onOpenReceiveShare) && (
                <div className="flex flex-wrap items-center gap-2">
                  {onUpload && (
                    <button type="button" onClick={onUpload} className="bd-pill bd-pill-cyan px-4 py-1.5 text-xs font-semibold cursor-pointer">
                      Upload file
                    </button>
                  )}
                  {onOpenReceiveShare && (
                    <button type="button" onClick={onOpenReceiveShare} className="bd-pill bd-pill-ghost px-4 py-1.5 text-xs font-semibold cursor-pointer">
                      Import share link
                    </button>
                  )}
                </div>
              )}
            </div>
          ) : (
            <ul className="w-full flex flex-col gap-[2px]">
              {filesToShow.slice(0, 12).map((file, index) => (
                <FileRow
                  key={file.id}
                  file={file}
                  isFirst={index === 0}
                  isLast={index === Math.min(filesToShow.length, 12) - 1}
                  onPreview={onPreview}
                  onContextMenu={onRecentContextMenu}
                />
              ))}
            </ul>
          )}
        </section>
      )}
    </div>
  );
}
