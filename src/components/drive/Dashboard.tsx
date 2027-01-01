import { useState, useRef, useEffect, useMemo } from "react";
import type { DriveFile, TopicFolder } from "../../types";
import { FileGrid } from "./FileGrid";
import { UploadZone } from "./UploadZone";
import { FloatingTransferWidget } from "./FloatingTransferWidget";
import { DashboardModals } from "./DashboardModals";
import { DesignTopBar, type DriveChipId } from "../design/DesignTopBar";
import { DesignHome } from "../design/DesignHome";
import { openDriveAccountMenu } from "../../lib/driveAccountMenu";
import { extractDroppedFileEntries } from "../../lib/folderDrop";
import { filterAndSortDashboardFiles } from "../../lib/dashboardFilter";
import { useDashboardShortcuts } from "../../hooks/useDashboardShortcuts";
import { useDashboardSelectionAndBatch } from "../../hooks/useDashboardSelectionAndBatch";
import {
  type DashboardProps,
  FolderFilterSortBar,
  FloatingSelectionDock,
} from "./DashboardOverlays";

export function Dashboard(props: DashboardProps) {
  const {
    client, driveConfig, topics, files, loadingFiles, uploads, downloadProgress,
    onFolderClick, onBackToRoot, onCreateFolder, onRenameFolder, onDeleteFolder,
    onCustomizeFolder, onDropFilesToFolder, onMoveFileIdsToFolder, onRefreshFolder,
    onFileDrop, onDownload, onDownloadFilesBatch, onCancelUpload,
    onPauseUpload, onResumeUpload, onRetryUpload, onDismissUpload, onCancelDownload,
    onRenameFile, onDeleteFile, onMoveFile, onCopyFile, onLogout, userProfile,
    accounts, activeAccountId, onAddAccount, onSwitchAccount, onRemoveAccount,
    activeFolderId, filterTopics, filterFiles, onPreview, allFiles, recentFiles,
    onDeleteFilesBatch, theme, setTheme,
    onJoinUpdateChannel, joiningChannel = false, onClearCache, triggerConfirm,
    triggerToast, favouriteChunks = new Set(), onToggleLike, onShare, onShareFilesBatch,
    fileSharingEnabled, onToggleFileSharing, onOpenReceiveShare, onUploadClick, ssoUser,
    ssoAccounts = [], ssoActiveId = null, authuser = 0, hasPlus = false, hasVerifiedBadge = false,
    onSwitchSsoAccount, onSignOutSsoSlot, onSignOutAllSso, onUnlinkVault,
    embedded = false, settingsSignal = 0, createFolderSignal = 0, onOpenNav,
    shellSection = "my-drive", storageUsedBytes = 0, storageLimitBytes = 15 * 1024 * 1024 * 1024,
    favouriteFiles = [],
  } = props;
  const [searchQuery, setSearchQuery] = useState("");
  const [showCreateFolder, setShowCreateFolder] = useState(false);
  const [showSettingsModal, setShowSettingsModal] = useState(false);
  const [showCommandPalette, setShowCommandPalette] = useState(false);
  const [customizingFolder, setCustomizingFolder] = useState<TopicFolder | null>(null);
  const [viewMode, setViewMode] = useState<"grid" | "list">(() => {
    return localStorage.getItem("tgcd_view_mode") === "list" ? "list" : "grid";
  });
  const handleViewModeChange = (mode: "grid" | "list") => {
    setViewMode(mode);
    localStorage.setItem("tgcd_view_mode", mode);
  };

  const openSettingsModal = () => setShowSettingsModal(true);

  // The design-system avatar opens the shared Bansify account sheet (switch,
  // sign out, manage account) - the same one menu every Bansify app shows.
  // Falls back to the settings surface when no SSO identity is available.
  const handleAvatarClick = () => {
    const opened = openDriveAccountMenu({
      ssoUser: ssoUser ?? null,
      ssoAccounts,
      ssoActiveId,
      authuser,
      hasPlus,
      hasVerifiedBadge,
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

  const foldersById = useMemo(() => {
    const map = new Map<number, TopicFolder>();
    for (const topic of topics) map.set(topic.id, topic);
    return map;
  }, [topics]);

  const activeFolder = topics.find((t) => t.id === activeFolderId) ?? null;
  const displayedTopics = searchQuery ? filterTopics(searchQuery) : topics;
  const matchingFiles = searchQuery ? filterFiles(searchQuery, foldersById) : [];
  const baseFiles = searchQuery ? filterFiles(searchQuery, foldersById) : files;
  const displayedFiles = filterAndSortDashboardFiles(
    baseFiles,
    selectedCategory,
    favouriteChunks,
    sortBy,
    sortOrder
  );

  const {
    selectedFileIds,
    selectedFiles,
    handleToggleSelect,
    handleToggleSelectAll,
    clearSelection,
    handleBatchDelete,
    handleBatchDownload,
  } = useDashboardSelectionAndBatch({
    activeFolderId,
    files,
    allFiles,
    displayedFiles,
    matchingFiles,
    onDownload,
    onDownloadFilesBatch,
    onDeleteFilesBatch,
    triggerConfirm,
    triggerToast,
  });

  useDashboardShortcuts({
    activeFolderId,
    hasSelection: selectedFileIds.size > 0,
    onSelectAll: handleToggleSelectAll,
    onClearSelection: clearSelection,
    onOpenCommandPalette: () => setShowCommandPalette(true),
  });

  const mainRef = useRef<HTMLElement | null>(null);
  const dragCounter = useRef(0);
  const [isDraggingPage, setIsDraggingPage] = useState(false);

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
    const handleDrop = async (e: DragEvent) => {
      e.preventDefault();
      setIsDraggingPage(false);
      dragCounter.current = 0;
      if (e.dataTransfer?.types?.includes("application/x-bansify-file-ids")) return;
      const entries = await extractDroppedFileEntries(e.dataTransfer);
      if (entries.length > 0) {
        onFileDrop(
          entries.map((entry) => entry.file),
          entries.some((entry) => Boolean(entry.subPath)) ? entries.map((entry) => entry.subPath || "") : undefined
        );
      }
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
        onPauseUpload={onPauseUpload}
        onResumeUpload={onResumeUpload}
        onRetryUpload={onRetryUpload}
        onDismissUpload={onDismissUpload}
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
        hasPlus={hasPlus || hasVerifiedBadge}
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
              onCustomizeFolder={onCustomizeFolder ? (f) => setCustomizingFolder(f) : undefined}
              onDropFilesToFolder={onDropFilesToFolder}
              onMoveFileIdsToFolder={onMoveFileIdsToFolder}
              onUpload={onUploadClick}
              onOpenReceiveShare={() => onOpenReceiveShare?.()}
              onPreview={onPreview}
              onRecentContextMenu={handleRecentContextMenu}
            />
          ) : (
            <div className="space-y-8">
              <div className="sticky top-0 z-10 -mx-2 px-2 py-2 bg-[var(--bansify-background)]/90 backdrop-blur-md flex items-center justify-between gap-3 rounded-xl">
                <nav className="flex items-center gap-1.5 text-xs font-medium min-w-0">
                  <button
                    type="button"
                    onClick={onBackToRoot}
                    className="bd-on-variant hover:text-[var(--bansify-on-surface)] cursor-pointer transition-colors"
                  >
                    My Drive
                  </button>
                  <span className="bd-on-variant">/</span>
                  <span className="text-[var(--bansify-on-surface)] font-semibold truncate">
                    {activeFolder?.title || "Folder"}
                  </span>
                </nav>
                {onRefreshFolder && (
                  <button
                    type="button"
                    onClick={onRefreshFolder}
                    disabled={loadingFiles}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-[var(--bansify-surface-container-high)] hover:bg-[var(--bansify-surface-container-highest)] text-xs font-medium text-[var(--bansify-on-surface)] cursor-pointer disabled:opacity-50"
                  >
                    <span className={`material-symbols-outlined icon-sm ${loadingFiles ? "animate-spin" : ""}`}>refresh</span>
                    <span>Refresh</span>
                  </button>
                )}
              </div>
              <UploadZone onDrop={(f) => onFileDrop(f)} onImportShareHash={(hash) => onOpenReceiveShare?.(hash)} />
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
                    viewMode={viewMode} onViewModeChange={handleViewModeChange}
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
        onBatchShare={
          onShareFilesBatch
            ? () => {
                const sel = selectedFiles;
                if (sel.length > 0) onShareFilesBatch(sel);
              }
            : undefined
        }
        onBatchDownload={() => void handleBatchDownload()}
        onBatchDelete={handleBatchDelete}
        onCancelSelection={clearSelection}
      />

      <DashboardModals
        client={client}
        driveConfig={driveConfig}
        topics={topics}
        allFiles={allFiles}
        activeFolderId={activeFolderId}
        userProfile={userProfile}
        hasPlus={hasPlus}
        hasVerifiedBadge={hasVerifiedBadge}
        accounts={accounts}
        activeAccountId={activeAccountId}
        theme={theme}
        setTheme={setTheme}
        fileSharingEnabled={fileSharingEnabled}
        joiningChannel={joiningChannel}
        showCreateFolder={showCreateFolder}
        showSettingsModal={showSettingsModal}
        showCommandPalette={showCommandPalette}
        customizingFolder={customizingFolder}
        moveCopyTarget={moveCopyTarget}
        infoModalFile={infoModalFile}
        recentContextMenu={recentContextMenu}
        onCloseCreateFolder={() => setShowCreateFolder(false)}
        onCreateFolder={onCreateFolder}
        onCloseSettings={() => setShowSettingsModal(false)}
        onCloseCommandPalette={() => setShowCommandPalette(false)}
        onCloseCustomizeFolder={() => setCustomizingFolder(null)}
        onCustomizeFolder={onCustomizeFolder}
        onCloseMoveCopy={() => setMoveCopyTarget(null)}
        onMoveFile={onMoveFile}
        onCopyFile={onCopyFile}
        onClearSelection={clearSelection}
        onCloseInfoModal={() => setInfoModalFile(null)}
        onCloseRecentMenu={() => setRecentContextMenu((prev) => ({ ...prev, visible: false }))}
        onOpenMoveCopy={(filesToMove) => setMoveCopyTarget({ open: true, files: filesToMove })}
        onOpenDetails={(f) => setInfoModalFile(f)}
        onOpenSettings={() => setShowSettingsModal(true)}
        onOpenCreateFolder={() => setShowCreateFolder(true)}
        onFolderClick={onFolderClick}
        onBackToRoot={onBackToRoot}
        onPreview={onPreview}
        onDownload={onDownload}
        onShare={onShare}
        onRenameFile={onRenameFile}
        onDeleteFile={onDeleteFile}
        onDeleteFilesBatch={onDeleteFilesBatch}
        onUploadClick={onUploadClick}
        onOpenReceiveShare={onOpenReceiveShare}
        onAddAccount={onAddAccount}
        onSwitchAccount={onSwitchAccount}
        onRemoveAccount={onRemoveAccount}
        onLogout={onLogout}
        onClearCache={onClearCache}
        onToggleFileSharing={onToggleFileSharing}
        onJoinUpdateChannel={onJoinUpdateChannel}
        triggerToast={triggerToast}
      />

    </div>
  );
}
