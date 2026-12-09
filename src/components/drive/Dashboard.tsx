import { useState, useRef, useEffect } from "react";
import type { DriveFile } from "../../types";
import { FileGrid } from "./FileGrid";
import { UploadZone } from "./UploadZone";
import { CreateFolderModal } from "./CreateFolderModal";
import { MoveCopyModal } from "./MoveCopyModal";
import { FileInfoModal } from "./FileInfoModal";
import { SettingsModal } from "./SettingsModal";
import { FloatingTransferWidget } from "./FloatingTransferWidget";
import { DesignTopBar, type DriveChipId } from "../design/DesignTopBar";
import { DesignHome } from "../design/DesignHome";
import { openDriveAccountMenu } from "../../lib/driveAccountMenu";
import {
  type DashboardProps,
  FolderFilterSortBar,
  FloatingSelectionDock,
  RecentUploadContextMenu,
} from "./DashboardOverlays";

export function Dashboard(props: DashboardProps) {
  const {
    client, driveConfig, topics, files, loadingFiles, uploads, downloadProgress,
    onFolderClick, onBackToRoot, onCreateFolder, onRenameFolder, onDeleteFolder,
    onFileDrop, onDownload, onDownloadFilesBatch, onCancelUpload, onCancelDownload,
    onRenameFile, onDeleteFile, onMoveFile, onCopyFile, onLogout, userProfile,
    accounts, activeAccountId, onAddAccount, onSwitchAccount, onRemoveAccount,
    activeFolderId, filterTopics, filterFiles, onPreview, allFiles, recentFiles,
    onDeleteFilesBatch, theme, setTheme,
    onJoinUpdateChannel, joiningChannel = false, onClearCache, triggerConfirm,
    triggerToast, favouriteChunks = new Set(), onToggleLike, onShare,
    fileSharingEnabled, onToggleFileSharing, onOpenReceiveShare, ssoUser,
    ssoAccounts = [], ssoActiveId = null, authuser = 0,
    onSwitchSsoAccount, onSignOutSsoSlot, onSignOutAllSso, onUnlinkVault,
    embedded = false, settingsSignal = 0, createFolderSignal = 0, onOpenNav,
    shellSection = "my-drive", storageUsedBytes = 0, storageLimitBytes = 15 * 1024 * 1024 * 1024,
    favouriteFiles = [],
  } = props;
  const [searchQuery, setSearchQuery] = useState("");
  const [showCreateFolder, setShowCreateFolder] = useState(false);
  const [showSettingsModal, setShowSettingsModal] = useState(false);

  const openSettingsModal = () => setShowSettingsModal(true);

  // The design-system avatar opens the shared Bansify account sheet (switch,
  // sign out, manage account) — the same one menu every Bansify app shows.
  // Falls back to the settings surface when no SSO identity is available.
  const handleAvatarClick = () => {
    const opened = openDriveAccountMenu({
      ssoUser: ssoUser ?? null,
      ssoAccounts,
      ssoActiveId,
      authuser,
      theme,
      onSwitchSsoAccount,
      onSignOutSsoSlot,
      onSignOutAllSso,
      onUnlinkVault,
      onOpenSettings: openSettingsModal,
      onOpenReceiveShare,
    });
    if (!opened) setShowSettingsModal(true);
  };

  // Inside the shell the app keeps its own chrome out of the way and lets the shell open
  // settings; every other behaviour is unchanged. The signal is consumed during render
  // (React's derived-state pattern) instead of inside an extra effect pass.
  const [prevSettingsSignal, setPrevSettingsSignal] = useState(settingsSignal);
  if (embedded && settingsSignal !== prevSettingsSignal) {
    setPrevSettingsSignal(settingsSignal);
    if (settingsSignal) setShowSettingsModal(true);
  }
  const [prevCreateFolderSignal, setPrevCreateFolderSignal] = useState(createFolderSignal);
  if (embedded && createFolderSignal !== prevCreateFolderSignal) {
    setPrevCreateFolderSignal(createFolderSignal);
    if (createFolderSignal) setShowCreateFolder(true);
  }
  const [moveCopyTarget, setMoveCopyTarget] = useState<{ open: boolean; files: DriveFile[] } | null>(null);
  const [infoModalFile, setInfoModalFile] = useState<DriveFile | null>(null);
  const [recentContextMenu, setRecentContextMenu] = useState<{
    visible: boolean;
    x: number;
    y: number;
    file: DriveFile | null;
  }>({ visible: false, x: 0, y: 0, file: null });

  const handleRecentContextMenu = (e: React.MouseEvent, file: DriveFile) => {
    e.preventDefault();
    e.stopPropagation();
    const menuWidth = 190;
    const menuHeight = 320;
    const padding = 16;
    const x = Math.min(e.clientX, window.innerWidth - menuWidth - padding);
    const y = Math.min(e.clientY, window.innerHeight - menuHeight - padding);
    setRecentContextMenu({
      visible: true,
      x: Math.max(padding, x),
      y: Math.max(padding, y),
      file,
    });
  };

  useEffect(() => {
    const handleGlobalClick = () => {
      setRecentContextMenu((prev) => (prev.visible ? { ...prev, visible: false } : prev));
    };
    window.addEventListener("click", handleGlobalClick);
    return () => window.removeEventListener("click", handleGlobalClick);
  }, []);

  const [selectedCategory, setSelectedCategory] = useState<string>("all");
  const [lastFolderId, setLastFolderId] = useState(activeFolderId);
  if (lastFolderId !== activeFolderId) {
    setLastFolderId(activeFolderId);
    setSelectedCategory("all");
  }
  const [sortBy, setSortBy] = useState<"name" | "size" | "date">("date");
  const [sortOrder, setSortOrder] = useState<"asc" | "desc">("desc");
  const [gridBoxSize, setGridBoxSize] = useState<"small" | "medium" | "large">(() => {
    return (localStorage.getItem("tgcd_grid_box_size") as "small" | "medium" | "large") || "large";
  });

  const handleSetGridBoxSize = (size: "small" | "medium" | "large") => {
    setGridBoxSize(size);
    localStorage.setItem("tgcd_grid_box_size", size);
  };

  const [showSortDropdown, setShowSortDropdown] = useState(false);
  const sortDropdownRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (sortDropdownRef.current && !sortDropdownRef.current.contains(event.target as Node)) {
        setShowSortDropdown(false);
      }
    }
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  const [selectionState, setSelectionState] = useState<{
    folderId: number | null;
    ids: Set<number>;
  }>({ folderId: activeFolderId, ids: new Set() });
  const selectedFileIds =
    selectionState.folderId === activeFolderId ? selectionState.ids : new Set<number>();

  const mainRef = useRef<HTMLElement | null>(null);
  const dragCounter = useRef(0);
  const [isDraggingPage, setIsDraggingPage] = useState(false);

  const handleToggleSelect = (id: number) => {
    setSelectionState((prevState) => {
      const prev = prevState.folderId === activeFolderId ? prevState.ids : new Set<number>();
      const copy = new Set(prev);
      if (copy.has(id)) copy.delete(id);
      else copy.add(id);
      return { folderId: activeFolderId, ids: copy };
    });
  };

  const activeFolder = topics.find((t) => t.id === activeFolderId) ?? null;
  const displayedTopics = searchQuery ? filterTopics(searchQuery) : topics;
  const matchingFiles = searchQuery
    ? allFiles.filter((f) => f.name.toLowerCase().includes(searchQuery.toLowerCase()))
    : [];

  let filtered = searchQuery ? filterFiles(searchQuery) : files;

  const getFileCategory = (fileName: string): string => {
    const ext = fileName.split(".").pop()?.toLowerCase() || "";
    if (["png", "jpg", "jpeg", "gif", "webp", "svg"].includes(ext)) return "image";
    if (["mp4", "webm", "ogg", "mov"].includes(ext)) return "video";
    if (["mp3", "wav", "m4a", "flac", "ogg"].includes(ext)) return "audio";
    if (["pdf", "docx", "xlsx", "xls", "csv", "txt", "md", "json", "zip", "rar"].includes(ext)) return "document";
    return "other";
  };

  if (selectedCategory === "docs") {
    filtered = filtered.filter((f) => getFileCategory(f.name) === "document");
  } else if (selectedCategory === "media") {
    filtered = filtered.filter((f) => ["image", "video", "audio"].includes(getFileCategory(f.name)));
  } else if (selectedCategory === "starred") {
    filtered = filtered.filter((f) => favouriteChunks.has(f.manifest.chunks.join(",")));
  } else if (selectedCategory !== "all" && selectedCategory !== "folders") {
    // Folder-view sort bar categories: image | video | audio | document | other
    filtered = filtered.filter((f) => getFileCategory(f.name) === selectedCategory);
  }

  const displayedFiles = [...filtered].sort((a, b) => {
    let comp = 0;
    if (sortBy === "name") comp = a.name.localeCompare(b.name);
    else if (sortBy === "size") comp = a.size - b.size;
    else if (sortBy === "date") comp = a.date - b.date;
    return sortOrder === "asc" ? comp : -comp;
  });

  const handleToggleSelectAll = () => {
    const filesToSelect = activeFolderId === null ? matchingFiles : displayedFiles;
    setSelectionState((prevState) => {
      const prev = prevState.folderId === activeFolderId ? prevState.ids : new Set<number>();
      const allSelected = filesToSelect.length > 0 && filesToSelect.every((f) => prev.has(f.id));
      const copy = new Set(prev);
      if (allSelected) filesToSelect.forEach((f) => copy.delete(f.id));
      else filesToSelect.forEach((f) => copy.add(f.id));
      return { folderId: activeFolderId, ids: copy };
    });
  };

  const selectedFiles = (activeFolderId === null ? allFiles : files).filter((f) => selectedFileIds.has(f.id));

  const handleBatchDelete = () => {
    if (selectedFiles.length === 0) return;
    if (triggerConfirm) {
      triggerConfirm(
        "Delete Selected Files",
        `Are you sure you want to delete all ${selectedFiles.length} selected files from Telegram cloud storage?`,
        async () => {
          const ok = await onDeleteFilesBatch(selectedFiles);
          if (ok) {
            setSelectionState({ folderId: activeFolderId, ids: new Set() });
            triggerToast?.("Successfully deleted selected files.", "success");
          } else {
            triggerToast?.("Failed to delete some selected files.", "error");
          }
        }
      );
    }
  };

  const handleBatchDownload = async () => {
    if (selectedFiles.length === 0) return;
    if (onDownloadFilesBatch) {
      await onDownloadFilesBatch(selectedFiles);
      setSelectionState({ folderId: activeFolderId, ids: new Set() });
      return;
    }
    for (const file of selectedFiles) {
      try {
        await onDownload(file);
      } catch {
        // ignore single file failure
      }
    }
    setSelectionState({ folderId: activeFolderId, ids: new Set() });
  };

  useEffect(() => {
    if (mainRef.current) {
      mainRef.current.scrollTo({ top: 0, behavior: "smooth" });
    }
  }, [activeFolderId]);

  useEffect(() => {
    const handleDragEnter = (e: DragEvent) => {
      e.preventDefault();
      dragCounter.current++;
      if (e.dataTransfer?.items && e.dataTransfer.items.length > 0) {
        setIsDraggingPage(true);
      }
    };
    const handleDragLeave = (e: DragEvent) => {
      e.preventDefault();
      dragCounter.current--;
      if (dragCounter.current === 0) setIsDraggingPage(false);
    };
    const handleDragOver = (e: DragEvent) => e.preventDefault();
    const handleDrop = (e: DragEvent) => {
      e.preventDefault();
      setIsDraggingPage(false);
      dragCounter.current = 0;
      const droppedFiles = Array.from(e.dataTransfer?.files || []);
      if (droppedFiles.length > 0) onFileDrop(droppedFiles);
    };

    window.addEventListener("dragenter", handleDragEnter);
    window.addEventListener("dragleave", handleDragLeave);
    window.addEventListener("dragover", handleDragOver);
    window.addEventListener("drop", handleDrop);
    return () => {
      window.removeEventListener("dragenter", handleDragEnter);
      window.removeEventListener("dragleave", handleDragLeave);
      window.removeEventListener("dragover", handleDragOver);
      window.removeEventListener("drop", handleDrop);
    };
  }, [onFileDrop]);

  return (
    <div className={`${embedded ? "h-full" : "h-screen max-h-screen"} overflow-hidden bd-canvas flex flex-col relative transition-colors duration-300`}>
      <FloatingTransferWidget
        uploads={uploads}
        downloadProgress={downloadProgress}
        onCancelUpload={onCancelUpload}
        onCancelDownload={onCancelDownload}
      />

      {isDraggingPage && (
        <div
          className="fixed inset-0 z-50 flex flex-col items-center justify-center bg-black/40 border-[3px] border-dashed border-[var(--bansify-primary)]/80 m-4 rounded-3xl animate-fade-in pointer-events-none"
          style={{ backdropFilter: "blur(20px)", WebkitBackdropFilter: "blur(20px)" }}
        >
          <p className="text-white text-xl font-black tracking-tight">Drop files anywhere to upload</p>
          <p className="text-[var(--bansify-outline-variant)] text-xs font-bold uppercase tracking-wider mt-1.5 opacity-80">
            {activeFolder ? `Upload instantly to ${activeFolder.title}` : "Upload instantly to General"}
          </p>
        </div>
      )}

      <DesignTopBar
        searchQuery={searchQuery}
        onSearchChange={setSearchQuery}
        title={
          activeFolder?.title ??
          (shellSection === "recent" ? "Recent" : shellSection === "starred" ? "Starred" : "My Drive")
        }
        subtitle={
          activeFolder
            ? "Folder contents"
            : shellSection === "recent"
              ? "Latest files across your Drive"
              : shellSection === "starred"
                ? "Files you marked as favourite"
                : "Encrypted cloud files & backups"
        }
        onBack={activeFolderId !== null ? onBackToRoot : undefined}
        onMenuClick={onOpenNav ?? (() => setShowSettingsModal(true))}
        onAvatarClick={handleAvatarClick}
        userAvatarUrl={ssoUser?.avatarUrl || userProfile?.avatarUrl}
        userInitial={(ssoUser?.name || userProfile?.firstName || "U").charAt(0).toUpperCase()}
        activeChip={(["all", "folders", "docs", "media", "starred"].includes(selectedCategory) ? selectedCategory : "all") as DriveChipId}
        onChipChange={(chip) => setSelectedCategory(chip)}
        showChips={activeFolderId === null && shellSection === "my-drive"}
      />

      <div className="flex flex-1 overflow-hidden">
        <main ref={mainRef} className="flex-1 min-w-0 overflow-y-auto px-4 sm:px-6 lg:px-8 pb-28 pt-4">
          {activeFolderId === null ? (
            <DesignHome
              searchQuery={searchQuery}
              storageUsedBytes={storageUsedBytes} storageLimitBytes={storageLimitBytes}
              folders={displayedTopics}
              matchingFiles={matchingFiles}
              favouriteFiles={favouriteFiles}
              recentFiles={recentFiles}
              shellSection={shellSection}
              starredOnly={selectedCategory === "starred" || shellSection === "starred"}
              foldersOnly={selectedCategory === "folders"}
              onFolderClick={onFolderClick}
              onCreateFolder={() => setShowCreateFolder(true)}
              onRenameFolder={onRenameFolder}
              onDeleteFolder={onDeleteFolder}
              onPreview={onPreview}
              onRecentContextMenu={handleRecentContextMenu}
            />
          ) : (
            <div className="space-y-8">
              <UploadZone onDrop={onFileDrop} onImportShareHash={(hash) => onOpenReceiveShare?.(hash)} />
              <div className="space-y-6">
                {selectedCategory === "folders" ? (
                  <div className="bd-card p-5 text-[13px] bd-font-body bd-on-variant">
                    You are browsing a folder. Switch back to a file filter to see your files here.
                  </div>
                ) : (
                <FolderFilterSortBar
                  selectedCategory={selectedCategory} onSelectCategory={setSelectedCategory}
                  sortBy={sortBy}
                  onSelectSortBy={(opt) => { setSortBy(opt); setShowSortDropdown(false); }}
                  sortOrder={sortOrder}
                  onToggleSortOrder={() => setSortOrder((prev) => (prev === "asc" ? "desc" : "asc"))}
                  gridBoxSize={gridBoxSize}
                  onCycleGridBoxSize={() => {
                    const nextSize = gridBoxSize === "large" ? "small" : gridBoxSize === "small" ? "medium" : "large";
                    handleSetGridBoxSize(nextSize);
                  }}
                  showSortDropdown={showSortDropdown}
                  onToggleSortDropdown={() => setShowSortDropdown(!showSortDropdown)}
                  sortDropdownRef={sortDropdownRef}
                />
                )}
                <div className="pt-4">
                  <div className="flex items-center justify-between gap-3 mb-4 px-0.5">
                    <h2 className="bd-font-body text-[16px] leading-[22px] font-medium text-[var(--bansify-on-surface)]">Files</h2>
                    <span className="bd-font-mono text-[12px] bd-on-variant tabular-nums">{displayedFiles.length} {displayedFiles.length === 1 ? "file" : "files"}</span>
                  </div>
                  <FileGrid
                    client={client} driveConfig={driveConfig} files={displayedFiles}
                    loading={loadingFiles} onDownload={(f) => void onDownload(f)} onPreview={onPreview}
                    onRename={onRenameFile} onDelete={onDeleteFile} selectedFileIds={selectedFileIds}
                    onToggleSelect={handleToggleSelect} onToggleSelectAll={handleToggleSelectAll}
                    favouriteChunks={favouriteChunks} onToggleLike={onToggleLike} onShare={onShare}
                    onOpenMoveCopy={(filesToMove) => setMoveCopyTarget({ open: true, files: filesToMove })}
                    onOpenDetails={(file) => setInfoModalFile(file)} gridBoxSize={gridBoxSize}
                  />
                </div>
              </div>
            </div>
          )}
        </main>
      </div>

      <FloatingSelectionDock
        selectedCount={selectedFileIds.size}
        onMoveCopy={() => {
          const sel = displayedFiles.filter((f) => selectedFileIds.has(f.id));
          if (sel.length > 0) setMoveCopyTarget({ open: true, files: sel });
        }}
        onBatchDownload={() => void handleBatchDownload()}
        onBatchDelete={handleBatchDelete}
        onCancelSelection={() => setSelectionState({ folderId: activeFolderId, ids: new Set() })}
      />

      <MoveCopyModal
        open={Boolean(moveCopyTarget?.open)}
        onClose={() => setMoveCopyTarget(null)}
        files={moveCopyTarget?.files || []}
        folders={topics}
        onMove={async (targetFolderId) => {
          if (moveCopyTarget?.files && onMoveFile) {
            const ok = await onMoveFile(moveCopyTarget.files, targetFolderId);
            if (ok) setSelectionState({ folderId: activeFolderId, ids: new Set() });
          }
        }}
        onCopy={async (targetFolderId) => {
          if (moveCopyTarget?.files && onCopyFile) {
            const ok = await onCopyFile(moveCopyTarget.files, targetFolderId);
            if (ok) setSelectionState({ folderId: activeFolderId, ids: new Set() });
          }
        }}
      />

      <FileInfoModal
        open={Boolean(infoModalFile)}
        onClose={() => setInfoModalFile(null)}
        file={infoModalFile}
        onDownload={(f) => void onDownload(f)}
        onRename={onRenameFile}
      />

      {recentContextMenu.visible && recentContextMenu.file && (
        <RecentUploadContextMenu
          file={recentContextMenu.file}
          x={recentContextMenu.x}
          y={recentContextMenu.y}
          onClose={() => setRecentContextMenu((prev) => ({ ...prev, visible: false }))}
          onPreview={onPreview}
          onOpenDetails={(f) => setInfoModalFile(f)}
          onDownload={onDownload}
          onOpenMoveCopy={(filesToMove) => setMoveCopyTarget({ open: true, files: filesToMove })}
          onShare={onShare}
          onRenameFile={onRenameFile}
          onDeleteFile={onDeleteFile}
        />
      )}

      <SettingsModal
        open={showSettingsModal}
        onClose={() => setShowSettingsModal(false)}
        userProfile={userProfile}
        accounts={accounts}
        activeAccountId={activeAccountId}
        allFiles={allFiles}
        onAddAccount={onAddAccount}
        onSwitchAccount={onSwitchAccount}
        onRemoveAccount={onRemoveAccount}
        onLogout={onLogout}
        onClearCache={onClearCache}
        theme={theme}
        setTheme={setTheme}
        fileSharingEnabled={fileSharingEnabled}
        onToggleFileSharing={onToggleFileSharing}
        onJoinUpdateChannel={onJoinUpdateChannel}
        joiningChannel={joiningChannel}
      />

      <CreateFolderModal
        open={showCreateFolder}
        onClose={() => setShowCreateFolder(false)}
        onSubmit={onCreateFolder}
      />


    </div>
  );
}
